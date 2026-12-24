import { create } from 'zustand';
import { onAuthStateChanged, type User, type Unsubscribe } from 'firebase/auth';
import { onSnapshot } from 'firebase/firestore';
import { auth, isUsingEmulators } from '@/services/firebase';
import { userDocRef } from '@/services/converters';
import {
  subscribeEventMember,
  updateUserSiteProfile,
} from '@/services/firestore';
import {
  initiateDiscordLogin,
  handleDiscordAuthCode,
  devSignInWithEmulator,
  logoutFirebaseAuth,
  type DevSignInPayload,
} from '@/services/auth';
import {
  resolveDisplayName,
  type UserProfile,
  type EventMember,
  type EventRole,
  type PrivilegedViewMode,
} from '@/types/user';
import { createLogger } from '@/utils/logger';

const log = createLogger('Auth');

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
  preJoinName: null,
  discordUsername: opts.username,
  discordDisplayName: opts.displayName,
  discordGuildNickname: null,
  userDisplayNameOverride: null,
  adminDisplayNameOverride: null,
  username: opts.username,
  displayName: opts.displayName,
  avatarUrl: `https://cdn.discordapp.com/embed/avatars/${opts.avatarIndex}.png`,
  isNameLocked: false,
  hasSetDisplayName: true,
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
    roleSummary: 'Full platform, multi-event registry, site roles & God View',
    discordId: '100000000000000001',
    eventRole: 'event_admin',
    teamId: 'team_zamorak',
    isCaptain: false,
    profile: makePresetProfile({
      discordId: '100000000000000001',
      username: 'zezima',
      displayName: 'Zezima',
      avatarIndex: 0,
      isSiteAdmin: true,
      privilegedViewMode: 'god_view',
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

export const MOCK_PERSONAS = DEV_PERSONAS;

interface AuthState {
  currentUser: User | null;
  userProfile: UserProfile | null;
  eventMember: EventMember | null;
  subscribedEventId: string | null;
  isLoading: boolean;
  isInitialized: boolean;
  isMockAuth: boolean;
  mockPersonaKey: MockPersonaKey | null;
  privilegedViewMode: PrivilegedViewMode;
  error: string | null;

  initialize: () => () => void;
  subscribeEventMembership: (eventId: string, uid?: string | null) => () => void;
  loginWithDiscord: (redirectUriOverride?: string) => void;
  handleOAuthCode: (code: string, redirectUriOverride?: string) => Promise<UserProfile>;
  logout: () => Promise<void>;
  setMockPersona: (personaKey: MockPersonaKey, activeEventId?: string) => Promise<void>;
  signInAsCustomDevUser: (payload: DevSignInPayload) => Promise<UserProfile>;
  togglePrivilegedViewMode: () => Promise<void>;
  updateDisplayName: (displayName: string, activeEventId?: string) => Promise<void>;
  clearError: () => void;
}

let profileUnsubscribe: Unsubscribe | null = null;
let memberUnsubscribe: Unsubscribe | null = null;

const isTestEnv = () =>
  typeof import.meta !== 'undefined' && import.meta.env?.MODE === 'test';

export const useAuthStore = create<AuthState>((set, get) => ({
  currentUser: null,
  userProfile: null,
  eventMember: null,
  subscribedEventId: null,
  isLoading: true,
  isInitialized: false,
  isMockAuth: false,
  mockPersonaKey: null,
  privilegedViewMode: 'competitor',
  error: null,

  initialize: () => {
    log.debug('Initializing auth store...');
    const authUnsubscribe = onAuthStateChanged(auth, (user) => {
      if (profileUnsubscribe) {
        profileUnsubscribe();
        profileUnsubscribe = null;
      }

      if (!user) {
        if (memberUnsubscribe) {
          memberUnsubscribe();
          memberUnsubscribe = null;
        }
        log.debug('Firebase Auth: No user session (logged out/spectator).');
        set({
          currentUser: null,
          userProfile: null,
          eventMember: null,
          isLoading: false,
          isInitialized: true,
          isMockAuth: false,
          mockPersonaKey: null,
          privilegedViewMode: 'competitor',
        });
        return;
      }

      log.info(`Firebase Auth state changed: user UID=${user.uid}`);
      const matchedPersona = (Object.keys(DEV_PERSONAS) as MockPersonaKey[]).find(
        (k) => DEV_PERSONAS[k].profile?.uid === user.uid
      );

      set({
        currentUser: user,
        isLoading: true,
        isMockAuth: Boolean(matchedPersona && import.meta.env.DEV && isUsingEmulators),
        mockPersonaKey: matchedPersona ?? null,
      });

      const discordId = user.uid.startsWith('discord_')
        ? user.uid.slice('discord_'.length)
        : user.uid;

      profileUnsubscribe = onSnapshot(
        userDocRef(user.uid),
        (snap) => {
          if (snap.exists()) {
            const profile = snap.data();
            log.debug(`Firestore profile snapshot received for [${profile.displayName}] (siteAdmin=${profile.isSiteAdmin})`);
            set({
              userProfile: profile,
              privilegedViewMode: profile.privilegedViewMode || 'competitor',
              isLoading: false,
              isInitialized: true,
            });
          } else {
            log.warn(`Profile doc not found for uid=${user.uid}. Using fallback profile.`);
            const fallbackProfile: UserProfile = {
              uid: user.uid,
              discordId,
              isLegacyAccount: false,
              hasLoggedIn: true,
              isSiteAdmin: false,
              preJoinName: null,
              discordUsername: user.displayName || null,
              discordDisplayName: user.displayName || null,
              discordGuildNickname: null,
              userDisplayNameOverride: null,
              adminDisplayNameOverride: null,
              username: user.displayName || 'User',
              displayName: user.displayName || `User #${discordId.slice(-4)}`,
              avatarUrl: user.photoURL,
              isNameLocked: false,
              hasSetDisplayName: false,
              privilegedViewMode: 'competitor',
              createdForEventId: null,
              createdAt: Date.now(),
              updatedAt: Date.now(),
            };
            set({
              userProfile: fallbackProfile,
              privilegedViewMode: 'competitor',
              isLoading: false,
              isInitialized: true,
            });
          }
        },
        (err) => {
          log.error('Error listening to user profile:', err);
          set({ error: err.message, isLoading: false, isInitialized: true });
        }
      );
    });

    return () => {
      log.debug('Unsubscribing auth listener...');
      authUnsubscribe();
      if (profileUnsubscribe) {
        profileUnsubscribe();
        profileUnsubscribe = null;
      }
      if (memberUnsubscribe) {
        memberUnsubscribe();
        memberUnsubscribe = null;
      }
    };
  },

  subscribeEventMembership: (eventId, uid) => {
    if (memberUnsubscribe) {
      memberUnsubscribe();
      memberUnsubscribe = null;
    }

    if (!eventId || !uid) {
      set({ eventMember: null, subscribedEventId: eventId || null });
      return () => {};
    }

    set({ subscribedEventId: eventId });
    memberUnsubscribe = subscribeEventMember(
      eventId,
      uid,
      (member) => {
        set({ eventMember: member });
      },
      (err) => {
        log.warn('Event membership listener error:', err);
      }
    );

    return () => {
      if (memberUnsubscribe) {
        memberUnsubscribe();
        memberUnsubscribe = null;
      }
    };
  },

  loginWithDiscord: (redirectUriOverride) => {
    log.info('Initiating Discord OAuth login...');
    initiateDiscordLogin(redirectUriOverride);
  },

  handleOAuthCode: async (code, redirectUriOverride) => {
    log.info('Exchanging Discord OAuth code for custom Firebase token...');
    set({ isLoading: true, error: null });
    try {
      const profile = await handleDiscordAuthCode(code, redirectUriOverride);
      log.info(`OAuth exchange successful! Logged in as ${profile.displayName}`);
      set({
        userProfile: profile,
        privilegedViewMode: profile.privilegedViewMode || 'competitor',
        isLoading: false,
        isMockAuth: false,
        mockPersonaKey: null,
      });
      return profile;
    } catch (err: any) {
      log.error('OAuth Code handling error:', err);
      set({
        error: err?.message || 'Failed to authenticate with Discord',
        isLoading: false,
      });
      throw err;
    }
  },

  logout: async () => {
    log.info('Logging out user...');
    if (profileUnsubscribe) {
      profileUnsubscribe();
      profileUnsubscribe = null;
    }
    if (memberUnsubscribe) {
      memberUnsubscribe();
      memberUnsubscribe = null;
    }
    try {
      await logoutFirebaseAuth();
    } catch (err) {
      log.warn('Firebase signOut note:', err);
    }
    set({
      currentUser: null,
      userProfile: null,
      eventMember: null,
      isMockAuth: false,
      mockPersonaKey: null,
      privilegedViewMode: 'competitor',
      isLoading: false,
    });
    log.info('User logged out successfully.');
  },

  setMockPersona: async (personaKey, activeEventId = 'default') => {
    log.info(`Switching dev persona to: ${personaKey}`);
    const persona = DEV_PERSONAS[personaKey];

    if (personaKey === 'spectator' || !persona.profile) {
      await get().logout();
      set({ isInitialized: true });
      return;
    }

    // In Vitest unit tests, update in-memory store synchronously without network
    if (isTestEnv()) {
      set({
        currentUser: null,
        userProfile: persona.profile,
        eventMember: {
          uid: persona.profile.uid,
          discordId: persona.profile.discordId,
          eventId: activeEventId,
          role: persona.eventRole || 'player',
          teamId: persona.teamId ?? null,
          isCaptain: Boolean(persona.isCaptain),
          displayName: persona.profile.displayName,
          avatarUrl: persona.profile.avatarUrl,
          updatedAt: Date.now(),
        },
        isMockAuth: true,
        mockPersonaKey: personaKey,
        privilegedViewMode: persona.profile.privilegedViewMode,
        isLoading: false,
        isInitialized: true,
        error: null,
      });
      return;
    }

    set({ isLoading: true, error: null });
    try {
      const profile = await devSignInWithEmulator({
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
      });
      set({
        userProfile: profile,
        isMockAuth: true,
        mockPersonaKey: personaKey,
        privilegedViewMode: profile.privilegedViewMode || 'competitor',
        isLoading: false,
        isInitialized: true,
      });
    } catch (err: any) {
      log.error('Emulator persona sign-in failed:', err);
      set({ error: err?.message || 'Emulator persona sign-in failed', isLoading: false });
      throw err;
    }
  },

  signInAsCustomDevUser: async (payload) => {
    set({ isLoading: true, error: null });
    try {
      const profile = await devSignInWithEmulator(payload);
      set({
        userProfile: profile,
        isMockAuth: true,
        mockPersonaKey: null,
        privilegedViewMode: profile.privilegedViewMode || 'competitor',
        isLoading: false,
        isInitialized: true,
      });
      return profile;
    } catch (err: any) {
      set({ error: err?.message || 'Dev sign-in failed', isLoading: false });
      throw err;
    }
  },

  togglePrivilegedViewMode: async () => {
    const { userProfile, privilegedViewMode } = get();
    if (!userProfile) return;

    const nextMode: PrivilegedViewMode =
      privilegedViewMode === 'god_view' ? 'competitor' : 'god_view';

    log.info(`Toggling privileged view mode to: ${nextMode}`);
    set({
      privilegedViewMode: nextMode,
      userProfile: { ...userProfile, privilegedViewMode: nextMode },
    });

    if (!isTestEnv()) {
      try {
        await updateUserSiteProfile(userProfile.uid, { privilegedViewMode: nextMode });
      } catch (err) {
        log.error('Failed to update privileged view mode in Firestore:', err);
      }
    }
  },

  updateDisplayName: async (newDisplayName, activeEventId) => {
    const { userProfile } = get();
    if (!userProfile) return;
    if (userProfile.isNameLocked) {
      throw new Error('Your display name has been locked by an administrator.');
    }

    const trimmed = newDisplayName.trim();
    const nextOverride = trimmed.length > 0 ? trimmed : null;
    const nextResolved = resolveDisplayName({
      ...userProfile,
      userDisplayNameOverride: nextOverride,
    });

    log.info(`Updating user display name override from "${userProfile.displayName}" to "${nextResolved}"`);

    const optimistic: UserProfile = {
      ...userProfile,
      userDisplayNameOverride: nextOverride,
      displayName: nextResolved,
      hasSetDisplayName: true,
      updatedAt: Date.now(),
    };
    set({ userProfile: optimistic });

    if (!isTestEnv()) {
      const saved = await updateUserSiteProfile(
        userProfile.uid,
        {
          userDisplayNameOverride: nextOverride,
          hasSetDisplayName: true,
        },
        activeEventId
      );
      set({ userProfile: saved });
    }
  },

  clearError: () => set({ error: null }),
}));
