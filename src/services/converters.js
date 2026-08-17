import { collection, doc, } from 'firebase/firestore';
import { db } from './firebase';
import { UserProfileSchema, EventConfigSchema, PackedTilesDocSchema, TeamDefinitionSchema, TeamProgressSchema, SubmissionSchema, LeaderboardSummarySchema, } from '../types';
/**
 * Generic helper to build a FirestoreDataConverter backed by a Zod Schema
 */
export function createZodConverter(schema) {
    return {
        toFirestore(modelObject) {
            const result = schema.safeParse(modelObject);
            if (!result.success) {
                console.warn('Zod Firestore serialization warning:', result.error);
                return modelObject;
            }
            return result.data;
        },
        fromFirestore(snapshot, options) {
            const data = snapshot.data(options);
            const result = schema.safeParse({
                ...data,
                id: data.id || snapshot.id,
            });
            if (!result.success) {
                console.error(`Zod Schema validation failed for document [${snapshot.ref.path}]:`, result.error);
                return data;
            }
            return result.data;
        },
    };
}
// Converters for each primary collection / document model
export const userProfileConverter = createZodConverter(UserProfileSchema);
export const eventConfigConverter = createZodConverter(EventConfigSchema);
export const packedTilesDocConverter = createZodConverter(PackedTilesDocSchema);
export const teamDefinitionConverter = createZodConverter(TeamDefinitionSchema);
export const teamProgressConverter = createZodConverter(TeamProgressSchema);
export const submissionConverter = createZodConverter(SubmissionSchema);
export const leaderboardSummaryConverter = createZodConverter(LeaderboardSummarySchema);
// Typed collection & document reference helpers
export const usersCollectionRef = () => collection(db, 'users').withConverter(userProfileConverter);
export const userDocRef = (discordId) => {
    const docId = discordId.startsWith('discord_') ? discordId : `discord_${discordId}`;
    return doc(db, 'users', docId).withConverter(userProfileConverter);
};
export const eventConfigDocRef = (eventId = 'default') => doc(db, 'events', eventId, 'config', 'main').withConverter(eventConfigConverter);
export const boardTilesDocRef = (eventId = 'default') => doc(db, 'events', eventId, 'board', 'tiles').withConverter(packedTilesDocConverter);
export const teamsCollectionRef = (eventId = 'default') => collection(db, 'events', eventId, 'teams').withConverter(teamDefinitionConverter);
export const teamDocRef = (eventId = 'default', teamId) => doc(db, 'events', eventId, 'teams', teamId).withConverter(teamDefinitionConverter);
export const teamProgressDocRef = (eventId = 'default', teamId) => doc(db, 'events', eventId, 'progress', teamId).withConverter(teamProgressConverter);
export const submissionsCollectionRef = (eventId = 'default') => collection(db, 'events', eventId, 'submissions').withConverter(submissionConverter);
export const submissionDocRef = (eventId = 'default', subId) => doc(db, 'events', eventId, 'submissions', subId).withConverter(submissionConverter);
export const leaderboardSummaryDocRef = (eventId = 'default') => doc(db, 'events', eventId, 'summary', 'leaderboard').withConverter(leaderboardSummaryConverter);
