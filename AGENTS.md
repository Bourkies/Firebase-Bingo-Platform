# AI Agent Operating Guidelines & Architecture Standards

> **Project:** Firebase Bingo Platform (Modern SPA & Discord-First Architecture)  
> **Repository Root:** `Firebase-Bingo-Platform`  
> **Status Tracker:** See [`PROJECT_STATUS.md`](./PROJECT_STATUS.md) for active sprint tasks.  
> **Legacy Archive:** Historical code and reference algorithms are stored in [`_legacy_archive/`](./_legacy_archive/).

---

## 1. Project Overview & Architecture Vision

This repository is an interactive RuneScape / Discord Community Bingo Platform. It allows communities to run bingo events with custom board layouts, dynamic tile prerequisites, live scoreboards, and admin submission review queues.

### Core Tech Stack
* **Framework:** React (TypeScript) + Vite
* **State Management:** Zustand (centralized stores with strict subscriber lifecycle)
* **Styling & Aesthetics:** Modern Dark/Light theme with CSS Variables / Vanilla CSS (RuneScape / gaming aesthetic with smooth hover animations and glowing borders)
* **Tile Rendering:** Scalable **SVG Polygon Engine** (crisp 360° borders for Rectangles, Triangles, Hexagons, and Custom Polygons)
* **Backend / Database:** Cloud Firestore + Firebase Authentication + Firebase Cloud Functions
* **Hosting:** Firebase Hosting (100% static client bundle in `dist/`)
* **Identity:** Discord OAuth2 via Firebase Custom Token (`discord_<id>`)
* **Testing:** Vitest (unit tests) + Firebase Emulator Suite (local rules & integration testing)

---

## 2. Directory Structure Conventions

```
Firebase-Bingo-Platform/
├── .github/workflows/          # CI/CD deployment pipelines
├── _legacy_archive/            # Read-only reference of previous multi-page implementation
├── functions/                  # Firebase Cloud Functions (Discord OAuth, progression sync, Postimg resolver & emulator dev auth)
│   ├── src/
│   │   ├── adapters/           # Admin SDK persistence adapters
│   │   ├── core/               # Pure Firebase-free Cloud Functions cores (auth, progressionSync, imageUrlResolver, osrsWikiLookup)
│   │   ├── shared/             # Zero-dependency progression & ranking engine shared with React client (`progression.ts`)
│   │   ├── auth.ts             # Discord OAuth code exchange & custom token generator
│   │   ├── devAuth.ts          # Emulator-only devSignInAsPersona custom token helper
│   │   ├── imageResolver.ts    # SSRF-safe resolveBoardImageUrl callable (Postimg full-res + preview)
│   │   ├── wikiLookup.ts       # SSRF-safe cached lookupOsrsWikiIcon callable (OSRS Wiki search & File: thumbnails)
│   │   ├── progression.ts      # Firestore triggers for teamAccess & spoiler-free standings/summary
│   │   └── index.ts
│   └── package.json
├── src/
│   ├── assets/                 # Icons, default board backgrounds, branding
│   ├── components/             # Reusable UI components
│   │   ├── ui/                 # Buttons, inputs, modals (`RulesDocModal`, `TypedConfirmModal`), toast, persona switcher, dev log dock
│   │   ├── board/              # Virtual resolution canvas, SVG tile renderer, Markdown description renderer, TileIdentityEmblem, tooltips & zoom controls
│   │   ├── scoreboard/         # Zoomable progress chart, floating chart/team tooltips & clickable full Team Scorecard modal
│   │   ├── teams/              # Responsive TeamBanner (3.6:1–6.8:1 cqi fluid banner) & interactive TeamImageCropEditor (icon crop + independent Narrow/Wide banner framing)
│   │   └── layout/             # Responsive Navbar (B4 measured 1↔2-row desktop + <1024px auto-hide mobile bar & <dialog> drawer), ViewAsControls, connection ribbon, footer, page shells
│   ├── dev/                    # DEV-only emulator personas, Standard/Multi-Board seeders & QA checklist (isolated from prod bundle)
│   ├── domain/                 # Pure in-process domain modules (scoring, submission, roster, board, eventCheckpoint, lifecycle, navigation, progressReset)
│   ├── features/               # Feature-specific pages & modules
│   │   ├── home/               # Events Directory landing page (`#` / `#home`)
│   │   ├── siteAdmin/          # Global Site Admin hub (`#site-admin`)
│   │   ├── board/              # Board view, submission modal, tile info dialog & lightbox
│   │   ├── scoreboard/         # Leaderboard table, tie-breaker display, points graph, clickable team scorecards
│   │   ├── admin/              # Moderation review queue, archived viewer, approval modal, score adjustments, audit diffs
│   │   ├── teams/              # Team branding, searchable event-aware rosters, Voted MVPs, typed-confirm reset/delete
│   │   ├── users/              # Pre-join registration, event roles, site-wide name overrides
│   │   ├── setup/              # Visual board designer, Scoring tab, Rules doc config, Draft Danger Zone reset & import/export
│   │   └── dev/                # Dev sandbox, seeder tools, custom dev account creator
│   ├── services/               # Firebase SDK init, Zod converters, auth gateway & Firestore adapters
│   │   ├── firestore/          # Cycle-free shared primitives + domain adapters (adjustments, board, checkpoint, eventLifecycle, eventSession, progressReset, roster, submission)
│   │   ├── auth.ts             # Firebase Auth / Discord OAuth / Cloud Functions gateway
│   │   ├── converters.ts       # Strict Zod-validated FirestoreDataConverters
│   │   ├── imageResolver.ts    # Client wrapper & pure parser for Postimg URLs
│   │   ├── wikiLookup.ts       # Cached OSRS Wiki icon lookup & Postimg low-res icon resolver
│   │   └── firebase.ts         # Firebase app, Auth, Firestore (offline cache + auto-detect long-polling), Functions init
│   ├── stores/                 # Zustand stores (authStore, connectionStore, eventStore, teamStore, uiStore, usersStore)
│   ├── types/                  # TypeScript interfaces & Zod validation schemas
│   ├── utils/                  # Prerequisite graph math, SVG geometry, safe tile Markdown, tileIconStamp, Rules embed resolver, mobileNavbar helpers, board image LRU cache, auto-versioning & dev log capture
│   ├── App.tsx                 # Client-side router & provider shell
│   ├── main.tsx                # App entrypoint
│   └── index.css               # Design tokens, CSS custom properties, base reset
├── tests/                      # Automated Vitest test suites & Firestore rule tests
├── docs/adr/                   # Architecture Decision Records
├── GLOSSARY.md                 # Shared domain terminology
├── AGENTS.md                   # This instruction file
├── PROJECT_STATUS.md           # Active phase & task tracking matrix
├── README.md                   # Getting started & deployment documentation
├── firestore.rules             # Firestore security rules
├── storage.rules               # Storage security rules (if applicable)
└── firebase.json               # Firebase emulators & hosting config
```

---

## 3. Critical Architectural Rules for AI Agents

### Rule 1: Zero-Waste Firestore Read/Write Pattern
To avoid high Firestore read costs during live events:
1. **Never read individual tile documents for public spectators.** All board tile positions and metadata must be bundled in `events/{eventId}/board/tiles` (1 read per board load).
2. **Never query the submissions collection on public pages.** Public scoreboards must read the cached team progress map in `events/{eventId}/progress/{teamId}` (per [`docs/adr/0001-per-team-progress-read-model.md`](./docs/adr/0001-per-team-progress-read-model.md)). Do not maintain a separate `summary/leaderboard` document on the submission hot path.
3. **Always Clean Up Listeners on Component Unmount.** Any component attaching an `onSnapshot` listener must return an unsubscribe function inside `useEffect`.
4. **Offline Caching & Ad-Blocker Resilience:** Always initialize Firestore with `persistentLocalCache({ tabManager: persistentMultipleTabManager() })` and `experimentalAutoDetectLongPolling: true`.

### Rule 2: Identity, Discord Linking & Multi-Event Roles
* Real Discord users in Firestore are identified by their snowflake ID: `users/discord_{discordId}` (Firebase Auth UID is `discord_{discordId}`).
* Imported historical players without Discord IDs use unclaimable `users/legacy_{slug}` accounts (`isLegacyAccount: true`).
* **Global profile (`users/{uid}`):** stores `isSiteAdmin`, `hasLoggedIn`, `isLegacyAccount`, `discordUsername`, `discordDisplayName`, `discordGuildProfiles` (per-guild nickname & avatar), `avatarUrl`, `displayName`, and `privilegedViewMode` (`'competitor' | 'god_view'`). Site Admin is decoupled from per-event staff roles (ADR-0008).
* **Per-event membership (`events/{eventId}/members/{uid}`):** stores `role` (`'event_admin' | 'event_mod' | 'player'`), `teamId`, `isCaptain`, `adminName`, `forceAdminName`, and cached `displayName` / `avatarUrl`. Per-event `displayNamePreference` (`'discord' | 'admin'`) lives in event config (ADR-0005).
* Global app registry `config/app` holds `activeEventId`; event metadata lives at `events/{eventId}` with `status: 'draft' | 'active' | 'archived'`. Archived events are read-only in both UI and `firestore.rules`.
* Always consult [`src/types/user.ts`](./src/types/user.ts) and [`src/types/event.ts`](./src/types/event.ts) as the source of truth for exact schemas.

### Rule 3: SVG Polygon Tile Rendering (No Clipped Borders)
* **Never use CSS `border` on `clip-path` shapes.** CSS `border` only wraps the rectangular bounding box.
* Use scalable SVG `<svg viewBox="...">` and `<polygon points="..." stroke="currentColor" stroke-width="..." fill="..." />` for all non-square tiles (triangles, hexagons, diamonds, custom shapes).
* The board uses a **Virtual Resolution System** (internal canvas resolution at 3000px width scaled dynamically with transform matrices) to eliminate sub-pixel jitter on mobile devices.

### Rule 4: Submission Evidence (Links Only)
* Submissions accept external evidence URLs (Imgur, Discord CDN, Gyazo, YouTube, Twitch).
* Do not upload raw image blobs to Firebase Storage for submissions.
* Include auto-embed/preview utilities for common image/video domains.

### Rule 5: Strict TypeScript & Zod Validation
* All data loaded from Firestore or imported from CSV/JSON must be validated through a Zod schema before being committed to a Zustand store.
* Do not use `any` types. Define explicit types in `src/types/`.

### Rule 6: Live Production Schema Compatibility & Non-Breaking Migrations
* **Production is LIVE** on Firebase project `fir-bingo-test` (`https://bingo.auosrs-stats.com/`) with real events and boards actively being built. **Production Firestore cannot be wiped to accommodate schema changes.**
* All changes to `src/types/*.ts`, `src/services/converters.ts`, `firestore.rules`, and `functions/src/*` must be **strictly backward-compatible**:
  1. New fields must be additive with safe `.default(...)`, `.optional()`, or `.nullable()` fallbacks so existing live Firestore documents parse without throwing `FirestoreSchemaError`.
  2. Never rename or remove persisted keys, tighten validation constraints, or alter document paths/security rules in ways that reject existing live events, boards, tiles, teams, members, or submissions.
  3. When a structural change is unavoidable, preserve backward-compatible read/normalizer support (lazy upgrade on save) or provide an idempotent migration path, plus unit tests verifying pre-change live document shapes still pass strict Zod converters and `firestore.rules`.
  4. **Checkpoint Export/Import Parity:** Any new persisted event field, board field, or subcollection must be covered by [`src/domain/eventCheckpoint.ts`](./src/domain/eventCheckpoint.ts) and [`src/services/firestore/checkpoint.ts`](./src/services/firestore/checkpoint.ts), verified by the full round-trip completeness test in [`tests/eventCheckpoint.test.ts`](./tests/eventCheckpoint.test.ts), and remain backward-compatible with frozen historical export fixtures (v2.0 and v2.1+). See [`docs/adr/0013-event-checkpoint-export-import.md`](./docs/adr/0013-event-checkpoint-export-import.md).

---

## 4. Reference Implementations in `_legacy_archive/`

When implementing complex business logic, consult these golden references in `_legacy_archive/`:

| Feature | Legacy File Reference |
| :--- | :--- |
| **Virtual Resolution & Zoom/Pan** | `_legacy_archive/js/components/BingoBoard.js` & `_legacy_archive/js/pages/indexController.js` |
| **Prerequisite Resolution Engine** | `_legacy_archive/js/core/utils.js` (`checkPrerequisites`) |
| **Tie-Breaker & Ranking Logic** | `_legacy_archive/js/pages/overviewController.js` |
| **Seeder / Test Data Generator** | `_legacy_archive/dev/seedController.js` |
| **Submission Audit Log Formatting** | `_legacy_archive/js/pages/adminController.js` |

---

## 5. Development & Testing Commands

Before pushing any code or completing a session, run the verification pipeline:

```bash
# 1. Start Firebase Emulators (Auth, Firestore, Functions)
firebase emulators:start

# 2. Run Local Vite Dev Server
npm run dev

# 3. Run Unit Tests & Type Check
npm run test
npm run typecheck
```

---

## 6. AI Agent Session Protocol (Handshake & Handoff)

Every AI agent starting a new turn or session **MUST** follow this protocol:

1. **Check Context:** Read [`PROJECT_STATUS.md`](./PROJECT_STATUS.md), [`GLOSSARY.md`](./GLOSSARY.md), and [`docs/adr/`](./docs/adr/) to understand active work, canonical domain terms, and settled architectural trade-offs (do not re-litigate existing ADRs).
2. **Consult Schema & Live Compatibility:** Ensure all new Firestore reads/writes adhere to the optimized data contracts in `src/types/` and **Rule 6** (backward-compatible with live `fir-bingo-test` documents).
3. **Execute & Test:** Build modular, clean code; write unit tests where appropriate.
4. **Update Status:** Before ending your session, update [`PROJECT_STATUS.md`](./PROJECT_STATUS.md) by checking off completed tasks and adding notes for the next agent session.
5. **Keep Dev QA Tools Current:** Whenever adding or modifying user-facing features, workflows, or schemas, update [`src/dev/smokeTestChecklist.ts`](./src/dev/smokeTestChecklist.ts) and [`src/dev/seedFirestore.ts`](./src/dev/seedFirestore.ts) so the local QA checklist and 1-click emulator presets stay aligned with the app.

### Preferred Skills & Workflows

| Situation | Skill / Subagent |
| :--- | :--- |
| **Architecture & new modules** | `codebase-design` (deep modules, minimal seams) |
| **New domain terms or trade-offs** | `domain-modeling` (update `GLOSSARY.md` / `docs/adr/` inline) |
| **Unsettled requirements / edge cases** | `grilling` before writing code |
| **Pure domain modules & bug fixes** | `tdd` |
| **Any `firestore.rules` edit** | `firestore-rules-author` subagent |
| **HTML/CSS/DOM work** | `modern-web-guidance` |
