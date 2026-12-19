import type { TeamDefinition, TeamProgress, TileDefinition } from '../types';

export interface RankedTeamEntry {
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

export interface TeamMvpSummary {
  teamId: string;
  teamName: string;
  teamColor: string;
  pointsMvp: { name: string; value: number };
  tilesMvp: { name: string; value: number };
}

export function calculateScoreboardData(
  teams: Record<string, TeamDefinition>,
  teamProgress: Record<string, TeamProgress>,
  tiles: Record<string, TileDefinition>,
  scoreOnVerifiedOnly: boolean = true
): RankedTeamEntry[] {
  const totalTilesCount = Math.max(1, Object.keys(tiles).length);

  const list = Object.values(teams).map((team) => {
    const progress: TeamProgress = teamProgress[team.id] || {
      teamId: team.id,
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
      updatedAt: 0,
    };

    let score = 0;
    let completedCount = 0;
    let lastCompletionTime = 0;
    let hardTilesCompleted = 0;

    Object.entries(progress.tileStates || {}).forEach(([tileId, st]) => {
      const isScored = scoreOnVerifiedOnly
        ? st.status === 'verified'
        : st.status === 'verified' || st.status === 'submitted';

      if (isScored) {
        const tile = tiles[tileId];
        const pts = tile?.points ?? st.pointsAwarded ?? 1;
        score += pts;
        completedCount += 1;

        const compTs =
          (scoreOnVerifiedOnly ? st.verifiedAt : st.completedAt) ||
          st.verifiedAt ||
          st.completedAt ||
          st.timestamp ||
          0;
        if (compTs > lastCompletionTime) {
          lastCompletionTime = compTs;
        }
        if (tile?.tier === 'hard' || tile?.tier === 'elite' || tile?.tier === 'master') {
          hardTilesCompleted += 1;
        }
      }
    });

    if (lastCompletionTime === 0) {
      lastCompletionTime = progress.lastCompletionTime || progress.lastVerificationTime || 0;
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
  });

  return list.sort((a, b) => {
    // 1. Highest Score
    if (b.score !== a.score) return b.score - a.score;
    // 2. Earliest Completion Time (0 loses to any recorded timestamp)
    if (a.lastCompletionTime === 0 && b.lastCompletionTime === 0) {
      return b.completedCount - a.completedCount;
    }
    if (a.lastCompletionTime === 0) return 1;
    if (b.lastCompletionTime === 0) return -1;
    if (a.lastCompletionTime !== b.lastCompletionTime) {
      return a.lastCompletionTime - b.lastCompletionTime;
    }
    // 3. Most Completed Tiles
    return b.completedCount - a.completedCount;
  });
}

export function buildScoreChartSeries(
  teams: Record<string, TeamDefinition>,
  teamProgress: Record<string, TeamProgress>,
  tiles: Record<string, TileDefinition>,
  scoreOnVerifiedOnly: boolean = true
): ScoreChartPoint[] {
  const events: Array<{ teamId: string; points: number; timestamp: number }> = [];

  Object.values(teams).forEach((team) => {
    const prog = teamProgress[team.id];
    if (!prog) return;
    Object.entries(prog.tileStates || {}).forEach(([tileId, st]) => {
      const isScored = scoreOnVerifiedOnly
        ? st.status === 'verified'
        : st.status === 'verified' || st.status === 'submitted';
      if (!isScored) return;
      const pts = tiles[tileId]?.points ?? st.pointsAwarded ?? 0;
      if (pts <= 0) return;
      const ts = st.completedAt || st.verifiedAt || st.timestamp;
      if (ts) {
        events.push({ teamId: team.id, points: pts, timestamp: ts });
      }
    });
  });

  events.sort((a, b) => a.timestamp - b.timestamp);

  const running: Record<string, number> = {};
  Object.keys(teams).forEach((tid) => {
    running[tid] = 0;
  });

  return events.map((ev) => {
    running[ev.teamId] = (running[ev.teamId] || 0) + ev.points;
    return {
      timestamp: ev.timestamp,
      activeTeamId: ev.teamId,
      scores: { ...running },
    };
  });
}

export function calculateTeamMvps(
  rankedTeams: RankedTeamEntry[],
  teamProgress: Record<string, TeamProgress>,
  tiles: Record<string, TileDefinition>,
  scoreOnVerifiedOnly: boolean = true
): TeamMvpSummary[] {
  const summaries: TeamMvpSummary[] = [];

  rankedTeams.forEach(({ team }) => {
    const prog = teamProgress[team.id];
    if (!prog) return;
    const stats: Record<string, { points: number; tiles: number }> = {};

    Object.entries(prog.tileStates || {}).forEach(([tileId, st]) => {
      const isScored = scoreOnVerifiedOnly
        ? st.status === 'verified'
        : st.status === 'verified' || st.status === 'submitted';
      if (!isScored) return;

      const players = (st.players || []).map((p) => p.trim()).filter(Boolean);
      if (players.length === 0) return;

      const tilePts = tiles[tileId]?.points ?? st.pointsAwarded ?? 0;
      const splitPts = tilePts / players.length;

      players.forEach((name) => {
        if (!stats[name]) stats[name] = { points: 0, tiles: 0 };
        stats[name].points += splitPts;
        stats[name].tiles += 1;
      });
    });

    if (Object.keys(stats).length === 0) return;

    let pointsMvp = { name: 'N/A', value: 0 };
    let tilesMvp = { name: 'N/A', value: 0 };

    Object.entries(stats).forEach(([name, val]) => {
      if (val.points > pointsMvp.value) pointsMvp = { name, value: val.points };
      if (val.tiles > tilesMvp.value) tilesMvp = { name, value: val.tiles };
    });

    summaries.push({
      teamId: team.id,
      teamName: team.name,
      teamColor: team.color,
      pointsMvp,
      tilesMvp,
    });
  });

  return summaries;
}
