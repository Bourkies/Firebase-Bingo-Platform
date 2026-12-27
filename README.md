# Firebase Bingo Platform (SPA Edition)

An interactive, real-time community Bingo platform designed for gaming clans and Discord servers, featuring dynamic tile boards, prerequisite unlock logic, live leaderboards, and Discord OAuth authentication.

---

## 🚀 Key Features

* **Single Page Application (SPA):** Built with React, TypeScript, Vite, and Zustand for instantaneous navigation and state management, with a responsive navbar (measured 1↔2-row desktop split, viewport-clamped popovers, and `< 1024px` auto-hide mobile bar with a right-side `<dialog>` drawer).
* **Events Home, Site Admin & Multi-Event Support:** Browse live and archived bingos from the Events Directory (`#`), create/manage events and global Site Admins in `#site-admin` (decoupled from per-event `event_admin` / `event_mod` roles), share direct `#event/<eventId>/<route>` links, and archive or hide completed events as read-only snapshots.
* **Spoiler-Safe Previews, Rules Modal & Censor Mode:** Optional `coverImageUrl` and `censoredBoardImageUrl` keep Home cards and pre-start boards spoiler-free while storing the real `boardImageUrl` (and optional `boardImageLowResUrl`) in staff-only `events/{eventId}/config/private` during `draft`, `setupModeEnabled`, or `censorTilesBeforeEvent`. Optional event `rulesUrl` (with custom `rulesLabel` and `showRulesWhenCensored` toggle) opens in a large read-only modal from the Event Navbar (auto-normalizing Google Docs/Sheets/Slides/Drive links to `/preview` embeds, with **Open in New Tab**) and stays spoiler-protected in `config/private` when hidden. Event Admins also get a client-side, read-only **View As Preview** mode (Navbar popover, Designer shortcut, and sticky quick-switch banner) to inspect the event as a **Spectator**, **Player**, **Captain**, or **Event Mod** with any team or no team under **Current Settings**, **Simulate Live**, or **Simulate Censored**, while respecting private-board Fair-Play locks.
* **Discord-First Identity & Event-Scoped Roles:** Sign in directly with Discord (with OAuth CSRF `state` verification, post-login route preservation, and per-event guild nickname/avatar lookup), pre-register players by Discord snowflake before first login, manage event-scoped **Users & Roles** (search existing Discord-linked users or add by ID, clear role labels, and transactional event removal), and configure per-event `displayNamePreference` (`discord` / `admin`), `adminName`, and `forceAdminName`.
* **Multi-Board Progression, Unified Conditions & Configurable Scoring (ADR-0010, ADR-0011):** Chain ordered boards with spoiler-protected unlocks (hidden titles & locked previews), composable AND/OR unlock conditions (`tile`, `board_points`, `board_tiles`, `all_standard_tiles`), optional auto-completing bonus tiles, audited manual Score Adjustments, and a dedicated Designer **Scoring** tab with an independent **Use Tile Points** toggle, multi-board **Show Board Points** / **Show Total Points** toggles (stored inside `rankingConfig`) with automatic per-board unlock/finish threshold progress (`Board: 2 / 10 pts`), sequential **Rank Slots + Remaining Ranks** (optional per-slot tie-breakers), and an out-of-order-protected **Tile Progression Ladder**, plus 4-level Scoreboard visibility (including spoiler-free Standings Only with mixed-rank badges).
* **SVG Polygon Tile Engine, Markdown Descriptions, Tile Identity Icons & 3-Tier Visual Polish:** Crisp 360° borders and glowing overlays for **rectangles, triangles, hexagons, diamonds, circles, and custom polygons** with Level 1 global status defaults/shapes/stamps, Level 3 per-tile visual overrides (including direct `Unlocked` stamp overrides), configurable tile label modes & uniform font sizing, curated Event Accent Themes, theme-aware + per-board custom canvas backdrop colours, XSS-safe **Markdown tile descriptions** (preserved line breaks/spaces, formatting, lists, clickable links, inline images, Designer **Edit/Preview + Insert Link/Image** toolbar), optional layered **Tile Identity Icons** (1–6 layer boss/item emblems built via OSRS Wiki search, `File:` thumbnail scaling, or Direct/GIF/Postimg low-res URLs and shown in the Tile Modal, Recent Activity, and hover tooltips without cluttering the board artwork), unclamped hover tooltips with per-event **Tooltip Images: On/Off** toggle, click-to-zoom image lightboxes, read-only Tile Modal access on uncensored locked/no-team tiles, below-board player filter/display card with **Reset to Default**, and live Level 1 SVG swatches in the board legend.
* **Virtual Resolution Canvas & Progressive Artwork Caching (ADR-0012):** High-precision pan/zoom board (3000px internal width) with prerequisite hover glow, zoom controls, sticky scrollable Designer layout, automatic SSRF-safe Postimg full-res + preview resolution, bounded LRU decoded image cache (instant board switches), progressive low-res → full-res loading, and a per-browser **Low-Res Boards (Data Saver)** toggle.
* **Cost-Optimized Firestore Architecture:** Single-document board bundling (`board/tiles` / `boards/{boardId}`), per-team progress read models (`progress/{teamId}`), trusted server-maintained `teamAccess/{teamId}` & `standings/summary` docs, offline IndexedDB persistence, and `experimentalAutoDetectLongPolling` fallback with ad-blocker allowlist hints for uninterrupted live sync.
* **Full Submission, Moderation, Reset & Team Scorecard Workflow:** Multi-evidence links, drafts (`partially_complete`), team roster contributor picker (no submitter auto-select on new submissions; prompts **Back / Continue / Select All & Continue** when submitting with 0 contributors), non-team Board modal/tooltip privacy (hiding evidence, moderator feedback, and notes from rival teams while keeping God View and Review Queue full access), structured moderator feedback (`needs_action` / `verified`), audited `completedAt` overrides, Score Adjustments ledger, on-demand **Show Archived** read-only Review Queue viewer, append-only audit diff history, typed-confirmation **Reset Progress** (Draft-only whole-event & Draft/Active per-team) and **Delete Team** orphan cleanup, dual-tone team colorway accents with responsive **3.6:1–6.8:1 Team Banners** with independent Narrow/Wide drag + zoom framing, searchable event-aware Teams user picker, and live Scoreboard with **zoomable/pannable Points/Tiles-Over-Time chart** (floating hover tooltips, `Ctrl+scroll`, double-click, drag/pinch, Reset), symmetrical `R4C` full-height Recent Scored Activity feed (no evidence links), tie-breakers, hover MVP previews, and clickable **Team Scorecard** modals (banner hero + Captain/Admin **Team Voted MVPs**).
* **Auto-Incrementing Build Versioning:** Git-backed build-time version & update date (`v2.0.x · Updated ...`) displayed in the footer across CI, PR previews, and production deploys.
* **v2.1 Event Checkpoints (ADR-0013):** Single-JSON full-event backup/restore in Designer → Import / Export across 5 selectable sections (`config`, `boards` incl. multi-board artwork, `teams`, `members` + bundled `legacy_*` accounts, and `progress`), with **Merge / Upsert** vs **Replace** modes, live dry-run diff preview, typed confirmation on destructive restores, Archived-event export support, and backward-compatible v2.0 JSON reading.

---

## 🛠️ Tech Stack

* **Frontend:** React 18 + TypeScript + Vite + Zustand + Zod
* **Styling:** CSS Custom Properties (Dark, Light, and Australian themes)
* **Database & Hosting:** Google Cloud Firestore + Firebase Hosting
* **Authentication:** Discord OAuth2 via Firebase Cloud Functions (Custom Tokens, `discord_<snowflake>`)
* **Testing & Tools:** Vitest + Firebase Local Emulator Suite (`auth`, `firestore`, `functions`)

---

## 💻 Local Development Setup

### Prerequisites
* [Node.js](https://nodejs.org/) (v22 recommended; matches Cloud Functions engine)
* [Firebase CLI](https://firebase.google.com/docs/cli) (`npm install -g firebase-tools`)

### Quick Start
1. **Clone the repository:**
   ```bash
   git clone <repo-url>
   cd Firebase-Bingo-Platform
   ```

2. **Install dependencies (root + Cloud Functions):**
   ```bash
   npm install
   cd functions && npm install && npm run build && cd ..
   ```

3. **Start local Firebase Emulators:**
   ```bash
   firebase emulators:start
   ```
   Starts Auth (`:9099`), Functions (`:5001`), Firestore (`:8080`), Storage (`:9199`), and Emulator UI (`:4000`).

4. **Start the Vite development server:**
   ```bash
   npm run dev
   ```
   Open `http://localhost:5173` in your browser.

### Local Dev Tools (`import.meta.env.DEV` only)
* **Dev Persona Switcher:** Signs into the real Firebase Auth Emulator via the emulator-only `devSignInAsPersona` Cloud Function so local testing enforces real `firestore.rules`.
* **Dev Sandbox (`#sandbox`):** 1-click **Standard** (`event_2026_test`, `event_2025_archive`, `event_2027_draft`) and **Multi-Board Race** (`event_expedition_race_test`) seeders, interactive Local QA Smoke Checklist, progress recalculation, and custom dev account creation.
* **Dev Console Log Capture Dock:** Floating bottom-left pill that captures console output and uncaught errors from boot for 1-click Markdown session report copying (`window.__copyBingoLogs()`).

All dev-only tools are gated behind `import.meta.env.DEV` / `FUNCTIONS_EMULATOR === 'true'` and excluded from production `dist/` bundles (verified in CI).

### Cloud Functions (`functions/`)
* **Auth & Identity Sync:** `exchangeDiscordCode` (callable OAuth2 code exchange + custom token minting), `onUserProfileUpdated`, and `onEventConfigUpdated` (batched display-name/avatar fan-out across non-archived events).
* **Progression & Standings Triggers:** `onSubmissionWritten`, `onAdjustmentWritten`, `onBoardWritten`, and `onTeamAccessOverrideUpdated` (server-side `teamAccess/{teamId}` unlocks, auto-bonus evaluation, recursive progression-ladder checks, and spoiler-free `standings/summary` updates sharing `functions/src/shared/progression.ts` with the client).
* **Image URL Resolver:** `resolveBoardImageUrl` (authenticated, SSRF-safe callable upgrading Postimg viewer/preview/`?dl=1` links to both full-res original and fast compressed preview URLs).
* **OSRS Wiki Icon Lookup:** `lookupOsrsWikiIcon` (authenticated, SSRF-safe, in-memory cached callable for OSRS Wiki item/boss search and `File:` thumbnail scaling).
* **Emulator-Only Helper:** `devSignInAsPersona` (only exported and permitted when `FUNCTIONS_EMULATOR === 'true'`).

### Production Configuration & Deploy Order
* **Client (`.env.production`):** Copy `.env.example` and set `VITE_USE_EMULATORS=false`, real `VITE_FIREBASE_*` keys, `VITE_DISCORD_CLIENT_ID`, and optional `VITE_DISCORD_REDIRECT_URI`.
* **Cloud Functions (`functions/.env` or Firebase Secrets):** Configure `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET`, `DISCORD_REDIRECT_URI`, optional `DISCORD_GUILD_ID`, and initial `ADMIN_DISCORD_IDS` (comma-separated Discord snowflakes promoted to global **Site Admin** on first Discord login).
* **Discord Developer Portal & IAM:** Add the exact live Redirect URI (including trailing `/`, e.g. `https://<project>.web.app/`) under **OAuth2 → Redirects**. Ensure the Cloud Functions runtime service account (`<PROJECT_NUMBER>-compute@developer.gserviceaccount.com`) has **Service Account Token Creator** (`roles/iam.serviceAccountTokenCreator`), **Eventarc Event Receiver** (`roles/eventarc.eventReceiver`), and **Cloud Run Invoker** (`roles/run.invoker`), and that the GitHub Actions deploy service account has the required Firebase/Functions v2 + **Project IAM Admin** (`roles/resourcemanager.projectIamAdmin`) roles for first-time Eventarc service-agent binding.
* **Storage Rules:** Firebase Storage uploads are disabled (`storage.rules` denies all reads/writes) because submissions and board artwork use external URLs only.
* **Recommended Production Deploy Order:**
  1. Deploy Firestore rules, indexes (including `members.uid` collection-group `fieldOverrides`), and Storage rules first:
     ```bash
     firebase deploy --only firestore:rules,firestore:indexes,storage
     ```
  2. Build and deploy Cloud Functions (`functions/` runs on Node 22):
     ```bash
     npm --prefix functions run build
     firebase deploy --only functions
     ```
  3. Build and deploy Firebase Hosting (`dist/`):
     ```bash
     npm run build
     firebase deploy --only hosting
     ```
* **GitHub Actions CI/CD (Automated Full-Stack Workflow — No Dev-PC CLI Needed):**
  * **Push to `dev` / any branch / PR (`.github/workflows/ci.yml`):** Runs Node 22 root `typecheck`, `test`, `build`, `dist/` dev-leakage verification, and `functions` `ci` + `build` (no secrets required).
  * **Pull Requests (`.github/workflows/firebase-hosting-pull-request.yml`):** Builds `dist/` with `VITE_*` secrets and deploys a temporary Firebase Hosting preview channel on `fir-bingo-test`.
  * **Merge to `main` or Manual Re-Run (`.github/workflows/firebase-hosting-merge.yml`):** Runs full verification, injects Cloud Functions secrets (`DISCORD_*`, `ADMIN_DISCORD_IDS`) into ephemeral `functions/.env`, authenticates with `FIREBASE_SERVICE_ACCOUNT_FIR_BINGO_TEST`, and automatically deploys **Firestore rules & indexes → Storage rules (if enabled) → Cloud Functions → Firebase Hosting (live)** in order. Also supports `workflow_dispatch` so secret changes can be re-deployed from the GitHub Actions UI without a commit.

### Verification Commands
```bash
npm run typecheck
npm run test
npm run build
npm --prefix functions run build
```

---

## 🤖 AI Agent Guidelines

If you are an AI assistant working on this repository, please consult [`AGENTS.md`](./AGENTS.md) and [`PROJECT_STATUS.md`](./PROJECT_STATUS.md) before writing or modifying any code.
