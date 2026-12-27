import { describe, it, expect, vi } from 'vitest';
import {
  AdjustmentValidationError,
  applyBoardOverrideMode,
  createAdjustmentService,
  createInMemoryAdjustmentStore,
  getBoardOverrideMode,
  parseAdjustmentFormInput,
  prepareRevokeAdjustment,
  prepareScoreAdjustment,
} from '../src/domain/adjustments';

const ACTOR = { uid: 'discord_100000000000000001', displayName: 'EventMod' };

describe('Score Adjustments Domain Module', () => {
  it('creates valid board-scoped and event-scoped adjustments and clears boardId on event scope', () => {
    const boardAdj = prepareScoreAdjustment({
      eventId: 'ev_1',
      teamId: 'team_a',
      scope: 'board',
      boardId: 'plankton',
      delta: 5,
      reason: '  Daily bounty winner  ',
      actor: ACTOR,
      now: 1000,
    });
    expect(boardAdj.scope).toBe('board');
    expect(boardAdj.boardId).toBe('plankton');
    expect(boardAdj.reason).toBe('Daily bounty winner');
    expect(boardAdj.isRevoked).toBe(false);

    const eventAdj = prepareScoreAdjustment({
      eventId: 'ev_1',
      teamId: 'team_a',
      scope: 'event',
      boardId: 'should_be_cleared',
      delta: -3,
      reason: 'Rule penalty',
      actor: ACTOR,
      now: 2000,
    });
    expect(eventAdj.scope).toBe('event');
    expect(eventAdj.boardId).toBeNull();
    expect(eventAdj.delta).toBe(-3);
  });

  it('rejects invalid deltas, empty reasons, and missing boardId on board scope', () => {
    expect(() =>
      prepareScoreAdjustment({
        eventId: 'ev_1',
        teamId: 'team_a',
        scope: 'event',
        delta: 0,
        reason: 'Zero delta',
        actor: ACTOR,
      })
    ).toThrow(AdjustmentValidationError);

    expect(() =>
      prepareScoreAdjustment({
        eventId: 'ev_1',
        teamId: 'team_a',
        scope: 'event',
        delta: 5,
        reason: '   ',
        actor: ACTOR,
      })
    ).toThrow(AdjustmentValidationError);

    expect(() =>
      prepareScoreAdjustment({
        eventId: 'ev_1',
        teamId: 'team_a',
        scope: 'board',
        boardId: null,
        delta: 5,
        reason: 'Missing board',
        actor: ACTOR,
      })
    ).toThrow(AdjustmentValidationError);
  });

  it('revokes an adjustment once with audit fields and rejects double revocation', () => {
    const adj = prepareScoreAdjustment({
      eventId: 'ev_1',
      teamId: 'team_a',
      scope: 'event',
      delta: 10,
      reason: 'Bonus',
      actor: ACTOR,
      now: 1000,
    });

    const revoked = prepareRevokeAdjustment(adj, ACTOR, 'Entered in error', 2000);
    expect(revoked.isRevoked).toBe(true);
    expect(revoked.revokedAt).toBe(2000);
    expect(revoked.revokedByUid).toBe(ACTOR.uid);
    expect(revoked.revokeReason).toBe('Entered in error');

    expect(() => prepareRevokeAdjustment(revoked, ACTOR, 'Again', 3000)).toThrow(
      AdjustmentValidationError
    );
  });

  it('validates form inputs with field-tagged errors matching prepareScoreAdjustment rules', () => {
    expect(
      parseAdjustmentFormInput({
        teamId: '   ',
        scope: 'event',
        deltaInput: '5',
        reason: 'Bonus',
      })
    ).toMatchObject({ ok: false, field: 'teamId' });

    for (const badDelta of ['', '   ', 'abc', '0', '100001', '-100001']) {
      expect(
        parseAdjustmentFormInput({
          teamId: 'team_a',
          scope: 'event',
          deltaInput: badDelta,
          reason: 'Bonus',
        })
      ).toMatchObject({ ok: false, field: 'delta' });
    }

    expect(
      parseAdjustmentFormInput({
        teamId: 'team_a',
        scope: 'event',
        deltaInput: '5',
        reason: '   ',
      })
    ).toMatchObject({ ok: false, field: 'reason' });

    expect(
      parseAdjustmentFormInput({
        teamId: 'team_a',
        scope: 'event',
        deltaInput: '5',
        reason: 'x'.repeat(501),
      })
    ).toMatchObject({ ok: false, field: 'reason' });

    expect(
      parseAdjustmentFormInput({
        teamId: 'team_a',
        scope: 'board',
        boardId: '   ',
        deltaInput: '5',
        reason: 'Board bonus',
      })
    ).toMatchObject({ ok: false, field: 'boardId' });

    expect(
      parseAdjustmentFormInput({
        teamId: ' team_a ',
        scope: 'event',
        boardId: 'ignored_board',
        deltaInput: '-2.5',
        reason: '  Penalty note  ',
      })
    ).toEqual({
      ok: true,
      value: {
        teamId: 'team_a',
        scope: 'event',
        boardId: null,
        delta: -2.5,
        reason: 'Penalty note',
      },
    });
  });

  it('persists, lists, and revokes adjustments through createAdjustmentService', async () => {
    const store = createInMemoryAdjustmentStore();
    const service = createAdjustmentService(store, { now: () => 5000 });

    const created = await service.create({
      eventId: 'ev_1',
      teamId: 'team_a',
      scope: 'board',
      boardId: 'plankton',
      delta: 5,
      reason: 'Trivia bonus',
      actor: ACTOR,
    });
    expect(created.recalcPending).toBe(false);
    expect(created.recalcError).toBeNull();

    const list = await service.list('ev_1', 'team_a');
    expect(list).toHaveLength(1);
    expect(list[0].id).toBe(created.adjustment.id);

    const revoked = await service.revoke({
      eventId: 'ev_1',
      adjId: created.adjustment.id,
      actor: ACTOR,
      revokeReason: 'Duplicate',
    });
    expect(revoked.adjustment.isRevoked).toBe(true);
    expect(revoked.recalcPending).toBe(false);
    expect(revoked.recalcError).toBeNull();
    expect(await service.list('ev_1', 'team_b')).toHaveLength(0);
  });

  it('runs recalculateTeamProgress on both create and revoke and reports recalcPending on error', async () => {
    const store = createInMemoryAdjustmentStore();
    const recalc = vi.fn<(eventId: string, teamId: string) => Promise<void>>();
    recalc
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error('Network unavailable'));
    const service = createAdjustmentService(store, {
      now: () => 5000,
      recalculateTeamProgress: recalc,
    });

    const created = await service.create({
      eventId: 'ev_1',
      teamId: 'team_a',
      scope: 'event',
      delta: 5,
      reason: 'Bonus',
      actor: ACTOR,
    });
    expect(recalc).toHaveBeenCalledTimes(1);
    expect(recalc).toHaveBeenLastCalledWith('ev_1', 'team_a');
    expect(created.recalcPending).toBe(false);
    expect(created.recalcError).toBeNull();

    const revoked = await service.revoke({
      eventId: 'ev_1',
      adjId: created.adjustment.id,
      actor: ACTOR,
      revokeReason: 'Oops',
    });
    expect(recalc).toHaveBeenCalledTimes(2);
    expect(recalc).toHaveBeenLastCalledWith('ev_1', 'team_a');
    expect(revoked.adjustment.isRevoked).toBe(true);
    expect(revoked.recalcPending).toBe(true);
    expect(revoked.recalcError).toBe('Network unavailable');

    // Also reports recalcPending on create failures without rolling back persistence
    recalc.mockRejectedValueOnce(new Error('Quota exceeded'));
    const createdWithPending = await service.create({
      id: 'adj_2',
      eventId: 'ev_1',
      teamId: 'team_a',
      scope: 'event',
      delta: -3,
      reason: 'Penalty',
      actor: ACTOR,
    });
    expect(createdWithPending.adjustment.id).toBe('adj_2');
    expect(createdWithPending.recalcPending).toBe(true);
    expect(createdWithPending.recalcError).toBe('Quota exceeded');
    expect(await store.getAdjustment('ev_1', 'adj_2')).not.toBeNull();
  });

  it('resolves and transitions manual board override modes with lock precedence and mutual exclusion', () => {
    expect(getBoardOverrideMode(null, 'b2')).toBe('auto');
    expect(
      getBoardOverrideMode(
        { manualUnlockedBoardIds: ['b2'], manualLockedBoardIds: [] },
        'b2'
      )
    ).toBe('force_unlock');
    // Force-lock takes precedence if a board is ever present in both arrays
    expect(
      getBoardOverrideMode(
        { manualUnlockedBoardIds: ['b2'], manualLockedBoardIds: ['b2'] },
        'b2'
      )
    ).toBe('force_lock');

    const base = {
      manualUnlockedBoardIds: ['b2', 'b3', 'b2'],
      manualLockedBoardIds: ['b4'],
    };

    expect(applyBoardOverrideMode(base, 'b2', 'force_lock')).toEqual({
      manualUnlockedBoardIds: ['b3'],
      manualLockedBoardIds: ['b4', 'b2'],
    });

    expect(applyBoardOverrideMode(base, 'b4', 'force_unlock')).toEqual({
      manualUnlockedBoardIds: ['b2', 'b3', 'b4'],
      manualLockedBoardIds: [],
    });

    expect(applyBoardOverrideMode(base, 'b2', 'auto')).toEqual({
      manualUnlockedBoardIds: ['b3'],
      manualLockedBoardIds: ['b4'],
    });

    expect(
      applyBoardOverrideMode(
        { manualUnlockedBoardIds: ['b2'], manualLockedBoardIds: ['b2'] },
        'b2',
        'force_unlock'
      )
    ).toEqual({
      manualUnlockedBoardIds: ['b2'],
      manualLockedBoardIds: [],
    });
  });
});
