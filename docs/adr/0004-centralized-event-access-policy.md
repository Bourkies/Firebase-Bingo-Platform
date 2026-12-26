# Centralized Event Access Policy and Admin-Only God View

All UI authorization, visibility, censorship, setup-mode, fair-play, archive, and offline write guards are evaluated in one pure module ([`src/domain/accessPolicy.ts`](../../src/domain/accessPolicy.ts)) consumed via [`src/hooks/useEventAccessPolicy.ts`](../../src/hooks/useEventAccessPolicy.ts).

## Considered Options

- **Let Event Mods keep God View on Board & Scoreboard**: rejected because Event Mods focus on the Review Queue; giving them God View leaks hidden boards and other teams' private progress on the player-facing pages.
- **Let Admins edit other teams' submissions directly from the Board in God View**: rejected in favor of strict own-team submission editing on the Board; Admins can inspect other teams' or locked tiles read-only from the Board and use the Review Queue for moderation actions.
- **Auto-lift censorship or lock submissions using `startTime` / `endTime`**: rejected to keep access behavior consistent with `firestore.rules` and avoid clock-skew or grace-period surprises; explicit toggles (`setupModeEnabled`, `censorTilesBeforeEvent`, `status === 'archived'`) remain the sole access gates.
- **Restrict `firestore.rules` on `board/tiles` and `progress/{teamId}` for `event_mod`**: rejected because `syncTeamProgressFromSubmissions` runs client-side under the moderating user's auth context and requires `isEventMod` read/write access on those paths when moderating in the Review Queue.

## Consequences

- **Strict Admin-only God View**: `isEffectiveGodView` is only ever `true` for `event_admin` / `site_admin` when permitted by `adminPrivateViewPolicy` and toggled to `god_view`. Event Mods never see the Fair-Play / God-View toggle and experience Board, Scoreboard, and SubmissionModal as normal players while retaining full Review Queue access. The duplicate toggle in `AdminPage` is removed so `Navbar` is the single canonical control.
- **No Fair-Play censor or overview leak**: `ScoreboardPage` and `BoardPage` gate `setupModeEnabled`, `censorTilesBeforeEvent`, and `enableOverviewPage === false` solely on `!isEffectiveGodView`, and `Navbar` unifies Scoreboard link visibility on `enableOverviewPage` (legacy `showScoreboard` stays in the schema only for backward compatibility).
- **`adminPrivateViewPolicy` is active**: `allow_toggle` lets Admins toggle Fair Play ↔ God View; `force_own_team_if_player` locks any Admin (including Site Admin) assigned to a team to Fair-Play own-team view on private boards while leaving teamless Admins unlocked; `all_teams` grants Admins all-team visibility on private boards even in Fair Play without bypassing censorship, setup mode, or locked-tile clicks.
- **Own-team-only Board edits**: `canEditTeamSubmission` is folded into `policy.submission.canEdit(teamId, status)` and strictly forbids cross-team, `locked`, and `verified` edits on the Board.
- **Uniform archived & offline gating**: Event-scoped mutations are read-only whenever `eventStatus === 'archived'` (even for Site Admins, matching [ADR 0003](./0003-board-editor-engine-and-persistence-seam.md)), while Site Admins keep Multi-Event Manager and global user profile controls when online. Direct-write hubs (`SubmissionModal`, `AdminPage`, `CaptainPage`, `UsersPage`, Multi-Event Manager) are disabled offline while Board Designer keeps local-draft editing available.
- **Draft events in Navbar switcher**: `draft` events are hidden only from logged-out spectators (unless currently selected).

## Post-Launch Update (2026-12-26)

- **Event Admin View As Preview (`policy.preview`)**: Added an ephemeral, in-memory preview overlay (`uiStore.viewAs`, never persisted to Firestore or `localStorage`) allowing eligible **Event Admins** to inspect the current event as `spectator`, `player`, `captain` (even on teams without a real captain assigned), or `event_mod`, with any team or no team, and under `current`, `simulate_live`, or `simulate_censored` event states.
- **Fair-Play Lock & Read-Only Safety**: `preview.canUse` obeys `adminPrivateViewPolicy === 'force_own_team_if_player'` on private boards (playing admins assigned to a team cannot use View As). While active, forms render the simulated role's true enabled/disabled states for accurate visual verification, while all Firestore write handlers intercept mutations with a preview toast. Requires zero `firestore.rules` changes because Firestore subscriptions continue using real Event Admin read authority (`preview.realIsEventMod`).
