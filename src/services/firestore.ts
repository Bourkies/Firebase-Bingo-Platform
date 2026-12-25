import {
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  runTransaction,
  writeBatch,
  onSnapshot,
  query,
  where,
  orderBy,
  limit,
  type Unsubscribe,
  type WriteBatch,
} from 'firebase/firestore';
import { db } from './firebase';
import {
  appRegistryDocRef,
  eventsCollectionRef,
  eventMetaDocRef,
  userDocRef,
  usersCollectionRef,
  eventConfigDocRef,
  eventPrivateConfigDocRef,
  boardTilesDocRef,
  eventMembersCollectionRef,
  eventMemberDocRef,
  membersCollectionGroupRef,
  teamsCollectionRef,
  teamDocRef,
  teamProgressCollectionRef,
  teamProgressDocRef,
  submissionsCollectionRef,
  submissionDocRef,
} from './converters';
import {
  isEventBoardProtected,
  resolveEventPreviewImage,
  slugifyEventId,
} from '../domain/eventDirectory';
import { buildTeamProgress } from '../domain/scoring';
import {
  prepareTeamSubmission,
  prepareModerationAction,
  getSubmissionRevision,
  getSubmissionLastActorName,
  SubmissionConflictError,
  type CompletionTimePolicy,
} from '../domain/submission';
import type {
  BoardPersistenceAdapter,
  ImportLegacySubmissionsParams,
  LegacySubmissionsImportSummary,
  SaveBoardParams,
} from '../domain/boardEditor';
import {
  buildNewTeam,
  buildPreJoinUserStub,
  createRosterService,
  planMemberIdentityUpdate,
  planRemoveMemberFromTeam,
  planTeamAssignment,
  planTeamBrandingUpdate,
  resolveMemberSnapshot,
  type RosterStoreAdapter,
} from '../domain/roster';
import { validateTeamColorPair } from '../domain/teamColors';
import {
  makeUserUid,
  extractDiscordId,
  resolveGlobalDisplayName,
  type UserProfile,
  type EventMember,
  type EventMeta,
  type EventStatus,
  type AppRegistryConfig,
  type EventConfig,
  type EventPrivateConfig,
  type PackedTilesDoc,
  type TeamDefinition,
  type TeamProgress,
  type EvidenceItem,
  type Submission,
  type SubmissionStatus,
  type SubmissionReviewer,
} from '../types';
import { createLogger } from '../utils/logger';
import { useConnectionStore } from '../stores/connectionStore';

const log = createLogger('Firestore');

// ============================================================================
// App Registry & Multi-Event Management
// ============================================================================

async function getAppRegistry(): Promise<AppRegistryConfig | null> {
  const snap = await getDoc(appRegistryDocRef());
  return snap.exists() ? snap.data() : null;
}

export function subscribeAppRegistry(
  onUpdate: (registry: AppRegistryConfig | null) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  return onSnapshot(
    appRegistryDocRef(),
    (snap) => {
      useConnectionStore.getState().recordSync();
      onUpdate(snap.exists() ? snap.data() : null);
    },
    (err) => {
      log.error('Error listening to app registry:', err);
      onError?.(err);
    }
  );
}

export async function updateAppRegistry(params: {
  activeEventId?: string;
  siteTitle?: string;
}): Promise<void> {
  const existing = await getAppRegistry();
  await setDoc(
    appRegistryDocRef(),
    {
      activeEventId: params.activeEventId ?? existing?.activeEventId ?? 'default',
      siteTitle: params.siteTitle?.trim() || existing?.siteTitle || 'OSRS Clan Bingo',
      updatedAt: Date.now(),
    },
    { merge: true }
  );
  log.info('Updated global app registry config/app');
}

export async function setActiveEventId(eventId: string, siteTitle?: string): Promise<void> {
  await updateAppRegistry({ activeEventId: eventId, siteTitle });
}

export function subscribeEvents(
  onUpdate: (events: EventMeta[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  return onSnapshot(
    eventsCollectionRef(),
    (snap) => {
      useConnectionStore.getState().recordSync();
      const list = snap.docs
        .map((d) => d.data())
        .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
      onUpdate(list);
    },
    (err) => {
      log.error('Error listening to events list:', err);
      onError?.(err);
    }
  );
}

export async function saveEventMeta(meta: EventMeta): Promise<void> {
  await setDoc(
    eventMetaDocRef(meta.id),
    {
      ...meta,
      updatedAt: Date.now(),
    },
    { merge: true }
  );
}

export interface InitialEventAdminInput {
  uid: string;
  discordId: string;
  displayName: string;
  avatarUrl?: string | null;
}

export async function createEvent(params: {
  id: string;
  title: string;
  organizationName?: string;
  description?: string | null;
  status?: EventStatus;
  isLegacyImport?: boolean;
  initialAdmins?: InitialEventAdminInput[];
  setAsActive?: boolean;
}): Promise<EventMeta> {
  const now = Date.now();
  const cleanId = slugifyEventId(params.id);
  if (!cleanId) throw new Error('Event ID is required (letters, numbers, dashes, underscores).');

  const existingMeta = await getDoc(eventMetaDocRef(cleanId));
  if (existingMeta.exists()) {
    throw new Error(`An event with ID "${cleanId}" already exists.`);
  }

  const status: EventStatus = params.status || 'draft';
  const setupModeEnabled = status === 'draft';
  const cleanDescription = params.description?.trim() || null;

  const meta: EventMeta = {
    id: cleanId,
    title: params.title.trim() || 'New Bingo Event',
    organizationName: params.organizationName?.trim() || 'Community Platform',
    description: cleanDescription,
    coverImageUrl: null,
    previewImageUrl: null,
    status,
    setupModeEnabled,
    censorTilesBeforeEvent: false,
    enableOverviewPage: true,
    isHiddenFromHome: false,
    isLegacyImport: Boolean(params.isLegacyImport),
    startTime: null,
    endTime: null,
    createdAt: now,
    updatedAt: now,
  };

  const initialConfig: EventConfig = {
    id: cleanId,
    pageTitle: meta.title,
    boardTitle: `${meta.title} Board`,
    organizationName: meta.organizationName,
    description: cleanDescription,
    coverImageUrl: null,
    censoredBoardImageUrl: null,
    boardImageUrl: null,
    virtualWidth: 3000,
    virtualHeight: 2000,
    boardVisibility: 'public',
    setupModeEnabled,
    censorTilesBeforeEvent: false,
    scoreOnVerifiedOnly: true,
    unlockOnVerifiedOnly: false,
    enableOverviewPage: true,
    adminPrivateViewPolicy: 'allow_toggle',
    discordGuildId: null,
    displayNamePreference: 'discord',
    wikiApiUrl: 'https://oldschool.runescape.wiki/api.php',
    startTime: null,
    endTime: null,
    showTileNames: true,
    showScoreboard: true,
    maxPageWidth: 1600,
    welcomeMessage: null,
    evidenceFieldLabel: 'Evidence links:',
    loadFirstTeamByDefault: false,
    color: '#a0a0a0',
    statusStyles: null,
    themeOverrides: null,
    createdAt: now,
    updatedAt: now,
  };

  // Write EventMeta first so Firestore rules see the event status for subsequent subdoc creates
  await setDoc(eventMetaDocRef(cleanId), meta);

  const batch = writeBatch(db);
  batch.set(eventConfigDocRef(cleanId), initialConfig);
  batch.set(eventPrivateConfigDocRef(cleanId), {
    boardImageUrl: null,
    updatedAt: now,
  });
  batch.set(boardTilesDocRef(cleanId), {
    eventId: cleanId,
    tiles: {},
    tileOrder: [],
    version: 2,
    updatedAt: now,
  });

  if (params.initialAdmins && params.initialAdmins.length > 0) {
    const seen = new Set<string>();
    for (const admin of params.initialAdmins) {
      if (seen.has(admin.uid)) continue;
      seen.add(admin.uid);
      batch.set(eventMemberDocRef(cleanId, admin.uid), {
        uid: admin.uid,
        discordId: admin.discordId,
        eventId: cleanId,
        role: 'event_admin',
        teamId: null,
        isCaptain: false,
        adminName: null,
        forceAdminName: false,
        displayName: admin.displayName,
        avatarUrl: admin.avatarUrl ?? null,
        updatedAt: now,
      });
    }
  }

  await batch.commit();

  if (params.setAsActive) {
    await setActiveEventId(cleanId);
  }

  log.info(`Created event [${cleanId}] (${meta.title})`);
  return meta;
}

export async function deleteDraftEvent(eventId: string): Promise<void> {
  const metaSnap = await getDoc(eventMetaDocRef(eventId));
  if (!metaSnap.exists()) {
    throw new Error(`Event "${eventId}" does not exist.`);
  }
  const meta = metaSnap.data();
  if (meta.status !== 'draft') {
    throw new Error('Only draft events can be permanently deleted. Archive active events instead.');
  }

  const [membersSnap, teamsSnap] = await Promise.all([
    getDocs(eventMembersCollectionRef(eventId)),
    getDocs(teamsCollectionRef(eventId)),
  ]);

  const ops: Array<(batch: WriteBatch) => void> = [];
  for (const mDoc of membersSnap.docs) {
    ops.push((batch) => batch.delete(mDoc.ref));
  }
  for (const tDoc of teamsSnap.docs) {
    ops.push((batch) => batch.delete(tDoc.ref));
    ops.push((batch) => batch.delete(teamProgressDocRef(eventId, tDoc.id)));
  }

  ops.push((batch) => batch.delete(eventConfigDocRef(eventId)));
  ops.push((batch) => batch.delete(eventPrivateConfigDocRef(eventId)));
  ops.push((batch) => batch.delete(boardTilesDocRef(eventId)));
  await commitInChunks(ops);

  // Delete parent event doc last while isEventDraft(eventId) still evaluates true for subdoc deletes
  await deleteDoc(eventMetaDocRef(eventId));
  log.info(`Deleted draft event [${eventId}]`);
}

export async function updateEventLifecycle(params: {
  eventId: string;
  status: EventStatus;
  isHiddenFromHome?: boolean;
}): Promise<void> {
  const { eventId, status } = params;
  const now = Date.now();
  const nextHidden = status === 'archived' ? Boolean(params.isHiddenFromHome) : false;

  const [metaSnap, configSnap, privateSnap] = await Promise.all([
    getDoc(eventMetaDocRef(eventId)),
    getDoc(eventConfigDocRef(eventId)),
    getDoc(eventPrivateConfigDocRef(eventId)).catch(() => null),
  ]);

  if (!metaSnap.exists()) {
    throw new Error(`Event "${eventId}" not found.`);
  }

  const existingMeta = metaSnap.data();
  const config = configSnap.exists() ? configSnap.data() : null;
  const privateConfig = privateSnap && privateSnap.exists() ? privateSnap.data() : null;
  const realBoardImageUrl = privateConfig?.boardImageUrl ?? config?.boardImageUrl ?? null;

  const setupModeEnabled = config?.setupModeEnabled ?? existingMeta.setupModeEnabled ?? false;
  const censorTilesBeforeEvent =
    config?.censorTilesBeforeEvent ?? existingMeta.censorTilesBeforeEvent ?? false;
  const coverImageUrl = config?.coverImageUrl ?? existingMeta.coverImageUrl ?? null;
  const censoredBoardImageUrl = config?.censoredBoardImageUrl ?? null;

  const protectedBoard = isEventBoardProtected({
    status,
    setupModeEnabled,
    censorTilesBeforeEvent,
  });

  const nextPreviewImageUrl = resolveEventPreviewImage({
    coverImageUrl,
    censoredBoardImageUrl,
    boardImageUrl: realBoardImageUrl,
    status,
    setupModeEnabled,
    censorTilesBeforeEvent,
  });

  // Update EventMeta FIRST so unarchiving clears isEventArchived() before updating config/main
  await updateDoc(eventMetaDocRef(eventId), {
    status,
    isHiddenFromHome: nextHidden,
    previewImageUrl: nextPreviewImageUrl,
    updatedAt: now,
  });

  if (status !== 'archived' && configSnap.exists()) {
    await updateDoc(eventConfigDocRef(eventId), {
      boardImageUrl: protectedBoard ? null : realBoardImageUrl,
      updatedAt: now,
    });
  }

  log.info(`Updated lifecycle for [${eventId}]: status=${status}, hidden=${nextHidden}`);
}

export function subscribeEventPrivateConfig(
  eventId: string,
  onUpdate: (privateConfig: EventPrivateConfig | null) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  return onSnapshot(
    eventPrivateConfigDocRef(eventId),
    (snap) => {
      useConnectionStore.getState().recordSync();
      onUpdate(snap.exists() ? snap.data() : null);
    },
    (err) => {
      log.warn(`Private config listener error [${eventId}]:`, err);
      onError?.(err);
    }
  );
}

export function subscribeUserMemberships(
  uid: string,
  onUpdate: (members: EventMember[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const q = query(membersCollectionGroupRef(), where('uid', '==', uid));
  return onSnapshot(
    q,
    (snap) => {
      useConnectionStore.getState().recordSync();
      onUpdate(snap.docs.map((d) => d.data()));
    },
    (err) => {
      log.warn(`User memberships listener error [${uid}]:`, err);
      onError?.(err);
    }
  );
}

export async function removeEventStaffRole(eventId: string, uid: string): Promise<void> {
  const memberRef = eventMemberDocRef(eventId, uid);
  const snap = await getDoc(memberRef);
  if (!snap.exists()) return;
  const member = snap.data();
  if (member.teamId) {
    await updateDoc(memberRef, {
      role: 'player',
      updatedAt: Date.now(),
    });
  } else {
    await deleteDoc(memberRef);
  }
  log.info(`Removed staff role for [${uid}] on event [${eventId}]`);
}

// ============================================================================
// Users & Display Name Hierarchy
// ============================================================================

async function getUserProfile(discordIdOrUid: string): Promise<UserProfile | null> {
  const ref = userDocRef(discordIdOrUid);
  const snap = await getDoc(ref);
  log.debug(`getUserProfile [${discordIdOrUid}] exists:`, snap.exists());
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

export function subscribeUsers(
  onUpdate: (users: UserProfile[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  return onSnapshot(
    usersCollectionRef(),
    (snap) => {
      useConnectionStore.getState().recordSync();
      onUpdate(snap.docs.map((d) => d.data()));
    },
    (err) => {
      log.error('Error listening to users:', err);
      onError?.(err);
    }
  );
}

/**
 * Pre-register a user by Discord snowflake before they have ever logged in.
 * Returns the existing profile unchanged unless a Site Admin explicitly toggles `isSiteAdmin`.
 */
export async function preRegisterUser(params: {
  discordId: string;
  createdForEventId: string;
  isSiteAdmin?: boolean;
}): Promise<UserProfile> {
  const cleanId = extractDiscordId(params.discordId);
  const uid = makeUserUid(cleanId);
  const existing = await getUserProfile(uid);
  const now = Date.now();

  if (existing) {
    if (params.isSiteAdmin === undefined || params.isSiteAdmin === existing.isSiteAdmin) {
      return existing;
    }

    const updated: UserProfile = {
      ...existing,
      isSiteAdmin: params.isSiteAdmin,
      updatedAt: now,
    };
    await saveUserProfile(updated);
    return updated;
  }

  const stub = buildPreJoinUserStub({
    discordId: cleanId,
    createdForEventId: params.createdForEventId,
    isSiteAdmin: params.isSiteAdmin,
    now,
  });

  await setDoc(userDocRef(uid), stub);
  log.info(`Pre-registered user stub [${uid}] for event [${params.createdForEventId}]`);
  return stub;
}

/**
 * Update site-wide user profile fields (`isSiteAdmin`, `privilegedViewMode`).
 * Cross-event member & team roster synchronization runs server-side via Cloud Functions.
 */
export async function updateUserSiteProfile(
  uid: string,
  updates: Partial<Pick<UserProfile, 'isSiteAdmin' | 'privilegedViewMode'>>
): Promise<void> {
  await updateDoc(userDocRef(uid), {
    ...updates,
    updatedAt: Date.now(),
  });
}

// ============================================================================
// Event Members & Team Roster Sync
// ============================================================================

export function subscribeEventMember(
  eventId: string,
  uid: string,
  onUpdate: (member: EventMember | null) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  return onSnapshot(
    eventMemberDocRef(eventId, uid),
    (snap) => {
      useConnectionStore.getState().recordSync();
      onUpdate(snap.exists() ? snap.data() : null);
    },
    (err) => {
      log.warn(`Event member listener error [${eventId}/${uid}]:`, err);
      onError?.(err);
    }
  );
}

export function subscribeEventMembers(
  eventId: string,
  onUpdate: (members: EventMember[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  return onSnapshot(
    eventMembersCollectionRef(eventId),
    (snap) => {
      useConnectionStore.getState().recordSync();
      onUpdate(snap.docs.map((d) => d.data()));
    },
    (err) => {
      log.error(`Error listening to event members [${eventId}]:`, err);
      onError?.(err);
    }
  );
}

export async function saveEventMember(eventId: string, member: EventMember): Promise<void> {
  await setDoc(
    eventMemberDocRef(eventId, member.uid),
    {
      ...member,
      updatedAt: Date.now(),
    },
    { merge: true }
  );
}

const firestoreRosterAdapter: RosterStoreAdapter = {
  async preRegisterAndAssignMember(params) {
    const cleanId = extractDiscordId(params.discordId);
    const uid = makeUserUid(cleanId);
    let user = await getUserProfile(uid);
    if (!user) {
      user = buildPreJoinUserStub({
        discordId: cleanId,
        createdForEventId: params.eventId,
      });
      await setDoc(userDocRef(uid), user);
    }

    const memberRef = eventMemberDocRef(params.eventId, uid);
    const existingMemberSnap = await getDoc(memberRef);
    const existingOldTeamId = existingMemberSnap.exists() ? existingMemberSnap.data().teamId : null;
    const preReadNewTeamSnap = params.teamId
      ? await getDoc(teamDocRef(params.eventId, params.teamId))
      : null;
    const prevCapUid =
      params.isCaptain && preReadNewTeamSnap?.exists()
        ? preReadNewTeamSnap.data().captainId
        : null;

    await runTransaction(db, async (tx) => {
      const mSnap = await tx.get(memberRef);
      const existingMember = mSnap.exists() ? mSnap.data() : null;
      const oldTeamId = existingMember?.teamId ?? existingOldTeamId ?? null;

      const oldTeam =
        oldTeamId && oldTeamId !== params.teamId
          ? ((await tx.get(teamDocRef(params.eventId, oldTeamId))).data() ?? null)
          : null;
      const newTeam = params.teamId
        ? ((await tx.get(teamDocRef(params.eventId, params.teamId))).data() ?? null)
        : null;
      const effectivePrevCapUid = newTeam?.captainId ?? prevCapUid;
      const prevCaptainMember =
        params.isCaptain && effectivePrevCapUid && effectivePrevCapUid !== uid
          ? ((await tx.get(eventMemberDocRef(params.eventId, effectivePrevCapUid))).data() ?? null)
          : null;

      const plan = planTeamAssignment({
        eventId: params.eventId,
        user: user!,
        existingMember,
        oldTeam,
        newTeam,
        prevCaptainMember,
        targetTeamId: params.teamId ?? null,
        isCaptain: Boolean(params.teamId && params.isCaptain),
        eventConfig: params.eventConfig,
        roleOverride: params.role,
        adminNameOverride: params.adminName,
        forceAdminNameOverride: params.forceAdminName,
      });

      tx.set(memberRef, plan.nextMember);
      if (plan.nextPrevCaptainMember) {
        tx.set(
          eventMemberDocRef(params.eventId, plan.nextPrevCaptainMember.uid),
          plan.nextPrevCaptainMember
        );
      }
      if (plan.nextOldTeam) {
        tx.set(teamDocRef(params.eventId, plan.nextOldTeam.id), plan.nextOldTeam);
      }
      if (plan.nextNewTeam) {
        tx.set(teamDocRef(params.eventId, plan.nextNewTeam.id), plan.nextNewTeam);
      }
    });

    log.info(`Pre-registered & assigned [${uid}] in event [${params.eventId}]`);
    return user;
  },

  async assignUserToTeam(params) {
    const { eventId, user, teamId, isCaptain = false, eventConfig } = params;
    const memberRef = eventMemberDocRef(eventId, user.uid);
    const existingMemberSnap = await getDoc(memberRef);
    const hintOldTeamId = existingMemberSnap.exists() ? existingMemberSnap.data().teamId : null;
    const hintNewTeamSnap = teamId ? await getDoc(teamDocRef(eventId, teamId)) : null;
    const hintPrevCapUid =
      isCaptain && hintNewTeamSnap?.exists() ? hintNewTeamSnap.data().captainId : null;

    return runTransaction(db, async (tx) => {
      const mSnap = await tx.get(memberRef);
      const existingMember = mSnap.exists() ? mSnap.data() : null;
      const oldTeamId = existingMember?.teamId ?? hintOldTeamId ?? null;

      const oldTeam =
        oldTeamId && oldTeamId !== teamId
          ? ((await tx.get(teamDocRef(eventId, oldTeamId))).data() ?? null)
          : null;
      const newTeam = teamId
        ? ((await tx.get(teamDocRef(eventId, teamId))).data() ?? null)
        : null;
      const effectivePrevCapUid = newTeam?.captainId ?? hintPrevCapUid;
      const prevCaptainMember =
        isCaptain && effectivePrevCapUid && effectivePrevCapUid !== user.uid
          ? ((await tx.get(eventMemberDocRef(eventId, effectivePrevCapUid))).data() ?? null)
          : null;

      const plan = planTeamAssignment({
        eventId,
        user,
        existingMember,
        oldTeam,
        newTeam,
        prevCaptainMember,
        targetTeamId: teamId,
        isCaptain: Boolean(teamId && isCaptain),
        eventConfig,
      });

      tx.set(memberRef, plan.nextMember);
      if (plan.nextPrevCaptainMember) {
        tx.set(
          eventMemberDocRef(eventId, plan.nextPrevCaptainMember.uid),
          plan.nextPrevCaptainMember
        );
      }
      if (plan.nextOldTeam) {
        tx.set(teamDocRef(eventId, plan.nextOldTeam.id), plan.nextOldTeam);
      }
      if (plan.nextNewTeam) {
        tx.set(teamDocRef(eventId, plan.nextNewTeam.id), plan.nextNewTeam);
      }

      return plan.nextMember;
    });
  },

  async removeUserFromTeam(eventId, uid) {
    const memberRef = eventMemberDocRef(eventId, uid);
    const existingMemberSnap = await getDoc(memberRef);
    const hintTeamId = existingMemberSnap.exists() ? existingMemberSnap.data().teamId : null;

    await runTransaction(db, async (tx) => {
      const mSnap = await tx.get(memberRef);
      const existingMember = mSnap.exists() ? mSnap.data() : null;
      const effectiveTeamId = existingMember?.teamId ?? hintTeamId ?? null;
      const team = effectiveTeamId
        ? ((await tx.get(teamDocRef(eventId, effectiveTeamId))).data() ?? null)
        : null;

      const plan = planRemoveMemberFromTeam({ uid, existingMember, team });
      if (plan.nextMember) {
        tx.set(memberRef, plan.nextMember);
      }
      if (plan.nextTeam) {
        tx.set(teamDocRef(eventId, plan.nextTeam.id), plan.nextTeam);
      }
    });
  },

  async updateEventMemberRole(params) {
    const { eventId, user, role, eventConfig } = params;
    const memberRef = eventMemberDocRef(eventId, user.uid);

    return runTransaction(db, async (tx) => {
      const mSnap = await tx.get(memberRef);
      const existing = mSnap.exists() ? mSnap.data() : null;
      const { displayName, avatarUrl } = resolveMemberSnapshot({
        user,
        adminName: existing?.adminName ?? null,
        forceAdminName: Boolean(existing?.forceAdminName),
        eventConfig,
      });

      const updated: EventMember = {
        uid: user.uid,
        discordId: user.discordId,
        eventId,
        role,
        teamId: existing?.teamId ?? null,
        isCaptain: existing?.isCaptain ?? false,
        adminName: existing?.adminName ?? null,
        forceAdminName: Boolean(existing?.forceAdminName),
        displayName,
        avatarUrl,
        updatedAt: Date.now(),
      };
      tx.set(memberRef, updated);
      return updated;
    });
  },

  async updateEventMemberIdentity(params) {
    const { eventId, uid, adminName, forceAdminName, eventConfig } = params;
    const user = await getUserProfile(uid);
    if (!user) throw new Error(`User [${uid}] not found`);

    const memberRef = eventMemberDocRef(eventId, uid);
    const hintSnap = await getDoc(memberRef);
    const hintTeamId = hintSnap.exists() ? hintSnap.data().teamId : null;

    return runTransaction(db, async (tx) => {
      const mSnap = await tx.get(memberRef);
      if (!mSnap.exists()) {
        throw new Error(`Member [${uid}] not found in event [${eventId}]`);
      }
      const existingMember = mSnap.data();
      const effectiveTeamId = existingMember.teamId ?? hintTeamId ?? null;
      const team = effectiveTeamId
        ? ((await tx.get(teamDocRef(eventId, effectiveTeamId))).data() ?? null)
        : null;

      const plan = planMemberIdentityUpdate({
        user,
        existingMember,
        team,
        eventConfig,
        adminName,
        forceAdminName,
      });
      tx.set(memberRef, plan.nextMember);
      if (plan.nextTeam) {
        tx.set(teamDocRef(eventId, plan.nextTeam.id), plan.nextTeam);
      }
      return plan.nextMember;
    });
  },

  async createTeam(params) {
    const teamIdsSnap = await getDocs(teamsCollectionRef(params.eventId));
    const existingIds = teamIdsSnap.docs.map((d) => d.id);
    const ref = teamDocRef(params.eventId, params.id);

    return runTransaction(db, async (tx) => {
      const targetSnap = await tx.get(ref);
      if (targetSnap.exists()) {
        throw new Error(`Team "${params.id}" already exists.`);
      }

      const otherSnaps = await Promise.all(
        existingIds
          .filter((id) => id !== params.id)
          .map((id) => tx.get(teamDocRef(params.eventId, id)))
      );
      const existingTeams = otherSnaps
        .filter((s) => s.exists())
        .map((s) => s.data());

      if (params.primaryColor !== undefined && params.primaryColor !== null) {
        validateTeamColorPair({
          primaryColor: params.primaryColor,
          secondaryColor: params.secondaryColor ?? params.primaryColor,
          existingTeams,
        });
      }

      const team = buildNewTeam({
        id: params.id,
        name: params.name,
        existingTeamCount: existingTeams.length,
        primaryColor: params.primaryColor,
        secondaryColor: params.secondaryColor,
        iconUrl: params.iconUrl,
        bannerUrl: params.bannerUrl,
      });
      tx.set(ref, team);
      return team;
    });
  },

  async updateTeamBranding(params) {
    const teamIdsSnap = await getDocs(teamsCollectionRef(params.eventId));
    const allIds = Array.from(new Set([...teamIdsSnap.docs.map((d) => d.id), params.teamId]));
    const targetRef = teamDocRef(params.eventId, params.teamId);

    return runTransaction(db, async (tx) => {
      const snaps = await Promise.all(
        allIds.map((id) => tx.get(teamDocRef(params.eventId, id)))
      );
      const existingTeams = snaps.filter((s) => s.exists()).map((s) => s.data());
      const team = existingTeams.find((t) => t.id === params.teamId);
      if (!team) {
        throw new Error(`Team "${params.teamId}" not found.`);
      }

      const updated = planTeamBrandingUpdate({
        team,
        existingTeams,
        updates: params.updates,
      });
      tx.set(targetRef, updated);
      return updated;
    });
  },

  async deleteTeam(eventId, teamId) {
    const membersSnap = await getDocs(
      query(eventMembersCollectionRef(eventId), where('teamId', '==', teamId))
    );
    const now = Date.now();
    const ops: Array<(batch: WriteBatch) => void> = [];

    for (const d of membersSnap.docs) {
      ops.push((batch) =>
        batch.update(d.ref, { teamId: null, isCaptain: false, updatedAt: now })
      );
    }
    ops.push((batch) => batch.delete(teamDocRef(eventId, teamId)));
    ops.push((batch) => batch.delete(teamProgressDocRef(eventId, teamId)));

    await commitInChunks(ops);
  },
};

const rosterService = createRosterService(firestoreRosterAdapter);
export const preRegisterAndAssignMember = rosterService.preRegisterAndAssignMember;
export const assignUserToTeam = rosterService.assignUserToTeam;
export const removeUserFromTeam = rosterService.removeUserFromTeam;
export const updateEventMemberRole = rosterService.updateEventMemberRole;
export const updateEventMemberIdentity = rosterService.updateEventMemberIdentity;
export const createTeam = rosterService.createTeam;
export const updateTeamBranding = rosterService.updateTeamBranding;
export const deleteTeam = rosterService.deleteTeam;

// ============================================================================
// Event Config & Packed Tiles
// ============================================================================

async function getEventConfig(eventId: string = 'default'): Promise<EventConfig | null> {
  const snap = await getDoc(eventConfigDocRef(eventId));
  log.debug(`getEventConfig [${eventId}] exists:`, snap.exists());
  return snap.exists() ? snap.data() : null;
}

export function subscribeEventConfig(
  eventId: string = 'default',
  onUpdate: (config: EventConfig | null) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  log.debug(`Subscribing to event config [${eventId}]...`);
  return onSnapshot(
    eventConfigDocRef(eventId),
    (snap) => {
      log.debug(
        `Event config snapshot [${eventId}] exists: ${snap.exists()}, fromCache: ${snap.metadata.fromCache}`
      );
      useConnectionStore.getState().recordSync();
      onUpdate(snap.exists() ? snap.data() : null);
    },
    (err) => {
      log.error('Error listening to event config:', err);
      onError?.(err);
    }
  );
}

async function getBoardTiles(eventId: string = 'default'): Promise<PackedTilesDoc | null> {
  const snap = await getDoc(boardTilesDocRef(eventId));
  log.debug(`getBoardTiles [${eventId}] exists:`, snap.exists());
  return snap.exists() ? snap.data() : null;
}

export function subscribeBoardTiles(
  eventId: string = 'default',
  onUpdate: (tilesDoc: PackedTilesDoc | null) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  log.debug(`Subscribing to board tiles [${eventId}]...`);
  return onSnapshot(
    boardTilesDocRef(eventId),
    (snap) => {
      const tileCount = snap.exists() ? Object.keys(snap.data()?.tiles || {}).length : 0;
      log.debug(
        `Board tiles snapshot [${eventId}] exists: ${snap.exists()}, count: ${tileCount}, fromCache: ${snap.metadata.fromCache}`
      );
      useConnectionStore.getState().recordSync();
      onUpdate(snap.exists() ? snap.data() : null);
    },
    (err) => {
      log.error('Error listening to board tiles:', err);
      onError?.(err);
    }
  );
}

const FIRESTORE_BATCH_LIMIT = 450;

async function commitInChunks(
  ops: Array<(batch: WriteBatch) => void>,
  chunkSize: number = FIRESTORE_BATCH_LIMIT
): Promise<void> {
  for (let i = 0; i < ops.length; i += chunkSize) {
    const batch = writeBatch(db);
    const slice = ops.slice(i, i + chunkSize);
    for (const op of slice) {
      op(batch);
    }
    await batch.commit();
  }
}

export async function saveBoardAtomically(params: SaveBoardParams): Promise<void> {
  const { eventId, document, ensureEventMeta } = params;
  const now = params.updatedAt ?? Date.now();
  const { config, tiles, tileOrder } = document;

  log.info(
    `saveBoardAtomically [${eventId}] "${config.pageTitle}" (${tileOrder.length} tiles)`
  );

  let metaExists = false;
  let effectiveStatus: EventStatus = 'active';
  try {
    const metaSnap = await getDoc(eventMetaDocRef(eventId));
    const metaData = metaSnap.exists() ? metaSnap.data() : null;
    if (metaData) {
      metaExists = true;
      effectiveStatus = metaData.status;
    }
  } catch (err) {
    log.warn(`Could not check EventMeta for [${eventId}] before atomic save:`, err);
  }

  const protectedBoard = isEventBoardProtected({
    status: effectiveStatus,
    setupModeEnabled: config.setupModeEnabled,
    censorTilesBeforeEvent: config.censorTilesBeforeEvent,
  });

  const realBoardImageUrl = config.boardImageUrl ?? null;
  const previewImageUrl = resolveEventPreviewImage({
    coverImageUrl: config.coverImageUrl,
    censoredBoardImageUrl: config.censoredBoardImageUrl,
    boardImageUrl: realBoardImageUrl,
    status: effectiveStatus,
    setupModeEnabled: config.setupModeEnabled,
    censorTilesBeforeEvent: config.censorTilesBeforeEvent,
  });

  const batch = writeBatch(db);
  batch.set(eventPrivateConfigDocRef(eventId), {
    boardImageUrl: realBoardImageUrl,
    updatedAt: now,
  });
  batch.set(
    eventConfigDocRef(eventId),
    {
      ...config,
      id: eventId,
      boardImageUrl: protectedBoard ? null : realBoardImageUrl,
      updatedAt: now,
    },
    { merge: true }
  );
  batch.set(boardTilesDocRef(eventId), {
    eventId,
    tiles,
    tileOrder,
    version: 2,
    updatedAt: now,
  });

  if (metaExists) {
    batch.update(eventMetaDocRef(eventId), {
      title: config.pageTitle,
      organizationName: config.organizationName,
      description: config.description ?? null,
      coverImageUrl: config.coverImageUrl ?? null,
      previewImageUrl,
      setupModeEnabled: Boolean(config.setupModeEnabled),
      censorTilesBeforeEvent: Boolean(config.censorTilesBeforeEvent),
      enableOverviewPage: config.enableOverviewPage !== false,
      startTime: config.startTime ?? null,
      endTime: config.endTime ?? null,
      updatedAt: now,
    });
  } else if (ensureEventMeta) {
    batch.set(
      eventMetaDocRef(eventId),
      {
        id: eventId,
        title: config.pageTitle || eventId,
        organizationName: config.organizationName || 'Community Platform',
        description: config.description ?? null,
        coverImageUrl: config.coverImageUrl ?? null,
        previewImageUrl,
        status: 'active',
        setupModeEnabled: Boolean(config.setupModeEnabled),
        censorTilesBeforeEvent: Boolean(config.censorTilesBeforeEvent),
        enableOverviewPage: config.enableOverviewPage !== false,
        isHiddenFromHome: false,
        isLegacyImport: false,
        startTime: config.startTime ?? null,
        endTime: config.endTime ?? null,
        createdAt: config.createdAt || now,
        updatedAt: now,
      },
      { merge: true }
    );
  }

  await batch.commit();

  if (!metaExists && ensureEventMeta?.setAsDefaultIfEmpty) {
    await setActiveEventId(eventId, config.pageTitle || 'OSRS Clan Bingo');
  }
}

async function importLegacySubmissionsBatch(
  params: ImportLegacySubmissionsParams
): Promise<LegacySubmissionsImportSummary> {
  const { eventId, result, ensureEventMeta } = params;
  const now = Date.now();

  if (ensureEventMeta) {
    const metaSnap = await getDoc(eventMetaDocRef(eventId));
    if (!metaSnap.exists()) {
      await saveEventMeta({
        id: eventId,
        title: ensureEventMeta.config.pageTitle || eventId,
        organizationName: ensureEventMeta.config.organizationName || 'Community Platform',
        description: ensureEventMeta.config.description ?? null,
        coverImageUrl: ensureEventMeta.config.coverImageUrl ?? null,
        previewImageUrl: null,
        status: 'active',
        setupModeEnabled: Boolean(ensureEventMeta.config.setupModeEnabled),
        censorTilesBeforeEvent: Boolean(ensureEventMeta.config.censorTilesBeforeEvent),
        enableOverviewPage: ensureEventMeta.config.enableOverviewPage !== false,
        isHiddenFromHome: false,
        isLegacyImport: false,
        startTime: ensureEventMeta.config.startTime ?? null,
        endTime: ensureEventMeta.config.endTime ?? null,
        createdAt: ensureEventMeta.config.createdAt || now,
        updatedAt: now,
      });
      if (ensureEventMeta.setAsDefaultIfEmpty) {
        await setActiveEventId(eventId, ensureEventMeta.config.pageTitle || 'OSRS Clan Bingo');
      }
    }
  }

  const ops: Array<(batch: WriteBatch) => void> = [];

  for (const u of Object.values(result.legacyUsers)) {
    ops.push((batch) => batch.set(userDocRef(u.uid), u, { merge: true }));
  }
  for (const t of Object.values(result.teams)) {
    ops.push((batch) => batch.set(teamDocRef(eventId, t.id), { ...t, updatedAt: now }, { merge: true }));
  }
  for (const m of Object.values(result.eventMembers)) {
    ops.push((batch) =>
      batch.set(eventMemberDocRef(eventId, m.uid), { ...m, updatedAt: now }, { merge: true })
    );
  }
  for (const s of result.submissions) {
    ops.push((batch) => batch.set(submissionDocRef(eventId, s.id), s));
  }
  for (const p of Object.values(result.teamProgress)) {
    ops.push((batch) =>
      batch.set(teamProgressDocRef(eventId, p.teamId), { ...p, updatedAt: now })
    );
  }

  await commitInChunks(ops);

  const summary: LegacySubmissionsImportSummary = {
    submissionCount: result.submissions.length,
    teamCount: Object.keys(result.teams).length,
    legacyUserCount: Object.keys(result.legacyUsers).length,
    memberCount: Object.keys(result.eventMembers).length,
    progressCount: Object.keys(result.teamProgress).length,
  };
  log.info(
    `importLegacySubmissionsBatch [${eventId}]: ${summary.submissionCount} subs, ${summary.teamCount} teams, ${summary.legacyUserCount} legacy users`
  );
  return summary;
}

export async function seedSubmissionsBatch(
  eventId: string,
  submissions: Submission[]
): Promise<void> {
  const ops = submissions.map(
    (sub) => (batch: WriteBatch) => batch.set(submissionDocRef(eventId, sub.id), sub)
  );
  await commitInChunks(ops);
}

export const firestoreBoardPersistence: BoardPersistenceAdapter = {
  saveBoard: saveBoardAtomically,
  importLegacySubmissions: importLegacySubmissionsBatch,
  recalculateEventProgress: recalculateAllEventProgress,
};

// ============================================================================
// Teams & Progress
// ============================================================================

export async function saveTeam(
  team: TeamDefinition,
  eventId: string = 'default'
): Promise<void> {
  await setDoc(
    teamDocRef(eventId, team.id),
    {
      ...team,
      updatedAt: Date.now(),
    },
    { merge: true }
  );
}

async function getTeams(eventId: string = 'default'): Promise<TeamDefinition[]> {
  const snap = await getDocs(teamsCollectionRef(eventId));
  return snap.docs.map((d) => d.data());
}

export function subscribeTeams(
  eventId: string = 'default',
  onUpdate: (teams: TeamDefinition[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  return onSnapshot(
    teamsCollectionRef(eventId),
    (snap) => {
      useConnectionStore.getState().recordSync();
      onUpdate(snap.docs.map((d) => d.data()));
    },
    (err) => {
      log.error('Error listening to teams list:', err);
      onError?.(err);
    }
  );
}

/**
 * Subscribe directly to `events/{eventId}/progress` collection so any tile submission
 * or moderation update immediately updates the Board and Scoreboard.
 */
export function subscribeAllTeamProgress(
  eventId: string = 'default',
  onUpdate: (progress: TeamProgress[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  return onSnapshot(
    teamProgressCollectionRef(eventId),
    (snap) => {
      useConnectionStore.getState().recordSync();
      onUpdate(snap.docs.map((d) => d.data()));
    },
    (err) => {
      log.error('Error listening to team progress collection:', err);
      onError?.(err);
    }
  );
}

// ============================================================================
// Full v1 Submissions Workflow & Progress Aggregation
// ============================================================================

async function getTeamTileSubmission(
  eventId: string,
  teamId: string,
  tileId: string
): Promise<Submission | null> {
  const q = query(
    submissionsCollectionRef(eventId),
    where('teamId', '==', teamId),
    where('tileId', '==', tileId),
    where('isArchived', '==', false),
    orderBy('submittedAt', 'desc'),
    limit(1)
  );
  const snap = await getDocs(q);
  return snap.empty ? null : snap.docs[0].data();
}

export function subscribeTeamTileSubmission(
  eventId: string,
  teamId: string,
  tileId: string,
  onUpdate: (submission: Submission | null) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const q = query(
    submissionsCollectionRef(eventId),
    where('teamId', '==', teamId),
    where('tileId', '==', tileId),
    where('isArchived', '==', false),
    orderBy('submittedAt', 'desc'),
    limit(1)
  );

  return onSnapshot(
    q,
    (snap) => {
      useConnectionStore.getState().recordSync();
      onUpdate(snap.empty ? null : snap.docs[0].data());
    },
    (err) => {
      log.error(`Error listening to submission for [${teamId}/${tileId}]:`, err);
      onError?.(err);
    }
  );
}

export function subscribeReviewQueue(
  eventId: string = 'default',
  onUpdate: (submissions: Submission[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const q = query(
    submissionsCollectionRef(eventId),
    where('isArchived', '==', false),
    orderBy('submittedAt', 'desc'),
    limit(250)
  );

  return onSnapshot(
    q,
    (snap) => {
      useConnectionStore.getState().recordSync();
      onUpdate(snap.docs.map((d) => d.data()));
    },
    (err) => {
      log.error('Error listening to review queue:', err);
      onError?.(err);
    }
  );
}

interface SaveTeamSubmissionParams {
  eventId: string;
  tileId: string;
  tileName: string;
  teamId: string;
  teamName: string;
  actor: { uid?: string; discordId: string; displayName: string; avatarUrl?: string | null };
  contributingPlayerIds: string[];
  contributingPlayers: string[];
  evidence: EvidenceItem[];
  notes: string | null;
  targetStatus: 'partially_complete' | 'submitted';
  actionLabel?: string;
  existingSubmission?: Submission | null;
  existingSubmissionId?: string | null;
  expectedRevision?: string;
}

export async function saveTeamSubmission(params: SaveTeamSubmissionParams): Promise<Submission> {
  const now = Date.now();
  let targetDocId = params.existingSubmissionId ?? params.existingSubmission?.id ?? null;

  if (!targetDocId) {
    const found = await getTeamTileSubmission(params.eventId, params.teamId, params.tileId);
    if (found) {
      if (
        params.expectedRevision !== undefined &&
        params.expectedRevision !== getSubmissionRevision(found)
      ) {
        throw new SubmissionConflictError(found, getSubmissionLastActorName(found));
      }
      targetDocId = found.id;
    }
  }

  const saved = await runTransaction(db, async (tx) => {
    let liveSub: Submission | null = null;

    if (targetDocId) {
      const snap = await tx.get(submissionDocRef(params.eventId, targetDocId));
      liveSub = snap.exists() ? snap.data() : null;
    }

    if (
      params.expectedRevision !== undefined &&
      getSubmissionRevision(liveSub) !== params.expectedRevision
    ) {
      throw new SubmissionConflictError(liveSub, getSubmissionLastActorName(liveSub));
    }

    const nextSubmission = prepareTeamSubmission({
      eventId: params.eventId,
      tileId: params.tileId,
      tileName: params.tileName,
      teamId: params.teamId,
      teamName: params.teamName,
      actor: params.actor,
      contributingPlayerIds: params.contributingPlayerIds,
      contributingPlayers: params.contributingPlayers,
      evidence: params.evidence,
      notes: params.notes,
      targetStatus: params.targetStatus,
      actionLabel: params.actionLabel,
      existing: liveSub,
      now,
    });

    tx.set(submissionDocRef(params.eventId, nextSubmission.id), nextSubmission);
    return nextSubmission;
  });

  await syncTeamProgressFromSubmissions(params.eventId, params.teamId);

  log.info(`Saved team submission [${saved.id}] status=${params.targetStatus}`);
  return saved;
}

interface ModerateSubmissionParams {
  submissionId: string;
  eventId: string;
  reviewer: SubmissionReviewer;
  newStatus?: SubmissionStatus;
  feedback?: string | null;
  completionTimePolicy?: CompletionTimePolicy;
  contributingPlayerIds?: string[];
  contributingPlayers?: string[];
  archive?: boolean;
  expectedRevision?: string;
}

export async function moderateSubmission(params: ModerateSubmissionParams): Promise<Submission> {
  const ref = submissionDocRef(params.eventId, params.submissionId);
  const now = Date.now();

  const updated = await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) {
      throw new Error(`Submission ${params.submissionId} not found`);
    }

    const liveSub = snap.data();
    if (
      params.expectedRevision !== undefined &&
      getSubmissionRevision(liveSub) !== params.expectedRevision
    ) {
      throw new SubmissionConflictError(liveSub, getSubmissionLastActorName(liveSub));
    }

    const next = prepareModerationAction({
      existing: liveSub,
      reviewer: params.reviewer,
      newStatus: params.newStatus,
      feedback: params.feedback,
      completionTimePolicy: params.completionTimePolicy,
      contributingPlayerIds: params.contributingPlayerIds,
      contributingPlayers: params.contributingPlayers,
      archive: params.archive,
      now,
    });

    tx.set(ref, next);
    return next;
  });

  await syncTeamProgressFromSubmissions(params.eventId, updated.teamId);

  log.info(
    `Moderated submission [${params.submissionId}] -> ${updated.status} (archived=${updated.isArchived})`
  );
  return updated;
}

/**
 * Rebuilds `events/{eventId}/progress/{teamId}` deterministically from all active submissions
 * for that team, creating the progress doc if it doesn't exist yet.
 */
async function syncTeamProgressFromSubmissions(
  eventId: string,
  teamId: string
): Promise<TeamProgress> {
  const [subsSnap, tilesDoc, config] = await Promise.all([
    getDocs(
      query(
        submissionsCollectionRef(eventId),
        where('teamId', '==', teamId),
        where('isArchived', '==', false)
      )
    ),
    getBoardTiles(eventId),
    getEventConfig(eventId),
  ]);

  const progress = buildTeamProgress({
    teamId,
    submissions: subsSnap.docs.map((d) => d.data()),
    tiles: tilesDoc?.tiles || {},
    rules: {
      scoreOnVerifiedOnly: config?.scoreOnVerifiedOnly ?? true,
    },
  });

  await setDoc(teamProgressDocRef(eventId, teamId), progress);
  return progress;
}

/**
 * Recalculate all teams' progress docs for an event.
 */
export async function recalculateAllEventProgress(eventId: string): Promise<void> {
  const teams = await getTeams(eventId);
  for (const team of teams) {
    await syncTeamProgressFromSubmissions(eventId, team.id);
  }
  log.info(`Recalculated progress for [${teams.length}] teams in [${eventId}]`);
}
