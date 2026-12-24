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
  boardTilesDocRef,
  eventMembersCollectionRef,
  eventMemberDocRef,
  teamsCollectionRef,
  teamDocRef,
  teamProgressCollectionRef,
  teamProgressDocRef,
  submissionsCollectionRef,
  submissionDocRef,
} from './converters';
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
  makeUserUid,
  extractDiscordId,
  makeLegacyAccountUid,
  resolveDisplayName,
  type UserProfile,
  type EventMember,
  type EventRole,
  type EventMeta,
  type EventStatus,
  type AppRegistryConfig,
  type EventConfig,
  type PackedTilesDoc,
  type TeamDefinition,
  type TeamRosterMember,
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

export async function getAppRegistry(): Promise<AppRegistryConfig | null> {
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

export async function setActiveEventId(eventId: string, siteTitle?: string): Promise<void> {
  const existing = await getAppRegistry();
  await setDoc(
    appRegistryDocRef(),
    {
      activeEventId: eventId,
      siteTitle: siteTitle ?? existing?.siteTitle ?? 'OSRS Clan Bingo',
      updatedAt: Date.now(),
    },
    { merge: true }
  );
  log.info(`Active site event set to [${eventId}]`);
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

export async function createEvent(params: {
  id: string;
  title: string;
  organizationName?: string;
  status?: EventStatus;
  isLegacyImport?: boolean;
  creatorProfile?: UserProfile | null;
  setAsActive?: boolean;
}): Promise<EventMeta> {
  const now = Date.now();
  const cleanId = params.id
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '_');
  if (!cleanId) throw new Error('Event ID is required');

  const meta: EventMeta = {
    id: cleanId,
    title: params.title.trim() || 'New Bingo Event',
    organizationName: params.organizationName?.trim() || 'Community Platform',
    status: params.status || 'draft',
    isLegacyImport: Boolean(params.isLegacyImport),
    startTime: null,
    endTime: null,
    createdAt: now,
    updatedAt: now,
  };

  await setDoc(eventMetaDocRef(cleanId), meta);

  const initialConfig: EventConfig = {
    id: cleanId,
    pageTitle: meta.title,
    boardTitle: `${meta.title} Board`,
    organizationName: meta.organizationName,
    boardImageUrl: null,
    virtualWidth: 3000,
    virtualHeight: 2000,
    boardVisibility: 'public',
    setupModeEnabled: meta.status === 'draft',
    censorTilesBeforeEvent: false,
    scoreOnVerifiedOnly: true,
    unlockOnVerifiedOnly: false,
    enableOverviewPage: true,
    adminPrivateViewPolicy: 'allow_toggle',
    wikiApiUrl: 'https://oldschool.runescape.wiki/api.php',
    startTime: null,
    endTime: null,
    showTileNames: true,
    showScoreboard: true,
    maxPageWidth: 1600,
    welcomeMessage: null,
    evidenceFieldLabel: 'Evidence links:',
    loadFirstTeamByDefault: false,
    promptForDisplayNameOnLogin: true,
    color: '#a0a0a0',
    statusStyles: null,
    themeOverrides: null,
    createdAt: now,
    updatedAt: now,
  };

  await saveBoardAtomically({
    eventId: cleanId,
    document: {
      config: initialConfig,
      tiles: {},
      tileOrder: [],
    },
    updatedAt: now,
  });

  if (params.creatorProfile) {
    await saveEventMember(cleanId, {
      uid: params.creatorProfile.uid,
      discordId: params.creatorProfile.discordId,
      eventId: cleanId,
      role: 'event_admin',
      teamId: null,
      isCaptain: false,
      displayName: params.creatorProfile.displayName,
      avatarUrl: params.creatorProfile.avatarUrl ?? null,
      updatedAt: now,
    });
  }

  if (params.setAsActive) {
    await setActiveEventId(cleanId);
  }

  log.info(`Created event [${cleanId}] (${meta.title})`);
  return meta;
}

export async function deleteEventMeta(eventId: string): Promise<void> {
  await deleteDoc(eventMetaDocRef(eventId));
}

// ============================================================================
// Users & Display Name Hierarchy
// ============================================================================

export async function getUserProfile(discordIdOrUid: string): Promise<UserProfile | null> {
  const ref = userDocRef(discordIdOrUid);
  const snap = await getDoc(ref);
  log.debug(`getUserProfile [${discordIdOrUid}] exists:`, snap.exists());
  return snap.exists() ? snap.data() : null;
}

export async function saveUserProfile(profile: UserProfile): Promise<void> {
  const ref = userDocRef(profile.uid || profile.discordId);
  const resolved = resolveDisplayName(profile);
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

export async function getAllUsers(): Promise<UserProfile[]> {
  const snap = await getDocs(usersCollectionRef());
  log.debug(`getAllUsers count:`, snap.docs.length);
  return snap.docs.map((d) => d.data());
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
 * Preserves existing Discord/override fields if the user already exists.
 */
export async function preRegisterUser(params: {
  discordId: string;
  preJoinName?: string | null;
  createdForEventId: string;
  isSiteAdmin?: boolean;
}): Promise<UserProfile> {
  const cleanId = extractDiscordId(params.discordId);
  const uid = makeUserUid(cleanId);
  const existing = await getUserProfile(uid);
  const now = Date.now();
  const trimmedPreJoin = params.preJoinName?.trim() || null;

  if (existing) {
    if (
      params.isSiteAdmin === undefined &&
      (existing.hasLoggedIn || !trimmedPreJoin || trimmedPreJoin === existing.preJoinName)
    ) {
      return existing;
    }

    const merged: UserProfile = {
      ...existing,
      preJoinName: trimmedPreJoin ?? existing.preJoinName,
      isSiteAdmin: params.isSiteAdmin !== undefined ? params.isSiteAdmin : existing.isSiteAdmin,
      updatedAt: now,
    };
    merged.displayName = resolveDisplayName(merged);
    try {
      await saveUserProfile(merged);
      return merged;
    } catch (err) {
      log.warn(`Skipped global profile update for existing user [${uid}]:`, err);
      return existing;
    }
  }

  const stub: UserProfile = {
    uid,
    discordId: cleanId,
    isLegacyAccount: false,
    hasLoggedIn: false,
    isSiteAdmin: Boolean(params.isSiteAdmin),
    preJoinName: trimmedPreJoin,
    discordUsername: null,
    discordDisplayName: null,
    discordGuildNickname: null,
    userDisplayNameOverride: null,
    adminDisplayNameOverride: null,
    username: '',
    displayName: resolveDisplayName({
      discordId: cleanId,
      preJoinName: trimmedPreJoin,
    }),
    avatarUrl: null,
    isNameLocked: false,
    hasSetDisplayName: false,
    privilegedViewMode: 'competitor',
    createdForEventId: params.createdForEventId,
    createdAt: now,
    updatedAt: now,
  };

  await setDoc(userDocRef(uid), stub);
  log.info(`Pre-registered user stub [${uid}] (${stub.displayName}) for event [${params.createdForEventId}]`);
  return stub;
}

/**
 * Create an unclaimable legacy user account stub (uid = legacy_<slug>).
 */
export async function ensureLegacyUserStub(rawName: string, eventId: string): Promise<UserProfile> {
  const cleanName = rawName.trim() || 'Legacy Player';
  const uid = makeLegacyAccountUid(cleanName);
  const existing = await getUserProfile(uid);
  if (existing) return existing;

  const now = Date.now();
  const profile: UserProfile = {
    uid,
    discordId: uid,
    isLegacyAccount: true,
    hasLoggedIn: false,
    isSiteAdmin: false,
    preJoinName: cleanName,
    discordUsername: null,
    discordDisplayName: null,
    discordGuildNickname: null,
    userDisplayNameOverride: null,
    adminDisplayNameOverride: null,
    username: '',
    displayName: cleanName,
    avatarUrl: null,
    isNameLocked: true,
    hasSetDisplayName: true,
    privilegedViewMode: 'competitor',
    createdForEventId: eventId,
    createdAt: now,
    updatedAt: now,
  };

  await setDoc(userDocRef(uid), profile);
  return profile;
}

/**
 * Update site-wide user profile fields (overrides, lock, site admin) and sync cached displayName
 * into the active event's member + team roster.
 */
export async function updateUserSiteProfile(
  uid: string,
  updates: Partial<
    Pick<
      UserProfile,
      | 'preJoinName'
      | 'userDisplayNameOverride'
      | 'adminDisplayNameOverride'
      | 'isNameLocked'
      | 'hasSetDisplayName'
      | 'isSiteAdmin'
      | 'privilegedViewMode'
    >
  >,
  activeEventId?: string
): Promise<UserProfile> {
  const existing = await getUserProfile(uid);
  if (!existing) {
    throw new Error(`User [${uid}] not found`);
  }

  const next: UserProfile = {
    ...existing,
    ...updates,
    updatedAt: Date.now(),
  };
  next.displayName = resolveDisplayName(next);

  await updateDoc(userDocRef(uid), {
    ...updates,
    displayName: next.displayName,
    updatedAt: next.updatedAt,
  });

  if (activeEventId) {
    try {
      const memberSnap = await getDoc(eventMemberDocRef(activeEventId, uid));
      if (memberSnap.exists()) {
        const member = memberSnap.data();
        await updateDoc(eventMemberDocRef(activeEventId, uid), {
          displayName: next.displayName,
          avatarUrl: next.avatarUrl ?? null,
          updatedAt: Date.now(),
        });
        if (member.teamId) {
          const teamSnap = await getDoc(teamDocRef(activeEventId, member.teamId));
          if (teamSnap.exists()) {
            const team = teamSnap.data();
            const updatedRoster = team.roster.map((r) =>
              r.uid === uid
                ? {
                  ...r,
                  displayName: next.displayName,
                  avatarUrl: next.avatarUrl ?? null,
                  hasLoggedIn: next.hasLoggedIn,
                }
                : r
            );
            await saveTeam(
              {
                ...team,
                roster: updatedRoster,
                members: updatedRoster.map((r) => r.displayName),
                captainName: team.captainId === uid ? next.displayName : team.captainName,
              },
              activeEventId
            );
          }
        }
      }
    } catch (syncErr) {
      log.warn('Could not sync updated displayName to active event member:', syncErr);
    }
  }

  return next;
}

// ============================================================================
// Event Members & Team Roster Sync
// ============================================================================

export async function getEventMember(eventId: string, uid: string): Promise<EventMember | null> {
  const snap = await getDoc(eventMemberDocRef(eventId, uid));
  return snap.exists() ? snap.data() : null;
}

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

export async function updateEventMemberRole(
  eventId: string,
  user: UserProfile,
  role: EventRole
): Promise<EventMember> {
  const existing = await getEventMember(eventId, user.uid);
  const updated: EventMember = {
    uid: user.uid,
    discordId: user.discordId,
    eventId,
    role,
    teamId: existing?.teamId ?? null,
    isCaptain: existing?.isCaptain ?? false,
    displayName: user.displayName,
    avatarUrl: user.avatarUrl ?? null,
    updatedAt: Date.now(),
  };
  await saveEventMember(eventId, updated);
  return updated;
}

/**
 * Atomically assign (or unassign) a user to a team for a given event, keeping
 * `events/{eventId}/members/{uid}` and `teams/{teamId}.roster` in sync.
 */
export async function assignUserToTeam(
  eventId: string,
  user: UserProfile,
  newTeamId: string | null,
  isCaptain: boolean = false
): Promise<void> {
  const existingMember = await getEventMember(eventId, user.uid);
  const oldTeamId = existingMember?.teamId ?? null;
  const effectiveCaptain = Boolean(newTeamId && isCaptain);
  const now = Date.now();

  // 1. Update EventMember document
  const updatedMember: EventMember = {
    uid: user.uid,
    discordId: user.discordId,
    eventId,
    role: existingMember?.role ?? 'player',
    teamId: newTeamId,
    isCaptain: effectiveCaptain,
    displayName: user.displayName,
    avatarUrl: user.avatarUrl ?? null,
    updatedAt: now,
  };
  await saveEventMember(eventId, updatedMember);

  // 2. Remove from old team roster if moved
  if (oldTeamId && oldTeamId !== newTeamId) {
    const oldTeam = await getTeam(oldTeamId, eventId);
    if (oldTeam) {
      const nextRoster = oldTeam.roster.filter((r) => r.uid !== user.uid);
      const wasCaptain = oldTeam.captainId === user.uid;
      await saveTeam(
        {
          ...oldTeam,
          roster: nextRoster,
          members: nextRoster.map((r) => r.displayName),
          captainId: wasCaptain ? null : oldTeam.captainId,
          captainName: wasCaptain ? null : oldTeam.captainName,
        },
        eventId
      );
    }
  }

  // 3. Add/update in new team roster
  if (newTeamId) {
    const newTeam = await getTeam(newTeamId, eventId);
    if (newTeam) {
      const entry: TeamRosterMember = {
        uid: user.uid,
        discordId: user.discordId,
        displayName: user.displayName,
        avatarUrl: user.avatarUrl ?? null,
        isCaptain: effectiveCaptain,
        isLegacyAccount: user.isLegacyAccount,
        hasLoggedIn: user.hasLoggedIn,
      };

      let nextRoster = newTeam.roster.filter((r) => r.uid !== user.uid);
      if (effectiveCaptain) {
        // Demote previous captain in roster and member doc if transferring captaincy
        const prevCapUid = newTeam.captainId;
        if (prevCapUid && prevCapUid !== user.uid) {
          const prevCapMember = await getEventMember(eventId, prevCapUid);
          if (prevCapMember) {
            await saveEventMember(eventId, { ...prevCapMember, isCaptain: false });
          }
        }
        nextRoster = nextRoster.map((r) => ({ ...r, isCaptain: false }));
      }
      nextRoster.push(entry);

      await saveTeam(
        {
          ...newTeam,
          roster: nextRoster,
          members: nextRoster.map((r) => r.displayName),
          captainId: effectiveCaptain
            ? user.uid
            : newTeam.captainId === user.uid
              ? null
              : newTeam.captainId,
          captainName: effectiveCaptain
            ? user.displayName
            : newTeam.captainId === user.uid
              ? null
              : newTeam.captainName,
        },
        eventId
      );
    }
  }
}

// ============================================================================
// Event Config & Packed Tiles
// ============================================================================

export async function getEventConfig(eventId: string = 'default'): Promise<EventConfig | null> {
  const snap = await getDoc(eventConfigDocRef(eventId));
  log.debug(`getEventConfig [${eventId}] exists:`, snap.exists());
  return snap.exists() ? snap.data() : null;
}

export async function saveEventConfig(
  config: EventConfig,
  eventId: string = 'default'
): Promise<void> {
  log.info(`saveEventConfig [${eventId}]:`, config.pageTitle);
  await setDoc(
    eventConfigDocRef(eventId),
    {
      ...config,
      id: eventId,
      updatedAt: Date.now(),
    },
    { merge: true }
  );
  // Keep EventMeta title/start/end synced if event meta doc exists
  try {
    const metaSnap = await getDoc(eventMetaDocRef(eventId));
    if (metaSnap.exists()) {
      await updateDoc(eventMetaDocRef(eventId), {
        title: config.pageTitle,
        organizationName: config.organizationName,
        startTime: config.startTime ?? null,
        endTime: config.endTime ?? null,
        updatedAt: Date.now(),
      });
    }
  } catch {
    // Non-fatal if meta doc hasn't been created yet
  }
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

export async function getBoardTiles(eventId: string = 'default'): Promise<PackedTilesDoc | null> {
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

export async function saveBoardTiles(
  tilesDoc: PackedTilesDoc,
  eventId: string = 'default'
): Promise<void> {
  log.info(`saveBoardTiles [${eventId}] tiles count: ${Object.keys(tilesDoc.tiles || {}).length}`);
  await setDoc(boardTilesDocRef(eventId), {
    ...tilesDoc,
    eventId,
    updatedAt: Date.now(),
  });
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
  try {
    const metaSnap = await getDoc(eventMetaDocRef(eventId));
    metaExists = metaSnap.exists();
  } catch (err) {
    log.warn(`Could not check EventMeta for [${eventId}] before atomic save:`, err);
  }

  const batch = writeBatch(db);
  batch.set(
    eventConfigDocRef(eventId),
    {
      ...config,
      id: eventId,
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
        status: 'active',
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

export async function importLegacySubmissionsBatch(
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
        status: 'active',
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
};

export function clearBrowserLocalStorage(): void {
  if (typeof window !== 'undefined') {
    localStorage.removeItem('fir_bingo_mock_persona');
    localStorage.removeItem('BINGO_LOG_LEVEL');
  }
}

// ============================================================================
// Teams & Progress
// ============================================================================

export async function getTeam(
  teamId: string,
  eventId: string = 'default'
): Promise<TeamDefinition | null> {
  const snap = await getDoc(teamDocRef(eventId, teamId));
  return snap.exists() ? snap.data() : null;
}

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

export async function deleteTeam(eventId: string, teamId: string): Promise<void> {
  const membersSnap = await getDocs(
    query(eventMembersCollectionRef(eventId), where('teamId', '==', teamId))
  );
  for (const d of membersSnap.docs) {
    await updateDoc(d.ref, { teamId: null, isCaptain: false, updatedAt: Date.now() });
  }
  await deleteDoc(teamDocRef(eventId, teamId));
  try {
    await deleteDoc(teamProgressDocRef(eventId, teamId));
  } catch {
    // Progress doc may not exist yet
  }
}

export async function getTeamProgress(
  teamId: string,
  eventId: string = 'default'
): Promise<TeamProgress | null> {
  const snap = await getDoc(teamProgressDocRef(eventId, teamId));
  return snap.exists() ? snap.data() : null;
}

export function subscribeTeamProgress(
  teamId: string,
  eventId: string = 'default',
  onUpdate: (progress: TeamProgress) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  return onSnapshot(
    teamProgressDocRef(eventId, teamId),
    (snap) => {
      useConnectionStore.getState().recordSync();
      if (snap.exists()) {
        onUpdate(snap.data());
      }
    },
    (err) => {
      log.error(`Error listening to progress for team [${teamId}]:`, err);
      onError?.(err);
    }
  );
}

export async function getTeams(eventId: string = 'default'): Promise<TeamDefinition[]> {
  const snap = await getDocs(teamsCollectionRef(eventId));
  return snap.docs.map((d) => d.data());
}
export const getAllTeams = getTeams;

export async function getAllTeamProgress(eventId: string = 'default'): Promise<TeamProgress[]> {
  const snap = await getDocs(teamProgressCollectionRef(eventId));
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
export const subscribeAllTeams = subscribeTeams;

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

export async function saveTeamProgress(
  progress: TeamProgress,
  eventId: string = 'default'
): Promise<void> {
  await setDoc(teamProgressDocRef(eventId, progress.teamId), progress);
}

// ============================================================================
// Full v1 Submissions Workflow & Progress Aggregation
// ============================================================================

export async function getTeamTileSubmission(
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

export function subscribeTeamSubmissions(
  teamId: string,
  eventId: string = 'default',
  onUpdate: (submissions: Submission[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const q = query(
    submissionsCollectionRef(eventId),
    where('teamId', '==', teamId),
    where('isArchived', '==', false),
    orderBy('submittedAt', 'desc'),
    limit(150)
  );

  return onSnapshot(
    q,
    (snap) => {
      useConnectionStore.getState().recordSync();
      onUpdate(snap.docs.map((d) => d.data()));
    },
    (err) => {
      log.error(`Error listening to submissions for team [${teamId}]:`, err);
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

export interface SaveTeamSubmissionParams {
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

export interface ModerateSubmissionParams {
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
export async function syncTeamProgressFromSubmissions(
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
