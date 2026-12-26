import {
  DEFAULT_BOARD_ID,
  type BoardIndexEntry,
  type ConditionExpression,
  type RankingConfig,
  type RankingMetric,
  type ScoreAdjustment,
  type ScoringMode,
  type StandingsSummaryDoc,
  type StandingsSummaryEntry,
  type Submission,
  type TeamAccessDoc,
  type TeamDefinition,
  type TeamImageCrop,
  type TeamProgress,
  type TileDefinition,
  type TileIconStamp,
  type TileProgressState,
  type TileProgressStatus,
} from '../types';
import { resolveTileIdentityStamp } from '../utils/tileIconStamp';
import {
  computeValidlyReachedTileIds,
  evaluateTileProgressionLadder,
  rankStandingsWithConfig,
  resolveEffectiveRankingConfig,
  resolveEventBoards,
  resolveTeamProgression,
  resolveUseTilePoints,
} from './conditions';
import { resolveTeamColors } from './teamColors';

export interface ScoringRules {
  scoreOnVerifiedOnly: boolean;
  scoringMode?: ScoringMode;
  useTilePoints?: boolean;
  rankingConfig?: RankingConfig | null;
  boardUnlockOnVerifiedOnly?: boolean;
  boards?: BoardIndexEntry[];
  raceFinishConditions?: ConditionExpression;
}

export interface TeamStanding {
  rank: number;
  rankedByMetric: RankingMetric;
  rankedByLabel: string;
  team: TeamDefinition;
  progress: TeamProgress;
  score: number;
  completedCount: number;
  completionPercentage: number;
  lastCompletionTime: number;
  hardTilesCompleted: number;
  furthestBoardId: string | null;
  furthestBoardOrder: number;
  furthestBoardScore: number;
  furthestBoardTileCount: number;
  finishedAt: number | null;
  boardScores: Record<string, number>;
  boardTileCounts: Record<string, number>;
  bonusTileScore: number;
  adjustmentScore: number;
  progressionTierIndex: number | null;
  progressionTierLabel: string | null;
  progressionReachedAt: number | null;
  progressionReachedTileId: string | null;
  progressionTierTileCount: number;
}

export interface ScoreChartPoint {
  timestamp: number;
  activeTeamId: string;
  scores: Record<string, number>;
  kind: 'tile' | 'adjustment';
  delta: number;
  tileId: string | null;
  tileName: string | null;
  tileIconStamp: TileIconStamp | null;
  isBonusTile: boolean;
  players: string[];
  reason: string | null;
}

export interface MvpLeader {
  uid: string | null;
  name: string;
  value: number;
}

export interface TeamMvpSummary {
  teamId: string;
  teamName: string;
  teamColor: string;
  teamSecondaryColor: string;
  teamIconUrl: string | null;
  teamIconCrop: TeamImageCrop | null;
  pointsMvp: MvpLeader;
  tilesMvp: MvpLeader;
}

export interface TeamMemberScoreRow {
  uid: string;
  displayName: string;
  avatarUrl: string | null;
  isCaptain: boolean;
  isOnRoster: boolean;
  isLegacyAccount: boolean;
  tilesCompleted: number;
  splitPoints: number;
  isVotedMvp: boolean;
  isPointsMvp: boolean;
  isTilesMvp: boolean;
}

export interface TeamScorecard {
  teamId: string;
  teamName: string;
  teamColor: string;
  teamSecondaryColor: string;
  teamIconUrl: string | null;
  teamIconCrop: TeamImageCrop | null;
  teamBannerUrl: string | null;
  teamBannerCrop: TeamImageCrop | null;
  captains: Array<{ uid: string; displayName: string }>;
  votedMvps: Array<{ uid: string; displayName: string }>;
  pointsMvpLeaders: MvpLeader[];
  tilesMvpLeaders: MvpLeader[];
  members: TeamMemberScoreRow[];
}

export interface ActivityPlayerDetail {
  name: string;
  avatarUrl: string | null;
}

export interface ScoreActivityItem {
  teamId: string;
  teamName: string;
  teamColor: string;
  teamSecondaryColor: string;
  teamIconUrl: string | null;
  teamIconCrop: TeamImageCrop | null;
  tileId: string;
  tileName: string;
  tilePoints: number;
  tileIconStamp: TileIconStamp | null;
  status: TileProgressStatus;
  timestamp: number;
  players: string[];
  playerDetails: ActivityPlayerDetail[];
  playerIds: string[];
  evidenceUrl: string | null;
}

export interface ScoreboardSnapshot {
  standings: TeamStanding[];
  chartSeries: ScoreChartPoint[];
  teamMvps: TeamMvpSummary[];
  teamScorecards: Record<string, TeamScorecard>;
  activityFeed: ScoreActivityItem[];
  overallPointsLeaderExclTop2TeamId: string | null;
}

const scorecardNameCollator = new Intl.Collator(undefined, {
  numeric: true,
  sensitivity: 'base',
});

/**
 * Builds a spoiler-free roster-only scorecard for rival teams on private Standings-Only boards.
 * Preserves Captains, Voted MVPs, and roster membership while keeping tile/point counts hidden at 0.
 */
export function buildRosterOnlyTeamScorecard(team: TeamDefinition): TeamScorecard {
  const teamColors = resolveTeamColors(team);
  const votedSet = new Set(team.votedMvpIds || []);
  const roster = team.roster || [];

  const members: TeamMemberScoreRow[] = roster
    .map((m) => {
      const isCaptain = Boolean(m.isCaptain || team.captainId === m.uid);
      return {
        uid: m.uid,
        displayName: m.displayName || m.discordId || m.uid,
        avatarUrl: m.avatarUrl ?? null,
        isCaptain,
        isOnRoster: true,
        isLegacyAccount: Boolean(m.isLegacyAccount),
        tilesCompleted: 0,
        splitPoints: 0,
        isVotedMvp: votedSet.has(m.uid),
        isPointsMvp: false,
        isTilesMvp: false,
      };
    })
    .sort((a, b) => {
      if (a.isCaptain !== b.isCaptain) return a.isCaptain ? -1 : 1;
      return scorecardNameCollator.compare(a.displayName, b.displayName);
    });

  const captains = members
    .filter((m) => m.isCaptain)
    .map((m) => ({ uid: m.uid, displayName: m.displayName }));
  if (captains.length === 0 && team.captainId && team.captainName) {
    captains.push({ uid: team.captainId, displayName: team.captainName });
  }

  const votedMvps = members
    .filter((m) => m.isVotedMvp)
    .map((m) => ({ uid: m.uid, displayName: m.displayName }));

  return {
    teamId: team.id,
    teamName: team.name,
    teamColor: teamColors.primary,
    teamSecondaryColor: teamColors.secondary,
    teamIconUrl: team.iconUrl ?? null,
    teamIconCrop: team.iconCrop ?? null,
    teamBannerUrl: team.bannerUrl ?? null,
    teamBannerCrop: team.bannerCrop ?? null,
    captains,
    votedMvps,
    pointsMvpLeaders: [],
    tilesMvpLeaders: [],
    members,
  };
}

export interface BuildTeamProgressParams {
  teamId: string;
  submissions: Submission[];
  tiles: Record<string, TileDefinition>;
  rules: ScoringRules;
  adjustments?: ScoreAdjustment[];
  accessOverride?: Pick<
    TeamAccessDoc,
    'manualUnlockedBoardIds' | 'manualLockedBoardIds'
  > | null;
  updatedAt?: number;
}

export interface BuildScoreboardParams {
  teams: Record<string, TeamDefinition>;
  teamProgress: Record<string, TeamProgress>;
  tiles: Record<string, TileDefinition>;
  rules: ScoringRules;
  adjustments?: ScoreAdjustment[];
  filterTeamId?: string | null;
  activityLimit?: number;
}

function isTileScored(status: string, scoreOnVerifiedOnly: boolean): boolean {
  return scoreOnVerifiedOnly
    ? status === 'verified'
    : status === 'verified' || status === 'submitted';
}

function isHardTier(tier?: string | null): boolean {
  return tier === 'hard' || tier === 'elite' || tier === 'master';
}

function resolveCompletionTime(state: TileProgressState): number {
  return state.completedAt ?? state.timestamp ?? state.verifiedAt ?? 0;
}

function compareByEarliestTimeThenCount(a: TeamStanding, b: TeamStanding): number {
  if (a.lastCompletionTime === 0 && b.lastCompletionTime === 0) {
    return b.completedCount - a.completedCount;
  }
  if (a.lastCompletionTime === 0) return 1;
  if (b.lastCompletionTime === 0) return -1;
  if (a.lastCompletionTime !== b.lastCompletionTime) {
    return a.lastCompletionTime - b.lastCompletionTime;
  }
  return b.completedCount - a.completedCount;
}

function dedupePlayerIds(
  playerIds: string[],
  players: string[]
): Array<{ uid: string; fallbackName: string }> {
  const seen = new Set<string>();
  const result: Array<{ uid: string; fallbackName: string }> = [];

  for (let i = 0; i < playerIds.length; i++) {
    const uid = playerIds[i]?.trim();
    if (!uid || seen.has(uid)) continue;
    seen.add(uid);
    result.push({
      uid,
      fallbackName: players[i]?.trim() || '',
    });
  }

  return result;
}

function resolvePlayerDisplayName(
  uid: string,
  fallbackName: string,
  rosterByUid: Map<string, string>
): string {
  return rosterByUid.get(uid) || fallbackName || uid;
}

function createEmptyProgress(teamId: string, updatedAt: number): TeamProgress {
  return {
    teamId,
    tileStates: {},
    totalScore: 0,
    completedTileCount: 0,
    lastSubmissionTime: null,
    lastVerificationTime: null,
    lastCompletionTime: null,
    tieBreakers: {
      totalCompletionTimeMs: 0,
      hardTilesCompleted: 0,
      mvpPlayerId: null,
      firstToFinalTileTime: null,
    },
    updatedAt,
  };
}

/**
 * Builds a team's cached TeamProgress document deterministically from submissions, board tiles,
 * optional multi-board unlock conditions, auto-complete Bonus Tiles, and manual Score Adjustments.
 * - Filters to active (unarchived) submissions for the specified team.
 * - Resolves duplicate submissions per tileId by latest submittedAt (>= wins).
 * - Uses scoreOnVerifiedOnly strictly as the approval gate; Completion Time always prioritizes completedAt.
 */
export function buildTeamProgress(params: BuildTeamProgressParams): TeamProgress {
  const {
    teamId,
    submissions,
    tiles,
    rules,
    adjustments = [],
    accessOverride = null,
    updatedAt = Date.now(),
  } = params;
  const { scoreOnVerifiedOnly } = rules;

  const latestByTile: Record<string, Submission> = {};
  for (const sub of submissions) {
    if (sub.teamId !== teamId || sub.isArchived) continue;
    const prev = latestByTile[sub.tileId];
    if (!prev || sub.submittedAt >= prev.submittedAt) {
      latestByTile[sub.tileId] = sub;
    }
  }

  const baseTileStates: Record<string, TileProgressState> = {};
  let lastSubmissionTime: number | null = null;
  let lastVerificationTime: number | null = null;

  for (const [tileId, sub] of Object.entries(latestByTile)) {
    const tile = tiles[tileId];
    const points = tile?.points ?? 1;
    const scored = isTileScored(sub.status, scoreOnVerifiedOnly);

    const completedAt =
      sub.status === 'verified' || sub.status === 'submitted'
        ? sub.completedAt ?? sub.submittedAt
        : null;
    const verifiedAt =
      sub.status === 'verified'
        ? sub.reviewedAt ?? sub.completedAt ?? sub.submittedAt
        : null;

    baseTileStates[tileId] = {
      status: sub.status,
      timestamp: sub.submittedAt,
      completedAt,
      verifiedAt,
      verifiedBy: sub.status === 'verified' ? sub.reviewedBy?.displayName || 'Mod' : null,
      playerIds: sub.contributingPlayerIds || [],
      players: sub.contributingPlayers || [],
      pointsAwarded: scored ? points : 0,
      evidence: sub.evidence || [],
      evidenceUrl: sub.evidenceUrl || sub.evidence?.[0]?.url || null,
      submissionId: sub.id,
      adminFeedback: sub.adminFeedback || null,
    };

    if (lastSubmissionTime === null || sub.submittedAt > lastSubmissionTime) {
      lastSubmissionTime = sub.submittedAt;
    }
    if (verifiedAt !== null && (lastVerificationTime === null || verifiedAt > lastVerificationTime)) {
      lastVerificationTime = verifiedAt;
    }
  }

  const teamAdjustments = adjustments.filter((adj) => adj.teamId === teamId && !adj.isRevoked);
  const progression = resolveTeamProgression({
    boards: rules.boards,
    tiles,
    baseTileStates,
    adjustments: teamAdjustments,
    scoreOnVerifiedOnly,
    boardUnlockOnVerifiedOnly: rules.boardUnlockOnVerifiedOnly,
    raceFinishConditions: rules.raceFinishConditions,
    accessOverride,
  });

  let completedTileCount = 0;
  let lastCompletionTime: number | null = null;
  let hardTilesCompleted = 0;
  const mvpPointsByUid = new Map<string, number>();

  for (const [tileId, state] of Object.entries(progression.tileStates)) {
    if (!isTileScored(state.status, scoreOnVerifiedOnly)) continue;
    const tile = tiles[tileId];
    const points = tile?.points ?? state.pointsAwarded ?? 1;

    completedTileCount += 1;
    const compTs = resolveCompletionTime(state);
    if (compTs > 0 && (lastCompletionTime === null || compTs > lastCompletionTime)) {
      lastCompletionTime = compTs;
    }
    if (isHardTier(tile?.tier)) {
      hardTilesCompleted += 1;
    }

    const uniqueContributors = dedupePlayerIds(state.playerIds || [], state.players || []);
    if (uniqueContributors.length > 0 && points > 0) {
      const splitPts = points / uniqueContributors.length;
      for (const contributor of uniqueContributors) {
        mvpPointsByUid.set(
          contributor.uid,
          (mvpPointsByUid.get(contributor.uid) || 0) + splitPts
        );
      }
    }
  }

  let mvpPlayerId: string | null = null;
  let topMvpPoints = 0;
  for (const [uid, pts] of mvpPointsByUid.entries()) {
    if (pts > topMvpPoints) {
      topMvpPoints = pts;
      mvpPlayerId = uid;
    }
  }

  const result: TeamProgress = {
    teamId,
    tileStates: progression.tileStates,
    totalScore: progression.totalScore,
    completedTileCount,
    lastSubmissionTime,
    lastVerificationTime,
    lastCompletionTime,
    tieBreakers: {
      totalCompletionTimeMs: 0,
      hardTilesCompleted,
      mvpPlayerId,
      firstToFinalTileTime: progression.finishedAt,
    },
    updatedAt,
  };

  // Only emit optional ADR-0010 fields when multi-board / bonus / adjustment / race features
  // are active so standard single-board events remain compatible with pre-Milestone-2 rules.
  const shouldEmitExtendedFields =
    progression.hasAdvancedFeatures ||
    Boolean(rules.scoringMode && rules.scoringMode !== 'total_points');

  if (shouldEmitExtendedFields) {
    result.boardScores = progression.boardScores;
    result.boardTileCounts = progression.boardTileCounts;
    result.boardStandardTileCounts = progression.boardStandardTileCounts;
    result.bonusTileScore = progression.bonusTileScore;
    result.adjustmentScore = progression.adjustmentScore;
    result.unlockedBoardIds = progression.unlockedBoardIds;
    result.furthestBoardId = progression.furthestBoardId;
    result.furthestBoardOrder = progression.furthestBoardOrder;
    result.finishedAt = progression.finishedAt;
  }

  return result;
}

/**
 * Derives standings, stepped chart series, per-team MVP Credit (keyed strictly by uid),
 * recent scored activity feed, and 3rd-place-style overall points leader (excl. top 2)
 * from cached TeamProgress documents, live tile definitions, and optional Score Adjustments.
 */
export function buildScoreboard(params: BuildScoreboardParams): ScoreboardSnapshot {
  const {
    teams,
    teamProgress,
    tiles,
    rules,
    adjustments = [],
    filterTeamId = null,
    activityLimit = 25,
  } = params;
  const { scoreOnVerifiedOnly } = rules;
  const useTilePoints = resolveUseTilePoints(rules);
  const effectiveRanking = resolveEffectiveRankingConfig(rules);
  const boards = resolveEventBoards(rules.boards);
  const defaultBoardId = boards[0]?.id ?? DEFAULT_BOARD_ID;
  const totalTilesCount = Math.max(1, Object.keys(tiles).length);
  const effectiveFilter = filterTeamId && filterTeamId !== 'all' ? filterTeamId : null;
  const hasProgressionTiers = effectiveRanking.progressionTiers.length > 0;

  const rawStandings = Object.values(teams).map((team) => {
    const progress = teamProgress[team.id] || createEmptyProgress(team.id, 0);
    const teamAdjustments = adjustments.filter(
      (adj) => adj.teamId === team.id && !adj.isRevoked
    );

    const progression = resolveTeamProgression({
      boards,
      tiles,
      baseTileStates: progress.tileStates || {},
      adjustments: teamAdjustments,
      scoreOnVerifiedOnly,
      boardUnlockOnVerifiedOnly: rules.boardUnlockOnVerifiedOnly,
      raceFinishConditions: rules.raceFinishConditions,
    });

    let completedCount = 0;
    let lastCompletionTime = 0;
    let hardTilesCompleted = 0;

    for (const [tileId, state] of Object.entries(progression.tileStates)) {
      if (!isTileScored(state.status, scoreOnVerifiedOnly)) continue;
      const tile = tiles[tileId];
      completedCount += 1;

      const compTs = resolveCompletionTime(state);
      if (compTs > lastCompletionTime) {
        lastCompletionTime = compTs;
      }
      if (isHardTier(tile?.tier)) {
        hardTilesCompleted += 1;
      }
    }

    if (lastCompletionTime === 0) {
      lastCompletionTime = progress.lastCompletionTime || 0;
    }

    const furthestBoardId =
      progression.furthestBoardId ??
      progress.furthestBoardId ??
      boards[0]?.id ??
      DEFAULT_BOARD_ID;
    const furthestBoardOrder = progression.furthestBoardOrder;
    const furthestBoardScore = furthestBoardId
      ? progression.boardScores[furthestBoardId] ?? 0
      : 0;
    const furthestBoardTileCount = furthestBoardId
      ? progression.boardTileCounts[furthestBoardId] ?? 0
      : 0;

    let progressionTierIndex: number | null = null;
    let progressionTierLabel: string | null = null;
    let progressionReachedAt: number | null = null;
    let progressionReachedTileId: string | null = null;
    let progressionTierTileCount = 0;

    if (hasProgressionTiers) {
      const validIds = computeValidlyReachedTileIds({
        tileStates: progression.tileStates,
        tiles,
        boards,
        boardScores: progression.boardScores,
        boardTileCounts: progression.boardTileCounts,
        boardScoreEvents: progression.boardScoreEvents,
        boardTileEvents: progression.boardTileEvents,
        requireVerified: scoreOnVerifiedOnly,
        defaultBoardId,
      });
      const ladder = evaluateTileProgressionLadder({
        progressionTiers: effectiveRanking.progressionTiers,
        validTileIds: validIds,
        tileStates: progression.tileStates,
      });
      progressionTierIndex = ladder.progressionTierIndex;
      progressionTierLabel = ladder.progressionTierLabel;
      progressionReachedAt = ladder.progressionReachedAt;
      progressionReachedTileId = ladder.progressionReachedTileId;
      progressionTierTileCount = ladder.progressionTierTileCount;
    }

    return {
      team,
      progress: {
        ...progress,
        tileStates: progression.tileStates,
      },
      score: progression.totalScore,
      completedCount,
      completionPercentage: Math.round((completedCount / totalTilesCount) * 100),
      lastCompletionTime,
      hardTilesCompleted,
      furthestBoardId,
      furthestBoardOrder,
      furthestBoardScore,
      furthestBoardTileCount,
      finishedAt: progression.finishedAt,
      boardScores: progression.boardScores,
      boardTileCounts: progression.boardTileCounts,
      bonusTileScore: progression.bonusTileScore,
      adjustmentScore: progression.adjustmentScore,
      progressionTierIndex,
      progressionTierLabel,
      progressionReachedAt,
      progressionReachedTileId,
      progressionTierTileCount,
    };
  });

  const standings: TeamStanding[] = rankStandingsWithConfig(
    rawStandings,
    effectiveRanking,
    useTilePoints
  );

  const chartEvents: Array<{
    teamId: string;
    points: number;
    timestamp: number;
    kind: 'tile' | 'adjustment';
    tileId: string | null;
    tileName: string | null;
    tileIconStamp: TileIconStamp | null;
    isBonusTile: boolean;
    players: string[];
    reason: string | null;
  }> = [];
  const activityItems: ScoreActivityItem[] = [];
  const teamMvps: TeamMvpSummary[] = [];
  const teamScorecards: Record<string, TeamScorecard> = {};

  for (const standing of standings) {
    const { team, progress } = standing;
    const teamColors = resolveTeamColors(team);
    const includeInFiltered = !effectiveFilter || team.id === effectiveFilter;

    const rosterByUid = new Map<string, string>();
    const rosterAvatarByUid = new Map<string, string | null>();
    for (const member of team.roster || []) {
      if (member.uid && member.displayName) {
        rosterByUid.set(member.uid, member.displayName);
      }
      if (member.uid) {
        rosterAvatarByUid.set(member.uid, member.avatarUrl ?? null);
      }
    }

    const mvpStats = new Map<string, { name: string; points: number; tiles: number }>();
    const scorecardStats = new Map<string, { name: string; points: number; tiles: number }>();

    for (const [tileId, state] of Object.entries(progress.tileStates || {})) {
      if (!isTileScored(state.status, scoreOnVerifiedOnly)) continue;
      const tile = tiles[tileId];
      const pts = tile?.points ?? state.pointsAwarded ?? 0;
      const chartDelta = useTilePoints ? pts : 1;
      const compTs = resolveCompletionTime(state);

      const uniqueContributors = dedupePlayerIds(state.playerIds || [], state.players || []);
      const splitPts = uniqueContributors.length > 0 ? pts / uniqueContributors.length : 0;
      const resolvedPlayers =
        uniqueContributors.length > 0
          ? uniqueContributors.map((c) =>
              resolvePlayerDisplayName(c.uid, c.fallbackName, rosterByUid)
            )
          : state.players || [];

      const resolvedTileStamp = resolveTileIdentityStamp(tile);

      if (chartDelta > 0 && compTs > 0) {
        chartEvents.push({
          teamId: team.id,
          points: chartDelta,
          timestamp: compTs,
          kind: 'tile',
          tileId,
          tileName: tile?.name || tileId,
          tileIconStamp: resolvedTileStamp,
          isBonusTile: Boolean(tile?.isBonusTile),
          players: resolvedPlayers,
          reason: null,
        });
      }

      for (const contributor of uniqueContributors) {
        const displayName = resolvePlayerDisplayName(
          contributor.uid,
          contributor.fallbackName,
          rosterByUid
        );
        const existingScore = scorecardStats.get(contributor.uid);
        if (existingScore) {
          existingScore.name = displayName;
          existingScore.points += splitPts;
          existingScore.tiles += 1;
        } else {
          scorecardStats.set(contributor.uid, {
            name: displayName,
            points: splitPts,
            tiles: 1,
          });
        }
      }

      if (includeInFiltered) {
        const playerDetails: ActivityPlayerDetail[] =
          uniqueContributors.length > 0
            ? uniqueContributors.map((c) => ({
                name: resolvePlayerDisplayName(c.uid, c.fallbackName, rosterByUid),
                avatarUrl: rosterAvatarByUid.get(c.uid) ?? null,
              }))
            : (state.players || []).map((name) => ({ name, avatarUrl: null }));

        activityItems.push({
          teamId: team.id,
          teamName: team.name,
          teamColor: teamColors.primary,
          teamSecondaryColor: teamColors.secondary,
          teamIconUrl: team.iconUrl ?? null,
          teamIconCrop: team.iconCrop ?? null,
          tileId,
          tileName: tile?.name || tileId,
          tilePoints: pts,
          tileIconStamp: resolvedTileStamp,
          status: state.status,
          timestamp: compTs,
          players: resolvedPlayers,
          playerDetails,
          playerIds: state.playerIds || [],
          evidenceUrl: state.evidenceUrl || state.evidence?.[0]?.url || null,
        });

        if (uniqueContributors.length > 0) {
          for (const contributor of uniqueContributors) {
            const displayName = resolvePlayerDisplayName(
              contributor.uid,
              contributor.fallbackName,
              rosterByUid
            );
            const existing = mvpStats.get(contributor.uid);
            if (existing) {
              existing.name = displayName;
              existing.points += splitPts;
              existing.tiles += 1;
            } else {
              mvpStats.set(contributor.uid, {
                name: displayName,
                points: splitPts,
                tiles: 1,
              });
            }
          }
        }
      }
    }

    // Build full team scorecard (every roster member + historical contributors, ties supported)
    let maxPoints = 0;
    let maxTiles = 0;
    for (const stat of scorecardStats.values()) {
      if (stat.points > maxPoints) maxPoints = stat.points;
      if (stat.tiles > maxTiles) maxTiles = stat.tiles;
    }

    const votedSet = new Set(team.votedMvpIds || []);
    const rosterList = team.roster || [];
    const rosterUidSet = new Set(rosterList.map((m) => m.uid));
    const memberRows: TeamMemberScoreRow[] = [];

    for (const m of rosterList) {
      const stat = scorecardStats.get(m.uid);
      const splitPoints = stat?.points ?? 0;
      const tilesCompleted = stat?.tiles ?? 0;
      const isCaptain = Boolean(m.isCaptain || team.captainId === m.uid);
      memberRows.push({
        uid: m.uid,
        displayName: m.displayName || m.discordId || m.uid,
        avatarUrl: m.avatarUrl ?? null,
        isCaptain,
        isOnRoster: true,
        isLegacyAccount: Boolean(m.isLegacyAccount),
        tilesCompleted,
        splitPoints,
        isVotedMvp: votedSet.has(m.uid),
        isPointsMvp:
          useTilePoints && maxPoints > 0 && Math.abs(splitPoints - maxPoints) < 1e-6,
        isTilesMvp: maxTiles > 0 && tilesCompleted === maxTiles,
      });
    }

    for (const [uid, stat] of scorecardStats.entries()) {
      if (rosterUidSet.has(uid)) continue;
      memberRows.push({
        uid,
        displayName: stat.name,
        avatarUrl: null,
        isCaptain: team.captainId === uid,
        isOnRoster: false,
        isLegacyAccount: uid.startsWith('legacy_'),
        tilesCompleted: stat.tiles,
        splitPoints: stat.points,
        isVotedMvp: votedSet.has(uid),
        isPointsMvp:
          useTilePoints && maxPoints > 0 && Math.abs(stat.points - maxPoints) < 1e-6,
        isTilesMvp: maxTiles > 0 && stat.tiles === maxTiles,
      });
    }

    memberRows.sort((a, b) => {
      if (a.isCaptain !== b.isCaptain) return a.isCaptain ? -1 : 1;
      if (useTilePoints && Math.abs(b.splitPoints - a.splitPoints) > 1e-6) {
        return b.splitPoints - a.splitPoints;
      }
      if (b.tilesCompleted !== a.tilesCompleted) {
        return b.tilesCompleted - a.tilesCompleted;
      }
      return scorecardNameCollator.compare(a.displayName, b.displayName);
    });

    const captains = memberRows
      .filter((m) => m.isCaptain)
      .map((m) => ({ uid: m.uid, displayName: m.displayName }));
    if (captains.length === 0 && team.captainId && team.captainName) {
      captains.push({ uid: team.captainId, displayName: team.captainName });
    }

    const votedMvps = memberRows
      .filter((m) => m.isVotedMvp)
      .map((m) => ({ uid: m.uid, displayName: m.displayName }));
    const pointsMvpLeaders: MvpLeader[] = memberRows
      .filter((m) => m.isPointsMvp)
      .sort((a, b) => scorecardNameCollator.compare(a.displayName, b.displayName))
      .map((m) => ({ uid: m.uid, name: m.displayName, value: m.splitPoints }));
    const tilesMvpLeaders: MvpLeader[] = memberRows
      .filter((m) => m.isTilesMvp)
      .sort((a, b) => scorecardNameCollator.compare(a.displayName, b.displayName))
      .map((m) => ({ uid: m.uid, name: m.displayName, value: m.tilesCompleted }));

    teamScorecards[team.id] = {
      teamId: team.id,
      teamName: team.name,
      teamColor: teamColors.primary,
      teamSecondaryColor: teamColors.secondary,
      teamIconUrl: team.iconUrl ?? null,
      teamIconCrop: team.iconCrop ?? null,
      teamBannerUrl: team.bannerUrl ?? null,
      teamBannerCrop: team.bannerCrop ?? null,
      captains,
      votedMvps,
      pointsMvpLeaders,
      tilesMvpLeaders,
      members: memberRows,
    };

    if (useTilePoints) {
      for (const adj of adjustments) {
        if (adj.teamId !== team.id || adj.isRevoked) continue;
        if (adj.delta !== 0 && adj.createdAt > 0) {
          chartEvents.push({
            teamId: team.id,
            points: adj.delta,
            timestamp: adj.createdAt,
            kind: 'adjustment',
            tileId: null,
            tileName: null,
            tileIconStamp: null,
            isBonusTile: false,
            players: [],
            reason: adj.reason,
          });
        }
      }
    }

    if (includeInFiltered && mvpStats.size > 0) {
      let pointsMvp: MvpLeader = { uid: null, name: 'N/A', value: 0 };
      let tilesMvp: MvpLeader = { uid: null, name: 'N/A', value: 0 };

      for (const [uid, stat] of mvpStats.entries()) {
        if (stat.points > pointsMvp.value) {
          pointsMvp = { uid, name: stat.name, value: stat.points };
        }
        if (stat.tiles > tilesMvp.value) {
          tilesMvp = { uid, name: stat.name, value: stat.tiles };
        }
      }

      teamMvps.push({
        teamId: team.id,
        teamName: team.name,
        teamColor: teamColors.primary,
        teamSecondaryColor: teamColors.secondary,
        teamIconUrl: team.iconUrl ?? null,
        teamIconCrop: team.iconCrop ?? null,
        pointsMvp,
        tilesMvp,
      });
    }
  }

  chartEvents.sort((a, b) => a.timestamp - b.timestamp);

  const runningScores: Record<string, number> = {};
  for (const teamId of Object.keys(teams)) {
    runningScores[teamId] = 0;
  }

  const chartSeries: ScoreChartPoint[] = chartEvents.map((ev) => {
    runningScores[ev.teamId] = Math.max(0, (runningScores[ev.teamId] || 0) + ev.points);
    return {
      timestamp: ev.timestamp,
      activeTeamId: ev.teamId,
      scores: { ...runningScores },
      kind: ev.kind,
      delta: ev.points,
      tileId: ev.tileId,
      tileName: ev.tileName,
      tileIconStamp: ev.tileIconStamp,
      isBonusTile: ev.isBonusTile,
      players: ev.players,
      reason: ev.reason,
    };
  });

  const activityFeed = activityItems
    .sort((a, b) => b.timestamp - a.timestamp)
    .slice(0, activityLimit);

  // Determine the highest-points team outside 1st & 2nd place (legacy board_race without rankingConfig)
  let overallPointsLeaderExclTop2TeamId: string | null = null;
  if (!rules.rankingConfig && standings.length > 2) {
    const candidates = standings
      .slice(2)
      .filter((s) => s.score > 0)
      .sort((a, b) => {
        if (b.score !== a.score) return b.score - a.score;
        return compareByEarliestTimeThenCount(a, b);
      });
    overallPointsLeaderExclTop2TeamId = candidates[0]?.team.id ?? null;
  }

  return {
    standings,
    chartSeries,
    teamMvps,
    teamScorecards,
    activityFeed,
    overallPointsLeaderExclTop2TeamId,
  };
}

/**
 * Projects a ScoreboardSnapshot into a 1-read spoiler-free StandingsSummaryDoc.
 * Never includes `tileStates`, player identities, or submission evidence.
 */
export function buildStandingsSummary(params: {
  eventId: string;
  snapshot: ScoreboardSnapshot;
  scoringMode?: ScoringMode;
  updatedAt?: number;
}): StandingsSummaryDoc {
  const entries: StandingsSummaryEntry[] = params.snapshot.standings.map(
    (standing, index) => ({
      teamId: standing.team.id,
      rank: index + 1,
      score: standing.score,
      completedCount: standing.completedCount,
      furthestBoardId: standing.furthestBoardId,
      furthestBoardOrder: standing.furthestBoardOrder,
      furthestBoardScore: standing.furthestBoardScore,
      furthestBoardTileCount: standing.furthestBoardTileCount,
      finishedAt: standing.finishedAt,
      lastCompletionTime: standing.lastCompletionTime,
      boardScores: { ...standing.boardScores },
      boardTileCounts: { ...standing.boardTileCounts },
      bonusTileScore: standing.bonusTileScore,
      adjustmentScore: standing.adjustmentScore,
      rankedByMetric: standing.rankedByMetric,
      rankedByLabel: standing.rankedByLabel,
      progressionTierIndex: standing.progressionTierIndex,
      progressionTierLabel: standing.progressionTierLabel,
      progressionReachedAt: standing.progressionReachedAt,
      progressionTierTileCount: standing.progressionTierTileCount,
      hardTilesCompleted: standing.hardTilesCompleted,
    })
  );

  return {
    eventId: params.eventId,
    scoringMode: params.scoringMode ?? 'total_points',
    entries,
    updatedAt: params.updatedAt ?? Date.now(),
  };
}
