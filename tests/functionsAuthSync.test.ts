import { describe, it, expect, vi } from 'vitest';
import {
  AuthCoreError,
  areGuildProfilesEqual,
  createAuthIdentityModule,
  hasUserIdentityChanged,
  makeTeamKey,
  type AuthCoreLogger,
  type DiscordGuildLookupResult,
  type DiscordOAuthAdapter,
  type DiscordUserPayload,
  type IdentityBatchUpdate,
  type ServerAuthStore,
  type ServerUserProfile,
  type StoredMemberDoc,
  type StoredTeamDoc,
  type SyncableUserProfile,
} from '../functions/src/core/authIdentity';
import { createFetchDiscordOAuthAdapter } from '../functions/src/adapters/discordOAuth';
import type { DiscordGuildProfile, RosterEntryLike } from '../functions/src/shared/identity';

const GUILD_A = '111111111111111111';
const GUILD_B = '222222222222222222';
const GUILD_C = '333333333333333333';
const GUILD_OLD = '444444444444444444';
const DISCORD_USER_ID = '900000000000000001';
const DISCORD_UID = `discord_${DISCORD_USER_ID}`;

interface Telemetry {
  getEventMetasBatchCalls: string[][];
  getEventConfigsAndTeamsBatchCalls: Array<{
    eventIds: string[];
    teamKeys: Array<{ eventId: string; teamId: string }>;
  }>;
  listMemberDocsByUidCalls: number;
  listEventMembersCalls: number;
  listEventTeamsCalls: number;
  getUsersBatchCalls: string[][];
  savedUsers: Array<{ uid: string; profile: ServerUserProfile }>;
  savedMembers: Array<{ eventId: string; uid: string; data: Record<string, unknown> }>;
  committedUpdates: IdentityBatchUpdate[][];
  tokensMinted: Array<{ uid: string; claims: { discordId: string; isSiteAdmin: boolean } }>;
}

interface InMemoryServerFixture {
  users: Map<string, Record<string, unknown>>;
  events: Map<string, { status: string }>;
  configs: Map<string, Record<string, unknown>>;
  members: Map<string, Record<string, unknown>>; // key: `${eventId}\0${uid}`
  teams: Map<string, StoredTeamDoc>; // key: `${eventId}\0${teamId}`
  telemetry: Telemetry;
  store: ServerAuthStore;
}

function makeMemberKey(eventId: string, uid: string): string {
  return `${eventId}\0${uid}`;
}

function createInMemoryServerAuthStore(): InMemoryServerFixture {
  const users = new Map<string, Record<string, unknown>>();
  const events = new Map<string, { status: string }>();
  const configs = new Map<string, Record<string, unknown>>();
  const members = new Map<string, Record<string, unknown>>();
  const teams = new Map<string, StoredTeamDoc>();

  const telemetry: Telemetry = {
    getEventMetasBatchCalls: [],
    getEventConfigsAndTeamsBatchCalls: [],
    listMemberDocsByUidCalls: 0,
    listEventMembersCalls: 0,
    listEventTeamsCalls: 0,
    getUsersBatchCalls: [],
    savedUsers: [],
    savedMembers: [],
    committedUpdates: [],
    tokensMinted: [],
  };

  const store: ServerAuthStore = {
    async getUserProfile(uid) {
      const data = users.get(uid);
      return data ? structuredClone(data) : null;
    },

    async saveUserProfile(uid, profile) {
      users.set(uid, structuredClone(profile) as unknown as Record<string, unknown>);
      telemetry.savedUsers.push({ uid, profile: structuredClone(profile) });
    },

    async listNonArchivedEventGuildIds() {
      const guildIds = new Set<string>();
      for (const [eventId, meta] of events.entries()) {
        if (meta.status !== 'draft' && meta.status !== 'active') continue;
        const cfg = configs.get(eventId);
        if (typeof cfg?.discordGuildId === 'string' && cfg.discordGuildId.trim()) {
          guildIds.add(cfg.discordGuildId.trim());
        }
      }
      return Array.from(guildIds);
    },

    async getEventMember(eventId, uid) {
      const data = members.get(makeMemberKey(eventId, uid));
      return data ? structuredClone(data) : null;
    },

    async getEventConfig(eventId) {
      const data = configs.get(eventId);
      return data ? structuredClone(data) : null;
    },

    async saveEventMember(eventId, uid, data) {
      const key = makeMemberKey(eventId, uid);
      const merged = { ...(members.get(key) || {}), ...structuredClone(data) };
      members.set(key, merged);
      telemetry.savedMembers.push({ eventId, uid, data: structuredClone(data) });
    },

    async listMemberDocsByUid(uid): Promise<StoredMemberDoc[]> {
      telemetry.listMemberDocsByUidCalls += 1;
      const result: StoredMemberDoc[] = [];
      for (const [key, data] of members.entries()) {
        const [eventId, docUid] = key.split('\0');
        if (data.uid === uid || docUid === uid) {
          result.push({ eventId, uid: docUid, data: structuredClone(data) });
        }
      }
      return result;
    },

    async getEventMetasBatch(eventIds) {
      telemetry.getEventMetasBatchCalls.push([...eventIds]);
      const result = new Map<string, { status: string } | null>();
      for (const eventId of eventIds) {
        const meta = events.get(eventId);
        result.set(eventId, meta ? { ...meta } : null);
      }
      return result;
    },

    async getEventConfigsAndTeamsBatch(eventIds, teamKeys) {
      telemetry.getEventConfigsAndTeamsBatchCalls.push({
        eventIds: [...eventIds],
        teamKeys: teamKeys.map((k) => ({ ...k })),
      });
      const outConfigs = new Map<string, Record<string, unknown> | null>();
      for (const eventId of eventIds) {
        const cfg = configs.get(eventId);
        outConfigs.set(eventId, cfg ? structuredClone(cfg) : null);
      }
      const outTeams = new Map<string, StoredTeamDoc | null>();
      for (const { eventId, teamId } of teamKeys) {
        const key = makeTeamKey(eventId, teamId);
        const team = teams.get(key);
        outTeams.set(key, team ? structuredClone(team) : null);
      }
      return { configs: outConfigs, teams: outTeams };
    },

    async listEventMembers(eventId): Promise<StoredMemberDoc[]> {
      telemetry.listEventMembersCalls += 1;
      const result: StoredMemberDoc[] = [];
      for (const [key, data] of members.entries()) {
        const [evId, uid] = key.split('\0');
        if (evId === eventId) {
          result.push({ eventId: evId, uid, data: structuredClone(data) });
        }
      }
      return result;
    },

    async getUsersBatch(uids) {
      telemetry.getUsersBatchCalls.push([...uids]);
      const out = new Map<string, SyncableUserProfile>();
      for (const uid of new Set(uids)) {
        const raw = users.get(uid);
        if (!raw) continue;
        out.set(uid, {
          uid,
          discordId: String(raw.discordId || ''),
          discordDisplayName: (raw.discordDisplayName as string | null) ?? null,
          discordUsername: (raw.discordUsername as string | null) ?? null,
          username: (raw.username as string | null) ?? null,
          avatarUrl: (raw.avatarUrl as string | null) ?? null,
          discordGuildProfiles:
            (raw.discordGuildProfiles as Record<string, DiscordGuildProfile> | null) ?? {},
          hasLoggedIn: Boolean(raw.hasLoggedIn),
          isLegacyAccount: Boolean(raw.isLegacyAccount),
        });
      }
      return out;
    },

    async listEventTeams(eventId) {
      telemetry.listEventTeamsCalls += 1;
      const out = new Map<string, StoredTeamDoc>();
      for (const team of teams.values()) {
        if (team.eventId === eventId) {
          out.set(team.teamId, structuredClone(team));
        }
      }
      return out;
    },

    async commitIdentityUpdates(updates) {
      telemetry.committedUpdates.push(structuredClone(updates));
      for (const update of updates) {
        if (update.kind === 'member') {
          const key = makeMemberKey(update.eventId, update.uid);
          const existing = members.get(key) || {};
          members.set(key, {
            ...existing,
            displayName: update.displayName,
            avatarUrl: update.avatarUrl,
            updatedAt: update.updatedAt,
          });
        } else {
          const key = makeTeamKey(update.eventId, update.teamId);
          const existing = teams.get(key);
          if (existing) {
            teams.set(key, {
              ...existing,
              roster: structuredClone(update.roster),
              captainName: update.captainName,
            });
          }
        }
      }
    },

    async createCustomToken(uid, claims) {
      telemetry.tokensMinted.push({ uid, claims: { ...claims } });
      return `token_${uid}_${claims.isSiteAdmin ? 'admin' : 'user'}`;
    },
  };

  return { users, events, configs, members, teams, telemetry, store };
}

function createMockDiscordAdapter(overrides?: Partial<{
  tokenResult: { accessToken: string } | Error;
  userResult: DiscordUserPayload | Error;
  guilds: Record<string, DiscordGuildLookupResult>;
}>): DiscordOAuthAdapter {
  const defaultUser: DiscordUserPayload = {
    id: DISCORD_USER_ID,
    username: 'zezima_rs',
    discriminator: '0',
    global_name: 'Zezima Global',
    avatar: 'abc123',
  };

  return {
    async exchangeAuthorizationCode() {
      if (overrides?.tokenResult instanceof Error) throw overrides.tokenResult;
      return overrides?.tokenResult ?? { accessToken: 'access-token-123' };
    },
    async fetchCurrentUser() {
      if (overrides?.userResult instanceof Error) throw overrides.userResult;
      return overrides?.userResult ?? defaultUser;
    },
    async fetchGuildMember(_token, guildId) {
      return overrides?.guilds?.[guildId] ?? { status: 'not_member' };
    },
  };
}

function createTestLogger(): { logger: AuthCoreLogger; warnings: string[]; errors: string[] } {
  const warnings: string[] = [];
  const errors: string[] = [];
  return {
    warnings,
    errors,
    logger: {
      warn: (msg) => warnings.push(msg),
      error: (msg) => errors.push(msg),
    },
  };
}

function makeRosterEntry(overrides?: Partial<RosterEntryLike>): RosterEntryLike {
  return {
    uid: DISCORD_UID,
    discordId: DISCORD_USER_ID,
    displayName: 'OldName',
    avatarUrl: null,
    isCaptain: false,
    isLegacyAccount: false,
    hasLoggedIn: false,
    ...overrides,
  };
}

describe('Cloud Functions Auth & Identity Sync Core', () => {
  describe('hasUserIdentityChanged / areGuildProfilesEqual', () => {
    it('treats discordGuildProfiles with identical values in different key orders as unchanged', () => {
      const before = {
        discordDisplayName: 'Alice',
        discordUsername: 'alice',
        avatarUrl: 'https://cdn.example/a.png',
        hasLoggedIn: true,
        discordGuildProfiles: {
          [GUILD_A]: { nickname: 'NickA', avatarUrl: 'https://cdn.example/ga.png' },
          [GUILD_B]: { nickname: 'NickB', avatarUrl: null },
        },
      };
      const after = {
        ...before,
        discordGuildProfiles: {
          [GUILD_B]: { avatarUrl: null, nickname: 'NickB' },
          [GUILD_A]: { avatarUrl: 'https://cdn.example/ga.png', nickname: 'NickA' },
        },
      };

      expect(areGuildProfilesEqual(before.discordGuildProfiles, after.discordGuildProfiles)).toBe(true);
      expect(hasUserIdentityChanged(before, after)).toBe(false);
    });

    it('detects changes to any identity field or guild profile entry', () => {
      const base = {
        discordDisplayName: 'Alice',
        discordUsername: 'alice',
        avatarUrl: 'https://cdn.example/a.png',
        hasLoggedIn: false,
        discordGuildProfiles: {
          [GUILD_A]: { nickname: 'NickA', avatarUrl: null },
        },
      };

      expect(hasUserIdentityChanged(base, { ...base, discordDisplayName: 'Alice2' })).toBe(true);
      expect(hasUserIdentityChanged(base, { ...base, discordUsername: 'alice2' })).toBe(true);
      expect(hasUserIdentityChanged(base, { ...base, avatarUrl: 'https://cdn.example/b.png' })).toBe(true);
      expect(hasUserIdentityChanged(base, { ...base, hasLoggedIn: true })).toBe(true);
      expect(
        hasUserIdentityChanged(base, {
          ...base,
          discordGuildProfiles: {
            [GUILD_A]: { nickname: 'NewNickA', avatarUrl: null },
          },
        })
      ).toBe(true);
    });
  });

  describe('exchangeDiscordCode', () => {
    const baseConfig = {
      clientId: 'client-id',
      clientSecret: 'client-secret',
      defaultRedirectUri: 'https://example.com/callback',
    };

    it('validates authorization code, server credentials, redirectUri, and snowflake', async () => {
      const fixture = createInMemoryServerAuthStore();
      const core = createAuthIdentityModule({
        discord: createMockDiscordAdapter(),
        store: fixture.store,
      });

      await expect(core.exchangeDiscordCode({}, baseConfig)).rejects.toMatchObject({
        code: 'invalid-argument',
      });
      await expect(
        core.exchangeDiscordCode({ code: 'abc' }, { clientId: '', clientSecret: '' })
      ).rejects.toMatchObject({ code: 'failed-precondition' });
      await expect(
        core.exchangeDiscordCode({ code: 'abc' }, { clientId: 'id', clientSecret: 'sec' })
      ).rejects.toMatchObject({ code: 'invalid-argument' });

      const badSnowflakeCore = createAuthIdentityModule({
        discord: createMockDiscordAdapter({
          userResult: { id: 'not-a-snowflake', username: 'bad', discriminator: '0' },
        }),
        store: fixture.store,
      });
      await expect(
        badSnowflakeCore.exchangeDiscordCode({ code: 'abc' }, baseConfig)
      ).rejects.toMatchObject({ code: 'invalid-argument' });
    });

    it('propagates Discord token (unauthenticated) and @me (internal) errors', async () => {
      const fixture = createInMemoryServerAuthStore();

      const tokenFail = createAuthIdentityModule({
        discord: createMockDiscordAdapter({
          tokenResult: new AuthCoreError('unauthenticated', 'bad code'),
        }),
        store: fixture.store,
      });
      await expect(tokenFail.exchangeDiscordCode({ code: 'abc' }, baseConfig)).rejects.toMatchObject({
        code: 'unauthenticated',
      });

      const userFail = createAuthIdentityModule({
        discord: createMockDiscordAdapter({
          userResult: new AuthCoreError('internal', 'discord down'),
        }),
        store: fixture.store,
      });
      await expect(userFail.exchangeDiscordCode({ code: 'abc' }, baseConfig)).rejects.toMatchObject({
        code: 'internal',
      });
    });

    it('bootstraps ADMIN_DISCORD_IDS additively and preserves existing site admin, view mode, and timestamps', async () => {
      const fixture = createInMemoryServerAuthStore();
      fixture.users.set(DISCORD_UID, {
        uid: DISCORD_UID,
        discordId: DISCORD_USER_ID,
        isSiteAdmin: true,
        privilegedViewMode: 'god_view',
        createdForEventId: 'ev_origin',
        createdAt: 123456789,
      });

      const core = createAuthIdentityModule({
        discord: createMockDiscordAdapter({
          userResult: {
            id: DISCORD_USER_ID,
            username: 'admin_user',
            discriminator: '0',
            global_name: 'Admin Display',
            avatar: 'a_animated',
          },
        }),
        store: fixture.store,
        now: () => 999999,
      });

      // Removed from ADMIN_DISCORD_IDS -> existing isSiteAdmin is NOT demoted
      const result = await core.exchangeDiscordCode(
        { code: 'valid-code' },
        { ...baseConfig, adminDiscordIds: '555555555555555555, 666666666666666666' }
      );

      expect(result.profile.isSiteAdmin).toBe(true);
      expect(result.profile.privilegedViewMode).toBe('god_view');
      expect(result.profile.createdForEventId).toBe('ev_origin');
      expect(result.profile.createdAt).toBe(123456789);
      expect(result.profile.updatedAt).toBe(999999);
      expect(result.profile.avatarUrl).toBe(
        `https://cdn.discordapp.com/avatars/${DISCORD_USER_ID}/a_animated.gif?size=128`
      );
      expect(fixture.telemetry.tokensMinted).toEqual([
        { uid: DISCORD_UID, claims: { discordId: DISCORD_USER_ID, isSiteAdmin: true } },
      ]);

      // Brand-new user listed in ADMIN_DISCORD_IDS -> promoted to isSiteAdmin
      const newAdminId = '700000000000000007';
      const newAdminCore = createAuthIdentityModule({
        discord: createMockDiscordAdapter({
          userResult: {
            id: newAdminId,
            username: 'new_admin',
            discriminator: '1234',
            global_name: null,
            avatar: null,
          },
        }),
        store: fixture.store,
        now: () => 111111,
      });

      const newAdminResult = await newAdminCore.exchangeDiscordCode(
        { code: 'valid-code' },
        { ...baseConfig, adminDiscordIds: ` ${newAdminId} , 123 ` }
      );
      expect(newAdminResult.profile.isSiteAdmin).toBe(true);
      expect(newAdminResult.profile.displayName).toBe('new_admin');
      expect(newAdminResult.profile.avatarUrl).toBe('https://cdn.discordapp.com/embed/avatars/4.png');
    });

    it('handles ok, not_member (removes cached), transient_error (preserves cached), and prunes inactive guilds with NO inline fan-out', async () => {
      const fixture = createInMemoryServerAuthStore();
      const { logger, warnings } = createTestLogger();

      fixture.events.set('ev_active', { status: 'active' });
      fixture.events.set('ev_draft', { status: 'draft' });
      fixture.events.set('ev_archived', { status: 'archived' });
      fixture.configs.set('ev_active', { discordGuildId: GUILD_A });
      fixture.configs.set('ev_draft', { discordGuildId: GUILD_B });
      fixture.configs.set('ev_archived', { discordGuildId: GUILD_OLD });

      fixture.users.set(DISCORD_UID, {
        uid: DISCORD_UID,
        discordId: DISCORD_USER_ID,
        discordGuildProfiles: {
          [GUILD_A]: { nickname: 'OldNickA', avatarUrl: null },
          [GUILD_B]: { nickname: 'CachedNickB', avatarUrl: 'https://cdn.example/b.png' },
          [GUILD_C]: { nickname: 'LeftGuildNick', avatarUrl: null },
          [GUILD_OLD]: { nickname: 'ArchivedGuildNick', avatarUrl: null },
        },
      });
      fixture.members.set(makeMemberKey('ev_active', DISCORD_UID), {
        uid: DISCORD_UID,
        eventId: 'ev_active',
        teamId: 'team_1',
        displayName: 'OldNickA',
      });
      fixture.teams.set(makeTeamKey('ev_active', 'team_1'), {
        eventId: 'ev_active',
        teamId: 'team_1',
        roster: [makeRosterEntry({ displayName: 'OldNickA' })],
        captainId: null,
        captainName: null,
      });

      const core = createAuthIdentityModule({
        discord: createMockDiscordAdapter({
          guilds: {
            [GUILD_A]: { status: 'ok', nick: 'FreshNickA', avatar: 'a_guildgif' },
            [GUILD_B]: { status: 'transient_error', reason: 'HTTP 429' },
            [GUILD_C]: { status: 'not_member' },
          },
        }),
        store: fixture.store,
        logger,
        now: () => 5000,
      });

      const result = await core.exchangeDiscordCode(
        { code: 'valid-code' },
        { ...baseConfig, fallbackGuildId: GUILD_C }
      );

      expect(result.profile.discordGuildProfiles).toEqual({
        [GUILD_A]: {
          nickname: 'FreshNickA',
          avatarUrl: `https://cdn.discordapp.com/guilds/${GUILD_A}/users/${DISCORD_USER_ID}/avatars/a_guildgif.gif?size=128`,
        },
        [GUILD_B]: {
          nickname: 'CachedNickB',
          avatarUrl: 'https://cdn.example/b.png',
        },
      });
      expect(warnings.some((w) => w.includes(GUILD_B))).toBe(true);

      // Single-authority fan-out guarantee: login performs zero member/team fan-out reads or writes
      expect(fixture.telemetry.savedUsers).toHaveLength(1);
      expect(fixture.telemetry.listMemberDocsByUidCalls).toBe(0);
      expect(fixture.telemetry.committedUpdates).toHaveLength(0);
      expect(fixture.members.get(makeMemberKey('ev_active', DISCORD_UID))?.displayName).toBe('OldNickA');
    });
  });

  describe('devSignInAsPersona', () => {
    it('enforces FUNCTIONS_EMULATOR === true and rejects empty or legacy_* IDs', async () => {
      const fixture = createInMemoryServerAuthStore();
      const core = createAuthIdentityModule({
        discord: createMockDiscordAdapter(),
        store: fixture.store,
      });

      await expect(
        core.devSignInAsPersona({ discordId: DISCORD_USER_ID }, { isEmulator: false })
      ).rejects.toMatchObject({ code: 'failed-precondition' });

      await expect(
        core.devSignInAsPersona({ discordId: '   ' }, { isEmulator: true })
      ).rejects.toMatchObject({ code: 'invalid-argument' });

      await expect(
        core.devSignInAsPersona({ discordId: 'legacy_old_player' }, { isEmulator: true })
      ).rejects.toMatchObject({ code: 'invalid-argument' });
    });

    it('strips discord_ prefix, supports custom non-snowflake dev IDs, uses fallbackGuildId, respects forceUpdateMember, and skips inline fan-out', async () => {
      const fixture = createInMemoryServerAuthStore();
      fixture.events.set('ev_dev', { status: 'active' });
      fixture.configs.set('ev_dev', {
        displayNamePreference: 'discord',
        discordGuildId: null, // relies on fallbackGuildId
      });
      fixture.users.set('discord_custom_id', {
        uid: 'discord_custom_id',
        discordId: 'custom_id',
        createdAt: 42,
        createdForEventId: 'ev_dev',
      });
      fixture.teams.set(makeTeamKey('ev_dev', 'team_red'), {
        eventId: 'ev_dev',
        teamId: 'team_red',
        roster: [makeRosterEntry({ uid: 'discord_custom_id', discordId: 'custom_id', displayName: 'BeforeDev' })],
        captainId: null,
        captainName: null,
      });

      const core = createAuthIdentityModule({
        discord: createMockDiscordAdapter(),
        store: fixture.store,
        now: () => 1000,
      });

      const first = await core.devSignInAsPersona(
        {
          discordId: 'discord_custom_id',
          discordDisplayName: 'DevGlobal',
          discordGuildProfiles: {
            [GUILD_A]: { nickname: 'DevGuildNick', avatarUrl: 'https://cdn.example/dev-guild.png' },
          },
          eventId: 'ev_dev',
          eventRole: 'event_admin',
          teamId: 'team_red',
          isCaptain: true,
        },
        { isEmulator: true, fallbackGuildId: GUILD_A }
      );

      expect(first.profile.uid).toBe('discord_custom_id');
      expect(first.profile.createdAt).toBe(42);
      expect(first.profile.createdForEventId).toBe('ev_dev');
      expect(first.profile.avatarUrl).toBe('https://cdn.discordapp.com/embed/avatars/0.png');
      expect(fixture.members.get(makeMemberKey('ev_dev', 'discord_custom_id'))).toMatchObject({
        role: 'event_admin',
        teamId: 'team_red',
        isCaptain: true,
        displayName: 'DevGuildNick',
        avatarUrl: 'https://cdn.example/dev-guild.png',
      });

      // forceUpdateMember: false skips existing member update
      await core.devSignInAsPersona(
        {
          discordId: 'custom_id',
          eventId: 'ev_dev',
          eventRole: 'player',
          forceUpdateMember: false,
        },
        { isEmulator: true, fallbackGuildId: GUILD_A }
      );
      expect(fixture.members.get(makeMemberKey('ev_dev', 'discord_custom_id'))?.role).toBe('event_admin');

      // forceUpdateMember: true updates existing member
      await core.devSignInAsPersona(
        {
          discordId: 'custom_id',
          eventId: 'ev_dev',
          eventRole: 'event_mod',
          forceUpdateMember: true,
        },
        { isEmulator: true, fallbackGuildId: GUILD_A }
      );
      expect(fixture.members.get(makeMemberKey('ev_dev', 'discord_custom_id'))?.role).toBe('event_mod');

      // No inline cross-event or team-roster fan-out
      expect(fixture.telemetry.listMemberDocsByUidCalls).toBe(0);
      expect(fixture.telemetry.committedUpdates).toHaveLength(0);
      expect(fixture.teams.get(makeTeamKey('ev_dev', 'team_red'))?.roster[0].displayName).toBe('BeforeDev');
    });
  });

  describe('handleUserProfileUpdated (onUserProfileUpdated)', () => {
    it('short-circuits on missing snapshots, legacy accounts, and structurally unchanged profiles', async () => {
      const fixture = createInMemoryServerAuthStore();
      const core = createAuthIdentityModule({
        discord: createMockDiscordAdapter(),
        store: fixture.store,
      });

      await core.handleUserProfileUpdated({ uid: DISCORD_UID, before: null, after: {} });
      await core.handleUserProfileUpdated({
        uid: 'legacy_old',
        before: { discordDisplayName: 'A' },
        after: { discordDisplayName: 'B', isLegacyAccount: true },
      });
      await core.handleUserProfileUpdated({
        uid: DISCORD_UID,
        before: {
          discordDisplayName: 'Same',
          discordUsername: 'same',
          avatarUrl: null,
          hasLoggedIn: true,
          discordGuildProfiles: {
            [GUILD_A]: { nickname: 'N1', avatarUrl: null },
            [GUILD_B]: { nickname: 'N2', avatarUrl: null },
          },
        },
        after: {
          discordDisplayName: 'Same',
          discordUsername: 'same',
          avatarUrl: null,
          hasLoggedIn: true,
          discordGuildProfiles: {
            [GUILD_B]: { avatarUrl: null, nickname: 'N2' },
            [GUILD_A]: { avatarUrl: null, nickname: 'N1' },
          },
        },
      });

      expect(fixture.telemetry.listMemberDocsByUidCalls).toBe(0);
      expect(fixture.telemetry.committedUpdates).toHaveLength(0);
    });

    it('uses 2-wave batched reads, skips archived events completely, treats missing event meta as non-archived, updates captainName, and skips no-op writes', async () => {
      const fixture = createInMemoryServerAuthStore();

      // 3 non-archived events (active, draft, missing meta) + 1 archived event
      fixture.events.set('ev_active', { status: 'active' });
      fixture.events.set('ev_draft', { status: 'draft' });
      fixture.events.set('ev_archived', { status: 'archived' });
      // ev_missing intentionally omitted from fixture.events

      fixture.configs.set('ev_active', { displayNamePreference: 'discord', discordGuildId: GUILD_A });
      fixture.configs.set('ev_draft', { displayNamePreference: 'discord', discordGuildId: null });
      fixture.configs.set('ev_missing', { displayNamePreference: 'discord', discordGuildId: null });
      fixture.configs.set('ev_archived', { displayNamePreference: 'discord', discordGuildId: GUILD_A });

      fixture.members.set(makeMemberKey('ev_active', DISCORD_UID), {
        uid: DISCORD_UID,
        eventId: 'ev_active',
        teamId: 'team_1',
        displayName: 'OldName',
        avatarUrl: null,
        adminName: null,
        forceAdminName: false,
      });
      fixture.members.set(makeMemberKey('ev_draft', DISCORD_UID), {
        uid: DISCORD_UID,
        eventId: 'ev_draft',
        teamId: 'team_2',
        displayName: 'ForcedName',
        avatarUrl: 'https://cdn.example/global.png',
        adminName: 'ForcedName',
        forceAdminName: true,
      });
      fixture.members.set(makeMemberKey('ev_missing', DISCORD_UID), {
        uid: DISCORD_UID,
        eventId: 'ev_missing',
        teamId: 'team_3',
        displayName: 'OldName',
        avatarUrl: null,
        adminName: null,
        forceAdminName: false,
      });
      fixture.members.set(makeMemberKey('ev_archived', DISCORD_UID), {
        uid: DISCORD_UID,
        eventId: 'ev_archived',
        teamId: 'team_arch',
        displayName: 'FrozenHistory',
        avatarUrl: null,
        adminName: null,
        forceAdminName: false,
      });

      fixture.teams.set(makeTeamKey('ev_active', 'team_1'), {
        eventId: 'ev_active',
        teamId: 'team_1',
        roster: [makeRosterEntry({ isCaptain: true, displayName: 'OldName', hasLoggedIn: false })],
        captainId: DISCORD_UID,
        captainName: 'OldName',
      });
      fixture.teams.set(makeTeamKey('ev_draft', 'team_2'), {
        eventId: 'ev_draft',
        teamId: 'team_2',
        roster: [
          makeRosterEntry({
            isCaptain: false,
            displayName: 'ForcedName',
            avatarUrl: 'https://cdn.example/global.png',
            hasLoggedIn: true,
          }),
        ],
        captainId: null,
        captainName: null,
      });
      fixture.teams.set(makeTeamKey('ev_missing', 'team_3'), {
        eventId: 'ev_missing',
        teamId: 'team_3',
        roster: [makeRosterEntry({ displayName: 'OldName', hasLoggedIn: true })],
        captainId: null,
        captainName: null,
      });
      fixture.teams.set(makeTeamKey('ev_archived', 'team_arch'), {
        eventId: 'ev_archived',
        teamId: 'team_arch',
        roster: [makeRosterEntry({ displayName: 'FrozenHistory', hasLoggedIn: true })],
        captainId: DISCORD_UID,
        captainName: 'FrozenHistory',
      });

      const core = createAuthIdentityModule({
        discord: createMockDiscordAdapter(),
        store: fixture.store,
        now: () => 2026,
      });

      await core.handleUserProfileUpdated({
        uid: DISCORD_UID,
        before: {
          discordId: DISCORD_USER_ID,
          discordDisplayName: 'OldGlobal',
          discordUsername: 'zezima',
          avatarUrl: 'https://cdn.example/global.png',
          hasLoggedIn: false,
          discordGuildProfiles: {},
        },
        after: {
          discordId: DISCORD_USER_ID,
          discordDisplayName: 'NewGlobal',
          discordUsername: 'zezima',
          avatarUrl: 'https://cdn.example/global.png',
          hasLoggedIn: true,
          discordGuildProfiles: {
            [GUILD_A]: { nickname: 'ClanChamp', avatarUrl: 'https://cdn.example/guild-a.png' },
          },
        },
      });

      // Exactly 1 Wave 1 meta batch call and 1 Wave 2 combined config+teams batch call
      expect(fixture.telemetry.getEventMetasBatchCalls).toHaveLength(1);
      expect(fixture.telemetry.getEventConfigsAndTeamsBatchCalls).toHaveLength(1);

      const wave2 = fixture.telemetry.getEventConfigsAndTeamsBatchCalls[0];
      expect(wave2.eventIds).toEqual(expect.arrayContaining(['ev_active', 'ev_draft', 'ev_missing']));
      expect(wave2.eventIds).not.toContain('ev_archived');
      expect(wave2.teamKeys.some((k) => k.eventId === 'ev_archived')).toBe(false);

      // Archived event untouched
      expect(fixture.members.get(makeMemberKey('ev_archived', DISCORD_UID))?.displayName).toBe('FrozenHistory');
      expect(fixture.teams.get(makeTeamKey('ev_archived', 'team_arch'))?.captainName).toBe('FrozenHistory');

      // Active event updated with guild profile + captainName + hasLoggedIn
      expect(fixture.members.get(makeMemberKey('ev_active', DISCORD_UID))).toMatchObject({
        displayName: 'ClanChamp',
        avatarUrl: 'https://cdn.example/guild-a.png',
      });
      expect(fixture.teams.get(makeTeamKey('ev_active', 'team_1'))).toMatchObject({
        captainName: 'ClanChamp',
        roster: [
          expect.objectContaining({
            uid: DISCORD_UID,
            displayName: 'ClanChamp',
            avatarUrl: 'https://cdn.example/guild-a.png',
            hasLoggedIn: true,
          }),
        ],
      });

      // Missing meta event treated as non-archived and updated with global display name
      expect(fixture.members.get(makeMemberKey('ev_missing', DISCORD_UID))).toMatchObject({
        displayName: 'NewGlobal',
        avatarUrl: 'https://cdn.example/global.png',
      });

      // Draft member with forceAdminName + unchanged avatar/hasLoggedIn generated NO update
      const updates = fixture.telemetry.committedUpdates.flat();
      expect(updates.some((u) => u.eventId === 'ev_draft')).toBe(false);
    });
  });

  describe('handleEventConfigUpdated (onEventConfigUpdated)', () => {
    it('short-circuits when neither displayNamePreference nor discordGuildId changed and skips archived events', async () => {
      const fixture = createInMemoryServerAuthStore();
      fixture.events.set('ev_archived', { status: 'archived' });
      const core = createAuthIdentityModule({
        discord: createMockDiscordAdapter(),
        store: fixture.store,
      });

      await core.handleEventConfigUpdated({
        eventId: 'ev_any',
        before: { displayNamePreference: 'discord', discordGuildId: GUILD_A, pageTitle: 'Old' },
        after: { displayNamePreference: 'discord', discordGuildId: GUILD_A, pageTitle: 'New' },
      });
      expect(fixture.telemetry.getEventMetasBatchCalls).toHaveLength(0);

      await core.handleEventConfigUpdated({
        eventId: 'ev_archived',
        before: { displayNamePreference: 'discord', discordGuildId: GUILD_A },
        after: { displayNamePreference: 'admin', discordGuildId: GUILD_A },
      });
      expect(fixture.telemetry.listEventMembersCalls).toBe(0);
      expect(fixture.telemetry.listEventTeamsCalls).toBe(0);
      expect(fixture.telemetry.committedUpdates).toHaveLength(0);
    });

    it('re-resolves non-legacy members and teams on preference/guild changes while respecting forceAdminName and fallbackGuildId', async () => {
      const fixture = createInMemoryServerAuthStore();
      fixture.events.set('ev_live', { status: 'active' });

      const uidForced = 'discord_900000000000000002';
      const uidLegacy = 'legacy_old_hero';

      fixture.users.set(DISCORD_UID, {
        uid: DISCORD_UID,
        discordId: DISCORD_USER_ID,
        discordDisplayName: 'GlobalOne',
        discordUsername: 'one',
        avatarUrl: 'https://cdn.example/g1.png',
        discordGuildProfiles: {
          [GUILD_B]: { nickname: 'GuildBNick', avatarUrl: 'https://cdn.example/gb1.png' },
        },
        hasLoggedIn: true,
        isLegacyAccount: false,
      });
      fixture.users.set(uidForced, {
        uid: uidForced,
        discordId: '900000000000000002',
        discordDisplayName: 'GlobalTwo',
        discordUsername: 'two',
        avatarUrl: 'https://cdn.example/g2.png',
        discordGuildProfiles: {},
        hasLoggedIn: true,
        isLegacyAccount: false,
      });
      fixture.users.set(uidLegacy, {
        uid: uidLegacy,
        discordId: 'old_hero',
        isLegacyAccount: true,
      });

      fixture.members.set(makeMemberKey('ev_live', DISCORD_UID), {
        uid: DISCORD_UID,
        discordId: DISCORD_USER_ID,
        eventId: 'ev_live',
        teamId: 'team_alpha',
        adminName: 'AdminAliasOne',
        forceAdminName: false,
        displayName: 'OldOne',
        avatarUrl: null,
      });
      fixture.members.set(makeMemberKey('ev_live', uidForced), {
        uid: uidForced,
        discordId: '900000000000000002',
        eventId: 'ev_live',
        teamId: 'team_alpha',
        adminName: 'LockedRSN',
        forceAdminName: true,
        displayName: 'LockedRSN',
        avatarUrl: 'https://cdn.example/g2.png',
      });
      fixture.members.set(makeMemberKey('ev_live', uidLegacy), {
        uid: uidLegacy,
        discordId: 'old_hero',
        eventId: 'ev_live',
        teamId: 'team_alpha',
        adminName: 'LegacyHero',
        forceAdminName: false,
        displayName: 'LegacyHero',
        avatarUrl: null,
      });

      fixture.teams.set(makeTeamKey('ev_live', 'team_alpha'), {
        eventId: 'ev_live',
        teamId: 'team_alpha',
        captainId: DISCORD_UID,
        captainName: 'OldOne',
        roster: [
          makeRosterEntry({ uid: DISCORD_UID, displayName: 'OldOne', isCaptain: true, hasLoggedIn: true }),
          makeRosterEntry({
            uid: uidForced,
            discordId: '900000000000000002',
            displayName: 'LockedRSN',
            avatarUrl: 'https://cdn.example/g2.png',
            hasLoggedIn: true,
          }),
          makeRosterEntry({
            uid: uidLegacy,
            discordId: 'old_hero',
            displayName: 'LegacyHero',
            isLegacyAccount: true,
            hasLoggedIn: false,
          }),
        ],
      });

      const core = createAuthIdentityModule({
        discord: createMockDiscordAdapter(),
        store: fixture.store,
        now: () => 7777,
      });

      // Switch to admin preference with cleared discordGuildId (so fallbackGuildId = GUILD_B drives avatar)
      await core.handleEventConfigUpdated(
        {
          eventId: 'ev_live',
          before: { displayNamePreference: 'discord', discordGuildId: GUILD_A },
          after: { displayNamePreference: 'admin', discordGuildId: null },
        },
        { fallbackGuildId: GUILD_B }
      );

      expect(fixture.members.get(makeMemberKey('ev_live', DISCORD_UID))).toMatchObject({
        displayName: 'AdminAliasOne',
        avatarUrl: 'https://cdn.example/gb1.png',
      });
      expect(fixture.members.get(makeMemberKey('ev_live', uidForced))?.displayName).toBe('LockedRSN');
      expect(fixture.members.get(makeMemberKey('ev_live', uidLegacy))?.displayName).toBe('LegacyHero');
      expect(fixture.teams.get(makeTeamKey('ev_live', 'team_alpha'))?.captainName).toBe('AdminAliasOne');
      expect(fixture.telemetry.getUsersBatchCalls).toHaveLength(1);
    });
  });

  describe('createFetchDiscordOAuthAdapter', () => {
    it('classifies 403/404 as not_member, 429/500/network throw as transient_error, and 200 as ok', async () => {
      const fetchMock = vi
        .fn<typeof fetch>()
        .mockResolvedValueOnce(new Response(JSON.stringify({ nick: 'ClanBob', avatar: 'h1' }), { status: 200 }))
        .mockResolvedValueOnce(new Response('not found', { status: 404 }))
        .mockResolvedValueOnce(new Response('forbidden', { status: 403 }))
        .mockResolvedValueOnce(new Response('rate limited', { status: 429 }))
        .mockResolvedValueOnce(new Response('server error', { status: 500 }))
        .mockRejectedValueOnce(new Error('network reset'));

      const adapter = createFetchDiscordOAuthAdapter(fetchMock);

      expect(await adapter.fetchGuildMember('tok', GUILD_A)).toEqual({
        status: 'ok',
        nick: 'ClanBob',
        avatar: 'h1',
      });
      expect(await adapter.fetchGuildMember('tok', GUILD_A)).toEqual({ status: 'not_member' });
      expect(await adapter.fetchGuildMember('tok', GUILD_A)).toEqual({ status: 'not_member' });
      expect(await adapter.fetchGuildMember('tok', GUILD_A)).toEqual({
        status: 'transient_error',
        reason: 'HTTP 429',
      });
      expect(await adapter.fetchGuildMember('tok', GUILD_A)).toEqual({
        status: 'transient_error',
        reason: 'HTTP 500',
      });
      expect(await adapter.fetchGuildMember('tok', GUILD_A)).toEqual({
        status: 'transient_error',
        reason: 'network reset',
      });
    });

    it('maps non-OK token exchange to unauthenticated and non-OK @me to internal', async () => {
      const fetchMock = vi
        .fn<typeof fetch>()
        .mockResolvedValueOnce(new Response('invalid_grant', { status: 400 }))
        .mockResolvedValueOnce(new Response('boom', { status: 502 }));

      const adapter = createFetchDiscordOAuthAdapter(fetchMock);

      await expect(
        adapter.exchangeAuthorizationCode({
          code: 'bad',
          redirectUri: 'https://example.com',
          clientId: 'id',
          clientSecret: 'sec',
        })
      ).rejects.toMatchObject({ code: 'unauthenticated' });

      await expect(adapter.fetchCurrentUser('tok')).rejects.toMatchObject({ code: 'internal' });
    });
  });
});
