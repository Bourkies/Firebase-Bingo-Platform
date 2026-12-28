import { z } from 'zod';
import {
  normalizeShapeName,
  normalizeStatusStylesMap,
  parseStyleBoolean,
  parseStyleNumber,
} from '../domain/tileStyle';
import {
  BoardIndexEntrySchema,
  RankingConfigSchema,
  ScoreboardVisibilitySchema,
  ScoringModeSchema,
} from './board';
import { ConditionExpressionSchema } from './condition';
import type { DisplayNamePreference } from './user';

export {
  ProgressionTierSchema,
  RankingConfigSchema,
  RankingMetricSchema,
  RankingPresetSchema,
  RankingSlotSchema,
  RankingTieBreakerSchema,
  ScoreboardVisibilitySchema,
  ScoringModeSchema,
  type ProgressionTier,
  type RankingConfig,
  type RankingMetric,
  type RankingPreset,
  type RankingSlot,
  type RankingTieBreaker,
  type ScoreboardVisibility,
  type ScoringMode,
} from './board';

export const BoardVisibilitySchema = z.enum(['public', 'members_only', 'private']);
export type BoardVisibility = z.infer<typeof BoardVisibilitySchema>;

export const StandingsScopeSchema = z.enum(['all', 'top_3']);
export type StandingsScope = z.infer<typeof StandingsScopeSchema>;

export const RecapVisibilitySchema = z.enum(['archived_only', 'always', 'staff_only']);
export type RecapVisibility = z.infer<typeof RecapVisibilitySchema>;

export const EvidenceImageScopeSchema = z.enum(['trusted', 'any']);
export type EvidenceImageScope = z.infer<typeof EvidenceImageScopeSchema>;

export const EvidenceLinkPolicySchema = z.object({
  allowAny: z.boolean().default(false),
  allowDiscord: z.boolean().default(true),
  discordRestrictGuilds: z.boolean().default(false),
  discordGuildIds: z.array(z.string().max(32)).max(10).default([]),
  allowImages: z.boolean().default(true),
  imageScope: EvidenceImageScopeSchema.default('trusted'),
  imageHosts: z
    .array(z.string().max(32))
    .max(15)
    .default(['discord_cdn', 'imgur', 'postimg', 'gyazo', 'imgbb', 'prntscr']),
  allowGalleries: z.boolean().default(false),
  allowClips: z.boolean().default(false),
  clipHosts: z
    .array(z.string().max(32))
    .max(15)
    .default(['medal', 'youtube', 'twitch', 'kick', 'streamable']),
  allowCustomDomains: z.boolean().default(false),
  customDomains: z.array(z.string().max(120)).max(20).default([]),
});
export type EvidenceLinkPolicy = z.infer<typeof EvidenceLinkPolicySchema>;

export const VisibilityConfigSchema = z.object({
  showRivalStage: z.boolean().default(true),
  showRivalScores: z.boolean().default(true),
  showProgressChart: z.boolean().default(true),
  showActivityFeed: z.boolean().default(true),
  showActivityContributors: z.boolean().default(true),
  maskLockedBoardActivity: z.boolean().default(true),
  standingsScope: StandingsScopeSchema.default('all'),
});
export type VisibilityConfig = z.infer<typeof VisibilityConfigSchema>;

export const EventStatusSchema = z.enum(['draft', 'active', 'archived']);
export type EventStatus = z.infer<typeof EventStatusSchema>;

export const DisplayNamePreferenceSchema: z.ZodType<DisplayNamePreference> = z.enum([
  'discord',
  'admin',
]);

export const TileLabelModeSchema = z.enum(['name', 'id', 'both', 'none']);
export type TileLabelMode = z.infer<typeof TileLabelModeSchema>;

export const EventMetaSchema = z.object({
  id: z.string().min(1),
  title: z.string().default('OSRS Clan Bingo'),
  organizationName: z.string().default('Community Platform'),
  description: z.string().nullable().default(null),
  coverImageUrl: z.string().nullable().default(null),
  previewImageUrl: z.string().nullable().default(null),
  status: EventStatusSchema.default('draft'),
  setupModeEnabled: z.boolean().default(false),
  censorTilesBeforeEvent: z.boolean().default(false),
  enableOverviewPage: z.boolean().default(true),
  isHiddenFromHome: z.boolean().default(false),
  isLegacyImport: z.boolean().default(false),
  startTime: z.number().nullable().default(null),
  endTime: z.number().nullable().default(null),
  recapUrl: z.string().optional().nullable().default(null),
  recapLabel: z.string().max(40).optional().nullable().default(null),
  createdAt: z.number().default(() => Date.now()),
  updatedAt: z.number().default(() => Date.now()),
  scoringMode: ScoringModeSchema.optional(),
  useTilePoints: z.boolean().optional(),
  rankingConfig: RankingConfigSchema.optional().nullable(),
  scoreboardVisibility: ScoreboardVisibilitySchema.optional(),
  boardUnlockOnVerifiedOnly: z.boolean().optional(),
  captainOnlySubmissions: z.boolean().optional(),
  boards: z.array(BoardIndexEntrySchema).optional(),
  raceFinishConditions: ConditionExpressionSchema.optional(),
});
export type EventMeta = z.infer<typeof EventMetaSchema>;

export const EventPrivateConfigSchema = z.object({
  boardImageUrl: z.string().nullable().default(null),
  boardImageLowResUrl: z.string().optional().nullable(),
  rulesUrl: z.string().optional().nullable().default(null),
  recapUrl: z.string().optional().nullable().default(null),
  updatedAt: z.number().default(() => Date.now()),
});
export type EventPrivateConfig = z.infer<typeof EventPrivateConfigSchema>;

export const AppRegistryConfigSchema = z.object({
  activeEventId: z.string().default('default'),
  siteTitle: z.string().default('OSRS Clan Bingo'),
  updatedAt: z.number().default(() => Date.now()),
});
export type AppRegistryConfig = z.infer<typeof AppRegistryConfigSchema>;

export const AdminPrivateViewPolicySchema = z.enum([
  'allow_toggle',
  'force_own_team_if_player',
  'all_teams',
]);
export type AdminPrivateViewPolicy = z.infer<typeof AdminPrivateViewPolicySchema>;

export const StatusStyleDefinitionSchema = z.object({
  color: z.string().default('#000000'),
  opacity: z.preprocess((v) => parseStyleNumber(v) ?? v, z.number()).default(0.4),
  borderColor: z.string().default('transparent'),
  borderWidth: z.preprocess((v) => parseStyleNumber(v) ?? v, z.number()).default(0),
  hoverBorderColor: z.string().default('#00b8d4'),
  hoverBorderWidth: z.preprocess((v) => parseStyleNumber(v) ?? v, z.number()).default(4),
  stampImageUrl: z.string().optional().nullable(),
  stampScale: z.preprocess((v) => parseStyleNumber(v) ?? v, z.number()).default(1),
  stampRotation: z.preprocess((v) => parseStyleNumber(v) ?? v, z.number()).default(0),
  stampPosition: z.string().default('center'),
  useStampByDefault: z
    .preprocess((v) => parseStyleBoolean(v) ?? v, z.boolean())
    .default(false),
  shape: z
    .preprocess(
      (v) => (typeof v === 'string' && v.trim() ? normalizeShapeName(v, 'rectangle') : null),
      z.string().optional().nullable()
    )
    .optional()
    .nullable(),
});
export type StatusStyleDefinition = z.infer<typeof StatusStyleDefinitionSchema>;

export const EventConfigSchema = z.object({
  id: z.string().default('default'),
  pageTitle: z.string().default('OSRS Community Bingo'),
  boardTitle: z.string().default('Main Bingo Board'),
  organizationName: z.string().default('Community Platform'),
  description: z.string().nullable().default(null),
  rulesUrl: z.string().optional().nullable().default(null),
  rulesLabel: z.string().max(40).optional().nullable().default(null),
  showRulesWhenCensored: z.boolean().optional().default(false),
  recapUrl: z.string().optional().nullable().default(null),
  recapLabel: z.string().max(40).optional().nullable().default(null),
  recapVisibility: RecapVisibilitySchema.optional().default('archived_only'),
  visibilityConfig: VisibilityConfigSchema.optional().nullable(),
  coverImageUrl: z.string().optional().nullable().default(null),
  censoredBoardImageUrl: z.string().optional().nullable().default(null),
  boardImageUrl: z.string().optional().nullable(),
  boardImageLowResUrl: z.string().optional().nullable(),
  virtualWidth: z.number().default(3000),
  virtualHeight: z.number().default(2000),
  boardVisibility: BoardVisibilitySchema.default('public'),
  setupModeEnabled: z.boolean().default(false),
  censorTilesBeforeEvent: z.boolean().default(false),
  scoreOnVerifiedOnly: z.boolean().default(true),
  unlockOnVerifiedOnly: z.boolean().default(false),
  enableOverviewPage: z.boolean().default(true),
  adminPrivateViewPolicy: AdminPrivateViewPolicySchema.default('allow_toggle'),
  discordGuildId: z.string().nullable().default(null),
  displayNamePreference: DisplayNamePreferenceSchema.default('discord'),
  wikiApiUrl: z.string().default('https://oldschool.runescape.wiki/api.php'),
  startTime: z.number().nullable().default(null),
  endTime: z.number().nullable().default(null),
  showTileNames: z.boolean().default(true),
  defaultTileLabelMode: TileLabelModeSchema.optional().nullable().default(null),
  showTilePointsBadge: z.boolean().optional().default(true),
  tileLabelFontSize: z.number().min(8).max(120).optional().nullable().default(null),
  showScoreboard: z.boolean().default(true),
  maxPageWidth: z.union([z.number(), z.string()]).default(1600),
  welcomeMessage: z.string().optional().nullable(),
  evidenceFieldLabel: z.string().default('Evidence links:'),
  evidenceLinkPolicy: EvidenceLinkPolicySchema.optional().nullable(),
  loadFirstTeamByDefault: z.boolean().default(false),
  color: z.string().default('#a0a0a0'),
  statusStyles: z
    .preprocess(
      (val) => (val === null || val === undefined ? val : normalizeStatusStylesMap(val)),
      z.record(StatusStyleDefinitionSchema).optional().nullable()
    ),
  themeOverrides: z.record(z.string()).optional().nullable(),
  createdAt: z.number().default(() => Date.now()),
  updatedAt: z.number().default(() => Date.now()),
  scoringMode: ScoringModeSchema.optional(),
  useTilePoints: z.boolean().optional(),
  rankingConfig: RankingConfigSchema.optional().nullable(),
  scoreboardVisibility: ScoreboardVisibilitySchema.optional(),
  boardUnlockOnVerifiedOnly: z.boolean().optional(),
  captainOnlySubmissions: z.boolean().optional(),
  boards: z.array(BoardIndexEntrySchema).optional(),
  raceFinishConditions: ConditionExpressionSchema.optional(),
});
export type EventConfig = z.infer<typeof EventConfigSchema>;
