import { create } from 'zustand';
import {
  buildFallbackUserProfile,
  type AuthSessionGateway,
  type AuthUnsubscribe,
  type DevSignInPayload,
} from '@/domain/authSession';
import { firebaseAuthGateway } from '@/services/auth';
import type { EventMember, PrivilegedViewMode, UserProfile } from '@/types/user';
import { createLogger } from '@/utils/logger';

const log = createLogger('Auth');

const getErrorMessage = (err: unknown, fallback: string): string =>
  err instanceof Error && err.message ? err.message : fallback;

export interface AuthState {
  userProfile: UserProfile | null;
  eventMember: EventMember | null;
  userMemberships: Record<string, EventMember>;
  isMembershipsSettled: boolean;
  isLoading: boolean;
  isInitialized: boolean;
  isMockAuth: boolean;
  mockPersonaKey: string | null;
  privilegedViewMode: PrivilegedViewMode;
  error: string | null;

  initialize: () => () => void;
  subscribeEventMembership: (eventId: string, uid?: string | null) => () => void;
  loginWithDiscord: (redirectUriOverride?: string) => void;
  handleOAuthCode: (code: string, redirectUriOverride?: string) => Promise<UserProfile>;
  logout: () => Promise<void>;
  signInAsDevUser: (payload: DevSignInPayload, personaKey?: string | null) => Promise<UserProfile>;
  togglePrivilegedViewMode: () => Promise<boolean>;
  refreshDiscordProfile: (activeEventId?: string) => Promise<void>;
  clearError: () => void;
}

export function createAuthStore(gateway: AuthSessionGateway) {
  let profileUnsubscribe: AuthUnsubscribe | null = null;
  let membershipsUnsubscribe: AuthUnsubscribe | null = null;
  let activeMembershipEventId: string | null = null;
  let activeMembershipUid: string | null = null;
  let authGeneration = 0;
  let memberGeneration = 0;

  const cleanupProfileListener = () => {
    if (profileUnsubscribe) {
      profileUnsubscribe();
      profileUnsubscribe = null;
    }
  };

  const cleanupMembershipsListener = () => {
    if (membershipsUnsubscribe) {
      membershipsUnsubscribe();
      membershipsUnsubscribe = null;
    }
  };

  return create<AuthState>((set, get) => ({
    userProfile: null,
    eventMember: null,
    userMemberships: {},
    isMembershipsSettled: false,
    isLoading: true,
    isInitialized: false,
    isMockAuth: false,
    mockPersonaKey: null,
    privilegedViewMode: 'competitor',
    error: null,

    initialize: () => {
      log.debug('Initializing auth store...');
      const initGeneration = authGeneration;
      const authUnsubscribe = gateway.subscribeAuthState((identity) => {
        const sessionGen = ++authGeneration;
        cleanupProfileListener();
        cleanupMembershipsListener();

        if (!identity) {
          memberGeneration += 1;
          activeMembershipEventId = null;
          activeMembershipUid = null;
          log.debug('Auth session: no active user (logged out / spectator).');
          set({
            userProfile: null,
            eventMember: null,
            userMemberships: {},
            isMembershipsSettled: true,
            isLoading: false,
            isInitialized: true,
            isMockAuth: false,
            mockPersonaKey: null,
            privilegedViewMode: 'competitor',
          });
          return;
        }

        log.info(`Auth state changed: UID=${identity.uid}`);
        const prevProfile = get().userProfile;
        const isSameUser = prevProfile?.uid === identity.uid;
        if (!isSameUser) {
          activeMembershipUid = activeMembershipEventId ? identity.uid : null;
        }
        set({
          isLoading: true,
          userMemberships: isSameUser ? get().userMemberships : {},
          eventMember: isSameUser ? get().eventMember : null,
          isMembershipsSettled: isSameUser ? get().isMembershipsSettled : false,
          isMockAuth: isSameUser ? get().isMockAuth : gateway.supportsEmulatorDevAuth && get().isMockAuth,
          mockPersonaKey: isSameUser ? get().mockPersonaKey : null,
        });

        membershipsUnsubscribe = gateway.subscribeUserMemberships(
          identity.uid,
          (members) => {
            if (sessionGen !== authGeneration) return;
            const byEvent: Record<string, EventMember> = {};
            for (const m of members) {
              byEvent[m.eventId] = m;
            }
            const nextEventMember =
              activeMembershipEventId && activeMembershipUid === identity.uid
                ? (byEvent[activeMembershipEventId] ?? null)
                : get().eventMember;
            set({
              userMemberships: byEvent,
              eventMember: nextEventMember,
              isMembershipsSettled: true,
            });
          },
          (err) => {
            if (sessionGen !== authGeneration) return;
            log.warn('User memberships listener error:', err);
            set({ isMembershipsSettled: true });
          }
        );

        profileUnsubscribe = gateway.subscribeUserProfile(
          identity.uid,
          (profile) => {
            if (sessionGen !== authGeneration) return;

            if (profile) {
              log.debug(
                `Profile snapshot received for [${profile.displayName}] (siteAdmin=${profile.isSiteAdmin})`
              );
              set({
                userProfile: profile,
                privilegedViewMode: profile.privilegedViewMode || 'competitor',
                isLoading: false,
                isInitialized: true,
              });
            } else {
              log.warn(`Profile doc not found for uid=${identity.uid}. Using fallback profile.`);
              set({
                userProfile: buildFallbackUserProfile(identity),
                privilegedViewMode: 'competitor',
                isLoading: false,
                isInitialized: true,
              });
            }
          },
          (err) => {
            if (sessionGen !== authGeneration) return;
            log.error('Error listening to user profile:', err);
            set({
              error: getErrorMessage(err, 'Failed to load user profile'),
              isLoading: false,
              isInitialized: true,
            });
          }
        );
      });

      return () => {
        log.debug('Unsubscribing auth listener...');
        authUnsubscribe();
        if (authGeneration >= initGeneration) {
          authGeneration += 1;
          memberGeneration += 1;
          activeMembershipEventId = null;
          activeMembershipUid = null;
          cleanupProfileListener();
          cleanupMembershipsListener();
        }
      };
    },

    subscribeEventMembership: (eventId, uid) => {
      const currentMemberGen = ++memberGeneration;
      activeMembershipEventId = eventId || null;
      activeMembershipUid = uid || null;

      if (!eventId || !uid) {
        set({ eventMember: null });
        return () => {
          if (currentMemberGen === memberGeneration) {
            activeMembershipEventId = null;
            activeMembershipUid = null;
          }
        };
      }

      set({ eventMember: get().userMemberships[eventId] ?? null });

      return () => {
        if (currentMemberGen === memberGeneration) {
          activeMembershipEventId = null;
          activeMembershipUid = null;
          memberGeneration += 1;
        }
      };
    },

    loginWithDiscord: (redirectUriOverride) => {
      log.info('Initiating Discord OAuth login...');
      gateway.initiateDiscordLogin(redirectUriOverride);
    },

    handleOAuthCode: async (code, redirectUriOverride) => {
      log.info('Exchanging Discord OAuth code for custom Firebase token...');
      set({ isLoading: true, error: null });
      try {
        const profile = await gateway.exchangeDiscordCode(code, redirectUriOverride);
        log.info(`OAuth exchange successful! Logged in as ${profile.displayName}`);
        set({
          userProfile: profile,
          privilegedViewMode: profile.privilegedViewMode || 'competitor',
          isLoading: false,
          isInitialized: true,
          isMockAuth: false,
          mockPersonaKey: null,
        });
        return profile;
      } catch (err: unknown) {
        log.error('OAuth Code handling error:', err);
        set({
          error: getErrorMessage(err, 'Failed to authenticate with Discord'),
          isLoading: false,
        });
        throw err;
      }
    },

    logout: async () => {
      log.info('Logging out user...');
      authGeneration += 1;
      memberGeneration += 1;
      activeMembershipEventId = null;
      activeMembershipUid = null;
      cleanupProfileListener();
      cleanupMembershipsListener();
      try {
        await gateway.signOut();
      } catch (err: unknown) {
        log.warn('Sign out note:', err);
      }
      set({
        userProfile: null,
        eventMember: null,
        userMemberships: {},
        isMembershipsSettled: true,
        isMockAuth: false,
        mockPersonaKey: null,
        privilegedViewMode: 'competitor',
        isLoading: false,
        isInitialized: true,
      });
      log.info('User logged out successfully.');
    },

    signInAsDevUser: async (payload, personaKey = null) => {
      log.info(`Signing in dev user: ${personaKey ?? payload.discordId}`);
      set({ isLoading: true, error: null });
      try {
        const profile = await gateway.devSignIn(payload);
        set({
          userProfile: profile,
          isMockAuth: true,
          mockPersonaKey: personaKey,
          privilegedViewMode: profile.privilegedViewMode || 'competitor',
          isLoading: false,
          isInitialized: true,
        });
        return profile;
      } catch (err: unknown) {
        log.error('Dev sign-in failed:', err);
        set({
          error: getErrorMessage(err, 'Dev sign-in failed'),
          isLoading: false,
        });
        throw err;
      }
    },

    togglePrivilegedViewMode: async () => {
      const { userProfile, privilegedViewMode } = get();
      if (!userProfile) return false;

      const prevMode = privilegedViewMode;
      const nextMode: PrivilegedViewMode = prevMode === 'god_view' ? 'competitor' : 'god_view';

      log.info(`Toggling privileged view mode to: ${nextMode}`);
      set({
        privilegedViewMode: nextMode,
        userProfile: { ...userProfile, privilegedViewMode: nextMode },
        error: null,
      });

      try {
        await gateway.updatePrivilegedViewMode(userProfile.uid, nextMode);
        return true;
      } catch (err: unknown) {
        log.error('Failed to update privileged view mode:', err);
        const latestProfile = get().userProfile;
        const message = getErrorMessage(err, 'Failed to update privileged view mode');
        if (latestProfile?.uid === userProfile.uid) {
          set({
            privilegedViewMode: prevMode,
            userProfile: { ...latestProfile, privilegedViewMode: prevMode },
            error: message,
          });
        } else {
          set({ error: message });
        }
        return false;
      }
    },

    refreshDiscordProfile: async (activeEventId) => {
      const { userProfile } = get();
      if (!userProfile) return;

      if (gateway.supportsEmulatorDevAuth) {
        log.info(`Refreshing Discord profile via emulator for [${userProfile.discordId}]`);
        try {
          const refreshed = await gateway.devSignIn({
            discordId: userProfile.discordId,
            simulateDiscordLogin: true,
            eventId: activeEventId,
            forceUpdateMember: false,
          });
          set({ userProfile: refreshed, error: null });
          return;
        } catch (err: unknown) {
          log.error('Emulator Discord profile refresh failed:', err);
          set({ error: getErrorMessage(err, 'Failed to refresh Discord profile') });
          throw err;
        }
      }

      log.info('Redirecting to Discord OAuth to refresh global & server profile...');
      gateway.redirectRefreshDiscordProfile();
    },

    clearError: () => set({ error: null }),
  }));
}

export const useAuthStore = createAuthStore(firebaseAuthGateway);
