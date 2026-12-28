import {
  getDoc,
  getDocs,
  query,
  where,
  type WriteBatch,
} from 'firebase/firestore';
import {
  adjustmentDocRef,
  adjustmentsCollectionRef,
  boardActivityCollectionRef,
  eventMetaDocRef,
  standingsSummaryDocRef,
  submissionDocRef,
  submissionsCollectionRef,
  teamAccessCollectionRef,
  teamAccessDocRef,
  teamProgressCollectionRef,
  teamProgressDocRef,
} from '../converters';
import {
  createProgressResetService,
  type AdjustmentRevokePatch,
  type ProgressResetStore,
  type ProgressResetWritePlan,
} from '../../domain/progressReset';
import { commitInChunks, log } from './shared';

/**
 * Builds the rule-safe 5-field revoke update op for a Score Adjustment.
 * Shared by progress reset, team deletion, and v2.1 checkpoint restore.
 */
export function buildAdjustmentRevokeBatchOp(
  eventId: string,
  patch: AdjustmentRevokePatch
): (batch: WriteBatch) => void {
  return (batch) =>
    batch.update(adjustmentDocRef(eventId, patch.id), {
      isRevoked: true,
      revokedAt: patch.revokedAt,
      revokedByUid: patch.revokedByUid,
      revokedByName: patch.revokedByName,
      revokeReason: patch.revokeReason,
    });
}

/**
 * Commits a `ProgressResetWritePlan` in rule-safe 450-op chunks.
 * Strictly omits `updatedAt` when archiving submissions (`isValidSubmission` disallows it).
 */
export function buildResetPlanBatchOps(
  eventId: string,
  plan: ProgressResetWritePlan
): Array<(batch: WriteBatch) => void> {
  const ops: Array<(batch: WriteBatch) => void> = [];

  for (const id of plan.deleteSubmissionIds) {
    ops.push((batch) => batch.delete(submissionDocRef(eventId, id)));
  }

  for (const patch of plan.archiveSubmissions) {
    ops.push((batch) =>
      batch.update(submissionDocRef(eventId, patch.id), {
        isArchived: true,
        history: patch.history,
      })
    );
  }

  for (const id of plan.deleteAdjustmentIds) {
    ops.push((batch) => batch.delete(adjustmentDocRef(eventId, id)));
  }

  for (const patch of plan.revokeAdjustments) {
    ops.push(buildAdjustmentRevokeBatchOp(eventId, patch));
  }

  for (const teamId of plan.deleteProgressTeamIds) {
    ops.push((batch) => batch.delete(teamProgressDocRef(eventId, teamId)));
  }

  for (const teamId of plan.deleteTeamAccessTeamIds) {
    ops.push((batch) => batch.delete(teamAccessDocRef(eventId, teamId)));
  }

  if (plan.deleteStandingsSummary) {
    ops.push((batch) => batch.delete(standingsSummaryDocRef(eventId)));
  }

  return ops;
}

const firestoreProgressResetStore: ProgressResetStore = {
  async getEventStatus(eventId) {
    const snap = await getDoc(eventMetaDocRef(eventId));
    return snap.exists() ? snap.data().status : 'active';
  },

  async listSubmissions(eventId, teamId) {
    const q = teamId
      ? query(submissionsCollectionRef(eventId), where('teamId', '==', teamId))
      : submissionsCollectionRef(eventId);
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data());
  },

  async listAdjustments(eventId, teamId) {
    const q = teamId
      ? query(adjustmentsCollectionRef(eventId), where('teamId', '==', teamId))
      : adjustmentsCollectionRef(eventId);
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data());
  },

  async listProgressTeamIds(eventId) {
    const snap = await getDocs(teamProgressCollectionRef(eventId));
    return snap.docs.map((d) => d.id);
  },

  async listTeamAccessTeamIds(eventId) {
    const snap = await getDocs(teamAccessCollectionRef(eventId));
    return snap.docs.map((d) => d.id);
  },

  async applyResetPlan(eventId, plan) {
    const ops = buildResetPlanBatchOps(eventId, plan);
    if (plan.deleteStandingsSummary) {
      try {
        const boardActivitySnap = await getDocs(boardActivityCollectionRef(eventId));
        for (const d of boardActivitySnap.docs) {
          ops.push((batch) => batch.delete(d.ref));
        }
      } catch (err) {
        log.debug(`Could not clear boardActivity docs during reset for [${eventId}]:`, err);
      }
    }
    if (ops.length === 0) return;
    await commitInChunks(ops);
    log.info(
      `Applied progress reset plan on [${eventId}]: ${ops.length} operation(s)`
    );
  },
};

const progressResetService = createProgressResetService(firestoreProgressResetStore);

export const resetTeamProgress = progressResetService.resetTeamProgress;
export const resetEventProgress = progressResetService.resetEventProgress;
