import { describe, it, expect } from 'vitest';
import { buildTeamProgress, buildScoreboard } from '../src/domain/scoring';
import type { Submission, TeamDefinition, TeamProgress, TileDefinition } from '../src/types';

function makeTile(overrides: Partial<TileDefinition> & { id: string }): TileDefinition {
  return {
    docId: overrides.id,
    name: overrides.id,
    description: '',
    points: 5,
    shape: 'hexagon',
    polygonPoints: [],
    bounds: { x: 0, y: 0, width: 100, height: 100 },
    rotation: 0,
    prerequisites: [],
    overrides: null,
    iconUrl: null,
    wikiUrl: null,
    tier: 'medium',
    category: 'pvm',
    isCensored: false,
    customStyles: null,
    ...overrides,
  };
}

function makeTeam(overrides: Partial<TeamDefinition> & { id: string }): TeamDefinition {
  return {
    name: overrides.id,
    color: '#ef4444',
    captainId: null,
    members: [],
    roster: [],
    createdAt: 1,
    updatedAt: 1,
    ...overrides,
  };
}

function makeSubmission(
  overrides: Partial<Submission> & { id: string; teamId: string; tileId: string }
): Submission {
  return {
    eventId: 'ev_test',
    tileName: overrides.tileId,
    teamName: overrides.teamId,
    submittedBy: { discordId: '100000000000000001', displayName: 'Submitter' },
    contributingPlayerIds: [],
    contributingPlayers: [],
    evidence: [],
    evidenceUrl: null,
    notes: null,
    status: 'submitted',
    adminFeedback: null,
    reviewedBy: null,
    reviewedAt: null,
    submittedAt: 1000,
    completedAt: 1000,
    isArchived: false,
    history: [],
    ...overrides,
  };
}

describe('Scoring & Progress Engine', () => {
  it('always uses completedAt (never verifiedAt) for tie-breakers, chart series, and activity feed', () => {
    const tiles: Record<string, TileDefinition> = {
      T1: makeTile({ id: 'T1', name: 'Bandos Hilt', points: 10, tier: 'hard' }),
    };
    const teams: Record<string, TeamDefinition> = {
      team_a: makeTeam({ id: 'team_a', name: 'Team A', color: '#ef4444' }),
      team_b: makeTeam({ id: 'team_b', name: 'Team B', color: '#3b82f6' }),
    };

    // Team A finishes earlier (10:00) but is verified later (10:30).
    // Team B finishes later (10:05) but is verified earlier (10:10).
    const progressA = buildTeamProgress({
      teamId: 'team_a',
      submissions: [
        makeSubmission({
          id: 'sub_a',
          teamId: 'team_a',
          tileId: 'T1',
          status: 'verified',
          submittedAt: 1000,
          completedAt: 1000,
          reviewedAt: 3000,
        }),
      ],
      tiles,
      rules: { scoreOnVerifiedOnly: true },
      updatedAt: 5000,
    });

    const progressB = buildTeamProgress({
      teamId: 'team_b',
      submissions: [
        makeSubmission({
          id: 'sub_b',
          teamId: 'team_b',
          tileId: 'T1',
          status: 'verified',
          submittedAt: 1500,
          completedAt: 1500,
          reviewedAt: 2000,
        }),
      ],
      tiles,
      rules: { scoreOnVerifiedOnly: true },
      updatedAt: 5000,
    });

    expect(progressA.lastCompletionTime).toBe(1000);
    expect(progressB.lastCompletionTime).toBe(1500);
    expect(progressA.tieBreakers.hardTilesCompleted).toBe(1);

    const snapshot = buildScoreboard({
      teams,
      teamProgress: { team_a: progressA, team_b: progressB },
      tiles,
      rules: { scoreOnVerifiedOnly: true },
    });

    expect(snapshot.standings[0].team.id).toBe('team_a');
    expect(snapshot.standings[1].team.id).toBe('team_b');
    expect(snapshot.standings[0].lastCompletionTime).toBe(1000);

    // Chart is ordered ascending by completedAt; activity feed descending
    expect(snapshot.chartSeries.map((p) => p.activeTeamId)).toEqual(['team_a', 'team_b']);
    expect(snapshot.chartSeries.map((p) => p.timestamp)).toEqual([1000, 1500]);
    expect(snapshot.activityFeed.map((i) => i.teamId)).toEqual(['team_b', 'team_a']);
    expect(snapshot.activityFeed.map((i) => i.timestamp)).toEqual([1500, 1000]);
  });

  it('uses scoreOnVerifiedOnly strictly as the approval gate while preserving completedAt', () => {
    const tiles: Record<string, TileDefinition> = {
      T1: makeTile({ id: 'T1', points: 6 }),
      T2: makeTile({ id: 'T2', points: 4 }),
    };
    const teams: Record<string, TeamDefinition> = {
      team_a: makeTeam({ id: 'team_a', name: 'Team A' }),
    };
    const submissions: Submission[] = [
      makeSubmission({
        id: 's1',
        teamId: 'team_a',
        tileId: 'T1',
        status: 'submitted',
        submittedAt: 2000,
        completedAt: 2000,
        contributingPlayerIds: ['discord_1'],
        contributingPlayers: ['Alice'],
      }),
      makeSubmission({
        id: 's2',
        teamId: 'team_a',
        tileId: 'T2',
        status: 'verified',
        submittedAt: 1000,
        completedAt: 1000,
        reviewedAt: 5000,
        contributingPlayerIds: ['discord_1'],
        contributingPlayers: ['Alice'],
      }),
    ];

    const gatedProgress = buildTeamProgress({
      teamId: 'team_a',
      submissions,
      tiles,
      rules: { scoreOnVerifiedOnly: true },
    });
    expect(gatedProgress.totalScore).toBe(4);
    expect(gatedProgress.completedTileCount).toBe(1);
    expect(gatedProgress.lastCompletionTime).toBe(1000);

    const gatedBoard = buildScoreboard({
      teams,
      teamProgress: { team_a: gatedProgress },
      tiles,
      rules: { scoreOnVerifiedOnly: true },
    });
    expect(gatedBoard.standings[0].score).toBe(4);
    expect(gatedBoard.chartSeries).toHaveLength(1);
    expect(gatedBoard.activityFeed).toHaveLength(1);
    expect(gatedBoard.teamMvps[0].pointsMvp.value).toBe(4);

    const openProgress = buildTeamProgress({
      teamId: 'team_a',
      submissions,
      tiles,
      rules: { scoreOnVerifiedOnly: false },
    });
    expect(openProgress.totalScore).toBe(10);
    expect(openProgress.completedTileCount).toBe(2);
    expect(openProgress.lastCompletionTime).toBe(2000);

    const openBoard = buildScoreboard({
      teams,
      teamProgress: { team_a: openProgress },
      tiles,
      rules: { scoreOnVerifiedOnly: false },
    });
    expect(openBoard.standings[0].score).toBe(10);
    expect(openBoard.chartSeries).toHaveLength(2);
    expect(openBoard.activityFeed).toHaveLength(2);
    expect(openBoard.teamMvps[0].pointsMvp.value).toBe(10);
  });

  it('resolves duplicate unarchived submissions by latest submittedAt and ignores archived ones', () => {
    const tiles: Record<string, TileDefinition> = {
      T1: makeTile({ id: 'T1', points: 8 }),
    };

    const progress = buildTeamProgress({
      teamId: 'team_a',
      submissions: [
        // Newer comes first in the array — must still win over older entry appearing later
        makeSubmission({
          id: 'newer',
          teamId: 'team_a',
          tileId: 'T1',
          status: 'verified',
          submittedAt: 3000,
          completedAt: 2500,
          reviewedAt: 4000,
        }),
        makeSubmission({
          id: 'older',
          teamId: 'team_a',
          tileId: 'T1',
          status: 'needs_action',
          submittedAt: 1000,
          completedAt: null,
        }),
        makeSubmission({
          id: 'archived_newest',
          teamId: 'team_a',
          tileId: 'T1',
          status: 'partially_complete',
          submittedAt: 9999,
          completedAt: null,
          isArchived: true,
        }),
      ],
      tiles,
      rules: { scoreOnVerifiedOnly: true },
    });

    expect(progress.tileStates.T1.submissionId).toBe('newer');
    expect(progress.tileStates.T1.status).toBe('verified');
    expect(progress.totalScore).toBe(8);
    expect(progress.lastCompletionTime).toBe(2500);
  });

  it('prefers live tile points over cached pointsAwarded and falls back if tile is missing', () => {
    const teams: Record<string, TeamDefinition> = {
      team_a: makeTeam({
        id: 'team_a',
        name: 'Team A',
        roster: [
          {
            uid: 'discord_1',
            discordId: '1',
            displayName: 'Alice',
            avatarUrl: null,
            isCaptain: false,
            isLegacyAccount: false,
            hasLoggedIn: true,
          },
        ],
      }),
    };

    const cachedProgress: TeamProgress = {
      teamId: 'team_a',
      totalScore: 5,
      completedTileCount: 2,
      lastSubmissionTime: 2000,
      lastVerificationTime: 3000,
      lastCompletionTime: 2000,
      tieBreakers: {
        totalCompletionTimeMs: 0,
        hardTilesCompleted: 0,
        mvpPlayerId: 'discord_1',
        firstToFinalTileTime: null,
      },
      updatedAt: 3000,
      tileStates: {
        T1: {
          status: 'verified',
          timestamp: 1000,
          completedAt: 1000,
          verifiedAt: 3000,
          verifiedBy: 'Mod',
          playerIds: ['discord_1'],
          players: ['Alice'],
          pointsAwarded: 2,
          evidence: [],
          evidenceUrl: null,
          submissionId: 's1',
          adminFeedback: null,
        },
        T_DELETED: {
          status: 'verified',
          timestamp: 2000,
          completedAt: 2000,
          verifiedAt: 3000,
          verifiedBy: 'Mod',
          playerIds: ['discord_1'],
          players: ['Alice'],
          pointsAwarded: 3,
          evidence: [],
          evidenceUrl: null,
          submissionId: 's2',
          adminFeedback: null,
        },
      },
    };

    const liveTiles: Record<string, TileDefinition> = {
      T1: makeTile({ id: 'T1', points: 20 }),
    };

    const snapshot = buildScoreboard({
      teams,
      teamProgress: { team_a: cachedProgress },
      tiles: liveTiles,
      rules: { scoreOnVerifiedOnly: true },
    });

    // T1 uses live 20 pts; T_DELETED falls back to cached 3 pts -> 23 total
    expect(snapshot.standings[0].score).toBe(23);
    expect(snapshot.chartSeries[0].scores.team_a).toBe(20);
    expect(snapshot.chartSeries[1].scores.team_a).toBe(23);
    expect(snapshot.teamMvps[0].pointsMvp.value).toBe(23);
  });

  it('keys MVP Credit strictly by uid across renames, legacy accounts, duplicates, and departures', () => {
    const tiles: Record<string, TileDefinition> = {
      T1: makeTile({ id: 'T1', points: 10 }),
      T2: makeTile({ id: 'T2', points: 6 }),
      T3: makeTile({ id: 'T3', points: 100 }),
    };
    const teams: Record<string, TeamDefinition> = {
      team_a: makeTeam({
        id: 'team_a',
        name: 'Team A',
        roster: [
          {
            uid: 'discord_1',
            discordId: '1',
            displayName: 'AliceNewRSN',
            avatarUrl: null,
            isCaptain: true,
            isLegacyAccount: false,
            hasLoggedIn: true,
          },
          {
            uid: 'legacy_old_bob',
            discordId: 'legacy_old_bob',
            displayName: 'OldBob',
            avatarUrl: null,
            isCaptain: false,
            isLegacyAccount: true,
            hasLoggedIn: false,
          },
        ],
      }),
    };

    const progress = buildTeamProgress({
      teamId: 'team_a',
      submissions: [
        // Duplicate uid discord_1 must not double-credit; split evenly across discord_1 and legacy_old_bob -> 5 pts each
        makeSubmission({
          id: 's1',
          teamId: 'team_a',
          tileId: 'T1',
          status: 'verified',
          submittedAt: 1000,
          completedAt: 1000,
          contributingPlayerIds: ['discord_1', 'discord_1', 'legacy_old_bob'],
          contributingPlayers: ['AliceOldRSN', 'AliceOldRSN', 'OldBob'],
        }),
        // discord_1 renamed on roster -> merges under discord_1 with latest roster display name
        // departed_player left roster -> falls back to snapshot name "DepartedHero"
        makeSubmission({
          id: 's2',
          teamId: 'team_a',
          tileId: 'T2',
          status: 'verified',
          submittedAt: 2000,
          completedAt: 2000,
          contributingPlayerIds: ['discord_1', 'discord_departed'],
          contributingPlayers: ['AliceMidRSN', 'DepartedHero'],
        }),
        // Empty playerIds -> contributes zero MVP credit even if display names are present
        makeSubmission({
          id: 's3',
          teamId: 'team_a',
          tileId: 'T3',
          status: 'verified',
          submittedAt: 3000,
          completedAt: 3000,
          contributingPlayerIds: [],
          contributingPlayers: ['UnlinkedName'],
        }),
      ],
      tiles,
      rules: { scoreOnVerifiedOnly: true },
    });

    // discord_1 = 5 + 3 = 8 pts (2 tiles); legacy_old_bob = 5 pts; discord_departed = 3 pts
    expect(progress.tieBreakers.mvpPlayerId).toBe('discord_1');

    const snapshot = buildScoreboard({
      teams,
      teamProgress: { team_a: progress },
      tiles,
      rules: { scoreOnVerifiedOnly: true },
    });

    expect(snapshot.teamMvps[0].pointsMvp).toEqual({
      uid: 'discord_1',
      name: 'AliceNewRSN',
      value: 8,
    });
    expect(snapshot.teamMvps[0].tilesMvp).toEqual({
      uid: 'discord_1',
      name: 'AliceNewRSN',
      value: 2,
    });
  });

  it('filters teamMvps and activityFeed by filterTeamId while preserving standings and chartSeries', () => {
    const tiles: Record<string, TileDefinition> = {
      T1: makeTile({ id: 'T1', points: 5 }),
      T2: makeTile({ id: 'T2', points: 5 }),
    };
    const teams: Record<string, TeamDefinition> = {
      team_a: makeTeam({ id: 'team_a', name: 'Team A' }),
      team_b: makeTeam({ id: 'team_b', name: 'Team B' }),
    };
    const progressA = buildTeamProgress({
      teamId: 'team_a',
      submissions: [
        makeSubmission({
          id: 'a1',
          teamId: 'team_a',
          tileId: 'T1',
          status: 'verified',
          submittedAt: 1000,
          completedAt: 1000,
          contributingPlayerIds: ['discord_1'],
          contributingPlayers: ['Alice'],
        }),
        makeSubmission({
          id: 'a2',
          teamId: 'team_a',
          tileId: 'T2',
          status: 'verified',
          submittedAt: 2000,
          completedAt: 2000,
          contributingPlayerIds: ['discord_1'],
          contributingPlayers: ['Alice'],
        }),
      ],
      tiles,
      rules: { scoreOnVerifiedOnly: true },
    });
    const progressB = buildTeamProgress({
      teamId: 'team_b',
      submissions: [
        makeSubmission({
          id: 'b1',
          teamId: 'team_b',
          tileId: 'T1',
          status: 'verified',
          submittedAt: 1500,
          completedAt: 1500,
          contributingPlayerIds: ['discord_2'],
          contributingPlayers: ['Bob'],
        }),
      ],
      tiles,
      rules: { scoreOnVerifiedOnly: true },
    });

    const snapshot = buildScoreboard({
      teams,
      teamProgress: { team_a: progressA, team_b: progressB },
      tiles,
      rules: { scoreOnVerifiedOnly: true },
      filterTeamId: 'team_a',
      activityLimit: 1,
    });

    expect(snapshot.standings).toHaveLength(2);
    expect(snapshot.chartSeries).toHaveLength(3);
    expect(snapshot.teamMvps).toHaveLength(1);
    expect(snapshot.teamMvps[0].teamId).toBe('team_a');
    expect(snapshot.activityFeed).toHaveLength(1);
    expect(snapshot.activityFeed[0].tileId).toBe('T2');
  });
});
