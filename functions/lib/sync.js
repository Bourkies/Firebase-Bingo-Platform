"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.onEventConfigUpdated = exports.onUserProfileUpdated = void 0;
const firestore_1 = require("firebase-functions/v2/firestore");
const firebaseAdmin_1 = require("./adapters/firebaseAdmin");
const progressionAdmin_1 = require("./adapters/progressionAdmin");
const progressionSync_1 = require("./core/progressionSync");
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
 * Re-resolves member/team-roster names on identity config changes, and recomputes
 * `teamAccess` + `standings/summary` on progression config changes (skipping archived events).
 */
exports.onEventConfigUpdated = (0, firestore_1.onDocumentUpdated)('events/{eventId}/config/main', async (event) => {
    const before = event.data?.before.data();
    const after = event.data?.after.data();
    await (0, firebaseAdmin_1.createProductionAuthIdentity)().handleEventConfigUpdated({
        eventId: event.params.eventId,
        before,
        after,
    }, { fallbackGuildId: process.env.DISCORD_GUILD_ID });
    if ((0, progressionSync_1.hasProgressionConfigChanged)(before, after)) {
        await (0, progressionAdmin_1.createProductionProgressionSync)().syncEventProgression(event.params.eventId);
    }
});
//# sourceMappingURL=sync.js.map