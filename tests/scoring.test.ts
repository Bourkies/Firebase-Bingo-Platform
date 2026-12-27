import { describe, it, expect } from 'vitest';
import {
  buildTeamProgress,
  buildScoreboard,
  buildStandingsSummary,
} from '../src/domain/scoring';
import type {
  BoardIndexEntry,
  ScoreAdjustment,
  Submission,
  TeamDefinition,
  TeamProgress,
  TileDefinition,
} from '../src/types';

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
    expect(snapshot.chartSeries[0]).toMatchObject({
      kind: 'tile',
      tileId: 'T1',
      tileName: 'Bandos Hilt',
      delta: 10,
      isBonusTile: false,
      players: [],
      reason: null,
    });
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
    expect(gatedBoard.chartSeries[0].players).toEqual(['Alice']);
    expect(gatedBoard.activityFeed).toHaveLength(1);
    expect(gatedBoard.teamScorecards.team_a.pointsMvpLeaders[0].value).toBe(4);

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
    expect(openBoard.teamScorecards.team_a.pointsMvpLeaders[0].value).toBe(10);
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
    expect(snapshot.teamScorecards.team_a.pointsMvpLeaders[0].value).toBe(23);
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
      tiles: {
        ...tiles,
        T1: makeTile({
          id: 'T1',
          points: 10,
          iconStamp: {
            frame: 'darkcircle',
            shadow: true,
            layers: [{ url: 'https://example.com/vorkath.png', x: 50, y: 50, scale: 0.8, rotation: 0 }],
          },
        }),
      },
      rules: { scoreOnVerifiedOnly: true },
    });

    const t1Activity = snapshot.activityFeed.find((a) => a.tileId === 'T1');
    expect(t1Activity?.tilePoints).toBe(10);
    expect(t1Activity?.tileIconStamp?.frame).toBe('darkcircle');
    expect(t1Activity?.playerDetails.map((p) => p.name)).toEqual(['AliceNewRSN', 'OldBob']);
    const t1Point = snapshot.chartSeries.find((p) => p.tileId === 'T1');
    expect(t1Point?.tileIconStamp?.frame).toBe('darkcircle');

    expect(snapshot.teamScorecards.team_a.pointsMvpLeaders[0]).toEqual({
      uid: 'discord_1',
      name: 'AliceNewRSN',
      value: 8,
    });
    expect(snapshot.teamScorecards.team_a.tilesMvpLeaders[0]).toEqual({
      uid: 'discord_1',
      name: 'AliceNewRSN',
      value: 2,
    });
  });

  it('filters activityFeed by filterTeamId while preserving standings, chartSeries, and teamScorecards', () => {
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
    expect(Object.keys(snapshot.teamScorecards)).toEqual(['team_a', 'team_b']);
    expect(snapshot.activityFeed).toHaveLength(1);
    expect(snapshot.activityFeed[0].tileId).toBe('T2');
  });

  describe('ADR-0010 Bonuses, Adjustments, Ranking Modes & Standings Summary', () => {
    const makeAdj = (
      overrides: Partial<ScoreAdjustment> & { id: string; teamId: string; delta: number }
    ): ScoreAdjustment => ({
      eventId: 'ev_krillion',
      scope: 'event',
      boardId: null,
      reason: 'Manual adjustment',
      actorUid: 'discord_1',
      actorName: 'Admin',
      createdAt: 500,
      isRevoked: false,
      revokedAt: null,
      revokedByUid: null,
      revokedByName: null,
      revokeReason: null,
      ...overrides,
    });

    it('awards auto-complete Bonus Tiles and applies board/event Score Adjustments with floor >= 0', () => {
      const boards: BoardIndexEntry[] = [
        {
          id: 'plankton',
          order: 0,
          title: 'Plankton',
          hideTitleUntilUnlocked: false,
          coverImageUrl: null,
          censoredBoardImageUrl: null,
          unlockConditions: [],
        },
        {
          id: 'too_clever',
          order: 1,
          title: 'Too Clever',
          hideTitleUntilUnlocked: false,
          coverImageUrl: null,
          censoredBoardImageUrl: null,
          unlockConditions: [
            { allOf: [{ type: 'board_points', boardIds: ['plankton'], minPoints: 10 }] },
          ],
        },
      ];

      const tiles: Record<string, TileDefinition> = {
        P1: makeTile({ id: 'P1', boardId: 'plankton', points: 4 }),
        P2: makeTile({ id: 'P2', boardId: 'plankton', points: 4 }),
        P_BONUS: makeTile({
          id: 'P_BONUS',
          boardId: 'plankton',
          points: 5,
          isBonusTile: true,
          autoCompleteOnUnlock: true,
          unlockConditions: [{ allOf: [{ type: 'all_standard_tiles', boardId: 'plankton' }] }],
        }),
      };

      const adjustments: ScoreAdjustment[] = [
        // +2 on board unlocks nothing extra by itself but boosts plankton subtotal from 13 to 15
        makeAdj({ id: 'a1', teamId: 'team_a', scope: 'board', boardId: 'plankton', delta: 2 }),
        // +3 event-only bonus boosts total only (not plankton subtotal)
        makeAdj({ id: 'a2', teamId: 'team_a', scope: 'event', delta: 3 }),
        // Revoked adjustment is ignored
        makeAdj({
          id: 'a3',
          teamId: 'team_a',
          scope: 'event',
          delta: 99,
          isRevoked: true,
        }),
        // Huge penalty on team_b clamps totalScore and boardScores at 0
        makeAdj({ id: 'b1', teamId: 'team_b', scope: 'board', boardId: 'plankton', delta: -50 }),
      ];

      const progressA = buildTeamProgress({
        teamId: 'team_a',
        submissions: [
          makeSubmission({ id: 's1', teamId: 'team_a', tileId: 'P1', status: 'verified', completedAt: 100 }),
          makeSubmission({ id: 's2', teamId: 'team_a', tileId: 'P2', status: 'verified', completedAt: 200 }),
        ],
        tiles,
        rules: { scoreOnVerifiedOnly: true, boards, boardUnlockOnVerifiedOnly: true },
        adjustments,
        updatedAt: 999,
      });

      expect(progressA.bonusTileScore).toBe(5);
      expect(progressA.adjustmentScore).toBe(5);
      expect(progressA.boardScores?.plankton).toBe(15);
      expect(progressA.totalScore).toBe(18);
      expect(progressA.unlockedBoardIds).toEqual(['plankton', 'too_clever']);

      const progressB = buildTeamProgress({
        teamId: 'team_b',
        submissions: [
          makeSubmission({ id: 's3', teamId: 'team_b', tileId: 'P1', status: 'verified', completedAt: 100 }),
        ],
        tiles,
        rules: { scoreOnVerifiedOnly: true, boards, boardUnlockOnVerifiedOnly: true },
        adjustments,
        updatedAt: 999,
      });

      expect(progressB.boardScores?.plankton).toBe(0);
      expect(progressB.totalScore).toBe(0);
      expect(progressB.adjustmentScore).toBe(-50);

      const boardSnapshot = buildScoreboard({
        teams: {
          team_a: makeTeam({ id: 'team_a', name: 'Team A' }),
          team_b: makeTeam({ id: 'team_b', name: 'Team B' }),
        },
        teamProgress: { team_a: progressA, team_b: progressB },
        tiles,
        rules: { scoreOnVerifiedOnly: true, boards, boardUnlockOnVerifiedOnly: true },
        adjustments,
      });

      const bonusPoint = boardSnapshot.chartSeries.find((p) => p.tileId === 'P_BONUS');
      expect(bonusPoint).toMatchObject({
        kind: 'tile',
        activeTeamId: 'team_a',
        isBonusTile: true,
        delta: 5,
      });

      const adjPoints = boardSnapshot.chartSeries.filter((p) => p.kind === 'adjustment');
      expect(adjPoints).toHaveLength(3);
      expect(adjPoints.map((p) => p.delta)).toContain(2);
      expect(adjPoints.map((p) => p.delta)).toContain(3);
      expect(adjPoints.map((p) => p.delta)).toContain(-50);
      expect(adjPoints.every((p) => p.reason === 'Manual adjustment')).toBe(true);
    });

    it('ranks teams by completed tile count in tile_count mode', () => {
      const tiles: Record<string, TileDefinition> = {
        T1: makeTile({ id: 'T1', points: 100 }),
        T2: makeTile({ id: 'T2', points: 1 }),
        T3: makeTile({ id: 'T3', points: 1 }),
      };
      const teams: Record<string, TeamDefinition> = {
        team_pts: makeTeam({ id: 'team_pts', name: 'High Points' }),
        team_cnt: makeTeam({ id: 'team_cnt', name: 'More Tiles' }),
      };

      const progressPts = buildTeamProgress({
        teamId: 'team_pts',
        submissions: [
          makeSubmission({ id: 'p1', teamId: 'team_pts', tileId: 'T1', status: 'verified', completedAt: 100 }),
        ],
        tiles,
        rules: { scoreOnVerifiedOnly: true, scoringMode: 'tile_count' },
      });
      const progressCnt = buildTeamProgress({
        teamId: 'team_cnt',
        submissions: [
          makeSubmission({ id: 'c1', teamId: 'team_cnt', tileId: 'T2', status: 'verified', completedAt: 200 }),
          makeSubmission({ id: 'c2', teamId: 'team_cnt', tileId: 'T3', status: 'verified', completedAt: 300 }),
        ],
        tiles,
        rules: { scoreOnVerifiedOnly: true, scoringMode: 'tile_count' },
      });

      const snapshot = buildScoreboard({
        teams,
        teamProgress: { team_pts: progressPts, team_cnt: progressCnt },
        tiles,
        rules: { scoreOnVerifiedOnly: true, scoringMode: 'tile_count' },
      });

      expect(snapshot.standings.map((s) => s.team.id)).toEqual(['team_cnt', 'team_pts']);
    });

    it('ranks board_race with finishers, furthest board, uncapped board pts, total pts, and 3rd-place points leader', () => {
      const boards: BoardIndexEntry[] = [
        {
          id: 'b1',
          order: 0,
          title: 'Plankton',
          hideTitleUntilUnlocked: false,
          coverImageUrl: null,
          censoredBoardImageUrl: null,
          unlockConditions: [],
        },
        {
          id: 'b2',
          order: 1,
          title: 'Rare',
          hideTitleUntilUnlocked: false,
          coverImageUrl: null,
          censoredBoardImageUrl: null,
          unlockConditions: [
            {
              allOf: [
                { type: 'board_points', boardIds: ['b1'], minPoints: 10 },
                { type: 'tile', tileId: 'B1_GATE' },
              ],
            },
          ],
        },
        {
          id: 'b3',
          order: 2,
          title: 'Krillion',
          hideTitleUntilUnlocked: false,
          coverImageUrl: null,
          censoredBoardImageUrl: null,
          unlockConditions: [
            { allOf: [{ type: 'board_points', boardIds: ['b2'], minPoints: 20 }] },
          ],
        },
      ];

      const tiles: Record<string, TileDefinition> = {
        B1_10: makeTile({ id: 'B1_10', boardId: 'b1', points: 10 }),
        B1_GATE: makeTile({ id: 'B1_GATE', boardId: 'b1', points: 0 }),
        B1_EXTRA: makeTile({ id: 'B1_EXTRA', boardId: 'b1', points: 50 }),
        B2_20: makeTile({ id: 'B2_20', boardId: 'b2', points: 20 }),
        B2_EXTRA: makeTile({ id: 'B2_EXTRA', boardId: 'b2', points: 12 }),
        B3_FINISH: makeTile({ id: 'B3_FINISH', boardId: 'b3', points: 0 }),
      };

      const rules = {
        scoreOnVerifiedOnly: true,
        scoringMode: 'board_race' as const,
        boards,
        boardUnlockOnVerifiedOnly: true,
        raceFinishConditions: [{ allOf: [{ type: 'tile', tileId: 'B3_FINISH' }] }],
      };

      const teams: Record<string, TeamDefinition> = {
        fin_fast: makeTeam({ id: 'fin_fast', name: 'Fast Finisher' }),
        fin_slow: makeTeam({ id: 'fin_slow', name: 'Slow Finisher' }),
        b2_high: makeTeam({ id: 'b2_high', name: 'B2 High' }),
        b2_low: makeTeam({ id: 'b2_low', name: 'B2 Low' }),
        b1_farmer: makeTeam({ id: 'b1_farmer', name: 'B1 Points Farmer' }),
      };

      const teamProgress: Record<string, TeamProgress> = {
        // Fastest finisher (lower points than fin_slow, still 1st!)
        fin_fast: buildTeamProgress({
          teamId: 'fin_fast',
          submissions: [
            makeSubmission({ id: 'ff1', teamId: 'fin_fast', tileId: 'B1_10', status: 'verified', completedAt: 100 }),
            makeSubmission({ id: 'ff1g', teamId: 'fin_fast', tileId: 'B1_GATE', status: 'verified', completedAt: 110 }),
            makeSubmission({ id: 'ff2', teamId: 'fin_fast', tileId: 'B2_20', status: 'verified', completedAt: 200 }),
            makeSubmission({ id: 'ff3', teamId: 'fin_fast', tileId: 'B3_FINISH', status: 'verified', completedAt: 300 }),
          ],
          tiles,
          rules,
        }),
        // Slower finisher (higher points, 2nd place)
        fin_slow: buildTeamProgress({
          teamId: 'fin_slow',
          submissions: [
            makeSubmission({ id: 'fs1', teamId: 'fin_slow', tileId: 'B1_10', status: 'verified', completedAt: 100 }),
            makeSubmission({ id: 'fs1g', teamId: 'fin_slow', tileId: 'B1_GATE', status: 'verified', completedAt: 110 }),
            makeSubmission({ id: 'fs2', teamId: 'fin_slow', tileId: 'B1_EXTRA', status: 'verified', completedAt: 150 }),
            makeSubmission({ id: 'fs3', teamId: 'fin_slow', tileId: 'B2_20', status: 'verified', completedAt: 250 }),
            makeSubmission({ id: 'fs4', teamId: 'fin_slow', tileId: 'B3_FINISH', status: 'verified', completedAt: 400 }),
          ],
          tiles,
          rules,
        }),
        // Reached b2 with 12 uncapped pts on b2 (3rd place)
        b2_high: buildTeamProgress({
          teamId: 'b2_high',
          submissions: [
            makeSubmission({ id: 'bh1', teamId: 'b2_high', tileId: 'B1_10', status: 'verified', completedAt: 100 }),
            makeSubmission({ id: 'bh1g', teamId: 'b2_high', tileId: 'B1_GATE', status: 'verified', completedAt: 110 }),
            makeSubmission({ id: 'bh2', teamId: 'b2_high', tileId: 'B2_EXTRA', status: 'verified', completedAt: 200 }),
          ],
          tiles,
          rules,
        }),
        // Reached b2 with 0 pts on b2 (4th place)
        b2_low: buildTeamProgress({
          teamId: 'b2_low',
          submissions: [
            makeSubmission({ id: 'bl1', teamId: 'b2_low', tileId: 'B1_10', status: 'verified', completedAt: 100 }),
            makeSubmission({ id: 'bl1g', teamId: 'b2_low', tileId: 'B1_GATE', status: 'verified', completedAt: 110 }),
          ],
          tiles,
          rules,
        }),
        // Stuck on b1 (no B1_GATE!) but farmed 50 total points (5th place, wins overallPointsLeaderExclTop2!)
        b1_farmer: buildTeamProgress({
          teamId: 'b1_farmer',
          submissions: [
            makeSubmission({ id: 'bf1', teamId: 'b1_farmer', tileId: 'B1_EXTRA', status: 'verified', completedAt: 100 }),
          ],
          tiles,
          rules,
        }),
      };

      const snapshot = buildScoreboard({ teams, teamProgress, tiles, rules });
      expect(snapshot.standings.map((s) => s.team.id)).toEqual([
        'fin_fast',
        'fin_slow',
        'b2_high',
        'b2_low',
        'b1_farmer',
      ]);

      const summary = buildStandingsSummary({
        eventId: 'ev_krillion',
        snapshot,
        scoringMode: 'board_race',
        updatedAt: 9999,
      });
      expect(summary.eventId).toBe('ev_krillion');
      expect(summary.scoringMode).toBe('board_race');
      expect(summary.entries).toHaveLength(5);
      expect(summary.entries[0].rank).toBe(1);
      expect(summary.entries[0].teamId).toBe('fin_fast');
      expect(summary.entries[0].finishedAt).toBe(300);
      expect('tileStates' in summary.entries[0]).toBe(false);
    });
  });

  it('resolves live team roster display names over stale snapshot names in activityItems', () => {
    const tiles: Record<string, TileDefinition> = {
      T1: makeTile({ id: 'T1', name: 'Goblin Mail', points: 3 }),
    };
    const teams: Record<string, TeamDefinition> = {
      team_zamorak: makeTeam({
        id: 'team_zamorak',
        name: 'Order of Zamorak',
        roster: [
          {
            uid: 'discord_100000000000000004',
            discordId: '100000000000000004',
            displayName: 'ChaosLord',
            avatarUrl: null,
            isCaptain: true,
            isLegacyAccount: false,
            hasLoggedIn: true,
          },
        ],
      }),
    };
    const progress = buildTeamProgress({
      teamId: 'team_zamorak',
      submissions: [
        makeSubmission({
          id: 's1',
          teamId: 'team_zamorak',
          tileId: 'T1',
          status: 'verified',
          contributingPlayerIds: ['discord_100000000000000004'],
          contributingPlayers: ['User #0004'],
          completedAt: 1000,
        }),
      ],
      tiles,
      rules: { scoreOnVerifiedOnly: true },
    });

    const snapshot = buildScoreboard({
      teams,
      teamProgress: { team_zamorak: progress },
      tiles,
      rules: { scoreOnVerifiedOnly: true },
    });
    expect(snapshot.activityFeed).toHaveLength(1);
    expect(snapshot.activityFeed[0].players).toEqual(['ChaosLord']);
  });

  it('normalizes non-canonical submission statuses (approved, pending) identically to Cloud Functions', () => {
    const tiles: Record<string, TileDefinition> = {
      T1: makeTile({ id: 'T1', points: 4 }),
      T2: makeTile({ id: 'T2', points: 6 }),
    };
    const teams: Record<string, TeamDefinition> = {
      team_a: makeTeam({ id: 'team_a', name: 'Team A' }),
    };
    const subs: Submission[] = [
      makeSubmission({
        id: 's1',
        teamId: 'team_a',
        tileId: 'T1',
        status: 'approved' as Submission['status'],
        submittedAt: 100,
        completedAt: 100,
      }),
      makeSubmission({
        id: 's2',
        teamId: 'team_a',
        tileId: 'T2',
        status: 'pending' as Submission['status'],
        submittedAt: 200,
        completedAt: 200,
      }),
    ];

    const gated = buildTeamProgress({
      teamId: 'team_a',
      submissions: subs,
      tiles,
      rules: { scoreOnVerifiedOnly: true },
    });
    expect(gated.tileStates.T1.status).toBe('verified');
    expect(gated.tileStates.T2.status).toBe('submitted');
    expect(gated.totalScore).toBe(4);
    expect(gated.completedTileCount).toBe(1);

    const open = buildTeamProgress({
      teamId: 'team_a',
      submissions: subs,
      tiles,
      rules: { scoreOnVerifiedOnly: false },
    });
    expect(open.totalScore).toBe(10);
    expect(open.completedTileCount).toBe(2);

    const snap = buildScoreboard({
      teams,
      teamProgress: { team_a: open },
      tiles,
      rules: { scoreOnVerifiedOnly: false },
    });
    expect(snap.standings[0].score).toBe(10);
    expect(snap.standings[0].completedCount).toBe(2);
  });
});
