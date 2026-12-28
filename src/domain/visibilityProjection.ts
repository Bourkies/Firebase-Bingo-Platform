import type { EventAccessPolicy } from './accessPolicy';
import {
  getDefaultSlotLabel,
  getTileBoardId,
  isTileStatusScored,
  rankingConfigUsesMetric,
  redactStandingsSummaryForVisibility,
  resolveBoardProgressTarget,
  resolveEffectiveRankingConfig,
  resolveScoreboardVisibility,
  resolveShowBoardPoints,
  resolveShowTotalPoints,
  resolveTileCompletionTime,
  resolveUseTilePoints,
  resolveVisibilityConfig,
} from './conditions';
import {
  buildRosterOnlyTeamScorecard,
  buildScoreboard,
  buildStandingsSummary,
  type ScoreActivityItem,
  type ScoreChartPoint,
  type TeamScorecard,
} from './scoring';
import { resolveTeamColors } from './teamColors';
import { resolveTileIdentityStamp } from '../utils/tileIconStamp';
import type {
  BoardActivityDoc,
  BoardIndexEntry,
  EventConfig,
  ScoreAdjustment,
  ScoringMode,
  StandingsActivityItem,
  StandingsSummaryDoc,
  StandingsTimelineEvent,
  TeamAccessDoc,
  TeamDefinition,
  TeamProgress,
  TileDefinition,
  TileIconStamp,
  TileProgressStatus,
} from '../types';

export type ScorecardRestrictionReason =
  | 'standings_only'
  | 'rival_scores_hidden'
  | null;

export type ActivityTileTooltipData =
  | {
      kind: 'masked';
      title: string;
      points: number | null;
    }
  | {
      kind: 'tile';
      tileId: string;
      name: string;
      description: string;
      isBonusTile: boolean;
      points: number | null;
      stamp: TileIconStamp | null;
    };

export interface ProjectedTeamScorecard {
  scorecard: TeamScorecard;
  isSpoilerRestricted: boolean;
  restrictionReason: ScorecardRestrictionReason;
  rank: number | null;
  teamScore: number | null;
  teamTilesCompleted: number | null;
}

export interface ProjectedScoreboardRow {
  teamId: string;
  team: TeamDefinition | undefined;
  teamName: string;
  rank: number | null;
  isOwn: boolean;
  canSeeStage: boolean;
  canSeeScores: boolean;
  rankedByMetric: string | null;
  rankedByLabel: string | null;
  score: number | null;
  completedCount: number | null;
  completionPercentage: number | null;
  furthestBoardId: string | null;
  stageLabel: string | null;
  furthestBoardScore: number | null;
  formattedBoardPoints: string | null;
  finishedAt: number | null;
  lastCompletionTime: number | null;
  bonusTileScore: number;
  adjustmentScore: number;
  progressionTierLabel: string | null;
  progressionReachedAt: number | null;
  progressionReachedTileId: string | null;
  heroBadge: string;
}

export interface ProjectedAdjustmentItem {
  adjustment: ScoreAdjustment;
  team: TeamDefinition | undefined;
  scopeLabel: string;
}

export interface ExclTop2Leader {
  teamId: string;
  team: TeamDefinition | undefined;
  score: number;
}

export interface ScoreboardColumnFlags {
  showProgression: boolean;
  showStage: boolean;
  showBoardPoints: boolean;
  showTiles: boolean;
  showTieBreaker: boolean;
  showScore: boolean;
}

export interface ProjectScoreboardViewParams {
  eventId: string;
  policy: EventAccessPolicy;
  config: EventConfig;
  boards: BoardIndexEntry[];
  teams: Record<string, TeamDefinition>;
  teamProgress: Record<string, TeamProgress>;
  tiles: Record<string, TileDefinition>;
  adjustments: ScoreAdjustment[];
  standingsSummary: StandingsSummaryDoc | null;
  boardActivityById?: Record<string, BoardActivityDoc | null>;
  ownTeamAccess?: Pick<
    TeamAccessDoc,
    'unlockedBoardIds' | 'currentRank' | 'rankedByMetric' | 'rankedByLabel'
  > | null;
  viewerUnlockedBoardIds: Set<string>;
  selectedFilterTeam: string;
  activityLimit?: number;
}

export interface ScoreboardViewProjection {
  mode: 'standings_only' | 'full';
  isMultiBoard: boolean;
  isRaceMode: boolean;
  hasTileProgression: boolean;
  hasMixedCriteria: boolean;
  useTilePoints: boolean;
  hidePoints: boolean;
  showBoardPoints: boolean;
  showTotalPoints: boolean;
  hideTotalPoints: boolean;
  totalTilesCount: number;
  modeSubtitle: string;
  isUsingPreviewStandingsFallback: boolean;
  hasMaskedActivityItems: boolean;
  visibleTeamsRecord: Record<string, TeamDefinition>;
  filterableTeams: TeamDefinition[];
  allRows: ProjectedScoreboardRow[];
  podiumRows: ProjectedScoreboardRow[];
  tableRows: ProjectedScoreboardRow[];
  exclTop2Leader: ExclTop2Leader | null;
  columns: ScoreboardColumnFlags;
  chartSeries: ScoreChartPoint[];
  chartTeamIds: string[];
  activityFeed: ScoreActivityItem[];
  visibleAdjustments: ProjectedAdjustmentItem[];
  resolveTeamScorecard: (teamId: string | null) => ProjectedTeamScorecard | null;
  resolveActivityTileTooltip: (item: ScoreActivityItem) => ActivityTileTooltipData | null;
}

/**
 * Formats a board title while respecting `hideTitleUntilUnlocked` for locked boards.
 */
export function formatVisibleBoardTitle(
  board: Pick<BoardIndexEntry, 'order' | 'title' | 'hideTitleUntilUnlocked'> & {
    id?: string;
  },
  isUnlocked: boolean
): string {
  if (!isUnlocked && board.hideTitleUntilUnlocked) {
    return `Board ${board.order + 1}`;
  }
  return board.title?.trim() || `Board ${board.order + 1}`;
}

/**
 * Resolves the set of board IDs unlocked for the currently viewed team on BoardPage.
 * Only `canBypassAll` (strictly `policy.board.canBypassBoardLocks`, i.e. effective God View)
 * lifts locked boards.
 */
export function resolveBoardUnlockedSet(params: {
  boards: BoardIndexEntry[];
  canBypassAll?: boolean;
  teamAccess?: Pick<TeamAccessDoc, 'unlockedBoardIds' | 'manualLockedBoardIds'> | null;
  progressUnlockedBoardIds?: string[] | null;
  fallbackUnlockedBoardIds?: string[];
}): Set<string> {
  const {
    boards,
    canBypassAll = false,
    teamAccess,
    progressUnlockedBoardIds,
    fallbackUnlockedBoardIds = [],
  } = params;

  const set = new Set<string>();
  if (canBypassAll) {
    for (const board of boards) {
      set.add(board.id);
    }
    return set;
  }

  const manualLocked = new Set(teamAccess?.manualLockedBoardIds || []);
  if (
    boards[0] &&
    boards[0].unlockConditions.length === 0 &&
    !manualLocked.has(boards[0].id)
  ) {
    set.add(boards[0].id);
  }

  const trusted = teamAccess?.unlockedBoardIds ?? progressUnlockedBoardIds;
  if (trusted && trusted.length > 0) {
    for (const bid of trusted) {
      if (!manualLocked.has(bid)) set.add(bid);
    }
  } else {
    for (const bid of fallbackUnlockedBoardIds) {
      if (!manualLocked.has(bid)) set.add(bid);
    }
  }

  return set;
}

/**
 * Resolves the set of board IDs whose titles and unlock thresholds the current viewer
 * may see on the Scoreboard. Unmasks all boards only in God View or archived events.
 */
export function resolveViewerUnlockedBoardIds(params: {
  boards: BoardIndexEntry[];
  unmaskAll: boolean;
  ownTeamAccess?: Pick<TeamAccessDoc, 'unlockedBoardIds'> | null;
  ownProgressUnlockedBoardIds?: string[] | null;
}): Set<string> {
  const ids = new Set<string>();
  if (params.unmaskAll) {
    for (const b of params.boards) ids.add(b.id);
    return ids;
  }
  for (const b of params.boards) {
    if (!b.unlockConditions || b.unlockConditions.length === 0) {
      ids.add(b.id);
    }
  }
  for (const id of params.ownTeamAccess?.unlockedBoardIds ?? []) {
    ids.add(id);
  }
  for (const id of params.ownProgressUnlockedBoardIds ?? []) {
    ids.add(id);
  }
  return ids;
}

function buildModeSubtitle(params: {
  effectiveRanking: ReturnType<typeof resolveEffectiveRankingConfig>;
  useTilePoints: boolean;
  hasTileProgression: boolean;
  isRaceMode: boolean;
  hidePoints: boolean;
}): string {
  const { effectiveRanking, useTilePoints, hasTileProgression, isRaceMode, hidePoints } =
    params;
  if (effectiveRanking.slots.length > 0) {
    const slotParts = effectiveRanking.slots.map((s, idx) => {
      const effMetric =
        s.metric === 'total_points' && !useTilePoints ? 'tile_count' : s.metric;
      const label = s.label?.trim() || getDefaultSlotLabel(effMetric, useTilePoints);
      return `#${idx + 1}: ${label}`;
    });
    const remMetric =
      effectiveRanking.remainingRule.metric === 'total_points' && !useTilePoints
        ? 'tile_count'
        : effectiveRanking.remainingRule.metric;
    const remLabel =
      effectiveRanking.remainingRule.label?.trim() ||
      getDefaultSlotLabel(remMetric, useTilePoints);
    return `${slotParts.join(' • ')} • #${effectiveRanking.slots.length + 1}+: ${remLabel}`;
  }
  if (hasTileProgression) {
    return 'Ranked by Tile Progression ladder, then earliest completion tie-breaker.';
  }
  if (isRaceMode) {
    return 'Board Progression Race — ranked by fastest Race Finish, furthest board, board points, then total points.';
  }
  if (hidePoints) {
    return 'Ranked by total completed tiles, then earliest completion tie-breaker.';
  }
  return 'Standings ranked by total points, then earliest completion tie-breaker.';
}

function formatHeroBadge(params: {
  rankedByMetric: string | null;
  progressionTierLabel: string | null;
  finishedAt: number | null;
  stageLabel: string | null;
  score: number;
  completedCount: number;
  hideTotalPoints: boolean;
}): string {
  if (params.rankedByMetric === 'tile_progression') {
    return params.progressionTierLabel || 'Pre-ladder';
  }
  if (params.rankedByMetric === 'board_progression') {
    if (params.finishedAt) return 'FINISHED';
    return params.stageLabel || 'Stage 1';
  }
  if (params.rankedByMetric === 'tile_count' || params.hideTotalPoints) {
    return `${params.completedCount} TILES`;
  }
  return `${params.score} PTS`;
}

function buildPreviewSummaryFeedAndTimeline(params: {
  fullSnapshot: ReturnType<typeof buildScoreboard>;
  allowedTeamIds: Set<string>;
  boards: BoardIndexEntry[];
  tiles: Record<string, TileDefinition>;
  isPrivateBoard: boolean;
  viewerUnlockedBoardIds: Set<string>;
  vis: {
    showRivalStage: boolean;
    showRivalScores: boolean;
    showProgressChart: boolean;
    showActivityFeed: boolean;
    showActivityContributors: boolean;
    maskLockedBoardActivity: boolean;
  };
  useTilePoints: boolean;
  scoreOnVerifiedOnly: boolean;
  adjustments: ScoreAdjustment[];
}): {
  recentActivity: StandingsActivityItem[];
  timelineEvents: StandingsTimelineEvent[];
} {
  const {
    fullSnapshot,
    allowedTeamIds,
    boards,
    tiles,
    isPrivateBoard,
    viewerUnlockedBoardIds,
    vis,
    useTilePoints,
    scoreOnVerifiedOnly,
    adjustments,
  } = params;

  const isMultiBoard = boards.length > 1;
  const defaultBoardId = boards[0]?.id;
  const boardById = new Map(boards.map((b) => [b.id, b]));
  const shouldMask = isMultiBoard && isPrivateBoard && vis.maskLockedBoardActivity;

  const recentActivity: StandingsActivityItem[] = [];
  const timelineEvents: StandingsTimelineEvent[] = [];

  if (vis.showActivityFeed || (vis.showProgressChart && vis.showRivalScores)) {
    for (const standing of fullSnapshot.standings) {
      const teamId = standing.team.id;
      if (!allowedTeamIds.has(teamId)) continue;
      const rosterMap = new Map(
        (standing.team.roster || []).map((m) => [m.uid, m.displayName || m.discordId || m.uid])
      );

      for (const [tileId, state] of Object.entries(standing.progress.tileStates || {})) {
        if (!isTileStatusScored(state.status, scoreOnVerifiedOnly)) continue;
        const tile = tiles[tileId];
        const boardId = getTileBoardId(tile ?? { id: tileId }, defaultBoardId);
        const board = boardById.get(boardId);
        const isMasked = Boolean(shouldMask && !viewerUnlockedBoardIds.has(boardId));
        const compTs = resolveTileCompletionTime(state);
        if (compTs <= 0) continue;

        const pts = tile?.points ?? state.pointsAwarded ?? 0;
        const players: string[] = [];
        if (vis.showActivityContributors) {
          const seen = new Set<string>();
          if (state.playerIds?.length) {
            state.playerIds.forEach((uid, idx) => {
              const name = rosterMap.get(uid) || state.players?.[idx] || uid;
              if (name && !seen.has(name)) {
                seen.add(name);
                players.push(name);
              }
            });
          } else {
            for (const n of state.players || []) {
              const t = n.trim();
              if (t && !seen.has(t)) {
                seen.add(t);
                players.push(t);
              }
            }
          }
        }

        const maskedTitle = !vis.showRivalStage
          ? 'Hidden Board Tile'
          : board?.hideTitleUntilUnlocked
            ? `Board ${board.order + 1} Tile`
            : `${board?.title?.trim() || `Board ${(board?.order ?? 0) + 1}`} Tile`;
        const safeTileName = isMasked ? maskedTitle : tile?.name || tileId;

        if (vis.showActivityFeed) {
          recentActivity.push({
            teamId,
            boardId: isMasked && !vis.showRivalStage ? null : boardId,
            tileId: isMasked ? '' : tileId,
            tileName: safeTileName,
            tilePoints: vis.showRivalScores ? pts : 0,
            status: state.status,
            timestamp: compTs,
            players,
            isMasked,
          });
        }

        const delta = useTilePoints ? pts : 1;
        if (vis.showProgressChart && vis.showRivalScores && delta > 0) {
          timelineEvents.push({
            teamId,
            timestamp: compTs,
            kind: 'tile',
            delta,
            boardId: isMasked && !vis.showRivalStage ? null : boardId,
            tileId: isMasked ? null : tileId,
            tileName: safeTileName,
            isBonusTile: Boolean(tile?.isBonusTile),
            players,
            reason: null,
            isMasked,
          });
        }
      }

      if (vis.showProgressChart && vis.showRivalScores && useTilePoints) {
        for (const adj of adjustments) {
          if (adj.teamId !== teamId || adj.isRevoked || adj.delta === 0 || adj.createdAt <= 0) {
            continue;
          }
          timelineEvents.push({
            teamId,
            timestamp: adj.createdAt,
            kind: 'adjustment',
            delta: adj.delta,
            boardId: adj.scope === 'board' ? adj.boardId ?? null : null,
            tileId: null,
            tileName: null,
            isBonusTile: false,
            players: [],
            reason: adj.reason,
            isMasked: false,
          });
        }
      }
    }
  }

  return {
    recentActivity: recentActivity.sort((a, b) => b.timestamp - a.timestamp).slice(0, 40),
    timelineEvents: timelineEvents.sort((a, b) => a.timestamp - b.timestamp).slice(-350),
  };
}

/**
 * Single deep in-process projection driving both Standings-Only and Full Scoreboard views,
 * Podium cards, Table columns, TeamScorecardModal, TeamHoverTooltip, Score Adjustments,
 * and legacy Excl-Top-2 highlights with zero rival or Fair-Play leakage.
 */
export function projectScoreboardView(
  params: ProjectScoreboardViewParams
): ScoreboardViewProjection {
  const {
    eventId,
    policy,
    config,
    boards,
    teams,
    teamProgress,
    tiles,
    adjustments,
    standingsSummary,
    boardActivityById,
    ownTeamAccess = null,
    viewerUnlockedBoardIds,
    selectedFilterTeam,
    activityLimit = 40,
  } = params;

  const isStandingsOnly = policy.scoreboard.isStandingsOnly;
  const mode: 'standings_only' | 'full' = isStandingsOnly ? 'standings_only' : 'full';
  const userTeamId = policy.userTeamId;
  const vis = policy.scoreboard.visibilityConfig;

  const scoringMode: ScoringMode = config.scoringMode ?? 'total_points';
  const useTilePoints = resolveUseTilePoints(config);
  const hidePoints = !useTilePoints;
  const effectiveRanking = resolveEffectiveRankingConfig(config);
  const hasCustomRanking = Boolean(config.rankingConfig);
  const hasTileProgression = rankingConfigUsesMetric(
    effectiveRanking,
    'tile_progression'
  );
  const hasBoardProgression = rankingConfigUsesMetric(
    effectiveRanking,
    'board_progression'
  );
  const isRaceMode = scoringMode === 'board_race' || hasBoardProgression;
  const hasMixedCriteria =
    new Set(
      [...effectiveRanking.slots, effectiveRanking.remainingRule].map((s) =>
        s.metric === 'total_points' && !useTilePoints ? 'tile_count' : s.metric
      )
    ).size > 1;

  const isMultiBoard = boards.length > 1;
  const showBoardPoints = resolveShowBoardPoints(config, isMultiBoard);
  const showTotalPoints = resolveShowTotalPoints(config, isMultiBoard);
  const hideTotalPoints = !showTotalPoints;
  const totalTilesCount = Object.keys(tiles).length || 1;
  const scoreOnVerifiedOnly = config.scoreOnVerifiedOnly !== false;

  const boardById = new Map(boards.map((b) => [b.id, b]));
  const boardTargetsById = new Map(
    boards.map((b) => [
      b.id,
      resolveBoardProgressTarget({
        boardId: b.id,
        boards,
        raceFinishConditions: config.raceFinishConditions,
        tiles,
        useTilePoints,
      }),
    ])
  );

  const formatSafeBoardLabel = (
    boardId: string | null | undefined
  ): string | null => {
    if (!boardId) return null;
    const b = boardById.get(boardId);
    if (!b) return boardId;
    return formatVisibleBoardTitle(b, viewerUnlockedBoardIds.has(boardId));
  };

  const formatBoardPoints = (
    boardId: string | null | undefined,
    score: number
  ): string => {
    if (boardId) {
      const target = boardTargetsById.get(boardId);
      if (target?.kind === 'points') {
        return `${score} / ${target.target}`;
      }
    }
    return `${score}`;
  };

  const visibleTeamsRecord = policy.scoreboard.filterVisibleTeams(teams);
  const effectiveAdjustments = isStandingsOnly
    ? policy.preview.isActive
      ? adjustments
      : userTeamId
        ? adjustments.filter((adj) => adj.teamId === userTeamId)
        : []
    : adjustments;

  const scoreboard = buildScoreboard({
    teams: visibleTeamsRecord,
    teamProgress,
    tiles,
    rules: {
      scoreOnVerifiedOnly,
      scoringMode,
      useTilePoints,
      rankingConfig: config.rankingConfig,
      boards,
      boardUnlockOnVerifiedOnly: config.boardUnlockOnVerifiedOnly,
      raceFinishConditions: config.raceFinishConditions,
    },
    adjustments: effectiveAdjustments,
    filterTeamId: selectedFilterTeam !== 'all' ? selectedFilterTeam : null,
    activityLimit,
  });

  const fullStandingByTeam = new Map(
    scoreboard.standings.map((s) => [s.team.id, s])
  );

  let effectiveStandingsSummary: StandingsSummaryDoc | null =
    standingsSummary && standingsSummary.entries.length > 0
      ? standingsSummary
      : null;
  let isUsingPreviewStandingsFallback = false;
  let previewFullSnapshot: ReturnType<typeof buildScoreboard> | null = null;
  const getPreviewFullSnapshot = () => {
    if (!previewFullSnapshot) {
      previewFullSnapshot = buildScoreboard({
        teams,
        teamProgress,
        tiles,
        rules: {
          scoreOnVerifiedOnly,
          scoringMode,
          useTilePoints,
          rankingConfig: config.rankingConfig,
          boards,
          boardUnlockOnVerifiedOnly: config.boardUnlockOnVerifiedOnly,
          raceFinishConditions: config.raceFinishConditions,
        },
        adjustments: effectiveAdjustments,
        filterTeamId: null,
        activityLimit: 0,
      });
    }
    return previewFullSnapshot;
  };

  if (
    isStandingsOnly &&
    !effectiveStandingsSummary &&
    policy.preview.isActive &&
    Object.keys(teams).length > 0
  ) {
    const fullSnapshot = getPreviewFullSnapshot();
    const rawSummary = buildStandingsSummary({
      eventId,
      snapshot: fullSnapshot,
      scoringMode,
    });
    const redactedEntries =
      policy.isPrivateBoard && !policy.isEffectiveGodView
        ? redactStandingsSummaryForVisibility(rawSummary.entries, config.visibilityConfig)
        : rawSummary.entries;
    const allowedPreviewIds = new Set(redactedEntries.map((e) => e.teamId));
    const previewFeeds = buildPreviewSummaryFeedAndTimeline({
      fullSnapshot,
      allowedTeamIds: allowedPreviewIds,
      boards,
      tiles,
      isPrivateBoard: policy.isPrivateBoard,
      viewerUnlockedBoardIds,
      vis,
      useTilePoints,
      scoreOnVerifiedOnly,
      adjustments,
    });
    effectiveStandingsSummary = {
      ...rawSummary,
      entries: redactedEntries,
      recentActivity: previewFeeds.recentActivity,
      timelineEvents: previewFeeds.timelineEvents,
    };
    isUsingPreviewStandingsFallback = true;
  }

  const allRows: ProjectedScoreboardRow[] = isStandingsOnly
    ? (effectiveStandingsSummary?.entries || []).map((entry) => {
        const team = teams[entry.teamId];
        const isOwn = Boolean(userTeamId && entry.teamId === userTeamId);
        const canSeeStage = vis.showRivalStage || isOwn;
        const canSeeScores = vis.showRivalScores || isOwn;
        const ownFull = isOwn ? fullStandingByTeam.get(entry.teamId) ?? null : null;
        const ownProgress = isOwn ? teamProgress[entry.teamId] ?? null : null;

        // Avoid the redacted `0` bug: when rival scores are hidden, never trust `summaryEntry` zeros for own team.
        const useOwnOverlayForScores = isOwn && !vis.showRivalScores;
        const useOwnOverlayForStage = isOwn && !vis.showRivalStage;

        const rawBoardId = useOwnOverlayForStage
          ? ownFull?.furthestBoardId ?? ownProgress?.furthestBoardId ?? entry.furthestBoardId
          : entry.furthestBoardId ?? (isOwn ? ownFull?.furthestBoardId ?? ownProgress?.furthestBoardId ?? null : null);
        const stageLabel = canSeeStage ? formatSafeBoardLabel(rawBoardId) : null;

        const rawScore = useOwnOverlayForScores
          ? ownFull?.score ?? ownProgress?.totalScore ?? 0
          : entry.score;
        const rawCompletedCount = useOwnOverlayForScores
          ? ownFull?.completedCount ?? ownProgress?.completedTileCount ?? 0
          : entry.completedCount;
        const rawBoardScore = useOwnOverlayForScores
          ? ownFull?.furthestBoardScore ??
            (rawBoardId ? ownProgress?.boardScores?.[rawBoardId] ?? 0 : 0)
          : entry.furthestBoardScore;
        const rawFinishedAt = useOwnOverlayForScores
          ? ownFull?.finishedAt ?? ownProgress?.finishedAt ?? null
          : entry.finishedAt;
        const rawLastCompletionTime = useOwnOverlayForScores
          ? ownFull?.lastCompletionTime ?? ownProgress?.lastCompletionTime ?? 0
          : entry.lastCompletionTime;
        const rawBonusScore = useOwnOverlayForScores
          ? ownFull?.bonusTileScore ?? ownProgress?.bonusTileScore ?? 0
          : entry.bonusTileScore;
        const rawAdjScore = useOwnOverlayForScores
          ? ownFull?.adjustmentScore ?? ownProgress?.adjustmentScore ?? 0
          : entry.adjustmentScore;
        const rawCompletionPct = useOwnOverlayForScores
          ? ownFull?.completionPercentage ??
            Math.round((rawCompletedCount / totalTilesCount) * 100)
          : Math.round((rawCompletedCount / totalTilesCount) * 100);
        const rawTierLabel = useOwnOverlayForStage
          ? ownFull?.progressionTierLabel ?? entry.progressionTierLabel ?? null
          : entry.progressionTierLabel ?? null;
        const rawTierAt = useOwnOverlayForStage
          ? ownFull?.progressionReachedAt ?? entry.progressionReachedAt ?? null
          : entry.progressionReachedAt ?? null;
        const rawTierTileId = useOwnOverlayForStage
          ? ownFull?.progressionReachedTileId ?? null
          : null;

        const heroBadge = canSeeScores
          ? formatHeroBadge({
              rankedByMetric: entry.rankedByMetric ?? null,
              progressionTierLabel: rawTierLabel,
              finishedAt: rawFinishedAt,
              stageLabel,
              score: rawScore,
              completedCount: rawCompletedCount,
              hideTotalPoints,
            })
          : `#${entry.rank}`;

        return {
          teamId: entry.teamId,
          team,
          teamName: team?.name || entry.teamId,
          rank: entry.rank,
          isOwn,
          canSeeStage,
          canSeeScores,
          rankedByMetric: entry.rankedByMetric ?? null,
          rankedByLabel: entry.rankedByLabel ?? null,
          score: canSeeScores ? rawScore : null,
          completedCount: canSeeScores ? rawCompletedCount : null,
          completionPercentage: canSeeScores ? rawCompletionPct : null,
          furthestBoardId: canSeeStage ? rawBoardId : null,
          stageLabel,
          furthestBoardScore: canSeeStage && canSeeScores ? rawBoardScore : null,
          formattedBoardPoints:
            canSeeStage && canSeeScores ? formatBoardPoints(rawBoardId, rawBoardScore) : null,
          finishedAt: canSeeStage && canSeeScores ? rawFinishedAt : null,
          lastCompletionTime: canSeeScores ? rawLastCompletionTime : null,
          bonusTileScore: canSeeScores ? rawBonusScore : 0,
          adjustmentScore: canSeeScores ? rawAdjScore : 0,
          progressionTierLabel: canSeeStage ? rawTierLabel : null,
          progressionReachedAt: canSeeStage ? rawTierAt : null,
          progressionReachedTileId: canSeeStage ? rawTierTileId : null,
          heroBadge,
        };
      })
    : scoreboard.standings.map((standing, idx) => {
        const rank = standing.rank ?? idx + 1;
        const isOwn = Boolean(userTeamId && standing.team.id === userTeamId);
        const canSeeStage = vis.showRivalStage || isOwn;
        const canSeeScores = vis.showRivalScores || isOwn;
        const stageLabel = canSeeStage
          ? formatSafeBoardLabel(standing.furthestBoardId)
          : null;

        return {
          teamId: standing.team.id,
          team: standing.team,
          teamName: standing.team.name,
          rank,
          isOwn,
          canSeeStage,
          canSeeScores,
          rankedByMetric: standing.rankedByMetric,
          rankedByLabel: standing.rankedByLabel,
          score: canSeeScores ? standing.score : null,
          completedCount: canSeeScores ? standing.completedCount : null,
          completionPercentage: canSeeScores ? standing.completionPercentage : null,
          furthestBoardId: canSeeStage ? standing.furthestBoardId : null,
          stageLabel,
          furthestBoardScore:
            canSeeStage && canSeeScores ? standing.furthestBoardScore : null,
          formattedBoardPoints:
            canSeeStage && canSeeScores
              ? formatBoardPoints(standing.furthestBoardId, standing.furthestBoardScore)
              : null,
          finishedAt: canSeeStage && canSeeScores ? standing.finishedAt : null,
          lastCompletionTime: canSeeScores ? standing.lastCompletionTime : null,
          bonusTileScore: canSeeScores ? standing.bonusTileScore : 0,
          adjustmentScore: canSeeScores ? standing.adjustmentScore : 0,
          progressionTierLabel: canSeeStage ? standing.progressionTierLabel : null,
          progressionReachedAt: canSeeStage ? standing.progressionReachedAt : null,
          progressionReachedTileId: canSeeStage
            ? standing.progressionReachedTileId
            : null,
          heroBadge: canSeeScores
            ? formatHeroBadge({
                rankedByMetric: standing.rankedByMetric,
                progressionTierLabel: standing.progressionTierLabel,
                finishedAt: standing.finishedAt,
                stageLabel,
                score: standing.score,
                completedCount: standing.completedCount,
                hideTotalPoints,
              })
            : `#${rank}`,
        };
      });

  const tableRows: ProjectedScoreboardRow[] = (() => {
    if (vis.standingsScope !== 'top_3') {
      return allRows;
    }
    if (!isStandingsOnly) {
      return allRows.filter((row) => (row.rank !== null && row.rank <= 3) || row.isOwn);
    }

    const topRows = allRows.filter((row) => row.rank !== null && row.rank <= 3);
    if (userTeamId && teams[userTeamId] && !topRows.some((row) => row.teamId === userTeamId)) {
      const previewStanding =
        policy.preview.isActive && Object.keys(teams).length > 0
          ? getPreviewFullSnapshot().standings.find((s) => s.team.id === userTeamId) ?? null
          : null;
      const candidateRank = previewStanding?.rank ?? ownTeamAccess?.currentRank ?? null;
      const lastShownRank =
        topRows.length > 0 ? (topRows[topRows.length - 1].rank ?? topRows.length) : 0;
      const ownRank =
        typeof candidateRank === 'number' && candidateRank > lastShownRank
          ? candidateRank
          : null;
      const ownRankedByMetric =
        previewStanding?.rankedByMetric ?? ownTeamAccess?.rankedByMetric ?? null;
      const ownRankedByLabel =
        previewStanding?.rankedByLabel ?? ownTeamAccess?.rankedByLabel ?? null;

      const ownFull = fullStandingByTeam.get(userTeamId) ?? null;
      const ownProgress = teamProgress[userTeamId] ?? null;
      const rawBoardId =
        ownFull?.furthestBoardId ?? ownProgress?.furthestBoardId ?? boards[0]?.id ?? null;
      const stageLabel = formatSafeBoardLabel(rawBoardId);
      const rawScore = ownFull?.score ?? ownProgress?.totalScore ?? 0;
      const rawCompletedCount =
        ownFull?.completedCount ?? ownProgress?.completedTileCount ?? 0;
      const rawBoardScore =
        ownFull?.furthestBoardScore ??
        (rawBoardId ? ownProgress?.boardScores?.[rawBoardId] ?? 0 : 0);
      const rawFinishedAt = ownFull?.finishedAt ?? ownProgress?.finishedAt ?? null;
      const rawLastCompletionTime =
        ownFull?.lastCompletionTime ?? ownProgress?.lastCompletionTime ?? 0;
      const rawBonusScore = ownFull?.bonusTileScore ?? ownProgress?.bonusTileScore ?? 0;
      const rawAdjScore = ownFull?.adjustmentScore ?? ownProgress?.adjustmentScore ?? 0;
      const rawCompletionPct =
        ownFull?.completionPercentage ??
        Math.round((rawCompletedCount / totalTilesCount) * 100);
      const rawTierLabel = ownFull?.progressionTierLabel ?? null;
      const rawTierAt = ownFull?.progressionReachedAt ?? null;
      const rawTierTileId = ownFull?.progressionReachedTileId ?? null;

      const ownRow: ProjectedScoreboardRow = {
        teamId: userTeamId,
        team: teams[userTeamId],
        teamName: teams[userTeamId].name,
        rank: ownRank,
        isOwn: true,
        canSeeStage: true,
        canSeeScores: true,
        rankedByMetric: ownRankedByMetric,
        rankedByLabel: ownRankedByLabel,
        score: rawScore,
        completedCount: rawCompletedCount,
        completionPercentage: rawCompletionPct,
        furthestBoardId: rawBoardId,
        stageLabel,
        furthestBoardScore: rawBoardScore,
        formattedBoardPoints: formatBoardPoints(rawBoardId, rawBoardScore),
        finishedAt: rawFinishedAt,
        lastCompletionTime: rawLastCompletionTime,
        bonusTileScore: rawBonusScore,
        adjustmentScore: rawAdjScore,
        progressionTierLabel: rawTierLabel,
        progressionReachedAt: rawTierAt,
        progressionReachedTileId: rawTierTileId,
        heroBadge: formatHeroBadge({
          rankedByMetric: ownRankedByMetric,
          progressionTierLabel: rawTierLabel,
          finishedAt: rawFinishedAt,
          stageLabel,
          score: rawScore,
          completedCount: rawCompletedCount,
          hideTotalPoints,
        }),
      };
      return [...topRows, ownRow];
    }

    return topRows;
  })();

  const podiumRows = allRows.filter((row) => row.rank !== null && row.rank <= 3).slice(0, 3);

  const hasAnyStageVisible = tableRows.some((r) => r.canSeeStage);
  const hasAnyScoreVisible = tableRows.some((r) => r.canSeeScores);
  const hasAnyBoardPointsVisible = tableRows.some(
    (r) => r.canSeeStage && r.canSeeScores
  );

  const columns: ScoreboardColumnFlags = {
    showProgression: hasTileProgression && hasAnyStageVisible,
    showStage: isRaceMode && hasAnyStageVisible,
    showBoardPoints:
      isRaceMode && isMultiBoard && showBoardPoints && hasAnyBoardPointsVisible,
    showTiles: hasAnyScoreVisible,
    showTieBreaker: !isStandingsOnly && hasAnyScoreVisible,
    showScore: !hideTotalPoints && hasAnyScoreVisible,
  };

  let exclTop2Leader: ExclTop2Leader | null = null;
  if (
    !hasCustomRanking &&
    showTotalPoints &&
    isRaceMode &&
    vis.showRivalScores &&
    !(isStandingsOnly && vis.standingsScope === 'top_3') &&
    allRows.length > 2
  ) {
    const candidates = allRows
      .slice(2)
      .filter((row) => (row.score ?? 0) > 0)
      .sort((a, b) => {
        const diff = (b.score ?? 0) - (a.score ?? 0);
        if (diff !== 0) return diff;
        return (a.lastCompletionTime || Infinity) - (b.lastCompletionTime || Infinity);
      });
    const winner = candidates[0];
    if (winner) {
      exclTop2Leader = {
        teamId: winner.teamId,
        team: teams[winner.teamId],
        score: winner.score ?? 0,
      };
    }
  }

  const visibleAdjustments: ProjectedAdjustmentItem[] = isStandingsOnly
    ? []
    : adjustments
        .filter(
          (adj) =>
            !adj.isRevoked &&
            Boolean(visibleTeamsRecord[adj.teamId]) &&
            (selectedFilterTeam === 'all' || adj.teamId === selectedFilterTeam) &&
            (vis.showRivalScores || policy.submission.isOwnTeam(adj.teamId))
        )
        .map((adj) => ({
          adjustment: adj,
          team: teams[adj.teamId],
          scopeLabel:
            adj.scope === 'board' && adj.boardId
              ? formatSafeBoardLabel(adj.boardId) || adj.boardId
              : 'Overall',
        }));

  const allowedScopeTeamIds = new Set<string>(tableRows.map((row) => row.teamId));
  if (userTeamId && teams[userTeamId]) {
    allowedScopeTeamIds.add(userTeamId);
  }

  const filterableTeams: TeamDefinition[] = [];
  const seenFilterIds = new Set<string>();
  const pushFilterTeam = (team: TeamDefinition | undefined) => {
    if (!team || seenFilterIds.has(team.id)) return;
    seenFilterIds.add(team.id);
    filterableTeams.push(team);
  };
  if (isStandingsOnly) {
    for (const row of tableRows) {
      pushFilterTeam(teams[row.teamId]);
    }
    if (userTeamId && teams[userTeamId]) {
      pushFilterTeam(teams[userTeamId]);
    }
  } else {
    for (const row of tableRows) {
      pushFilterTeam(teams[row.teamId]);
    }
    if (filterableTeams.length === 0) {
      for (const team of Object.values(visibleTeamsRecord)) {
        pushFilterTeam(team);
      }
    }
  }

  const shouldMaskLockedBoardForViewer = (
    teamId: string,
    boardId: string | null | undefined
  ): boolean => {
    if (policy.isEffectiveGodView || !isMultiBoard || !vis.maskLockedBoardActivity) {
      return false;
    }
    if (userTeamId && teamId === userTeamId) return false;
    if (!boardId) return true;
    return !viewerUnlockedBoardIds.has(boardId);
  };

  const formatMaskedBoardTileName = (boardId: string | null | undefined): string => {
    if (!vis.showRivalStage || !boardId) return 'Hidden Board Tile';
    const b = boardById.get(boardId);
    if (!b) return 'Later Board Tile';
    return `${formatVisibleBoardTitle(b, viewerUnlockedBoardIds.has(boardId))} Tile`;
  };

  const defaultBoardId = boards[0]?.id;
  const isStarterBoard = (b: BoardIndexEntry) =>
    b.order === 0 || !b.unlockConditions || b.unlockConditions.length === 0;
  const canUsePreviewActivityFallback =
    policy.preview.isActive &&
    !isUsingPreviewStandingsFallback &&
    Object.keys(teamProgress).length > 0;
  const unmaskedBoardIds =
    isStandingsOnly && isMultiBoard && vis.showRivalStage && vis.maskLockedBoardActivity
      ? new Set(
          boards
            .filter(
              (b) =>
                !isStarterBoard(b) &&
                viewerUnlockedBoardIds.has(b.id) &&
                (Boolean(boardActivityById?.[b.id]) || canUsePreviewActivityFallback)
            )
            .map((b) => b.id)
        )
      : new Set<string>();

  const projectedActivityFeed: ScoreActivityItem[] = (() => {
    if (!vis.showActivityFeed) return [];

    if (!isStandingsOnly) {
      return scoreboard.activityFeed
        .filter(
          (item) =>
            allowedScopeTeamIds.has(item.teamId) &&
            (selectedFilterTeam === 'all' || item.teamId === selectedFilterTeam)
        )
        .map((item) => {
          const isOwn = Boolean(userTeamId && item.teamId === userTeamId);
          const boardId =
            item.boardId ?? getTileBoardId(tiles[item.tileId] ?? { id: item.tileId }, defaultBoardId);
          const maskTile = shouldMaskLockedBoardForViewer(item.teamId, boardId);
          const hideContrib = !policy.isEffectiveGodView && !vis.showActivityContributors && !isOwn;
          const hidePts = !policy.isEffectiveGodView && !vis.showRivalScores && !isOwn;
          return {
            ...item,
            boardId,
            tileId: maskTile ? '' : item.tileId,
            tileName: maskTile ? formatMaskedBoardTileName(boardId) : item.tileName,
            tilePoints: hidePts ? 0 : item.tilePoints,
            tileIconStamp: maskTile ? null : item.tileIconStamp,
            players: hideContrib ? [] : item.players,
            playerDetails: hideContrib ? [] : item.playerDetails,
            playerIds: hideContrib ? [] : item.playerIds,
            evidenceUrl: maskTile ? null : item.evidenceUrl,
            isMasked: maskTile,
          };
        })
        .slice(0, activityLimit);
    }

    // Standings-Only / Private Board mode: merge server-masked rival feed + unlocked boardActivity docs + own team's unmasked completions
    const merged: ScoreActivityItem[] = [];
    const pushSummaryActivityItem = (
      item: StandingsActivityItem,
      forceUnmasked: boolean
    ) => {
      if (userTeamId && item.teamId === userTeamId) return;
      if (!allowedScopeTeamIds.has(item.teamId)) return;
      if (selectedFilterTeam !== 'all' && item.teamId !== selectedFilterTeam) return;

      const team = teams[item.teamId];
      const tc = resolveTeamColors(team);
      const rosterByAvatar = new Map(
        (team?.roster || []).map((m) => [m.displayName, m.avatarUrl ?? null])
      );
      const maskTile = forceUnmasked
        ? false
        : Boolean(item.isMasked) ||
          shouldMaskLockedBoardForViewer(item.teamId, item.boardId ?? null);
      const safePlayers = vis.showActivityContributors ? item.players || [] : [];
      const tileObj = !maskTile && item.tileId ? tiles[item.tileId] : undefined;

      merged.push({
        teamId: item.teamId,
        teamName: team?.name || item.teamId,
        teamColor: tc.primary,
        teamSecondaryColor: tc.secondary,
        teamIconUrl: team?.iconUrl ?? null,
        teamIconExpression: team?.iconExpression ?? null,
        teamIconCrop: team?.iconCrop ?? null,
        boardId: item.boardId ?? null,
        tileId: maskTile ? '' : item.tileId,
        tileName: maskTile
          ? item.boardId
            ? formatMaskedBoardTileName(item.boardId)
            : item.tileName
          : item.tileName || tileObj?.name || item.tileId,
        tilePoints: vis.showRivalScores ? item.tilePoints : 0,
        tileIconStamp: maskTile ? null : resolveTileIdentityStamp(tileObj),
        status: (item.status || 'verified') as TileProgressStatus,
        timestamp: item.timestamp,
        players: safePlayers,
        playerDetails: safePlayers.map((name) => ({
          name,
          avatarUrl: rosterByAvatar.get(name) ?? null,
        })),
        playerIds: [],
        evidenceUrl: null,
        isMasked: maskTile,
      });
    };

    const summaryActivity = effectiveStandingsSummary?.recentActivity ?? [];
    for (const item of summaryActivity) {
      if (item.boardId && unmaskedBoardIds.has(item.boardId)) continue;
      pushSummaryActivityItem(item, false);
    }

    for (const boardId of unmaskedBoardIds) {
      const boardDoc = boardActivityById?.[boardId];
      if (boardDoc) {
        for (const item of boardDoc.recentActivity) {
          pushSummaryActivityItem(item, true);
        }
      } else if (canUsePreviewActivityFallback) {
        for (const pItem of getPreviewFullSnapshot().activityFeed) {
          if (userTeamId && pItem.teamId === userTeamId) continue;
          if (!allowedScopeTeamIds.has(pItem.teamId)) continue;
          if (selectedFilterTeam !== 'all' && pItem.teamId !== selectedFilterTeam) continue;
          const itemBoardId =
            pItem.boardId ??
            getTileBoardId(tiles[pItem.tileId] ?? { id: pItem.tileId }, defaultBoardId);
          if (itemBoardId !== boardId) continue;
          const hideContrib = !vis.showActivityContributors;
          merged.push({
            ...pItem,
            boardId,
            tilePoints: vis.showRivalScores ? pItem.tilePoints : 0,
            players: hideContrib ? [] : pItem.players,
            playerDetails: hideContrib ? [] : pItem.playerDetails,
            playerIds: hideContrib ? [] : pItem.playerIds,
            evidenceUrl: null,
            isMasked: false,
          });
        }
      }
    }

    if (
      userTeamId &&
      allowedScopeTeamIds.has(userTeamId) &&
      (selectedFilterTeam === 'all' || selectedFilterTeam === userTeamId)
    ) {
      for (const ownItem of scoreboard.activityFeed) {
        if (ownItem.teamId !== userTeamId) continue;
        merged.push(ownItem);
      }
    }

    return merged.sort((a, b) => b.timestamp - a.timestamp).slice(0, activityLimit);
  })();

  const hasMaskedActivityItems = projectedActivityFeed.some((item) => item.isMasked);

  const orderedScopeTeamIds = tableRows
    .map((r) => r.teamId)
    .filter((tid) => allowedScopeTeamIds.has(tid));
  if (userTeamId && allowedScopeTeamIds.has(userTeamId) && !orderedScopeTeamIds.includes(userTeamId)) {
    orderedScopeTeamIds.push(userTeamId);
  }

  const { chartSeries: projectedChartSeries, chartTeamIds: projectedChartTeamIds } = (() => {
    if (!vis.showProgressChart) {
      return { chartSeries: [] as ScoreChartPoint[], chartTeamIds: [] as string[] };
    }

    if (!isStandingsOnly) {
      const baseIds =
        selectedFilterTeam && selectedFilterTeam !== 'all'
          ? visibleTeamsRecord[selectedFilterTeam] && allowedScopeTeamIds.has(selectedFilterTeam)
            ? [selectedFilterTeam]
            : []
          : orderedScopeTeamIds.filter((tid) => Boolean(visibleTeamsRecord[tid]));
      const activeSet = new Set(baseIds);
      const running: Record<string, number> = {};
      for (const tid of baseIds) running[tid] = 0;

      const filteredSeries: ScoreChartPoint[] = [];
      for (const pt of scoreboard.chartSeries) {
        if (!activeSet.has(pt.activeTeamId)) continue;
        const isOwn = Boolean(userTeamId && pt.activeTeamId === userTeamId);
        const tileObj = pt.tileId ? tiles[pt.tileId] : undefined;
        const boardId = tileObj ? getTileBoardId(tileObj, defaultBoardId) : null;
        const maskTile =
          pt.kind === 'tile' && shouldMaskLockedBoardForViewer(pt.activeTeamId, boardId);
        const hideContrib = !policy.isEffectiveGodView && !vis.showActivityContributors && !isOwn;

        running[pt.activeTeamId] = Math.max(0, (running[pt.activeTeamId] || 0) + pt.delta);
        filteredSeries.push({
          ...pt,
          scores: { ...running },
          tileId: maskTile ? null : pt.tileId,
          tileName: maskTile ? formatMaskedBoardTileName(boardId) : pt.tileName,
          tileIconStamp: maskTile ? null : pt.tileIconStamp,
          players: hideContrib ? [] : pt.players,
          isMasked: maskTile,
        });
      }
      return { chartSeries: filteredSeries, chartTeamIds: baseIds };
    }

    // Standings-Only / Private Board mode
    const rivalAllowed = vis.showRivalScores;
    const baseIds =
      selectedFilterTeam && selectedFilterTeam !== 'all'
        ? allowedScopeTeamIds.has(selectedFilterTeam) &&
          (rivalAllowed || selectedFilterTeam === userTeamId)
          ? [selectedFilterTeam]
          : []
        : orderedScopeTeamIds.filter((tid) => rivalAllowed || tid === userTeamId);
    const activeSet = new Set(baseIds);

    type RawChartEvent = {
      timestamp: number;
      teamId: string;
      kind: 'tile' | 'adjustment';
      delta: number;
      tileId: string | null;
      tileName: string | null;
      tileIconStamp: ReturnType<typeof resolveTileIdentityStamp>;
      isBonusTile: boolean;
      players: string[];
      reason: string | null;
      isMasked: boolean;
    };
    const combinedEvents: RawChartEvent[] = [];

    if (rivalAllowed) {
      const pushSummaryTimelineEvent = (
        ev: StandingsTimelineEvent,
        forceUnmasked: boolean
      ) => {
        if (userTeamId && ev.teamId === userTeamId) return;
        if (!activeSet.has(ev.teamId)) return;
        const maskTile = forceUnmasked
          ? false
          : ev.kind === 'tile' &&
            (Boolean(ev.isMasked) || shouldMaskLockedBoardForViewer(ev.teamId, ev.boardId ?? null));
        const tileObj = !maskTile && ev.tileId ? tiles[ev.tileId] : undefined;
        combinedEvents.push({
          timestamp: ev.timestamp,
          teamId: ev.teamId,
          kind: ev.kind,
          delta: ev.delta,
          tileId: maskTile ? null : ev.tileId,
          tileName: maskTile
            ? ev.boardId
              ? formatMaskedBoardTileName(ev.boardId)
              : ev.tileName
            : ev.tileName,
          tileIconStamp: maskTile ? null : resolveTileIdentityStamp(tileObj),
          isBonusTile: Boolean(ev.isBonusTile),
          players: vis.showActivityContributors ? ev.players || [] : [],
          reason: ev.reason ?? null,
          isMasked: maskTile,
        });
      };

      for (const ev of effectiveStandingsSummary?.timelineEvents ?? []) {
        // Keep adjustment events from standings/summary intact; only replace tile events on unmasked boards.
        if (ev.kind === 'tile' && ev.boardId && unmaskedBoardIds.has(ev.boardId)) {
          continue;
        }
        pushSummaryTimelineEvent(ev, false);
      }

      for (const boardId of unmaskedBoardIds) {
        const boardDoc = boardActivityById?.[boardId];
        if (boardDoc) {
          for (const ev of boardDoc.timelineEvents) {
            if (ev.kind !== 'tile') continue;
            pushSummaryTimelineEvent(ev, true);
          }
        } else if (canUsePreviewActivityFallback) {
          for (const pt of getPreviewFullSnapshot().chartSeries) {
            if (pt.kind !== 'tile') continue;
            if (userTeamId && pt.activeTeamId === userTeamId) continue;
            if (!activeSet.has(pt.activeTeamId)) continue;
            const tileObj = pt.tileId ? tiles[pt.tileId] : undefined;
            const ptBoardId = getTileBoardId(
              tileObj ?? { boardId: null },
              defaultBoardId
            );
            if (ptBoardId !== boardId) continue;
            combinedEvents.push({
              timestamp: pt.timestamp,
              teamId: pt.activeTeamId,
              kind: 'tile',
              delta: pt.delta,
              tileId: pt.tileId,
              tileName: pt.tileName,
              tileIconStamp: pt.tileIconStamp,
              isBonusTile: pt.isBonusTile,
              players: vis.showActivityContributors ? pt.players : [],
              reason: null,
              isMasked: false,
            });
          }
        }
      }
    }

    if (userTeamId && activeSet.has(userTeamId)) {
      for (const pt of scoreboard.chartSeries) {
        if (pt.activeTeamId !== userTeamId) continue;
        combinedEvents.push({
          timestamp: pt.timestamp,
          teamId: pt.activeTeamId,
          kind: pt.kind,
          delta: pt.delta,
          tileId: pt.tileId,
          tileName: pt.tileName,
          tileIconStamp: pt.tileIconStamp,
          isBonusTile: pt.isBonusTile,
          players: pt.players,
          reason: pt.reason,
          isMasked: false,
        });
      }
    }

    combinedEvents.sort((a, b) => a.timestamp - b.timestamp);
    const running: Record<string, number> = {};
    for (const tid of baseIds) running[tid] = 0;

    const mergedSeries: ScoreChartPoint[] = combinedEvents.map((ev) => {
      running[ev.teamId] = Math.max(0, (running[ev.teamId] || 0) + ev.delta);
      return {
        timestamp: ev.timestamp,
        activeTeamId: ev.teamId,
        scores: { ...running },
        kind: ev.kind,
        delta: ev.delta,
        tileId: ev.tileId,
        tileName: ev.tileName,
        tileIconStamp: ev.tileIconStamp,
        isBonusTile: ev.isBonusTile,
        players: ev.players,
        reason: ev.reason,
        isMasked: ev.isMasked,
      };
    });

    return { chartSeries: mergedSeries, chartTeamIds: baseIds };
  })();

  const rowByTeamId = new Map<string, ProjectedScoreboardRow>();
  for (const row of allRows) {
    rowByTeamId.set(row.teamId, row);
  }
  for (const row of tableRows) {
    if (!rowByTeamId.has(row.teamId)) {
      rowByTeamId.set(row.teamId, row);
    }
  }

  const resolveTeamScorecard = (
    teamId: string | null
  ): ProjectedTeamScorecard | null => {
    if (!teamId) return null;
    const team = teams[teamId];
    const fullCard = scoreboard.teamScorecards[teamId];
    const row = rowByTeamId.get(teamId) ?? null;
    const fullStanding = fullStandingByTeam.get(teamId) ?? null;
    const isOwn = policy.submission.isOwnTeam(teamId);
    const isRestricted =
      !policy.isEffectiveGodView &&
      !isOwn &&
      (isStandingsOnly || !vis.showRivalScores);

    const restrictionReason: ScorecardRestrictionReason = isRestricted
      ? isStandingsOnly
        ? 'standings_only'
        : 'rival_scores_hidden'
      : null;

    if (isRestricted) {
      if (!team) return null;
      return {
        scorecard: buildRosterOnlyTeamScorecard(team),
        isSpoilerRestricted: true,
        restrictionReason,
        rank: row?.rank ?? null,
        teamScore: null,
        teamTilesCompleted: null,
      };
    }

    const scorecard =
      fullCard ?? (team ? buildRosterOnlyTeamScorecard(team) : null);
    if (!scorecard) return null;

    const progressFallback = teamProgress[teamId] ?? null;
    return {
      scorecard,
      isSpoilerRestricted: false,
      restrictionReason: null,
      rank: row ? row.rank : (fullStanding?.rank ?? null),
      teamScore:
        row?.score ?? fullStanding?.score ?? progressFallback?.totalScore ?? null,
      teamTilesCompleted:
        row?.completedCount ??
        fullStanding?.completedCount ??
        progressFallback?.completedTileCount ??
        null,
    };
  };

  const resolveActivityTileTooltip = (
    item: ScoreActivityItem
  ): ActivityTileTooltipData | null => {
    const isOwn = Boolean(userTeamId && item.teamId === userTeamId);
    const canShowPts =
      !hidePoints &&
      (policy.isEffectiveGodView || vis.showRivalScores || isOwn) &&
      item.tilePoints > 0;
    const points = canShowPts ? item.tilePoints : null;

    if (item.isMasked || shouldMaskLockedBoardForViewer(item.teamId, item.boardId ?? null)) {
      return {
        kind: 'masked',
        title: item.tileName,
        points,
      };
    }

    const tile = item.tileId ? tiles[item.tileId] : undefined;
    return {
      kind: 'tile',
      tileId: item.tileId,
      name: tile?.name || item.tileName,
      description: tile?.description || '',
      isBonusTile: Boolean(tile?.isBonusTile),
      points,
      stamp: item.tileIconStamp ?? resolveTileIdentityStamp(tile),
    };
  };

  return {
    mode,
    isMultiBoard,
    isRaceMode,
    hasTileProgression,
    hasMixedCriteria,
    useTilePoints,
    hidePoints,
    showBoardPoints,
    showTotalPoints,
    hideTotalPoints,
    totalTilesCount,
    modeSubtitle: buildModeSubtitle({
      effectiveRanking,
      useTilePoints,
      hasTileProgression,
      isRaceMode,
      hidePoints,
    }),
    isUsingPreviewStandingsFallback,
    hasMaskedActivityItems,
    visibleTeamsRecord,
    filterableTeams,
    allRows,
    podiumRows,
    tableRows,
    exclTop2Leader,
    columns,
    chartSeries: projectedChartSeries,
    chartTeamIds: projectedChartTeamIds,
    activityFeed: projectedActivityFeed,
    visibleAdjustments,
    resolveTeamScorecard,
    resolveActivityTileTooltip,
  };
}

// ============================================================================
// Single-Source-of-Truth Visibility Matrix (Designer "Who Sees What")
// ============================================================================

export type VisibilityMatrixTone = 'ok' | 'warn' | 'muted' | 'locked';

export interface VisibilityMatrixCell {
  label: string;
  tone: VisibilityMatrixTone;
}

export interface VisibilityMatrixRow {
  surface: string;
  spectator: VisibilityMatrixCell;
  ownTeam: VisibilityMatrixCell;
  rivalTeam: VisibilityMatrixCell;
}

/**
 * Pure single-source-of-truth matrix matching runtime `projectScoreboardView`
 * and `firestore.rules` read gates across Public, Members Only, and Private events.
 */
export function buildVisibilityMatrix(
  config: Pick<
    EventConfig,
    'boardVisibility' | 'scoreboardVisibility' | 'enableOverviewPage' | 'visibilityConfig'
  >,
  isMultiBoard: boolean
): VisibilityMatrixRow[] {
  const boardVis = config.boardVisibility;
  const sbVis = resolveScoreboardVisibility(config);
  const vis = resolveVisibilityConfig(config.visibilityConfig);
  const sbPublic = sbVis === 'public';
  const sbMembers = sbVis === 'members_only';
  const sbOwnOnly = sbVis === 'own_team_only';
  const sbDisabled = sbVis === 'disabled';

  const boardCell = (role: 'spectator' | 'own' | 'rival'): VisibilityMatrixCell => {
    if (boardVis === 'public') return { label: 'Visible', tone: 'ok' };
    if (boardVis === 'members_only') {
      return role === 'spectator'
        ? { label: 'Sign-In', tone: 'muted' }
        : { label: 'Visible', tone: 'ok' };
    }
    return role === 'own'
      ? { label: 'Own Only', tone: 'ok' }
      : { label: 'Hidden', tone: 'muted' };
  };

  const sbScopeCell = (role: 'spectator' | 'own' | 'rival'): VisibilityMatrixCell => {
    if (sbDisabled) return { label: 'Hidden', tone: 'muted' };
    if (sbMembers && role === 'spectator') return { label: 'Sign-In', tone: 'muted' };
    if (sbOwnOnly) {
      return role === 'own'
        ? { label: 'Own Only', tone: 'ok' }
        : { label: 'Hidden', tone: 'muted' };
    }
    if (vis.standingsScope === 'top_3') {
      return role === 'own'
        ? { label: 'Top 3 + Own', tone: 'warn' }
        : { label: 'Top 3 Only', tone: 'warn' };
    }
    return { label: 'All Teams', tone: 'ok' };
  };

  const rivalScoreCell = (role: 'spectator' | 'own' | 'rival'): VisibilityMatrixCell => {
    if (sbDisabled || (sbMembers && role === 'spectator')) {
      return { label: 'Hidden', tone: 'muted' };
    }
    if (sbOwnOnly) {
      return role === 'own'
        ? { label: 'Visible', tone: 'ok' }
        : { label: 'Hidden', tone: 'muted' };
    }
    if (role === 'own') return { label: 'Visible', tone: 'ok' };
    if (vis.showRivalScores && vis.showRivalStage) return { label: 'Visible', tone: 'ok' };
    if (vis.showRivalScores && !vis.showRivalStage) {
      return { label: 'Scores Only', tone: 'warn' };
    }
    if (!vis.showRivalScores && vis.showRivalStage) {
      return { label: 'Stage Only', tone: 'warn' };
    }
    return { label: 'Hidden', tone: 'muted' };
  };

  const chartCell = (role: 'spectator' | 'own' | 'rival'): VisibilityMatrixCell => {
    if (sbDisabled || (sbMembers && role === 'spectator') || !vis.showProgressChart) {
      return { label: 'Hidden', tone: 'muted' };
    }
    if (sbOwnOnly || !vis.showRivalScores) {
      return role === 'own'
        ? { label: 'Own Only', tone: 'warn' }
        : { label: 'Hidden', tone: 'muted' };
    }
    if (isMultiBoard && vis.maskLockedBoardActivity && role !== 'own') {
      if (role === 'spectator') {
        return {
          label:
            vis.standingsScope === 'top_3'
              ? 'Top 3 • Masked'
              : 'Later Boards Masked',
          tone: 'locked',
        };
      }
      return {
        label: vis.standingsScope === 'top_3' ? 'Top 3 • Masked' : 'Until Unlocked',
        tone: 'locked',
      };
    }
    return vis.standingsScope === 'top_3'
      ? { label: role === 'own' ? 'Top 3 + Own' : 'Top 3 Only', tone: 'warn' }
      : { label: 'Visible', tone: 'ok' };
  };

  const feedCell = (role: 'spectator' | 'own' | 'rival'): VisibilityMatrixCell => {
    if (sbDisabled || (sbMembers && role === 'spectator') || !vis.showActivityFeed) {
      return { label: 'Hidden', tone: 'muted' };
    }
    if (sbOwnOnly) {
      return role === 'own'
        ? { label: 'Own Only', tone: 'warn' }
        : { label: 'Hidden', tone: 'muted' };
    }
    if (isMultiBoard && vis.maskLockedBoardActivity && role !== 'own') {
      if (role === 'spectator') {
        return {
          label:
            vis.standingsScope === 'top_3'
              ? 'Top 3 • Masked'
              : 'Later Boards Masked',
          tone: 'locked',
        };
      }
      return {
        label: vis.standingsScope === 'top_3' ? 'Top 3 • Masked' : 'Until Unlocked',
        tone: 'locked',
      };
    }
    return vis.standingsScope === 'top_3'
      ? { label: role === 'own' ? 'Top 3 + Own' : 'Top 3 Only', tone: 'warn' }
      : { label: 'Visible', tone: 'ok' };
  };

  const contribCell = (role: 'spectator' | 'own' | 'rival'): VisibilityMatrixCell => {
    if (sbDisabled || (sbMembers && role === 'spectator') || !vis.showActivityFeed) {
      return { label: 'Hidden', tone: 'muted' };
    }
    if (role === 'own') return { label: 'Visible', tone: 'ok' };
    if (sbOwnOnly) return { label: 'Hidden', tone: 'muted' };
    return vis.showActivityContributors
      ? { label: 'Visible', tone: 'ok' }
      : { label: 'Hidden', tone: 'muted' };
  };

  const rows: VisibilityMatrixRow[] = [
    {
      surface: 'Board & Tiles',
      spectator: boardCell('spectator'),
      ownTeam: boardCell('own'),
      rivalTeam: boardCell('rival'),
    },
  ];

  if (isMultiBoard) {
    rows.push({
      surface: 'Locked Later Boards',
      spectator: { label: 'Locked', tone: 'locked' },
      ownTeam: { label: 'Until Unlocked', tone: 'locked' },
      rivalTeam:
        boardVis === 'private'
          ? { label: 'Hidden', tone: 'muted' }
          : { label: 'Until Unlocked', tone: 'locked' },
    });
  }

  rows.push(
    {
      surface: `Standings${sbPublic ? '' : sbMembers ? ' (Members)' : ''}`,
      spectator: sbScopeCell('spectator'),
      ownTeam: sbScopeCell('own'),
      rivalTeam: sbScopeCell('rival'),
    },
    {
      surface: 'Rival Scores & Stage',
      spectator: rivalScoreCell('spectator'),
      ownTeam: rivalScoreCell('own'),
      rivalTeam: rivalScoreCell('rival'),
    },
    {
      surface: 'Timeline Chart',
      spectator: chartCell('spectator'),
      ownTeam: chartCell('own'),
      rivalTeam: chartCell('rival'),
    },
    {
      surface: 'Activity Feed',
      spectator: feedCell('spectator'),
      ownTeam: feedCell('own'),
      rivalTeam: feedCell('rival'),
    },
    {
      surface: 'Contributor Names',
      spectator: contribCell('spectator'),
      ownTeam: contribCell('own'),
      rivalTeam: contribCell('rival'),
    }
  );

  return rows;
}
