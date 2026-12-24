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
A team's ranked leaderboard position ordered by highest total points, then earliest latest **Completion Time** among **Scored Tiles**, then most **Scored Tiles**.
_Avoid_: rank entry, leaderboard row

**MVP Credit**:
A player's share of points (`tile points / contributors`) and count of **Scored Tiles** on a team, tracked by player identity rather than display name.
_Avoid_: player score, completion count

**Board Document**:
The bundled event configuration, tile definitions, and tile display order edited as one unit and persisted atomically per event.
_Avoid_: board state, layout JSON

**God View**:
An Admin-only (`event_admin` / `site_admin`) view toggle on Board and Scoreboard that lifts `setupModeEnabled`, `censorTilesBeforeEvent`, and disabled Overview gates, allows inspecting locked tiles, and (unless overridden by `adminPrivateViewPolicy`) shows all teams on private boards. It never grants Event Mods elevated Board/Scoreboard access and never permits cross-team submission edits on the Board.
_Avoid_: mod view, bypass mode

**Fair-Play View**:
The default competitor-equivalent view on Board and Scoreboard where Admins experience the same visibility, censorship, setup-mode, overview, and private-board team locks as a player on their own team, while retaining access to staff hubs (`Review Queue`, `Teams`, `Users & Roles`, `Designer`).
_Avoid_: player mode, limited admin view

**Admin Name**:
An event-scoped name entered by an Event Admin for a member (`events/{eventId}/members/{uid}.adminName`). Acts as a pre-join placeholder under Discord-first priority, becomes the primary display name under Admin-first priority, or overrides Discord unconditionally when **Force Admin Name** (`forceAdminName`) is enabled.
_Avoid_: pre-join name, admin override

**Team Colorway**:
A team's unique ordered `(primaryColor, secondaryColor)` pair selected from the 10-color platform palette (100 distinct combinations; matching primary and secondary yields a solid team). Unassigned teams render in neutral slate gray with a cycling trim color and do not reserve a colorway slot.
_Avoid_: team hex, random team color
