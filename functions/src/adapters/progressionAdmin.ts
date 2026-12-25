import * as admin from 'firebase-admin';
import {
  createProgressionSyncModule,
  type ProgressionStore,
  type StoredBoardEntry,
  type StoredProgressionConfig,
  type StoredSubmissionLike,
  type StoredTeamAccessDoc,
} from '../core/progressionSync';
import type {
  BoardIndexEntryLike,
  ConditionExpressionLike,
  ScoreAdjustmentLike,
  ScoringModeLike,
  TileDefinitionLike,
} from '../shared/progression';

const FIRESTORE_BATCH_LIMIT = 450;

function toMillis(val: unknown): number {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (
    typeof val === 'object' &&
    val !== null &&
    'toMillis' in val &&
    typeof (val as { toMillis: unknown }).toMillis === 'function'
  ) {
    return (val as { toMillis: () => number }).toMillis();
  }
  return 0;
}

function toOptionalMillis(val: unknown): number | null {
  if (val === null || val === undefined) return null;
  const ms = toMillis(val);
  return ms > 0 ? ms : null;
}

function restorePrerequisites(raw: unknown): string[][] {
  if (!Array.isArray(raw)) return [];
  return raw.map((item) => {
    if (
      typeof item === 'object' &&
      item !== null &&
      'reqs' in item &&
      Array.isArray((item as { reqs: unknown }).reqs)
    ) {
      return (item as { reqs: unknown[] }).reqs.map(String);
    }
    if (Array.isArray(item)) {
      return item.map(String);
    }
    return [String(item)];
  });
}

function restoreTilesMap(raw: unknown): Record<string, TileDefinitionLike> {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return {};
  }
  const result: Record<string, TileDefinitionLike> = {};
  for (const [id, value] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) {
      continue;
    }
    const tile = value as Record<string, unknown>;
    result[id] = {
      id: typeof tile.id === 'string' && tile.id ? tile.id : id,
      name: typeof tile.name === 'string' ? tile.name : undefined,
      points: typeof tile.points === 'number' ? tile.points : undefined,
      boardId: typeof tile.boardId === 'string' ? tile.boardId : undefined,
      prerequisites: restorePrerequisites(tile.prerequisites),
      unlockConditions: Array.isArray(tile.unlockConditions)
        ? (tile.unlockConditions as ConditionExpressionLike)
        : undefined,
      isBonusTile: tile.isBonusTile === true ? true : undefined,
      autoCompleteOnUnlock: tile.autoCompleteOnUnlock === true ? true : undefined,
    };
  }
  return result;
}

async function commitInChunks(
  db: admin.firestore.Firestore,
  ops: Array<(batch: admin.firestore.WriteBatch) => void>
): Promise<void> {
  for (let i = 0; i < ops.length; i += FIRESTORE_BATCH_LIMIT) {
    const batch = db.batch();
    const slice = ops.slice(i, i + FIRESTORE_BATCH_LIMIT);
    for (const op of slice) {
      op(batch);
    }
    await batch.commit();
  }
}

export function createFirebaseAdminProgressionStore(
  db: admin.firestore.Firestore = admin.firestore()
): ProgressionStore {
  return {
    async getEventStatus(eventId) {
      const snap = await db.collection('events').doc(eventId).get();
      if (!snap.exists) return null;
      const status = snap.data()?.status;
      return typeof status === 'string' ? status : 'draft';
    },

    async getEventConfig(eventId) {
      const snap = await db
        .collection('events')
        .doc(eventId)
        .collection('config')
        .doc('main')
        .get();
      if (!snap.exists) return null;
      const data = snap.data() || {};
      const config: StoredProgressionConfig = {
        boardTitle: typeof data.boardTitle === 'string' ? data.boardTitle : undefined,
        scoringMode:
          data.scoringMode === 'tile_count' || data.scoringMode === 'board_race'
            ? (data.scoringMode as ScoringModeLike)
            : 'total_points',
        scoreOnVerifiedOnly:
          typeof data.scoreOnVerifiedOnly === 'boolean' ? data.scoreOnVerifiedOnly : true,
        boardUnlockOnVerifiedOnly:
          typeof data.boardUnlockOnVerifiedOnly === 'boolean'
            ? data.boardUnlockOnVerifiedOnly
            : true,
        boards: Array.isArray(data.boards)
          ? (data.boards as BoardIndexEntryLike[])
          : undefined,
        raceFinishConditions: Array.isArray(data.raceFinishConditions)
          ? (data.raceFinishConditions as ConditionExpressionLike)
          : undefined,
      };
      return config;
    },

    async listBoards(eventId) {
      const snap = await db
        .collection('events')
        .doc(eventId)
        .collection('boards')
        .get();
      const boards: StoredBoardEntry[] = snap.docs.map((docSnap) => {
        const data = docSnap.data() || {};
        return {
          id: docSnap.id,
          order: typeof data.order === 'number' ? data.order : 0,
          tiles: restoreTilesMap(data.tiles),
        };
      });
      return boards;
    },

    async getLegacyBoardTiles(eventId) {
      const snap = await db
        .collection('events')
        .doc(eventId)
        .collection('board')
        .doc('tiles')
        .get();
      if (!snap.exists) return {};
      return restoreTilesMap(snap.data()?.tiles);
    },

    async listTeamIds(eventId) {
      const snap = await db
        .collection('events')
        .doc(eventId)
        .collection('teams')
        .get();
      return snap.docs.map((d) => d.id);
    },

    async listActiveSubmissions(eventId) {
      const snap = await db
        .collection('events')
        .doc(eventId)
        .collection('submissions')
        .where('isArchived', '==', false)
        .get();
      const subs: StoredSubmissionLike[] = snap.docs.map((docSnap) => {
        const d = docSnap.data() || {};
        return {
          id: docSnap.id,
          teamId: typeof d.teamId === 'string' ? d.teamId : '',
          tileId: typeof d.tileId === 'string' ? d.tileId : '',
          status: typeof d.status === 'string' ? d.status : 'submitted',
          submittedAt: toMillis(d.submittedAt),
          completedAt: toOptionalMillis(d.completedAt),
          reviewedAt: toOptionalMillis(d.reviewedAt),
          isArchived: Boolean(d.isArchived),
          contributingPlayerIds: Array.isArray(d.contributingPlayerIds)
            ? d.contributingPlayerIds.map(String)
            : [],
          contributingPlayers: Array.isArray(d.contributingPlayers)
            ? d.contributingPlayers.map(String)
            : [],
        };
      });
      return subs;
    },

    async listActiveAdjustments(eventId) {
      const snap = await db
        .collection('events')
        .doc(eventId)
        .collection('adjustments')
        .get();
      const adjs: ScoreAdjustmentLike[] = [];
      for (const docSnap of snap.docs) {
        const d = docSnap.data() || {};
        if (d.isRevoked === true) continue;
        if (typeof d.teamId !== 'string' || typeof d.delta !== 'number') continue;
        adjs.push({
          id: docSnap.id,
          teamId: d.teamId,
          scope: d.scope === 'board' ? 'board' : 'event',
          boardId: typeof d.boardId === 'string' ? d.boardId : null,
          delta: d.delta,
          createdAt: toMillis(d.createdAt),
          isRevoked: false,
        });
      }
      return adjs;
    },

    async listTeamAccess(eventId) {
      const snap = await db
        .collection('events')
        .doc(eventId)
        .collection('teamAccess')
        .get();
      const result: Record<string, StoredTeamAccessDoc> = {};
      for (const docSnap of snap.docs) {
        const d = docSnap.data() || {};
        result[docSnap.id] = {
          teamId: docSnap.id,
          unlockedBoardIds: Array.isArray(d.unlockedBoardIds)
            ? d.unlockedBoardIds.map(String)
            : [],
          manualUnlockedBoardIds: Array.isArray(d.manualUnlockedBoardIds)
            ? d.manualUnlockedBoardIds.map(String)
            : [],
          manualLockedBoardIds: Array.isArray(d.manualLockedBoardIds)
            ? d.manualLockedBoardIds.map(String)
            : [],
          updatedAt: toMillis(d.updatedAt),
        };
      }
      return result;
    },

    async commitProgressionUpdates(eventId, payload) {
      const eventRef = db.collection('events').doc(eventId);
      const ops: Array<(batch: admin.firestore.WriteBatch) => void> = [];

      for (const accessDoc of payload.teamAccessUpdates) {
        const ref = eventRef.collection('teamAccess').doc(accessDoc.teamId);
        ops.push((batch) => batch.set(ref, accessDoc));
      }

      const summaryRef = eventRef.collection('standings').doc('summary');
      ops.push((batch) => batch.set(summaryRef, payload.standingsSummary));

      await commitInChunks(db, ops);
    },
  };
}

export function createProductionProgressionSync(
  db: admin.firestore.Firestore = admin.firestore()
) {
  return createProgressionSyncModule(createFirebaseAdminProgressionStore(db));
}
