import { z } from 'zod';
import { EvidenceItemSchema } from './team';

export const SubmissionStatusSchema = z.preprocess(
  (val) => {
    if (val === 'pending') return 'submitted';
    if (val === 'approved') return 'verified';
    if (val === 'rejected') return 'needs_action';
    if (val === 'in_progress') return 'partially_complete';
    return val;
  },
  z.enum(['partially_complete', 'submitted', 'needs_action', 'verified'])
);
export type SubmissionStatus = z.infer<typeof SubmissionStatusSchema>;

export const SubmissionChangeSchema = z.object({
  field: z.string(),
  from: z.string().default(''),
  to: z.string().default(''),
});
export type SubmissionChange = z.infer<typeof SubmissionChangeSchema>;

export const SubmissionHistoryEntrySchema = z.object({
  timestamp: z.number().default(() => Date.now()),
  action: z.string().default('update'),
  actorId: z.string(),
  actorName: z.string(),
  notes: z.string().optional().nullable(),
  changes: z.array(SubmissionChangeSchema).default([]),
});
export type SubmissionHistoryEntry = z.infer<typeof SubmissionHistoryEntrySchema>;

export const SubmissionSubmitterSchema = z.object({
  uid: z.string().optional(),
  discordId: z.string().min(1),
  displayName: z.string().min(1),
  avatarUrl: z.string().optional().nullable(),
});
export type SubmissionSubmitter = z.infer<typeof SubmissionSubmitterSchema>;

export const SubmissionReviewerSchema = z.object({
  uid: z.string().optional(),
  discordId: z.string().min(1),
  displayName: z.string().min(1),
});
export type SubmissionReviewer = z.infer<typeof SubmissionReviewerSchema>;

export const SubmissionSchema = z
  .object({
    id: z.string().min(1, 'Submission ID is required'),
    eventId: z.string().default('default'),
    tileId: z.string().min(1, 'Tile ID is required'),
    tileName: z.string().optional().nullable(),
    teamId: z.string().min(1, 'Team ID is required'),
    teamName: z.string().optional().nullable(),
    submittedBy: SubmissionSubmitterSchema,
    contributingPlayerIds: z.array(z.string()).default([]),
    contributingPlayers: z.array(z.string()).default([]),
    evidence: z.array(EvidenceItemSchema).default([]),
    evidenceUrl: z.string().nullable().default(null),
    notes: z.string().optional().nullable(),
    status: SubmissionStatusSchema.default('submitted'),
    adminFeedback: z.string().optional().nullable(),
    reviewedBy: SubmissionReviewerSchema.optional().nullable(),
    reviewedAt: z.number().optional().nullable(),
    submittedAt: z.number().default(() => Date.now()),
    completedAt: z.number().optional().nullable().default(null),
    isArchived: z.boolean().default(false),
    history: z.array(SubmissionHistoryEntrySchema).default([]),
  })
  .transform((sub) => {
    // Normalize legacy single evidenceUrl into evidence array if evidence is empty
    const normalizedEvidence =
      sub.evidence.length > 0
        ? sub.evidence
        : sub.evidenceUrl
        ? [{ id: 'ev_1', label: 'Evidence 1', url: sub.evidenceUrl }]
        : [];
    const primaryUrl = sub.evidenceUrl || normalizedEvidence[0]?.url || null;
    return {
      ...sub,
      evidence: normalizedEvidence,
      evidenceUrl: primaryUrl,
    };
  });

export type Submission = z.infer<typeof SubmissionSchema>;
