import {
  collection,
  collectionGroup,
  doc,
  type DocumentData,
  type FirestoreDataConverter,
  type PartialWithFieldValue,
  type QueryDocumentSnapshot,
  type SetOptions,
  type SnapshotOptions,
  type WithFieldValue,
} from 'firebase/firestore';
import type { ZodIssue, ZodType, ZodTypeDef } from 'zod';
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
  EventPrivateConfigSchema,
  type EventPrivateConfig,
  PackedTilesDocSchema,
  type PackedTilesDoc,
  BoardDocSchema,
  type BoardDoc,
  TeamAccessDocSchema,
  type TeamAccessDoc,
  ScoreAdjustmentSchema,
  type ScoreAdjustment,
  StandingsSummaryDocSchema,
  type StandingsSummaryDoc,
  BoardActivityDocSchema,
  type BoardActivityDoc,
  TeamDefinitionSchema,
  type TeamDefinition,
  TeamProgressSchema,
  type TeamProgress,
  SubmissionSchema,
  type Submission,
  type TileDefinition,
} from '../types';

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

/**
 * Recursively strips `undefined` object keys from plain objects and arrays before Firestore writes,
 * leaving `null`, primitives, `Date`, and Firestore `Timestamp`/`FieldValue` instances untouched.
 */
export function stripUndefinedDeep<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefinedDeep(item)) as unknown as T;
  }
  if (isPlainObject(value)) {
    const out: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value)) {
      if (val !== undefined) {
        out[key] = stripUndefinedDeep(val);
      }
    }
    return out as T;
  }
  return value;
}

export class FirestoreSchemaError extends Error {
  readonly direction: 'read' | 'write';
  readonly target: string;
  readonly issues: ZodIssue[];

  constructor(direction: 'read' | 'write', target: string, issues: ZodIssue[]) {
    const summary = issues
      .map((issue) => `${issue.path.join('.') || '<root>'}: ${issue.message}`)
      .join('; ');
    super(`Firestore ${direction} schema validation failed for [${target}]: ${summary}`);
    this.name = 'FirestoreSchemaError';
    this.direction = direction;
    this.target = target;
    this.issues = issues;
  }
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const restorePrerequisites = (raw: unknown): string[][] => {
  if (!Array.isArray(raw)) return [];
  return raw.map((item) => {
    if (isRecord(item) && Array.isArray(item.reqs)) {
      return item.reqs.map(String);
    }
    if (Array.isArray(item)) {
      return item.map(String);
    }
    return [String(item)];
  });
};

const restorePolygonPoints = (raw: unknown): Array<{ x: number; y: number }> => {
  if (!Array.isArray(raw)) return [];
  return raw.map((pt) => {
    if (isRecord(pt) && typeof pt.x === 'number' && typeof pt.y === 'number') {
      return { x: pt.x, y: pt.y };
    }
    if (Array.isArray(pt)) {
      return { x: Number(pt[0] ?? 0), y: Number(pt[1] ?? 0) };
    }
    return { x: 0, y: 0 };
  });
};

function serializeTilesForFirestore(
  tiles: Record<string, TileDefinition>
): Record<string, Record<string, unknown>> {
  const firestoreTiles: Record<string, Record<string, unknown>> = {};
  for (const [id, tile] of Object.entries(tiles)) {
    firestoreTiles[id] = {
      ...tile,
      prerequisites: tile.prerequisites.map((group) => ({ reqs: group.map(String) })),
      polygonPoints: tile.polygonPoints.map((pt) => ({ x: pt.x, y: pt.y })),
    };
  }
  return firestoreTiles;
}

function restoreTilesFromFirestore(rawTiles: unknown): Record<string, Record<string, unknown>> {
  const tilesRecord = isRecord(rawTiles) ? rawTiles : {};
  const restoredTiles: Record<string, Record<string, unknown>> = {};

  for (const [id, tileValue] of Object.entries(tilesRecord)) {
    if (!isRecord(tileValue)) {
      restoredTiles[id] = {};
      continue;
    }
    restoredTiles[id] = {
      ...tileValue,
      prerequisites: restorePrerequisites(tileValue.prerequisites),
      polygonPoints: restorePolygonPoints(tileValue.polygonPoints),
    };
  }

  return restoredTiles;
}

/**
 * Generic helper to build a strict FirestoreDataConverter backed by a Zod schema.
 * Throws FirestoreSchemaError on invalid reads or writes rather than silently casting.
 */
export function createZodConverter<T extends DocumentData>(
  schema: ZodType<T, ZodTypeDef, unknown>,
  label: string = 'Document'
): FirestoreDataConverter<T> {
  return {
    toFirestore(
      modelObject: WithFieldValue<T> | PartialWithFieldValue<T>,
      _options?: SetOptions
    ): DocumentData {
      const result = schema.safeParse(modelObject);
      if (!result.success) {
        throw new FirestoreSchemaError('write', label, result.error.issues);
      }
      return stripUndefinedDeep(result.data) as DocumentData;
    },
    fromFirestore(snapshot: QueryDocumentSnapshot, options?: SnapshotOptions): T {
      const data = snapshot.data(options);
      const result = schema.safeParse({
        ...data,
        id: data.id || snapshot.id,
        uid: data.uid || snapshot.id,
      });

      if (!result.success) {
        throw new FirestoreSchemaError('read', snapshot.ref.path, result.error.issues);
      }
      return result.data;
    },
  };
}

const userProfileConverter = createZodConverter<UserProfile>(UserProfileSchema, 'UserProfile');
const eventMemberConverter = createZodConverter<EventMember>(EventMemberSchema, 'EventMember');
const eventMetaConverter = createZodConverter<EventMeta>(EventMetaSchema, 'EventMeta');
const appRegistryConverter = createZodConverter<AppRegistryConfig>(
  AppRegistryConfigSchema,
  'AppRegistryConfig'
);
const eventConfigConverter = createZodConverter<EventConfig>(EventConfigSchema, 'EventConfig');
const eventPrivateConfigConverter = createZodConverter<EventPrivateConfig>(
  EventPrivateConfigSchema,
  'EventPrivateConfig'
);

/**
 * Custom converter for PackedTilesDoc to handle Firestore's restriction against nested arrays.
 * Converts `prerequisites: string[][]` <-> `Array<{ reqs: string[] }>`.
 * Preserves `polygonPoints` as `Array<{ x: number; y: number }>` matching TilePointSchema.
 */
export const packedTilesDocConverter: FirestoreDataConverter<PackedTilesDoc> = {
  toFirestore(
    modelObject: WithFieldValue<PackedTilesDoc> | PartialWithFieldValue<PackedTilesDoc>,
    _options?: SetOptions
  ): DocumentData {
    const parsed = PackedTilesDocSchema.safeParse(modelObject);
    if (!parsed.success) {
      throw new FirestoreSchemaError('write', 'PackedTilesDoc', parsed.error.issues);
    }

    const valid = parsed.data;
    return stripUndefinedDeep({
      eventId: valid.eventId,
      tiles: serializeTilesForFirestore(valid.tiles),
      tileOrder: valid.tileOrder,
      version: valid.version,
      updatedAt: valid.updatedAt,
    });
  },
  fromFirestore(snapshot: QueryDocumentSnapshot, options?: SnapshotOptions): PackedTilesDoc {
    const data = snapshot.data(options);
    const parsed = PackedTilesDocSchema.safeParse({
      ...data,
      tiles: restoreTilesFromFirestore(data.tiles),
    });

    if (!parsed.success) {
      throw new FirestoreSchemaError('read', snapshot.ref.path, parsed.error.issues);
    }

    return parsed.data;
  },
};

/**
 * Custom converter for per-board `BoardDoc` (`events/{eventId}/boards/{boardId}`).
 */
export const boardDocConverter: FirestoreDataConverter<BoardDoc> = {
  toFirestore(
    modelObject: WithFieldValue<BoardDoc> | PartialWithFieldValue<BoardDoc>,
    _options?: SetOptions
  ): DocumentData {
    const parsed = BoardDocSchema.safeParse(modelObject);
    if (!parsed.success) {
      throw new FirestoreSchemaError('write', 'BoardDoc', parsed.error.issues);
    }

    const valid = parsed.data;
    return stripUndefinedDeep({
      id: valid.id,
      eventId: valid.eventId,
      order: valid.order,
      title: valid.title,
      boardImageUrl: valid.boardImageUrl,
      boardImageLowResUrl: valid.boardImageLowResUrl ?? null,
      canvasBackgroundColor: valid.canvasBackgroundColor ?? null,
      virtualWidth: valid.virtualWidth,
      virtualHeight: valid.virtualHeight,
      tiles: serializeTilesForFirestore(valid.tiles),
      tileOrder: valid.tileOrder,
      version: valid.version,
      updatedAt: valid.updatedAt,
    });
  },
  fromFirestore(snapshot: QueryDocumentSnapshot, options?: SnapshotOptions): BoardDoc {
    const data = snapshot.data(options);
    const parsed = BoardDocSchema.safeParse({
      ...data,
      id: data.id || snapshot.id,
      tiles: restoreTilesFromFirestore(data.tiles),
    });

    if (!parsed.success) {
      throw new FirestoreSchemaError('read', snapshot.ref.path, parsed.error.issues);
    }

    return parsed.data;
  },
};

const teamAccessConverter = createZodConverter<TeamAccessDoc>(
  TeamAccessDocSchema,
  'TeamAccessDoc'
);
const scoreAdjustmentConverter = createZodConverter<ScoreAdjustment>(
  ScoreAdjustmentSchema,
  'ScoreAdjustment'
);
const standingsSummaryConverter = createZodConverter<StandingsSummaryDoc>(
  StandingsSummaryDocSchema,
  'StandingsSummaryDoc'
);
const boardActivityConverter = createZodConverter<BoardActivityDoc>(
  BoardActivityDocSchema,
  'BoardActivityDoc'
);
const teamDefinitionConverter = createZodConverter<TeamDefinition>(
  TeamDefinitionSchema,
  'TeamDefinition'
);
const teamProgressConverter = createZodConverter<TeamProgress>(TeamProgressSchema, 'TeamProgress');
const submissionConverter = createZodConverter<Submission>(SubmissionSchema, 'Submission');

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

export const eventPrivateConfigDocRef = (eventId: string = 'default') =>
  doc(db, 'events', eventId, 'config', 'private').withConverter(eventPrivateConfigConverter);

export const membersCollectionGroupRef = () =>
  collectionGroup(db, 'members').withConverter(eventMemberConverter);

export const boardTilesDocRef = (eventId: string = 'default') =>
  doc(db, 'events', eventId, 'board', 'tiles').withConverter(packedTilesDocConverter);

export const boardsCollectionRef = (eventId: string = 'default') =>
  collection(db, 'events', eventId, 'boards').withConverter(boardDocConverter);

export const boardDocRef = (eventId: string = 'default', boardId: string) =>
  doc(db, 'events', eventId, 'boards', boardId).withConverter(boardDocConverter);

export const teamAccessCollectionRef = (eventId: string = 'default') =>
  collection(db, 'events', eventId, 'teamAccess').withConverter(teamAccessConverter);

export const teamAccessDocRef = (eventId: string = 'default', teamId: string) =>
  doc(db, 'events', eventId, 'teamAccess', teamId).withConverter(teamAccessConverter);

export const adjustmentsCollectionRef = (eventId: string = 'default') =>
  collection(db, 'events', eventId, 'adjustments').withConverter(scoreAdjustmentConverter);

export const adjustmentDocRef = (eventId: string = 'default', adjId: string) =>
  doc(db, 'events', eventId, 'adjustments', adjId).withConverter(scoreAdjustmentConverter);

export const standingsSummaryDocRef = (eventId: string = 'default') =>
  doc(db, 'events', eventId, 'standings', 'summary').withConverter(standingsSummaryConverter);

export const boardActivityCollectionRef = (eventId: string = 'default') =>
  collection(db, 'events', eventId, 'boardActivity').withConverter(boardActivityConverter);

export const boardActivityDocRef = (eventId: string = 'default', boardId: string) =>
  doc(db, 'events', eventId, 'boardActivity', boardId).withConverter(boardActivityConverter);

export const eventMembersCollectionRef = (eventId: string = 'default') =>
  collection(db, 'events', eventId, 'members').withConverter(eventMemberConverter);

export const eventMemberDocRef = (eventId: string = 'default', uidOrDiscordId: string) =>
  doc(db, 'events', eventId, 'members', makeUserUid(uidOrDiscordId)).withConverter(
    eventMemberConverter
  );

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
