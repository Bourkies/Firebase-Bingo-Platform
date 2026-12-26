/**
 * Deep, Firebase-free Cloud Functions core for Discord OAuth login, emulator dev auth,
 * and batched cross-event / per-event identity fan-out.
 *
 * IMPORTANT: Do not import `firebase-admin`, `firebase-functions`, or call `fetch` here.
 */
import {
  DISCORD_SNOWFLAKE_REGEX,
  applyUserSnapshotToTeamRoster,
  resolveEventAvatarUrl,
  resolveEventDisplayName,
  resolveGlobalDisplayName,
  type DiscordGuildProfile,
  type DisplayNamePreference,
  type RosterEntryLike,
} from '../shared/identity';

export type AuthCoreErrorCode =
  | 'invalid-argument'
  | 'failed-precondition'
  | 'unauthenticated'
  | 'internal';

export class AuthCoreError extends Error {
  readonly code: AuthCoreErrorCode;

  constructor(code: AuthCoreErrorCode, message: string) {
    super(message);
    this.name = 'AuthCoreError';
    this.code = code;
  }
}

export interface DiscordUserPayload {
  id: string;
  username: string;
  discriminator: string;
  global_name?: string | null;
  avatar?: string | null;
}

export type DiscordGuildLookupResult =
  | { status: 'ok'; nick: string | null; avatar: string | null }
  | { status: 'not_member' }
  | { status: 'transient_error'; reason: string };

export interface DiscordOAuthAdapter {
  exchangeAuthorizationCode(params: {
    code: string;
    redirectUri: string;
    clientId: string;
    clientSecret: string;
  }): Promise<{ accessToken: string }>;
  fetchCurrentUser(accessToken: string): Promise<DiscordUserPayload>;
  fetchGuildMember(accessToken: string, guildId: string): Promise<DiscordGuildLookupResult>;
}

export interface ServerUserProfile {
  uid: string;
  discordId: string;
  isLegacyAccount: false;
  hasLoggedIn: boolean;
  isSiteAdmin: boolean;
  discordUsername: string | null;
  discordDisplayName: string | null;
  discordGuildProfiles: Record<string, DiscordGuildProfile>;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  privilegedViewMode: 'competitor' | 'god_view';
  createdForEventId: string | null;
  createdAt: number;
  updatedAt: number;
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

export interface StoredMemberDoc {
  eventId: string;
  uid: string;
  data: Record<string, unknown>;
}

export interface StoredTeamDoc {
  eventId: string;
  teamId: string;
  roster: RosterEntryLike[];
  captainId: string | null;
  captainName: string | null;
}

export type IdentityBatchUpdate =
  | {
      kind: 'member';
      eventId: string;
      uid: string;
      displayName: string;
      avatarUrl: string | null;
      updatedAt: number;
    }
  | {
      kind: 'team';
      eventId: string;
      teamId: string;
      roster: RosterEntryLike[];
      members: string[];
      captainName: string | null;
      updatedAt: number;
    };

export interface ServerAuthStore {
  getUserProfile(uid: string): Promise<Record<string, unknown> | null>;
  saveUserProfile(uid: string, profile: ServerUserProfile): Promise<void>;
  listNonArchivedEventGuildIds(): Promise<string[]>;
  getEventMember(eventId: string, uid: string): Promise<Record<string, unknown> | null>;
  getEventConfig(eventId: string): Promise<Record<string, unknown> | null>;
  saveEventMember(eventId: string, uid: string, data: Record<string, unknown>): Promise<void>;
  listMemberDocsByUid(uid: string): Promise<StoredMemberDoc[]>;
  getEventMetasBatch(eventIds: string[]): Promise<Map<string, { status: string } | null>>;
  getEventConfigsAndTeamsBatch(
    eventIds: string[],
    teamKeys: Array<{ eventId: string; teamId: string }>
  ): Promise<{
    configs: Map<string, Record<string, unknown> | null>;
    teams: Map<string, StoredTeamDoc | null>;
  }>;
  listEventMembers(eventId: string): Promise<StoredMemberDoc[]>;
  getUsersBatch(uids: string[]): Promise<Map<string, SyncableUserProfile>>;
  listEventTeams(eventId: string): Promise<Map<string, StoredTeamDoc>>;
  commitIdentityUpdates(updates: IdentityBatchUpdate[]): Promise<void>;
  createCustomToken(
    uid: string,
    claims: { discordId: string; isSiteAdmin: boolean }
  ): Promise<string>;
}

export interface ExchangeDiscordCodeInput {
  code?: unknown;
  redirectUri?: unknown;
}

export interface ExchangeDiscordCodeConfig {
  clientId?: string;
  clientSecret?: string;
  defaultRedirectUri?: string;
  fallbackGuildId?: string;
  adminDiscordIds?: string;
}

export interface DevSignInRequestData {
  discordId: string;
  discordDisplayName?: string | null;
  discordUsername?: string | null;
  discordGuildProfiles?: Record<string, DiscordGuildProfile>;
  avatarUrl?: string | null;
  isSiteAdmin?: boolean;
  privilegedViewMode?: 'competitor' | 'god_view';
  simulateDiscordLogin?: boolean;
  eventId?: string;
  eventRole?: 'event_admin' | 'event_mod' | 'player';
  teamId?: string | null;
  isCaptain?: boolean;
  adminName?: string | null;
  forceAdminName?: boolean;
  forceUpdateMember?: boolean;
}

export interface DevSignInConfig {
  isEmulator: boolean;
  fallbackGuildId?: string;
}

export interface UserProfileUpdatedInput {
  uid: string;
  before?: Record<string, unknown> | null;
  after?: Record<string, unknown> | null;
}

export interface EventConfigUpdatedInput {
  eventId: string;
  before?: Record<string, unknown> | null;
  after?: Record<string, unknown> | null;
}

export interface SyncEnvConfig {
  fallbackGuildId?: string;
}

export interface AuthCoreLogger {
  warn(message: string, detail?: unknown): void;
  error(message: string, detail?: unknown): void;
}

export interface AuthResult {
  customToken: string;
  profile: ServerUserProfile;
}

export interface AuthIdentityModule {
  exchangeDiscordCode(
    input: ExchangeDiscordCodeInput,
    config: ExchangeDiscordCodeConfig
  ): Promise<AuthResult>;
  devSignInAsPersona(
    input: DevSignInRequestData,
    config: DevSignInConfig
  ): Promise<AuthResult>;
  handleUserProfileUpdated(
    input: UserProfileUpdatedInput,
    config?: SyncEnvConfig
  ): Promise<void>;
  handleEventConfigUpdated(
    input: EventConfigUpdatedInput,
    config?: SyncEnvConfig
  ): Promise<void>;
}

export function makeTeamKey(eventId: string, teamId: string): string {
  return `${eventId}\0${teamId}`;
}

export const cleanStr = (val?: unknown): string | null => {
  if (typeof val !== 'string') return null;
  const trimmed = val.trim();
  return trimmed.length > 0 ? trimmed : null;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function normalizeGuildProfiles(raw: unknown): Record<string, DiscordGuildProfile> {
  if (!isRecord(raw)) return {};
  const normalized: Record<string, DiscordGuildProfile> = {};
  for (const [guildId, entry] of Object.entries(raw)) {
    if (!isRecord(entry)) continue;
    normalized[guildId] = {
      nickname: cleanStr(entry.nickname),
      avatarUrl: cleanStr(entry.avatarUrl),
    };
  }
  return normalized;
}

/**
 * Order-independent structural equality check for `discordGuildProfiles` maps.
 */
export function areGuildProfilesEqual(a: unknown, b: unknown): boolean {
  const normA = normalizeGuildProfiles(a);
  const normB = normalizeGuildProfiles(b);
  const keysA = Object.keys(normA);
  const keysB = Object.keys(normB);
  if (keysA.length !== keysB.length) return false;

  for (const key of keysA) {
    if (!Object.prototype.hasOwnProperty.call(normB, key)) return false;
    if (normA[key].nickname !== normB[key].nickname) return false;
    if (normA[key].avatarUrl !== normB[key].avatarUrl) return false;
  }
  return true;
}

/**
 * Detects whether any identity field that affects event member docs or team rosters changed.
 */
export function hasUserIdentityChanged(
  before: Record<string, unknown>,
  after: Record<string, unknown>
): boolean {
  return (
    (before.discordDisplayName ?? null) !== (after.discordDisplayName ?? null) ||
    (before.discordUsername ?? null) !== (after.discordUsername ?? null) ||
    (before.avatarUrl ?? null) !== (after.avatarUrl ?? null) ||
    Boolean(before.hasLoggedIn) !== Boolean(after.hasLoggedIn) ||
    !areGuildProfilesEqual(before.discordGuildProfiles, after.discordGuildProfiles)
  );
}

export interface AssembleUserProfileInput {
  uid: string;
  discordId: string;
  existing: Record<string, unknown> | null;
  hasLoggedIn: boolean;
  isSiteAdmin: boolean;
  discordUsername: string | null;
  discordDisplayName: string | null;
  discordGuildProfiles: Record<string, DiscordGuildProfile>;
  avatarUrl: string | null;
  privilegedViewMode: 'competitor' | 'god_view';
  now: number;
}

export function assembleUserProfile(input: AssembleUserProfileInput): ServerUserProfile {
  const existing = input.existing || {};
  const displayName = resolveGlobalDisplayName({
    discordId: input.discordId,
    discordDisplayName: input.discordDisplayName,
    discordUsername: input.discordUsername,
  });

  return {
    uid: input.uid,
    discordId: input.discordId,
    isLegacyAccount: false,
    hasLoggedIn: input.hasLoggedIn,
    isSiteAdmin: input.isSiteAdmin,
    discordUsername: input.discordUsername,
    discordDisplayName: input.discordDisplayName,
    discordGuildProfiles: input.discordGuildProfiles,
    username: input.discordUsername || '',
    displayName,
    avatarUrl: input.avatarUrl,
    privilegedViewMode: input.privilegedViewMode,
    createdForEventId: cleanStr(existing.createdForEventId),
    createdAt: typeof existing.createdAt === 'number' ? existing.createdAt : input.now,
    updatedAt: input.now,
  };
}

function buildGlobalAvatarUrl(user: DiscordUserPayload): string {
  if (user.avatar) {
    const ext = user.avatar.startsWith('a_') ? 'gif' : 'png';
    return `https://cdn.discordapp.com/avatars/${user.id}/${user.avatar}.${ext}?size=128`;
  }
  const parsed = parseInt(user.discriminator || '0', 10);
  const index = Number.isNaN(parsed) ? 0 : Math.abs(parsed) % 5;
  return `https://cdn.discordapp.com/embed/avatars/${index}.png`;
}

function buildGuildAvatarUrl(
  guildId: string,
  discordUserId: string,
  avatarHash: string | null
): string | null {
  const cleanHash = cleanStr(avatarHash);
  if (!cleanHash) return null;
  const ext = cleanHash.startsWith('a_') ? 'gif' : 'png';
  return `https://cdn.discordapp.com/guilds/${guildId}/users/${discordUserId}/avatars/${cleanHash}.${ext}?size=128`;
}

function defaultEmbedAvatarForId(discordId: string): string {
  const parsed = parseInt(discordId.slice(-2) || '0', 10);
  const index = Number.isNaN(parsed) ? 0 : Math.abs(parsed) % 5;
  return `https://cdn.discordapp.com/embed/avatars/${index}.png`;
}

function parseAdminDiscordIds(raw?: string): string[] {
  return (raw || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

function extractPreference(cfg: Record<string, unknown> | null | undefined): DisplayNamePreference {
  return cfg?.displayNamePreference === 'admin' ? 'admin' : 'discord';
}

function toSyncableProfile(uid: string, raw: Record<string, unknown>): SyncableUserProfile {
  return {
    uid,
    discordId: typeof raw.discordId === 'string' ? raw.discordId : '',
    discordDisplayName: cleanStr(raw.discordDisplayName),
    discordUsername: cleanStr(raw.discordUsername),
    username: cleanStr(raw.username),
    avatarUrl: cleanStr(raw.avatarUrl),
    discordGuildProfiles: normalizeGuildProfiles(raw.discordGuildProfiles),
    hasLoggedIn: Boolean(raw.hasLoggedIn),
    isLegacyAccount: Boolean(raw.isLegacyAccount),
  };
}

interface MutableTeamState extends StoredTeamDoc {
  dirty: boolean;
}

const defaultLogger: AuthCoreLogger = {
  warn: (message, detail) => console.warn(message, detail),
  error: (message, detail) => console.error(message, detail),
};

export function createAuthIdentityModule(deps: {
  discord: DiscordOAuthAdapter;
  store: ServerAuthStore;
  now?: () => number;
  logger?: AuthCoreLogger;
}): AuthIdentityModule {
  const { discord, store } = deps;
  const getNow = deps.now ?? (() => Date.now());
  const logger = deps.logger ?? defaultLogger;

  return {
    async exchangeDiscordCode(input, config) {
      const code = input?.code;
      if (!code || typeof code !== 'string') {
        throw new AuthCoreError('invalid-argument', 'Missing or invalid authorization code.');
      }

      if (!config.clientId || !config.clientSecret) {
        throw new AuthCoreError(
          'failed-precondition',
          'Discord OAuth is not configured on the server. Please set DISCORD_CLIENT_ID and DISCORD_CLIENT_SECRET.'
        );
      }

      const redirectUri =
        (typeof input?.redirectUri === 'string' && input.redirectUri.trim()
          ? input.redirectUri
          : undefined) || config.defaultRedirectUri;

      if (!redirectUri) {
        throw new AuthCoreError('invalid-argument', 'Missing redirectUri parameter.');
      }

      const { accessToken } = await discord.exchangeAuthorizationCode({
        code,
        redirectUri,
        clientId: config.clientId,
        clientSecret: config.clientSecret,
      });

      const discordUser = await discord.fetchCurrentUser(accessToken);
      if (!DISCORD_SNOWFLAKE_REGEX.test(discordUser.id)) {
        throw new AuthCoreError(
          'invalid-argument',
          'Invalid Discord snowflake returned by Discord API.'
        );
      }

      const avatarUrl = buildGlobalAvatarUrl(discordUser);
      const uid = `discord_${discordUser.id}`;

      const [existing, eventGuildIds] = await Promise.all([
        store.getUserProfile(uid),
        store.listNonArchivedEventGuildIds(),
      ]);

      const activeGuildIdSet = new Set<string>();
      const fallbackGuildId = cleanStr(config.fallbackGuildId);
      if (fallbackGuildId && DISCORD_SNOWFLAKE_REGEX.test(fallbackGuildId)) {
        activeGuildIdSet.add(fallbackGuildId);
      }
      for (const gid of eventGuildIds) {
        const cleaned = cleanStr(gid);
        if (cleaned && DISCORD_SNOWFLAKE_REGEX.test(cleaned)) {
          activeGuildIdSet.add(cleaned);
        }
      }

      const existingGuildProfiles = normalizeGuildProfiles(existing?.discordGuildProfiles);
      const discordGuildProfiles: Record<string, DiscordGuildProfile> = {};

      await Promise.all(
        Array.from(activeGuildIdSet).map(async (guildId) => {
          const result = await discord.fetchGuildMember(accessToken, guildId);
          if (result.status === 'ok') {
            discordGuildProfiles[guildId] = {
              nickname: cleanStr(result.nick),
              avatarUrl: buildGuildAvatarUrl(guildId, discordUser.id, result.avatar),
            };
            return;
          }
          if (result.status === 'not_member') {
            return;
          }
          logger.warn(
            `Transient Discord guild member lookup error for [${guildId}]; preserving cached entry if present.`,
            result.reason
          );
          if (Object.prototype.hasOwnProperty.call(existingGuildProfiles, guildId)) {
            discordGuildProfiles[guildId] = existingGuildProfiles[guildId];
          }
        })
      );

      const discordDisplayName = cleanStr(discordUser.global_name) || discordUser.username;
      const adminIds = parseAdminDiscordIds(config.adminDiscordIds);
      const isSiteAdmin =
        Boolean(existing?.isSiteAdmin) || adminIds.includes(discordUser.id);
      const privilegedViewMode =
        existing?.privilegedViewMode === 'god_view' ? 'god_view' : 'competitor';

      const profile = assembleUserProfile({
        uid,
        discordId: discordUser.id,
        existing,
        hasLoggedIn: true,
        isSiteAdmin,
        discordUsername: discordUser.username,
        discordDisplayName,
        discordGuildProfiles,
        avatarUrl,
        privilegedViewMode,
        now: getNow(),
      });

      await store.saveUserProfile(uid, profile);

      const customToken = await store.createCustomToken(uid, {
        discordId: discordUser.id,
        isSiteAdmin,
      });

      return { customToken, profile };
    },

    async devSignInAsPersona(input, config) {
      if (config.isEmulator !== true) {
        throw new AuthCoreError(
          'failed-precondition',
          'devSignInAsPersona is strictly disabled outside Firebase Emulators.'
        );
      }

      const rawDiscordId = String(input?.discordId || '').trim();
      const cleanDiscordId = rawDiscordId.startsWith('discord_')
        ? rawDiscordId.slice('discord_'.length)
        : rawDiscordId;

      if (!cleanDiscordId || cleanDiscordId.startsWith('legacy_')) {
        throw new AuthCoreError(
          'invalid-argument',
          'Valid Discord ID required; legacy_* accounts cannot be signed into.'
        );
      }

      const uid = `discord_${cleanDiscordId}`;
      const existing = await store.getUserProfile(uid);
      const now = getNow();

      const simulateLogin = input.simulateDiscordLogin !== false;
      const hasLoggedIn = simulateLogin ? true : Boolean(existing?.hasLoggedIn);

      const existingDiscordUsername =
        typeof existing?.discordUsername === 'string' ? existing.discordUsername : null;
      const discordUsername =
        input.discordUsername !== undefined
          ? input.discordUsername
          : existingDiscordUsername ??
            (simulateLogin ? `User_${cleanDiscordId.slice(-4)}` : null);

      const existingDiscordDisplayName =
        typeof existing?.discordDisplayName === 'string' ? existing.discordDisplayName : null;
      const discordDisplayName =
        input.discordDisplayName !== undefined
          ? input.discordDisplayName
          : existingDiscordDisplayName ?? (simulateLogin ? discordUsername : null);

      const discordGuildProfiles =
        input.discordGuildProfiles !== undefined
          ? normalizeGuildProfiles(input.discordGuildProfiles)
          : normalizeGuildProfiles(existing?.discordGuildProfiles);

      const isSiteAdmin =
        typeof input.isSiteAdmin === 'boolean'
          ? input.isSiteAdmin
          : Boolean(existing?.isSiteAdmin);

      const existingAvatarUrl =
        typeof existing?.avatarUrl === 'string' ? existing.avatarUrl : null;
      const avatarUrl =
        input.avatarUrl !== undefined
          ? input.avatarUrl
          : existingAvatarUrl ?? defaultEmbedAvatarForId(cleanDiscordId);

      const privilegedViewMode =
        input.privilegedViewMode ||
        (existing?.privilegedViewMode === 'god_view' ? 'god_view' : 'competitor');

      const profile = assembleUserProfile({
        uid,
        discordId: cleanDiscordId,
        existing,
        hasLoggedIn,
        isSiteAdmin,
        discordUsername,
        discordDisplayName,
        discordGuildProfiles,
        avatarUrl,
        privilegedViewMode,
        now,
      });

      await store.saveUserProfile(uid, profile);

      if (
        input.eventId &&
        (input.eventRole || input.teamId !== undefined || input.forceUpdateMember)
      ) {
        const existingMember = await store.getEventMember(input.eventId, uid);
        if (!existingMember || input.forceUpdateMember) {
          const cfg = await store.getEventConfig(input.eventId);
          const fallbackGuildId = cleanStr(config.fallbackGuildId);
          const eventGuildId = cleanStr(cfg?.discordGuildId) || fallbackGuildId;
          const preference = extractPreference(cfg);
          const prevMember = existingMember || {};

          const adminName =
            input.adminName !== undefined ? input.adminName : cleanStr(prevMember.adminName);
          const forceAdminName =
            input.forceAdminName !== undefined
              ? Boolean(input.forceAdminName)
              : Boolean(prevMember.forceAdminName);

          const eventDisplayName = resolveEventDisplayName({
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
          const eventAvatarUrl = resolveEventAvatarUrl({
            avatarUrl,
            discordGuildProfiles,
            eventGuildId,
          });

          const existingRole =
            prevMember.role === 'event_admin' ||
            prevMember.role === 'event_mod' ||
            prevMember.role === 'player'
              ? prevMember.role
              : 'player';

          await store.saveEventMember(input.eventId, uid, {
            uid,
            discordId: cleanDiscordId,
            eventId: input.eventId,
            role: input.eventRole || existingRole,
            teamId:
              input.teamId !== undefined ? input.teamId : cleanStr(prevMember.teamId),
            isCaptain:
              typeof input.isCaptain === 'boolean'
                ? input.isCaptain
                : Boolean(prevMember.isCaptain),
            adminName,
            forceAdminName,
            displayName: eventDisplayName,
            avatarUrl: eventAvatarUrl,
            updatedAt: now,
          });
        }
      }

      const customToken = await store.createCustomToken(uid, {
        discordId: cleanDiscordId,
        isSiteAdmin,
      });

      return { customToken, profile };
    },

    async handleUserProfileUpdated(input, config) {
      const { uid, before, after } = input;
      if (!before || !after) return;
      if (after.isLegacyAccount === true) return;
      if (!hasUserIdentityChanged(before, after)) return;

      const userProfile = toSyncableProfile(uid, after);
      const members = await store.listMemberDocsByUid(uid);
      if (members.length === 0) return;

      // Wave 1: batch-read distinct event meta docs and drop archived events before reading config/teams.
      const distinctEventIds = new Set<string>();
      for (const member of members) {
        const eventId = cleanStr(member.data.eventId) || cleanStr(member.eventId);
        if (eventId) {
          distinctEventIds.add(eventId);
        }
      }
      if (distinctEventIds.size === 0) return;

      const metas = await store.getEventMetasBatch(Array.from(distinctEventIds));

      const activeMembers: Array<{ eventId: string; member: StoredMemberDoc }> = [];
      const nonArchivedEventIdSet = new Set<string>();
      const teamKeyMap = new Map<string, { eventId: string; teamId: string }>();

      for (const member of members) {
        const eventId = cleanStr(member.data.eventId) || cleanStr(member.eventId);
        if (!eventId) continue;

        const meta = metas.get(eventId) ?? null;
        if (meta?.status === 'archived') continue;

        activeMembers.push({ eventId, member });
        nonArchivedEventIdSet.add(eventId);

        const teamId = cleanStr(member.data.teamId);
        if (teamId) {
          teamKeyMap.set(makeTeamKey(eventId, teamId), { eventId, teamId });
        }
      }

      if (activeMembers.length === 0) return;

      // Wave 2: single batched read for all non-archived event configs and referenced team docs.
      const { configs, teams } = await store.getEventConfigsAndTeamsBatch(
        Array.from(nonArchivedEventIdSet),
        Array.from(teamKeyMap.values())
      );

      const mutableTeams = new Map<string, MutableTeamState>();
      for (const [key, team] of teams.entries()) {
        if (!team) continue;
        mutableTeams.set(key, {
          ...team,
          roster: [...team.roster],
          dirty: false,
        });
      }

      const fallbackGuildId = cleanStr(config?.fallbackGuildId);
      const now = getNow();
      const updates: IdentityBatchUpdate[] = [];

      for (const { eventId, member } of activeMembers) {
        const memberData = member.data;
        const cfg = configs.get(eventId) ?? null;
        const eventGuildId = cleanStr(cfg?.discordGuildId) || fallbackGuildId;
        const preference = extractPreference(cfg);

        const nextDisplayName = resolveEventDisplayName({
          discordId: userProfile.discordId,
          discordDisplayName: userProfile.discordDisplayName,
          discordUsername: userProfile.discordUsername,
          username: userProfile.username,
          avatarUrl: userProfile.avatarUrl,
          discordGuildProfiles: userProfile.discordGuildProfiles,
          eventGuildId,
          adminName: cleanStr(memberData.adminName),
          forceAdminName: Boolean(memberData.forceAdminName),
          preference,
        });

        const nextAvatarUrl = resolveEventAvatarUrl({
          avatarUrl: userProfile.avatarUrl,
          discordGuildProfiles: userProfile.discordGuildProfiles,
          eventGuildId,
        });

        if (
          memberData.displayName !== nextDisplayName ||
          (memberData.avatarUrl ?? null) !== nextAvatarUrl
        ) {
          updates.push({
            kind: 'member',
            eventId,
            uid: member.uid,
            displayName: nextDisplayName,
            avatarUrl: nextAvatarUrl,
            updatedAt: now,
          });
        }

        const teamId = cleanStr(memberData.teamId);
        if (!teamId) continue;

        const teamState = mutableTeams.get(makeTeamKey(eventId, teamId));
        if (!teamState) continue;

        const rosterResult = applyUserSnapshotToTeamRoster(teamState, uid, {
          displayName: nextDisplayName,
          avatarUrl: nextAvatarUrl,
          hasLoggedIn: Boolean(userProfile.hasLoggedIn),
        });

        if (rosterResult.changed) {
          teamState.roster = rosterResult.nextRoster;
          teamState.captainName = rosterResult.nextCaptainName;
          teamState.dirty = true;
        }
      }

      for (const teamState of mutableTeams.values()) {
        if (!teamState.dirty) continue;
        updates.push({
          kind: 'team',
          eventId: teamState.eventId,
          teamId: teamState.teamId,
          roster: teamState.roster,
          members: teamState.roster.map((r) => r.displayName).filter(Boolean),
          captainName: teamState.captainName,
          updatedAt: now,
        });
      }

      if (updates.length > 0) {
        await store.commitIdentityUpdates(updates);
      }
    },

    async handleEventConfigUpdated(input, config) {
      const { eventId, before, after } = input;
      if (!before || !after) return;

      const prefChanged = extractPreference(before) !== extractPreference(after);
      const guildChanged = cleanStr(before.discordGuildId) !== cleanStr(after.discordGuildId);
      if (!prefChanged && !guildChanged) return;

      const metas = await store.getEventMetasBatch([eventId]);
      if (metas.get(eventId)?.status === 'archived') return;

      const members = await store.listEventMembers(eventId);
      if (members.length === 0) return;

      const fallbackGuildId = cleanStr(config?.fallbackGuildId);
      const eventGuildId = cleanStr(after.discordGuildId) || fallbackGuildId;
      const preference = extractPreference(after);

      const [usersByUid, teamsById] = await Promise.all([
        store.getUsersBatch(members.map((m) => m.uid)),
        store.listEventTeams(eventId),
      ]);

      const mutableTeams = new Map<string, MutableTeamState>();
      for (const [teamId, team] of teamsById.entries()) {
        mutableTeams.set(teamId, {
          ...team,
          roster: [...team.roster],
          dirty: false,
        });
      }

      const now = getNow();
      const updates: IdentityBatchUpdate[] = [];

      for (const member of members) {
        const memberData = member.data;
        const user = usersByUid.get(member.uid);
        if (!user || user.isLegacyAccount) continue;

        const nextDisplayName = resolveEventDisplayName({
          discordId: user.discordId || cleanStr(memberData.discordId),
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
          updates.push({
            kind: 'member',
            eventId,
            uid: member.uid,
            displayName: nextDisplayName,
            avatarUrl: nextAvatarUrl,
            updatedAt: now,
          });
        }

        const teamId = cleanStr(memberData.teamId);
        if (!teamId) continue;

        const teamState = mutableTeams.get(teamId);
        if (!teamState) continue;

        const rosterResult = applyUserSnapshotToTeamRoster(teamState, member.uid, {
          displayName: nextDisplayName,
          avatarUrl: nextAvatarUrl,
          hasLoggedIn: Boolean(user.hasLoggedIn),
        });

        if (rosterResult.changed) {
          teamState.roster = rosterResult.nextRoster;
          teamState.captainName = rosterResult.nextCaptainName;
          teamState.dirty = true;
        }
      }

      for (const teamState of mutableTeams.values()) {
        if (!teamState.dirty) continue;
        updates.push({
          kind: 'team',
          eventId: teamState.eventId,
          teamId: teamState.teamId,
          roster: teamState.roster,
          members: teamState.roster.map((r) => r.displayName).filter(Boolean),
          captainName: teamState.captainName,
          updatedAt: now,
        });
      }

      if (updates.length > 0) {
        await store.commitIdentityUpdates(updates);
      }
    },
  };
}
