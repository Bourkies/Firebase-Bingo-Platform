# ADR 0005: Unified Identity Synchronization, Captain Branding & 10×10 Team Colorways

- **Status:** Accepted
- **Date:** 2026-12-24

## Context

Previously, display-name resolution was duplicated across `src/types/user.ts` and `functions/src/auth.ts` with subtle drift, player-initiated name updates silently failed against `firestore.rules` when trying to sync event members and team rosters from the client, `assignUserToTeam` ran five unbatched writes, `CaptainPage` allowed legacy roster editing with a 22-field fake `UserProfile` stub on removal, and teams used arbitrary single hex strings with no uniqueness guarantees or banner/icon support.

## Decision

1. **Cross-Tier Pure Identity Module (`functions/src/shared/identity.ts`)**: Place the zero-dependency identity resolution and roster-snapshot diff helpers inside `functions/src/shared/identity.ts` and re-export them from `src/domain/identity.ts`. Both Cloud Functions deploys and Vite/Vitest builds import the exact same source file with zero copy scripts.
2. **Per-Event Discord Guild Cache & Simplified Name Model**:
   - Remove player self-service display-name overrides (`userDisplayNameOverride`, `isNameLocked`, `hasSetDisplayName`, `promptForDisplayNameOnLogin`, first-login RSN modal) and replace the Navbar option with **Refresh Discord Profile** (`prompt=none` OAuth re-auth).
   - Always request `identify guilds.members.read` on Discord OAuth login. During `exchangeDiscordCode`, fetch member profiles for all distinct `discordGuildId`s configured on `draft`/`active` events (plus optional `DISCORD_GUILD_ID` fallback) and cache them in `users/{uid}.discordGuildProfiles`.
   - Move **Admin Name** (`adminName`) and **Force Admin Name** (`forceAdminName`) onto `events/{eventId}/members/{uid}` so Event Admins can manage competition names without write access to `users/{uid}`.
   - Add `discordGuildId` and `displayNamePreference` (`'discord' | 'admin'`) to `events/{eventId}/config/main`.
3. **Server-Side Fan-Out Triggers (`functions/src/sync.ts`)**:
   - `onUserProfileUpdated` fans out Discord profile, guild-profile, avatar, and `hasLoggedIn` changes into all non-archived event member docs and team rosters, skipping archived events so historical snapshots remain immutable.
   - `onEventConfigUpdated` re-resolves all members in a non-archived event whenever `displayNamePreference` or `discordGuildId` changes.
   - Both triggers short-circuit when relevant fields are unchanged to prevent feedback loops. Client-side `updateUserSiteProfile` no longer attempts member/team writes.
4. **Atomic Roster & Branding Engine (`src/domain/roster.ts`)**:
   - Execute single-user roster mutations, captain transfers, member identity edits, team creation, and team branding updates inside Firestore `runTransaction`.
   - Use chunked 450-op `writeBatch` for `deleteTeam`.
   - Remove all Captain permissions from `users` and `members`; Captains can only edit branding (`name`, `color`, `primaryColor`, `secondaryColor`, `iconUrl`, `bannerUrl`) on their own team via the renamed **Teams** hub (`TeamsPage`).
5. **10×10 Ordered-Pair Team Colorways (`src/domain/teamColors.ts`)**:
   - Curate a 10-color high-contrast palette yielding 100 unique ordered `(primaryColor, secondaryColor)` pairs (including solid pairs where `primary === secondary`).
   - New teams start in non-selectable neutral slate gray (`primaryColor: null`) with an auto-cycling trim color (wrapping every 10 teams) that does not reserve any colorway slot.
   - Enforce ordered-pair uniqueness transactionally across all team docs in the event.
   - Legacy imports deterministically assign distinct pairs via `getLegacyAssignedColorPair(index)`.

## Consequences

- Display names and avatars are always resolved identically on client and server without relying on stale cached `displayName` fields.
- Changing Discord nicknames/avatars or flipping an event's `displayNamePreference` propagates cleanly past `firestore.rules` to every non-archived event.
- Concurrent roster edits and team colorway claims cannot drop teammates or assign colliding colorways. Teams support multiple co-captains (`eventMember.isCaptain == true`), with summary `captainId`/`captainName` retaining the current captain when present or automatically promoting a remaining co-captain on demotion, team transfer, or removal.
- Scoreboard charts render solid lines for single-color teams and crisp dashed secondary overlays for two-tone teams, with `TeamIcon` and optional Board team banners.

## Pass 2 Update (2026-12-25)

1. **Single-Authority Cross-Event Fan-Out**: Removed synchronous inline `syncUserAcrossNonArchivedEvents` calls from `exchangeDiscordCode` and `devSignInAsPersona`. The `onUserProfileUpdated` Firestore trigger (`onDocumentUpdated('users/{uid}')`) is now the sole authority for cross-event user identity fan-out, eliminating double fan-out reads/writes on every login and dev sign-in while keeping brand-new non-pre-registered signups free of unnecessary trigger invocations. Fixed `discordGuildProfiles` diffing to be key-order-independent and short-circuited `isLegacyAccount === true`.
2. **Transient Discord Guild-Lookup Retention & Active Guild Pruning**: During `exchangeDiscordCode`, guild member lookups now distinguish `403`/`404` (`not_member` → omit/remove cached guild entry) from transient errors (`429`/`5xx`/network throw → warn and preserve any previously cached entry). Guilds no longer configured on any `draft`/`active` event (or `DISCORD_GUILD_ID`) are still pruned so `users/{uid}.discordGuildProfiles` stays bounded below the 50-entry rule cap.
3. **Two-Seam Deep Core (`functions/src/core/authIdentity.ts`)**: Extracted all OAuth profile upsert, shared `assembleUserProfile`, emulator dev sign-in (with unified `DISCORD_GUILD_ID` fallback), and two-wave batched `getAll` identity fan-out (skipping archived events before reading `config/main` and `teams`) into a Firebase-free core module behind `DiscordOAuthAdapter` (`functions/src/adapters/discordOAuth.ts`) and `ServerAuthStore` (`functions/src/adapters/firebaseAdmin.ts`). `auth.ts`, `devAuth.ts`, and `sync.ts` are now thin transport handlers with zero cross-imports, unit-tested directly via `tests/functionsAuthSync.test.ts`.

## Post-Launch Update (2026-12-26)

1. **Captain & Admin Team Voted MVPs (`votedMvpIds`)**: Extended `TeamDefinitionSchema` and the `firestore.rules` Captain `allow update` whitelist with optional `votedMvpIds` (`<= 20` member UIDs), allowing both Event Admins and Team Captains to toggle multiple Team Voted MVPs on their own non-archived team via `TeamsPage` (auto-pruned when a member is removed or moved to another team).
2. **Event-Aware Picker & Orphan-Free `deleteTeam`**: `TeamsPage` now subscribes to `events/{eventId}/members` to power a searchable grouped combobox (**In This Event** using effective event names above **Other Site Users**), and `deleteTeam` cleans up orphaned `submissions`, `teamAccess/{teamId}`, `progress/{teamId}`, and `adjustments` alongside the team document.

## Pass 3 Update (2026-12-27)

1. **Inverted Narrow `RosterStore` Seam**: Replaced the hollow 9-workflow `RosterStoreAdapter` pass-through with a narrow `RosterStore` + `RosterTransaction` port (`src/domain/roster.ts`) so `createRosterService(store, nowFn?)` owns all 9 workflows, shared `runTeamAssignment`, and `deleteTeam`'s `planTeamProgressReset` cleanup across both `firestoreRosterStore` (`src/services/firestore/roster.ts`) and `createInMemoryRosterStore` (`tests/roster.test.ts`). Exported `getUserProfile` from `src/services/firestore/roster.ts` to eliminate duplication in `eventLifecycle.ts`.
2. **Canonical Roster Rebuild & Shared Identity Helpers**: Exported `rebuildTeamRosterFromMembers` (sorting captains first then `numeric: true, sensitivity: 'base'`, pruning `votedMvpIds`, and enforcing 4-step `hasLoggedIn` precedence: legacy `false` → `usersByUid` → `previousRosterByUid` → conservative `false`), `getDiscordIdentityDisplay`, `buildFallbackUserForEventMember`, and `EventStaffModal` picker helpers (`filterAssignableStaffUsers` / `classifyEventStaffAddInput`) from `src/domain/roster.ts`. `eventCheckpoint.ts` now reuses `rebuildTeamRosterFromMembers` and `progressReset.ts`'s `AdjustmentRevokePatch` (paired with shared `buildAdjustmentRevokeBatchOp`).
3. **Cache-Miss `uid` Resolution & People-Hub Hardening**: `assignUserToTeam`, `updateEventMemberRole`, and `assignEventStaff` now accept `uid` (+ optional `fallbackMember`) so `TeamsPage` and `EventStaffModal` never silently drop edits on `usersStore` cache misses while preserving real global `UserProfile` data and ADR-0008 archived-event staff editing. `UsersPage` now enforces per-row busy locks, error toasts, and `eventId`-scoped draft resets; `EventStaffModal` uses a single searchable combobox + Discord snowflake input; `SiteEventsTab` reuses `TypedConfirmModal` for draft deletion.
