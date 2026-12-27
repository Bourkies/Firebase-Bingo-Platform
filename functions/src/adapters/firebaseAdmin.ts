import * as admin from 'firebase-admin';
import {
  cleanStr,
  createAuthIdentityModule,
  makeTeamKey,
  type AuthIdentityModule,
  type IdentityBatchUpdate,
  type ServerAuthStore,
  type StoredMemberDoc,
  type StoredTeamDoc,
  type SyncableUserProfile,
} from '../core/authIdentity';
import { createProgressionSyncModule } from '../core/progressionSync';
import {
  DISCORD_SNOWFLAKE_REGEX,
  type DiscordGuildProfile,
  type RosterEntryLike,
} from '../shared/identity';
import { createFetchDiscordOAuthAdapter } from './discordOAuth';
import { createFirebaseAdminProgressionStore } from './progressionAdmin';

const FIRESTORE_BATCH_LIMIT = 450;
const GUILD_IDS_CACHE_TTL_MS = 3 * 60 * 1000;

interface GuildIdsCacheEntry {
  expiresAt: number;
  guildIds: string[];
}

const guildIdsCacheByDb = new WeakMap<admin.firestore.Firestore, GuildIdsCacheEntry>();

export function clearNonArchivedGuildIdsCache(db?: admin.firestore.Firestore): void {
  if (db) {
    guildIdsCacheByDb.delete(db);
  }
}

async function getAllBatched(
  db: admin.firestore.Firestore,
  refs: admin.firestore.DocumentReference[]
): Promise<admin.firestore.DocumentSnapshot[]> {
  if (refs.length === 0) return [];
  const snapshots: admin.firestore.DocumentSnapshot[] = [];
  for (let i = 0; i < refs.length; i += FIRESTORE_BATCH_LIMIT) {
    const slice = refs.slice(i, i + FIRESTORE_BATCH_LIMIT);
    const chunk = await db.getAll(...slice);
    snapshots.push(...chunk);
  }
  return snapshots;
}

async function commitInChunks(
  db: admin.firestore.Firestore,
  ops: Array<(batch: admin.firestore.WriteBatch) => void>
): Promise<void> {
  for (let i = 0; i < ops.length; i += FIRESTORE_BATCH_LIMIT) {
    const batch = db.batch();
    const slice = ops.slice(i, i + FIRESTORE_BATCH_LIMIT);
    for (const op of slice) {
      op(batch);
    }
    await batch.commit();
  }
}

function toStoredTeamDoc(
  eventId: string,
  teamId: string,
  data: Record<string, unknown>
): StoredTeamDoc {
  return {
    eventId,
    teamId,
    roster: Array.isArray(data.roster) ? (data.roster as RosterEntryLike[]) : [],
    captainId: cleanStr(data.captainId),
    captainName: cleanStr(data.captainName),
  };
}

function toSyncableUserProfile(uid: string, data: Record<string, unknown>): SyncableUserProfile {
  return {
    uid,
    discordId: typeof data.discordId === 'string' ? data.discordId : '',
    discordDisplayName: cleanStr(data.discordDisplayName),
    discordUsername: cleanStr(data.discordUsername),
    username: cleanStr(data.username),
    avatarUrl: cleanStr(data.avatarUrl),
    discordGuildProfiles:
      typeof data.discordGuildProfiles === 'object' &&
      data.discordGuildProfiles !== null &&
      !Array.isArray(data.discordGuildProfiles)
        ? (data.discordGuildProfiles as Record<string, DiscordGuildProfile>)
        : {},
    hasLoggedIn: Boolean(data.hasLoggedIn),
    isLegacyAccount: Boolean(data.isLegacyAccount),
  };
}

/**
 * Production Firebase Admin adapter for `ServerAuthStore` using batched `getAll` reads
 * and 450-op chunked batch commits.
 */
export function createFirebaseAdminAuthStore(
  db: admin.firestore.Firestore = admin.firestore(),
  auth: admin.auth.Auth = admin.auth()
): ServerAuthStore {
  return {
    async getUserProfile(uid) {
      const snap = await db.collection('users').doc(uid).get();
      return snap.exists ? snap.data() || {} : null;
    },

    async saveUserProfile(uid, profile) {
      await db.collection('users').doc(uid).set(profile);
    },

    async listNonArchivedEventGuildIds() {
      const cached = guildIdsCacheByDb.get(db);
      const now = Date.now();
      if (cached && now < cached.expiresAt) {
        return [...cached.guildIds];
      }

      const eventsSnap = await db
        .collection('events')
        .where('status', 'in', ['draft', 'active'])
        .get();

      if (eventsSnap.empty) {
        guildIdsCacheByDb.set(db, {
          expiresAt: now + GUILD_IDS_CACHE_TTL_MS,
          guildIds: [],
        });
        return [];
      }

      const configRefs = eventsSnap.docs.map((evDoc) =>
        db.collection('events').doc(evDoc.id).collection('config').doc('main')
      );
      const configSnaps = await getAllBatched(db, configRefs);

      const guildIds = new Set<string>();
      for (const cfgSnap of configSnaps) {
        if (!cfgSnap.exists) continue;
        const gid = cleanStr(cfgSnap.data()?.discordGuildId);
        if (gid && DISCORD_SNOWFLAKE_REGEX.test(gid)) {
          guildIds.add(gid);
        }
      }
      const list = Array.from(guildIds);
      guildIdsCacheByDb.set(db, {
        expiresAt: now + GUILD_IDS_CACHE_TTL_MS,
        guildIds: list,
      });
      return [...list];
    },

    async getEventMember(eventId, uid) {
      const snap = await db.collection('events').doc(eventId).collection('members').doc(uid).get();
      return snap.exists ? snap.data() || {} : null;
    },

    async getEventConfig(eventId) {
      const snap = await db
        .collection('events')
        .doc(eventId)
        .collection('config')
        .doc('main')
        .get();
      return snap.exists ? snap.data() || {} : null;
    },

    async saveEventMember(eventId, uid, data) {
      await db
        .collection('events')
        .doc(eventId)
        .collection('members')
        .doc(uid)
        .set(data, { merge: true });
    },

    async listMemberDocsByUid(uid): Promise<StoredMemberDoc[]> {
      const snap = await db.collectionGroup('members').where('uid', '==', uid).get();
      return snap.docs.map((docSnap) => {
        const data = docSnap.data() || {};
        const parentEventId = docSnap.ref.parent.parent?.id || '';
        return {
          eventId: cleanStr(data.eventId) || parentEventId,
          uid: docSnap.id,
          data,
        };
      });
    },

    async getEventMetasBatch(eventIds) {
      const result = new Map<string, { status: string } | null>();
      const uniqueIds = Array.from(new Set(eventIds.filter(Boolean)));
      if (uniqueIds.length === 0) return result;

      const refs = uniqueIds.map((eventId) => db.collection('events').doc(eventId));
      const snaps = await getAllBatched(db, refs);

      for (let i = 0; i < uniqueIds.length; i++) {
        const snap = snaps[i];
        result.set(
          uniqueIds[i],
          snap.exists ? { status: String(snap.data()?.status || 'draft') } : null
        );
      }
      return result;
    },

    async getEventConfigsAndTeamsBatch(eventIds, teamKeys) {
      const uniqueEventIds = Array.from(new Set(eventIds.filter(Boolean)));
      const configRefs = uniqueEventIds.map((eventId) =>
        db.collection('events').doc(eventId).collection('config').doc('main')
      );
      const teamRefs = teamKeys.map(({ eventId, teamId }) =>
        db.collection('events').doc(eventId).collection('teams').doc(teamId)
      );

      const allSnaps = await getAllBatched(db, [...configRefs, ...teamRefs]);

      const configs = new Map<string, Record<string, unknown> | null>();
      for (let i = 0; i < uniqueEventIds.length; i++) {
        const snap = allSnaps[i];
        configs.set(uniqueEventIds[i], snap.exists ? snap.data() || {} : null);
      }

      const teams = new Map<string, StoredTeamDoc | null>();
      const teamOffset = uniqueEventIds.length;
      for (let i = 0; i < teamKeys.length; i++) {
        const { eventId, teamId } = teamKeys[i];
        const snap = allSnaps[teamOffset + i];
        teams.set(
          makeTeamKey(eventId, teamId),
          snap.exists ? toStoredTeamDoc(eventId, teamId, snap.data() || {}) : null
        );
      }

      return { configs, teams };
    },

    async listEventMembers(eventId): Promise<StoredMemberDoc[]> {
      const snap = await db.collection('events').doc(eventId).collection('members').get();
      return snap.docs.map((docSnap) => ({
        eventId,
        uid: docSnap.id,
        data: docSnap.data() || {},
      }));
    },

    async getUsersBatch(uids) {
      const usersByUid = new Map<string, SyncableUserProfile>();
      const uniqueUids = Array.from(new Set(uids.filter(Boolean)));
      if (uniqueUids.length === 0) return usersByUid;

      const refs = uniqueUids.map((uid) => db.collection('users').doc(uid));
      const snaps = await getAllBatched(db, refs);

      for (const snap of snaps) {
        if (!snap.exists) continue;
        usersByUid.set(snap.id, toSyncableUserProfile(snap.id, snap.data() || {}));
      }
      return usersByUid;
    },

    async listEventTeams(eventId) {
      const teamsById = new Map<string, StoredTeamDoc>();
      const snap = await db.collection('events').doc(eventId).collection('teams').get();
      for (const docSnap of snap.docs) {
        teamsById.set(docSnap.id, toStoredTeamDoc(eventId, docSnap.id, docSnap.data() || {}));
      }
      return teamsById;
    },

    async commitIdentityUpdates(updates: IdentityBatchUpdate[]) {
      if (updates.length === 0) return;

      const ops: Array<(batch: admin.firestore.WriteBatch) => void> = updates.map((update) => {
        if (update.kind === 'member') {
          const memberRef = db
            .collection('events')
            .doc(update.eventId)
            .collection('members')
            .doc(update.uid);
          return (batch) =>
            batch.update(memberRef, {
              displayName: update.displayName,
              avatarUrl: update.avatarUrl,
              updatedAt: update.updatedAt,
            });
        }

        const teamRef = db
          .collection('events')
          .doc(update.eventId)
          .collection('teams')
          .doc(update.teamId);
        return (batch) =>
          batch.update(teamRef, {
            roster: update.roster,
            members: update.members,
            captainName: update.captainName,
            updatedAt: update.updatedAt,
          });
      });

      await commitInChunks(db, ops);
    },

    async createCustomToken(uid, claims) {
      return auth.createCustomToken(uid, claims);
    },
  };
}

/**
 * Convenience factory wiring production Discord HTTP + Firebase Admin adapters.
 */
export function createProductionAuthIdentity(): AuthIdentityModule {
  return createAuthIdentityModule({
    discord: createFetchDiscordOAuthAdapter(),
    store: createFirebaseAdminAuthStore(),
  });
}

export function createProductionProgressionSync(
  db: admin.firestore.Firestore = admin.firestore()
) {
  return createProgressionSyncModule(createFirebaseAdminProgressionStore(db));
}
