import { z } from 'zod';

export const TileProgressStatusSchema = z.enum([
  'locked',
  'unlocked',
  'in_progress',
  'submitted',
  'verified',
  'rejected',
]);
export type TileProgressStatus = z.infer<typeof TileProgressStatusSchema>;

export const TileProgressStateSchema = z.object({
  status: TileProgressStatusSchema.default('unlocked'),
  timestamp: z.number().default(() => Date.now()),
  players: z.array(z.string()).default([]),
  pointsAwarded: z.number().default(0),
  evidenceUrl: z.string().optional().nullable(),
  submissionId: z.string().optional().nullable(),
  verifiedAt: z.number().optional().nullable(),
  verifiedBy: z.string().optional().nullable(),
});
export type TileProgressState = z.infer<typeof TileProgressStateSchema>;

export const TeamDefinitionSchema = z.object({
  id: z.string().min(1, 'Team ID is required'),
  name: z.string().min(1, 'Team name is required'),
  color: z.string().default('#f59e0b'),
  captainId: z.string().nullable().default(null),
  captainName: z.string().optional().nullable(),
  avatarUrl: z.string().optional().nullable(),
  members: z.array(z.string()).default([]),
  createdAt: z.number().default(() => Date.now()),
  updatedAt: z.number().default(() => Date.now()),
});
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
  tieBreakers: TeamTieBreakersSchema.default({
    totalCompletionTimeMs: 0,
    hardTilesCompleted: 0,
    mvpPlayerId: null,
    firstToFinalTileTime: null,
  }),
  updatedAt: z.number().default(() => Date.now()),
});
export type TeamProgress = z.infer<typeof TeamProgressSchema>;
