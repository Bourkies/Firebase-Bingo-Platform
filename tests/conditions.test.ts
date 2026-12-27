import { describe, it, expect } from 'vitest';
import {
  buildBaseTileStatesFromSubmissions,
  evaluateCondition,
  evaluateTeamStanding,
  getEffectiveTileConditions,
  getReferencedBoardIds,
  getReferencedTileIds,
  isHardTileTier,
  isTileStatusScored,
  legacyPrerequisitesToCondition,
  resolveEventBoards,
  resolveTeamProgression,
  resolveTileCompletionTime,
  selectLatestSubmissionsByTile,
  toSpoilerSafeStandingsEntry,
  validateUniqueTileIdsAcrossBoards,
} from '../src/domain/conditions';
import { computeTileStatus, getDirectPrerequisiteIds } from '../src/utils/prerequisites';
import {
  DEFAULT_BOARD_ID,
  type BoardIndexEntry,
  type ConditionExpression,
  type ScoreAdjustment,
  type TileDefinition,
  type TileProgressState,
} from '../src/types';

function makeTile(
  id: string,
  overrides: Partial<TileDefinition> = {}
): TileDefinition {
  return {
    id,
    docId: id,
    name: id,
    description: '',
    points: 1,
    shape: 'rectangle',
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

function makeState(
  status: TileProgressState['status'],
  completedAt: number | null = 1000,
  pointsAwarded: number = 0
): TileProgressState {
  return {
    status,
    timestamp: completedAt ?? 1000,
    completedAt,
    verifiedAt: status === 'verified' ? completedAt : null,
    verifiedBy: status === 'verified' ? 'Mod' : null,
    playerIds: [],
    players: [],
    pointsAwarded,
    evidence: [],
    evidenceUrl: null,
    submissionId: null,
    adminFeedback: null,
  };
}

function makeBoard(
  id: string,
  order: number,
  title: string,
  unlockConditions: ConditionExpression = []
): BoardIndexEntry {
  return {
    id,
    order,
    title,
    hideTitleUntilUnlocked: false,
    coverImageUrl: null,
    censoredBoardImageUrl: null,
    unlockConditions,
  };
}

describe('Unified Condition & Multi-Board Progression Engine', () => {
  it('synthesizes a single default board when no boards are configured', () => {
    const boards = resolveEventBoards(undefined, 'Legacy Event');
    expect(boards).toHaveLength(1);
    expect(boards[0].id).toBe(DEFAULT_BOARD_ID);
    expect(boards[0].title).toBe('Legacy Event');
    expect(boards[0].unlockConditions).toEqual([]);
  });

  it('converts legacy string[][] prerequisites to ConditionExpression cleanly', () => {
    const cond = legacyPrerequisitesToCondition([
      ['A', 'B'],
      ['C'],
      [],
    ]);
    expect(cond).toEqual([
      {
        allOf: [
          { type: 'tile', tileId: 'A' },
          { type: 'tile', tileId: 'B' },
        ],
      },
      {
        allOf: [{ type: 'tile', tileId: 'C' }],
      },
    ]);

    const tile = makeTile('D', { prerequisites: [['A', 'B'], ['C']] });
    expect(getEffectiveTileConditions(tile)).toEqual(cond);
    expect(getReferencedTileIds(cond)).toEqual(['A', 'B', 'C']);
    expect(getDirectPrerequisiteIds(tile)).toEqual(['A', 'B', 'C']);
  });

  it('evaluates multi-board point sums, tile counts, OR-of-ANDs, and satisfiedAt timestamps', () => {
    const boards = [makeBoard('b1', 0, 'Plankton'), makeBoard('b2', 1, 'Too Clever')];
    const condition: ConditionExpression = [
      {
        allOf: [
          { type: 'board_points', boardIds: ['b1', 'b2'], minPoints: 15 },
          { type: 'board_tiles', boardIds: ['b1', 'b2'], minTiles: 3 },
        ],
      },
      {
        allOf: [{ type: 'tile', tileId: 'SPECIAL' }],
      },
    ];

    expect(getReferencedBoardIds(condition)).toEqual(['b1', 'b2']);

    const result = evaluateCondition(condition, {
      tileStates: {
        T1: makeState('verified', 100),
        T2: makeState('verified', 200),
        T3: makeState('verified', 300),
      },
      tiles: {
        T1: makeTile('T1', { boardId: 'b1', points: 6 }),
        T2: makeTile('T2', { boardId: 'b1', points: 5 }),
        T3: makeTile('T3', { boardId: 'b2', points: 5 }),
        SPECIAL: makeTile('SPECIAL', { boardId: 'b2', points: 1 }),
      },
      boards,
      boardScores: { b1: 11, b2: 5 },
      boardTileCounts: { b1: 2, b2: 1 },
      boardScoreEvents: {
        b1: [
          { points: 6, timestamp: 100 },
          { points: 5, timestamp: 200 },
        ],
        b2: [{ points: 5, timestamp: 300 }],
      },
      boardTileEvents: {
        b1: [100, 200],
        b2: [300],
      },
      requireVerified: true,
    });

    expect(result.satisfied).toBe(true);
    expect(result.satisfiedAt).toBe(300);
    expect(result.groups[0].satisfied).toBe(true);
    expect(result.groups[0].clauses[0].currentValue).toBe(16);
    expect(result.groups[0].clauses[0].targetValue).toBe(15);
    expect(result.groups[1].satisfied).toBe(false);
  });

  it('never vacuously satisfies all_standard_tiles on a board with 0 standard tiles', () => {
    const boards = [makeBoard('b1', 0, 'Empty')];
    const result = evaluateCondition(
      [{ allOf: [{ type: 'all_standard_tiles', boardId: 'b1' }] }],
      {
        tileStates: {},
        tiles: {
          B1_BONUS: makeTile('B1_BONUS', {
            boardId: 'b1',
            points: 5,
            isBonusTile: true,
            autoCompleteOnUnlock: true,
          }),
        },
        boards,
        boardScores: { b1: 0 },
        boardTileCounts: { b1: 0 },
        requireVerified: true,
      }
    );

    expect(result.satisfied).toBe(false);
    expect(result.groups[0].clauses[0].targetValue).toBe(0);
  });

  it('bridges computeTileStatus with unlockConditions when conditionContext is supplied', () => {
    const boards = [makeBoard('b1', 0, 'Plankton')];
    const lockedTile = makeTile('GATE', {
      boardId: 'b1',
      unlockConditions: [{ allOf: [{ type: 'board_points', boardIds: ['b1'], minPoints: 10 }] }],
    });

    expect(
      computeTileStatus(lockedTile, {
        teamTileStates: {},
        conditionContext: {
          tileStates: {},
          tiles: { GATE: lockedTile },
          boards,
          boardScores: { b1: 8 },
          boardTileCounts: { b1: 2 },
          requireVerified: true,
        },
      })
    ).toBe('locked');

    expect(
      computeTileStatus(lockedTile, {
        teamTileStates: {},
        conditionContext: {
          tileStates: {},
          tiles: { GATE: lockedTile },
          boards,
          boardScores: { b1: 10 },
          boardTileCounts: { b1: 3 },
          requireVerified: true,
        },
      })
    ).toBe('unlocked');
  });

  it('runs the full 6-board K\'rillion progression, auto-bonus, verified gating, re-lock, and admin overrides', () => {
    const boards: BoardIndexEntry[] = [
      makeBoard('plankton', 0, 'Plankton'),
      makeBoard('too_clever', 1, 'Too Clever', [
        {
          allOf: [
            { type: 'board_points', boardIds: ['plankton'], minPoints: 10 },
            { type: 'tile', tileId: 'P_DESCENT' },
          ],
        },
      ]),
      makeBoard('schooler', 2, 'Schooler', [
        {
          allOf: [
            { type: 'board_points', boardIds: ['too_clever'], minPoints: 15 },
            { type: 'tile', tileId: 'T_DESCENT' },
          ],
        },
      ]),
      makeBoard('rare', 3, 'Rare', [
        {
          allOf: [
            { type: 'board_points', boardIds: ['schooler'], minPoints: 30 },
            { type: 'tile', tileId: 'S_DESCENT' },
          ],
        },
      ]),
      makeBoard('deep_cut', 4, 'Deep Cut', [
        {
          allOf: [
            { type: 'board_points', boardIds: ['rare'], minPoints: 60 },
            { type: 'tile', tileId: 'R_DESCENT' },
          ],
        },
      ]),
      makeBoard('krillion', 5, 'One in a Krillion', [
        {
          allOf: [
            { type: 'board_points', boardIds: ['deep_cut'], minPoints: 85 },
            { type: 'tile', tileId: 'D_DESCENT' },
          ],
        },
      ]),
    ];

    const tiles: Record<string, TileDefinition> = {
      P1: makeTile('P1', { boardId: 'plankton', points: 6 }),
      P2: makeTile('P2', { boardId: 'plankton', points: 4 }),
      P_DESCENT: makeTile('P_DESCENT', { boardId: 'plankton', points: 0 }),
      P_BONUS: makeTile('P_BONUS', {
        boardId: 'plankton',
        points: 5,
        isBonusTile: true,
        autoCompleteOnUnlock: true,
        unlockConditions: [{ allOf: [{ type: 'all_standard_tiles', boardId: 'plankton' }] }],
      }),
      T1: makeTile('T1', { boardId: 'too_clever', points: 15 }),
      T_DESCENT: makeTile('T_DESCENT', { boardId: 'too_clever', points: 0 }),
    };

    const raceFinishConditions: ConditionExpression = [
      {
        allOf: [
          { type: 'board_points', boardIds: ['too_clever'], minPoints: 15 },
          { type: 'tile', tileId: 'T_DESCENT' },
        ],
      },
    ];

    // 1. Unverified puzzle submission CANNOT unlock Board 2 when boardUnlockOnVerifiedOnly=true
    const unverifiedDescent = resolveTeamProgression({
      boards,
      tiles,
      baseTileStates: {
        P1: makeState('verified', 100, 6),
        P2: makeState('verified', 200, 4),
        P_DESCENT: makeState('submitted', 300, 0),
      },
      scoreOnVerifiedOnly: true,
      boardUnlockOnVerifiedOnly: true,
      raceFinishConditions,
    });
    expect(unverifiedDescent.unlockedBoardIds).toEqual(['plankton']);
    expect(unverifiedDescent.autoCompletedTileIds).toEqual([]);
    expect(unverifiedDescent.boardScores.plankton).toBe(10);

    // 2. Once P_DESCENT is verified, P_BONUS auto-completes (+5 pts), Too Clever unlocks, and cascading bonus applies
    const verifiedAll = resolveTeamProgression({
      boards,
      tiles,
      baseTileStates: {
        P1: makeState('verified', 100, 6),
        P2: makeState('verified', 200, 4),
        P_DESCENT: makeState('verified', 300, 0),
      },
      scoreOnVerifiedOnly: true,
      boardUnlockOnVerifiedOnly: true,
      raceFinishConditions,
    });
    expect(verifiedAll.unlockedBoardIds).toEqual(['plankton', 'too_clever']);
    expect(verifiedAll.furthestBoardId).toBe('too_clever');
    expect(verifiedAll.furthestBoardOrder).toBe(1);
    expect(verifiedAll.autoCompletedTileIds).toEqual(['P_BONUS']);
    expect(verifiedAll.bonusTileScore).toBe(5);
    expect(verifiedAll.boardScores.plankton).toBe(15);
    expect(verifiedAll.totalScore).toBe(15);
    expect(verifiedAll.tileStates.P_BONUS.completedAt).toBe(300);

    // 3. Re-locks Too Clever if P1 is removed/revoked (live recomputation)
    const revoked = resolveTeamProgression({
      boards,
      tiles,
      baseTileStates: {
        P2: makeState('verified', 200, 4),
        P_DESCENT: makeState('verified', 300, 0),
      },
      scoreOnVerifiedOnly: true,
      boardUnlockOnVerifiedOnly: true,
    });
    expect(revoked.unlockedBoardIds).toEqual(['plankton']);
    expect(revoked.autoCompletedTileIds).toEqual([]);
    expect(revoked.totalScore).toBe(4);

    // 4. Admin manual overrides: manualLocked beats auto-unlock and manualUnlocked
    const overridden = resolveTeamProgression({
      boards,
      tiles,
      baseTileStates: {
        P1: makeState('verified', 100, 6),
        P2: makeState('verified', 200, 4),
        P_DESCENT: makeState('verified', 300, 0),
      },
      scoreOnVerifiedOnly: true,
      boardUnlockOnVerifiedOnly: true,
      accessOverride: {
        manualUnlockedBoardIds: ['schooler', 'too_clever'],
        manualLockedBoardIds: ['too_clever'],
      },
    });
    expect(overridden.unlockedBoardIds).toEqual(['plankton', 'schooler']);
    expect(overridden.furthestBoardId).toBe('schooler');
  });

  it('recomputes board_points satisfiedAt accurately after a negative board penalty adjustment', () => {
    const boards = [makeBoard('b1', 0, 'Plankton'), makeBoard('b2', 1, 'Too Clever')];
    const tiles = {
      P1: makeTile('P1', { boardId: 'b1', points: 10 }),
      P2: makeTile('P2', { boardId: 'b1', points: 6 }),
    };
    const adjustments: ScoreAdjustment[] = [
      {
        id: 'adj_1',
        eventId: 'ev',
        teamId: 't1',
        scope: 'board',
        boardId: 'b1',
        delta: -5,
        reason: 'Penalty',
        actorUid: 'discord_1',
        actorName: 'Admin',
        createdAt: 200,
        isRevoked: false,
        revokedAt: null,
        revokedByUid: null,
        revokedByName: null,
        revokeReason: null,
      },
    ];

    const res = resolveTeamProgression({
      boards,
      tiles,
      baseTileStates: {
        P1: makeState('verified', 100, 10),
        P2: makeState('verified', 300, 6),
      },
      adjustments,
      scoreOnVerifiedOnly: true,
      raceFinishConditions: [
        { allOf: [{ type: 'board_points', boardIds: ['b1'], minPoints: 10 }] },
      ],
    });

    // Hit 10 at t=100, dropped to 5 at t=200, re-crossed to 11 at t=300
    expect(res.boardScores.b1).toBe(11);
    expect(res.finishedAt).toBe(300);
  });

  it('detects duplicate tileIds across multiple boards', () => {
    const ok = validateUniqueTileIdsAcrossBoards([
      { id: 'b1', tiles: { P1: makeTile('P1'), P2: makeTile('P2') } },
      { id: 'b2', tiles: { T1: makeTile('T1'), T2: makeTile('T2') } },
    ]);
    expect(ok).toEqual({ ok: true });

    const dup = validateUniqueTileIdsAcrossBoards([
      { id: 'b1', tiles: { SHARED: makeTile('SHARED'), P1: makeTile('P1') } },
      { id: 'b2', tiles: { SHARED: makeTile('SHARED'), T1: makeTile('T1') } },
    ]);
    expect(dup).toEqual({
      ok: false,
      duplicates: [{ tileId: 'SHARED', boardIds: ['b1', 'b2'] }],
    });
  });

  it('produces accurate locked-board checklist labels and partial progress for K\'rillion Board 2', () => {
    const boards = [
      makeBoard('plankton', 0, 'Plankton'),
      makeBoard('too_clever', 1, 'Too Clever', [
        {
          allOf: [
            { type: 'board_points', boardIds: ['plankton'], minPoints: 10 },
            { type: 'tile', tileId: 'P_DESCENT' },
          ],
        },
      ]),
    ];
    const tiles = {
      P1: makeTile('P1', { boardId: 'plankton', points: 6 }),
      P_DESCENT: makeTile('P_DESCENT', { boardId: 'plankton', name: 'Begin Descent', points: 0 }),
    };

    const partial = evaluateCondition(boards[1].unlockConditions, {
      tileStates: { P1: makeState('verified', 100, 6) },
      tiles,
      boards,
      boardScores: { plankton: 6 },
      boardTileCounts: { plankton: 1 },
      requireVerified: true,
    });
    expect(partial.satisfied).toBe(false);
    expect(partial.groups[0].clauses[0].label).toBe('Plankton points (6/10)');
    expect(partial.groups[0].clauses[0].satisfied).toBe(false);
    expect(partial.groups[0].clauses[1].label).toBe('Complete Begin Descent');
    expect(partial.groups[0].clauses[1].satisfied).toBe(false);

    const complete = evaluateCondition(boards[1].unlockConditions, {
      tileStates: {
        P1: makeState('verified', 100, 6),
        P_DESCENT: makeState('verified', 200, 0),
      },
      tiles,
      boards,
      boardScores: { plankton: 10 },
      boardTileCounts: { plankton: 2 },
      requireVerified: true,
    });
    expect(complete.satisfied).toBe(true);
    expect(complete.groups[0].clauses.every((c) => c.satisfied)).toBe(true);
  });

  it('normalizes tile scoring status, hard tier, and completion time consistently', () => {
    expect(isTileStatusScored('approved', true)).toBe(true);
    expect(isTileStatusScored('COMPLETED', true)).toBe(true);
    expect(isTileStatusScored('pending', true)).toBe(false);
    expect(isTileStatusScored('pending', false)).toBe(true);
    expect(isTileStatusScored('pending_review', false)).toBe(true);
    expect(isTileStatusScored('draft', false)).toBe(false);
    expect(isTileStatusScored('needs_action', false)).toBe(false);
    expect(isTileStatusScored(undefined, false)).toBe(false);

    expect(isHardTileTier('hard')).toBe(true);
    expect(isHardTileTier('elite')).toBe(true);
    expect(isHardTileTier('master')).toBe(true);
    expect(isHardTileTier('medium')).toBe(false);
    expect(isHardTileTier(null)).toBe(false);

    expect(
      resolveTileCompletionTime({
        status: 'verified',
        timestamp: 200,
        completedAt: 150,
        verifiedAt: 300,
        playerIds: [],
        players: [],
        pointsAwarded: 1,
        evidence: [],
      })
    ).toBe(150);
    expect(
      resolveTileCompletionTime({
        status: 'verified',
        timestamp: 200,
        completedAt: null,
        verifiedAt: 300,
        playerIds: [],
        players: [],
        pointsAwarded: 1,
        evidence: [],
      })
    ).toBe(200);
    expect(
      resolveTileCompletionTime({
        status: 'verified',
        timestamp: 0,
        completedAt: null,
        verifiedAt: 300,
        playerIds: [],
        players: [],
        pointsAwarded: 1,
        evidence: [],
      })
    ).toBe(300);
  });

  it('selects latest unarchived submissions and builds canonical base tile states with optional display fields', () => {
    const submissions = [
      {
        id: 'old',
        teamId: 't1',
        tileId: 'T1',
        status: 'needs_action',
        submittedAt: 100,
        completedAt: null,
        reviewedAt: null,
        isArchived: false,
        adminFeedback: 'fix screenshot',
      },
      {
        id: 'new_tie_a',
        teamId: 't1',
        tileId: 'T1',
        status: 'approved',
        submittedAt: 200,
        completedAt: 180,
        reviewedAt: 250,
        isArchived: false,
        contributingPlayerIds: ['u1'],
        contributingPlayers: ['Alice'],
        evidence: [{ id: 'e1', label: 'Proof', url: 'https://example.com/1.png' }],
        evidenceUrl: null,
        reviewedBy: { displayName: 'ModBob' },
        adminFeedback: null,
      },
      {
        id: 'archived',
        teamId: 't1',
        tileId: 'T1',
        status: 'verified',
        submittedAt: 999,
        isArchived: true,
      },
      {
        id: 'other_team',
        teamId: 't2',
        tileId: 'T1',
        status: 'verified',
        submittedAt: 500,
        isArchived: false,
      },
      {
        id: 't2_pending',
        teamId: 't1',
        tileId: 'T2',
        status: 'pending',
        submittedAt: 300,
        completedAt: null,
        isArchived: false,
      },
    ];

    const latest = selectLatestSubmissionsByTile(submissions, 't1');
    expect(Object.keys(latest).sort()).toEqual(['T1', 'T2']);
    expect(latest.T1.id).toBe('new_tie_a');

    const tiles: Record<string, TileDefinition> = {
      T1: makeTile('T1', { points: 5 }),
      T2: makeTile('T2', { points: 3 }),
    };

    const clientStates = buildBaseTileStatesFromSubmissions({
      latestByTile: latest,
      tiles,
      scoreOnVerifiedOnly: true,
      includeDisplayFields: true,
    });
    expect(clientStates.lastSubmissionTime).toBe(300);
    expect(clientStates.lastVerificationTime).toBe(250);
    expect(clientStates.tileStates.T1).toMatchObject({
      status: 'verified',
      completedAt: 180,
      verifiedAt: 250,
      verifiedBy: 'ModBob',
      pointsAwarded: 5,
      evidenceUrl: 'https://example.com/1.png',
      submissionId: 'new_tie_a',
    });
    expect(clientStates.tileStates.T2).toMatchObject({
      status: 'submitted',
      completedAt: 300,
      verifiedAt: null,
      verifiedBy: null,
      pointsAwarded: 0,
    });

    const fnStates = buildBaseTileStatesFromSubmissions({
      latestByTile: latest,
      tiles,
      scoreOnVerifiedOnly: false,
      includeDisplayFields: false,
    });
    expect(fnStates.tileStates.T1.verifiedBy).toBeNull();
    expect(fnStates.tileStates.T1.evidence).toEqual([]);
    expect(fnStates.tileStates.T1.evidenceUrl).toBeNull();
    expect(fnStates.tileStates.T2.pointsAwarded).toBe(3);
  });

  it('evaluates single-team standing, ladder, and strips spoiler tileId in toSpoilerSafeStandingsEntry', () => {
    const boards = [makeBoard('b1', 0, 'Main'), makeBoard('b2', 1, 'Stage 2', [
      { allOf: [{ type: 'board_points', boardIds: ['b1'], minPoints: 10 }] },
    ])];
    const tiles: Record<string, TileDefinition> = {
      A1: makeTile('A1', { boardId: 'b1', points: 4, tier: 'medium' }),
      A2: makeTile('A2', { boardId: 'b1', points: 6, tier: 'hard', prerequisites: [['A1']] }),
      B1: makeTile('B1', { boardId: 'b2', points: 5, tier: 'elite', prerequisites: [['A2']] }),
    };

    const evaluated = evaluateTeamStanding({
      teamId: 't1',
      boards,
      tiles,
      baseTileStates: {
        A1: makeState('verified', 100, 4),
        A2: makeState('verified', 200, 6),
        B1: makeState('submitted', 300, 5),
      },
      scoreOnVerifiedOnly: true,
      boardUnlockOnVerifiedOnly: true,
      progressionTiers: [
        { id: 't_final', label: 'Final', tileIds: ['B1'] },
        { id: 't_mid', label: 'Mid', tileIds: ['A2'] },
      ],
    });

    expect(evaluated.score).toBe(10);
    expect(evaluated.completedCount).toBe(2);
    expect(evaluated.hardTilesCompleted).toBe(1);
    expect(evaluated.lastCompletionTime).toBe(200);
    expect(evaluated.furthestBoardId).toBe('b2');
    expect(evaluated.furthestBoardOrder).toBe(1);
    expect(evaluated.progressionTierIndex).toBe(1);
    expect(evaluated.progressionTierLabel).toBe('Mid');
    expect(evaluated.progressionReachedAt).toBe(200);
    expect(evaluated.progressionReachedTileId).toBe('A2');

    const spoilerSafe = toSpoilerSafeStandingsEntry(evaluated, {
      rank: 2,
      rankedByMetric: 'tile_progression',
      rankedByLabel: 'Progression',
    });
    expect(spoilerSafe.rank).toBe(2);
    expect(spoilerSafe.rankedByMetric).toBe('tile_progression');
    expect(spoilerSafe.progressionTierLabel).toBe('Mid');
    expect('progressionReachedTileId' in spoilerSafe).toBe(false);
  });

  it('keeps boardUnlockOnVerifiedOnly separate from scoreOnVerifiedOnly in resolveTeamProgression', () => {
    const boards = [
      makeBoard('b1', 0, 'Stage 1'),
      makeBoard('b2', 1, 'Stage 2', [
        { allOf: [{ type: 'board_points', boardIds: ['b1'], minPoints: 10 }] },
      ]),
    ];
    const tiles: Record<string, TileDefinition> = {
      P1: makeTile('P1', { boardId: 'b1', points: 6 }),
      P2: makeTile('P2', { boardId: 'b1', points: 4 }),
    };

    const res = resolveTeamProgression({
      boards,
      tiles,
      baseTileStates: {
        P1: makeState('verified', 100, 6),
        P2: makeState('submitted', 200, 4),
      },
      scoreOnVerifiedOnly: false,
      boardUnlockOnVerifiedOnly: true,
    });

    // Unverified P2 counts toward score (scoreOnVerifiedOnly=false) but NOT unlocking b2 (boardUnlockOnVerifiedOnly=true)
    expect(res.totalScore).toBe(10);
    expect(res.boardScores.b1).toBe(10);
    expect(res.unlockedBoardIds).toEqual(['b1']);
  });
});
