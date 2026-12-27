# ADR-0013: v2.1 Event Checkpoint Export & Import (Replacing Legacy 1.0 Import)

- **Status:** Accepted
- **Date:** 2026-12-27
- **Related:** ADR-0001 (Per-Team Progress Read Model), ADR-0003 (Board Editor Engine), ADR-0008 (Events Home & Spoiler-Safe Previews), ADR-0010 (Multi-Board Progression & Adjustments)

## Context

Previously, **Designer → Import / Export** only exported `{ config, tiles, tileOrder }` (omitting `boardMetaById` for Boards 2..N, teams, members, submissions, score adjustments, and manual board overrides) while carrying ~1,000 lines of Legacy 1.0 CSV/JSON migration code. As the platform moved live to production (`fir-bingo-test`), admins needed reliable **full-event checkpoints** to back up, roll back, or selectively restore individual sections of an event without scattering import/export buttons across Teams, Users, and Moderation.

Additionally, restoring an older `{ config }` merged over `currentDocument.config`, allowing post-checkpoint fields to linger instead of rolling back cleanly.

## Decision

1. **Single Deep Domain Module (`src/domain/eventCheckpoint.ts`) + Adapter (`src/services/firestore/checkpoint.ts`):**
   - Replaces `src/domain/boardImport.ts` and removes Legacy 1.0 CSV/JSON file import.
   - Keeps full `legacy_*` player account support inside v2.1 checkpoints (`legacyUsers` snapshot auto-bundled whenever any `legacy_*` UID is referenced) so existing archived/legacy bingos stay lossless.
   - Parses both **v2.1 Checkpoints** (`format: "bingo-platform-export"`, `exportVersion: "2.1"`) and older **v2.0 Board JSON** (`{ config, tiles, tileOrder }`).
   - File naming: `{slug}_{checkpoint|board_template|custom}_{YYYY-MM-DD}_v2.1.json`.

2. **Five Selectable Sections (Single Unified `.json` File):**
   - `config`: `config/main` + `config/private` (restored onto fresh `buildDefaultEventConfig(...)` defaults so stale fields never linger; never touches event lifecycle `status` or `isHiddenFromHome`).
   - `boards`: `tiles`, `tileOrder`, and `boardMetaById` (preserving multi-board artwork, low-res URLs, backdrop colors, and virtual dimensions).
   - `teams`: `teams/*` (preserving existing `createdAt` on updates per `firestore.rules`).
   - `members`: `members/*` plus auto-bundled `legacyUsers`.
   - `progress`: `submissions/*`, `adjustments/*` (active + revoked), and `teamAccess/*` manual board overrides. Derived caches (`progress/*` and `standings/summary`) are never blindly imported stale — they are recalculated after import.

3. **Merge vs. Replace (Exact Checkpoint Restore) + Dry-Run Diff Preview:**
   - Default mode is **Merge / Upsert by ID** (never deletes extra records).
   - **Replace Selected Sections** matches the checkpoint 1:1 (deletes extra records in ticked sections, revokes extra adjustments on `active` events to preserve live audit records, and deletes `progress`/`teamAccess` for removed teams).
   - A pure `planCheckpointImport(...)` dry-run computes exact `+add / ~update / -remove / revoke` counts and warnings before saving. Destructive restores require `TypedConfirmModal` confirmation with the target `eventId`.

4. **Cross-Section Consistency, Roster Rebuild & Global Profile Safety:**
   - Whenever `teams` or `members` is imported, `roster`, `members`, `captainId`, `captainName`, and valid `votedMvpIds` are rebuilt on every affected team from the final `members` state.
   - `includeStaffRoles` auto-checks only when `sourceEventId === targetEventId` and auto-unchecks on cross-event imports. The importing Event Admin's own `event_admin` membership is never removed or demoted.
   - Existing global `users/{uid}` profiles are never overwritten. Missing `discord_<id>` pre-join stubs are created safely; missing `legacy_*` stubs are created only when the importer is a Site Admin (otherwise warned and skipped).

5. **2-Step Revoked Score Adjustments (No `firestore.rules` Changes):**
   - New adjustments that are revoked in the checkpoint are written in Phase 1 with `isRevoked: false`, then revoked in Phase 2 with their original revoke metadata. Existing adjustments with conflicting immutable core fields are skipped with a warning.

6. **Archived Events & Offline Behaviour:**
   - Export stays enabled on `archived` events (read-only) so admins can always grab backups. Import is blocked on `archived` events.
   - Offline mode blocks `teams`/`members`/`progress` export/import while preserving board-only (`config`/`boards`) local draft export/import.

## Consequences & Schema Evolution Rule

- Any future additive schema change (e.g., granular visibility flags, new board metadata, or new event subcollections) must be added to `src/domain/eventCheckpoint.ts` and `src/services/firestore/checkpoint.ts`, verified by the full schema round-trip completeness test in `tests/eventCheckpoint.test.ts`, and remain backward-compatible with frozen historical export fixtures.
- Existing `fir-bingo-test` Firestore documents and `firestore.rules` require zero breaking changes.
