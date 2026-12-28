import {
  extractDiscordId,
  isValidDiscordSnowflake,
  makeLegacyAccountUid,
  makeUserUid,
  resolveEventAvatarUrl,
  resolveEventDisplayName,
  resolveGlobalDisplayName,
  type DisplayNamePreference,
} from './identity';
import {
  getStartingUnassignedTrim,
  normalizeTeamImageCrop,
  UNASSIGNED_TEAM_COLOR,
  validateTeamColorPair,
} from './teamColors';
import type { TeamIconExpression, TeamImageCrop } from '../types/team';
import type {
  EventConfig,
  EventMember,
  EventRole,
  EventStatus,
  ScoreAdjustment,
  Submission,
  TeamDefinition,
  TeamRosterMember,
  UserProfile,
} from '../types';
import {
  planTeamProgressReset,
  type ProgressResetWritePlan,
  type ResetActor,
  type ResetCleanupMode,
} from './progressReset';

export interface EventIdentityConfig {
  discordGuildId?: string | null;
  displayNamePreference?: DisplayNamePreference;
}

export function extractEventIdentityConfig(
  config?: Pick<EventConfig, 'discordGuildId' | 'displayNamePreference'> | null
): EventIdentityConfig {
  return {
    discordGuildId: config?.discordGuildId ?? null,
    displayNamePreference: config?.displayNamePreference === 'admin' ? 'admin' : 'discord',
  };
}

export function resolveMemberSnapshot(params: {
  user: UserProfile;
  adminName?: string | null;
  forceAdminName?: boolean;
  eventConfig?: EventIdentityConfig | null;
}): { displayName: string; avatarUrl: string | null } {
  const { user, adminName = null, forceAdminName = false, eventConfig } = params;

  if (user.isLegacyAccount) {
    return {
      displayName: adminName?.trim() || user.displayName,
      avatarUrl: user.avatarUrl ?? null,
    };
  }

  const displayName = resolveEventDisplayName({
    discordId: user.discordId,
    discordDisplayName: user.discordDisplayName,
    discordUsername: user.discordUsername,
    username: user.username,
    avatarUrl: user.avatarUrl,
    discordGuildProfiles: user.discordGuildProfiles,
    eventGuildId: eventConfig?.discordGuildId ?? null,
    adminName,
    forceAdminName,
    preference: eventConfig?.displayNamePreference ?? 'discord',
  });

  const avatarUrl = resolveEventAvatarUrl({
    avatarUrl: user.avatarUrl,
    discordGuildProfiles: user.discordGuildProfiles,
    eventGuildId: eventConfig?.discordGuildId ?? null,
  });

  return { displayName, avatarUrl };
}

function sortRoster(roster: TeamRosterMember[]): TeamRosterMember[] {
  return [...roster].sort((a, b) => {
    if (a.isCaptain !== b.isCaptain) return a.isCaptain ? -1 : 1;
    return a.displayName.localeCompare(b.displayName, undefined, {
      numeric: true,
      sensitivity: 'base',
    });
  });
}

function resolveSummaryCaptain(
  roster: TeamRosterMember[],
  preferredCaptainId?: string | null
): { captainId: string | null; captainName: string | null } {
  const cap =
    (preferredCaptainId
      ? roster.find((r) => r.isCaptain && r.uid === preferredCaptainId)
      : undefined) ??
    roster.find((r) => r.isCaptain) ??
    null;
  return {
    captainId: cap?.uid ?? null,
    captainName: cap?.displayName ?? null,
  };
}

/**
 * Returns display names of all captains on a team, honoring multi-captain roster
 * flags, legacy `captainId` summary matching, and `captainName`-only fallbacks.
 */
export function getTeamCaptainNames(
  team: Pick<TeamDefinition, 'roster' | 'captainId' | 'captainName'>
): string[] {
  const seen = new Set<string>();
  const names: string[] = [];
  for (const member of team.roster ?? []) {
    const isCap = Boolean(
      member.isCaptain || (team.captainId && member.uid === team.captainId)
    );
    if (!isCap || seen.has(member.uid)) continue;
    const label = (member.displayName || '').trim();
    if (!label) continue;
    seen.add(member.uid);
    names.push(label);
  }
  if (names.length > 0) return names;
  const fallback = (team.captainName || '').trim();
  return fallback ? [fallback] : [];
}

export interface RebuiltTeamRoster {
  roster: TeamRosterMember[];
  members: string[];
  captainId: string | null;
  captainName: string | null;
  votedMvpIds: string[];
}

/**
 * Canonical team roster rebuild from event member docs.
 * Sorts captains first then `numeric: true, sensitivity: 'base'`, prunes invalid
 * `votedMvpIds`, and resolves `hasLoggedIn` using:
 *   1. `isLegacyAccount` (`legacy_*`) -> `false`
 *   2. `usersByUid` (when known) -> `Boolean(user.hasLoggedIn)`
 *   3. `previousRosterByUid` (when known) -> `Boolean(prev.hasLoggedIn)`
 *   4. Otherwise -> `false` (conservative for unknown pre-join stubs)
 */
export function rebuildTeamRosterFromMembers(params: {
  teamId: string;
  members: Iterable<EventMember>;
  existingVotedMvpIds?: string[];
  preferredCaptainId?: string | null;
  usersByUid?: ReadonlyMap<
    string,
    Pick<UserProfile, 'uid' | 'hasLoggedIn' | 'isLegacyAccount'>
  >;
  previousRosterByUid?: ReadonlyMap<
    string,
    Pick<TeamRosterMember, 'uid' | 'hasLoggedIn'>
  >;
}): RebuiltTeamRoster {
  const {
    teamId,
    existingVotedMvpIds = [],
    preferredCaptainId,
    usersByUid,
    previousRosterByUid,
  } = params;

  const entries: TeamRosterMember[] = [];
  for (const m of params.members) {
    if (m.teamId !== teamId) continue;
    const knownUser = usersByUid?.get(m.uid);
    const isLegacy = Boolean(knownUser?.isLegacyAccount) || m.uid.startsWith('legacy_');
    const prevEntry = previousRosterByUid?.get(m.uid);
    const hasLoggedIn = isLegacy
      ? false
      : knownUser !== undefined
        ? Boolean(knownUser.hasLoggedIn)
        : prevEntry !== undefined
          ? Boolean(prevEntry.hasLoggedIn)
          : false;
    const displayName = m.displayName || m.adminName || m.discordId || m.uid;
    entries.push({
      uid: m.uid,
      discordId: m.discordId,
      displayName,
      avatarUrl: m.avatarUrl ?? null,
      isCaptain: Boolean(m.isCaptain),
      isLegacyAccount: isLegacy,
      hasLoggedIn,
    });
  }

  const roster = sortRoster(entries);
  const memberNames = roster.map((r) => r.displayName.trim()).filter(Boolean);
  const summaryCaptain = resolveSummaryCaptain(roster, preferredCaptainId);
  const rosterUidSet = new Set(roster.map((r) => r.uid));
  const votedMvpIds = existingVotedMvpIds.filter((uid) => rosterUidSet.has(uid));

  return {
    roster,
    members: memberNames,
    captainId: summaryCaptain.captainId,
    captainName: summaryCaptain.captainName,
    votedMvpIds,
  };
}

// ============================================================================
// Pure Entity Builders
// ============================================================================

export function buildPreJoinUserStub(params: {
  discordId: string;
  createdForEventId: string;
  isSiteAdmin?: boolean;
  now?: number;
}): UserProfile {
  const cleanId = extractDiscordId(params.discordId);
  const uid = makeUserUid(cleanId);
  const now = params.now ?? Date.now();

  return {
    uid,
    discordId: cleanId,
    isLegacyAccount: false,
    hasLoggedIn: false,
    isSiteAdmin: Boolean(params.isSiteAdmin),
    discordUsername: null,
    discordDisplayName: null,
    discordGuildProfiles: {},
    username: '',
    displayName: resolveGlobalDisplayName({ discordId: cleanId }),
    avatarUrl: null,
    privilegedViewMode: 'competitor',
    createdForEventId: params.createdForEventId,
    createdAt: now,
    updatedAt: now,
  };
}

export function buildLegacyUserStub(params: {
  rawName: string;
  eventId: string;
  now?: number;
}): UserProfile {
  const cleanName = params.rawName.trim() || 'Legacy Player';
  const uid = makeLegacyAccountUid(cleanName);
  const now = params.now ?? Date.now();

  return {
    uid,
    discordId: uid,
    isLegacyAccount: true,
    hasLoggedIn: false,
    isSiteAdmin: false,
    discordUsername: null,
    discordDisplayName: null,
    discordGuildProfiles: {},
    username: '',
    displayName: cleanName,
    avatarUrl: null,
    privilegedViewMode: 'competitor',
    createdForEventId: params.eventId,
    createdAt: now,
    updatedAt: now,
  };
}

export function buildNewTeam(params: {
  id: string;
  name: string;
  existingTeamCount: number;
  primaryColor?: string | null;
  secondaryColor?: string | null;
  iconUrl?: string | null;
  bannerUrl?: string | null;
  now?: number;
}): TeamDefinition {
  const now = params.now ?? Date.now();
  const primaryColor = params.primaryColor ?? null;
  const secondaryColor =
    params.secondaryColor !== undefined
      ? params.secondaryColor
      : primaryColor ?? getStartingUnassignedTrim(params.existingTeamCount);

  return {
    id: params.id,
    name: params.name.trim() || params.id,
    primaryColor,
    secondaryColor,
    color: primaryColor ?? UNASSIGNED_TEAM_COLOR,
    captainId: null,
    captainName: null,
    iconUrl: params.iconUrl?.trim() || null,
    bannerUrl: params.bannerUrl?.trim() || null,
    members: [],
    roster: [],
    votedMvpIds: [],
    createdAt: now,
    updatedAt: now,
  };
}

// ============================================================================
// Pure Roster & Branding Planners
// ============================================================================

export interface TeamAssignmentPlan {
  nextMember: EventMember;
  nextOldTeam: TeamDefinition | null;
  nextNewTeam: TeamDefinition | null;
}

export function planTeamAssignment(params: {
  eventId: string;
  user: UserProfile;
  existingMember: EventMember | null;
  oldTeam: TeamDefinition | null;
  newTeam: TeamDefinition | null;
  targetTeamId: string | null;
  isCaptain: boolean;
  eventConfig?: EventIdentityConfig | null;
  roleOverride?: EventRole;
  adminNameOverride?: string | null;
  forceAdminNameOverride?: boolean;
  now?: number;
}): TeamAssignmentPlan {
  const now = params.now ?? Date.now();
  const {
    eventId,
    user,
    existingMember,
    oldTeam,
    newTeam,
    targetTeamId,
    eventConfig,
  } = params;

  const effectiveCaptain = Boolean(targetTeamId && isCaptainValue(params.isCaptain));
  const adminName =
    params.adminNameOverride !== undefined
      ? params.adminNameOverride?.trim() || null
      : existingMember?.adminName ?? null;
  const forceAdminName =
    params.forceAdminNameOverride !== undefined
      ? Boolean(params.forceAdminNameOverride)
      : Boolean(existingMember?.forceAdminName);
  const role: EventRole = params.roleOverride ?? existingMember?.role ?? 'player';

  const { displayName, avatarUrl } = resolveMemberSnapshot({
    user,
    adminName,
    forceAdminName,
    eventConfig,
  });

  const nextMember: EventMember = {
    uid: user.uid,
    discordId: user.discordId,
    eventId,
    role,
    teamId: targetTeamId,
    isCaptain: effectiveCaptain,
    adminName,
    forceAdminName,
    displayName,
    avatarUrl,
    updatedAt: now,
  };

  let nextOldTeam: TeamDefinition | null = null;
  const oldTeamId = existingMember?.teamId ?? null;
  if (oldTeam && oldTeamId && oldTeamId !== targetTeamId && oldTeam.id === oldTeamId) {
    const filteredRoster = sortRoster(oldTeam.roster.filter((r) => r.uid !== user.uid));
    const oldSummary = resolveSummaryCaptain(filteredRoster, oldTeam.captainId);
    nextOldTeam = {
      ...oldTeam,
      roster: filteredRoster,
      members: filteredRoster.map((r) => r.displayName),
      votedMvpIds: (oldTeam.votedMvpIds || []).filter((id) => id !== user.uid),
      captainId: oldSummary.captainId,
      captainName: oldSummary.captainName,
      updatedAt: now,
    };
  }

  let nextNewTeam: TeamDefinition | null = null;

  if (targetTeamId && newTeam && newTeam.id === targetTeamId) {
    const entry: TeamRosterMember = {
      uid: user.uid,
      discordId: user.discordId,
      displayName,
      avatarUrl,
      isCaptain: effectiveCaptain,
      isLegacyAccount: user.isLegacyAccount,
      hasLoggedIn: user.hasLoggedIn,
    };

    let roster = newTeam.roster.filter((r) => r.uid !== user.uid);
    roster.push(entry);
    roster = sortRoster(roster);

    const newSummary = resolveSummaryCaptain(roster, newTeam.captainId);

    nextNewTeam = {
      ...newTeam,
      roster,
      members: roster.map((r) => r.displayName),
      captainId: newSummary.captainId,
      captainName: newSummary.captainName,
      updatedAt: now,
    };
  }

  return {
    nextMember,
    nextOldTeam,
    nextNewTeam,
  };
}

function isCaptainValue(flag: boolean): boolean {
  return Boolean(flag);
}

export interface RemoveMemberPlan {
  nextMember: EventMember | null;
  nextTeam: TeamDefinition | null;
}

export function planRemoveMemberFromTeam(params: {
  uid: string;
  existingMember: EventMember | null;
  team: TeamDefinition | null;
  now?: number;
}): RemoveMemberPlan {
  const now = params.now ?? Date.now();
  const { uid, existingMember, team } = params;

  const nextMember: EventMember | null = existingMember
    ? {
        ...existingMember,
        teamId: null,
        isCaptain: false,
        updatedAt: now,
      }
    : null;

  let nextTeam: TeamDefinition | null = null;
  if (team) {
    const filteredRoster = sortRoster(team.roster.filter((r) => r.uid !== uid));
    const summary = resolveSummaryCaptain(filteredRoster, team.captainId);
    nextTeam = {
      ...team,
      roster: filteredRoster,
      members: filteredRoster.map((r) => r.displayName),
      votedMvpIds: (team.votedMvpIds || []).filter((id) => id !== uid),
      captainId: summary.captainId,
      captainName: summary.captainName,
      updatedAt: now,
    };
  }

  return { nextMember, nextTeam };
}

export interface MemberIdentityUpdatePlan {
  nextMember: EventMember;
  nextTeam: TeamDefinition | null;
}

export function planMemberIdentityUpdate(params: {
  user: UserProfile;
  existingMember: EventMember;
  team: TeamDefinition | null;
  eventConfig?: EventIdentityConfig | null;
  adminName?: string | null;
  forceAdminName?: boolean;
  now?: number;
}): MemberIdentityUpdatePlan {
  const now = params.now ?? Date.now();
  const { user, existingMember, team, eventConfig } = params;

  const nextAdminName =
    params.adminName !== undefined
      ? params.adminName?.trim() || null
      : existingMember.adminName ?? null;
  const nextForce =
    params.forceAdminName !== undefined
      ? Boolean(params.forceAdminName)
      : Boolean(existingMember.forceAdminName);

  const { displayName, avatarUrl } = resolveMemberSnapshot({
    user,
    adminName: nextAdminName,
    forceAdminName: nextForce,
    eventConfig,
  });

  const nextMember: EventMember = {
    ...existingMember,
    adminName: nextAdminName,
    forceAdminName: nextForce,
    displayName,
    avatarUrl,
    updatedAt: now,
  };

  let nextTeam: TeamDefinition | null = null;
  if (team && existingMember.teamId === team.id) {
    const updatedRoster = sortRoster(
      team.roster.map((r) =>
        r.uid === user.uid
          ? {
              ...r,
              displayName,
              avatarUrl,
              hasLoggedIn: user.hasLoggedIn,
            }
          : r
      )
    );
    nextTeam = {
      ...team,
      roster: updatedRoster,
      members: updatedRoster.map((r) => r.displayName),
      captainName: team.captainId === user.uid ? displayName : team.captainName,
      updatedAt: now,
    };
  }

  return { nextMember, nextTeam };
}

export const DEFAULT_EXEMPT_TEAM_ICON: TeamIconExpression = 'classic';

export interface ClaimedTeamIconInfo {
  teamId: string;
  teamName: string;
}

/**
 * Returns a map of non-`classic` default team icon presets currently claimed by other teams.
 * Teams with a custom `iconUrl` never hold a claim on a preset icon.
 */
export function getClaimedTeamIconMap(
  existingTeams: ReadonlyArray<
    Pick<TeamDefinition, 'id' | 'name' | 'iconUrl' | 'iconExpression'>
  >,
  excludeTeamId?: string | null
): Map<TeamIconExpression, ClaimedTeamIconInfo> {
  const map = new Map<TeamIconExpression, ClaimedTeamIconInfo>();
  for (const t of existingTeams) {
    if (excludeTeamId && t.id === excludeTeamId) continue;
    if (t.iconUrl?.trim()) continue;
    const expr = t.iconExpression;
    if (!expr || expr === DEFAULT_EXEMPT_TEAM_ICON) continue;
    if (!map.has(expr)) {
      map.set(expr, { teamId: t.id, teamName: t.name });
    }
  }
  return map;
}

/**
 * Enforces hard uniqueness on non-`classic` default team icons.
 * When a custom `iconUrl` is active, automatically resets `iconExpression` to `'classic'`
 * so the previous preset is immediately released for other teams.
 */
export function validateTeamIconExpression(params: {
  iconExpression: TeamIconExpression | null;
  iconUrl: string | null;
  existingTeams: ReadonlyArray<
    Pick<TeamDefinition, 'id' | 'name' | 'iconUrl' | 'iconExpression'>
  >;
  excludeTeamId?: string | null;
}): TeamIconExpression | null {
  if (params.iconUrl?.trim()) {
    return DEFAULT_EXEMPT_TEAM_ICON;
  }
  if (!params.iconExpression || params.iconExpression === DEFAULT_EXEMPT_TEAM_ICON) {
    return params.iconExpression;
  }
  const claimed = getClaimedTeamIconMap(params.existingTeams, params.excludeTeamId);
  const owner = claimed.get(params.iconExpression);
  if (owner) {
    throw new Error(
      `Default icon "${params.iconExpression}" is already used by ${owner.teamName}. Choose another icon or Classic.`
    );
  }
  return params.iconExpression;
}

export interface TeamBrandingUpdateInput {
  name?: string;
  primaryColor?: string | null;
  secondaryColor?: string | null;
  iconUrl?: string | null;
  iconExpression?: TeamIconExpression | null;
  bannerUrl?: string | null;
  iconCrop?: TeamImageCrop | null;
  bannerCrop?: TeamImageCrop | null;
  votedMvpIds?: string[];
}

export function planTeamBrandingUpdate(params: {
  team: TeamDefinition;
  existingTeams: TeamDefinition[];
  updates: TeamBrandingUpdateInput;
  now?: number;
}): TeamDefinition {
  const now = params.now ?? Date.now();
  const { team, existingTeams, updates } = params;

  const nextName =
    updates.name !== undefined ? updates.name.trim() || team.name : team.name;
  const rawPrimary =
    updates.primaryColor !== undefined ? updates.primaryColor : team.primaryColor;
  const rawSecondary =
    updates.secondaryColor !== undefined ? updates.secondaryColor : team.secondaryColor;

  const validatedColors = validateTeamColorPair({
    primaryColor: rawPrimary ?? null,
    secondaryColor: rawSecondary ?? null,
    existingTeams,
    excludeTeamId: team.id,
  });

  const nextIconUrl =
    updates.iconUrl !== undefined ? updates.iconUrl?.trim() || null : team.iconUrl ?? null;
  const rawIconExpression: TeamIconExpression | null = nextIconUrl
    ? DEFAULT_EXEMPT_TEAM_ICON
    : updates.iconExpression !== undefined
      ? updates.iconExpression ?? null
      : team.iconExpression ?? null;
  const nextIconExpression = validateTeamIconExpression({
    iconExpression: rawIconExpression,
    iconUrl: nextIconUrl,
    existingTeams,
    excludeTeamId: team.id,
  });
  const nextBannerUrl =
    updates.bannerUrl !== undefined ? updates.bannerUrl?.trim() || null : team.bannerUrl ?? null;

  const rawIconCrop = !nextIconUrl
    ? undefined
    : updates.iconCrop !== undefined
      ? updates.iconCrop
      : team.iconCrop;
  const nextIconCrop = normalizeTeamImageCrop(rawIconCrop);

  const rawBannerCrop = !nextBannerUrl
    ? undefined
    : updates.bannerCrop !== undefined
      ? updates.bannerCrop
      : team.bannerCrop;
  const nextBannerCrop = normalizeTeamImageCrop(rawBannerCrop);

  let nextVotedMvpIds = team.votedMvpIds ?? [];
  if (updates.votedMvpIds !== undefined) {
    const rosterUidSet = new Set(team.roster.map((r) => r.uid));
    const deduped: string[] = [];
    const seen = new Set<string>();
    for (const rawId of updates.votedMvpIds) {
      const cleanId = rawId.trim();
      if (!cleanId || seen.has(cleanId)) continue;
      if (rosterUidSet.size > 0 && !rosterUidSet.has(cleanId)) continue;
      seen.add(cleanId);
      deduped.push(cleanId);
      if (deduped.length >= 20) break;
    }
    nextVotedMvpIds = deduped;
  }

  const nextTeam: TeamDefinition = {
    ...team,
    name: nextName,
    primaryColor: validatedColors.primaryColor,
    secondaryColor: validatedColors.secondaryColor,
    color: validatedColors.color,
    iconUrl: nextIconUrl,
    bannerUrl: nextBannerUrl,
    votedMvpIds: nextVotedMvpIds,
    updatedAt: now,
  };

  if (nextIconExpression) {
    nextTeam.iconExpression = nextIconExpression;
  } else if (updates.iconExpression === null) {
    delete nextTeam.iconExpression;
  }

  if (nextIconCrop) {
    nextTeam.iconCrop = nextIconCrop;
  } else {
    delete nextTeam.iconCrop;
  }

  if (nextBannerCrop) {
    nextTeam.bannerCrop = nextBannerCrop;
  } else {
    delete nextTeam.bannerCrop;
  }

  return nextTeam;
}

// ============================================================================
// Roster Store Seam & Deep Service
// ============================================================================

export interface RosterPreRegisterParams {
  eventId: string;
  discordId: string;
  adminName?: string | null;
  forceAdminName?: boolean;
  role?: EventRole;
  teamId?: string | null;
  isCaptain?: boolean;
  eventConfig?: EventIdentityConfig | null;
}

export interface RosterAssignParams {
  eventId: string;
  user?: UserProfile;
  uid?: string;
  fallbackMember?: EventMember | null;
  teamId: string | null;
  isCaptain?: boolean;
  eventConfig?: EventIdentityConfig | null;
}

export interface RosterMemberRoleParams {
  eventId: string;
  user?: UserProfile;
  uid?: string;
  fallbackMember?: EventMember | null;
  role: EventRole;
  eventConfig?: EventIdentityConfig | null;
}

export interface RosterMemberIdentityParams {
  eventId: string;
  uid: string;
  adminName?: string | null;
  forceAdminName?: boolean;
  eventConfig?: EventIdentityConfig | null;
}

export interface RosterCreateTeamParams {
  eventId: string;
  id: string;
  name: string;
  primaryColor?: string | null;
  secondaryColor?: string | null;
  iconUrl?: string | null;
  bannerUrl?: string | null;
}

export interface RosterUpdateBrandingParams {
  eventId: string;
  teamId: string;
  updates: TeamBrandingUpdateInput;
}

export interface DeleteTeamCleanupOptions {
  mode?: ResetCleanupMode;
  actor?: ResetActor;
  eventStatus?: EventStatus;
}

export interface RosterTransaction {
  getMember(eventId: string, uid: string): Promise<EventMember | null>;
  setMember(eventId: string, member: EventMember): void;
  deleteMember(eventId: string, uid: string): void;
  getTeam(eventId: string, teamId: string): Promise<TeamDefinition | null>;
  setTeam(eventId: string, team: TeamDefinition): void;
}

export interface RosterStore {
  getUserProfile(uid: string): Promise<UserProfile | null>;
  saveUserProfile(user: UserProfile): Promise<void>;
  listTeamIds(eventId: string): Promise<string[]>;
  runTransaction<T>(fn: (tx: RosterTransaction) => Promise<T>): Promise<T>;
  getEventStatus(eventId: string): Promise<EventStatus>;
  listTeamMemberUids(eventId: string, teamId: string): Promise<string[]>;
  listTeamSubmissions(eventId: string, teamId: string): Promise<Submission[]>;
  listTeamAdjustments(eventId: string, teamId: string): Promise<ScoreAdjustment[]>;
  commitTeamDeletion(
    eventId: string,
    teamId: string,
    params: {
      memberUids: string[];
      resetPlan: ProgressResetWritePlan;
      now: number;
    }
  ): Promise<void>;
}

export interface RosterService {
  preRegisterAndAssignMember(params: RosterPreRegisterParams): Promise<UserProfile>;
  assignUserToTeam(params: RosterAssignParams): Promise<EventMember>;
  removeUserFromTeam(eventId: string, uid: string): Promise<void>;
  removeMemberFromEvent(eventId: string, uid: string): Promise<void>;
  updateEventMemberRole(params: RosterMemberRoleParams): Promise<EventMember>;
  updateEventMemberIdentity(params: RosterMemberIdentityParams): Promise<EventMember>;
  createTeam(params: RosterCreateTeamParams): Promise<TeamDefinition>;
  updateTeamBranding(params: RosterUpdateBrandingParams): Promise<TeamDefinition>;
  deleteTeam(
    eventId: string,
    teamId: string,
    options?: DeleteTeamCleanupOptions
  ): Promise<void>;
}

export function createRosterService(
  store: RosterStore,
  nowFn: () => number = () => Date.now()
): RosterService {
  const resolveTargetUser = async (params: {
    user?: UserProfile;
    uid?: string;
    fallbackMember?: EventMember | null;
  }): Promise<UserProfile> => {
    if (params.user) return params.user;
    const targetUid = params.uid || params.fallbackMember?.uid;
    if (!targetUid) {
      throw new Error('Either a UserProfile or a target uid is required.');
    }
    const fetched = await store.getUserProfile(targetUid);
    if (fetched) return fetched;
    if (params.fallbackMember) {
      return buildFallbackUserForEventMember(params.fallbackMember);
    }
    throw new Error(`User [${targetUid}] not found`);
  };

  const runTeamAssignment = async (params: {
    eventId: string;
    user: UserProfile;
    targetTeamId: string | null;
    isCaptain: boolean;
    eventConfig?: EventIdentityConfig | null;
    roleOverride?: EventRole;
    adminNameOverride?: string | null;
    forceAdminNameOverride?: boolean;
  }): Promise<EventMember> => {
    const {
      eventId,
      user,
      targetTeamId,
      isCaptain,
      eventConfig,
      roleOverride,
      adminNameOverride,
      forceAdminNameOverride,
    } = params;

    return store.runTransaction(async (tx) => {
      // Perform ALL reads before ANY writes (Firestore transaction invariant).
      const existingMember = await tx.getMember(eventId, user.uid);
      const oldTeamId = existingMember?.teamId ?? null;

      const oldTeam =
        oldTeamId && oldTeamId !== targetTeamId
          ? await tx.getTeam(eventId, oldTeamId)
          : null;
      const newTeam = targetTeamId ? await tx.getTeam(eventId, targetTeamId) : null;

      const plan = planTeamAssignment({
        eventId,
        user,
        existingMember,
        oldTeam,
        newTeam,
        targetTeamId,
        isCaptain: Boolean(targetTeamId && isCaptain),
        eventConfig,
        roleOverride,
        adminNameOverride,
        forceAdminNameOverride,
        now: nowFn(),
      });

      tx.setMember(eventId, plan.nextMember);
      if (plan.nextOldTeam) {
        tx.setTeam(eventId, plan.nextOldTeam);
      }
      if (plan.nextNewTeam) {
        tx.setTeam(eventId, plan.nextNewTeam);
      }

      return plan.nextMember;
    });
  };

  return {
    async preRegisterAndAssignMember(params) {
      const cleanId = extractDiscordId(params.discordId);
      const uid = makeUserUid(cleanId);
      let user = await store.getUserProfile(uid);
      if (!user) {
        user = buildPreJoinUserStub({
          discordId: cleanId,
          createdForEventId: params.eventId,
          now: nowFn(),
        });
        await store.saveUserProfile(user);
      }

      await runTeamAssignment({
        eventId: params.eventId,
        user,
        targetTeamId: params.teamId ?? null,
        isCaptain: Boolean(params.teamId && params.isCaptain),
        eventConfig: params.eventConfig,
        roleOverride: params.role,
        adminNameOverride: params.adminName,
        forceAdminNameOverride: params.forceAdminName,
      });

      return user;
    },

    async assignUserToTeam(params) {
      const user = await resolveTargetUser(params);
      return runTeamAssignment({
        eventId: params.eventId,
        user,
        targetTeamId: params.teamId,
        isCaptain: Boolean(params.teamId && params.isCaptain),
        eventConfig: params.eventConfig,
      });
    },

    async removeUserFromTeam(eventId, uid) {
      await store.runTransaction(async (tx) => {
        const existingMember = await tx.getMember(eventId, uid);
        const effectiveTeamId = existingMember?.teamId ?? null;
        const team = effectiveTeamId ? await tx.getTeam(eventId, effectiveTeamId) : null;

        const plan = planRemoveMemberFromTeam({
          uid,
          existingMember,
          team,
          now: nowFn(),
        });
        if (plan.nextMember) {
          tx.setMember(eventId, plan.nextMember);
        }
        if (plan.nextTeam) {
          tx.setTeam(eventId, plan.nextTeam);
        }
      });
    },

    async removeMemberFromEvent(eventId, uid) {
      await store.runTransaction(async (tx) => {
        const existingMember = await tx.getMember(eventId, uid);
        if (!existingMember) return;
        const effectiveTeamId = existingMember.teamId ?? null;
        const team = effectiveTeamId ? await tx.getTeam(eventId, effectiveTeamId) : null;

        const plan = planRemoveMemberFromTeam({
          uid,
          existingMember,
          team,
          now: nowFn(),
        });
        if (plan.nextTeam) {
          tx.setTeam(eventId, plan.nextTeam);
        }
        tx.deleteMember(eventId, uid);
      });
    },

    async updateEventMemberRole(params) {
      const user = await resolveTargetUser(params);
      return store.runTransaction(async (tx) => {
        const existing = await tx.getMember(params.eventId, user.uid);
        const { displayName, avatarUrl } = resolveMemberSnapshot({
          user,
          adminName: existing?.adminName ?? null,
          forceAdminName: Boolean(existing?.forceAdminName),
          eventConfig: params.eventConfig,
        });

        const updated: EventMember = {
          uid: user.uid,
          discordId: user.discordId,
          eventId: params.eventId,
          role: params.role,
          teamId: existing?.teamId ?? null,
          isCaptain: existing?.isCaptain ?? false,
          adminName: existing?.adminName ?? null,
          forceAdminName: Boolean(existing?.forceAdminName),
          displayName,
          avatarUrl,
          updatedAt: nowFn(),
        };
        tx.setMember(params.eventId, updated);
        return updated;
      });
    },

    async updateEventMemberIdentity(params) {
      const user = await store.getUserProfile(params.uid);
      if (!user) throw new Error(`User [${params.uid}] not found`);

      return store.runTransaction(async (tx) => {
        const existingMember = await tx.getMember(params.eventId, params.uid);
        if (!existingMember) {
          throw new Error(`Member [${params.uid}] not found in event [${params.eventId}]`);
        }
        const effectiveTeamId = existingMember.teamId ?? null;
        const team = effectiveTeamId ? await tx.getTeam(params.eventId, effectiveTeamId) : null;

        const plan = planMemberIdentityUpdate({
          user,
          existingMember,
          team,
          eventConfig: params.eventConfig,
          adminName: params.adminName,
          forceAdminName: params.forceAdminName,
          now: nowFn(),
        });
        tx.setMember(params.eventId, plan.nextMember);
        if (plan.nextTeam) {
          tx.setTeam(params.eventId, plan.nextTeam);
        }
        return plan.nextMember;
      });
    },

    async createTeam(params) {
      const existingIds = await store.listTeamIds(params.eventId);
      return store.runTransaction(async (tx) => {
        const target = await tx.getTeam(params.eventId, params.id);
        if (target) {
          throw new Error(`Team "${params.id}" already exists.`);
        }

        const otherTeams = await Promise.all(
          existingIds
            .filter((id) => id !== params.id)
            .map((id) => tx.getTeam(params.eventId, id))
        );
        const existingTeams = otherTeams.filter((t): t is TeamDefinition => t !== null);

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
          now: nowFn(),
        });
        tx.setTeam(params.eventId, team);
        return team;
      });
    },

    async updateTeamBranding(params) {
      const isColorChange =
        'primaryColor' in params.updates || 'secondaryColor' in params.updates;
      const isClearingIconUrl =
        'iconUrl' in params.updates && !params.updates.iconUrl?.trim();
      const isClaimingNonClassicIcon =
        'iconExpression' in params.updates &&
        params.updates.iconExpression !== null &&
        params.updates.iconExpression !== undefined &&
        params.updates.iconExpression !== DEFAULT_EXEMPT_TEAM_ICON;
      const needsCrossTeamCheck =
        isColorChange || isClaimingNonClassicIcon || isClearingIconUrl;

      if (!needsCrossTeamCheck) {
        return store.runTransaction(async (tx) => {
          const team = await tx.getTeam(params.eventId, params.teamId);
          if (!team) {
            throw new Error(`Team "${params.teamId}" not found.`);
          }
          const updated = planTeamBrandingUpdate({
            team,
            existingTeams: [team],
            updates: params.updates,
            now: nowFn(),
          });
          tx.setTeam(params.eventId, updated);
          return updated;
        });
      }

      const teamIds = await store.listTeamIds(params.eventId);
      const allIds = Array.from(new Set([...teamIds, params.teamId]));

      return store.runTransaction(async (tx) => {
        const fetched = await Promise.all(
          allIds.map((id) => tx.getTeam(params.eventId, id))
        );
        const existingTeams = fetched.filter((t): t is TeamDefinition => t !== null);
        const team = existingTeams.find((t) => t.id === params.teamId);
        if (!team) {
          throw new Error(`Team "${params.teamId}" not found.`);
        }

        const updated = planTeamBrandingUpdate({
          team,
          existingTeams,
          updates: params.updates,
          now: nowFn(),
        });
        tx.setTeam(params.eventId, updated);
        return updated;
      });
    },

    async deleteTeam(eventId, teamId, options) {
      const [memberUids, submissions, adjustments, eventStatus] = await Promise.all([
        store.listTeamMemberUids(eventId, teamId),
        store.listTeamSubmissions(eventId, teamId),
        store.listTeamAdjustments(eventId, teamId),
        options?.eventStatus
          ? Promise.resolve(options.eventStatus)
          : store.getEventStatus(eventId),
      ]);

      const mode = options?.mode ?? 'archive';
      const actor = options?.actor ?? {
        uid: 'system',
        discordId: 'system',
        displayName: 'Event Admin',
      };
      const now = nowFn();

      const resetPlan = planTeamProgressReset({
        teamId,
        eventStatus,
        mode,
        actor,
        submissions,
        adjustments,
        reason: `Team "${teamId}" deleted by Event Admin.`,
        now,
      });

      await store.commitTeamDeletion(eventId, teamId, {
        memberUids,
        resetPlan,
        now,
      });
    },
  };
}

// ============================================================================
// Pure Event Member Search & Add-Input Classification Helpers
// ============================================================================

const rosterSearchCollator = new Intl.Collator(undefined, {
  numeric: true,
  sensitivity: 'base',
});

/**
 * Filters existing Discord-linked accounts that are not yet registered in the current event.
 * Excludes legacy accounts and pre-join stubs (which have no global Discord profile to display).
 */
export function filterAddableDiscordUsers(params: {
  users: UserProfile[];
  existingMemberUids: Set<string>;
  query: string;
  eventGuildId?: string | null;
  limit?: number;
}): UserProfile[] {
  const { users, existingMemberUids, query, eventGuildId, limit = 8 } = params;
  const q = query.trim().toLowerCase();
  const cleanGuildId = eventGuildId?.trim() || null;

  const matches = users.filter((u) => {
    if (u.isLegacyAccount || !u.hasLoggedIn) return false;
    if (existingMemberUids.has(u.uid)) return false;
    if (!q) return true;

    const guildNick = cleanGuildId ? u.discordGuildProfiles?.[cleanGuildId]?.nickname || '' : '';
    const hay = `${guildNick} ${u.discordDisplayName || ''} ${u.discordUsername || ''} ${u.username || ''} ${u.displayName || ''} ${u.discordId}`.toLowerCase();
    return hay.includes(q);
  });

  const labelFor = (u: UserProfile) => {
    const guildNick = cleanGuildId ? u.discordGuildProfiles?.[cleanGuildId]?.nickname : null;
    return guildNick?.trim() || u.discordDisplayName?.trim() || u.discordUsername?.trim() || u.displayName || u.discordId;
  };

  return matches
    .sort((a, b) => rosterSearchCollator.compare(labelFor(a), labelFor(b)))
    .slice(0, limit);
}

export interface TeamAssignableUserOption {
  uid: string;
  user: UserProfile;
  member: EventMember | null;
  effectiveName: string;
  secondaryLabel: string | null;
  avatarUrl: string | null;
  isInEvent: boolean;
  currentTeamId: string | null;
  currentTeamName: string | null;
}

export interface TeamAssignableUserGroups {
  inEvent: TeamAssignableUserOption[];
  otherSiteUsers: TeamAssignableUserOption[];
}

export interface DiscordIdentityDisplay {
  guildNick: string | null;
  globalDisplay: string | null;
  username: string | null;
  primaryName: string | null;
  showHandle: string | null;
  isGuildNick: boolean;
}

export function getDiscordIdentityDisplay(
  user: UserProfile,
  eventGuildId?: string | null
): DiscordIdentityDisplay {
  const clean = (val?: string | null): string | null => {
    if (typeof val !== 'string') return null;
    const trimmed = val.trim();
    return trimmed.length > 0 ? trimmed : null;
  };

  const guildId = clean(eventGuildId);
  const guildNick = guildId ? clean(user.discordGuildProfiles?.[guildId]?.nickname) : null;
  const globalDisplay = clean(user.discordDisplayName);
  const username = clean(user.discordUsername) || clean(user.username);
  const primaryName = guildNick || globalDisplay || username || null;
  const showHandle =
    username && username.toLowerCase() !== (primaryName ?? '').toLowerCase()
      ? username
      : null;

  return {
    guildNick,
    globalDisplay,
    username,
    primaryName,
    showHandle,
    isGuildNick: Boolean(guildNick),
  };
}

export function buildFallbackUserForEventMember(member: EventMember): UserProfile {
  return {
    uid: member.uid,
    discordId: member.discordId,
    isLegacyAccount: member.uid.startsWith('legacy_'),
    hasLoggedIn: false,
    isSiteAdmin: false,
    discordUsername: null,
    discordDisplayName: null,
    discordGuildProfiles: {},
    username: '',
    displayName: member.displayName || member.discordId,
    avatarUrl: member.avatarUrl ?? null,
    privilegedViewMode: 'competitor',
    createdForEventId: member.eventId,
    createdAt: member.updatedAt || 0,
    updatedAt: member.updatedAt || 0,
  };
}

/**
 * Builds searchable, event-aware user groups for the TeamsPage "Add existing user" picker.
 * Shows users already registered in the event first (using effective event display names)
 * followed by other non-legacy site users, excluding anyone already on the active team.
 */
export function buildTeamAssignableUserGroups(params: {
  users: UserProfile[];
  members: EventMember[];
  teams: Record<string, TeamDefinition>;
  activeTeamId: string;
  activeTeamRosterUids: Set<string>;
  query: string;
  eventConfig?: EventIdentityConfig | null;
  limitPerGroup?: number;
}): TeamAssignableUserGroups {
  const {
    users,
    members,
    teams,
    activeTeamId,
    activeTeamRosterUids,
    query,
    eventConfig,
    limitPerGroup = 25,
  } = params;

  const q = query.trim().toLowerCase();
  const cleanGuildId = eventConfig?.discordGuildId?.trim() || null;

  const userByUid = new Map<string, UserProfile>();
  for (const u of users) {
    userByUid.set(u.uid, u);
  }

  const memberByUid = new Map<string, EventMember>();
  for (const m of members) {
    memberByUid.set(m.uid, m);
    if (!userByUid.has(m.uid)) {
      userByUid.set(m.uid, buildFallbackUserForEventMember(m));
    }
  }

  const inEvent: TeamAssignableUserOption[] = [];
  const otherSiteUsers: TeamAssignableUserOption[] = [];

  for (const user of userByUid.values()) {
    if (user.isLegacyAccount) continue;
    const member = memberByUid.get(user.uid) ?? null;
    if (activeTeamRosterUids.has(user.uid) || member?.teamId === activeTeamId) {
      continue;
    }

    const snapshot = resolveMemberSnapshot({
      user,
      adminName: member?.adminName ?? null,
      forceAdminName: Boolean(member?.forceAdminName),
      eventConfig,
    });
    const effectiveName = snapshot.displayName || user.displayName || user.discordId;

    const discordInfo = getDiscordIdentityDisplay(user, cleanGuildId);
    const guildNick = discordInfo.guildNick ?? '';
    const discordDisplay = discordInfo.globalDisplay ?? '';
    const discordUsername = discordInfo.username ?? '';

    const secondaryParts: string[] = [];
    const primaryDiscord = discordInfo.primaryName ?? '';
    if (primaryDiscord && primaryDiscord.toLowerCase() !== effectiveName.toLowerCase()) {
      secondaryParts.push(primaryDiscord);
    }
    if (
      discordUsername &&
      discordUsername.toLowerCase() !== effectiveName.toLowerCase() &&
      discordUsername.toLowerCase() !== primaryDiscord.toLowerCase()
    ) {
      secondaryParts.push(`@${discordUsername}`);
    }
    if (secondaryParts.length === 0 && user.discordId !== effectiveName) {
      secondaryParts.push(user.discordId);
    }

    if (q) {
      const hay = `${effectiveName} ${member?.adminName || ''} ${member?.displayName || ''} ${user.displayName || ''} ${guildNick} ${discordDisplay} ${discordUsername} ${user.discordId}`.toLowerCase();
      if (!hay.includes(q)) continue;
    }

    const currentTeamId = member?.teamId ?? null;
    const currentTeamName = currentTeamId
      ? teams[currentTeamId]?.name || currentTeamId
      : null;

    const option: TeamAssignableUserOption = {
      uid: user.uid,
      user,
      member,
      effectiveName,
      secondaryLabel: secondaryParts.length > 0 ? secondaryParts.join(' · ') : null,
      avatarUrl: snapshot.avatarUrl,
      isInEvent: Boolean(member),
      currentTeamId,
      currentTeamName,
    };

    if (member) {
      inEvent.push(option);
    } else {
      otherSiteUsers.push(option);
    }
  }

  inEvent.sort((a, b) => rosterSearchCollator.compare(a.effectiveName, b.effectiveName));
  otherSiteUsers.sort((a, b) =>
    rosterSearchCollator.compare(a.effectiveName, b.effectiveName)
  );

  return {
    inEvent: inEvent.slice(0, limitPerGroup),
    otherSiteUsers: otherSiteUsers.slice(0, limitPerGroup),
  };
}

export type DiscordMemberAddInputKind =
  | 'empty'
  | 'search_only'
  | 'already_member'
  | 'existing_linked'
  | 'existing_prejoin'
  | 'new_prejoin';

export interface DiscordMemberAddInputClassification {
  kind: DiscordMemberAddInputKind;
  discordId: string | null;
  matchedUser: UserProfile | null;
}

/**
 * Classifies what an admin has typed or selected in the unified Add Member input:
 * either a search phrase for Discord-linked accounts or a 17–20 digit Discord snowflake.
 */
export function classifyDiscordMemberAddInput(params: {
  rawInput: string;
  usersByDiscordId: Map<string, UserProfile>;
  existingMemberUids: Set<string>;
}): DiscordMemberAddInputClassification {
  const trimmed = params.rawInput.trim();
  if (!trimmed) {
    return { kind: 'empty', discordId: null, matchedUser: null };
  }

  if (!isValidDiscordSnowflake(trimmed)) {
    return { kind: 'search_only', discordId: null, matchedUser: null };
  }

  const uid = makeUserUid(trimmed);
  const matchedUser = params.usersByDiscordId.get(trimmed) ?? null;

  if (params.existingMemberUids.has(uid)) {
    return { kind: 'already_member', discordId: trimmed, matchedUser };
  }
  if (matchedUser && !matchedUser.isLegacyAccount && matchedUser.hasLoggedIn) {
    return { kind: 'existing_linked', discordId: trimmed, matchedUser };
  }
  if (matchedUser && !matchedUser.isLegacyAccount) {
    return { kind: 'existing_prejoin', discordId: trimmed, matchedUser };
  }
  return { kind: 'new_prejoin', discordId: trimmed, matchedUser: null };
}

export interface EventStaffCandidateOption {
  user: UserProfile;
  member: EventMember | null;
  primaryLabel: string;
  secondaryHandle: string | null;
  isInEvent: boolean;
  hasTeam: boolean;
  isPreJoin: boolean;
}

/**
 * Filters non-legacy users who are not yet event staff (`event_admin` / `event_mod`)
 * for the unified EventStaffModal picker. Includes existing `player` members and
 * pre-join users so Site Admins can promote anyone cleanly.
 */
export function filterAssignableStaffUsers(params: {
  users: UserProfile[];
  eventMembers: EventMember[];
  query: string;
  eventGuildId?: string | null;
  limit?: number;
}): EventStaffCandidateOption[] {
  const { users, eventMembers, query, eventGuildId, limit = 12 } = params;
  const q = query.trim().toLowerCase();

  const memberByUid = new Map<string, EventMember>();
  for (const m of eventMembers) {
    memberByUid.set(m.uid, m);
  }

  const results: EventStaffCandidateOption[] = [];
  for (const u of users) {
    if (u.isLegacyAccount) continue;
    const member = memberByUid.get(u.uid) ?? null;
    if (member && (member.role === 'event_admin' || member.role === 'event_mod')) {
      continue;
    }

    const discordInfo = getDiscordIdentityDisplay(u, eventGuildId);
    const primaryLabel =
      member?.displayName?.trim() ||
      discordInfo.primaryName ||
      u.displayName ||
      u.discordId;
    const secondaryHandle =
      discordInfo.username &&
      discordInfo.username.toLowerCase() !== primaryLabel.toLowerCase()
        ? discordInfo.username
        : null;

    if (q) {
      const hay = `${primaryLabel} ${member?.adminName || ''} ${u.displayName || ''} ${discordInfo.guildNick || ''} ${discordInfo.globalDisplay || ''} ${discordInfo.username || ''} ${u.discordId}`.toLowerCase();
      if (!hay.includes(q)) continue;
    }

    results.push({
      user: u,
      member,
      primaryLabel,
      secondaryHandle,
      isInEvent: Boolean(member),
      hasTeam: Boolean(member?.teamId),
      isPreJoin: !u.hasLoggedIn,
    });
  }

  return results
    .sort((a, b) => {
      if (a.isInEvent !== b.isInEvent) return a.isInEvent ? -1 : 1;
      return rosterSearchCollator.compare(a.primaryLabel, b.primaryLabel);
    })
    .slice(0, limit);
}

export type EventStaffAddInputKind =
  | 'empty'
  | 'search_only'
  | 'already_staff'
  | 'existing_linked'
  | 'existing_prejoin'
  | 'new_prejoin';

export interface EventStaffAddInputClassification {
  kind: EventStaffAddInputKind;
  discordId: string | null;
  matchedUser: UserProfile | null;
  existingRole: EventRole | null;
}

export function classifyEventStaffAddInput(params: {
  rawInput: string;
  usersByDiscordId: Map<string, UserProfile>;
  staffByUid: Map<string, EventMember>;
}): EventStaffAddInputClassification {
  const trimmed = params.rawInput.trim();
  if (!trimmed) {
    return { kind: 'empty', discordId: null, matchedUser: null, existingRole: null };
  }

  if (!isValidDiscordSnowflake(trimmed)) {
    return { kind: 'search_only', discordId: null, matchedUser: null, existingRole: null };
  }

  const uid = makeUserUid(trimmed);
  const matchedUser = params.usersByDiscordId.get(trimmed) ?? null;
  const existingStaff = params.staffByUid.get(uid) ?? null;

  if (existingStaff) {
    return {
      kind: 'already_staff',
      discordId: trimmed,
      matchedUser,
      existingRole: existingStaff.role,
    };
  }
  if (matchedUser && !matchedUser.isLegacyAccount && matchedUser.hasLoggedIn) {
    return {
      kind: 'existing_linked',
      discordId: trimmed,
      matchedUser,
      existingRole: null,
    };
  }
  if (matchedUser && !matchedUser.isLegacyAccount) {
    return {
      kind: 'existing_prejoin',
      discordId: trimmed,
      matchedUser,
      existingRole: null,
    };
  }
  return {
    kind: 'new_prejoin',
    discordId: trimmed,
    matchedUser: null,
    existingRole: null,
  };
}

// ============================================================================
// In-Memory Roster Store (Used by Vitest across the exact same narrow seam)
// ============================================================================

export interface InMemoryRosterState {
  users: Map<string, UserProfile>;
  members: Map<string, EventMember>;
  teams: Map<string, TeamDefinition>;
  submissions: Map<string, Submission>;
  adjustments: Map<string, ScoreAdjustment>;
  progressIds: Set<string>;
  teamAccessIds: Set<string>;
  eventStatuses: Map<string, EventStatus>;
}

export function createInMemoryRosterStore(
  initial?: Partial<{
    users: UserProfile[];
    members: EventMember[];
    teams: TeamDefinition[];
    submissions: Submission[];
    adjustments: ScoreAdjustment[];
    progressIds: string[];
    teamAccessIds: string[];
    eventStatuses: Record<string, EventStatus>;
  }>
): RosterStore & { state: InMemoryRosterState } {
  const initialTeamIds = (initial?.teams || []).map((t) => t.id);
  const state: InMemoryRosterState = {
    users: new Map((initial?.users || []).map((u) => [u.uid, { ...u }])),
    members: new Map(
      (initial?.members || []).map((m) => [`${m.eventId}::${m.uid}`, { ...m }])
    ),
    teams: new Map(
      (initial?.teams || []).map((t) => [
        t.id,
        { ...t, roster: [...t.roster], members: [...t.members] },
      ])
    ),
    submissions: new Map((initial?.submissions || []).map((s) => [s.id, { ...s }])),
    adjustments: new Map((initial?.adjustments || []).map((a) => [a.id, { ...a }])),
    progressIds: new Set(initial?.progressIds ?? initialTeamIds),
    teamAccessIds: new Set(initial?.teamAccessIds ?? initialTeamIds),
    eventStatuses: new Map(Object.entries(initial?.eventStatuses ?? {})),
  };

  const memberKey = (eventId: string, uid: string) => `${eventId}::${uid}`;

  return {
    state,

    async getUserProfile(uid) {
      const u = state.users.get(uid);
      return u ? { ...u } : null;
    },

    async saveUserProfile(user) {
      state.users.set(user.uid, { ...user });
    },

    async listTeamIds() {
      return Array.from(state.teams.keys());
    },

    async runTransaction(fn) {
      const tx: RosterTransaction = {
        async getMember(eventId, uid) {
          const m = state.members.get(memberKey(eventId, uid));
          return m ? { ...m } : null;
        },
        setMember(eventId, member) {
          state.members.set(memberKey(eventId, member.uid), { ...member });
        },
        deleteMember(eventId, uid) {
          state.members.delete(memberKey(eventId, uid));
        },
        async getTeam(_eventId, teamId) {
          const t = state.teams.get(teamId);
          return t ? { ...t, roster: [...t.roster], members: [...t.members] } : null;
        },
        setTeam(_eventId, team) {
          state.teams.set(team.id, {
            ...team,
            roster: [...team.roster],
            members: [...team.members],
          });
          state.progressIds.add(team.id);
          state.teamAccessIds.add(team.id);
        },
      };
      return fn(tx);
    },

    async getEventStatus(eventId) {
      return state.eventStatuses.get(eventId) ?? 'active';
    },

    async listTeamMemberUids(eventId, teamId) {
      const uids: string[] = [];
      for (const m of state.members.values()) {
        if (m.eventId === eventId && m.teamId === teamId) {
          uids.push(m.uid);
        }
      }
      return uids;
    },

    async listTeamSubmissions(eventId, teamId) {
      return Array.from(state.submissions.values())
        .filter((s) => s.eventId === eventId && s.teamId === teamId)
        .map((s) => ({ ...s }));
    },

    async listTeamAdjustments(eventId, teamId) {
      return Array.from(state.adjustments.values())
        .filter((a) => a.eventId === eventId && a.teamId === teamId)
        .map((a) => ({ ...a }));
    },

    async commitTeamDeletion(eventId, teamId, { memberUids, resetPlan, now }) {
      for (const uid of memberUids) {
        const key = memberKey(eventId, uid);
        const existing = state.members.get(key);
        if (existing) {
          state.members.set(key, {
            ...existing,
            teamId: null,
            isCaptain: false,
            updatedAt: now,
          });
        }
      }

      for (const id of resetPlan.deleteSubmissionIds) {
        state.submissions.delete(id);
      }
      for (const patch of resetPlan.archiveSubmissions) {
        const cur = state.submissions.get(patch.id);
        if (cur) {
          state.submissions.set(patch.id, {
            ...cur,
            isArchived: true,
            history: patch.history,
          });
        }
      }
      for (const id of resetPlan.deleteAdjustmentIds) {
        state.adjustments.delete(id);
      }
      for (const patch of resetPlan.revokeAdjustments) {
        const cur = state.adjustments.get(patch.id);
        if (cur) {
          state.adjustments.set(patch.id, {
            ...cur,
            isRevoked: true,
            revokedAt: patch.revokedAt,
            revokedByUid: patch.revokedByUid,
            revokedByName: patch.revokedByName,
            revokeReason: patch.revokeReason,
          });
        }
      }
      for (const tid of resetPlan.deleteProgressTeamIds) {
        state.progressIds.delete(tid);
      }
      for (const tid of resetPlan.deleteTeamAccessTeamIds) {
        state.teamAccessIds.delete(tid);
      }
      state.teams.delete(teamId);
    },
  };
}

// ============================================================================
// Canonical Contributor Display Resolution (Read / Display Sites)
// ============================================================================

export interface ResolvedContributorDisplay {
  key: string;
  uid: string | null;
  displayName: string;
  avatarUrl: string | null;
}

export interface ResolveContributorDisplaysParams {
  playerIds?: readonly string[] | null;
  fallbackNames?: readonly string[] | null;
  roster?: readonly TeamRosterMember[] | null;
  rosterByUid?: ReadonlyMap<string, TeamRosterMember>;
}

export function buildRosterMemberLookup(
  roster?: readonly TeamRosterMember[] | null
): Map<string, TeamRosterMember> {
  const byUid = new Map<string, TeamRosterMember>();
  if (!roster) return byUid;
  for (const member of roster) {
    if (member.uid) {
      byUid.set(member.uid, member);
    }
  }
  return byUid;
}

/**
 * Resolves deduplicated contributor entries against live team roster metadata,
 * falling back to positional stored names, raw UIDs, or legacy name-only entries.
 */
export function resolveContributorDisplays(
  params: ResolveContributorDisplaysParams
): ResolvedContributorDisplay[] {
  const { playerIds, fallbackNames, roster, rosterByUid } = params;
  const ids = playerIds ?? [];
  const names = fallbackNames ?? [];
  const lookup = rosterByUid ?? buildRosterMemberLookup(roster);

  const seen = new Set<string>();
  const resolved: ResolvedContributorDisplay[] = [];

  for (let i = 0; i < ids.length; i += 1) {
    const uid = ids[i]?.trim();
    if (!uid || seen.has(uid)) continue;
    seen.add(uid);
    const member = lookup.get(uid);
    const fallback = names[i]?.trim() || '';
    resolved.push({
      key: uid,
      uid,
      displayName: member?.displayName || fallback || uid,
      avatarUrl: member?.avatarUrl ?? null,
    });
  }

  if (resolved.length > 0) {
    return resolved;
  }

  const legacy: ResolvedContributorDisplay[] = [];
  for (let i = 0; i < names.length; i += 1) {
    const name = names[i]?.trim();
    if (!name) continue;
    legacy.push({
      key: `${name}_${i}`,
      uid: null,
      displayName: name,
      avatarUrl: null,
    });
  }
  return legacy;
}

export function resolveContributorNames(
  params: ResolveContributorDisplaysParams
): string[] {
  return resolveContributorDisplays(params).map((c) => c.displayName);
}

export function resolveRosterMemberDisplayName(
  identity: { uid?: string | null; discordId?: string | null; displayName: string },
  roster?: readonly TeamRosterMember[] | null
): string {
  if (!roster || roster.length === 0) return identity.displayName;
  const match =
    (identity.uid ? roster.find((m) => m.uid === identity.uid) : undefined) ??
    (identity.discordId ? roster.find((m) => m.discordId === identity.discordId) : undefined);
  return match?.displayName || identity.displayName;
}
