import {
  DEFAULT_BOARD_ID,
  type BoardIndexEntry,
  type ConditionClause,
  type ConditionExpression,
  type ScoreAdjustment,
  type TeamAccessDoc,
  type TileDefinition,
  type TileProgressState,
} from '../types';
import { normalizeTileStatus } from './tileStyle';

export interface ScoreEvent {
  points: number;
  timestamp: number;
}

export interface ConditionEvalContext {
  tileStates: Record<string, TileProgressState>;
  tiles: Record<string, TileDefinition>;
  boards: BoardIndexEntry[];
  boardScores: Record<string, number>;
  boardTileCounts: Record<string, number>;
  boardScoreEvents?: Record<string, ScoreEvent[]>;
  boardTileEvents?: Record<string, number[]>;
  requireVerified: boolean;
  defaultBoardId?: string;
}

export interface EvaluatedConditionClause {
  clause: ConditionClause;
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

export interface ResolveTeamProgressionInput {
  boards?: BoardIndexEntry[] | null;
  tiles: Record<string, TileDefinition>;
  baseTileStates: Record<string, TileProgressState>;
  adjustments?: ScoreAdjustment[];
  scoreOnVerifiedOnly: boolean;
  boardUnlockOnVerifiedOnly?: boolean;
  raceFinishConditions?: ConditionExpression | null;
  accessOverride?: Pick<
    TeamAccessDoc,
    'manualUnlockedBoardIds' | 'manualLockedBoardIds'
  > | null;
}

export interface ResolvedTeamProgression {
  boards: BoardIndexEntry[];
  tileStates: Record<string, TileProgressState>;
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

function isStateQualifying(
  state: TileProgressState | undefined,
  requireVerified: boolean
): boolean {
  if (!state) return false;
  const canonical = normalizeTileStatus(state.status);
  return requireVerified
    ? canonical === 'verified'
    : canonical === 'verified' || canonical === 'submitted';
}

function resolveStateCompletionTime(state: TileProgressState): number | null {
  const ts = state.completedAt ?? state.timestamp ?? state.verifiedAt;
  return typeof ts === 'number' && ts > 0 ? ts : null;
}

export function resolveEventBoards(
  boards?: BoardIndexEntry[] | null,
  fallbackTitle: string = 'Main Board'
): BoardIndexEntry[] {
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
  tile: Pick<TileDefinition, 'boardId'>,
  defaultBoardId: string = DEFAULT_BOARD_ID
): string {
  return tile.boardId && tile.boardId.trim().length > 0 ? tile.boardId : defaultBoardId;
}

export function legacyPrerequisitesToCondition(
  prerequisites?: string[][] | null
): ConditionExpression {
  if (!prerequisites || prerequisites.length === 0) return [];
  return prerequisites
    .map((group) => ({
      allOf: (group || [])
        .filter((id) => Boolean(id && id.trim().length > 0))
        .map((tileId): ConditionClause => ({ type: 'tile', tileId })),
    }))
    .filter((group) => group.allOf.length > 0);
}

export function getEffectiveTileConditions(
  tile: Pick<TileDefinition, 'unlockConditions' | 'prerequisites'>
): ConditionExpression {
  if (tile.unlockConditions && tile.unlockConditions.length > 0) {
    return tile.unlockConditions;
  }
  return legacyPrerequisitesToCondition(tile.prerequisites);
}

export function getReferencedTileIds(condition?: ConditionExpression | null): string[] {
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

export function getReferencedBoardIds(condition?: ConditionExpression | null): string[] {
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
  boards: Array<{ id: string; tiles: Record<string, TileDefinition> }>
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
  boards: BoardIndexEntry[]
): string {
  const titleById = new Map(boards.map((b) => [b.id, b.title || b.id]));
  return boardIds.map((id) => titleById.get(id) || id).join(' + ');
}

/**
 * Finds the timestamp when a running score last crossed from `< minPoints` to `>= minPoints`.
 * Handles both monotonic positive events and negative board-scoped penalty adjustments.
 */
function findThresholdCrossedAt(
  events: ScoreEvent[],
  minPoints: number
): number | null {
  if (minPoints <= 0) return null;
  if (events.length === 0) return null;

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
  clause: ConditionClause,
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
  condition: ConditionExpression | null | undefined,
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

/**
 * Computes settled multi-board progression, auto-completed Bonus Tiles, board subtotals,
 * manual Score Adjustments, unlocked Board IDs, furthest Board, and Race Finish timestamp.
 *
 * Uses a bounded fixed-point loop so cascading auto-bonus → board unlock chains settle cleanly.
 */
export function resolveTeamProgression(
  input: ResolveTeamProgressionInput
): ResolvedTeamProgression {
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

  const tileStates: Record<string, TileProgressState> = { ...input.baseTileStates };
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

    // 1. Evaluate auto-complete Bonus Tiles on unlocked boards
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
          pointsAwarded: tile.points,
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

    // 2. Evaluate locked boards (using boardUnlockOnVerifiedOnly)
    let boardUnlocked = false;
    for (const board of boards) {
      if (unlockedSet.has(board.id) || manualLocked.has(board.id)) continue;
      if (!board.unlockConditions || board.unlockConditions.length === 0) {
        unlockedSet.add(board.id);
        boardUnlocked = true;
        continue;
      }

      // Compute board aggregates honoring boardUnlockOnVerifiedOnly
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
    tileStates,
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

function buildBoardUnlockContext(params: {
  boards: BoardIndexEntry[];
  tiles: Record<string, TileDefinition>;
  tileStates: Record<string, TileProgressState>;
  adjustments: ScoreAdjustment[];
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
