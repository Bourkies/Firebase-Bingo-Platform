"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createFetchDiscordOAuthAdapter = createFetchDiscordOAuthAdapter;
const authIdentity_1 = require("../core/authIdentity");
/**
 * Production HTTP adapter for Discord OAuth2 token exchange and profile/guild lookups.
 * Distinguishes non-membership (`403`/`404`) from transient failures (`429`/`5xx`/network).
 */
function createFetchDiscordOAuthAdapter(fetchImpl = fetch) {
    return {
        async exchangeAuthorizationCode({ code, redirectUri, clientId, clientSecret }) {
            const tokenParams = new URLSearchParams({
                client_id: clientId,
                client_secret: clientSecret,
                grant_type: 'authorization_code',
                code,
                redirect_uri: redirectUri,
            });
            const tokenRes = await fetchImpl('https://discord.com/api/oauth2/token', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/x-www-form-urlencoded',
                },
                body: tokenParams.toString(),
            });
            if (!tokenRes.ok) {
                const errText = await tokenRes.text();
                console.error('Discord token exchange failed:', errText);
                throw new authIdentity_1.AuthCoreError('unauthenticated', `Discord token exchange failed: ${errText}`);
            }
            const tokenData = (await tokenRes.json());
            return { accessToken: tokenData.access_token };
        },
        async fetchCurrentUser(accessToken) {
            const userRes = await fetchImpl('https://discord.com/api/users/@me', {
                headers: {
                    Authorization: `Bearer ${accessToken}`,
                },
            });
            if (!userRes.ok) {
                const errText = await userRes.text();
                console.error('Failed to fetch Discord user info:', errText);
                throw new authIdentity_1.AuthCoreError('internal', `Failed to fetch Discord user profile: ${errText}`);
            }
            return (await userRes.json());
        },
        async fetchGuildMember(accessToken, guildId) {
            try {
                const guildRes = await fetchImpl(`https://discord.com/api/users/@me/guilds/${guildId}/member`, {
                    headers: {
                        Authorization: `Bearer ${accessToken}`,
                    },
                });
                if (guildRes.status === 403 || guildRes.status === 404) {
                    return { status: 'not_member' };
                }
                if (!guildRes.ok) {
                    return { status: 'transient_error', reason: `HTTP ${guildRes.status}` };
                }
                const memberData = (await guildRes.json());
                return {
                    status: 'ok',
                    nick: typeof memberData.nick === 'string' ? memberData.nick : null,
                    avatar: typeof memberData.avatar === 'string' ? memberData.avatar : null,
                };
            }
            catch (err) {
                return {
                    status: 'transient_error',
                    reason: err instanceof Error ? err.message : String(err),
                };
            }
        },
    };
}
//# sourceMappingURL=discordOAuth.js.map