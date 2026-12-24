"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.onEventConfigUpdated = exports.onUserProfileUpdated = void 0;
const firestore_1 = require("firebase-functions/v2/firestore");
const admin = __importStar(require("firebase-admin"));
const auth_1 = require("./auth");
function hasUserIdentityChanged(before, after) {
    return ((before.discordDisplayName ?? null) !== (after.discordDisplayName ?? null) ||
        (before.discordUsername ?? null) !== (after.discordUsername ?? null) ||
        (before.avatarUrl ?? null) !== (after.avatarUrl ?? null) ||
        Boolean(before.hasLoggedIn) !== Boolean(after.hasLoggedIn) ||
        JSON.stringify(before.discordGuildProfiles ?? {}) !==
            JSON.stringify(after.discordGuildProfiles ?? {}));
}
/**
 * Fans out user profile / guild nickname / avatar changes into all non-archived event
 * `members/{uid}` docs and their team rosters without touching `users` or `config`.
 */
exports.onUserProfileUpdated = (0, firestore_1.onDocumentUpdated)('users/{uid}', async (event) => {
    const before = event.data?.before.data();
    const after = event.data?.after.data();
    if (!before || !after)
        return;
    if (!hasUserIdentityChanged(before, after)) {
        return;
    }
    const uid = event.params.uid;
    await (0, auth_1.syncUserAcrossNonArchivedEvents)(admin.firestore(), uid, after);
});
/**
 * Re-resolves member and team-roster display names & avatars whenever an event's
 * `displayNamePreference` or `discordGuildId` changes (skipping archived events).
 */
exports.onEventConfigUpdated = (0, firestore_1.onDocumentUpdated)('events/{eventId}/config/main', async (event) => {
    const before = event.data?.before.data();
    const after = event.data?.after.data();
    if (!before || !after)
        return;
    const prefChanged = (before.displayNamePreference ?? 'discord') !==
        (after.displayNamePreference ?? 'discord');
    const guildChanged = (before.discordGuildId ?? null) !== (after.discordGuildId ?? null);
    if (!prefChanged && !guildChanged) {
        return;
    }
    await (0, auth_1.syncEventMemberNames)(admin.firestore(), event.params.eventId, after);
});
//# sourceMappingURL=sync.js.map