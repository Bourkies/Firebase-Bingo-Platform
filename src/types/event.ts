import { z } from 'zod';

export const BoardVisibilitySchema = z.enum(['public', 'private']);
export type BoardVisibility = z.infer<typeof BoardVisibilitySchema>;

export const EventStatusSchema = z.enum(['draft', 'active', 'archived']);
export type EventStatus = z.infer<typeof EventStatusSchema>;

export const EventMetaSchema = z.object({
  id: z.string().min(1),
  title: z.string().default('OSRS Clan Bingo'),
  organizationName: z.string().default('Community Platform'),
  status: EventStatusSchema.default('draft'),
  isLegacyImport: z.boolean().default(false),
  startTime: z.number().nullable().default(null),
  endTime: z.number().nullable().default(null),
  createdAt: z.number().default(() => Date.now()),
  updatedAt: z.number().default(() => Date.now()),
});
export type EventMeta = z.infer<typeof EventMetaSchema>;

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
  opacity: z.number().default(0.4),
  borderColor: z.string().default('transparent'),
  borderWidth: z.number().default(0),
  hoverBorderColor: z.string().default('#00b8d4'),
  hoverBorderWidth: z.number().default(4),
  stampImageUrl: z.string().optional().nullable(),
  stampScale: z.number().default(1),
  stampRotation: z.number().default(0),
  stampPosition: z.string().default('center'),
  useStampByDefault: z.boolean().default(false),
  shape: z.string().optional().nullable(),
});
export type StatusStyleDefinition = z.infer<typeof StatusStyleDefinitionSchema>;

export const EventConfigSchema = z.object({
  id: z.string().default('default'),
  pageTitle: z.string().default('OSRS Community Bingo'),
  boardTitle: z.string().default('Main Bingo Board'),
  organizationName: z.string().default('Community Platform'),
  boardImageUrl: z.string().optional().nullable(),
  virtualWidth: z.number().default(3000),
  virtualHeight: z.number().default(2000),
  boardVisibility: BoardVisibilitySchema.default('public'),
  setupModeEnabled: z.boolean().default(false),
  censorTilesBeforeEvent: z.boolean().default(false),
  scoreOnVerifiedOnly: z.boolean().default(true),
  unlockOnVerifiedOnly: z.boolean().default(false),
  enableOverviewPage: z.boolean().default(true),
  adminPrivateViewPolicy: AdminPrivateViewPolicySchema.default('allow_toggle'),
  wikiApiUrl: z.string().default('https://oldschool.runescape.wiki/api.php'),
  startTime: z.number().nullable().default(null),
  endTime: z.number().nullable().default(null),
  showTileNames: z.boolean().default(true),
  showScoreboard: z.boolean().default(true),
  maxPageWidth: z.union([z.number(), z.string()]).default(1600),
  welcomeMessage: z.string().optional().nullable(),
  evidenceFieldLabel: z.string().default('Evidence links:'),
  loadFirstTeamByDefault: z.boolean().default(false),
  promptForDisplayNameOnLogin: z.boolean().default(true),
  color: z.string().default('#a0a0a0'),
  statusStyles: z.record(StatusStyleDefinitionSchema).optional().nullable(),
  themeOverrides: z.record(z.string()).optional().nullable(),
  createdAt: z.number().default(() => Date.now()),
  updatedAt: z.number().default(() => Date.now()),
});
export type EventConfig = z.infer<typeof EventConfigSchema>;

export const LeaderboardRankingEntrySchema = z.object({
  teamId: z.string(),
  teamName: z.string(),
  color: z.string(),
  score: z.number(),
  completedCount: z.number(),
  rank: z.number(),
  lastUpdate: z.number(),
});
export type LeaderboardRankingEntry = z.infer<typeof LeaderboardRankingEntrySchema>;

export const LeaderboardMvpPlayerSchema = z.object({
  discordId: z.string(),
  displayName: z.string(),
  teamId: z.string(),
  teamName: z.string().optional().nullable(),
  completionsCount: z.number(),
});
export type LeaderboardMvpPlayer = z.infer<typeof LeaderboardMvpPlayerSchema>;

export const LeaderboardSummarySchema = z.object({
  eventId: z.string().default('default'),
  rankings: z.array(LeaderboardRankingEntrySchema).default([]),
  mvpPlayers: z.array(LeaderboardMvpPlayerSchema).default([]),
  totalSubmissionsCount: z.number().default(0),
  updatedAt: z.number().default(() => Date.now()),
});
export type LeaderboardSummary = z.infer<typeof LeaderboardSummarySchema>;
