import type { EventAccessPolicy } from './accessPolicy';
import {
  getDefaultSlotLabel,
  rankingConfigUsesMetric,
  redactStandingsSummaryForVisibility,
  resolveBoardProgressTarget,
  resolveEffectiveRankingConfig,
  resolveShowBoardPoints,
  resolveShowTotalPoints,
  resolveUseTilePoints,
} from './conditions';
import {
  buildRosterOnlyTeamScorecard,
  buildScoreboard,
  buildStandingsSummary,
  type ScoreActivityItem,
  type ScoreChartPoint,
  type TeamScorecard,
} from './scoring';
import type {
  BoardIndexEntry,
  EventConfig,
  ScoreAdjustment,
  ScoringMode,
  StandingsSummaryDoc,
  TeamAccessDoc,
  TeamDefinition,
  TeamProgress,
  TileDefinition,
} from '../types';

export type ScorecardRestrictionReason =
  | 'standings_only'
  | 'rival_scores_hidden'
  | null;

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
  rank: number;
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

export interface OwnTeamExtraCard {
  teamId: string;
  team: TeamDefinition;
  stageLabel: string | null;
  completedCount: number;
  score: number;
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
  visibleTeamsRecord: Record<string, TeamDefinition>;
  allRows: ProjectedScoreboardRow[];
  podiumRows: ProjectedScoreboardRow[];
  tableRows: ProjectedScoreboardRow[];
  ownTeamExtraCard: OwnTeamExtraCard | null;
  exclTop2Leader: ExclTop2Leader | null;
  columns: ScoreboardColumnFlags;
  chartSeries: ScoreChartPoint[];
  chartTeamIds: string[];
  activityFeed: ScoreActivityItem[];
  visibleAdjustments: ProjectedAdjustmentItem[];
  resolveTeamScorecard: (teamId: string | null) => ProjectedTeamScorecard | null;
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
    if (boardId && viewerUnlockedBoardIds.has(boardId)) {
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

  if (
    isStandingsOnly &&
    !effectiveStandingsSummary &&
    policy.preview.isActive &&
    Object.keys(teams).length > 0
  ) {
    const fullSnapshot = buildScoreboard({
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
    const rawSummary = buildStandingsSummary({
      eventId,
      snapshot: fullSnapshot,
      scoringMode,
    });
    effectiveStandingsSummary =
      policy.isPrivateBoard && !policy.isEffectiveGodView
        ? {
            ...rawSummary,
            entries: redactStandingsSummaryForVisibility(
              rawSummary.entries,
              config.visibilityConfig
            ),
          }
        : rawSummary;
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
          ? useOwnOverlayForScores && !entry.rankedByMetric
            ? `${rawScore} PTS`
            : formatHeroBadge({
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

  const tableRows =
    vis.standingsScope === 'top_3'
      ? allRows.filter((row) => row.rank <= 3 || (!isStandingsOnly && row.isOwn))
      : allRows;

  const podiumRows = tableRows.slice(0, 3);

  const ownProgress = userTeamId ? teamProgress[userTeamId] : undefined;
  const ownTeamInTable = Boolean(
    userTeamId && tableRows.some((row) => row.teamId === userTeamId)
  );
  const ownFullStanding = userTeamId ? fullStandingByTeam.get(userTeamId) : undefined;
  const ownTeamExtraCard: OwnTeamExtraCard | null =
    isStandingsOnly &&
    vis.standingsScope === 'top_3' &&
    userTeamId &&
    teams[userTeamId] &&
    ownProgress &&
    !ownTeamInTable
      ? {
          teamId: userTeamId,
          team: teams[userTeamId],
          stageLabel: formatSafeBoardLabel(
            ownFullStanding?.furthestBoardId ?? ownProgress.furthestBoardId ?? null
          ),
          completedCount: ownFullStanding?.completedCount ?? ownProgress.completedTileCount,
          score: ownFullStanding?.score ?? ownProgress.totalScore,
        }
      : null;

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

  const chartTeamIds =
    selectedFilterTeam && selectedFilterTeam !== 'all'
      ? visibleTeamsRecord[selectedFilterTeam]
        ? [selectedFilterTeam]
        : []
      : scoreboard.standings.map((r) => r.team.id);

  const rowByTeamId = new Map(allRows.map((row) => [row.teamId, row]));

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
      rank: row?.rank ?? fullStanding?.rank ?? null,
      teamScore:
        row?.score ?? fullStanding?.score ?? progressFallback?.totalScore ?? null,
      teamTilesCompleted:
        row?.completedCount ??
        fullStanding?.completedCount ??
        progressFallback?.completedTileCount ??
        null,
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
    visibleTeamsRecord,
    allRows,
    podiumRows,
    tableRows,
    ownTeamExtraCard,
    exclTop2Leader,
    columns,
    chartSeries: scoreboard.chartSeries,
    chartTeamIds,
    activityFeed: scoreboard.activityFeed,
    visibleAdjustments,
    resolveTeamScorecard,
  };
}
