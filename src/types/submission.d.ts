import { z } from 'zod';
export declare const SubmissionStatusSchema: z.ZodEnum<["pending", "approved", "rejected", "needs_action"]>;
export type SubmissionStatus = z.infer<typeof SubmissionStatusSchema>;
export declare const SubmissionActionSchema: z.ZodEnum<["submitted", "approved", "rejected", "needs_action", "edited", "reopened", "archived"]>;
export type SubmissionAction = z.infer<typeof SubmissionActionSchema>;
export declare const SubmissionHistoryEntrySchema: z.ZodObject<{
    timestamp: z.ZodDefault<z.ZodNumber>;
    action: z.ZodEnum<["submitted", "approved", "rejected", "needs_action", "edited", "reopened", "archived"]>;
    actorId: z.ZodString;
    actorName: z.ZodString;
    notes: z.ZodNullable<z.ZodOptional<z.ZodString>>;
}, "strip", z.ZodTypeAny, {
    timestamp: number;
    action: "submitted" | "rejected" | "approved" | "needs_action" | "edited" | "reopened" | "archived";
    actorId: string;
    actorName: string;
    notes?: string | null | undefined;
}, {
    action: "submitted" | "rejected" | "approved" | "needs_action" | "edited" | "reopened" | "archived";
    actorId: string;
    actorName: string;
    timestamp?: number | undefined;
    notes?: string | null | undefined;
}>;
export type SubmissionHistoryEntry = z.infer<typeof SubmissionHistoryEntrySchema>;
export declare const SubmissionSubmitterSchema: z.ZodObject<{
    discordId: z.ZodString;
    displayName: z.ZodString;
    avatarUrl: z.ZodNullable<z.ZodOptional<z.ZodString>>;
}, "strip", z.ZodTypeAny, {
    displayName: string;
    discordId: string;
    avatarUrl?: string | null | undefined;
}, {
    displayName: string;
    discordId: string;
    avatarUrl?: string | null | undefined;
}>;
export type SubmissionSubmitter = z.infer<typeof SubmissionSubmitterSchema>;
export declare const SubmissionReviewerSchema: z.ZodObject<{
    discordId: z.ZodString;
    displayName: z.ZodString;
}, "strip", z.ZodTypeAny, {
    displayName: string;
    discordId: string;
}, {
    displayName: string;
    discordId: string;
}>;
export type SubmissionReviewer = z.infer<typeof SubmissionReviewerSchema>;
export declare const SubmissionSchema: z.ZodObject<{
    id: z.ZodString;
    eventId: z.ZodDefault<z.ZodString>;
    tileId: z.ZodString;
    tileName: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    teamId: z.ZodString;
    teamName: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    submittedBy: z.ZodObject<{
        discordId: z.ZodString;
        displayName: z.ZodString;
        avatarUrl: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    }, "strip", z.ZodTypeAny, {
        displayName: string;
        discordId: string;
        avatarUrl?: string | null | undefined;
    }, {
        displayName: string;
        discordId: string;
        avatarUrl?: string | null | undefined;
    }>;
    contributingPlayers: z.ZodDefault<z.ZodArray<z.ZodString, "many">>;
    evidenceUrl: z.ZodString;
    notes: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    status: z.ZodDefault<z.ZodEnum<["pending", "approved", "rejected", "needs_action"]>>;
    adminFeedback: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    reviewedBy: z.ZodNullable<z.ZodOptional<z.ZodObject<{
        discordId: z.ZodString;
        displayName: z.ZodString;
    }, "strip", z.ZodTypeAny, {
        displayName: string;
        discordId: string;
    }, {
        displayName: string;
        discordId: string;
    }>>>;
    reviewedAt: z.ZodNullable<z.ZodOptional<z.ZodNumber>>;
    submittedAt: z.ZodDefault<z.ZodNumber>;
    completedAt: z.ZodNullable<z.ZodOptional<z.ZodNumber>>;
    isArchived: z.ZodDefault<z.ZodBoolean>;
    history: z.ZodDefault<z.ZodArray<z.ZodObject<{
        timestamp: z.ZodDefault<z.ZodNumber>;
        action: z.ZodEnum<["submitted", "approved", "rejected", "needs_action", "edited", "reopened", "archived"]>;
        actorId: z.ZodString;
        actorName: z.ZodString;
        notes: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    }, "strip", z.ZodTypeAny, {
        timestamp: number;
        action: "submitted" | "rejected" | "approved" | "needs_action" | "edited" | "reopened" | "archived";
        actorId: string;
        actorName: string;
        notes?: string | null | undefined;
    }, {
        action: "submitted" | "rejected" | "approved" | "needs_action" | "edited" | "reopened" | "archived";
        actorId: string;
        actorName: string;
        timestamp?: number | undefined;
        notes?: string | null | undefined;
    }>, "many">>;
}, "strip", z.ZodTypeAny, {
    id: string;
    status: "rejected" | "pending" | "approved" | "needs_action";
    teamId: string;
    eventId: string;
    evidenceUrl: string;
    tileId: string;
    submittedBy: {
        displayName: string;
        discordId: string;
        avatarUrl?: string | null | undefined;
    };
    contributingPlayers: string[];
    submittedAt: number;
    isArchived: boolean;
    history: {
        timestamp: number;
        action: "submitted" | "rejected" | "approved" | "needs_action" | "edited" | "reopened" | "archived";
        actorId: string;
        actorName: string;
        notes?: string | null | undefined;
    }[];
    notes?: string | null | undefined;
    tileName?: string | null | undefined;
    teamName?: string | null | undefined;
    adminFeedback?: string | null | undefined;
    reviewedBy?: {
        displayName: string;
        discordId: string;
    } | null | undefined;
    reviewedAt?: number | null | undefined;
    completedAt?: number | null | undefined;
}, {
    id: string;
    teamId: string;
    evidenceUrl: string;
    tileId: string;
    submittedBy: {
        displayName: string;
        discordId: string;
        avatarUrl?: string | null | undefined;
    };
    status?: "rejected" | "pending" | "approved" | "needs_action" | undefined;
    eventId?: string | undefined;
    notes?: string | null | undefined;
    tileName?: string | null | undefined;
    teamName?: string | null | undefined;
    contributingPlayers?: string[] | undefined;
    adminFeedback?: string | null | undefined;
    reviewedBy?: {
        displayName: string;
        discordId: string;
    } | null | undefined;
    reviewedAt?: number | null | undefined;
    submittedAt?: number | undefined;
    completedAt?: number | null | undefined;
    isArchived?: boolean | undefined;
    history?: {
        action: "submitted" | "rejected" | "approved" | "needs_action" | "edited" | "reopened" | "archived";
        actorId: string;
        actorName: string;
        timestamp?: number | undefined;
        notes?: string | null | undefined;
    }[] | undefined;
}>;
export type Submission = z.infer<typeof SubmissionSchema>;
