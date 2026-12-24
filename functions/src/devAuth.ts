import { onCall, HttpsError } from 'firebase-functions/v2/https';
import * as admin from 'firebase-admin';
import {
  resolveEventAvatarUrl,
  resolveEventDisplayName,
  resolveGlobalDisplayName,
  type DiscordGuildProfile,
} from './shared/identity';
import { syncUserAcrossNonArchivedEvents } from './auth';

export interface DevSignInRequestData {
  discordId: string;
  discordDisplayName?: string | null;
  discordUsername?: string | null;
  discordGuildProfiles?: Record<string, DiscordGuildProfile>;
  avatarUrl?: string | null;
  isSiteAdmin?: boolean;
  privilegedViewMode?: 'competitor' | 'god_view';
  simulateDiscordLogin?: boolean;
  eventId?: string;
  eventRole?: 'event_admin' | 'event_mod' | 'player';
  teamId?: string | null;
  isCaptain?: boolean;
  adminName?: string | null;
  forceAdminName?: boolean;
  forceUpdateMember?: boolean;
}

/**
 * Emulator-ONLY Callable Function to mint real Firebase Custom Tokens for local testing.
 * Never exported outside the emulator and refuses execution if FUNCTIONS_EMULATOR !== 'true'.
 */
export const devSignInAsPersona = onCall<DevSignInRequestData>(async (request) => {
  if (process.env.FUNCTIONS_EMULATOR !== 'true') {
    throw new HttpsError(
      'failed-precondition',
      'devSignInAsPersona is strictly disabled outside Firebase Emulators.'
    );
  }

  const data = request.data || ({} as DevSignInRequestData);
  const rawDiscordId = String(data.discordId || '').trim();
  const cleanDiscordId = rawDiscordId.startsWith('discord_')
    ? rawDiscordId.slice('discord_'.length)
    : rawDiscordId;

  if (!cleanDiscordId || cleanDiscordId.startsWith('legacy_')) {
    throw new HttpsError(
      'invalid-argument',
      'Valid Discord ID required; legacy_* accounts cannot be signed into.'
    );
  }

  const uid = `discord_${cleanDiscordId}`;
  const db = admin.firestore();
  const userRef = db.collection('users').doc(uid);
  const existingSnap = await userRef.get();
  const existing = existingSnap.exists ? existingSnap.data() || {} : {};
  const now = Date.now();

  const simulateLogin = data.simulateDiscordLogin !== false;
  const hasLoggedIn = simulateLogin ? true : Boolean(existing.hasLoggedIn);

  const discordUsername =
    data.discordUsername !== undefined
      ? data.discordUsername
      : existing.discordUsername ?? (simulateLogin ? `User_${cleanDiscordId.slice(-4)}` : null);
  const discordDisplayName =
    data.discordDisplayName !== undefined
      ? data.discordDisplayName
      : existing.discordDisplayName ?? (simulateLogin ? discordUsername : null);
  const discordGuildProfiles: Record<string, DiscordGuildProfile> =
    data.discordGuildProfiles !== undefined
      ? data.discordGuildProfiles
      : (existing.discordGuildProfiles as Record<string, DiscordGuildProfile>) || {};

  const isSiteAdmin =
    typeof data.isSiteAdmin === 'boolean'
      ? data.isSiteAdmin
      : Boolean(existing.isSiteAdmin);

  const avatarUrl =
    data.avatarUrl !== undefined
      ? data.avatarUrl
      : existing.avatarUrl ??
        `https://cdn.discordapp.com/embed/avatars/${parseInt(cleanDiscordId.slice(-2) || '0', 10) % 5}.png`;

  const displayName = resolveGlobalDisplayName({
    discordId: cleanDiscordId,
    discordDisplayName,
    discordUsername,
  });

  const privilegedViewMode =
    data.privilegedViewMode ||
    (existing.privilegedViewMode === 'god_view' ? 'god_view' : 'competitor');

  const profilePayload = {
    uid,
    discordId: cleanDiscordId,
    isLegacyAccount: false,
    hasLoggedIn,
    isSiteAdmin,
    discordUsername,
    discordDisplayName,
    discordGuildProfiles,
    username: discordUsername || '',
    displayName,
    avatarUrl,
    privilegedViewMode,
    createdForEventId:
      typeof existing.createdForEventId === 'string' ? existing.createdForEventId : null,
    createdAt: typeof existing.createdAt === 'number' ? existing.createdAt : now,
    updatedAt: now,
  };

  await userRef.set(profilePayload);

  // Optionally upsert event membership for this persona in the active event
  if (data.eventId && (data.eventRole || data.teamId !== undefined || data.forceUpdateMember)) {
    const memberRef = db
      .collection('events')
      .doc(data.eventId)
      .collection('members')
      .doc(uid);
    const memberSnap = await memberRef.get();
    if (!memberSnap.exists || data.forceUpdateMember) {
      const cfgSnap = await db
        .collection('events')
        .doc(data.eventId)
        .collection('config')
        .doc('main')
        .get();
      const cfg = cfgSnap.exists ? cfgSnap.data() || {} : {};
      const existingMember = memberSnap.exists ? memberSnap.data() || {} : {};
      const adminName =
        data.adminName !== undefined ? data.adminName : existingMember.adminName ?? null;
      const forceAdminName =
        data.forceAdminName !== undefined
          ? Boolean(data.forceAdminName)
          : Boolean(existingMember.forceAdminName);
      const eventGuildId =
        typeof cfg.discordGuildId === 'string' && cfg.discordGuildId.trim()
          ? cfg.discordGuildId.trim()
          : null;
      const preference = cfg.displayNamePreference === 'admin' ? 'admin' : 'discord';

      const eventDisplayName = resolveEventDisplayName({
        discordId: cleanDiscordId,
        discordDisplayName,
        discordUsername,
        avatarUrl,
        discordGuildProfiles,
        eventGuildId,
        adminName,
        forceAdminName,
        preference,
      });
      const eventAvatarUrl = resolveEventAvatarUrl({
        avatarUrl,
        discordGuildProfiles,
        eventGuildId,
      });

      await memberRef.set(
        {
          uid,
          discordId: cleanDiscordId,
          eventId: data.eventId,
          role: data.eventRole || existingMember.role || 'player',
          teamId: data.teamId !== undefined ? data.teamId : existingMember.teamId ?? null,
          isCaptain:
            typeof data.isCaptain === 'boolean'
              ? data.isCaptain
              : Boolean(existingMember.isCaptain),
          adminName,
          forceAdminName,
          displayName: eventDisplayName,
          avatarUrl: eventAvatarUrl,
          updatedAt: now,
        },
        { merge: true }
      );
    }
  }

  await syncUserAcrossNonArchivedEvents(db, uid, profilePayload);

  const customToken = await admin.auth().createCustomToken(uid, {
    discordId: cleanDiscordId,
    isSiteAdmin,
  });

  return {
    customToken,
    profile: profilePayload,
  };
});
