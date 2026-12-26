# ADR 0007: Auth Session Seam, Dev Persona Isolation & Persistence Pruning

- **Status:** Accepted
- **Date:** 2026-12-24
- **Candidate:** #7 (Architecture Review)

## Context

Three structural issues remained after Candidates #1–#6:
1. `src/stores/authStore.ts` imported Firebase Auth/Firestore directly, tracked listener teardowns in module-level globals, branched on `isTestEnv()` in three actions so tests bypassed real session logic, lacked rollback on `togglePrivilegedViewMode` failure or session-generation guards against stale snapshots, and embedded ~190 lines of `DEV_PERSONAS` (plus the unused `MOCK_PERSONAS` alias) statically imported by `Navbar.tsx`.
2. `src/services/firestore.ts`, `src/stores/eventStore.ts`, and `src/stores/teamStore.ts` accumulated 14+ zero-caller dead pass-through exports/aliases and 11 exported internal-only helpers, inflating the persistence surface area.
3. `src/services/converters.ts` used `any` types and silently cast schema-invalid reads and writes back into application state instead of failing fast.

## Decision

1. **Auth Session Seam (`src/domain/authSession.ts`) & Store Factory (`createAuthStore`):**
   - Define `AuthSessionGateway` using a plain `AuthSessionIdentity` (`{ uid, displayName, photoURL }`) instead of leaking `firebase/auth`'s `User` type.
   - Implement two real adapters: `firebaseAuthGateway` in `src/services/auth.ts` (absorbing auth state, profile/member snapshots, privileged view persistence, Discord OAuth, emulator dev sign-in, and sign-out) and `createInMemoryAuthGateway()` in `src/domain/authSession.ts` (with failure injection, call recording, and active listener counters).
   - Refactor `src/stores/authStore.ts` into `createAuthStore(gateway)` with closure-scoped `profileUnsubscribe`/`memberUnsubscribe` refs, session-generation counters discarding stale callbacks across logouts/account switches, zero Firebase/Firestore imports, and zero `isTestEnv()` branches.
   - Export `useAuthStore = createAuthStore(firebaseAuthGateway)` as the runtime singleton.

2. **Optimistic Rollback & Error Contract:**
   - `togglePrivilegedViewMode()` optimistically flips view mode and returns `Promise<boolean>`. On persistence failure it rolls back both `privilegedViewMode` and `userProfile.privilegedViewMode` (only if the same user is still signed in) and sets `error` without creating unhandled rejections on button `onClick` handlers.
   - `refreshDiscordProfile()` records `error` before rethrowing on emulator refresh failure.

3. **Dev Persona Isolation & Lazy Production Exclusion:**
   - Move `DEV_PERSONAS`, `MockPersonaKey`, `DevPersonaConfig`, `findDevPersonaByUid`, and `buildDevPersonaSignInPayload` into `src/dev/personas.ts` (deleting `MOCK_PERSONAS`).
   - Collapse `setMockPersona` and `signInAsCustomDevUser` into a single `signInAsDevUser(payload, personaKey?)` action on `authStore`.
   - Lazy-load `DevPersonaControl` (in `Navbar.tsx`) and `SandboxPage` (in `App.tsx`) behind `import.meta.env.DEV` so production `dist/` bundles exclude all dev persona and sandbox code.

4. **Dead Pass-Through Pruning:**
   - Delete zero-caller exports/aliases across `firestore.ts`, `eventStore.ts`, `teamStore.ts`, and `authStore.ts` (unifying `subscribeTeams`/`subscribeAllTeams` into `subscribeTeams`, removing `loadEventData`/`setEventId`, `loadTeamsData`/`clearTeams`, `currentUser`, `subscribedEventId`, and `MOCK_PERSONAS`).
   - Un-export internal-only helpers in `firestore.ts` and individual `*Converter` constants in `converters.ts`.

5. **Strict Zod Converters (`FirestoreSchemaError`):**
   - Replace silent warning/cast fallbacks and `any` types in `src/services/converters.ts` with strict `FirestoreSchemaError` throws on both `toFirestore` writes and `fromFirestore` reads in `createZodConverter` and `packedTilesDocConverter`.

## Consequences

- **Positive:** `authStore` tests now exercise real session lifecycles, rollback, race cancellation, and listener cleanup through the exact same interface as production. Dev persona code is strictly absent from production bundles. Persistence and store interfaces are substantially smaller, and corrupt Firestore documents fail loudly at the converter seam.
- **Negative / Trade-offs:** Any genuinely corrupt Firestore document in a collection listener now triggers the listener's error callback instead of silently flowing into UI state.
