import {
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  onSnapshot,
  query,
  where,
  orderBy,
  limit,
  type Unsubscribe,
} from 'firebase/firestore';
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
  leaderboardSummaryDocRef,
} from './converters';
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
  type TileProgressState,
  type EvidenceItem,
  type Submission,
  type SubmissionStatus,
  type SubmissionChange,
  type SubmissionReviewer,
  type LeaderboardSummary,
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

  await saveEventConfig(initialConfig, cleanId);
  await saveBoardTiles(
    {
      eventId: cleanId,
      tiles: {},
      tileOrder: [],
      version: 2,
      updatedAt: now,
    },
    cleanId
  );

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
// Leaderboard Summary
// ============================================================================

export async function getLeaderboardSummary(
  eventId: string = 'default'
): Promise<LeaderboardSummary | null> {
  const snap = await getDoc(leaderboardSummaryDocRef(eventId));
  return snap.exists() ? snap.data() : null;
}

export function subscribeLeaderboardSummary(
  eventId: string = 'default',
  onUpdate: (summary: LeaderboardSummary) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  return onSnapshot(
    leaderboardSummaryDocRef(eventId),
    (snap) => {
      useConnectionStore.getState().recordSync();
      if (snap.exists()) {
        onUpdate(snap.data());
      }
    },
    (err) => {
      log.error('Error listening to leaderboard summary:', err);
      onError?.(err);
    }
  );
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

const formatEvidenceSummary = (items: EvidenceItem[]): string => {
  if (!items || items.length === 0) return 'None';
  return items
    .map((ev, i) => `${ev.label || `Evidence ${i + 1}`}: ${ev.url || '(empty)'}`)
    .join('; ');
};

export function computeSubmissionDiffs(
  prev: Partial<Submission> | null,
  next: {
    status?: SubmissionStatus;
    contributingPlayers?: string[];
    notes?: string | null;
    evidence?: EvidenceItem[];
    adminFeedback?: string | null;
    isArchived?: boolean;
  }
): SubmissionChange[] {
  const diffs: SubmissionChange[] = [];
  if (!prev) {
    diffs.push({ field: 'Status', from: 'N/A', to: next.status || 'submitted' });
    if (next.contributingPlayers?.length) {
      diffs.push({
        field: 'Players',
        from: 'N/A',
        to: next.contributingPlayers.join(', '),
      });
    }
    if (next.evidence?.length) {
      diffs.push({
        field: 'Evidence',
        from: 'N/A',
        to: formatEvidenceSummary(next.evidence),
      });
    }
    if (next.notes) {
      diffs.push({ field: 'Notes', from: 'N/A', to: next.notes });
    }
    return diffs;
  }

  if (next.status !== undefined && next.status !== prev.status) {
    diffs.push({
      field: 'Status',
      from: String(prev.status || ''),
      to: String(next.status),
    });
  }

  if (next.contributingPlayers !== undefined) {
    const oldP = (prev.contributingPlayers || []).join(', ') || 'None';
    const newP = next.contributingPlayers.join(', ') || 'None';
    if (oldP !== newP) {
      diffs.push({ field: 'Players', from: oldP, to: newP });
    }
  }

  if (next.notes !== undefined) {
    const oldN = prev.notes || '';
    const newN = next.notes || '';
    if (oldN !== newN) {
      diffs.push({ field: 'Notes', from: oldN || '(empty)', to: newN || '(empty)' });
    }
  }

  if (next.evidence !== undefined) {
    const oldE = formatEvidenceSummary(prev.evidence || []);
    const newE = formatEvidenceSummary(next.evidence);
    if (oldE !== newE) {
      diffs.push({ field: 'Evidence', from: oldE, to: newE });
    }
  }

  if (next.adminFeedback !== undefined) {
    const oldF = prev.adminFeedback || '';
    const newF = next.adminFeedback || '';
    if (oldF !== newF) {
      diffs.push({
        field: 'AdminFeedback',
        from: oldF || '(none)',
        to: newF || '(cleared)',
      });
    }
  }

  if (next.isArchived !== undefined && next.isArchived !== prev.isArchived) {
    diffs.push({
      field: 'Archived',
      from: String(Boolean(prev.isArchived)),
      to: String(Boolean(next.isArchived)),
    });
  }

  return diffs;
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
}

export async function saveTeamSubmission(params: SaveTeamSubmissionParams): Promise<Submission> {
  const now = Date.now();
  const existing =
    params.existingSubmission ??
    (await getTeamTileSubmission(params.eventId, params.teamId, params.tileId));

  const subId = existing?.id || `${params.teamId}_${params.tileId}_${now.toString(36)}`;
  const cleanEvidence = params.evidence.filter((ev) => ev.url.trim() || ev.label.trim());
  const primaryUrl = cleanEvidence.find((ev) => ev.url.trim())?.url.trim() || null;

  const isCompleting = params.targetStatus === 'submitted';
  const completedAt = isCompleting ? existing?.completedAt || now : null;

  const changes = computeSubmissionDiffs(existing, {
    status: params.targetStatus,
    contributingPlayers: params.contributingPlayers,
    notes: params.notes,
    evidence: cleanEvidence,
    adminFeedback: existing?.status === 'needs_action' && isCompleting ? null : existing?.adminFeedback,
  });

  const action =
    params.actionLabel ||
    (!existing
      ? isCompleting
        ? 'Create Submission'
        : 'Create Draft'
      : existing.status === 'needs_action' && isCompleting
        ? 'Resubmit After Feedback'
        : existing.status === 'submitted' && !isCompleting
          ? 'Revert to Draft'
          : existing.status === 'partially_complete' && isCompleting
            ? 'Submit Draft'
            : 'Update Submission');

  const historyEntry = {
    timestamp: now,
    action,
    actorId: params.actor.uid || params.actor.discordId,
    actorName: params.actor.displayName,
    notes: params.notes || undefined,
    changes,
  };

  const fullSubmission: Submission = {
    id: subId,
    eventId: params.eventId,
    tileId: params.tileId,
    tileName: params.tileName,
    teamId: params.teamId,
    teamName: params.teamName,
    submittedBy: existing?.submittedBy || {
      uid: params.actor.uid,
      discordId: params.actor.discordId,
      displayName: params.actor.displayName,
      avatarUrl: params.actor.avatarUrl ?? null,
    },
    contributingPlayerIds: params.contributingPlayerIds,
    contributingPlayers: params.contributingPlayers,
    evidence: cleanEvidence,
    evidenceUrl: primaryUrl,
    notes: params.notes,
    status: params.targetStatus,
    adminFeedback:
      existing?.status === 'needs_action' && isCompleting ? null : existing?.adminFeedback ?? null,
    reviewedBy: existing?.reviewedBy ?? null,
    reviewedAt: existing?.reviewedAt ?? null,
    submittedAt: existing?.submittedAt || now,
    completedAt,
    isArchived: false,
    history: [...(existing?.history || []), historyEntry],
  };

  await setDoc(submissionDocRef(params.eventId, subId), fullSubmission);
  await syncTeamProgressFromSubmissions(params.eventId, params.teamId);
  await syncLeaderboardSummary(params.eventId);

  log.info(`Saved team submission [${subId}] status=${params.targetStatus}`);
  return fullSubmission;
}

export interface ModerateSubmissionParams {
  submissionId: string;
  eventId: string;
  reviewer: SubmissionReviewer;
  newStatus?: SubmissionStatus;
  feedback?: string | null;
  contributingPlayerIds?: string[];
  contributingPlayers?: string[];
  archive?: boolean;
}

export async function moderateSubmission(params: ModerateSubmissionParams): Promise<Submission> {
  const ref = submissionDocRef(params.eventId, params.submissionId);
  const snap = await getDoc(ref);
  if (!snap.exists()) {
    throw new Error(`Submission ${params.submissionId} not found`);
  }

  const existing = snap.data();
  const now = Date.now();
  const targetStatus = params.newStatus ?? existing.status;
  const nextArchive = params.archive !== undefined ? params.archive : existing.isArchived;
  const nextPlayers = params.contributingPlayers ?? existing.contributingPlayers;
  const nextPlayerIds = params.contributingPlayerIds ?? existing.contributingPlayerIds;
  const nextFeedback =
    targetStatus === 'needs_action'
      ? params.feedback ?? existing.adminFeedback ?? null
      : targetStatus === 'verified'
        ? null
        : params.feedback !== undefined
          ? params.feedback
          : existing.adminFeedback ?? null;

  let nextCompletedAt: number | null = existing.completedAt ?? existing.submittedAt ?? now;
  if (targetStatus === 'partially_complete' || targetStatus === 'needs_action') {
    nextCompletedAt = null;
  } else if (targetStatus === 'verified' && !nextCompletedAt) {
    nextCompletedAt = now;
  }

  const changes = computeSubmissionDiffs(existing, {
    status: targetStatus,
    contributingPlayers: nextPlayers,
    adminFeedback: nextFeedback,
    isArchived: nextArchive,
  });

  const actionName = nextArchive
    ? 'Archive Submission'
    : targetStatus !== existing.status
      ? `Admin: ${targetStatus}`
      : 'Admin Edit';

  const historyEntry = {
    timestamp: now,
    action: actionName,
    actorId: params.reviewer.uid || params.reviewer.discordId,
    actorName: params.reviewer.displayName,
    notes: nextFeedback || undefined,
    changes,
  };

  const updated: Submission = {
    ...existing,
    status: targetStatus,
    adminFeedback: nextFeedback,
    contributingPlayerIds: nextPlayerIds,
    contributingPlayers: nextPlayers,
    reviewedBy: params.reviewer,
    reviewedAt: now,
    completedAt: nextCompletedAt,
    isArchived: nextArchive,
    history: [...(existing.history || []), historyEntry],
  };

  await setDoc(ref, updated);
  await syncTeamProgressFromSubmissions(params.eventId, existing.teamId);
  await syncLeaderboardSummary(params.eventId);

  log.info(`Moderated submission [${params.submissionId}] -> ${targetStatus} (archived=${nextArchive})`);
  return updated;
}

/**
 * Legacy-compatible wrapper for reviewSubmission
 */
export async function reviewSubmission(
  submissionId: string,
  eventId: string = 'default',
  newStatus: SubmissionStatus,
  reviewer: SubmissionReviewer,
  feedback?: string
): Promise<void> {
  await moderateSubmission({
    submissionId,
    eventId,
    newStatus,
    reviewer,
    feedback: feedback ?? null,
  });
}

/**
 * Legacy-compatible wrapper for createSubmission / submitTile
 */
export async function createSubmission(
  submission: Omit<Submission, 'id' | 'submittedAt' | 'history'> & { id?: string }
): Promise<string> {
  const saved = await saveTeamSubmission({
    eventId: submission.eventId || 'default',
    tileId: submission.tileId,
    tileName: submission.tileName || submission.tileId,
    teamId: submission.teamId,
    teamName: submission.teamName || submission.teamId,
    actor: submission.submittedBy,
    contributingPlayerIds: submission.contributingPlayerIds || [],
    contributingPlayers: submission.contributingPlayers || [],
    evidence: submission.evidence || [],
    notes: submission.notes ?? null,
    targetStatus: submission.status === 'partially_complete' ? 'partially_complete' : 'submitted',
  });
  return saved.id;
}
export const submitTile = createSubmission;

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

  const tilesMap = tilesDoc?.tiles || {};
  const scoreOnVerifiedOnly = config?.scoreOnVerifiedOnly ?? true;

  // Keep latest active submission per tileId
  const latestByTile: Record<string, Submission> = {};
  subsSnap.docs.forEach((d) => {
    const sub = d.data();
    const prev = latestByTile[sub.tileId];
    if (!prev || sub.submittedAt >= prev.submittedAt) {
      latestByTile[sub.tileId] = sub;
    }
  });

  const tileStates: Record<string, TileProgressState> = {};
  let totalScore = 0;
  let completedTileCount = 0;
  let lastSubmissionTime: number | null = null;
  let lastVerificationTime: number | null = null;
  let lastCompletionTime: number | null = null;
  let hardTilesCompleted = 0;

  Object.entries(latestByTile).forEach(([tileId, sub]) => {
    const tile = tilesMap[tileId];
    const points = tile?.points ?? 1;
    const isScored = scoreOnVerifiedOnly
      ? sub.status === 'verified'
      : sub.status === 'verified' || sub.status === 'submitted';

    const verifiedAt =
      sub.status === 'verified' ? sub.reviewedAt || sub.completedAt || sub.submittedAt : null;
    const completedAt =
      sub.status === 'verified' || sub.status === 'submitted'
        ? sub.completedAt || sub.submittedAt
        : null;

    tileStates[tileId] = {
      status: sub.status,
      timestamp: sub.submittedAt,
      completedAt,
      verifiedAt,
      verifiedBy: sub.status === 'verified' ? sub.reviewedBy?.displayName || 'Mod' : null,
      playerIds: sub.contributingPlayerIds || [],
      players: sub.contributingPlayers || [],
      pointsAwarded: isScored ? points : 0,
      evidence: sub.evidence || [],
      evidenceUrl: sub.evidenceUrl || sub.evidence?.[0]?.url || null,
      submissionId: sub.id,
      adminFeedback: sub.adminFeedback || null,
    };

    if (!lastSubmissionTime || sub.submittedAt > lastSubmissionTime) {
      lastSubmissionTime = sub.submittedAt;
    }
    if (verifiedAt && (!lastVerificationTime || verifiedAt > lastVerificationTime)) {
      lastVerificationTime = verifiedAt;
    }
    if (isScored) {
      totalScore += points;
      completedTileCount += 1;
      const compTs = scoreOnVerifiedOnly ? verifiedAt || completedAt : completedAt;
      if (compTs && (!lastCompletionTime || compTs > lastCompletionTime)) {
        lastCompletionTime = compTs;
      }
      if (tile?.tier === 'hard' || tile?.tier === 'elite' || tile?.tier === 'master') {
        hardTilesCompleted += 1;
      }
    }
  });

  const progress: TeamProgress = {
    teamId,
    tileStates,
    totalScore,
    completedTileCount,
    lastSubmissionTime,
    lastVerificationTime,
    lastCompletionTime,
    tieBreakers: {
      totalCompletionTimeMs: 0,
      hardTilesCompleted,
      mvpPlayerId: null,
      firstToFinalTileTime: null,
    },
    updatedAt: Date.now(),
  };

  await setDoc(teamProgressDocRef(eventId, teamId), progress);
  return progress;
}

/**
 * Recompute `events/{eventId}/summary/leaderboard` from teams and progress docs.
 */
export async function syncLeaderboardSummary(eventId: string): Promise<LeaderboardSummary> {
  const [teams, progresses] = await Promise.all([
    getTeams(eventId),
    getAllTeamProgress(eventId),
  ]);

  const progressMap = new Map(progresses.map((p) => [p.teamId, p]));

  const entries = teams
    .map((team) => {
      const prog = progressMap.get(team.id);
      return {
        teamId: team.id,
        teamName: team.name,
        color: team.color,
        score: prog?.totalScore ?? 0,
        completedCount: prog?.completedTileCount ?? 0,
        lastCompletionTime: prog?.lastCompletionTime ?? prog?.lastVerificationTime ?? 0,
        lastUpdate: prog?.updatedAt ?? team.updatedAt,
      };
    })
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      if (a.lastCompletionTime === 0 && b.lastCompletionTime === 0) {
        return b.completedCount - a.completedCount;
      }
      if (a.lastCompletionTime === 0) return 1;
      if (b.lastCompletionTime === 0) return -1;
      if (a.lastCompletionTime !== b.lastCompletionTime) {
        return a.lastCompletionTime - b.lastCompletionTime;
      }
      return b.completedCount - a.completedCount;
    })
    .map((e, idx) => ({
      teamId: e.teamId,
      teamName: e.teamName,
      color: e.color,
      score: e.score,
      completedCount: e.completedCount,
      rank: idx + 1,
      lastUpdate: e.lastUpdate,
    }));

  const playerCounts: Record<string, { displayName: string; teamId: string; teamName: string; count: number }> = {};
  teams.forEach((team) => {
    const prog = progressMap.get(team.id);
    if (!prog) return;
    Object.values(prog.tileStates).forEach((ts) => {
      if (ts.pointsAwarded > 0) {
        (ts.players || []).forEach((name) => {
          const key = `${team.id}::${name}`;
          if (!playerCounts[key]) {
            playerCounts[key] = {
              displayName: name,
              teamId: team.id,
              teamName: team.name,
              count: 0,
            };
          }
          playerCounts[key].count += 1;
        });
      }
    });
  });

  const mvpPlayers = Object.entries(playerCounts)
    .sort((a, b) => b[1].count - a[1].count)
    .slice(0, 10)
    .map(([key, val]) => ({
      discordId: key,
      displayName: val.displayName,
      teamId: val.teamId,
      teamName: val.teamName,
      completionsCount: val.count,
    }));

  const summary: LeaderboardSummary = {
    eventId,
    rankings: entries,
    mvpPlayers,
    totalSubmissionsCount: progresses.reduce(
      (acc, p) => acc + Object.keys(p.tileStates || {}).length,
      0
    ),
    updatedAt: Date.now(),
  };

  await setDoc(leaderboardSummaryDocRef(eventId), summary);
  return summary;
}

/**
 * Recalculate all teams' progress docs and leaderboard summary for an event.
 */
export async function recalculateAllEventProgress(eventId: string): Promise<void> {
  const teams = await getTeams(eventId);
  for (const team of teams) {
    await syncTeamProgressFromSubmissions(eventId, team.id);
  }
  await syncLeaderboardSummary(eventId);
  log.info(`Recalculated progress & leaderboard for [${teams.length}] teams in [${eventId}]`);
}
