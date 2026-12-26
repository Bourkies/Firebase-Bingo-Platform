import { z } from 'zod';

/**
 * Unified Firestore-safe condition expressions (OR of AND-groups).
 * Uses `{ allOf: ConditionClause[] }` objects to avoid Firestore's nested-array restriction.
 * An empty `ConditionExpression` (`[]`) is always satisfied.
 */

export const TileCompleteClauseSchema = z.object({
  type: z.literal('tile'),
  tileId: z.string().min(1, 'Tile ID is required'),
});
export type TileCompleteClause = z.infer<typeof TileCompleteClauseSchema>;

export const BoardPointsClauseSchema = z.object({
  type: z.literal('board_points'),
  boardIds: z.array(z.string().min(1)).min(1, 'At least one board ID is required'),
  minPoints: z.number().min(0, 'Minimum points cannot be negative'),
});
export type BoardPointsClause = z.infer<typeof BoardPointsClauseSchema>;

export const BoardTilesClauseSchema = z.object({
  type: z.literal('board_tiles'),
  boardIds: z.array(z.string().min(1)).min(1, 'At least one board ID is required'),
  minTiles: z.number().int().min(1, 'Minimum tiles must be at least 1'),
});
export type BoardTilesClause = z.infer<typeof BoardTilesClauseSchema>;

export const AllStandardTilesClauseSchema = z.object({
  type: z.literal('all_standard_tiles'),
  boardId: z.string().min(1, 'Board ID is required'),
});
export type AllStandardTilesClause = z.infer<typeof AllStandardTilesClauseSchema>;

export const ConditionClauseSchema = z.discriminatedUnion('type', [
  TileCompleteClauseSchema,
  BoardPointsClauseSchema,
  BoardTilesClauseSchema,
  AllStandardTilesClauseSchema,
]);
export type ConditionClause = z.infer<typeof ConditionClauseSchema>;

export const ConditionGroupSchema = z.object({
  allOf: z.array(ConditionClauseSchema).default([]),
});
export type ConditionGroup = z.infer<typeof ConditionGroupSchema>;

export const ConditionExpressionSchema = z.array(ConditionGroupSchema).default([]);
export type ConditionExpression = z.infer<typeof ConditionExpressionSchema>;
