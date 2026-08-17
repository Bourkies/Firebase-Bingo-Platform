import { z } from 'zod';

export const BoardVisibilitySchema = z.enum(['public', 'private']);
export type BoardVisibility = z.infer<typeof BoardVisibilitySchema>;

export const AdminPrivateViewPolicySchema = z.enum([
  'allow_toggle',
  'force_own_team_if_player',
  'all_teams',
]);
export type AdminPrivateViewPolicy = z.infer<typeof AdminPrivateViewPolicySchema>;

export const EventConfigSchema = z.object({
  id: z.string().default('default'),
  pageTitle: z.string().default('OSRS Community Bingo'),
  boardTitle: z.string().default('Main Bingo Board'),
  boardImageUrl: z.string().optional().nullable(),
  virtualWidth: z.number().default(3000),
  virtualHeight: z.number().default(2000),
  boardVisibility: BoardVisibilitySchema.default('public'),
  setupModeEnabled: z.boolean().default(false),
  censorTilesBeforeEvent: z.boolean().default(false),
  scoreOnVerifiedOnly: z.boolean().default(true),
  enableOverviewPage: z.boolean().default(true),
  adminPrivateViewPolicy: AdminPrivateViewPolicySchema.default('allow_toggle'),
  wikiApiUrl: z.string().default('https://oldschool.runescape.wiki/api.php'),
  startTime: z.number().nullable().default(null),
  endTime: z.number().nullable().default(null),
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
