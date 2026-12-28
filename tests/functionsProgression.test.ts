import { describe, it, expect } from 'vitest';
import type * as admin from 'firebase-admin';
import {
  buildScoreboard,
  buildStandingsSummary,
  buildTeamProgress,
} from '../src/domain/scoring';
import type {
  EventConfig,
  Submission,
  TeamDefinition,
  TileDefinition,
} from '../src/types';
import { createFirebaseAdminProgressionStore } from '../functions/src/adapters/progressionAdmin';
import {
  createInMemoryProgressionStore,
  createProgressionSyncModule,
  hasManualAccessOverridesChanged,
  hasProgressionBoardDocChanged,
  hasProgressionConfigChanged,
  isLegacyImportedSubmission,
  needsServerProgressionSync,
  needsStandingsSummarySync,
  shouldRunAdjustmentProgressionSync,
  shouldRunSubmissionProgressionSync,
} from '../functions/src/core/progressionSync';
import {
  redactStandingsSummaryForVisibility,
  type BoardIndexEntryLike,
} from '../functions/src/shared/progression';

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
          boardVisibility: 'private',
          scoreboardVisibility: 'public',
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

    expect(
      hasProgressionConfigChanged(
        { boardVisibility: 'public', scoreboardVisibility: 'public' },
        { boardVisibility: 'private', scoreboardVisibility: 'public' }
      )
    ).toBe(true);

    expect(
      hasProgressionConfigChanged(
        { boardVisibility: 'private', scoreboardVisibility: 'own_team_only' },
        { boardVisibility: 'private', scoreboardVisibility: 'members_only' }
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
          boardVisibility: 'private',
          scoreboardVisibility: 'public',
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

  it('guards onSubmissionWritten against legacy imports, drafts, and metadata-only edits', () => {
    // Empty create/delete
    expect(shouldRunSubmissionProgressionSync(null, null)).toBe(false);

    // Legacy import creates (submittedBy.uid or history[0].action)
    const legacyByUid = {
      teamId: 't1',
      tileId: 'A1',
      status: 'verified',
      isArchived: false,
      submittedAt: 100,
      completedAt: 100,
      submittedBy: { uid: 'legacy_zezima', discordId: 'legacy_zezima' },
    };
    const legacyByHistory = {
      teamId: 't1',
      tileId: 'A2',
      status: 'verified',
      isArchived: false,
      submittedAt: 100,
      completedAt: 100,
      submittedBy: { uid: 'discord_123', discordId: '123' },
      history: [{ action: 'Legacy Import', actorId: 'legacy_import' }],
    };
    expect(isLegacyImportedSubmission(legacyByUid)).toBe(true);
    expect(isLegacyImportedSubmission(legacyByHistory)).toBe(true);
    expect(shouldRunSubmissionProgressionSync(null, legacyByUid)).toBe(false);
    expect(shouldRunSubmissionProgressionSync(null, legacyByHistory)).toBe(false);

    // Subsequent admin review / archive edit of a legacy submission DOES run
    expect(
      shouldRunSubmissionProgressionSync(legacyByUid, {
        ...legacyByUid,
        status: 'rejected',
      })
    ).toBe(true);
    expect(
      shouldRunSubmissionProgressionSync(legacyByUid, {
        ...legacyByUid,
        isArchived: true,
      })
    ).toBe(true);

    // Identical re-import overwrite skips
    expect(
      shouldRunSubmissionProgressionSync(legacyByUid, { ...legacyByUid })
    ).toBe(false);

    // Equivalent Timestamp-like objects vs numbers do not trigger false diffs
    expect(
      shouldRunSubmissionProgressionSync(
        {
          teamId: 't1',
          tileId: 'A1',
          status: 'verified',
          isArchived: false,
          submittedAt: 1000,
          completedAt: 2000,
          reviewedAt: 3000,
        },
        {
          teamId: 't1',
          tileId: 'A1',
          status: 'verified',
          isArchived: false,
          submittedAt: { toMillis: () => 1000 },
          completedAt: { seconds: 2, nanoseconds: 0 },
          reviewedAt: { toMillis: () => 3000 },
          notes: 'Updated notes only',
        }
      )
    ).toBe(false);

    // Draft-only creates/edits/deletes skip
    const draft = {
      teamId: 't1',
      tileId: 'A1',
      status: 'partially_complete',
      isArchived: false,
      submittedAt: 100,
    };
    expect(shouldRunSubmissionProgressionSync(null, draft)).toBe(false);
    expect(
      shouldRunSubmissionProgressionSync(draft, { ...draft, submittedAt: 200 })
    ).toBe(false);
    expect(shouldRunSubmissionProgressionSync(draft, null)).toBe(false);

    // Real creates, status transitions, completedAt changes, and deletes run
    const submitted = {
      teamId: 't1',
      tileId: 'A1',
      status: 'submitted',
      isArchived: false,
      submittedAt: 100,
      completedAt: 100,
    };
    expect(shouldRunSubmissionProgressionSync(null, submitted)).toBe(true);
    expect(shouldRunSubmissionProgressionSync(draft, submitted)).toBe(true);
    expect(
      shouldRunSubmissionProgressionSync(submitted, { ...submitted, completedAt: 150 })
    ).toBe(true);
    expect(shouldRunSubmissionProgressionSync(submitted, null)).toBe(true);
  });

  it('guards onAdjustmentWritten against already-revoked and no-op updates', () => {
    const active = {
      teamId: 't1',
      scope: 'event',
      boardId: null,
      delta: 5,
      createdAt: 1000,
      isRevoked: false,
    };
    const revoked = { ...active, isRevoked: true };

    expect(shouldRunAdjustmentProgressionSync(null, null)).toBe(false);
    expect(shouldRunAdjustmentProgressionSync(null, revoked)).toBe(false);
    expect(shouldRunAdjustmentProgressionSync(revoked, null)).toBe(false);
    expect(shouldRunAdjustmentProgressionSync(revoked, { ...revoked })).toBe(false);
    expect(
      shouldRunAdjustmentProgressionSync(active, { ...active, reason: 'typo fix' })
    ).toBe(false);

    expect(shouldRunAdjustmentProgressionSync(null, active)).toBe(true);
    expect(shouldRunAdjustmentProgressionSync(active, revoked)).toBe(true);
    expect(
      shouldRunAdjustmentProgressionSync(active, { ...active, delta: 10 })
    ).toBe(true);
    expect(shouldRunAdjustmentProgressionSync(active, null)).toBe(true);
  });

  it('short-circuits single-board public and own-team-only private events before reading submissions', async () => {
    const publicSingleBoard = {
      boardTitle: 'Single Public',
      boardVisibility: 'public' as const,
      scoreboardVisibility: 'public' as const,
    };
    const privateOwnTeamOnly = {
      boardTitle: 'Single Private Own Team',
      boardVisibility: 'private' as const,
      scoreboardVisibility: 'own_team_only' as const,
    };
    const privateStandingsOnly = {
      boardTitle: 'Single Private Standings',
      boardVisibility: 'private' as const,
      scoreboardVisibility: 'public' as const,
    };
    const multiBoardPublic = {
      boardTitle: 'Multi',
      boardVisibility: 'public' as const,
      boards: makeBoards(),
    };

    expect(needsServerProgressionSync(publicSingleBoard)).toBe(false);
    expect(needsServerProgressionSync(privateOwnTeamOnly)).toBe(false);
    expect(needsServerProgressionSync(privateStandingsOnly)).toBe(true);
    expect(needsServerProgressionSync(multiBoardPublic)).toBe(true);

    const store = createInMemoryProgressionStore({
      configs: {
        ev_pub: publicSingleBoard,
        ev_priv_own: privateOwnTeamOnly,
      },
      teamIds: {
        ev_pub: ['t1'],
        ev_priv_own: ['t1'],
      },
      submissions: {
        ev_pub: [
          { id: 's1', teamId: 't1', tileId: 'A1', status: 'verified', submittedAt: 100 },
        ],
        ev_priv_own: [
          { id: 's2', teamId: 't1', tileId: 'A1', status: 'verified', submittedAt: 100 },
        ],
      },
    });

    const sync = createProgressionSyncModule(store);
    expect(await sync.syncEventProgression('ev_pub')).toEqual({
      skipped: true,
      reason: 'not_required',
    });
    expect(await sync.syncEventProgression('ev_priv_own')).toEqual({
      skipped: true,
      reason: 'not_required',
    });
    expect(store.fullSubmissionListReads).toBe(0);
    expect(store.teamSubmissionListReads).toBe(0);
    expect(store.commitCount).toBe(0);
  });

  it('bootstraps via full sync when standings summary is missing, then performs team-scoped syncs', async () => {
    const submissions = [
      { id: 'a1', teamId: 'team_a', tileId: 'P1', status: 'verified', submittedAt: 100, completedAt: 100 },
      { id: 'b1', teamId: 'team_b', tileId: 'P1', status: 'verified', submittedAt: 100, completedAt: 100 },
    ];
    const store = createInMemoryProgressionStore({
      configs: {
        ev_scoped: {
          boardVisibility: 'private',
          scoreboardVisibility: 'public',
          scoringMode: 'total_points',
          scoreOnVerifiedOnly: true,
          boardUnlockOnVerifiedOnly: true,
          boards: makeBoards(),
        },
      },
      boards: {
        ev_scoped: [
          {
            id: 'plankton',
            order: 0,
            tiles: {
              P1: { id: 'P1', name: 'P1', points: 6 },
              P2: { id: 'P2', name: 'P2', points: 4 },
              P_DESCENT: { id: 'P_DESCENT', name: 'Begin Descent', points: 0 },
            },
          },
          {
            id: 'too_clever',
            order: 1,
            tiles: {
              T1: { id: 'T1', name: 'T1', points: 15 },
            },
          },
        ],
      },
      teamIds: { ev_scoped: ['team_a', 'team_b'] },
      submissions: { ev_scoped: submissions },
    });

    const sync = createProgressionSyncModule(store, { now: () => 5000 });

    // First call bootstraps standings/summary via full sync
    const bootstrap = await sync.syncTeamProgression('ev_scoped', 'team_a');
    expect(bootstrap.skipped).toBe(false);
    expect(store.fullSubmissionListReads).toBe(1);
    expect(store.teamSubmissionListReads).toBe(0);

    // Mutate team_b so it overtakes team_a and unlocks too_clever
    submissions.push(
      { id: 'b2', teamId: 'team_b', tileId: 'P2', status: 'verified', submittedAt: 200, completedAt: 200 },
      { id: 'b3', teamId: 'team_b', tileId: 'P_DESCENT', status: 'verified', submittedAt: 300, completedAt: 300 }
    );

    const targeted = await sync.syncTeamProgression('ev_scoped', 'team_b');
    expect(targeted).toEqual({
      skipped: false,
      teamAccessUpdatedCount: 1,
      standingsCount: 2,
      scoringMode: 'total_points',
    });
    expect(store.fullSubmissionListReads).toBe(1);
    expect(store.teamSubmissionListReads).toBe(1);

    const access = store.teamAccessByEvent.get('ev_scoped')!;
    expect(access.team_b.unlockedBoardIds).toEqual(['plankton', 'too_clever']);
    expect(access.team_a.unlockedBoardIds).toEqual(['plankton']);

    const summary = store.standingsByEvent.get('ev_scoped')!;
    expect(summary.entries.map((e) => ({ teamId: e.teamId, rank: e.rank, score: e.score }))).toEqual([
      { teamId: 'team_b', rank: 1, score: 10 },
      { teamId: 'team_a', rank: 2, score: 6 },
    ]);
  });

  it('skips cosmetic board edits in hasProgressionBoardDocChanged and detects progression edits', () => {
    const baseBoard = {
      id: 'board_1',
      order: 0,
      title: 'Plankton',
      boardImageUrl: 'https://example.com/b1.png',
      virtualWidth: 3000,
      virtualHeight: 2000,
      tileOrder: ['T1', 'T2'],
      updatedAt: 1000,
      tiles: {
        T1: {
          id: 'T1',
          name: 'Original Name',
          description: 'Original Desc',
          points: 2,
          boardId: 'board_1',
          tier: 'medium',
          bounds: { x: 100, y: 100, width: 200, height: 200 },
          shape: 'hexagon',
          rotation: 0,
          polygonPoints: [],
          prerequisites: [],
          overrides: null,
          iconUrl: null,
          wikiUrl: null,
        },
        T2: {
          id: 'T2',
          name: 'Gate',
          points: 5,
          boardId: 'board_1',
          tier: 'hard',
          prerequisites: [{ reqs: ['T1'] }],
          isBonusTile: false,
          autoCompleteOnUnlock: false,
        },
      },
    };

    // Cosmetic edits (name, description, bounds, artwork, tileOrder, updatedAt) must NOT re-sync
    const cosmeticEdit = {
      ...baseBoard,
      title: 'Plankton Renamed',
      boardImageUrl: 'https://example.com/b1-new.png',
      virtualWidth: 3200,
      tileOrder: ['T2', 'T1'],
      updatedAt: 9999,
      tiles: {
        T1: {
          ...baseBoard.tiles.T1,
          name: 'Renamed Tile',
          description: 'New markdown **rules**',
          bounds: { x: 150, y: 200, width: 220, height: 220 },
          shape: 'rectangle',
          rotation: 15,
          iconUrl: 'https://example.com/icon.png',
          wikiUrl: 'https://oldschool.runescape.wiki/w/Zulrah',
        },
        T2: baseBoard.tiles.T2,
      },
    };
    expect(hasProgressionBoardDocChanged(baseBoard, cosmeticEdit)).toBe(false);

    // Same prerequisites represented as raw string[][] vs Firestore { reqs } must NOT re-sync
    const rawPrereqShape = {
      ...baseBoard,
      tiles: {
        ...baseBoard.tiles,
        T2: { ...baseBoard.tiles.T2, prerequisites: [['T1']] },
      },
    };
    expect(hasProgressionBoardDocChanged(baseBoard, rawPrereqShape)).toBe(false);

    // Create / delete / empty
    expect(hasProgressionBoardDocChanged(null, null)).toBe(false);
    expect(hasProgressionBoardDocChanged(null, baseBoard)).toBe(true);
    expect(hasProgressionBoardDocChanged(baseBoard, null)).toBe(true);

    // Order change
    expect(hasProgressionBoardDocChanged(baseBoard, { ...baseBoard, order: 1 })).toBe(true);

    // Tile added/removed
    expect(
      hasProgressionBoardDocChanged(baseBoard, {
        ...baseBoard,
        tiles: { T1: baseBoard.tiles.T1 },
      })
    ).toBe(true);

    // Progression-relevant field changes
    expect(
      hasProgressionBoardDocChanged(baseBoard, {
        ...baseBoard,
        tiles: {
          ...baseBoard.tiles,
          T1: { ...baseBoard.tiles.T1, points: 3 },
        },
      })
    ).toBe(true);
    expect(
      hasProgressionBoardDocChanged(baseBoard, {
        ...baseBoard,
        tiles: {
          ...baseBoard.tiles,
          T1: { ...baseBoard.tiles.T1, tier: 'elite' },
        },
      })
    ).toBe(true);
    expect(
      hasProgressionBoardDocChanged(baseBoard, {
        ...baseBoard,
        tiles: {
          ...baseBoard.tiles,
          T2: { ...baseBoard.tiles.T2, prerequisites: [] },
        },
      })
    ).toBe(true);
    expect(
      hasProgressionBoardDocChanged(baseBoard, {
        ...baseBoard,
        tiles: {
          ...baseBoard.tiles,
          T2: { ...baseBoard.tiles.T2, isBonusTile: true, autoCompleteOnUnlock: true },
        },
      })
    ).toBe(true);
  });

  it('redacts standings/summary server-side for visibilityConfig and falls back to full sync when redacted', async () => {
    expect(
      hasProgressionConfigChanged(
        { boardVisibility: 'private', visibilityConfig: { showRivalStage: true } },
        { boardVisibility: 'private', visibilityConfig: { showRivalStage: false } }
      )
    ).toBe(true);

    const sampleEntries = [
      {
        teamId: 't1',
        rank: 1,
        score: 20,
        completedCount: 5,
        furthestBoardId: 'too_clever',
        furthestBoardOrder: 1,
        furthestBoardScore: 8,
        furthestBoardTileCount: 2,
        finishedAt: 5000,
        lastCompletionTime: 5000,
        boardScores: { plankton: 12, too_clever: 8 },
        boardTileCounts: { plankton: 3, too_clever: 2 },
        bonusTileScore: 2,
        adjustmentScore: 1,
      },
      {
        teamId: 't4',
        rank: 4,
        score: 4,
        completedCount: 1,
        furthestBoardId: 'plankton',
        furthestBoardOrder: 0,
        furthestBoardScore: 4,
        furthestBoardTileCount: 1,
        finishedAt: null,
        lastCompletionTime: 3000,
        boardScores: { plankton: 4 },
        boardTileCounts: { plankton: 1 },
        bonusTileScore: 0,
        adjustmentScore: 0,
      },
    ];

    const redacted = redactStandingsSummaryForVisibility(sampleEntries, {
      showRivalStage: false,
      showRivalScores: false,
      standingsScope: 'top_3',
    });
    expect(redacted).toHaveLength(1);
    expect(redacted[0]).toMatchObject({
      teamId: 't1',
      rank: 1,
      score: 0,
      completedCount: 0,
      furthestBoardId: null,
      furthestBoardOrder: 0,
      furthestBoardScore: 0,
      finishedAt: null,
      boardScores: {},
      boardTileCounts: {},
    });

    const store = createInMemoryProgressionStore({
      configs: {
        ev_red: {
          boardTitle: 'Redacted Race',
          boardVisibility: 'private',
          scoreboardVisibility: 'public',
          visibilityConfig: {
            showRivalStage: false,
            showRivalScores: true,
            standingsScope: 'top_3',
          },
          boards: makeBoards(),
        },
      },
      teamIds: { ev_red: ['t1', 't2', 't3', 't4'] },
      legacyTiles: {
        ev_red: {
          A1: { id: 'A1', boardId: 'plankton', points: 5, prerequisites: [] },
        },
      },
      submissions: {
        ev_red: [
          { id: 's1', teamId: 't1', tileId: 'A1', status: 'verified', submittedAt: 100 },
        ],
      },
    });
    const sync = createProgressionSyncModule(store, { now: () => 999 });
    await sync.syncEventProgression('ev_red');
    expect(store.standingsByEvent.get('ev_red')?.updatedAt).toBe(999);
    expect(store.standingsByEvent.get('ev_red')?.entries).toHaveLength(3);
    expect(store.standingsByEvent.get('ev_red')?.entries[0].furthestBoardId).toBeNull();

    // Calling syncTeamProgression while redacted must fall back to full event sync
    // without re-reading config/main
    const readsBefore = store.fullSubmissionListReads;
    const configReadsBefore = store.configReads;
    await sync.syncTeamProgression('ev_red', 't1');
    expect(store.fullSubmissionListReads).toBe(readsBefore + 1);
    expect(store.configReads).toBe(configReadsBefore + 1);
  });

  it('skips standings/summary reads/writes on public multi-board events and skips verified-only non-verified submission edits', async () => {
    const store = createInMemoryProgressionStore({
      configs: {
        ev_pub_mb: {
          boardVisibility: 'public',
          scoreboardVisibility: 'public',
          scoringMode: 'board_race',
          scoreOnVerifiedOnly: true,
          boardUnlockOnVerifiedOnly: true,
          boards: makeBoards(),
        },
      },
      boards: {
        ev_pub_mb: [
          {
            id: 'plankton',
            order: 0,
            tiles: {
              P1: { id: 'P1', name: 'P1', points: 10 },
              P_DESCENT: { id: 'P_DESCENT', name: 'Descent', points: 0 },
            },
          },
          {
            id: 'too_clever',
            order: 1,
            tiles: { T1: { id: 'T1', name: 'T1', points: 5 } },
          },
        ],
      },
      teamIds: { ev_pub_mb: ['team_a'] },
      submissions: {
        ev_pub_mb: [
          { id: 's1', teamId: 'team_a', tileId: 'P1', status: 'verified', submittedAt: 100 },
          { id: 's2', teamId: 'team_a', tileId: 'P_DESCENT', status: 'verified', submittedAt: 200 },
        ],
      },
    });

    const sync = createProgressionSyncModule(store, { now: () => 1234 });

    // Verified-only short-circuit skips submitted <-> needs_action with 0 submission reads
    const skipped = await sync.syncTeamProgression('ev_pub_mb', 'team_a', {
      submissionHint: { beforeStatus: 'submitted', afterStatus: 'needs_action' },
    });
    expect(skipped).toEqual({ skipped: true, reason: 'not_required' });
    expect(store.teamSubmissionListReads).toBe(0);
    expect(store.commitCount).toBe(0);

    // Real verified submission updates teamAccess ONLY (never standings/summary)
    const updated = await sync.syncTeamProgression('ev_pub_mb', 'team_a', {
      submissionHint: { beforeStatus: 'submitted', afterStatus: 'verified' },
    });
    expect(updated).toEqual({
      skipped: false,
      teamAccessUpdatedCount: 1,
      standingsCount: 0,
      scoringMode: 'board_race',
    });
    expect(store.teamAccessWrites).toBe(1);
    expect(store.standingsWrites).toBe(0);
    expect(store.teamAccessByEvent.get('ev_pub_mb')?.team_a.unlockedBoardIds).toEqual([
      'plankton',
      'too_clever',
    ]);

    // Repeating with unchanged unlocks skips commit completely
    const commitsBefore = store.commitCount;
    const noop = await sync.syncTeamProgression('ev_pub_mb', 'team_a');
    expect(noop.skipped).toBe(false);
    expect(store.commitCount).toBe(commitsBefore);
  });

  it('skips draft multi-board events with 0 teams', async () => {
    const store = createInMemoryProgressionStore({
      eventStatus: { ev_draft: 'draft' },
      configs: {
        ev_draft: {
          boardVisibility: 'public',
          boards: makeBoards(),
        },
      },
      teamIds: { ev_draft: [] },
    });

    const sync = createProgressionSyncModule(store);
    const res = await sync.syncEventProgression('ev_draft');
    expect(res).toEqual({ skipped: true, reason: 'not_required' });
    expect(store.fullSubmissionListReads).toBe(0);
    expect(store.commitCount).toBe(0);
  });

  it('keeps members_only board visibility out of standings/summary and syncs teamAccess only for multi-board', () => {
    const membersOnlyDefault = {
      boardTitle: 'Members Single',
      boardVisibility: 'members_only' as const,
    };
    const membersOnlyOwnTeam = {
      boardTitle: 'Members Own Team',
      boardVisibility: 'members_only' as const,
      scoreboardVisibility: 'own_team_only' as const,
    };
    const membersOnlyPublic = {
      boardTitle: 'Members Public Scoreboard',
      boardVisibility: 'members_only' as const,
      scoreboardVisibility: 'public' as const,
    };
    const membersOnlyExplicit = {
      boardTitle: 'Members Explicit',
      boardVisibility: 'members_only' as const,
      scoreboardVisibility: 'members_only' as const,
    };
    const membersOnlyMultiBoard = {
      boardTitle: 'Members Multi',
      boardVisibility: 'members_only' as const,
      boards: makeBoards(),
    };

    expect(needsStandingsSummarySync(membersOnlyDefault)).toBe(false);
    expect(needsStandingsSummarySync(membersOnlyOwnTeam)).toBe(false);
    expect(needsStandingsSummarySync(membersOnlyPublic)).toBe(false);
    expect(needsStandingsSummarySync(membersOnlyExplicit)).toBe(false);
    expect(needsStandingsSummarySync(membersOnlyMultiBoard)).toBe(false);

    expect(needsServerProgressionSync(membersOnlyDefault)).toBe(false);
    expect(needsServerProgressionSync(membersOnlyOwnTeam)).toBe(false);
    expect(needsServerProgressionSync(membersOnlyPublic)).toBe(false);
    expect(needsServerProgressionSync(membersOnlyExplicit)).toBe(false);
    expect(needsServerProgressionSync(membersOnlyMultiBoard)).toBe(true);
  });

  it('preserves members_only boardVisibility, decodes timestamp shapes, and restores prerequisites in progressionAdmin', async () => {
    const configData: Record<string, unknown> = {
      boardTitle: 'Clan Members Board',
      boardVisibility: 'members_only',
      scoreboardVisibility: 'members_only',
      scoringMode: 'total_points',
      scoreOnVerifiedOnly: true,
    };
    const boardDocs = [
      {
        id: 'board_1',
        data: () => ({
          order: 0,
          tiles: {
            T1: {
              id: 'T1',
              name: 'Tile 1',
              points: 5,
              prerequisites: [{ reqs: ['T0'] }, ['T_ALT']],
            },
          },
        }),
      },
    ];
    const submissionDocs = [
      {
        id: 'sub_1',
        data: () => ({
          teamId: 'team_a',
          tileId: 'T1',
          status: 'verified',
          submittedAt: { seconds: 100, nanoseconds: 500_000_000 },
          completedAt: { toMillis: () => 250_000 },
          reviewedAt: { seconds: 300, nanoseconds: 0 },
          isArchived: false,
        }),
      },
    ];
    const teamAccessData: Record<string, unknown> = {
      unlockedBoardIds: ['board_1'],
      manualUnlockedBoardIds: [],
      manualLockedBoardIds: [],
      updatedAt: { seconds: 42, nanoseconds: 250_000_000 },
    };

    const fakeDb = {
      collection: (colName: string) => ({
        doc: () => ({
          collection: (subName: string) => {
            if (subName === 'config') {
              return {
                doc: () => ({
                  get: async () => ({ exists: true, data: () => configData }),
                }),
              };
            }
            if (subName === 'boards') {
              return {
                get: async () => ({ docs: boardDocs }),
              };
            }
            if (subName === 'submissions') {
              return {
                where: () => ({
                  get: async () => ({ docs: submissionDocs }),
                }),
              };
            }
            if (subName === 'teamAccess') {
              return {
                doc: (docId: string) => ({
                  get: async () => ({ exists: true, id: docId, data: () => teamAccessData }),
                }),
              };
            }
            throw new Error(`Unexpected subcollection ${colName}/${subName}`);
          },
        }),
      }),
    } as unknown as admin.firestore.Firestore;

    const store = createFirebaseAdminProgressionStore(fakeDb);
    const cfg = await store.getEventConfig('ev_members');
    expect(cfg?.boardVisibility).toBe('members_only');
    expect(cfg?.scoreboardVisibility).toBe('members_only');

    const boards = await store.listBoards('ev_members');
    expect(boards[0].tiles.T1.prerequisites).toEqual([['T0'], ['T_ALT']]);

    const subs = await store.listActiveSubmissions('ev_members');
    expect(subs[0].submittedAt).toBe(100_500);
    expect(subs[0].completedAt).toBe(250_000);
    expect(subs[0].reviewedAt).toBe(300_000);

    const access = await store.getTeamAccess('ev_members', 'team_a');
    expect(access?.updatedAt).toBe(42_250);
  });

  it('produces identical rankings, progression ladder, and unlocked boards between client scoring and Functions sync', async () => {
    const boards = makeBoards();
    const rankingConfig = {
      preset: 'tile_progression_race' as const,
      slots: [
        { metric: 'tile_progression' as const, label: 'Race 1st' },
        { metric: 'tile_progression' as const, label: 'Race 2nd' },
      ],
      remainingRule: { metric: 'total_points' as const, label: 'Most Points' },
      progressionTiers: [
        { id: 'tier_finish', label: 'Krillion Finish', tileIds: ['K_FINISH'] },
        { id: 'tier_descent', label: 'Too Clever Entry', tileIds: ['P_DESCENT'] },
      ],
    };
    const raceFinishConditions = [{ allOf: [{ type: 'tile' as const, tileId: 'K_FINISH' }] }];

    const boardTiles: Record<string, TileDefinition> = {
      P1: {
        id: 'P1',
        docId: 'P1',
        boardId: 'plankton',
        name: 'Plankton 1',
        description: '',
        points: 6,
        tier: 'medium',
        shape: 'rectangle',
        polygonPoints: [],
        bounds: { x: 0, y: 0, width: 100, height: 100 },
        rotation: 0,
        prerequisites: [],
        isCensored: false,
      },
      P2: {
        id: 'P2',
        docId: 'P2',
        boardId: 'plankton',
        name: 'Plankton 2',
        description: '',
        points: 4,
        tier: 'hard',
        shape: 'rectangle',
        polygonPoints: [],
        bounds: { x: 0, y: 0, width: 100, height: 100 },
        rotation: 0,
        prerequisites: [],
        isCensored: false,
      },
      P_DESCENT: {
        id: 'P_DESCENT',
        docId: 'P_DESCENT',
        boardId: 'plankton',
        name: 'Begin Descent',
        description: '',
        points: 0,
        tier: 'medium',
        shape: 'rectangle',
        polygonPoints: [],
        bounds: { x: 0, y: 0, width: 100, height: 100 },
        rotation: 0,
        prerequisites: [['P1']],
        isCensored: false,
      },
      P_BONUS: {
        id: 'P_BONUS',
        docId: 'P_BONUS',
        boardId: 'plankton',
        name: 'Plankton Bonus',
        description: '',
        points: 5,
        tier: 'easy',
        shape: 'rectangle',
        polygonPoints: [],
        bounds: { x: 0, y: 0, width: 100, height: 100 },
        rotation: 0,
        prerequisites: [],
        isBonusTile: true,
        autoCompleteOnUnlock: true,
        unlockConditions: [{ allOf: [{ type: 'all_standard_tiles', boardId: 'plankton' }] }],
        isCensored: false,
      },
      T1: {
        id: 'T1',
        docId: 'T1',
        boardId: 'too_clever',
        name: 'Too Clever 1',
        description: '',
        points: 15,
        tier: 'elite',
        shape: 'rectangle',
        polygonPoints: [],
        bounds: { x: 0, y: 0, width: 100, height: 100 },
        rotation: 0,
        prerequisites: [],
        isCensored: false,
      },
      K_FINISH: {
        id: 'K_FINISH',
        docId: 'K_FINISH',
        boardId: 'krillion',
        name: 'Finish',
        description: '',
        points: 10,
        tier: 'master',
        shape: 'rectangle',
        polygonPoints: [],
        bounds: { x: 0, y: 0, width: 100, height: 100 },
        rotation: 0,
        prerequisites: [['P_DESCENT']],
        isCensored: false,
      },
    };

    const rawSubmissions: Array<Submission & { status: string }> = [
      // team_a: uses non-canonical 'approved' status; completes plankton + P_DESCENT (auto-bonus +5)
      {
        id: 'sa1',
        eventId: 'ev_parity',
        teamId: 'team_a',
        tileId: 'P1',
        submittedBy: { uid: 'u1', discordId: '1', displayName: 'Alice' },
        contributingPlayerIds: ['u1'],
        contributingPlayers: ['Alice'],
        evidence: [],
        status: 'approved' as Submission['status'],
        submittedAt: 100,
        completedAt: 100,
        isArchived: false,
        history: [],
      },
      {
        id: 'sa2',
        eventId: 'ev_parity',
        teamId: 'team_a',
        tileId: 'P2',
        submittedBy: { uid: 'u1', discordId: '1', displayName: 'Alice' },
        contributingPlayerIds: ['u1'],
        contributingPlayers: ['Alice'],
        evidence: [],
        status: 'verified',
        submittedAt: 200,
        completedAt: 200,
        isArchived: false,
        history: [],
      },
      {
        id: 'sa3',
        eventId: 'ev_parity',
        teamId: 'team_a',
        tileId: 'P_DESCENT',
        submittedBy: { uid: 'u1', discordId: '1', displayName: 'Alice' },
        contributingPlayerIds: ['u1'],
        contributingPlayers: ['Alice'],
        evidence: [],
        status: 'verified',
        submittedAt: 300,
        completedAt: 250,
        isArchived: false,
        history: [],
      },
      // team_b: faster P_DESCENT (at 180) with P1 verified
      {
        id: 'sb1',
        eventId: 'ev_parity',
        teamId: 'team_b',
        tileId: 'P1',
        submittedBy: { uid: 'u2', discordId: '2', displayName: 'Bob' },
        contributingPlayerIds: ['u2'],
        contributingPlayers: ['Bob'],
        evidence: [],
        status: 'verified',
        submittedAt: 120,
        completedAt: 120,
        isArchived: false,
        history: [],
      },
      {
        id: 'sb2',
        eventId: 'ev_parity',
        teamId: 'team_b',
        tileId: 'P_DESCENT',
        submittedBy: { uid: 'u2', discordId: '2', displayName: 'Bob' },
        contributingPlayerIds: ['u2'],
        contributingPlayers: ['Bob'],
        evidence: [],
        status: 'verified',
        submittedAt: 180,
        completedAt: 180,
        isArchived: false,
        history: [],
      },
      // team_c: high points via board adjustment only (no ladder tier)
      {
        id: 'sc1',
        eventId: 'ev_parity',
        teamId: 'team_c',
        tileId: 'P2',
        submittedBy: { uid: 'u3', discordId: '3', displayName: 'Cara' },
        contributingPlayerIds: ['u3'],
        contributingPlayers: ['Cara'],
        evidence: [],
        status: 'verified',
        submittedAt: 150,
        completedAt: 150,
        isArchived: false,
        history: [],
      },
    ];

    const adjustments = [
      {
        id: 'adj_1',
        eventId: 'ev_parity',
        teamId: 'team_c',
        scope: 'board' as const,
        boardId: 'plankton',
        delta: 20,
        reason: 'Bounty',
        actorUid: 'admin',
        actorName: 'Admin',
        createdAt: 400,
        isRevoked: false,
      },
    ];

    const teams: Record<string, TeamDefinition> = {
      team_a: {
        id: 'team_a',
        name: 'Team A',
        color: '#e11d48',
        primaryColor: '#e11d48',
        secondaryColor: '#f59e0b',
        captainId: 'u1',
        captainName: 'Alice',
        members: [],
        roster: [],
        createdAt: 1,
        updatedAt: 1,
      },
      team_b: {
        id: 'team_b',
        name: 'Team B',
        color: '#2563eb',
        primaryColor: '#2563eb',
        secondaryColor: '#06b6d4',
        captainId: 'u2',
        captainName: 'Bob',
        members: [],
        roster: [],
        createdAt: 1,
        updatedAt: 1,
      },
      team_c: {
        id: 'team_c',
        name: 'Team C',
        color: '#16a34a',
        primaryColor: '#16a34a',
        secondaryColor: '#84cc16',
        captainId: 'u3',
        captainName: 'Cara',
        members: [],
        roster: [],
        createdAt: 1,
        updatedAt: 1,
      },
    };

    const rules = {
      scoreOnVerifiedOnly: true,
      boardUnlockOnVerifiedOnly: true,
      scoringMode: 'total_points' as const,
      useTilePoints: true,
      rankingConfig,
      boards,
      raceFinishConditions,
    };

    // Client pipeline
    const clientProgress = {
      team_a: buildTeamProgress({
        teamId: 'team_a',
        submissions: rawSubmissions,
        tiles: boardTiles,
        rules,
        adjustments,
        updatedAt: 9999,
      }),
      team_b: buildTeamProgress({
        teamId: 'team_b',
        submissions: rawSubmissions,
        tiles: boardTiles,
        rules,
        adjustments,
        updatedAt: 9999,
      }),
      team_c: buildTeamProgress({
        teamId: 'team_c',
        submissions: rawSubmissions,
        tiles: boardTiles,
        rules,
        adjustments,
        updatedAt: 9999,
      }),
    };
    const clientSnapshot = buildScoreboard({
      teams,
      teamProgress: clientProgress,
      tiles: boardTiles,
      rules,
      adjustments,
    });
    const clientSummary = buildStandingsSummary({
      eventId: 'ev_parity',
      snapshot: clientSnapshot,
      scoringMode: 'total_points',
      updatedAt: 9999,
    });

    // Cloud Functions pipeline
    const store = createInMemoryProgressionStore({
      configs: {
        ev_parity: {
          boardVisibility: 'private',
          scoreboardVisibility: 'public',
          scoringMode: 'total_points',
          useTilePoints: true,
          rankingConfig,
          scoreOnVerifiedOnly: true,
          boardUnlockOnVerifiedOnly: true,
          boards,
          raceFinishConditions,
        } satisfies Pick<
          EventConfig,
          | 'boardVisibility'
          | 'scoreboardVisibility'
          | 'scoringMode'
          | 'useTilePoints'
          | 'rankingConfig'
          | 'scoreOnVerifiedOnly'
          | 'boardUnlockOnVerifiedOnly'
          | 'boards'
          | 'raceFinishConditions'
        >,
      },
      boards: {
        ev_parity: [
          {
            id: 'plankton',
            order: 0,
            tiles: {
              P1: boardTiles.P1,
              P2: boardTiles.P2,
              P_DESCENT: boardTiles.P_DESCENT,
              P_BONUS: boardTiles.P_BONUS,
            },
          },
          { id: 'too_clever', order: 1, tiles: { T1: boardTiles.T1 } },
          { id: 'krillion', order: 2, tiles: { K_FINISH: boardTiles.K_FINISH } },
        ],
      },
      teamIds: { ev_parity: ['team_a', 'team_b', 'team_c'] },
      submissions: { ev_parity: rawSubmissions },
      adjustments: { ev_parity: adjustments },
    });

    const sync = createProgressionSyncModule(store, { now: () => 9999 });
    await sync.syncEventProgression('ev_parity');

    const fnSummary = store.standingsByEvent.get('ev_parity')!;
    expect(fnSummary.entries).toEqual(clientSummary.entries);

    const fnAccess = store.teamAccessByEvent.get('ev_parity')!;
    expect(fnAccess.team_a.unlockedBoardIds).toEqual(clientProgress.team_a.unlockedBoardIds);
    expect(fnAccess.team_b.unlockedBoardIds).toEqual(clientProgress.team_b.unlockedBoardIds);
    expect(fnAccess.team_c.unlockedBoardIds).toEqual(clientProgress.team_c.unlockedBoardIds);

    expect(fnSummary.entries.map((e) => e.teamId)).toEqual(['team_b', 'team_a', 'team_c']);
    expect(fnSummary.entries[0].rankedByLabel).toBe('Race 1st');
    expect(fnSummary.entries[1].score).toBe(15);
    expect('progressionReachedTileId' in fnSummary.entries[0]).toBe(false);
    expect('progressionReachedTileId' in clientSummary.entries[0]).toBe(false);
  });

  it('maintains decoupled spoiler-safe recentActivity & timelineEvents with Option 1 masking, contributors, Top-3 scope, and incremental sync', async () => {
    const baseBoards: BoardIndexEntryLike[] = [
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
        unlockConditions: [{ allOf: [{ type: 'board_points', boardIds: ['plankton'], minPoints: 10 }] }],
      },
      {
        id: 'hidden_peak',
        order: 2,
        title: 'Secret Summit',
        hideTitleUntilUnlocked: true,
        coverImageUrl: null,
        censoredBoardImageUrl: null,
        unlockConditions: [{ allOf: [{ type: 'board_points', boardIds: ['too_clever'], minPoints: 5 }] }],
      },
    ];

    const boardTiles = [
      {
        id: 'plankton',
        order: 0,
        tiles: {
          P1: { id: 'P1', name: 'Goblin Mail', points: 10, boardId: 'plankton' },
        },
      },
      {
        id: 'too_clever',
        order: 1,
        tiles: {
          T1: { id: 'T1', name: 'Blood Shard', points: 5, boardId: 'too_clever' },
        },
      },
      {
        id: 'hidden_peak',
        order: 2,
        tiles: {
          H1: { id: 'H1', name: 'Final Crown', points: 8, boardId: 'hidden_peak' },
        },
      },
    ];

    const subs = [
      { id: 's1', teamId: 't1', tileId: 'P1', status: 'verified', submittedAt: 100, completedAt: 100, contributingPlayerIds: ['u1'], contributingPlayers: ['Alch'] },
      { id: 's2', teamId: 't1', tileId: 'T1', status: 'verified', submittedAt: 200, completedAt: 200, contributingPlayerIds: ['u1'], contributingPlayers: ['Alch'] },
      { id: 's3', teamId: 't1', tileId: 'H1', status: 'verified', submittedAt: 300, completedAt: 300, contributingPlayerIds: ['u1'], contributingPlayers: ['Alch'] },
      { id: 's4', teamId: 't2', tileId: 'P1', status: 'verified', submittedAt: 150, completedAt: 150, contributingPlayerIds: ['u2'], contributingPlayers: ['Bob'] },
      { id: 's5', teamId: 't3', tileId: 'P1', status: 'verified', submittedAt: 180, completedAt: 180, contributingPlayerIds: ['u3'], contributingPlayers: ['Cat'] },
      { id: 's6', teamId: 't4', tileId: 'P1', status: 'verified', submittedAt: 190, completedAt: 190, contributingPlayerIds: ['u4'], contributingPlayers: ['Dan'] },
    ];

    // 1. Default decoupled: Option 1 masks non-starter boards & includes contributors
    const store1 = createInMemoryProgressionStore({
      configs: {
        ev_d: {
          boardVisibility: 'private',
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
          scoringMode: 'total_points',
          useTilePoints: true,
          scoreOnVerifiedOnly: true,
          boardUnlockOnVerifiedOnly: true,
          boards: baseBoards,
        },
      },
      boards: { ev_d: boardTiles },
      teamIds: { ev_d: ['t1', 't2', 't3', 't4'] },
      submissions: { ev_d: subs },
    });

    const sync1 = createProgressionSyncModule(store1, { now: () => 5000 });
    await sync1.syncEventProgression('ev_d');
    const sum1 = store1.standingsByEvent.get('ev_d')!;
    const p1Item = sum1.recentActivity!.find((a) => a.teamId === 't1' && a.tileId === 'P1');
    const t1Masked = sum1.recentActivity!.find((a) => a.teamId === 't1' && a.timestamp === 200);
    const h1Masked = sum1.recentActivity!.find((a) => a.teamId === 't1' && a.timestamp === 300);
    expect(p1Item?.isMasked).toBe(false);
    expect(p1Item?.tileName).toBe('Goblin Mail');
    expect(p1Item?.players).toEqual(['Alch']);
    expect(t1Masked?.isMasked).toBe(true);
    expect(t1Masked?.tileId).toBe('');
    expect(t1Masked?.tileName).toBe('Too Clever Tile');
    expect(h1Masked?.isMasked).toBe(true);
    expect(h1Masked?.tileName).toBe('Board 3 Tile');

    // Incremental syncTeamProgression does NOT perform extra full-submission list scans
    const fullReadsBefore = store1.fullSubmissionListReads;
    const teamReadsBefore = store1.teamSubmissionListReads;
    await sync1.syncTeamProgression('ev_d', 't2', {
      submissionHint: { beforeStatus: 'submitted', afterStatus: 'verified' },
    });
    expect(store1.fullSubmissionListReads).toBe(fullReadsBefore);
    expect(store1.teamSubmissionListReads).toBe(teamReadsBefore + 1);

    // 2. Hidden contributors, disabled panels, showRivalStage=false masking, and Top-3 scoping
    const store2 = createInMemoryProgressionStore({
      configs: {
        ev_d: {
          boardVisibility: 'private',
          scoreboardVisibility: 'public',
          visibilityConfig: {
            showRivalStage: false,
            showRivalScores: true,
            showProgressChart: true,
            showActivityFeed: true,
            showActivityContributors: false,
            maskLockedBoardActivity: true,
            standingsScope: 'top_3',
          },
          scoringMode: 'total_points',
          useTilePoints: true,
          scoreOnVerifiedOnly: true,
          boardUnlockOnVerifiedOnly: true,
          boards: baseBoards,
        },
      },
      boards: { ev_d: boardTiles },
      teamIds: { ev_d: ['t1', 't2', 't3', 't4'] },
      submissions: { ev_d: subs },
    });
    const sync2 = createProgressionSyncModule(store2, { now: () => 5000 });
    await sync2.syncEventProgression('ev_d');
    const sum2 = store2.standingsByEvent.get('ev_d')!;
    expect(sum2.entries.map((e) => e.teamId)).toEqual(['t1', 't2', 't3']);
    expect(sum2.recentActivity!.every((a) => a.teamId !== 't4')).toBe(true);
    expect(sum2.recentActivity!.every((a) => a.players.length === 0)).toBe(true);
    expect(sum2.recentActivity!.find((a) => a.timestamp === 200)?.tileName).toBe('Hidden Board Tile');
    expect(sum2.timelineEvents!.every((ev) => ev.teamId !== 't4')).toBe(true);
    expect(sum2.timelineEvents!.find((ev) => ev.timestamp === 300)?.tileId).toBeNull();

    // 3. Disabled feed & hidden rival scores clear recentActivity / timelineEvents
    const store3 = createInMemoryProgressionStore({
      configs: {
        ev_d: {
          boardVisibility: 'private',
          scoreboardVisibility: 'public',
          visibilityConfig: {
            showRivalStage: true,
            showRivalScores: false,
            showProgressChart: true,
            showActivityFeed: false,
            showActivityContributors: true,
            maskLockedBoardActivity: true,
            standingsScope: 'all',
          },
          scoringMode: 'total_points',
          useTilePoints: true,
          scoreOnVerifiedOnly: true,
          boardUnlockOnVerifiedOnly: true,
          boards: baseBoards,
        },
      },
      boards: { ev_d: boardTiles },
      teamIds: { ev_d: ['t1', 't2'] },
      submissions: { ev_d: subs },
    });
    const sync3 = createProgressionSyncModule(store3, { now: () => 5000 });
    await sync3.syncEventProgression('ev_d');
    const sum3 = store3.standingsByEvent.get('ev_d')!;
    expect(sum3.recentActivity).toEqual([]);
    expect(sum3.timelineEvents).toEqual([]);
  });

  it('writes server-trusted currentRank to teamAccess on private top_3 events (multi-board & single-board) while keeping standings/summary strictly top-3 and idempotent', async () => {
    // 1. Multi-board private top_3
    const mbStore = createInMemoryProgressionStore({
      configs: {
        ev_mb_top3: {
          boardVisibility: 'private',
          scoreboardVisibility: 'public',
          visibilityConfig: { standingsScope: 'top_3' },
          scoringMode: 'total_points',
          useTilePoints: true,
          scoreOnVerifiedOnly: true,
          boardUnlockOnVerifiedOnly: true,
          boards: makeBoards(),
        },
      },
      boards: {
        ev_mb_top3: [
          {
            id: 'plankton',
            order: 0,
            tiles: {
              P1: { id: 'P1', name: 'P1', points: 10 },
              P2: { id: 'P2', name: 'P2', points: 5 },
            },
          },
          {
            id: 'too_clever',
            order: 1,
            tiles: { T1: { id: 'T1', name: 'T1', points: 15 } },
          },
        ],
      },
      teamIds: { ev_mb_top3: ['t1', 't2', 't3', 't4', 't5'] },
      submissions: {
        ev_mb_top3: [
          { id: 's1', teamId: 't1', tileId: 'P1', status: 'verified', submittedAt: 100 },
          { id: 's2', teamId: 't1', tileId: 'P2', status: 'verified', submittedAt: 110 },
          { id: 's3', teamId: 't2', tileId: 'P1', status: 'verified', submittedAt: 120 },
          { id: 's4', teamId: 't3', tileId: 'P2', status: 'verified', submittedAt: 130 },
          { id: 's5', teamId: 't4', tileId: 'P2', status: 'verified', submittedAt: 200 },
        ],
      },
    });
    const mbSync = createProgressionSyncModule(mbStore, { now: () => 5000 });
    await mbSync.syncEventProgression('ev_mb_top3');

    const mbSummary = mbStore.standingsByEvent.get('ev_mb_top3')!;
    expect(mbSummary.entries.map((e) => e.teamId)).toEqual(['t1', 't2', 't3']);
    const mbAccess = mbStore.teamAccessByEvent.get('ev_mb_top3')!;
    expect(mbAccess.t1.currentRank).toBe(1);
    expect(mbAccess.t2.currentRank).toBe(2);
    expect(mbAccess.t3.currentRank).toBe(3);
    expect(mbAccess.t4.currentRank).toBe(4);
    expect(mbAccess.t5.currentRank).toBe(5);
    expect(mbAccess.t4.rankedByMetric).toBe('total_points');
    expect(mbAccess.t4.rankedByLabel).toBe('Most Points');

    // Idempotent re-run writes zero unchanged teamAccess docs
    const writesBefore = mbStore.teamAccessWrites;
    await mbSync.syncEventProgression('ev_mb_top3');
    expect(mbStore.teamAccessWrites).toBe(writesBefore);

    // 2. Single-board private top_3 still writes teamAccess.currentRank
    const sbStore = createInMemoryProgressionStore({
      configs: {
        ev_sb_top3: {
          boardTitle: 'Single Board',
          boardVisibility: 'private',
          scoreboardVisibility: 'public',
          visibilityConfig: { standingsScope: 'top_3' },
          scoringMode: 'total_points',
          useTilePoints: true,
          scoreOnVerifiedOnly: true,
        },
      },
      legacyTiles: {
        ev_sb_top3: {
          A1: { id: 'A1', name: 'A1', points: 10 },
          A2: { id: 'A2', name: 'A2', points: 5 },
        },
      },
      teamIds: { ev_sb_top3: ['t1', 't2', 't3', 't4'] },
      submissions: {
        ev_sb_top3: [
          { id: 'x1', teamId: 't1', tileId: 'A1', status: 'verified', submittedAt: 100 },
          { id: 'x2', teamId: 't2', tileId: 'A2', status: 'verified', submittedAt: 110 },
          { id: 'x3', teamId: 't3', tileId: 'A2', status: 'verified', submittedAt: 120 },
        ],
      },
    });
    const sbSync = createProgressionSyncModule(sbStore, { now: () => 6000 });
    await sbSync.syncEventProgression('ev_sb_top3');
    expect(sbStore.standingsByEvent.get('ev_sb_top3')!.entries.map((e) => e.teamId)).toEqual([
      't1',
      't2',
      't3',
    ]);
    const sbAccess = sbStore.teamAccessByEvent.get('ev_sb_top3')!;
    expect(sbAccess.t4.unlockedBoardIds).toEqual(['board_1']);
    expect(sbAccess.t4.currentRank).toBe(4);
    expect(sbAccess.t4.rankedByMetric).toBe('total_points');
    expect(sbAccess.t4.rankedByLabel).toBe('Most Points');

    // Non-top-3 private multi-board omits currentRank fields to keep existing lean shape
    const allStore = createInMemoryProgressionStore({
      configs: {
        ev_mb_all: {
          boardVisibility: 'private',
          scoreboardVisibility: 'public',
          visibilityConfig: { standingsScope: 'all' },
          scoringMode: 'total_points',
          useTilePoints: true,
          boards: makeBoards(),
        },
      },
      boards: {
        ev_mb_all: [
          { id: 'plankton', order: 0, tiles: { P1: { id: 'P1', name: 'P1', points: 5 } } },
          { id: 'too_clever', order: 1, tiles: { T1: { id: 'T1', name: 'T1', points: 5 } } },
        ],
      },
      teamIds: { ev_mb_all: ['t1'] },
    });
    const allSync = createProgressionSyncModule(allStore, { now: () => 7000 });
    await allSync.syncEventProgression('ev_mb_all');
    expect('currentRank' in allStore.teamAccessByEvent.get('ev_mb_all')!.t1).toBe(false);
  });

  it('writes spoiler-gated per-board boardActivity docs, excludes adjustments, self-heals on team sync, and cleans up stale docs', async () => {
    const config = {
      boardVisibility: 'private' as const,
      scoreboardVisibility: 'public' as const,
      scoringMode: 'board_race' as const,
      useTilePoints: true,
      scoreOnVerifiedOnly: true,
      boardUnlockOnVerifiedOnly: true,
      boards: makeBoards(),
      visibilityConfig: {
        showRivalStage: true,
        showRivalScores: true,
        showProgressChart: true,
        showActivityFeed: true,
        showActivityContributors: true,
        maskLockedBoardActivity: true,
        standingsScope: 'all' as const,
      },
    };
    const boards = [
      { id: 'plankton', order: 0, tiles: { P1: { id: 'P1', name: 'Starter Tile', points: 10 } } },
      { id: 'too_clever', order: 1, tiles: { T1: { id: 'T1', name: 'Secret Clever', points: 4 } } },
      { id: 'krillion', order: 2, tiles: { K1: { id: 'K1', name: 'Secret Krill', points: 7 } } },
    ];
    const submissions = [
      { id: 's1', teamId: 't1', tileId: 'P1', status: 'verified', submittedAt: 100, completedAt: 100, contributingPlayers: ['Alice'] },
      { id: 's2', teamId: 't1', tileId: 'T1', status: 'verified', submittedAt: 200, completedAt: 200, contributingPlayers: ['Alice'] },
      { id: 's3', teamId: 't1', tileId: 'K1', status: 'verified', submittedAt: 300, completedAt: 300, contributingPlayers: ['Alice'] },
    ];
    const adjustments = [
      { id: 'adj_1', teamId: 't1', scope: 'board' as const, boardId: 'too_clever', delta: 2, reason: 'Bounty', createdAt: 250 },
    ];

    const store = createInMemoryProgressionStore({
      configs: { ev_ba: config },
      boards: { ev_ba: boards },
      teamIds: { ev_ba: ['t1', 't2'] },
      submissions: { ev_ba: submissions },
      adjustments: { ev_ba: adjustments },
    });
    const sync = createProgressionSyncModule(store, { now: () => 5000 });
    await sync.syncEventProgression('ev_ba');

    // standings/summary keeps non-starter tiles masked & retains adjustment event
    const summary = store.standingsByEvent.get('ev_ba')!;
    const summaryT1 = summary.recentActivity!.find((a) => a.boardId === 'too_clever')!;
    expect(summaryT1.isMasked).toBe(true);
    expect(summaryT1.tileId).toBe('');
    expect(summaryT1.tileName).toBe('Too Clever Tile');
    expect(summary.timelineEvents!.some((e) => e.kind === 'adjustment' && e.delta === 2)).toBe(true);

    // boardActivity holds unmasked tile-only docs for non-starter boards (never starter, never adjustments)
    const baMap = store.boardActivityByEvent.get('ev_ba')!;
    expect(Object.keys(baMap).sort()).toEqual(['krillion', 'too_clever']);
    expect(baMap.too_clever.recentActivity).toHaveLength(1);
    expect(baMap.too_clever.recentActivity[0]).toMatchObject({
      teamId: 't1',
      boardId: 'too_clever',
      tileId: 'T1',
      tileName: 'Secret Clever',
      tilePoints: 4,
      isMasked: false,
      players: ['Alice'],
    });
    expect(baMap.too_clever.timelineEvents.every((e) => e.kind === 'tile' && !e.isMasked)).toBe(true);
    expect(baMap.krillion.recentActivity[0].tileName).toBe('Secret Krill');

    // Incremental syncTeamProgression updates boardActivity when a new submission arrives
    submissions.push({
      id: 's4',
      teamId: 't2',
      tileId: 'T1',
      status: 'verified',
      submittedAt: 400,
      completedAt: 400,
      contributingPlayers: ['Bob'],
    });
    await sync.syncTeamProgression('ev_ba', 't2');
    const updatedB2 = store.boardActivityByEvent.get('ev_ba')!.too_clever;
    expect(updatedB2.recentActivity.map((a) => a.teamId)).toEqual(['t2', 't1']);

    // Legacy self-heal: if boardActivity doc is missing, syncTeamProgression falls back to full sync
    delete store.boardActivityByEvent.get('ev_ba')!.too_clever;
    await sync.syncTeamProgression('ev_ba', 't2');
    expect(store.boardActivityByEvent.get('ev_ba')!.too_clever.recentActivity).toHaveLength(2);

    // Turning maskLockedBoardActivity off deletes stale boardActivity docs on full sync
    const unmaskedStore = createInMemoryProgressionStore({
      configs: {
        ev_ba: {
          ...config,
          visibilityConfig: { ...config.visibilityConfig, maskLockedBoardActivity: false },
        },
      },
      boards: { ev_ba: boards },
      teamIds: { ev_ba: ['t1'] },
      submissions: { ev_ba: submissions },
      boardActivity: {
        ev_ba: {
          too_clever: baMap.too_clever,
          krillion: baMap.krillion,
        },
      },
    });
    const unmaskedSync = createProgressionSyncModule(unmaskedStore, { now: () => 9000 });
    await unmaskedSync.syncEventProgression('ev_ba');
    expect(Object.keys(unmaskedStore.boardActivityByEvent.get('ev_ba') || {})).toEqual([]);
  });

  it('persists boardActivity reads, writes, and deletes via createFirebaseAdminProgressionStore', async () => {
    const ops: Array<{ type: 'set' | 'delete'; path: string; data?: unknown }> = [];
    const fakeBatch = {
      set(ref: { path: string }, data: unknown) {
        ops.push({ type: 'set', path: ref.path, data });
      },
      delete(ref: { path: string }) {
        ops.push({ type: 'delete', path: ref.path });
      },
      async commit() {
        return;
      },
    };
    const makeRef = (path: string) => ({
      path,
      collection(name: string) {
        return {
          doc(id: string) {
            return makeRef(`${path}/${name}/${id}`);
          },
          async get() {
            if (name === 'boardActivity') {
              return {
                docs: [
                  {
                    id: 'b2',
                    data: () => ({
                      eventId: 'ev_1',
                      boardId: 'b2',
                      recentActivity: [{ teamId: 't1', tileId: 'T1', tileName: 'T1', tilePoints: 4, status: 'verified', timestamp: 10, players: [] }],
                      timelineEvents: [],
                      updatedAt: 100,
                    }),
                  },
                ],
              };
            }
            return { docs: [] };
          },
        };
      },
    });
    const fakeDb = {
      collection(name: string) {
        return {
          doc(id: string) {
            return makeRef(`${name}/${id}`);
          },
        };
      },
      batch: () => fakeBatch,
    } as unknown as admin.firestore.Firestore;

    const adapter = createFirebaseAdminProgressionStore(fakeDb);
    const loaded = await adapter.listBoardActivity!('ev_1');
    expect(loaded.b2.boardId).toBe('b2');
    expect(loaded.b2.recentActivity[0].tileName).toBe('T1');

    await adapter.commitProgressionUpdates('ev_1', {
      teamAccessUpdates: [],
      standingsSummary: null,
      boardActivityUpdates: [
        { eventId: 'ev_1', boardId: 'b2', recentActivity: [], timelineEvents: [], updatedAt: 200 },
      ],
      deleteBoardActivityIds: ['b3'],
    });
    expect(ops).toEqual([
      {
        type: 'set',
        path: 'events/ev_1/boardActivity/b2',
        data: { eventId: 'ev_1', boardId: 'b2', recentActivity: [], timelineEvents: [], updatedAt: 200 },
      },
      { type: 'delete', path: 'events/ev_1/boardActivity/b3' },
    ]);
  });
});
