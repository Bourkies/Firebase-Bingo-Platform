import {
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  runTransaction,
  setDoc,
  where,
  type Unsubscribe,
  type WriteBatch,
} from 'firebase/firestore';
import { db } from '../firebase';
import {
  adjustmentsCollectionRef,
  boardTilesDocRef,
  eventConfigDocRef,
  submissionDocRef,
  submissionsCollectionRef,
  teamProgressDocRef,
  teamsCollectionRef,
} from '../converters';
import {
  createSubmissionService,
  type SubmissionStore,
} from '../../domain/submission';
import type { Submission, TeamProgress } from '../../types';
import { commitInChunks, log, observeQuery } from './shared';

export function subscribeTeamTileSubmission(
  eventId: string,
  teamId: string,
  tileId: string,
  onUpdate: (submission: Submission | null) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const q = query(
    submissionsCollectionRef(eventId),
    where('teamId', '==', teamId),
    where('tileId', '==', tileId),
    where('isArchived', '==', false),
    orderBy('submittedAt', 'desc'),
    limit(1)
  );

  return observeQuery(
    q,
    (snap) => (snap.empty ? null : snap.docs[0].data()),
    onUpdate,
    {
      onError,
      errorMessage: `Error listening to submission for [${teamId}/${tileId}]:`,
    }
  );
}

export function subscribeReviewQueue(
  eventId: string = 'default',
  onUpdate: (submissions: Submission[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const q = query(
    submissionsCollectionRef(eventId),
    where('isArchived', '==', false),
    orderBy('submittedAt', 'desc'),
    limit(250)
  );

  return observeQuery(
    q,
    (snap) => snap.docs.map((d) => d.data()),
    onUpdate,
    {
      onError,
      errorMessage: 'Error listening to review queue:',
    }
  );
}

/**
 * On-demand subscription to archived submissions (zero reads unless toggled on in Review Queue).
 */
export function subscribeArchivedSubmissions(
  eventId: string = 'default',
  onUpdate: (submissions: Submission[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const q = query(
    submissionsCollectionRef(eventId),
    where('isArchived', '==', true),
    orderBy('submittedAt', 'desc'),
    limit(250)
  );

  return observeQuery(
    q,
    (snap) => snap.docs.map((d) => d.data()),
    onUpdate,
    {
      onError,
      errorMessage: 'Error listening to archived submissions:',
    }
  );
}

const firestoreSubmissionStore: SubmissionStore = {
  async findActiveTeamTileSubmission(eventId, teamId, tileId) {
    const q = query(
      submissionsCollectionRef(eventId),
      where('teamId', '==', teamId),
      where('tileId', '==', tileId),
      where('isArchived', '==', false),
      orderBy('submittedAt', 'desc'),
      limit(1)
    );
    const snap = await getDocs(q);
    return snap.empty ? null : snap.docs[0].data();
  },

  async transactSubmission(eventId, targetDocId, compute) {
    return runTransaction(db, async (tx) => {
      let liveSub: Submission | null = null;
      if (targetDocId) {
        const snap = await tx.get(submissionDocRef(eventId, targetDocId));
        liveSub = snap.exists() ? snap.data() : null;
      }

      const next = compute(liveSub);
      tx.set(submissionDocRef(eventId, next.id), next);
      return next;
    });
  },

  async listActiveSubmissions(eventId, teamId) {
    const q =
      teamId !== undefined
        ? query(
            submissionsCollectionRef(eventId),
            where('teamId', '==', teamId),
            where('isArchived', '==', false)
          )
        : query(submissionsCollectionRef(eventId), where('isArchived', '==', false));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data());
  },

  async getBoardScoringContext(eventId, teamId) {
    const [tilesSnap, configSnap] = await Promise.all([
      getDoc(boardTilesDocRef(eventId)),
      getDoc(eventConfigDocRef(eventId)),
    ]);
    const config = configSnap.exists() ? configSnap.data() : null;

    let adjustments = undefined;
    try {
      const adjQuery = teamId
        ? query(adjustmentsCollectionRef(eventId), where('teamId', '==', teamId))
        : adjustmentsCollectionRef(eventId);
      const adjSnap = await getDocs(adjQuery);
      if (!adjSnap.empty) {
        adjustments = adjSnap.docs.map((d) => d.data());
      }
    } catch (err) {
      log.debug(`Could not read adjustments for [${eventId}] scoring context:`, err);
    }

    return {
      tiles: tilesSnap.exists() ? tilesSnap.data().tiles || {} : {},
      scoreOnVerifiedOnly: config ? config.scoreOnVerifiedOnly ?? true : true,
      scoringMode: config?.scoringMode,
      boards: config?.boards,
      boardUnlockOnVerifiedOnly: config?.boardUnlockOnVerifiedOnly,
      raceFinishConditions: config?.raceFinishConditions,
      adjustments,
    };
  },

  async listTeamIds(eventId) {
    const snap = await getDocs(teamsCollectionRef(eventId));
    return snap.docs.map((d) => d.id);
  },

  async saveTeamProgress(eventId, progressList) {
    if (progressList.length === 0) return;
    if (progressList.length === 1) {
      await setDoc(teamProgressDocRef(eventId, progressList[0].teamId), progressList[0]);
      return;
    }
    const ops = progressList.map(
      (progress) => (batch: WriteBatch) =>
        batch.set(teamProgressDocRef(eventId, progress.teamId), progress)
    );
    await commitInChunks(ops);
    log.info(`Saved progress batch for [${progressList.length}] teams in [${eventId}]`);
  },
};

const submissionService = createSubmissionService(firestoreSubmissionStore);

export async function saveTeamSubmission(
  params: Parameters<typeof submissionService.saveTeamSubmission>[0]
): Promise<Submission> {
  const saved = await submissionService.saveTeamSubmission(params);
  log.info(`Saved team submission [${saved.id}] status=${params.targetStatus}`);
  return saved;
}

export async function moderateSubmission(
  params: Parameters<typeof submissionService.moderateSubmission>[0]
): Promise<Submission> {
  const updated = await submissionService.moderateSubmission(params);
  log.info(
    `Moderated submission [${params.submissionId}] -> ${updated.status} (archived=${updated.isArchived})`
  );
  return updated;
}

export async function recalculateTeamProgress(
  eventId: string,
  teamId: string
): Promise<TeamProgress> {
  const progress = await submissionService.recalculateTeamProgress(eventId, teamId);
  log.info(`Recalculated progress for team [${teamId}] in event [${eventId}]`);
  return progress;
}

export async function recalculateAllEventProgress(eventId: string): Promise<void> {
  await submissionService.recalculateAllEventProgress(eventId);
  log.info(`Recalculated progress for event [${eventId}]`);
}
