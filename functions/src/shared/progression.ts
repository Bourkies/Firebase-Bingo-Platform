/**
 * Zero-dependency shared multi-board progression, unified condition evaluator,
 * and ranking comparator used by BOTH the React client and Cloud Functions.
 *
 * IMPORTANT: Do not import Zod, Firebase, or React here.
 */

export const DEFAULT_BOARD_ID = 'board_1';

export type ScoringModeLike = 'total_points' | 'tile_count' | 'board_race';

export type RankingMetricLike =
  | 'total_points'
  | 'tile_count'
  | 'tile_progression'
  | 'board_progression';

export type RankingTieBreakerLike =
  | 'earliest_time'
  | 'tier_tile_count'
  | 'furthest_board_points'
  | 'furthest_board_tiles'
  | 'total_points'
  | 'tile_count'
  | 'hard_tiles'
  | 'last_completion_time';

export type RankingPresetLike =
  | 'total_points'
  | 'tile_count'
  | 'tile_progression_race'
  | 'board_race'
  | 'custom';

export interface ProgressionTierLike {
  id: string;
  label?: string | null;
  tileIds: string[];
}

export interface RankingSlotLike {
  metric: RankingMetricLike;
  label?: string | null;
  tieBreakers?: RankingTieBreakerLike[];
}

export interface RankingConfigLike {
  preset?: RankingPresetLike;
  slots: RankingSlotLike[];
  remainingRule: RankingSlotLike;
  progressionTiers: ProgressionTierLike[];
  showBoardPoints?: boolean;
  showTotalPoints?: boolean;
}

export interface BoardProgressTarget {
  kind: 'points' | 'tiles';
  target: number;
  source: 'next_board' | 'race_finish';
}

export interface PointDisplayOptions {
  showBoardPoints?: boolean;
  showTotalPoints?: boolean;
}

export interface TileProgressionResult {
  progressionTierIndex: number | null;
  progressionTierLabel: string | null;
  progressionReachedAt: number | null;
  progressionReachedTileId: string | null;
  progressionTierTileCount: number;
}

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
  tier?: string | null;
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
  reason?: string | null;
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
  rankedByMetric?: RankingMetricLike | null;
  rankedByLabel?: string | null;
  progressionTierIndex?: number | null;
  progressionTierLabel?: string | null;
  progressionReachedAt?: number | null;
  progressionTierTileCount?: number;
  hardTilesCompleted?: number;
}

export interface StandingsActivityItemLike {
  teamId: string;
  boardId?: string | null;
  tileId: string;
  tileName: string;
  tilePoints: number;
  status: string;
  timestamp: number;
  players: string[];
  isMasked?: boolean;
}

export interface StandingsTimelineEventLike {
  teamId: string;
  timestamp: number;
  kind: 'tile' | 'adjustment';
  delta: number;
  boardId?: string | null;
  tileId: string | null;
  tileName: string | null;
  isBonusTile?: boolean;
  players: string[];
  reason: string | null;
  isMasked?: boolean;
}

export interface StandingsSummaryDocLike {
  eventId: string;
  scoringMode: ScoringModeLike;
  entries: StandingsSummaryEntryLike[];
  recentActivity?: StandingsActivityItemLike[];
  timelineEvents?: StandingsTimelineEventLike[];
  updatedAt: number;
}

export interface BoardActivityDocLike {
  eventId: string;
  boardId: string;
  recentActivity: StandingsActivityItemLike[];
  timelineEvents: StandingsTimelineEventLike[];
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

export type CanonicalTileStatus =
  | 'locked'
  | 'unlocked'
  | 'partially_complete'
  | 'submitted'
  | 'needs_action'
  | 'verified';

export interface CanonicalTileProgressStateLike extends TileProgressStateLike {
  status: CanonicalTileStatus;
}

export interface ProgressionSubmissionLike {
  id: string;
  teamId: string;
  tileId: string;
  status: string;
  submittedAt: number;
  completedAt?: number | null;
  reviewedAt?: number | null;
  reviewedBy?: { displayName?: string | null } | null;
  isArchived?: boolean;
  contributingPlayerIds?: string[];
  contributingPlayers?: string[];
  evidence?: Array<{ id: string; label: string; url: string }>;
  evidenceUrl?: string | null;
  adminFeedback?: string | null;
}

export interface BuiltBaseTileStates {
  tileStates: Record<string, CanonicalTileProgressStateLike>;
  lastSubmissionTime: number | null;
  lastVerificationTime: number | null;
}

export interface EvaluateTeamStandingInput<
  TState extends TileProgressStateLike = TileProgressStateLike,
  TTile extends TileDefinitionLike = TileDefinitionLike,
  TBoard extends BoardIndexEntryLike = BoardIndexEntryLike,
> {
  teamId: string;
  boards?: TBoard[] | null;
  tiles: Record<string, TTile>;
  baseTileStates: Record<string, TState>;
  adjustments?: ScoreAdjustmentLike[];
  scoreOnVerifiedOnly: boolean;
  boardUnlockOnVerifiedOnly?: boolean;
  raceFinishConditions?: ConditionExpressionLike | null;
  accessOverride?: TeamAccessOverrideLike | null;
  progressionTiers?: ProgressionTierLike[] | null;
  fallbackLastCompletionTime?: number | null;
  fallbackFurthestBoardId?: string | null;
}

export interface EvaluatedTeamStanding<
  TState extends TileProgressStateLike = TileProgressStateLike,
> {
  teamId: string;
  progression: ResolvedTeamProgression<TState>;
  score: number;
  completedCount: number;
  lastCompletionTime: number;
  hardTilesCompleted: number;
  furthestBoardId: string | null;
  furthestBoardOrder: number;
  furthestBoardScore: number;
  furthestBoardTileCount: number;
  finishedAt: number | null;
  boardScores: Record<string, number>;
  boardTileCounts: Record<string, number>;
  bonusTileScore: number;
  adjustmentScore: number;
  progressionTierIndex: number | null;
  progressionTierLabel: string | null;
  progressionReachedAt: number | null;
  progressionReachedTileId: string | null;
  progressionTierTileCount: number;
}

export function normalizeTileStatusSimple(
  status: string | undefined | null
): CanonicalTileStatus {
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

export function isTileStatusScored(
  status: string | undefined | null,
  scoreOnVerifiedOnly: boolean
): boolean {
  const canonical = normalizeTileStatusSimple(status);
  return scoreOnVerifiedOnly
    ? canonical === 'verified'
    : canonical === 'verified' || canonical === 'submitted';
}

export function isHardTileTier(tier?: string | null): boolean {
  return tier === 'hard' || tier === 'elite' || tier === 'master';
}

export function resolveTileCompletionTime(state: TileProgressStateLike): number {
  if (typeof state.completedAt === 'number' && state.completedAt > 0) {
    return state.completedAt;
  }
  if (typeof state.timestamp === 'number' && state.timestamp > 0) {
    return state.timestamp;
  }
  if (typeof state.verifiedAt === 'number' && state.verifiedAt > 0) {
    return state.verifiedAt;
  }
  return 0;
}

function isStateQualifying(
  state: TileProgressStateLike | undefined,
  requireVerified: boolean
): boolean {
  return Boolean(state && isTileStatusScored(state.status, requireVerified));
}

function resolveStateCompletionTime(state: TileProgressStateLike): number | null {
  const ts = resolveTileCompletionTime(state);
  return ts > 0 ? ts : null;
}

export function selectLatestSubmissionsByTile<TSub extends ProgressionSubmissionLike>(
  submissions: TSub[],
  teamId?: string
): Record<string, TSub> {
  const latestByTile: Record<string, TSub> = {};
  for (const sub of submissions) {
    if (sub.isArchived) continue;
    if (teamId !== undefined && sub.teamId !== teamId) continue;
    const prev = latestByTile[sub.tileId];
    if (!prev || sub.submittedAt >= prev.submittedAt) {
      latestByTile[sub.tileId] = sub;
    }
  }
  return latestByTile;
}

export function buildBaseTileStatesFromSubmissions(params: {
  latestByTile: Record<string, ProgressionSubmissionLike>;
  tiles: Record<string, TileDefinitionLike>;
  scoreOnVerifiedOnly: boolean;
  includeDisplayFields?: boolean;
}): BuiltBaseTileStates {
  const {
    latestByTile,
    tiles,
    scoreOnVerifiedOnly,
    includeDisplayFields = false,
  } = params;

  const tileStates: Record<string, CanonicalTileProgressStateLike> = {};
  let lastSubmissionTime: number | null = null;
  let lastVerificationTime: number | null = null;

  for (const [tileId, sub] of Object.entries(latestByTile)) {
    const tile = tiles[tileId];
    const points = tile?.points ?? 1;
    const canonical = normalizeTileStatusSimple(sub.status);
    const scored = isTileStatusScored(canonical, scoreOnVerifiedOnly);
    const completedAt =
      canonical === 'verified' || canonical === 'submitted'
        ? sub.completedAt ?? sub.submittedAt
        : null;
    const verifiedAt =
      canonical === 'verified'
        ? sub.reviewedAt ?? sub.completedAt ?? sub.submittedAt
        : null;

    tileStates[tileId] = {
      status: canonical,
      timestamp: sub.submittedAt,
      completedAt,
      verifiedAt,
      verifiedBy:
        includeDisplayFields && canonical === 'verified'
          ? sub.reviewedBy?.displayName || 'Mod'
          : null,
      playerIds: sub.contributingPlayerIds || [],
      players: sub.contributingPlayers || [],
      pointsAwarded: scored ? points : 0,
      evidence: includeDisplayFields ? sub.evidence || [] : [],
      evidenceUrl: includeDisplayFields
        ? sub.evidenceUrl || sub.evidence?.[0]?.url || null
        : null,
      submissionId: sub.id,
      adminFeedback: includeDisplayFields ? sub.adminFeedback || null : null,
    };

    if (lastSubmissionTime === null || sub.submittedAt > lastSubmissionTime) {
      lastSubmissionTime = sub.submittedAt;
    }
    if (
      verifiedAt !== null &&
      (lastVerificationTime === null || verifiedAt > lastVerificationTime)
    ) {
      lastVerificationTime = verifiedAt;
    }
  }

  return { tileStates, lastSubmissionTime, lastVerificationTime };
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

interface BoardAggregates {
  boardScores: Record<string, number>;
  boardTileCounts: Record<string, number>;
  boardStandardTileCounts: Record<string, number>;
  boardScoreEvents: Record<string, ScoreEvent[]>;
  boardTileEvents: Record<string, number[]>;
  bonusTileScore: number;
  adjustmentScore: number;
  totalScore: number;
}

function computeBoardAggregates(params: {
  boards: BoardIndexEntryLike[];
  tiles: Record<string, TileDefinitionLike>;
  tileStates: Record<string, TileProgressStateLike>;
  adjustments: ScoreAdjustmentLike[];
  requireVerified: boolean;
  defaultBoardId: string;
}): BoardAggregates {
  const rawBoardScores: Record<string, number> = {};
  const boardTileCounts: Record<string, number> = {};
  const boardStandardTileCounts: Record<string, number> = {};
  const boardScoreEvents: Record<string, ScoreEvent[]> = {};
  const boardTileEvents: Record<string, number[]> = {};

  for (const board of params.boards) {
    rawBoardScores[board.id] = 0;
    boardTileCounts[board.id] = 0;
    boardStandardTileCounts[board.id] = 0;
    boardScoreEvents[board.id] = [];
    boardTileEvents[board.id] = [];
  }

  let rawTotalScore = 0;
  let bonusTileScore = 0;

  for (const [tileId, state] of Object.entries(params.tileStates)) {
    if (!isStateQualifying(state, params.requireVerified)) continue;
    const tile = params.tiles[tileId];
    const boardId = getTileBoardId(tile || {}, params.defaultBoardId);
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
  for (const adj of params.adjustments) {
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

  const runAggregates = (requireVerified: boolean): BoardAggregates =>
    computeBoardAggregates({
      boards,
      tiles: input.tiles,
      tileStates,
      adjustments: activeAdjustments,
      requireVerified,
      defaultBoardId,
    });

  let aggregates = runAggregates(input.scoreOnVerifiedOnly);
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
      aggregates = runAggregates(input.scoreOnVerifiedOnly);
    }

    let boardUnlocked = false;
    for (const board of boards) {
      if (unlockedSet.has(board.id) || manualLocked.has(board.id)) continue;
      if (!board.unlockConditions || board.unlockConditions.length === 0) {
        unlockedSet.add(board.id);
        boardUnlocked = true;
        continue;
      }

      const unlockAgg =
        boardUnlockOnVerifiedOnly === input.scoreOnVerifiedOnly
          ? aggregates
          : runAggregates(boardUnlockOnVerifiedOnly);

      const result = evaluateCondition(board.unlockConditions, {
        tileStates,
        tiles: input.tiles,
        boards,
        boardScores: unlockAgg.boardScores,
        boardTileCounts: unlockAgg.boardTileCounts,
        boardScoreEvents: unlockAgg.boardScoreEvents,
        boardTileEvents: unlockAgg.boardTileEvents,
        requireVerified: boardUnlockOnVerifiedOnly,
        defaultBoardId,
      });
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
  progressionTierIndex?: number | null;
  progressionReachedAt?: number | null;
  progressionTierTileCount?: number;
  hardTilesCompleted?: number;
}

export function resolveUseTilePoints(
  config?: {
    useTilePoints?: boolean | null;
    scoringMode?: ScoringModeLike | null;
  } | null
): boolean {
  if (typeof config?.useTilePoints === 'boolean') {
    return config.useTilePoints;
  }
  return config?.scoringMode !== 'tile_count';
}

export function resolveShowBoardPoints(
  config?: {
    useTilePoints?: boolean | null;
    scoringMode?: ScoringModeLike | null;
    rankingConfig?: Pick<RankingConfigLike, 'showBoardPoints'> | null;
  } | null,
  isMultiBoard: boolean = true
): boolean {
  if (!resolveUseTilePoints(config) || !isMultiBoard) {
    return false;
  }
  return config?.rankingConfig?.showBoardPoints !== false;
}

export function resolveShowTotalPoints(
  config?: {
    useTilePoints?: boolean | null;
    scoringMode?: ScoringModeLike | null;
    rankingConfig?: Pick<RankingConfigLike, 'showTotalPoints'> | null;
  } | null,
  isMultiBoard: boolean = false
): boolean {
  if (!resolveUseTilePoints(config)) {
    return false;
  }
  if (!isMultiBoard) {
    return true;
  }
  return config?.rankingConfig?.showTotalPoints !== false;
}

/**
 * Extracts a single-board unlock or race-finish target threshold for displaying
 * `current / target` progress on a board (never exposes rival or next-board titles).
 */
export function resolveBoardProgressTarget(params: {
  boardId: string;
  boards: BoardIndexEntryLike[];
  raceFinishConditions?: ConditionExpressionLike | null;
  tiles?: Record<string, TileDefinitionLike>;
  useTilePoints: boolean;
}): BoardProgressTarget | null {
  const { boardId, boards, raceFinishConditions, tiles, useTilePoints } = params;
  const idx = boards.findIndex((b) => b.id === boardId);
  if (idx < 0) return null;

  const isFinalBoard = idx === boards.length - 1;
  const source: 'next_board' | 'race_finish' = isFinalBoard
    ? 'race_finish'
    : 'next_board';
  const condition = isFinalBoard
    ? raceFinishConditions
    : boards[idx + 1]?.unlockConditions;

  if (!condition || condition.length === 0) return null;

  const nonEmptyGroups = condition.filter((g) => (g.allOf || []).length > 0);
  if (nonEmptyGroups.length === 0) return null;

  const defaultBoardId = boards[0]?.id ?? DEFAULT_BOARD_ID;

  if (useTilePoints) {
    const pointTargets: number[] = [];
    for (const group of nonEmptyGroups) {
      let maxMinPoints = 0;
      for (const clause of group.allOf || []) {
        if (
          clause.type === 'board_points' &&
          clause.boardIds.length === 1 &&
          clause.boardIds[0] === boardId &&
          clause.minPoints > 0
        ) {
          maxMinPoints = Math.max(maxMinPoints, clause.minPoints);
        }
      }
      if (maxMinPoints <= 0) {
        pointTargets.length = 0;
        break;
      }
      pointTargets.push(maxMinPoints);
    }
    if (pointTargets.length === nonEmptyGroups.length) {
      return {
        kind: 'points',
        target: Math.min(...pointTargets),
        source,
      };
    }
  }

  const standardCount = tiles
    ? Object.values(tiles).filter(
        (t) => getTileBoardId(t, defaultBoardId) === boardId && !t.isBonusTile
      ).length
    : 0;

  const tileTargets: number[] = [];
  for (const group of nonEmptyGroups) {
    let maxMinTiles = 0;
    for (const clause of group.allOf || []) {
      if (
        clause.type === 'board_tiles' &&
        clause.boardIds.length === 1 &&
        clause.boardIds[0] === boardId &&
        clause.minTiles > 0
      ) {
        maxMinTiles = Math.max(maxMinTiles, clause.minTiles);
      } else if (
        clause.type === 'all_standard_tiles' &&
        clause.boardId === boardId &&
        standardCount > 0
      ) {
        maxMinTiles = Math.max(maxMinTiles, standardCount);
      }
    }
    if (maxMinTiles <= 0) {
      tileTargets.length = 0;
      break;
    }
    tileTargets.push(maxMinTiles);
  }
  if (tileTargets.length === nonEmptyGroups.length) {
    return {
      kind: 'tiles',
      target: Math.min(...tileTargets),
      source,
    };
  }

  return null;
}

export function getDefaultTieBreakers(
  metric: RankingMetricLike,
  useTilePoints: boolean,
  options?: PointDisplayOptions
): RankingTieBreakerLike[] {
  const allowBoardPoints = useTilePoints && options?.showBoardPoints !== false;
  const allowTotalPoints = useTilePoints && options?.showTotalPoints !== false;

  if (metric === 'tile_progression') {
    return [
      'earliest_time',
      allowTotalPoints ? 'total_points' : 'tile_count',
      'last_completion_time',
    ];
  }
  if (metric === 'board_progression') {
    const list: RankingTieBreakerLike[] = [];
    if (allowBoardPoints) {
      list.push('furthest_board_points');
    }
    list.push('furthest_board_tiles');
    if (allowTotalPoints) {
      list.push('total_points');
    } else if (!allowBoardPoints) {
      list.push('tile_count');
    }
    list.push('last_completion_time');
    return list;
  }
  if (metric === 'total_points') {
    return ['last_completion_time', 'tile_count'];
  }
  return ['last_completion_time'];
}

export function getDefaultSlotLabel(
  metric: RankingMetricLike,
  useTilePoints: boolean
): string {
  if (metric === 'tile_progression') return 'Progression';
  if (metric === 'board_progression') return 'Board Race';
  if (metric === 'total_points') return useTilePoints ? 'Most Points' : 'Most Tiles';
  return 'Most Tiles';
}

export function buildRankingConfigFromPreset(
  preset: Exclude<RankingPresetLike, 'custom'>,
  useTilePoints: boolean,
  existingTiers: ProgressionTierLike[] = []
): RankingConfigLike {
  if (preset === 'tile_count') {
    return {
      preset: 'tile_count',
      slots: [],
      remainingRule: { metric: 'tile_count' },
      progressionTiers: existingTiers,
    };
  }
  if (preset === 'tile_progression_race') {
    return {
      preset: 'tile_progression_race',
      slots: [{ metric: 'tile_progression' }, { metric: 'tile_progression' }],
      remainingRule: { metric: useTilePoints ? 'total_points' : 'tile_count' },
      progressionTiers: existingTiers,
    };
  }
  if (preset === 'board_race') {
    return {
      preset: 'board_race',
      slots: [{ metric: 'board_progression' }, { metric: 'board_progression' }],
      remainingRule: { metric: useTilePoints ? 'total_points' : 'tile_count' },
      progressionTiers: existingTiers,
    };
  }
  return {
    preset: 'total_points',
    slots: [],
    remainingRule: { metric: 'total_points' },
    progressionTiers: existingTiers,
  };
}

/**
 * Resolves the active RankingConfig, preserving exact legacy `scoringMode` behavior
 * for existing live events that have not saved a custom `rankingConfig`.
 */
export function resolveEffectiveRankingConfig(
  config?: {
    rankingConfig?: RankingConfigLike | null;
    scoringMode?: ScoringModeLike | null;
    useTilePoints?: boolean | null;
  } | null
): RankingConfigLike {
  if (config?.rankingConfig) {
    return config.rankingConfig;
  }
  const mode: ScoringModeLike = config?.scoringMode ?? 'total_points';
  if (mode === 'tile_count') {
    return {
      preset: 'tile_count',
      slots: [],
      remainingRule: { metric: 'tile_count' },
      progressionTiers: [],
    };
  }
  if (mode === 'board_race') {
    return {
      preset: 'board_race',
      slots: [],
      remainingRule: { metric: 'board_progression' },
      progressionTiers: [],
    };
  }
  return {
    preset: 'total_points',
    slots: [],
    remainingRule: {
      metric: resolveUseTilePoints(config) ? 'total_points' : 'tile_count',
    },
    progressionTiers: [],
  };
}

export function rankingConfigUsesMetric(
  rankingConfig: RankingConfigLike,
  metric: RankingMetricLike
): boolean {
  return (
    rankingConfig.remainingRule.metric === metric ||
    rankingConfig.slots.some((s) => s.metric === metric)
  );
}

/**
 * Computes the set of scored tiles whose prerequisite / unlock condition chains are
 * recursively satisfied back to starting tiles (cycle-safe bottom-up fixed point).
 * Prevents out-of-order completions (or tiles whose prerequisite was reverted) from
 * falsely counting toward Tile Progression.
 */
export function computeValidlyReachedTileIds<
  TState extends TileProgressStateLike = TileProgressStateLike,
  TTile extends TileDefinitionLike = TileDefinitionLike,
  TBoard extends BoardIndexEntryLike = BoardIndexEntryLike,
>(ctx: ConditionEvalContext<TState, TTile, TBoard>): Set<string> {
  const validIds = new Set<string>();
  const scoredTileIds: string[] = [];

  for (const [tileId, state] of Object.entries(ctx.tileStates)) {
    if (isStateQualifying(state, ctx.requireVerified)) {
      scoredTileIds.push(tileId);
    }
  }

  if (scoredTileIds.length === 0) {
    return validIds;
  }

  const maxPasses = scoredTileIds.length + 1;
  for (let pass = 0; pass < maxPasses; pass += 1) {
    let promoted = false;
    const validOnlyStates: Record<string, TState> = {};
    for (const vid of validIds) {
      const st = ctx.tileStates[vid];
      if (st) validOnlyStates[vid] = st;
    }

    for (const tileId of scoredTileIds) {
      if (validIds.has(tileId)) continue;
      const tile = ctx.tiles[tileId];
      const cond = tile ? getEffectiveTileConditions(tile) : [];
      if (cond.length === 0) {
        validIds.add(tileId);
        promoted = true;
        continue;
      }

      const evalRes = evaluateCondition(cond, {
        ...ctx,
        tileStates: validOnlyStates,
      });
      if (evalRes.satisfied) {
        validIds.add(tileId);
        promoted = true;
      }
    }

    if (!promoted) {
      break;
    }
  }

  return validIds;
}

/**
 * Evaluates a team's highest validly reached milestone in the ordered Tile Progression Ladder.
 * Index 0 is the highest tier (e.g. Final Tile). Ties within a tier use earliest completion time.
 */
export function evaluateTileProgressionLadder(params: {
  progressionTiers: ProgressionTierLike[];
  validTileIds: Set<string>;
  tileStates: Record<string, TileProgressStateLike>;
}): TileProgressionResult {
  const { progressionTiers, validTileIds, tileStates } = params;

  for (let idx = 0; idx < progressionTiers.length; idx += 1) {
    const tier = progressionTiers[idx];
    const reachedIds = (tier.tileIds || []).filter((id) => validTileIds.has(id));
    if (reachedIds.length === 0) continue;

    let earliestTime: number | null = null;
    let earliestTileId: string = reachedIds[0];

    for (const tid of reachedIds) {
      const st = tileStates[tid];
      const ts = st ? resolveStateCompletionTime(st) : null;
      if (ts !== null && (earliestTime === null || ts < earliestTime)) {
        earliestTime = ts;
        earliestTileId = tid;
      }
    }

    const tierLabel = tier.label?.trim() || `Tier ${idx + 1}`;
    return {
      progressionTierIndex: idx,
      progressionTierLabel: tierLabel,
      progressionReachedAt: earliestTime,
      progressionReachedTileId: earliestTileId,
      progressionTierTileCount: reachedIds.length,
    };
  }

  return {
    progressionTierIndex: null,
    progressionTierLabel: null,
    progressionReachedAt: null,
    progressionReachedTileId: null,
    progressionTierTileCount: 0,
  };
}

function compareAscNullableTime(
  a: number | null | undefined,
  b: number | null | undefined
): number {
  const aValid = typeof a === 'number' && a > 0;
  const bValid = typeof b === 'number' && b > 0;
  if (!aValid && !bValid) return 0;
  if (!aValid) return 1;
  if (!bValid) return -1;
  return a - b;
}

function compareByTieBreaker(
  a: RankableStanding,
  b: RankableStanding,
  tb: RankingTieBreakerLike,
  metric: RankingMetricLike,
  useTilePoints: boolean
): number {
  switch (tb) {
    case 'earliest_time':
      if (metric === 'tile_progression') {
        return compareAscNullableTime(a.progressionReachedAt, b.progressionReachedAt);
      }
      if (metric === 'board_progression') {
        if (a.finishedAt !== null && b.finishedAt !== null) {
          return compareAscNullableTime(a.finishedAt, b.finishedAt);
        }
        return compareAscNullableTime(a.lastCompletionTime, b.lastCompletionTime);
      }
      return compareAscNullableTime(a.lastCompletionTime, b.lastCompletionTime);

    case 'tier_tile_count':
      return (b.progressionTierTileCount ?? 0) - (a.progressionTierTileCount ?? 0);

    case 'furthest_board_points':
      return useTilePoints
        ? b.furthestBoardScore - a.furthestBoardScore
        : b.furthestBoardTileCount - a.furthestBoardTileCount;

    case 'furthest_board_tiles':
      return b.furthestBoardTileCount - a.furthestBoardTileCount;

    case 'total_points':
      return useTilePoints ? b.score - a.score : b.completedCount - a.completedCount;

    case 'tile_count':
      return b.completedCount - a.completedCount;

    case 'hard_tiles':
      return (b.hardTilesCompleted ?? 0) - (a.hardTilesCompleted ?? 0);

    case 'last_completion_time':
      return compareAscNullableTime(a.lastCompletionTime, b.lastCompletionTime);
  }
}

export function compareStandingsBySlot(
  a: RankableStanding,
  b: RankableStanding,
  slot: RankingSlotLike,
  useTilePoints: boolean,
  options?: PointDisplayOptions
): number {
  const effectiveMetric: RankingMetricLike =
    slot.metric === 'total_points' && !useTilePoints ? 'tile_count' : slot.metric;
  const allowTotalPoints = useTilePoints && options?.showTotalPoints !== false;

  // 1. Primary metric comparison
  if (effectiveMetric === 'tile_progression') {
    const aIdx =
      a.progressionTierIndex !== undefined && a.progressionTierIndex !== null
        ? a.progressionTierIndex
        : Number.POSITIVE_INFINITY;
    const bIdx =
      b.progressionTierIndex !== undefined && b.progressionTierIndex !== null
        ? b.progressionTierIndex
        : Number.POSITIVE_INFINITY;
    if (aIdx !== bIdx) {
      return aIdx - bIdx;
    }
  } else if (effectiveMetric === 'board_progression') {
    const aFinished = a.finishedAt !== null;
    const bFinished = b.finishedAt !== null;
    if (aFinished !== bFinished) return aFinished ? -1 : 1;
    if (aFinished && bFinished && a.finishedAt !== b.finishedAt) {
      return (a.finishedAt ?? 0) - (b.finishedAt ?? 0);
    }
    if (b.furthestBoardOrder !== a.furthestBoardOrder) {
      return b.furthestBoardOrder - a.furthestBoardOrder;
    }
  } else if (effectiveMetric === 'total_points') {
    if (b.score !== a.score) return b.score - a.score;
  } else if (effectiveMetric === 'tile_count') {
    if (b.completedCount !== a.completedCount) return b.completedCount - a.completedCount;
  }

  // 2. Ordered tie-breakers (custom if provided, otherwise clean defaults)
  const tieBreakers =
    slot.tieBreakers && slot.tieBreakers.length > 0
      ? slot.tieBreakers
      : getDefaultTieBreakers(effectiveMetric, useTilePoints, options);

  for (const tb of tieBreakers) {
    const diff = compareByTieBreaker(a, b, tb, effectiveMetric, useTilePoints);
    if (diff !== 0) return diff;
  }

  // 3. Deterministic fallback when all configured tie-breakers match
  if (effectiveMetric === 'tile_progression' || effectiveMetric === 'board_progression') {
    const secDiff = allowTotalPoints ? b.score - a.score : b.completedCount - a.completedCount;
    if (secDiff !== 0) return secDiff;
  }
  const timeDiff = compareAscNullableTime(a.lastCompletionTime, b.lastCompletionTime);
  if (timeDiff !== 0) return timeDiff;
  return b.completedCount - a.completedCount;
}

export function rankStandingsWithConfig<T extends RankableStanding>(
  items: T[],
  rankingConfig: RankingConfigLike,
  useTilePoints: boolean
): Array<T & { rank: number; rankedByMetric: RankingMetricLike; rankedByLabel: string }> {
  const remaining = [...items];
  const ranked: Array<
    T & { rank: number; rankedByMetric: RankingMetricLike; rankedByLabel: string }
  > = [];

  const displayOptions: PointDisplayOptions = {
    showBoardPoints: rankingConfig.showBoardPoints,
    showTotalPoints: rankingConfig.showTotalPoints,
  };

  for (const slot of rankingConfig.slots || []) {
    if (remaining.length === 0) break;
    remaining.sort((a, b) =>
      compareStandingsBySlot(a, b, slot, useTilePoints, displayOptions)
    );
    const winner = remaining.shift()!;
    const effectiveMetric: RankingMetricLike =
      slot.metric === 'total_points' && !useTilePoints ? 'tile_count' : slot.metric;
    ranked.push({
      ...winner,
      rank: ranked.length + 1,
      rankedByMetric: effectiveMetric,
      rankedByLabel: slot.label?.trim() || getDefaultSlotLabel(effectiveMetric, useTilePoints),
    });
  }

  if (remaining.length > 0) {
    const remSlot = rankingConfig.remainingRule;
    remaining.sort((a, b) =>
      compareStandingsBySlot(a, b, remSlot, useTilePoints, displayOptions)
    );
    const effectiveMetric: RankingMetricLike =
      remSlot.metric === 'total_points' && !useTilePoints ? 'tile_count' : remSlot.metric;
    const remLabel =
      remSlot.label?.trim() || getDefaultSlotLabel(effectiveMetric, useTilePoints);
    for (const item of remaining) {
      ranked.push({
        ...item,
        rank: ranked.length + 1,
        rankedByMetric: effectiveMetric,
        rankedByLabel: remLabel,
      });
    }
  }

  return ranked;
}

export function evaluateTeamStanding<
  TState extends TileProgressStateLike = TileProgressStateLike,
  TTile extends TileDefinitionLike = TileDefinitionLike,
>(
  input: EvaluateTeamStandingInput<TState, TTile>
): EvaluatedTeamStanding<TState> {
  const progression = resolveTeamProgression({
    boards: input.boards,
    tiles: input.tiles,
    baseTileStates: input.baseTileStates,
    adjustments: input.adjustments,
    scoreOnVerifiedOnly: input.scoreOnVerifiedOnly,
    boardUnlockOnVerifiedOnly: input.boardUnlockOnVerifiedOnly,
    raceFinishConditions: input.raceFinishConditions,
    accessOverride: input.accessOverride,
  });

  const boards = progression.boards;
  const defaultBoardId = boards[0]?.id ?? DEFAULT_BOARD_ID;

  let completedCount = 0;
  let lastCompletionTime = 0;
  let hardTilesCompleted = 0;

  for (const [tileId, state] of Object.entries(progression.tileStates)) {
    if (!isTileStatusScored(state.status, input.scoreOnVerifiedOnly)) continue;
    completedCount += 1;
    const ts = resolveTileCompletionTime(state);
    if (ts > lastCompletionTime) {
      lastCompletionTime = ts;
    }
    if (isHardTileTier(input.tiles[tileId]?.tier)) {
      hardTilesCompleted += 1;
    }
  }

  if (lastCompletionTime === 0) {
    lastCompletionTime = input.fallbackLastCompletionTime || 0;
  }

  const furthestBoardId =
    progression.furthestBoardId ??
    input.fallbackFurthestBoardId ??
    boards[0]?.id ??
    null;
  const furthestBoardScore = furthestBoardId
    ? progression.boardScores[furthestBoardId] ?? 0
    : 0;
  const furthestBoardTileCount = furthestBoardId
    ? progression.boardTileCounts[furthestBoardId] ?? 0
    : 0;

  let progressionTierIndex: number | null = null;
  let progressionTierLabel: string | null = null;
  let progressionReachedAt: number | null = null;
  let progressionReachedTileId: string | null = null;
  let progressionTierTileCount = 0;

  const progressionTiers = input.progressionTiers || [];
  if (progressionTiers.length > 0) {
    const validIds = computeValidlyReachedTileIds({
      tileStates: progression.tileStates,
      tiles: input.tiles,
      boards,
      boardScores: progression.boardScores,
      boardTileCounts: progression.boardTileCounts,
      boardScoreEvents: progression.boardScoreEvents,
      boardTileEvents: progression.boardTileEvents,
      requireVerified: input.scoreOnVerifiedOnly,
      defaultBoardId,
    });
    const ladder = evaluateTileProgressionLadder({
      progressionTiers,
      validTileIds: validIds,
      tileStates: progression.tileStates,
    });
    progressionTierIndex = ladder.progressionTierIndex;
    progressionTierLabel = ladder.progressionTierLabel;
    progressionReachedAt = ladder.progressionReachedAt;
    progressionReachedTileId = ladder.progressionReachedTileId;
    progressionTierTileCount = ladder.progressionTierTileCount;
  }

  return {
    teamId: input.teamId,
    progression,
    score: progression.totalScore,
    completedCount,
    lastCompletionTime,
    hardTilesCompleted,
    furthestBoardId,
    furthestBoardOrder: progression.furthestBoardOrder,
    furthestBoardScore,
    furthestBoardTileCount,
    finishedAt: progression.finishedAt,
    boardScores: progression.boardScores,
    boardTileCounts: progression.boardTileCounts,
    bonusTileScore: progression.bonusTileScore,
    adjustmentScore: progression.adjustmentScore,
    progressionTierIndex,
    progressionTierLabel,
    progressionReachedAt,
    progressionReachedTileId,
    progressionTierTileCount,
  };
}

/**
 * Projects a single evaluated team standing into a spoiler-free `StandingsSummaryEntryLike`.
 * Explicitly omits `progressionReachedTileId` per ADR-0011.
 */
export function toSpoilerSafeStandingsEntry(
  standing: {
    teamId: string;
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
    progressionTierIndex?: number | null;
    progressionTierLabel?: string | null;
    progressionReachedAt?: number | null;
    progressionTierTileCount?: number;
    hardTilesCompleted?: number;
  },
  options: {
    rank: number;
    rankedByMetric?: RankingMetricLike | null;
    rankedByLabel?: string | null;
  }
): StandingsSummaryEntryLike {
  const entry: StandingsSummaryEntryLike = {
    teamId: standing.teamId,
    rank: options.rank,
    score: standing.score,
    completedCount: standing.completedCount,
    furthestBoardId: standing.furthestBoardId,
    furthestBoardOrder: standing.furthestBoardOrder,
    furthestBoardScore: standing.furthestBoardScore,
    furthestBoardTileCount: standing.furthestBoardTileCount,
    finishedAt: standing.finishedAt,
    lastCompletionTime: standing.lastCompletionTime,
    boardScores: { ...standing.boardScores },
    boardTileCounts: { ...standing.boardTileCounts },
    bonusTileScore: standing.bonusTileScore,
    adjustmentScore: standing.adjustmentScore,
    progressionTierIndex: standing.progressionTierIndex ?? null,
    progressionTierLabel: standing.progressionTierLabel ?? null,
    progressionReachedAt: standing.progressionReachedAt ?? null,
    progressionTierTileCount: standing.progressionTierTileCount ?? 0,
    hardTilesCompleted: standing.hardTilesCompleted ?? 0,
  };
  if (options.rankedByMetric !== undefined) {
    entry.rankedByMetric = options.rankedByMetric;
  }
  if (options.rankedByLabel !== undefined) {
    entry.rankedByLabel = options.rankedByLabel;
  }
  return entry;
}

// ============================================================================
// Granular Visibility Config & Server-Side Standings Summary Redaction
// ============================================================================

export type BoardVisibilityLike = 'public' | 'members_only' | 'private';

export type ScoreboardVisibilityLike =
  | 'public'
  | 'members_only'
  | 'own_team_only'
  | 'disabled';

export function resolveScoreboardVisibility(config: {
  boardVisibility?: BoardVisibilityLike | null;
  enableOverviewPage?: boolean | null;
  scoreboardVisibility?: ScoreboardVisibilityLike | null;
}): ScoreboardVisibilityLike {
  const boardVis: BoardVisibilityLike = config.boardVisibility ?? 'public';
  if (config.scoreboardVisibility) {
    if (boardVis === 'public' && config.scoreboardVisibility === 'own_team_only') {
      return 'public';
    }
    if (
      boardVis === 'members_only' &&
      config.scoreboardVisibility === 'own_team_only'
    ) {
      return 'members_only';
    }
    return config.scoreboardVisibility;
  }
  if (config.enableOverviewPage === false) {
    return 'disabled';
  }
  if (boardVis === 'members_only') return 'members_only';
  return boardVis === 'private' ? 'own_team_only' : 'public';
}

export type StandingsScopeLike = 'all' | 'top_3';

export interface VisibilityConfigLike {
  showRivalStage?: boolean;
  showRivalScores?: boolean;
  showProgressChart?: boolean;
  showActivityFeed?: boolean;
  showActivityContributors?: boolean;
  maskLockedBoardActivity?: boolean;
  standingsScope?: StandingsScopeLike;
}

export function resolveVisibilityConfig(
  raw?: VisibilityConfigLike | null
): Required<VisibilityConfigLike> {
  return {
    showRivalStage: raw?.showRivalStage ?? true,
    showRivalScores: raw?.showRivalScores ?? true,
    showProgressChart: raw?.showProgressChart ?? true,
    showActivityFeed: raw?.showActivityFeed ?? true,
    showActivityContributors: raw?.showActivityContributors ?? true,
    maskLockedBoardActivity: raw?.maskLockedBoardActivity ?? true,
    standingsScope: raw?.standingsScope === 'top_3' ? 'top_3' : 'all',
  };
}

/**
 * Redacts private-board `standings/summary` entries server-side before committing
 * so hidden rival stages, scores, tile counts, or 4th+ ranks never leak over the wire.
 */
export function redactStandingsSummaryForVisibility(
  entries: StandingsSummaryEntryLike[],
  raw?: VisibilityConfigLike | null
): StandingsSummaryEntryLike[] {
  const vis = resolveVisibilityConfig(raw);
  const scoped =
    vis.standingsScope === 'top_3' ? entries.filter((entry) => entry.rank <= 3) : entries;

  if (vis.showRivalStage && vis.showRivalScores) {
    return scoped;
  }

  return scoped.map((entry) => ({
    ...entry,
    ...(!vis.showRivalStage
      ? {
          furthestBoardId: null,
          furthestBoardOrder: 0,
          progressionTierIndex: null,
          progressionTierLabel: null,
          progressionReachedAt: null,
        }
      : {}),
    ...(!vis.showRivalScores
      ? {
          score: 0,
          completedCount: 0,
          furthestBoardScore: 0,
          furthestBoardTileCount: 0,
          finishedAt: null,
          lastCompletionTime: 0,
          boardScores: {},
          boardTileCounts: {},
          bonusTileScore: 0,
          adjustmentScore: 0,
          progressionTierTileCount: 0,
          hardTilesCompleted: 0,
        }
      : {}),
  }));
}
