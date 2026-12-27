import React, { useEffect, useState, useMemo, useRef, useCallback } from 'react';
import {
  Users,
  Eye,
  Sparkles,
  Lock,
  Unlock,
  Clock,
  AlertTriangle,
  Archive,
  Home,
  ChevronDown,
  ChevronUp,
  Layers,
  RotateCcw,
} from 'lucide-react';
import { useEventStore } from '../../stores/eventStore';
import { useTeamStore } from '../../stores/teamStore';
import { useAuthStore } from '../../stores/authStore';
import { useUIStore } from '../../stores/uiStore';
import { navigate } from '../../stores/navigation';
import { useEventAccessPolicy } from '../../hooks/useEventAccessPolicy';
import { useActiveEventMember } from '../../hooks/useActiveEventMember';
import { useEventSubscriptionScope } from '../../hooks/useEventSubscriptionScope';
import { VirtualCanvas } from '../../components/board/VirtualCanvas';
import {
  SvgTile,
  resolveDefaultTileLabelMode,
  resolveShowTilePointsBadge,
  type TileLabelMode,
} from '../../components/board/SvgTile';
import { BoardTileTooltip } from '../../components/board/BoardTileTooltip';
import { computeTooltipCoords } from '../../components/ui/FloatingPopoverTooltip';
import { BoardStatusLegend } from '../../components/board/BoardStatusLegend';
import { TeamIcon } from '../../components/ui/TeamSwatch';
import { TeamBanner } from '../../components/teams/TeamBanner';
import { getTeamCaptainNames, resolveContributorNames } from '../../domain/roster';
import { resolveTeamColors } from '../../domain/teamColors';
import {
  resolveBoardBackgroundImageUrl,
  resolveBoardLowResImageUrl,
} from '../../domain/eventLifecycle';
import { resolveCanvasBackdropColor } from '../../domain/eventTheme';
import {
  evaluateCondition,
  getTileBoardId,
  resolveBoardProgressTarget,
  resolveEventBoards,
  resolveShowBoardPoints,
  resolveShowTotalPoints,
  resolveTeamProgression,
  resolveUseTilePoints,
} from '../../domain/conditions';
import {
  formatVisibleBoardTitle,
  resolveBoardUnlockedSet,
} from '../../domain/visibilityProjection';
import { SubmissionModal } from './SubmissionModal';
import { LockedBoardView } from './LockedBoardView';
import { computeTileStatus, getDirectPrerequisiteIds } from '../../utils/prerequisites';
import {
  BOARD_FILTER_STATUS_ORDER,
  TILE_STATUS_META,
} from '../../domain/tileStyle';
import type {
  ScoreAdjustment,
  TeamAccessDoc,
  TileDefinition,
} from '../../types';

function formatCountdown(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const d = Math.floor(totalSec / 86400);
  const h = Math.floor((totalSec % 86400) / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (d > 0) return `${d}d ${h}h ${m}m`;
  if (h > 0) return `${h}h ${m}m ${s}s`;
  return `${m}m ${s}s`;
}

export const BoardPage: React.FC = () => {
  const {
    eventId,
    config,
    privateBoardImageUrl,
    privateBoardImageLowResUrl,
    tiles,
    tileOrder,
    boardDocsById,
    ensureBoardDocSubscription,
    selectedTileId,
    setSelectedTileId,
  } = useEventStore();
  const {
    teams,
    teamProgress,
    adjustments: storeAdjustments,
    teamAccessByTeam,
    ensureTeamAccessSubscription,
    selectedTeamId,
    setSelectedTeamId,
  } = useTeamStore();
  const togglePrivilegedViewMode = useAuthStore((s) => s.togglePrivilegedViewMode);
  const preferLowResBoardImages = useUIStore((s) => s.preferLowResBoardImages);
  const policy = useEventAccessPolicy();
  const activeEventMember = useActiveEventMember();
  const subscriptionScope = useEventSubscriptionScope();

  const isArchived = policy.isArchived;
  const isAdminGodView = policy.godView.isActive;
  const useTilePoints = resolveUseTilePoints(config);
  const hidePoints = !useTilePoints;
  const scoreOnVerifiedOnly = config.scoreOnVerifiedOnly !== false;
  const boardUnlockOnVerifiedOnly = config.boardUnlockOnVerifiedOnly !== false;
  const unlockOnVerifiedOnly = Boolean(config.unlockOnVerifiedOnly);

  const boards = useMemo(
    () => resolveEventBoards(config.boards, config.boardTitle || 'Main Board'),
    [config.boards, config.boardTitle]
  );
  const isMultiBoard = boards.length > 1;
  const showBoardPoints = resolveShowBoardPoints(config, isMultiBoard);
  const showTotalPoints = resolveShowTotalPoints(config, isMultiBoard);
  const defaultBoardId = boards[0]?.id || 'board_1';

  const [activeBoardId, setActiveBoardId] = useState<string>(defaultBoardId);
  const [showBreakdown, setShowBreakdown] = useState<boolean>(false);

  const [activeFilter, setActiveFilter] = useState<string>('all');
  const [labelModeOverride, setLabelModeOverride] = useState<TileLabelMode | null>(null);
  const [showPointsBadgeOverride, setShowPointsBadgeOverride] = useState<boolean | null>(null);
  const [showTooltipImagesOverride, setShowTooltipImagesOverride] = useState<boolean | null>(null);
  const [hoveredTile, setHoveredTile] = useState<TileDefinition | null>(null);
  const [submissionModalTile, setSubmissionModalTile] = useState<TileDefinition | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  // Load per-event local display overrides (labels & corner points badge)
  useEffect(() => {
    try {
      const savedLabel = window.localStorage.getItem(`bingo_board_label_mode_${eventId}`);
      if (
        savedLabel === 'name' ||
        savedLabel === 'id' ||
        savedLabel === 'both' ||
        savedLabel === 'none'
      ) {
        setLabelModeOverride(savedLabel);
      } else {
        setLabelModeOverride(null);
      }
      const savedPoints = window.localStorage.getItem(`bingo_board_points_badge_${eventId}`);
      if (savedPoints === 'true') setShowPointsBadgeOverride(true);
      else if (savedPoints === 'false') setShowPointsBadgeOverride(false);
      else setShowPointsBadgeOverride(null);
      const savedTooltipImages = window.localStorage.getItem(
        `bingo_board_tooltip_images_${eventId}`
      );
      if (savedTooltipImages === 'true') setShowTooltipImagesOverride(true);
      else if (savedTooltipImages === 'false') setShowTooltipImagesOverride(false);
      else setShowTooltipImagesOverride(null);
    } catch {
      setLabelModeOverride(null);
      setShowPointsBadgeOverride(null);
      setShowTooltipImagesOverride(null);
    }
  }, [eventId]);

  const effectiveLabelMode: TileLabelMode =
    labelModeOverride ?? resolveDefaultTileLabelMode(config);
  const effectiveShowPointsBadge = resolveShowTilePointsBadge(
    config,
    showPointsBadgeOverride
  );
  const effectiveShowTooltipImages = showTooltipImagesOverride ?? true;

  const handleLabelModeChange = (nextMode: TileLabelMode) => {
    setLabelModeOverride(nextMode);
    try {
      window.localStorage.setItem(`bingo_board_label_mode_${eventId}`, nextMode);
    } catch {
      // Ignore storage quota / private browsing errors
    }
  };

  const handleTogglePointsBadge = () => {
    const next = !effectiveShowPointsBadge;
    setShowPointsBadgeOverride(next);
    try {
      window.localStorage.setItem(`bingo_board_points_badge_${eventId}`, String(next));
    } catch {
      // Ignore storage quota / private browsing errors
    }
  };

  const handleToggleTooltipImages = () => {
    const next = !effectiveShowTooltipImages;
    setShowTooltipImagesOverride(next);
    try {
      window.localStorage.setItem(`bingo_board_tooltip_images_${eventId}`, String(next));
    } catch {
      // Ignore storage quota / private browsing errors
    }
  };

  const hasLocalDisplayOverride =
    activeFilter !== 'all' ||
    labelModeOverride !== null ||
    showPointsBadgeOverride !== null ||
    showTooltipImagesOverride !== null;

  const handleResetDisplayDefaults = () => {
    setActiveFilter('all');
    setLabelModeOverride(null);
    setShowPointsBadgeOverride(null);
    setShowTooltipImagesOverride(null);
    try {
      window.localStorage.removeItem(`bingo_board_label_mode_${eventId}`);
      window.localStorage.removeItem(`bingo_board_points_badge_${eventId}`);
      window.localStorage.removeItem(`bingo_board_tooltip_images_${eventId}`);
    } catch {
      // Ignore storage quota / private browsing errors
    }
  };

  const tooltipRef = useRef<HTMLDivElement | null>(null);
  const lastPointerRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  const positionTooltip = useCallback((clientX: number, clientY: number) => {
    lastPointerRef.current = { x: clientX, y: clientY };
    const el = tooltipRef.current;
    if (!el) return;
    const coords = computeTooltipCoords(
      clientX,
      clientY,
      el.offsetWidth,
      el.offsetHeight,
      window.innerWidth,
      window.innerHeight
    );
    el.style.left = `${coords.left}px`;
    el.style.top = `${coords.top}px`;
  }, []);

  // Keep activeBoardId valid when event or boards list changes
  useEffect(() => {
    setActiveBoardId((prev) => (boards.some((b) => b.id === prev) ? prev : defaultBoardId));
  }, [eventId, boards, defaultBoardId]);

  // Tick countdown clock once per second when startTime/endTime is active
  useEffect(() => {
    if (!config.startTime && !config.endTime) return;
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [config.startTime, config.endTime]);

  const userTeamId = policy.userTeamId;
  const isTeamLockedToOwn = policy.board.isTeamLockedToOwn;

  const lastAutoTeamKeyRef = useRef<string | null>(null);
  const lastPreviewTeamKeyRef = useRef<string | null>(null);

  // Enforce default/private team selection
  useEffect(() => {
    if (policy.preview.isActive) {
      const previewKey = `${eventId}:${policy.preview.role ?? ''}:${userTeamId ?? 'none'}`;
      if (lastPreviewTeamKeyRef.current !== previewKey) {
        lastPreviewTeamKeyRef.current = previewKey;
        if (userTeamId && teams[userTeamId]) {
          if (selectedTeamId !== userTeamId) {
            setSelectedTeamId(userTeamId);
          }
        } else if (userTeamId === null) {
          if (selectedTeamId !== null) {
            setSelectedTeamId(null);
          }
        }
      }
      if (isTeamLockedToOwn && userTeamId && selectedTeamId !== userTeamId) {
        setSelectedTeamId(userTeamId);
      }
      return;
    }

    lastPreviewTeamKeyRef.current = null;
    if (isTeamLockedToOwn) {
      if (userTeamId && selectedTeamId !== userTeamId) {
        setSelectedTeamId(userTeamId);
      }
      return;
    }
    if (!userTeamId || !teams[userTeamId]) {
      lastAutoTeamKeyRef.current = null;
      return;
    }
    const autoKey = `${eventId}:${userTeamId}`;
    if (!selectedTeamId || lastAutoTeamKeyRef.current !== autoKey) {
      lastAutoTeamKeyRef.current = autoKey;
      if (selectedTeamId !== userTeamId) {
        setSelectedTeamId(userTeamId);
      }
    }
  }, [
    eventId,
    policy.preview.isActive,
    policy.preview.role,
    isTeamLockedToOwn,
    userTeamId,
    selectedTeamId,
    teams,
    setSelectedTeamId,
  ]);

  const effectiveTeamId = policy.board.resolveEffectiveTeamId(selectedTeamId);
  const activeTeam = effectiveTeamId ? teams[effectiveTeamId] ?? null : null;
  const activeTeamColors = resolveTeamColors(activeTeam);
  const visibleTeams = useMemo(
    () => policy.board.filterVisibleTeams(teams),
    [policy, teams]
  );

  useEffect(() => {
    setShowBreakdown(false);
  }, [activeTeam?.id, activeTeam?.bannerUrl]);

  // Centralized firestore.rules read-scope guard for protected board data
  const canSubscribeProtectedBoardData = subscriptionScope.canReadProtectedBoardData;
  const canSubscribeActiveTeamAccess =
    isMultiBoard && subscriptionScope.canSubscribeTeamAccess(effectiveTeamId);

  // Ensure trusted `teamAccess/{teamId}` is cached for both the viewed team and caller's own team
  const callerTeamId = activeEventMember?.teamId ?? null;
  const canSubscribeCallerTeamAccess =
    isMultiBoard && Boolean(callerTeamId) && subscriptionScope.canSubscribeTeamAccess(callerTeamId);
  useEffect(() => {
    if (canSubscribeActiveTeamAccess && effectiveTeamId) {
      ensureTeamAccessSubscription(eventId, effectiveTeamId, subscriptionScope.listenerScopeKey);
    }
    if (canSubscribeCallerTeamAccess && callerTeamId && callerTeamId !== effectiveTeamId) {
      ensureTeamAccessSubscription(eventId, callerTeamId, subscriptionScope.listenerScopeKey);
    }
  }, [
    canSubscribeActiveTeamAccess,
    canSubscribeCallerTeamAccess,
    eventId,
    effectiveTeamId,
    callerTeamId,
    subscriptionScope.listenerScopeKey,
    ensureTeamAccessSubscription,
  ]);

  const teamAccess: TeamAccessDoc | null =
    canSubscribeActiveTeamAccess && effectiveTeamId
      ? (teamAccessByTeam[effectiveTeamId] ?? null)
      : null;

  // Read lifted adjustments from teamStore (subscribed once in App.tsx)
  const adjustments: ScoreAdjustment[] = canSubscribeProtectedBoardData
    ? storeAdjustments
    : [];

  const currentProgress = effectiveTeamId ? teamProgress[effectiveTeamId] : null;
  const teamTileStates = currentProgress?.tileStates || {};

  const teamAdjustments = useMemo(
    () =>
      effectiveTeamId
        ? adjustments.filter((a) => a.teamId === effectiveTeamId && !a.isRevoked)
        : [],
    [adjustments, effectiveTeamId]
  );

  // Merge loaded per-board tiles with bundled tiles when evaluating conditions
  const activeBoardDoc = isMultiBoard ? (boardDocsById[activeBoardId] ?? null) : null;
  const matchedBoardDoc =
    isMultiBoard && activeBoardDoc && activeBoardDoc.id === activeBoardId
      ? activeBoardDoc
      : null;

  const mergedTiles = useMemo(() => {
    if (!matchedBoardDoc) return tiles;
    return { ...tiles, ...matchedBoardDoc.tiles };
  }, [tiles, matchedBoardDoc]);

  const progression = useMemo(
    () =>
      resolveTeamProgression({
        boards,
        tiles: mergedTiles,
        baseTileStates: teamTileStates,
        adjustments: teamAdjustments,
        scoreOnVerifiedOnly,
        boardUnlockOnVerifiedOnly,
        raceFinishConditions: config.raceFinishConditions,
        accessOverride: teamAccess
          ? {
              manualUnlockedBoardIds: teamAccess.manualUnlockedBoardIds,
              manualLockedBoardIds: teamAccess.manualLockedBoardIds,
            }
          : null,
      }),
    [
      boards,
      mergedTiles,
      teamTileStates,
      teamAdjustments,
      scoreOnVerifiedOnly,
      boardUnlockOnVerifiedOnly,
      config.raceFinishConditions,
      teamAccess,
    ]
  );

  const unlockedBoardIdsSet = useMemo(
    () =>
      resolveBoardUnlockedSet({
        boards,
        canBypassAll: policy.board.canBypassBoardLocks,
        teamAccess,
        progressUnlockedBoardIds: currentProgress?.unlockedBoardIds,
        fallbackUnlockedBoardIds: progression.unlockedBoardIds,
      }),
    [
      boards,
      policy.board.canBypassBoardLocks,
      teamAccess,
      currentProgress?.unlockedBoardIds,
      progression.unlockedBoardIds,
    ]
  );

  const activeBoard = boards.find((b) => b.id === activeBoardId) || boards[0];
  const isActiveBoardUnlocked =
    !isMultiBoard || unlockedBoardIdsSet.has(activeBoard.id);

  // Mirror firestore.rules `match /boards/{boardId}`: non-staff callers may only subscribe to
  // the public starter board or boards unlocked by THEIR OWN team (not a viewed rival team).
  const isPublicStarterBoard =
    activeBoard.order === 0 &&
    (!activeBoard.unlockConditions || activeBoard.unlockConditions.length === 0);
  const callerUnlockedBoardIds = callerTeamId
    ? teamAccessByTeam[callerTeamId]?.unlockedBoardIds ??
      teamProgress[callerTeamId]?.unlockedBoardIds ??
      []
    : [];
  const isActiveBoardReadableByCaller =
    subscriptionScope.isStaff ||
    isPublicStarterBoard ||
    callerUnlockedBoardIds.includes(activeBoard.id);

  const canSubscribeActiveBoardDoc =
    isMultiBoard &&
    subscriptionScope.canSubscribeBoardDoc(activeBoard.id, isActiveBoardReadableByCaller);

  // Rules-safe cached per-board subscription: ONLY subscribe when the caller can actually read it
  useEffect(() => {
    if (!canSubscribeActiveBoardDoc) {
      return;
    }
    ensureBoardDocSubscription(eventId, activeBoard.id, subscriptionScope.listenerScopeKey);
  }, [
    canSubscribeActiveBoardDoc,
    eventId,
    activeBoard.id,
    subscriptionScope.listenerScopeKey,
    ensureBoardDocSubscription,
  ]);

  const isCensored = policy.board.isCensored;

  // Resolve tiles to render on the active board canvas
  const { activeTilesMap, activeTileOrder } = useMemo(() => {
    if (isMultiBoard && activeBoardDoc && activeBoardDoc.id === activeBoard.id) {
      return {
        activeTilesMap: activeBoardDoc.tiles,
        activeTileOrder: activeBoardDoc.tileOrder,
      };
    }
    if (!isMultiBoard) {
      return { activeTilesMap: tiles, activeTileOrder: tileOrder };
    }
    const filteredMap: Record<string, TileDefinition> = {};
    const filteredOrder: string[] = [];
    for (const id of tileOrder) {
      const t = tiles[id];
      if (!t) continue;
      if (getTileBoardId(t, defaultBoardId) === activeBoard.id) {
        filteredMap[id] = t;
        filteredOrder.push(id);
      }
    }
    return { activeTilesMap: filteredMap, activeTileOrder: filteredOrder };
  }, [isMultiBoard, activeBoardDoc, activeBoard.id, tiles, tileOrder, defaultBoardId]);

  const tileConditionContext = useMemo(
    () => ({
      tileStates: progression.tileStates,
      tiles: mergedTiles,
      boards,
      boardScores: progression.boardScores,
      boardTileCounts: progression.boardTileCounts,
      boardScoreEvents: progression.boardScoreEvents,
      boardTileEvents: progression.boardTileEvents,
      requireVerified: unlockOnVerifiedOnly,
      defaultBoardId,
    }),
    [progression, mergedTiles, boards, unlockOnVerifiedOnly, defaultBoardId]
  );

  const lockedBoardEval = useMemo(
    () =>
      evaluateCondition(activeBoard.unlockConditions, {
        ...tileConditionContext,
        requireVerified: boardUnlockOnVerifiedOnly,
      }),
    [activeBoard.unlockConditions, tileConditionContext, boardUnlockOnVerifiedOnly]
  );

  const computedTiles = useMemo(() => {
    return activeTileOrder
      .map((id) => activeTilesMap[id])
      .filter(Boolean)
      .map((tile) => {
        const status = computeTileStatus(tile, {
          teamTileStates: progression.tileStates,
          unlockOnVerifiedOnly,
          conditionContext: tileConditionContext,
        });
        return { tile, status };
      });
  }, [
    activeTileOrder,
    activeTilesMap,
    progression.tileStates,
    unlockOnVerifiedOnly,
    tileConditionContext,
  ]);

  const filteredTiles = useMemo(() => {
    if (activeFilter === 'all') return computedTiles;
    return computedTiles.filter(({ status }) => status === activeFilter);
  }, [computedTiles, activeFilter]);

  const hoveredPrereqIds = useMemo(() => {
    if (!hoveredTile) return new Set<string>();
    return new Set(getDirectPrerequisiteIds(hoveredTile));
  }, [hoveredTile]);

  const boardTargetsById = useMemo(() => {
    const map = new Map<string, ReturnType<typeof resolveBoardProgressTarget>>();
    for (const b of boards) {
      map.set(
        b.id,
        resolveBoardProgressTarget({
          boardId: b.id,
          boards,
          raceFinishConditions: config.raceFinishConditions,
          tiles: mergedTiles,
          useTilePoints,
        })
      );
    }
    return map;
  }, [boards, config.raceFinishConditions, mergedTiles, useTilePoints]);

  const activeBoardAdjustmentScore = useMemo(
    () =>
      teamAdjustments
        .filter((adj) => adj.scope === 'board' && adj.boardId === activeBoard.id)
        .reduce((sum, adj) => sum + adj.delta, 0),
    [teamAdjustments, activeBoard.id]
  );

  // Direct-access gate for Draft or Hidden Archived events (non-staff)
  if (policy.eventAccess.isBlocked) {
    const isDraft = policy.eventAccess.blockedReason === 'draft';
    return (
      <div style={{ padding: '2rem 1.5rem', maxWidth: '720px', margin: '0 auto', width: '100%' }}>
        <div
          className="card"
          style={{
            textAlign: 'center',
            padding: '3.5rem 2rem',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: '1rem',
          }}
        >
          <Lock size={40} color="var(--text-muted)" />
          <h2 style={{ fontSize: '1.5rem', margin: 0 }}>
            {isDraft ? 'Event Not Published Yet' : 'Archived Event Hidden'}
          </h2>
          <p style={{ color: 'var(--text-secondary)', maxWidth: '460px', margin: 0, lineHeight: 1.6 }}>
            {isDraft
              ? 'This bingo event is still a draft and only accessible to assigned event staff.'
              : 'This archived bingo event has been hidden from public viewing by its organizers.'}
          </p>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => navigate('home')}
          >
            <Home size={15} />
            <span>Back to Home</span>
          </button>
        </div>
      </div>
    );
  }

  // Members-only board gate for non-members (when not in effective God View)
  if (policy.board.isBlockedByAuth) {
    return (
      <div style={{ padding: '2rem 1.5rem', maxWidth: '800px', margin: '0 auto', width: '100%' }}>
        <div
          className="card"
          style={{
            textAlign: 'center',
            padding: '3.5rem 2rem',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: '1rem',
          }}
        >
          <div
            style={{
              width: '64px',
              height: '64px',
              borderRadius: '50%',
              backgroundColor: 'rgba(99, 102, 241, 0.12)',
              border: '1px solid rgba(99, 102, 241, 0.35)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Lock size={28} color="var(--accent-primary)" />
          </div>
          <h2 style={{ fontSize: '1.5rem', margin: 0 }}>Event Members Only</h2>
          <p style={{ color: 'var(--text-secondary)', margin: 0, maxWidth: '460px' }}>
            {policy.isAuthenticated
              ? 'This event board is restricted to registered event members. Ask an Event Admin to add you to the roster.'
              : 'Sign in with Discord to view this event board.'}
          </p>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => navigate('home')}
          >
            <Home size={15} />
            <span>Back to Home</span>
          </button>
        </div>
      </div>
    );
  }

  // Setup mode gate for anyone not in effective God View
  if (policy.board.isBlockedBySetupMode) {
    return (
      <div style={{ padding: '2rem 1.5rem', maxWidth: '800px', margin: '0 auto', width: '100%' }}>
        <div
          className="card"
          style={{
            textAlign: 'center',
            padding: '3.5rem 2rem',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: '1rem',
          }}
        >
          <div
            style={{
              width: '64px',
              height: '64px',
              borderRadius: '50%',
              backgroundColor: 'rgba(245, 158, 11, 0.12)',
              border: '1px solid rgba(245, 158, 11, 0.3)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Sparkles size={32} color="#f59e0b" />
          </div>
          <h2 style={{ fontSize: '1.6rem', margin: 0 }}>Event Under Preparation</h2>
          <p style={{ color: 'var(--text-secondary)', maxWidth: '480px', margin: 0, lineHeight: 1.6 }}>
            The bingo board is currently in Setup Mode and being prepared by event organizers. Check back soon when the event goes live!
          </p>
          {policy.board.canBypassGatesWithGodView && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={togglePrivilegedViewMode}
            >
              <Eye size={16} />
              <span>Switch to God View</span>
            </button>
          )}
        </div>
      </div>
    );
  }

  // Empty board cold start (single-board or no tiles on any board)
  if (!isMultiBoard && tileOrder.length === 0) {
    return (
      <div style={{ padding: '2rem 1.5rem', maxWidth: '800px', margin: '0 auto', width: '100%' }}>
        <div
          className="card"
          style={{
            textAlign: 'center',
            padding: '3.5rem 2rem',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: '1rem',
            border: '1px solid var(--accent-glow)',
          }}
        >
          <h2 style={{ fontSize: '1.6rem', margin: 0 }}>No Board Layout Found</h2>
          <p style={{ color: 'var(--text-secondary)', maxWidth: '500px', margin: 0, lineHeight: 1.6 }}>
            {policy.designer.canAccess
              ? 'This event does not have any board tiles yet. Open the Designer to import a legacy board CSV/JSON or place new tiles.'
              : 'No tiles have been published for this event yet.'}
          </p>
          {policy.designer.canAccess && (
            <button className="btn btn-primary" onClick={() => navigate('setup')}>
              Open Board Designer
            </button>
          )}
        </div>
      </div>
    );
  }

  const handleTileClick = (tile: TileDefinition) => {
    setHoveredTile(null);
    setSelectedTileId(tile.id);

    const status = computeTileStatus(tile, {
      teamTileStates: progression.tileStates,
      unlockOnVerifiedOnly,
      conditionContext: tileConditionContext,
    });

    if (policy.board.canOpenTileModal(status)) {
      setSubmissionModalTile(tile);
    }
  };

  // Countdown calculation
  let countdownBanner: { label: string; value: string; tone: string } | null = null;
  if (config.startTime && nowMs < config.startTime) {
    countdownBanner = {
      label: 'Event Starts In',
      value: formatCountdown(config.startTime - nowMs),
      tone: '#f59e0b',
    };
  } else if (config.endTime && nowMs < config.endTime) {
    countdownBanner = {
      label: 'Event Ends In',
      value: formatCountdown(config.endTime - nowMs),
      tone: '#10b981',
    };
  } else if (config.endTime && nowMs >= config.endTime) {
    countdownBanner = {
      label: 'Event Window',
      value: 'Ended',
      tone: '#94a3b8',
    };
  }

  const activeBoardTitle = isMultiBoard
    ? formatVisibleBoardTitle(activeBoard, isActiveBoardUnlocked)
    : config.boardTitle || config.pageTitle;

  const activeBoardScore = progression.boardScores[activeBoard.id] ?? 0;
  const activeBoardTilesDone = progression.boardTileCounts[activeBoard.id] ?? 0;
  const activeBoardTarget = boardTargetsById.get(activeBoard.id) ?? null;
  const breakdownAdjustments =
    isMultiBoard && !showTotalPoints
      ? teamAdjustments.filter(
          (adj) => adj.scope === 'board' && adj.boardId === activeBoard.id
        )
      : teamAdjustments;
  const canvasWidth =
    (isMultiBoard && matchedBoardDoc ? matchedBoardDoc.virtualWidth : config.virtualWidth) || 3000;
  const canvasHeight =
    (isMultiBoard && matchedBoardDoc ? matchedBoardDoc.virtualHeight : config.virtualHeight) || 2000;
  const canvasBackgroundUrl = isCensored
    ? activeBoard.censoredBoardImageUrl?.trim() || config.censoredBoardImageUrl?.trim() || null
    : isMultiBoard
      ? matchedBoardDoc
        ? matchedBoardDoc.boardImageUrl
        : activeBoard.order === 0
          ? resolveBoardBackgroundImageUrl({
              config,
              privateBoardImageUrl,
              isCensored,
              canUsePrivateBoardImage: policy.board.canUsePrivateArt,
            })
          : null
      : resolveBoardBackgroundImageUrl({
          config,
          privateBoardImageUrl,
          isCensored,
          canUsePrivateBoardImage: policy.board.canUsePrivateArt,
        });

  const canvasLowResBackgroundUrl = isCensored
    ? null
    : isMultiBoard
      ? matchedBoardDoc
        ? matchedBoardDoc.boardImageLowResUrl ?? null
        : activeBoard.order === 0
          ? resolveBoardLowResImageUrl({
              config,
              privateBoardImageLowResUrl,
              isCensored,
              canUsePrivateBoardImage: policy.board.canUsePrivateArt,
            })
          : null
      : resolveBoardLowResImageUrl({
          config,
          privateBoardImageLowResUrl,
          isCensored,
          canUsePrivateBoardImage: policy.board.canUsePrivateArt,
        });

  const canvasBackdropColor = resolveCanvasBackdropColor({
    boardCanvasBackgroundColor:
      isMultiBoard && matchedBoardDoc ? matchedBoardDoc.canvasBackgroundColor : null,
    themeOverrides: config.themeOverrides,
    isCensored,
  });

  const totalCompletedCount = Object.values(progression.boardTileCounts).reduce(
    (sum, n) => sum + n,
    0
  );

  return (
    <div style={{ padding: '1.25rem', maxWidth: '1600px', margin: '0 auto', width: '100%' }}>
      {/* Admin Setup Mode Warning */}
      {policy.board.showSetupModeWarning && (
        <div
          style={{
            marginBottom: '0.85rem',
            padding: '0.75rem 1rem',
            borderRadius: 'var(--radius-sm)',
            backgroundColor: 'rgba(245, 158, 11, 0.14)',
            border: '1px solid #f59e0b',
            color: '#fbbf24',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            fontWeight: 700,
            fontSize: '0.95rem',
          }}
        >
          <AlertTriangle size={18} />
          <span>SETUP MODE IS ON — Board is hidden from non-God-View users.</span>
        </div>
      )}

      {/* Archived Event Banner */}
      {isArchived && (
        <div
          style={{
            marginBottom: '0.85rem',
            padding: '0.65rem 1rem',
            borderRadius: 'var(--radius-sm)',
            backgroundColor: 'rgba(100, 116, 139, 0.16)',
            border: '1px solid var(--border-strong)',
            color: 'var(--text-secondary)',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            fontSize: '0.88rem',
          }}
        >
          <Archive size={16} />
          <span>
            <strong>Archived Event:</strong> This board is preserved in read-only mode for historical viewing.
          </span>
        </div>
      )}

      {/* Censored Banner */}
      {isCensored && (
        <div
          style={{
            marginBottom: '0.85rem',
            padding: '0.65rem 1rem',
            borderRadius: 'var(--radius-sm)',
            backgroundColor: 'rgba(56, 189, 248, 0.12)',
            border: '1px solid rgba(56, 189, 248, 0.35)',
            color: '#7dd3fc',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '8px',
            fontSize: '0.88rem',
          }}
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
            <Lock size={16} />
            <span>Tile details are censored until the event begins. Submissions are paused.</span>
          </span>
          {policy.board.canBypassGatesWithGodView && (
            <button
              type="button"
              className="btn btn-secondary"
              style={{ padding: '4px 10px', fontSize: '0.78rem' }}
              onClick={togglePrivilegedViewMode}
            >
              <Eye size={14} />
              <span>Switch to God View</span>
            </button>
          )}
        </div>
      )}

      {/* Team Banner (Optional) */}
      {activeTeam && (
        <TeamBanner
          bannerUrl={activeTeam.bannerUrl}
          bannerCrop={activeTeam.bannerCrop}
          teamName={activeTeam.name}
          colors={activeTeamColors}
          variant="board"
        >
          <TeamIcon team={activeTeam} size={32} />
          <div style={{ minWidth: 0 }}>
            <div className="team-banner-title">{activeTeam.name}</div>
            {(() => {
              const captainNames = getTeamCaptainNames(activeTeam);
              if (captainNames.length === 0) return null;
              return (
                <div className="team-banner-subtitle">
                  {captainNames.length > 1 ? 'Captains' : 'Captain'}: {captainNames.join(', ')}
                </div>
              );
            })()}
          </div>
        </TeamBanner>
      )}

      {/* Multi-Board Stage Switcher (progressive disclosure: only when > 1 board) */}
      {isMultiBoard && (
        <div
          className="card"
          style={{
            marginBottom: '0.85rem',
            padding: '0.6rem 0.9rem',
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
            flexWrap: 'wrap',
          }}
        >
          <span
            style={{
              fontSize: '0.78rem',
              fontWeight: 600,
              color: 'var(--text-secondary)',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '4px',
              marginRight: '4px',
            }}
          >
            <Layers size={14} />
            <span>Boards:</span>
          </span>

          {boards.map((b) => {
            const isUnlocked = unlockedBoardIdsSet.has(b.id);
            const isCurrent = b.id === activeBoard.id;
            const label = formatVisibleBoardTitle(b, isUnlocked);
            const bScore = progression.boardScores[b.id] ?? 0;
            const bTiles = progression.boardTileCounts[b.id] ?? 0;
            const bTarget = boardTargetsById.get(b.id) ?? null;

            return (
              <button
                key={b.id}
                type="button"
                className={`btn ${isCurrent ? 'btn-primary' : 'btn-secondary'}`}
                style={{
                  padding: '0.35rem 0.75rem',
                  fontSize: '0.8rem',
                  opacity: isUnlocked ? 1 : 0.78,
                }}
                onClick={() => setActiveBoardId(b.id)}
              >
                {isUnlocked ? <Unlock size={13} /> : <Lock size={13} />}
                <span>
                  {b.order + 1}. {label}
                </span>
                {isUnlocked && activeTeam && (
                  <span style={{ fontSize: '0.72rem', opacity: 0.85 }}>
                    {showBoardPoints
                      ? `(${bScore}${bTarget?.kind === 'points' ? `/${bTarget.target}` : ''} pts)`
                      : `(${bTiles}${bTarget?.kind === 'tiles' ? `/${bTarget.target}` : ''} tiles)`}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}

      {/* Board Controls & Team Selector Bar */}
      <div
        className="card"
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginBottom: '1rem',
          flexWrap: 'wrap',
          gap: '1rem',
          ...(activeTeam
            ? {
                borderLeft: `5px solid ${activeTeamColors.primary}`,
                borderTop: activeTeamColors.isSolid
                  ? undefined
                  : `2px solid ${activeTeamColors.secondary}`,
              }
            : {}),
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap', marginBottom: '0.2rem' }}>
            <h2 style={{ fontSize: '1.25rem', margin: 0 }}>{activeBoardTitle}</h2>
            {isAdminGodView && (
              <span className="badge badge-verified" style={{ display: 'inline-flex', gap: '4px' }}>
                <Eye size={12} /> God View
              </span>
            )}
            {activeTeam && (
              <button
                type="button"
                className="btn btn-secondary"
                style={{
                  padding: '2px 10px',
                  fontSize: '0.76rem',
                  borderRadius: 'var(--radius-full)',
                  borderColor: `color-mix(in srgb, ${activeTeamColors.primary} 45%, var(--border-subtle))`,
                }}
                onClick={() => setShowBreakdown((v) => !v)}
              >
                {!useTilePoints || (!showBoardPoints && !showTotalPoints) ? (
                  <span>
                    {isMultiBoard
                      ? `Board: ${activeBoardTilesDone}${activeBoardTarget?.kind === 'tiles' ? ` / ${activeBoardTarget.target}` : ''} tiles • Total: ${totalCompletedCount} tiles`
                      : `${totalCompletedCount} Tiles`}
                  </span>
                ) : isMultiBoard ? (
                  <span>
                    {showBoardPoints && (
                      <span>
                        Board:{' '}
                        <strong>
                          {activeBoardScore}
                          {activeBoardTarget?.kind === 'points' ? ` / ${activeBoardTarget.target}` : ''} pts
                        </strong>
                      </span>
                    )}
                    {showBoardPoints && showTotalPoints && ' • '}
                    {showTotalPoints && (
                      <span>
                        Total: <strong>{progression.totalScore} pts</strong>
                        {progression.bonusTileScore > 0 ? ` (+${progression.bonusTileScore} bonus)` : ''}
                        {progression.adjustmentScore !== 0
                          ? ` (${progression.adjustmentScore > 0 ? '+' : ''}${progression.adjustmentScore} adj)`
                          : ''}
                      </span>
                    )}
                  </span>
                ) : (
                  <span>
                    <strong>{progression.totalScore} pts</strong>
                    {progression.bonusTileScore > 0 ? ` (+${progression.bonusTileScore} bonus)` : ''}
                    {progression.adjustmentScore !== 0
                      ? ` (${progression.adjustmentScore > 0 ? '+' : ''}${progression.adjustmentScore} adj)`
                      : ''}
                  </span>
                )}
                {useTilePoints &&
                  (showBoardPoints || showTotalPoints) &&
                  (showBreakdown ? <ChevronUp size={13} /> : <ChevronDown size={13} />)}
              </button>
            )}
            {countdownBanner && (
              <span
                className="badge"
                style={{
                  borderColor: countdownBanner.tone,
                  color: countdownBanner.tone,
                  backgroundColor: 'rgba(15, 23, 42, 0.4)',
                }}
              >
                <Clock size={12} />
                {countdownBanner.label}: {countdownBanner.value}
              </span>
            )}
          </div>
          {config.welcomeMessage && (
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.82rem', margin: 0 }}>
              {config.welcomeMessage}
            </p>
          )}
        </div>

        {/* Team Selector */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <label
            htmlFor="team-selector"
            style={{
              fontSize: '0.85rem',
              color: 'var(--text-secondary)',
              display: 'flex',
              alignItems: 'center',
              gap: '4px',
            }}
          >
            <Users size={14} />
            <span>Team:</span>
          </label>
          <TeamIcon team={activeTeam} size={22} />
          <select
            id="team-selector"
            className="input"
            style={{
              minWidth: '200px',
              padding: '6px 12px',
              width: 'auto',
              ...(activeTeam
                ? {
                    borderColor: `color-mix(in srgb, ${activeTeamColors.primary} 42%, var(--border-subtle))`,
                  }
                : {}),
            }}
            value={effectiveTeamId || ''}
            disabled={isTeamLockedToOwn}
            onChange={(e) => setSelectedTeamId(e.target.value)}
          >
            {isTeamLockedToOwn && !userTeamId && (
              <option value="">No Team Assigned (Private Board)</option>
            )}
            {Object.values(visibleTeams).map((team) => {
              const isMine = team.id === userTeamId;
              const p = teamProgress[team.id];
              const summaryLabel =
                isMultiBoard && showBoardPoints && !showTotalPoints
                  ? `${p?.boardScores?.[activeBoard.id] ?? 0}${activeBoardTarget?.kind === 'points' ? `/${activeBoardTarget.target}` : ''} pts`
                  : hidePoints || !showTotalPoints
                    ? `${p?.completedTileCount || 0} tiles`
                    : `${p?.totalScore || 0} pts`;
              return (
                <option key={team.id} value={team.id}>
                  {team.name}
                  {isMine ? ' (Your Team)' : ''} ({summaryLabel})
                </option>
              );
            })}
          </select>
        </div>
      </div>

      {/* Expandable Score / Bonus / Adjustments Breakdown */}
      {showBreakdown && activeTeam && useTilePoints && (showBoardPoints || showTotalPoints) && (
        <div
          className="card"
          style={{
            marginBottom: '1rem',
            padding: '0.85rem 1.1rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.5rem',
            fontSize: '0.84rem',
          }}
        >
          <div style={{ display: 'flex', gap: '1.25rem', flexWrap: 'wrap' }}>
            {isMultiBoard && showBoardPoints && (
              <span>
                <strong>This Board:</strong> {activeBoardScore}
                {activeBoardTarget?.kind === 'points' ? ` / ${activeBoardTarget.target}` : ''} pts
              </span>
            )}
            {showTotalPoints && (
              <>
                <span>
                  <strong>Total:</strong> {progression.totalScore} pts
                </span>
                <span>
                  <strong>Bonus Tiles:</strong> +{progression.bonusTileScore} pts
                </span>
              </>
            )}
            <span>
              <strong>{showTotalPoints ? 'Manual Adjustments:' : 'Board Adjustments:'}</strong>{' '}
              {(showTotalPoints ? progression.adjustmentScore : activeBoardAdjustmentScore) > 0
                ? `+${showTotalPoints ? progression.adjustmentScore : activeBoardAdjustmentScore}`
                : showTotalPoints
                  ? progression.adjustmentScore
                  : activeBoardAdjustmentScore}{' '}
              pts
            </span>
          </div>
          {breakdownAdjustments.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', marginTop: '4px' }}>
              {breakdownAdjustments.map((adj) => {
                const foundBoard =
                  adj.scope === 'board' && adj.boardId
                    ? boards.find((b) => b.id === adj.boardId)
                    : undefined;
                const boardName =
                  adj.scope === 'board' && adj.boardId
                    ? foundBoard
                      ? formatVisibleBoardTitle(
                          foundBoard,
                          unlockedBoardIdsSet.has(foundBoard.id)
                        )
                      : adj.boardId
                    : 'Overall';
                return (
                  <div key={adj.id} style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap', color: 'var(--text-secondary)' }}>
                    <strong style={{ color: adj.delta > 0 ? '#34d399' : '#f87171' }}>
                      {adj.delta > 0 ? `+${adj.delta}` : adj.delta} pts
                    </strong>
                    <span className="badge badge-unlocked" style={{ fontSize: '0.68rem' }}>
                      {boardName}
                    </span>
                    <span>{adj.reason}</span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Locked Board Preview OR Virtual Canvas */}
      {isMultiBoard && !isActiveBoardUnlocked ? (
        <LockedBoardView board={activeBoard} evalResult={lockedBoardEval} />
      ) : (
        <VirtualCanvas
          virtualWidth={canvasWidth}
          virtualHeight={canvasHeight}
          backgroundImageUrl={canvasBackgroundUrl}
          lowResBackgroundImageUrl={canvasLowResBackgroundUrl}
          canvasBackgroundColor={canvasBackdropColor}
          preferLowRes={preferLowResBoardImages}
        >
          {filteredTiles.map(({ tile, status }) => (
            <SvgTile
              key={tile.id}
              tile={tile}
              status={status}
              eventConfig={config}
              isSelected={selectedTileId === tile.id}
              isPrereqHighlighted={hoveredPrereqIds.has(tile.id)}
              isCensored={isCensored}
              allowLockedClick={policy.board.canClickLockedTiles}
              labelDisplayMode={effectiveLabelMode}
              showPointsBadgeOverride={showPointsBadgeOverride}
              onClick={handleTileClick}
              onMouseEnter={(e, t) => {
                lastPointerRef.current = { x: e.clientX, y: e.clientY };
                setHoveredTile(t);
                positionTooltip(e.clientX, e.clientY);
              }}
              onMouseMove={(e) => positionTooltip(e.clientX, e.clientY)}
              onMouseLeave={() => setHoveredTile(null)}
            />
          ))}
        </VirtualCanvas>
      )}

      {/* Dedicated Board View & Filters Card (below the board) */}
      {isActiveBoardUnlocked && (
        <div
          className="card"
          style={{
            marginTop: '1rem',
            padding: '12px 16px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '0.75rem',
          }}
        >
          <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center' }}>
            <span style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-secondary)', marginRight: '2px' }}>
              Filters:
            </span>
            {[
              { id: 'all', label: 'All' },
              ...BOARD_FILTER_STATUS_ORDER.map((st) => ({
                id: st,
                label: TILE_STATUS_META[st].filterLabel,
              })),
            ].map((f) => (
              <button
                key={f.id}
                type="button"
                className={`btn ${activeFilter === f.id ? 'btn-primary' : 'btn-secondary'}`}
                style={{ padding: '5px 10px', fontSize: '0.78rem' }}
                onClick={() => setActiveFilter(f.id)}
              >
                {f.label}
              </button>
            ))}
          </div>

          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
            <select
              className="input"
              aria-label="Tile labels"
              title="Tile label display"
              style={{ width: 'auto', padding: '5px 8px', fontSize: '0.78rem' }}
              value={effectiveLabelMode}
              onChange={(e) => handleLabelModeChange(e.target.value as TileLabelMode)}
            >
              <option value="none">Labels: Hidden</option>
              <option value="id">Labels: IDs Only</option>
              <option value="name">Labels: Names Only</option>
              <option value="both">Labels: ID + Name</option>
            </select>

            {!hidePoints && (
              <button
                type="button"
                className={`btn ${effectiveShowPointsBadge ? 'btn-primary' : 'btn-secondary'}`}
                style={{ padding: '5px 10px', fontSize: '0.78rem' }}
                aria-pressed={effectiveShowPointsBadge}
                title="Show or hide corner points badge on tiles (hover tooltips still show points)"
                onClick={handleTogglePointsBadge}
              >
                {effectiveShowPointsBadge ? 'Points: On' : 'Points: Off'}
              </button>
            )}

            <button
              type="button"
              className={`btn ${effectiveShowTooltipImages ? 'btn-primary' : 'btn-secondary'}`}
              style={{ padding: '5px 10px', fontSize: '0.78rem' }}
              aria-pressed={effectiveShowTooltipImages}
              title="Show or hide inline images inside hover tooltips (images always appear inside the tile modal)"
              onClick={handleToggleTooltipImages}
            >
              {effectiveShowTooltipImages ? 'Tooltip Images: On' : 'Tooltip Images: Off'}
            </button>

            <button
              type="button"
              className="btn btn-secondary"
              disabled={!hasLocalDisplayOverride}
              onClick={handleResetDisplayDefaults}
              title="Reset filters, labels, and points display back to this event's default settings"
              style={{ padding: '5px 10px', fontSize: '0.78rem' }}
            >
              <RotateCcw size={13} />
              <span>Reset to Default</span>
            </button>
          </div>
        </div>
      )}

      {/* Bottom Status Legend & Hovered Tile Details */}
      <div
        className="card"
        style={{
          marginTop: '1rem',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '1rem',
          padding: '12px 20px',
        }}
      >
        <BoardStatusLegend config={config} />

        {hoveredTile && (
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.85rem', flexWrap: 'wrap' }}>
            <Sparkles size={14} color="var(--accent-primary)" />
            <strong>{isCensored ? 'Censored Tile' : `${hoveredTile.id}: ${hoveredTile.name}`}</strong>
            {!isCensored && !hidePoints && (
              <span style={{ color: 'var(--text-secondary)' }}>({hoveredTile.points} pts)</span>
            )}
          </div>
        )}
      </div>

      {/* Floating Hover Tooltip next to hovered tile / cursor */}
      <BoardTileTooltip
        tile={hoveredTile}
        status={
          hoveredTile
            ? computeTileStatus(hoveredTile, {
                teamTileStates: progression.tileStates,
                unlockOnVerifiedOnly,
                conditionContext: tileConditionContext,
              })
            : null
        }
        tileState={hoveredTile ? progression.tileStates[hoveredTile.id] ?? null : null}
        completedByNames={
          hoveredTile && progression.tileStates[hoveredTile.id]
            ? resolveContributorNames({
                playerIds: progression.tileStates[hoveredTile.id].playerIds,
                fallbackNames: progression.tileStates[hoveredTile.id].players,
                roster: activeTeam?.roster,
              })
            : []
        }
        isCensored={isCensored}
        hidePoints={hidePoints}
        showImages={effectiveShowTooltipImages}
        showAdminFeedback={policy.submission.canViewDetails(effectiveTeamId)}
        tooltipRef={tooltipRef}
        initialPointerRef={lastPointerRef}
        onDismiss={() => setHoveredTile(null)}
      />

      {/* Tile Info & Submission Dialog */}
      {submissionModalTile && (
        <SubmissionModal
          tile={submissionModalTile}
          teamId={effectiveTeamId}
          status={computeTileStatus(submissionModalTile, {
            teamTileStates: progression.tileStates,
            unlockOnVerifiedOnly,
            conditionContext: tileConditionContext,
          })}
          isOpen={Boolean(submissionModalTile)}
          onClose={() => setSubmissionModalTile(null)}
        />
      )}
    </div>
  );
};
