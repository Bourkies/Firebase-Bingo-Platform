import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { AuthCoreError, type ExchangeDiscordCodeInput } from './core/authIdentity';
import { createProductionAuthIdentity } from './adapters/firebaseAdmin';

/**
 * Exchange Discord OAuth Authorization Code for Firebase Custom Auth Token.
 * Cross-event member & team roster fan-out runs asynchronously via `onUserProfileUpdated`.
 */
export const exchangeDiscordCode = onCall<ExchangeDiscordCodeInput>(async (request) => {
  try {
    return await createProductionAuthIdentity().exchangeDiscordCode(request.data || {}, {
      clientId: process.env.DISCORD_CLIENT_ID,
      clientSecret: process.env.DISCORD_CLIENT_SECRET,
      defaultRedirectUri: process.env.DISCORD_REDIRECT_URI,
      fallbackGuildId: process.env.DISCORD_GUILD_ID,
      adminDiscordIds: process.env.ADMIN_DISCORD_IDS,
    });
  } catch (error: unknown) {
    if (error instanceof AuthCoreError) {
      throw new HttpsError(error.code, error.message);
    }
    console.error('Unhandled error in exchangeDiscordCode:', error);
    const message = error instanceof Error ? error.message : 'Authentication error';
    throw new HttpsError('internal', message);
  }
});
