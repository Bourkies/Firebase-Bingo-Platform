import { z } from 'zod';
export declare const BoardVisibilitySchema: z.ZodEnum<["public", "private"]>;
export type BoardVisibility = z.infer<typeof BoardVisibilitySchema>;
export declare const AdminPrivateViewPolicySchema: z.ZodEnum<["allow_toggle", "force_own_team_if_player", "all_teams"]>;
export type AdminPrivateViewPolicy = z.infer<typeof AdminPrivateViewPolicySchema>;
export declare const EventConfigSchema: z.ZodObject<{
    id: z.ZodDefault<z.ZodString>;
    pageTitle: z.ZodDefault<z.ZodString>;
    boardTitle: z.ZodDefault<z.ZodString>;
    boardImageUrl: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    virtualWidth: z.ZodDefault<z.ZodNumber>;
    virtualHeight: z.ZodDefault<z.ZodNumber>;
    boardVisibility: z.ZodDefault<z.ZodEnum<["public", "private"]>>;
    setupModeEnabled: z.ZodDefault<z.ZodBoolean>;
    censorTilesBeforeEvent: z.ZodDefault<z.ZodBoolean>;
    scoreOnVerifiedOnly: z.ZodDefault<z.ZodBoolean>;
    enableOverviewPage: z.ZodDefault<z.ZodBoolean>;
    adminPrivateViewPolicy: z.ZodDefault<z.ZodEnum<["allow_toggle", "force_own_team_if_player", "all_teams"]>>;
    wikiApiUrl: z.ZodDefault<z.ZodString>;
    startTime: z.ZodDefault<z.ZodNullable<z.ZodNumber>>;
    endTime: z.ZodDefault<z.ZodNullable<z.ZodNumber>>;
    themeOverrides: z.ZodNullable<z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodString>>>;
    createdAt: z.ZodDefault<z.ZodNumber>;
    updatedAt: z.ZodDefault<z.ZodNumber>;
}, "strip", z.ZodTypeAny, {
    id: string;
    createdAt: number;
    updatedAt: number;
    pageTitle: string;
    boardTitle: string;
    virtualWidth: number;
    virtualHeight: number;
    boardVisibility: "public" | "private";
    setupModeEnabled: boolean;
    censorTilesBeforeEvent: boolean;
    scoreOnVerifiedOnly: boolean;
    enableOverviewPage: boolean;
    adminPrivateViewPolicy: "allow_toggle" | "force_own_team_if_player" | "all_teams";
    wikiApiUrl: string;
    startTime: number | null;
    endTime: number | null;
    boardImageUrl?: string | null | undefined;
    themeOverrides?: Record<string, string> | null | undefined;
}, {
    id?: string | undefined;
    createdAt?: number | undefined;
    updatedAt?: number | undefined;
    pageTitle?: string | undefined;
    boardTitle?: string | undefined;
    boardImageUrl?: string | null | undefined;
    virtualWidth?: number | undefined;
    virtualHeight?: number | undefined;
    boardVisibility?: "public" | "private" | undefined;
    setupModeEnabled?: boolean | undefined;
    censorTilesBeforeEvent?: boolean | undefined;
    scoreOnVerifiedOnly?: boolean | undefined;
    enableOverviewPage?: boolean | undefined;
    adminPrivateViewPolicy?: "allow_toggle" | "force_own_team_if_player" | "all_teams" | undefined;
    wikiApiUrl?: string | undefined;
    startTime?: number | null | undefined;
    endTime?: number | null | undefined;
    themeOverrides?: Record<string, string> | null | undefined;
}>;
export type EventConfig = z.infer<typeof EventConfigSchema>;
export declare const LeaderboardRankingEntrySchema: z.ZodObject<{
    teamId: z.ZodString;
    teamName: z.ZodString;
    color: z.ZodString;
    score: z.ZodNumber;
    completedCount: z.ZodNumber;
    rank: z.ZodNumber;
    lastUpdate: z.ZodNumber;
}, "strip", z.ZodTypeAny, {
    color: string;
    teamId: string;
    teamName: string;
    score: number;
    completedCount: number;
    rank: number;
    lastUpdate: number;
}, {
    color: string;
    teamId: string;
    teamName: string;
    score: number;
    completedCount: number;
    rank: number;
    lastUpdate: number;
}>;
export type LeaderboardRankingEntry = z.infer<typeof LeaderboardRankingEntrySchema>;
export declare const LeaderboardMvpPlayerSchema: z.ZodObject<{
    discordId: z.ZodString;
    displayName: z.ZodString;
    teamId: z.ZodString;
    teamName: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    completionsCount: z.ZodNumber;
}, "strip", z.ZodTypeAny, {
    displayName: string;
    discordId: string;
    teamId: string;
    completionsCount: number;
    teamName?: string | null | undefined;
}, {
    displayName: string;
    discordId: string;
    teamId: string;
    completionsCount: number;
    teamName?: string | null | undefined;
}>;
export type LeaderboardMvpPlayer = z.infer<typeof LeaderboardMvpPlayerSchema>;
export declare const LeaderboardSummarySchema: z.ZodObject<{
    eventId: z.ZodDefault<z.ZodString>;
    rankings: z.ZodDefault<z.ZodArray<z.ZodObject<{
        teamId: z.ZodString;
        teamName: z.ZodString;
        color: z.ZodString;
        score: z.ZodNumber;
        completedCount: z.ZodNumber;
        rank: z.ZodNumber;
        lastUpdate: z.ZodNumber;
    }, "strip", z.ZodTypeAny, {
        color: string;
        teamId: string;
        teamName: string;
        score: number;
        completedCount: number;
        rank: number;
        lastUpdate: number;
    }, {
        color: string;
        teamId: string;
        teamName: string;
        score: number;
        completedCount: number;
        rank: number;
        lastUpdate: number;
    }>, "many">>;
    mvpPlayers: z.ZodDefault<z.ZodArray<z.ZodObject<{
        discordId: z.ZodString;
        displayName: z.ZodString;
        teamId: z.ZodString;
        teamName: z.ZodNullable<z.ZodOptional<z.ZodString>>;
        completionsCount: z.ZodNumber;
    }, "strip", z.ZodTypeAny, {
        displayName: string;
        discordId: string;
        teamId: string;
        completionsCount: number;
        teamName?: string | null | undefined;
    }, {
        displayName: string;
        discordId: string;
        teamId: string;
        completionsCount: number;
        teamName?: string | null | undefined;
    }>, "many">>;
    totalSubmissionsCount: z.ZodDefault<z.ZodNumber>;
    updatedAt: z.ZodDefault<z.ZodNumber>;
}, "strip", z.ZodTypeAny, {
    updatedAt: number;
    eventId: string;
    rankings: {
        color: string;
        teamId: string;
        teamName: string;
        score: number;
        completedCount: number;
        rank: number;
        lastUpdate: number;
    }[];
    mvpPlayers: {
        displayName: string;
        discordId: string;
        teamId: string;
        completionsCount: number;
        teamName?: string | null | undefined;
    }[];
    totalSubmissionsCount: number;
}, {
    updatedAt?: number | undefined;
    eventId?: string | undefined;
    rankings?: {
        color: string;
        teamId: string;
        teamName: string;
        score: number;
        completedCount: number;
        rank: number;
        lastUpdate: number;
    }[] | undefined;
    mvpPlayers?: {
        displayName: string;
        discordId: string;
        teamId: string;
        completionsCount: number;
        teamName?: string | null | undefined;
    }[] | undefined;
    totalSubmissionsCount?: number | undefined;
}>;
export type LeaderboardSummary = z.infer<typeof LeaderboardSummarySchema>;
