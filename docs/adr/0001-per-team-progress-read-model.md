# Use per-team progress documents as the sole cached read model

Public board and scoreboard views need live team tile states, standings, points-over-time charts, MVPs, and activity feeds without querying raw `submissions` collections. We keep `events/{eventId}/progress/{teamId}` (one document per team, already subscribed at app root for the Board) as the sole cached read model and do not maintain a separate `events/{eventId}/summary/leaderboard` document, avoiding `2T` extra reads and `1` extra write on every submission or moderation while keeping everything inside Firestore and the web app.

## Considered Options

- **Query `events/{eventId}/submissions` on the Scoreboard**: rejected because read cost scales with total submissions (`O(N)`) per spectator.
- **Maintain `events/{eventId}/summary/leaderboard`**: rejected because the SPA already subscribes to `progress/{teamId}` (`T` documents) for the Board, no external consumer reads the summary document, and the chart and activity feed still require per-tile timestamps from `progress`.
- **Periodic aggregation via an external Discord bot / home server**: rejected to avoid self-hosted operational dependencies.

## Consequences

Total session read overhead for Board + Scoreboard combined stays `2 + 2T` documents (`config/main`, `board/tiles`, `T` teams, `T` progress docs), with `0` extra reads when switching views and `0` summary-sync writes on the submission hot path. If an external consumer ever needs a single-document summary later, it can be introduced via a Cloud Function trigger without changing the in-process scoring engine.
