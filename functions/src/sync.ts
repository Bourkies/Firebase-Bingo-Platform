import { onDocumentUpdated } from 'firebase-functions/v2/firestore';
import { createProductionAuthIdentity } from './adapters/firebaseAdmin';
import { createProductionProgressionSync } from './adapters/progressionAdmin';
import { hasProgressionConfigChanged } from './core/progressionSync';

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
 * Re-resolves member/team-roster names on identity config changes, and recomputes
 * `teamAccess` + `standings/summary` on progression config changes (skipping archived events).
 */
export const onEventConfigUpdated = onDocumentUpdated(
  'events/{eventId}/config/main',
  async (event) => {
    const before = event.data?.before.data();
    const after = event.data?.after.data();

    await createProductionAuthIdentity().handleEventConfigUpdated(
      {
        eventId: event.params.eventId,
        before,
        after,
      },
      { fallbackGuildId: process.env.DISCORD_GUILD_ID }
    );

    if (hasProgressionConfigChanged(before, after)) {
      await createProductionProgressionSync().syncEventProgression(event.params.eventId);
    }
  }
);
