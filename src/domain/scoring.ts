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
  buildBaseTileStatesFromSubmissions,
  evaluateTeamStanding,
  isTileStatusScored,
  rankStandingsWithConfig,
  resolveEffectiveRankingConfig,
  resolveEventBoards,
  resolveTileCompletionTime,
  resolveUseTilePoints,
  selectLatestSubmissionsByTile,
  toSpoilerSafeStandingsEntry,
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
  teamScorecards: Record<string, TeamScorecard>;
  activityFeed: ScoreActivityItem[];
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

  const latestByTile = selectLatestSubmissionsByTile(submissions, teamId);
  const {
    tileStates: baseTileStates,
    lastSubmissionTime,
    lastVerificationTime,
  } = buildBaseTileStatesFromSubmissions({
    latestByTile,
    tiles,
    scoreOnVerifiedOnly,
    includeDisplayFields: true,
  });

  const teamAdjustments = adjustments.filter((adj) => adj.teamId === teamId && !adj.isRevoked);
  const evaluated = evaluateTeamStanding({
    teamId,
    boards: rules.boards,
    tiles,
    baseTileStates: baseTileStates as Record<string, TileProgressState>,
    adjustments: teamAdjustments,
    scoreOnVerifiedOnly,
    boardUnlockOnVerifiedOnly: rules.boardUnlockOnVerifiedOnly,
    raceFinishConditions: rules.raceFinishConditions,
    accessOverride,
  });
  const { progression } = evaluated;

  const mvpPointsByUid = new Map<string, number>();
  for (const [tileId, state] of Object.entries(progression.tileStates)) {
    if (!isTileStatusScored(state.status, scoreOnVerifiedOnly)) continue;
    const tile = tiles[tileId];
    const points = tile?.points ?? state.pointsAwarded ?? 1;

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
    totalScore: evaluated.score,
    completedTileCount: evaluated.completedCount,
    lastSubmissionTime,
    lastVerificationTime,
    lastCompletionTime: evaluated.lastCompletionTime > 0 ? evaluated.lastCompletionTime : null,
    tieBreakers: {
      totalCompletionTimeMs: 0,
      hardTilesCompleted: evaluated.hardTilesCompleted,
      mvpPlayerId,
      firstToFinalTileTime: evaluated.finishedAt,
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

  const rawStandings = Object.values(teams).map((team) => {
    const progress = teamProgress[team.id] || createEmptyProgress(team.id, 0);
    const teamAdjustments = adjustments.filter(
      (adj) => adj.teamId === team.id && !adj.isRevoked
    );

    const evaluated = evaluateTeamStanding({
      teamId: team.id,
      boards,
      tiles,
      baseTileStates: progress.tileStates || {},
      adjustments: teamAdjustments,
      scoreOnVerifiedOnly,
      boardUnlockOnVerifiedOnly: rules.boardUnlockOnVerifiedOnly,
      raceFinishConditions: rules.raceFinishConditions,
      progressionTiers: effectiveRanking.progressionTiers,
      fallbackLastCompletionTime: progress.lastCompletionTime,
      fallbackFurthestBoardId: progress.furthestBoardId ?? defaultBoardId,
    });

    return {
      team,
      progress: {
        ...progress,
        tileStates: evaluated.progression.tileStates,
      },
      score: evaluated.score,
      completedCount: evaluated.completedCount,
      completionPercentage: Math.round((evaluated.completedCount / totalTilesCount) * 100),
      lastCompletionTime: evaluated.lastCompletionTime,
      hardTilesCompleted: evaluated.hardTilesCompleted,
      furthestBoardId: evaluated.furthestBoardId,
      furthestBoardOrder: evaluated.furthestBoardOrder,
      furthestBoardScore: evaluated.furthestBoardScore,
      furthestBoardTileCount: evaluated.furthestBoardTileCount,
      finishedAt: evaluated.finishedAt,
      boardScores: evaluated.boardScores,
      boardTileCounts: evaluated.boardTileCounts,
      bonusTileScore: evaluated.bonusTileScore,
      adjustmentScore: evaluated.adjustmentScore,
      progressionTierIndex: evaluated.progressionTierIndex,
      progressionTierLabel: evaluated.progressionTierLabel,
      progressionReachedAt: evaluated.progressionReachedAt,
      progressionReachedTileId: evaluated.progressionReachedTileId,
      progressionTierTileCount: evaluated.progressionTierTileCount,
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

    const scorecardStats = new Map<string, { name: string; points: number; tiles: number }>();

    for (const [tileId, state] of Object.entries(progress.tileStates || {})) {
      if (!isTileStatusScored(state.status, scoreOnVerifiedOnly)) continue;
      const tile = tiles[tileId];
      const pts = tile?.points ?? state.pointsAwarded ?? 0;
      const chartDelta = useTilePoints ? pts : 1;
      const compTs = resolveTileCompletionTime(state);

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

  return {
    standings,
    chartSeries,
    teamScorecards,
    activityFeed,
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
    (standing, index) =>
      toSpoilerSafeStandingsEntry(
        { ...standing, teamId: standing.team.id },
        {
          rank: index + 1,
          rankedByMetric: standing.rankedByMetric,
          rankedByLabel: standing.rankedByLabel,
        }
      ) as StandingsSummaryEntry
  );

  return {
    eventId: params.eventId,
    scoringMode: params.scoringMode ?? 'total_points',
    entries,
    updatedAt: params.updatedAt ?? Date.now(),
  };
}
