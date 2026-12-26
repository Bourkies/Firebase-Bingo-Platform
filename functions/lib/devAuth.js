"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.devSignInAsPersona = void 0;
const https_1 = require("firebase-functions/v2/https");
const authIdentity_1 = require("./core/authIdentity");
const firebaseAdmin_1 = require("./adapters/firebaseAdmin");
/**
 * Emulator-ONLY Callable Function to mint real Firebase Custom Tokens for local testing.
 * Never exported outside the emulator and refuses execution if FUNCTIONS_EMULATOR !== 'true'.
 */
exports.devSignInAsPersona = (0, https_1.onCall)(async (request) => {
    try {
        return await (0, firebaseAdmin_1.createProductionAuthIdentity)().devSignInAsPersona(request.data || {}, {
            isEmulator: process.env.FUNCTIONS_EMULATOR === 'true',
            fallbackGuildId: process.env.DISCORD_GUILD_ID,
        });
    }
    catch (error) {
        if (error instanceof authIdentity_1.AuthCoreError) {
            throw new https_1.HttpsError(error.code, error.message);
        }
        console.error('Unhandled error in devSignInAsPersona:', error);
        const message = error instanceof Error ? error.message : 'Dev authentication error';
        throw new https_1.HttpsError('internal', message);
    }
});
//# sourceMappingURL=devAuth.js.map