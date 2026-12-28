import React, { useState, useEffect, useMemo } from 'react';
import {
  Sliders,
  Settings,
  Layers,
  Palette,
  Download,
  CheckCircle2,
  Database,
  Clock,
  RefreshCw,
  ShieldAlert,
  Link,
  Lock,
  Unlock,
  WifiOff,
  AlertCircle,
  Trophy,
  Eye,
  FileCheck2,
} from 'lucide-react';
import { useAuthStore } from '../../stores/authStore';
import { useConnectionStore } from '../../stores/connectionStore';
import { useEventStore } from '../../stores/eventStore';
import { useTeamStore } from '../../stores/teamStore';
import { useUIStore } from '../../stores/uiStore';
import { useActiveEventMember } from '../../hooks/useActiveEventMember';
import { useEventAccessPolicy } from '../../hooks/useEventAccessPolicy';
import { useViewAsSession } from '../../hooks/useViewAsSession';
import { VirtualCanvas, type BoardImageStatus } from '../../components/board/VirtualCanvas';
import { SvgTile, type TileLabelMode } from '../../components/board/SvgTile';
import {
  updateArchivedEventRecap,
  updateEventLifecycle,
} from '../../services/firestore/eventLifecycle';
import { resetEventProgress } from '../../services/firestore/progressReset';
import type { ResetCleanupMode } from '../../domain/progressReset';
import {
  computePrereqLines,
  estimatePackedBoardSize,
  filterBoardTiles,
  getBoardCanvasMeta,
} from '../../domain/boardEditor';
import { getTileBoardId, resolveEventBoards } from '../../domain/conditions';
import {
  resolveBoardBackgroundImageUrl,
  resolveBoardLowResImageUrl,
  resolveEventRecapUrl,
  resolveEventRulesUrl,
} from '../../domain/eventLifecycle';
import {
  applyEventThemeToRoot,
  getEventCanvasBackground,
  resolveCanvasBackdropColor,
  resolveEventThemeVariables,
} from '../../domain/eventTheme';
import { STYLE_EDITOR_STATUS_ORDER, TILE_STATUS_META } from '../../domain/tileStyle';
import { createLogger } from '../../utils/logger';
import { preloadBoardImage } from '../../utils/boardImageCache';
import type { EventStatus, RecapVisibility, TileProgressStatus, TileShape } from '../../types';

const log = createLogger('Setup');
import { useBoardEditor } from './useBoardEditor';
import { useCheckpointWorkflow } from './useCheckpointWorkflow';
import { EventRulesTab } from './EventRulesTab';
import { ScoringTab } from './ScoringTab';
import { SubmissionsTab } from './SubmissionsTab';
import { SubmissionsPreviewPane } from './SubmissionsPreviewPane';
import { VisibilityPreviewPane } from './VisibilityPreviewPane';
import { TileEditorTab } from './TileEditorTab';
import { StatusStylesTab } from './StatusStylesTab';
import { ImportExportTab } from './ImportExportTab';
import { MultiBoardStrip } from './MultiBoardStrip';

export const SetupPage: React.FC = () => {
  const {
    eventId,
    events,
    config,
    privateBoardImageUrl,
    privateBoardImageLowResUrl,
    privateRulesUrl,
    privateRecapUrl,
    tiles,
    tileOrder,
    isLoaded,
  } = useEventStore();
  const userProfile = useAuthStore((s) => s.userProfile);
  const eventMember = useActiveEventMember();
  const isDbConnected = useConnectionStore((s) => s.isDbConnected);
  const { teams, teamProgress, adjustments } = useTeamStore();
  const addToast = useUIStore((s) => s.addToast);
  const theme = useUIStore((s) => s.theme);
  const preferLowResBoardImages = useUIStore((s) => s.preferLowResBoardImages);
  const viewAsSession = useViewAsSession();
  const policy = useEventAccessPolicy();

  const siteAdmin = policy.isSiteAdmin;
  const adminAccess = policy.designer.canAccess;
  const eventMeta = events.find((e) => e.id === eventId);
  const eventStatus: EventStatus = eventMeta?.status ?? 'active';
  const isArchived = policy.isArchived;
  const isReadOnly = policy.designer.isReadOnly;

  const checkpointActor = useMemo(
    () =>
      userProfile
        ? {
            uid: userProfile.uid,
            discordId: userProfile.discordId,
            displayName: userProfile.displayName || userProfile.discordUsername || userProfile.uid,
            isSiteAdmin: siteAdmin,
          }
        : null,
    [userProfile, siteAdmin]
  );

  const effectiveConfig = useMemo(
    () => ({
      ...config,
      boardImageUrl: resolveBoardBackgroundImageUrl({
        config,
        privateBoardImageUrl,
        isCensored: false,
        canUsePrivateBoardImage: true,
      }),
      boardImageLowResUrl: resolveBoardLowResImageUrl({
        config,
        privateBoardImageLowResUrl,
        isCensored: false,
        canUsePrivateBoardImage: true,
      }),
      rulesUrl: resolveEventRulesUrl({
        config,
        privateRulesUrl,
        isRulesProtected: false,
        canUsePrivateRules: true,
      }),
      recapUrl: resolveEventRecapUrl({
        config,
        privateRecapUrl,
        isRecapProtected: false,
        canUsePrivateRecap: true,
      }),
    }),
    [config, privateBoardImageUrl, privateBoardImageLowResUrl, privateRulesUrl, privateRecapUrl]
  );

  const [activeTab, setActiveTab] = useState<'rules' | 'scoring' | 'submissions' | 'tiles' | 'styles' | 'export'>('rules');
  const [previewStatus, setPreviewStatus] = useState<TileProgressStatus | 'default'>('default');
  const [labelMode, setLabelMode] = useState<TileLabelMode>('both');
  const [isTileDragLocked, setIsTileDragLocked] = useState<boolean>(true);
  const [prereqVisMode, setPrereqVisMode] = useState<'hide' | 'selected' | 'all'>('hide');
  const [imageStatus, setImageStatus] = useState<BoardImageStatus>({ state: 'idle' });
  const [isResolvingBoardArt, setIsResolvingBoardArt] = useState<boolean>(false);

  const editor = useBoardEditor({
    eventId,
    events,
    config: effectiveConfig,
    tiles,
    tileOrder,
    isLoaded,
    isReadOnly,
    siteAdmin,
    onSavedPrivateConfig: (savedEventId, privateConfig) =>
      useEventStore.getState().applySavedPrivateConfig(savedEventId, privateConfig),
  });

  const {
    state: editorState,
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
  } = editor;

  const {
    isExporting,
    isImporting,
    exportCheckpoint,
    prepareCheckpointPreview,
    importCheckpoint,
  } = useCheckpointWorkflow({
    eventId,
    eventStatus,
    isReadOnly,
    siteAdmin,
    actor: checkpointActor,
    getCurrentDocument,
    getEnsureMetaOption,
    clearAutoSaveTimer,
    applyCheckpointBoardUpdate,
  });

  const draftConfig = editorState.document.config;
  const draftTiles = editorState.document.tiles;
  const draftOrder = editorState.document.tileOrder;
  const selectedTileId = editorState.selectedTileId;
  const activeBoardId = editorState.activeBoardId;

  const boards = useMemo(
    () => resolveEventBoards(draftConfig.boards, draftConfig.boardTitle || 'Main Board'),
    [draftConfig.boards, draftConfig.boardTitle]
  );
  const isMultiBoard = boards.length > 1;
  const activeBoardMeta = useMemo(
    () => getBoardCanvasMeta(editorState.document, activeBoardId),
    [editorState.document, activeBoardId]
  );
  const activeBoardSlice = useMemo(
    () => filterBoardTiles(editorState.document, activeBoardId),
    [editorState.document, activeBoardId]
  );
  const tileCountsByBoard = useMemo(() => {
    const counts: Record<string, number> = {};
    const defaultId = boards[0]?.id || 'board_1';
    for (const id of draftOrder) {
      const t = draftTiles[id];
      if (!t) continue;
      const bid = getTileBoardId(t, defaultId);
      counts[bid] = (counts[bid] || 0) + 1;
    }
    return counts;
  }, [boards, draftOrder, draftTiles]);

  useEffect(() => {
    setImageStatus(
      activeBoardMeta.boardImageUrl?.trim()
        ? { state: 'loading', url: activeBoardMeta.boardImageUrl.trim() }
        : { state: 'idle' }
    );
  }, [activeBoardMeta.boardImageUrl]);

  // Gently preload sibling board artwork in admin-only Designer so switching boards is instant
  useEffect(() => {
    const metaById = editorState.document.boardMetaById;
    if (!metaById) return;
    for (const [id, meta] of Object.entries(metaById)) {
      if (id === activeBoardId) continue;
      const targetUrl = preferLowResBoardImages
        ? meta.boardImageLowResUrl || meta.boardImageUrl
        : meta.boardImageUrl;
      if (targetUrl) {
        preloadBoardImage(targetUrl);
      }
    }
  }, [editorState.document.boardMetaById, activeBoardId, preferLowResBoardImages]);

  // Live preview of draft event accent theme while editing in Setup; restore saved theme on leave
  useEffect(() => {
    applyEventThemeToRoot(resolveEventThemeVariables(draftConfig.themeOverrides, theme));
    return () => {
      applyEventThemeToRoot(resolveEventThemeVariables(config.themeOverrides, theme));
    };
  }, [draftConfig.themeOverrides, config.themeOverrides, theme]);

  const eventDefaultBackdropColor = getEventCanvasBackground(draftConfig.themeOverrides);
  const canvasBackdropColor = resolveCanvasBackdropColor({
    boardCanvasBackgroundColor: isMultiBoard ? activeBoardMeta.canvasBackgroundColor : null,
    themeOverrides: draftConfig.themeOverrides,
    isCensored: false,
  });

  const prereqLines = useMemo(
    () => computePrereqLines(activeBoardSlice.tiles, prereqVisMode, selectedTileId),
    [prereqVisMode, selectedTileId, activeBoardSlice.tiles]
  );

  const boardSizeEstimate = useMemo(
    () => estimatePackedBoardSize(editorState.document),
    [editorState.document]
  );

  if (!adminAccess) {
    return (
      <div style={{ padding: '3rem 1.5rem', maxWidth: '800px', margin: '0 auto', textAlign: 'center' }}>
        <div className="card">
          <ShieldAlert size={48} color="var(--danger)" style={{ marginBottom: '1rem' }} />
          <h2 style={{ fontSize: '1.5rem', marginBottom: '0.5rem' }}>Event Admin Access Required</h2>
          <p style={{ color: 'var(--text-secondary)' }}>
            Only Event Admins can configure event rules, board layouts, and tile styling.
          </p>
        </div>
      </div>
    );
  }

  const handleResetEventProgress = async (mode: ResetCleanupMode) => {
    const actor = {
      uid: userProfile?.uid || 'system',
      discordId: userProfile?.discordId || 'system',
      displayName: eventMember?.displayName || userProfile?.displayName || 'Event Admin',
    };
    try {
      const summary = await resetEventProgress({
        eventId,
        mode,
        actor,
        reason: `Draft event "${eventId}" progress reset by ${actor.displayName}.`,
      });
      addToast({
        type: 'success',
        title: 'Event Progress Reset',
        message: `Cleared ${summary.submissionsAffected} submission(s), ${summary.adjustmentsDeleted + summary.adjustmentsRevoked} adjustment(s), and ${summary.progressCleared} team progress record(s).`,
      });
    } catch (err: unknown) {
      addToast({
        type: 'error',
        title: 'Reset Failed',
        message: err instanceof Error ? err.message : 'Unable to reset event progress.',
      });
      throw err;
    }
  };

  const handleLifecycleChange = async (nextStatus: EventStatus, nextHidden?: boolean) => {
    if (!policy.designer.canManageLifecycle) return;
    try {
      await updateEventLifecycle({
        eventId,
        status: nextStatus,
        isHiddenFromHome: nextHidden,
      });
      addToast({
        type: 'success',
        title: 'Event Visibility Updated',
        message:
          nextStatus === 'archived'
            ? nextHidden
              ? 'Event archived and hidden from non-staff.'
              : 'Event archived (publicly viewable in read-only mode).'
            : `Event status set to ${nextStatus}.`,
      });
    } catch (err) {
      log.error(`Failed to update lifecycle for [${eventId}]:`, err);
      addToast({
        type: 'error',
        title: 'Update Failed',
        message: err instanceof Error ? err.message : 'Unable to update event status.',
      });
    }
  };

  const handleSaveArchivedRecap = async (params: {
    recapUrl: string | null;
    recapLabel: string | null;
    recapVisibility: RecapVisibility;
  }) => {
    try {
      await updateArchivedEventRecap({
        eventId,
        ...params,
      });
      addToast({
        type: 'success',
        title: 'Presentation Saved',
        message: 'Updated event presentation settings on this archived event.',
      });
    } catch (err) {
      log.error(`Failed to update archived presentation for [${eventId}]:`, err);
      addToast({
        type: 'error',
        title: 'Save Failed',
        message: err instanceof Error ? err.message : 'Unable to save presentation settings.',
      });
      throw err;
    }
  };

  const handleShapeAppliedBoardWide = (shape: TileShape) => {
    addToast({
      type: 'success',
      title: 'Shape Applied Board-Wide',
      message: `Updated all status styles and ${draftOrder.length} tiles to "${shape}".`,
    });
  };

  const syncBadgeClass =
    syncStatus === 'saved'
      ? 'badge-verified'
      : syncStatus === 'saving'
        ? 'badge-partially-complete'
        : syncStatus === 'offline' || syncStatus === 'error'
          ? 'badge-needs-action'
          : 'badge-unlocked';

  const syncBadgeLabel =
    syncStatus === 'saved'
      ? 'All Synced'
      : syncStatus === 'saving'
        ? 'Saving...'
        : syncStatus === 'offline'
          ? 'Offline — edits kept in local draft'
          : syncStatus === 'error'
            ? 'Save Error'
            : 'Unsaved';

  return (
    <div style={{ padding: '1.25rem', maxWidth: '1600px', margin: '0 auto', width: '100%' }}>
      {/* Top Header */}
      <div
        className="card"
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '1rem',
          marginBottom: '1rem',
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.2rem' }}>
            <Sliders size={22} color="var(--accent-primary)" />
            <h1 style={{ fontSize: '1.35rem', margin: 0 }}>Board Designer & Event Setup</h1>
            <span className="badge badge-unlocked">{eventMeta?.status || 'active'}</span>
            {isArchived && <span className="badge badge-locked">Read-Only</span>}
          </div>
          <p style={{ color: 'var(--text-secondary)', margin: 0, fontSize: '0.85rem' }}>
            Configure event lifecycle, visibility, rules, tiles, Level 1/3 styles, and v2.1 checkpoints.
          </p>
        </div>

        <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', gap: '4px', backgroundColor: 'var(--bg-surface-elevated)', padding: '4px', borderRadius: '8px' }}>
            {(
              [
                { id: 'rules', label: 'Event Rules', icon: <Settings size={14} /> },
                { id: 'scoring', label: 'Scoring & Visibility', icon: <Trophy size={14} /> },
                { id: 'submissions', label: 'Submissions', icon: <FileCheck2 size={14} /> },
                { id: 'tiles', label: 'Tile Editor', icon: <Layers size={14} /> },
                { id: 'styles', label: 'Tile Status', icon: <Palette size={14} /> },
                { id: 'export', label: 'Import / Export', icon: <Download size={14} /> },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                className={`btn ${activeTab === tab.id ? 'btn-primary' : 'btn-ghost'}`}
                style={{ padding: '0.45rem 0.85rem', fontSize: '0.84rem' }}
                onClick={() => setActiveTab(tab.id)}
              >
                {tab.icon}
                <span>{tab.label}</span>
              </button>
            ))}
          </div>

          <span className={`badge ${syncBadgeClass}`}>
            {syncStatus === 'saved' && <CheckCircle2 size={12} />}
            {syncStatus === 'saving' && <RefreshCw size={12} />}
            {syncStatus === 'unsaved' && <Clock size={12} />}
            {syncStatus === 'offline' && <WifiOff size={12} />}
            {syncStatus === 'error' && <AlertCircle size={12} />}
            <span>{syncBadgeLabel}</span>
          </span>

          {policy.preview.canUse && (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() =>
                viewAsSession.start(undefined, {
                  returnRoute: 'setup',
                  navigateTo: 'board',
                  setupModeEnabled: draftConfig.setupModeEnabled,
                })
              }
              title="Preview this event as a Player, Captain, Spectator, or Mod (read-only)"
            >
              <Eye size={14} color="#f59e0b" />
              <span>Preview (View As)</span>
            </button>
          )}

          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => void saveNow()}
            disabled={!isLoaded || isReadOnly}
          >
            <Database size={14} color="#10b981" />
            <span>Save Now</span>
          </button>
        </div>
      </div>

      {/* Board document 1 MiB size guardrail warning */}
      {boardSizeEstimate.status !== 'ok' && (
        <div
          className="card"
          role="alert"
          style={{
            marginBottom: '1rem',
            padding: '0.75rem 1rem',
            borderColor:
              boardSizeEstimate.status === 'critical'
                ? 'var(--danger)'
                : 'rgba(245, 158, 11, 0.5)',
            backgroundColor:
              boardSizeEstimate.status === 'critical'
                ? 'rgba(239, 68, 68, 0.12)'
                : 'rgba(245, 158, 11, 0.1)',
            display: 'flex',
            alignItems: 'center',
            gap: '0.6rem',
            fontSize: '0.84rem',
          }}
        >
          <AlertCircle
            size={16}
            color={boardSizeEstimate.status === 'critical' ? 'var(--danger)' : '#f59e0b'}
          />
          <span>
            <strong>
              {boardSizeEstimate.status === 'critical'
                ? 'Board nearing Firestore 1 MiB limit:'
                : 'Large board document size:'}
            </strong>{' '}
            Estimated packed size is{' '}
            <strong>
              {Math.round(Math.max(boardSizeEstimate.legacyBytes, boardSizeEstimate.maxBoardBytes) / 1024)} KiB
            </strong>{' '}
            / 1,024 KiB
            {isMultiBoard
              ? ` (largest board "${boardSizeEstimate.maxBoardId}": ${Math.round(boardSizeEstimate.maxBoardBytes / 1024)} KiB; combined legacy doc: ${Math.round(boardSizeEstimate.legacyBytes / 1024)} KiB).`
              : '.'}{' '}
            Trim long descriptions/icon layers or split tiles across multiple boards to avoid save failures.
          </span>
        </div>
      )}

      {/* Persistent save error banner (quota exceeded, permission denied, network error) */}
      {saveError && (
        <div
          role="alert"
          className="card"
          style={{
            marginBottom: '1rem',
            padding: '0.75rem 1rem',
            borderColor: '#dc2626',
            backgroundColor: 'rgba(220, 38, 38, 0.14)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '0.75rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.88rem', flex: '1 1 320px' }}>
            <AlertCircle size={18} color="#f87171" style={{ flexShrink: 0 }} />
            <span>
              <strong>{saveError.title}:</strong> {saveError.message}
            </span>
          </div>
          <div style={{ display: 'flex', gap: '8px' }}>
            <button type="button" className="btn btn-secondary" onClick={clearSaveError}>
              Dismiss
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => void saveNow()}
              disabled={!isLoaded || isReadOnly}
            >
              Retry Save
            </button>
          </div>
        </div>
      )}

      {/* Non-destructive remote conflict banner */}
      {editorState.remotePending && (
        <div
          className="card"
          style={{
            marginBottom: '1rem',
            padding: '0.75rem 1rem',
            borderColor: '#f59e0b',
            backgroundColor: 'rgba(245, 158, 11, 0.12)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '0.75rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.88rem' }}>
            <AlertCircle size={18} color="#f59e0b" />
            <span>
              <strong>Board updated remotely.</strong> Your local unsaved draft has been kept intact.
            </span>
          </div>
          <div style={{ display: 'flex', gap: '8px' }}>
            <button type="button" className="btn btn-secondary" onClick={dismissRemote}>
              Keep My Draft
            </button>
            <button type="button" className="btn btn-primary" onClick={acceptRemote}>
              Load Latest
            </button>
          </div>
        </div>
      )}

      {/* Multi-Board Switcher Strip (progressive disclosure: only when > 1 board) */}
      {isMultiBoard && (
        <MultiBoardStrip
          eventId={eventId}
          boards={boards}
          activeBoardId={activeBoardId}
          activeBoardMeta={activeBoardMeta}
          tileCountsByBoard={tileCountsByBoard}
          allTiles={draftTiles}
          allTileOrder={draftOrder}
          scoringMode={draftConfig.scoringMode ?? 'total_points'}
          eventDefaultBackdropColor={eventDefaultBackdropColor}
          imageStatus={imageStatus}
          onResolvingChange={setIsResolvingBoardArt}
          isReadOnly={isReadOnly}
          onDispatch={dispatch}
        />
      )}

      {/* Main Split Layout */}
      <div className="setup-designer-split-wrap">
        <div
          className={`setup-designer-split${
            activeTab === 'scoring' || activeTab === 'submissions'
              ? ' setup-designer-split--flowing'
              : ''
          }`}
        >
          {/* Left Settings Panel */}
          <div className="setup-designer-sidebar">
          {activeTab === 'rules' && (
            <EventRulesTab
              eventMeta={eventMeta}
              config={draftConfig}
              canManageLifecycle={policy.designer.canManageLifecycle}
              canResetEventProgress={policy.designer.canResetEventProgress}
              isReadOnly={isReadOnly}
              imageStatus={imageStatus}
              onResolvingChange={setIsResolvingBoardArt}
              onDispatch={dispatch}
              onLifecycleChange={handleLifecycleChange}
              onSaveArchivedRecap={handleSaveArchivedRecap}
              onResetEventProgress={handleResetEventProgress}
            />
          )}

          {activeTab === 'scoring' && (
            <ScoringTab
              config={draftConfig}
              tiles={draftTiles}
              tileOrder={draftOrder}
              isReadOnly={isReadOnly}
              onDispatch={dispatch}
            />
          )}

          {activeTab === 'submissions' && (
            <SubmissionsTab
              config={draftConfig}
              isReadOnly={isReadOnly}
              onDispatch={dispatch}
            />
          )}

          {activeTab === 'tiles' && (
            <TileEditorTab
              config={draftConfig}
              activeBoardMeta={activeBoardMeta}
              tiles={activeBoardSlice.tiles}
              tileOrder={activeBoardSlice.tileOrder}
              allTiles={draftTiles}
              allTileOrder={draftOrder}
              selectedTileId={selectedTileId}
              canUndo={editorState.past.length > 0}
              canRedo={editorState.future.length > 0}
              isReadOnly={isReadOnly}
              onDispatch={dispatch}
            />
          )}

          {activeTab === 'styles' && (
            <StatusStylesTab
              config={draftConfig}
              isReadOnly={isReadOnly}
              onDispatch={dispatch}
              onShapeAppliedBoardWide={handleShapeAppliedBoardWide}
            />
          )}

          {activeTab === 'export' && (
            <ImportExportTab
              eventId={eventId}
              eventStatus={eventStatus}
              isOnline={isDbConnected}
              isReadOnly={isReadOnly}
              isExporting={isExporting}
              isImporting={isImporting}
              importWarnings={editorState.lastImportWarnings}
              onLoadStarterTemplate={() => dispatch({ type: 'load_starter_template' })}
              onExportCheckpoint={exportCheckpoint}
              onPreparePreview={prepareCheckpointPreview}
              onImportCheckpoint={importCheckpoint}
              onFileError={(fileName) =>
                addToast({
                  type: 'error',
                  title: 'File Read Failed',
                  message: `Could not read "${fileName}".`,
                })
              }
            />
          )}
        </div>

          {/* Right Side: Live Visibility Preview, Submissions Preview, or Interactive Designer Canvas */}
          <div className="setup-designer-canvas-col">
          {activeTab === 'scoring' ? (
            <VisibilityPreviewPane
              eventId={eventId}
              eventMeta={eventMeta}
              eventStatus={eventStatus}
              config={draftConfig}
              boards={boards}
              tiles={draftTiles}
              teams={teams}
              teamProgress={teamProgress}
              adjustments={adjustments}
            />
          ) : activeTab === 'submissions' ? (
            <SubmissionsPreviewPane config={draftConfig} />
          ) : (
          <>
          <div
            className="card"
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '8px 12px',
              marginBottom: '10px',
              flexWrap: 'wrap',
              gap: '8px',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '4px', flexWrap: 'wrap' }}>
              <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Preview:</span>
              {(['default', ...STYLE_EDITOR_STATUS_ORDER] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  className={`btn ${previewStatus === st ? 'btn-primary' : 'btn-ghost'}`}
                  style={{ padding: '3px 8px', fontSize: '0.74rem' }}
                  onClick={() => setPreviewStatus(st)}
                >
                  {st === 'default' ? 'Default' : TILE_STATUS_META[st].shortLabel}
                </button>
              ))}
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <select
                className="input"
                style={{ width: 'auto', padding: '3px 6px', fontSize: '0.75rem' }}
                value={labelMode}
                onChange={(e) => setLabelMode(e.target.value as TileLabelMode)}
              >
                <option value="both">ID + Name</option>
                <option value="id">IDs Only</option>
                <option value="name">Names Only</option>
                <option value="none">Hidden</option>
              </select>

              <button
                type="button"
                className={`btn ${prereqVisMode !== 'hide' ? 'btn-primary' : 'btn-secondary'}`}
                style={{ padding: '4px 8px', fontSize: '0.75rem' }}
                onClick={() =>
                  setPrereqVisMode((m) =>
                    m === 'hide' ? 'selected' : m === 'selected' ? 'all' : 'hide'
                  )
                }
              >
                <Link size={13} />
                <span>Lines: {prereqVisMode}</span>
              </button>

              <button
                type="button"
                className={`btn ${isTileDragLocked ? 'btn-secondary' : 'btn-primary'}`}
                style={{ padding: '4px 8px', fontSize: '0.75rem' }}
                disabled={isReadOnly}
                onClick={() => setIsTileDragLocked((v) => !v)}
              >
                {isTileDragLocked ? <Lock size={13} /> : <Unlock size={13} />}
                <span>{isTileDragLocked ? 'Drag Locked' : 'Drag Unlocked'}</span>
              </button>
            </div>
          </div>

          <VirtualCanvas
            virtualWidth={activeBoardMeta.virtualWidth || 3000}
            virtualHeight={activeBoardMeta.virtualHeight || 2000}
            backgroundImageUrl={activeBoardMeta.boardImageUrl}
            lowResBackgroundImageUrl={activeBoardMeta.boardImageLowResUrl ?? null}
            canvasBackgroundColor={canvasBackdropColor}
            preferLowRes={preferLowResBoardImages}
            statusNotice={isResolvingBoardArt ? 'Resolving full-resolution Postimg link...' : null}
            onImageStatusChange={setImageStatus}
            onCanvasPointerMove={handleCanvasPointerMove}
            onCanvasPointerUp={handleCanvasPointerUp}
            fillHeight
          >
            {prereqLines.map((line, idx) => (
              <line
                key={`prereq_${idx}`}
                x1={line.x1}
                y1={line.y1}
                x2={line.x2}
                y2={line.y2}
                stroke="#38bdf8"
                strokeWidth={3}
                strokeDasharray="8 6"
                strokeOpacity={0.85}
                style={{ pointerEvents: 'none' }}
              />
            ))}

            {activeBoardSlice.tileOrder.map((id) => {
              const tile = activeBoardSlice.tiles[id];
              if (!tile) return null;
              const renderedStatus: TileProgressStatus =
                previewStatus !== 'default'
                  ? previewStatus
                  : selectedTileId === tile.id
                    ? 'unlocked'
                    : 'locked';

              return (
                <SvgTile
                  key={tile.id}
                  tile={tile}
                  status={renderedStatus}
                  eventConfig={draftConfig}
                  isSelected={selectedTileId === tile.id}
                  isEditable={!isTileDragLocked && !isReadOnly}
                  labelDisplayMode={labelMode}
                  onClick={(t) => {
                    dispatch({ type: 'select_tile', tileId: t.id }, { skipAutoSave: true });
                    if (activeTab !== 'tiles') setActiveTab('tiles');
                  }}
                  onDragStart={(_e, t) => {
                    startTileDrag(t, isTileDragLocked);
                    if (!isTileDragLocked && !isReadOnly && activeTab !== 'tiles') {
                      setActiveTab('tiles');
                    }
                  }}
                  onResizeStart={(_e, t) => startTileResize(t, isTileDragLocked)}
                />
              );
            })}
          </VirtualCanvas>
          </>
          )}
          </div>
        </div>
      </div>
    </div>
  );
};
