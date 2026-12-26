import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { AuthCoreError, type DevSignInRequestData } from './core/authIdentity';
import { createProductionAuthIdentity } from './adapters/firebaseAdmin';

export type { DevSignInRequestData };

/**
 * Emulator-ONLY Callable Function to mint real Firebase Custom Tokens for local testing.
 * Never exported outside the emulator and refuses execution if FUNCTIONS_EMULATOR !== 'true'.
 */
export const devSignInAsPersona = onCall<DevSignInRequestData>(async (request) => {
  try {
    return await createProductionAuthIdentity().devSignInAsPersona(
      request.data || ({} as DevSignInRequestData),
      {
        isEmulator: process.env.FUNCTIONS_EMULATOR === 'true',
        fallbackGuildId: process.env.DISCORD_GUILD_ID,
      }
    );
  } catch (error: unknown) {
    if (error instanceof AuthCoreError) {
      throw new HttpsError(error.code, error.message);
    }
    console.error('Unhandled error in devSignInAsPersona:', error);
    const message = error instanceof Error ? error.message : 'Dev authentication error';
    throw new HttpsError('internal', message);
  }
});
