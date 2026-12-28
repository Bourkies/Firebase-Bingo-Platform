import React, { useEffect, useState, useMemo, useRef, useCallback } from 'react';
import {
  Eye,
  Sparkles,
  Lock,
  AlertTriangle,
  Archive,
  Home,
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
import { BoardTileSearch } from '../../components/board/BoardTileSearch';
import { BoardHero, type BoardHeroBoardMeta } from '../../components/board/BoardHero';
import { StatusBanner } from '../../components/ui/StatusBanner';
import { getTeamCaptainNames, resolveContributorNames } from '../../domain/roster';
import { resolveTeamColors } from '../../domain/teamColors';
import {
  pickNextNeedsActionBoard,
  summarizeTeamNeedsAction,
} from '../../domain/boardNeedsAction';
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
  normalizeTileStatus,
  type CanonicalTileStatus,
} from '../../domain/tileStyle';
import {
  createEmptyBoardSessionState,
  filterBoardTilesBySearch,
  loadBoardSessionState,
  resolveInitialBoardTeamId,
  saveBoardSessionState,
  searchVisibleBoardTiles,
  type BoardCanvasHeightPreset,
  type BoardSessionState,
  type BoardTileSearchResult,
  type BoardViewTransform,
} from '../../utils/boardViewport';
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

  const [boardSession, setBoardSession] = useState<BoardSessionState>(() =>
    loadBoardSessionState(eventId)
  );
  const boardSessionRef = useRef<BoardSessionState>(boardSession);
  boardSessionRef.current = boardSession;

  const [activeBoardId, setActiveBoardId] = useState<string>(() => {
    const saved = loadBoardSessionState(eventId).boardId;
    return saved && boards.some((b) => b.id === saved) ? saved : defaultBoardId;
  });

  const [activeFilter, setActiveFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [labelModeOverride, setLabelModeOverride] = useState<TileLabelMode | null>(null);
  const [showPointsBadgeOverride, setShowPointsBadgeOverride] = useState<boolean | null>(null);
  const [showTooltipImagesOverride, setShowTooltipImagesOverride] = useState<boolean | null>(null);
  const [hoveredTile, setHoveredTile] = useState<TileDefinition | null>(null);
  const [submissionModalTile, setSubmissionModalTile] = useState<TileDefinition | null>(null);
  const [needsActionFlashNonce, setNeedsActionFlashNonce] = useState<number>(0);
  const [isNeedsActionFlashActive, setIsNeedsActionFlashActive] = useState<boolean>(false);
  const needsActionFlashTimerRef = useRef<number | null>(null);
  const [hasActivatedSearch, setHasActivatedSearch] = useState<boolean>(false);
  const [hoveredSearchTileId, setHoveredSearchTileId] = useState<string | null>(null);
  const [locatedTilePulse, setLocatedTilePulse] = useState<{
    tileId: string;
    nonce: number;
  } | null>(null);
  const locatePulseTimerRef = useRef<number | null>(null);
  const [canvasFocusTarget, setCanvasFocusTarget] = useState<{
    x: number;
    y: number;
    width: number;
    height: number;
    nonce: number;
  } | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  const persistSessionUpdate = useCallback(
    (updater: (prev: BoardSessionState) => BoardSessionState) => {
      setBoardSession((prev) => {
        const next = updater(prev);
        boardSessionRef.current = next;
        if (!policy.preview.isActive) {
          saveBoardSessionState(eventId, next);
        }
        return next;
      });
    },
    [eventId, policy.preview.isActive]
  );

  // Hydrate per-event session state when switching events (outside View As preview)
  const lastLoadedSessionEventRef = useRef<string>(eventId);
  useEffect(() => {
    if (lastLoadedSessionEventRef.current === eventId) return;
    lastLoadedSessionEventRef.current = eventId;
    const loaded = policy.preview.isActive
      ? createEmptyBoardSessionState()
      : loadBoardSessionState(eventId);
    boardSessionRef.current = loaded;
    setBoardSession(loaded);
    setActiveBoardId(
      loaded.boardId && boards.some((b) => b.id === loaded.boardId)
        ? loaded.boardId
        : defaultBoardId
    );
    setSearchQuery('');
    setActiveFilter('all');
  }, [eventId, boards, defaultBoardId, policy.preview.isActive]);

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
    searchQuery.trim() !== '' ||
    labelModeOverride !== null ||
    showPointsBadgeOverride !== null ||
    showTooltipImagesOverride !== null;

  const handleResetDisplayDefaults = () => {
    setActiveFilter('all');
    setSearchQuery('');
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

  // Enforce default/private team selection (`session_own`: fresh tab -> own team; same tab -> last viewed)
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
    const availableTeamIds = Object.keys(policy.board.filterVisibleTeams(teams));
    if (isTeamLockedToOwn) {
      if (userTeamId && selectedTeamId !== userTeamId) {
        setSelectedTeamId(userTeamId);
      }
      return;
    }
    if (availableTeamIds.length === 0) {
      lastAutoTeamKeyRef.current = null;
      return;
    }

    const autoKey = `${eventId}:${userTeamId ?? 'none'}`;
    if (!selectedTeamId || !availableTeamIds.includes(selectedTeamId) || lastAutoTeamKeyRef.current !== autoKey) {
      lastAutoTeamKeyRef.current = autoKey;
      const targetTeamId = resolveInitialBoardTeamId({
        userTeamId,
        isTeamLockedToOwn,
        sessionTeamId: boardSessionRef.current.teamId,
        availableTeamIds,
        currentSelectedTeamId: selectedTeamId,
      });
      if (targetTeamId !== selectedTeamId) {
        setSelectedTeamId(targetTeamId);
      }
    }
  }, [
    eventId,
    policy,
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
  const isOwnTeam = Boolean(activeTeam && userTeamId && activeTeam.id === userTeamId);
  const visibleTeamsList = useMemo(() => Object.values(visibleTeams), [visibleTeams]);
  const activeTeamCaptains = useMemo(
    () => (activeTeam ? getTeamCaptainNames(activeTeam) : []),
    [activeTeam]
  );

  const handleSelectTeam = useCallback(
    (nextTeamId: string) => {
      setSelectedTeamId(nextTeamId);
      if (!policy.preview.isActive) {
        persistSessionUpdate((prev) => ({ ...prev, teamId: nextTeamId }));
      }
    },
    [setSelectedTeamId, policy.preview.isActive, persistSessionUpdate]
  );

  const handleSelectBoard = useCallback(
    (nextBoardId: string) => {
      setActiveBoardId(nextBoardId);
      if (!policy.preview.isActive) {
        persistSessionUpdate((prev) => ({ ...prev, boardId: nextBoardId }));
      }
    },
    [policy.preview.isActive, persistSessionUpdate]
  );

  const handleHeightPresetChange = useCallback(
    (nextPreset: BoardCanvasHeightPreset) => {
      persistSessionUpdate((prev) => ({ ...prev, heightPreset: nextPreset }));
    },
    [persistSessionUpdate]
  );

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

  const filteredTiles = useMemo(
    () =>
      filterBoardTilesBySearch(computedTiles, {
        activeFilter,
        searchQuery: '',
        isCensored,
      }),
    [computedTiles, activeFilter, isCensored]
  );

  const statusCounts = useMemo(() => {
    const counts: Partial<Record<CanonicalTileStatus, number>> = {};
    for (const status of BOARD_FILTER_STATUS_ORDER) {
      counts[status] = 0;
    }
    for (const { status } of computedTiles) {
      const key = status as CanonicalTileStatus;
      counts[key] = (counts[key] ?? 0) + 1;
    }
    return counts;
  }, [computedTiles]);

  const allKnownTiles = useMemo(() => {
    if (!isMultiBoard) return tiles;
    const merged: Record<string, TileDefinition> = { ...tiles };
    for (const doc of Object.values(boardDocsById)) {
      if (doc?.tiles) {
        Object.assign(merged, doc.tiles);
      }
    }
    return merged;
  }, [isMultiBoard, tiles, boardDocsById]);

  const needsActionSummary = useMemo(
    () =>
      summarizeTeamNeedsAction({
        tileStates: progression.tileStates,
        boards,
        knownTiles: allKnownTiles,
        defaultBoardId,
      }),
    [progression.tileStates, boards, allKnownTiles, defaultBoardId]
  );

  // Lazy rules-safe discovery: ONLY subscribe to other unlocked boards when own team has
  // unresolved `needs_action` tile(s) whose board doc hasn't been cached yet.
  useEffect(() => {
    if (!isOwnTeam || !isMultiBoard || needsActionSummary.unresolvedTileIds.length === 0) {
      return;
    }
    for (const b of boards) {
      if (boardDocsById[b.id]) continue;
      const isStarter =
        b.order === 0 && (!b.unlockConditions || b.unlockConditions.length === 0);
      const isReadable =
        subscriptionScope.isStaff || isStarter || callerUnlockedBoardIds.includes(b.id);
      if (isReadable && subscriptionScope.canSubscribeBoardDoc(b.id, isReadable)) {
        ensureBoardDocSubscription(eventId, b.id, subscriptionScope.listenerScopeKey);
      }
    }
  }, [
    isOwnTeam,
    isMultiBoard,
    needsActionSummary.unresolvedTileIds.length,
    boards,
    boardDocsById,
    subscriptionScope,
    callerUnlockedBoardIds,
    eventId,
    ensureBoardDocSubscription,
  ]);

  // Clear flash state on unmount or when switching events/teams
  useEffect(() => {
    setIsNeedsActionFlashActive(false);
    if (needsActionFlashTimerRef.current !== null) {
      window.clearTimeout(needsActionFlashTimerRef.current);
      needsActionFlashTimerRef.current = null;
    }
  }, [eventId, effectiveTeamId]);

  useEffect(() => {
    return () => {
      if (needsActionFlashTimerRef.current !== null) {
        window.clearTimeout(needsActionFlashTimerRef.current);
      }
    };
  }, []);

  const crossBoardNeedsActionCount = isOwnTeam ? needsActionSummary.totalCount : 0;

  // Lazy rules-safe discovery for search: once the user focuses/types in Find tile...,
  // load any other caller-readable unlocked boards so search covers all visible tiles.
  useEffect(() => {
    if (!hasActivatedSearch || !isMultiBoard) return;
    for (const b of boards) {
      if (boardDocsById[b.id]) continue;
      if (!unlockedBoardIdsSet.has(b.id)) continue;
      const isStarter =
        b.order === 0 && (!b.unlockConditions || b.unlockConditions.length === 0);
      const isReadable =
        subscriptionScope.isStaff || isStarter || callerUnlockedBoardIds.includes(b.id);
      if (isReadable && subscriptionScope.canSubscribeBoardDoc(b.id, isReadable)) {
        ensureBoardDocSubscription(eventId, b.id, subscriptionScope.listenerScopeKey);
      }
    }
  }, [
    hasActivatedSearch,
    isMultiBoard,
    boards,
    boardDocsById,
    unlockedBoardIdsSet,
    subscriptionScope,
    callerUnlockedBoardIds,
    eventId,
    ensureBoardDocSubscription,
  ]);

  const searchableTiles = useMemo(() => {
    if (!searchQuery.trim()) return [];
    const items: Array<{
      tile: TileDefinition;
      status: CanonicalTileStatus;
      boardId: string;
      boardTitle: string;
      boardOrder: number;
    }> = [];
    const seen = new Set<string>();

    const pushTile = (tile: TileDefinition, boardId: string, boardTitle: string, boardOrder: number) => {
      const key = `${boardId}:${tile.id}`;
      if (seen.has(key)) return;
      seen.add(key);
      const status = computeTileStatus(tile, {
        teamTileStates: progression.tileStates,
        unlockOnVerifiedOnly,
        conditionContext: tileConditionContext,
      });
      items.push({
        tile,
        status: (normalizeTileStatus(status) ?? 'locked') as CanonicalTileStatus,
        boardId,
        boardTitle,
        boardOrder,
      });
    };

    for (const b of boards) {
      const isUnlocked = !isMultiBoard || unlockedBoardIdsSet.has(b.id);
      if (!isUnlocked) continue;
      const title = formatVisibleBoardTitle(b, true);
      const bDoc = isMultiBoard ? boardDocsById[b.id] : null;
      if (bDoc && bDoc.id === b.id) {
        for (const id of bDoc.tileOrder) {
          const t = bDoc.tiles[id];
          if (t) pushTile(t, b.id, title, b.order);
        }
      } else {
        for (const id of tileOrder) {
          const t = tiles[id];
          if (!t) continue;
          if (!isMultiBoard || getTileBoardId(t, defaultBoardId) === b.id) {
            pushTile(t, b.id, title, b.order);
          }
        }
      }
    }
    return items;
  }, [
    searchQuery,
    boards,
    isMultiBoard,
    unlockedBoardIdsSet,
    boardDocsById,
    tileOrder,
    tiles,
    defaultBoardId,
    progression.tileStates,
    unlockOnVerifiedOnly,
    tileConditionContext,
  ]);

  const searchResults = useMemo(
    () =>
      searchVisibleBoardTiles(searchableTiles, {
        query: searchQuery,
        isCensored,
        getStatusLabel: (st) => TILE_STATUS_META[st].label,
      }),
    [searchableTiles, searchQuery, isCensored]
  );

  useEffect(() => {
    setLocatedTilePulse(null);
    setHoveredSearchTileId(null);
    setCanvasFocusTarget(null);
    if (locatePulseTimerRef.current !== null) {
      window.clearTimeout(locatePulseTimerRef.current);
      locatePulseTimerRef.current = null;
    }
  }, [eventId, effectiveTeamId]);

  useEffect(() => {
    return () => {
      if (locatePulseTimerRef.current !== null) {
        window.clearTimeout(locatePulseTimerRef.current);
      }
    };
  }, []);

  const handleOpenSearchResult = useCallback(
    (result: BoardTileSearchResult<TileDefinition, CanonicalTileStatus>) => {
      setHoveredTile(null);
      setHoveredSearchTileId(null);
      if (result.boardId !== activeBoard.id) {
        handleSelectBoard(result.boardId);
      }
      if (policy.board.canOpenTileModal(result.status)) {
        setSelectedTileId(result.tile.id);
        setSubmissionModalTile(result.tile);
      }
      setSearchQuery('');
    },
    [activeBoard.id, handleSelectBoard, policy.board, setSelectedTileId]
  );

  const handleLocateSearchResult = useCallback(
    (result: BoardTileSearchResult<TileDefinition, CanonicalTileStatus>) => {
      setHoveredTile(null);
      setHoveredSearchTileId(null);
      setActiveFilter((prev) => (prev !== 'all' && prev !== result.status ? 'all' : prev));
      if (result.boardId !== activeBoard.id) {
        handleSelectBoard(result.boardId);
      }
      const nextNonce = Date.now();
      const { x, y, width, height } = result.tile.bounds;
      setCanvasFocusTarget({
        x: x + width / 2,
        y: y + height / 2,
        width,
        height,
        nonce: nextNonce,
      });
      setLocatedTilePulse({ tileId: result.tile.id, nonce: nextNonce });
      if (locatePulseTimerRef.current !== null) {
        window.clearTimeout(locatePulseTimerRef.current);
      }
      locatePulseTimerRef.current = window.setTimeout(() => {
        setLocatedTilePulse(null);
        locatePulseTimerRef.current = null;
      }, 2600);
    },
    [activeBoard.id, handleSelectBoard]
  );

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

  const activeBoardTarget = boardTargetsById.get(activeBoard.id) ?? null;

  const boardMetaById = useMemo<Record<string, BoardHeroBoardMeta>>(() => {
    const out: Record<string, BoardHeroBoardMeta> = {};
    for (const b of boards) {
      const target = boardTargetsById.get(b.id) ?? null;
      out[b.id] = {
        score: progression.boardScores[b.id] ?? 0,
        tilesDone: progression.boardTileCounts[b.id] ?? 0,
        target: target ? { kind: target.kind, target: target.target } : null,
        hasSavedZoom: Boolean(boardSession.transformsByBoardId[b.id]),
        needsActionCount: isOwnTeam ? (needsActionSummary.countsByBoardId[b.id] ?? 0) : 0,
      };
    }
    return out;
  }, [
    boards,
    boardTargetsById,
    progression.boardScores,
    progression.boardTileCounts,
    boardSession.transformsByBoardId,
    isOwnTeam,
    needsActionSummary.countsByBoardId,
  ]);

  const teamSubtitleById = useMemo(() => {
    const map: Record<string, string> = {};
    for (const team of visibleTeamsList) {
      const p = teamProgress[team.id];
      map[team.id] =
        isMultiBoard && showBoardPoints && !showTotalPoints
          ? `${p?.boardScores?.[activeBoard.id] ?? 0}${activeBoardTarget?.kind === 'points' ? `/${activeBoardTarget.target}` : ''} pts`
          : hidePoints || !showTotalPoints
            ? `${p?.completedTileCount || 0} tiles`
            : `${p?.totalScore || 0} pts`;
    }
    return map;
  }, [visibleTeamsList, teamProgress, isMultiBoard, showBoardPoints, showTotalPoints, activeBoard.id, activeBoardTarget, hidePoints]);

  const handleBoardTransformChange = useCallback(
    (nextTransform: BoardViewTransform | null) => {
      if (policy.preview.isActive) return;
      persistSessionUpdate((prev) => {
        const nextMap = { ...prev.transformsByBoardId };
        if (nextTransform) {
          nextMap[activeBoard.id] = nextTransform;
        } else {
          delete nextMap[activeBoard.id];
        }
        return { ...prev, transformsByBoardId: nextMap };
      });
    },
    [policy.preview.isActive, persistSessionUpdate, activeBoard.id]
  );

  const handleJumpToNeedsAction = useCallback(() => {
    if (!isOwnTeam || needsActionSummary.totalCount === 0) return;

    // Never filter the board down to needs_action — only clear unrelated filters/search
    // so the flagged tile(s) are guaranteed not to be hidden when jumping.
    setActiveFilter((prev) => (prev !== 'all' && prev !== 'needs_action' ? 'all' : prev));
    setSearchQuery((prev) => (prev.trim().length > 0 ? '' : prev));

    const targetBoardId = pickNextNeedsActionBoard(
      needsActionSummary.boardIdsWithAction,
      activeBoard.id
    );
    if (targetBoardId && targetBoardId !== activeBoard.id) {
      handleSelectBoard(targetBoardId);
    }

    setNeedsActionFlashNonce((n) => n + 1);
    setIsNeedsActionFlashActive(true);
    if (needsActionFlashTimerRef.current !== null) {
      window.clearTimeout(needsActionFlashTimerRef.current);
    }
    needsActionFlashTimerRef.current = window.setTimeout(() => {
      setIsNeedsActionFlashActive(false);
      needsActionFlashTimerRef.current = null;
    }, 2600);
  }, [
    isOwnTeam,
    needsActionSummary.totalCount,
    needsActionSummary.boardIdsWithAction,
    activeBoard.id,
    handleSelectBoard,
  ]);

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

    const status = computeTileStatus(tile, {
      teamTileStates: progression.tileStates,
      unlockOnVerifiedOnly,
      conditionContext: tileConditionContext,
    });

    if (policy.board.canOpenTileModal(status)) {
      setSelectedTileId(tile.id);
      setSubmissionModalTile(tile);
    } else {
      setSelectedTileId(null);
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

  const scoreSummaryText =
    !useTilePoints || (!showBoardPoints && !showTotalPoints)
      ? isMultiBoard
        ? `Board ${activeBoardTilesDone}${activeBoardTarget?.kind === 'tiles' ? `/${activeBoardTarget.target}` : ''} • Total ${totalCompletedCount} tiles`
        : `${totalCompletedCount} tiles`
      : isMultiBoard
        ? [
            showBoardPoints
              ? `Board ${activeBoardScore}${activeBoardTarget?.kind === 'points' ? `/${activeBoardTarget.target}` : ''} pts`
              : null,
            showTotalPoints
              ? `Total ${progression.totalScore} pts${progression.bonusTileScore > 0 ? ` (+${progression.bonusTileScore} bonus)` : ''}${progression.adjustmentScore !== 0 ? ` (${progression.adjustmentScore > 0 ? '+' : ''}${progression.adjustmentScore} adj)` : ''}`
              : null,
          ]
            .filter(Boolean)
            .join(' • ')
        : `${progression.totalScore} pts${progression.bonusTileScore > 0 ? ` (+${progression.bonusTileScore} bonus)` : ''}${progression.adjustmentScore !== 0 ? ` (${progression.adjustmentScore > 0 ? '+' : ''}${progression.adjustmentScore} adj)` : ''}`;

  const compactScoreText =
    !useTilePoints || (!showBoardPoints && !showTotalPoints)
      ? isMultiBoard && activeBoardTarget?.kind === 'tiles'
        ? `${activeBoardTilesDone}/${activeBoardTarget.target} · ${totalCompletedCount}t`
        : `${totalCompletedCount} tiles`
      : isMultiBoard && showBoardPoints && showTotalPoints
        ? `${activeBoardScore}${activeBoardTarget?.kind === 'points' ? `/${activeBoardTarget.target}` : ''} · ${progression.totalScore}p`
        : isMultiBoard && showBoardPoints
          ? `${activeBoardScore}${activeBoardTarget?.kind === 'points' ? `/${activeBoardTarget.target}` : ''} pts`
          : `${progression.totalScore} pts`;

  return (
    <div style={{ padding: '1rem 1.25rem', maxWidth: '1600px', margin: '0 auto', width: '100%' }}>
      {/* Admin Setup Mode Warning */}
      {policy.board.showSetupModeWarning && (
        <StatusBanner
          tone="warning"
          icon={<AlertTriangle size={18} />}
          style={{ marginBottom: '0.85rem', fontWeight: 700, fontSize: '0.92rem' }}
        >
          SETUP MODE IS ON — Board is hidden from non-God-View users.
        </StatusBanner>
      )}

      {/* Archived Event Banner */}
      {isArchived && (
        <StatusBanner
          tone="neutral"
          icon={<Archive size={16} />}
          style={{ marginBottom: '0.85rem', fontSize: '0.88rem' }}
        >
          <strong>Archived Event:</strong> This board is preserved in read-only mode for historical viewing.
        </StatusBanner>
      )}

      {/* Censored Banner */}
      {isCensored && (
        <StatusBanner
          tone="info"
          icon={<Lock size={16} />}
          style={{ marginBottom: '0.85rem', fontSize: '0.88rem' }}
          action={
            policy.board.canBypassGatesWithGodView ? (
              <button
                type="button"
                className="btn btn-secondary"
                style={{ padding: '4px 10px', fontSize: '0.78rem' }}
                onClick={togglePrivilegedViewMode}
              >
                <Eye size={14} />
                <span>Switch to God View</span>
              </button>
            ) : undefined
          }
        >
          Tile details are censored until the event begins. Submissions are paused.
        </StatusBanner>
      )}

      {/* Unified Edge-Feather Fluid Board Hero (banner, team identity, static score, pickers) */}
      <BoardHero
        activeTeam={activeTeam}
        activeTeamColors={activeTeamColors}
        isOwnTeam={isOwnTeam}
        captainNames={activeTeamCaptains}
        visibleTeams={visibleTeamsList}
        effectiveTeamId={effectiveTeamId}
        userTeamId={userTeamId}
        isTeamLockedToOwn={isTeamLockedToOwn}
        onSelectTeam={handleSelectTeam}
        teamSubtitleById={teamSubtitleById}
        boards={boards}
        activeBoard={activeBoard}
        activeBoardTitle={activeBoardTitle}
        unlockedBoardIdsSet={unlockedBoardIdsSet}
        boardMetaById={boardMetaById}
        onSelectBoard={handleSelectBoard}
        showBoardPoints={showBoardPoints}
        useTilePoints={useTilePoints}
        scoreSummaryText={scoreSummaryText}
        compactScoreText={compactScoreText}
        isAdminGodView={isAdminGodView}
        countdownBanner={countdownBanner}
        needsActionCount={crossBoardNeedsActionCount}
        onFilterNeedsAction={handleJumpToNeedsAction}
        eventFallbackTitle={config.pageTitle}
      />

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
          sizingMode="aspect_tall"
          heightPreset={boardSession.heightPreset}
          onHeightPresetChange={handleHeightPresetChange}
          wheelZoomMode="ctrl_required"
          enableFullscreen
          showZoomHintPill
          transformResetKey={`${eventId}:${activeBoard.id}`}
          initialTransform={boardSession.transformsByBoardId[activeBoard.id] ?? null}
          onTransformChange={handleBoardTransformChange}
          focusTarget={canvasFocusTarget}
        >
          {filteredTiles.map(({ tile, status }) => (
            <SvgTile
              key={tile.id}
              tile={tile}
              status={status}
              eventConfig={config}
              isSelected={submissionModalTile?.id === tile.id}
              isPrereqHighlighted={hoveredPrereqIds.has(tile.id)}
              forceHover={hoveredSearchTileId === tile.id}
              isCensored={isCensored}
              allowLockedClick={policy.board.canClickLockedTiles}
              attentionPulseKey={
                locatedTilePulse?.tileId === tile.id
                  ? locatedTilePulse.nonce
                  : isOwnTeam && isNeedsActionFlashActive && status === 'needs_action'
                    ? needsActionFlashNonce
                    : 0
              }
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

      {/* Single 2-Row Below-Board Footer Card (`two_row_single`) */}
      {isActiveBoardUnlocked && (
        <div className="card board-footer-card">
          <BoardStatusLegend
            config={config}
            activeFilter={activeFilter}
            onSelectFilter={setActiveFilter}
            countsByStatus={statusCounts}
            totalCount={computedTiles.length}
            highlightNeedsAction={isOwnTeam}
          />

          <div className="board-footer-row-2">
            <div className="board-footer-controls">
              <BoardTileSearch
                query={searchQuery}
                onQueryChange={setSearchQuery}
                results={searchResults}
                config={config}
                isMultiBoard={isMultiBoard}
                activeBoardId={activeBoard.id}
                isCensored={isCensored}
                hidePoints={hidePoints}
                canClickLockedTiles={policy.board.canClickLockedTiles}
                onFocusSearch={() => setHasActivatedSearch(true)}
                onOpenTile={handleOpenSearchResult}
                onLocateTile={handleLocateSearchResult}
                onHoverTileId={setHoveredSearchTileId}
              />

              <select
                className="input"
                aria-label="Tile labels"
                title="Tile label display"
                style={{ width: 'auto', padding: '5px 8px', fontSize: '0.78rem' }}
                value={effectiveLabelMode}
                onChange={(e) => handleLabelModeChange(e.target.value as TileLabelMode)}
              >
                <option value="none">Hidden</option>
                <option value="id">IDs</option>
                <option value="name">Names</option>
                <option value="both">ID + Name</option>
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
                  Pts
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
                {effectiveShowTooltipImages ? 'Tooltip Img' : 'Img Off'}
              </button>

              <button
                type="button"
                className="btn btn-secondary"
                disabled={!hasLocalDisplayOverride}
                onClick={handleResetDisplayDefaults}
                title="Reset filters, search, labels, and points display back to this event's defaults"
                style={{ padding: '5px 10px', fontSize: '0.78rem' }}
              >
                <RotateCcw size={13} />
                <span>Reset</span>
              </button>
            </div>

            <div className="board-footer-hover-readout">
              {hoveredTile ? (
                <>
                  <Sparkles size={13} color="var(--accent-primary)" style={{ flexShrink: 0 }} />
                  <strong>
                    {isCensored ? hoveredTile.id : `${hoveredTile.id}: ${hoveredTile.name}`}
                  </strong>
                  {!isCensored && !hidePoints && (
                    <span style={{ color: 'var(--text-secondary)' }}>
                      ({hoveredTile.points} pts)
                    </span>
                  )}
                </>
              ) : (
                <span>Hover a tile to inspect</span>
              )}
            </div>
          </div>
        </div>
      )}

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
          onClose={() => {
            setSubmissionModalTile(null);
            setSelectedTileId(null);
          }}
        />
      )}
    </div>
  );
};
