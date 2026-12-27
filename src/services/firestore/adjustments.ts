import {
  getDoc,
  getDocs,
  orderBy,
  query,
  setDoc,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  adjustmentDocRef,
  adjustmentsCollectionRef,
} from '../converters';
import {
  createAdjustmentService,
  type AdjustmentStore,
} from '../../domain/adjustments';
import type { ScoreAdjustment } from '../../types';
import { recalculateTeamProgress } from './submission';
import { log, observeQuery } from './shared';

const firestoreAdjustmentStore: AdjustmentStore = {
  async createAdjustment(eventId, adjustment) {
    await setDoc(adjustmentDocRef(eventId, adjustment.id), adjustment);
    log.info(
      `Created score adjustment [${adjustment.id}] team=${adjustment.teamId} delta=${adjustment.delta}`
    );
  },

  async getAdjustment(eventId, adjId) {
    const snap = await getDoc(adjustmentDocRef(eventId, adjId));
    return snap.exists() ? snap.data() : null;
  },

  async revokeAdjustment(eventId, adjustment) {
    await updateDoc(adjustmentDocRef(eventId, adjustment.id), {
      isRevoked: true,
      revokedAt: adjustment.revokedAt,
      revokedByUid: adjustment.revokedByUid,
      revokedByName: adjustment.revokedByName,
      revokeReason: adjustment.revokeReason,
    });
    log.info(`Revoked score adjustment [${adjustment.id}]`);
  },

  async listAdjustments(eventId, teamId) {
    const q = teamId
      ? query(
          adjustmentsCollectionRef(eventId),
          where('teamId', '==', teamId),
          orderBy('createdAt', 'desc')
        )
      : query(adjustmentsCollectionRef(eventId), orderBy('createdAt', 'desc'));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data());
  },
};

const adjustmentService = createAdjustmentService(firestoreAdjustmentStore, {
  recalculateTeamProgress,
});

export const createScoreAdjustment = adjustmentService.create;
export const revokeScoreAdjustment = adjustmentService.revoke;

/**
 * Subscribes to score adjustments. Pass `teamIdFilter` when on private boards as a non-staff
 * team member so Firestore rules permit the query.
 */
export function subscribeAdjustments(
  eventId: string,
  teamIdFilter: string | null | undefined,
  onUpdate: (adjustments: ScoreAdjustment[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const q = teamIdFilter
    ? query(
        adjustmentsCollectionRef(eventId),
        where('teamId', '==', teamIdFilter),
        orderBy('createdAt', 'desc')
      )
    : query(adjustmentsCollectionRef(eventId), orderBy('createdAt', 'desc'));

  return observeQuery(
    q,
    (snap) => snap.docs.map((d) => d.data()),
    onUpdate,
    {
      onError,
      errorMessage: `Error listening to adjustments for [${eventId}]:`,
    }
  );
}
