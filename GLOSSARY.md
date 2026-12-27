# Bingo Platform

A community bingo platform where teams complete task tiles, submit evidence for review, and compete on a live scoreboard.

## Language

**Scored Tile**:
A tile on a team's board whose current status counts toward points under the event's verification-gating rule.
_Avoid_: completed tile (when referring specifically to point-earning tiles), approved tile

**Completion Time**:
The timestamp when a team completed a tile—distinct from submission creation and moderator verification—preserved across minor-fix feedback (even if saved as a draft while fixing), and reset only when a moderator marks the tile incomplete/reset or when a submission is voluntarily or moderator-reverted from `submitted` to draft.
_Avoid_: verified time, review time

**Team Progress**:
A team's per-tile status and **Completion Time** snapshot cached per team so public views render boards and standings without reading individual submissions.
_Avoid_: bingo state, team cache

**Standing**:
A team's ranked leaderboard position computed sequentially across the event's configured **Rank Slots** and fallback rule (supporting Total Points, Tile Count, **Tile Progression Ladder**, and multi-**Board** progression).
_Avoid_: rank entry, leaderboard row

**Rank Slot**:
A configured leaderboard position (such as 1st or 2nd place) evaluated sequentially by a chosen criterion and optional tie-breakers; once a team claims a **Rank Slot**, it is excluded from all lower slots and the fallback rule.
_Avoid_: prize tier, podium rule

**Tile Progression Ladder**:
An ordered list of milestone tiers (highest to lowest) where each tier contains one or more equivalent tiles; a tile only counts toward the ladder when its prerequisite chain of **Scored Tiles** is unbroken back to starting tiles.
_Avoid_: tile order list, race path

**Board**:
An ordered stage within an event holding its own tile layout, artwork, and optional **Unlock Condition**. Standard events have one **Board**; progressive events chain multiple **Boards**.
_Avoid_: stage page, sheet, tier

**Unlock Condition**:
A composable rule combining completed tiles, point sums across one or more **Boards**, tile counts, or completion of all standard tiles on a **Board**, used to gate **Boards**, tiles, **Bonus Tiles**, and the **Race Finish**.
_Avoid_: threshold rule, gate expression

**Bonus Tile**:
A tile excluded from standard-tile completion counts so it can reward completing a set of tiles or optional side tasks—optionally auto-completing the moment its **Unlock Condition** is met.
_Avoid_: mock tile, extra point tile

**Score Adjustment**:
An audited manual bonus or penalty applied by an Event Admin or Event Mod to a team's total score or to a specific **Board**, carrying a mandatory reason and revocable status.
_Avoid_: manual points, bounty edit

**Race Finish**:
The event-level **Unlock Condition** whose satisfaction timestamp determines when a team completed a Board Progression Race.
_Avoid_: final tile time, event end

**Standings Summary**:
A spoiler-free leaderboard snapshot containing only team ranks, **Rank Slot** labels, current **Board**, **Tile Progression Ladder** tier labels, point totals, and finish timestamps—never individual tile IDs, tile states, or evidence.
_Avoid_: public leaderboard, summary doc

**MVP Credit**:
A player's share of points (`tile points / contributors`) and count of **Scored Tiles** on a team, tracked by player identity rather than display name.
_Avoid_: player score, completion count

**Team Scorecard**:
The per-team breakdown modal on the Scoreboard listing the full roster (with Captain(s) pinned at the top), **MVP Credit** totals, tied auto-MVP badges (**Most Points** and **Most Tiles**), and **Team Voted MVPs**; on private Standings-Only boards or when rival scores are hidden, rival teams display roster, Captain(s), and **Team Voted MVPs** without individual tile or point counts.
_Avoid_: MVP box, team stats popup

**Team Voted MVP**:
One or more members manually selected on a team's roster (`teams/{teamId}.votedMvpIds`) by an **Event Admin** or that team's Captain to recognize voted post-event MVPs alongside automatic **Most Points** / **Most Tiles** leaders.
_Avoid_: manual MVP, captain pick

**Board Document**:
The bundled event configuration, tile definitions, and tile display order edited as one unit and persisted atomically per event.
_Avoid_: board state, layout JSON

**God View**:
An Event Admin-only (`events/{eventId}/members/{uid}.role == 'event_admin'`) view toggle on Board and Scoreboard that lifts `setupModeEnabled`, `censorTilesBeforeEvent`, and disabled Overview gates, allows inspecting locked tiles, and (unless overridden by `adminPrivateViewPolicy`) shows all teams on private boards. It never grants Event Mods or non-staff Site Admins elevated Board/Scoreboard access and never permits cross-team submission edits on the Board.
_Avoid_: mod view, bypass mode

**Fair-Play View**:
The default competitor-equivalent view on Board and Scoreboard where Admins experience the same visibility, censorship, setup-mode, overview, and private-board team locks as a player on their own team, while retaining access to staff hubs (`Review Queue`, `Teams`, `Users & Roles`, `Designer`).
_Avoid_: player mode, limited admin view

**View As Preview**:
An ephemeral, client-side, read-only Event Admin preview mode (never persisted to Firestore) for inspecting the current event as a **Spectator**, **Player**, **Captain** (even if a team has no real captain assigned), or **Event Mod**, with any team or no team, and under **Current Settings**, **Simulate Live**, or **Simulate Censored**. Respects the `force_own_team_if_player` Fair-Play lock on private boards and intercepts all mutation actions before writing to Firestore.
_Avoid_: impersonation mode, fake login

**Admin Name**:
An event-scoped name entered by an Event Admin for a member (`events/{eventId}/members/{uid}.adminName`). Acts as a pre-join placeholder under Discord-first priority, becomes the primary display name under Admin-first priority, or overrides Discord unconditionally when **Force Admin Name** (`forceAdminName`) is enabled.
_Avoid_: pre-join name, admin override

**Team Colorway**:
A team's unique ordered `(primaryColor, secondaryColor)` pair selected from the 10-color platform palette (100 distinct combinations; matching primary and secondary yields a solid team). Unassigned teams render in neutral slate gray with a cycling trim color and do not reserve a colorway slot.
_Avoid_: team hex, random team color

**Site Admin**:
A global platform role (`users/{uid}.isSiteAdmin`) for creating/deleting draft events, assigning Event Admins & Mods, managing global Site Admins, and configuring site settings (`siteTitle`, featured event). Does **not** automatically grant Event Admin or Event Mod access inside individual events.
_Avoid_: global event admin, super admin

**Event Admin**:
An event-scoped organizer (`events/{eventId}/members/{uid}.role == 'event_admin'`) with full control over that event's lifecycle (`draft` / `active` / `archived`, `isHiddenFromHome`), board designer, teams, users/roles, and God View.
_Avoid_: site admin, organizer

**Cover Image**:
An optional spoiler-safe event banner (`coverImageUrl`) always shown on the Home Page event card regardless of Setup or Censor Mode.
_Avoid_: board image, thumbnail

**Censored Board Image**:
An optional alternate board background (`censoredBoardImageUrl`) displayed on the Board Page (and on Home if no **Cover Image** is set) while `censorTilesBeforeEvent` is enabled, without exposing the real `boardImageUrl`.
_Avoid_: blurred board, teaser image

**Spoiler-Protected Board**:
An event board whose real artwork must not appear on public records, active whenever the event is a draft, in Setup Mode, or in Censor Mode.
_Avoid_: hidden board, private board (reserved for team-isolated visibility)

**Featured Event**:
The event pinned in global site settings as the Home Page hero and default fallback; for non-staff visitors, it automatically falls back to the newest publicly active event when the pinned event is not publicly active.
_Avoid_: active event, default event

**Legacy Account**:
An unclaimable historical player record created when importing legacy event submissions that have no Discord identity.
_Avoid_: placeholder account, ghost user

**Tile Identity Icon**:
An optional 1–6 layer boss/item emblem (`iconStamp`) composed in the Board Designer from OSRS Wiki search results, scaled `File:` thumbnails, or direct/GIF/Postimg low-res URLs. Displayed in player-facing modals, Recent Scored Activity, and hover tooltips (never forced onto the SVG board artwork, and omitting empty boxes when unset).
_Avoid_: tile stamp (reserved for status-completion overlay stamps on the board)
