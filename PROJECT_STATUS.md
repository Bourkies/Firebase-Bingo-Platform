# Project Progress & Sprint Status Matrix

> **Active Sprint:** Modern SPA Refactor, Multi-Event Support & Emulator Auth Verification  
> **Last Updated:** 2026-12-25  
> **Operating Guide:** Refer to [`AGENTS.md`](./AGENTS.md) for architectural conventions.

---

## 📊 Phase Completion Matrix

| Phase | Description | Status | Target Deliverables |
| :--- | :--- | :--- | :--- |
| **Phase 1** | **Archive Legacy Code & Setup Guidelines** | 🟢 **Complete** | Codebase archived to `_legacy_archive/`, `AGENTS.md`, `PROJECT_STATUS.md`, `README.md` |
| **Phase 2** | **Vite + React Scaffolding & Design System** | 🟢 **Complete** | `package.json`, Vite configuration, TypeScript types, Dark/Light/Aussie Theme CSS tokens |
| **Phase 3** | **Optimized Database Schema & Firestore Rules** | 🟢 **Complete** | Zod schemas, single-read bundled tiles model, typed Firestore converters, updated `firestore.rules`, Vitest test suite |
| **Phase 4** | **Discord OAuth Cloud Function & Auth Store** | 🟢 **Complete** | `functions/src/auth.ts`, Zustand `authStore`, Discord session persistence, offline mock auth switcher |
| **Phase 5A** | **DB Connection Guard & Standalone Migration** | 🟢 **Complete** | Connection observer, offline cached warning ribbon, standalone legacy CSV & JSON migration tool |
| **Phase 5B** | **3-Tier Style Engine, Backgrounds & Stamps** | 🟢 **Complete** | Level 1 global & Level 3 tile stamp engine, background image layer, prerequisite hover highlighting |
| **Phase 5C** | **Comprehensive Board Designer & Live Setup** | 🟢 **Complete** | Tab reordering (Event Rules first), Clan branding, clean Tile Editor header, live Tile Status SVG preview, board preview toolbar, Undo/Redo & Firestore auto-save |
| **Phase 5D** | **Moderation Hub & Feedback Alert Loop** | 🟢 **Complete** | Review queue, structured rejection/needs_action feedback dialog, append-only audit trail, resubmit alert |
| **Phase 6** | **Feature Completeness, Polish & Expansion** | 🟢 **Complete** | Multi-event architecture, pre-join Discord snowflake registration, site-wide display name hierarchy, Scoreboard SVG chart/tie-breakers/MVPs, Captain & Users hubs, Board Designer drag/resize & Level 1/3 style overrides, Dev Sandbox seeder, Dev Console Log Capture Dock |
| **Phase 7** | **Dev Quality Assurance & Full Smoke Test** | 🟢 **Complete** | Automated Vitest suite (9 files, 52/52 tests passing), legacy dataset migration verification, live Auth/Firestore/Functions Emulator RBAC & persona smoke test passing |
| **Pass 2** | **Architecture Deepening (Pass 2)** | 🟢 **Complete** | 6/6 complete (`#1` Event Lifecycle, `#2` Board Import, `#3` Functions Auth, `#4` Navigation/Session, `#5` Submission Seam, `#6` Firestore Adapters) |
| **Phase 8** | **GitHub Actions CI/CD Pipeline** | ⚪ Not Started | Automated test + build + deploy workflow on merge to `main` |
| **Phase 9** | **Multi-Board Progression, Unified Conditions, Bonuses & Race Mode (ADR-0010)** | 🟢 **Complete** | Ordered boards, spoiler-protected unlocks, unified AND/OR conditions, bonus tiles, score adjustments, race mode, `<HelpTip>` UX |

---

## 🏛️ Architectural Standards & Core Decisions (Handoff Reference)

### 1. Offline Caching & Connection Heartbeat Standard
* **IndexedDB Persistence:** Firestore is configured with `persistentLocalCache()`. When a user loads a board and subsequently loses internet or emulator connectivity, the board remains interactive and renders the last known cached data.
* **Non-Intrusive Offline Ribbon:** If disconnected while viewing a board, display a discreet top status banner: `⚠️ Offline — Reconnecting to Firebase... (Viewing cached board — submissions paused)`.
* **Submission Safety Guard:** The submission button must be disabled with a tooltip whenever offline to prevent orphaned or out-of-sync writes.
* **Empty Cold-Start State:** If loading with 0 cached database documents, show an uninitialized state prompting the admin to open Setup and create/import a board.

### 2. Standalone Legacy Migration Architecture
* **Strict Decoupling:** Core 2.0 board editing (`src/domain/boardEditor.ts`) only operates on the clean 2.0 schema (`bounds: { x, y, width, height }`, `polygonPoints`, `prerequisites: string[][]`).
* **Unified Import & Migration Module (`src/domain/boardImport.ts`):** Owns format detection, 2.0 JSON import/export, legacy 1.0 JSON/CSV conversion, and ordered multi-file `Config → Tiles → Submissions` execution over `BoardPersistenceAdapter` (replaced deleted `src/utils/legacyMigration.ts`).

### 3. Three-Tier Styling & Stamp Hierarchy
* **Level 1: Global Status Defaults (Set in Event Rules):**
  * Sets default shape, colors, fill opacities, border widths, hover borders, and **Level 1 global default stamps** (e.g., green checkmark for `verified`, warning icon for `needs_action`) across the entire board.
* **Level 2: Tile-Level Geometry & Identity (Fixed per tile):**
  * Geometry (`shape`, `bounds: { x, y, width, height, rotation }`) and task details (`id`, `name`, `description`, `points`, `prerequisites`, `iconUrl`) are fixed to the tile and never change based on status.
* **Level 3: Tile-Level Visual Overrides (Optional per status):**
  * An individual tile can optionally override specific visual properties for a given status (e.g. custom gold border or a **Level 3 unique stamp image** with custom scale, rotation, and alignment) without modifying tile geometry.

### 4. Structured Moderation & Feedback Lifecycle
* **Structured Moderator Feedback:** When an admin marks a submission as `needs_action` or `rejected`, they must provide structured guidance notes.
* **Append-Only History:** Notes and actions are appended to `submission.history` with actor Discord ID, name, action, and timestamp.
* **Player Feedback Alert:** Viewing a tile marked `needs_action` displays a prominent alert with the moderator's exact instructions and a 1-click resubmission form.

### 5. Configurable Leveled Logging Standard (`src/utils/logger.ts`)
* **Log Levels:** `TRACE` (0), `DEBUG` (1), `INFO` (2), `WARN` (3), `ERROR` (4), `SILENT` (5).
* **Namespaced Format:** `[ModuleName] [LEVEL] message...` with styled color-coded browser console tags.
* **Runtime Toggle:** Controlled via `localStorage.getItem('BINGO_LOG_LEVEL')` or `?log_level=debug`.
* **Logging Rollout Status Matrix:**
  * [x] `src/utils/logger.ts` (Core engine created with multi-module color codes & test suite)
  * [x] `src/domain/boardImport.ts` (Unified 2.0 & legacy CSV/JSON import/export logging; replaced `src/utils/legacyMigration.ts`)
  * [x] `src/services/firestore/*` (Cycle-free Firestore primitives & domain adapters)
  * [x] `src/stores/authStore.ts` (Discord token exchange & session lifecycle)
  * [x] `src/stores/connectionStore.ts` (Online/offline state & emulator health probes)
  * [x] `src/stores/eventStore.ts` (Board tile packing & listener triggers)
  * [x] `src/stores/teamStore.ts` (Team progress calculations & submissions)
  * [x] `src/components/board/VirtualCanvas.tsx` (Zoom, pan, transform math)
  * [x] `src/components/board/SvgTile.tsx` (Tile click & hover triggers)
  * [x] `src/features/board/SubmissionModal.tsx` (Evidence submission dispatch & errors)
  * [x] `src/features/admin/AdminPage.tsx` (Submission moderation actions & review queue)
  * [x] `src/features/setup/SetupPage.tsx` (Board export, Firestore commits & migration)
  * [x] `src/features/scoreboard/ScoreboardPage.tsx` (Leaderboard calculations & rankings)
  * [x] `src/features/captain/CaptainPage.tsx` (Team roster mutations)

---

## 📋 Granular Task Checklist

### Phase 1: Archiving & Governance (Complete)
- [x] Create `_legacy_archive/` and safely move all previous HTML, JS, CSS, dev tools, and docs.
- [x] Preserve `.git`, `.gitignore`, `.vscode`, `.github`, `LICENSE`, `firebase.json`, and rule files in root.
- [x] Author comprehensive [`AGENTS.md`](./AGENTS.md) for AI agent conventions.
- [x] Author [`PROJECT_STATUS.md`](./PROJECT_STATUS.md) for multi-session sprint tracking.
- [x] Create clean project [`README.md`](./README.md).

### Phase 2: Project Scaffolding & Setup (Complete)
- [x] Initialize Vite with React 18 & TypeScript in the repository root.
- [x] Install core dependencies (`zustand`, `lucide-react`, `zod`, `firebase`, `clsx`).
- [x] Configure `tsconfig.json` & `tsconfig.app.json` with clean path aliases (`@/*`).
- [x] Establish design tokens and CSS theme variables (Dark, Light, and Australian themes).
- [x] Setup base layout shell (`App.tsx`, `Navbar`, `Footer`, `ToastContainer`, Route Switcher).

### Phase 3: Schema Design & Security Rules (Complete)
- [x] Create TypeScript interfaces & Zod schemas for `EventConfig`, `TileDefinition`, `TeamDefinition`, `TeamProgress`, `Submission`, `UserProfile`, and `LeaderboardSummary`.
- [x] Support full visibility & privacy modes (`public`, `private`, `setupModeEnabled`, `censorTilesBeforeEvent`) plus Fair-Play Playing Admin/Mod view toggles (`competitor` vs `god_view`).
- [x] Build typed Firestore data converters powered by runtime Zod validation.
- [x] Implement zero-waste data service functions (`src/services/firestore.ts`) with automatic listener cleanup.
- [x] Write updated `firestore.rules` enforcing the `discord_<id>` auth model, restricted public reads, setup mode, and team-isolated submissions.
- [x] Configure Vitest testing suite with unit tests in `tests/schemas.test.ts` (10/10 passing).

### Phase 4: Discord OAuth2 & Auth Service (Complete)
- [x] Scaffold `functions/` directory with Firebase Cloud Functions (`package.json`, `tsconfig.json`, `index.ts`).
- [x] Implement Discord token exchange handler (`functions/src/auth.ts`) minting Firebase custom tokens and upserting user profiles.
- [x] Build client `authStore` in Zustand with login redirects, code handling, avatar URLs, and role detection.
- [x] Build Fair-Play Playing Admin/Mod view toggle (`competitor` vs `god_view`) with live Firestore sync.
- [x] Build Mock Auth Persona Switcher (`MockUserSwitcher.tsx`) for 100% offline emulator testing with 6 pre-configured personas.
- [x] Author comprehensive Vitest test suite (`tests/authStore.test.ts`, 8 tests passing, 18 total).

### Phase 5A: Connection Guard & Standalone Migration (Complete)
- [x] Implement standalone legacy 1.0 migration utility (`src/utils/legacyMigration.ts`) with dual CSV and JSON parsing support.
- [x] Fix Firestore nested array restriction (`string[][]` and `number[][]`) in `src/services/converters.ts` with transparent object serialization.
- [x] Build realtime Firestore connection state observer (`src/stores/connectionStore.ts`) with active emulator heartbeat probe and offline cache ribbon.
- [x] Establish truthful empty database states in `eventStore.ts` and `BoardPage.tsx` with zero fake mock ghost fallbacks.
- [x] Add Legacy 1.0 migration converter and explicit on-demand "Starter Template" in Setup (`src/features/setup/SetupPage.tsx`).
- [x] Build configurable leveled logging system (`src/utils/logger.ts`) with styled browser console tags.
- [x] Author comprehensive Vitest test suite (`tests/migration.test.ts`, 3/3 passing, 34/34 total).

### Phase 5B: 3-Tier Style Engine, Backgrounds & Stamps (Complete)
- [x] Implement 3-tier style and stamp resolver (`src/utils/styles.ts`) merging Level 1 status defaults with Level 3 tile overrides.
- [x] Implement Level 1 (global status defaults) and Level 3 (tile-specific overrides) SVG stamp rendering with scale, rotation, and offsets.
- [x] Build background image layer in `VirtualCanvas.tsx` with dynamic aspect-ratio fitting and full SVG viewport scaling.
- [x] Implement legacy status styles & stamps parser (`parseLegacyStyles`) supporting full legacy config import.
- [x] Author comprehensive Vitest test suite (`tests/migration.test.ts`, 4/4 passing, 35/35 total).

### Phase 5C: Comprehensive Board Designer & Overrides (Complete)
- [x] Build dual-input position editor (sliders + numbers) for tile `x`, `y`, `width`, `height`, and `rotation`.
- [x] Build Level 1 Global Status Style Customizer (colors, opacities, border widths, global stamps).
- [x] Build Level 3 Visual Override Drawer for customizing individual tile status appearances.
- [x] Build interactive chip-based prerequisite rule builder with AND groups and OR branches.
- [x] Build modern 2.0 JSON Import/Export tool with standalone legacy converter integration.

### Phase 6: Feature Completeness, Polish & Expansion (Complete)
- [x] **Board Experience (`src/features/board/`):**
  - [x] Add prerequisite hover highlighting / dependency glow on locked tiles and separate `unlockOnVerifiedOnly` / `scoreOnVerifiedOnly` enforcement.
  - [x] Add Canvas Zoom Controls (+, -, Reset, Fit-to-screen) and non-passive wheel zoom on VirtualCanvas.
  - [x] Restore full v1 submission modal workflow (multi-evidence links, drafts `partially_complete`, team roster contributor picker, resubmit on `needs_action`).
- [x] **Scoreboard & Clan Overview (`src/features/scoreboard/`):**
  - [x] Add Tie-Breaker metric breakdown tabs (Hard Tiles count, Total Completion Time, Earliest Finish) and stepped SVG Points-Over-Time chart.
  - [x] Add MVP Player Leaderboard calculations & medal awards (split-point weighting across contributors).
  - [x] Enrich Activity Feed with direct evidence thumbnail lightbox triggers and relative time formatting.
- [x] **Captain & Users Hubs (`src/features/captain/`, `src/features/users/`):**
  - [x] Add Firestore persistent team roster mutations (`assignUserToTeam`, `saveTeam`, `createTeam`, `deleteTeam`).
  - [x] Add Team Color Picker, Team Avatar / Banner URL editor, and Captain role transfer.
  - [x] Add Pre-Join Discord snowflake registration, per-event RBAC roles (`event_admin`, `event_mod`, `player`), and site-wide Display Name Hierarchy overrides + name lock.
- [x] **Dev Sandbox & Emulator Auth (`src/features/dev/`, `functions/src/devAuth.ts`):**
  - [x] Build 1-click comprehensive event seeder (generates 16 varied polygon tiles, 4 teams, 8 users, realistic submissions & progress).
  - [x] Wire emulator-only `devSignInAsPersona` custom-token login so Persona Switcher exercises real Firebase Auth & `firestore.rules`.
  - [x] Add DEV-only Console Log Capture & 1-Click Session Copier (`src/utils/devConsoleCapture.ts`, `src/components/ui/DevLogDock.tsx`, `window.__copyBingoLogs()`).
  - [x] Add Firestore latency simulation and offline network toggles for stress testing.
- [x] **Import/Export & 3-Tier Visual Polish (`src/features/setup/`, `src/utils/styles.ts`, `src/features/board/`):**
  - [x] Fix Level 1 `statusStyles.shape` inheritance for default `rectangle` tiles, preserve transparent borders when `borderWidth === 0`, and render true team tile status (including `locked` fills/stamps) in God View with click-through access (`allowLockedClick`).
  - [x] Propagate imported legacy config shape to existing default `rectangle` tiles, add Status Default Shape selector & Apply-to-All-Tiles control, auto-register missing `events/{eventId}` metadata on import, auto-detect Legacy 1.0 JSON, and parse ISO date strings without `NaN`.
- [x] **Identity & Event Countdown:**
  - [x] Add initial RSN / Display Name modal on Discord login if prompt is enabled + User Override & Hierarchy viewer in Navbar.
  - [x] Add Event Start/End Countdown Timer banner on Board & Scoreboard, plus Read-Only Archive Event mode.

### Phase 7: Dev Quality Assurance & Full Smoke Test (Complete)
- [x] Validate end-to-end auth, multi-event RBAC, pre-registration, cross-team denial, self-verify denial, and archived-event write lock against live Auth, Firestore, and Cloud Functions Emulators.
- [x] Verify real legacy CSV/JSON exports (`AU_25`, `chicken`) into modern 2.0 schemas with unclaimable `legacy_*` user accounts and multi-file Vitest suite (9 files, 52/52 passing, including `tests/devConsoleCapture.test.ts`, ISO date parsing, and Level 1 shape inheritance tests).
- [x] Confirm `firestore.indexes.json` is un-ignored in `.gitignore`, `.env.example` documents Cloud Functions env vars, and `README.md` / `AGENTS.md` / `PROJECT_STATUS.md` match current architecture.

### Architecture Deepening — Pass 2 (Planned)

> **Recommended Execution Order:** `#1 → #2 → #3 → #4 → #5 → #6` (run `#6` last after `#1`, `#4`, and `#5` settle their persistence seams).  
> **Reference Report:** `C:\Users\bourk\AppData\Local\Temp\architecture-review-20261225-114231.html` *(optional; full context is captured below in case temp storage is cleared).*  
> **Fresh Session Prompt Template:**  
> `Let's grill and implement Pass 2 Candidate #N (<Title>) from PROJECT_STATUS.md. Use the grilling, domain-modeling, and codebase-design skills before writing code.`

- [x] **Pass 2 Candidate #1: Collapse Event Lifecycle & Spoiler-Safe Projection** (`Strong` · `ports & adapters` + `in-process` · *Top recommendation* · Reinforces ADR-0008 & ADR-0004)
  * **Files:** `src/domain/eventDirectory.ts`, `src/services/firestore.ts` (`createEvent`, `deleteDraftEvent`, `updateEventLifecycle`, `removeEventStaffRole`, `preRegisterUser`, `updateAppRegistry`, `setActiveEventId`, `saveEventMeta`, `saveBoardAtomically`, `importLegacySubmissionsBatch`), `src/features/siteAdmin/SiteAdminPage.tsx`, `src/stores/eventStore.ts` (`DEFAULT_BASE_CONFIG`), `src/features/board/BoardPage.tsx`, `src/features/setup/SetupPage.tsx`.
  * **Concrete Friction & Bugs:**
    1. *Data-loss bug in `updateEventLifecycle`*: transitioning an event whose `boardImageUrl` exists only on `config/main` (e.g., pre-ADR-0008 or imported event without `config/private`) to `draft` writes `config/main.boardImageUrl = null` without first backfilling `config/private`. Conversely, transitioning `draft → archived` skips `config/main` (`if (status !== 'archived')`), leaving `boardImageUrl: null` on a publicly archived board (un-stripping must happen before marking archived because `firestore.rules` blocks `config/main` writes once `isEventArchived` is true).
    2. *Orphaned data in `deleteDraftEvent`*: deletes `members`, `teams`, `progress`, `config/main`, `config/private`, `board/tiles`, and `events/{eventId}`, but never deletes `events/{eventId}/submissions` and never updates `config/app.activeEventId` if the deleted draft was pinned as Featured.
    3. *5× duplicated `EventMeta` & spoiler-safe projection* across `createEvent`, `updateEventLifecycle`, `saveBoardAtomically`, `importLegacySubmissionsBatch`, and `createInMemoryBoardPersistence`, plus duplicated 35-field default `EventConfig` (`DEFAULT_BASE_CONFIG` vs `createEvent`) and duplicated spoiler-safe board background URL resolution in `BoardPage` and `SetupPage`.
    4. *Policy drift & zero tests*: `SiteAdminPage.tsx` (1,179 lines) bypasses `useEventAccessPolicy()`, calls 9 `firestore.ts` functions directly, orchestrates multi-step staff/pre-registration mutations in React handlers (with an unguarded inline Site Admin toggle), and none of these lifecycle mutations have unit tests.
  * **Deepening Direction:** Deepen `eventDirectory` into an Event Lifecycle module (or paired `src/domain/eventLifecycle.ts`) owning default config creation, single-source spoiler-safe **Cover Image** / **Censored Board Image** / `boardImageUrl` projection, ordered lifecycle transitions, full draft purge, and unified staff assignment behind a two-adapter `EventLifecycleStore` seam (Firestore + in-memory). Refactor `SiteAdminPage` into lean tabs consuming `useEventAccessPolicy()` and this module; prune zero-caller `saveEventMeta` and pass-through `setActiveEventId` if superseded.
  * **Verification:** Fast in-memory Vitest suite covering all lifecycle transitions (including `active→draft` backfill, `draft→archived` un-strip order, `archived→active` unarchive order), full draft cleanup (`submissions` + featured fallback), staff assignment/removal, plus `tsc -b` and `vite build`.

- [x] **Pass 2 Candidate #2: Unify Multi-File Board Import & Legacy Migration** (`Strong` · `in-process` + `ports & adapters` · Extends ADR-0003)
  * **Files:** `src/domain/boardEditor.ts`, `src/utils/legacyMigration.ts`, `src/features/setup/useBoardEditor.ts`, `src/features/setup/ImportExportTab.tsx`, `tests/boardEditor.test.ts`, `tests/migration.test.ts`.
  * **Concrete Friction & Bugs:**
    1. *Split pipeline & hook leakage*: Format detection, `importBoardPayload`, `classifyImportPayload`, `orderImportItems`, and `serializeBoardExport` (~375 lines) are bolted onto `boardEditor.ts` (1,900+ lines), legacy parsing lives in `src/utils/legacyMigration.ts` (900+ lines), and the 160-line `importUnified` multi-file pipeline lives inside React hook `useBoardEditor.ts` (re-classifying files `ImportExportTab` already classified and reaching around `boardEditor` to import `convertLegacySubmissionsToModern2` directly).
    2. *Redundant score recalculation bug*: `useBoardEditor.ts` unconditionally sets both `anyBoardConfigImported = true` and `anyBoardTilesImported = true` for any `modern_2_0_board`, triggering `recalculateEventProgress` writes even on config-only 2.0 JSON imports.
    3. *Type & hygiene debt*: `legacyMigration.ts` contains ~9 `any` types (violating `AGENTS.md` Rule 5), zero-caller dead export `isBoardConfigObject`, shallow 4-line pass-through `parseLegacyStyles`, misplaced geometry helper `rescaleTilesToVirtualHeight` (only used by `boardEditor.ts`), and stale error messages referencing pre-unification UI sections.
    4. *Untested real pipeline*: `tests/boardEditor.test.ts` scripts the multi-file steps manually instead of executing the real unified import pipeline.
  * **Deepening Direction:** Extract all format detection, legacy 1.0 JSON/CSV conversion, 2.0 import/export, and ordered `Config → Tiles → Submissions` execution (including accurate `hasConfig`/`hasTiles` detection, warning rollup, offline local-draft fallback, and conditional progress recalculation) into one deep `src/domain/boardImport.ts` module over ADR-0003's existing `BoardPersistenceAdapter` seam (zero new adapters). Move `rescaleTilesToVirtualHeight` to `boardEditor.ts`; delete `src/utils/legacyMigration.ts` and its dead pass-throughs; shrink `useBoardEditor.ts` into a thin hook dispatching the import result.
  * **Verification:** Unit tests executing the real multi-file pipeline via `createInMemoryBoardPersistence()` (mixed batches, tiles-after-submissions recalc, config-only 2.0 no-recalc, offline fallback, invalid-file abort, all existing legacy fixtures), zero `any` types, `npm run test`, `tsc -b`.

- [x] **Pass 2 Candidate #3: Deepen Cloud Functions Auth & Identity Fan-Out** (`Strong` · `mock` + `ports & adapters` · Extends ADR-0005)
  * **Files:** `functions/src/auth.ts`, `functions/src/devAuth.ts`, `functions/src/sync.ts`, `functions/package.json`.
  * **Concrete Friction & Bugs:**
    1. *Double cross-event fan-out on every login*: `exchangeDiscordCode` and `devSignInAsPersona` write `users/{uid}` AND synchronously call `syncUserAcrossNonArchivedEvents`, while the `onUserProfileUpdated` Firestore trigger fires on that same write and re-executes the full `collectionGroup('members')` + `events` + `config/main` + `teams` fan-out a second time.
    2. *Serial N+1 team reads*: `syncUserAcrossNonArchivedEvents` awaits `teamRef.get()` serially inside a `for` loop instead of batching via `db.getAll(...)` (unlike `syncEventMemberNames`).
    3. *Inverted dependencies & duplicated profile assembly*: `sync.ts` and `devAuth.ts` import helpers from `auth.ts` (541 lines mixing HTTP `fetch`, env parsing, `admin.firestore`, `admin.auth`, and fan-out), and `devAuth.ts` duplicates `profilePayload` construction and event member resolution.
    4. *Zero automated tests*: `functions/` has no test suite covering `ADMIN_DISCORD_IDS` bootstrapping, preserving `isSiteAdmin`/`privilegedViewMode`/`createdAt`, archived-event immutability during fan-out, partial guild-lookup failures, or `FUNCTIONS_EMULATOR !== 'true'` lockout.
  * **Deepening Direction:** Extract a deep core (`functions/src/core/`) owning OAuth profile upsert, shared profile assembly, dev persona sign-in logic, and batched identity fan-out (eliminating double fan-out) behind two seams: a Discord OAuth HTTP mock seam and a batched Firebase Admin persistence seam. Collapse `auth.ts`, `devAuth.ts`, and `sync.ts` into thin ~25-line transport modules.
  * **Verification:** Fast Vitest tests for all 4 Cloud Functions' core flows (no emulator required), clean `functions` TypeScript build (`npm --prefix functions run build`), and `npm run test` + `tsc -b`.

- [x] **Pass 2 Candidate #4: Consolidate Navigation, Hash Routing & Event Session** (`Strong` · `in-process` + `ports & adapters` · Mirrors ADR-0007 & complements ADR-0008)
  * **Files:** `src/App.tsx`, `src/domain/oauthState.ts`, `src/stores/uiStore.ts`, `src/stores/eventStore.ts`, `src/stores/teamStore.ts`, `src/stores/connectionStore.ts`, `src/components/layout/Navbar.tsx`, `src/features/home/HomePage.tsx`, `src/features/board/BoardPage.tsx`, `src/features/siteAdmin/SiteAdminPage.tsx`.
  * **Concrete Friction & Bugs:**
    1. *Hash write feedback loop & split routing*: `uiStore.setCurrentRoute(route, eventId?)` writes `window.location.hash` only when `eventId` is supplied (callers like `BoardPage` omit it and rely on `App.tsx`'s `replaceState` effect), while `App.tsx`'s `hashchange` listener calls `setCurrentRoute` again and re-fires when `defaultSiteEventId` loads.
    2. *Duplicated 2-call event navigation*: Callers across `HomePage`, `Navbar`, `SiteAdminPage`, and `App` manually pair `switchEvent(id)` + `setCurrentRoute(route, id)`.
    3. *Competing fallback selection & stale snapshot races*: `eventStore` and `App.tsx` independently resolve the fallback `eventId`; `eventStore.subscribeToEvent` and `teamStore.subscribeToTeams` lack stale-`eventId` generation guards (unlike `subscribePrivateConfig`) and import `services/firestore.ts` directly.
    4. *Uncleanable import-time side effects*: `connectionStore.ts` registers global `window` listeners and an 8-second `setInterval` at module import time with no teardown, leaking timers in tests.
  * **Deepening Direction:** Consolidate hash parsing/formatting, legacy `#captain → teams` mapping, fallback `eventId` resolution, and OAuth callback/return-hash recovery (absorbing `oauthState.ts`) into one pure `src/domain/navigation.ts` module with a single navigate action. Mirror ADR-0007's `AuthSessionGateway` with an `EventSession` seam + factory-created `eventStore`/`teamStore` (with generation guards and in-memory test adapter), and move `connectionStore`'s listeners/polling into an explicit `startConnectionMonitor()` returning an unsubscribe teardown called from `App.tsx`.
  * **Verification:** Unit tests for hash routing, OAuth callback recovery, fallback resolution, rapid event-switch snapshot race rejection, and clean connection monitor teardown, plus `npm run test` and `tsc -b`.

- [x] **Pass 2 Candidate #5: Add Submission Persistence Seam & Shared Live Revision Guard** (`Strong` · `ports & adapters` + `in-process` · Completes ADR-0002 & preserves ADR-0001)
  * **Files:** `src/domain/submission.ts`, `src/services/firestore.ts` (`saveTeamSubmission`, `moderateSubmission`, `syncTeamProgressFromSubmissions`, `recalculateAllEventProgress`), `src/features/board/SubmissionModal.tsx`, `src/features/admin/AdminPage.tsx`.
  * **Concrete Friction & Bugs:**
    1. *Untested concurrency & progress sync*: Unlike `roster.ts`, `boardEditor.ts`, and `authSession.ts`, `submission.ts` has no persistence seam; the create-vs-update race check, Firestore transaction commit, and post-commit **Team Progress** rebuild (~245 lines in `firestore.ts`) have zero unit tests.
    2. *Redundant reads during full recalculation*: `recalculateAllEventProgress` calls `syncTeamProgressFromSubmissions` per team, re-reading `board/tiles` and `config/main` on every iteration (`2T` reads instead of 2 shared reads).
    3. *Duplicated live conflict state machine*: `SubmissionModal.tsx` and `AdminPage.tsx` each maintain ~90 lines of parallel ref-based `loadedRevisionRef` / `isDirtyRef` / `remoteConflict` / `SubmissionConflictError` hydration and reload logic.
    4. *Minor ADR-0008 copy drift*: `AdminPage.tsx` and `SetupPage.tsx` access-denied messages still mention Site Admin permissions.
  * **Deepening Direction:** Add a two-adapter `SubmissionStore` seam (Firestore + in-memory) to `src/domain/submission.ts` owning transactional save, moderation, **Team Progress** sync, and shared-read `recalculateAllEventProgress`. Extract one pure live-snapshot reconciliation reducer + thin shared hook consumed by both `SubmissionModal` and `AdminPage`, and fix the stale Site Admin copy.
  * **Verification:** In-memory Vitest concurrency tests (player-vs-player, player-vs-mod, revision mismatch recovery, shared-read count assertion on recalculation, dirty vs clean snapshot reconciliation), plus `npm run test` and `tsc -b`.

- [x] **Pass 2 Candidate #6: Split `src/services/firestore.ts` into Domain Adapters** (`Worth exploring` · `ports & adapters` · Culminates ADR-0003/0005/0007/0008 — *run last*)
  * **Files:** `src/services/firestore.ts`, `src/stores/connectionStore.ts`, `src/features/dev/SandboxPage.tsx`.
  * **Concrete Friction & Bugs:**
    1. *Monolith & `services → stores` import cycle*: `firestore.ts` (1,507 lines, 34 exports) has 11+ duplicated `onSnapshot` wrappers directly calling `useConnectionStore.getState().recordSync()`, creating a dependency cycle back into `stores/` and pulling `connectionStore`'s import-time timers into any persistence import.
    2. *Duplicated roster transaction code*: `firestoreRosterAdapter.preRegisterAndAssignMember` and `assignUserToTeam` duplicate ~60 lines of pre-transaction hint reads and `runTransaction` team/captain updates.
    3. *Dead & dev-only exports on production surface*: Zero-caller `saveEventMeta`, 1-line pass-through `setActiveEventId`, and raw unvalidated writers (`saveTeam`, `saveEventMember`, `seedSubmissionsBatch`) used only by DEV-only `SandboxPage.tsx`.
  * **Deepening Direction:** Replace the `firestore.ts` monolith with focused domain adapter modules under `src/services/firestore/` (1:1 with the domain persistence seams) sharing one cycle-free `shared.ts` primitives module (`commitInChunks`, generic doc/query observer with injected/registered `onSync` callback). Deduplicate roster assignment transactions, isolate dev seeding primitives in `src/dev/seedFirestore.ts` (strictly behind `import.meta.env.DEV`), and delete dead pass-throughs that fail the deletion test.
  * **Verification:** Zero `services → stores` imports, zero dev-seed leakage in `dist/` production bundle, clean `npm run test`, `tsc -b`, and `vite build`.

### Phase 8: Deployment Automation
- [ ] Configure GitHub Actions workflow (`.github/workflows/deploy.yml`) for automated build and deploy on merge.

### Phase 9: Multi-Board Progression, Unified Conditions, Bonuses & Race Mode ([ADR-0010](./docs/adr/0010-multi-board-progression-conditions-and-adjustments.md))
- [x] **Milestone 1:** Schemas, Unified Condition Engine, Multi-Board & Bonus/Adjustment Scoring Core (`src/types/condition.ts`, `src/types/board.ts`, `src/domain/conditions.ts`, `src/domain/scoring.ts`, `src/domain/accessPolicy.ts`, unit tests — 245/245 passing)
- [x] **Milestone 2:** Firestore Security Rules (`firestore-rules-author`), Shared Progression Module (`functions/src/shared/progression.ts`), Firestore Adapters & Cloud Functions (`teamAccess/{teamId}` + `standings/summary` — 254/254 passing, `functions` & `vite build` clean)
- [x] **Milestone 3:** Moderation Hub Upgrades (`<HelpTip>` toggletip, audited `completedAt` datetime editor, Score Adjustments tab & manual board overrides — 257/257 passing, clean builds)
- [x] **Milestone 4:** Board Designer Multi-Board Strip, Unified `<ConditionBuilder>`, Bonus Tile Controls, 4-Level Scoreboard Visibility, 3 Scoring Modes & `<HelpTip>` Tooltips (259/259 passing, clean builds)
- [x] **Milestone 5:** Board Locked-Stage Preview, Header Breakdown Pill & Race / No-Points / Standings-Only Scoreboard (260/260 passing, clean `functions` & `vite build`)
- [x] **Dev QA Tooling:** Added 1-click **Multi-Board Race** preset (`seedMultiBoardRaceEvent` → `event_expedition_race_test`, using generic OSRS names & shared personas) in [`src/dev/seedFirestore.ts`](./src/dev/seedFirestore.ts) and interactive DEV-only **Local QA Smoke Checklist** ([`src/dev/smokeTestChecklist.ts`](./src/dev/smokeTestChecklist.ts), [`src/components/ui/DevQaChecklist.tsx`](./src/components/ui/DevQaChecklist.tsx)) synced between `#dev` and the bottom-left dev dock with `localStorage` persistence, UX ratings, notes, and 1-click Markdown export.

---

## 📌 Handoff Notes for Future Agent Sessions

### Current System State:
1. **Build & Tests:** All **228 / 228 Vitest unit tests** (24 test files) pass, `functions` (`firebase-functions@^6.6.0` + `tsc`) builds cleanly, `tsc -b` reports 0 errors, `vite build` bundles cleanly into `dist/` with zero dev-persona, dev-seeder, sandbox, or dev-log-dock leakage, and live Firebase Emulator smoke testing (`auth,firestore,functions`) passes end-to-end.
2. **Local Development Workflow:**
   * Terminal 1: `firebase emulators:start` (Auth `:9099`, Functions `:5001`, Firestore `:8080`, UI `:4000`).
   * Terminal 2: `npm run dev` (automatically connects to local emulators and enables the Dev Persona Switcher + Dev Sandbox Seeder).
3. **Production Deployment Notes:**
   * Configure `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET`, `DISCORD_REDIRECT_URI`, optional `DISCORD_GUILD_ID`, and initial `ADMIN_DISCORD_IDS` in Cloud Functions environment config, plus `VITE_DISCORD_CLIENT_ID` in `.env` before deploying.
4. **Architecture Deepening (All 7 Candidates Complete — 2026-12-24):**
   * **Candidate 1 (Scoring Engine):** Consolidated all scoring, tie-breaker, chart series, `uid`-keyed MVP Credit, and activity feed derivation into [`src/domain/scoring.ts`](./src/domain/scoring.ts), dropped `events/{eventId}/summary/leaderboard`, added [`GLOSSARY.md`](./GLOSSARY.md) and [`docs/adr/0001-per-team-progress-read-model.md`](./docs/adr/0001-per-team-progress-read-model.md).
   * **Candidate 2 (Submission & Moderation Workflow):** Extracted pure workflow module [`src/domain/submission.ts`](./src/domain/submission.ts) owning evidence validation, contributor resolution, state transitions, two-category `needs_action` Completion Time policy (`keep` vs `reset`), `CompletedAt` audit diffs, optimistic revision tokens, self-team review detection, and queue filtering/sorting. Wrapped `saveTeamSubmission` and `moderateSubmission` in Firestore `runTransaction` with `SubmissionConflictError`, added live 1-doc sync (`subscribeTeamTileSubmission`) + dirty-guard conflict banners to `SubmissionModal` and `AdminPage`, added self-team review warning, removed dead legacy wrappers (`reviewSubmission`, `createSubmission`, `submitTile`), hardened `firestore.rules` (and removed dead `summary` rule + legacy write statuses), added [`docs/adr/0002-submission-moderation-workflow-and-concurrency.md`](./docs/adr/0002-submission-moderation-workflow-and-concurrency.md).
   * **Candidate 3 (Board Editor Engine):** Extracted pure isolated draft engine [`src/domain/boardEditor.ts`](./src/domain/boardEditor.ts) owning `STARTER_TEMPLATE_TILES`, undo/redo history (40-cap, cross-event safe), bounds & aspect-ratio math, prerequisite graph integrity (delete pruning, self-ref/cycle prevention, post-import diagnostics), Level 1/3 style commands, unified Zod-validated board import/export (2.0 JSON full/partial, Legacy 1.0 JSON/CSV), and `BoardPersistenceAdapter` (+ in-memory adapter). Implemented atomic `writeBatch` `saveBoardAtomically` and 450-op chunked `importLegacySubmissionsBatch` / `seedSubmissionsBatch` in [`src/services/firestore.ts`](./src/services/firestore.ts), removed `STARTER_TEMPLATE_TILES` / `updateLocalConfig` / `loadStarterTemplate` from `eventStore.ts`, removed all raw Firestore/converter imports from `SetupPage` and `SandboxPage`, split `SetupPage` into `useBoardEditor.ts` + 4 tab components (`EventRulesTab`, `TileEditorTab`, `StatusStylesTab`, `ImportExportTab`) with offline pause, event-switch/unmount flush, `beforeunload` guard, and remote-conflict banner, added [`docs/adr/0003-board-editor-engine-and-persistence-seam.md`](./docs/adr/0003-board-editor-engine-and-persistence-seam.md).
   * **Candidate 4 (Event Access Policy):** Centralized all role, visibility, censorship, setup-mode, fair-play, archive, and offline write guards into pure [`src/domain/accessPolicy.ts`](./src/domain/accessPolicy.ts) + [`src/hooks/useEventAccessPolicy.ts`](./src/hooks/useEventAccessPolicy.ts) across all 8 UI callers and `EventRulesTab`. Enforced strict Admin-only God View (Event Mods focus on Review Queue and experience Board/Scoreboard as normal players), removed duplicate God-View toggle from `AdminPage`, folded `canEditTeamSubmission` into `policy.submission.canEdit` with no cross-team Board submission edits, closed the Scoreboard Fair-Play censor leak, unified Scoreboard visibility on `enableOverviewPage`, activated all 3 `adminPrivateViewPolicy` modes with an `EventRulesTab` selector, enforced uniform read-only archived UI and offline direct-write gating, hid `draft` events from logged-out spectators in the switcher, added [`docs/adr/0004-centralized-event-access-policy.md`](./docs/adr/0004-centralized-event-access-policy.md).
   * **Candidate 5 (Identity, Roster Sync & 10×10 Team Branding):** Created zero-dependency cross-tier [`functions/src/shared/identity.ts`](./functions/src/shared/identity.ts) (re-exported via [`src/domain/identity.ts`](./src/domain/identity.ts)) powering per-event Discord guild nicknames/avatars (`discordGuildProfiles`), `displayNamePreference` (`'discord' | 'admin'`), and per-event `adminName` + `forceAdminName`. Removed player self-set RSN overrides, first-login RSN modal, and legacy `preJoinName`/`isNameLocked` fields; added **Refresh Discord Profile** (`prompt=none` OAuth re-auth) in `Navbar` and always request `identify guilds.members.read`. Added Cloud Functions Firestore triggers [`functions/src/sync.ts`](./functions/src/sync.ts) (`onUserProfileUpdated`, `onEventConfigUpdated`) skipping archived events, and removed silent client-side member/team sync from `updateUserSiteProfile`. Extracted deep [`src/domain/roster.ts`](./src/domain/roster.ts) with `RosterStoreAdapter` + in-memory adapter and Firestore `runTransaction` / chunked `writeBatch` adapter. Created [`src/domain/teamColors.ts`](./src/domain/teamColors.ts) (10-color palette = 100 unique ordered pairs, non-selectable unassigned gray with cycling trim, transactional conflict check, deterministic legacy import assignment) and [`src/components/ui/TeamSwatch.tsx`](./src/components/ui/TeamSwatch.tsx). Replaced `CaptainPage` with branding-only-for-Captains [`src/features/teams/TeamsPage.tsx`](./src/features/teams/TeamsPage.tsx), restricted `UsersPage` to Admins only with inline event Admin Name & Force controls, updated `firestore.rules` via `firestore-rules-author`, added Board team banners + Scoreboard dual-tone dashed SVG lines/icons, added **Admin Name** & **Team Colorway** to [`GLOSSARY.md`](./GLOSSARY.md), added [`docs/adr/0005-identity-roster-sync-and-team-branding.md`](./docs/adr/0005-identity-roster-sync-and-team-branding.md), and expanded tests to **120 / 120 passing** across 16 files (`tests/identity.test.ts`, `tests/teamColors.test.ts`, `tests/roster.test.ts`).
   * **Candidate 6 (Canonical Status & Tile Style Resolution):** Replaced `src/utils/styles.ts` and all 5 divergent status alias tables with pure deep domain module [`src/domain/tileStyle.ts`](./src/domain/tileStyle.ts) (strictly type-only imports from `../types`, zero runtime circularity) exporting canonical status tuples (`CANONICAL_TILE_STATUSES`, `CANONICAL_SUBMISSION_STATUSES`, UI order lists), `TILE_STATUS_META`, `OVERRIDE_PROPERTY_KEYS`, `NUMERIC_STYLE_KEYS`, case-/separator-insensitive normalizers (`normalizeTileStatus`, `normalizeSubmissionStatus`, `resolveLegacySubmissionStatus`), eager map canonicalizers (`normalizeStatusStylesMap`, `normalizeTileOverridesMap` dropping unknown keys, merging canonical over alias, normalizing shapes/booleans/units like `"201deg"` → `201`), defensive `getStatusStyleDefinition` / `resolveTileStyle` / `getConfigDefaultShape`, and board-wide shape operations (`applyConfigShapeBackfill`, `applyShapeToBoardStylesAndTiles`). Wired all Zod schemas (`team.ts`, `submission.ts`, `event.ts`, `tile.ts`), `prerequisites.ts`, `legacyMigration.ts`, `boardEditor.ts`, `SvgTile.tsx`, `StatusStylesTab.tsx`, `TileEditorTab.tsx`, `SetupPage.tsx`, `BoardPage.tsx`, and `AdminPage.tsx` directly to `src/domain/tileStyle.ts`. Preserved all 12 Level 3 per-tile overrides and 3-tier shape precedence, added [`docs/adr/0006-canonical-status-and-tile-style-resolution.md`](./docs/adr/0006-canonical-status-and-tile-style-resolution.md), updated [`tests/migration.test.ts`](./tests/migration.test.ts) & [`tests/moderationAndDesigner.test.ts`](./tests/moderationAndDesigner.test.ts), and added [`tests/tileStyle.test.ts`](./tests/tileStyle.test.ts) (**130 / 130 passing** across 17 files).
   * **Candidate 7 (Auth Session Seam, Dev Persona Isolation, Strict Converters & Dead Pass-Through Pruning):** Created pure [`src/domain/authSession.ts`](./src/domain/authSession.ts) defining `AuthSessionGateway` (`AuthSessionIdentity` instead of Firebase `User`), `DevSignInPayload`, `buildFallbackUserProfile`, and `createInMemoryAuthGateway()` (failure injection, call log, listener counts). Implemented `firebaseAuthGateway` in [`src/services/auth.ts`](./src/services/auth.ts) and refactored [`src/stores/authStore.ts`](./src/stores/authStore.ts) into `createAuthStore(gateway)` with closure-scoped listener cleanup, session-generation race guards, optimistic `togglePrivilegedViewMode` rollback (`Promise<boolean>`), `refreshDiscordProfile` error recording, single `signInAsDevUser` action, and zero `isTestEnv()` branches or Firebase imports. Isolated `DEV_PERSONAS`, `MockPersonaKey`, `DevPersonaConfig`, `findDevPersonaByUid`, and `buildDevPersonaSignInPayload` into [`src/dev/personas.ts`](./src/dev/personas.ts) (dropping `MOCK_PERSONAS`) and lazy-loaded `DevPersonaControl` ([`Navbar.tsx`](./src/components/layout/Navbar.tsx)) & `SandboxPage` ([`App.tsx`](./src/App.tsx)) behind `import.meta.env.DEV` (verified 0 matches in `dist/assets/*.js`). Pruned dead zero-caller pass-throughs across [`src/services/firestore.ts`](./src/services/firestore.ts), [`src/stores/eventStore.ts`](./src/stores/eventStore.ts), [`src/stores/teamStore.ts`](./src/stores/teamStore.ts), and `authStore.ts` (unifying `subscribeTeams`, un-exporting internal-only helpers and `*Converter` constants). Hardened [`src/services/converters.ts`](./src/services/converters.ts) with zero `any` types and fail-fast `FirestoreSchemaError` throws on both `toFirestore` and `fromFirestore`. Rewrote [`tests/authStore.test.ts`](./tests/authStore.test.ts) against `createInMemoryAuthGateway`, expanded [`tests/scoreboardAndConverters.test.ts`](./tests/scoreboardAndConverters.test.ts) for strict converter errors, added [`docs/adr/0007-auth-session-seam-and-persistence-pruning.md`](./docs/adr/0007-auth-session-seam-and-persistence-pruning.md), and confirmed **133 / 133 passing** across 17 files.
   * All 7 Pass 1 architecture review candidates are complete; **Architecture Deepening — Pass 2 Candidate #1** is complete (see note 7 below); `#2 → #6` remain queued, followed by Phase 8 (GitHub Actions CI/CD Pipeline).
5. **Events Home Page, Site Admin Hub, RBAC Decoupling & Spoiler-Safe Previews (2026-12-25):**
   * Added Events Directory Home (`src/features/home/HomePage.tsx`), Site Admin Hub (`src/features/siteAdmin/SiteAdminPage.tsx`), pure directory module (`src/domain/eventDirectory.ts`, later folded into `src/domain/eventLifecycle.ts`), and adaptive `Navbar` / `#event/<id>/<route>` routing (`src/App.tsx`, `src/stores/uiStore.ts`).
   * Decoupled `isSiteAdmin` from `isEventAdmin` across `src/types/user.ts`, `src/domain/accessPolicy.ts`, `firestore.rules`, and DEV `personas.ts` / `SandboxPage.tsx`.
   * Removed Multi-Event Manager from Board Designer and `Site Admin` column from `UsersPage`; moved Event Lifecycle (`draft`/`active`/`archived` + `isHiddenFromHome`) and `description` / `coverImageUrl` / `censoredBoardImageUrl` into `EventRulesTab`.
   * Protected `boardImageUrl` in staff-only `events/{eventId}/config/private` while `draft`, `setupModeEnabled`, or `censorTilesBeforeEvent` is active; added `tests/eventDirectory.test.ts` (later replaced by `tests/eventLifecycle.test.ts`) and [`docs/adr/0008-events-home-site-admin-decoupling-and-spoiler-safe-previews.md`](./docs/adr/0008-events-home-site-admin-decoupling-and-spoiler-safe-previews.md).
6. **Pre-Deploy Hardening (2026-12-25):**
   * Fixed [`storage.rules`](./storage.rules) to a valid Storage Rules v2 lock-down (`allow read, write: if false;`).
   * Added Discord OAuth CSRF `state` verification and post-login hash route preservation (`src/domain/oauthState.ts`, `src/services/auth.ts`, `src/App.tsx`, `tests/oauthState.test.ts`).
   * Modernized `.github/workflows/firebase-hosting-merge.example.txt` and `firebase-hosting-pull-request.example.txt` for the 2.0 Vite build/test pipeline (kept as `.example.txt` until Phase 8 activation).
   * Latest verification: `tsc -b` 0 errors, **151 / 151 Vitest tests passing** across 19 files, clean Vite production build.
7. **Pass 2 Candidate #1 — Collapse Event Lifecycle & Spoiler-Safe Projection (2026-12-25):**
   * Consolidated `eventDirectory.ts`, `DEFAULT_BASE_CONFIG`, spoiler-safe `EventMeta` / `config/main` / `config/private` projection, board background URL resolution, fallback Featured Event selection, ordered lifecycle transitions, full draft purge, and unified staff/site-admin orchestration into deep module [`src/domain/eventLifecycle.ts`](./src/domain/eventLifecycle.ts) over a two-adapter `EventLifecycleStore` seam (Firestore + rule-checking in-memory adapter).
   * Fixed `active → draft` data loss (backfills `config/private` before stripping `config/main.boardImageUrl`), `draft/censored → archived` write order & stale flags (clears `setupModeEnabled`/`censorTilesBeforeEvent` and restores `config/main.boardImageUrl` before archiving), `archived → archived` 4-key-only updates, and `deleteDraftEvent` orphan cleanup (`submissions` + orphaned `progress` + `config/app.activeEventId` fallback).
   * Updated `firestore.rules` (via `firestore-rules-author`) to grant `isSiteAdmin() && isEventDraft(eventId)` read access on draft `submissions` and `progress` for full client-side draft purge while keeping `board/tiles` and `config/private` staff-only.
   * Split `SiteAdminPage.tsx` into policy-guarded tabs/modal (`SiteEventsTab`, `SiteAdminsTab`, `SiteSettingsTab`, `EventStaffModal`) consuming `useEventAccessPolicy()`, pruned dead/pass-through exports (`saveEventMeta`, `setActiveEventId`, `updateAppRegistry`, `removeEventStaffRole`), fixed stale ADR-0008 copy in `SetupPage`/`EventRulesTab`, added **Spoiler-Protected Board** & **Featured Event** to [`GLOSSARY.md`](./GLOSSARY.md), and updated [ADR-0008](./docs/adr/0008-events-home-site-admin-decoupling-and-spoiler-safe-previews.md).
   * Replaced `tests/eventDirectory.test.ts` with [`tests/eventLifecycle.test.ts`](./tests/eventLifecycle.test.ts) (18 tests) and added a playing non-staff Site Admin Fair-Play test in [`tests/accessPolicy.test.ts`](./tests/accessPolicy.test.ts) (**164 / 164 passing** across 19 files).
8. **Pass 2 Candidate #2 — Unify Multi-File Board Import & Legacy Migration (2026-12-25):**
   * Extracted deep, zero-`any`, Zod-validated module [`src/domain/boardImport.ts`](./src/domain/boardImport.ts) owning format classification, ordering (`Config → Tiles → Submissions`), legacy 1.0 JSON/CSV conversion, Modern 2.0 import/export, merged multi-file submission imports, and upfront fail-fast `executeBoardImportBatch` execution over ADR-0003's existing `BoardPersistenceAdapter` seam (zero new adapters; strictly one-way runtime dependency `boardImport` → `boardEditor`).
   * Deleted `src/utils/legacyMigration.ts` (including dead `isBoardConfigObject`, shallow `parseLegacyStyles`, stale UI-section errors, and all `any` types); moved `rescaleTilesToVirtualHeight` into [`src/domain/boardEditor.ts`](./src/domain/boardEditor.ts) and replaced `import_board` with atomic `apply_imported_board` (one undo snapshot per batch).
   * Fixed redundant score recalculation on config-only 2.0 imports (`recalculateEventProgress` now runs only when `submissionItems.length === 0 && (hasTiles || scoreOnVerifiedOnlyChanged)`), aligned `tileOrder`-only JSON classification, enforced all-or-nothing offline rejection for batches containing submissions, computed prerequisite diagnostics against the final merged board, and surfaced `boardSaved: true` on mid-write failures after `saveBoard`.
   * Shrunk [`src/features/setup/useBoardEditor.ts`](./src/features/setup/useBoardEditor.ts) into a thin wrapper and updated [`src/features/setup/ImportExportTab.tsx`](./src/features/setup/ImportExportTab.tsx) to pass pre-classified items without re-classification.
   * Added **Legacy Account** to [`GLOSSARY.md`](./GLOSSARY.md), updated [ADR-0003](./docs/adr/0003-board-editor-engine-and-persistence-seam.md), migrated [`tests/migration.test.ts`](./tests/migration.test.ts) to the public `boardImport` interface, and added [`tests/boardImport.test.ts`](./tests/boardImport.test.ts) covering the full multi-file pipeline (**174 / 174 passing** across 20 files, `tsc -b` 0 errors, clean `vite build`).
9. **Pass 2 Candidate #3 — Deepen Cloud Functions Auth & Identity Fan-Out (2026-12-25):**
   * Extracted Firebase-free deep core [`functions/src/core/authIdentity.ts`](./functions/src/core/authIdentity.ts) owning `AuthCoreError`, shared `assembleUserProfile`, key-order-independent `hasUserIdentityChanged`, `exchangeDiscordCode`, `devSignInAsPersona` (with unified `DISCORD_GUILD_ID` fallback & permissive custom dev IDs), and two-wave batched `handleUserProfileUpdated` / `handleEventConfigUpdated` fan-out behind two seams: `DiscordOAuthAdapter` ([`functions/src/adapters/discordOAuth.ts`](./functions/src/adapters/discordOAuth.ts)) and `ServerAuthStore` ([`functions/src/adapters/firebaseAdmin.ts`](./functions/src/adapters/firebaseAdmin.ts)).
   * Eliminated double cross-event fan-out on login and dev sign-in (`onUserProfileUpdated` is now the single authority; `isLegacyAccount` short-circuited; archived events skipped before reading `config/main` or `teams`), replaced serial N+1 team reads with 450-chunked batched `getAll` reads, and distinguished transient Discord guild errors (`429`/`5xx`/network → preserve cached entry) from `403`/`404` (`not_member` → remove) while pruning inactive guilds.
   * Collapsed [`functions/src/auth.ts`](./functions/src/auth.ts), [`functions/src/devAuth.ts`](./functions/src/devAuth.ts), and [`functions/src/sync.ts`](./functions/src/sync.ts) into thin transport handlers with zero cross-imports.
   * Updated [ADR-0005](./docs/adr/0005-identity-roster-sync-and-team-branding.md) (left `GLOSSARY.md` unchanged), added [`tests/functionsAuthSync.test.ts`](./tests/functionsAuthSync.test.ts) covering all 4 Cloud Functions' core flows + `fetch` adapter classification (**188 / 188 passing** across 21 files).
10. **Pass 2 Candidate #4 — Consolidate Navigation, Hash Routing & Event Session (2026-12-25):**
    * Created pure DOM-free [`src/domain/navigation.ts`](./src/domain/navigation.ts) owning route parsing/formatting, legacy `#captain → teams`, document title formatting, **Featured Event**-aligned `resolveFallbackEventId`, and OAuth callback/CSRF state verification (`resolveOAuthCallback`); deleted `src/domain/oauthState.ts` and updated [`src/services/auth.ts`](./src/services/auth.ts).
    * Made [`src/stores/uiStore.ts`](./src/stores/uiStore.ts) pure state (tracking `pendingBareRoute`) and created coordinator [`src/stores/navigation.ts`](./src/stores/navigation.ts) (`createNavigationController`, `navigate`, `applyParsedLocation`, `syncLocationToStores`, `resolvePendingBareRoute`) using `pushState` for user navigation and `replaceState` for canonicalization/OAuth cleanup. Refactored `App.tsx`, `Navbar.tsx`, `HomePage.tsx`, `BoardPage.tsx`, `ScoreboardPage.tsx`, `SiteAdminPage.tsx`, and `SiteEventsTab.tsx` onto `navigate` (preserving `SandboxPage`'s in-place `switchEvent`).
    * Deferred bare event URL resolution (`#board`, `#overview`, `#captain`) until both `isRegistrySettled` and `isEventsSettled` settle (on snapshot or error), rendering a clean loading placeholder and gating event-scoped subscriptions until resolved; explicit `#event/<id>/<route>` URLs stay untouched.
    * Added `EventSessionGateway` seam + `createInMemoryEventSessionGateway` in [`src/domain/eventSession.ts`](./src/domain/eventSession.ts) and `firestoreEventSessionGateway` in [`src/services/eventSession.ts`](./src/services/eventSession.ts). Converted `eventStore` and `teamStore` into `createEventStore(gateway, hooks)` and `createTeamStore(gateway)` with monotonic generation guards across all subscriptions, clean config reset on `switchEvent`, and injected `onConnectionChange` / `shouldSuppressAutoSelect` hooks.
    * Refactored [`src/stores/connectionStore.ts`](./src/stores/connectionStore.ts) into `createConnectionStore(deps)` with zero import-time listeners/timers, pruned dead `hasBoardLoaded`/`setHasBoardLoaded` state, and added reference-counted, idempotent `startConnectionMonitor()` (wired in `App.tsx` root `useEffect`) aborting in-flight health probes on final teardown.
    * Added [`docs/adr/0009-navigation-and-event-session-seam.md`](./docs/adr/0009-navigation-and-event-session-seam.md) (left `GLOSSARY.md` unchanged), replaced `tests/oauthState.test.ts` with [`tests/navigation.test.ts`](./tests/navigation.test.ts), and added [`tests/eventSession.test.ts`](./tests/eventSession.test.ts) & [`tests/connectionStore.test.ts`](./tests/connectionStore.test.ts) (**207 / 207 passing** across 23 files, `tsc -b` 0 errors, clean `vite build`).
11. **Pass 2 Candidate #5 — Add Submission Persistence Seam & Shared Live Revision Guard (2026-12-25):**
    * Added narrow 6-method `SubmissionStore` persistence seam (`findActiveTeamTileSubmission`, `transactSubmission`, `listActiveSubmissions`, `getBoardScoringContext`, `listTeamIds`, `saveTeamProgress`), `createSubmissionService(store, options?)`, and `createInMemorySubmissionStore(initial?)` (with read/write counters and `setBeforeTransactionHook`) to [`src/domain/submission.ts`](./src/domain/submission.ts), pruning the unused `existingSubmission` parameter from `saveTeamSubmission`.
    * Updated `recalculateAllEventProgress` to short-circuit on 0 teams, share 1 `board/tiles` + `config/main` read context and 1 event-wide active-submissions query, and write all **Team Progress** docs in a single chunked batch; single-team `saveTeamSubmission` / `moderateSubmission` continue using team-scoped queries to match `firestore.rules`.
    * Implemented `firestoreSubmissionStore` in [`src/services/firestore.ts`](./src/services/firestore.ts) with hoisted `export async function` wrappers (`saveTeamSubmission`, `moderateSubmission`, `recalculateAllEventProgress`) and pruned redundant inline imports/helpers.
    * Added pure Live Revision Guard reducer (`createInitialLiveSubmissionGuardState`, `reduceLiveSubmissionGuard`) in [`src/domain/submission.ts`](./src/domain/submission.ts) and thin shared hook [`src/hooks/useLiveSubmissionGuard.ts`](./src/hooks/useLiveSubmissionGuard.ts). Refactored [`SubmissionModal.tsx`](./src/features/board/SubmissionModal.tsx) (`allow_empty` mode) and [`AdminPage.tsx`](./src/features/admin/AdminPage.tsx) (`require_existing` mode, keeping open review modal with non-destructive remote-archival banner & disabled actions while suppressing self-archive latency flash).
    * Fixed stale ADR-0008 Site Admin copy in [`AdminPage.tsx`](./src/features/admin/AdminPage.tsx) and [`TeamsPage.tsx`](./src/features/teams/TeamsPage.tsx), updated [ADR-0002](./docs/adr/0002-submission-moderation-workflow-and-concurrency.md) in place (left `GLOSSARY.md` unchanged), and expanded [`tests/submission.test.ts`](./tests/submission.test.ts) with 11 new concurrency, shared-read, and live-guard tests (**218 / 218 passing** across 23 files).
12. **Pass 2 Candidate #6 — Split `src/services/firestore.ts` into Domain Adapters (2026-12-25):**
    * Replaced the `src/services/firestore.ts` monolith, pass-through `src/services/eventSession.ts`, and dead `src/services/index.ts` barrel with 6 focused modules under `src/services/firestore/`: cycle-free [`shared.ts`](./src/services/firestore/shared.ts) (`FIRESTORE_BATCH_LIMIT`, `commitInChunks`, `observeDoc`, `observeQuery`, `registerFirestoreSyncListener`), [`eventSession.ts`](./src/services/firestore/eventSession.ts), [`eventLifecycle.ts`](./src/services/firestore/eventLifecycle.ts), [`submission.ts`](./src/services/firestore/submission.ts), [`board.ts`](./src/services/firestore/board.ts), and [`roster.ts`](./src/services/firestore/roster.ts) (deduplicating `runTeamAssignmentTransaction` across `preRegisterAndAssignMember` and `assignUserToTeam`).
    * Eliminated the `services → stores` import cycle in both `src/services/firestore/*` and [`src/services/auth.ts`](./src/services/auth.ts) by routing snapshot sync telemetry through `registerFirestoreSyncListener`, wired into `startConnectionMonitor()` in [`src/stores/connectionStore.ts`](./src/stores/connectionStore.ts) (with injectable `registerSyncListener` dep and clean teardown).
    * Extracted guarded DEV-only raw writers (`seedTeam`, `seedEventMember`, `seedSubmissionsBatch`) and `seedFullTestDatabase(...)` into [`src/dev/seedFirestore.ts`](./src/dev/seedFirestore.ts), slimming [`src/features/dev/SandboxPage.tsx`](./src/features/dev/SandboxPage.tsx) and removing all `catch (err: any)` casts.
    * Added [`tests/firestorePrimitives.test.ts`](./tests/firestorePrimitives.test.ts) (chunking boundaries, sync listener registry, `observeDoc`/`observeQuery`, static architectural guardrails asserting zero `stores/` or `dev/` imports in `src/services/` and absence of deleted monolith files) and sync-listener lifecycle test in [`tests/connectionStore.test.ts`](./tests/connectionStore.test.ts) (**228 / 228 passing** across 24 files, `tsc -b` 0 errors, `functions` build clean, `vite build` clean with 0 dev leaks). All **6/6 Pass 2 Architecture Deepening** candidates are complete.
13. **Route-Level Code Splitting & Vendor Chunking (2026-12-25):**
    * Lazy-loaded all 5 staff/management hubs (`SiteAdminPage`, `AdminPage`, `TeamsPage`, `UsersPage`, `SetupPage`) in [`src/App.tsx`](./src/App.tsx) via `React.lazy`, keeping `HomePage`, `BoardPage`, and `ScoreboardPage` eager for instant player/spectator navigation.
    * Added shared `RoutePlaceholder` (for both `pendingBareRoute` and `<React.Suspense>`) and keyed `RouteErrorBoundary` in `src/App.tsx` so chunk-load failures keep Navbar/Footer intact with a Reload Page action.
    * Added cross-platform `manualChunks` in [`vite.config.ts`](./vite.config.ts) (`vendor-firebase`, `vendor-react`, `vendor-zod`).
    * Main entry chunk dropped from **1,160.32 kB (297.88 kB gzip)** to **194.43 kB (55.81 kB gzip)** alongside async route chunks (`SetupPage` 99.54 kB, `SiteAdminPage` 26.60 kB, `AdminPage` 20.26 kB, `TeamsPage` 17.13 kB, `UsersPage` 14.67 kB) and cacheable vendor chunks (`vendor-firebase` 583.46 kB, `vendor-react` 142.98 kB, `vendor-zod` 54.29 kB), with 0 circular warnings and 0 dev/seeder leaks across all 15 emitted JS chunks. Next up: **Phase 8 (GitHub Actions CI/CD Pipeline)**.
