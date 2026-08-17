import { getDoc, getDocs, setDoc, updateDoc, onSnapshot, query, where, orderBy, limit, } from 'firebase/firestore';
import { userDocRef, usersCollectionRef, eventConfigDocRef, boardTilesDocRef, teamsCollectionRef, teamDocRef, teamProgressDocRef, submissionsCollectionRef, submissionDocRef, leaderboardSummaryDocRef, } from './converters';
/**
 * Fetch a user profile by Discord ID
 */
export async function getUserProfile(discordId) {
    const ref = userDocRef(discordId);
    const snap = await getDoc(ref);
    return snap.exists() ? snap.data() : null;
}
/**
 * Create or update a user profile
 */
export async function saveUserProfile(profile) {
    const ref = userDocRef(profile.discordId);
    await setDoc(ref, { ...profile, updatedAt: Date.now() }, { merge: true });
}
/**
 * Fetch all registered users (for user management and captains)
 */
export async function getAllUsers() {
    const snap = await getDocs(usersCollectionRef());
    return snap.docs.map((d) => d.data());
}
/**
 * Fetch Event Configuration (Title, Start/End, Visibility, Setup Mode, Theme)
 */
export async function getEventConfig(eventId = 'default') {
    const snap = await getDoc(eventConfigDocRef(eventId));
    return snap.exists() ? snap.data() : null;
}
/**
 * Subscribe to Event Configuration changes (realtime)
 */
export function subscribeEventConfig(eventId = 'default', onUpdate, onError) {
    return onSnapshot(eventConfigDocRef(eventId), (snap) => {
        if (snap.exists()) {
            onUpdate(snap.data());
        }
    }, (err) => {
        console.error('Error listening to event config:', err);
        onError?.(err);
    });
}
/**
 * Fetch board tiles in 1 single read (Zero-Waste Firestore Read Pattern)
 */
export async function getBoardTiles(eventId = 'default') {
    const snap = await getDoc(boardTilesDocRef(eventId));
    return snap.exists() ? snap.data() : null;
}
/**
 * Subscribe to Board Tiles (single-read realtime listener)
 */
export function subscribeBoardTiles(eventId = 'default', onUpdate, onError) {
    return onSnapshot(boardTilesDocRef(eventId), (snap) => {
        if (snap.exists()) {
            onUpdate(snap.data());
        }
    }, (err) => {
        console.error('Error listening to board tiles:', err);
        onError?.(err);
    });
}
/**
 * Save / pack board tiles document
 */
export async function saveBoardTiles(tilesDoc, eventId = 'default') {
    await setDoc(boardTilesDocRef(eventId), {
        ...tilesDoc,
        updatedAt: Date.now(),
    });
}
/**
 * Fetch a single team by ID
 */
export async function getTeam(teamId, eventId = 'default') {
    const snap = await getDoc(teamDocRef(eventId, teamId));
    return snap.exists() ? snap.data() : null;
}
/**
 * Create or update a team definition
 */
export async function saveTeam(team, eventId = 'default') {
    await setDoc(teamDocRef(eventId, team.id), {
        ...team,
        updatedAt: Date.now(),
    }, { merge: true });
}
/**
 * Fetch Team Progress state for a single team
 */
export async function getTeamProgress(teamId, eventId = 'default') {
    const snap = await getDoc(teamProgressDocRef(eventId, teamId));
    return snap.exists() ? snap.data() : null;
}
/**
 * Subscribe to a Team's Progress state
 */
export function subscribeTeamProgress(teamId, eventId = 'default', onUpdate, onError) {
    return onSnapshot(teamProgressDocRef(eventId, teamId), (snap) => {
        if (snap.exists()) {
            onUpdate(snap.data());
        }
    }, (err) => {
        console.error(`Error listening to progress for team [${teamId}]:`, err);
        onError?.(err);
    });
}
/**
 * Fetch all teams registered in an event
 */
export async function getTeams(eventId = 'default') {
    const snap = await getDocs(teamsCollectionRef(eventId));
    return snap.docs.map((d) => d.data());
}
/**
 * Subscribe to all teams list (realtime)
 */
export function subscribeTeams(eventId = 'default', onUpdate, onError) {
    return onSnapshot(teamsCollectionRef(eventId), (snap) => {
        onUpdate(snap.docs.map((d) => d.data()));
    }, (err) => {
        console.error('Error listening to teams list:', err);
        onError?.(err);
    });
}
/**
 * Fetch Pre-Aggregated Leaderboard Summary (Zero-Waste)
 */
export async function getLeaderboardSummary(eventId = 'default') {
    const snap = await getDoc(leaderboardSummaryDocRef(eventId));
    return snap.exists() ? snap.data() : null;
}
/**
 * Subscribe to Pre-Aggregated Leaderboard Summary
 */
export function subscribeLeaderboardSummary(eventId = 'default', onUpdate, onError) {
    return onSnapshot(leaderboardSummaryDocRef(eventId), (snap) => {
        if (snap.exists()) {
            onUpdate(snap.data());
        }
    }, (err) => {
        console.error('Error listening to leaderboard summary:', err);
        onError?.(err);
    });
}
/**
 * Subscribe to Team Submissions (only reads submissions for the target team)
 */
export function subscribeTeamSubmissions(teamId, eventId = 'default', onUpdate, onError) {
    const q = query(submissionsCollectionRef(eventId), where('teamId', '==', teamId), where('isArchived', '==', false), orderBy('submittedAt', 'desc'), limit(100));
    return onSnapshot(q, (snap) => {
        onUpdate(snap.docs.map((d) => d.data()));
    }, (err) => {
        console.error(`Error listening to submissions for team [${teamId}]:`, err);
        onError?.(err);
    });
}
/**
 * Subscribe to Admin Review Queue (active pending submissions)
 */
export function subscribeReviewQueue(eventId = 'default', onUpdate, onError) {
    const q = query(submissionsCollectionRef(eventId), where('isArchived', '==', false), orderBy('submittedAt', 'desc'), limit(200));
    return onSnapshot(q, (snap) => {
        onUpdate(snap.docs.map((d) => d.data()));
    }, (err) => {
        console.error('Error listening to review queue:', err);
        onError?.(err);
    });
}
/**
 * Submit a tile claim
 */
export async function createSubmission(submission) {
    const subId = submission.id ||
        `${submission.teamId}_${submission.tileId}_${Date.now().toString(36)}`;
    const now = Date.now();
    const fullSubmission = {
        ...submission,
        id: subId,
        submittedAt: now,
        history: [
            {
                timestamp: now,
                action: 'submitted',
                actorId: submission.submittedBy.discordId,
                actorName: submission.submittedBy.displayName,
                notes: submission.notes || 'Initial submission',
            },
        ],
    };
    await setDoc(submissionDocRef(submission.eventId || 'default', subId), fullSubmission);
    return subId;
}
/**
 * Review / moderate a submission (Approve / Reject / Needs Action)
 */
export async function reviewSubmission(submissionId, eventId = 'default', newStatus, reviewer, feedback) {
    const ref = submissionDocRef(eventId, submissionId);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
        throw new Error(`Submission ${submissionId} not found`);
    }
    const existing = snap.data();
    const now = Date.now();
    const updatedHistory = [
        ...(existing.history || []),
        {
            timestamp: now,
            action: newStatus,
            actorId: reviewer.discordId,
            actorName: reviewer.displayName,
            notes: feedback || `Status changed to ${newStatus}`,
        },
    ];
    await updateDoc(ref, {
        status: newStatus,
        adminFeedback: feedback || null,
        reviewedBy: reviewer,
        reviewedAt: now,
        completedAt: newStatus === 'approved' ? now : null,
        history: updatedHistory,
    });
}
