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
  userMemberships: Record<string, EventMember>;
  isMembershipsSettled: boolean;
  isLoading: boolean;
  isInitialized: boolean;
  isMockAuth: boolean;
  mockPersonaKey: string | null;
  privilegedViewMode: PrivilegedViewMode;
  error: string | null;

  initialize: () => () => void;
  loginWithDiscord: (redirectUriOverride?: string) => void;
  handleOAuthCode: (code: string, redirectUriOverride?: string) => Promise<UserProfile>;
  logout: () => Promise<void>;
  signInAsDevUser: (payload: DevSignInPayload, personaKey?: string | null) => Promise<UserProfile>;
  togglePrivilegedViewMode: () => Promise<boolean>;
  refreshDiscordProfile: (activeEventId?: string) => Promise<void>;
  clearError: () => void;
}

const DEFAULT_AUTH_RETRY_DELAYS_MS = [1500, 4000, 10000, 20000];

export interface AuthStoreOptions {
  retryDelaysMs?: number[];
}

export function createAuthStore(
  gateway: AuthSessionGateway,
  options?: AuthStoreOptions
) {
  const retryDelaysMs = options?.retryDelaysMs ?? DEFAULT_AUTH_RETRY_DELAYS_MS;
  let profileUnsubscribe: AuthUnsubscribe | null = null;
  let membershipsUnsubscribe: AuthUnsubscribe | null = null;
  let profileRetryTimer: ReturnType<typeof setTimeout> | null = null;
  let membershipsRetryTimer: ReturnType<typeof setTimeout> | null = null;
  let membershipsOwnerUid: string | null = null;
  let authGeneration = 0;

  const cleanupProfileListener = () => {
    if (profileRetryTimer !== null) {
      clearTimeout(profileRetryTimer);
      profileRetryTimer = null;
    }
    if (profileUnsubscribe) {
      const unsub = profileUnsubscribe;
      profileUnsubscribe = null;
      unsub();
    }
  };

  const cleanupMembershipsListener = () => {
    if (membershipsRetryTimer !== null) {
      clearTimeout(membershipsRetryTimer);
      membershipsRetryTimer = null;
    }
    if (membershipsUnsubscribe) {
      const unsub = membershipsUnsubscribe;
      membershipsUnsubscribe = null;
      unsub();
    }
  };

  return create<AuthState>((set, get) => {
    const attachMembershipsListener = (
      uid: string,
      sessionGen: number,
      attempt: number
    ) => {
      if (sessionGen !== authGeneration) return;
      cleanupMembershipsListener();

      let syncErrored = false;
      let registered = false;
      let nextAttempt = attempt;

      const unsub = gateway.subscribeUserMemberships(
        uid,
        (members) => {
          if (sessionGen !== authGeneration) return;
          nextAttempt = 0;
          const byEvent: Record<string, EventMember> = {};
          for (const m of members) {
            byEvent[m.eventId] = m;
          }
          set({
            userMemberships: byEvent,
            isMembershipsSettled: true,
          });
        },
        (err) => {
          if (sessionGen !== authGeneration) return;
          log.warn('User memberships listener error:', err);
          syncErrored = true;
          if (registered) {
            cleanupMembershipsListener();
          }
          set({ isMembershipsSettled: true });
          if (nextAttempt < retryDelaysMs.length) {
            const delayMs = retryDelaysMs[nextAttempt];
            const retryAttempt = nextAttempt + 1;
            membershipsRetryTimer = setTimeout(() => {
              membershipsRetryTimer = null;
              if (sessionGen !== authGeneration) return;
              attachMembershipsListener(uid, sessionGen, retryAttempt);
            }, delayMs);
          }
        }
      );

      if (syncErrored || sessionGen !== authGeneration) {
        unsub();
        return;
      }
      membershipsUnsubscribe = unsub;
      registered = true;
    };

    const attachProfileListener = (
      uid: string,
      identityFallback: { uid: string; displayName: string | null; photoURL: string | null },
      sessionGen: number,
      attempt: number
    ) => {
      if (sessionGen !== authGeneration) return;
      cleanupProfileListener();

      let syncErrored = false;
      let registered = false;
      let nextAttempt = attempt;

      const unsub = gateway.subscribeUserProfile(
        uid,
        (profile) => {
          if (sessionGen !== authGeneration) return;
          nextAttempt = 0;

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
          } else if (get().userProfile?.uid === uid) {
            log.debug(`Waiting for server profile snapshot for uid=${uid}...`);
            set({
              isLoading: false,
              isInitialized: true,
            });
          } else {
            log.warn(`Profile doc not found for uid=${uid}. Using fallback profile.`);
            set({
              userProfile: buildFallbackUserProfile(identityFallback),
              privilegedViewMode: 'competitor',
              isLoading: false,
              isInitialized: true,
            });
          }
        },
        (err) => {
          if (sessionGen !== authGeneration) return;
          log.error('Error listening to user profile:', err);
          syncErrored = true;
          if (registered) {
            cleanupProfileListener();
          }
          set({
            error: getErrorMessage(err, 'Failed to load user profile'),
            isLoading: false,
            isInitialized: true,
          });
          if (nextAttempt < retryDelaysMs.length) {
            const delayMs = retryDelaysMs[nextAttempt];
            const retryAttempt = nextAttempt + 1;
            profileRetryTimer = setTimeout(() => {
              profileRetryTimer = null;
              if (sessionGen !== authGeneration) return;
              attachProfileListener(uid, identityFallback, sessionGen, retryAttempt);
            }, delayMs);
          }
        }
      );

      if (syncErrored || sessionGen !== authGeneration) {
        unsub();
        return;
      }
      profileUnsubscribe = unsub;
      registered = true;
    };

    return {
    userProfile: null,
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
          log.debug('Auth session: no active user (logged out / spectator).');
          membershipsOwnerUid = null;
          set({
            userProfile: null,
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
        const hasSameMembershipsOwner = membershipsOwnerUid === identity.uid;
        membershipsOwnerUid = identity.uid;
        set({
          isLoading: true,
          userMemberships: hasSameMembershipsOwner ? get().userMemberships : {},
          isMembershipsSettled: hasSameMembershipsOwner ? get().isMembershipsSettled : false,
          isMockAuth: hasSameMembershipsOwner
            ? get().isMockAuth
            : gateway.supportsEmulatorDevAuth && get().isMockAuth,
          mockPersonaKey: hasSameMembershipsOwner ? get().mockPersonaKey : null,
        });

        attachMembershipsListener(identity.uid, sessionGen, 0);
        attachProfileListener(identity.uid, identity, sessionGen, 0);
      });

      return () => {
        log.debug('Unsubscribing auth listener...');
        authUnsubscribe();
        if (authGeneration >= initGeneration) {
          authGeneration += 1;
          cleanupProfileListener();
          cleanupMembershipsListener();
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
        const isNewMembershipsOwner = profile.uid !== membershipsOwnerUid;
        set({
          userProfile: profile,
          ...(isNewMembershipsOwner
            ? { userMemberships: {}, isMembershipsSettled: false }
            : {}),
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
      membershipsOwnerUid = null;
      cleanupProfileListener();
      cleanupMembershipsListener();
      try {
        await gateway.signOut();
      } catch (err: unknown) {
        log.warn('Sign out note:', err);
      }
      set({
        userProfile: null,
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
        const isNewMembershipsOwner = profile.uid !== membershipsOwnerUid;
        set({
          userProfile: profile,
          ...(isNewMembershipsOwner
            ? { userMemberships: {}, isMembershipsSettled: false }
            : {}),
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
  };
  });
}

export const useAuthStore = createAuthStore(firebaseAuthGateway);
