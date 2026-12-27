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
  type BoardPersistenceAdapter,
} from '../../domain/boardEditor';
import {
  buildCheckpointFilename,
  buildEventCheckpoint,
  collectCandidateUserUids,
  executeCheckpointImport,
  planCheckpointImport,
  sectionsRequireOnline,
  serializeEventCheckpoint,
  type CheckpointImportActor,
  type CheckpointImportMode,
  type CheckpointImportPlan,
  type CheckpointPersistenceAdapter,
  type CheckpointSectionKey,
  type CheckpointTargetState,
  type ParsedEventCheckpoint,
} from '../../domain/eventCheckpoint';
import {
  firestoreBoardPersistence,
  listBoardDocs,
} from '../../services/firestore/board';
import { firestoreCheckpointPersistence } from '../../services/firestore/checkpoint';
import { useConnectionStore } from '../../stores/connectionStore';
import { useUIStore } from '../../stores/uiStore';
import type { EventConfig, EventMeta, EventStatus, TileBounds, TileDefinition } from '../../types';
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
  eventStatus: EventStatus;
  events: EventMeta[];
  config: EventConfig;
  tiles: Record<string, TileDefinition>;
  tileOrder: string[];
  isLoaded: boolean;
  isReadOnly: boolean;
  siteAdmin: boolean;
  actor: CheckpointImportActor | null;
  persistence?: BoardPersistenceAdapter;
  checkpointPersistence?: CheckpointPersistenceAdapter;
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

export interface ImportCheckpointParams {
  checkpoint: ParsedEventCheckpoint;
  sections: CheckpointSectionKey[];
  mode: CheckpointImportMode;
  includeStaffRoles: boolean;
  sourceLabel?: string;
  prefetchedTargetState?: CheckpointTargetState;
}

export interface CompletedImportSummary {
  completedAt: number;
  sourceLabel: string;
  eventId: string;
  mode: CheckpointImportMode;
  boardSaved: boolean;
  recalculated: boolean;
  items: string[];
  warningCount: number;
}

export interface PrepareCheckpointPreviewParams {
  checkpoint: ParsedEventCheckpoint;
  sections: CheckpointSectionKey[];
  mode: CheckpointImportMode;
  includeStaffRoles: boolean;
  prefetchedTargetState?: CheckpointTargetState;
}

export interface PreparedCheckpointPreview {
  plan: CheckpointImportPlan;
  targetState: CheckpointTargetState;
}

export function useBoardEditor(options: UseBoardEditorOptions) {
  const {
    eventId,
    eventStatus,
    events,
    config,
    tiles,
    tileOrder,
    isLoaded,
    isReadOnly,
    siteAdmin,
    actor,
    persistence = firestoreBoardPersistence,
    checkpointPersistence = firestoreCheckpointPersistence,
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
  const [isExporting, setIsExporting] = useState(false);
  const [isImporting, setIsImporting] = useState(false);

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
    eventStatus,
    events,
    isLoaded,
    isReadOnly,
    siteAdmin,
    actor,
    isDbConnected,
  });

  useEffect(() => {
    onSavedPrivateConfigRef.current = onSavedPrivateConfig;
  }, [onSavedPrivateConfig]);

  useEffect(() => {
    metaRef.current = {
      eventId,
      eventStatus,
      events,
      isLoaded,
      isReadOnly,
      siteAdmin,
      actor,
      isDbConnected,
    };
  }, [eventId, eventStatus, events, isLoaded, isReadOnly, siteAdmin, actor, isDbConnected]);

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
        // Update editor state only if still viewing the same event
        if (stateRef.current.eventId === targetEventId) {
          lastSavedDocRef.current = cloneBoardDocument(docToSave);
          // Sync private config fields synchronously BEFORE clearing isDirty so an
          // intermediate config/main snapshot (rulesUrl: null) cannot wipe the draft.
          onSavedPrivateConfigRef.current?.(targetEventId, {
            boardImageUrl: docToSave.config.boardImageUrl ?? null,
            boardImageLowResUrl: docToSave.config.boardImageLowResUrl ?? null,
            rulesUrl: docToSave.config.rulesUrl ?? null,
            recapUrl: docToSave.config.recapUrl ?? null,
          });
          setSaveError(null);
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
    }, AUTO_SAVE_DEBOUNCE_MS);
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
  const hydratedMultiBoardEventRef = useRef<string | null>(null);
  const isMultiBoard = Boolean(config.boards && config.boards.length > 1);
  useEffect(() => {
    if (!isLoaded || !isMultiBoard) return;
    if (hydratedMultiBoardEventRef.current === eventId) return;
    hydratedMultiBoardEventRef.current = eventId;
    let cancelled = false;
    void listBoardDocs(eventId)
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
  }, [eventId, isLoaded, isMultiBoard, commitState]);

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

  const resolveActor = useCallback((): CheckpointImportActor => {
    const currentActor = metaRef.current.actor;
    if (currentActor) return currentActor;
    return {
      uid: 'unknown_admin',
      discordId: 'unknown_admin',
      displayName: 'Event Admin',
      isSiteAdmin: metaRef.current.siteAdmin,
    };
  }, []);

  const exportCheckpoint = useCallback(
    async (sections: CheckpointSectionKey[]): Promise<boolean> => {
      if (sections.length === 0) {
        addToast({
          type: 'warning',
          title: 'No Sections Selected',
          message: 'Select at least one section to export.',
        });
        return false;
      }

      const current = stateRef.current;
      const meta = metaRef.current;
      if (sectionsRequireOnline(sections) && !meta.isDbConnected) {
        addToast({
          type: 'warning',
          title: 'Offline',
          message:
            'Exporting teams, members, or progress requires an active Firebase connection.',
        });
        return false;
      }

      setIsExporting(true);
      try {
        const snapshot =
          meta.isDbConnected &&
          (sectionsRequireOnline(sections) || sections.includes('boards'))
            ? await checkpointPersistence.readEventSnapshot(current.eventId, sections)
            : {};

        const payload = buildEventCheckpoint({
          eventId: current.eventId,
          document: current.document,
          sections,
          snapshot,
        });

        const filename = buildCheckpointFilename(
          current.document.config.pageTitle || current.eventId,
          payload.sections
        );

        const blob = new Blob([serializeEventCheckpoint(payload)], {
          type: 'application/json',
        });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        a.click();
        URL.revokeObjectURL(url);

        const parts: string[] = [];
        if (payload.config) parts.push('config');
        if (payload.tiles) parts.push(`${Object.keys(payload.tiles).length} tiles`);
        if (payload.teams) parts.push(`${payload.teams.length} teams`);
        if (payload.members) parts.push(`${payload.members.length} members`);
        if (payload.submissions) parts.push(`${payload.submissions.length} submissions`);
        if (payload.adjustments && payload.adjustments.length > 0) {
          parts.push(`${payload.adjustments.length} adjustments`);
        }

        addToast({
          type: 'success',
          title: 'v2.1 Export Downloaded',
          message: `Saved ${filename} (${parts.join(', ')}).`,
        });
        return true;
      } catch (err) {
        log.error('Checkpoint export failed:', err);
        addToast({
          type: 'error',
          title: 'Export Failed',
          message: err instanceof Error ? err.message : 'Unable to export event checkpoint.',
        });
        return false;
      } finally {
        setIsExporting(false);
      }
    },
    [addToast, checkpointPersistence]
  );

  const prepareCheckpointPreview = useCallback(
    async (
      params: PrepareCheckpointPreviewParams
    ): Promise<PreparedCheckpointPreview | null> => {
      const current = stateRef.current;
      const meta = metaRef.current;
      const needsOnline = sectionsRequireOnline(params.sections);

      if (needsOnline && !meta.isDbConnected) {
        return null;
      }

      const targetState: CheckpointTargetState = params.prefetchedTargetState
        ? params.prefetchedTargetState
        : needsOnline
          ? await checkpointPersistence.readTargetState(current.eventId, {
              sections: params.sections,
              candidateUserUids: collectCandidateUserUids(params.checkpoint, params.sections),
            })
          : {
              teams: [],
              members: [],
              submissions: [],
              adjustments: [],
              teamAccessDocs: [],
              existingUserUids: new Set<string>(),
            };

      const plan = planCheckpointImport({
        eventId: current.eventId,
        eventStatus: meta.eventStatus,
        currentDocument: current.document,
        existingTarget: targetState,
        checkpoint: params.checkpoint,
        options: {
          sections: params.sections,
          mode: params.mode,
          includeStaffRoles: params.includeStaffRoles,
          actor: resolveActor(),
        },
      });

      return { plan, targetState };
    },
    [checkpointPersistence, resolveActor]
  );

  const importCheckpoint = useCallback(
    async (params: ImportCheckpointParams): Promise<CompletedImportSummary | null> => {
      if (isReadOnly) return null;
      const current = stateRef.current;
      const meta = metaRef.current;
      const sourceLabel =
        params.sourceLabel?.trim() ||
        params.checkpoint.sourceEventTitle ||
        params.checkpoint.sourceEventId ||
        'Checkpoint JSON';

      setIsImporting(true);
      clearAutoSaveTimer();
      try {
        const res = await executeCheckpointImport({
          eventId: current.eventId,
          eventStatus: meta.eventStatus,
          currentDocument: current.document,
          checkpoint: params.checkpoint,
          sections: params.sections,
          mode: params.mode,
          includeStaffRoles: params.includeStaffRoles,
          actor: resolveActor(),
          isOnline: meta.isDbConnected,
          ensureEventMeta: getEnsureMetaOption(current.eventId),
          persistence: checkpointPersistence,
          prefetchedTargetState: params.prefetchedTargetState,
        });

        if (!res.ok) {
          if (
            res.boardSaved &&
            res.document &&
            stateRef.current.eventId === current.eventId
          ) {
            lastSavedDocRef.current = cloneBoardDocument(res.document);
            onSavedPrivateConfigRef.current?.(current.eventId, {
              boardImageUrl: res.document.config.boardImageUrl ?? null,
              boardImageLowResUrl: res.document.config.boardImageLowResUrl ?? null,
              rulesUrl: res.document.config.rulesUrl ?? null,
              recapUrl: res.document.config.recapUrl ?? null,
            });
            dispatch(
              {
                type: 'apply_imported_board',
                document: res.document,
                hasTiles: Boolean(res.hasTiles),
                warnings: res.boardWarnings ?? [],
              },
              { skipAutoSave: true, silent: true }
            );
            commitState(markBoardSaved(stateRef.current, res.document));
            setSyncStatus('saved');
          }
          addToast({
            type:
              res.code === 'empty' || res.code === 'offline' || res.code === 'read_only'
                ? 'warning'
                : 'error',
            title: res.title,
            message: res.error,
          });
          return null;
        }

        if (res.document && stateRef.current.eventId === current.eventId) {
          if (res.boardSaved) {
            lastSavedDocRef.current = cloneBoardDocument(res.document);
            onSavedPrivateConfigRef.current?.(current.eventId, {
              boardImageUrl: res.document.config.boardImageUrl ?? null,
              boardImageLowResUrl: res.document.config.boardImageLowResUrl ?? null,
              rulesUrl: res.document.config.rulesUrl ?? null,
              recapUrl: res.document.config.recapUrl ?? null,
            });
          } else {
            lastSavedDocRef.current = null;
          }
          dispatch(
            {
              type: 'apply_imported_board',
              document: res.document,
              hasTiles: res.hasTiles,
              warnings: res.boardWarnings,
            },
            { skipAutoSave: true, silent: true }
          );

          if (res.boardSaved) {
            commitState(markBoardSaved(stateRef.current, res.document));
            setSyncStatus('saved');
          } else {
            setSyncStatus('offline');
            addToast({
              type: 'warning',
              title: 'Board Imported to Local Draft',
              message: 'Offline — changes will sync when Firebase reconnects.',
            });
            const offlineItems: string[] = [];
            if (res.plan.hasConfigChange) {
              offlineItems.push(
                `Config "${res.document.config.pageTitle ?? current.eventId}"`
              );
            }
            if (res.plan.hasBoardsChange) {
              offlineItems.push(`${res.document.tileOrder.length} tile(s)`);
            }
            return {
              completedAt: Date.now(),
              sourceLabel,
              eventId: current.eventId,
              mode: params.mode,
              boardSaved: false,
              recalculated: false,
              items: offlineItems,
              warningCount: res.warnings.length,
            };
          }
        }

        const { plan } = res;
        const summaryParts: string[] = [];
        if (plan.hasConfigChange) {
          summaryParts.push(`config "${plan.nextBoardDocument?.config.pageTitle ?? current.eventId}"`);
        }
        if (plan.hasBoardsChange) {
          summaryParts.push(`${plan.nextBoardDocument?.tileOrder.length ?? 0} tiles`);
        }
        if (plan.sections.includes('teams')) {
          summaryParts.push(
            `${plan.diff.teams.add + plan.diff.teams.update} team(s)` +
              (plan.diff.teams.remove > 0 ? `, -${plan.diff.teams.remove} removed` : '')
          );
        }
        if (plan.sections.includes('members')) {
          summaryParts.push(
            `${plan.diff.members.add + plan.diff.members.update} member(s)` +
              (plan.diff.members.remove > 0 ? `, -${plan.diff.members.remove} removed` : '')
          );
        }
        if (plan.sections.includes('progress')) {
          summaryParts.push(
            `${plan.submissionsToUpsert.length} submission(s)` +
              (plan.adjustmentsToCreate.length > 0
                ? `, ${plan.adjustmentsToCreate.length} new adjustment(s)`
                : '') +
              (plan.diff.progress.remove > 0
                ? `, -${plan.diff.progress.remove} removed`
                : '') +
              (plan.diff.progress.revoke > 0
                ? `, ${plan.diff.progress.revoke} revoked`
                : '')
          );
        }
        if (res.recalculated) {
          summaryParts.push('scores recalculated');
        }
        if (res.warnings.length > 0) {
          summaryParts.push(`${res.warnings.length} warning(s)`);
        }

        addToast({
          type: res.warnings.length > 0 ? 'warning' : 'success',
          title: 'Checkpoint Import Complete',
          message: `Imported ${summaryParts.join(', ')} into "${current.eventId}".`,
        });
        return {
          completedAt: Date.now(),
          sourceLabel,
          eventId: current.eventId,
          mode: params.mode,
          boardSaved: res.boardSaved,
          recalculated: res.recalculated,
          items: summaryParts.filter((p) => !p.endsWith('warning(s)')),
          warningCount: res.warnings.length,
        };
      } catch (err) {
        log.error('Checkpoint import failed:', err);
        addToast({
          type: 'error',
          title: 'Import Failed',
          message: err instanceof Error ? err.message : 'Error importing checkpoint.',
        });
        return null;
      } finally {
        setIsImporting(false);
      }
    },
    [
      addToast,
      checkpointPersistence,
      clearAutoSaveTimer,
      commitState,
      dispatch,
      getEnsureMetaOption,
      isReadOnly,
      resolveActor,
    ]
  );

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
    isExporting,
    isImporting,
    dispatch,
    saveNow,
    acceptRemote,
    dismissRemote,
    exportCheckpoint,
    prepareCheckpointPreview,
    importCheckpoint,
    startTileDrag,
    startTileResize,
    handleCanvasPointerMove,
    handleCanvasPointerUp,
  };
}
