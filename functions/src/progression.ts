import { onDocumentWritten } from 'firebase-functions/v2/firestore';
import { createProductionProgressionSync } from './adapters/progressionAdmin';
import {
  hasManualAccessOverridesChanged,
  hasProgressionBoardDocChanged,
  shouldRunAdjustmentProgressionSync,
  shouldRunSubmissionProgressionSync,
  type SubmissionSyncHint,
} from './core/progressionSync';

async function syncForTeamChange(
  eventId: string,
  before: Record<string, unknown> | undefined,
  after: Record<string, unknown> | undefined,
  submissionHint?: SubmissionSyncHint
): Promise<void> {
  const beforeTeam =
    typeof before?.teamId === 'string' && before.teamId ? before.teamId : null;
  const afterTeam =
    typeof after?.teamId === 'string' && after.teamId ? after.teamId : null;
  const sync = createProductionProgressionSync();

  if (beforeTeam && afterTeam && beforeTeam !== afterTeam) {
    await sync.syncEventProgression(eventId);
    return;
  }
  const targetTeam = afterTeam || beforeTeam;
  if (targetTeam) {
    await sync.syncTeamProgression(eventId, targetTeam, { submissionHint });
    return;
  }
  await sync.syncEventProgression(eventId);
}

/**
 * Recomputes server-trusted `teamAccess/{teamId}` and spoiler-free `standings/summary`
 * whenever a progression-relevant submission change occurs.
 */
export const onSubmissionWritten = onDocumentWritten(
  'events/{eventId}/submissions/{subId}',
  async (event) => {
    const before = event.data?.before.data();
    const after = event.data?.after.data();
    if (!shouldRunSubmissionProgressionSync(before, after)) {
      return;
    }
    const submissionHint: SubmissionSyncHint = {
      beforeStatus: typeof before?.status === 'string' ? before.status : null,
      afterStatus: typeof after?.status === 'string' ? after.status : null,
    };
    await syncForTeamChange(event.params.eventId, before, after, submissionHint);
  }
);

/**
 * Recomputes `teamAccess/{teamId}` and `standings/summary` whenever a manual
 * Score Adjustment is created, changed, or revoked.
 */
export const onAdjustmentWritten = onDocumentWritten(
  'events/{eventId}/adjustments/{adjId}',
  async (event) => {
    const before = event.data?.before.data();
    const after = event.data?.after.data();
    if (!shouldRunAdjustmentProgressionSync(before, after)) {
      return;
    }
    await syncForTeamChange(event.params.eventId, before, after);
  }
);

/**
 * Recomputes `teamAccess/{teamId}` and `standings/summary` whenever progression-relevant
 * fields on a board document change (ignores cosmetic layout/description/artwork edits).
 */
export const onBoardWritten = onDocumentWritten(
  'events/{eventId}/boards/{boardId}',
  async (event) => {
    const before = event.data?.before.data();
    const after = event.data?.after.data();
    if (!hasProgressionBoardDocChanged(before, after)) {
      return;
    }
    await createProductionProgressionSync().syncEventProgression(event.params.eventId);
  }
);

/**
 * Recomputes `teamAccess/{teamId}` and `standings/summary` ONLY when an Event Admin
 * changes `manualUnlockedBoardIds` or `manualLockedBoardIds` (prevents self-trigger loops).
 */
export const onTeamAccessOverrideUpdated = onDocumentWritten(
  'events/{eventId}/teamAccess/{teamId}',
  async (event) => {
    const before = event.data?.before.data();
    const after = event.data?.after.data();
    if (!hasManualAccessOverridesChanged(before, after)) {
      return;
    }
    await createProductionProgressionSync().syncTeamProgression(
      event.params.eventId,
      event.params.teamId
    );
  }
);
