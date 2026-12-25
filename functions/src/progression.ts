import { onDocumentWritten } from 'firebase-functions/v2/firestore';
import { createProductionProgressionSync } from './adapters/progressionAdmin';
import { hasManualAccessOverridesChanged } from './core/progressionSync';

/**
 * Recomputes server-trusted `teamAccess/{teamId}` and spoiler-free `standings/summary`
 * whenever a submission is created, updated, or deleted.
 */
export const onSubmissionWritten = onDocumentWritten(
  'events/{eventId}/submissions/{subId}',
  async (event) => {
    await createProductionProgressionSync().syncEventProgression(event.params.eventId);
  }
);

/**
 * Recomputes `teamAccess/{teamId}` and `standings/summary` whenever a manual
 * Score Adjustment is created or revoked.
 */
export const onAdjustmentWritten = onDocumentWritten(
  'events/{eventId}/adjustments/{adjId}',
  async (event) => {
    await createProductionProgressionSync().syncEventProgression(event.params.eventId);
  }
);

/**
 * Recomputes `teamAccess/{teamId}` and `standings/summary` whenever a board document changes.
 */
export const onBoardWritten = onDocumentWritten(
  'events/{eventId}/boards/{boardId}',
  async (event) => {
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
    await createProductionProgressionSync().syncEventProgression(event.params.eventId);
  }
);
