import { z } from 'zod';
import {
  DISCORD_SNOWFLAKE_REGEX,
  isValidDiscordSnowflake,
  makeUserUid,
  extractDiscordId,
  makeLegacyAccountUid,
  resolveEventDisplayNameWithSource,
  resolveEventDisplayName,
  resolveEventAvatarUrl,
  resolveGlobalDisplayName,
  applyUserSnapshotToTeamRoster,
  type DisplayNamePreference,
  type DisplayNameSource,
  type DiscordGuildProfile,
  type ResolveEventIdentityInput,
} from '../domain/identity';

export {
  DISCORD_SNOWFLAKE_REGEX,
  isValidDiscordSnowflake,
  makeUserUid,
  extractDiscordId,
  makeLegacyAccountUid,
  resolveEventDisplayNameWithSource,
  resolveEventDisplayName,
  resolveEventAvatarUrl,
  resolveGlobalDisplayName,
  applyUserSnapshotToTeamRoster,
  type DisplayNamePreference,
  type DisplayNameSource,
  type DiscordGuildProfile,
  type ResolveEventIdentityInput,
};

export const DiscordGuildProfileSchema = z.object({
  nickname: z.string().nullable().default(null),
  avatarUrl: z.string().nullable().default(null),
});

export const PrivilegedViewModeSchema = z.enum(['competitor', 'god_view']);
export type PrivilegedViewMode = z.infer<typeof PrivilegedViewModeSchema>;

export const UserProfileSchema = z
  .object({
    uid: z.string().default(''),
    discordId: z.string().min(1, 'Discord ID is required'),
    isLegacyAccount: z.boolean().default(false),
    hasLoggedIn: z.boolean().default(false),
    isSiteAdmin: z.boolean().default(false),
    discordUsername: z.string().nullable().default(null),
    discordDisplayName: z.string().nullable().default(null),
    discordGuildProfiles: z.record(DiscordGuildProfileSchema).default({}),
    username: z.string().default(''),
    displayName: z.string().default(''),
    avatarUrl: z.string().nullable().default(null),
    privilegedViewMode: PrivilegedViewModeSchema.default('competitor'),
    createdForEventId: z.string().nullable().optional().default(null),
    createdAt: z.number().default(() => Date.now()),
    updatedAt: z.number().default(() => Date.now()),
  })
  .transform((data) => {
    const uid =
      data.uid ||
      (data.isLegacyAccount
        ? makeLegacyAccountUid(data.discordId)
        : makeUserUid(data.discordId));

    const trimmedExisting = data.displayName?.trim() || '';
    const displayName =
      data.isLegacyAccount && trimmedExisting
        ? trimmedExisting
        : resolveGlobalDisplayName(data);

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
  adminName: z.string().nullable().default(null),
  forceAdminName: z.boolean().default(false),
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
