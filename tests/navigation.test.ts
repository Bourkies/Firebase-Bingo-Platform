import { describe, it, expect, vi } from 'vitest';
import {
  OAUTH_STATE_STORAGE_KEY,
  OAUTH_STATE_TTL_MS,
  consumeAndVerifyOAuthState,
  consumeStoredReturnHash,
  createOAuthStateNonce,
  formatDocumentTitle,
  formatRouteHash,
  normalizeEventSubroute,
  parseRouteHash,
  resolveFallbackEventId,
  resolveOAuthCallback,
  saveOAuthPendingState,
  type EventAppRoute,
  type OAuthStateStorage,
} from '../src/domain/navigation';
import {
  createNavigationController,
  type NavigationLocation,
} from '../src/stores/navigation';
import type { AppRoute } from '../src/types/ui';
import type { EventMember, EventMeta } from '../src/types';

function makeMemoryStorage(): OAuthStateStorage & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value);
    },
    removeItem: (key) => {
      data.delete(key);
    },
  };
}

function makeEventMeta(overrides: Partial<EventMeta> = {}): EventMeta {
  return {
    id: 'ev_1',
    title: 'Event 1',
    organizationName: 'Test Clan',
    description: null,
    coverImageUrl: null,
    previewImageUrl: null,
    status: 'active',
    setupModeEnabled: false,
    censorTilesBeforeEvent: false,
    enableOverviewPage: true,
    isHiddenFromHome: false,
    isLegacyImport: false,
    startTime: null,
    endTime: null,
    createdAt: 1000,
    updatedAt: 1000,
    ...overrides,
  };
}

function makeMember(overrides: Partial<EventMember> = {}): EventMember {
  return {
    uid: 'discord_1',
    discordId: '1',
    eventId: 'ev_1',
    role: 'player',
    teamId: null,
    isCaptain: false,
    adminName: null,
    forceAdminName: false,
    displayName: 'Player',
    avatarUrl: null,
    updatedAt: 1000,
    ...overrides,
  };
}

describe('navigation route parsing, formatting & titles', () => {
  it('normalizes event subroutes and maps legacy captain -> teams', () => {
    expect(normalizeEventSubroute('board')).toBe('board');
    expect(normalizeEventSubroute('CAPTAIN')).toBe('teams');
    expect(normalizeEventSubroute('setup')).toBe('setup');
    expect(normalizeEventSubroute('unknown')).toBeNull();
    expect(normalizeEventSubroute('')).toBeNull();
  });

  it('formats hashes cleanly for site and event routes', () => {
    expect(formatRouteHash('home')).toBe('');
    expect(formatRouteHash('site-admin')).toBe('#site-admin');
    expect(formatRouteHash('sandbox')).toBe('#sandbox');
    expect(formatRouteHash('board', 'summer_26')).toBe('#event/summer_26/board');
    expect(formatRouteHash('setup')).toBe('#setup');
  });

  it('parses site, event, bare_event, legacy, and invalid hashes', () => {
    expect(parseRouteHash('')).toEqual({ kind: 'site', route: 'home', canonical: true });
    expect(parseRouteHash('#home')).toEqual({ kind: 'site', route: 'home', canonical: false });
    expect(parseRouteHash('#site-admin')).toEqual({
      kind: 'site',
      route: 'site-admin',
      canonical: true,
    });
    expect(parseRouteHash('#sandbox', { isDev: true })).toEqual({
      kind: 'site',
      route: 'sandbox',
      canonical: true,
    });
    expect(parseRouteHash('#sandbox', { isDev: false })).toEqual({
      kind: 'site',
      route: 'home',
      canonical: false,
    });

    expect(parseRouteHash('#event/summer_26/board')).toEqual({
      kind: 'event',
      route: 'board',
      eventId: 'summer_26',
      canonical: true,
    });
    expect(parseRouteHash('#event/summer_26')).toEqual({
      kind: 'event',
      route: 'board',
      eventId: 'summer_26',
      canonical: false,
    });
    expect(parseRouteHash('#event/summer_26/captain')).toEqual({
      kind: 'event',
      route: 'teams',
      eventId: 'summer_26',
      canonical: false,
    });
    expect(parseRouteHash('#event/')).toEqual({
      kind: 'site',
      route: 'home',
      canonical: false,
    });

    expect(parseRouteHash('#board')).toEqual({ kind: 'bare_event', route: 'board' });
    expect(parseRouteHash('#captain')).toEqual({ kind: 'bare_event', route: 'teams' });
    expect(parseRouteHash('#/overview')).toEqual({ kind: 'bare_event', route: 'overview' });
    expect(parseRouteHash('#totally-invalid')).toEqual({
      kind: 'site',
      route: 'home',
      canonical: false,
    });
  });

  it('formats document title by route context', () => {
    expect(
      formatDocumentTitle({ route: 'home', siteTitle: 'My Clan', eventPageTitle: 'Ev Title' })
    ).toBe('My Clan');
    expect(
      formatDocumentTitle({ route: 'site-admin', siteTitle: 'My Clan', eventPageTitle: 'Ev Title' })
    ).toBe('Site Admin — My Clan');
    expect(
      formatDocumentTitle({ route: 'board', siteTitle: 'My Clan', eventPageTitle: 'Ev Title' })
    ).toBe('Ev Title');
    expect(
      formatDocumentTitle({ route: 'board', siteTitle: 'My Clan', eventPageTitle: '' })
    ).toBe('My Clan');
  });
});

describe('resolveFallbackEventId', () => {
  it('prefers pinned Featured Event when publicly active', () => {
    const events = [
      makeEventMeta({ id: 'older_featured', status: 'active', createdAt: 100 }),
      makeEventMeta({ id: 'newer_active', status: 'active', createdAt: 500 }),
    ];
    expect(
      resolveFallbackEventId({
        events,
        defaultSiteEventId: 'older_featured',
      })
    ).toBe('older_featured');
  });

  it('skips pinned draft/setup event for non-staff, keeps it for staff', () => {
    const events = [
      makeEventMeta({ id: 'draft_pinned', status: 'draft', setupModeEnabled: true, createdAt: 900 }),
      makeEventMeta({ id: 'public_active', status: 'active', createdAt: 200 }),
    ];

    expect(
      resolveFallbackEventId({
        events,
        defaultSiteEventId: 'draft_pinned',
        userMemberships: {},
      })
    ).toBe('public_active');

    expect(
      resolveFallbackEventId({
        events,
        defaultSiteEventId: 'draft_pinned',
        userMemberships: {
          draft_pinned: makeMember({ eventId: 'draft_pinned', role: 'event_mod' }),
        },
      })
    ).toBe('draft_pinned');
  });

  it('falls back to visible archived then default when no active events exist', () => {
    const archivedOnly = [
      makeEventMeta({ id: 'hidden_arch', status: 'archived', isHiddenFromHome: true, createdAt: 900 }),
      makeEventMeta({ id: 'vis_arch', status: 'archived', isHiddenFromHome: false, createdAt: 200 }),
    ];
    expect(resolveFallbackEventId({ events: archivedOnly })).toBe('vis_arch');
    expect(resolveFallbackEventId({ events: [] })).toBe('default');
    expect(
      resolveFallbackEventId({ events: [], defaultSiteEventId: 'pinned_empty' })
    ).toBe('pinned_empty');
  });
});

describe('oauthState & resolveOAuthCallback', () => {
  it('generates non-empty unique nonces', () => {
    const a = createOAuthStateNonce();
    const b = createOAuthStateNonce();
    expect(a.length).toBeGreaterThanOrEqual(16);
    expect(b.length).toBeGreaterThanOrEqual(16);
    expect(a).not.toBe(b);
  });

  it('verifies a matching nonce and preserves normalized returnHash (one-time use)', () => {
    const storage = makeMemoryStorage();
    saveOAuthPendingState(storage, {
      nonce: 'nonce_123',
      returnHash: '#event/summer_2026/board',
      now: 1000,
    });

    const first = consumeAndVerifyOAuthState(storage, 'nonce_123', 2000);
    expect(first).toEqual({
      valid: true,
      returnHash: '#event/summer_2026/board',
    });
    expect(storage.data.has(OAUTH_STATE_STORAGE_KEY)).toBe(false);

    const replay = consumeAndVerifyOAuthState(storage, 'nonce_123', 2500);
    expect(replay.valid).toBe(false);
    expect(replay.returnHash).toBeNull();
  });

  it('rejects mismatched or missing state and clears stored entry', () => {
    const storage = makeMemoryStorage();
    saveOAuthPendingState(storage, {
      nonce: 'expected_nonce',
      returnHash: '#site-admin',
      now: 1000,
    });

    const mismatch = consumeAndVerifyOAuthState(storage, 'wrong_nonce', 1500);
    expect(mismatch.valid).toBe(false);
    expect(mismatch.returnHash).toBeNull();
    expect(storage.data.has(OAUTH_STATE_STORAGE_KEY)).toBe(false);

    const missing = consumeAndVerifyOAuthState(storage, null, 1600);
    expect(missing.valid).toBe(false);
  });

  it('rejects expired state beyond TTL', () => {
    const storage = makeMemoryStorage();
    saveOAuthPendingState(storage, {
      nonce: 'nonce_old',
      returnHash: '#event/ev1/overview',
      now: 1000,
    });

    const expired = consumeAndVerifyOAuthState(
      storage,
      'nonce_old',
      1000 + OAUTH_STATE_TTL_MS + 1
    );
    expect(expired.valid).toBe(false);
    expect(expired.returnHash).toBeNull();
    expect(storage.data.has(OAUTH_STATE_STORAGE_KEY)).toBe(false);
  });

  it('rejects corrupt stored JSON safely', () => {
    const storage = makeMemoryStorage();
    storage.setItem(OAUTH_STATE_STORAGE_KEY, '{not-json');

    const res = consumeAndVerifyOAuthState(storage, 'anything', 1000);
    expect(res.valid).toBe(false);
    expect(storage.data.has(OAUTH_STATE_STORAGE_KEY)).toBe(false);
  });

  it('consumes and returns stored returnHash on OAuth error/cancel', () => {
    const storage = makeMemoryStorage();
    saveOAuthPendingState(storage, {
      nonce: 'nonce_cancel',
      returnHash: 'event/ev2/board',
      now: 1000,
    });

    expect(consumeStoredReturnHash(storage)).toBe('#event/ev2/board');
    expect(storage.data.has(OAUTH_STATE_STORAGE_KEY)).toBe(false);
    expect(consumeStoredReturnHash(storage)).toBeNull();
  });

  it('resolves OAuth callback for none, error, invalid_state, bare returnHash, and valid code', () => {
    const storage = makeMemoryStorage();
    expect(
      resolveOAuthCallback({
        search: '',
        currentHash: '#event/a/board',
        origin: 'https://example.com',
        pathname: '/',
        storage,
      })
    ).toEqual({ kind: 'none' });

    saveOAuthPendingState(storage, {
      nonce: 'n_err',
      returnHash: '#event/ev_9/overview',
      now: 1000,
    });
    const errRes = resolveOAuthCallback({
      search: '?error=access_denied&error_description=User+cancelled',
      currentHash: '',
      origin: 'https://example.com',
      pathname: '/',
      storage,
      now: 1500,
    });
    expect(errRes).toEqual({
      kind: 'error',
      title: 'Discord Login Cancelled',
      message: 'User cancelled',
      cleanUrl: 'https://example.com/#event/ev_9/overview',
      targetHash: '#event/ev_9/overview',
      parsedLocation: { kind: 'event', route: 'overview', eventId: 'ev_9', canonical: true },
    });

    // Bare returnHash preserved for deferred resolution
    saveOAuthPendingState(storage, {
      nonce: 'n_bare',
      returnHash: '#captain',
      now: 1000,
    });
    const bareRes = resolveOAuthCallback({
      search: '?code=abc&state=n_bare',
      currentHash: '',
      origin: 'https://example.com',
      pathname: '/',
      storage,
      now: 2000,
    });
    expect(bareRes).toEqual({
      kind: 'code',
      code: 'abc',
      cleanUrl: 'https://example.com/#teams',
      targetHash: '#teams',
      parsedLocation: { kind: 'bare_event', route: 'teams' },
    });

    // Invalid state drops stored returnHash and redirects to canonical home
    saveOAuthPendingState(storage, {
      nonce: 'n_bad',
      returnHash: '#javascript:alert(1)',
      now: 1000,
    });
    const invalidRes = resolveOAuthCallback({
      search: '?code=abc&state=wrong',
      currentHash: '',
      origin: 'https://example.com',
      pathname: '/',
      storage,
      now: 2000,
    });
    expect(invalidRes.kind).toBe('invalid_state');
    if (invalidRes.kind === 'invalid_state') {
      expect(invalidRes.cleanUrl).toBe('https://example.com/');
      expect(invalidRes.parsedLocation).toEqual({
        kind: 'site',
        route: 'home',
        canonical: true,
      });
    }

    // Valid state with hostile/invalid returnHash sanitizes to home (non-canonical)
    saveOAuthPendingState(storage, {
      nonce: 'n_hostile',
      returnHash: '#javascript:alert(1)',
      now: 1000,
    });
    const hostileRes = resolveOAuthCallback({
      search: '?code=abc&state=n_hostile',
      currentHash: '',
      origin: 'https://example.com',
      pathname: '/',
      storage,
      now: 2000,
    });
    expect(hostileRes.kind).toBe('code');
    if (hostileRes.kind === 'code') {
      expect(hostileRes.cleanUrl).toBe('https://example.com/');
      expect(hostileRes.targetHash).toBe('');
      expect(hostileRes.parsedLocation).toEqual({
        kind: 'site',
        route: 'home',
        canonical: false,
      });
    }
  });
});

describe('createNavigationController', () => {
  function setupController(initialHash = '', options?: { isDev?: boolean }) {
    let route: AppRoute = 'home';
    let pendingBareRoute: EventAppRoute | null = null;
    let eventId = 'default';
    let events: EventMeta[] = [];
    let defaultSiteEventId = 'default';
    let isRegistrySettled = false;
    let isEventsSettled = false;
    let userMemberships: Record<string, EventMember | undefined> = {};
    const loc: NavigationLocation = {
      origin: 'https://example.com',
      pathname: '/',
      search: '',
      hash: initialHash,
    };

    const pushCalls: string[] = [];
    const replaceCalls: string[] = [];
    const switchEvent = vi.fn((nextId: string) => {
      eventId = nextId;
    });

    const controller = createNavigationController({
      getPendingBareRoute: () => pendingBareRoute,
      setCurrentRoute: (next) => {
        route = next;
      },
      setPendingBareRoute: (next) => {
        pendingBareRoute = next;
      },
      getEventState: () => ({
        eventId,
        events,
        defaultSiteEventId,
        isRegistrySettled,
        isEventsSettled,
      }),
      switchEvent,
      getUserMemberships: () => userMemberships,
      getLocation: () => loc,
      pushUrl: (url) => {
        pushCalls.push(url);
        const hashIdx = url.indexOf('#');
        loc.hash = hashIdx >= 0 ? url.slice(hashIdx) : '';
      },
      replaceUrl: (url) => {
        replaceCalls.push(url);
        const hashIdx = url.indexOf('#');
        loc.hash = hashIdx >= 0 ? url.slice(hashIdx) : '';
      },
      isDev: options?.isDev ?? false,
    });

    return {
      controller,
      pushCalls,
      replaceCalls,
      switchEvent,
      getState: () => ({
        route,
        pendingBareRoute,
        eventId,
        hash: loc.hash,
      }),
      setRegistryState: (patch: {
        events?: EventMeta[];
        defaultSiteEventId?: string;
        isRegistrySettled?: boolean;
        isEventsSettled?: boolean;
        userMemberships?: Record<string, EventMember | undefined>;
      }) => {
        if (patch.events !== undefined) events = patch.events;
        if (patch.defaultSiteEventId !== undefined) defaultSiteEventId = patch.defaultSiteEventId;
        if (patch.isRegistrySettled !== undefined) isRegistrySettled = patch.isRegistrySettled;
        if (patch.isEventsSettled !== undefined) isEventsSettled = patch.isEventsSettled;
        if (patch.userMemberships !== undefined) userMemberships = patch.userMemberships;
      },
      setHash: (hash: string) => {
        loc.hash = hash;
      },
    };
  }

  it('uses pushState for explicit navigation and skips duplicate history writes', () => {
    const h = setupController();

    h.controller.navigate('board', { eventId: 'summer_26' });
    expect(h.getState()).toEqual({
      route: 'board',
      pendingBareRoute: null,
      eventId: 'summer_26',
      hash: '#event/summer_26/board',
    });
    expect(h.pushCalls).toEqual(['/#event/summer_26/board']);
    expect(h.switchEvent).toHaveBeenCalledWith('summer_26');

    // Navigating to same route + event does not push a duplicate entry
    h.controller.navigate('board', { eventId: 'summer_26' });
    expect(h.pushCalls).toEqual(['/#event/summer_26/board']);

    // Omitting eventId preserves active eventId
    h.controller.navigate('setup');
    expect(h.getState().hash).toBe('#event/summer_26/setup');
    expect(h.pushCalls).toEqual(['/#event/summer_26/board', '/#event/summer_26/setup']);

    // Returning home pushes clean root URL
    h.controller.navigate('home');
    expect(h.getState().route).toBe('home');
    expect(h.getState().hash).toBe('');
    expect(h.pushCalls).toEqual([
      '/#event/summer_26/board',
      '/#event/summer_26/setup',
      '/',
    ]);
  });

  it('defers bare event routes until registry + events settle, then canonicalizes via replaceState', () => {
    const h = setupController('#board');

    h.controller.syncLocationToStores();
    expect(h.getState()).toEqual({
      route: 'board',
      pendingBareRoute: 'board',
      eventId: 'default',
      hash: '#board',
    });
    expect(h.switchEvent).not.toHaveBeenCalled();
    expect(h.pushCalls).toEqual([]);
    expect(h.replaceCalls).toEqual([]);

    // Registry settles first — still waiting on events list
    h.setRegistryState({
      defaultSiteEventId: 'featured_26',
      isRegistrySettled: true,
    });
    expect(h.controller.resolvePendingBareRoute()).toBe(false);
    expect(h.getState().pendingBareRoute).toBe('board');

    // Events settle — now resolves cleanly via replaceState
    h.setRegistryState({
      events: [makeEventMeta({ id: 'featured_26', status: 'active' })],
      isEventsSettled: true,
    });
    expect(h.controller.resolvePendingBareRoute()).toBe(true);
    expect(h.getState()).toEqual({
      route: 'board',
      pendingBareRoute: null,
      eventId: 'featured_26',
      hash: '#event/featured_26/board',
    });
    expect(h.pushCalls).toEqual([]);
    expect(h.replaceCalls).toEqual(['/#event/featured_26/board']);
  });

  it('keeps explicit unknown event URLs intact without redirecting to fallback', () => {
    const h = setupController('#event/unknown_ev/board');
    h.setRegistryState({
      defaultSiteEventId: 'featured_26',
      events: [makeEventMeta({ id: 'featured_26', status: 'active' })],
      isRegistrySettled: true,
      isEventsSettled: true,
    });

    h.controller.syncLocationToStores();
    expect(h.getState()).toEqual({
      route: 'board',
      pendingBareRoute: null,
      eventId: 'unknown_ev',
      hash: '#event/unknown_ev/board',
    });
    expect(h.replaceCalls).toEqual([]);
  });

  it('canonicalizes legacy #captain hash and invalid hashes using replaceState', () => {
    const h = setupController('#event/ev_1/captain');
    h.controller.syncLocationToStores();
    expect(h.getState().route).toBe('teams');
    expect(h.replaceCalls).toEqual(['/#event/ev_1/teams']);

    h.setHash('#sandbox');
    h.controller.syncLocationToStores();
    expect(h.getState().route).toBe('home');
    expect(h.replaceCalls).toEqual(['/#event/ev_1/teams', '/']);
  });
});
