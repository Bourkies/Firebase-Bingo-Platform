import { httpsCallable } from 'firebase/functions';
import { signInWithCustomToken, signOut as fbSignOut } from 'firebase/auth';
import { auth, functions } from './firebase';
import type { UserProfile } from '@/types/user';

export interface ExchangeCodeResponse {
  customToken: string;
  profile: UserProfile;
}

/**
 * Initiates the Discord OAuth2 authorization redirect
 */
export function initiateDiscordLogin(redirectUriOverride?: string): void {
  const clientId = import.meta.env.VITE_DISCORD_CLIENT_ID;
  const redirectUri =
    redirectUriOverride ||
    import.meta.env.VITE_DISCORD_REDIRECT_URI ||
    `${window.location.origin}${window.location.pathname}`;

  if (!clientId) {
    console.warn('VITE_DISCORD_CLIENT_ID is not configured in environment variables.');
  }

  const params = new URLSearchParams({
    client_id: clientId || 'dummy-client-id',
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: 'identify',
    prompt: 'consent',
  });

  const discordAuthUrl = `https://discord.com/api/oauth2/authorize?${params.toString()}`;
  window.location.href = discordAuthUrl;
}

/**
 * Exchange the Discord OAuth code for a Firebase custom token and sign in
 */
export async function handleDiscordAuthCode(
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

  const result = await exchangeFn({
    code,
    redirectUri,
  });

  const { customToken, profile } = result.data;
  await signInWithCustomToken(auth, customToken);
  return profile;
}

/**
 * Sign out of Firebase Auth
 */
export async function logoutFirebaseAuth(): Promise<void> {
  await fbSignOut(auth);
}
