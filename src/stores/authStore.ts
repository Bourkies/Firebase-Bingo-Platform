import { create } from 'zustand';
import { onAuthStateChanged, type User, type Unsubscribe } from 'firebase/auth';
import { onSnapshot } from 'firebase/firestore';
import { auth } from '@/services/firebase';
import { userDocRef } from '@/services/converters';
import { saveUserProfile } from '@/services/firestore';
import { initiateDiscordLogin, handleDiscordAuthCode, logoutFirebaseAuth } from '@/services/auth';
import type { UserProfile, PrivilegedViewMode } from '@/types/user';

export type MockPersonaKey = 'admin' | 'mod' | 'captain_a' | 'player_a' | 'player_b' | 'spectator';

export interface MockPersonaConfig {
  key: MockPersonaKey;
  label: string;
  badge: string;
  roleSummary: string;
  profile: UserProfile | null;
}

export const MOCK_PERSONAS: Record<MockPersonaKey, MockPersonaConfig> = {
  admin: {
    key: 'admin',
    label: 'Admin (Zezima)',
    badge: '👑 Admin',
    roleSummary: 'Full platform access + God View & Playing Competitor toggles',
    profile: {
      discordId: 'mock_admin_999',
      username: 'AdminZezima',
      displayName: 'Admin Zezima',
      avatarUrl: 'https://cdn.discordapp.com/embed/avatars/0.png',
      roles: ['admin', 'player'],
      teamId: 'team_a',
      isNameLocked: false,
      hasSetDisplayName: true,
      privilegedViewMode: 'god_view',
      createdAt: 1700000000000,
      updatedAt: 1700000000000,
    },
  },
  mod: {
    key: 'mod',
    label: 'Moderator (Gielinor)',
    badge: '🛡️ Mod',
    roleSummary: 'Submission review & approval powers',
    profile: {
      discordId: 'mock_mod_888',
      username: 'ModGielinor',
      displayName: 'Mod Gielinor',
      avatarUrl: 'https://cdn.discordapp.com/embed/avatars/1.png',
      roles: ['mod', 'player'],
      teamId: null,
      isNameLocked: false,
      hasSetDisplayName: true,
      privilegedViewMode: 'god_view',
      createdAt: 1700000000000,
      updatedAt: 1700000000000,
    },
  },
  captain_a: {
    key: 'captain_a',
    label: 'Captain (Varrock - Team A)',
    badge: '⚔️ Team A Captain',
    roleSummary: 'Team A leader & roster management',
    profile: {
      discordId: 'mock_captain_111',
      username: 'CaptainVarrock',
      displayName: 'Captain Varrock',
      avatarUrl: 'https://cdn.discordapp.com/embed/avatars/2.png',
      roles: ['captain', 'player'],
      teamId: 'team_a',
      isNameLocked: false,
      hasSetDisplayName: true,
      privilegedViewMode: 'competitor',
      createdAt: 1700000000000,
      updatedAt: 1700000000000,
    },
  },
  player_a: {
    key: 'player_a',
    label: 'Player (Bwana - Team A)',
    badge: '🏹 Team A Player',
    roleSummary: 'Competitor in Team A',
    profile: {
      discordId: 'mock_player_222',
      username: 'IronmanBwana',
      displayName: 'Ironman Bwana',
      avatarUrl: 'https://cdn.discordapp.com/embed/avatars/3.png',
      roles: ['player'],
      teamId: 'team_a',
      isNameLocked: false,
      hasSetDisplayName: true,
      privilegedViewMode: 'competitor',
      createdAt: 1700000000000,
      updatedAt: 1700000000000,
    },
  },
  player_b: {
    key: 'player_b',
    label: 'Player (Knight - Team B)',
    badge: '🧙‍♂️ Team B Player',
    roleSummary: 'Competitor in Team B',
    profile: {
      discordId: 'mock_player_333',
      username: 'FaladorKnight',
      displayName: 'Falador Knight',
      avatarUrl: 'https://cdn.discordapp.com/embed/avatars/4.png',
      roles: ['player'],
      teamId: 'team_b',
      isNameLocked: false,
      hasSetDisplayName: true,
      privilegedViewMode: 'competitor',
      createdAt: 1700000000000,
      updatedAt: 1700000000000,
    },
  },
  spectator: {
    key: 'spectator',
    label: 'Spectator (Logged Out)',
    badge: '👁️ Spectator',
    roleSummary: 'Public visitor view',
    profile: null,
  },
};

interface AuthState {
  currentUser: User | null;
  userProfile: UserProfile | null;
  isLoading: boolean;
  isInitialized: boolean;
  isMockAuth: boolean;
  mockPersonaKey: MockPersonaKey | null;
  privilegedViewMode: PrivilegedViewMode;
  error: string | null;

  // Actions
  initialize: () => () => void;
  loginWithDiscord: (redirectUriOverride?: string) => void;
  handleOAuthCode: (code: string, redirectUriOverride?: string) => Promise<UserProfile>;
  logout: () => Promise<void>;
  setMockPersona: (personaKey: MockPersonaKey) => void;
  togglePrivilegedViewMode: () => Promise<void>;
  updateDisplayName: (displayName: string) => Promise<void>;
  clearError: () => void;
}

let profileUnsubscribe: Unsubscribe | null = null;

export const useAuthStore = create<AuthState>((set, get) => ({
  currentUser: null,
  userProfile: null,
  isLoading: true,
  isInitialized: false,
  isMockAuth: false,
  mockPersonaKey: null,
  privilegedViewMode: 'competitor',
  error: null,

  initialize: () => {
    // Check if a mock persona was previously selected in localStorage for dev
    const savedMockKey = (typeof window !== 'undefined'
      ? localStorage.getItem('fir_bingo_mock_persona')
      : null) as MockPersonaKey | null;

    if (savedMockKey && MOCK_PERSONAS[savedMockKey]) {
      const persona = MOCK_PERSONAS[savedMockKey];
      set({
        userProfile: persona.profile,
        currentUser: null,
        isMockAuth: true,
        mockPersonaKey: savedMockKey,
        privilegedViewMode: persona.profile?.privilegedViewMode || 'competitor',
        isLoading: false,
        isInitialized: true,
      });
      return () => {};
    }

    const authUnsubscribe = onAuthStateChanged(auth, (user) => {
      // Clean up previous profile listener if exists
      if (profileUnsubscribe) {
        profileUnsubscribe();
        profileUnsubscribe = null;
      }

      if (!user) {
        set({
          currentUser: null,
          userProfile: null,
          isLoading: false,
          isInitialized: true,
          isMockAuth: false,
          mockPersonaKey: null,
        });
        return;
      }

      set({ currentUser: user, isLoading: true });

      // Extract discordId from UID (e.g. 'discord_123456789')
      const discordId = user.uid.startsWith('discord_')
        ? user.uid.replace('discord_', '')
        : user.uid;

      // Subscribe to real-time profile updates
      profileUnsubscribe = onSnapshot(
        userDocRef(discordId),
        (snap) => {
          if (snap.exists()) {
            const profile = snap.data();
            set({
              userProfile: profile,
              privilegedViewMode: profile.privilegedViewMode || 'competitor',
              isLoading: false,
              isInitialized: true,
              isMockAuth: false,
            });
          } else {
            // Profile document not found yet (e.g. just logged in)
            const fallbackProfile: UserProfile = {
              discordId,
              username: user.displayName || 'User',
              displayName: user.displayName || 'User',
              avatarUrl: user.photoURL,
              roles: ['player'],
              teamId: null,
              isNameLocked: false,
              hasSetDisplayName: false,
              privilegedViewMode: 'competitor',
              createdAt: Date.now(),
              updatedAt: Date.now(),
            };
            set({
              userProfile: fallbackProfile,
              privilegedViewMode: 'competitor',
              isLoading: false,
              isInitialized: true,
              isMockAuth: false,
            });
          }
        },
        (err) => {
          console.error('Error listening to user profile:', err);
          set({ error: err.message, isLoading: false, isInitialized: true });
        }
      );
    });

    return () => {
      authUnsubscribe();
      if (profileUnsubscribe) {
        profileUnsubscribe();
        profileUnsubscribe = null;
      }
    };
  },

  loginWithDiscord: (redirectUriOverride) => {
    // Clear mock auth if active
    if (typeof window !== 'undefined') {
      localStorage.removeItem('fir_bingo_mock_persona');
    }
    initiateDiscordLogin(redirectUriOverride);
  },

  handleOAuthCode: async (code, redirectUriOverride) => {
    set({ isLoading: true, error: null });
    try {
      const profile = await handleDiscordAuthCode(code, redirectUriOverride);
      set({
        userProfile: profile,
        privilegedViewMode: profile.privilegedViewMode || 'competitor',
        isLoading: false,
        isMockAuth: false,
        mockPersonaKey: null,
      });
      return profile;
    } catch (err: any) {
      console.error('OAuth Code handling error:', err);
      set({
        error: err?.message || 'Failed to authenticate with Discord',
        isLoading: false,
      });
      throw err;
    }
  },

  logout: async () => {
    if (profileUnsubscribe) {
      profileUnsubscribe();
      profileUnsubscribe = null;
    }
    if (typeof window !== 'undefined') {
      localStorage.removeItem('fir_bingo_mock_persona');
    }
    await logoutFirebaseAuth();
    set({
      currentUser: null,
      userProfile: null,
      isMockAuth: false,
      mockPersonaKey: null,
      privilegedViewMode: 'competitor',
      isLoading: false,
    });
  },

  setMockPersona: (personaKey: MockPersonaKey) => {
    if (profileUnsubscribe) {
      profileUnsubscribe();
      profileUnsubscribe = null;
    }

    const persona = MOCK_PERSONAS[personaKey];
    if (typeof window !== 'undefined') {
      if (personaKey === 'spectator') {
        localStorage.removeItem('fir_bingo_mock_persona');
      } else {
        localStorage.setItem('fir_bingo_mock_persona', personaKey);
      }
    }

    set({
      currentUser: null,
      userProfile: persona.profile,
      isMockAuth: personaKey !== 'spectator',
      mockPersonaKey: personaKey === 'spectator' ? null : personaKey,
      privilegedViewMode: persona.profile?.privilegedViewMode || 'competitor',
      isLoading: false,
      isInitialized: true,
      error: null,
    });
  },

  togglePrivilegedViewMode: async () => {
    const { userProfile, privilegedViewMode, isMockAuth } = get();
    if (!userProfile) return;

    const nextMode: PrivilegedViewMode =
      privilegedViewMode === 'god_view' ? 'competitor' : 'god_view';

    set({ privilegedViewMode: nextMode });

    if (!isMockAuth) {
      try {
        await saveUserProfile({
          ...userProfile,
          privilegedViewMode: nextMode,
        });
      } catch (err) {
        console.error('Failed to update privileged view mode in Firestore:', err);
      }
    } else {
      set({
        userProfile: {
          ...userProfile,
          privilegedViewMode: nextMode,
        },
      });
    }
  },

  updateDisplayName: async (newDisplayName: string) => {
    const { userProfile, isMockAuth } = get();
    if (!userProfile) return;

    const trimmed = newDisplayName.trim();
    if (!trimmed) return;

    const updatedProfile: UserProfile = {
      ...userProfile,
      displayName: trimmed,
      hasSetDisplayName: true,
      updatedAt: Date.now(),
    };

    set({ userProfile: updatedProfile });

    if (!isMockAuth) {
      await saveUserProfile(updatedProfile);
    }
  },

  clearError: () => set({ error: null }),
}));
