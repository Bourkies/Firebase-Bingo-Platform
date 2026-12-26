import { z } from 'zod';
import { normalizeTileOverridesMap } from '../domain/tileStyle';
import { ConditionExpressionSchema } from './condition';

export const TileShapeSchema = z.enum([
  'rectangle',
  'triangle',
  'triangle-down',
  'hexagon',
  'diamond',
  'circle',
  'polygon',
]);
export type TileShape = z.infer<typeof TileShapeSchema>;

export const TilePointSchema = z.object({
  x: z.number(),
  y: z.number(),
});
export type TilePoint = z.infer<typeof TilePointSchema>;

export const TileBoundsSchema = z.object({
  x: z.number().default(0),
  y: z.number().default(0),
  width: z.number().default(100),
  height: z.number().default(100),
});
export type TileBounds = z.infer<typeof TileBoundsSchema>;

/**
 * Prerequisites can be stored as:
 * - Array of Array of strings (DNF: (A AND B) OR (C AND D))
 * - Comma-separated or JSON string from legacy imports
 */
export const TilePrerequisitesSchema = z
  .union([
    z.array(z.array(z.string())),
    z.string().transform((val) => {
      if (!val || val.trim() === '') return [];
      try {
        const parsed = JSON.parse(val);
        if (Array.isArray(parsed)) {
          return parsed.map((item) => (Array.isArray(item) ? item.map(String) : [String(item)]));
        }
      } catch {
        return [val.split(/[,;]/).map((s) => s.trim()).filter(Boolean)];
      }
      return [];
    }),
  ])
  .default([]);

export type TilePrerequisites = z.infer<typeof TilePrerequisitesSchema>;

export const TileIconFrameSchema = z.enum(['badge', 'darkcircle', 'transparent']);
export type TileIconFrame = z.infer<typeof TileIconFrameSchema>;

export const TileIconLayerSchema = z.object({
  url: z.string().min(1).max(600),
  label: z.string().max(120).optional(),
  x: z.number().min(0).max(100).default(50),
  y: z.number().min(0).max(100).default(50),
  scale: z.number().min(0.2).max(1.6).default(0.78),
  rotation: z.number().min(-180).max(180).default(0),
  flipX: z.boolean().optional(),
  opacity: z.number().min(0.2).max(1).optional(),
});
export type TileIconLayer = z.infer<typeof TileIconLayerSchema>;

export const TileIconStampSchema = z.object({
  frame: TileIconFrameSchema.default('badge'),
  shadow: z.boolean().default(true),
  layers: z.array(TileIconLayerSchema).max(6).default([]),
});
export type TileIconStamp = z.infer<typeof TileIconStampSchema>;

export const TileDefinitionSchema = z.object({
  id: z.string().min(1, 'Tile ID is required'),
  docId: z.string().default(''),
  name: z.string().default(''),
  description: z.string().default(''),
  points: z.number().default(1),
  shape: TileShapeSchema.default('rectangle'),
  polygonPoints: z.array(TilePointSchema).default([]),
  bounds: TileBoundsSchema.default({ x: 0, y: 0, width: 100, height: 100 }),
  rotation: z.number().default(0),
  prerequisites: TilePrerequisitesSchema,
  overrides: z.preprocess(
    (val) => (val === null || val === undefined ? val : normalizeTileOverridesMap(val)),
    z.record(z.record(z.unknown())).optional().nullable()
  ),
  iconUrl: z.string().optional().nullable(),
  iconStamp: TileIconStampSchema.optional().nullable(),
  wikiUrl: z.string().optional().nullable(),
  tier: z.string().optional().nullable(),
  category: z.string().optional().nullable(),
  isCensored: z.boolean().default(false),
  customStyles: z.record(z.string()).optional().nullable(),
  boardId: z.string().min(1).optional(),
  unlockConditions: ConditionExpressionSchema.optional(),
  isBonusTile: z.boolean().optional(),
  autoCompleteOnUnlock: z.boolean().optional(),
});

export type TileDefinition = z.infer<typeof TileDefinitionSchema>;

/**
 * Bundled tiles document stored at `events/{eventId}/board/tiles`
 * Enables single-read loading of the full board
 */
export const PackedTilesDocSchema = z.object({
  eventId: z.string().default('default'),
  tiles: z.record(TileDefinitionSchema).default({}),
  tileOrder: z.array(z.string()).default([]),
  version: z.number().default(2),
  updatedAt: z.number().default(() => Date.now()),
});

export type PackedTilesDoc = z.infer<typeof PackedTilesDocSchema>;
