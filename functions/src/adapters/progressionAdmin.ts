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
  RankingConfigLike,
  ScoreAdjustmentLike,
  ScoringModeLike,
  StandingsSummaryDocLike,
  StandingsSummaryEntryLike,
  TileDefinitionLike,
  VisibilityConfigLike,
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
      tier: typeof tile.tier === 'string' ? tile.tier : null,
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

function mapSubmissionDoc(docSnap: admin.firestore.QueryDocumentSnapshot): StoredSubmissionLike {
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
}

function mapAdjustmentDoc(docSnap: admin.firestore.QueryDocumentSnapshot): ScoreAdjustmentLike | null {
  const d = docSnap.data() || {};
  if (d.isRevoked === true) return null;
  if (typeof d.teamId !== 'string' || typeof d.delta !== 'number') return null;
  return {
    id: docSnap.id,
    teamId: d.teamId,
    scope: d.scope === 'board' ? 'board' : 'event',
    boardId: typeof d.boardId === 'string' ? d.boardId : null,
    delta: d.delta,
    createdAt: toMillis(d.createdAt),
    isRevoked: false,
  };
}

function mapTeamAccessDoc(docId: string, d: Record<string, unknown>): StoredTeamAccessDoc {
  return {
    teamId: docId,
    unlockedBoardIds: Array.isArray(d.unlockedBoardIds) ? d.unlockedBoardIds.map(String) : [],
    manualUnlockedBoardIds: Array.isArray(d.manualUnlockedBoardIds)
      ? d.manualUnlockedBoardIds.map(String)
      : [],
    manualLockedBoardIds: Array.isArray(d.manualLockedBoardIds)
      ? d.manualLockedBoardIds.map(String)
      : [],
    updatedAt: toMillis(d.updatedAt),
  };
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
      const scoreboardVisibility =
        data.scoreboardVisibility === 'public' ||
        data.scoreboardVisibility === 'members_only' ||
        data.scoreboardVisibility === 'own_team_only' ||
        data.scoreboardVisibility === 'disabled'
          ? data.scoreboardVisibility
          : undefined;
      const rawVis = data.visibilityConfig;
      let visibilityConfig: VisibilityConfigLike | null = null;
      if (rawVis && typeof rawVis === 'object' && !Array.isArray(rawVis)) {
        const v = rawVis as Record<string, unknown>;
        visibilityConfig = {
          showRivalStage:
            typeof v.showRivalStage === 'boolean' ? v.showRivalStage : undefined,
          showRivalScores:
            typeof v.showRivalScores === 'boolean' ? v.showRivalScores : undefined,
          showProgressChart:
            typeof v.showProgressChart === 'boolean' ? v.showProgressChart : undefined,
          showActivityFeed:
            typeof v.showActivityFeed === 'boolean' ? v.showActivityFeed : undefined,
          standingsScope:
            v.standingsScope === 'top_3' || v.standingsScope === 'all'
              ? v.standingsScope
              : undefined,
        };
      }
      const config: StoredProgressionConfig = {
        boardTitle: typeof data.boardTitle === 'string' ? data.boardTitle : undefined,
        boardVisibility: data.boardVisibility === 'private' ? 'private' : 'public',
        scoreboardVisibility,
        visibilityConfig,
        enableOverviewPage:
          typeof data.enableOverviewPage === 'boolean' ? data.enableOverviewPage : undefined,
        scoringMode:
          data.scoringMode === 'tile_count' || data.scoringMode === 'board_race'
            ? (data.scoringMode as ScoringModeLike)
            : 'total_points',
        useTilePoints:
          typeof data.useTilePoints === 'boolean' ? data.useTilePoints : undefined,
        rankingConfig:
          data.rankingConfig &&
          typeof data.rankingConfig === 'object' &&
          !Array.isArray(data.rankingConfig)
            ? (data.rankingConfig as RankingConfigLike)
            : null,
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

    async getStandingsSummary(eventId) {
      const snap = await db
        .collection('events')
        .doc(eventId)
        .collection('standings')
        .doc('summary')
        .get();
      if (!snap.exists) return null;
      const d = snap.data() || {};
      const scoringMode: ScoringModeLike =
        d.scoringMode === 'tile_count' || d.scoringMode === 'board_race'
          ? d.scoringMode
          : 'total_points';
      const entries = Array.isArray(d.entries)
        ? (d.entries as StandingsSummaryEntryLike[])
        : [];
      const summary: StandingsSummaryDocLike = {
        eventId: typeof d.eventId === 'string' ? d.eventId : eventId,
        scoringMode,
        entries,
        updatedAt: toMillis(d.updatedAt),
      };
      return summary;
    },

    async getTeamAccess(eventId, teamId) {
      const snap = await db
        .collection('events')
        .doc(eventId)
        .collection('teamAccess')
        .doc(teamId)
        .get();
      if (!snap.exists) return null;
      return mapTeamAccessDoc(snap.id, snap.data() || {});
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
      return snap.docs.map(mapSubmissionDoc);
    },

    async listTeamActiveSubmissions(eventId, teamId) {
      const snap = await db
        .collection('events')
        .doc(eventId)
        .collection('submissions')
        .where('teamId', '==', teamId)
        .where('isArchived', '==', false)
        .get();
      return snap.docs.map(mapSubmissionDoc);
    },

    async listActiveAdjustments(eventId) {
      const snap = await db
        .collection('events')
        .doc(eventId)
        .collection('adjustments')
        .where('isRevoked', '==', false)
        .get();
      const adjs: ScoreAdjustmentLike[] = [];
      for (const docSnap of snap.docs) {
        const mapped = mapAdjustmentDoc(docSnap);
        if (mapped) adjs.push(mapped);
      }
      return adjs;
    },

    async listTeamActiveAdjustments(eventId, teamId) {
      const snap = await db
        .collection('events')
        .doc(eventId)
        .collection('adjustments')
        .where('teamId', '==', teamId)
        .get();
      const adjs: ScoreAdjustmentLike[] = [];
      for (const docSnap of snap.docs) {
        const mapped = mapAdjustmentDoc(docSnap);
        if (mapped) adjs.push(mapped);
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
        result[docSnap.id] = mapTeamAccessDoc(docSnap.id, docSnap.data() || {});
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

      if (payload.standingsSummary != null) {
        const summaryRef = eventRef.collection('standings').doc('summary');
        const summaryDoc = payload.standingsSummary;
        ops.push((batch) => batch.set(summaryRef, summaryDoc));
      }

      if (ops.length === 0) return;
      await commitInChunks(db, ops);
    },
  };
}

export function createProductionProgressionSync(
  db: admin.firestore.Firestore = admin.firestore()
) {
  return createProgressionSyncModule(createFirebaseAdminProgressionStore(db));
}
