import { type Unsubscribe } from 'firebase/firestore';
import type { UserProfile, EventConfig, PackedTilesDoc, TeamDefinition, TeamProgress, Submission, SubmissionStatus, SubmissionReviewer, LeaderboardSummary } from '../types';
/**
 * Fetch a user profile by Discord ID
 */
export declare function getUserProfile(discordId: string): Promise<UserProfile | null>;
/**
 * Create or update a user profile
 */
export declare function saveUserProfile(profile: UserProfile): Promise<void>;
/**
 * Fetch all registered users (for user management and captains)
 */
export declare function getAllUsers(): Promise<UserProfile[]>;
/**
 * Fetch Event Configuration (Title, Start/End, Visibility, Setup Mode, Theme)
 */
export declare function getEventConfig(eventId?: string): Promise<EventConfig | null>;
/**
 * Subscribe to Event Configuration changes (realtime)
 */
export declare function subscribeEventConfig(eventId: string | undefined, onUpdate: (config: EventConfig) => void, onError?: (err: Error) => void): Unsubscribe;
/**
 * Fetch board tiles in 1 single read (Zero-Waste Firestore Read Pattern)
 */
export declare function getBoardTiles(eventId?: string): Promise<PackedTilesDoc | null>;
/**
 * Subscribe to Board Tiles (single-read realtime listener)
 */
export declare function subscribeBoardTiles(eventId: string | undefined, onUpdate: (tilesDoc: PackedTilesDoc) => void, onError?: (err: Error) => void): Unsubscribe;
/**
 * Save / pack board tiles document
 */
export declare function saveBoardTiles(tilesDoc: PackedTilesDoc, eventId?: string): Promise<void>;
/**
 * Fetch a single team by ID
 */
export declare function getTeam(teamId: string, eventId?: string): Promise<TeamDefinition | null>;
/**
 * Create or update a team definition
 */
export declare function saveTeam(team: TeamDefinition, eventId?: string): Promise<void>;
/**
 * Fetch Team Progress state for a single team
 */
export declare function getTeamProgress(teamId: string, eventId?: string): Promise<TeamProgress | null>;
/**
 * Subscribe to a Team's Progress state
 */
export declare function subscribeTeamProgress(teamId: string, eventId: string | undefined, onUpdate: (progress: TeamProgress) => void, onError?: (err: Error) => void): Unsubscribe;
/**
 * Fetch all teams registered in an event
 */
export declare function getTeams(eventId?: string): Promise<TeamDefinition[]>;
/**
 * Subscribe to all teams list (realtime)
 */
export declare function subscribeTeams(eventId: string | undefined, onUpdate: (teams: TeamDefinition[]) => void, onError?: (err: Error) => void): Unsubscribe;
/**
 * Fetch Pre-Aggregated Leaderboard Summary (Zero-Waste)
 */
export declare function getLeaderboardSummary(eventId?: string): Promise<LeaderboardSummary | null>;
/**
 * Subscribe to Pre-Aggregated Leaderboard Summary
 */
export declare function subscribeLeaderboardSummary(eventId: string | undefined, onUpdate: (summary: LeaderboardSummary) => void, onError?: (err: Error) => void): Unsubscribe;
/**
 * Subscribe to Team Submissions (only reads submissions for the target team)
 */
export declare function subscribeTeamSubmissions(teamId: string, eventId: string | undefined, onUpdate: (submissions: Submission[]) => void, onError?: (err: Error) => void): Unsubscribe;
/**
 * Subscribe to Admin Review Queue (active pending submissions)
 */
export declare function subscribeReviewQueue(eventId: string | undefined, onUpdate: (submissions: Submission[]) => void, onError?: (err: Error) => void): Unsubscribe;
/**
 * Submit a tile claim
 */
export declare function createSubmission(submission: Omit<Submission, 'id' | 'submittedAt' | 'history'> & {
    id?: string;
}): Promise<string>;
/**
 * Review / moderate a submission (Approve / Reject / Needs Action)
 */
export declare function reviewSubmission(submissionId: string, eventId: string | undefined, newStatus: SubmissionStatus, reviewer: SubmissionReviewer, feedback?: string): Promise<void>;
