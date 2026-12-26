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
import type { TeamImageCrop } from '../types/team';
import type {
  EventConfig,
  EventMember,
  EventRole,
  EventStatus,
  TeamDefinition,
  TeamRosterMember,
  UserProfile,
} from '../types';
import type { ResetActor, ResetCleanupMode } from './progressReset';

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
  nextPrevCaptainMember: EventMember | null;
}

export function planTeamAssignment(params: {
  eventId: string;
  user: UserProfile;
  existingMember: EventMember | null;
  oldTeam: TeamDefinition | null;
  newTeam: TeamDefinition | null;
  prevCaptainMember: EventMember | null;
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
    prevCaptainMember,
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
    const wasCaptain = oldTeam.captainId === user.uid;
    nextOldTeam = {
      ...oldTeam,
      roster: filteredRoster,
      members: filteredRoster.map((r) => r.displayName),
      votedMvpIds: (oldTeam.votedMvpIds || []).filter((id) => id !== user.uid),
      captainId: wasCaptain ? null : oldTeam.captainId,
      captainName: wasCaptain ? null : oldTeam.captainName,
      updatedAt: now,
    };
  }

  let nextNewTeam: TeamDefinition | null = null;
  let nextPrevCaptainMember: EventMember | null = null;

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
    if (effectiveCaptain) {
      if (
        prevCaptainMember &&
        prevCaptainMember.uid !== user.uid &&
        prevCaptainMember.teamId === targetTeamId
      ) {
        nextPrevCaptainMember = {
          ...prevCaptainMember,
          isCaptain: false,
          updatedAt: now,
        };
      }
      roster = roster.map((r) => ({ ...r, isCaptain: false }));
    }
    roster.push(entry);
    roster = sortRoster(roster);

    const nextCaptainId = effectiveCaptain
      ? user.uid
      : newTeam.captainId === user.uid
        ? null
        : newTeam.captainId;
    const nextCaptainName = effectiveCaptain
      ? displayName
      : newTeam.captainId === user.uid
        ? null
        : newTeam.captainName ?? null;

    nextNewTeam = {
      ...newTeam,
      roster,
      members: roster.map((r) => r.displayName),
      captainId: nextCaptainId,
      captainName: nextCaptainName,
      updatedAt: now,
    };
  }

  return {
    nextMember,
    nextOldTeam,
    nextNewTeam,
    nextPrevCaptainMember,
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
    const wasCaptain = team.captainId === uid;
    nextTeam = {
      ...team,
      roster: filteredRoster,
      members: filteredRoster.map((r) => r.displayName),
      votedMvpIds: (team.votedMvpIds || []).filter((id) => id !== uid),
      captainId: wasCaptain ? null : team.captainId,
      captainName: wasCaptain ? null : team.captainName,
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

export interface TeamBrandingUpdateInput {
  name?: string;
  primaryColor?: string | null;
  secondaryColor?: string | null;
  iconUrl?: string | null;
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
// Roster Store Seam & Service Factory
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
  user: UserProfile;
  teamId: string | null;
  isCaptain?: boolean;
  eventConfig?: EventIdentityConfig | null;
}

export interface RosterMemberRoleParams {
  eventId: string;
  user: UserProfile;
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

export interface RosterStoreAdapter {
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

export function createRosterService(adapter: RosterStoreAdapter): RosterStoreAdapter {
  return {
    preRegisterAndAssignMember: (params) => adapter.preRegisterAndAssignMember(params),
    assignUserToTeam: (params) => adapter.assignUserToTeam(params),
    removeUserFromTeam: (eventId, uid) => adapter.removeUserFromTeam(eventId, uid),
    removeMemberFromEvent: (eventId, uid) => adapter.removeMemberFromEvent(eventId, uid),
    updateEventMemberRole: (params) => adapter.updateEventMemberRole(params),
    updateEventMemberIdentity: (params) => adapter.updateEventMemberIdentity(params),
    createTeam: (params) => adapter.createTeam(params),
    updateTeamBranding: (params) => adapter.updateTeamBranding(params),
    deleteTeam: (eventId, teamId, options) =>
      adapter.deleteTeam(eventId, teamId, options),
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

function buildFallbackUserForEventMember(member: EventMember): UserProfile {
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

    const guildNick = cleanGuildId
      ? user.discordGuildProfiles?.[cleanGuildId]?.nickname?.trim() || ''
      : '';
    const discordDisplay = user.discordDisplayName?.trim() || '';
    const discordUsername = user.discordUsername?.trim() || user.username?.trim() || '';

    const secondaryParts: string[] = [];
    const primaryDiscord = guildNick || discordDisplay || discordUsername;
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

// ============================================================================
// In-Memory Adapter (Used by Vitest suite across the exact same seam)
// ============================================================================

export interface InMemoryRosterState {
  users: Map<string, UserProfile>;
  members: Map<string, EventMember>;
  teams: Map<string, TeamDefinition>;
  progressIds: Set<string>;
}

export function createInMemoryRosterAdapter(
  initial?: Partial<{
    users: UserProfile[];
    members: EventMember[];
    teams: TeamDefinition[];
  }>
): RosterStoreAdapter & { state: InMemoryRosterState } {
  const state: InMemoryRosterState = {
    users: new Map((initial?.users || []).map((u) => [u.uid, { ...u }])),
    members: new Map((initial?.members || []).map((m) => [`${m.eventId}::${m.uid}`, { ...m }])),
    teams: new Map((initial?.teams || []).map((t) => [t.id, { ...t, roster: [...t.roster], members: [...t.members] }])),
    progressIds: new Set((initial?.teams || []).map((t) => t.id)),
  };

  const memberKey = (eventId: string, uid: string) => `${eventId}::${uid}`;

  const commitAssignmentPlan = (plan: TeamAssignmentPlan) => {
    state.members.set(memberKey(plan.nextMember.eventId, plan.nextMember.uid), plan.nextMember);
    if (plan.nextPrevCaptainMember) {
      state.members.set(
        memberKey(plan.nextPrevCaptainMember.eventId, plan.nextPrevCaptainMember.uid),
        plan.nextPrevCaptainMember
      );
    }
    if (plan.nextOldTeam) state.teams.set(plan.nextOldTeam.id, plan.nextOldTeam);
    if (plan.nextNewTeam) state.teams.set(plan.nextNewTeam.id, plan.nextNewTeam);
  };

  return {
    state,

    async preRegisterAndAssignMember(params) {
      const uid = makeUserUid(extractDiscordId(params.discordId));
      let user = state.users.get(uid);
      if (!user) {
        user = buildPreJoinUserStub({
          discordId: params.discordId,
          createdForEventId: params.eventId,
        });
        state.users.set(uid, user);
      }

      const existingMember = state.members.get(memberKey(params.eventId, uid)) ?? null;
      const oldTeam = existingMember?.teamId ? state.teams.get(existingMember.teamId) ?? null : null;
      const newTeam = params.teamId ? state.teams.get(params.teamId) ?? null : null;
      const prevCapMember =
        params.isCaptain && newTeam?.captainId && newTeam.captainId !== uid
          ? state.members.get(memberKey(params.eventId, newTeam.captainId)) ?? null
          : null;

      const plan = planTeamAssignment({
        eventId: params.eventId,
        user,
        existingMember,
        oldTeam,
        newTeam,
        prevCaptainMember: prevCapMember,
        targetTeamId: params.teamId ?? null,
        isCaptain: Boolean(params.teamId && params.isCaptain),
        eventConfig: params.eventConfig,
        roleOverride: params.role,
        adminNameOverride: params.adminName,
        forceAdminNameOverride: params.forceAdminName,
      });

      commitAssignmentPlan(plan);
      return user;
    },

    async assignUserToTeam(params) {
      const existingMember = state.members.get(memberKey(params.eventId, params.user.uid)) ?? null;
      const oldTeam = existingMember?.teamId ? state.teams.get(existingMember.teamId) ?? null : null;
      const newTeam = params.teamId ? state.teams.get(params.teamId) ?? null : null;
      const prevCapMember =
        params.isCaptain && newTeam?.captainId && newTeam.captainId !== params.user.uid
          ? state.members.get(memberKey(params.eventId, newTeam.captainId)) ?? null
          : null;

      const plan = planTeamAssignment({
        eventId: params.eventId,
        user: params.user,
        existingMember,
        oldTeam,
        newTeam,
        prevCaptainMember: prevCapMember,
        targetTeamId: params.teamId,
        isCaptain: Boolean(params.teamId && params.isCaptain),
        eventConfig: params.eventConfig,
      });

      commitAssignmentPlan(plan);
      return plan.nextMember;
    },

    async removeUserFromTeam(eventId, uid) {
      const existingMember = state.members.get(memberKey(eventId, uid)) ?? null;
      const team = existingMember?.teamId ? state.teams.get(existingMember.teamId) ?? null : null;
      const plan = planRemoveMemberFromTeam({ uid, existingMember, team });
      if (plan.nextMember) {
        state.members.set(memberKey(eventId, uid), plan.nextMember);
      }
      if (plan.nextTeam) {
        state.teams.set(plan.nextTeam.id, plan.nextTeam);
      }
    },

    async removeMemberFromEvent(eventId, uid) {
      const existingMember = state.members.get(memberKey(eventId, uid)) ?? null;
      if (!existingMember) return;
      const team = existingMember.teamId ? state.teams.get(existingMember.teamId) ?? null : null;
      const plan = planRemoveMemberFromTeam({ uid, existingMember, team });
      if (plan.nextTeam) {
        state.teams.set(plan.nextTeam.id, plan.nextTeam);
      }
      state.members.delete(memberKey(eventId, uid));
    },

    async updateEventMemberRole(params) {
      const existingMember = state.members.get(memberKey(params.eventId, params.user.uid)) ?? null;
      const { displayName, avatarUrl } = resolveMemberSnapshot({
        user: params.user,
        adminName: existingMember?.adminName ?? null,
        forceAdminName: Boolean(existingMember?.forceAdminName),
        eventConfig: params.eventConfig,
      });
      const updated: EventMember = {
        uid: params.user.uid,
        discordId: params.user.discordId,
        eventId: params.eventId,
        role: params.role,
        teamId: existingMember?.teamId ?? null,
        isCaptain: existingMember?.isCaptain ?? false,
        adminName: existingMember?.adminName ?? null,
        forceAdminName: Boolean(existingMember?.forceAdminName),
        displayName,
        avatarUrl,
        updatedAt: Date.now(),
      };
      state.members.set(memberKey(params.eventId, params.user.uid), updated);
      return updated;
    },

    async updateEventMemberIdentity(params) {
      const user = state.users.get(params.uid);
      if (!user) throw new Error(`User [${params.uid}] not found`);
      const existingMember = state.members.get(memberKey(params.eventId, params.uid));
      if (!existingMember) throw new Error(`Member [${params.uid}] not found in event [${params.eventId}]`);
      const team = existingMember.teamId ? state.teams.get(existingMember.teamId) ?? null : null;

      const plan = planMemberIdentityUpdate({
        user,
        existingMember,
        team,
        eventConfig: params.eventConfig,
        adminName: params.adminName,
        forceAdminName: params.forceAdminName,
      });
      state.members.set(memberKey(params.eventId, params.uid), plan.nextMember);
      if (plan.nextTeam) {
        state.teams.set(plan.nextTeam.id, plan.nextTeam);
      }
      return plan.nextMember;
    },

    async createTeam(params) {
      if (state.teams.has(params.id)) {
        throw new Error(`Team "${params.id}" already exists.`);
      }
      const existingTeams = Array.from(state.teams.values());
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
      state.teams.set(team.id, team);
      state.progressIds.add(team.id);
      return team;
    },

    async updateTeamBranding(params) {
      const team = state.teams.get(params.teamId);
      if (!team) throw new Error(`Team "${params.teamId}" not found.`);
      const existingTeams = Array.from(state.teams.values());
      const updated = planTeamBrandingUpdate({
        team,
        existingTeams,
        updates: params.updates,
      });
      state.teams.set(updated.id, updated);
      return updated;
    },

    async deleteTeam(eventId, teamId) {
      for (const [key, m] of state.members.entries()) {
        if (m.eventId === eventId && m.teamId === teamId) {
          state.members.set(key, { ...m, teamId: null, isCaptain: false, updatedAt: Date.now() });
        }
      }
      state.teams.delete(teamId);
      state.progressIds.delete(teamId);
    },
  };
}
