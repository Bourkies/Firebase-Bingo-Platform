import { useState, useEffect, useRef, useCallback } from 'react';
import {
  createBoardEditorState,
  reconcileRemoteBoard,
  acceptRemoteBoard,
  dismissRemoteBoard,
  markBoardSaved,
  applyBoardCommand,
  classifyImportPayload,
  orderImportItems,
  serializeBoardExport,
  type BoardDocument,
  type BoardEditorCommand,
  type BoardEditorState,
  type BoardImportWarning,
  type BoardPersistenceAdapter,
} from '../../domain/boardEditor';
import { convertLegacySubmissionsToModern2 } from '../../utils/legacyMigration';
import { firestoreBoardPersistence } from '../../services/firestore';
import { useConnectionStore } from '../../stores/connectionStore';
import { useUIStore } from '../../stores/uiStore';
import type { EventConfig, EventMeta, TileBounds, TileDefinition } from '../../types';
import { createLogger } from '../../utils/logger';

const log = createLogger('Setup');

export type EditorSyncStatus = 'saved' | 'saving' | 'unsaved' | 'offline';

export interface UseBoardEditorOptions {
  eventId: string;
  events: EventMeta[];
  config: EventConfig;
  tiles: Record<string, TileDefinition>;
  tileOrder: string[];
  isLoaded: boolean;
  isReadOnly: boolean;
  siteAdmin: boolean;
  persistence?: BoardPersistenceAdapter;
}

interface DragGestureState {
  mode: 'move' | 'resize';
  tileId: string;
  origBounds: TileBounds;
  pushedHistory: boolean;
}

const READ_ONLY_COMMANDS = new Set<BoardEditorCommand['type']>([
  'select_tile',
]);

export function useBoardEditor(options: UseBoardEditorOptions) {
  const {
    eventId,
    events,
    config,
    tiles,
    tileOrder,
    isLoaded,
    isReadOnly,
    siteAdmin,
    persistence = firestoreBoardPersistence,
  } = options;

  const isDbConnected = useConnectionStore((s) => s.isDbConnected);
  const addToast = useUIStore((s) => s.addToast);

  const [state, setState] = useState<BoardEditorState>(() =>
    createBoardEditorState(eventId, { config, tiles, tileOrder })
  );
  const [syncStatus, setSyncStatus] = useState<EditorSyncStatus>(
    isDbConnected ? 'saved' : 'offline'
  );
  const [isImporting, setIsImporting] = useState(false);

  const stateRef = useRef<BoardEditorState>(state);
  const autoSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saveInFlightRef = useRef(false);
  const dragGestureRef = useRef<DragGestureState | null>(null);
  const gestureStartVirtualRef = useRef<{ x: number; y: number } | null>(null);
  const metaRef = useRef({
    eventId,
    events,
    isLoaded,
    isReadOnly,
    siteAdmin,
    isDbConnected,
  });

  useEffect(() => {
    metaRef.current = {
      eventId,
      events,
      isLoaded,
      isReadOnly,
      siteAdmin,
      isDbConnected,
    };
  }, [eventId, events, isLoaded, isReadOnly, siteAdmin, isDbConnected]);

  const commitState = useCallback((next: BoardEditorState) => {
    stateRef.current = next;
    setState(next);
  }, []);

  const clearAutoSaveTimer = useCallback(() => {
    if (autoSaveTimerRef.current) {
      clearTimeout(autoSaveTimerRef.current);
      autoSaveTimerRef.current = null;
    }
  }, []);

  const getEnsureMetaOption = useCallback(
    (targetEventId: string) => {
      const { events: evList, siteAdmin: isAdmin } = metaRef.current;
      if (isAdmin && !evList.some((e) => e.id === targetEventId)) {
        return { setAsDefaultIfEmpty: evList.length === 0 };
      }
      return undefined;
    },
    []
  );

  const performSave = useCallback(
    async (
      targetEventId: string,
      docToSave: BoardDocument,
      opts: { showToast?: boolean; isBackgroundFlush?: boolean } = {}
    ): Promise<boolean> => {
      clearAutoSaveTimer();
      if (!opts.isBackgroundFlush) {
        setSyncStatus('saving');
      }
      saveInFlightRef.current = true;
      try {
        await persistence.saveBoard({
          eventId: targetEventId,
          document: docToSave,
          ensureEventMeta: getEnsureMetaOption(targetEventId),
        });
        // Update editor state only if still viewing the same event
        if (stateRef.current.eventId === targetEventId) {
          const next = markBoardSaved(stateRef.current, docToSave);
          commitState(next);
          if (!next.isDirty) {
            setSyncStatus('saved');
          } else {
            setSyncStatus(metaRef.current.isDbConnected ? 'unsaved' : 'offline');
          }
        }
        if (opts.showToast) {
          addToast({
            type: 'success',
            title: 'Board Saved',
            message: 'Event rules and all tiles synced to Firestore.',
          });
        }
        return true;
      } catch (err) {
        log.error('Board save failed:', err);
        if (stateRef.current.eventId === targetEventId) {
          setSyncStatus(metaRef.current.isDbConnected ? 'unsaved' : 'offline');
        }
        if (opts.showToast) {
          addToast({
            type: 'error',
            title: 'Save Failed',
            message: err instanceof Error ? err.message : 'Error saving board.',
          });
        }
        return false;
      } finally {
        saveInFlightRef.current = false;
      }
    },
    [addToast, clearAutoSaveTimer, commitState, getEnsureMetaOption, persistence]
  );

  const scheduleAutoSave = useCallback(() => {
    const meta = metaRef.current;
    if (!meta.isLoaded || meta.isReadOnly) return;
    if (!meta.isDbConnected) {
      clearAutoSaveTimer();
      setSyncStatus('offline');
      return;
    }

    setSyncStatus('unsaved');
    clearAutoSaveTimer();
    autoSaveTimerRef.current = setTimeout(() => {
      const current = stateRef.current;
      const latestMeta = metaRef.current;
      if (!current.isDirty || !latestMeta.isLoaded || latestMeta.isReadOnly) return;
      if (!latestMeta.isDbConnected) {
        setSyncStatus('offline');
        return;
      }
      void performSave(current.eventId, current.document);
    }, 1500);
  }, [clearAutoSaveTimer, performSave]);

  // Reconcile incoming remote snapshots & flush dirty draft on event switch
  const prevEventIdRef = useRef<string>(eventId);
  useEffect(() => {
    const remoteDoc: BoardDocument = { config, tiles, tileOrder };
    if (prevEventIdRef.current !== eventId) {
      const prevState = stateRef.current;
      const prevMeta = metaRef.current;
      clearAutoSaveTimer();
      if (prevState.isDirty && prevMeta.isLoaded && !prevMeta.isReadOnly && prevMeta.isDbConnected) {
        void persistence.saveBoard({
          eventId: prevState.eventId,
          document: prevState.document,
          ensureEventMeta: getEnsureMetaOption(prevState.eventId),
        });
      }
      prevEventIdRef.current = eventId;
      const resetState = createBoardEditorState(eventId, remoteDoc);
      commitState(resetState);
      setSyncStatus(isDbConnected ? 'saved' : 'offline');
      return;
    }

    const next = reconcileRemoteBoard(stateRef.current, eventId, remoteDoc);
    if (next !== stateRef.current) {
      commitState(next);
      if (!next.isDirty && !saveInFlightRef.current) {
        setSyncStatus(isDbConnected ? 'saved' : 'offline');
      }
    }
  }, [
    eventId,
    config,
    tiles,
    tileOrder,
    isDbConnected,
    clearAutoSaveTimer,
    commitState,
    getEnsureMetaOption,
    persistence,
  ]);

  // Update sync badge & resume save when reconnecting online
  useEffect(() => {
    if (!isDbConnected) {
      clearAutoSaveTimer();
      setSyncStatus(stateRef.current.isDirty ? 'offline' : 'offline');
      return;
    }
    if (stateRef.current.isDirty && isLoaded && !isReadOnly) {
      scheduleAutoSave();
    } else if (!saveInFlightRef.current) {
      setSyncStatus('saved');
    }
  }, [isDbConnected, isLoaded, isReadOnly, clearAutoSaveTimer, scheduleAutoSave]);

  // Flush unsaved edits on unmount when online & writable
  useEffect(() => {
    return () => {
      clearAutoSaveTimer();
      const current = stateRef.current;
      const meta = metaRef.current;
      if (current.isDirty && meta.isLoaded && !meta.isReadOnly && meta.isDbConnected) {
        void persistence.saveBoard({
          eventId: current.eventId,
          document: current.document,
          ensureEventMeta: getEnsureMetaOption(current.eventId),
        });
      }
    };
  }, [clearAutoSaveTimer, getEnsureMetaOption, persistence]);

  // Warn before closing tab only while unsaved or actively saving
  useEffect(() => {
    if (!state.isDirty && syncStatus !== 'saving') return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [state.isDirty, syncStatus]);

  const dispatch = useCallback(
    (command: BoardEditorCommand, options?: { skipAutoSave?: boolean; silent?: boolean }) => {
      if (isReadOnly && !READ_ONLY_COMMANDS.has(command.type)) {
        return { ok: false as const, error: 'Archived events are read-only.', state: stateRef.current };
      }

      const result = applyBoardCommand(stateRef.current, command);
      if (!result.ok) {
        if (!options?.silent) {
          addToast({ type: 'error', title: 'Invalid Action', message: result.error });
        }
        return result;
      }

      commitState(result.state);
      if (
        !options?.skipAutoSave &&
        !READ_ONLY_COMMANDS.has(command.type) &&
        result.state.isDirty
      ) {
        scheduleAutoSave();
      } else if (!result.state.isDirty && !saveInFlightRef.current) {
        clearAutoSaveTimer();
        setSyncStatus(metaRef.current.isDbConnected ? 'saved' : 'offline');
      }
      return result;
    },
    [addToast, clearAutoSaveTimer, commitState, isReadOnly, scheduleAutoSave]
  );

  // Undo / Redo keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (isReadOnly) return;
      const targetTag = (e.target as HTMLElement)?.tagName?.toLowerCase();
      if (targetTag === 'input' || targetTag === 'textarea' || targetTag === 'select') return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) dispatch({ type: 'redo' });
        else dispatch({ type: 'undo' });
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        dispatch({ type: 'redo' });
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [dispatch, isReadOnly]);

  const saveNow = useCallback(async () => {
    if (isReadOnly) {
      addToast({
        type: 'warning',
        title: 'Archived',
        message: 'Archived events are read-only.',
      });
      return;
    }
    if (!isDbConnected) {
      setSyncStatus('offline');
      addToast({
        type: 'warning',
        title: 'Offline',
        message: 'Edits are kept in your local draft until Firebase reconnects.',
      });
      return;
    }
    await performSave(stateRef.current.eventId, stateRef.current.document, {
      showToast: true,
    });
  }, [addToast, isDbConnected, isReadOnly, performSave]);

  const acceptRemote = useCallback(() => {
    clearAutoSaveTimer();
    const next = acceptRemoteBoard(stateRef.current);
    commitState(next);
    setSyncStatus(metaRef.current.isDbConnected ? 'saved' : 'offline');
  }, [clearAutoSaveTimer, commitState]);

  const dismissRemote = useCallback(() => {
    commitState(dismissRemoteBoard(stateRef.current));
  }, [commitState]);

  const importUnified = useCallback(
    async (items: Array<{ name: string; rawInput: string }>): Promise<boolean> => {
      if (isReadOnly) return false;
      const nonEmpty = items.filter((item) => item.rawInput.trim().length > 0);
      if (nonEmpty.length === 0) {
        addToast({
          type: 'warning',
          title: 'No Import Data Provided',
          message: 'Choose one or more JSON/CSV files or paste contents before importing.',
        });
        return false;
      }

      const classified = orderImportItems(
        nonEmpty.map((item) => classifyImportPayload(item.rawInput, item.name))
      );

      const invalid = classified.find((item) => item.kind === 'unknown');
      if (invalid) {
        addToast({
          type: 'error',
          title: `Unrecognized File: ${invalid.name}`,
          message: invalid.error || 'Format not recognized.',
        });
        return false;
      }

      const boardItems = classified.filter((item) => item.kind !== 'legacy_1_0_submissions');
      const submissionItems = classified.filter((item) => item.kind === 'legacy_1_0_submissions');

      if (boardItems.length === 0 && !metaRef.current.isDbConnected) {
        addToast({
          type: 'warning',
          title: 'Offline',
          message: 'Importing submissions requires an active Firebase connection.',
        });
        return false;
      }

      setIsImporting(true);
      try {
        let anyBoardConfigImported = false;
        let anyBoardTilesImported = false;
        const warnings: BoardImportWarning[] = [];

        for (const item of boardItems) {
          const res = dispatch({ type: 'import_board', rawInput: item.rawInput }, { skipAutoSave: true });
          if (!res.ok) return false;
          if (item.kind === 'legacy_1_0_config') anyBoardConfigImported = true;
          if (item.kind === 'legacy_1_0_tiles') anyBoardTilesImported = true;
          if (item.kind === 'modern_2_0_board') {
            anyBoardConfigImported = true;
            anyBoardTilesImported = true;
          }
          if (res.warnings && res.warnings.length > 0) {
            warnings.push(...res.warnings);
          }
        }

        if (boardItems.length > 0 && warnings.length > 0) {
          commitState({ ...stateRef.current, lastImportWarnings: warnings });
        }

        if (boardItems.length > 0) {
          if (!metaRef.current.isDbConnected) {
            setSyncStatus('offline');
            addToast({
              type: 'warning',
              title: 'Board Imported to Local Draft',
              message:
                submissionItems.length > 0
                  ? 'Offline — board saved to local draft; reconnect to import submissions.'
                  : 'Offline — changes will sync when Firebase reconnects.',
            });
            return submissionItems.length === 0;
          }

          const saved = await performSave(stateRef.current.eventId, stateRef.current.document);
          if (!saved) return false;
        }

        let totalSubs = 0;
        let totalTeams = 0;
        let totalLegacyUsers = 0;

        for (const item of submissionItems) {
          const current = stateRef.current;
          const parsed = convertLegacySubmissionsToModern2(
            item.rawInput,
            current.eventId,
            current.document.tiles,
            current.document.config.scoreOnVerifiedOnly
          );
          const ensureMeta = getEnsureMetaOption(current.eventId);
          const summary = await persistence.importLegacySubmissions({
            eventId: current.eventId,
            result: parsed,
            ensureEventMeta: ensureMeta
              ? {
                  config: current.document.config,
                  setAsDefaultIfEmpty: ensureMeta.setAsDefaultIfEmpty,
                }
              : undefined,
          });
          totalSubs += summary.submissionCount;
          totalTeams = Math.max(totalTeams, summary.teamCount);
          totalLegacyUsers += summary.legacyUserCount;
        }

        let recalculated = false;
        if (
          anyBoardTilesImported &&
          submissionItems.length === 0 &&
          metaRef.current.isDbConnected &&
          persistence.recalculateEventProgress
        ) {
          await persistence.recalculateEventProgress(stateRef.current.eventId);
          recalculated = true;
        }

        const summaryParts: string[] = [];
        if (anyBoardConfigImported) {
          summaryParts.push(`config "${stateRef.current.document.config.pageTitle}"`);
        }
        if (anyBoardTilesImported) {
          summaryParts.push(`${stateRef.current.document.tileOrder.length} tiles`);
        }
        if (submissionItems.length > 0) {
          summaryParts.push(
            `${totalSubs} submissions (${totalTeams} teams, ${totalLegacyUsers} legacy players)`
          );
        }
        if (recalculated) {
          summaryParts.push('team scores recalculated');
        }
        if (warnings.length > 0) {
          summaryParts.push(`${warnings.length} prerequisite warning(s)`);
        }

        addToast({
          type: warnings.length > 0 ? 'warning' : 'success',
          title: 'Import Complete',
          message: `Imported ${summaryParts.join(', ')} into "${stateRef.current.eventId}".`,
        });
        return true;
      } catch (err) {
        log.error('Unified import failed:', err);
        addToast({
          type: 'error',
          title: 'Import Failed',
          message: err instanceof Error ? err.message : 'Error importing files.',
        });
        return false;
      } finally {
        setIsImporting(false);
      }
    },
    [addToast, commitState, dispatch, getEnsureMetaOption, isReadOnly, performSave, persistence]
  );

  const exportBoard = useCallback(() => {
    const current = stateRef.current;
    const blob = new Blob([serializeBoardExport(current.document)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(current.document.config.pageTitle || current.eventId)
      .toLowerCase()
      .replace(/\s+/g, '_')}_board_2.0.json`;
    a.click();
    URL.revokeObjectURL(url);
  }, []);

  // Drag-to-move & Resize gesture handlers
  const startTileDrag = useCallback(
    (tile: TileDefinition, isDragLocked: boolean) => {
      if (isDragLocked || isReadOnly) return;
      dispatch({ type: 'select_tile', tileId: tile.id }, { skipAutoSave: true });
      dragGestureRef.current = {
        mode: 'move',
        tileId: tile.id,
        origBounds: { ...tile.bounds },
        pushedHistory: false,
      };
      gestureStartVirtualRef.current = null;
    },
    [dispatch, isReadOnly]
  );

  const startTileResize = useCallback(
    (tile: TileDefinition, isDragLocked: boolean) => {
      if (isDragLocked || isReadOnly) return;
      dragGestureRef.current = {
        mode: 'resize',
        tileId: tile.id,
        origBounds: { ...tile.bounds },
        pushedHistory: false,
      };
      gestureStartVirtualRef.current = null;
    },
    [isReadOnly]
  );

  const handleCanvasPointerMove = useCallback(
    (coords: { x: number; y: number }) => {
      const g = dragGestureRef.current;
      if (!g) return;
      if (!gestureStartVirtualRef.current) {
        gestureStartVirtualRef.current = coords;
        return;
      }
      const dx = Math.round(coords.x - gestureStartVirtualRef.current.x);
      const dy = Math.round(coords.y - gestureStartVirtualRef.current.y);
      if (Math.abs(dx) < 2 && Math.abs(dy) < 2) return;

      if (!g.pushedHistory) {
        dispatch({ type: 'begin_drag_snapshot' }, { skipAutoSave: true });
        g.pushedHistory = true;
      }
      dispatch(
        {
          type: 'apply_drag_gesture',
          tileId: g.tileId,
          mode: g.mode,
          origBounds: g.origBounds,
          dx,
          dy,
        },
        { skipAutoSave: true }
      );
    },
    [dispatch]
  );

  const handleCanvasPointerUp = useCallback(() => {
    if (dragGestureRef.current?.pushedHistory) {
      scheduleAutoSave();
    }
    dragGestureRef.current = null;
    gestureStartVirtualRef.current = null;
  }, [scheduleAutoSave]);

  return {
    state,
    syncStatus,
    isImporting,
    dispatch,
    saveNow,
    acceptRemote,
    dismissRemote,
    importUnified,
    exportBoard,
    startTileDrag,
    startTileResize,
    handleCanvasPointerMove,
    handleCanvasPointerUp,
  };
}
