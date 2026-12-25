# ADR 0009: Navigation Coordinator, Event Session Seam & Explicit Connection Monitor

- **Status:** Accepted
- **Date:** 2026-12-25
- **Candidate:** Pass 2 Candidate #4 (Architecture Review)

## Context

After Pass 2 Candidates #1–#3, four cross-cutting routing and session issues remained:
1. Hash routing, legacy `#captain` mapping, fallback `eventId` selection, and OAuth callback/return-hash recovery (`oauthState.ts`) were split across `App.tsx`, `uiStore.ts`, and `eventStore.ts`, causing a `uiStore` ↔ `App.tsx` hash feedback loop and forcing callers to pair `switchEvent(id)` + `setCurrentRoute(route, id)`.
2. Cold-loading a bare event URL (`#board`, `#overview`, `#captain`) resolved immediately to `'default'` before `config/app` and `events` arrived, stranding visitors on a non-existent event and rewriting their URL prematurely.
3. `eventStore` and `teamStore` imported `services/firestore.ts` directly, lacked generation guards on event/team/private-config subscriptions (risking stale snapshot races on rapid event switches), and coupled `eventStore` directly to the `useConnectionStore` singleton.
4. `connectionStore.ts` registered global `window` listeners, a 100ms startup timeout, and an 8-second polling interval at module import time with no teardown, leaking timers in tests, alongside dead `hasBoardLoaded` state.

## Decision

1. **Consolidated Navigation Module (`src/domain/navigation.ts`) & Coordinator (`src/stores/navigation.ts`):**
   - Absorb `src/domain/oauthState.ts` into pure, DOM-free `src/domain/navigation.ts` alongside `parseRouteHash`, `formatRouteHash`, `normalizeEventSubroute`, `formatDocumentTitle`, **Featured Event**-aligned `resolveFallbackEventId`, and `resolveOAuthCallback`.
   - Keep `uiStore.setCurrentRoute` strictly pure (zero `window.location` / `history` writes) and track `pendingBareRoute`.
   - Expose `createNavigationController(deps)` and runtime helpers (`navigate`, `applyParsedLocation`, `syncLocationToStores`, `resolvePendingBareRoute`) in `src/stores/navigation.ts`. Use `history.pushState` for explicit user navigation and `history.replaceState` strictly for canonicalization (bare/legacy/invalid hashes and OAuth cleanup), eliminating the hash feedback loop and synthetic `HashChangeEvent`.

2. **Deferred Bare-Route Resolution:**
   - Bare event hashes stay in `pendingBareRoute` (rendering a neutral loading placeholder and holding off event-scoped Firestore subscriptions) until both `isRegistrySettled` and `isEventsSettled` settle (on either snapshot or error, so offline cold starts never hang).
   - Once settled, `resolvePendingBareRoute()` selects the canonical fallback event and canonicalizes via `replaceState`. Explicit `#event/<id>/<route>` URLs are never redirected to a fallback.

3. **Event Session Seam (`src/domain/eventSession.ts`) & Factory Stores:**
   - Mirror ADR-0007's `AuthSessionGateway` with `EventSessionGateway` (`firestoreEventSessionGateway` in `src/services/eventSession.ts` and `createInMemoryEventSessionGateway` in `src/domain/eventSession.ts`).
   - Convert `eventStore` and `teamStore` into `createEventStore(gateway, hooks)` and `createTeamStore(gateway)` (keeping `useEventStore` / `useTeamStore` runtime singletons intact), with monotonic generation counters rejecting stale snapshots/errors across rapid event switches, clean config resets on `switchEvent`, and injected `onConnectionChange` / `shouldSuppressAutoSelect` hooks.

4. **Explicit Reference-Counted Connection Monitor (`src/stores/connectionStore.ts`):**
   - Remove all import-time listeners/timers and dead `hasBoardLoaded` / `setHasBoardLoaded` state.
   - Refactor into `createConnectionStore(deps)` with a reference-counted, idempotent `startConnectionMonitor()` returning a teardown function called from `App.tsx`'s root `useEffect`. Final teardown removes listeners, clears timers, and aborts any in-flight health probe.

## Consequences

- **Positive:** One source of truth owns route parsing, formatting, fallback selection, and OAuth recovery. Back/forward navigation works cleanly with `pushState`/`popstate`. Rapid event switching cannot leak stale snapshots or error callbacks across events. Tests run cleanly in Node with zero leaked timers or listeners.
- **Negative / Trade-offs:** Bare event routes briefly show a loading placeholder on cold start until both `config/app` and `events` settle (snapshots or errors), trading an instant `'default'` flash for accurate event resolution.
