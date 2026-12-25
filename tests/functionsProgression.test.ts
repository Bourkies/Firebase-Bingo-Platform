import { describe, it, expect } from 'vitest';
import {
  createInMemoryProgressionStore,
  createProgressionSyncModule,
  hasManualAccessOverridesChanged,
  hasProgressionConfigChanged,
} from '../functions/src/core/progressionSync';
import type { BoardIndexEntryLike } from '../functions/src/shared/progression';

const makeBoards = (): BoardIndexEntryLike[] => [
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
      {
        allOf: [
          { type: 'board_points', boardIds: ['plankton'], minPoints: 10 },
          { type: 'tile', tileId: 'P_DESCENT' },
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
        allOf: [
          { type: 'board_points', boardIds: ['too_clever'], minPoints: 15 },
          { type: 'tile', tileId: 'T_DESCENT' },
        ],
      },
    ],
  },
];

describe('Cloud Functions Progression Sync Core', () => {
  it('syncs K\'rillion board unlocks, auto-bonus, verified gating, live re-locks, and spoiler-free standings', async () => {
    const store = createInMemoryProgressionStore({
      configs: {
        ev_k: {
          scoringMode: 'board_race',
          scoreOnVerifiedOnly: true,
          boardUnlockOnVerifiedOnly: true,
          boards: makeBoards(),
          raceFinishConditions: [
            {
              allOf: [{ type: 'tile', tileId: 'K_FINISH' }],
            },
          ],
        },
      },
      boards: {
        ev_k: [
          {
            id: 'plankton',
            order: 0,
            tiles: {
              P1: { id: 'P1', name: 'P1', points: 6 },
              P2: { id: 'P2', name: 'P2', points: 4 },
              P_DESCENT: { id: 'P_DESCENT', name: 'Begin Descent', points: 0 },
              P_BONUS: {
                id: 'P_BONUS',
                name: 'Full Board Bonus',
                points: 5,
                isBonusTile: true,
                autoCompleteOnUnlock: true,
                unlockConditions: [
                  { allOf: [{ type: 'all_standard_tiles', boardId: 'plankton' }] },
                ],
              },
            },
          },
          {
            id: 'too_clever',
            order: 1,
            tiles: {
              T1: { id: 'T1', name: 'T1', points: 15 },
              T_DESCENT: { id: 'T_DESCENT', name: 'Descend', points: 0 },
            },
          },
          {
            id: 'krillion',
            order: 2,
            tiles: {
              K_FINISH: { id: 'K_FINISH', name: 'Finish', points: 0 },
            },
          },
        ],
      },
      teamIds: { ev_k: ['team_a', 'team_b', 'team_c'] },
      submissions: {
        ev_k: [
          // team_a: verified Plankton + P_DESCENT -> unlocks too_clever + auto bonus (+5)
          { id: 'a1', teamId: 'team_a', tileId: 'P1', status: 'verified', submittedAt: 100, completedAt: 100 },
          { id: 'a2', teamId: 'team_a', tileId: 'P2', status: 'verified', submittedAt: 200, completedAt: 200 },
          { id: 'a3', teamId: 'team_a', tileId: 'P_DESCENT', status: 'verified', submittedAt: 300, completedAt: 300 },
          // team_b: unverified P_DESCENT -> CANNOT unlock too_clever
          { id: 'b1', teamId: 'team_b', tileId: 'P1', status: 'verified', submittedAt: 100, completedAt: 100 },
          { id: 'b2', teamId: 'team_b', tileId: 'P2', status: 'verified', submittedAt: 200, completedAt: 200 },
          { id: 'b3', teamId: 'team_b', tileId: 'P_DESCENT', status: 'submitted', submittedAt: 300, completedAt: 300 },
        ],
      },
      adjustments: {
        ev_k: [
          { id: 'adj1', teamId: 'team_c', scope: 'board', boardId: 'plankton', delta: 8, createdAt: 400 },
        ],
      },
      teamAccess: {
        ev_k: {
          // team_c has manual override unlocking too_clever and locking nothing
          team_c: {
            teamId: 'team_c',
            unlockedBoardIds: ['plankton'],
            manualUnlockedBoardIds: ['too_clever'],
            manualLockedBoardIds: [],
            updatedAt: 1,
          },
        },
      },
    });

    const sync = createProgressionSyncModule(store, { now: () => 5000 });
    const result = await sync.syncEventProgression('ev_k');

    expect(result).toEqual({
      skipped: false,
      teamAccessUpdatedCount: 3,
      standingsCount: 3,
      scoringMode: 'board_race',
    });

    const access = store.teamAccessByEvent.get('ev_k')!;
    expect(access.team_a.unlockedBoardIds).toEqual(['plankton', 'too_clever']);
    expect(access.team_b.unlockedBoardIds).toEqual(['plankton']);
    expect(access.team_c.unlockedBoardIds).toEqual(['plankton', 'too_clever']);
    expect(access.team_c.manualUnlockedBoardIds).toEqual(['too_clever']);

    const summary = store.standingsByEvent.get('ev_k')!;
    expect(summary.eventId).toBe('ev_k');
    expect(summary.scoringMode).toBe('board_race');
    expect(summary.entries.map((e) => e.teamId)).toEqual(['team_a', 'team_c', 'team_b']);
    expect(summary.entries[0].score).toBe(15);
    expect(summary.entries[0].bonusTileScore).toBe(5);
    expect(summary.entries[1].adjustmentScore).toBe(8);
    expect('tileStates' in summary.entries[0]).toBe(false);

    // Re-running with zero state changes skips writing unchanged teamAccess docs
    const writesBefore = store.teamAccessWrites;
    const secondRun = await sync.syncEventProgression('ev_k');
    expect(secondRun).toEqual({
      skipped: false,
      teamAccessUpdatedCount: 0,
      standingsCount: 3,
      scoringMode: 'board_race',
    });
    expect(store.teamAccessWrites).toBe(writesBefore);
  });

  it('prevents infinite loops with hasManualAccessOverridesChanged and detects progression config changes', () => {
    expect(
      hasManualAccessOverridesChanged(
        {
          unlockedBoardIds: ['plankton'],
          manualUnlockedBoardIds: ['too_clever'],
          manualLockedBoardIds: [],
          updatedAt: 100,
        },
        {
          unlockedBoardIds: ['plankton', 'too_clever'],
          manualUnlockedBoardIds: ['too_clever'],
          manualLockedBoardIds: [],
          updatedAt: 200,
        }
      )
    ).toBe(false);

    expect(
      hasManualAccessOverridesChanged(
        { manualUnlockedBoardIds: [], manualLockedBoardIds: [] },
        { manualUnlockedBoardIds: [], manualLockedBoardIds: ['too_clever'] }
      )
    ).toBe(true);

    expect(
      hasProgressionConfigChanged(
        { pageTitle: 'A', scoringMode: 'total_points' },
        { pageTitle: 'B', scoringMode: 'total_points' }
      )
    ).toBe(false);

    expect(
      hasProgressionConfigChanged(
        { scoringMode: 'total_points' },
        { scoringMode: 'board_race' }
      )
    ).toBe(true);
  });

  it('skips archived events without writing anything', async () => {
    const store = createInMemoryProgressionStore({
      eventStatus: { ev_arch: 'archived' },
      configs: { ev_arch: { scoringMode: 'total_points' } },
      teamIds: { ev_arch: ['t1'] },
    });

    const sync = createProgressionSyncModule(store);
    const res = await sync.syncEventProgression('ev_arch');
    expect(res).toEqual({ skipped: true, reason: 'archived' });
    expect(store.commitCount).toBe(0);
  });

  it('falls back to legacy board/tiles when boards subcollection is empty', async () => {
    const store = createInMemoryProgressionStore({
      configs: {
        ev_legacy: {
          boardTitle: 'Legacy Board',
          scoringMode: 'total_points',
          scoreOnVerifiedOnly: true,
        },
      },
      legacyTiles: {
        ev_legacy: {
          L1: { id: 'L1', name: 'Tile 1', points: 7 },
        },
      },
      teamIds: { ev_legacy: ['t1'] },
      submissions: {
        ev_legacy: [
          { id: 's1', teamId: 't1', tileId: 'L1', status: 'verified', submittedAt: 100, completedAt: 100 },
        ],
      },
    });

    const sync = createProgressionSyncModule(store, { now: () => 200 });
    const res = await sync.syncEventProgression('ev_legacy');
    expect(res.skipped).toBe(false);
    const summary = store.standingsByEvent.get('ev_legacy')!;
    expect(summary.entries[0].score).toBe(7);
    expect(summary.entries[0].completedCount).toBe(1);
  });
});
