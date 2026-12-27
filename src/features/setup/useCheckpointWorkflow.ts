import { useCallback, useEffect, useRef, useState } from 'react';
import type { BoardDocument, BoardImportWarning } from '../../domain/boardEditor';
import {
  buildCheckpointFilename,
  buildCheckpointImportSummary,
  buildEventCheckpoint,
  collectCandidateUserUids,
  executeCheckpointImport,
  formatCheckpointExportSummary,
  planCheckpointImport,
  sectionsRequireOnline,
  serializeEventCheckpoint,
  type CheckpointImportActor,
  type CheckpointImportMode,
  type CheckpointImportPlan,
  type CheckpointPersistenceAdapter,
  type CheckpointSectionKey,
  type CheckpointTargetState,
  type CompletedImportSummary,
  type ParsedEventCheckpoint,
} from '../../domain/eventCheckpoint';
import { firestoreCheckpointPersistence } from '../../services/firestore/checkpoint';
import { useConnectionStore } from '../../stores/connectionStore';
import { useUIStore } from '../../stores/uiStore';
import type { EventStatus } from '../../types';
import { createLogger } from '../../utils/logger';

const log = createLogger('Setup');

export interface ImportCheckpointParams {
  checkpoint: ParsedEventCheckpoint;
  sections: CheckpointSectionKey[];
  mode: CheckpointImportMode;
  includeStaffRoles: boolean;
  sourceLabel?: string;
  prefetchedTargetState?: CheckpointTargetState;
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

export interface UseCheckpointWorkflowOptions {
  eventId: string;
  eventStatus: EventStatus;
  isReadOnly: boolean;
  siteAdmin: boolean;
  actor: CheckpointImportActor | null;
  getCurrentDocument: () => BoardDocument;
  getEnsureMetaOption: (
    eventId: string
  ) => { setAsDefaultIfEmpty: boolean } | undefined;
  clearAutoSaveTimer: () => void;
  applyCheckpointBoardUpdate: (params: {
    eventId: string;
    document: BoardDocument;
    hasTiles: boolean;
    boardWarnings: BoardImportWarning[];
    boardSaved: boolean;
  }) => void;
  checkpointPersistence?: CheckpointPersistenceAdapter;
}

export function useCheckpointWorkflow(options: UseCheckpointWorkflowOptions) {
  const {
    eventId,
    eventStatus,
    isReadOnly,
    siteAdmin,
    actor,
    getCurrentDocument,
    getEnsureMetaOption,
    clearAutoSaveTimer,
    applyCheckpointBoardUpdate,
    checkpointPersistence = firestoreCheckpointPersistence,
  } = options;

  const isDbConnected = useConnectionStore((s) => s.isDbConnected);
  const addToast = useUIStore((s) => s.addToast);

  const [isExporting, setIsExporting] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const isExportingRef = useRef(false);
  const isImportingRef = useRef(false);

  const metaRef = useRef({
    eventId,
    eventStatus,
    isReadOnly,
    siteAdmin,
    actor,
    isDbConnected,
  });

  useEffect(() => {
    metaRef.current = {
      eventId,
      eventStatus,
      isReadOnly,
      siteAdmin,
      actor,
      isDbConnected,
    };
  }, [eventId, eventStatus, isReadOnly, siteAdmin, actor, isDbConnected]);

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

      const meta = metaRef.current;
      const currentDoc = getCurrentDocument();
      if (sectionsRequireOnline(sections) && !meta.isDbConnected) {
        addToast({
          type: 'warning',
          title: 'Offline',
          message:
            'Exporting teams, members, or progress requires an active Firebase connection.',
        });
        return false;
      }

      if (isExportingRef.current) return false;
      isExportingRef.current = true;
      setIsExporting(true);
      try {
        const snapshot =
          meta.isDbConnected &&
          (sectionsRequireOnline(sections) || sections.includes('boards'))
            ? await checkpointPersistence.readEventSnapshot(meta.eventId, sections)
            : {};

        const payload = buildEventCheckpoint({
          eventId: meta.eventId,
          document: currentDoc,
          sections,
          snapshot,
        });

        const filename = buildCheckpointFilename(
          currentDoc.config.pageTitle || meta.eventId,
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

        addToast({
          type: 'success',
          title: 'v2.1 Export Downloaded',
          message: `Saved ${filename} (${formatCheckpointExportSummary(payload)}).`,
        });
        return true;
      } catch (err) {
        log.error('Checkpoint export failed:', err);
        addToast({
          type: 'error',
          title: 'Export Failed',
          message:
            err instanceof Error ? err.message : 'Unable to export event checkpoint.',
        });
        return false;
      } finally {
        isExportingRef.current = false;
        setIsExporting(false);
      }
    },
    [addToast, checkpointPersistence, getCurrentDocument]
  );

  const prepareCheckpointPreview = useCallback(
    async (
      params: PrepareCheckpointPreviewParams
    ): Promise<PreparedCheckpointPreview | null> => {
      const meta = metaRef.current;
      const needsOnline = sectionsRequireOnline(params.sections);

      if (needsOnline && !meta.isDbConnected) {
        return null;
      }

      const targetState: CheckpointTargetState = params.prefetchedTargetState
        ? params.prefetchedTargetState
        : needsOnline
          ? await checkpointPersistence.readTargetState(meta.eventId, {
              sections: params.sections,
              candidateUserUids: collectCandidateUserUids(
                params.checkpoint,
                params.sections
              ),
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
        eventId: meta.eventId,
        eventStatus: meta.eventStatus,
        currentDocument: getCurrentDocument(),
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
    [checkpointPersistence, getCurrentDocument, resolveActor]
  );

  const importCheckpoint = useCallback(
    async (
      params: ImportCheckpointParams
    ): Promise<CompletedImportSummary | null> => {
      if (metaRef.current.isReadOnly) return null;
      const meta = metaRef.current;
      const currentDoc = getCurrentDocument();
      const sourceLabel =
        params.sourceLabel?.trim() ||
        params.checkpoint.sourceEventTitle ||
        params.checkpoint.sourceEventId ||
        'Checkpoint JSON';

      if (isImportingRef.current) return null;
      isImportingRef.current = true;
      setIsImporting(true);
      clearAutoSaveTimer();
      try {
        const res = await executeCheckpointImport({
          eventId: meta.eventId,
          eventStatus: meta.eventStatus,
          currentDocument: currentDoc,
          checkpoint: params.checkpoint,
          sections: params.sections,
          mode: params.mode,
          includeStaffRoles: params.includeStaffRoles,
          actor: resolveActor(),
          isOnline: meta.isDbConnected,
          ensureEventMeta: getEnsureMetaOption(meta.eventId),
          persistence: checkpointPersistence,
          prefetchedTargetState: params.prefetchedTargetState,
        });

        if (!res.ok) {
          if (res.boardSaved && res.document) {
            applyCheckpointBoardUpdate({
              eventId: meta.eventId,
              document: res.document,
              hasTiles: Boolean(res.hasTiles),
              boardWarnings: res.boardWarnings ?? [],
              boardSaved: true,
            });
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

        if (res.document) {
          applyCheckpointBoardUpdate({
            eventId: meta.eventId,
            document: res.document,
            hasTiles: res.hasTiles,
            boardWarnings: res.boardWarnings,
            boardSaved: res.boardSaved,
          });

          if (!res.boardSaved) {
            addToast({
              type: 'warning',
              title: 'Board Imported to Local Draft',
              message: 'Offline — changes will sync when Firebase reconnects.',
            });
            return buildCheckpointImportSummary({
              plan: res.plan,
              eventId: meta.eventId,
              sourceLabel,
              mode: params.mode,
              boardSaved: false,
              recalculated: false,
              warningCount: res.warnings.length,
            });
          }
        }

        const summary = buildCheckpointImportSummary({
          plan: res.plan,
          eventId: meta.eventId,
          sourceLabel,
          mode: params.mode,
          boardSaved: res.boardSaved,
          recalculated: res.recalculated,
          warningCount: res.warnings.length,
        });

        const toastParts = [...summary.items];
        if (summary.warningCount > 0) {
          toastParts.push(`${summary.warningCount} warning(s)`);
        }

        addToast({
          type: summary.warningCount > 0 ? 'warning' : 'success',
          title: 'Checkpoint Import Complete',
          message: `Imported ${toastParts.join(', ')} into "${meta.eventId}".`,
        });
        return summary;
      } catch (err) {
        log.error('Checkpoint import failed:', err);
        addToast({
          type: 'error',
          title: 'Import Failed',
          message: err instanceof Error ? err.message : 'Error importing checkpoint.',
        });
        return null;
      } finally {
        isImportingRef.current = false;
        setIsImporting(false);
      }
    },
    [
      addToast,
      applyCheckpointBoardUpdate,
      checkpointPersistence,
      clearAutoSaveTimer,
      getCurrentDocument,
      getEnsureMetaOption,
      resolveActor,
    ]
  );

  return {
    isExporting,
    isImporting,
    exportCheckpoint,
    prepareCheckpointPreview,
    importCheckpoint,
  };
}
