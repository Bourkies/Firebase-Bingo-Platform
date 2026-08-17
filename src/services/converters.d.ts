import { type FirestoreDataConverter } from 'firebase/firestore';
import { type ZodType } from 'zod';
/**
 * Generic helper to build a FirestoreDataConverter backed by a Zod Schema
 */
export declare function createZodConverter<T extends Record<string, any>>(schema: ZodType<T, any, any>): FirestoreDataConverter<T>;
export declare const userProfileConverter: FirestoreDataConverter<{
    displayName: string;
    discordId: string;
    username: string;
    roles: ("admin" | "captain" | "mod" | "player")[];
    teamId: string | null;
    isNameLocked: boolean;
    hasSetDisplayName: boolean;
    privilegedViewMode: "competitor" | "god_view";
    createdAt: number;
    updatedAt: number;
    avatarUrl?: string | null | undefined;
}, import("@firebase/firestore").DocumentData>;
export declare const eventConfigConverter: FirestoreDataConverter<{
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
}, import("@firebase/firestore").DocumentData>;
export declare const packedTilesDocConverter: FirestoreDataConverter<{
    version: number;
    updatedAt: number;
    eventId: string;
    tiles: Record<string, {
        id: string;
        name: string;
        points: number;
        docId: string;
        description: string;
        shape: "rectangle" | "triangle" | "hexagon" | "diamond" | "polygon";
        polygonPoints: {
            x: number;
            y: number;
        }[];
        bounds: {
            height: number;
            width: number;
            x: number;
            y: number;
        };
        rotation: number;
        prerequisites: string[][] | any[][];
        isCensored: boolean;
        overrides?: Record<string, any> | null | undefined;
        iconUrl?: string | null | undefined;
        wikiUrl?: string | null | undefined;
        tier?: string | null | undefined;
        category?: string | null | undefined;
        customStyles?: Record<string, string> | null | undefined;
    }>;
    tileOrder: string[];
}, import("@firebase/firestore").DocumentData>;
export declare const teamDefinitionConverter: FirestoreDataConverter<{
    id: string;
    color: string;
    name: string;
    createdAt: number;
    updatedAt: number;
    captainId: string | null;
    members: string[];
    avatarUrl?: string | null | undefined;
    captainName?: string | null | undefined;
}, import("@firebase/firestore").DocumentData>;
export declare const teamProgressConverter: FirestoreDataConverter<{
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
}, import("@firebase/firestore").DocumentData>;
export declare const submissionConverter: FirestoreDataConverter<{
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
}, import("@firebase/firestore").DocumentData>;
export declare const leaderboardSummaryConverter: FirestoreDataConverter<{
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
}, import("@firebase/firestore").DocumentData>;
export declare const usersCollectionRef: () => import("@firebase/firestore").CollectionReference<{
    displayName: string;
    discordId: string;
    username: string;
    roles: ("admin" | "captain" | "mod" | "player")[];
    teamId: string | null;
    isNameLocked: boolean;
    hasSetDisplayName: boolean;
    privilegedViewMode: "competitor" | "god_view";
    createdAt: number;
    updatedAt: number;
    avatarUrl?: string | null | undefined;
}, import("@firebase/firestore").DocumentData>;
export declare const userDocRef: (discordId: string) => import("@firebase/firestore").DocumentReference<{
    displayName: string;
    discordId: string;
    username: string;
    roles: ("admin" | "captain" | "mod" | "player")[];
    teamId: string | null;
    isNameLocked: boolean;
    hasSetDisplayName: boolean;
    privilegedViewMode: "competitor" | "god_view";
    createdAt: number;
    updatedAt: number;
    avatarUrl?: string | null | undefined;
}, import("@firebase/firestore").DocumentData>;
export declare const eventConfigDocRef: (eventId?: string) => import("@firebase/firestore").DocumentReference<{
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
}, import("@firebase/firestore").DocumentData>;
export declare const boardTilesDocRef: (eventId?: string) => import("@firebase/firestore").DocumentReference<{
    version: number;
    updatedAt: number;
    eventId: string;
    tiles: Record<string, {
        id: string;
        name: string;
        points: number;
        docId: string;
        description: string;
        shape: "rectangle" | "triangle" | "hexagon" | "diamond" | "polygon";
        polygonPoints: {
            x: number;
            y: number;
        }[];
        bounds: {
            height: number;
            width: number;
            x: number;
            y: number;
        };
        rotation: number;
        prerequisites: string[][] | any[][];
        isCensored: boolean;
        overrides?: Record<string, any> | null | undefined;
        iconUrl?: string | null | undefined;
        wikiUrl?: string | null | undefined;
        tier?: string | null | undefined;
        category?: string | null | undefined;
        customStyles?: Record<string, string> | null | undefined;
    }>;
    tileOrder: string[];
}, import("@firebase/firestore").DocumentData>;
export declare const teamsCollectionRef: (eventId?: string) => import("@firebase/firestore").CollectionReference<{
    id: string;
    color: string;
    name: string;
    createdAt: number;
    updatedAt: number;
    captainId: string | null;
    members: string[];
    avatarUrl?: string | null | undefined;
    captainName?: string | null | undefined;
}, import("@firebase/firestore").DocumentData>;
export declare const teamDocRef: (eventId: string | undefined, teamId: string) => import("@firebase/firestore").DocumentReference<{
    id: string;
    color: string;
    name: string;
    createdAt: number;
    updatedAt: number;
    captainId: string | null;
    members: string[];
    avatarUrl?: string | null | undefined;
    captainName?: string | null | undefined;
}, import("@firebase/firestore").DocumentData>;
export declare const teamProgressDocRef: (eventId: string | undefined, teamId: string) => import("@firebase/firestore").DocumentReference<{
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
}, import("@firebase/firestore").DocumentData>;
export declare const submissionsCollectionRef: (eventId?: string) => import("@firebase/firestore").CollectionReference<{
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
}, import("@firebase/firestore").DocumentData>;
export declare const submissionDocRef: (eventId: string | undefined, subId: string) => import("@firebase/firestore").DocumentReference<{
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
}, import("@firebase/firestore").DocumentData>;
export declare const leaderboardSummaryDocRef: (eventId?: string) => import("@firebase/firestore").DocumentReference<{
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
}, import("@firebase/firestore").DocumentData>;
