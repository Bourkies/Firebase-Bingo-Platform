import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { createAuthStore } from '../src/stores/authStore';
import {
  createInMemoryAuthGateway,
  type InMemoryAuthGateway,
} from '../src/domain/authSession';
import {
  DEV_PERSONAS,
  buildDevPersonaSignInPayload,
  findDevPersonaByUid,
} from '../src/dev/personas';
import {
  isSiteAdmin,
  isEventAdmin,
  isEventMod,
  isEventCaptain,
  type UserProfile,
  type EventMember,
} from '../src/types/user';

const makeProfile = (overrides: Partial<UserProfile> = {}): UserProfile => ({
  uid: 'discord_12345',
  discordId: '12345',
  isLegacyAccount: false,
  hasLoggedIn: true,
  isSiteAdmin: false,
  discordUsername: 'tester',
  discordDisplayName: 'Tester',
  discordGuildProfiles: {},
  username: 'tester',
  displayName: 'Tester',
  avatarUrl: null,
  privilegedViewMode: 'competitor',
  createdForEventId: null,
  createdAt: 1700000000000,
  updatedAt: 1700000000000,
  ...overrides,
});

const makeMember = (overrides: Partial<EventMember> = {}): EventMember => ({
  uid: 'discord_12345',
  discordId: '12345',
  eventId: 'ev_test',
  role: 'player',
  teamId: 'team_zamorak',
  isCaptain: false,
  adminName: null,
  forceAdminName: false,
  displayName: 'Tester',
  avatarUrl: null,
  updatedAt: 1700000000000,
  ...overrides,
});

describe('AuthStore via AuthSessionGateway Seam', () => {
  let gateway: InMemoryAuthGateway;
  let store: ReturnType<typeof createAuthStore>;
  let unsubInit: () => void;

  beforeEach(() => {
    gateway = createInMemoryAuthGateway({ supportsEmulatorDevAuth: true });
    store = createAuthStore(gateway);
    unsubInit = store.getState().initialize();
  });

  afterEach(() => {
    unsubInit();
  });

  it('initializes in spectator state when auth emits null', () => {
    const state = store.getState();
    expect(state.isInitialized).toBe(true);
    expect(state.isLoading).toBe(false);
    expect(state.userProfile).toBeNull();
    expect(state.eventMember).toBeNull();
    expect(isSiteAdmin(state.userProfile)).toBe(false);
    expect(isEventMod(state.userProfile, state.eventMember)).toBe(false);
    expect(isEventCaptain(state.userProfile, state.eventMember)).toBe(false);
  });

  it('subscribes to auth -> profile -> member snapshots and uses fallback profile when doc missing', () => {
    const unsubMember = store.getState().subscribeEventMembership('ev_test', 'discord_999');

    gateway.emitAuthState({ uid: 'discord_999', displayName: 'Newcomer', photoURL: null });
    gateway.emitProfile('discord_999', null);

    let state = store.getState();
    expect(state.userProfile?.uid).toBe('discord_999');
    expect(state.userProfile?.discordId).toBe('999');
    expect(state.userProfile?.displayName).toBe('Newcomer');
    expect(state.isInitialized).toBe(true);
    expect(state.isLoading).toBe(false);

    const realProfile = makeProfile({
      uid: 'discord_999',
      discordId: '999',
      displayName: 'LoadedName',
      privilegedViewMode: 'god_view',
    });
    gateway.emitProfile('discord_999', realProfile);
    gateway.emitEventMember('ev_test', 'discord_999', makeMember({ uid: 'discord_999', discordId: '999' }));

    state = store.getState();
    expect(state.userProfile?.displayName).toBe('LoadedName');
    expect(state.privilegedViewMode).toBe('god_view');
    expect(state.eventMember?.teamId).toBe('team_zamorak');
    expect(state.userMemberships['ev_test']?.teamId).toBe('team_zamorak');

    unsubMember();
    // Only the single userMemberships listener remains active until logout/teardown
    expect(gateway.getListenerCounts().member).toBe(1);
    unsubInit();
    expect(gateway.getListenerCounts().member).toBe(0);
  });

  it('ignores stale profile and member snapshots after logout or rapid account switch', async () => {
    gateway.emitAuthState({ uid: 'discord_a', displayName: 'Alpha', photoURL: null });
    const unsubMember = store.getState().subscribeEventMembership('ev_test', 'discord_a');

    // Switch to user B before user A emits a late snapshot
    gateway.emitAuthState({ uid: 'discord_b', displayName: 'Beta', photoURL: null });
    gateway.emitProfile('discord_a', makeProfile({ uid: 'discord_a', displayName: 'AlphaStale' }));
    expect(store.getState().userProfile).toBeNull();

    gateway.emitProfile('discord_b', makeProfile({ uid: 'discord_b', displayName: 'BetaLive' }));
    expect(store.getState().userProfile?.uid).toBe('discord_b');

    // Logout discards any remaining listeners and ignores stale member updates
    await store.getState().logout();
    gateway.emitEventMember('ev_test', 'discord_a', makeMember({ uid: 'discord_a' }));
    expect(store.getState().userProfile).toBeNull();
    expect(store.getState().eventMember).toBeNull();
    expect(gateway.getListenerCounts().profile).toBe(0);
    expect(gateway.getListenerCounts().member).toBe(0);

    unsubMember();
  });

  it('cleans up all auth, profile, and single userMemberships listeners on initialize teardown', () => {
    gateway.emitAuthState({ uid: 'discord_12345', displayName: 'Tester', photoURL: null });
    store.getState().subscribeEventMembership('ev_test', 'discord_12345');

    // Only 1 userMemberships collection-group listener (no redundant per-event member listener)
    expect(gateway.getListenerCounts()).toEqual({ auth: 1, profile: 1, member: 1 });
    expect(store.getState().isMembershipsSettled).toBe(true);
    unsubInit();
    expect(gateway.getListenerCounts()).toEqual({ auth: 0, profile: 0, member: 0 });
  });

  it('derives eventMember synchronously when switching events and updates when userMemberships emits', () => {
    gateway.emitAuthState({ uid: 'discord_12345', displayName: 'Tester', photoURL: null });
    gateway.emitEventMember('ev_one', 'discord_12345', makeMember({ eventId: 'ev_one', teamId: 'team_a', role: 'player' }));
    gateway.emitEventMember('ev_two', 'discord_12345', makeMember({ eventId: 'ev_two', teamId: 'team_b', role: 'event_admin' }));

    const unsubOne = store.getState().subscribeEventMembership('ev_one', 'discord_12345');
    expect(store.getState().eventMember?.teamId).toBe('team_a');
    expect(store.getState().eventMember?.role).toBe('player');
    unsubOne();

    const unsubTwo = store.getState().subscribeEventMembership('ev_two', 'discord_12345');
    expect(store.getState().eventMember?.teamId).toBe('team_b');
    expect(store.getState().eventMember?.role).toBe('event_admin');
    expect(gateway.getListenerCounts().member).toBe(1);
    unsubTwo();
  });

  it('signs in preset dev personas through signInAsDevUser and enforces decoupled RBAC helpers', async () => {
    await store
      .getState()
      .signInAsDevUser(buildDevPersonaSignInPayload('site_admin', 'ev_test'), 'site_admin');
    store.getState().subscribeEventMembership('ev_test', DEV_PERSONAS.site_admin.profile!.uid);

    let state = store.getState();
    expect(state.userProfile?.displayName).toBe('Zezima');
    expect(state.privilegedViewMode).toBe('competitor');
    expect(state.isMockAuth).toBe(true);
    expect(state.mockPersonaKey).toBe('site_admin');
    expect(findDevPersonaByUid(state.userProfile?.uid)?.key).toBe('site_admin');
    expect(isSiteAdmin(state.userProfile)).toBe(true);
    // Pure Site Admin is NOT automatically Event Admin / Captain
    expect(isEventAdmin(state.userProfile, state.eventMember)).toBe(false);
    expect(isEventCaptain(state.userProfile, state.eventMember, 'team_saradomin')).toBe(false);

    await store
      .getState()
      .signInAsDevUser(buildDevPersonaSignInPayload('event_admin', 'ev_test'), 'event_admin');
    store.getState().subscribeEventMembership('ev_test', DEV_PERSONAS.event_admin.profile!.uid);
    state = store.getState();
    expect(isSiteAdmin(state.userProfile)).toBe(false);
    expect(isEventAdmin(state.userProfile, state.eventMember)).toBe(true);
    expect(state.privilegedViewMode).toBe('god_view');

    await store
      .getState()
      .signInAsDevUser(buildDevPersonaSignInPayload('event_mod', 'ev_test'), 'event_mod');
    store.getState().subscribeEventMembership('ev_test', DEV_PERSONAS.event_mod.profile!.uid);
    state = store.getState();
    expect(isEventAdmin(state.userProfile, state.eventMember)).toBe(false);
    expect(isEventMod(state.userProfile, state.eventMember)).toBe(true);

    await store
      .getState()
      .signInAsDevUser(buildDevPersonaSignInPayload('captain_zamorak', 'ev_test'), 'captain_zamorak');
    store.getState().subscribeEventMembership('ev_test', DEV_PERSONAS.captain_zamorak.profile!.uid);
    state = store.getState();
    expect(isEventCaptain(state.userProfile, state.eventMember, 'team_zamorak')).toBe(true);
    expect(isEventCaptain(state.userProfile, state.eventMember, 'team_saradomin')).toBe(false);

    await store
      .getState()
      .signInAsDevUser(buildDevPersonaSignInPayload('player_zamorak', 'ev_test'), 'player_zamorak');
    store.getState().subscribeEventMembership('ev_test', DEV_PERSONAS.player_zamorak.profile!.uid);
    state = store.getState();
    expect(isEventMod(state.userProfile, state.eventMember)).toBe(false);
    expect(isEventCaptain(state.userProfile, state.eventMember, 'team_zamorak')).toBe(false);

    await store.getState().logout();
    expect(store.getState().userProfile).toBeNull();
  });

  it('handles OAuth code exchange success and error state with clearError', async () => {
    const profile = await store.getState().handleOAuthCode('code_ok', 'https://example.com/cb');
    expect(profile.uid).toBe('discord_oauth_code_ok');
    expect(store.getState().userProfile?.uid).toBe('discord_oauth_code_ok');
    expect(store.getState().isMockAuth).toBe(false);
    expect(store.getState().error).toBeNull();

    gateway.setNextFailure('exchangeDiscordCode', new Error('Invalid OAuth code'));
    await expect(store.getState().handleOAuthCode('bad_code')).rejects.toThrow('Invalid OAuth code');
    expect(store.getState().error).toBe('Invalid OAuth code');
    expect(store.getState().isLoading).toBe(false);

    store.getState().clearError();
    expect(store.getState().error).toBeNull();
  });

  it('toggles privilegedViewMode optimistically and rolls back cleanly on persistence failure', async () => {
    await store
      .getState()
      .signInAsDevUser(buildDevPersonaSignInPayload('event_admin', 'ev_test'), 'event_admin');
    expect(store.getState().privilegedViewMode).toBe('god_view');

    const ok = await store.getState().togglePrivilegedViewMode();
    expect(ok).toBe(true);
    expect(store.getState().privilegedViewMode).toBe('competitor');
    expect(store.getState().userProfile?.privilegedViewMode).toBe('competitor');

    gateway.setNextFailure('updatePrivilegedViewMode', new Error('Firestore permission denied'));
    const failed = await store.getState().togglePrivilegedViewMode();
    expect(failed).toBe(false);
    expect(store.getState().privilegedViewMode).toBe('competitor');
    expect(store.getState().userProfile?.privilegedViewMode).toBe('competitor');
    expect(store.getState().error).toBe('Firestore permission denied');
  });

  it('refreshes Discord profile via emulator or OAuth redirect and records emulator failures', async () => {
    await store
      .getState()
      .signInAsDevUser(buildDevPersonaSignInPayload('player_zamorak', 'ev_test'), 'player_zamorak');

    await expect(store.getState().refreshDiscordProfile('ev_test')).resolves.toBeUndefined();
    expect(gateway.getCalls().devSignIn).toHaveLength(2);
    expect(gateway.getCalls().redirectRefreshDiscordProfile).toHaveLength(0);

    gateway.setNextFailure('devSignIn', new Error('Emulator offline'));
    await expect(store.getState().refreshDiscordProfile('ev_test')).rejects.toThrow(
      'Emulator offline'
    );
    expect(store.getState().error).toBe('Emulator offline');

    // Non-emulator gateway redirects silently via OAuth
    const prodGateway = createInMemoryAuthGateway({ supportsEmulatorDevAuth: false });
    const prodStore = createAuthStore(prodGateway);
    const prodUnsub = prodStore.getState().initialize();
    prodGateway.emitAuthState({ uid: 'discord_p1', displayName: 'ProdUser', photoURL: null });
    prodGateway.emitProfile('discord_p1', makeProfile({ uid: 'discord_p1', discordId: 'p1' }));

    await prodStore.getState().refreshDiscordProfile('ev_prod');
    expect(prodGateway.getCalls().redirectRefreshDiscordProfile).toHaveLength(1);
    prodUnsub();
  });

  it('isolates listener state across independent store instances', () => {
    const otherGateway = createInMemoryAuthGateway();
    const otherStore = createAuthStore(otherGateway);
    const otherUnsub = otherStore.getState().initialize();

    gateway.emitAuthState({ uid: 'discord_one', displayName: 'One', photoURL: null });
    otherGateway.emitAuthState({ uid: 'discord_two', displayName: 'Two', photoURL: null });

    // Each store holds 1 userMemberships listener for its signed-in user
    expect(gateway.getListenerCounts()).toEqual({ auth: 1, profile: 1, member: 1 });
    expect(otherGateway.getListenerCounts()).toEqual({ auth: 1, profile: 1, member: 1 });

    otherUnsub();
    expect(gateway.getListenerCounts()).toEqual({ auth: 1, profile: 1, member: 1 });
    expect(otherGateway.getListenerCounts()).toEqual({ auth: 0, profile: 0, member: 0 });
  });
});
