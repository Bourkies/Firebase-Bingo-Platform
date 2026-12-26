import { onAuthStateChanged, signInWithCustomToken, signOut as fbSignOut } from 'firebase/auth';
import { query, updateDoc, where } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { auth, functions, isUsingEmulators } from './firebase';
import {
  eventMemberDocRef,
  membersCollectionGroupRef,
  userDocRef,
} from './converters';
import { observeDoc, observeQuery } from './firestore/shared';
import { createOAuthStateNonce, saveOAuthPendingState } from '../domain/navigation';
import type { AuthSessionGateway, DevSignInPayload } from '../domain/authSession';
import type { UserProfile } from '../types/user';

export type { DevSignInPayload };

interface ExchangeCodeResponse {
  customToken: string;
  profile: UserProfile;
}

/**
 * Initiates the Discord OAuth2 authorization redirect.
 * Always requests `identify guilds.members.read` so per-event `discordGuildId`
 * lookups work dynamically without build-time env configuration.
 */
function initiateDiscordLogin(
  redirectUriOverride?: string,
  options?: { prompt?: 'none' | 'consent' }
): void {
  const clientId = import.meta.env.VITE_DISCORD_CLIENT_ID;
  const redirectUri =
    redirectUriOverride ||
    import.meta.env.VITE_DISCORD_REDIRECT_URI ||
    `${window.location.origin}${window.location.pathname}`;

  if (!clientId) {
    console.warn('VITE_DISCORD_CLIENT_ID is not configured in environment variables.');
  }

  const nonce = createOAuthStateNonce();
  try {
    saveOAuthPendingState(window.sessionStorage, {
      nonce,
      returnHash: window.location.hash || '',
    });
  } catch (err) {
    console.warn('Unable to persist Discord OAuth state in sessionStorage:', err);
  }

  const params = new URLSearchParams({
    client_id: clientId || 'dummy-client-id',
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: 'identify guilds.members.read',
    prompt: options?.prompt ?? 'consent',
    state: nonce,
  });

  window.location.href = `https://discord.com/api/oauth2/authorize?${params.toString()}`;
}

/**
 * Re-runs Discord OAuth silently (`prompt=none`) to refresh global and per-server
 * nicknames & avatars without requiring the user to sign out first.
 */
function refreshDiscordProfileRedirect(redirectUriOverride?: string): void {
  initiateDiscordLogin(redirectUriOverride, { prompt: 'none' });
}

/**
 * Exchange the Discord OAuth code for a Firebase custom token and sign in.
 */
async function handleDiscordAuthCode(
  code: string,
  redirectUriOverride?: string
): Promise<UserProfile> {
  const redirectUri =
    redirectUriOverride ||
    import.meta.env.VITE_DISCORD_REDIRECT_URI ||
    `${window.location.origin}${window.location.pathname}`;

  const exchangeFn = httpsCallable<{ code: string; redirectUri: string }, ExchangeCodeResponse>(
    functions,
    'exchangeDiscordCode'
  );

  const result = await exchangeFn({ code, redirectUri });
  const { customToken, profile } = result.data;
  await signInWithCustomToken(auth, customToken);
  return profile;
}

/**
 * Emulator-only sign in via devSignInAsPersona Cloud Function.
 */
async function devSignInWithEmulator(payload: DevSignInPayload): Promise<UserProfile> {
  if (!import.meta.env.DEV || !isUsingEmulators) {
    throw new Error('Dev persona emulator sign-in is only available in local dev emulator mode.');
  }

  const devSignInFn = httpsCallable<DevSignInPayload, ExchangeCodeResponse>(
    functions,
    'devSignInAsPersona'
  );
  const result = await devSignInFn(payload);
  const { customToken, profile } = result.data;
  await signInWithCustomToken(auth, customToken);
  return profile;
}

async function logoutFirebaseAuth(): Promise<void> {
  await fbSignOut(auth);
}

export const firebaseAuthGateway: AuthSessionGateway = {
  supportsEmulatorDevAuth: Boolean(import.meta.env.DEV && isUsingEmulators),

  subscribeAuthState(onChange) {
    return onAuthStateChanged(auth, (user) => {
      onChange(
        user
          ? {
              uid: user.uid,
              displayName: user.displayName,
              photoURL: user.photoURL,
            }
          : null
      );
    });
  },

  subscribeUserProfile(uid, onUpdate, onError) {
    return observeDoc(userDocRef(uid), onUpdate, { onError });
  },

  subscribeEventMember(eventId, uid, onUpdate, onError) {
    return observeDoc(eventMemberDocRef(eventId, uid), onUpdate, {
      onError,
      errorLevel: 'warn',
      errorMessage: `Event member listener error [${eventId}/${uid}]:`,
    });
  },

  subscribeUserMemberships(uid, onUpdate, onError) {
    const q = query(membersCollectionGroupRef(), where('uid', '==', uid));
    return observeQuery(q, (snap) => snap.docs.map((d) => d.data()), onUpdate, {
      onError,
      errorLevel: 'warn',
      errorMessage: `User memberships listener error [${uid}]:`,
    });
  },

  updatePrivilegedViewMode(uid, mode) {
    return updateDoc(userDocRef(uid), {
      privilegedViewMode: mode,
      updatedAt: Date.now(),
    });
  },

  initiateDiscordLogin(redirectUriOverride) {
    initiateDiscordLogin(redirectUriOverride);
  },

  redirectRefreshDiscordProfile(redirectUriOverride) {
    refreshDiscordProfileRedirect(redirectUriOverride);
  },

  exchangeDiscordCode(code, redirectUriOverride) {
    return handleDiscordAuthCode(code, redirectUriOverride);
  },

  devSignIn(payload) {
    return devSignInWithEmulator(payload);
  },

  signOut() {
    return logoutFirebaseAuth();
  },
};
