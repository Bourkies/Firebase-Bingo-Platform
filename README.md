# Firebase Bingo Platform (v2.1)

An interactive, real-time community Bingo platform built for gaming clans and Discord servers — featuring multi-board progression, SVG polygon tiles, Discord OAuth2 authentication, live leaderboards, and cost-optimized Firestore architecture.

---

## Key Features

* **Single Page Application (SPA):** React 18, TypeScript, Vite, Zustand, and Zod with a responsive navbar (measured 1↔2-row desktop split, viewport-clamped popovers, and `< 1024px` auto-hide mobile bar with a right-side `<dialog>` drawer) and **Dark / Light / Aussie** themes.
* **Events Directory, Site Admin & Multi-Event Support:** Browse live and archived bingos at `#`, create/delete drafts and manage global **Site Admins** at `#site-admin` (decoupled from per-event `event_admin` / `event_mod` roles per ADR-0008), share `#event/<eventId>/<route>` links, and archive or hide completed events as read-only snapshots.
* **Granular Visibility, Spoiler Protection & Recap Modal:**
  * 3-level **Board Visibility** (`public`, `members_only`, `private`) and 4-level **Scoreboard Visibility** (`public`, `members_only`, `own_team_only`, `disabled`).
  * Optional **Rival Visibility** controls (`showRivalStage`, `showRivalScores`, `showProgressChart`, `showActivityFeed`, `standingsScope: 'all' | 'top_3'`).
  * Spoiler-safe `coverImageUrl`, `censoredBoardImageUrl`, and staff-only `events/{eventId}/config/private` storage for real board artwork, `rulesUrl`, and `recapUrl` during `draft`, `setupModeEnabled`, or `censorTilesBeforeEvent`.
  * Read-only **Rules** & **Presentation / Recap** modals (auto-normalizing Google Docs/Sheets/Slides/Drive links to `/preview` embeds, with `archived_only` / `always` / `staff_only` visibility modes).
  * Client-side read-only **View As Preview** mode for Event Admins (**Spectator**, **Player**, **Captain**, or **Event Mod** with any team or no team under **Current Settings**, **Simulate Live**, or **Simulate Censored**).
* **Discord-First Identity & Multi-Captain Teams:** Sign in with Discord OAuth2 (`identify guilds.members.read`, CSRF `state` verification, post-login route preservation, and per-guild nickname/avatar caching). Supports pre-join Discord snowflake registration, per-event `displayNamePreference` (`discord` / `admin`), `adminName` + `forceAdminName`, **multiple co-captains per team** (`eventMember.isCaptain`), **Team Colorways** (100 unique ordered pairs), responsive `3.6:1–6.8:1` **Team Banners** with independent Narrow/Wide crop framing, and Captain/Admin **Team Voted MVPs**.
* **Multi-Board Progression, Unified Conditions & Configurable Scoring (ADR-0010, ADR-0011):** Chain ordered boards with spoiler-gated `boards/{boardId}` docs, composable AND/OR unlock conditions (`tile`, `board_points`, `board_tiles`, `all_standard_tiles`), auto-completing bonus tiles, audited manual **Score Adjustments** (with one-way revocation), **Use Tile Points** / **Show Board Points** / **Show Total Points** toggles, sequential **Rank Slots**, and an out-of-order-protected **Tile Progression Ladder**.
* **SVG Polygon Tile Engine & Progressive Media (ADR-0012):** 3000px virtual-resolution pan/zoom canvas with crisp SVG borders (rectangles, triangles, hexagons, diamonds, circles, custom polygons), Level 1 global defaults & Level 3 per-tile overrides, XSS-safe Markdown descriptions with inline image lightboxes, optional layered **Tile Identity Icons** (OSRS Wiki search, `File:` thumbnail scaling, or Direct/GIF/Postimg URLs), SSRF-safe Postimg full-res + preview resolution, LRU board image cache, and a per-browser **Low-Res Boards (Data Saver)** toggle.
* **v2.1 Event Checkpoints (ADR-0013):** Selective single-JSON export/import across 5 sections (`config`, `boards`, `teams`, `members` + bundled `legacy_*` accounts, and `progress`) with **Merge / Replace** modes, live dry-run diff preview, Archived-event export support, typed confirmations, and backward-compatible v2.0 JSON reading.
* **Moderation & Scoreboard:** Multi-evidence external URL submissions (no Firebase Storage uploads), drafts (`partially_complete`), structured moderator feedback (`needs_action` / `verified`), audited `completedAt` overrides, **Show Archived** read-only queue viewer, zoomable/pannable progress chart with floating tooltips, symmetrical Recent Scored Activity feed, and clickable **Team Scorecard** modals.
* **Zero-Waste Firestore & Resilience:** Bundled board docs, per-team `progress/{teamId}` read models, server-maintained `teamAccess/{teamId}` & `standings/summary`, IndexedDB offline persistence, `experimentalAutoDetectLongPolling`, bounded auto-retry on transient auth/registry listener drops, and a Site Admin **Debug Logs** toggle in the profile menu.

---

## Local Development Setup (Firebase Emulators)

No cloud Firebase project or Discord app is required to run locally.

### Prerequisites
* [Node.js](https://nodejs.org/) **22+** (matches the Cloud Functions runtime)
* **Java 11+** (required by the local Firestore Emulator)
* [Firebase CLI](https://firebase.google.com/docs/cli):
  ```bash
  npm install -g firebase-tools
  ```

### Steps
1. **Clone and install dependencies (root + Cloud Functions):**
   ```bash
   git clone <repo-url>
   cd Firebase-Bingo-Platform
   npm install
   npm --prefix functions install
   npm --prefix functions run build
   ```

2. **Create `.env.local` (optional for emulator-only dev, recommended):**
   ```bash
   cp .env.example .env.local
   ```
   Leave `VITE_USE_EMULATORS=true` (local dev on `localhost` also auto-detects emulators unless `?emulators=false` or `VITE_USE_EMULATORS=false` is set).

3. **Start the local Firebase Emulators:**
   ```bash
   firebase emulators:start
   ```
   > **Windows PowerShell tip:** If filtering emulators with `--only`, quote the comma-separated list:
   > `firebase emulators:start --only "auth,firestore,functions"`

   Ports started (from `firebase.json`):
   * Auth Emulator: `9099`
   * Functions Emulator: `5001`
   * Firestore Emulator: `8080`
   * Storage Emulator: `9199`
   * Emulator UI: `http://localhost:4000`

4. **Start the Vite dev server (in a second terminal):**
   ```bash
   npm run dev
   ```
   Open `http://localhost:5173/#sandbox`.

### Local Dev-Only Tools (`import.meta.env.DEV`)
* **Dev Sandbox (`#sandbox`):** 1-click **Seed Standard Event** (`event_2026_test`, `event_2025_archive`, `event_2027_draft`) and **Seed Multi-Board Race** (`event_expedition_race_test`), progress recalculation, custom dev account creator, and interactive QA smoke checklist.
* **Dev Persona Switcher:** Signs into the real Auth Emulator via the emulator-only `devSignInAsPersona` function so local testing enforces real `firestore.rules`.
* **Dev Console Log Capture Dock:** Bottom-left pill capturing console logs & uncaught errors for 1-click Markdown export (`window.__copyBingoLogs()`).

All dev-only modules are strictly excluded from production `dist/` bundles (enforced in CI).

---

## Fresh Production Setup (Firebase + Discord OAuth2)

### 1. Firebase & Google Cloud Setup
1. Create or select a Firebase project (default target in `.firebaserc` is `fir-bingo-test`).
2. Upgrade to the **Blaze** plan (required for Node 22 Cloud Functions v2 & Eventarc Firestore triggers).
3. Enable **Cloud Firestore**, **Authentication** (Custom Tokens work out of the box), **Cloud Functions**, and **Firebase Hosting**.
   * **Firebase Storage is intentionally unused** — all evidence and artwork use external URLs, and `storage.rules` denies all reads/writes.
4. Confirm Google Cloud **IAM roles**:
   * **Functions runtime service account** (`<PROJECT_NUMBER>-compute@developer.gserviceaccount.com`):
     * **Service Account Token Creator** (`roles/iam.serviceAccountTokenCreator`) — required for minting Firebase Custom Tokens
     * **Eventarc Event Receiver** (`roles/eventarc.eventReceiver`)
     * **Cloud Run Invoker** (`roles/run.invoker`)
   * **CI/CD deploy service account** (if deploying via GitHub Actions): the Firebase/Functions v2 deploy roles plus **Project IAM Admin** (`roles/resourcemanager.projectIamAdmin`) for first-time Eventarc service-agent binding.

### 2. Discord Developer Portal Setup
1. Create an application at [discord.com/developers/applications](https://discord.com/developers/applications) and copy the **Client ID** and **Client Secret** (no bot token is needed).
2. Under **OAuth2 → Redirects**, add every exact origin **with a trailing slash**:
   * `https://<your-project>.web.app/`
   * Custom domain (if used), e.g. `https://bingo.example.com/`
3. The app automatically requests `identify guilds.members.read` dynamically and supports per-event `discordGuildId` nickname/avatar caching. Leave `DISCORD_REDIRECT_URI` / `VITE_DISCORD_REDIRECT_URI` unset (or empty) if you want both `*.web.app` and a custom domain to work simultaneously.

### 3. Environment Variables & GitHub Actions Secrets

| Name | Where | Required | Notes |
| :--- | :--- | :--- | :--- |
| `VITE_FIREBASE_API_KEY` | Client `.env.production` / GH Secret | Yes | Firebase web app config |
| `VITE_FIREBASE_AUTH_DOMAIN` | Client `.env.production` / GH Secret | Yes | e.g. `<project>.firebaseapp.com` |
| `VITE_FIREBASE_PROJECT_ID` | Client `.env.production` / GH Secret | Yes | Must match deploy target project ID |
| `VITE_FIREBASE_STORAGE_BUCKET` | Client `.env.production` / GH Secret | Yes | Firebase web app config |
| `VITE_FIREBASE_MESSAGING_SENDER_ID` | Client `.env.production` / GH Secret | Yes | Firebase web app config |
| `VITE_FIREBASE_APP_ID` | Client `.env.production` / GH Secret | Yes | Firebase web app config |
| `VITE_DISCORD_CLIENT_ID` | Client `.env.production` | Yes (local/manual) | CI falls back to `DISCORD_CLIENT_ID` |
| `VITE_DISCORD_REDIRECT_URI` | Client `.env.production` | Optional | Omit for dynamic multi-domain support |
| `DISCORD_CLIENT_ID` | `functions/.env` / GH Secret | Yes | Discord OAuth2 Client ID |
| `DISCORD_CLIENT_SECRET` | `functions/.env` / GH Secret | Yes | Discord OAuth2 Client Secret |
| `DISCORD_REDIRECT_URI` | `functions/.env` / GH Secret | Optional | Must match an entry in Discord Redirects |
| `DISCORD_GUILD_ID` | `functions/.env` / GH Secret | Optional | Default fallback guild for profile lookups |
| `ADMIN_DISCORD_IDS` | `functions/.env` / GH Secret | Recommended | Comma-separated numeric Discord Snowflake IDs (17–20 digits) promoted to global **Site Admin** on first login |
| `FIREBASE_SERVICE_ACCOUNT_FIR_BINGO_TEST` | GH Secret | CI/CD only | Service account JSON key for `fir-bingo-test` *(rename in workflows if forking to another project)* |

> **Forking to a new Firebase project?** Update `.firebaserc` and `FIREBASE_PROJECT_ID` (plus the service-account secret name) inside `.github/workflows/firebase-hosting-merge.yml` and `.github/workflows/firebase-hosting-pull-request.yml`.

---

## Deploying to Production

### Option A: Automated GitHub Actions CI/CD (Recommended)
* **Any branch / PR (`.github/workflows/ci.yml`):** Node 22 `typecheck`, `test`, `build`, `dist/` dev-leakage check, and `functions` `ci` + `build` (no secrets required).
* **Pull Requests (`.github/workflows/firebase-hosting-pull-request.yml`):** Deploys a temporary Firebase Hosting preview channel.
* **Merge to `main` or `workflow_dispatch` (`.github/workflows/firebase-hosting-merge.yml`):** Injects secrets into an ephemeral `functions/.env`, deploys in exact order (**Firestore rules & indexes → Storage rules (if initialized) → Cloud Functions → Firebase Hosting live**), and removes `functions/.env`.

### Option B: Manual Firebase CLI Deploy (Exact Order)
1. **Firestore rules, indexes, and Storage rules:**
   ```bash
   firebase deploy --only firestore:rules,firestore:indexes,storage
   ```
2. **Cloud Functions (Node 22):**
   ```bash
   npm --prefix functions run build
   firebase deploy --only functions
   ```
   *(Ensure `functions/.env` or Firebase Secrets are configured before deploying.)*
3. **Firebase Hosting:**
   ```bash
   VITE_USE_EMULATORS=false npm run build
   firebase deploy --only hosting
   ```

### First-Time Site Bootstrap
1. Open the deployed site and click **Login with Discord** using an account listed in `ADMIN_DISCORD_IDS`.
2. Open **`#site-admin`** to configure the site title, create your first event, and assign **Event Admins**.
3. Remember: **Site Admin** and **Event Admin** are intentionally decoupled (ADR-0008) — assign yourself as an **Event Admin** inside an event to configure its Designer, Teams, and Users & Roles.

---

## Cloud Functions (`functions/`)

* **Auth & Identity Sync:** `exchangeDiscordCode` (callable OAuth2 code exchange + custom token minting), `onUserProfileUpdated`, and `onEventConfigUpdated` (batched display-name/avatar fan-out across non-archived events).
* **Progression & Standings Triggers:** `onSubmissionWritten`, `onAdjustmentWritten`, `onBoardWritten`, and `onTeamAccessOverrideUpdated` (server-side `teamAccess/{teamId}` unlocks, auto-bonus evaluation, progression-ladder checks, and spoiler-free `standings/summary` updates sharing `functions/src/shared/progression.ts` with the client).
* **Media Helpers:** `resolveBoardImageUrl` (authenticated SSRF-safe Postimg full-res + preview resolver) and `lookupOsrsWikiIcon` (authenticated SSRF-safe cached OSRS Wiki search & `File:` thumbnail lookup).
* **Emulator-Only:** `devSignInAsPersona` (exported and permitted only when `FUNCTIONS_EMULATOR === 'true'`).

---

## Verification Commands & Project Docs

```bash
npm run typecheck
npm run test
npm --prefix functions run build
npm run build
```

* [`AGENTS.md`](./AGENTS.md) — Architecture standards, live-schema compatibility (**Rule 6**), and agent guidelines
* [`PROJECT_STATUS.md`](./PROJECT_STATUS.md) — Sprint history, completed deepening passes, and QA notes
* [`GLOSSARY.md`](./GLOSSARY.md) — Shared domain vocabulary
* [`docs/adr/`](./docs/adr/) — Architecture Decision Records (`0001`–`0013`)
