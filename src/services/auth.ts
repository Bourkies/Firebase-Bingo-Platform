import { httpsCallable } from 'firebase/functions';
import { signInWithCustomToken, signOut as fbSignOut } from 'firebase/auth';
import { auth, functions, isUsingEmulators } from './firebase';
import type { DiscordGuildProfile, EventRole, PrivilegedViewMode, UserProfile } from '@/types/user';

export interface ExchangeCodeResponse {
  customToken: string;
  profile: UserProfile;
}

export interface DevSignInPayload {
  discordId: string;
  discordDisplayName?: string | null;
  discordUsername?: string | null;
  discordGuildProfiles?: Record<string, DiscordGuildProfile>;
  avatarUrl?: string | null;
  isSiteAdmin?: boolean;
  privilegedViewMode?: PrivilegedViewMode;
  simulateDiscordLogin?: boolean;
  eventId?: string;
  eventRole?: EventRole;
  teamId?: string | null;
  isCaptain?: boolean;
  adminName?: string | null;
  forceAdminName?: boolean;
  forceUpdateMember?: boolean;
}

/**
 * Initiates the Discord OAuth2 authorization redirect.
 * Always requests `identify guilds.members.read` so per-event `discordGuildId`
 * lookups work dynamically without build-time env configuration.
 */
export function initiateDiscordLogin(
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

  const params = new URLSearchParams({
    client_id: clientId || 'dummy-client-id',
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: 'identify guilds.members.read',
    prompt: options?.prompt ?? 'consent',
  });

  window.location.href = `https://discord.com/api/oauth2/authorize?${params.toString()}`;
}

/**
 * Re-runs Discord OAuth silently (`prompt=none`) to refresh global and per-server
 * nicknames & avatars without requiring the user to sign out first.
 */
export function refreshDiscordProfileRedirect(redirectUriOverride?: string): void {
  initiateDiscordLogin(redirectUriOverride, { prompt: 'none' });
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

  const result = await exchangeFn({ code, redirectUri });
  const { customToken, profile } = result.data;
  await signInWithCustomToken(auth, customToken);
  return profile;
}

/**
 * Emulator-only sign in via devSignInAsPersona Cloud Function.
 */
export async function devSignInWithEmulator(payload: DevSignInPayload): Promise<UserProfile> {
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

/**
 * Sign out of Firebase Auth
 */
export async function logoutFirebaseAuth(): Promise<void> {
  await fbSignOut(auth);
}
