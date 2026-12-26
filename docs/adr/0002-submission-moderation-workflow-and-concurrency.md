# Two-category `needs_action` Completion Time policy and optimistic concurrency

The submission and moderation workflow keeps the 4 canonical statuses (`partially_complete`, `submitted`, `needs_action`, `verified`) so it aligns 1:1 with board tile styles and stamps, while distinguishing **minor fixes** from **incomplete/invalid submissions** via moderator preset categories and an explicit overridable `completionTimePolicy` (`'keep' | 'reset'`). Open submission and review modals stay live-synced without clobbering unsaved edits, and writes enforce optimistic concurrency in Firestore transactions so two users cannot silently overwrite each other.

## Considered Options

- **Add a 5th `rejected` status**: rejected because it adds new tile style, stamp, schema, and migration surface across the board when `needs_action` with a Completion Time policy captures both outcomes cleanly.
- **Unconditionally reset `completedAt` on every `needs_action`**: rejected because it penalizes teams on tie-breakers for minor fixes like a broken screenshot link or missing contributor tag.
- **Force-overwrite open modals on live snapshot updates**: rejected because it discards in-progress typing if a teammate or moderator saves simultaneously.
- **Hard-block self-team moderation in rules**: rejected to avoid deadlocking small clans or solo event organizers; instead the Review Modal displays a prominent warning banner when moderating one's own team.

## Consequences

- Pure transition logic, evidence validation, contributor resolution, audit diffs (including `CompletedAt`), revision tokens, review-queue filtering, and the live revision guard reducer live in [`src/domain/submission.ts`](../../src/domain/submission.ts).
- Saving a draft while resolving a minor-fix `needs_action` preserves both `completedAt` and `adminFeedback` until resubmission; voluntary `submitted → partially_complete` and moderator Revert to Draft always reset `completedAt = null`.
- Moderator direct draft→verified stamps `now` instead of draft creation `submittedAt`.
- Transactional save, moderation, per-team **Team Progress** sync, and shared-read/batch-write `recalculateAllEventProgress` run behind the 6-method `SubmissionStore` seam (`createSubmissionService` in `src/domain/submission.ts`) with two adapters: `firestoreSubmissionStore` (in `src/services/firestore.ts`) and `createInMemorySubmissionStore` (for unit concurrency tests).
- `saveTeamSubmission` and `moderateSubmission` check `expectedRevision` inside `transactSubmission`, throwing `SubmissionConflictError` on mismatch while keeping team-scoped progress reads; `recalculateAllEventProgress` reads `board/tiles`, `config/main`, and event-wide active submissions once (short-circuiting on 0 teams) and persists progress docs in a single chunked batch.
- Both `SubmissionModal` (`allow_empty` mode) and `AdminPage` (`require_existing` mode) consume the shared [`src/hooks/useLiveSubmissionGuard.ts`](../../src/hooks/useLiveSubmissionGuard.ts) hook so open modals live-refresh when clean, show a non-destructive **Load Latest** banner when dirty, and handle remote archival/removal without abruptly unmounting an open review.
- `firestore.rules` enforces matching non-mod player transition invariants (including `completedAt`, `adminFeedback`, `isArchived == false`, and append-only `history`).
