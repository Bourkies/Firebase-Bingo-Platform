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
  EventMemberSchema,
  type EventMember,
  makeUserUid,
  EventMetaSchema,
  type EventMeta,
  AppRegistryConfigSchema,
  type AppRegistryConfig,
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
        uid: data.uid || snapshot.id,
      });

      if (!result.success) {
        console.error(`Zod Schema validation failed for document [${snapshot.ref.path}]:`, result.error);
        return {
          ...data,
          id: data.id || snapshot.id,
          uid: data.uid || snapshot.id,
        } as unknown as T;
      }
      return result.data;
    },
  };
}

export const userProfileConverter = createZodConverter<UserProfile>(UserProfileSchema);
export const eventMemberConverter = createZodConverter<EventMember>(EventMemberSchema);
export const eventMetaConverter = createZodConverter<EventMeta>(EventMetaSchema);
export const appRegistryConverter = createZodConverter<AppRegistryConfig>(AppRegistryConfigSchema);
export const eventConfigConverter = createZodConverter<EventConfig>(EventConfigSchema);

/**
 * Custom converter for PackedTilesDoc to handle Firestore's restriction against nested arrays.
 * Converts `prerequisites: string[][]` <-> `Array<{ reqs: string[] }>`.
 * Preserves `polygonPoints` as `Array<{ x: number; y: number }>` matching TilePointSchema.
 */
export const packedTilesDocConverter: FirestoreDataConverter<PackedTilesDoc> = {
  toFirestore(modelObject: WithFieldValue<PackedTilesDoc>) {
    const rawTiles = (modelObject.tiles || {}) as Record<string, any>;
    const firestoreTiles: Record<string, any> = {};

    Object.entries(rawTiles).forEach(([id, tile]) => {
      const safePrereqs = Array.isArray(tile.prerequisites)
        ? tile.prerequisites.map((group: any) =>
            Array.isArray(group)
              ? { reqs: group.map(String) }
              : group && Array.isArray(group.reqs)
              ? { reqs: group.reqs.map(String) }
              : { reqs: [String(group)] }
          )
        : [];

      const safePolygonPoints = Array.isArray(tile.polygonPoints)
        ? tile.polygonPoints.map((pt: any) =>
            Array.isArray(pt)
              ? { x: Number(pt[0] ?? 0), y: Number(pt[1] ?? 0) }
              : { x: Number(pt?.x ?? 0), y: Number(pt?.y ?? 0) }
          )
        : [];

      firestoreTiles[id] = {
        ...tile,
        prerequisites: safePrereqs,
        polygonPoints: safePolygonPoints,
      };
    });

    return {
      eventId: modelObject.eventId || 'default',
      tiles: firestoreTiles,
      tileOrder: modelObject.tileOrder || [],
      version: modelObject.version || 2,
      updatedAt: modelObject.updatedAt || Date.now(),
    };
  },
  fromFirestore(snapshot: QueryDocumentSnapshot, options?: SnapshotOptions): PackedTilesDoc {
    const data = snapshot.data(options);
    const rawTiles = (data.tiles || {}) as Record<string, any>;
    const restoredTiles: Record<string, any> = {};

    Object.entries(rawTiles).forEach(([id, tile]) => {
      let restoredPrereqs: string[][] = [];
      if (Array.isArray(tile.prerequisites)) {
        restoredPrereqs = tile.prerequisites.map((item: any) =>
          item && Array.isArray(item.reqs)
            ? item.reqs.map(String)
            : Array.isArray(item)
            ? item.map(String)
            : [String(item)]
        );
      }

      let restoredPolygonPoints: Array<{ x: number; y: number }> = [];
      if (Array.isArray(tile.polygonPoints)) {
        restoredPolygonPoints = tile.polygonPoints.map((pt: any) =>
          pt && typeof pt.x === 'number' && typeof pt.y === 'number'
            ? { x: pt.x, y: pt.y }
            : Array.isArray(pt)
            ? { x: Number(pt[0] ?? 0), y: Number(pt[1] ?? 0) }
            : { x: 0, y: 0 }
        );
      }

      restoredTiles[id] = {
        ...tile,
        prerequisites: restoredPrereqs,
        polygonPoints: restoredPolygonPoints,
      };
    });

    const parsed = PackedTilesDocSchema.safeParse({
      ...data,
      tiles: restoredTiles,
    });

    if (!parsed.success) {
      console.warn('PackedTilesDocSchema parse warning:', parsed.error);
      return {
        eventId: String(data.eventId || snapshot.id),
        tiles: restoredTiles,
        tileOrder: Array.isArray(data.tileOrder) ? data.tileOrder : Object.keys(restoredTiles),
        version: Number(data.version) || 2,
        updatedAt: Number(data.updatedAt) || Date.now(),
      } as PackedTilesDoc;
    }

    return parsed.data;
  },
};

export const teamDefinitionConverter = createZodConverter<TeamDefinition>(TeamDefinitionSchema);
export const teamProgressConverter = createZodConverter<TeamProgress>(TeamProgressSchema);
export const submissionConverter = createZodConverter<Submission>(SubmissionSchema);
export const leaderboardSummaryConverter = createZodConverter<LeaderboardSummary>(LeaderboardSummarySchema);

// Global Collection & Document Reference Helpers
export const appRegistryDocRef = () =>
  doc(db, 'config', 'app').withConverter(appRegistryConverter);

export const usersCollectionRef = () =>
  collection(db, 'users').withConverter(userProfileConverter);

export const userDocRef = (discordIdOrUid: string) =>
  doc(db, 'users', makeUserUid(discordIdOrUid)).withConverter(userProfileConverter);

// Multi-Event Registry & Scoped Reference Helpers
export const eventsCollectionRef = () =>
  collection(db, 'events').withConverter(eventMetaConverter);

export const eventMetaDocRef = (eventId: string = 'default') =>
  doc(db, 'events', eventId).withConverter(eventMetaConverter);

export const eventConfigDocRef = (eventId: string = 'default') =>
  doc(db, 'events', eventId, 'config', 'main').withConverter(eventConfigConverter);

export const boardTilesDocRef = (eventId: string = 'default') =>
  doc(db, 'events', eventId, 'board', 'tiles').withConverter(packedTilesDocConverter);

export const eventMembersCollectionRef = (eventId: string = 'default') =>
  collection(db, 'events', eventId, 'members').withConverter(eventMemberConverter);

export const eventMemberDocRef = (eventId: string = 'default', uidOrDiscordId: string) =>
  doc(db, 'events', eventId, 'members', makeUserUid(uidOrDiscordId)).withConverter(eventMemberConverter);

export const teamsCollectionRef = (eventId: string = 'default') =>
  collection(db, 'events', eventId, 'teams').withConverter(teamDefinitionConverter);

export const teamDocRef = (eventId: string = 'default', teamId: string) =>
  doc(db, 'events', eventId, 'teams', teamId).withConverter(teamDefinitionConverter);

export const teamProgressCollectionRef = (eventId: string = 'default') =>
  collection(db, 'events', eventId, 'progress').withConverter(teamProgressConverter);

export const teamProgressDocRef = (eventId: string = 'default', teamId: string) =>
  doc(db, 'events', eventId, 'progress', teamId).withConverter(teamProgressConverter);

export const submissionsCollectionRef = (eventId: string = 'default') =>
  collection(db, 'events', eventId, 'submissions').withConverter(submissionConverter);

export const submissionDocRef = (eventId: string = 'default', subId: string) =>
  doc(db, 'events', eventId, 'submissions', subId).withConverter(submissionConverter);

export const leaderboardSummaryDocRef = (eventId: string = 'default') =>
  doc(db, 'events', eventId, 'summary', 'leaderboard').withConverter(leaderboardSummaryConverter);
