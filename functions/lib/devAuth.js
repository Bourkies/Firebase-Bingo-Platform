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
exports.devSignInAsPersona = void 0;
const https_1 = require("firebase-functions/v2/https");
const admin = __importStar(require("firebase-admin"));
const identity_1 = require("./shared/identity");
const auth_1 = require("./auth");
/**
 * Emulator-ONLY Callable Function to mint real Firebase Custom Tokens for local testing.
 * Never exported outside the emulator and refuses execution if FUNCTIONS_EMULATOR !== 'true'.
 */
exports.devSignInAsPersona = (0, https_1.onCall)(async (request) => {
    if (process.env.FUNCTIONS_EMULATOR !== 'true') {
        throw new https_1.HttpsError('failed-precondition', 'devSignInAsPersona is strictly disabled outside Firebase Emulators.');
    }
    const data = request.data || {};
    const rawDiscordId = String(data.discordId || '').trim();
    const cleanDiscordId = rawDiscordId.startsWith('discord_')
        ? rawDiscordId.slice('discord_'.length)
        : rawDiscordId;
    if (!cleanDiscordId || cleanDiscordId.startsWith('legacy_')) {
        throw new https_1.HttpsError('invalid-argument', 'Valid Discord ID required; legacy_* accounts cannot be signed into.');
    }
    const uid = `discord_${cleanDiscordId}`;
    const db = admin.firestore();
    const userRef = db.collection('users').doc(uid);
    const existingSnap = await userRef.get();
    const existing = existingSnap.exists ? existingSnap.data() || {} : {};
    const now = Date.now();
    const simulateLogin = data.simulateDiscordLogin !== false;
    const hasLoggedIn = simulateLogin ? true : Boolean(existing.hasLoggedIn);
    const discordUsername = data.discordUsername !== undefined
        ? data.discordUsername
        : existing.discordUsername ?? (simulateLogin ? `User_${cleanDiscordId.slice(-4)}` : null);
    const discordDisplayName = data.discordDisplayName !== undefined
        ? data.discordDisplayName
        : existing.discordDisplayName ?? (simulateLogin ? discordUsername : null);
    const discordGuildProfiles = data.discordGuildProfiles !== undefined
        ? data.discordGuildProfiles
        : existing.discordGuildProfiles || {};
    const isSiteAdmin = typeof data.isSiteAdmin === 'boolean'
        ? data.isSiteAdmin
        : Boolean(existing.isSiteAdmin);
    const avatarUrl = data.avatarUrl !== undefined
        ? data.avatarUrl
        : existing.avatarUrl ??
            `https://cdn.discordapp.com/embed/avatars/${parseInt(cleanDiscordId.slice(-2) || '0', 10) % 5}.png`;
    const displayName = (0, identity_1.resolveGlobalDisplayName)({
        discordId: cleanDiscordId,
        discordDisplayName,
        discordUsername,
    });
    const privilegedViewMode = data.privilegedViewMode ||
        (existing.privilegedViewMode === 'god_view' ? 'god_view' : 'competitor');
    const profilePayload = {
        uid,
        discordId: cleanDiscordId,
        isLegacyAccount: false,
        hasLoggedIn,
        isSiteAdmin,
        discordUsername,
        discordDisplayName,
        discordGuildProfiles,
        username: discordUsername || '',
        displayName,
        avatarUrl,
        privilegedViewMode,
        createdForEventId: typeof existing.createdForEventId === 'string' ? existing.createdForEventId : null,
        createdAt: typeof existing.createdAt === 'number' ? existing.createdAt : now,
        updatedAt: now,
    };
    await userRef.set(profilePayload);
    // Optionally upsert event membership for this persona in the active event
    if (data.eventId && (data.eventRole || data.teamId !== undefined || data.forceUpdateMember)) {
        const memberRef = db
            .collection('events')
            .doc(data.eventId)
            .collection('members')
            .doc(uid);
        const memberSnap = await memberRef.get();
        if (!memberSnap.exists || data.forceUpdateMember) {
            const cfgSnap = await db
                .collection('events')
                .doc(data.eventId)
                .collection('config')
                .doc('main')
                .get();
            const cfg = cfgSnap.exists ? cfgSnap.data() || {} : {};
            const existingMember = memberSnap.exists ? memberSnap.data() || {} : {};
            const adminName = data.adminName !== undefined ? data.adminName : existingMember.adminName ?? null;
            const forceAdminName = data.forceAdminName !== undefined
                ? Boolean(data.forceAdminName)
                : Boolean(existingMember.forceAdminName);
            const eventGuildId = typeof cfg.discordGuildId === 'string' && cfg.discordGuildId.trim()
                ? cfg.discordGuildId.trim()
                : null;
            const preference = cfg.displayNamePreference === 'admin' ? 'admin' : 'discord';
            const eventDisplayName = (0, identity_1.resolveEventDisplayName)({
                discordId: cleanDiscordId,
                discordDisplayName,
                discordUsername,
                avatarUrl,
                discordGuildProfiles,
                eventGuildId,
                adminName,
                forceAdminName,
                preference,
            });
            const eventAvatarUrl = (0, identity_1.resolveEventAvatarUrl)({
                avatarUrl,
                discordGuildProfiles,
                eventGuildId,
            });
            await memberRef.set({
                uid,
                discordId: cleanDiscordId,
                eventId: data.eventId,
                role: data.eventRole || existingMember.role || 'player',
                teamId: data.teamId !== undefined ? data.teamId : existingMember.teamId ?? null,
                isCaptain: typeof data.isCaptain === 'boolean'
                    ? data.isCaptain
                    : Boolean(existingMember.isCaptain),
                adminName,
                forceAdminName,
                displayName: eventDisplayName,
                avatarUrl: eventAvatarUrl,
                updatedAt: now,
            }, { merge: true });
        }
    }
    await (0, auth_1.syncUserAcrossNonArchivedEvents)(db, uid, profilePayload);
    const customToken = await admin.auth().createCustomToken(uid, {
        discordId: cleanDiscordId,
        isSiteAdmin,
    });
    return {
        customToken,
        profile: profilePayload,
    };
});
//# sourceMappingURL=devAuth.js.map