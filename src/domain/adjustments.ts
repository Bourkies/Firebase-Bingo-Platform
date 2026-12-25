import type { ScoreAdjustment, ScoreAdjustmentScope } from '../types';

export class AdjustmentValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AdjustmentValidationError';
  }
}

export interface AdjustmentActor {
  uid: string;
  displayName: string;
}

export interface PrepareScoreAdjustmentInput {
  id?: string;
  eventId: string;
  teamId: string;
  scope: ScoreAdjustmentScope;
  boardId?: string | null;
  delta: number;
  reason: string;
  actor: AdjustmentActor;
  now?: number;
}

export function prepareScoreAdjustment(input: PrepareScoreAdjustmentInput): ScoreAdjustment {
  const now = input.now ?? Date.now();
  const teamId = input.teamId.trim();
  if (!teamId) {
    throw new AdjustmentValidationError('Team ID is required for a score adjustment.');
  }
  if (!Number.isFinite(input.delta) || input.delta === 0) {
    throw new AdjustmentValidationError('Adjustment delta must be a non-zero number.');
  }
  if (Math.abs(input.delta) > 100000) {
    throw new AdjustmentValidationError('Adjustment delta must be between -100,000 and 100,000.');
  }

  const reason = input.reason.trim();
  if (!reason) {
    throw new AdjustmentValidationError('A reason is required for every score adjustment.');
  }
  if (reason.length > 500) {
    throw new AdjustmentValidationError('Adjustment reason must be 500 characters or fewer.');
  }

  const boardId =
    input.scope === 'board' ? (input.boardId?.trim() || null) : null;
  if (input.scope === 'board' && !boardId) {
    throw new AdjustmentValidationError(
      'Board ID is required for board-scoped score adjustments.'
    );
  }

  const actorUid = input.actor.uid.trim();
  const actorName = input.actor.displayName.trim();
  if (!actorUid || !actorName) {
    throw new AdjustmentValidationError('Actor identity is required for audit logging.');
  }

  const id = input.id?.trim() || `adj_${teamId}_${now.toString(36)}`;

  return {
    id,
    eventId: input.eventId,
    teamId,
    scope: input.scope,
    boardId,
    delta: input.delta,
    reason,
    actorUid,
    actorName,
    createdAt: now,
    isRevoked: false,
    revokedAt: null,
    revokedByUid: null,
    revokedByName: null,
    revokeReason: null,
  };
}

export function prepareRevokeAdjustment(
  existing: ScoreAdjustment,
  actor: AdjustmentActor,
  revokeReason?: string | null,
  now: number = Date.now()
): ScoreAdjustment {
  if (existing.isRevoked) {
    throw new AdjustmentValidationError('This score adjustment has already been revoked.');
  }
  const trimmedReason = revokeReason?.trim() || null;
  if (trimmedReason && trimmedReason.length > 500) {
    throw new AdjustmentValidationError('Revoke reason must be 500 characters or fewer.');
  }
  const actorUid = actor.uid.trim();
  const actorName = actor.displayName.trim();
  if (!actorUid || !actorName) {
    throw new AdjustmentValidationError('Actor identity is required to revoke an adjustment.');
  }

  return {
    ...existing,
    isRevoked: true,
    revokedAt: now,
    revokedByUid: actorUid,
    revokedByName: actorName,
    revokeReason: trimmedReason,
  };
}

// ============================================================================
// Adjustment Persistence Seam & Service
// ============================================================================

export interface AdjustmentStore {
  createAdjustment(eventId: string, adjustment: ScoreAdjustment): Promise<void>;
  getAdjustment(eventId: string, adjId: string): Promise<ScoreAdjustment | null>;
  revokeAdjustment(eventId: string, adjustment: ScoreAdjustment): Promise<void>;
  listAdjustments(eventId: string, teamId?: string): Promise<ScoreAdjustment[]>;
}

export interface AdjustmentService {
  create(input: Omit<PrepareScoreAdjustmentInput, 'now'>): Promise<ScoreAdjustment>;
  revoke(params: {
    eventId: string;
    adjId: string;
    actor: AdjustmentActor;
    revokeReason?: string | null;
  }): Promise<ScoreAdjustment>;
  list(eventId: string, teamId?: string): Promise<ScoreAdjustment[]>;
}

export function createAdjustmentService(
  store: AdjustmentStore,
  options?: { now?: () => number }
): AdjustmentService {
  const getNow = options?.now ?? Date.now;

  return {
    async create(input) {
      const adjustment = prepareScoreAdjustment({ ...input, now: getNow() });
      await store.createAdjustment(input.eventId, adjustment);
      return adjustment;
    },

    async revoke({ eventId, adjId, actor, revokeReason }) {
      const existing = await store.getAdjustment(eventId, adjId);
      if (!existing) {
        throw new AdjustmentValidationError(`Score adjustment [${adjId}] not found.`);
      }
      const revoked = prepareRevokeAdjustment(existing, actor, revokeReason, getNow());
      await store.revokeAdjustment(eventId, revoked);
      return revoked;
    },

    async list(eventId, teamId) {
      return store.listAdjustments(eventId, teamId);
    },
  };
}

// ============================================================================
// In-Memory Adjustment Store Adapter (Testing)
// ============================================================================

export interface InMemoryAdjustmentStore extends AdjustmentStore {
  items: Map<string, ScoreAdjustment>;
}

function makeKey(eventId: string, adjId: string): string {
  return `${eventId}::${adjId}`;
}

export function createInMemoryAdjustmentStore(
  initial: ScoreAdjustment[] = []
): InMemoryAdjustmentStore {
  const items = new Map<string, ScoreAdjustment>();
  for (const adj of initial) {
    items.set(makeKey(adj.eventId, adj.id), structuredClone(adj));
  }

  return {
    items,

    async createAdjustment(eventId, adjustment) {
      items.set(makeKey(eventId, adjustment.id), structuredClone(adjustment));
    },

    async getAdjustment(eventId, adjId) {
      const found = items.get(makeKey(eventId, adjId));
      return found ? structuredClone(found) : null;
    },

    async revokeAdjustment(eventId, adjustment) {
      items.set(makeKey(eventId, adjustment.id), structuredClone(adjustment));
    },

    async listAdjustments(eventId, teamId) {
      const result: ScoreAdjustment[] = [];
      for (const adj of items.values()) {
        if (adj.eventId !== eventId) continue;
        if (teamId && adj.teamId !== teamId) continue;
        result.push(structuredClone(adj));
      }
      return result.sort((a, b) => b.createdAt - a.createdAt);
    },
  };
}
