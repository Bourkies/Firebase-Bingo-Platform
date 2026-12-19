import { z } from 'zod';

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

export type DisplayNameSource =
  | 'admin_override'
  | 'user_override'
  | 'discord_guild'
  | 'discord_display'
  | 'pre_join'
  | 'discord_username'
  | 'fallback';

export interface DisplayNameInput {
  discordId?: string | null;
  adminDisplayNameOverride?: string | null;
  userDisplayNameOverride?: string | null;
  discordGuildNickname?: string | null;
  discordDisplayName?: string | null;
  preJoinName?: string | null;
  discordUsername?: string | null;
  username?: string | null;
  displayName?: string | null;
}

const cleanStr = (val?: string | null): string | null => {
  if (typeof val !== 'string') return null;
  const trimmed = val.trim();
  return trimmed.length > 0 ? trimmed : null;
};

/**
 * Resolves effective display name using the site-wide hierarchy:
 * adminDisplayNameOverride > userDisplayNameOverride > discordGuildNickname > discordDisplayName > preJoinName > discordUsername > User #<last4>
 */
export function resolveDisplayNameWithSource(p: DisplayNameInput): {
  name: string;
  source: DisplayNameSource;
} {
  const adminOverride = cleanStr(p.adminDisplayNameOverride);
  if (adminOverride) return { name: adminOverride, source: 'admin_override' };

  const userOverride = cleanStr(p.userDisplayNameOverride);
  if (userOverride) return { name: userOverride, source: 'user_override' };

  const guildNick = cleanStr(p.discordGuildNickname);
  if (guildNick) return { name: guildNick, source: 'discord_guild' };

  const discordDisplay = cleanStr(p.discordDisplayName);
  if (discordDisplay) return { name: discordDisplay, source: 'discord_display' };

  const preJoin = cleanStr(p.preJoinName);
  if (preJoin) return { name: preJoin, source: 'pre_join' };

  const discordUser = cleanStr(p.discordUsername) || cleanStr(p.username);
  if (discordUser) return { name: discordUser, source: 'discord_username' };

  const explicitDisplay = cleanStr(p.displayName);
  if (explicitDisplay) return { name: explicitDisplay, source: 'fallback' };

  const suffix = (p.discordId || '0000').slice(-4);
  return { name: `User #${suffix}`, source: 'fallback' };
}

export function resolveDisplayName(p: DisplayNameInput): string {
  return resolveDisplayNameWithSource(p).name;
}

export const PrivilegedViewModeSchema = z.enum(['competitor', 'god_view']);
export type PrivilegedViewMode = z.infer<typeof PrivilegedViewModeSchema>;

export const UserProfileSchema = z
  .object({
    uid: z.string().default(''),
    discordId: z.string().min(1, 'Discord ID is required'),
    isLegacyAccount: z.boolean().default(false),
    hasLoggedIn: z.boolean().default(false),
    isSiteAdmin: z.boolean().default(false),
    preJoinName: z.string().nullable().default(null),
    discordUsername: z.string().nullable().default(null),
    discordDisplayName: z.string().nullable().default(null),
    discordGuildNickname: z.string().nullable().default(null),
    userDisplayNameOverride: z.string().nullable().default(null),
    adminDisplayNameOverride: z.string().nullable().default(null),
    username: z.string().default(''),
    displayName: z.string().default(''),
    avatarUrl: z.string().nullable().default(null),
    isNameLocked: z.boolean().default(false),
    hasSetDisplayName: z.boolean().default(false),
    privilegedViewMode: PrivilegedViewModeSchema.default('competitor'),
    createdForEventId: z.string().nullable().optional().default(null),
    createdAt: z.number().default(() => Date.now()),
    updatedAt: z.number().default(() => Date.now()),
  })
  .transform((data) => {
    const uid = data.uid || (data.isLegacyAccount ? makeLegacyAccountUid(data.discordId) : makeUserUid(data.discordId));
    const displayName = data.displayName && !cleanStr(data.adminDisplayNameOverride) && !cleanStr(data.userDisplayNameOverride) && !cleanStr(data.discordGuildNickname) && !cleanStr(data.discordDisplayName) && !cleanStr(data.preJoinName) && !cleanStr(data.discordUsername)
      ? data.displayName
      : resolveDisplayName(data);
    return {
      ...data,
      uid,
      username: data.username || data.discordUsername || '',
      displayName,
    };
  });

export type UserProfile = z.infer<typeof UserProfileSchema>;

export const EventRoleSchema = z.enum(['event_admin', 'event_mod', 'player']);
export type EventRole = z.infer<typeof EventRoleSchema>;

export const EventMemberSchema = z.object({
  uid: z.string().min(1),
  discordId: z.string().min(1),
  eventId: z.string().min(1),
  role: EventRoleSchema.default('player'),
  teamId: z.string().nullable().default(null),
  isCaptain: z.boolean().default(false),
  displayName: z.string().default(''),
  avatarUrl: z.string().nullable().default(null),
  updatedAt: z.number().default(() => Date.now()),
});

export type EventMember = z.infer<typeof EventMemberSchema>;

export function isSiteAdmin(profile?: UserProfile | null): boolean {
  return Boolean(profile?.isSiteAdmin);
}

export function isEventAdmin(
  profile?: UserProfile | null,
  member?: EventMember | null
): boolean {
  if (!profile) return false;
  if (profile.isSiteAdmin) return true;
  return member?.role === 'event_admin';
}

export function isEventMod(
  profile?: UserProfile | null,
  member?: EventMember | null
): boolean {
  if (!profile) return false;
  if (isEventAdmin(profile, member)) return true;
  return member?.role === 'event_mod';
}

export function isEventCaptain(
  profile?: UserProfile | null,
  member?: EventMember | null,
  teamId?: string | null
): boolean {
  if (!profile) return false;
  if (isEventAdmin(profile, member)) return true;
  if (!member?.isCaptain) return false;
  if (teamId && member.teamId !== teamId) return false;
  return true;
}

// Convenience aliases matching multi-event RBAC
export const isUserAdmin = isEventAdmin;
export const isUserMod = isEventMod;
export const isUserCaptain = isEventCaptain;
