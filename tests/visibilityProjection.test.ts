import { describe, it, expect } from 'vitest';
import { resolveEventAccessPolicy } from '../src/domain/accessPolicy';
import { buildDefaultEventConfig } from '../src/domain/eventLifecycle';
import {
  buildVisibilityMatrix,
  formatVisibleBoardTitle,
  projectScoreboardView,
  resolveBoardUnlockedSet,
  resolveViewerUnlockedBoardIds,
} from '../src/domain/visibilityProjection';
import type {
  BoardActivityDoc,
  BoardIndexEntry,
  EventConfig,
  EventMember,
  ScoreAdjustment,
  StandingsSummaryDoc,
  TeamDefinition,
  TeamProgress,
  TileDefinition,
  UserProfile,
} from '../src/types';

function makeBoards(): BoardIndexEntry[] {
  return [
    {
      id: 'board_1',
      order: 0,
      title: 'Foothills',
      hideTitleUntilUnlocked: false,
      coverImageUrl: null,
      censoredBoardImageUrl: null,
      unlockConditions: [],
    },
    {
      id: 'board_2',
      order: 1,
      title: 'Secret Depths',
      hideTitleUntilUnlocked: true,
      coverImageUrl: null,
      censoredBoardImageUrl: null,
      unlockConditions: [
        { allOf: [{ type: 'board_points', boardIds: ['board_1'], minPoints: 10 }] },
      ],
    },
  ];
}

function makeTiles(): Record<string, TileDefinition> {
  return {
    t1: {
      id: 't1',
      docId: 't1',
      boardId: 'board_1',
      name: 'Tile 1',
      description: '',
      points: 5,
      shape: 'rectangle',
      polygonPoints: [],
      bounds: { x: 0, y: 0, width: 100, height: 100 },
      rotation: 0,
      prerequisites: [],
      isCensored: false,
    },
    t2: {
      id: 't2',
      docId: 't2',
      boardId: 'board_1',
      name: 'Tile 2',
      description: '',
      points: 5,
      shape: 'rectangle',
      polygonPoints: [],
      bounds: { x: 100, y: 0, width: 100, height: 100 },
      rotation: 0,
      prerequisites: [],
      isCensored: false,
    },
    t3: {
      id: 't3',
      docId: 't3',
      boardId: 'board_2',
      name: 'Deep Boss',
      description: '',
      points: 15,
      shape: 'rectangle',
      polygonPoints: [],
      bounds: { x: 0, y: 0, width: 100, height: 100 },
      rotation: 0,
      prerequisites: [],
      isCensored: false,
    },
  };
}

function makeTeam(id: string, name: string, memberName: string): TeamDefinition {
  const uid = `discord_${id}`;
  return {
    id,
    name,
    primaryColor: '#e11d48',
    secondaryColor: '#f59e0b',
    color: '#e11d48',
    captainId: uid,
    captainName: memberName,
    iconUrl: null,
    bannerUrl: null,
    members: [memberName],
    roster: [
      {
        uid,
        discordId: id,
        displayName: memberName,
        avatarUrl: null,
        isCaptain: true,
        isLegacyAccount: false,
        hasLoggedIn: true,
      },
    ],
    votedMvpIds: [uid],
    createdAt: 1,
    updatedAt: 1,
  };
}

function makeProgress(teamId: string, tileIds: string[], pts: number, ts: number): TeamProgress {
  const tileStates: TeamProgress['tileStates'] = {};
  tileIds.forEach((tid, idx) => {
    tileStates[tid] = {
      status: 'verified',
      timestamp: ts + idx * 100,
      completedAt: ts + idx * 100,
      verifiedAt: ts + idx * 100,
      playerIds: [`discord_${teamId}`],
      players: [`Leader ${teamId}`],
      pointsAwarded: tid === 't3' ? 15 : 5,
      evidence: [],
    };
  });
  return {
    teamId,
    tileStates,
    totalScore: pts,
    completedTileCount: tileIds.length,
    lastSubmissionTime: ts,
    lastVerificationTime: ts,
    lastCompletionTime: ts,
    tieBreakers: {
      totalCompletionTimeMs: 0,
      hardTilesCompleted: 0,
      mvpPlayerId: null,
      firstToFinalTileTime: null,
    },
    updatedAt: ts,
  };
}

function makeProfile(overrides: Partial<UserProfile> = {}): UserProfile {
  return {
    uid: 'discord_team_a',
    discordId: 'team_a',
    isLegacyAccount: false,
    hasLoggedIn: true,
    isSiteAdmin: false,
    displayName: 'Alpha Cap',
    avatarUrl: null,
    privilegedViewMode: 'competitor',
    createdAt: 1,
    updatedAt: 1,
    ...overrides,
  };
}

function makeMember(overrides: Partial<EventMember> = {}): EventMember {
  return {
    uid: 'discord_team_a',
    discordId: 'team_a',
    eventId: 'ev_1',
    role: 'player',
    teamId: 'team_a',
    isCaptain: true,
    adminName: null,
    forceAdminName: false,
    displayName: 'Alpha Cap',
    avatarUrl: null,
    updatedAt: 1,
    ...overrides,
  };
}

function makeBaseAdjustments(): ScoreAdjustment[] {
  return [
    {
      id: 'adj_a',
      eventId: 'ev_1',
      teamId: 'team_a',
      scope: 'overall',
      boardId: null,
      delta: 3,
      reason: 'Own team bonus',
      actorUid: 'discord_admin',
      actorName: 'Admin',
      createdAt: 5000,
      isRevoked: false,
    },
    {
      id: 'adj_b',
      eventId: 'ev_1',
      teamId: 'team_b',
      scope: 'board',
      boardId: 'board_2',
      delta: 4,
      reason: 'Rival secret bonus',
      actorUid: 'discord_admin',
      actorName: 'Admin',
      createdAt: 6000,
      isRevoked: false,
    },
  ];
}

describe('visibilityProjection', () => {
  it('masks hidden board titles until unlocked and honors manual locks and bypass flags', () => {
    const boards = makeBoards();
    expect(formatVisibleBoardTitle(boards[1], false)).toBe('Board 2');
    expect(formatVisibleBoardTitle(boards[1], true)).toBe('Secret Depths');
    expect(formatVisibleBoardTitle(boards[0], false)).toBe('Foothills');

    // Manual lock overrides unconstrained starter board
    const manuallyLocked = resolveBoardUnlockedSet({
      boards,
      canBypassAll: false,
      teamAccess: { unlockedBoardIds: [], manualLockedBoardIds: ['board_1'] },
      fallbackUnlockedBoardIds: ['board_1'],
    });
    expect(manuallyLocked.has('board_1')).toBe(false);

    // God View bypasses all board locks
    const bypassed = resolveBoardUnlockedSet({
      boards,
      canBypassAll: true,
      teamAccess: { unlockedBoardIds: [], manualLockedBoardIds: ['board_1'] },
    });
    expect(bypassed.has('board_1')).toBe(true);
    expect(bypassed.has('board_2')).toBe(true);

    // Viewer unlocked board IDs unmask on archived or God View
    const viewerLocked = resolveViewerUnlockedBoardIds({
      boards,
      unmaskAll: false,
      ownTeamAccess: { unlockedBoardIds: ['board_1'] },
    });
    expect(viewerLocked.has('board_1')).toBe(true);
    expect(viewerLocked.has('board_2')).toBe(false);

    const viewerUnmasked = resolveViewerUnlockedBoardIds({
      boards,
      unmaskAll: true,
      ownTeamAccess: null,
    });
    expect(viewerUnmasked.has('board_2')).toBe(true);
  });

  it('masks rival MVP credits, scores, adjustments, and excl-top-2 leader on open boards when showRivalScores is false', () => {
    const boards = makeBoards();
    const tiles = makeTiles();
    const teams: Record<string, TeamDefinition> = {
      team_a: makeTeam('team_a', 'Alpha', 'Alpha Cap'),
      team_b: makeTeam('team_b', 'Bravo', 'Bravo Cap'),
      team_c: makeTeam('team_c', 'Charlie', 'Charlie Cap'),
    };
    const teamProgress: Record<string, TeamProgress> = {
      team_a: makeProgress('team_a', ['t1'], 5, 1000),
      team_b: makeProgress('team_b', ['t1', 't2', 't3'], 25, 2000),
      team_c: makeProgress('team_c', ['t1', 't2'], 10, 3000),
    };
    const config: EventConfig = buildDefaultEventConfig({
      boards,
      boardVisibility: 'public',
      scoreboardVisibility: 'public',
      scoringMode: 'board_race',
      visibilityConfig: {
        showRivalStage: true,
        showRivalScores: false,
        showProgressChart: true,
        showActivityFeed: true,
        standingsScope: 'all',
      },
    });
    const playerPolicy = resolveEventAccessPolicy({
      userProfile: makeProfile(),
      eventMember: makeMember(),
      privilegedViewMode: 'competitor',
      config,
      eventStatus: 'active',
      isOnline: true,
      isDbConnected: true,
    });

    const projection = projectScoreboardView({
      eventId: 'ev_1',
      policy: playerPolicy,
      config,
      boards,
      teams,
      teamProgress,
      tiles,
      adjustments: makeBaseAdjustments(),
      standingsSummary: null,
      viewerUnlockedBoardIds: new Set(['board_1']),
      selectedFilterTeam: 'all',
    });

    expect(projection.mode).toBe('full');
    // Own team sees its own score (5 + 3 adj = 8) & column stays visible
    const ownRow = projection.tableRows.find((r) => r.teamId === 'team_a')!;
    const rivalRow = projection.tableRows.find((r) => r.teamId === 'team_b')!;
    expect(projection.columns.showScore).toBe(true);
    expect(projection.columns.showTiles).toBe(true);
    expect(ownRow.score).toBe(8);
    expect(ownRow.completedCount).toBe(1);
    expect(rivalRow.score).toBeNull();
    expect(rivalRow.completedCount).toBeNull();
    expect(rivalRow.formattedBoardPoints).toBeNull();
    expect(rivalRow.heroBadge).toBe(`#${rivalRow.rank}`);
    // Locked rival board title masked as "Board 2"
    expect(rivalRow.stageLabel).toBe('Board 2');

    // Rival scorecard restricted to roster-only with rival_scores_hidden reason
    const rivalCard = projection.resolveTeamScorecard('team_b')!;
    expect(rivalCard.isSpoilerRestricted).toBe(true);
    expect(rivalCard.restrictionReason).toBe('rival_scores_hidden');
    expect(rivalCard.teamScore).toBeNull();
    expect(rivalCard.teamTilesCompleted).toBeNull();
    expect(rivalCard.scorecard.pointsMvpLeaders).toEqual([]);
    expect(rivalCard.scorecard.tilesMvpLeaders).toEqual([]);
    expect(rivalCard.scorecard.members.every((m) => m.splitPoints === 0)).toBe(true);

    // Own team scorecard retains full MVP credits and real totals
    const ownCard = projection.resolveTeamScorecard('team_a')!;
    expect(ownCard.isSpoilerRestricted).toBe(false);
    expect(ownCard.restrictionReason).toBeNull();
    expect(ownCard.teamScore).toBe(8);
    expect(ownCard.teamTilesCompleted).toBe(1);
    expect(ownCard.scorecard.pointsMvpLeaders).toHaveLength(1);

    // Adjustments & excl-top-2 leader masked
    expect(projection.visibleAdjustments.map((a) => a.adjustment.id)).toEqual(['adj_a']);
    expect(projection.exclTop2Leader).toBeNull();

    // Logged-out spectator sees zero score columns
    const spectatorPolicy = resolveEventAccessPolicy({
      userProfile: null,
      eventMember: null,
      privilegedViewMode: 'competitor',
      config,
      eventStatus: 'active',
      isOnline: true,
      isDbConnected: true,
    });
    const specProj = projectScoreboardView({
      eventId: 'ev_1',
      policy: spectatorPolicy,
      config,
      boards,
      teams,
      teamProgress,
      tiles,
      adjustments: makeBaseAdjustments(),
      standingsSummary: null,
      viewerUnlockedBoardIds: new Set(['board_1']),
      selectedFilterTeam: 'all',
    });
    expect(specProj.columns.showScore).toBe(false);
    expect(specProj.columns.showTiles).toBe(false);
    expect(specProj.columns.showTieBreaker).toBe(false);
    expect(specProj.visibleAdjustments).toEqual([]);
  });

  it('overlays real own-team score instead of redacted 0 in Standings-Only mode with showRivalScores false', () => {
    const boards = makeBoards();
    const tiles = makeTiles();
    const teams: Record<string, TeamDefinition> = {
      team_a: makeTeam('team_a', 'Alpha', 'Alpha Cap'),
      team_b: makeTeam('team_b', 'Bravo', 'Bravo Cap'),
      team_c: makeTeam('team_c', 'Charlie', 'Charlie Cap'),
      team_d: makeTeam('team_d', 'Delta', 'Delta Cap'),
    };
    const teamProgress: Record<string, TeamProgress> = {
      team_d: makeProgress('team_d', ['t1'], 5, 4000),
    };
    const standingsSummary: StandingsSummaryDoc = {
      eventId: 'ev_1',
      scoringMode: 'board_race',
      updatedAt: 9000,
      entries: [
        {
          teamId: 'team_b',
          rank: 1,
          score: 0,
          completedCount: 0,
          furthestBoardId: null,
          furthestBoardOrder: 0,
          furthestBoardScore: 0,
          furthestBoardTileCount: 0,
          finishedAt: null,
          lastCompletionTime: 0,
          boardScores: {},
          boardTileCounts: {},
          bonusTileScore: 0,
          adjustmentScore: 0,
        },
        {
          teamId: 'team_c',
          rank: 2,
          score: 0,
          completedCount: 0,
          furthestBoardId: null,
          furthestBoardOrder: 0,
          furthestBoardScore: 0,
          furthestBoardTileCount: 0,
          finishedAt: null,
          lastCompletionTime: 0,
          boardScores: {},
          boardTileCounts: {},
          bonusTileScore: 0,
          adjustmentScore: 0,
        },
        {
          teamId: 'team_a',
          rank: 3,
          score: 0,
          completedCount: 0,
          furthestBoardId: null,
          furthestBoardOrder: 0,
          furthestBoardScore: 0,
          furthestBoardTileCount: 0,
          finishedAt: null,
          lastCompletionTime: 0,
          boardScores: {},
          boardTileCounts: {},
          bonusTileScore: 0,
          adjustmentScore: 0,
        },
      ],
    };

    const config: EventConfig = buildDefaultEventConfig({
      boards,
      boardVisibility: 'private',
      scoreboardVisibility: 'public',
      scoringMode: 'board_race',
      visibilityConfig: {
        showRivalStage: false,
        showRivalScores: false,
        showProgressChart: false,
        showActivityFeed: false,
        standingsScope: 'top_3',
      },
    });

    // Own team inside top 3 (team_a) must NOT show 0
    const teamAProgress: Record<string, TeamProgress> = {
      team_a: makeProgress('team_a', ['t1', 't2'], 10, 2000),
    };
    const policyA = resolveEventAccessPolicy({
      userProfile: makeProfile({ uid: 'discord_team_a', discordId: 'team_a' }),
      eventMember: makeMember({ uid: 'discord_team_a', discordId: 'team_a', teamId: 'team_a' }),
      privilegedViewMode: 'competitor',
      config,
      eventStatus: 'active',
      isOnline: true,
      isDbConnected: true,
    });
    const projA = projectScoreboardView({
      eventId: 'ev_1',
      policy: policyA,
      config,
      boards,
      teams,
      teamProgress: teamAProgress,
      tiles,
      adjustments: makeBaseAdjustments(),
      standingsSummary,
      viewerUnlockedBoardIds: new Set(['board_1', 'board_2']),
      selectedFilterTeam: 'all',
    });

    expect(projA.mode).toBe('standings_only');
    const ownRow = projA.tableRows.find((r) => r.teamId === 'team_a')!;
    expect(ownRow.score).toBe(13); // 10 tiles + 3 adj_a
    expect(ownRow.completedCount).toBe(2);
    expect(ownRow.stageLabel).toBe('Secret Depths');
    expect(ownRow.heroBadge).toBe('13 PTS');

    const ownCard = projA.resolveTeamScorecard('team_a')!;
    expect(ownCard.isSpoilerRestricted).toBe(false);
    expect(ownCard.teamScore).toBe(13);
    expect(ownCard.teamTilesCompleted).toBe(2);

    const rivalCard = projA.resolveTeamScorecard('team_b')!;
    expect(rivalCard.isSpoilerRestricted).toBe(true);
    expect(rivalCard.restrictionReason).toBe('standings_only');
    expect(rivalCard.teamScore).toBeNull();
    expect(rivalCard.teamTilesCompleted).toBeNull();

    // Own team outside top 3 (team_d) renders directly in tableRows (unknown rank null when teamAccess lacks currentRank)
    const policyD = resolveEventAccessPolicy({
      userProfile: makeProfile({ uid: 'discord_team_d', discordId: 'team_d' }),
      eventMember: makeMember({ uid: 'discord_team_d', discordId: 'team_d', teamId: 'team_d' }),
      privilegedViewMode: 'competitor',
      config,
      eventStatus: 'active',
      isOnline: true,
      isDbConnected: true,
    });
    const projD = projectScoreboardView({
      eventId: 'ev_1',
      policy: policyD,
      config,
      boards,
      teams,
      teamProgress,
      tiles,
      adjustments: [],
      standingsSummary,
      viewerUnlockedBoardIds: new Set(['board_1']),
      selectedFilterTeam: 'all',
    });
    expect(projD.podiumRows.map((r) => r.teamId)).toEqual(['team_b', 'team_c', 'team_a']);
    expect(projD.tableRows.map((r) => r.teamId)).toEqual(['team_b', 'team_c', 'team_a', 'team_d']);
    const ownRowD = projD.tableRows[3];
    expect(ownRowD.isOwn).toBe(true);
    expect(ownRowD.rank).toBeNull();
    expect(ownRowD.stageLabel).toBe('Foothills');
    expect(ownRowD.completedCount).toBe(1);
    expect(ownRowD.score).toBe(5);
    expect(projD.resolveTeamScorecard('team_d')?.rank).toBeNull();

    // With server-synced ownTeamAccess.currentRank, exact rank flows into tableRows and scorecard
    const projDWithRank = projectScoreboardView({
      eventId: 'ev_1',
      policy: policyD,
      config,
      boards,
      teams,
      teamProgress,
      tiles,
      adjustments: [],
      standingsSummary,
      ownTeamAccess: {
        unlockedBoardIds: ['board_1'],
        currentRank: 4,
        rankedByMetric: 'board_progression',
        rankedByLabel: 'Board Race',
      },
      viewerUnlockedBoardIds: new Set(['board_1']),
      selectedFilterTeam: 'all',
    });
    expect(projDWithRank.tableRows[3].rank).toBe(4);
    expect(projDWithRank.tableRows[3].rankedByLabel).toBe('Board Race');
    expect(projDWithRank.resolveTeamScorecard('team_d')?.rank).toBe(4);
  });

  it('masks board-scoped adjustment labels and omits board point targets when locked, and God View overrides restrictions', () => {
    const boards = makeBoards();
    const tiles = makeTiles();
    const teams: Record<string, TeamDefinition> = {
      team_a: makeTeam('team_a', 'Alpha', 'Alpha Cap'),
      team_b: makeTeam('team_b', 'Bravo', 'Bravo Cap'),
    };
    const teamProgress: Record<string, TeamProgress> = {
      team_a: makeProgress('team_a', ['t1'], 5, 1000),
      team_b: makeProgress('team_b', ['t1', 't2', 't3'], 25, 2000),
    };
    const config: EventConfig = buildDefaultEventConfig({
      boards,
      boardVisibility: 'public',
      scoreboardVisibility: 'public',
      scoringMode: 'board_race',
      visibilityConfig: {
        showRivalStage: false,
        showRivalScores: false,
        showProgressChart: false,
        showActivityFeed: false,
        standingsScope: 'top_3',
      },
    });

    // Player with showRivalStage: false cannot see rival stage
    const playerPolicy = resolveEventAccessPolicy({
      userProfile: makeProfile(),
      eventMember: makeMember(),
      privilegedViewMode: 'competitor',
      config,
      eventStatus: 'active',
      isOnline: true,
      isDbConnected: true,
    });
    const playerProj = projectScoreboardView({
      eventId: 'ev_1',
      policy: playerPolicy,
      config,
      boards,
      teams,
      teamProgress,
      tiles,
      adjustments: makeBaseAdjustments(),
      standingsSummary: null,
      viewerUnlockedBoardIds: new Set(['board_1']),
      selectedFilterTeam: 'all',
    });
    expect(playerProj.tableRows.find((r) => r.teamId === 'team_b')!.stageLabel).toBeNull();
    expect(playerProj.tableRows.find((r) => r.teamId === 'team_a')!.stageLabel).toBe('Foothills');

    // Public showRivalScores: true masks locked board title in adjustments and omits "/ target" on locked board
    const openConfig: EventConfig = {
      ...config,
      visibilityConfig: {
        showRivalStage: true,
        showRivalScores: true,
        showProgressChart: true,
        showActivityFeed: true,
        standingsScope: 'all',
      },
    };
    const openPolicy = resolveEventAccessPolicy({
      userProfile: makeProfile(),
      eventMember: makeMember(),
      privilegedViewMode: 'competitor',
      config: openConfig,
      eventStatus: 'active',
      isOnline: true,
      isDbConnected: true,
    });
    const openProj = projectScoreboardView({
      eventId: 'ev_1',
      policy: openPolicy,
      config: openConfig,
      boards,
      teams,
      teamProgress,
      tiles,
      adjustments: makeBaseAdjustments(),
      standingsSummary: null,
      viewerUnlockedBoardIds: new Set(['board_1']),
      selectedFilterTeam: 'all',
    });
    expect(
      openProj.visibleAdjustments.find((a) => a.adjustment.id === 'adj_b')?.scopeLabel
    ).toBe('Board 2');
    // Board 1 IS unlocked so it shows "/ 10", Board 2 is locked so no "/ target"
    expect(
      openProj.tableRows.find((r) => r.teamId === 'team_a')?.formattedBoardPoints
    ).toBe('5 / 10');
    expect(
      openProj.tableRows.find((r) => r.teamId === 'team_b')?.formattedBoardPoints
    ).toBe('19');

    // God View overrides all visibilityConfig restrictions
    const godPolicy = resolveEventAccessPolicy({
      userProfile: makeProfile({ privilegedViewMode: 'god_view' }),
      eventMember: makeMember({ role: 'event_admin', teamId: null }),
      privilegedViewMode: 'god_view',
      config,
      eventStatus: 'active',
      isOnline: true,
      isDbConnected: true,
    });
    const godProj = projectScoreboardView({
      eventId: 'ev_1',
      policy: godPolicy,
      config,
      boards,
      teams,
      teamProgress,
      tiles,
      adjustments: makeBaseAdjustments(),
      standingsSummary: null,
      viewerUnlockedBoardIds: new Set(['board_1', 'board_2']),
      selectedFilterTeam: 'all',
    });
    expect(godProj.tableRows.find((r) => r.teamId === 'team_b')?.score).toBe(29);
    expect(godProj.tableRows.find((r) => r.teamId === 'team_b')?.stageLabel).toBe('Secret Depths');
    expect(godProj.resolveTeamScorecard('team_b')?.isSpoilerRestricted).toBe(false);
    expect(godProj.visibleAdjustments).toHaveLength(2);
  });

  it('selects the highest-points team outside top 2 as exclTop2Leader in legacy board_race mode', () => {
    const boards = makeBoards();
    const tiles: Record<string, TileDefinition> = {
      ...makeTiles(),
      farm: {
        id: 'farm',
        docId: 'farm',
        boardId: 'board_1',
        name: 'Farmable',
        description: '',
        points: 50,
        shape: 'rectangle',
        polygonPoints: [],
        bounds: { x: 0, y: 0, width: 100, height: 100 },
        rotation: 0,
        prerequisites: [],
        isCensored: false,
      },
    };
    const teams: Record<string, TeamDefinition> = {
      fin_1: makeTeam('fin_1', 'Fin 1', 'Cap 1'),
      fin_2: makeTeam('fin_2', 'Fin 2', 'Cap 2'),
      b2_mid: makeTeam('b2_mid', 'Stage 2', 'Cap 3'),
      b1_farmer: makeTeam('b1_farmer', 'Farmer', 'Cap 4'),
    };
    const teamProgress: Record<string, TeamProgress> = {
      fin_1: makeProgress('fin_1', ['t1', 't2', 't3'], 25, 1000),
      fin_2: makeProgress('fin_2', ['t1', 't2', 't3'], 25, 2000),
      b2_mid: makeProgress('b2_mid', ['t1', 't2'], 10, 3000),
      b1_farmer: makeProgress('b1_farmer', ['farm'], 50, 4000),
    };
    const config: EventConfig = buildDefaultEventConfig({
      boards,
      boardVisibility: 'public',
      scoreboardVisibility: 'public',
      scoringMode: 'board_race',
      rankingConfig: null,
      raceFinishConditions: [{ allOf: [{ type: 'tile', tileId: 't3' }] }],
    });
    const policy = resolveEventAccessPolicy({
      userProfile: null,
      eventMember: null,
      privilegedViewMode: 'competitor',
      config,
      eventStatus: 'active',
      isOnline: true,
      isDbConnected: true,
    });
    const proj = projectScoreboardView({
      eventId: 'ev_race',
      policy,
      config,
      boards,
      teams,
      teamProgress,
      tiles,
      adjustments: [],
      standingsSummary: null,
      viewerUnlockedBoardIds: new Set(['board_1', 'board_2']),
      selectedFilterTeam: 'all',
    });

    expect(proj.tableRows.slice(0, 2).map((r) => r.teamId)).toEqual(['fin_1', 'fin_2']);
    expect(proj.exclTop2Leader).toEqual({
      teamId: 'b1_farmer',
      team: teams.b1_farmer,
      score: 50,
    });
  });

  it('uses TILES (not PTS) for own-team heroBadge in Standings-Only No-Points mode when legacy summary omits rankedByMetric', () => {
    const boards = makeBoards();
    const tiles = makeTiles();
    const teams: Record<string, TeamDefinition> = {
      team_a: makeTeam('team_a', 'Alpha', 'Cap A'),
      team_b: makeTeam('team_b', 'Beta', 'Cap B'),
    };
    const teamProgress: Record<string, TeamProgress> = {
      team_a: makeProgress('team_a', ['t1', 't2'], 10, 2000),
    };
    const config: EventConfig = buildDefaultEventConfig({
      boards,
      boardVisibility: 'private',
      scoreboardVisibility: 'public',
      scoringMode: 'tile_count',
      useTilePoints: false,
      rankingConfig: null,
      visibilityConfig: {
        showRivalStage: true,
        showRivalScores: false,
        showProgressChart: true,
        showActivityFeed: true,
        standingsScope: 'all',
      },
    });
    const policy = resolveEventAccessPolicy({
      userProfile: {
        uid: 'discord_team_a',
        discordId: 'team_a',
        isLegacyAccount: false,
        hasLoggedIn: true,
        isSiteAdmin: false,
        discordUsername: 'cap_a',
        discordDisplayName: 'Cap A',
        discordGuildProfiles: {},
        username: 'cap_a',
        displayName: 'Cap A',
        avatarUrl: null,
        privilegedViewMode: 'competitor',
        createdForEventId: null,
        createdAt: 1,
        updatedAt: 1,
      },
      eventMember: {
        uid: 'discord_team_a',
        discordId: 'team_a',
        eventId: 'ev_nopoints',
        role: 'player',
        teamId: 'team_a',
        isCaptain: true,
        adminName: null,
        forceAdminName: false,
        displayName: 'Cap A',
        avatarUrl: null,
        updatedAt: 1,
      },
      privilegedViewMode: 'competitor',
      config,
      eventStatus: 'active',
      isOnline: true,
      isDbConnected: true,
    });
    const standingsSummary: StandingsSummaryDoc = {
      eventId: 'ev_nopoints',
      scoringMode: 'tile_count',
      entries: [
        {
          teamId: 'team_a',
          rank: 1,
          score: 0,
          completedCount: 0,
          furthestBoardId: 'board_1',
          furthestBoardOrder: 0,
          furthestBoardScore: 0,
          bonusTileScore: 0,
          adjustmentScore: 0,
          finishedAt: null,
          lastCompletionTime: 0,
        },
        {
          teamId: 'team_b',
          rank: 2,
          score: 0,
          completedCount: 0,
          furthestBoardId: 'board_1',
          furthestBoardOrder: 0,
          furthestBoardScore: 0,
          bonusTileScore: 0,
          adjustmentScore: 0,
          finishedAt: null,
          lastCompletionTime: 0,
        },
      ],
      updatedAt: 1000,
    };

    const proj = projectScoreboardView({
      eventId: 'ev_nopoints',
      policy,
      config,
      boards,
      teams,
      teamProgress,
      tiles,
      adjustments: [],
      standingsSummary,
      viewerUnlockedBoardIds: new Set(['board_1']),
      selectedFilterTeam: 'all',
    });

    expect(proj.hideTotalPoints).toBe(true);
    expect(proj.tableRows[0].heroBadge).toBe('2 TILES');
    expect(proj.tableRows[1].heroBadge).toBe('#2');
  });

  it('scopes Top 3 consistently across Standings, Activity Feed, and Timeline and merges own unmasked private completions', () => {
    const boards = makeBoards();
    const tiles = makeTiles();
    const teams: Record<string, TeamDefinition> = {
      team_a: makeTeam('team_a', 'Alpha', 'Alice'),
      team_b: makeTeam('team_b', 'Beta', 'Bob'),
      team_c: makeTeam('team_c', 'Gamma', 'Cara'),
      team_d: makeTeam('team_d', 'Delta', 'Dan'),
    };
    const teamProgress: Record<string, TeamProgress> = {
      team_a: makeProgress('team_a', ['t1', 't2'], 10, 1000),
      team_b: makeProgress('team_b', ['t1', 't2'], 10, 2000),
      team_c: makeProgress('team_c', ['t1', 't2'], 10, 3000),
      team_d: makeProgress('team_d', ['t1'], 5, 4000),
    };
    const config: EventConfig = {
      ...buildDefaultEventConfig('ev_scope', 'Scope Race'),
      boardVisibility: 'public',
      scoreboardVisibility: 'public',
      visibilityConfig: {
        showRivalStage: true,
        showRivalScores: true,
        showProgressChart: true,
        showActivityFeed: true,
        showActivityContributors: false,
        maskLockedBoardActivity: true,
        standingsScope: 'top_3',
      },
      boards,
    };

    const publicPolicy = resolveEventAccessPolicy({
      userProfile: makeProfile({ uid: 'discord_team_d', discordId: 'team_d' }),
      eventMember: makeMember({ uid: 'discord_team_d', discordId: 'team_d', role: 'player', teamId: 'team_d' }),
      userMemberships: {},
      privilegedViewMode: 'competitor',
      config,
      eventStatus: 'active',
      isOnline: true,
      isDbConnected: true,
    });

    const pubProj = projectScoreboardView({
      eventId: 'ev_scope',
      policy: publicPolicy,
      config,
      boards,
      teams,
      teamProgress,
      tiles,
      adjustments: [],
      standingsSummary: null,
      viewerUnlockedBoardIds: new Set(['board_1']),
      selectedFilterTeam: 'all',
    });

    expect(pubProj.tableRows.map((r) => r.teamId)).toEqual(['team_a', 'team_b', 'team_c', 'team_d']);
    expect(pubProj.chartTeamIds).toEqual(['team_a', 'team_b', 'team_c', 'team_d']);
    // Rival contributors are hidden when showActivityContributors=false; own team stays visible
    expect(pubProj.activityFeed.find((a) => a.teamId === 'team_a')?.players).toEqual([]);
    expect(pubProj.activityFeed.find((a) => a.teamId === 'team_d')?.players).toEqual(['Dan']);

    // Private Standings-Only mode merges rival masked summary items + own team unmasked completions
    const privateConfig: EventConfig = {
      ...config,
      boardVisibility: 'private',
      visibilityConfig: {
        ...config.visibilityConfig!,
        standingsScope: 'top_3',
        showActivityContributors: false,
      },
    };
    const privatePolicy = resolveEventAccessPolicy({
      userProfile: makeProfile({ uid: 'discord_team_d', discordId: 'team_d' }),
      eventMember: makeMember({ uid: 'discord_team_d', discordId: 'team_d', role: 'player', teamId: 'team_d' }),
      userMemberships: {},
      privilegedViewMode: 'competitor',
      config: privateConfig,
      eventStatus: 'active',
      isOnline: true,
      isDbConnected: true,
    });
    const summary: StandingsSummaryDoc = {
      eventId: 'ev_scope',
      scoringMode: 'total_points',
      entries: [
        { teamId: 'team_a', rank: 1, score: 25, completedCount: 3, furthestBoardId: 'board_2', furthestBoardOrder: 1, furthestBoardScore: 15, furthestBoardTileCount: 1, finishedAt: null, lastCompletionTime: 5000, boardScores: {}, boardTileCounts: {}, bonusTileScore: 0, adjustmentScore: 0 },
        { teamId: 'team_b', rank: 2, score: 10, completedCount: 2, furthestBoardId: 'board_1', furthestBoardOrder: 0, furthestBoardScore: 10, furthestBoardTileCount: 2, finishedAt: null, lastCompletionTime: 2000, boardScores: {}, boardTileCounts: {}, bonusTileScore: 0, adjustmentScore: 0 },
        { teamId: 'team_c', rank: 3, score: 10, completedCount: 2, furthestBoardId: 'board_1', furthestBoardOrder: 0, furthestBoardScore: 10, furthestBoardTileCount: 2, finishedAt: null, lastCompletionTime: 3000, boardScores: {}, boardTileCounts: {}, bonusTileScore: 0, adjustmentScore: 0 },
      ],
      recentActivity: [
        { teamId: 'team_a', boardId: 'board_2', tileId: '', tileName: 'Board 2 Tile', tilePoints: 15, status: 'verified', timestamp: 5000, players: [], isMasked: true },
        { teamId: 'team_b', boardId: 'board_1', tileId: 't1', tileName: 'Tile 1', tilePoints: 5, status: 'verified', timestamp: 2000, players: [], isMasked: false },
      ],
      timelineEvents: [
        { teamId: 'team_a', timestamp: 5000, kind: 'tile', delta: 15, boardId: 'board_2', tileId: null, tileName: 'Board 2 Tile', isBonusTile: false, players: [], reason: null, isMasked: true },
        { teamId: 'team_b', timestamp: 2000, kind: 'tile', delta: 5, boardId: 'board_1', tileId: 't1', tileName: 'Tile 1', isBonusTile: false, players: [], reason: null, isMasked: false },
      ],
      updatedAt: 5000,
    };

    const privProj = projectScoreboardView({
      eventId: 'ev_scope',
      policy: privatePolicy,
      config: privateConfig,
      boards,
      teams,
      teamProgress: { team_d: teamProgress.team_d },
      tiles,
      adjustments: [],
      standingsSummary: summary,
      viewerUnlockedBoardIds: new Set(['board_1']),
      selectedFilterTeam: 'all',
    });

    expect(privProj.hasMaskedActivityItems).toBe(true);
    expect(privProj.activityFeed.some((a) => a.teamId === 'team_a' && a.isMasked && a.tileName === 'Board 2 Tile')).toBe(true);
    expect(privProj.activityFeed.some((a) => a.teamId === 'team_d' && !a.isMasked && a.tileId === 't1')).toBe(true);
    expect(privProj.chartTeamIds).toEqual(['team_a', 'team_b', 'team_c', 'team_d']);
    expect(privProj.chartSeries.some((p) => p.activeTeamId === 'team_d')).toBe(true);
    expect(privProj.chartSeries.some((p) => p.activeTeamId === 'team_a' && p.isMasked)).toBe(true);
    expect(privProj.filterableTeams.map((t) => t.id)).toEqual(['team_a', 'team_b', 'team_c', 'team_d']);
  });

  it('includes 4th+ own team in Standings-Only top_3 tableRows for View As Preview, zero-progress teams, exact #4, and stale rank guard', () => {
    const boards = makeBoards();
    const tiles = makeTiles();
    const teams: Record<string, TeamDefinition> = {};
    const teamProgress: Record<string, TeamProgress> = {};
    for (let i = 1; i <= 10; i++) {
      const tid = `team_${i}`;
      teams[tid] = makeTeam(tid, `Team ${i}`, `Cap ${i}`);
      if (i <= 9) {
        // Descending scores: team_1 highest, team_9 lowest scored; team_10 has NO progress doc
        teamProgress[tid] = makeProgress(
          tid,
          i === 1 ? ['t1', 't2', 't3'] : i <= 5 ? ['t1', 't2'] : ['t1'],
          i === 1 ? 25 : i <= 5 ? 10 : 5,
          1000 + i * 100
        );
      }
    }
    const config: EventConfig = buildDefaultEventConfig({
      boards,
      boardVisibility: 'private',
      scoreboardVisibility: 'public',
      scoringMode: 'total_points',
      visibilityConfig: {
        showRivalStage: true,
        showRivalScores: true,
        showProgressChart: true,
        showActivityFeed: true,
        standingsScope: 'top_3',
      },
    });
    const summary: StandingsSummaryDoc = {
      eventId: 'ev_top3',
      scoringMode: 'total_points',
      entries: [
        { teamId: 'team_1', rank: 1, score: 25, completedCount: 3, furthestBoardId: 'board_2', furthestBoardOrder: 1, furthestBoardScore: 15, furthestBoardTileCount: 1, finishedAt: null, lastCompletionTime: 1100, boardScores: {}, boardTileCounts: {}, bonusTileScore: 0, adjustmentScore: 0 },
        { teamId: 'team_2', rank: 2, score: 10, completedCount: 2, furthestBoardId: 'board_1', furthestBoardOrder: 0, furthestBoardScore: 10, furthestBoardTileCount: 2, finishedAt: null, lastCompletionTime: 1200, boardScores: {}, boardTileCounts: {}, bonusTileScore: 0, adjustmentScore: 0 },
        { teamId: 'team_3', rank: 3, score: 10, completedCount: 2, furthestBoardId: 'board_1', furthestBoardOrder: 0, furthestBoardScore: 10, furthestBoardTileCount: 2, finishedAt: null, lastCompletionTime: 1300, boardScores: {}, boardTileCounts: {}, bonusTileScore: 0, adjustmentScore: 0 },
      ],
      updatedAt: 5000,
    };

    // 1. View As Preview as team_10 player even with 3-entry Firestore summary loaded
    const previewPolicy = resolveEventAccessPolicy({
      userProfile: makeProfile({ uid: 'discord_admin', discordId: 'admin' }),
      eventMember: makeMember({ uid: 'discord_admin', discordId: 'admin', role: 'event_admin', teamId: null }),
      privilegedViewMode: 'god_view',
      viewAs: { role: 'player', teamId: 'team_10', eventState: 'current' },
      config,
      eventStatus: 'active',
      isOnline: true,
      isDbConnected: true,
    });
    const previewProj = projectScoreboardView({
      eventId: 'ev_top3',
      policy: previewPolicy,
      config,
      boards,
      teams,
      teamProgress,
      tiles,
      adjustments: [],
      standingsSummary: summary,
      viewerUnlockedBoardIds: new Set(['board_1']),
      selectedFilterTeam: 'all',
    });
    expect(previewProj.podiumRows.map((r) => r.teamId)).toEqual(['team_1', 'team_2', 'team_3']);
    expect(previewProj.tableRows.map((r) => r.teamId)).toEqual(['team_1', 'team_2', 'team_3', 'team_10']);
    expect(previewProj.tableRows[3].rank).toBe(10);
    expect(previewProj.tableRows[3].isOwn).toBe(true);
    expect(previewProj.tableRows[3].score).toBe(0);
    expect(previewProj.tableRows[3].completedCount).toBe(0);
    expect(previewProj.tableRows[3].stageLabel).toBe('Foothills');
    expect(previewProj.resolveTeamScorecard('team_10')?.rank).toBe(10);

    // 2. Real player on team_4 with exact ownTeamAccess.currentRank = 4 (no gap)
    const policy4 = resolveEventAccessPolicy({
      userProfile: makeProfile({ uid: 'discord_team_4', discordId: 'team_4' }),
      eventMember: makeMember({ uid: 'discord_team_4', discordId: 'team_4', role: 'player', teamId: 'team_4' }),
      privilegedViewMode: 'competitor',
      config,
      eventStatus: 'active',
      isOnline: true,
      isDbConnected: true,
    });
    const proj4 = projectScoreboardView({
      eventId: 'ev_top3',
      policy: policy4,
      config,
      boards,
      teams,
      teamProgress: { team_4: teamProgress.team_4 },
      tiles,
      adjustments: [],
      standingsSummary: summary,
      ownTeamAccess: { unlockedBoardIds: ['board_1'], currentRank: 4 },
      viewerUnlockedBoardIds: new Set(['board_1']),
      selectedFilterTeam: 'all',
    });
    expect(proj4.tableRows.map((r) => ({ id: r.teamId, rank: r.rank }))).toEqual([
      { id: 'team_1', rank: 1 },
      { id: 'team_2', rank: 2 },
      { id: 'team_3', rank: 3 },
      { id: 'team_4', rank: 4 },
    ]);

    // 3. Real player on team_10 with missing teamProgress and null ownTeamAccess
    const policy10 = resolveEventAccessPolicy({
      userProfile: makeProfile({ uid: 'discord_team_10', discordId: 'team_10' }),
      eventMember: makeMember({ uid: 'discord_team_10', discordId: 'team_10', role: 'player', teamId: 'team_10' }),
      privilegedViewMode: 'competitor',
      config,
      eventStatus: 'active',
      isOnline: true,
      isDbConnected: true,
    });
    const proj10Missing = projectScoreboardView({
      eventId: 'ev_top3',
      policy: policy10,
      config,
      boards,
      teams,
      teamProgress: {},
      tiles,
      adjustments: [],
      standingsSummary: summary,
      ownTeamAccess: null,
      viewerUnlockedBoardIds: new Set(['board_1']),
      selectedFilterTeam: 'all',
    });
    expect(proj10Missing.tableRows.map((r) => r.teamId)).toEqual(['team_1', 'team_2', 'team_3', 'team_10']);
    expect(proj10Missing.tableRows[3].rank).toBeNull();
    expect(proj10Missing.tableRows[3].score).toBe(0);
    expect(proj10Missing.tableRows[3].completedCount).toBe(0);
    expect(proj10Missing.tableRows[3].stageLabel).toBe('Foothills');
    expect(proj10Missing.resolveTeamScorecard('team_10')?.rank).toBeNull();

    // 4. Stale ownTeamAccess.currentRank <= 3 while absent from top 3 degrades safely to null
    const proj10Stale = projectScoreboardView({
      eventId: 'ev_top3',
      policy: policy10,
      config,
      boards,
      teams,
      teamProgress: {},
      tiles,
      adjustments: [],
      standingsSummary: summary,
      ownTeamAccess: { unlockedBoardIds: ['board_1'], currentRank: 2 },
      viewerUnlockedBoardIds: new Set(['board_1']),
      selectedFilterTeam: 'all',
    });
    expect(proj10Stale.tableRows[3].rank).toBeNull();
  });

  it('resolves visibility-aware, status-free Activity Feed tile tooltips for unlocked, hidden-points, and masked tiles', () => {
    const boards = makeBoards();
    const tiles: Record<string, TileDefinition> = {
      ...makeTiles(),
      t1: {
        ...makeTiles().t1,
        description: 'Kill the starter boss once.',
        isBonusTile: true,
      },
      t3: {
        ...makeTiles().t3,
        description: 'Secret Board 2 boss details that must stay hidden.',
      },
    };
    const teams: Record<string, TeamDefinition> = {
      team_a: makeTeam('team_a', 'Alpha', 'Cap A'),
      team_b: makeTeam('team_b', 'Bravo', 'Cap B'),
    };
    const teamProgress: Record<string, TeamProgress> = {
      team_a: makeProgress('team_a', ['t1'], 5, 1000),
      team_b: makeProgress('team_b', ['t1', 't2', 't3'], 25, 2000),
    };

    // 1. Open board with rival scores visible: unlocked tile returns details (no status field), locked board 2 tile is masked
    const publicConfig: EventConfig = buildDefaultEventConfig({
      boards,
      boardVisibility: 'public',
      scoreboardVisibility: 'public',
      scoringMode: 'total_points',
      visibilityConfig: {
        showRivalStage: true,
        showRivalScores: true,
        showProgressChart: true,
        showActivityFeed: true,
        maskLockedBoardActivity: true,
        standingsScope: 'all',
      },
    });
    const policyA = resolveEventAccessPolicy({
      userProfile: makeProfile({ uid: 'discord_team_a', discordId: 'team_a' }),
      eventMember: makeMember({ uid: 'discord_team_a', discordId: 'team_a', teamId: 'team_a' }),
      privilegedViewMode: 'competitor',
      config: publicConfig,
      eventStatus: 'active',
      isOnline: true,
      isDbConnected: true,
    });
    const projA = projectScoreboardView({
      eventId: 'ev_tip',
      policy: policyA,
      config: publicConfig,
      boards,
      teams,
      teamProgress,
      tiles,
      adjustments: [],
      standingsSummary: null,
      viewerUnlockedBoardIds: new Set(['board_1']),
      selectedFilterTeam: 'all',
    });

    const ownT1Item = projA.activityFeed.find((a) => a.teamId === 'team_a' && a.tileId === 't1')!;
    const ownTip = projA.resolveActivityTileTooltip(ownT1Item);
    expect(ownTip).toMatchObject({
      kind: 'tile',
      tileId: 't1',
      name: 'Tile 1',
      description: 'Kill the starter boss once.',
      isBonusTile: true,
      points: 5,
    });
    expect(ownTip && 'status' in ownTip).toBe(false);

    const rivalMaskedItem = projA.activityFeed.find((a) => a.teamId === 'team_b' && a.isMasked)!;
    const maskedTip = projA.resolveActivityTileTooltip(rivalMaskedItem);
    expect(maskedTip).toEqual({
      kind: 'masked',
      title: 'Board 2 Tile',
      points: 15,
    });
    expect(maskedTip && 'description' in maskedTip).toBe(false);

    // 2. Rival scores hidden strips points from rival tooltip while keeping own team points
    const hiddenScoreConfig: EventConfig = {
      ...publicConfig,
      visibilityConfig: { ...publicConfig.visibilityConfig!, showRivalScores: false },
    };
    const projHidden = projectScoreboardView({
      eventId: 'ev_tip',
      policy: resolveEventAccessPolicy({
        userProfile: makeProfile({ uid: 'discord_team_a', discordId: 'team_a' }),
        eventMember: makeMember({ uid: 'discord_team_a', discordId: 'team_a', teamId: 'team_a' }),
        privilegedViewMode: 'competitor',
        config: hiddenScoreConfig,
        eventStatus: 'active',
        isOnline: true,
        isDbConnected: true,
      }),
      config: hiddenScoreConfig,
      boards,
      teams,
      teamProgress,
      tiles,
      adjustments: [],
      standingsSummary: null,
      viewerUnlockedBoardIds: new Set(['board_1']),
      selectedFilterTeam: 'all',
    });
    const rivalOpenItem = projHidden.activityFeed.find(
      (a) => a.teamId === 'team_b' && !a.isMasked
    )!;
    expect(projHidden.resolveActivityTileTooltip(rivalOpenItem)?.points).toBeNull();
    const ownOpenItem = projHidden.activityFeed.find(
      (a) => a.teamId === 'team_a' && a.tileId === 't1'
    )!;
    expect(projHidden.resolveActivityTileTooltip(ownOpenItem)?.points).toBe(5);
  });

  it('always formats single-board point targets (e.g. 7 / 30) even for locked boards, merges boardActivityById without duplicating adjustments, and formats fallback masked titles', () => {
    const boards: BoardIndexEntry[] = [
      {
        id: 'board_1',
        order: 0,
        title: 'Plankton',
        hideTitleUntilUnlocked: false,
        coverImageUrl: null,
        censoredBoardImageUrl: null,
        unlockConditions: [],
      },
      {
        id: 'board_2',
        order: 1,
        title: 'Too Clever',
        hideTitleUntilUnlocked: true,
        coverImageUrl: null,
        censoredBoardImageUrl: null,
        unlockConditions: [
          { allOf: [{ type: 'board_points', boardIds: ['board_1'], minPoints: 10 }] },
        ],
      },
      {
        id: 'board_3',
        order: 2,
        title: 'Krillion Finale',
        hideTitleUntilUnlocked: true,
        coverImageUrl: null,
        censoredBoardImageUrl: null,
        unlockConditions: [
          { allOf: [{ type: 'board_points', boardIds: ['board_2'], minPoints: 15 }] },
        ],
      },
    ];
    const tiles: Record<string, TileDefinition> = {
      ...makeTiles(),
      t4: {
        id: 't4',
        docId: 't4',
        boardId: 'board_3',
        name: 'Final Boss',
        description: 'Top secret finale.',
        points: 7,
        shape: 'rectangle',
        polygonPoints: [],
        bounds: { x: 0, y: 0, width: 100, height: 100 },
        rotation: 0,
        prerequisites: [],
        isCensored: false,
      },
    };
    const teams: Record<string, TeamDefinition> = {
      team_1: makeTeam('team_1', 'Team 1', 'Leader 1'),
      team_2: makeTeam('team_2', 'Team 2', 'Leader 2'),
    };
    const config: EventConfig = buildDefaultEventConfig({
      boards,
      boardVisibility: 'private',
      scoreboardVisibility: 'public',
      scoringMode: 'board_race',
      raceFinishConditions: [
        { allOf: [{ type: 'board_points', boardIds: ['board_3'], minPoints: 30 }] },
      ],
      visibilityConfig: {
        showRivalStage: true,
        showRivalScores: true,
        showProgressChart: true,
        showActivityFeed: true,
        showActivityContributors: true,
        maskLockedBoardActivity: true,
        standingsScope: 'all',
      },
    });
    const summary: StandingsSummaryDoc = {
      eventId: 'ev_k',
      scoringMode: 'board_race',
      updatedAt: 5000,
      entries: [
        {
          teamId: 'team_1',
          rank: 1,
          score: 34,
          completedCount: 4,
          furthestBoardId: 'board_3',
          furthestBoardOrder: 2,
          furthestBoardScore: 7,
          furthestBoardTileCount: 1,
          finishedAt: null,
          lastCompletionTime: 4000,
          boardScores: { board_1: 10, board_2: 17, board_3: 7 },
          boardTileCounts: { board_1: 2, board_2: 1, board_3: 1 },
          bonusTileScore: 0,
          adjustmentScore: 2,
        },
        {
          teamId: 'team_2',
          rank: 2,
          score: 12,
          completedCount: 2,
          furthestBoardId: 'board_2',
          furthestBoardOrder: 1,
          furthestBoardScore: 2,
          furthestBoardTileCount: 1,
          finishedAt: null,
          lastCompletionTime: 2500,
          boardScores: { board_1: 10, board_2: 2, board_3: 0 },
          boardTileCounts: { board_1: 2, board_2: 1, board_3: 0 },
          bonusTileScore: 0,
          adjustmentScore: 0,
        },
      ],
      recentActivity: [
        {
          teamId: 'team_1',
          boardId: 'board_2',
          tileId: '',
          tileName: 'Board 2 Tile',
          tilePoints: 15,
          status: 'verified',
          timestamp: 3000,
          players: ['Leader 1'],
          isMasked: true,
        },
        {
          teamId: 'team_1',
          boardId: 'board_3',
          tileId: '',
          tileName: 'Board 3 Tile',
          tilePoints: 7,
          status: 'verified',
          timestamp: 4000,
          players: ['Leader 1'],
          isMasked: true,
        },
      ],
      timelineEvents: [
        {
          teamId: 'team_1',
          timestamp: 3000,
          kind: 'tile',
          delta: 15,
          boardId: 'board_2',
          tileId: null,
          tileName: 'Board 2 Tile',
          isBonusTile: false,
          players: ['Leader 1'],
          reason: null,
          isMasked: true,
        },
        {
          teamId: 'team_1',
          timestamp: 3500,
          kind: 'adjustment',
          delta: 2,
          boardId: 'board_2',
          tileId: null,
          tileName: null,
          isBonusTile: false,
          players: [],
          reason: 'Bounty',
          isMasked: false,
        },
        {
          teamId: 'team_1',
          timestamp: 4000,
          kind: 'tile',
          delta: 7,
          boardId: 'board_3',
          tileId: null,
          tileName: 'Board 3 Tile',
          isBonusTile: false,
          players: ['Leader 1'],
          reason: null,
          isMasked: true,
        },
      ],
    };
    const boardActivityById: Record<string, BoardActivityDoc | null> = {
      board_2: {
        eventId: 'ev_k',
        boardId: 'board_2',
        recentActivity: [
          {
            teamId: 'team_1',
            boardId: 'board_2',
            tileId: 't3',
            tileName: 'Deep Boss',
            tilePoints: 15,
            status: 'verified',
            timestamp: 3000,
            players: ['Leader 1'],
            isMasked: false,
          },
        ],
        timelineEvents: [
          {
            teamId: 'team_1',
            timestamp: 3000,
            kind: 'tile',
            delta: 15,
            boardId: 'board_2',
            tileId: 't3',
            tileName: 'Deep Boss',
            isBonusTile: false,
            players: ['Leader 1'],
            reason: null,
            isMasked: false,
          },
        ],
        updatedAt: 5000,
      },
    };
    const policyTeam2 = resolveEventAccessPolicy({
      userProfile: makeProfile({ uid: 'discord_team_2', discordId: 'team_2' }),
      eventMember: makeMember({ uid: 'discord_team_2', discordId: 'team_2', teamId: 'team_2' }),
      privilegedViewMode: 'competitor',
      config,
      eventStatus: 'active',
      isOnline: true,
      isDbConnected: true,
    });

    // Team 2 has unlocked Board 1 & Board 2, NOT Board 3
    const proj = projectScoreboardView({
      eventId: 'ev_k',
      policy: policyTeam2,
      config,
      boards,
      teams,
      teamProgress: { team_2: makeProgress('team_2', ['t1', 't2'], 12, 2500) },
      tiles,
      adjustments: [],
      standingsSummary: summary,
      boardActivityById,
      viewerUnlockedBoardIds: new Set(['board_1', 'board_2']),
      selectedFilterTeam: 'all',
    });

    // Board 3 target "7 / 30" displays even though Board 3 is locked for Team 2
    const row1 = proj.tableRows.find((r) => r.teamId === 'team_1')!;
    expect(row1.stageLabel).toBe('Board 3');
    expect(row1.formattedBoardPoints).toBe('7 / 30');

    // Team 1 Board 2 activity unmasked via boardActivityById; Board 3 stays masked
    const b2Item = proj.activityFeed.find((a) => a.boardId === 'board_2')!;
    expect(b2Item.isMasked).toBe(false);
    expect(b2Item.tileId).toBe('t3');
    expect(b2Item.tileName).toBe('Deep Boss');

    const b3Item = proj.activityFeed.find((a) => a.boardId === 'board_3')!;
    expect(b3Item.isMasked).toBe(true);
    expect(b3Item.tileId).toBe('');
    expect(b3Item.tileName).toBe('Board 3 Tile');

    // Timeline unmasks Board 2, keeps adjustment ONCE (no duplication), keeps Board 3 masked
    const t1Chart = proj.chartSeries.filter((p) => p.activeTeamId === 'team_1');
    expect(t1Chart.filter((p) => p.kind === 'adjustment')).toHaveLength(1);
    expect(t1Chart.find((p) => p.timestamp === 3000)?.tileName).toBe('Deep Boss');
    expect(t1Chart.find((p) => p.timestamp === 3000)?.isMasked).toBe(false);
    expect(t1Chart.find((p) => p.timestamp === 4000)?.isMasked).toBe(true);

    // Pre-sync fallback (no boardActivityById): formats unlocked Board 2 masked label using formatVisibleBoardTitle
    const fallbackProj = projectScoreboardView({
      eventId: 'ev_k',
      policy: policyTeam2,
      config,
      boards,
      teams,
      teamProgress: { team_2: makeProgress('team_2', ['t1', 't2'], 12, 2500) },
      tiles,
      adjustments: [],
      standingsSummary: summary,
      boardActivityById: {},
      viewerUnlockedBoardIds: new Set(['board_1', 'board_2']),
      selectedFilterTeam: 'all',
    });
    expect(
      fallbackProj.activityFeed.find((a) => a.boardId === 'board_2')?.tileName
    ).toBe('Too Clever Tile');
  });

  it('builds an accurate single-source-of-truth visibility matrix across public, members_only, and private modes', () => {
    const getRow = (
      rows: ReturnType<typeof buildVisibilityMatrix>,
      prefix: string
    ) => rows.find((r) => r.surface.startsWith(prefix))!;

    // Public multi-board with default masking ON
    const pubRows = buildVisibilityMatrix(
      buildDefaultEventConfig({
        boardVisibility: 'public',
        scoreboardVisibility: 'public',
        visibilityConfig: {
          showRivalStage: true,
          showRivalScores: true,
          showProgressChart: true,
          showActivityFeed: true,
          showActivityContributors: true,
          maskLockedBoardActivity: true,
          standingsScope: 'all',
        },
      }),
      true
    );
    expect(getRow(pubRows, 'Locked Later Boards')).toMatchObject({
      spectator: { label: 'Locked', tone: 'locked' },
      ownTeam: { label: 'Until Unlocked', tone: 'locked' },
      rivalTeam: { label: 'Until Unlocked', tone: 'locked' },
    });
    expect(getRow(pubRows, 'Activity Feed')).toMatchObject({
      spectator: { label: 'Later Boards Masked', tone: 'locked' },
      ownTeam: { label: 'Visible', tone: 'ok' },
      rivalTeam: { label: 'Until Unlocked', tone: 'locked' },
    });
    expect(getRow(pubRows, 'Timeline Chart')).toMatchObject({
      spectator: { label: 'Later Boards Masked', tone: 'locked' },
      rivalTeam: { label: 'Until Unlocked', tone: 'locked' },
    });

    // Private multi-board with masking OFF -> Rival Locked Later Boards is Hidden, Feed is Visible
    const privUnmasked = buildVisibilityMatrix(
      buildDefaultEventConfig({
        boardVisibility: 'private',
        scoreboardVisibility: 'public',
        visibilityConfig: {
          showRivalStage: true,
          showRivalScores: true,
          showProgressChart: true,
          showActivityFeed: true,
          showActivityContributors: false,
          maskLockedBoardActivity: false,
          standingsScope: 'top_3',
        },
      }),
      true
    );
    expect(getRow(privUnmasked, 'Locked Later Boards').rivalTeam).toEqual({
      label: 'Hidden',
      tone: 'muted',
    });
    expect(getRow(privUnmasked, 'Activity Feed')).toMatchObject({
      spectator: { label: 'Top 3 Only', tone: 'warn' },
      ownTeam: { label: 'Top 3 + Own', tone: 'warn' },
      rivalTeam: { label: 'Top 3 Only', tone: 'warn' },
    });

    // Private + own_team_only -> Contributor Names hidden for spectator & rival
    const ownOnlyRows = buildVisibilityMatrix(
      buildDefaultEventConfig({
        boardVisibility: 'private',
        scoreboardVisibility: 'own_team_only',
        visibilityConfig: {
          showActivityFeed: true,
          showActivityContributors: true,
        },
      }),
      false
    );
    expect(getRow(ownOnlyRows, 'Contributor Names')).toMatchObject({
      spectator: { label: 'Hidden', tone: 'muted' },
      ownTeam: { label: 'Visible', tone: 'ok' },
      rivalTeam: { label: 'Hidden', tone: 'muted' },
    });
    expect(ownOnlyRows.some((r) => r.surface === 'Locked Later Boards')).toBe(false);
  });
});
