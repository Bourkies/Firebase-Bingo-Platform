import type { ScoreAdjustment, ScoreAdjustmentScope, TeamAccessDoc } from '../types';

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

export type AdjustmentFormField = 'teamId' | 'delta' | 'boardId' | 'reason';

export interface ParsedAdjustmentFormValue {
  teamId: string;
  scope: ScoreAdjustmentScope;
  boardId: string | null;
  delta: number;
  reason: string;
}

export type AdjustmentFormValidationResult =
  | { ok: true; value: ParsedAdjustmentFormValue }
  | { ok: false; field: AdjustmentFormField; error: string };

const MAX_ADJUSTMENT_DELTA = 100000;
const MAX_ADJUSTMENT_REASON_LENGTH = 500;

export function parseAdjustmentFormInput(input: {
  teamId: string;
  scope: ScoreAdjustmentScope;
  boardId?: string | null;
  deltaInput: string;
  reason: string;
}): AdjustmentFormValidationResult {
  const teamId = input.teamId.trim();
  if (!teamId) {
    return { ok: false, field: 'teamId', error: 'Please select a team.' };
  }

  const trimmedDelta = input.deltaInput.trim();
  const delta = Number(trimmedDelta);
  if (!trimmedDelta || !Number.isFinite(delta) || delta === 0) {
    return {
      ok: false,
      field: 'delta',
      error: 'Enter a non-zero number (e.g., 5 for bonus or -5 for penalty).',
    };
  }
  if (Math.abs(delta) > MAX_ADJUSTMENT_DELTA) {
    return {
      ok: false,
      field: 'delta',
      error: 'Points delta must be between -100,000 and 100,000.',
    };
  }

  const reason = input.reason.trim();
  if (!reason) {
    return {
      ok: false,
      field: 'reason',
      error: 'A reason is required for every score adjustment.',
    };
  }
  if (reason.length > MAX_ADJUSTMENT_REASON_LENGTH) {
    return {
      ok: false,
      field: 'reason',
      error: 'Adjustment reason must be 500 characters or fewer.',
    };
  }

  const boardId = input.scope === 'board' ? input.boardId?.trim() || null : null;
  if (input.scope === 'board' && !boardId) {
    return {
      ok: false,
      field: 'boardId',
      error: 'Select a board for a board-scoped adjustment.',
    };
  }

  return {
    ok: true,
    value: {
      teamId,
      scope: input.scope,
      boardId,
      delta,
      reason,
    },
  };
}

export type BoardOverrideMode = 'auto' | 'force_unlock' | 'force_lock';

export interface BoardOverrideArrays {
  manualUnlockedBoardIds: string[];
  manualLockedBoardIds: string[];
}

type TeamAccessOverridesSlice =
  | Pick<TeamAccessDoc, 'manualUnlockedBoardIds' | 'manualLockedBoardIds'>
  | null
  | undefined;

/**
 * Resolves the effective manual override mode for a board (ADR-0010: force-lock wins over force-unlock).
 */
export function getBoardOverrideMode(
  teamAccess: TeamAccessOverridesSlice,
  boardId: string
): BoardOverrideMode {
  if (teamAccess?.manualLockedBoardIds?.includes(boardId)) {
    return 'force_lock';
  }
  if (teamAccess?.manualUnlockedBoardIds?.includes(boardId)) {
    return 'force_unlock';
  }
  return 'auto';
}

/**
 * Transitions manual board override arrays for a single board while preserving other boards,
 * deduplicating entries, and ensuring `boardId` never appears in both arrays.
 */
export function applyBoardOverrideMode(
  teamAccess: TeamAccessOverridesSlice,
  boardId: string,
  mode: BoardOverrideMode
): BoardOverrideArrays {
  const prevUnlocked = Array.from(
    new Set((teamAccess?.manualUnlockedBoardIds || []).filter((id) => id !== boardId))
  );
  const prevLocked = Array.from(
    new Set((teamAccess?.manualLockedBoardIds || []).filter((id) => id !== boardId))
  );

  return {
    manualUnlockedBoardIds: mode === 'force_unlock' ? [...prevUnlocked, boardId] : prevUnlocked,
    manualLockedBoardIds: mode === 'force_lock' ? [...prevLocked, boardId] : prevLocked,
  };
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

export interface AdjustmentMutationResult {
  adjustment: ScoreAdjustment;
  recalcPending: boolean;
  recalcError: string | null;
}

export interface AdjustmentService {
  create(input: Omit<PrepareScoreAdjustmentInput, 'now'>): Promise<AdjustmentMutationResult>;
  revoke(params: {
    eventId: string;
    adjId: string;
    actor: AdjustmentActor;
    revokeReason?: string | null;
  }): Promise<AdjustmentMutationResult>;
  list(eventId: string, teamId?: string): Promise<ScoreAdjustment[]>;
}

export function createAdjustmentService(
  store: AdjustmentStore,
  options?: {
    now?: () => number;
    recalculateTeamProgress?: (eventId: string, teamId: string) => Promise<unknown>;
  }
): AdjustmentService {
  const getNow = options?.now ?? Date.now;
  const recalcFn = options?.recalculateTeamProgress;

  async function runRecalc(
    eventId: string,
    teamId: string
  ): Promise<{ recalcPending: boolean; recalcError: string | null }> {
    if (!recalcFn) {
      return { recalcPending: false, recalcError: null };
    }
    try {
      await recalcFn(eventId, teamId);
      return { recalcPending: false, recalcError: null };
    } catch (err) {
      return {
        recalcPending: true,
        recalcError:
          err instanceof Error
            ? err.message
            : 'Progress recalculation will sync shortly.',
      };
    }
  }

  return {
    async create(input) {
      const adjustment = prepareScoreAdjustment({ ...input, now: getNow() });
      await store.createAdjustment(input.eventId, adjustment);
      const recalc = await runRecalc(input.eventId, adjustment.teamId);
      return { adjustment, ...recalc };
    },

    async revoke({ eventId, adjId, actor, revokeReason }) {
      const existing = await store.getAdjustment(eventId, adjId);
      if (!existing) {
        throw new AdjustmentValidationError(`Score adjustment [${adjId}] not found.`);
      }
      const revoked = prepareRevokeAdjustment(existing, actor, revokeReason, getNow());
      await store.revokeAdjustment(eventId, revoked);
      const recalc = await runRecalc(eventId, revoked.teamId);
      return { adjustment: revoked, ...recalc };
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
