import type { DevSignInPayload } from '@/domain/authSession';
import type { EventRole, PrivilegedViewMode, UserProfile } from '@/types/user';

export type MockPersonaKey =
  | 'site_admin'
  | 'event_admin'
  | 'event_mod'
  | 'captain_zamorak'
  | 'player_zamorak'
  | 'player_saradomin'
  | 'unassigned'
  | 'spectator';

export interface DevPersonaConfig {
  key: MockPersonaKey;
  label: string;
  badge: string;
  roleSummary: string;
  discordId: string | null;
  eventRole?: EventRole;
  teamId?: string | null;
  isCaptain?: boolean;
  profile: UserProfile | null;
}

const makePresetProfile = (opts: {
  discordId: string;
  username: string;
  displayName: string;
  avatarIndex: number;
  isSiteAdmin?: boolean;
  privilegedViewMode?: PrivilegedViewMode;
}): UserProfile => ({
  uid: `discord_${opts.discordId}`,
  discordId: opts.discordId,
  isLegacyAccount: false,
  hasLoggedIn: true,
  isSiteAdmin: Boolean(opts.isSiteAdmin),
  discordUsername: opts.username,
  discordDisplayName: opts.displayName,
  discordGuildProfiles: {},
  username: opts.username,
  displayName: opts.displayName,
  avatarUrl: `https://cdn.discordapp.com/embed/avatars/${opts.avatarIndex}.png`,
  privilegedViewMode: opts.privilegedViewMode || 'competitor',
  createdForEventId: null,
  createdAt: 1700000000000,
  updatedAt: 1700000000000,
});

export const DEV_PERSONAS: Record<MockPersonaKey, DevPersonaConfig> = {
  site_admin: {
    key: 'site_admin',
    label: 'Site Admin (Zezima)',
    badge: '👑 Site Admin',
    roleSummary: 'Site Admin only — plays as normal player unless assigned event staff',
    discordId: '100000000000000001',
    eventRole: 'player',
    teamId: 'team_zamorak',
    isCaptain: false,
    profile: makePresetProfile({
      discordId: '100000000000000001',
      username: 'zezima',
      displayName: 'Zezima',
      avatarIndex: 0,
      isSiteAdmin: true,
      privilegedViewMode: 'competitor',
    }),
  },
  event_admin: {
    key: 'event_admin',
    label: 'Event Admin (WiseOldMan)',
    badge: '⚙️ Event Admin',
    roleSummary: 'Full Designer, Teams, Users & Moderation for active event',
    discordId: '100000000000000002',
    eventRole: 'event_admin',
    teamId: null,
    isCaptain: false,
    profile: makePresetProfile({
      discordId: '100000000000000002',
      username: 'wiseoldman',
      displayName: 'Wise Old Man',
      avatarIndex: 1,
      isSiteAdmin: false,
      privilegedViewMode: 'god_view',
    }),
  },
  event_mod: {
    key: 'event_mod',
    label: 'Event Mod (Gielinor)',
    badge: '🛡️ Event Mod',
    roleSummary: 'Review queue approval/feedback powers for active event',
    discordId: '100000000000000003',
    eventRole: 'event_mod',
    teamId: null,
    isCaptain: false,
    profile: makePresetProfile({
      discordId: '100000000000000003',
      username: 'modgielinor',
      displayName: 'Mod Gielinor',
      avatarIndex: 2,
      isSiteAdmin: false,
      privilegedViewMode: 'competitor',
    }),
  },
  captain_zamorak: {
    key: 'captain_zamorak',
    label: 'Captain (ChaosLord — Zamorak)',
    badge: '⚔️ Zamorak Capt',
    roleSummary: 'Order of Zamorak team captain & roster manager',
    discordId: '100000000000000004',
    eventRole: 'player',
    teamId: 'team_zamorak',
    isCaptain: true,
    profile: makePresetProfile({
      discordId: '100000000000000004',
      username: 'chaoslord',
      displayName: 'ChaosLord',
      avatarIndex: 3,
      isSiteAdmin: false,
    }),
  },
  player_zamorak: {
    key: 'player_zamorak',
    label: 'Player (BloodMage — Zamorak)',
    badge: '🏹 Zamorak',
    roleSummary: 'Competitor in Order of Zamorak',
    discordId: '100000000000000005',
    eventRole: 'player',
    teamId: 'team_zamorak',
    isCaptain: false,
    profile: makePresetProfile({
      discordId: '100000000000000005',
      username: 'bloodmage',
      displayName: 'BloodMage',
      avatarIndex: 4,
      isSiteAdmin: false,
    }),
  },
  player_saradomin: {
    key: 'player_saradomin',
    label: 'Player (HolyPaladin — Saradomin)',
    badge: '🛡️ Saradomin',
    roleSummary: 'Competitor in Saradomin Knights',
    discordId: '100000000000000006',
    eventRole: 'player',
    teamId: 'team_saradomin',
    isCaptain: true,
    profile: makePresetProfile({
      discordId: '100000000000000006',
      username: 'holypaladin',
      displayName: 'HolyPaladin',
      avatarIndex: 1,
      isSiteAdmin: false,
    }),
  },
  unassigned: {
    key: 'unassigned',
    label: 'New User (No Team)',
    badge: '🆕 Unassigned',
    roleSummary: 'Logged-in Discord user not yet assigned to a team',
    discordId: '100000000000000007',
    eventRole: 'player',
    teamId: null,
    isCaptain: false,
    profile: makePresetProfile({
      discordId: '100000000000000007',
      username: 'noob_adventurer',
      displayName: 'NoobAdventurer',
      avatarIndex: 0,
      isSiteAdmin: false,
    }),
  },
  spectator: {
    key: 'spectator',
    label: 'Spectator (Logged Out)',
    badge: '👁️ Spectator',
    roleSummary: 'Public visitor view',
    discordId: null,
    profile: null,
  },
};

export function findDevPersonaByUid(uid: string | null | undefined): DevPersonaConfig | null {
  if (!uid) return null;
  for (const key of Object.keys(DEV_PERSONAS) as MockPersonaKey[]) {
    const persona = DEV_PERSONAS[key];
    if (persona.profile?.uid === uid) {
      return persona;
    }
  }
  return null;
}

export function buildDevPersonaSignInPayload(
  personaKey: Exclude<MockPersonaKey, 'spectator'>,
  activeEventId: string = 'default'
): DevSignInPayload {
  const persona = DEV_PERSONAS[personaKey];
  if (!persona.profile) {
    throw new Error(`Persona [${personaKey}] does not have a sign-in profile.`);
  }

  return {
    discordId: persona.profile.discordId,
    discordDisplayName: persona.profile.discordDisplayName,
    discordUsername: persona.profile.discordUsername,
    avatarUrl: persona.profile.avatarUrl,
    isSiteAdmin: persona.profile.isSiteAdmin,
    privilegedViewMode: persona.profile.privilegedViewMode,
    simulateDiscordLogin: true,
    eventId: activeEventId,
    eventRole: persona.eventRole || 'player',
    teamId: persona.teamId ?? null,
    isCaptain: Boolean(persona.isCaptain),
    forceUpdateMember: false,
  };
}
