import { onCall, HttpsError } from 'firebase-functions/v2/https';
import * as admin from 'firebase-admin';
import {
  DISCORD_SNOWFLAKE_REGEX,
  applyUserSnapshotToTeamRoster,
  resolveEventAvatarUrl,
  resolveEventDisplayName,
  resolveGlobalDisplayName,
  type DiscordGuildProfile,
  type DisplayNamePreference,
  type RosterEntryLike,
} from './shared/identity';

const FIRESTORE_BATCH_LIMIT = 450;

interface DiscordTokenResponse {
  access_token: string;
  token_type: string;
  expires_in: number;
  refresh_token: string;
  scope: string;
}

interface DiscordUserResponse {
  id: string;
  username: string;
  discriminator: string;
  global_name?: string | null;
  avatar?: string | null;
}

interface DiscordGuildMemberResponse {
  nick?: string | null;
  avatar?: string | null;
}

interface ExchangeCodeRequestData {
  code: string;
  redirectUri: string;
}

export interface SyncableUserProfile {
  uid: string;
  discordId: string;
  discordDisplayName?: string | null;
  discordUsername?: string | null;
  username?: string | null;
  avatarUrl?: string | null;
  discordGuildProfiles?: Record<string, DiscordGuildProfile> | null;
  hasLoggedIn?: boolean;
  isLegacyAccount?: boolean;
}

const cleanStr = (val?: string | null): string | null => {
  if (typeof val !== 'string') return null;
  const trimmed = val.trim();
  return trimmed.length > 0 ? trimmed : null;
};

async function commitInChunks(
  db: admin.firestore.Firestore,
  ops: Array<(batch: admin.firestore.WriteBatch) => void>
): Promise<void> {
  for (let i = 0; i < ops.length; i += FIRESTORE_BATCH_LIMIT) {
    const batch = db.batch();
    const slice = ops.slice(i, i + FIRESTORE_BATCH_LIMIT);
    for (const op of slice) {
      op(batch);
    }
    await batch.commit();
  }
}

/**
 * Collect distinct Discord guild IDs across all non-archived (`draft` / `active`) events,
 * plus the optional server fallback `DISCORD_GUILD_ID` env var.
 */
async function collectActiveGuildIds(db: admin.firestore.Firestore): Promise<string[]> {
  const guildIds = new Set<string>();
  const envGuildId = cleanStr(process.env.DISCORD_GUILD_ID);
  if (envGuildId && DISCORD_SNOWFLAKE_REGEX.test(envGuildId)) {
    guildIds.add(envGuildId);
  }

  const eventsSnap = await db
    .collection('events')
    .where('status', 'in', ['draft', 'active'])
    .get();

  const configSnaps = await Promise.all(
    eventsSnap.docs.map((evDoc) =>
      db.collection('events').doc(evDoc.id).collection('config').doc('main').get()
    )
  );

  for (const cfgSnap of configSnaps) {
    if (!cfgSnap.exists) continue;
    const gid = cleanStr(cfgSnap.data()?.discordGuildId);
    if (gid && DISCORD_SNOWFLAKE_REGEX.test(gid)) {
      guildIds.add(gid);
    }
  }

  return Array.from(guildIds);
}

/**
 * Fan out a user's updated Discord profile / guild profiles / hasLoggedIn flag into all
 * non-archived (`draft` / `active`) event member docs and their team rosters.
 * Skips archived events so historical rosters remain immutable.
 */
export async function syncUserAcrossNonArchivedEvents(
  db: admin.firestore.Firestore,
  uid: string,
  userProfile: SyncableUserProfile
): Promise<void> {
  const membersSnap = await db.collectionGroup('members').where('uid', '==', uid).get();
  if (membersSnap.empty) return;

  const metaCache = new Map<string, { status: string } | null>();
  const configCache = new Map<
    string,
    { discordGuildId: string | null; displayNamePreference: DisplayNamePreference }
  >();
  const envFallbackGuildId = cleanStr(process.env.DISCORD_GUILD_ID);
  const now = Date.now();
  const ops: Array<(batch: admin.firestore.WriteBatch) => void> = [];

  for (const memberDoc of membersSnap.docs) {
    const memberData = memberDoc.data() || {};
    const eventId = cleanStr(memberData.eventId);
    if (!eventId) continue;

    if (!metaCache.has(eventId)) {
      const metaSnap = await db.collection('events').doc(eventId).get();
      metaCache.set(
        eventId,
        metaSnap.exists ? { status: String(metaSnap.data()?.status || 'draft') } : null
      );
    }
    const meta = metaCache.get(eventId);
    if (meta?.status === 'archived') {
      continue;
    }

    if (!configCache.has(eventId)) {
      const cfgSnap = await db
        .collection('events')
        .doc(eventId)
        .collection('config')
        .doc('main')
        .get();
      const cfg = cfgSnap.exists ? cfgSnap.data() || {} : {};
      configCache.set(eventId, {
        discordGuildId: cleanStr(cfg.discordGuildId) || envFallbackGuildId,
        displayNamePreference: cfg.displayNamePreference === 'admin' ? 'admin' : 'discord',
      });
    }
    const evCfg = configCache.get(eventId)!;

    const nextDisplayName = userProfile.isLegacyAccount
      ? cleanStr(memberData.adminName) || cleanStr(memberData.displayName) || uid
      : resolveEventDisplayName({
          discordId: userProfile.discordId,
          discordDisplayName: userProfile.discordDisplayName,
          discordUsername: userProfile.discordUsername,
          username: userProfile.username,
          avatarUrl: userProfile.avatarUrl,
          discordGuildProfiles: userProfile.discordGuildProfiles,
          eventGuildId: evCfg.discordGuildId,
          adminName: cleanStr(memberData.adminName),
          forceAdminName: Boolean(memberData.forceAdminName),
          preference: evCfg.displayNamePreference,
        });

    const nextAvatarUrl = userProfile.isLegacyAccount
      ? null
      : resolveEventAvatarUrl({
          avatarUrl: userProfile.avatarUrl,
          discordGuildProfiles: userProfile.discordGuildProfiles,
          eventGuildId: evCfg.discordGuildId,
        });

    if (
      memberData.displayName !== nextDisplayName ||
      (memberData.avatarUrl ?? null) !== nextAvatarUrl
    ) {
      ops.push((batch) =>
        batch.update(memberDoc.ref, {
          displayName: nextDisplayName,
          avatarUrl: nextAvatarUrl,
          updatedAt: now,
        })
      );
    }

    const teamId = cleanStr(memberData.teamId);
    if (teamId) {
      const teamRef = db.collection('events').doc(eventId).collection('teams').doc(teamId);
      const teamSnap = await teamRef.get();
      if (teamSnap.exists) {
        const teamData = teamSnap.data() || {};
        const rosterResult = applyUserSnapshotToTeamRoster(
          {
            roster: Array.isArray(teamData.roster) ? (teamData.roster as RosterEntryLike[]) : [],
            captainId: teamData.captainId ?? null,
            captainName: teamData.captainName ?? null,
          },
          uid,
          {
            displayName: nextDisplayName,
            avatarUrl: nextAvatarUrl,
            hasLoggedIn: Boolean(userProfile.hasLoggedIn),
          }
        );

        if (rosterResult.changed) {
          ops.push((batch) =>
            batch.update(teamRef, {
              roster: rosterResult.nextRoster,
              members: rosterResult.nextMembers,
              captainName: rosterResult.nextCaptainName,
              updatedAt: now,
            })
          );
        }
      }
    }
  }

  if (ops.length > 0) {
    await commitInChunks(db, ops);
  }
}

/**
 * Re-resolves every member's displayName and avatarUrl for a single non-archived event
 * after an Event Admin changes `displayNamePreference` or `discordGuildId`.
 */
export async function syncEventMemberNames(
  db: admin.firestore.Firestore,
  eventId: string,
  configData: Record<string, unknown>
): Promise<void> {
  const metaSnap = await db.collection('events').doc(eventId).get();
  if (metaSnap.exists && metaSnap.data()?.status === 'archived') {
    return;
  }

  const membersSnap = await db.collection('events').doc(eventId).collection('members').get();
  if (membersSnap.empty) return;

  const envFallbackGuildId = cleanStr(process.env.DISCORD_GUILD_ID);
  const eventGuildId =
    cleanStr(typeof configData.discordGuildId === 'string' ? configData.discordGuildId : null) ||
    envFallbackGuildId;
  const preference: DisplayNamePreference =
    configData.displayNamePreference === 'admin' ? 'admin' : 'discord';

  const userRefs = membersSnap.docs.map((d) => db.collection('users').doc(d.id));
  const userSnaps = await db.getAll(...userRefs);
  const usersByUid = new Map<string, SyncableUserProfile>();
  for (const uSnap of userSnaps) {
    if (uSnap.exists) {
      usersByUid.set(uSnap.id, uSnap.data() as SyncableUserProfile);
    }
  }

  const teamsSnap = await db.collection('events').doc(eventId).collection('teams').get();
  const teamDocsById = new Map<
    string,
    {
      ref: admin.firestore.DocumentReference;
      roster: RosterEntryLike[];
      captainId: string | null;
      captainName: string | null;
      dirty: boolean;
    }
  >();
  for (const tDoc of teamsSnap.docs) {
    const tData = tDoc.data() || {};
    teamDocsById.set(tDoc.id, {
      ref: tDoc.ref,
      roster: Array.isArray(tData.roster) ? (tData.roster as RosterEntryLike[]) : [],
      captainId: cleanStr(tData.captainId),
      captainName: cleanStr(tData.captainName),
      dirty: false,
    });
  }

  const now = Date.now();
  const ops: Array<(batch: admin.firestore.WriteBatch) => void> = [];

  for (const memberDoc of membersSnap.docs) {
    const memberData = memberDoc.data() || {};
    const uid = memberDoc.id;
    const user = usersByUid.get(uid);
    if (!user || user.isLegacyAccount) continue;

    const nextDisplayName = resolveEventDisplayName({
      discordId: user.discordId || memberData.discordId,
      discordDisplayName: user.discordDisplayName,
      discordUsername: user.discordUsername,
      username: user.username,
      avatarUrl: user.avatarUrl,
      discordGuildProfiles: user.discordGuildProfiles,
      eventGuildId,
      adminName: cleanStr(memberData.adminName),
      forceAdminName: Boolean(memberData.forceAdminName),
      preference,
    });
    const nextAvatarUrl = resolveEventAvatarUrl({
      avatarUrl: user.avatarUrl,
      discordGuildProfiles: user.discordGuildProfiles,
      eventGuildId,
    });

    if (
      memberData.displayName !== nextDisplayName ||
      (memberData.avatarUrl ?? null) !== nextAvatarUrl
    ) {
      ops.push((batch) =>
        batch.update(memberDoc.ref, {
          displayName: nextDisplayName,
          avatarUrl: nextAvatarUrl,
          updatedAt: now,
        })
      );
    }

    const teamId = cleanStr(memberData.teamId);
    if (teamId && teamDocsById.has(teamId)) {
      const teamState = teamDocsById.get(teamId)!;
      const result = applyUserSnapshotToTeamRoster(teamState, uid, {
        displayName: nextDisplayName,
        avatarUrl: nextAvatarUrl,
        hasLoggedIn: Boolean(user.hasLoggedIn),
      });
      if (result.changed) {
        teamState.roster = result.nextRoster;
        teamState.captainName = result.nextCaptainName;
        teamState.dirty = true;
      }
    }
  }

  for (const teamState of teamDocsById.values()) {
    if (!teamState.dirty) continue;
    const nextMembers = teamState.roster.map((r) => r.displayName).filter(Boolean);
    ops.push((batch) =>
      batch.update(teamState.ref, {
        roster: teamState.roster,
        members: nextMembers,
        captainName: teamState.captainName,
        updatedAt: now,
      })
    );
  }

  if (ops.length > 0) {
    await commitInChunks(db, ops);
  }
}

/**
 * Exchange Discord OAuth Authorization Code for Firebase Custom Auth Token
 */
export const exchangeDiscordCode = onCall<ExchangeCodeRequestData>(async (request) => {
  const data = request.data;
  const code = data?.code;
  const redirectUri = data?.redirectUri;

  if (!code || typeof code !== 'string') {
    throw new HttpsError('invalid-argument', 'Missing or invalid authorization code.');
  }

  const clientId = process.env.DISCORD_CLIENT_ID;
  const clientSecret = process.env.DISCORD_CLIENT_SECRET;

  if (!clientId || !clientSecret) {
    throw new HttpsError(
      'failed-precondition',
      'Discord OAuth is not configured on the server. Please set DISCORD_CLIENT_ID and DISCORD_CLIENT_SECRET.'
    );
  }

  const effectiveRedirectUri = redirectUri || process.env.DISCORD_REDIRECT_URI;
  if (!effectiveRedirectUri) {
    throw new HttpsError('invalid-argument', 'Missing redirectUri parameter.');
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
      throw new HttpsError('unauthenticated', `Discord token exchange failed: ${errText}`);
    }

    const tokenData = (await tokenRes.json()) as DiscordTokenResponse;

    // 2. Fetch Global User Profile from Discord API
    const userRes = await fetch('https://discord.com/api/users/@me', {
      headers: {
        Authorization: `Bearer ${tokenData.access_token}`,
      },
    });

    if (!userRes.ok) {
      const errText = await userRes.text();
      console.error('Failed to fetch Discord user info:', errText);
      throw new HttpsError('internal', `Failed to fetch Discord user profile: ${errText}`);
    }

    const discordUser = (await userRes.json()) as DiscordUserResponse;

    if (!DISCORD_SNOWFLAKE_REGEX.test(discordUser.id)) {
      throw new HttpsError('invalid-argument', 'Invalid Discord snowflake returned by Discord API.');
    }

    // 3. Global Avatar URL
    let avatarUrl: string | null = null;
    if (discordUser.avatar) {
      const ext = discordUser.avatar.startsWith('a_') ? 'gif' : 'png';
      avatarUrl = `https://cdn.discordapp.com/avatars/${discordUser.id}/${discordUser.avatar}.${ext}?size=128`;
    } else {
      const index = parseInt(discordUser.discriminator || '0', 10) % 5;
      avatarUrl = `https://cdn.discordapp.com/embed/avatars/${index}.png`;
    }

    // 4. Fetch Guild-Specific Nicknames & Avatars across all active/draft events
    const db = admin.firestore();
    const activeGuildIds = await collectActiveGuildIds(db);
    const discordGuildProfiles: Record<string, DiscordGuildProfile> = {};

    await Promise.all(
      activeGuildIds.map(async (guildId) => {
        try {
          const guildRes = await fetch(
            `https://discord.com/api/users/@me/guilds/${guildId}/member`,
            {
              headers: {
                Authorization: `Bearer ${tokenData.access_token}`,
              },
            }
          );
          if (!guildRes.ok) return;
          const memberData = (await guildRes.json()) as DiscordGuildMemberResponse;
          const nickname = cleanStr(memberData.nick);
          const guildAvatarHash = cleanStr(memberData.avatar);
          const guildAvatarUrl = guildAvatarHash
            ? `https://cdn.discordapp.com/guilds/${guildId}/users/${discordUser.id}/avatars/${guildAvatarHash}.${guildAvatarHash.startsWith('a_') ? 'gif' : 'png'}?size=128`
            : null;
          discordGuildProfiles[guildId] = { nickname, avatarUrl: guildAvatarUrl };
        } catch (guildErr) {
          console.warn(`Optional Discord guild member lookup skipped for [${guildId}]:`, guildErr);
        }
      })
    );

    const discordDisplayName = cleanStr(discordUser.global_name) || discordUser.username;
    const uid = `discord_${discordUser.id}`;

    // 5. Firestore User Profile Management (preserve site admin & view mode)
    const userRef = db.collection('users').doc(uid);
    const userDoc = await userRef.get();
    const now = Date.now();

    const adminIds = (process.env.ADMIN_DISCORD_IDS || '')
      .split(',')
      .map((s: string) => s.trim())
      .filter(Boolean);

    const existing = userDoc.exists ? userDoc.data() || {} : {};
    const isSiteAdmin = Boolean(existing.isSiteAdmin) || adminIds.includes(discordUser.id);
    const privilegedViewMode =
      existing.privilegedViewMode === 'god_view' ? 'god_view' : 'competitor';

    const resolvedName = resolveGlobalDisplayName({
      discordId: discordUser.id,
      discordDisplayName,
      discordUsername: discordUser.username,
    });

    const profilePayload = {
      uid,
      discordId: discordUser.id,
      isLegacyAccount: false,
      hasLoggedIn: true,
      isSiteAdmin,
      discordUsername: discordUser.username,
      discordDisplayName,
      discordGuildProfiles,
      username: discordUser.username,
      displayName: resolvedName,
      avatarUrl,
      privilegedViewMode,
      createdForEventId: cleanStr(existing.createdForEventId),
      createdAt: typeof existing.createdAt === 'number' ? existing.createdAt : now,
      updatedAt: now,
    };

    await userRef.set(profilePayload);

    // Propagate updated profile across all non-archived events
    await syncUserAcrossNonArchivedEvents(db, uid, profilePayload);

    // 6. Mint Firebase Custom Token
    const customToken = await admin.auth().createCustomToken(uid, {
      discordId: discordUser.id,
      isSiteAdmin,
    });

    return {
      customToken,
      profile: profilePayload,
    };
  } catch (error: any) {
    if (error instanceof HttpsError) {
      throw error;
    }
    console.error('Unhandled error in exchangeDiscordCode:', error);
    throw new HttpsError('internal', error?.message || 'Authentication error');
  }
});
