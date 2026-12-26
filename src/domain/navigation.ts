import type { AppRoute } from '../types/ui';
import type { EventMember, EventMeta } from '../types';
import { canViewEventOnHome, isMemberEventStaff } from './eventLifecycle';

// ============================================================================
// Route Types & Parsing / Formatting
// ============================================================================

export type EventAppRoute =
  | 'board'
  | 'overview'
  | 'admin'
  | 'teams'
  | 'users'
  | 'setup';

export type SiteAppRoute = 'home' | 'site-admin' | 'sandbox';

export type ParsedLocation =
  | { kind: 'site'; route: SiteAppRoute; canonical: boolean }
  | { kind: 'event'; route: EventAppRoute; eventId: string; canonical: boolean }
  | { kind: 'bare_event'; route: EventAppRoute };

const EVENT_APP_ROUTES: ReadonlySet<EventAppRoute> = new Set<EventAppRoute>([
  'board',
  'overview',
  'admin',
  'teams',
  'users',
  'setup',
]);

export function normalizeEventSubroute(raw?: string | null): EventAppRoute | null {
  if (!raw || typeof raw !== 'string') return null;
  const cleaned = raw.trim().toLowerCase();
  if (!cleaned) return null;
  const mapped = cleaned === 'captain' ? 'teams' : cleaned;
  return EVENT_APP_ROUTES.has(mapped as EventAppRoute)
    ? (mapped as EventAppRoute)
    : null;
}

export function formatRouteHash(route: AppRoute, eventId?: string | null): string {
  if (route === 'home') return '';
  if (route === 'site-admin') return '#site-admin';
  if (route === 'sandbox') return '#sandbox';
  const cleanEventId = eventId?.trim();
  return cleanEventId ? `#event/${cleanEventId}/${route}` : `#${route}`;
}

export function parseRouteHash(
  rawHash: string,
  options?: { isDev?: boolean }
): ParsedLocation {
  const trimmed = (rawHash ?? '').trim();
  const stripped = trimmed.replace(/^#\/?/, '');

  if (!stripped || stripped === 'home') {
    return {
      kind: 'site',
      route: 'home',
      canonical: trimmed === '',
    };
  }

  if (stripped === 'site-admin') {
    return {
      kind: 'site',
      route: 'site-admin',
      canonical: trimmed === '#site-admin',
    };
  }

  if (stripped === 'sandbox') {
    if (options?.isDev) {
      return {
        kind: 'site',
        route: 'sandbox',
        canonical: trimmed === '#sandbox',
      };
    }
    return {
      kind: 'site',
      route: 'home',
      canonical: false,
    };
  }

  if (stripped.startsWith('event/')) {
    const parts = stripped.split('/');
    let decodedEventId = '';
    try {
      decodedEventId = decodeURIComponent(parts[1] ?? '').trim();
    } catch {
      decodedEventId = (parts[1] ?? '').trim();
    }
    if (!decodedEventId) {
      return { kind: 'site', route: 'home', canonical: false };
    }
    const route = normalizeEventSubroute(parts[2]) ?? 'board';
    return {
      kind: 'event',
      route,
      eventId: decodedEventId,
      canonical: trimmed === formatRouteHash(route, decodedEventId),
    };
  }

  const bareRoute = normalizeEventSubroute(stripped);
  if (bareRoute) {
    return {
      kind: 'bare_event',
      route: bareRoute,
    };
  }

  return { kind: 'site', route: 'home', canonical: false };
}

export function formatDocumentTitle(params: {
  route: AppRoute;
  eventPageTitle?: string | null;
  siteTitle?: string | null;
}): string {
  const site = params.siteTitle?.trim() || 'OSRS Clan Bingo';
  if (EVENT_APP_ROUTES.has(params.route as EventAppRoute)) {
    return params.eventPageTitle?.trim() || site;
  }
  if (params.route === 'site-admin') {
    return `Site Admin — ${site}`;
  }
  return site;
}

export function resolveFallbackEventId(params: {
  events: EventMeta[];
  defaultSiteEventId?: string | null;
  userMemberships?: Record<string, EventMember | undefined>;
}): string {
  const { events, defaultSiteEventId, userMemberships } = params;

  if (defaultSiteEventId && defaultSiteEventId !== 'default') {
    if (events.length === 0) {
      return defaultSiteEventId;
    }
    const pinned = events.find((e) => e.id === defaultSiteEventId);
    if (pinned) {
      const isPubliclyActive = pinned.status === 'active' && !pinned.setupModeEnabled;
      const isStaff = isMemberEventStaff(userMemberships?.[pinned.id]);
      if (isPubliclyActive || isStaff) {
        return pinned.id;
      }
    }
  }

  const sorted = [...events].sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));

  const publicActive = sorted.find(
    (ev) => ev.status === 'active' && !ev.setupModeEnabled
  );
  if (publicActive) return publicActive.id;

  const anyActive = sorted.find((ev) => ev.status === 'active');
  if (anyActive) return anyActive.id;

  const visibleArchived = sorted.find(
    (ev) => ev.status === 'archived' && !ev.isHiddenFromHome
  );
  if (visibleArchived) return visibleArchived.id;

  const homeVisible = sorted.find((ev) =>
    canViewEventOnHome(ev, userMemberships?.[ev.id])
  );
  if (homeVisible) return homeVisible.id;

  return sorted[0]?.id ?? 'default';
}

// ============================================================================
// Discord OAuth State & Callback Resolution
// ============================================================================

export const OAUTH_STATE_STORAGE_KEY = 'bingo_discord_oauth_state';
export const OAUTH_STATE_TTL_MS = 15 * 60 * 1000;

export interface OAuthStateStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

interface StoredOAuthState {
  nonce: string;
  returnHash: string | null;
  createdAt: number;
}

export interface VerifyOAuthStateResult {
  valid: boolean;
  returnHash: string | null;
  error?: string;
}

export type OAuthCallbackResolution =
  | { kind: 'none' }
  | {
      kind: 'error';
      title: string;
      message: string;
      cleanUrl: string;
      targetHash: string;
      parsedLocation: ParsedLocation;
    }
  | {
      kind: 'invalid_state';
      error: string;
      cleanUrl: string;
      targetHash: string;
      parsedLocation: ParsedLocation;
    }
  | {
      kind: 'code';
      code: string;
      cleanUrl: string;
      targetHash: string;
      parsedLocation: ParsedLocation;
    };

export function createOAuthStateNonce(): string {
  const cryptoObj = globalThis.crypto;
  if (cryptoObj?.randomUUID) {
    return cryptoObj.randomUUID();
  }
  if (cryptoObj?.getRandomValues) {
    const bytes = new Uint8Array(16);
    cryptoObj.getRandomValues(bytes);
    return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  }
  return `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
}

function normalizeReturnHash(raw?: string | null): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed === '#') return null;
  return trimmed.startsWith('#') ? trimmed : `#${trimmed}`;
}

export function saveOAuthPendingState(
  storage: OAuthStateStorage,
  params: { nonce: string; returnHash?: string | null; now?: number }
): void {
  const payload: StoredOAuthState = {
    nonce: params.nonce,
    returnHash: normalizeReturnHash(params.returnHash),
    createdAt: params.now ?? Date.now(),
  };
  storage.setItem(OAUTH_STATE_STORAGE_KEY, JSON.stringify(payload));
}

export function consumeStoredReturnHash(storage: OAuthStateStorage): string | null {
  const raw = storage.getItem(OAUTH_STATE_STORAGE_KEY);
  storage.removeItem(OAUTH_STATE_STORAGE_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<StoredOAuthState>;
    return normalizeReturnHash(parsed.returnHash ?? null);
  } catch {
    return null;
  }
}

export function consumeAndVerifyOAuthState(
  storage: OAuthStateStorage,
  returnedState: string | null | undefined,
  now: number = Date.now()
): VerifyOAuthStateResult {
  const raw = storage.getItem(OAUTH_STATE_STORAGE_KEY);
  if (raw !== null) {
    storage.removeItem(OAUTH_STATE_STORAGE_KEY);
  }

  if (!raw) {
    return {
      valid: false,
      returnHash: null,
      error: 'Missing or expired OAuth state. Please try logging in again.',
    };
  }

  let parsed: Partial<StoredOAuthState>;
  try {
    parsed = JSON.parse(raw) as Partial<StoredOAuthState>;
  } catch {
    return {
      valid: false,
      returnHash: null,
      error: 'Corrupted OAuth state. Please try logging in again.',
    };
  }

  const returnHash = normalizeReturnHash(parsed.returnHash ?? null);

  if (
    typeof parsed.nonce !== 'string' ||
    !parsed.nonce ||
    typeof parsed.createdAt !== 'number'
  ) {
    return {
      valid: false,
      returnHash: null,
      error: 'Invalid OAuth state payload. Please try logging in again.',
    };
  }

  if (now - parsed.createdAt > OAUTH_STATE_TTL_MS || now < parsed.createdAt) {
    return {
      valid: false,
      returnHash: null,
      error: 'OAuth login session expired. Please try logging in again.',
    };
  }

  if (!returnedState || returnedState !== parsed.nonce) {
    return {
      valid: false,
      returnHash: null,
      error: 'OAuth state mismatch. Please try logging in again.',
    };
  }

  return {
    valid: true,
    returnHash,
  };
}

function buildSanitizedCallbackTarget(params: {
  rawTargetHash: string;
  origin: string;
  pathname: string;
  isDev?: boolean;
}): { targetHash: string; cleanUrl: string; parsedLocation: ParsedLocation } {
  const parsedLocation = parseRouteHash(params.rawTargetHash, {
    isDev: params.isDev,
  });
  const targetHash =
    parsedLocation.kind === 'bare_event'
      ? `#${parsedLocation.route}`
      : parsedLocation.kind === 'event'
        ? formatRouteHash(parsedLocation.route, parsedLocation.eventId)
        : formatRouteHash(parsedLocation.route);
  return {
    targetHash,
    cleanUrl: `${params.origin}${params.pathname}${targetHash}`,
    parsedLocation,
  };
}

export function resolveOAuthCallback(params: {
  search: string;
  currentHash: string;
  origin: string;
  pathname: string;
  storage?: OAuthStateStorage | null;
  now?: number;
  isDev?: boolean;
}): OAuthCallbackResolution {
  const urlParams = new URLSearchParams(params.search);
  const oauthError = urlParams.get('error');
  const oauthErrorDesc = urlParams.get('error_description');
  const code = urlParams.get('code');
  const returnedState = urlParams.get('state');

  if (!oauthError && !code) {
    return { kind: 'none' };
  }

  if (oauthError) {
    let returnHash: string | null = null;
    if (params.storage) {
      try {
        returnHash = consumeStoredReturnHash(params.storage);
      } catch {
        returnHash = null;
      }
    }
    const target = buildSanitizedCallbackTarget({
      rawTargetHash: params.currentHash || returnHash || '',
      origin: params.origin,
      pathname: params.pathname,
      isDev: params.isDev,
    });
    return {
      kind: 'error',
      title: 'Discord Login Cancelled',
      message: oauthErrorDesc || 'Discord authorization was cancelled or denied.',
      ...target,
    };
  }

  let verification: VerifyOAuthStateResult;
  if (!params.storage) {
    verification = {
      valid: false,
      returnHash: null,
      error: 'Could not verify OAuth session state in browser storage.',
    };
  } else {
    try {
      verification = consumeAndVerifyOAuthState(
        params.storage,
        returnedState,
        params.now
      );
    } catch {
      verification = {
        valid: false,
        returnHash: null,
        error: 'Could not verify OAuth session state in browser storage.',
      };
    }
  }

  const target = buildSanitizedCallbackTarget({
    rawTargetHash: params.currentHash || verification.returnHash || '',
    origin: params.origin,
    pathname: params.pathname,
    isDev: params.isDev,
  });

  if (!verification.valid) {
    return {
      kind: 'invalid_state',
      error: verification.error || 'Invalid or expired OAuth state.',
      ...target,
    };
  }

  return {
    kind: 'code',
    code: code as string,
    ...target,
  };
}
