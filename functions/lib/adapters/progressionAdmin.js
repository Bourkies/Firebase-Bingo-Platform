"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createFirebaseAdminProgressionStore = createFirebaseAdminProgressionStore;
const progressionSync_1 = require("../core/progressionSync");
const FIRESTORE_BATCH_LIMIT = 450;
function restoreTilesMap(raw) {
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
        return {};
    }
    const result = {};
    for (const [id, value] of Object.entries(raw)) {
        if (typeof value !== 'object' || value === null || Array.isArray(value)) {
            continue;
        }
        const tile = value;
        result[id] = {
            id: typeof tile.id === 'string' && tile.id ? tile.id : id,
            name: typeof tile.name === 'string' ? tile.name : undefined,
            points: typeof tile.points === 'number' ? tile.points : undefined,
            boardId: typeof tile.boardId === 'string' ? tile.boardId : undefined,
            tier: typeof tile.tier === 'string' ? tile.tier : null,
            prerequisites: (0, progressionSync_1.restorePrerequisites)(tile.prerequisites),
            unlockConditions: Array.isArray(tile.unlockConditions)
                ? tile.unlockConditions
                : undefined,
            isBonusTile: tile.isBonusTile === true ? true : undefined,
            autoCompleteOnUnlock: tile.autoCompleteOnUnlock === true ? true : undefined,
        };
    }
    return result;
}
async function commitInChunks(db, ops) {
    for (let i = 0; i < ops.length; i += FIRESTORE_BATCH_LIMIT) {
        const batch = db.batch();
        const slice = ops.slice(i, i + FIRESTORE_BATCH_LIMIT);
        for (const op of slice) {
            op(batch);
        }
        await batch.commit();
    }
}
function mapSubmissionDoc(docSnap) {
    const d = docSnap.data() || {};
    return {
        id: docSnap.id,
        teamId: typeof d.teamId === 'string' ? d.teamId : '',
        tileId: typeof d.tileId === 'string' ? d.tileId : '',
        status: typeof d.status === 'string' ? d.status : 'submitted',
        submittedAt: (0, progressionSync_1.toMillisLike)(d.submittedAt),
        completedAt: (0, progressionSync_1.toOptionalMillisLike)(d.completedAt),
        reviewedAt: (0, progressionSync_1.toOptionalMillisLike)(d.reviewedAt),
        isArchived: Boolean(d.isArchived),
        contributingPlayerIds: Array.isArray(d.contributingPlayerIds)
            ? d.contributingPlayerIds.map(String)
            : [],
        contributingPlayers: Array.isArray(d.contributingPlayers)
            ? d.contributingPlayers.map(String)
            : [],
    };
}
function mapAdjustmentDoc(docSnap) {
    const d = docSnap.data() || {};
    if (d.isRevoked === true)
        return null;
    if (typeof d.teamId !== 'string' || typeof d.delta !== 'number')
        return null;
    return {
        id: docSnap.id,
        teamId: d.teamId,
        scope: d.scope === 'board' ? 'board' : 'event',
        boardId: typeof d.boardId === 'string' ? d.boardId : null,
        delta: d.delta,
        reason: typeof d.reason === 'string' ? d.reason : null,
        createdAt: (0, progressionSync_1.toMillisLike)(d.createdAt),
        isRevoked: false,
    };
}
function parseOptionalRankingMetric(raw) {
    return raw === 'total_points' ||
        raw === 'tile_count' ||
        raw === 'tile_progression' ||
        raw === 'board_progression'
        ? raw
        : null;
}
function mapTeamAccessDoc(docId, d) {
    const doc = {
        teamId: docId,
        unlockedBoardIds: Array.isArray(d.unlockedBoardIds) ? d.unlockedBoardIds.map(String) : [],
        manualUnlockedBoardIds: Array.isArray(d.manualUnlockedBoardIds)
            ? d.manualUnlockedBoardIds.map(String)
            : [],
        manualLockedBoardIds: Array.isArray(d.manualLockedBoardIds)
            ? d.manualLockedBoardIds.map(String)
            : [],
        updatedAt: (0, progressionSync_1.toMillisLike)(d.updatedAt),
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
function createFirebaseAdminProgressionStore(db) {
    return {
        async getEventStatus(eventId) {
            const snap = await db.collection('events').doc(eventId).get();
            if (!snap.exists)
                return null;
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
            if (!snap.exists)
                return null;
            const data = snap.data() || {};
            const scoreboardVisibility = data.scoreboardVisibility === 'public' ||
                data.scoreboardVisibility === 'members_only' ||
                data.scoreboardVisibility === 'own_team_only' ||
                data.scoreboardVisibility === 'disabled'
                ? data.scoreboardVisibility
                : undefined;
            const rawVis = data.visibilityConfig;
            let visibilityConfig = null;
            if (rawVis && typeof rawVis === 'object' && !Array.isArray(rawVis)) {
                const v = rawVis;
                visibilityConfig = {
                    showRivalStage: typeof v.showRivalStage === 'boolean' ? v.showRivalStage : undefined,
                    showRivalScores: typeof v.showRivalScores === 'boolean' ? v.showRivalScores : undefined,
                    showProgressChart: typeof v.showProgressChart === 'boolean' ? v.showProgressChart : undefined,
                    showActivityFeed: typeof v.showActivityFeed === 'boolean' ? v.showActivityFeed : undefined,
                    showActivityContributors: typeof v.showActivityContributors === 'boolean'
                        ? v.showActivityContributors
                        : undefined,
                    maskLockedBoardActivity: typeof v.maskLockedBoardActivity === 'boolean'
                        ? v.maskLockedBoardActivity
                        : undefined,
                    standingsScope: v.standingsScope === 'top_3' || v.standingsScope === 'all'
                        ? v.standingsScope
                        : undefined,
                };
            }
            const config = {
                boardTitle: typeof data.boardTitle === 'string' ? data.boardTitle : undefined,
                boardVisibility: data.boardVisibility === 'private' || data.boardVisibility === 'members_only'
                    ? data.boardVisibility
                    : 'public',
                scoreboardVisibility,
                visibilityConfig,
                enableOverviewPage: typeof data.enableOverviewPage === 'boolean' ? data.enableOverviewPage : undefined,
                scoringMode: data.scoringMode === 'tile_count' || data.scoringMode === 'board_race'
                    ? data.scoringMode
                    : 'total_points',
                useTilePoints: typeof data.useTilePoints === 'boolean' ? data.useTilePoints : undefined,
                rankingConfig: data.rankingConfig &&
                    typeof data.rankingConfig === 'object' &&
                    !Array.isArray(data.rankingConfig)
                    ? data.rankingConfig
                    : null,
                scoreOnVerifiedOnly: typeof data.scoreOnVerifiedOnly === 'boolean' ? data.scoreOnVerifiedOnly : true,
                boardUnlockOnVerifiedOnly: typeof data.boardUnlockOnVerifiedOnly === 'boolean'
                    ? data.boardUnlockOnVerifiedOnly
                    : true,
                boards: Array.isArray(data.boards)
                    ? data.boards
                    : undefined,
                raceFinishConditions: Array.isArray(data.raceFinishConditions)
                    ? data.raceFinishConditions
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
            if (!snap.exists)
                return null;
            const d = snap.data() || {};
            const scoringMode = d.scoringMode === 'tile_count' || d.scoringMode === 'board_race'
                ? d.scoringMode
                : 'total_points';
            const entries = Array.isArray(d.entries)
                ? d.entries
                : [];
            const recentActivity = Array.isArray(d.recentActivity)
                ? d.recentActivity
                : [];
            const timelineEvents = Array.isArray(d.timelineEvents)
                ? d.timelineEvents
                : [];
            const summary = {
                eventId: typeof d.eventId === 'string' ? d.eventId : eventId,
                scoringMode,
                entries,
                recentActivity,
                timelineEvents,
                updatedAt: (0, progressionSync_1.toMillisLike)(d.updatedAt),
            };
            return summary;
        },
        async listBoardActivity(eventId) {
            const snap = await db
                .collection('events')
                .doc(eventId)
                .collection('boardActivity')
                .get();
            const result = {};
            for (const docSnap of snap.docs) {
                const d = docSnap.data() || {};
                const boardId = typeof d.boardId === 'string' && d.boardId ? d.boardId : docSnap.id;
                result[docSnap.id] = {
                    eventId: typeof d.eventId === 'string' ? d.eventId : eventId,
                    boardId,
                    recentActivity: Array.isArray(d.recentActivity)
                        ? d.recentActivity
                        : [],
                    timelineEvents: Array.isArray(d.timelineEvents)
                        ? d.timelineEvents
                        : [],
                    updatedAt: (0, progressionSync_1.toMillisLike)(d.updatedAt),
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
            if (!snap.exists)
                return null;
            return mapTeamAccessDoc(snap.id, snap.data() || {});
        },
        async listBoards(eventId) {
            const snap = await db
                .collection('events')
                .doc(eventId)
                .collection('boards')
                .get();
            const boards = snap.docs.map((docSnap) => {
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
            if (!snap.exists)
                return {};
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
            const map = {};
            for (const docSnap of snap.docs) {
                const rosterMap = {};
                const roster = docSnap.data()?.roster;
                if (Array.isArray(roster)) {
                    for (const member of roster) {
                        if (member &&
                            typeof member === 'object' &&
                            typeof member.uid === 'string') {
                            const uid = member.uid;
                            const displayName = typeof member.displayName === 'string'
                                ? member.displayName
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
            const adjs = [];
            for (const docSnap of snap.docs) {
                const mapped = mapAdjustmentDoc(docSnap);
                if (mapped)
                    adjs.push(mapped);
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
            const adjs = [];
            for (const docSnap of snap.docs) {
                const mapped = mapAdjustmentDoc(docSnap);
                if (mapped)
                    adjs.push(mapped);
            }
            return adjs;
        },
        async listTeamAccess(eventId) {
            const snap = await db
                .collection('events')
                .doc(eventId)
                .collection('teamAccess')
                .get();
            const result = {};
            for (const docSnap of snap.docs) {
                result[docSnap.id] = mapTeamAccessDoc(docSnap.id, docSnap.data() || {});
            }
            return result;
        },
        async commitProgressionUpdates(eventId, payload) {
            const eventRef = db.collection('events').doc(eventId);
            const ops = [];
            for (const accessDoc of payload.teamAccessUpdates) {
                const ref = eventRef.collection('teamAccess').doc(accessDoc.teamId);
                const cleanDoc = {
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
            if (ops.length === 0)
                return;
            await commitInChunks(db, ops);
        },
    };
}
//# sourceMappingURL=progressionAdmin.js.map