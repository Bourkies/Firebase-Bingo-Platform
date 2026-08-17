import { z } from 'zod';

export const SubmissionStatusSchema = z.enum(['pending', 'approved', 'rejected', 'needs_action']);
export type SubmissionStatus = z.infer<typeof SubmissionStatusSchema>;

export const SubmissionActionSchema = z.enum([
  'submitted',
  'approved',
  'rejected',
  'needs_action',
  'edited',
  'reopened',
  'archived',
]);
export type SubmissionAction = z.infer<typeof SubmissionActionSchema>;

export const SubmissionHistoryEntrySchema = z.object({
  timestamp: z.number().default(() => Date.now()),
  action: SubmissionActionSchema,
  actorId: z.string(),
  actorName: z.string(),
  notes: z.string().optional().nullable(),
});
export type SubmissionHistoryEntry = z.infer<typeof SubmissionHistoryEntrySchema>;

export const SubmissionSubmitterSchema = z.object({
  discordId: z.string().min(1),
  displayName: z.string().min(1),
  avatarUrl: z.string().optional().nullable(),
});
export type SubmissionSubmitter = z.infer<typeof SubmissionSubmitterSchema>;

export const SubmissionReviewerSchema = z.object({
  discordId: z.string().min(1),
  displayName: z.string().min(1),
});
export type SubmissionReviewer = z.infer<typeof SubmissionReviewerSchema>;

export const SubmissionSchema = z.object({
  id: z.string().min(1, 'Submission ID is required'),
  eventId: z.string().default('default'),
  tileId: z.string().min(1, 'Tile ID is required'),
  tileName: z.string().optional().nullable(),
  teamId: z.string().min(1, 'Team ID is required'),
  teamName: z.string().optional().nullable(),
  submittedBy: SubmissionSubmitterSchema,
  contributingPlayers: z.array(z.string()).default([]),
  evidenceUrl: z.string().url('Must be a valid URL (Imgur, Discord, Gyazo, YouTube, etc.)'),
  notes: z.string().optional().nullable(),
  status: SubmissionStatusSchema.default('pending'),
  adminFeedback: z.string().optional().nullable(),
  reviewedBy: SubmissionReviewerSchema.optional().nullable(),
  reviewedAt: z.number().optional().nullable(),
  submittedAt: z.number().default(() => Date.now()),
  completedAt: z.number().optional().nullable(),
  isArchived: z.boolean().default(false),
  history: z.array(SubmissionHistoryEntrySchema).default([]),
});

export type Submission = z.infer<typeof SubmissionSchema>;
