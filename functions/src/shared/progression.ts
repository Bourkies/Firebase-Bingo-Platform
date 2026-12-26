/**
 * Zero-dependency shared multi-board progression, unified condition evaluator,
 * and ranking comparator used by BOTH the React client and Cloud Functions.
 *
 * IMPORTANT: Do not import Zod, Firebase, or React here.
 */

export const DEFAULT_BOARD_ID = 'board_1';

export type ScoringModeLike = 'total_points' | 'tile_count' | 'board_race';

export interface TileCompleteClauseLike {
  type: 'tile';
  tileId: string;
}

export interface BoardPointsClauseLike {
  type: 'board_points';
  boardIds: string[];
  minPoints: number;
}

export interface BoardTilesClauseLike {
  type: 'board_tiles';
  boardIds: string[];
  minTiles: number;
}

export interface AllStandardTilesClauseLike {
  type: 'all_standard_tiles';
  boardId: string;
}

export type ConditionClauseLike =
  | TileCompleteClauseLike
  | BoardPointsClauseLike
  | BoardTilesClauseLike
  | AllStandardTilesClauseLike;

export interface ConditionGroupLike {
  allOf: ConditionClauseLike[];
}

export type ConditionExpressionLike = ConditionGroupLike[];

export interface BoardIndexEntryLike {
  id: string;
  order: number;
  title: string;
  hideTitleUntilUnlocked: boolean;
  coverImageUrl: string | null;
  censoredBoardImageUrl: string | null;
  unlockConditions: ConditionExpressionLike;
}

export interface TileDefinitionLike {
  id: string;
  name?: string;
  points?: number;
  boardId?: string;
  prerequisites?: string[][];
  unlockConditions?: ConditionExpressionLike;
  isBonusTile?: boolean;
  autoCompleteOnUnlock?: boolean;
}

export interface TileProgressStateLike {
  status: string;
  timestamp: number;
  completedAt?: number | null;
  verifiedAt?: number | null;
  verifiedBy?: string | null;
  playerIds: string[];
  players: string[];
  pointsAwarded: number;
  evidence: Array<{ id: string; label: string; url: string }>;
  evidenceUrl?: string | null;
  submissionId?: string | null;
  adminFeedback?: string | null;
}

export interface ScoreAdjustmentLike {
  id: string;
  teamId: string;
  scope: 'event' | 'board';
  boardId?: string | null;
  delta: number;
  createdAt: number;
  isRevoked?: boolean;
}

export interface TeamAccessOverrideLike {
  manualUnlockedBoardIds?: string[];
  manualLockedBoardIds?: string[];
}

export interface StandingsSummaryEntryLike {
  teamId: string;
  rank: number;
  score: number;
  completedCount: number;
  furthestBoardId: string | null;
  furthestBoardOrder: number;
  furthestBoardScore: number;
  furthestBoardTileCount: number;
  finishedAt: number | null;
  lastCompletionTime: number;
  boardScores: Record<string, number>;
  boardTileCounts: Record<string, number>;
  bonusTileScore: number;
  adjustmentScore: number;
}

export interface StandingsSummaryDocLike {
  eventId: string;
  scoringMode: ScoringModeLike;
  entries: StandingsSummaryEntryLike[];
  updatedAt: number;
}

export interface ScoreEvent {
  points: number;
  timestamp: number;
}

export interface ConditionEvalContext<
  TState extends TileProgressStateLike = TileProgressStateLike,
  TTile extends TileDefinitionLike = TileDefinitionLike,
  TBoard extends BoardIndexEntryLike = BoardIndexEntryLike,
> {
  tileStates: Record<string, TState>;
  tiles: Record<string, TTile>;
  boards: TBoard[];
  boardScores: Record<string, number>;
  boardTileCounts: Record<string, number>;
  boardScoreEvents?: Record<string, ScoreEvent[]>;
  boardTileEvents?: Record<string, number[]>;
  requireVerified: boolean;
  defaultBoardId?: string;
}

export interface EvaluatedConditionClause {
  clause: ConditionClauseLike;
  satisfied: boolean;
  currentValue: number;
  targetValue: number;
  satisfiedAt: number | null;
  label: string;
}

export interface EvaluatedConditionGroup {
  satisfied: boolean;
  satisfiedAt: number | null;
  clauses: EvaluatedConditionClause[];
}

export interface ConditionEvalResult {
  satisfied: boolean;
  satisfiedAt: number | null;
  groups: EvaluatedConditionGroup[];
}

export interface ResolveTeamProgressionInput<
  TState extends TileProgressStateLike = TileProgressStateLike,
  TTile extends TileDefinitionLike = TileDefinitionLike,
  TBoard extends BoardIndexEntryLike = BoardIndexEntryLike,
> {
  boards?: TBoard[] | null;
  tiles: Record<string, TTile>;
  baseTileStates: Record<string, TState>;
  adjustments?: ScoreAdjustmentLike[];
  scoreOnVerifiedOnly: boolean;
  boardUnlockOnVerifiedOnly?: boolean;
  raceFinishConditions?: ConditionExpressionLike | null;
  accessOverride?: TeamAccessOverrideLike | null;
}

export interface ResolvedTeamProgression<
  TState extends TileProgressStateLike = TileProgressStateLike,
> {
  boards: BoardIndexEntryLike[];
  tileStates: Record<string, TState>;
  autoCompletedTileIds: string[];
  boardScores: Record<string, number>;
  boardTileCounts: Record<string, number>;
  boardStandardTileCounts: Record<string, number>;
  boardScoreEvents: Record<string, ScoreEvent[]>;
  boardTileEvents: Record<string, number[]>;
  bonusTileScore: number;
  adjustmentScore: number;
  totalScore: number;
  unlockedBoardIds: string[];
  furthestBoardId: string | null;
  furthestBoardOrder: number;
  finishedAt: number | null;
  hasAdvancedFeatures: boolean;
}

export function normalizeTileStatusSimple(status: string | undefined | null): string {
  if (!status) return 'locked';
  const norm = status.trim().toLowerCase().replace(/[\s-]+/g, '_');
  if (norm === 'verified' || norm === 'approved' || norm === 'completed') return 'verified';
  if (norm === 'submitted' || norm === 'pending' || norm === 'pending_review') return 'submitted';
  if (norm === 'needs_action' || norm === 'rejected' || norm === 'changes_requested') {
    return 'needs_action';
  }
  if (norm === 'partially_complete' || norm === 'draft' || norm === 'in_progress') {
    return 'partially_complete';
  }
  if (norm === 'unlocked' || norm === 'available') return 'unlocked';
  return 'locked';
}

function isStateQualifying(
  state: TileProgressStateLike | undefined,
  requireVerified: boolean
): boolean {
  if (!state) return false;
  const canonical = normalizeTileStatusSimple(state.status);
  return requireVerified
    ? canonical === 'verified'
    : canonical === 'verified' || canonical === 'submitted';
}

function resolveStateCompletionTime(state: TileProgressStateLike): number | null {
  const ts = state.completedAt ?? state.timestamp ?? state.verifiedAt;
  return typeof ts === 'number' && ts > 0 ? ts : null;
}

export function resolveEventBoards(
  boards?: BoardIndexEntryLike[] | null,
  fallbackTitle: string = 'Main Board'
): BoardIndexEntryLike[] {
  if (!boards || boards.length === 0) {
    return [
      {
        id: DEFAULT_BOARD_ID,
        order: 0,
        title: fallbackTitle,
        hideTitleUntilUnlocked: false,
        coverImageUrl: null,
        censoredBoardImageUrl: null,
        unlockConditions: [],
      },
    ];
  }
  return [...boards].sort((a, b) => a.order - b.order);
}

export function getTileBoardId(
  tile: { boardId?: string | null },
  defaultBoardId: string = DEFAULT_BOARD_ID
): string {
  return tile.boardId && tile.boardId.trim().length > 0 ? tile.boardId : defaultBoardId;
}

export function legacyPrerequisitesToCondition(
  prerequisites?: string[][] | null
): ConditionExpressionLike {
  if (!prerequisites || prerequisites.length === 0) return [];
  return prerequisites
    .map((group) => ({
      allOf: (group || [])
        .filter((id) => Boolean(id && id.trim().length > 0))
        .map((tileId): ConditionClauseLike => ({ type: 'tile', tileId })),
    }))
    .filter((group) => group.allOf.length > 0);
}

export function getEffectiveTileConditions(
  tile: Pick<TileDefinitionLike, 'unlockConditions' | 'prerequisites'>
): ConditionExpressionLike {
  if (tile.unlockConditions && tile.unlockConditions.length > 0) {
    return tile.unlockConditions;
  }
  return legacyPrerequisitesToCondition(tile.prerequisites);
}

export function getReferencedTileIds(condition?: ConditionExpressionLike | null): string[] {
  if (!condition || condition.length === 0) return [];
  const ids = new Set<string>();
  for (const group of condition) {
    for (const clause of group.allOf || []) {
      if (clause.type === 'tile') {
        ids.add(clause.tileId);
      }
    }
  }
  return Array.from(ids);
}

export function getReferencedBoardIds(condition?: ConditionExpressionLike | null): string[] {
  if (!condition || condition.length === 0) return [];
  const ids = new Set<string>();
  for (const group of condition) {
    for (const clause of group.allOf || []) {
      if (clause.type === 'board_points' || clause.type === 'board_tiles') {
        for (const bid of clause.boardIds) ids.add(bid);
      } else if (clause.type === 'all_standard_tiles') {
        ids.add(clause.boardId);
      }
    }
  }
  return Array.from(ids);
}

export function validateUniqueTileIdsAcrossBoards(
  boards: Array<{ id: string; tiles: Record<string, TileDefinitionLike> }>
): { ok: true } | { ok: false; duplicates: Array<{ tileId: string; boardIds: string[] }> } {
  const seen = new Map<string, string[]>();
  for (const board of boards) {
    for (const tileId of Object.keys(board.tiles || {})) {
      const list = seen.get(tileId);
      if (list) {
        if (!list.includes(board.id)) list.push(board.id);
      } else {
        seen.set(tileId, [board.id]);
      }
    }
  }

  const duplicates: Array<{ tileId: string; boardIds: string[] }> = [];
  for (const [tileId, boardIds] of seen.entries()) {
    if (boardIds.length > 1) {
      duplicates.push({ tileId, boardIds });
    }
  }

  if (duplicates.length > 0) {
    return { ok: false, duplicates };
  }
  return { ok: true };
}

function formatBoardLabel(
  boardIds: string[],
  boards: BoardIndexEntryLike[]
): string {
  const titleById = new Map(boards.map((b) => [b.id, b.title || b.id]));
  return boardIds.map((id) => titleById.get(id) || id).join(' + ');
}

/**
 * Finds the timestamp when a running score last crossed from `< minPoints` to `>= minPoints`.
 * Handles both monotonic positive events and negative board-scoped penalty adjustments.
 */
function findThresholdCrossedAt(events: ScoreEvent[], minPoints: number): number | null {
  if (minPoints <= 0 || events.length === 0) return null;

  const sorted = [...events].sort((a, b) => a.timestamp - b.timestamp);
  let running = 0;
  let lastCrossAt: number | null = null;

  for (const ev of sorted) {
    const prev = running;
    running += ev.points;
    if (prev < minPoints && running >= minPoints && ev.timestamp > 0) {
      lastCrossAt = ev.timestamp;
    }
  }

  return running >= minPoints ? lastCrossAt : null;
}

function evaluateClause(
  clause: ConditionClauseLike,
  ctx: ConditionEvalContext
): EvaluatedConditionClause {
  const defaultBoardId = ctx.defaultBoardId ?? ctx.boards[0]?.id ?? DEFAULT_BOARD_ID;

  if (clause.type === 'tile') {
    const state = ctx.tileStates[clause.tileId];
    const satisfied = isStateQualifying(state, ctx.requireVerified);
    const tileName = ctx.tiles[clause.tileId]?.name || clause.tileId;
    return {
      clause,
      satisfied,
      currentValue: satisfied ? 1 : 0,
      targetValue: 1,
      satisfiedAt: satisfied && state ? resolveStateCompletionTime(state) : null,
      label: `Complete ${tileName}`,
    };
  }

  if (clause.type === 'board_points') {
    const rawSum = clause.boardIds.reduce(
      (sum, bid) => sum + (ctx.boardScores[bid] ?? 0),
      0
    );
    const currentValue = Math.max(0, rawSum);
    const satisfied = currentValue >= clause.minPoints;
    let satisfiedAt: number | null = null;

    if (satisfied && clause.minPoints > 0 && ctx.boardScoreEvents) {
      const merged: ScoreEvent[] = [];
      for (const bid of clause.boardIds) {
        const evs = ctx.boardScoreEvents[bid];
        if (evs) merged.push(...evs);
      }
      satisfiedAt = findThresholdCrossedAt(merged, clause.minPoints);
    }

    return {
      clause,
      satisfied,
      currentValue,
      targetValue: clause.minPoints,
      satisfiedAt,
      label: `${formatBoardLabel(clause.boardIds, ctx.boards)} points (${currentValue}/${clause.minPoints})`,
    };
  }

  if (clause.type === 'board_tiles') {
    const currentValue = clause.boardIds.reduce(
      (sum, bid) => sum + (ctx.boardTileCounts[bid] ?? 0),
      0
    );
    const satisfied = currentValue >= clause.minTiles;
    let satisfiedAt: number | null = null;

    if (satisfied && ctx.boardTileEvents) {
      const merged: number[] = [];
      for (const bid of clause.boardIds) {
        const evs = ctx.boardTileEvents[bid];
        if (evs) merged.push(...evs);
      }
      merged.sort((a, b) => a - b);
      const ts = merged[clause.minTiles - 1];
      satisfiedAt = typeof ts === 'number' && ts > 0 ? ts : null;
    }

    return {
      clause,
      satisfied,
      currentValue,
      targetValue: clause.minTiles,
      satisfiedAt,
      label: `${formatBoardLabel(clause.boardIds, ctx.boards)} tiles (${currentValue}/${clause.minTiles})`,
    };
  }

  // clause.type === 'all_standard_tiles'
  const standardTiles = Object.values(ctx.tiles).filter(
    (tile) => getTileBoardId(tile, defaultBoardId) === clause.boardId && !tile.isBonusTile
  );
  const targetValue = standardTiles.length;

  if (targetValue === 0) {
    return {
      clause,
      satisfied: false,
      currentValue: 0,
      targetValue: 0,
      satisfiedAt: null,
      label: `All standard tiles on ${formatBoardLabel([clause.boardId], ctx.boards)} (0/0)`,
    };
  }

  let currentValue = 0;
  let maxTs: number | null = null;
  for (const tile of standardTiles) {
    const state = ctx.tileStates[tile.id];
    if (!isStateQualifying(state, ctx.requireVerified)) continue;
    currentValue += 1;
    const ts = state ? resolveStateCompletionTime(state) : null;
    if (ts !== null && (maxTs === null || ts > maxTs)) {
      maxTs = ts;
    }
  }

  const satisfied = currentValue === targetValue;
  return {
    clause,
    satisfied,
    currentValue,
    targetValue,
    satisfiedAt: satisfied ? maxTs : null,
    label: `All standard tiles on ${formatBoardLabel([clause.boardId], ctx.boards)} (${currentValue}/${targetValue})`,
  };
}

export function evaluateCondition(
  condition: ConditionExpressionLike | null | undefined,
  ctx: ConditionEvalContext
): ConditionEvalResult {
  if (!condition || condition.length === 0) {
    return { satisfied: true, satisfiedAt: null, groups: [] };
  }

  const groups: EvaluatedConditionGroup[] = condition.map((group) => {
    const allOf = group.allOf || [];
    if (allOf.length === 0) {
      return { satisfied: true, satisfiedAt: null, clauses: [] };
    }
    const evaluatedClauses = allOf.map((clause) => evaluateClause(clause, ctx));
    const satisfied = evaluatedClauses.every((c) => c.satisfied);
    let satisfiedAt: number | null = null;
    if (satisfied) {
      for (const c of evaluatedClauses) {
        if (c.satisfiedAt !== null && (satisfiedAt === null || c.satisfiedAt > satisfiedAt)) {
          satisfiedAt = c.satisfiedAt;
        }
      }
    }
    return { satisfied, satisfiedAt, clauses: evaluatedClauses };
  });

  const satisfiedGroups = groups.filter((g) => g.satisfied);
  if (satisfiedGroups.length === 0) {
    return { satisfied: false, satisfiedAt: null, groups };
  }

  let earliestSatisfiedAt: number | null = null;
  for (const g of satisfiedGroups) {
    if (
      g.satisfiedAt !== null &&
      (earliestSatisfiedAt === null || g.satisfiedAt < earliestSatisfiedAt)
    ) {
      earliestSatisfiedAt = g.satisfiedAt;
    }
  }

  return {
    satisfied: true,
    satisfiedAt: earliestSatisfiedAt,
    groups,
  };
}

function buildBoardUnlockContext(params: {
  boards: BoardIndexEntryLike[];
  tiles: Record<string, TileDefinitionLike>;
  tileStates: Record<string, TileProgressStateLike>;
  adjustments: ScoreAdjustmentLike[];
  requireVerified: boolean;
  defaultBoardId: string;
}): ConditionEvalContext {
  const rawBoardScores: Record<string, number> = {};
  const boardTileCounts: Record<string, number> = {};
  const boardScoreEvents: Record<string, ScoreEvent[]> = {};
  const boardTileEvents: Record<string, number[]> = {};

  for (const board of params.boards) {
    rawBoardScores[board.id] = 0;
    boardTileCounts[board.id] = 0;
    boardScoreEvents[board.id] = [];
    boardTileEvents[board.id] = [];
  }

  for (const [tileId, state] of Object.entries(params.tileStates)) {
    if (!isStateQualifying(state, params.requireVerified)) continue;
    const tile = params.tiles[tileId];
    const boardId = getTileBoardId(tile || {}, params.defaultBoardId);
    const pts = tile?.points ?? state.pointsAwarded ?? 1;
    const compTs = resolveStateCompletionTime(state);

    rawBoardScores[boardId] = (rawBoardScores[boardId] ?? 0) + pts;
    boardTileCounts[boardId] = (boardTileCounts[boardId] ?? 0) + 1;

    if (compTs !== null) {
      if (!boardTileEvents[boardId]) boardTileEvents[boardId] = [];
      boardTileEvents[boardId].push(compTs);
      if (pts !== 0) {
        if (!boardScoreEvents[boardId]) boardScoreEvents[boardId] = [];
        boardScoreEvents[boardId].push({ points: pts, timestamp: compTs });
      }
    }
  }

  for (const adj of params.adjustments) {
    if (adj.scope === 'board' && adj.boardId) {
      rawBoardScores[adj.boardId] = (rawBoardScores[adj.boardId] ?? 0) + adj.delta;
      if (!boardScoreEvents[adj.boardId]) boardScoreEvents[adj.boardId] = [];
      boardScoreEvents[adj.boardId].push({ points: adj.delta, timestamp: adj.createdAt });
    }
  }

  const boardScores: Record<string, number> = {};
  for (const [bid, score] of Object.entries(rawBoardScores)) {
    boardScores[bid] = Math.max(0, score);
  }

  return {
    tileStates: params.tileStates,
    tiles: params.tiles,
    boards: params.boards,
    boardScores,
    boardTileCounts,
    boardScoreEvents,
    boardTileEvents,
    requireVerified: params.requireVerified,
    defaultBoardId: params.defaultBoardId,
  };
}

/**
 * Computes settled multi-board progression, auto-completed Bonus Tiles, board subtotals,
 * manual Score Adjustments, unlocked Board IDs, furthest Board, and Race Finish timestamp.
 *
 * Uses a bounded fixed-point loop so cascading auto-bonus → board unlock chains settle cleanly.
 */
export function resolveTeamProgression<
  TState extends TileProgressStateLike = TileProgressStateLike,
  TTile extends TileDefinitionLike = TileDefinitionLike,
>(
  input: ResolveTeamProgressionInput<TState, TTile>
): ResolvedTeamProgression<TState> {
  const boards = resolveEventBoards(input.boards);
  const defaultBoardId = boards[0]?.id ?? DEFAULT_BOARD_ID;
  const boardById = new Map(boards.map((b) => [b.id, b]));
  const activeAdjustments = (input.adjustments || []).filter((adj) => !adj.isRevoked);
  const boardUnlockOnVerifiedOnly = input.boardUnlockOnVerifiedOnly ?? true;

  const manualLocked = new Set(input.accessOverride?.manualLockedBoardIds || []);
  const manualUnlocked = new Set(input.accessOverride?.manualUnlockedBoardIds || []);

  const unlockedSet = new Set<string>();
  for (const board of boards) {
    if (manualLocked.has(board.id)) continue;
    const isUnconstrained =
      !board.unlockConditions || board.unlockConditions.length === 0;
    if (isUnconstrained || manualUnlocked.has(board.id)) {
      unlockedSet.add(board.id);
    }
  }

  const autoBonusTiles = Object.values(input.tiles).filter(
    (tile) =>
      tile.autoCompleteOnUnlock === true &&
      getEffectiveTileConditions(tile).length > 0
  );

  const hasAdvancedFeatures =
    boards.length > 1 ||
    activeAdjustments.length > 0 ||
    autoBonusTiles.length > 0 ||
    Object.values(input.tiles).some((t) => t.isBonusTile === true) ||
    Boolean(input.raceFinishConditions && input.raceFinishConditions.length > 0);

  const tileStates: Record<string, TileProgressStateLike> = { ...input.baseTileStates };
  const autoCompletedSet = new Set<string>();

  const computeAggregates = () => {
    const rawBoardScores: Record<string, number> = {};
    const boardTileCounts: Record<string, number> = {};
    const boardStandardTileCounts: Record<string, number> = {};
    const boardScoreEvents: Record<string, ScoreEvent[]> = {};
    const boardTileEvents: Record<string, number[]> = {};

    for (const board of boards) {
      rawBoardScores[board.id] = 0;
      boardTileCounts[board.id] = 0;
      boardStandardTileCounts[board.id] = 0;
      boardScoreEvents[board.id] = [];
      boardTileEvents[board.id] = [];
    }

    let rawTotalScore = 0;
    let bonusTileScore = 0;

    for (const [tileId, state] of Object.entries(tileStates)) {
      if (!isStateQualifying(state, input.scoreOnVerifiedOnly)) continue;
      const tile = input.tiles[tileId];
      const boardId = getTileBoardId(tile || {}, defaultBoardId);
      const pts = tile?.points ?? state.pointsAwarded ?? 1;
      const compTs = resolveStateCompletionTime(state);

      rawTotalScore += pts;
      rawBoardScores[boardId] = (rawBoardScores[boardId] ?? 0) + pts;
      boardTileCounts[boardId] = (boardTileCounts[boardId] ?? 0) + 1;

      if (tile?.isBonusTile) {
        bonusTileScore += pts;
      } else {
        boardStandardTileCounts[boardId] = (boardStandardTileCounts[boardId] ?? 0) + 1;
      }

      if (compTs !== null) {
        if (!boardTileEvents[boardId]) boardTileEvents[boardId] = [];
        boardTileEvents[boardId].push(compTs);
        if (pts !== 0) {
          if (!boardScoreEvents[boardId]) boardScoreEvents[boardId] = [];
          boardScoreEvents[boardId].push({ points: pts, timestamp: compTs });
        }
      }
    }

    let adjustmentScore = 0;
    for (const adj of activeAdjustments) {
      adjustmentScore += adj.delta;
      rawTotalScore += adj.delta;
      if (adj.scope === 'board' && adj.boardId) {
        rawBoardScores[adj.boardId] = (rawBoardScores[adj.boardId] ?? 0) + adj.delta;
        if (!boardScoreEvents[adj.boardId]) boardScoreEvents[adj.boardId] = [];
        boardScoreEvents[adj.boardId].push({
          points: adj.delta,
          timestamp: adj.createdAt,
        });
      }
    }

    const boardScores: Record<string, number> = {};
    for (const [bid, score] of Object.entries(rawBoardScores)) {
      boardScores[bid] = Math.max(0, score);
    }

    for (const evs of Object.values(boardScoreEvents)) {
      evs.sort((a, b) => a.timestamp - b.timestamp);
    }
    for (const evs of Object.values(boardTileEvents)) {
      evs.sort((a, b) => a - b);
    }

    return {
      boardScores,
      boardTileCounts,
      boardStandardTileCounts,
      boardScoreEvents,
      boardTileEvents,
      bonusTileScore,
      adjustmentScore,
      totalScore: Math.max(0, rawTotalScore),
    };
  };

  let aggregates = computeAggregates();
  const maxIterations = boards.length + autoBonusTiles.length + 2;

  for (let i = 0; i < maxIterations; i++) {
    let changed = false;

    for (const tile of autoBonusTiles) {
      if (autoCompletedSet.has(tile.id)) continue;
      const existing = tileStates[tile.id];
      if (isStateQualifying(existing, input.scoreOnVerifiedOnly)) continue;

      const boardId = getTileBoardId(tile, defaultBoardId);
      if (boardById.has(boardId) && !unlockedSet.has(boardId)) continue;

      const evalResult = evaluateCondition(getEffectiveTileConditions(tile), {
        tileStates,
        tiles: input.tiles,
        boards,
        boardScores: aggregates.boardScores,
        boardTileCounts: aggregates.boardTileCounts,
        boardScoreEvents: aggregates.boardScoreEvents,
        boardTileEvents: aggregates.boardTileEvents,
        requireVerified: input.scoreOnVerifiedOnly,
        defaultBoardId,
      });

      if (evalResult.satisfied) {
        const autoTs = evalResult.satisfiedAt;
        tileStates[tile.id] = {
          status: input.scoreOnVerifiedOnly ? 'verified' : 'submitted',
          timestamp: autoTs ?? 0,
          completedAt: autoTs,
          verifiedAt: input.scoreOnVerifiedOnly ? autoTs : null,
          verifiedBy: input.scoreOnVerifiedOnly ? 'Auto Bonus' : null,
          playerIds: [],
          players: [],
          pointsAwarded: tile.points ?? 0,
          evidence: [],
          evidenceUrl: null,
          submissionId: null,
          adminFeedback: null,
        };
        autoCompletedSet.add(tile.id);
        changed = true;
      }
    }

    if (changed) {
      aggregates = computeAggregates();
    }

    let boardUnlocked = false;
    for (const board of boards) {
      if (unlockedSet.has(board.id) || manualLocked.has(board.id)) continue;
      if (!board.unlockConditions || board.unlockConditions.length === 0) {
        unlockedSet.add(board.id);
        boardUnlocked = true;
        continue;
      }

      const unlockEvalCtx =
        boardUnlockOnVerifiedOnly === input.scoreOnVerifiedOnly
          ? {
              tileStates,
              tiles: input.tiles,
              boards,
              boardScores: aggregates.boardScores,
              boardTileCounts: aggregates.boardTileCounts,
              boardScoreEvents: aggregates.boardScoreEvents,
              boardTileEvents: aggregates.boardTileEvents,
              requireVerified: boardUnlockOnVerifiedOnly,
              defaultBoardId,
            }
          : buildBoardUnlockContext({
              boards,
              tiles: input.tiles,
              tileStates,
              adjustments: activeAdjustments,
              requireVerified: boardUnlockOnVerifiedOnly,
              defaultBoardId,
            });

      const result = evaluateCondition(board.unlockConditions, unlockEvalCtx);
      if (result.satisfied) {
        unlockedSet.add(board.id);
        boardUnlocked = true;
      }
    }

    if (!changed && !boardUnlocked) {
      break;
    }
  }

  const unlockedBoardIds = boards
    .filter((b) => unlockedSet.has(b.id))
    .map((b) => b.id);

  let furthestBoardId: string | null = null;
  let furthestBoardOrder = 0;
  for (const board of boards) {
    if (unlockedSet.has(board.id)) {
      furthestBoardId = board.id;
      furthestBoardOrder = board.order;
    }
  }

  let finishedAt: number | null = null;
  if (input.raceFinishConditions && input.raceFinishConditions.length > 0) {
    const finishResult = evaluateCondition(input.raceFinishConditions, {
      tileStates,
      tiles: input.tiles,
      boards,
      boardScores: aggregates.boardScores,
      boardTileCounts: aggregates.boardTileCounts,
      boardScoreEvents: aggregates.boardScoreEvents,
      boardTileEvents: aggregates.boardTileEvents,
      requireVerified: input.scoreOnVerifiedOnly,
      defaultBoardId,
    });
    if (finishResult.satisfied) {
      finishedAt = finishResult.satisfiedAt;
    }
  }

  return {
    boards,
    tileStates: tileStates as Record<string, TState>,
    autoCompletedTileIds: Array.from(autoCompletedSet),
    boardScores: aggregates.boardScores,
    boardTileCounts: aggregates.boardTileCounts,
    boardStandardTileCounts: aggregates.boardStandardTileCounts,
    boardScoreEvents: aggregates.boardScoreEvents,
    boardTileEvents: aggregates.boardTileEvents,
    bonusTileScore: aggregates.bonusTileScore,
    adjustmentScore: aggregates.adjustmentScore,
    totalScore: aggregates.totalScore,
    unlockedBoardIds,
    furthestBoardId,
    furthestBoardOrder,
    finishedAt,
    hasAdvancedFeatures,
  };
}

export interface RankableStanding {
  score: number;
  completedCount: number;
  lastCompletionTime: number;
  furthestBoardOrder: number;
  furthestBoardScore: number;
  furthestBoardTileCount: number;
  finishedAt: number | null;
}

function compareByEarliestTimeThenCount(
  a: Pick<RankableStanding, 'completedCount' | 'lastCompletionTime'>,
  b: Pick<RankableStanding, 'completedCount' | 'lastCompletionTime'>
): number {
  if (a.lastCompletionTime === 0 && b.lastCompletionTime === 0) {
    return b.completedCount - a.completedCount;
  }
  if (a.lastCompletionTime === 0) return 1;
  if (b.lastCompletionTime === 0) return -1;
  if (a.lastCompletionTime !== b.lastCompletionTime) {
    return a.lastCompletionTime - b.lastCompletionTime;
  }
  return b.completedCount - a.completedCount;
}

export function compareStandingsByMode(
  a: RankableStanding,
  b: RankableStanding,
  scoringMode: ScoringModeLike
): number {
  if (scoringMode === 'tile_count') {
    if (b.completedCount !== a.completedCount) {
      return b.completedCount - a.completedCount;
    }
    return compareByEarliestTimeThenCount(a, b);
  }

  if (scoringMode === 'board_race') {
    const aFinished = a.finishedAt !== null;
    const bFinished = b.finishedAt !== null;
    if (aFinished !== bFinished) return aFinished ? -1 : 1;
    if (aFinished && bFinished && a.finishedAt !== b.finishedAt) {
      return (a.finishedAt ?? 0) - (b.finishedAt ?? 0);
    }
    if (b.furthestBoardOrder !== a.furthestBoardOrder) {
      return b.furthestBoardOrder - a.furthestBoardOrder;
    }
    if (b.furthestBoardScore !== a.furthestBoardScore) {
      return b.furthestBoardScore - a.furthestBoardScore;
    }
    if (b.furthestBoardTileCount !== a.furthestBoardTileCount) {
      return b.furthestBoardTileCount - a.furthestBoardTileCount;
    }
    if (b.score !== a.score) return b.score - a.score;
    return compareByEarliestTimeThenCount(a, b);
  }

  if (b.score !== a.score) return b.score - a.score;
  return compareByEarliestTimeThenCount(a, b);
}

export function compareStandingsSummaryEntries(
  a: StandingsSummaryEntryLike,
  b: StandingsSummaryEntryLike,
  scoringMode: ScoringModeLike
): number {
  return compareStandingsByMode(a, b, scoringMode);
}
