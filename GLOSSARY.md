# Bingo Platform

A community bingo platform where teams complete task tiles, submit evidence for review, and compete on a live scoreboard.

## Language

**Scored Tile**:
A tile on a team's board whose current status counts toward points under the event's verification-gating rule.
_Avoid_: completed tile (when referring specifically to point-earning tiles), approved tile

**Completion Time**:
The timestamp when a team completed a tile—distinct from submission creation and moderator verification—preserved across minor fixes and reset only if the tile was not actually completed or reverted to draft.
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
