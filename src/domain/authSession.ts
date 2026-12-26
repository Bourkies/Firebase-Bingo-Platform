import type {
  DiscordGuildProfile,
  EventMember,
  EventRole,
  PrivilegedViewMode,
  UserProfile,
} from '../types/user';

export type AuthUnsubscribe = () => void;

export interface AuthSessionIdentity {
  uid: string;
  displayName: string | null;
  photoURL: string | null;
}

export interface DevSignInPayload {
  discordId: string;
  discordDisplayName?: string | null;
  discordUsername?: string | null;
  discordGuildProfiles?: Record<string, DiscordGuildProfile>;
  avatarUrl?: string | null;
  isSiteAdmin?: boolean;
  privilegedViewMode?: PrivilegedViewMode;
  simulateDiscordLogin?: boolean;
  eventId?: string;
  eventRole?: EventRole;
  teamId?: string | null;
  isCaptain?: boolean;
  adminName?: string | null;
  forceAdminName?: boolean;
  forceUpdateMember?: boolean;
}

export interface AuthSessionGateway {
  readonly supportsEmulatorDevAuth: boolean;
  subscribeAuthState(onChange: (identity: AuthSessionIdentity | null) => void): AuthUnsubscribe;
  subscribeUserProfile(
    uid: string,
    onUpdate: (profile: UserProfile | null) => void,
    onError: (error: Error) => void
  ): AuthUnsubscribe;
  subscribeEventMember(
    eventId: string,
    uid: string,
    onUpdate: (member: EventMember | null) => void,
    onError: (error: Error) => void
  ): AuthUnsubscribe;
  subscribeUserMemberships(
    uid: string,
    onUpdate: (members: EventMember[]) => void,
    onError: (error: Error) => void
  ): AuthUnsubscribe;
  updatePrivilegedViewMode(uid: string, mode: PrivilegedViewMode): Promise<void>;
  initiateDiscordLogin(redirectUriOverride?: string): void;
  redirectRefreshDiscordProfile(redirectUriOverride?: string): void;
  exchangeDiscordCode(code: string, redirectUriOverride?: string): Promise<UserProfile>;
  devSignIn(payload: DevSignInPayload): Promise<UserProfile>;
  signOut(): Promise<void>;
}

export function buildFallbackUserProfile(
  identity: AuthSessionIdentity,
  now: number = Date.now()
): UserProfile {
  const discordId = identity.uid.startsWith('discord_')
    ? identity.uid.slice('discord_'.length)
    : identity.uid;

  return {
    uid: identity.uid,
    discordId,
    isLegacyAccount: false,
    hasLoggedIn: true,
    isSiteAdmin: false,
    discordUsername: identity.displayName || null,
    discordDisplayName: identity.displayName || null,
    discordGuildProfiles: {},
    username: identity.displayName || 'User',
    displayName: identity.displayName || `User #${discordId.slice(-4)}`,
    avatarUrl: identity.photoURL,
    privilegedViewMode: 'competitor',
    createdForEventId: null,
    createdAt: now,
    updatedAt: now,
  };
}

export type InMemoryAuthFailureMethod =
  | 'exchangeDiscordCode'
  | 'updatePrivilegedViewMode'
  | 'devSignIn'
  | 'signOut';

export interface InMemoryAuthGatewayOptions {
  supportsEmulatorDevAuth?: boolean;
  initialIdentity?: AuthSessionIdentity | null;
  initialProfiles?: Record<string, UserProfile>;
  initialMembers?: Record<string, EventMember | null>;
}

export interface InMemoryAuthGatewayCalls {
  initiateDiscordLogin: Array<{ redirectUriOverride?: string }>;
  redirectRefreshDiscordProfile: Array<{ redirectUriOverride?: string }>;
  exchangeDiscordCode: Array<{ code: string; redirectUriOverride?: string }>;
  updatePrivilegedViewMode: Array<{ uid: string; mode: PrivilegedViewMode }>;
  devSignIn: DevSignInPayload[];
  signOut: number;
}

export interface InMemoryAuthGateway extends AuthSessionGateway {
  emitAuthState(identity: AuthSessionIdentity | null): void;
  emitProfile(uid: string, profile: UserProfile | null): void;
  emitProfileError(uid: string, error: Error): void;
  emitEventMember(eventId: string, uid: string, member: EventMember | null): void;
  setNextFailure(method: InMemoryAuthFailureMethod, error: Error | null): void;
  getListenerCounts(): { auth: number; profile: number; member: number };
  getCalls(): InMemoryAuthGatewayCalls;
}

interface ProfileListenerEntry {
  onUpdate: (profile: UserProfile | null) => void;
  onError: (error: Error) => void;
}

interface MemberListenerEntry {
  onUpdate: (member: EventMember | null) => void;
  onError: (error: Error) => void;
}

const memberKey = (eventId: string, uid: string): string => `${eventId}:${uid}`;

export function createInMemoryAuthGateway(
  options: InMemoryAuthGatewayOptions = {}
): InMemoryAuthGateway {
  let currentIdentity: AuthSessionIdentity | null = options.initialIdentity ?? null;
  const profiles = new Map<string, UserProfile>(Object.entries(options.initialProfiles ?? {}));
  const members = new Map<string, EventMember | null>(Object.entries(options.initialMembers ?? {}));

  const authListeners = new Set<(identity: AuthSessionIdentity | null) => void>();
  const profileListeners = new Map<string, Set<ProfileListenerEntry>>();
  const memberListeners = new Map<string, Set<MemberListenerEntry>>();
  const userMembershipsListeners = new Map<
    string,
    Set<{
      onUpdate: (members: EventMember[]) => void;
      onError: (error: Error) => void;
    }>
  >();
  const nextFailures = new Map<InMemoryAuthFailureMethod, Error>();

  const collectMembersForUid = (uid: string): EventMember[] => {
    const list: EventMember[] = [];
    for (const member of members.values()) {
      if (member && member.uid === uid) {
        list.push(member);
      }
    }
    return list;
  };

  const calls: InMemoryAuthGatewayCalls = {
    initiateDiscordLogin: [],
    redirectRefreshDiscordProfile: [],
    exchangeDiscordCode: [],
    updatePrivilegedViewMode: [],
    devSignIn: [],
    signOut: 0,
  };

  const consumeFailure = (method: InMemoryAuthFailureMethod): Error | null => {
    const err = nextFailures.get(method) ?? null;
    if (err) {
      nextFailures.delete(method);
    }
    return err;
  };

  const emitAuthState = (identity: AuthSessionIdentity | null): void => {
    currentIdentity = identity;
    for (const listener of Array.from(authListeners)) {
      listener(identity);
    }
  };

  const emitProfile = (uid: string, profile: UserProfile | null): void => {
    if (profile) {
      profiles.set(uid, profile);
    } else {
      profiles.delete(uid);
    }
    const entries = profileListeners.get(uid);
    if (!entries) return;
    for (const entry of Array.from(entries)) {
      entry.onUpdate(profile);
    }
  };

  const emitProfileError = (uid: string, error: Error): void => {
    const entries = profileListeners.get(uid);
    if (!entries) return;
    for (const entry of Array.from(entries)) {
      entry.onError(error);
    }
  };

  const emitEventMember = (eventId: string, uid: string, member: EventMember | null): void => {
    const key = memberKey(eventId, uid);
    members.set(key, member);
    const entries = memberListeners.get(key);
    if (entries) {
      for (const entry of Array.from(entries)) {
        entry.onUpdate(member);
      }
    }
    const userEntries = userMembershipsListeners.get(uid);
    if (userEntries) {
      const snapshot = collectMembersForUid(uid);
      for (const entry of Array.from(userEntries)) {
        entry.onUpdate(snapshot);
      }
    }
  };

  return {
    supportsEmulatorDevAuth: options.supportsEmulatorDevAuth ?? true,

    subscribeAuthState(onChange) {
      authListeners.add(onChange);
      onChange(currentIdentity);
      return () => {
        authListeners.delete(onChange);
      };
    },

    subscribeUserProfile(uid, onUpdate, onError) {
      const entry: ProfileListenerEntry = { onUpdate, onError };
      let entries = profileListeners.get(uid);
      if (!entries) {
        entries = new Set();
        profileListeners.set(uid, entries);
      }
      entries.add(entry);
      if (profiles.has(uid)) {
        onUpdate(profiles.get(uid) ?? null);
      }
      return () => {
        const set = profileListeners.get(uid);
        if (!set) return;
        set.delete(entry);
        if (set.size === 0) {
          profileListeners.delete(uid);
        }
      };
    },

    subscribeEventMember(eventId, uid, onUpdate, onError) {
      const key = memberKey(eventId, uid);
      const entry: MemberListenerEntry = { onUpdate, onError };
      let entries = memberListeners.get(key);
      if (!entries) {
        entries = new Set();
        memberListeners.set(key, entries);
      }
      entries.add(entry);
      if (members.has(key)) {
        onUpdate(members.get(key) ?? null);
      }
      return () => {
        const set = memberListeners.get(key);
        if (!set) return;
        set.delete(entry);
        if (set.size === 0) {
          memberListeners.delete(key);
        }
      };
    },

    subscribeUserMemberships(uid, onUpdate, onError) {
      const entry = { onUpdate, onError };
      let entries = userMembershipsListeners.get(uid);
      if (!entries) {
        entries = new Set();
        userMembershipsListeners.set(uid, entries);
      }
      entries.add(entry);
      onUpdate(collectMembersForUid(uid));
      return () => {
        const set = userMembershipsListeners.get(uid);
        if (!set) return;
        set.delete(entry);
        if (set.size === 0) {
          userMembershipsListeners.delete(uid);
        }
      };
    },

    async updatePrivilegedViewMode(uid, mode) {
      calls.updatePrivilegedViewMode.push({ uid, mode });
      const err = consumeFailure('updatePrivilegedViewMode');
      if (err) throw err;

      const existing = profiles.get(uid);
      if (existing) {
        emitProfile(uid, {
          ...existing,
          privilegedViewMode: mode,
          updatedAt: Date.now(),
        });
      }
    },

    initiateDiscordLogin(redirectUriOverride) {
      calls.initiateDiscordLogin.push({ redirectUriOverride });
    },

    redirectRefreshDiscordProfile(redirectUriOverride) {
      calls.redirectRefreshDiscordProfile.push({ redirectUriOverride });
    },

    async exchangeDiscordCode(code, redirectUriOverride) {
      calls.exchangeDiscordCode.push({ code, redirectUriOverride });
      const err = consumeFailure('exchangeDiscordCode');
      if (err) throw err;

      const uid = `discord_oauth_${code}`;
      const existing = profiles.get(uid);
      const now = Date.now();
      const profile: UserProfile = existing ?? {
        uid,
        discordId: `oauth_${code}`,
        isLegacyAccount: false,
        hasLoggedIn: true,
        isSiteAdmin: false,
        discordUsername: `oauth_${code}`,
        discordDisplayName: `OAuth User ${code}`,
        discordGuildProfiles: {},
        username: `oauth_${code}`,
        displayName: `OAuth User ${code}`,
        avatarUrl: null,
        privilegedViewMode: 'competitor',
        createdForEventId: null,
        createdAt: now,
        updatedAt: now,
      };
      profiles.set(uid, profile);
      emitAuthState({
        uid: profile.uid,
        displayName: profile.displayName,
        photoURL: profile.avatarUrl ?? null,
      });
      emitProfile(uid, profile);
      return profile;
    },

    async devSignIn(payload) {
      calls.devSignIn.push(payload);
      const err = consumeFailure('devSignIn');
      if (err) throw err;

      const uid = payload.discordId.startsWith('discord_')
        ? payload.discordId
        : `discord_${payload.discordId}`;
      const discordId = uid.slice('discord_'.length);
      const existing = profiles.get(uid);
      const now = Date.now();

      const profile: UserProfile = {
        uid,
        discordId,
        isLegacyAccount: false,
        hasLoggedIn: true,
        isSiteAdmin: payload.isSiteAdmin ?? existing?.isSiteAdmin ?? false,
        discordUsername:
          payload.discordUsername !== undefined
            ? payload.discordUsername
            : (existing?.discordUsername ?? null),
        discordDisplayName:
          payload.discordDisplayName !== undefined
            ? payload.discordDisplayName
            : (existing?.discordDisplayName ?? null),
        discordGuildProfiles: payload.discordGuildProfiles ?? existing?.discordGuildProfiles ?? {},
        username:
          payload.discordUsername ??
          existing?.username ??
          `user_${discordId.slice(-4)}`,
        displayName:
          payload.discordDisplayName ??
          existing?.displayName ??
          `User #${discordId.slice(-4)}`,
        avatarUrl:
          payload.avatarUrl !== undefined ? payload.avatarUrl : (existing?.avatarUrl ?? null),
        privilegedViewMode:
          payload.privilegedViewMode ?? existing?.privilegedViewMode ?? 'competitor',
        createdForEventId: existing?.createdForEventId ?? payload.eventId ?? null,
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
      };

      profiles.set(uid, profile);
      emitAuthState({
        uid: profile.uid,
        displayName: profile.displayName,
        photoURL: profile.avatarUrl ?? null,
      });
      emitProfile(uid, profile);

      if (payload.eventId) {
        const key = memberKey(payload.eventId, uid);
        const existingMember = members.get(key) ?? null;
        if (!existingMember || payload.forceUpdateMember) {
          const nextMember: EventMember = {
            uid,
            discordId,
            eventId: payload.eventId,
            role: payload.eventRole ?? existingMember?.role ?? 'player',
            teamId:
              payload.teamId !== undefined ? payload.teamId : (existingMember?.teamId ?? null),
            isCaptain:
              payload.isCaptain !== undefined
                ? payload.isCaptain
                : (existingMember?.isCaptain ?? false),
            adminName:
              payload.adminName !== undefined
                ? payload.adminName
                : (existingMember?.adminName ?? null),
            forceAdminName:
              payload.forceAdminName !== undefined
                ? payload.forceAdminName
                : (existingMember?.forceAdminName ?? false),
            displayName: profile.displayName,
            avatarUrl: profile.avatarUrl ?? null,
            updatedAt: now,
          };
          emitEventMember(payload.eventId, uid, nextMember);
        }
      }

      return profile;
    },

    async signOut() {
      calls.signOut += 1;
      const err = consumeFailure('signOut');
      if (err) throw err;
      emitAuthState(null);
    },

    setNextFailure(method, error) {
      if (error) {
        nextFailures.set(method, error);
      } else {
        nextFailures.delete(method);
      }
    },

    emitAuthState,
    emitProfile,
    emitProfileError,
    emitEventMember,

    getListenerCounts() {
      let profileCount = 0;
      for (const set of profileListeners.values()) {
        profileCount += set.size;
      }
      let memberCount = 0;
      for (const set of memberListeners.values()) {
        memberCount += set.size;
      }
      for (const set of userMembershipsListeners.values()) {
        memberCount += set.size;
      }
      return {
        auth: authListeners.size,
        profile: profileCount,
        member: memberCount,
      };
    },

    getCalls() {
      return {
        initiateDiscordLogin: [...calls.initiateDiscordLogin],
        redirectRefreshDiscordProfile: [...calls.redirectRefreshDiscordProfile],
        exchangeDiscordCode: [...calls.exchangeDiscordCode],
        updatePrivilegedViewMode: [...calls.updatePrivilegedViewMode],
        devSignIn: [...calls.devSignIn],
        signOut: calls.signOut,
      };
    },
  };
}
