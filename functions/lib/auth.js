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
exports.resolveDisplayName = resolveDisplayName;
exports.syncMemberRosterSnapshots = syncMemberRosterSnapshots;
const https_1 = require("firebase-functions/v2/https");
const admin = __importStar(require("firebase-admin"));
const DISCORD_SNOWFLAKE_REGEX = /^\d{17,20}$/;
const cleanStr = (val) => {
    if (typeof val !== 'string')
        return null;
    const trimmed = val.trim();
    return trimmed.length > 0 ? trimmed : null;
};
/**
 * Resolves effective display name matching src/types/user.ts identically:
 * adminDisplayNameOverride > userDisplayNameOverride > discordGuildNickname > discordDisplayName > preJoinName > discordUsername > User #<last4>
 */
function resolveDisplayName(p) {
    return (cleanStr(p.adminDisplayNameOverride) ||
        cleanStr(p.userDisplayNameOverride) ||
        cleanStr(p.discordGuildNickname) ||
        cleanStr(p.discordDisplayName) ||
        cleanStr(p.preJoinName) ||
        cleanStr(p.discordUsername) ||
        `User #${(p.discordId || '0000').slice(-4)}`);
}
/**
 * Propagate refreshed displayName, avatarUrl, and hasLoggedIn into all event member docs
 * and their team's roster array.
 */
async function syncMemberRosterSnapshots(db, uid, displayName, avatarUrl, hasLoggedIn) {
    const membersSnap = await db.collectionGroup('members').where('uid', '==', uid).get();
    if (membersSnap.empty)
        return;
    for (const memberDoc of membersSnap.docs) {
        const memberData = memberDoc.data();
        await memberDoc.ref.update({
            displayName,
            avatarUrl,
            updatedAt: Date.now(),
        });
        const eventId = memberData.eventId;
        const teamId = memberData.teamId;
        if (eventId && teamId) {
            const teamRef = db.collection('events').doc(eventId).collection('teams').doc(teamId);
            const teamSnap = await teamRef.get();
            if (teamSnap.exists) {
                const teamData = teamSnap.data() || {};
                const roster = Array.isArray(teamData.roster) ? teamData.roster : [];
                let changed = false;
                const nextRoster = roster.map((entry) => {
                    if (entry && entry.uid === uid) {
                        changed = true;
                        return {
                            ...entry,
                            displayName,
                            avatarUrl,
                            hasLoggedIn,
                        };
                    }
                    return entry;
                });
                if (changed) {
                    const nextMembers = nextRoster.map((r) => r.displayName).filter(Boolean);
                    const teamUpdate = {
                        roster: nextRoster,
                        members: nextMembers,
                        updatedAt: Date.now(),
                    };
                    if (teamData.captainId === uid) {
                        teamUpdate.captainName = displayName;
                    }
                    await teamRef.update(teamUpdate);
                }
            }
        }
    }
}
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
            code,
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
        if (!DISCORD_SNOWFLAKE_REGEX.test(discordUser.id)) {
            throw new https_1.HttpsError('invalid-argument', 'Invalid Discord snowflake returned by Discord API.');
        }
        // 3. Optional Guild Nickname / Guild Avatar Lookup
        let guildNickname = null;
        let guildAvatarHash = null;
        const guildId = cleanStr(process.env.DISCORD_GUILD_ID);
        if (guildId) {
            try {
                const guildRes = await fetch(`https://discord.com/api/users/@me/guilds/${guildId}/member`, {
                    headers: {
                        Authorization: `Bearer ${tokenData.access_token}`,
                    },
                });
                if (guildRes.ok) {
                    const memberData = (await guildRes.json());
                    guildNickname = cleanStr(memberData.nick);
                    guildAvatarHash = cleanStr(memberData.avatar);
                }
            }
            catch (guildErr) {
                console.warn('Optional Discord guild member lookup skipped:', guildErr);
            }
        }
        // 4. Format Avatar URL (prefer guild avatar if present, fallback to global Discord avatar)
        let avatarUrl = null;
        if (guildId && guildAvatarHash) {
            const ext = guildAvatarHash.startsWith('a_') ? 'gif' : 'png';
            avatarUrl = `https://cdn.discordapp.com/guilds/${guildId}/users/${discordUser.id}/avatars/${guildAvatarHash}.${ext}?size=128`;
        }
        else if (discordUser.avatar) {
            const ext = discordUser.avatar.startsWith('a_') ? 'gif' : 'png';
            avatarUrl = `https://cdn.discordapp.com/avatars/${discordUser.id}/${discordUser.avatar}.${ext}?size=128`;
        }
        else {
            const index = parseInt(discordUser.discriminator || '0', 10) % 5;
            avatarUrl = `https://cdn.discordapp.com/embed/avatars/${index}.png`;
        }
        const discordDisplayName = cleanStr(discordUser.global_name) || discordUser.username;
        const uid = `discord_${discordUser.id}`;
        // 5. Firestore User Profile Management (preserve pre-registered fields & overrides)
        const db = admin.firestore();
        const userRef = db.collection('users').doc(uid);
        const userDoc = await userRef.get();
        const now = Date.now();
        const adminIds = (process.env.ADMIN_DISCORD_IDS || '')
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean);
        const existing = userDoc.exists ? userDoc.data() || {} : {};
        const isSiteAdmin = Boolean(existing.isSiteAdmin) || adminIds.includes(discordUser.id);
        const preJoinName = cleanStr(existing.preJoinName);
        const userDisplayNameOverride = cleanStr(existing.userDisplayNameOverride);
        const adminDisplayNameOverride = cleanStr(existing.adminDisplayNameOverride);
        const isNameLocked = Boolean(existing.isNameLocked);
        const hasSetDisplayName = Boolean(existing.hasSetDisplayName);
        const privilegedViewMode = existing.privilegedViewMode === 'god_view' ? 'god_view' : 'competitor';
        const resolvedName = resolveDisplayName({
            discordId: discordUser.id,
            adminDisplayNameOverride,
            userDisplayNameOverride,
            discordGuildNickname: guildNickname,
            discordDisplayName,
            preJoinName,
            discordUsername: discordUser.username,
        });
        const profilePayload = {
            uid,
            discordId: discordUser.id,
            isLegacyAccount: false,
            hasLoggedIn: true,
            isSiteAdmin,
            preJoinName,
            discordUsername: discordUser.username,
            discordDisplayName,
            discordGuildNickname: guildNickname,
            userDisplayNameOverride,
            adminDisplayNameOverride,
            username: discordUser.username,
            displayName: resolvedName,
            avatarUrl,
            isNameLocked,
            hasSetDisplayName,
            privilegedViewMode,
            createdAt: typeof existing.createdAt === 'number' ? existing.createdAt : now,
            updatedAt: now,
        };
        await userRef.set(profilePayload, { merge: true });
        // Propagate updated displayName/avatar to event members and team rosters
        await syncMemberRosterSnapshots(db, uid, resolvedName, avatarUrl, true);
        // 6. Mint Firebase Custom Token
        const customToken = await admin.auth().createCustomToken(uid, {
            discordId: discordUser.id,
            isSiteAdmin,
        });
        return {
            customToken,
            profile: profilePayload,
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