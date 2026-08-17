import {
  collection,
  doc,
  type FirestoreDataConverter,
  type QueryDocumentSnapshot,
  type SnapshotOptions,
  type WithFieldValue,
} from 'firebase/firestore';
import { type ZodType } from 'zod';
import { db } from './firebase';
import {
  UserProfileSchema,
  type UserProfile,
  EventConfigSchema,
  type EventConfig,
  PackedTilesDocSchema,
  type PackedTilesDoc,
  TeamDefinitionSchema,
  type TeamDefinition,
  TeamProgressSchema,
  type TeamProgress,
  SubmissionSchema,
  type Submission,
  LeaderboardSummarySchema,
  type LeaderboardSummary,
} from '../types';

/**
 * Generic helper to build a FirestoreDataConverter backed by a Zod Schema
 */
export function createZodConverter<T extends Record<string, any>>(
  schema: ZodType<T, any, any>
): FirestoreDataConverter<T> {
  return {
    toFirestore(modelObject: WithFieldValue<T>) {
      const result = schema.safeParse(modelObject);
      if (!result.success) {
        console.warn('Zod Firestore serialization warning:', result.error);
        return modelObject as Record<string, any>;
      }
      return result.data;
    },
    fromFirestore(snapshot: QueryDocumentSnapshot, options?: SnapshotOptions): T {
      const data = snapshot.data(options);
      const result = schema.safeParse({
        ...data,
        id: data.id || snapshot.id,
      });

      if (!result.success) {
        console.error(`Zod Schema validation failed for document [${snapshot.ref.path}]:`, result.error);
        return data as T;
      }
      return result.data;
    },
  };
}

// Converters for each primary collection / document model
export const userProfileConverter = createZodConverter<UserProfile>(UserProfileSchema);
export const eventConfigConverter = createZodConverter<EventConfig>(EventConfigSchema);
export const packedTilesDocConverter = createZodConverter<PackedTilesDoc>(PackedTilesDocSchema);
export const teamDefinitionConverter = createZodConverter<TeamDefinition>(TeamDefinitionSchema);
export const teamProgressConverter = createZodConverter<TeamProgress>(TeamProgressSchema);
export const submissionConverter = createZodConverter<Submission>(SubmissionSchema);
export const leaderboardSummaryConverter = createZodConverter<LeaderboardSummary>(LeaderboardSummarySchema);

// Typed collection & document reference helpers
export const usersCollectionRef = () =>
  collection(db, 'users').withConverter(userProfileConverter);

export const userDocRef = (discordId: string) => {
  const docId = discordId.startsWith('discord_') ? discordId : `discord_${discordId}`;
  return doc(db, 'users', docId).withConverter(userProfileConverter);
};

export const eventConfigDocRef = (eventId: string = 'default') =>
  doc(db, 'events', eventId, 'config', 'main').withConverter(eventConfigConverter);

export const boardTilesDocRef = (eventId: string = 'default') =>
  doc(db, 'events', eventId, 'board', 'tiles').withConverter(packedTilesDocConverter);

export const teamsCollectionRef = (eventId: string = 'default') =>
  collection(db, 'events', eventId, 'teams').withConverter(teamDefinitionConverter);

export const teamDocRef = (eventId: string = 'default', teamId: string) =>
  doc(db, 'events', eventId, 'teams', teamId).withConverter(teamDefinitionConverter);

export const teamProgressDocRef = (eventId: string = 'default', teamId: string) =>
  doc(db, 'events', eventId, 'progress', teamId).withConverter(teamProgressConverter);

export const submissionsCollectionRef = (eventId: string = 'default') =>
  collection(db, 'events', eventId, 'submissions').withConverter(submissionConverter);

export const submissionDocRef = (eventId: string = 'default', subId: string) =>
  doc(db, 'events', eventId, 'submissions', subId).withConverter(submissionConverter);

export const leaderboardSummaryDocRef = (eventId: string = 'default') =>
  doc(db, 'events', eventId, 'summary', 'leaderboard').withConverter(leaderboardSummaryConverter);
