import { onCall, HttpsError } from 'firebase-functions/v2/https';
import * as admin from 'firebase-admin';
import { resolveDisplayName, syncMemberRosterSnapshots } from './auth';

export interface DevSignInRequestData {
  discordId: string;
  preJoinName?: string | null;
  discordDisplayName?: string | null;
  discordGuildNickname?: string | null;
  discordUsername?: string | null;
  avatarUrl?: string | null;
  isSiteAdmin?: boolean;
  privilegedViewMode?: 'competitor' | 'god_view';
  simulateDiscordLogin?: boolean;
  eventId?: string;
  eventRole?: 'event_admin' | 'event_mod' | 'player';
  teamId?: string | null;
  isCaptain?: boolean;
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

  const preJoinName =
    data.preJoinName !== undefined ? data.preJoinName : existing.preJoinName ?? null;
  const discordUsername =
    data.discordUsername !== undefined
      ? data.discordUsername
      : existing.discordUsername ?? (simulateLogin ? `User_${cleanDiscordId.slice(-4)}` : null);
  const discordDisplayName =
    data.discordDisplayName !== undefined
      ? data.discordDisplayName
      : existing.discordDisplayName ?? (simulateLogin ? preJoinName || discordUsername : null);
  const discordGuildNickname =
    data.discordGuildNickname !== undefined
      ? data.discordGuildNickname
      : existing.discordGuildNickname ?? null;
  const userDisplayNameOverride = existing.userDisplayNameOverride ?? null;
  const adminDisplayNameOverride = existing.adminDisplayNameOverride ?? null;

  const isSiteAdmin =
    typeof data.isSiteAdmin === 'boolean'
      ? data.isSiteAdmin
      : Boolean(existing.isSiteAdmin);

  const avatarUrl =
    data.avatarUrl !== undefined
      ? data.avatarUrl
      : existing.avatarUrl ??
        `https://cdn.discordapp.com/embed/avatars/${parseInt(cleanDiscordId.slice(-2) || '0', 10) % 5}.png`;

  const displayName = resolveDisplayName({
    discordId: cleanDiscordId,
    adminDisplayNameOverride,
    userDisplayNameOverride,
    discordGuildNickname,
    discordDisplayName,
    preJoinName,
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
    preJoinName,
    discordUsername,
    discordDisplayName,
    discordGuildNickname,
    userDisplayNameOverride,
    adminDisplayNameOverride,
    username: discordUsername || '',
    displayName,
    avatarUrl,
    isNameLocked: Boolean(existing.isNameLocked),
    hasSetDisplayName:
      existing.hasSetDisplayName !== undefined ? Boolean(existing.hasSetDisplayName) : true,
    privilegedViewMode,
    createdAt: typeof existing.createdAt === 'number' ? existing.createdAt : now,
    updatedAt: now,
  };

  await userRef.set(profilePayload, { merge: true });

  // Optionally upsert event membership for this persona in the active event
  if (data.eventId && (data.eventRole || data.teamId !== undefined || data.forceUpdateMember)) {
    const memberRef = db
      .collection('events')
      .doc(data.eventId)
      .collection('members')
      .doc(uid);
    const memberSnap = await memberRef.get();
    if (!memberSnap.exists || data.forceUpdateMember) {
      const existingMember = memberSnap.exists ? memberSnap.data() || {} : {};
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
          displayName,
          avatarUrl,
          updatedAt: now,
        },
        { merge: true }
      );
    }
  }

  await syncMemberRosterSnapshots(db, uid, displayName, avatarUrl, hasLoggedIn);

  const customToken = await admin.auth().createCustomToken(uid, {
    discordId: cleanDiscordId,
    isSiteAdmin,
  });

  return {
    customToken,
    profile: profilePayload,
  };
});
