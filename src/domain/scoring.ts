import type {
  Submission,
  TeamDefinition,
  TeamProgress,
  TileDefinition,
  TileProgressState,
  TileProgressStatus,
} from '../types';
import { resolveTeamColors } from './teamColors';

export interface ScoringRules {
  scoreOnVerifiedOnly: boolean;
}

export interface TeamStanding {
  team: TeamDefinition;
  progress: TeamProgress;
  score: number;
  completedCount: number;
  completionPercentage: number;
  lastCompletionTime: number;
  hardTilesCompleted: number;
}

export interface ScoreChartPoint {
  timestamp: number;
  activeTeamId: string;
  scores: Record<string, number>;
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
  pointsMvp: MvpLeader;
  tilesMvp: MvpLeader;
}

export interface ScoreActivityItem {
  teamId: string;
  teamName: string;
  teamColor: string;
  teamSecondaryColor: string;
  teamIconUrl: string | null;
  tileId: string;
  tileName: string;
  status: TileProgressStatus;
  timestamp: number;
  players: string[];
  playerIds: string[];
  evidenceUrl: string | null;
}

export interface ScoreboardSnapshot {
  standings: TeamStanding[];
  chartSeries: ScoreChartPoint[];
  teamMvps: TeamMvpSummary[];
  activityFeed: ScoreActivityItem[];
}

export interface BuildTeamProgressParams {
  teamId: string;
  submissions: Submission[];
  tiles: Record<string, TileDefinition>;
  rules: ScoringRules;
  updatedAt?: number;
}

export interface BuildScoreboardParams {
  teams: Record<string, TeamDefinition>;
  teamProgress: Record<string, TeamProgress>;
  tiles: Record<string, TileDefinition>;
  rules: ScoringRules;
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

function compareStandings(a: TeamStanding, b: TeamStanding): number {
  if (b.score !== a.score) return b.score - a.score;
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
 * Builds a team's cached TeamProgress document deterministically from submissions and board tiles.
 * - Filters to active (unarchived) submissions for the specified team.
 * - Resolves duplicate submissions per tileId by latest submittedAt (>= wins).
 * - Uses scoreOnVerifiedOnly strictly as the approval gate; Completion Time always prioritizes completedAt.
 */
export function buildTeamProgress(params: BuildTeamProgressParams): TeamProgress {
  const { teamId, submissions, tiles, rules, updatedAt = Date.now() } = params;
  const { scoreOnVerifiedOnly } = rules;

  const latestByTile: Record<string, Submission> = {};
  for (const sub of submissions) {
    if (sub.teamId !== teamId || sub.isArchived) continue;
    const prev = latestByTile[sub.tileId];
    if (!prev || sub.submittedAt >= prev.submittedAt) {
      latestByTile[sub.tileId] = sub;
    }
  }

  const tileStates: Record<string, TileProgressState> = {};
  let totalScore = 0;
  let completedTileCount = 0;
  let lastSubmissionTime: number | null = null;
  let lastVerificationTime: number | null = null;
  let lastCompletionTime: number | null = null;
  let hardTilesCompleted = 0;
  const mvpPointsByUid = new Map<string, number>();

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

    const playerIds = sub.contributingPlayerIds || [];
    const players = sub.contributingPlayers || [];

    const state: TileProgressState = {
      status: sub.status,
      timestamp: sub.submittedAt,
      completedAt,
      verifiedAt,
      verifiedBy: sub.status === 'verified' ? sub.reviewedBy?.displayName || 'Mod' : null,
      playerIds,
      players,
      pointsAwarded: scored ? points : 0,
      evidence: sub.evidence || [],
      evidenceUrl: sub.evidenceUrl || sub.evidence?.[0]?.url || null,
      submissionId: sub.id,
      adminFeedback: sub.adminFeedback || null,
    };
    tileStates[tileId] = state;

    if (lastSubmissionTime === null || sub.submittedAt > lastSubmissionTime) {
      lastSubmissionTime = sub.submittedAt;
    }
    if (verifiedAt !== null && (lastVerificationTime === null || verifiedAt > lastVerificationTime)) {
      lastVerificationTime = verifiedAt;
    }

    if (scored) {
      totalScore += points;
      completedTileCount += 1;
      const compTs = resolveCompletionTime(state);
      if (compTs > 0 && (lastCompletionTime === null || compTs > lastCompletionTime)) {
        lastCompletionTime = compTs;
      }
      if (isHardTier(tile?.tier)) {
        hardTilesCompleted += 1;
      }

      const uniqueContributors = dedupePlayerIds(playerIds, players);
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
  }

  let mvpPlayerId: string | null = null;
  let topMvpPoints = 0;
  for (const [uid, pts] of mvpPointsByUid.entries()) {
    if (pts > topMvpPoints) {
      topMvpPoints = pts;
      mvpPlayerId = uid;
    }
  }

  return {
    teamId,
    tileStates,
    totalScore,
    completedTileCount,
    lastSubmissionTime,
    lastVerificationTime,
    lastCompletionTime,
    tieBreakers: {
      totalCompletionTimeMs: 0,
      hardTilesCompleted,
      mvpPlayerId,
      firstToFinalTileTime: null,
    },
    updatedAt,
  };
}

/**
 * Derives standings, stepped chart series, per-team MVP Credit (keyed strictly by uid),
 * and recent scored activity feed from cached TeamProgress documents and live tile definitions.
 */
export function buildScoreboard(params: BuildScoreboardParams): ScoreboardSnapshot {
  const {
    teams,
    teamProgress,
    tiles,
    rules,
    filterTeamId = null,
    activityLimit = 25,
  } = params;
  const { scoreOnVerifiedOnly } = rules;
  const totalTilesCount = Math.max(1, Object.keys(tiles).length);
  const effectiveFilter = filterTeamId && filterTeamId !== 'all' ? filterTeamId : null;

  const standings: TeamStanding[] = Object.values(teams)
    .map((team) => {
      const progress = teamProgress[team.id] || createEmptyProgress(team.id, 0);
      let score = 0;
      let completedCount = 0;
      let lastCompletionTime = 0;
      let hardTilesCompleted = 0;

      for (const [tileId, state] of Object.entries(progress.tileStates || {})) {
        if (!isTileScored(state.status, scoreOnVerifiedOnly)) continue;
        const tile = tiles[tileId];
        const pts = tile?.points ?? state.pointsAwarded ?? 1;
        score += pts;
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

      return {
        team,
        progress,
        score,
        completedCount,
        completionPercentage: Math.round((completedCount / totalTilesCount) * 100),
        lastCompletionTime,
        hardTilesCompleted,
      };
    })
    .sort(compareStandings);

  const chartEvents: Array<{ teamId: string; points: number; timestamp: number }> = [];
  const activityItems: ScoreActivityItem[] = [];
  const teamMvps: TeamMvpSummary[] = [];

  for (const standing of standings) {
    const { team, progress } = standing;
    const teamColors = resolveTeamColors(team);
    const includeInFiltered = !effectiveFilter || team.id === effectiveFilter;

    const rosterByUid = new Map<string, string>();
    for (const member of team.roster || []) {
      if (member.uid && member.displayName) {
        rosterByUid.set(member.uid, member.displayName);
      }
    }

    const mvpStats = new Map<string, { name: string; points: number; tiles: number }>();

    for (const [tileId, state] of Object.entries(progress.tileStates || {})) {
      if (!isTileScored(state.status, scoreOnVerifiedOnly)) continue;
      const tile = tiles[tileId];
      const pts = tile?.points ?? state.pointsAwarded ?? 0;
      const compTs = resolveCompletionTime(state);

      if (pts > 0 && compTs > 0) {
        chartEvents.push({ teamId: team.id, points: pts, timestamp: compTs });
      }

      if (includeInFiltered) {
        activityItems.push({
          teamId: team.id,
          teamName: team.name,
          teamColor: teamColors.primary,
          teamSecondaryColor: teamColors.secondary,
          teamIconUrl: team.iconUrl ?? null,
          tileId,
          tileName: tile?.name || tileId,
          status: state.status,
          timestamp: compTs,
          players: state.players || [],
          playerIds: state.playerIds || [],
          evidenceUrl: state.evidenceUrl || state.evidence?.[0]?.url || null,
        });

        const uniqueContributors = dedupePlayerIds(state.playerIds || [], state.players || []);
        if (uniqueContributors.length > 0) {
          const splitPts = pts / uniqueContributors.length;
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
    runningScores[ev.teamId] = (runningScores[ev.teamId] || 0) + ev.points;
    return {
      timestamp: ev.timestamp,
      activeTeamId: ev.teamId,
      scores: { ...runningScores },
    };
  });

  const activityFeed = activityItems
    .sort((a, b) => b.timestamp - a.timestamp)
    .slice(0, activityLimit);

  return {
    standings,
    chartSeries,
    teamMvps,
    activityFeed,
  };
}
