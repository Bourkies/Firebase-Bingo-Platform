import { describe, it, expect } from 'vitest';
import {
  createInMemoryProgressionStore,
  createProgressionSyncModule,
  hasManualAccessOverridesChanged,
  hasProgressionBoardDocChanged,
  hasProgressionConfigChanged,
  isLegacyImportedSubmission,
  needsServerProgressionSync,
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
    const sync = createProgressionSyncModule(store, () => 999);
    await sync.syncEventProgression('ev_red');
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
});
