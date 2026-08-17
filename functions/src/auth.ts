import { onCall, HttpsError } from 'firebase-functions/v2/https';
import * as admin from 'firebase-admin';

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

interface ExchangeCodeRequestData {
  code: string;
  redirectUri: string;
}

/**
 * Exchange Discord OAuth Authorization Code for Firebase Custom Auth Token
 */
export const exchangeDiscordCode = onCall<ExchangeCodeRequestData>(async (request) => {
  const data = request.data;
  const code = data?.code;
  const redirectUri = data?.redirectUri;

  if (!code || typeof code !== 'string') {
    throw new HttpsError(
      'invalid-argument',
      'Missing or invalid authorization code.'
    );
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
    throw new HttpsError(
      'invalid-argument',
      'Missing redirectUri parameter.'
    );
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
      throw new HttpsError(
        'unauthenticated',
        `Discord token exchange failed: ${errText}`
      );
    }

    const tokenData = (await tokenRes.json()) as DiscordTokenResponse;

    // 2. Fetch User Profile from Discord API
    const userRes = await fetch('https://discord.com/api/users/@me', {
      headers: {
        Authorization: `Bearer ${tokenData.access_token}`,
      },
    });

    if (!userRes.ok) {
      const errText = await userRes.text();
      console.error('Failed to fetch Discord user info:', errText);
      throw new HttpsError(
        'internal',
        `Failed to fetch Discord user profile: ${errText}`
      );
    }

    const discordUser = (await userRes.json()) as DiscordUserResponse;

    // 3. Format Avatar URL
    let avatarUrl = '';
    if (discordUser.avatar) {
      const ext = discordUser.avatar.startsWith('a_') ? 'gif' : 'png';
      avatarUrl = `https://cdn.discordapp.com/avatars/${discordUser.id}/${discordUser.avatar}.${ext}?size=128`;
    } else {
      const index = parseInt(discordUser.discriminator || '0', 10) % 5;
      avatarUrl = `https://cdn.discordapp.com/embed/avatars/${index}.png`;
    }

    const displayName = discordUser.global_name || discordUser.username;
    const uid = `discord_${discordUser.id}`;

    // 4. Firestore User Profile Management
    const db = admin.firestore();
    const userRef = db.collection('users').doc(uid);
    const userDoc = await userRef.get();

    let roles: string[] = ['player'];
    let teamId: string | null = null;
    let isNameLocked = false;
    let hasSetDisplayName = false;
    let privilegedViewMode = 'competitor';
    let storedDisplayName = displayName;

    const adminIds = (process.env.ADMIN_DISCORD_IDS || '')
      .split(',')
      .map((s: string) => s.trim())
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
    } else {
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
  } catch (error: any) {
    if (error instanceof HttpsError) {
      throw error;
    }
    console.error('Unhandled error in exchangeDiscordCode:', error);
    throw new HttpsError('internal', error?.message || 'Authentication error');
  }
});
