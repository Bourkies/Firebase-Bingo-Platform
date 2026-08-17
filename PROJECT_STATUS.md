# Project Progress & Sprint Status Matrix

> **Active Sprint:** Modern SPA Refactor & Discord OAuth Architecture  
> **Last Updated:** 2026-08-17  
> **Operating Guide:** Refer to [`AGENTS.md`](./AGENTS.md) for architectural conventions.

---

## 📊 Phase Completion Matrix

| Phase | Description | Status | Target Deliverables |
| :--- | :--- | :--- | :--- |
| **Phase 1** | **Archive Legacy Code & Setup Guidelines** | 🟢 **Complete** | Codebase archived to `_legacy_archive/`, `AGENTS.md`, `PROJECT_STATUS.md`, `README.md` |
| **Phase 2** | **Vite + React Scaffolding & Design System** | 🟢 **Complete** | `package.json`, Vite configuration, TypeScript types, Dark/Light/Aussie Theme CSS tokens |
| **Phase 3** | **Optimized Database Schema & Firestore Rules** | 🟢 **Complete** | Zod schemas, single-read bundled tiles model, typed Firestore converters, updated `firestore.rules`, Vitest test suite |
| **Phase 4** | **Discord OAuth Cloud Function & Auth Store** | 🟢 **Complete** | `functions/src/auth.ts`, Zustand `authStore`, Discord session persistence, offline mock auth switcher |
| **Phase 5** | **Modular SPA Views & SVG Tile Engine** | 🟡 **Next Up** | Virtual canvas, SVG polygon rendering, Board, Leaderboard, Admin Queue, Setup |
| **Phase 6** | **Dev Sandbox & Automated Vitest Suite** | ⚪ Not Started | Seeder dashboard, unit tests for prerequisites & tie-breakers, emulator smoke tests |
| **Phase 7** | **GitHub Actions CI/CD Pipeline** | ⚪ Not Started | Automated test + build + deploy workflow on merge to `main` |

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

### Phase 5: Core Views & SVG Polygon Engine (Next Step)
- [ ] Build SVG Polygon Tile Engine (supporting Rectangle, Hexagon, Triangle, and Custom Polygons with full perimeter strokes).
- [ ] Build Virtual Resolution Canvas with smooth pan/zoom and touch support.
- [ ] Build Prerequisite graph evaluation engine.
- [ ] Build Board View (`/`) with submission dialog (external link sharing & contributor tagging).
- [ ] Build Scoreboard & Overview View (`/overview`) with leaderboard, tie-breaker sorting, and activity feed.
- [ ] Build Admin Moderation Hub (`/admin`) with review queue, evidence preview, and audit diffs.
- [ ] Build Captain Dashboard (`/captain`) for team roster management.
- [ ] Build Setup / Board Designer (`/setup`) for placing tiles and editing board properties.

### Phase 6: Sandbox & Quality Assurance
- [ ] Build Dev Sandbox (`/dev/sandbox`) with 1-click test database seeder and instant role switcher.
- [ ] Write Vitest unit tests for prerequisite calculations, tie-breakers, and SVG boundary points.
- [ ] Verify full smoke test workflow in local Firebase Emulators.

### Phase 7: Deployment Automation
- [ ] Configure GitHub Actions workflow (`.github/workflows/deploy.yml`) for automated build and deploy on merge.

---

## 📌 Handoff Notes for Future Agent Sessions
* **Current Checkpoint:** Phase 4 complete. Cloud functions (`functions/src/auth.ts`), Zustand `authStore` (`src/stores/authStore.ts`), persona switcher (`MockUserSwitcher.tsx`), and test suite (`tests/authStore.test.ts`) are completely implemented. 18/18 Vitest unit tests pass and `npm run build` succeeds without issues.
* **Next Action:** Phase 5 (Modular SPA Views & SVG Polygon Tile Engine).
