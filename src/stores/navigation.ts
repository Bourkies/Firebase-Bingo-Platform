import {
  formatRouteHash,
  parseRouteHash,
  resolveFallbackEventId,
  type EventAppRoute,
  type ParsedLocation,
} from '@/domain/navigation';
import { isEventRoute, type AppRoute } from '@/types/ui';
import type { EventMember, EventMeta } from '@/types';
import { useUIStore } from './uiStore';
import { useEventStore } from './eventStore';
import { useAuthStore } from './authStore';

export interface NavigationOptions {
  eventId?: string;
  replace?: boolean;
}

export interface NavigationEventSnapshot {
  eventId: string;
  events: EventMeta[];
  defaultSiteEventId: string;
  isRegistrySettled: boolean;
  isEventsSettled: boolean;
}

export interface NavigationLocation {
  origin: string;
  pathname: string;
  search: string;
  hash: string;
}

export interface NavigationControllerDeps {
  getPendingBareRoute: () => EventAppRoute | null;
  setCurrentRoute: (route: AppRoute) => void;
  setPendingBareRoute: (route: EventAppRoute | null) => void;
  getEventState: () => NavigationEventSnapshot;
  switchEvent: (eventId: string) => void;
  getUserMemberships: () => Record<string, EventMember | undefined>;
  getLocation: () => NavigationLocation;
  pushUrl: (url: string) => void;
  replaceUrl: (url: string) => void;
  isDev: boolean;
}

export interface NavigationController {
  navigate: (route: AppRoute, options?: NavigationOptions) => void;
  applyParsedLocation: (
    parsed: ParsedLocation,
    options?: { replaceIfNonCanonical?: boolean }
  ) => void;
  syncLocationToStores: () => void;
  resolvePendingBareRoute: () => boolean;
}

export function createNavigationController(
  deps: NavigationControllerDeps
): NavigationController {
  const writeHistory = (nextHash: string, replace: boolean) => {
    const loc = deps.getLocation();
    if (loc.hash === nextHash) return;
    const nextUrl = `${loc.pathname}${loc.search}${nextHash}`;
    if (replace) {
      deps.replaceUrl(nextUrl);
    } else {
      deps.pushUrl(nextUrl);
    }
  };

  const navigate = (route: AppRoute, options?: NavigationOptions) => {
    const effectiveRoute: AppRoute =
      route === 'sandbox' && !deps.isDev ? 'home' : route;
    deps.setPendingBareRoute(null);

    const replace = Boolean(options?.replace);

    if (isEventRoute(effectiveRoute)) {
      const eventState = deps.getEventState();
      const targetEventId =
        options?.eventId?.trim() || eventState.eventId || 'default';
      if (targetEventId !== eventState.eventId) {
        deps.switchEvent(targetEventId);
      }
      deps.setCurrentRoute(effectiveRoute);
      writeHistory(formatRouteHash(effectiveRoute, targetEventId), replace);
      return;
    }

    deps.setCurrentRoute(effectiveRoute);
    writeHistory(formatRouteHash(effectiveRoute), replace);
  };

  const applyParsedLocation = (
    parsed: ParsedLocation,
    options?: { replaceIfNonCanonical?: boolean }
  ) => {
    const replaceIfNonCanonical = options?.replaceIfNonCanonical !== false;

    if (parsed.kind === 'site') {
      deps.setPendingBareRoute(null);
      deps.setCurrentRoute(parsed.route);
      if (replaceIfNonCanonical && !parsed.canonical) {
        writeHistory(formatRouteHash(parsed.route), true);
      }
      return;
    }

    if (parsed.kind === 'event') {
      deps.setPendingBareRoute(null);
      const eventState = deps.getEventState();
      if (parsed.eventId !== eventState.eventId) {
        deps.switchEvent(parsed.eventId);
      }
      deps.setCurrentRoute(parsed.route);
      if (replaceIfNonCanonical && !parsed.canonical) {
        writeHistory(formatRouteHash(parsed.route, parsed.eventId), true);
      }
      return;
    }

    // bare_event
    const eventState = deps.getEventState();
    if (eventState.isRegistrySettled && eventState.isEventsSettled) {
      const fallbackId = resolveFallbackEventId({
        events: eventState.events,
        defaultSiteEventId: eventState.defaultSiteEventId,
        userMemberships: deps.getUserMemberships(),
      });
      navigate(parsed.route, { eventId: fallbackId, replace: true });
      return;
    }

    deps.setPendingBareRoute(parsed.route);
    deps.setCurrentRoute(parsed.route);
  };

  const syncLocationToStores = () => {
    const loc = deps.getLocation();
    const parsed = parseRouteHash(loc.hash, { isDev: deps.isDev });
    applyParsedLocation(parsed);
  };

  const resolvePendingBareRoute = (): boolean => {
    const pending = deps.getPendingBareRoute();
    const eventState = deps.getEventState();
    if (!pending || !eventState.isRegistrySettled || !eventState.isEventsSettled) {
      return false;
    }
    const fallbackId = resolveFallbackEventId({
      events: eventState.events,
      defaultSiteEventId: eventState.defaultSiteEventId,
      userMemberships: deps.getUserMemberships(),
    });
    navigate(pending, { eventId: fallbackId, replace: true });
    return true;
  };

  return {
    navigate,
    applyParsedLocation,
    syncLocationToStores,
    resolvePendingBareRoute,
  };
}

export const navigationController = createNavigationController({
  getPendingBareRoute: () => useUIStore.getState().pendingBareRoute,
  setCurrentRoute: (route) => useUIStore.getState().setCurrentRoute(route),
  setPendingBareRoute: (route) => useUIStore.getState().setPendingBareRoute(route),
  getEventState: () => {
    const s = useEventStore.getState();
    return {
      eventId: s.eventId,
      events: s.events,
      defaultSiteEventId: s.defaultSiteEventId,
      isRegistrySettled: s.isRegistrySettled,
      isEventsSettled: s.isEventsSettled,
    };
  },
  switchEvent: (eventId) => useEventStore.getState().switchEvent(eventId),
  getUserMemberships: () => useAuthStore.getState().userMemberships,
  getLocation: () =>
    typeof window !== 'undefined'
      ? {
          origin: window.location.origin,
          pathname: window.location.pathname,
          search: window.location.search,
          hash: window.location.hash,
        }
      : { origin: '', pathname: '/', search: '', hash: '' },
  pushUrl: (url) => {
    if (typeof window !== 'undefined') {
      window.history.pushState(null, '', url);
    }
  },
  replaceUrl: (url) => {
    if (typeof window !== 'undefined') {
      window.history.replaceState(null, '', url);
    }
  },
  isDev: Boolean(import.meta.env.DEV),
});

export const navigate = navigationController.navigate;
export const applyParsedLocation = navigationController.applyParsedLocation;
export const syncLocationToStores = navigationController.syncLocationToStores;
export const resolvePendingBareRoute = navigationController.resolvePendingBareRoute;
