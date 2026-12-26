import { describe, it, expect } from 'vitest';
import {
  buildRankingConfigFromPreset,
  computeValidlyReachedTileIds,
  evaluateTileProgressionLadder,
  getDefaultTieBreakers,
  rankStandingsWithConfig,
  resolveBoardProgressTarget,
  resolveEffectiveRankingConfig,
  resolveShowBoardPoints,
  resolveShowTotalPoints,
  resolveUseTilePoints,
} from '../src/domain/conditions';
import { buildScoreboard, buildStandingsSummary } from '../src/domain/scoring';
import { applyBoardCommand, createBoardEditorState } from '../src/domain/boardEditor';
import { buildDefaultEventConfig } from '../src/domain/eventLifecycle';
import {
  createInMemoryProgressionStore,
  createProgressionSyncModule,
} from '../functions/src/core/progressionSync';
import { EventConfigSchema, StandingsSummaryDocSchema, type TeamDefinition, type TeamProgress, type TileDefinition } from '../src/types';

function makeTile(id: string, points: number, prerequisites: string[][] = [], tier: string = 'medium'): TileDefinition {
  return {
    id,
    docId: id,
    name: `Tile ${id}`,
    description: '',
    points,
    shape: 'rectangle',
    polygonPoints: [],
    bounds: { x: 0, y: 0, width: 100, height: 100 },
    rotation: 0,
    prerequisites,
    overrides: null,
    iconUrl: null,
    wikiUrl: null,
    tier,
    category: 'pvm',
    isCensored: false,
    customStyles: null,
  };
}

function makeTeam(id: string, name: string): TeamDefinition {
  return {
    id,
    name,
    color: '#3b82f6',
    primaryColor: '#3b82f6',
    secondaryColor: '#3b82f6',
    captainId: null,
    captainName: null,
    iconUrl: null,
    bannerUrl: null,
    members: [],
    roster: [],
    createdAt: 1,
    updatedAt: 1,
  };
}

function makeProgress(
  teamId: string,
  entries: Array<{ tileId: string; status?: 'verified' | 'submitted' | 'needs_action'; completedAt: number; points?: number }>
): TeamProgress {
  const tileStates: TeamProgress['tileStates'] = {};
  for (const e of entries) {
    tileStates[e.tileId] = {
      status: e.status ?? 'verified',
      timestamp: e.completedAt,
      completedAt: e.completedAt,
      verifiedAt: e.status === 'verified' ? e.completedAt + 1000 : null,
      verifiedBy: 'Mod',
      playerIds: [],
      players: [],
      pointsAwarded: e.points ?? 1,
      evidence: [],
      evidenceUrl: null,
      submissionId: `sub_${teamId}_${e.tileId}`,
      adminFeedback: null,
    };
  }
  return {
    teamId,
    tileStates,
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
    updatedAt: Date.now(),
  };
}

describe('Configurable Ranking Slots & Tile Progression Ladder', () => {
  const raceTiles: Record<string, TileDefinition> = {
    S1: makeTile('S1', 2, []),
    S2: makeTile('S2', 2, []),
    S3: makeTile('S3', 2, []),
    T1: makeTile('T1', 3, [['S1']]),
    T3: makeTile('T3', 3, [['S3']]),
    U2: makeTile('U2', 4, [['S2']]),
    // OR-branch: V1 can be reached via T1 OR U2 OR T3
    V1: makeTile('V1', 5, [['T1'], ['U2'], ['T3']], 'master'),
    SIDE1: makeTile('SIDE1', 10, [], 'hard'),
    SIDE2: makeTile('SIDE2', 10, [], 'elite'),
  };

  const teams: Record<string, TeamDefinition> = {
    alpha: makeTeam('alpha', 'Alpha'),
    beta: makeTeam('beta', 'Beta'),
    gamma: makeTeam('gamma', 'Gamma'),
    delta: makeTeam('delta', 'Delta'),
  };

  const benisRanking = {
    ...buildRankingConfigFromPreset('tile_progression_race', true, [
      { id: 't1', label: 'Final Tile', tileIds: ['V1'] },
      { id: 't2', label: 'Tier 2', tileIds: ['U2', 'T1', 'T3'] },
      { id: 't3', label: 'Row S', tileIds: ['S1', 'S2', 'S3'] },
    ]),
  };

  it('ranks mixed podium slots sequentially with exclusion (1st & 2nd progression, 3rd+ points)', () => {
    const teamProgress: Record<string, TeamProgress> = {
      // Alpha reaches V1 with only 3 tiles (lowest points, wins 1st on Progression)
      alpha: makeProgress('alpha', [
        { tileId: 'S1', completedAt: 100 },
        { tileId: 'T1', completedAt: 200 },
        { tileId: 'V1', completedAt: 300 },
      ]),
      // Beta reaches U2 (Tier 2) at 250 -> wins 2nd on Progression (beats Gamma's T1 at 260)
      beta: makeProgress('beta', [
        { tileId: 'S2', completedAt: 110 },
        { tileId: 'U2', completedAt: 250 },
      ]),
      // Gamma reaches T1 (Tier 2) at 260 -> misses 2nd, fewer points than Delta
      gamma: makeProgress('gamma', [
        { tileId: 'S1', completedAt: 105 },
        { tileId: 'T1', completedAt: 260 },
      ]),
      // Delta never reaches Tier 2, but farms SIDE1 + SIDE2 (22 pts) -> wins 3rd on Most Points!
      delta: makeProgress('delta', [
        { tileId: 'S3', completedAt: 120 },
        { tileId: 'SIDE1', completedAt: 150 },
        { tileId: 'SIDE2', completedAt: 180 },
      ]),
    };

    const snap = buildScoreboard({
      teams,
      teamProgress,
      tiles: raceTiles,
      rules: {
        scoreOnVerifiedOnly: true,
        useTilePoints: true,
        rankingConfig: benisRanking,
      },
    });

    expect(snap.standings.map((s) => s.team.id)).toEqual(['alpha', 'beta', 'delta', 'gamma']);
    expect(snap.standings[0].rank).toBe(1);
    expect(snap.standings[0].rankedByLabel).toBe('Progression');
    expect(snap.standings[0].progressionTierLabel).toBe('Final Tile');
    expect(snap.standings[0].progressionReachedTileId).toBe('V1');

    expect(snap.standings[1].rank).toBe(2);
    expect(snap.standings[1].rankedByLabel).toBe('Progression');
    expect(snap.standings[1].progressionTierLabel).toBe('Tier 2');
    expect(snap.standings[1].progressionReachedTileId).toBe('U2');

    expect(snap.standings[2].rank).toBe(3);
    expect(snap.standings[2].rankedByLabel).toBe('Most Points');
    expect(snap.standings[2].score).toBe(22);

    // Spoiler-free summary must NOT leak progressionReachedTileId
    const summary = buildStandingsSummary({
      eventId: 'ev_benis',
      snapshot: snap,
      scoringMode: 'total_points',
    });
    expect(StandingsSummaryDocSchema.parse(summary).entries[0].progressionTierLabel).toBe('Final Tile');
    expect('progressionReachedTileId' in summary.entries[0]).toBe(false);
  });

  it('blocks out-of-order completions when prerequisites are missing or reverted, while allowing valid OR branches', () => {
    const outOfOrderStates = makeProgress('alpha', [
      { tileId: 'S2', completedAt: 100, status: 'verified' },
      { tileId: 'U2', completedAt: 200, status: 'needs_action' }, // reverted!
      { tileId: 'V1', completedAt: 300, status: 'verified' },
    ]).tileStates;

    const validIds = computeValidlyReachedTileIds({
      tileStates: outOfOrderStates,
      tiles: raceTiles,
      boards: [],
      boardScores: {},
      boardTileCounts: {},
      requireVerified: true,
    });
    expect(validIds.has('S2')).toBe(true);
    expect(validIds.has('U2')).toBe(false);
    expect(validIds.has('V1')).toBe(false);

    const ladder = evaluateTileProgressionLadder({
      progressionTiers: benisRanking.progressionTiers,
      validTileIds: validIds,
      tileStates: outOfOrderStates,
    });
    expect(ladder.progressionTierLabel).toBe('Row S');
    expect(ladder.progressionReachedTileId).toBe('S2');

    // Valid OR branch (S1 -> T1 -> V1) succeeds even though U2 is missing
    const validBranchStates = makeProgress('alpha', [
      { tileId: 'S1', completedAt: 100 },
      { tileId: 'T1', completedAt: 200 },
      { tileId: 'V1', completedAt: 300 },
    ]).tileStates;
    const branchValidIds = computeValidlyReachedTileIds({
      tileStates: validBranchStates,
      tiles: raceTiles,
      boards: [],
      boardScores: {},
      boardTileCounts: {},
      requireVerified: true,
    });
    expect(branchValidIds.has('V1')).toBe(true);

    // Cycle safety: A <-> B terminates cleanly without counting either
    const cyclicTiles = {
      A: makeTile('A', 1, [['B']]),
      B: makeTile('B', 1, [['A']]),
    };
    const cyclicStates = makeProgress('alpha', [
      { tileId: 'A', completedAt: 100 },
      { tileId: 'B', completedAt: 200 },
    ]).tileStates;
    const cyclicValid = computeValidlyReachedTileIds({
      tileStates: cyclicStates,
      tiles: cyclicTiles,
      boards: [],
      boardScores: {},
      boardTileCounts: {},
      requireVerified: true,
    });
    expect(cyclicValid.size).toBe(0);
  });

  it('supports custom per-slot tie-breakers (tier_tile_count, hard_tiles) and pre-ladder fallback', () => {
    const base = {
      score: 10,
      completedCount: 5,
      lastCompletionTime: 500,
      furthestBoardOrder: 0,
      furthestBoardScore: 0,
      furthestBoardTileCount: 0,
      finishedAt: null,
      progressionTierIndex: 1,
      progressionReachedAt: 200,
      progressionTierTileCount: 1,
      hardTilesCompleted: 0,
    };

    const moreInTier = { ...base, progressionReachedAt: 300, progressionTierTileCount: 2, id: 'b' };
    const earlierSingle = { ...base, progressionReachedAt: 150, progressionTierTileCount: 1, id: 'a' };

    const rankedByTierCount = rankStandingsWithConfig(
      [earlierSingle, moreInTier],
      {
        slots: [
          {
            metric: 'tile_progression',
            tieBreakers: ['tier_tile_count', 'earliest_time'],
          },
        ],
        remainingRule: { metric: 'tile_count' },
        progressionTiers: [],
      },
      true
    );
    expect(rankedByTierCount[0].id).toBe('b');

    // Pre-ladder fallback orders by points when nobody reached a tier yet
    const preA = { ...base, id: 'a', progressionTierIndex: null, progressionReachedAt: null, score: 12, hardTilesCompleted: 1 };
    const preB = { ...base, id: 'b', progressionTierIndex: null, progressionReachedAt: null, score: 12, hardTilesCompleted: 3 };
    const rankedHard = rankStandingsWithConfig(
      [preA, preB],
      {
        slots: [
          {
            metric: 'tile_progression',
            tieBreakers: ['earliest_time', 'hard_tiles', 'total_points'],
          },
        ],
        remainingRule: { metric: 'total_points' },
        progressionTiers: [],
      },
      true
    );
    expect(rankedHard[0].id).toBe('b');
  });

  it('maintains Cloud Functions progressionSync parity and spoiler safety', async () => {
    const store = createInMemoryProgressionStore({
      configs: {
        ev_race: {
          boardVisibility: 'private',
          scoreboardVisibility: 'public',
          useTilePoints: true,
          scoreOnVerifiedOnly: true,
          rankingConfig: benisRanking,
        },
      },
      legacyTiles: {
        ev_race: raceTiles,
      },
      teamIds: {
        ev_race: ['alpha', 'beta'],
      },
      submissions: {
        ev_race: [
          { id: 's1', teamId: 'alpha', tileId: 'S1', status: 'verified', submittedAt: 100, completedAt: 100 },
          { id: 's2', teamId: 'alpha', tileId: 'T1', status: 'verified', submittedAt: 200, completedAt: 200 },
          { id: 's3', teamId: 'alpha', tileId: 'V1', status: 'verified', submittedAt: 300, completedAt: 300 },
          { id: 's4', teamId: 'beta', tileId: 'S2', status: 'verified', submittedAt: 110, completedAt: 110 },
          { id: 's5', teamId: 'beta', tileId: 'U2', status: 'verified', submittedAt: 250, completedAt: 250 },
        ],
      },
    });

    const sync = createProgressionSyncModule(store, { now: () => 9999 });
    const fullRes = await sync.syncEventProgression('ev_race');
    expect(fullRes.skipped).toBe(false);

    const summary = store.standingsByEvent.get('ev_race')!;
    expect(summary.entries.map((e) => e.teamId)).toEqual(['alpha', 'beta']);
    expect(summary.entries[0].progressionTierLabel).toBe('Final Tile');
    expect(summary.entries[0].rankedByLabel).toBe('Progression');
    expect(summary.entries[0].hardTilesCompleted).toBe(1);
    expect('progressionReachedTileId' in summary.entries[0]).toBe(false);

    // Incremental single-team sync produces identical ranking
    const incRes = await sync.syncTeamProgression('ev_race', 'beta');
    expect(incRes.skipped).toBe(false);
    expect(store.standingsByEvent.get('ev_race')!.entries.map((e) => e.teamId)).toEqual([
      'alpha',
      'beta',
    ]);
  });

  it('rewrites and prunes rankingConfig.progressionTiers on rename_tile_id and delete_tile', () => {
    const config = buildDefaultEventConfig({
      id: 'ev_ed',
      rankingConfig: benisRanking,
    });
    let state = createBoardEditorState('ev_ed', {
      config,
      tiles: { V1: raceTiles.V1, U2: raceTiles.U2 },
      tileOrder: ['V1', 'U2'],
    });

    const renamed = applyBoardCommand(state, {
      type: 'rename_tile_id',
      oldId: 'V1',
      newId: 'FINAL',
    });
    expect(renamed.ok).toBe(true);
    state = renamed.state;
    expect(state.document.config.rankingConfig?.progressionTiers[0].tileIds).toEqual(['FINAL']);

    const deleted = applyBoardCommand(state, {
      type: 'delete_tile',
      tileId: 'FINAL',
    });
    expect(deleted.ok).toBe(true);
    expect(deleted.state.document.config.rankingConfig?.progressionTiers[0].tileIds).toEqual([]);
  });

  it('keeps legacy EventConfig without useTilePoints or rankingConfig backward-compatible (Rule 6)', () => {
    const legacyCfg = EventConfigSchema.parse({
      id: 'legacy_ev',
      scoringMode: 'tile_count',
    });
    expect(resolveUseTilePoints(legacyCfg)).toBe(false);
    expect(resolveEffectiveRankingConfig(legacyCfg).remainingRule.metric).toBe('tile_count');

    const legacyRace = EventConfigSchema.parse({
      id: 'legacy_race',
      scoringMode: 'board_race',
    });
    expect(resolveUseTilePoints(legacyRace)).toBe(true);
    expect(resolveEffectiveRankingConfig(legacyRace).remainingRule.metric).toBe(
      'board_progression'
    );
    expect(resolveShowBoardPoints(legacyRace, true)).toBe(true);
    expect(resolveShowTotalPoints(legacyRace, true)).toBe(true);
    expect(resolveShowBoardPoints(legacyRace, false)).toBe(false);
    expect(resolveShowTotalPoints(legacyRace, false)).toBe(true);
  });

  it('resolves Show Board Points / Show Total Points toggles and simplifies default tie-breakers', () => {
    const boardPtsOnlyCfg = EventConfigSchema.parse({
      id: 'ev_board_pts_only',
      useTilePoints: true,
      scoringMode: 'board_race',
      rankingConfig: {
        preset: 'board_race',
        slots: [],
        remainingRule: { metric: 'board_progression' },
        progressionTiers: [],
        showBoardPoints: true,
        showTotalPoints: false,
      },
    });
    expect(resolveShowBoardPoints(boardPtsOnlyCfg, true)).toBe(true);
    expect(resolveShowTotalPoints(boardPtsOnlyCfg, true)).toBe(false);
    expect(resolveShowBoardPoints(boardPtsOnlyCfg, false)).toBe(false);
    expect(resolveShowTotalPoints(boardPtsOnlyCfg, false)).toBe(true);

    expect(
      getDefaultTieBreakers('board_progression', true, {
        showBoardPoints: true,
        showTotalPoints: false,
      })
    ).toEqual([
      'furthest_board_points',
      'furthest_board_tiles',
      'last_completion_time',
    ]);

    expect(
      getDefaultTieBreakers('board_progression', true, {
        showBoardPoints: false,
        showTotalPoints: false,
      })
    ).toEqual(['furthest_board_tiles', 'tile_count', 'last_completion_time']);

    expect(
      getDefaultTieBreakers('tile_progression', true, {
        showBoardPoints: true,
        showTotalPoints: false,
      })
    ).toEqual(['earliest_time', 'tile_count', 'last_completion_time']);

    // When showTotalPoints is false and board metrics tie, fallback uses tile count (not total score)
    const ranked = rankStandingsWithConfig(
      [
        {
          id: 'high_total',
          score: 999,
          completedCount: 5,
          lastCompletionTime: 200,
          furthestBoardOrder: 2,
          furthestBoardScore: 10,
          furthestBoardTileCount: 3,
          finishedAt: null,
        },
        {
          id: 'more_tiles',
          score: 50,
          completedCount: 8,
          lastCompletionTime: 200,
          furthestBoardOrder: 2,
          furthestBoardScore: 10,
          furthestBoardTileCount: 3,
          finishedAt: null,
        },
      ],
      boardPtsOnlyCfg.rankingConfig!,
      true
    );
    expect(ranked.map((r) => r.id)).toEqual(['more_tiles', 'high_total']);
  });

  it('extracts per-board point and tile thresholds from next board unlock and race finish conditions', () => {
    const boards = [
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
        id: 'shrimp',
        order: 1,
        title: 'Shrimp',
        hideTitleUntilUnlocked: false,
        coverImageUrl: null,
        censoredBoardImageUrl: null,
        unlockConditions: [
          {
            allOf: [
              { type: 'tile' as const, tileId: 'P1' },
              { type: 'board_points' as const, boardIds: ['plankton'], minPoints: 10 },
            ],
          },
        ],
      },
      {
        id: 'krillion',
        order: 2,
        title: 'One in a Krillion',
        hideTitleUntilUnlocked: false,
        coverImageUrl: null,
        censoredBoardImageUrl: null,
        unlockConditions: [
          {
            allOf: [{ type: 'board_tiles' as const, boardIds: ['shrimp'], minTiles: 4 }],
          },
        ],
      },
    ];

    const raceFinishConditions = [
      {
        allOf: [
          { type: 'tile' as const, tileId: 'O16' },
          { type: 'board_points' as const, boardIds: ['krillion'], minPoints: 100 },
        ],
      },
    ];

    expect(
      resolveBoardProgressTarget({
        boardId: 'plankton',
        boards,
        raceFinishConditions,
        useTilePoints: true,
      })
    ).toEqual({ kind: 'points', target: 10, source: 'next_board' });

    expect(
      resolveBoardProgressTarget({
        boardId: 'shrimp',
        boards,
        raceFinishConditions,
        useTilePoints: true,
      })
    ).toEqual({ kind: 'tiles', target: 4, source: 'next_board' });

    expect(
      resolveBoardProgressTarget({
        boardId: 'krillion',
        boards,
        raceFinishConditions,
        useTilePoints: true,
      })
    ).toEqual({ kind: 'points', target: 100, source: 'race_finish' });

    expect(
      resolveBoardProgressTarget({
        boardId: 'krillion',
        boards,
        raceFinishConditions: [],
        useTilePoints: true,
      })
    ).toBeNull();
  });
});
