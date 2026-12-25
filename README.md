# Firebase Bingo Platform (SPA Edition)

An interactive, real-time community Bingo platform designed for gaming clans and Discord servers, featuring dynamic tile boards, prerequisite unlock logic, live leaderboards, and Discord OAuth authentication.

---

## 🚀 Key Features

* **Single Page Application (SPA):** Built with React, TypeScript, Vite, and Zustand for instantaneous navigation and state management.
* **Events Home, Site Admin & Multi-Event Support:** Browse live and archived bingos from the Events Directory (`#`), create/manage events and global Site Admins in `#site-admin` (decoupled from per-event `event_admin` / `event_mod` roles), share direct `#event/<eventId>/<route>` links, and archive or hide completed events as read-only snapshots.
* **Spoiler-Safe Previews & Censor Mode:** Optional `coverImageUrl` and `censoredBoardImageUrl` keep Home cards and pre-start boards spoiler-free while storing the real `boardImageUrl` in staff-only `events/{eventId}/config/private` during `draft`, `setupModeEnabled`, or `censorTilesBeforeEvent`.
* **Discord-First Identity & Per-Event Names:** Sign in directly with Discord (with OAuth CSRF `state` verification, post-login route preservation, and per-event guild nickname/avatar lookup), pre-register players by Discord snowflake before first login, and manage per-event `displayNamePreference` (`discord` / `admin`), `adminName`, and `forceAdminName`.
* **SVG Polygon Tile Engine & 3-Tier Styling:** Crisp 360° borders and glowing overlays for **rectangles, triangles, hexagons, diamonds, circles, and custom polygons** with Level 1 global status defaults/shapes/stamps and Level 3 per-tile visual overrides.
* **Virtual Resolution Canvas:** High-precision pan/zoom board (3000px internal width) with prerequisite hover glow, zoom controls, and designer drag-to-move/resize.
* **Cost-Optimized Firestore Architecture:** Single-document board bundling (`board/tiles`), per-team progress read models (`progress/{teamId}`), and offline IndexedDB persistence.
* **Full Submission & Moderation Workflow:** Multi-evidence links, drafts (`partially_complete`), team roster contributor picker, structured moderator feedback (`needs_action` / `verified`), append-only audit diff history, and live Scoreboard with stepped SVG Points-Over-Time chart, tie-breakers, and split-point MVPs.
* **Legacy 1.0 Migration:** Standalone RFC-4180 CSV & JSON converter generating unclaimable `legacy_<slug>` accounts for historical event archives.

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
* **Dev Sandbox (`#sandbox`):** 1-click event seeder (16 varied polygon tiles, 4 teams, 8 users, realistic submissions), progress recalculation, and custom dev account creation.
* **Dev Console Log Capture Dock:** Floating bottom-left pill that captures console output and uncaught errors from boot for 1-click Markdown session report copying (`window.__copyBingoLogs()`).

All dev-only tools are gated behind `import.meta.env.DEV` / `FUNCTIONS_EMULATOR === 'true'` and excluded from production `dist/` bundles.

### Production Configuration
* **Client (`.env.production`):** Copy `.env.example` and set `VITE_USE_EMULATORS=false`, real `VITE_FIREBASE_*` keys, `VITE_DISCORD_CLIENT_ID`, and optional `VITE_DISCORD_REDIRECT_URI`.
* **Cloud Functions (`functions/.env` or Firebase Secrets):** Configure `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET`, `DISCORD_REDIRECT_URI`, optional `DISCORD_GUILD_ID`, and initial `ADMIN_DISCORD_IDS` (comma-separated Discord snowflakes promoted to global **Site Admin** on first Discord login).
* **Discord Developer Portal & IAM:** Add the exact live Redirect URI (including trailing `/`, e.g. `https://<project>.web.app/`) under **OAuth2 → Redirects**. Ensure the Cloud Functions service account has **Service Account Token Creator** (`roles/iam.serviceAccountTokenCreator`) so `createCustomToken` succeeds.
* **Storage Rules:** Firebase Storage uploads are disabled (`storage.rules` denies all reads/writes) because submissions and board artwork use external URLs only.
* **GitHub Actions CI/CD:** Rename `.github/workflows/firebase-hosting-merge.example.txt` / `firebase-hosting-pull-request.example.txt` to `.yml`, replace `YOUR_PROJECT_ID`, and add the listed `VITE_*` and `FIREBASE_SERVICE_ACCOUNT_*` repository secrets. Note: those workflows deploy **Hosting only**; deploy Functions, `firestore.rules`, `firestore.indexes.json`, and `storage.rules` via `firebase deploy` (or extend the workflow).

### Verification Commands
```bash
npm run typecheck
npm run test
npm run build
```

---

## 🤖 AI Agent Guidelines

If you are an AI assistant working on this repository, please consult [`AGENTS.md`](./AGENTS.md) and [`PROJECT_STATUS.md`](./PROJECT_STATUS.md) before writing or modifying any code.
