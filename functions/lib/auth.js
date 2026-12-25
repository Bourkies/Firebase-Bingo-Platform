"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.exchangeDiscordCode = void 0;
const https_1 = require("firebase-functions/v2/https");
const authIdentity_1 = require("./core/authIdentity");
const firebaseAdmin_1 = require("./adapters/firebaseAdmin");
/**
 * Exchange Discord OAuth Authorization Code for Firebase Custom Auth Token.
 * Cross-event member & team roster fan-out runs asynchronously via `onUserProfileUpdated`.
 */
exports.exchangeDiscordCode = (0, https_1.onCall)(async (request) => {
    try {
        return await (0, firebaseAdmin_1.createProductionAuthIdentity)().exchangeDiscordCode(request.data || {}, {
            clientId: process.env.DISCORD_CLIENT_ID,
            clientSecret: process.env.DISCORD_CLIENT_SECRET,
            defaultRedirectUri: process.env.DISCORD_REDIRECT_URI,
            fallbackGuildId: process.env.DISCORD_GUILD_ID,
            adminDiscordIds: process.env.ADMIN_DISCORD_IDS,
        });
    }
    catch (error) {
        if (error instanceof authIdentity_1.AuthCoreError) {
            throw new https_1.HttpsError(error.code, error.message);
        }
        console.error('Unhandled error in exchangeDiscordCode:', error);
        const message = error instanceof Error ? error.message : 'Authentication error';
        throw new https_1.HttpsError('internal', message);
    }
});
//# sourceMappingURL=auth.js.map