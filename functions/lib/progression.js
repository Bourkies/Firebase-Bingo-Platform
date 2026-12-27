"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.onTeamAccessOverrideUpdated = exports.onBoardWritten = exports.onAdjustmentWritten = exports.onSubmissionWritten = void 0;
const firestore_1 = require("firebase-functions/v2/firestore");
const progressionAdmin_1 = require("./adapters/progressionAdmin");
const progressionSync_1 = require("./core/progressionSync");
async function syncForTeamChange(eventId, before, after, submissionHint) {
    const beforeTeam = typeof before?.teamId === 'string' && before.teamId ? before.teamId : null;
    const afterTeam = typeof after?.teamId === 'string' && after.teamId ? after.teamId : null;
    const sync = (0, progressionAdmin_1.createProductionProgressionSync)();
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
exports.onSubmissionWritten = (0, firestore_1.onDocumentWritten)('events/{eventId}/submissions/{subId}', async (event) => {
    const before = event.data?.before.data();
    const after = event.data?.after.data();
    if (!(0, progressionSync_1.shouldRunSubmissionProgressionSync)(before, after)) {
        return;
    }
    const submissionHint = {
        beforeStatus: typeof before?.status === 'string' ? before.status : null,
        afterStatus: typeof after?.status === 'string' ? after.status : null,
    };
    await syncForTeamChange(event.params.eventId, before, after, submissionHint);
});
/**
 * Recomputes `teamAccess/{teamId}` and `standings/summary` whenever a manual
 * Score Adjustment is created, changed, or revoked.
 */
exports.onAdjustmentWritten = (0, firestore_1.onDocumentWritten)('events/{eventId}/adjustments/{adjId}', async (event) => {
    const before = event.data?.before.data();
    const after = event.data?.after.data();
    if (!(0, progressionSync_1.shouldRunAdjustmentProgressionSync)(before, after)) {
        return;
    }
    await syncForTeamChange(event.params.eventId, before, after);
});
/**
 * Recomputes `teamAccess/{teamId}` and `standings/summary` whenever progression-relevant
 * fields on a board document change (ignores cosmetic layout/description/artwork edits).
 */
exports.onBoardWritten = (0, firestore_1.onDocumentWritten)('events/{eventId}/boards/{boardId}', async (event) => {
    const before = event.data?.before.data();
    const after = event.data?.after.data();
    if (!(0, progressionSync_1.hasProgressionBoardDocChanged)(before, after)) {
        return;
    }
    await (0, progressionAdmin_1.createProductionProgressionSync)().syncEventProgression(event.params.eventId);
});
/**
 * Recomputes `teamAccess/{teamId}` and `standings/summary` ONLY when an Event Admin
 * changes `manualUnlockedBoardIds` or `manualLockedBoardIds` (prevents self-trigger loops).
 */
exports.onTeamAccessOverrideUpdated = (0, firestore_1.onDocumentWritten)('events/{eventId}/teamAccess/{teamId}', async (event) => {
    const before = event.data?.before.data();
    const after = event.data?.after.data();
    if (!(0, progressionSync_1.hasManualAccessOverridesChanged)(before, after)) {
        return;
    }
    await (0, progressionAdmin_1.createProductionProgressionSync)().syncTeamProgression(event.params.eventId, event.params.teamId);
});
//# sourceMappingURL=progression.js.map