import { onDocumentUpdated } from 'firebase-functions/v2/firestore';
import { createProductionAuthIdentity } from './adapters/firebaseAdmin';

/**
 * Sole authority for fanning out user profile / guild nickname / avatar / hasLoggedIn changes
 * into all non-archived event `members/{uid}` docs and their team rosters.
 */
export const onUserProfileUpdated = onDocumentUpdated('users/{uid}', async (event) => {
  await createProductionAuthIdentity().handleUserProfileUpdated(
    {
      uid: event.params.uid,
      before: event.data?.before.data(),
      after: event.data?.after.data(),
    },
    { fallbackGuildId: process.env.DISCORD_GUILD_ID }
  );
});

/**
 * Re-resolves member and team-roster display names & avatars whenever an event's
 * `displayNamePreference` or `discordGuildId` changes (skipping archived events).
 */
export const onEventConfigUpdated = onDocumentUpdated(
  'events/{eventId}/config/main',
  async (event) => {
    await createProductionAuthIdentity().handleEventConfigUpdated(
      {
        eventId: event.params.eventId,
        before: event.data?.before.data(),
        after: event.data?.after.data(),
      },
      { fallbackGuildId: process.env.DISCORD_GUILD_ID }
    );
  }
);
