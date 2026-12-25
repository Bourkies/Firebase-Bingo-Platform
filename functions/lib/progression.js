"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.onTeamAccessOverrideUpdated = exports.onBoardWritten = exports.onAdjustmentWritten = exports.onSubmissionWritten = void 0;
const firestore_1 = require("firebase-functions/v2/firestore");
const progressionAdmin_1 = require("./adapters/progressionAdmin");
const progressionSync_1 = require("./core/progressionSync");
/**
 * Recomputes server-trusted `teamAccess/{teamId}` and spoiler-free `standings/summary`
 * whenever a submission is created, updated, or deleted.
 */
exports.onSubmissionWritten = (0, firestore_1.onDocumentWritten)('events/{eventId}/submissions/{subId}', async (event) => {
    await (0, progressionAdmin_1.createProductionProgressionSync)().syncEventProgression(event.params.eventId);
});
/**
 * Recomputes `teamAccess/{teamId}` and `standings/summary` whenever a manual
 * Score Adjustment is created or revoked.
 */
exports.onAdjustmentWritten = (0, firestore_1.onDocumentWritten)('events/{eventId}/adjustments/{adjId}', async (event) => {
    await (0, progressionAdmin_1.createProductionProgressionSync)().syncEventProgression(event.params.eventId);
});
/**
 * Recomputes `teamAccess/{teamId}` and `standings/summary` whenever a board document changes.
 */
exports.onBoardWritten = (0, firestore_1.onDocumentWritten)('events/{eventId}/boards/{boardId}', async (event) => {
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
    await (0, progressionAdmin_1.createProductionProgressionSync)().syncEventProgression(event.params.eventId);
});
//# sourceMappingURL=progression.js.map