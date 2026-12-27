import { useState, useEffect, useRef, useCallback } from 'react';
import {
  cloneBoardDocument,
  createBoardEditorState,
  hydrateBoardCanvasMeta,
  reconcileRemoteBoard,
  acceptRemoteBoard,
  dismissRemoteBoard,
  markBoardSaved,
  applyBoardCommand,
  type BoardCanvasMeta,
  type BoardDocument,
  type BoardEditorCommand,
  type BoardEditorState,
  type BoardImportWarning,
  type BoardPersistenceAdapter,
} from '../../domain/boardEditor';
import { firestoreBoardPersistence } from '../../services/firestore/board';
import { useConnectionStore } from '../../stores/connectionStore';
import { useUIStore } from '../../stores/uiStore';
import type { EventConfig, EventMeta, TileBounds, TileDefinition } from '../../types';
import {
  classifyFirestoreError,
  type ClassifiedFirestoreError,
} from '../../utils/firestoreErrors';
import { createLogger } from '../../utils/logger';

const log = createLogger('Setup');
const AUTO_SAVE_DEBOUNCE_MS = 3500;

export type EditorSyncStatus = 'saved' | 'saving' | 'unsaved' | 'offline' | 'error';

export interface SavedPrivateConfigPayload {
  boardImageUrl: string | null;
  boardImageLowResUrl: string | null;
  rulesUrl: string | null;
  recapUrl: string | null;
}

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
  onSavedPrivateConfig?: (eventId: string, privateConfig: SavedPrivateConfigPayload) => void;
}

interface DragGestureState {
  mode: 'move' | 'resize';
  tileId: string;
  origBounds: TileBounds;
  pushedHistory: boolean;
}

const READ_ONLY_COMMANDS = new Set<BoardEditorCommand['type']>([
  'select_tile',
  'select_board',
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
    onSavedPrivateConfig,
  } = options;

  const isDbConnected = useConnectionStore((s) => s.isDbConnected);
  const addToast = useUIStore((s) => s.addToast);

  const [state, setState] = useState<BoardEditorState>(() =>
    createBoardEditorState(eventId, { config, tiles, tileOrder })
  );
  const [syncStatus, setSyncStatus] = useState<EditorSyncStatus>(
    isDbConnected ? 'saved' : 'offline'
  );
  const [saveError, setSaveError] = useState<ClassifiedFirestoreError | null>(null);

  const stateRef = useRef<BoardEditorState>(state);
  const lastSavedDocRef = useRef<BoardDocument | null>(null);
  const onSavedPrivateConfigRef = useRef(onSavedPrivateConfig);
  const autoSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saveInFlightRef = useRef(false);
  const lastAutoSaveErrorToastAtRef = useRef(0);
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
    onSavedPrivateConfigRef.current = onSavedPrivateConfig;
  }, [onSavedPrivateConfig]);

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

  const getEnsureMetaOption = useCallback((targetEventId: string) => {
    const { events: evList, siteAdmin: isAdmin } = metaRef.current;
    if (isAdmin && !evList.some((e) => e.id === targetEventId)) {
      return { setAsDefaultIfEmpty: evList.length === 0 };
    }
    return undefined;
  }, []);

  const getCurrentDocument = useCallback((): BoardDocument => {
    return stateRef.current.document;
  }, []);

  const syncSavedBoardDraft = useCallback(
    (targetEventId: string, savedDoc: BoardDocument) => {
      if (stateRef.current.eventId !== targetEventId) return;
      lastSavedDocRef.current = cloneBoardDocument(savedDoc);
      // Sync private config fields synchronously BEFORE clearing isDirty so an
      // intermediate config/main snapshot (rulesUrl: null) cannot wipe the draft.
      onSavedPrivateConfigRef.current?.(targetEventId, {
        boardImageUrl: savedDoc.config.boardImageUrl ?? null,
        boardImageLowResUrl: savedDoc.config.boardImageLowResUrl ?? null,
        rulesUrl: savedDoc.config.rulesUrl ?? null,
        recapUrl: savedDoc.config.recapUrl ?? null,
      });
      setSaveError(null);
      const next = markBoardSaved(stateRef.current, savedDoc);
      commitState(next);
      if (!next.isDirty) {
        setSyncStatus('saved');
      } else {
        setSyncStatus(metaRef.current.isDbConnected ? 'unsaved' : 'offline');
      }
    },
    [commitState]
  );

  const performSave = useCallback(
    async (
      targetEventId: string,
      docToSave: BoardDocument,
      opts: {
        showToast?: boolean;
        isBackgroundFlush?: boolean;
        forceFullSave?: boolean;
      } = {}
    ): Promise<boolean> => {
      clearAutoSaveTimer();
      if (!opts.isBackgroundFlush) {
        setSyncStatus('saving');
        setSaveError(null);
      }
      saveInFlightRef.current = true;
      try {
        const existingEventMeta =
          metaRef.current.events.find((e) => e.id === targetEventId) ?? undefined;
        await persistence.saveBoard({
          eventId: targetEventId,
          document: docToSave,
          previousDocument: opts.forceFullSave ? undefined : lastSavedDocRef.current,
          existingEventMeta,
          ensureEventMeta: getEnsureMetaOption(targetEventId),
        });
        syncSavedBoardDraft(targetEventId, docToSave);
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
        const classified = classifyFirestoreError(err);
        useConnectionStore.getState().reportFirestoreError(err);
        if (stateRef.current.eventId === targetEventId) {
          setSaveError(classified);
          setSyncStatus(metaRef.current.isDbConnected ? 'error' : 'offline');
        }
        if (!opts.isBackgroundFlush) {
          const now = Date.now();
          const shouldToast =
            Boolean(opts.showToast) || now - lastAutoSaveErrorToastAtRef.current >= 8000;
          if (shouldToast) {
            if (!opts.showToast) {
              lastAutoSaveErrorToastAtRef.current = now;
            }
            addToast({
              type: 'error',
              title: opts.showToast ? `Save Failed — ${classified.title}` : classified.title,
              message: classified.message,
            });
          }
        }
        return false;
      } finally {
        saveInFlightRef.current = false;
      }
    },
    [
      addToast,
      clearAutoSaveTimer,
      getEnsureMetaOption,
      persistence,
      syncSavedBoardDraft,
    ]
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
    }, AUTO_SAVE_DEBOUNCE_MS);
  }, [clearAutoSaveTimer, performSave]);

  // Reconcile incoming remote snapshots & flush dirty draft on event switch
  const prevEventIdRef = useRef<string>(eventId);
  const hydratedMultiBoardEventRef = useRef<string | null>(null);
  useEffect(() => {
    const remoteDoc: BoardDocument = { config, tiles, tileOrder };
    if (prevEventIdRef.current !== eventId) {
      const prevState = stateRef.current;
      const prevMeta = metaRef.current;
      clearAutoSaveTimer();
      if (
        prevState.isDirty &&
        prevMeta.isLoaded &&
        !prevMeta.isReadOnly &&
        prevMeta.isDbConnected
      ) {
        const prevEventMeta =
          prevMeta.events.find((e) => e.id === prevState.eventId) ?? undefined;
        void persistence.saveBoard({
          eventId: prevState.eventId,
          document: prevState.document,
          previousDocument: lastSavedDocRef.current,
          existingEventMeta: prevEventMeta,
          ensureEventMeta: getEnsureMetaOption(prevState.eventId),
        });
      }
      prevEventIdRef.current = eventId;
      hydratedMultiBoardEventRef.current = null;
      lastSavedDocRef.current = null;
      setSaveError(null);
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

  // Hydrate per-board real artwork/dimensions for multi-board events once on load
  const isMultiBoard = Boolean(config.boards && config.boards.length > 1);
  useEffect(() => {
    if (!isLoaded || !isMultiBoard) return;
    if (hydratedMultiBoardEventRef.current === eventId) return;
    hydratedMultiBoardEventRef.current = eventId;
    let cancelled = false;
    void persistence
      .listBoardDocs(eventId)
      .then((docs) => {
        if (cancelled || docs.length === 0) return;
        const metaById: Record<string, BoardCanvasMeta> = {};
        for (const d of docs) {
          metaById[d.id] = {
            boardImageUrl: d.boardImageUrl ?? null,
            boardImageLowResUrl: d.boardImageLowResUrl ?? null,
            canvasBackgroundColor: d.canvasBackgroundColor ?? null,
            virtualWidth: d.virtualWidth || 3000,
            virtualHeight: d.virtualHeight || 2000,
          };
        }
        const hydratedState = hydrateBoardCanvasMeta(stateRef.current, metaById);
        if (!stateRef.current.isDirty) {
          lastSavedDocRef.current = cloneBoardDocument(hydratedState.document);
        }
        commitState(hydratedState);
      })
      .catch((err) => {
        log.warn(`Could not hydrate per-board canvas metadata for [${eventId}]:`, err);
      });
    return () => {
      cancelled = true;
    };
  }, [eventId, isLoaded, isMultiBoard, commitState, persistence]);

  // Update sync badge & resume save when reconnecting online
  useEffect(() => {
    if (!isDbConnected) {
      clearAutoSaveTimer();
      setSyncStatus('offline');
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
        const currentEventMeta =
          meta.events.find((e) => e.id === current.eventId) ?? undefined;
        void persistence.saveBoard({
          eventId: current.eventId,
          document: current.document,
          previousDocument: lastSavedDocRef.current,
          existingEventMeta: currentEventMeta,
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
        return {
          ok: false as const,
          error: 'Archived events are read-only.',
          state: stateRef.current,
        };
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

  const applyCheckpointBoardUpdate = useCallback(
    (params: {
      eventId: string;
      document: BoardDocument;
      hasTiles: boolean;
      boardWarnings: BoardImportWarning[];
      boardSaved: boolean;
    }) => {
      if (stateRef.current.eventId !== params.eventId) return;
      clearAutoSaveTimer();
      dispatch(
        {
          type: 'apply_imported_board',
          document: params.document,
          hasTiles: params.hasTiles,
          warnings: params.boardWarnings,
        },
        { skipAutoSave: true, silent: true }
      );
      if (params.boardSaved) {
        syncSavedBoardDraft(params.eventId, params.document);
      } else {
        lastSavedDocRef.current = null;
        setSyncStatus('offline');
      }
    },
    [clearAutoSaveTimer, dispatch, syncSavedBoardDraft]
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
      forceFullSave: true,
    });
  }, [addToast, isDbConnected, isReadOnly, performSave]);

  const clearSaveError = useCallback(() => {
    setSaveError(null);
  }, []);

  const acceptRemote = useCallback(() => {
    clearAutoSaveTimer();
    lastSavedDocRef.current = null;
    setSaveError(null);
    const next = acceptRemoteBoard(stateRef.current);
    commitState(next);
    setSyncStatus(metaRef.current.isDbConnected ? 'saved' : 'offline');
  }, [clearAutoSaveTimer, commitState]);

  const dismissRemote = useCallback(() => {
    commitState(dismissRemoteBoard(stateRef.current));
  }, [commitState]);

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
    saveError,
    clearSaveError,
    dispatch,
    saveNow,
    acceptRemote,
    dismissRemote,
    clearAutoSaveTimer,
    getEnsureMetaOption,
    getCurrentDocument,
    applyCheckpointBoardUpdate,
    startTileDrag,
    startTileResize,
    handleCanvasPointerMove,
    handleCanvasPointerUp,
  };
}
