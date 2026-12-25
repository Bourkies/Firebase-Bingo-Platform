import { describe, it, expect } from 'vitest';
import {
  AdjustmentValidationError,
  createAdjustmentService,
  createInMemoryAdjustmentStore,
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

    const list = await service.list('ev_1', 'team_a');
    expect(list).toHaveLength(1);
    expect(list[0].id).toBe(created.id);

    const revoked = await service.revoke({
      eventId: 'ev_1',
      adjId: created.id,
      actor: ACTOR,
      revokeReason: 'Duplicate',
    });
    expect(revoked.isRevoked).toBe(true);
    expect((await service.list('ev_1', 'team_b'))).toHaveLength(0);
  });
});
