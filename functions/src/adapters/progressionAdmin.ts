// Keep `firebase-admin` type-only so root Vitest suites can test this adapter without `functions/node_modules`.
import type * as admin from 'firebase-admin';
import {
  restorePrerequisites,
  toMillisLike,
  toOptionalMillisLike,
  type ProgressionStore,
  type StoredBoardEntry,
  type StoredProgressionConfig,
  type StoredSubmissionLike,
  type StoredTeamAccessDoc,
} from '../core/progressionSync';
import type {
  BoardActivityDocLike,
  BoardIndexEntryLike,
  ConditionExpressionLike,
  RankingConfigLike,
  RankingMetricLike,
  ScoreAdjustmentLike,
  ScoringModeLike,
  StandingsActivityItemLike,
  StandingsSummaryDocLike,
  StandingsSummaryEntryLike,
  StandingsTimelineEventLike,
  TileDefinitionLike,
  VisibilityConfigLike,
} from '../shared/progression';

const FIRESTORE_BATCH_LIMIT = 450;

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
    submittedAt: toMillisLike(d.submittedAt),
    completedAt: toOptionalMillisLike(d.completedAt),
    reviewedAt: toOptionalMillisLike(d.reviewedAt),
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
    reason: typeof d.reason === 'string' ? d.reason : null,
    createdAt: toMillisLike(d.createdAt),
    isRevoked: false,
  };
}

function parseOptionalRankingMetric(raw: unknown): RankingMetricLike | null {
  return raw === 'total_points' ||
    raw === 'tile_count' ||
    raw === 'tile_progression' ||
    raw === 'board_progression'
    ? raw
    : null;
}

function mapTeamAccessDoc(docId: string, d: Record<string, unknown>): StoredTeamAccessDoc {
  const doc: StoredTeamAccessDoc = {
    teamId: docId,
    unlockedBoardIds: Array.isArray(d.unlockedBoardIds) ? d.unlockedBoardIds.map(String) : [],
    manualUnlockedBoardIds: Array.isArray(d.manualUnlockedBoardIds)
      ? d.manualUnlockedBoardIds.map(String)
      : [],
    manualLockedBoardIds: Array.isArray(d.manualLockedBoardIds)
      ? d.manualLockedBoardIds.map(String)
      : [],
    updatedAt: toMillisLike(d.updatedAt),
  };
  if ('currentRank' in d) {
    doc.currentRank =
      typeof d.currentRank === 'number' && Number.isFinite(d.currentRank) && d.currentRank >= 1
        ? Math.floor(d.currentRank)
        : null;
  }
  if ('rankedByMetric' in d) {
    doc.rankedByMetric = parseOptionalRankingMetric(d.rankedByMetric);
  }
  if ('rankedByLabel' in d) {
    doc.rankedByLabel = typeof d.rankedByLabel === 'string' ? d.rankedByLabel : null;
  }
  return doc;
}

export function createFirebaseAdminProgressionStore(
  db: admin.firestore.Firestore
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
          showActivityContributors:
            typeof v.showActivityContributors === 'boolean'
              ? v.showActivityContributors
              : undefined,
          maskLockedBoardActivity:
            typeof v.maskLockedBoardActivity === 'boolean'
              ? v.maskLockedBoardActivity
              : undefined,
          standingsScope:
            v.standingsScope === 'top_3' || v.standingsScope === 'all'
              ? v.standingsScope
              : undefined,
        };
      }
      const config: StoredProgressionConfig = {
        boardTitle: typeof data.boardTitle === 'string' ? data.boardTitle : undefined,
        boardVisibility:
          data.boardVisibility === 'private' || data.boardVisibility === 'members_only'
            ? data.boardVisibility
            : 'public',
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
      const recentActivity = Array.isArray(d.recentActivity)
        ? (d.recentActivity as StandingsActivityItemLike[])
        : [];
      const timelineEvents = Array.isArray(d.timelineEvents)
        ? (d.timelineEvents as StandingsTimelineEventLike[])
        : [];
      const summary: StandingsSummaryDocLike = {
        eventId: typeof d.eventId === 'string' ? d.eventId : eventId,
        scoringMode,
        entries,
        recentActivity,
        timelineEvents,
        updatedAt: toMillisLike(d.updatedAt),
      };
      return summary;
    },

    async listBoardActivity(eventId) {
      const snap = await db
        .collection('events')
        .doc(eventId)
        .collection('boardActivity')
        .get();
      const result: Record<string, BoardActivityDocLike> = {};
      for (const docSnap of snap.docs) {
        const d = docSnap.data() || {};
        const boardId = typeof d.boardId === 'string' && d.boardId ? d.boardId : docSnap.id;
        result[docSnap.id] = {
          eventId: typeof d.eventId === 'string' ? d.eventId : eventId,
          boardId,
          recentActivity: Array.isArray(d.recentActivity)
            ? (d.recentActivity as StandingsActivityItemLike[])
            : [],
          timelineEvents: Array.isArray(d.timelineEvents)
            ? (d.timelineEvents as StandingsTimelineEventLike[])
            : [],
          updatedAt: toMillisLike(d.updatedAt),
        };
      }
      return result;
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

    async listTeamRosterNames(eventId) {
      const snap = await db
        .collection('events')
        .doc(eventId)
        .collection('teams')
        .get();
      const map: Record<string, Record<string, string>> = {};
      for (const docSnap of snap.docs) {
        const rosterMap: Record<string, string> = {};
        const roster = docSnap.data()?.roster;
        if (Array.isArray(roster)) {
          for (const member of roster) {
            if (
              member &&
              typeof member === 'object' &&
              typeof (member as { uid?: unknown }).uid === 'string'
            ) {
              const uid = (member as { uid: string }).uid;
              const displayName =
                typeof (member as { displayName?: unknown }).displayName === 'string'
                  ? (member as { displayName: string }).displayName
                  : uid;
              rosterMap[uid] = displayName;
            }
          }
        }
        map[docSnap.id] = rosterMap;
      }
      return map;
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
        const cleanDoc: StoredTeamAccessDoc = {
          teamId: accessDoc.teamId,
          unlockedBoardIds: accessDoc.unlockedBoardIds,
          manualUnlockedBoardIds: accessDoc.manualUnlockedBoardIds,
          manualLockedBoardIds: accessDoc.manualLockedBoardIds,
          ...(accessDoc.currentRank !== undefined
            ? { currentRank: accessDoc.currentRank }
            : {}),
          ...(accessDoc.rankedByMetric !== undefined
            ? { rankedByMetric: accessDoc.rankedByMetric }
            : {}),
          ...(accessDoc.rankedByLabel !== undefined
            ? { rankedByLabel: accessDoc.rankedByLabel }
            : {}),
          updatedAt: accessDoc.updatedAt,
        };
        ops.push((batch) => batch.set(ref, cleanDoc));
      }

      if (payload.standingsSummary != null) {
        const summaryRef = eventRef.collection('standings').doc('summary');
        const summaryDoc = payload.standingsSummary;
        ops.push((batch) => batch.set(summaryRef, summaryDoc));
      }

      for (const activityDoc of payload.boardActivityUpdates || []) {
        const ref = eventRef.collection('boardActivity').doc(activityDoc.boardId);
        ops.push((batch) => batch.set(ref, activityDoc));
      }

      for (const boardId of payload.deleteBoardActivityIds || []) {
        const ref = eventRef.collection('boardActivity').doc(boardId);
        ops.push((batch) => batch.delete(ref));
      }

      if (ops.length === 0) return;
      await commitInChunks(db, ops);
    },
  };
}
