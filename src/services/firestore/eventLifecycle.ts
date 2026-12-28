import {
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  writeBatch,
  type WriteBatch,
} from 'firebase/firestore';
import { db } from '../firebase';
import {
  adjustmentsCollectionRef,
  appRegistryDocRef,
  boardActivityCollectionRef,
  boardsCollectionRef,
  boardTilesDocRef,
  eventConfigDocRef,
  eventMemberDocRef,
  eventMembersCollectionRef,
  eventMetaDocRef,
  eventPrivateConfigDocRef,
  eventsCollectionRef,
  standingsSummaryDocRef,
  submissionsCollectionRef,
  teamAccessCollectionRef,
  teamProgressCollectionRef,
  teamProgressDocRef,
  teamsCollectionRef,
  userDocRef,
} from '../converters';
import {
  createEventLifecycleService,
  type EventLifecycleStore,
} from '../../domain/eventLifecycle';
import {
  resolveGlobalDisplayName,
  type AppRegistryConfig,
  type EventConfig,
  type UserProfile,
} from '../../types';
import { getUserProfile } from './roster';
import { commitInChunks, log } from './shared';

async function getAppRegistry(): Promise<AppRegistryConfig | null> {
  const snap = await getDoc(appRegistryDocRef());
  return snap.exists() ? snap.data() : null;
}

async function getEventConfig(eventId: string = 'default'): Promise<EventConfig | null> {
  const snap = await getDoc(eventConfigDocRef(eventId));
  log.debug(`getEventConfig [${eventId}] exists:`, snap.exists());
  return snap.exists() ? snap.data() : null;
}

async function saveUserProfile(profile: UserProfile): Promise<void> {
  const ref = userDocRef(profile.uid || profile.discordId);
  const resolved = profile.isLegacyAccount
    ? profile.displayName
    : resolveGlobalDisplayName(profile);
  await setDoc(
    ref,
    {
      ...profile,
      displayName: resolved,
      updatedAt: Date.now(),
    },
    { merge: true }
  );
  log.info(`saveUserProfile [${profile.uid}] saved.`);
}

const firestoreEventLifecycleStore: EventLifecycleStore = {
  getAppRegistry,

  async saveAppRegistry(registry) {
    await setDoc(appRegistryDocRef(), registry, { merge: true });
    log.info('Updated global app registry config/app');
  },

  async listEvents() {
    const snap = await getDocs(eventsCollectionRef());
    return snap.docs.map((d) => d.data());
  },

  async getEventMeta(eventId) {
    const snap = await getDoc(eventMetaDocRef(eventId));
    return snap.exists() ? snap.data() : null;
  },

  async createEventMeta(meta) {
    await setDoc(eventMetaDocRef(meta.id), meta);
  },

  async updateEventMeta(eventId, patch) {
    await updateDoc(eventMetaDocRef(eventId), patch);
    if ('status' in patch || 'isHiddenFromHome' in patch) {
      log.info(
        `Updated event [${eventId}] lifecycle: status=${String(patch.status ?? 'unchanged')}, hidden=${String(patch.isHiddenFromHome ?? 'unchanged')}`
      );
    }
  },

  async deleteEventMeta(eventId) {
    await deleteDoc(eventMetaDocRef(eventId));
  },

  getEventConfig,

  async updateEventConfig(eventId, patch) {
    await updateDoc(eventConfigDocRef(eventId), patch);
  },

  async getEventPrivateConfig(eventId) {
    try {
      const snap = await getDoc(eventPrivateConfigDocRef(eventId));
      return snap.exists() ? snap.data() : null;
    } catch (err) {
      log.debug(`Private config unavailable for [${eventId}]:`, err);
      return null;
    }
  },

  async saveEventPrivateConfig(eventId, privateConfig) {
    await setDoc(eventPrivateConfigDocRef(eventId), privateConfig, { merge: true });
  },

  async updateEventPrivateRecap(eventId, recapUrl, now) {
    const ref = eventPrivateConfigDocRef(eventId);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, { recapUrl, updatedAt: now });
    } else {
      // Raw doc ref ensures only the 2 keys allowed on archived config/private create are sent.
      await setDoc(doc(db, 'events', eventId, 'config', 'private'), { recapUrl, updatedAt: now });
    }
  },

  async commitInitialEventBundle({
    eventId,
    config,
    privateConfig,
    boardTiles,
    initialAdminMembers,
  }) {
    const batch = writeBatch(db);
    batch.set(eventConfigDocRef(eventId), config);
    batch.set(eventPrivateConfigDocRef(eventId), privateConfig);
    batch.set(boardTilesDocRef(eventId), boardTiles);
    for (const member of initialAdminMembers) {
      batch.set(eventMemberDocRef(eventId, member.uid), member);
    }
    await batch.commit();
  },

  async purgeDraftSubdocuments(eventId) {
    const [
      membersSnap,
      teamsSnap,
      progressSnap,
      submissionsSnap,
      boardsSnap,
      teamAccessSnap,
      adjustmentsSnap,
      boardActivitySnap,
    ] = await Promise.all([
      getDocs(eventMembersCollectionRef(eventId)),
      getDocs(teamsCollectionRef(eventId)),
      getDocs(teamProgressCollectionRef(eventId)),
      getDocs(submissionsCollectionRef(eventId)),
      getDocs(boardsCollectionRef(eventId)),
      getDocs(teamAccessCollectionRef(eventId)),
      getDocs(adjustmentsCollectionRef(eventId)),
      getDocs(boardActivityCollectionRef(eventId)),
    ]);

    const ops: Array<(batch: WriteBatch) => void> = [];
    for (const mDoc of membersSnap.docs) {
      ops.push((batch) => batch.delete(mDoc.ref));
    }
    const progressIds = new Set<string>(progressSnap.docs.map((d) => d.id));
    for (const tDoc of teamsSnap.docs) {
      ops.push((batch) => batch.delete(tDoc.ref));
      progressIds.add(tDoc.id);
    }
    for (const progressId of progressIds) {
      ops.push((batch) => batch.delete(teamProgressDocRef(eventId, progressId)));
    }
    for (const sDoc of submissionsSnap.docs) {
      ops.push((batch) => batch.delete(sDoc.ref));
    }
    for (const bDoc of boardsSnap.docs) {
      ops.push((batch) => batch.delete(bDoc.ref));
    }
    for (const taDoc of teamAccessSnap.docs) {
      ops.push((batch) => batch.delete(taDoc.ref));
    }
    for (const adjDoc of adjustmentsSnap.docs) {
      ops.push((batch) => batch.delete(adjDoc.ref));
    }
    for (const baDoc of boardActivitySnap.docs) {
      ops.push((batch) => batch.delete(baDoc.ref));
    }

    ops.push((batch) => batch.delete(standingsSummaryDocRef(eventId)));
    ops.push((batch) => batch.delete(eventConfigDocRef(eventId)));
    ops.push((batch) => batch.delete(eventPrivateConfigDocRef(eventId)));
    ops.push((batch) => batch.delete(boardTilesDocRef(eventId)));
    await commitInChunks(ops);
  },

  getUserProfile,
  saveUserProfile,

  async updateUserSiteAdmin(uid, isSiteAdmin, now) {
    await updateDoc(userDocRef(uid), { isSiteAdmin, updatedAt: now });
  },

  async getEventMember(eventId, uid) {
    const snap = await getDoc(eventMemberDocRef(eventId, uid));
    return snap.exists() ? snap.data() : null;
  },

  async saveEventMember(eventId, member) {
    await setDoc(
      eventMemberDocRef(eventId, member.uid),
      {
        ...member,
        updatedAt: Date.now(),
      },
      { merge: true }
    );
  },

  async updateEventMemberRoleField(eventId, uid, role, now) {
    await updateDoc(eventMemberDocRef(eventId, uid), { role, updatedAt: now });
  },

  async deleteEventMember(eventId, uid) {
    await deleteDoc(eventMemberDocRef(eventId, uid));
  },
};

const eventLifecycleService = createEventLifecycleService(firestoreEventLifecycleStore);

export const createEvent = eventLifecycleService.createEvent;
export const deleteDraftEvent = eventLifecycleService.deleteDraftEvent;
export const updateEventLifecycle = eventLifecycleService.updateEventLifecycle;
export const updateArchivedEventRecap = eventLifecycleService.updateArchivedEventRecap;
export const assignEventStaff = eventLifecycleService.assignEventStaff;
export const removeEventStaff = eventLifecycleService.removeEventStaff;
export const setUserSiteAdmin = eventLifecycleService.setUserSiteAdmin;
export const preRegisterUser = eventLifecycleService.preRegisterUser;
export const updateSiteSettings = eventLifecycleService.updateSiteSettings;
