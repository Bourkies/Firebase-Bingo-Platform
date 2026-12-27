"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.clearNonArchivedGuildIdsCache = clearNonArchivedGuildIdsCache;
exports.createFirebaseAdminAuthStore = createFirebaseAdminAuthStore;
exports.createProductionAuthIdentity = createProductionAuthIdentity;
exports.createProductionProgressionSync = createProductionProgressionSync;
const admin = __importStar(require("firebase-admin"));
const authIdentity_1 = require("../core/authIdentity");
const progressionSync_1 = require("../core/progressionSync");
const identity_1 = require("../shared/identity");
const discordOAuth_1 = require("./discordOAuth");
const progressionAdmin_1 = require("./progressionAdmin");
const FIRESTORE_BATCH_LIMIT = 450;
const GUILD_IDS_CACHE_TTL_MS = 3 * 60 * 1000;
const guildIdsCacheByDb = new WeakMap();
function clearNonArchivedGuildIdsCache(db) {
    if (db) {
        guildIdsCacheByDb.delete(db);
    }
}
async function getAllBatched(db, refs) {
    if (refs.length === 0)
        return [];
    const snapshots = [];
    for (let i = 0; i < refs.length; i += FIRESTORE_BATCH_LIMIT) {
        const slice = refs.slice(i, i + FIRESTORE_BATCH_LIMIT);
        const chunk = await db.getAll(...slice);
        snapshots.push(...chunk);
    }
    return snapshots;
}
async function commitInChunks(db, ops) {
    for (let i = 0; i < ops.length; i += FIRESTORE_BATCH_LIMIT) {
        const batch = db.batch();
        const slice = ops.slice(i, i + FIRESTORE_BATCH_LIMIT);
        for (const op of slice) {
            op(batch);
        }
        await batch.commit();
    }
}
function toStoredTeamDoc(eventId, teamId, data) {
    return {
        eventId,
        teamId,
        roster: Array.isArray(data.roster) ? data.roster : [],
        captainId: (0, authIdentity_1.cleanStr)(data.captainId),
        captainName: (0, authIdentity_1.cleanStr)(data.captainName),
    };
}
function toSyncableUserProfile(uid, data) {
    return {
        uid,
        discordId: typeof data.discordId === 'string' ? data.discordId : '',
        discordDisplayName: (0, authIdentity_1.cleanStr)(data.discordDisplayName),
        discordUsername: (0, authIdentity_1.cleanStr)(data.discordUsername),
        username: (0, authIdentity_1.cleanStr)(data.username),
        avatarUrl: (0, authIdentity_1.cleanStr)(data.avatarUrl),
        discordGuildProfiles: typeof data.discordGuildProfiles === 'object' &&
            data.discordGuildProfiles !== null &&
            !Array.isArray(data.discordGuildProfiles)
            ? data.discordGuildProfiles
            : {},
        hasLoggedIn: Boolean(data.hasLoggedIn),
        isLegacyAccount: Boolean(data.isLegacyAccount),
    };
}
/**
 * Production Firebase Admin adapter for `ServerAuthStore` using batched `getAll` reads
 * and 450-op chunked batch commits.
 */
function createFirebaseAdminAuthStore(db = admin.firestore(), auth = admin.auth()) {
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
            const configRefs = eventsSnap.docs.map((evDoc) => db.collection('events').doc(evDoc.id).collection('config').doc('main'));
            const configSnaps = await getAllBatched(db, configRefs);
            const guildIds = new Set();
            for (const cfgSnap of configSnaps) {
                if (!cfgSnap.exists)
                    continue;
                const gid = (0, authIdentity_1.cleanStr)(cfgSnap.data()?.discordGuildId);
                if (gid && identity_1.DISCORD_SNOWFLAKE_REGEX.test(gid)) {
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
        async listMemberDocsByUid(uid) {
            const snap = await db.collectionGroup('members').where('uid', '==', uid).get();
            return snap.docs.map((docSnap) => {
                const data = docSnap.data() || {};
                const parentEventId = docSnap.ref.parent.parent?.id || '';
                return {
                    eventId: (0, authIdentity_1.cleanStr)(data.eventId) || parentEventId,
                    uid: docSnap.id,
                    data,
                };
            });
        },
        async getEventMetasBatch(eventIds) {
            const result = new Map();
            const uniqueIds = Array.from(new Set(eventIds.filter(Boolean)));
            if (uniqueIds.length === 0)
                return result;
            const refs = uniqueIds.map((eventId) => db.collection('events').doc(eventId));
            const snaps = await getAllBatched(db, refs);
            for (let i = 0; i < uniqueIds.length; i++) {
                const snap = snaps[i];
                result.set(uniqueIds[i], snap.exists ? { status: String(snap.data()?.status || 'draft') } : null);
            }
            return result;
        },
        async getEventConfigsAndTeamsBatch(eventIds, teamKeys) {
            const uniqueEventIds = Array.from(new Set(eventIds.filter(Boolean)));
            const configRefs = uniqueEventIds.map((eventId) => db.collection('events').doc(eventId).collection('config').doc('main'));
            const teamRefs = teamKeys.map(({ eventId, teamId }) => db.collection('events').doc(eventId).collection('teams').doc(teamId));
            const allSnaps = await getAllBatched(db, [...configRefs, ...teamRefs]);
            const configs = new Map();
            for (let i = 0; i < uniqueEventIds.length; i++) {
                const snap = allSnaps[i];
                configs.set(uniqueEventIds[i], snap.exists ? snap.data() || {} : null);
            }
            const teams = new Map();
            const teamOffset = uniqueEventIds.length;
            for (let i = 0; i < teamKeys.length; i++) {
                const { eventId, teamId } = teamKeys[i];
                const snap = allSnaps[teamOffset + i];
                teams.set((0, authIdentity_1.makeTeamKey)(eventId, teamId), snap.exists ? toStoredTeamDoc(eventId, teamId, snap.data() || {}) : null);
            }
            return { configs, teams };
        },
        async listEventMembers(eventId) {
            const snap = await db.collection('events').doc(eventId).collection('members').get();
            return snap.docs.map((docSnap) => ({
                eventId,
                uid: docSnap.id,
                data: docSnap.data() || {},
            }));
        },
        async getUsersBatch(uids) {
            const usersByUid = new Map();
            const uniqueUids = Array.from(new Set(uids.filter(Boolean)));
            if (uniqueUids.length === 0)
                return usersByUid;
            const refs = uniqueUids.map((uid) => db.collection('users').doc(uid));
            const snaps = await getAllBatched(db, refs);
            for (const snap of snaps) {
                if (!snap.exists)
                    continue;
                usersByUid.set(snap.id, toSyncableUserProfile(snap.id, snap.data() || {}));
            }
            return usersByUid;
        },
        async listEventTeams(eventId) {
            const teamsById = new Map();
            const snap = await db.collection('events').doc(eventId).collection('teams').get();
            for (const docSnap of snap.docs) {
                teamsById.set(docSnap.id, toStoredTeamDoc(eventId, docSnap.id, docSnap.data() || {}));
            }
            return teamsById;
        },
        async commitIdentityUpdates(updates) {
            if (updates.length === 0)
                return;
            const ops = updates.map((update) => {
                if (update.kind === 'member') {
                    const memberRef = db
                        .collection('events')
                        .doc(update.eventId)
                        .collection('members')
                        .doc(update.uid);
                    return (batch) => batch.update(memberRef, {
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
                return (batch) => batch.update(teamRef, {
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
function createProductionAuthIdentity() {
    return (0, authIdentity_1.createAuthIdentityModule)({
        discord: (0, discordOAuth_1.createFetchDiscordOAuthAdapter)(),
        store: createFirebaseAdminAuthStore(),
    });
}
function createProductionProgressionSync(db = admin.firestore()) {
    return (0, progressionSync_1.createProgressionSyncModule)((0, progressionAdmin_1.createFirebaseAdminProgressionStore)(db));
}
//# sourceMappingURL=firebaseAdmin.js.map