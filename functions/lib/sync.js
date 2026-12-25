"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.onEventConfigUpdated = exports.onUserProfileUpdated = void 0;
const firestore_1 = require("firebase-functions/v2/firestore");
const firebaseAdmin_1 = require("./adapters/firebaseAdmin");
/**
 * Sole authority for fanning out user profile / guild nickname / avatar / hasLoggedIn changes
 * into all non-archived event `members/{uid}` docs and their team rosters.
 */
exports.onUserProfileUpdated = (0, firestore_1.onDocumentUpdated)('users/{uid}', async (event) => {
    await (0, firebaseAdmin_1.createProductionAuthIdentity)().handleUserProfileUpdated({
        uid: event.params.uid,
        before: event.data?.before.data(),
        after: event.data?.after.data(),
    }, { fallbackGuildId: process.env.DISCORD_GUILD_ID });
});
/**
 * Re-resolves member and team-roster display names & avatars whenever an event's
 * `displayNamePreference` or `discordGuildId` changes (skipping archived events).
 */
exports.onEventConfigUpdated = (0, firestore_1.onDocumentUpdated)('events/{eventId}/config/main', async (event) => {
    await (0, firebaseAdmin_1.createProductionAuthIdentity)().handleEventConfigUpdated({
        eventId: event.params.eventId,
        before: event.data?.before.data(),
        after: event.data?.after.data(),
    }, { fallbackGuildId: process.env.DISCORD_GUILD_ID });
});
//# sourceMappingURL=sync.js.map