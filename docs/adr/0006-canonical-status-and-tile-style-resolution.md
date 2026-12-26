# ADR 0006: Canonical Status & Tile Style Resolution

- **Status:** Accepted
- **Date:** 2026-12-24
- **Candidate:** #6 (Architecture Review)

## Context

Status alias normalization, Level 1 style defaults, board-wide shape backfill, and status display metadata were previously duplicated across five modules (`src/types/team.ts`, `src/types/submission.ts`, `src/utils/styles.ts`, `src/utils/prerequisites.ts`, and `src/utils/legacyMigration.ts`) plus UI components (`boardEditor.ts`, `StatusStylesTab.tsx`, `TileEditorTab.tsx`, `SetupPage.tsx`, `BoardPage.tsx`, `AdminPage.tsx`).

This caused concrete drift and legacy-import bugs:
- Legacy CSV/JSON imports left capitalized status keys (`"Locked"`, `"Unlocked"`, `"Requires Action"`) inside `tile.overrides` and `config.statusStyles`, causing the Board Designer to create duplicate shadow keys alongside canonical lowercase keys when edited.
- Unit-suffixed legacy values like `"stampRotation": "201deg"` parsed as `NaN` in `resolveTileStyle` and silently fell back to `0°`.
- Shape names like `"Diamond"` stayed un-normalized in persisted overrides.
- Fallback `StatusStyleDefinition` literals and UI status lists/labels were copy-pasted across multiple files.

## Decision

1. **Single Deep Domain Module (`src/domain/tileStyle.ts`):**
   - Replace `src/utils/styles.ts` with `src/domain/tileStyle.ts`, using strictly `import type` imports from `../types` to guarantee zero runtime circular dependencies with Zod schemas.
   - Export canonical status tuples (`CANONICAL_TILE_STATUSES`, `CANONICAL_SUBMISSION_STATUSES`, `STYLE_EDITOR_STATUS_ORDER`, `REVIEW_QUEUE_STATUS_ORDER`, `BOARD_FILTER_STATUS_ORDER`), UI metadata (`TILE_STATUS_META`), `OVERRIDE_PROPERTY_KEYS`, and `NUMERIC_STYLE_KEYS`.
   - Centralize case- and separator-insensitive normalization (`normalizeTileStatus`, `normalizeSubmissionStatus`, `resolveLegacySubmissionStatus`), returning `null` for unknown values so Zod schemas still reject invalid statuses.
   - Centralize `getStatusStyleDefinition`, `getConfigDefaultShape`, `resolveTileStyle`, `applyConfigShapeBackfill`, and `applyShapeToBoardStylesAndTiles`.
   - Keep `src/utils/prerequisites.ts` focused on DNF prerequisite graph evaluation while delegating all status checks to `src/domain/tileStyle.ts`.

2. **Eager Canonicalization of `statusStyles` & `tile.overrides`:**
   - Normalize `config.statusStyles` and `tile.overrides` eagerly at the schema (`EventConfigSchema`, `TileDefinitionSchema`), legacy import (`convertLegacyBoardToModern2`, `parseLegacyStyles`), and editor (`boardEditor.ts`) seams via `normalizeStatusStylesMap` and `normalizeTileOverridesMap`.
   - Drop unrecognized status keys (and empty normalized override objects). When both an alias key and exact canonical key exist, merge alias first and canonical second so canonical properties win.
   - Normalize override and style values on ingestion: strip `px`/`deg`/`%` units on numeric fields (`opacity`, `borderWidth`, `hoverBorderWidth`, `stampScale`, `stampRotation`), coerce `useStampByDefault` booleans, and canonicalize `shape` via `normalizeShapeName`.
   - Retain defensive alias lookup and unit-tolerant parsing inside `resolveTileStyle` / `getStatusStyleDefinition` for any unparsed/raw runtime objects.

3. **Preserved 3-Tier Style & Shape Precedence:**
   - Keep Level 3 `override.shape` > non-`'rectangle'` `tile.shape` > explicit `config.statusStyles[status].shape` > `tile.shape` > `'rectangle'`.
   - Keep `DEFAULT_STATUS_STYLES` template shape as `'hexagon'` while boards with `statusStyles: null` still render `'rectangle'` tiles as rectangles.
   - Full Level 3 per-tile override support across all 12 override properties remains intact and now handles legacy imports without shadow keys or dropped unit-suffixed rotations.

## Consequences

- **Positive:** Single source of truth for status aliases, style defaults, shape operations, and UI status labels/badges. Fixes the `"201deg"` silent fallback bug and eliminates duplicate shadow keys on legacy-imported boards. Zero runtime circular dependency with `src/types/*`.
- **Negative / Trade-offs:** Unrecognized custom keys inside `statusStyles` or `tile.overrides` are dropped during normalization. Existing tests checking raw legacy override keys (`Unlocked`/`Locked`) assert canonical keys (`unlocked`/`locked`).
