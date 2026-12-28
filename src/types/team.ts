import { z } from 'zod';
import { UNASSIGNED_TEAM_COLOR } from '../domain/teamColors';
import { CANONICAL_TILE_STATUSES, normalizeTileStatus } from '../domain/tileStyle';

export const TileProgressStatusSchema = z.preprocess(
  (val) => normalizeTileStatus(val) ?? val,
  z.enum(CANONICAL_TILE_STATUSES)
);
export type TileProgressStatus = z.infer<typeof TileProgressStatusSchema>;

export const EvidenceItemSchema = z.object({
  id: z.string().default(() => Math.random().toString(36).slice(2, 10)),
  label: z.string().default(''),
  url: z.string().default(''),
});
export type EvidenceItem = z.infer<typeof EvidenceItemSchema>;

export const TileProgressStateSchema = z.object({
  status: TileProgressStatusSchema.default('unlocked'),
  timestamp: z.number().default(() => Date.now()),
  completedAt: z.number().optional().nullable().default(null),
  verifiedAt: z.number().optional().nullable().default(null),
  verifiedBy: z.string().optional().nullable().default(null),
  playerIds: z.array(z.string()).default([]),
  players: z.array(z.string()).default([]),
  pointsAwarded: z.number().default(0),
  evidence: z.array(EvidenceItemSchema).default([]),
  evidenceUrl: z.string().optional().nullable().default(null),
  submissionId: z.string().optional().nullable().default(null),
  adminFeedback: z.string().optional().nullable().default(null),
});
export type TileProgressState = z.infer<typeof TileProgressStateSchema>;

export const TeamRosterMemberSchema = z.object({
  uid: z.string().min(1),
  discordId: z.string().min(1),
  displayName: z.string().default(''),
  avatarUrl: z.string().nullable().default(null),
  isCaptain: z.boolean().default(false),
  isLegacyAccount: z.boolean().default(false),
  hasLoggedIn: z.boolean().default(false),
});
export type TeamRosterMember = z.infer<typeof TeamRosterMemberSchema>;

export const TEAM_ICON_EXPRESSIONS = [
  // Faces (12)
  'classic',
  'happy',
  'grin',
  'wink',
  'cool',
  'determined',
  'surprised',
  'sleepy',
  'laugh',
  'blush',
  'smirk',
  'star_eyes',
  // Shapes (12)
  'star',
  'diamond',
  'shield',
  'crown',
  'heart',
  'bolt',
  'hexagon',
  'triangle',
  'pentagon',
  'crescent_star',
  'spiral',
  'infinity',
  // RuneScape (24)
  'rune',
  'dragon',
  'potion',
  'fish',
  'skull',
  'partyhat',
  'santa_hat',
  'fire_cape',
  'scimitar',
  'whip',
  'dds',
  'godsword',
  'trident',
  'spellbook',
  'clue_scroll',
  'coins',
  'pickaxe',
  'anvil',
  'herbs',
  'prayer',
  'slayer_helm',
  'cannon',
  'chest',
  'campfire',
  // Combat & RPG (18)
  'sword',
  'swords',
  'axe',
  'bow',
  'staff',
  'helm',
  'dagger',
  'hammer',
  'spear',
  'mace',
  'crossbow',
  'quiver',
  'buckler',
  'gauntlet',
  'boots',
  'cloak',
  'ring',
  'amulet',
  // Nature & Beasts (22)
  'flame',
  'droplet',
  'leaf',
  'moon',
  'sun',
  'snowflake',
  'paw',
  'crab',
  'shrimp',
  'octopus',
  'shark',
  'wolf',
  'owl',
  'phoenix',
  'butterfly',
  'mushroom',
  'tree',
  'cactus',
  'mountain',
  'wave',
  'tornado',
  'comet',
  // Badges & Fun (20)
  'trophy',
  'gem',
  'dice',
  'anchor',
  'compass',
  'flag',
  'medal',
  'key',
  'hourglass',
  'bell',
  'lantern',
  'candle',
  'book',
  'feather',
  'music_note',
  'gamepad',
  'target',
  'rocket',
  'magnet',
  'ghost',
] as const;
export const TeamIconExpressionSchema = z.enum(TEAM_ICON_EXPRESSIONS);
export type TeamIconExpression = z.infer<typeof TeamIconExpressionSchema>;

export const TeamImageCropSchema = z.object({
  x: z.number().min(0).max(100).default(50),
  y: z.number().min(0).max(100).default(50),
  zoom: z.number().min(1).max(3).default(1),
  wideX: z.number().min(0).max(100).optional(),
  wideY: z.number().min(0).max(100).optional(),
});
export type TeamImageCrop = z.infer<typeof TeamImageCropSchema>;

export const TeamDefinitionSchema = z
  .object({
    id: z.string().min(1, 'Team ID is required'),
    name: z.string().min(1, 'Team name is required'),
    primaryColor: z.string().nullable().default(null),
    secondaryColor: z.string().nullable().default(null),
    color: z.string().default(UNASSIGNED_TEAM_COLOR),
    captainId: z.string().nullable().default(null),
    captainName: z.string().optional().nullable(),
    iconUrl: z.string().nullable().default(null),
    iconExpression: TeamIconExpressionSchema.optional().nullable(),
    bannerUrl: z.string().nullable().default(null),
    iconCrop: TeamImageCropSchema.optional().nullable(),
    bannerCrop: TeamImageCropSchema.optional().nullable(),
    members: z.array(z.string()).default([]),
    roster: z.array(TeamRosterMemberSchema).default([]),
    votedMvpIds: z.array(z.string()).default([]),
    createdAt: z.number().default(() => Date.now()),
    updatedAt: z.number().default(() => Date.now()),
  })
  .transform((data) => ({
    ...data,
    color: data.primaryColor || UNASSIGNED_TEAM_COLOR,
  }));
export type TeamDefinition = z.infer<typeof TeamDefinitionSchema>;

export const TeamTieBreakersSchema = z.object({
  totalCompletionTimeMs: z.number().default(0),
  hardTilesCompleted: z.number().default(0),
  mvpPlayerId: z.string().optional().nullable(),
  firstToFinalTileTime: z.number().optional().nullable(),
});
export type TeamTieBreakers = z.infer<typeof TeamTieBreakersSchema>;

export const TeamProgressSchema = z.object({
  teamId: z.string().min(1, 'Team ID is required'),
  tileStates: z.record(TileProgressStateSchema).default({}),
  totalScore: z.number().default(0),
  completedTileCount: z.number().default(0),
  lastSubmissionTime: z.number().nullable().default(null),
  lastVerificationTime: z.number().nullable().default(null),
  lastCompletionTime: z.number().nullable().default(null),
  tieBreakers: TeamTieBreakersSchema.default({
    totalCompletionTimeMs: 0,
    hardTilesCompleted: 0,
    mvpPlayerId: null,
    firstToFinalTileTime: null,
  }),
  updatedAt: z.number().default(() => Date.now()),
  boardScores: z.record(z.number()).optional(),
  boardTileCounts: z.record(z.number()).optional(),
  boardStandardTileCounts: z.record(z.number()).optional(),
  bonusTileScore: z.number().optional(),
  adjustmentScore: z.number().optional(),
  unlockedBoardIds: z.array(z.string()).optional(),
  furthestBoardId: z.string().nullable().optional(),
  furthestBoardOrder: z.number().optional(),
  finishedAt: z.number().nullable().optional(),
});
export type TeamProgress = z.infer<typeof TeamProgressSchema>;
