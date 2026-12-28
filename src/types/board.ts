import { z } from 'zod';
import { ConditionExpressionSchema } from './condition';
import { TileDefinitionSchema } from './tile';

export const DEFAULT_BOARD_ID = 'board_1';

export const ScoringModeSchema = z.enum(['total_points', 'tile_count', 'board_race']);
export type ScoringMode = z.infer<typeof ScoringModeSchema>;

export const RankingMetricSchema = z.enum([
  'total_points',
  'tile_count',
  'tile_progression',
  'board_progression',
]);
export type RankingMetric = z.infer<typeof RankingMetricSchema>;

export const RankingTieBreakerSchema = z.enum([
  'earliest_time',
  'tier_tile_count',
  'furthest_board_points',
  'furthest_board_tiles',
  'total_points',
  'tile_count',
  'hard_tiles',
  'last_completion_time',
]);
export type RankingTieBreaker = z.infer<typeof RankingTieBreakerSchema>;

export const RankingPresetSchema = z.enum([
  'total_points',
  'tile_count',
  'tile_progression_race',
  'board_race',
  'custom',
]);
export type RankingPreset = z.infer<typeof RankingPresetSchema>;

export const ProgressionTierSchema = z.object({
  id: z.string().min(1),
  label: z.string().nullable().optional(),
  tileIds: z.array(z.string()).default([]),
});
export type ProgressionTier = z.infer<typeof ProgressionTierSchema>;

export const RankingSlotSchema = z.object({
  metric: RankingMetricSchema,
  label: z.string().nullable().optional(),
  tieBreakers: z.array(RankingTieBreakerSchema).optional(),
});
export type RankingSlot = z.infer<typeof RankingSlotSchema>;

export const RankingConfigSchema = z.object({
  preset: RankingPresetSchema.optional(),
  slots: z.array(RankingSlotSchema).default([]),
  remainingRule: RankingSlotSchema.default({ metric: 'total_points' }),
  progressionTiers: z.array(ProgressionTierSchema).default([]),
  showBoardPoints: z.boolean().optional(),
  showTotalPoints: z.boolean().optional(),
});
export type RankingConfig = z.infer<typeof RankingConfigSchema>;

export const ScoreboardVisibilitySchema = z.enum([
  'public',
  'members_only',
  'own_team_only',
  'disabled',
]);
export type ScoreboardVisibility = z.infer<typeof ScoreboardVisibilitySchema>;

/**
 * Spoiler-safe board index entry stored on `events/{eventId}/config/main`.
 * Never holds the real `boardImageUrl` or tile definitions.
 */
export const BoardIndexEntrySchema = z.object({
  id: z.string().min(1, 'Board ID is required'),
  order: z.number().int().min(0).default(0),
  title: z.string().default('Main Board'),
  hideTitleUntilUnlocked: z.boolean().default(false),
  coverImageUrl: z.string().nullable().default(null),
  censoredBoardImageUrl: z.string().nullable().default(null),
  unlockConditions: ConditionExpressionSchema.default([]),
});
export type BoardIndexEntry = z.infer<typeof BoardIndexEntrySchema>;

/**
 * Full per-board document stored at `events/{eventId}/boards/{boardId}`.
 * Gated in Firestore rules by `events/{eventId}/teamAccess/{teamId}.unlockedBoardIds`.
 */
export const BoardDocSchema = z.object({
  id: z.string().min(1, 'Board ID is required'),
  eventId: z.string().default('default'),
  order: z.number().int().min(0).default(0),
  title: z.string().default('Main Board'),
  boardImageUrl: z.string().nullable().default(null),
  boardImageLowResUrl: z.string().optional().nullable(),
  canvasBackgroundColor: z.string().optional().nullable(),
  virtualWidth: z.number().positive().default(3000),
  virtualHeight: z.number().positive().default(2000),
  tiles: z.record(TileDefinitionSchema).default({}),
  tileOrder: z.array(z.string()).default([]),
  version: z.number().int().default(3),
  updatedAt: z.number().default(() => Date.now()),
});
export type BoardDoc = z.infer<typeof BoardDocSchema>;

/**
 * Server/staff-trusted unlock document stored at `events/{eventId}/teamAccess/{teamId}`.
 * Players can read their own team's doc but never write it.
 */
export const TeamAccessDocSchema = z.object({
  teamId: z.string().min(1, 'Team ID is required'),
  unlockedBoardIds: z.array(z.string()).default([DEFAULT_BOARD_ID]),
  manualUnlockedBoardIds: z.array(z.string()).default([]),
  manualLockedBoardIds: z.array(z.string()).default([]),
  currentRank: z.number().int().min(1).optional().nullable(),
  rankedByMetric: RankingMetricSchema.optional().nullable(),
  rankedByLabel: z.string().optional().nullable(),
  updatedAt: z.number().default(() => Date.now()),
});
export type TeamAccessDoc = z.infer<typeof TeamAccessDocSchema>;

export const ScoreAdjustmentScopeSchema = z.enum(['event', 'board']);
export type ScoreAdjustmentScope = z.infer<typeof ScoreAdjustmentScopeSchema>;

/**
 * Audited manual bonus/penalty record stored at `events/{eventId}/adjustments/{adjId}`.
 */
export const ScoreAdjustmentSchema = z.object({
  id: z.string().min(1, 'Adjustment ID is required'),
  eventId: z.string().default('default'),
  teamId: z.string().min(1, 'Team ID is required'),
  scope: ScoreAdjustmentScopeSchema.default('event'),
  boardId: z.string().nullable().default(null),
  delta: z.number(),
  reason: z.string().min(1, 'Adjustment reason is required'),
  actorUid: z.string().min(1),
  actorName: z.string().min(1),
  createdAt: z.number().default(() => Date.now()),
  isRevoked: z.boolean().default(false),
  revokedAt: z.number().nullable().default(null),
  revokedByUid: z.string().nullable().default(null),
  revokedByName: z.string().nullable().default(null),
  revokeReason: z.string().nullable().default(null),
});
export type ScoreAdjustment = z.infer<typeof ScoreAdjustmentSchema>;

/**
 * Spoiler-free leaderboard entry stored in `events/{eventId}/standings/summary`.
 * Never includes `tileStates`, player names, or submission evidence.
 */
export const StandingsSummaryEntrySchema = z.object({
  teamId: z.string().min(1),
  rank: z.number().int().min(1),
  score: z.number(),
  completedCount: z.number().int().min(0),
  furthestBoardId: z.string().nullable().default(null),
  furthestBoardOrder: z.number().int().min(0).default(0),
  furthestBoardScore: z.number().default(0),
  furthestBoardTileCount: z.number().int().min(0).default(0),
  finishedAt: z.number().nullable().default(null),
  lastCompletionTime: z.number().default(0),
  boardScores: z.record(z.number()).default({}),
  boardTileCounts: z.record(z.number()).default({}),
  bonusTileScore: z.number().default(0),
  adjustmentScore: z.number().default(0),
  rankedByMetric: RankingMetricSchema.optional().nullable(),
  rankedByLabel: z.string().optional().nullable(),
  progressionTierIndex: z.number().int().min(0).optional().nullable(),
  progressionTierLabel: z.string().optional().nullable(),
  progressionReachedAt: z.number().optional().nullable(),
  progressionTierTileCount: z.number().int().min(0).optional(),
  hardTilesCompleted: z.number().int().min(0).optional(),
});
export type StandingsSummaryEntry = z.infer<typeof StandingsSummaryEntrySchema>;

export const StandingsActivityItemSchema = z.object({
  teamId: z.string().min(1),
  boardId: z.string().optional().nullable(),
  tileId: z.string().default(''),
  tileName: z.string().default(''),
  tilePoints: z.number().default(0),
  status: z.string().default('verified'),
  timestamp: z.number().default(0),
  players: z.array(z.string()).default([]),
  isMasked: z.boolean().optional().default(false),
});
export type StandingsActivityItem = z.infer<typeof StandingsActivityItemSchema>;

export const StandingsTimelineEventSchema = z.object({
  teamId: z.string().min(1),
  timestamp: z.number(),
  kind: z.enum(['tile', 'adjustment']).default('tile'),
  delta: z.number(),
  boardId: z.string().optional().nullable(),
  tileId: z.string().nullable().default(null),
  tileName: z.string().nullable().default(null),
  isBonusTile: z.boolean().optional().default(false),
  players: z.array(z.string()).default([]),
  reason: z.string().nullable().default(null),
  isMasked: z.boolean().optional().default(false),
});
export type StandingsTimelineEvent = z.infer<typeof StandingsTimelineEventSchema>;

export const StandingsSummaryDocSchema = z.object({
  eventId: z.string().default('default'),
  scoringMode: ScoringModeSchema.default('total_points'),
  entries: z.array(StandingsSummaryEntrySchema).default([]),
  recentActivity: z.array(StandingsActivityItemSchema).optional().default([]),
  timelineEvents: z.array(StandingsTimelineEventSchema).optional().default([]),
  updatedAt: z.number().default(() => Date.now()),
});
export type StandingsSummaryDoc = z.infer<typeof StandingsSummaryDocSchema>;

/**
 * Spoiler-gated per-board unmasked activity & timeline slice stored at
 * `events/{eventId}/boardActivity/{boardId}` for private multi-board events.
 * Read-gated in Firestore rules by `isBoardUnlockedForCaller(eventId, boardId)`.
 */
export const BoardActivityDocSchema = z.object({
  eventId: z.string().default('default'),
  boardId: z.string().min(1, 'Board ID is required'),
  recentActivity: z.array(StandingsActivityItemSchema).optional().default([]),
  timelineEvents: z.array(StandingsTimelineEventSchema).optional().default([]),
  updatedAt: z.number().default(() => Date.now()),
});
export type BoardActivityDoc = z.infer<typeof BoardActivityDocSchema>;
