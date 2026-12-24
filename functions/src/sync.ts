import { onDocumentUpdated } from 'firebase-functions/v2/firestore';
import * as admin from 'firebase-admin';
import {
  syncEventMemberNames,
  syncUserAcrossNonArchivedEvents,
  type SyncableUserProfile,
} from './auth';

function hasUserIdentityChanged(
  before: Record<string, unknown>,
  after: Record<string, unknown>
): boolean {
  return (
    (before.discordDisplayName ?? null) !== (after.discordDisplayName ?? null) ||
    (before.discordUsername ?? null) !== (after.discordUsername ?? null) ||
    (before.avatarUrl ?? null) !== (after.avatarUrl ?? null) ||
    Boolean(before.hasLoggedIn) !== Boolean(after.hasLoggedIn) ||
    JSON.stringify(before.discordGuildProfiles ?? {}) !==
      JSON.stringify(after.discordGuildProfiles ?? {})
  );
}

/**
 * Fans out user profile / guild nickname / avatar changes into all non-archived event
 * `members/{uid}` docs and their team rosters without touching `users` or `config`.
 */
export const onUserProfileUpdated = onDocumentUpdated('users/{uid}', async (event) => {
  const before = event.data?.before.data();
  const after = event.data?.after.data();
  if (!before || !after) return;

  if (!hasUserIdentityChanged(before, after)) {
    return;
  }

  const uid = event.params.uid;
  await syncUserAcrossNonArchivedEvents(
    admin.firestore(),
    uid,
    after as SyncableUserProfile
  );
});

/**
 * Re-resolves member and team-roster display names & avatars whenever an event's
 * `displayNamePreference` or `discordGuildId` changes (skipping archived events).
 */
export const onEventConfigUpdated = onDocumentUpdated(
  'events/{eventId}/config/main',
  async (event) => {
    const before = event.data?.before.data();
    const after = event.data?.after.data();
    if (!before || !after) return;

    const prefChanged =
      (before.displayNamePreference ?? 'discord') !==
      (after.displayNamePreference ?? 'discord');
    const guildChanged =
      (before.discordGuildId ?? null) !== (after.discordGuildId ?? null);

    if (!prefChanged && !guildChanged) {
      return;
    }

    await syncEventMemberNames(admin.firestore(), event.params.eventId, after);
  }
);
