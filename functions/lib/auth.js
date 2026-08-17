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
exports.exchangeDiscordCode = void 0;
const https_1 = require("firebase-functions/v2/https");
const admin = __importStar(require("firebase-admin"));
/**
 * Exchange Discord OAuth Authorization Code for Firebase Custom Auth Token
 */
exports.exchangeDiscordCode = (0, https_1.onCall)(async (request) => {
    const data = request.data;
    const code = data?.code;
    const redirectUri = data?.redirectUri;
    if (!code || typeof code !== 'string') {
        throw new https_1.HttpsError('invalid-argument', 'Missing or invalid authorization code.');
    }
    const clientId = process.env.DISCORD_CLIENT_ID;
    const clientSecret = process.env.DISCORD_CLIENT_SECRET;
    if (!clientId || !clientSecret) {
        throw new https_1.HttpsError('failed-precondition', 'Discord OAuth is not configured on the server. Please set DISCORD_CLIENT_ID and DISCORD_CLIENT_SECRET.');
    }
    const effectiveRedirectUri = redirectUri || process.env.DISCORD_REDIRECT_URI;
    if (!effectiveRedirectUri) {
        throw new https_1.HttpsError('invalid-argument', 'Missing redirectUri parameter.');
    }
    try {
        // 1. Exchange code for Discord Access Token
        const tokenParams = new URLSearchParams({
            client_id: clientId,
            client_secret: clientSecret,
            grant_type: 'authorization_code',
            code: code,
            redirect_uri: effectiveRedirectUri,
        });
        const tokenRes = await fetch('https://discord.com/api/oauth2/token', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/x-www-form-urlencoded',
            },
            body: tokenParams.toString(),
        });
        if (!tokenRes.ok) {
            const errText = await tokenRes.text();
            console.error('Discord token exchange failed:', errText);
            throw new https_1.HttpsError('unauthenticated', `Discord token exchange failed: ${errText}`);
        }
        const tokenData = (await tokenRes.json());
        // 2. Fetch User Profile from Discord API
        const userRes = await fetch('https://discord.com/api/users/@me', {
            headers: {
                Authorization: `Bearer ${tokenData.access_token}`,
            },
        });
        if (!userRes.ok) {
            const errText = await userRes.text();
            console.error('Failed to fetch Discord user info:', errText);
            throw new https_1.HttpsError('internal', `Failed to fetch Discord user profile: ${errText}`);
        }
        const discordUser = (await userRes.json());
        // 3. Format Avatar URL
        let avatarUrl = '';
        if (discordUser.avatar) {
            const ext = discordUser.avatar.startsWith('a_') ? 'gif' : 'png';
            avatarUrl = `https://cdn.discordapp.com/avatars/${discordUser.id}/${discordUser.avatar}.${ext}?size=128`;
        }
        else {
            const index = parseInt(discordUser.discriminator || '0', 10) % 5;
            avatarUrl = `https://cdn.discordapp.com/embed/avatars/${index}.png`;
        }
        const displayName = discordUser.global_name || discordUser.username;
        const uid = `discord_${discordUser.id}`;
        // 4. Firestore User Profile Management
        const db = admin.firestore();
        const userRef = db.collection('users').doc(uid);
        const userDoc = await userRef.get();
        let roles = ['player'];
        let teamId = null;
        let isNameLocked = false;
        let hasSetDisplayName = false;
        let privilegedViewMode = 'competitor';
        let storedDisplayName = displayName;
        const adminIds = (process.env.ADMIN_DISCORD_IDS || '')
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean);
        if (adminIds.includes(discordUser.id)) {
            roles = ['admin', 'player'];
        }
        if (userDoc.exists) {
            const existingData = userDoc.data() || {};
            roles = existingData.roles || roles;
            if (adminIds.includes(discordUser.id) && !roles.includes('admin')) {
                roles = ['admin', ...roles];
            }
            teamId = existingData.teamId || null;
            isNameLocked = !!existingData.isNameLocked;
            hasSetDisplayName = !!existingData.hasSetDisplayName;
            privilegedViewMode = existingData.privilegedViewMode || 'competitor';
            storedDisplayName = existingData.displayName || displayName;
            await userRef.update({
                username: discordUser.username,
                displayName: isNameLocked ? storedDisplayName : (existingData.displayName || displayName),
                avatarUrl: avatarUrl,
                updatedAt: Date.now(),
            });
        }
        else {
            const newProfile = {
                discordId: discordUser.id,
                username: discordUser.username,
                displayName: displayName,
                avatarUrl: avatarUrl,
                roles: roles,
                teamId: null,
                isNameLocked: false,
                hasSetDisplayName: false,
                privilegedViewMode: 'competitor',
                createdAt: Date.now(),
                updatedAt: Date.now(),
            };
            await userRef.set(newProfile);
        }
        // 5. Mint Firebase Custom Token
        const customToken = await admin.auth().createCustomToken(uid, {
            discordId: discordUser.id,
            roles: roles,
            teamId: teamId,
        });
        return {
            customToken,
            profile: {
                discordId: discordUser.id,
                username: discordUser.username,
                displayName: storedDisplayName,
                avatarUrl,
                roles,
                teamId,
                isNameLocked,
                hasSetDisplayName,
                privilegedViewMode,
            },
        };
    }
    catch (error) {
        if (error instanceof https_1.HttpsError) {
            throw error;
        }
        console.error('Unhandled error in exchangeDiscordCode:', error);
        throw new https_1.HttpsError('internal', error?.message || 'Authentication error');
    }
});
//# sourceMappingURL=auth.js.map