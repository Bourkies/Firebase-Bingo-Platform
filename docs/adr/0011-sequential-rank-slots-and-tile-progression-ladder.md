# ADR 0011: Sequential Rank Slots & Out-of-Order-Protected Tile Progression Ladder

- **Status:** Accepted
- **Date:** 2026-12-26
- **Context:** Tile progression races (e.g., Benis-style events) and hybrid podium rules where top placements use progression and remaining placements use points or tile count.

## Context

The platform originally offered one global `scoringMode` (`total_points`, `tile_count`, `board_race`) and a hardcoded *"Most Total Points (Excl. 1st & 2nd)"* highlight banner. That coupled *"whether tiles use points"* to *"how teams are ranked"*, and could not express hybrid events where Rank 1 and Rank 2 are decided by an ordered tile progression ladder (with equivalent tiles per tier), Rank 3+ by most points or most tiles, and no team may hold two ranks.

## Decision

1. **Decouple Points Usage from Ranking Structure:**
   - Add optional `useTilePoints` on `EventConfig` (`true` by default, falling back to `scoringMode !== 'tile_count'` for existing live events per Rule 6). When `false`, point inputs, corner badges, and Scoreboard point columns are hidden and points-based ranking criteria fall back to tile counts.
2. **Sequential Rank Slots + Remaining Ranks:**
   - Add optional `rankingConfig` on `EventConfig` containing 1-click `preset` metadata, ordered `slots` (e.g. `#1`, `#2`, ...), a `remainingRule` fallback, and an optional `progressionTiers` ladder.
   - `rankStandingsWithConfig` evaluates slots top-to-bottom, removing each slot's winner from the remaining pool before computing the next rank so no team can claim two positions. Each slot uses clean default tie-breakers with an optional per-slot custom tie-breaker override list (`earliest_time`, `tier_tile_count`, `furthest_board_points`, `furthest_board_tiles`, `total_points`, `tile_count`, `hard_tiles`, `last_completion_time`).
   - Existing live events without `rankingConfig` continue ranking identically to their legacy `scoringMode` (including preserving exact `board_race` tie-break order).
3. **Cycle-Safe Recursive Prerequisite Validation & `completedAt` Timing:**
   - `computeValidlyReachedTileIds` runs a cycle-safe bottom-up fixed point over scored tiles: a tile only counts toward the **Tile Progression Ladder** when its configured prerequisites / unlock conditions are also scored all the way back to starting tiles. This prevents out-of-order completions or reverted middle tiles from counting while supporting branching OR paths.
   - Tie-breakers within a tier use `completedAt` (editable by mods on approval, falling back to `submittedAt`), gated by `scoreOnVerifiedOnly`.
4. **Shared Zero-Dependency Module & Spoiler-Safe Summary:**
   - All ranking, prerequisite-chain, and ladder logic lives in `functions/src/shared/progression.ts` (re-exported by `src/domain/conditions.ts`) so the React client and Cloud Functions `progressionSync` stay in exact parity.
   - `standings/summary` stores only spoiler-safe `progressionTierLabel` / `progressionTierIndex` / `progressionReachedAt` / `rankedByLabel` and explicitly omits `progressionReachedTileId`.

## Considered Options

- **Contiguous tier check without prerequisite chains:** Rejected because it breaks branching OR paths and misses reverted prerequisite tiles that aren't listed on the top progression ladder.
- **Hardcoded race-only podium banner:** Rejected because it could not place teams cleanly at Rank 3+ or support customizable tie-breakers across events.
- **Use `verifiedAt` instead of `completedAt` for race tie-breakers:** Rejected because slow moderator review latency would unfairly decide podium finishes.

## Consequences

- `boardEditor` keeps `rankingConfig.progressionTiers` in sync automatically on `rename_tile_id` and `delete_tile`.
- `firestore.rules` validates optional `useTilePoints` and `rankingConfig` on `events/{eventId}/config/{docId}` while remaining backward-compatible with all existing live documents.

## Post-Launch Update (2026-12-26)

- **Multi-Board `showBoardPoints` / `showTotalPoints` Toggles**: Added optional booleans `showBoardPoints` and `showTotalPoints` inside `rankingConfig` (both defaulting to `true` for Rule 6 backward compatibility; fits within the existing 10-key `rankingConfig` map in `firestore.rules` with zero rules changes so PR previews work immediately). Single-board events ignore `showBoardPoints` and always show their total while `useTilePoints` is enabled.
- **Threshold Auto-Detection & Tie-Breaker Alignment**: Added `resolveBoardProgressTarget` in `functions/src/shared/progression.ts` to extract single-board unlock/finish thresholds from the next board's `unlockConditions` or final board's `raceFinishConditions` (displaying `Board: 2 / 10 pts`, `Board: 90 / 100 pts`). Disabling `showTotalPoints` or `showBoardPoints` removes hidden metrics from default tie-breakers and fallback comparisons, warns in **Designer → Scoring** if custom slots/tie-breakers still reference them, switches the Scoreboard progress chart to Tiles Completed Over Time, and hides cross-board split points / Most Points MVP in `TeamHoverTooltip` and `TeamScorecardModal`.
