# ADR 0010: Multi-Board Progression, Unified Conditions, Bonuses & Race Mode

- **Status:** Accepted
- **Date:** 2026-12-25
- **Context:** AU OSRS 2027 K'rillion Bingo & Trivia (and future multi-stage community bingos)

## Context

The platform previously modeled every event as one bundled tile document (`events/{eventId}/board/tiles`), one `boardImageUrl`, tile-ID-only DNF prerequisites (`string[][]`), and a single points-first scoreboard ranking. Supporting multi-board progressive races like K'rillion requires real per-team spoiler isolation for locked boards, composable point-threshold and tile-based unlock conditions, flexible bonus/penalty awards, race-based standings, and optional captain-only submissions—without inflating Firestore read costs or making single-board events harder to configure.

## Decision

1. **Ordered Multi-Board Architecture with Progressive Disclosure:**
   - Every event holds `1..N` ordered **Boards**. Single-board events hide multi-board tabs, unlock builders, and board switchers until an admin adds a second board; legacy 1.0 imports land cleanly as 1 board.
   - Spoiler-safe board index metadata (`id`, `order`, `title`, `hideTitleUntilUnlocked`, optional `coverImageUrl`, optional `censoredBoardImageUrl`, `unlockConditions`) lives on `config/main` (**0 extra reads** to render the board strip).
   - Real `boardImageUrl` and packed `tiles` live inside rules-gated `events/{eventId}/boards/{boardId}` (**1 read per unlocked board**, cached offline in IndexedDB). Clicking a locked board shows its optional `censoredBoardImageUrl` (or no board artwork when omitted) plus a live unlock checklist.
   - `tileId` is globally unique across all boards in an event so `progress.tileStates[tileId]`, submissions, and cross-board conditions stay flat and zero-waste.

2. **Server-Trusted Unlock State & 1-Read Spoiler-Free Standings:**
   - A Cloud Function trigger maintains `events/{eventId}/teamAccess/{teamId}` (`unlockedBoardIds`, plus Event Admin manual unlock/lock overrides where manual locks take precedence over auto-unlocks and manual unlocks). Board unlocks are live-recomputed on revocations/DQs rather than sticky.
   - A Cloud Function trigger maintains a single spoiler-free `events/{eventId}/standings/summary` doc (**1 read** for the entire Scoreboard) backing the 4-level **Scoreboard Visibility** (`public`, `members_only`, `own_team_only`, `disabled`).

3. **Unified Firestore-Safe Condition Engine:**
   - One DNF condition representation (`Array<{ allOf: ConditionClause[] }>`, using `{ allOf }` objects to avoid Firestore's nested-array restriction) supports `tile`, `board_points` (single board or summed across multiple boards), `board_tiles` (single or multi-board), and `all_standard_tiles` (excluding **Bonus Tiles**).
   - Reused across **Board Unlocks**, **Tile Prerequisites**, **Bonus Tiles**, and **Race Finish Conditions**, paired with a dedicated `boardUnlockOnVerifiedOnly` toggle (default `true`) so unverified puzzle submissions cannot unlock locked boards.

4. **Two-Path Bonuses & Penalties:**
   - **Bonus Tiles:** Any tile can be flagged `isBonusTile` (excluded from `all_standard_tiles` counts to prevent circular dependencies) with optional `autoCompleteOnUnlock` for automatic rewards such as a `+5 pt` full-board completion bonus.
   - **Score Adjustments:** Audited `+bonus` / `-penalty` records in `events/{eventId}/adjustments/{adjId}`, scoped to either a specific **Board** (affecting its subtotal, unlock thresholds, and total score) or the overall event (total score only), with mandatory reason, revocation support, and write access for Event Admins and Event Mods.

5. **Scoring/Ranking Modes, Permissions & Self-Documenting UX:**
   - Three selectable ranking modes: `total_points` (default), `tile_count` (no-points mode), and `board_race` (fastest **Race Finish** → furthest unlocked board → uncapped furthest-board points → total points overall → earliest **Completion Time**, plus an overall-points leader highlight excluding 1st & 2nd place).
   - Optional `captainOnlySubmissions` toggle (default `false`) enforced in UI and `firestore.rules`.
   - Audited manual `completedAt` datetime editor in the Review Queue (respecting Local/UTC display toggle) so staff can align tie-breakers to Discord timestamps.
   - Standardized concise `?` `<HelpTip>` popovers across Admin and Designer controls.

## Considered Options

- **Pack all boards into `events/{eventId}/board/tiles` and hide locked boards in the UI:** rejected because locked board artwork and tile tasks would leak in Firestore network responses.
- **Store `unlockedBoardIds` on team-writable `events/{eventId}/progress/{teamId}`:** rejected because a player could spoof their unlock state and read locked board documents directly.
- **Build a standalone Daily Bounties tracker and claim queue:** rejected to avoid confusing event staff with a second submission workflow when Discord announcements + manual **Score Adjustments** already cover it.
- **Cap furthest-board progression points at each board's minimum threshold for tie-breakers:** rejected in favor of uncapped furthest-board points, which is simpler and rewards extra progress on the active board.
- **Sticky board unlocks after tile revocation/DQ:** rejected in favor of live recomputation (with Event Admin manual override) so disqualified teams cannot keep progressing locked-again boards unless explicitly exempted.

## Consequences

- **Positive:** Single-board events remain simple and backwards compatible (and optional schema fields keep pre-Milestone-2 Firestore rules safe for single-board writes). Multi-board races gain true Firestore-level spoiler protection, minimal per-board reads, flexible cross-board conditions, and reusable bonuses/penalties.
- **Negative / Trade-offs:** Milestone 2 requires updating `firestore.rules` and deploying a Cloud Function trigger for `teamAccess` and `standings/summary`. Multi-board events enforce globally unique `tileId`s across boards.
