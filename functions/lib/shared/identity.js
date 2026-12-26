"use strict";
/**
 * Pure, zero-dependency identity resolution and roster-snapshot helpers shared across
 * both Firebase Cloud Functions (`functions/`) and the Vite/React frontend (`src/`).
 *
 * IMPORTANT: Do not import `firebase-admin`, `zod`, or anything outside `functions/src/shared/`.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.DISCORD_SNOWFLAKE_REGEX = void 0;
exports.isValidDiscordSnowflake = isValidDiscordSnowflake;
exports.makeUserUid = makeUserUid;
exports.extractDiscordId = extractDiscordId;
exports.makeLegacyAccountUid = makeLegacyAccountUid;
exports.resolveEventDisplayNameWithSource = resolveEventDisplayNameWithSource;
exports.resolveEventDisplayName = resolveEventDisplayName;
exports.resolveEventAvatarUrl = resolveEventAvatarUrl;
exports.resolveGlobalDisplayName = resolveGlobalDisplayName;
exports.applyUserSnapshotToTeamRoster = applyUserSnapshotToTeamRoster;
exports.DISCORD_SNOWFLAKE_REGEX = /^\d{17,20}$/;
function isValidDiscordSnowflake(id) {
    return exports.DISCORD_SNOWFLAKE_REGEX.test(id.trim());
}
function makeUserUid(discordIdOrUid) {
    const trimmed = discordIdOrUid.trim();
    if (trimmed.startsWith('legacy_') || trimmed.startsWith('discord_')) {
        return trimmed;
    }
    return `discord_${trimmed}`;
}
function extractDiscordId(uidOrDiscordId) {
    const trimmed = uidOrDiscordId.trim();
    if (trimmed.startsWith('discord_')) {
        return trimmed.slice('discord_'.length);
    }
    return trimmed;
}
function makeLegacyAccountUid(rawName) {
    const slug = rawName
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '');
    return `legacy_${slug || 'unknown'}`;
}
const cleanStr = (val) => {
    if (typeof val !== 'string')
        return null;
    const trimmed = val.trim();
    return trimmed.length > 0 ? trimmed : null;
};
function resolveDiscordNameWithSource(input) {
    const guildId = cleanStr(input.eventGuildId);
    if (guildId && input.discordGuildProfiles) {
        const guildNick = cleanStr(input.discordGuildProfiles[guildId]?.nickname);
        if (guildNick)
            return { name: guildNick, source: 'discord_guild' };
    }
    const discordDisplay = cleanStr(input.discordDisplayName);
    if (discordDisplay)
        return { name: discordDisplay, source: 'discord_display' };
    const discordUser = cleanStr(input.discordUsername) || cleanStr(input.username);
    if (discordUser)
        return { name: discordUser, source: 'discord_username' };
    return null;
}
/**
 * Pure per-event display name resolver. Never reads a cached `displayName` field back as a source.
 *
 * Hierarchy:
 * 1. If `forceAdminName` is true and `adminName` is non-empty -> `adminName` (`admin_forced`).
 * 2. If `preference === 'admin'` -> `adminName` (`admin_name`) -> Discord name (guild -> global display -> username).
 * 3. Else (`preference === 'discord'`, default) -> Discord name (guild -> global display -> username) -> `adminName` (`admin_name`).
 * 4. Fallback -> `User #<last4>` (`fallback`).
 */
function resolveEventDisplayNameWithSource(input) {
    const adminName = cleanStr(input.adminName);
    if (input.forceAdminName && adminName) {
        return { name: adminName, source: 'admin_forced' };
    }
    const preference = input.preference === 'admin' ? 'admin' : 'discord';
    if (preference === 'admin') {
        if (adminName)
            return { name: adminName, source: 'admin_name' };
        const discordResolved = resolveDiscordNameWithSource(input);
        if (discordResolved)
            return discordResolved;
    }
    else {
        const discordResolved = resolveDiscordNameWithSource(input);
        if (discordResolved)
            return discordResolved;
        if (adminName)
            return { name: adminName, source: 'admin_name' };
    }
    const suffix = (cleanStr(input.discordId) || '0000').slice(-4);
    return { name: `User #${suffix}`, source: 'fallback' };
}
function resolveEventDisplayName(input) {
    return resolveEventDisplayNameWithSource(input).name;
}
/**
 * Resolves the effective avatar URL for an event: prefers guild-specific avatar if present,
 * otherwise falls back to the user's global Discord avatar URL.
 */
function resolveEventAvatarUrl(input) {
    const guildId = cleanStr(input.eventGuildId);
    if (guildId && input.discordGuildProfiles) {
        const guildAvatar = cleanStr(input.discordGuildProfiles[guildId]?.avatarUrl);
        if (guildAvatar)
            return guildAvatar;
    }
    return cleanStr(input.avatarUrl);
}
/**
 * Resolves the user's global display name outside any event context (Discord-first, no guild/admin).
 */
function resolveGlobalDisplayName(input) {
    return resolveEventDisplayName({
        discordId: input.discordId,
        discordDisplayName: input.discordDisplayName,
        discordUsername: input.discordUsername,
        username: input.username,
        preference: 'discord',
    });
}
/**
 * Purely applies an updated user identity snapshot to a team's roster array and captainName.
 * Returns `changed: false` when nothing actually differs so callers can skip redundant writes.
 */
function applyUserSnapshotToTeamRoster(teamData, uid, snapshot) {
    const currentRoster = Array.isArray(teamData.roster) ? teamData.roster : [];
    let changed = false;
    const nextRoster = currentRoster.map((entry) => {
        if (!entry || entry.uid !== uid)
            return entry;
        const nextAvatar = snapshot.avatarUrl ?? null;
        if (entry.displayName !== snapshot.displayName ||
            (entry.avatarUrl ?? null) !== nextAvatar ||
            Boolean(entry.hasLoggedIn) !== Boolean(snapshot.hasLoggedIn)) {
            changed = true;
            return {
                ...entry,
                displayName: snapshot.displayName,
                avatarUrl: nextAvatar,
                hasLoggedIn: snapshot.hasLoggedIn,
            };
        }
        return entry;
    });
    let nextCaptainName = teamData.captainName ?? null;
    if (teamData.captainId === uid && nextCaptainName !== snapshot.displayName) {
        changed = true;
        nextCaptainName = snapshot.displayName;
    }
    const nextMembers = nextRoster.map((r) => r.displayName).filter(Boolean);
    return {
        changed,
        nextRoster,
        nextMembers,
        nextCaptainName,
    };
}
//# sourceMappingURL=identity.js.map