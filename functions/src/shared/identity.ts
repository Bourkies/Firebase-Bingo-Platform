/**
 * Pure, zero-dependency identity resolution and roster-snapshot helpers shared across
 * both Firebase Cloud Functions (`functions/`) and the Vite/React frontend (`src/`).
 *
 * IMPORTANT: Do not import `firebase-admin`, `zod`, or anything outside `functions/src/shared/`.
 */

export const DISCORD_SNOWFLAKE_REGEX = /^\d{17,20}$/;

export function isValidDiscordSnowflake(id: string): boolean {
  return DISCORD_SNOWFLAKE_REGEX.test(id.trim());
}

export function makeUserUid(discordIdOrUid: string): string {
  const trimmed = discordIdOrUid.trim();
  if (trimmed.startsWith('legacy_') || trimmed.startsWith('discord_')) {
    return trimmed;
  }
  return `discord_${trimmed}`;
}

export function extractDiscordId(uidOrDiscordId: string): string {
  const trimmed = uidOrDiscordId.trim();
  if (trimmed.startsWith('discord_')) {
    return trimmed.slice('discord_'.length);
  }
  return trimmed;
}

export function makeLegacyAccountUid(rawName: string): string {
  const slug = rawName
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return `legacy_${slug || 'unknown'}`;
}

export type DisplayNamePreference = 'discord' | 'admin';

export type DisplayNameSource =
  | 'admin_forced'
  | 'discord_guild'
  | 'discord_display'
  | 'discord_username'
  | 'admin_name'
  | 'fallback';

export interface DiscordGuildProfile {
  nickname: string | null;
  avatarUrl: string | null;
}

export interface ResolveEventIdentityInput {
  discordId?: string | null;
  discordDisplayName?: string | null;
  discordUsername?: string | null;
  username?: string | null;
  avatarUrl?: string | null;
  discordGuildProfiles?: Record<string, DiscordGuildProfile> | null;
  eventGuildId?: string | null;
  adminName?: string | null;
  forceAdminName?: boolean;
  preference?: DisplayNamePreference;
}

export interface RosterEntryLike {
  uid: string;
  discordId: string;
  displayName: string;
  avatarUrl: string | null;
  isCaptain: boolean;
  isLegacyAccount: boolean;
  hasLoggedIn: boolean;
}

const cleanStr = (val?: string | null): string | null => {
  if (typeof val !== 'string') return null;
  const trimmed = val.trim();
  return trimmed.length > 0 ? trimmed : null;
};

function resolveDiscordNameWithSource(
  input: ResolveEventIdentityInput
): { name: string; source: DisplayNameSource } | null {
  const guildId = cleanStr(input.eventGuildId);
  if (guildId && input.discordGuildProfiles) {
    const guildNick = cleanStr(input.discordGuildProfiles[guildId]?.nickname);
    if (guildNick) return { name: guildNick, source: 'discord_guild' };
  }

  const discordDisplay = cleanStr(input.discordDisplayName);
  if (discordDisplay) return { name: discordDisplay, source: 'discord_display' };

  const discordUser = cleanStr(input.discordUsername) || cleanStr(input.username);
  if (discordUser) return { name: discordUser, source: 'discord_username' };

  return null;
}

/**
 * Pure per-event display name resolver. Never reads a cached `displayName` field back as a source.
 *
 * Hierarchy:
 * 1. If `forceAdminName` is true and `adminName` is non-empty -> `adminName` (`admin_forced`).
 * 2. If `preference === 'admin'` -> `adminName` (`admin_name`) -> Discord name (guild -> global display -> username).
 * 3. Else (`preference === 'discord'`, default) -> Discord name (guild -> global display -> username) -> `adminName` (`admin_name`).
 * 4. Fallback -> `User #<last4>` (`fallback`).
 */
export function resolveEventDisplayNameWithSource(input: ResolveEventIdentityInput): {
  name: string;
  source: DisplayNameSource;
} {
  const adminName = cleanStr(input.adminName);

  if (input.forceAdminName && adminName) {
    return { name: adminName, source: 'admin_forced' };
  }

  const preference: DisplayNamePreference =
    input.preference === 'admin' ? 'admin' : 'discord';

  if (preference === 'admin') {
    if (adminName) return { name: adminName, source: 'admin_name' };
    const discordResolved = resolveDiscordNameWithSource(input);
    if (discordResolved) return discordResolved;
  } else {
    const discordResolved = resolveDiscordNameWithSource(input);
    if (discordResolved) return discordResolved;
    if (adminName) return { name: adminName, source: 'admin_name' };
  }

  const suffix = (cleanStr(input.discordId) || '0000').slice(-4);
  return { name: `User #${suffix}`, source: 'fallback' };
}

export function resolveEventDisplayName(input: ResolveEventIdentityInput): string {
  return resolveEventDisplayNameWithSource(input).name;
}

/**
 * Resolves the effective avatar URL for an event: prefers guild-specific avatar if present,
 * otherwise falls back to the user's global Discord avatar URL.
 */
export function resolveEventAvatarUrl(
  input: Pick<ResolveEventIdentityInput, 'avatarUrl' | 'discordGuildProfiles' | 'eventGuildId'>
): string | null {
  const guildId = cleanStr(input.eventGuildId);
  if (guildId && input.discordGuildProfiles) {
    const guildAvatar = cleanStr(input.discordGuildProfiles[guildId]?.avatarUrl);
    if (guildAvatar) return guildAvatar;
  }
  return cleanStr(input.avatarUrl);
}

/**
 * Resolves the user's global display name outside any event context (Discord-first, no guild/admin).
 */
export function resolveGlobalDisplayName(
  input: Pick<
    ResolveEventIdentityInput,
    'discordId' | 'discordDisplayName' | 'discordUsername' | 'username'
  >
): string {
  return resolveEventDisplayName({
    discordId: input.discordId,
    discordDisplayName: input.discordDisplayName,
    discordUsername: input.discordUsername,
    username: input.username,
    preference: 'discord',
  });
}

/**
 * Purely applies an updated user identity snapshot to a team's roster array and captainName.
 * Returns `changed: false` when nothing actually differs so callers can skip redundant writes.
 */
export function applyUserSnapshotToTeamRoster<T extends RosterEntryLike>(
  teamData: {
    roster?: T[];
    captainId?: string | null;
    captainName?: string | null;
  },
  uid: string,
  snapshot: {
    displayName: string;
    avatarUrl: string | null;
    hasLoggedIn: boolean;
  }
): {
  changed: boolean;
  nextRoster: T[];
  nextMembers: string[];
  nextCaptainName: string | null;
} {
  const currentRoster = Array.isArray(teamData.roster) ? teamData.roster : [];
  let changed = false;

  const nextRoster = currentRoster.map((entry) => {
    if (!entry || entry.uid !== uid) return entry;

    const nextAvatar = snapshot.avatarUrl ?? null;
    if (
      entry.displayName !== snapshot.displayName ||
      (entry.avatarUrl ?? null) !== nextAvatar ||
      Boolean(entry.hasLoggedIn) !== Boolean(snapshot.hasLoggedIn)
    ) {
      changed = true;
      return {
        ...entry,
        displayName: snapshot.displayName,
        avatarUrl: nextAvatar,
        hasLoggedIn: snapshot.hasLoggedIn,
      };
    }
    return entry;
  });

  let nextCaptainName = teamData.captainName ?? null;
  if (teamData.captainId === uid && nextCaptainName !== snapshot.displayName) {
    changed = true;
    nextCaptainName = snapshot.displayName;
  }

  const nextMembers = nextRoster.map((r) => r.displayName).filter(Boolean);

  return {
    changed,
    nextRoster,
    nextMembers,
    nextCaptainName,
  };
}
