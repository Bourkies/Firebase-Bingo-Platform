import { z } from 'zod';
export declare const TileProgressStatusSchema: z.ZodEnum<["locked", "unlocked", "in_progress", "submitted", "verified", "rejected"]>;
export type TileProgressStatus = z.infer<typeof TileProgressStatusSchema>;
export declare const TileProgressStateSchema: z.ZodObject<{
    status: z.ZodDefault<z.ZodEnum<["locked", "unlocked", "in_progress", "submitted", "verified", "rejected"]>>;
    timestamp: z.ZodDefault<z.ZodNumber>;
    players: z.ZodDefault<z.ZodArray<z.ZodString, "many">>;
    pointsAwarded: z.ZodDefault<z.ZodNumber>;
    evidenceUrl: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    submissionId: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    verifiedAt: z.ZodNullable<z.ZodOptional<z.ZodNumber>>;
    verifiedBy: z.ZodNullable<z.ZodOptional<z.ZodString>>;
}, "strip", z.ZodTypeAny, {
    status: "locked" | "unlocked" | "in_progress" | "submitted" | "verified" | "rejected";
    timestamp: number;
    players: string[];
    pointsAwarded: number;
    evidenceUrl?: string | null | undefined;
    submissionId?: string | null | undefined;
    verifiedAt?: number | null | undefined;
    verifiedBy?: string | null | undefined;
}, {
    status?: "locked" | "unlocked" | "in_progress" | "submitted" | "verified" | "rejected" | undefined;
    timestamp?: number | undefined;
    players?: string[] | undefined;
    pointsAwarded?: number | undefined;
    evidenceUrl?: string | null | undefined;
    submissionId?: string | null | undefined;
    verifiedAt?: number | null | undefined;
    verifiedBy?: string | null | undefined;
}>;
export type TileProgressState = z.infer<typeof TileProgressStateSchema>;
export declare const TeamDefinitionSchema: z.ZodObject<{
    id: z.ZodString;
    name: z.ZodString;
    color: z.ZodDefault<z.ZodString>;
    captainId: z.ZodDefault<z.ZodNullable<z.ZodString>>;
    captainName: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    avatarUrl: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    members: z.ZodDefault<z.ZodArray<z.ZodString, "many">>;
    createdAt: z.ZodDefault<z.ZodNumber>;
    updatedAt: z.ZodDefault<z.ZodNumber>;
}, "strip", z.ZodTypeAny, {
    id: string;
    color: string;
    name: string;
    createdAt: number;
    updatedAt: number;
    captainId: string | null;
    members: string[];
    avatarUrl?: string | null | undefined;
    captainName?: string | null | undefined;
}, {
    id: string;
    name: string;
    color?: string | undefined;
    avatarUrl?: string | null | undefined;
    createdAt?: number | undefined;
    updatedAt?: number | undefined;
    captainId?: string | null | undefined;
    captainName?: string | null | undefined;
    members?: string[] | undefined;
}>;
export type TeamDefinition = z.infer<typeof TeamDefinitionSchema>;
export declare const TeamTieBreakersSchema: z.ZodObject<{
    totalCompletionTimeMs: z.ZodDefault<z.ZodNumber>;
    hardTilesCompleted: z.ZodDefault<z.ZodNumber>;
    mvpPlayerId: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    firstToFinalTileTime: z.ZodNullable<z.ZodOptional<z.ZodNumber>>;
}, "strip", z.ZodTypeAny, {
    totalCompletionTimeMs: number;
    hardTilesCompleted: number;
    mvpPlayerId?: string | null | undefined;
    firstToFinalTileTime?: number | null | undefined;
}, {
    totalCompletionTimeMs?: number | undefined;
    hardTilesCompleted?: number | undefined;
    mvpPlayerId?: string | null | undefined;
    firstToFinalTileTime?: number | null | undefined;
}>;
export type TeamTieBreakers = z.infer<typeof TeamTieBreakersSchema>;
export declare const TeamProgressSchema: z.ZodObject<{
    teamId: z.ZodString;
    tileStates: z.ZodDefault<z.ZodRecord<z.ZodString, z.ZodObject<{
        status: z.ZodDefault<z.ZodEnum<["locked", "unlocked", "in_progress", "submitted", "verified", "rejected"]>>;
        timestamp: z.ZodDefault<z.ZodNumber>;
        players: z.ZodDefault<z.ZodArray<z.ZodString, "many">>;
        pointsAwarded: z.ZodDefault<z.ZodNumber>;
        evidenceUrl: z.ZodNullable<z.ZodOptional<z.ZodString>>;
        submissionId: z.ZodNullable<z.ZodOptional<z.ZodString>>;
        verifiedAt: z.ZodNullable<z.ZodOptional<z.ZodNumber>>;
        verifiedBy: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    }, "strip", z.ZodTypeAny, {
        status: "locked" | "unlocked" | "in_progress" | "submitted" | "verified" | "rejected";
        timestamp: number;
        players: string[];
        pointsAwarded: number;
        evidenceUrl?: string | null | undefined;
        submissionId?: string | null | undefined;
        verifiedAt?: number | null | undefined;
        verifiedBy?: string | null | undefined;
    }, {
        status?: "locked" | "unlocked" | "in_progress" | "submitted" | "verified" | "rejected" | undefined;
        timestamp?: number | undefined;
        players?: string[] | undefined;
        pointsAwarded?: number | undefined;
        evidenceUrl?: string | null | undefined;
        submissionId?: string | null | undefined;
        verifiedAt?: number | null | undefined;
        verifiedBy?: string | null | undefined;
    }>>>;
    totalScore: z.ZodDefault<z.ZodNumber>;
    completedTileCount: z.ZodDefault<z.ZodNumber>;
    lastSubmissionTime: z.ZodDefault<z.ZodNullable<z.ZodNumber>>;
    lastVerificationTime: z.ZodDefault<z.ZodNullable<z.ZodNumber>>;
    tieBreakers: z.ZodDefault<z.ZodObject<{
        totalCompletionTimeMs: z.ZodDefault<z.ZodNumber>;
        hardTilesCompleted: z.ZodDefault<z.ZodNumber>;
        mvpPlayerId: z.ZodNullable<z.ZodOptional<z.ZodString>>;
        firstToFinalTileTime: z.ZodNullable<z.ZodOptional<z.ZodNumber>>;
    }, "strip", z.ZodTypeAny, {
        totalCompletionTimeMs: number;
        hardTilesCompleted: number;
        mvpPlayerId?: string | null | undefined;
        firstToFinalTileTime?: number | null | undefined;
    }, {
        totalCompletionTimeMs?: number | undefined;
        hardTilesCompleted?: number | undefined;
        mvpPlayerId?: string | null | undefined;
        firstToFinalTileTime?: number | null | undefined;
    }>>;
    updatedAt: z.ZodDefault<z.ZodNumber>;
}, "strip", z.ZodTypeAny, {
    teamId: string;
    updatedAt: number;
    tileStates: Record<string, {
        status: "locked" | "unlocked" | "in_progress" | "submitted" | "verified" | "rejected";
        timestamp: number;
        players: string[];
        pointsAwarded: number;
        evidenceUrl?: string | null | undefined;
        submissionId?: string | null | undefined;
        verifiedAt?: number | null | undefined;
        verifiedBy?: string | null | undefined;
    }>;
    totalScore: number;
    completedTileCount: number;
    lastSubmissionTime: number | null;
    lastVerificationTime: number | null;
    tieBreakers: {
        totalCompletionTimeMs: number;
        hardTilesCompleted: number;
        mvpPlayerId?: string | null | undefined;
        firstToFinalTileTime?: number | null | undefined;
    };
}, {
    teamId: string;
    updatedAt?: number | undefined;
    tileStates?: Record<string, {
        status?: "locked" | "unlocked" | "in_progress" | "submitted" | "verified" | "rejected" | undefined;
        timestamp?: number | undefined;
        players?: string[] | undefined;
        pointsAwarded?: number | undefined;
        evidenceUrl?: string | null | undefined;
        submissionId?: string | null | undefined;
        verifiedAt?: number | null | undefined;
        verifiedBy?: string | null | undefined;
    }> | undefined;
    totalScore?: number | undefined;
    completedTileCount?: number | undefined;
    lastSubmissionTime?: number | null | undefined;
    lastVerificationTime?: number | null | undefined;
    tieBreakers?: {
        totalCompletionTimeMs?: number | undefined;
        hardTilesCompleted?: number | undefined;
        mvpPlayerId?: string | null | undefined;
        firstToFinalTileTime?: number | null | undefined;
    } | undefined;
}>;
export type TeamProgress = z.infer<typeof TeamProgressSchema>;
