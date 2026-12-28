"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.hasManualAccessOverridesChanged = hasManualAccessOverridesChanged;
exports.hasProgressionConfigChanged = hasProgressionConfigChanged;
exports.restorePrerequisites = restorePrerequisites;
exports.hasProgressionBoardDocChanged = hasProgressionBoardDocChanged;
exports.needsTeamAccessSync = needsTeamAccessSync;
exports.needsStandingsSummarySync = needsStandingsSummarySync;
exports.needsServerProgressionSync = needsServerProgressionSync;
exports.needsBoardActivityDocs = needsBoardActivityDocs;
exports.toMillisLike = toMillisLike;
exports.toOptionalMillisLike = toOptionalMillisLike;
exports.isLegacyImportedSubmission = isLegacyImportedSubmission;
exports.shouldRunSubmissionProgressionSync = shouldRunSubmissionProgressionSync;
exports.shouldRunAdjustmentProgressionSync = shouldRunAdjustmentProgressionSync;
exports.createProgressionSyncModule = createProgressionSyncModule;
exports.createInMemoryProgressionStore = createInMemoryProgressionStore;
/**
 * Deep, Firebase-free Cloud Functions core for maintaining trusted `teamAccess/{teamId}`
 * documents and 1-read spoiler-free `standings/summary` snapshots.
 *
 * IMPORTANT: Do not import `firebase-admin` or `firebase-functions` here.
 */
const progression_1 = require("../shared/progression");
function normalizeStringList(raw) {
    if (!Array.isArray(raw))
        return [];
    const unique = new Set();
    for (const item of raw) {
        if (typeof item === 'string' && item.trim().length > 0) {
            unique.add(item.trim());
        }
    }
    return Array.from(unique).sort();
}
function stringListsEqual(a, b) {
    if (a.length !== b.length)
        return false;
    for (let i = 0; i < a.length; i++) {
        if (a[i] !== b[i])
            return false;
    }
    return true;
}
/**
 * Prevents infinite trigger loops on `teamAccess/{teamId}`: returns `true` ONLY when
 * an Event Admin changed `manualUnlockedBoardIds` or `manualLockedBoardIds`.
 */
function hasManualAccessOverridesChanged(before, after) {
    if (!after)
        return false;
    const beforeUnlocked = normalizeStringList(before?.manualUnlockedBoardIds);
    const afterUnlocked = normalizeStringList(after.manualUnlockedBoardIds);
    if (!stringListsEqual(beforeUnlocked, afterUnlocked))
        return true;
    const beforeLocked = normalizeStringList(before?.manualLockedBoardIds);
    const afterLocked = normalizeStringList(after.manualLockedBoardIds);
    return !stringListsEqual(beforeLocked, afterLocked);
}
/**
 * Checks whether progression-relevant fields on `events/{eventId}/config/main` changed.
 */
function hasProgressionConfigChanged(before, after) {
    if (!after)
        return false;
    if (!before)
        return true;
    const keys = [
        'boards',
        'boardVisibility',
        'scoreboardVisibility',
        'visibilityConfig',
        'enableOverviewPage',
        'scoringMode',
        'useTilePoints',
        'rankingConfig',
        'scoreOnVerifiedOnly',
        'boardUnlockOnVerifiedOnly',
        'raceFinishConditions',
    ];
    for (const key of keys) {
        if (JSON.stringify(before[key] ?? null) !== JSON.stringify(after[key] ?? null)) {
            return true;
        }
    }
    return false;
}
function restorePrerequisites(raw) {
    if (!Array.isArray(raw))
        return [];
    return raw.map((item) => {
        if (typeof item === 'object' &&
            item !== null &&
            'reqs' in item &&
            Array.isArray(item.reqs)) {
            return item.reqs.map(String);
        }
        if (Array.isArray(item)) {
            return item.map(String);
        }
        return [String(item)];
    });
}
function normalizeBoardTileForProgression(id, rawTile) {
    if (typeof rawTile !== 'object' || rawTile === null || Array.isArray(rawTile)) {
        return { id };
    }
    const t = rawTile;
    return {
        id: typeof t.id === 'string' && t.id ? t.id : id,
        points: typeof t.points === 'number' ? t.points : null,
        boardId: typeof t.boardId === 'string' ? t.boardId : null,
        tier: typeof t.tier === 'string' ? t.tier : null,
        prerequisites: restorePrerequisites(t.prerequisites),
        unlockConditions: Array.isArray(t.unlockConditions) ? t.unlockConditions : null,
        isBonusTile: t.isBonusTile === true,
        autoCompleteOnUnlock: t.autoCompleteOnUnlock === true,
    };
}
/**
 * Zero-read guard for `onBoardWritten`. Returns `true` ONLY when board creation/deletion,
 * board `order`, tile membership, or progression-relevant tile fields change.
 * Ignores cosmetic Designer edits (name, description, bounds, shape, artwork, updatedAt, etc.).
 */
function hasProgressionBoardDocChanged(before, after) {
    if (!before && !after)
        return false;
    if (!before || !after)
        return true;
    const beforeOrder = typeof before.order === 'number' ? before.order : 0;
    const afterOrder = typeof after.order === 'number' ? after.order : 0;
    if (beforeOrder !== afterOrder)
        return true;
    const beforeTiles = typeof before.tiles === 'object' && before.tiles !== null && !Array.isArray(before.tiles)
        ? before.tiles
        : {};
    const afterTiles = typeof after.tiles === 'object' && after.tiles !== null && !Array.isArray(after.tiles)
        ? after.tiles
        : {};
    const beforeIds = Object.keys(beforeTiles).sort();
    const afterIds = Object.keys(afterTiles).sort();
    if (beforeIds.length !== afterIds.length)
        return true;
    for (let i = 0; i < beforeIds.length; i++) {
        if (beforeIds[i] !== afterIds[i])
            return true;
    }
    for (const tileId of afterIds) {
        const bNorm = normalizeBoardTileForProgression(tileId, beforeTiles[tileId]);
        const aNorm = normalizeBoardTileForProgression(tileId, afterTiles[tileId]);
        if (JSON.stringify(bNorm) !== JSON.stringify(aNorm)) {
            return true;
        }
    }
    return false;
}
/**
 * Returns `true` when the event has multiple boards and needs server-trusted
 * `teamAccess/{teamId}` unlock documents.
 */
function needsTeamAccessSync(config) {
    const boards = (0, progression_1.resolveEventBoards)(config.boards, config.boardTitle || 'Main Board');
    return boards.length > 1;
}
/**
 * Returns `true` when the event is a private board with a public or members-only
 * scoreboard and therefore needs a spoiler-free `standings/summary` snapshot.
 */
function needsStandingsSummarySync(config) {
    const effective = (0, progression_1.resolveScoreboardVisibility)(config);
    return (config.boardVisibility === 'private' &&
        (effective === 'public' || effective === 'members_only'));
}
/**
 * Returns `true` only when the event relies on server-maintained `teamAccess` (multi-board)
 * or spoiler-free `standings/summary` (private board with public/members-only scoreboard).
 */
function needsServerProgressionSync(config) {
    return needsTeamAccessSync(config) || needsStandingsSummarySync(config);
}
/**
 * Returns `true` when private multi-board masking is active and at least one feed/chart
 * needs per-board spoiler-gated `events/{eventId}/boardActivity/{boardId}` docs.
 */
function needsBoardActivityDocs(config, boards, vis) {
    return (needsStandingsSummarySync(config) &&
        boards.length > 1 &&
        config.boardVisibility === 'private' &&
        vis.maskLockedBoardActivity &&
        (vis.showActivityFeed || (vis.showProgressChart && vis.showRivalScores)));
}
function toMillisLike(val) {
    if (typeof val === 'number' && Number.isFinite(val))
        return val;
    if (typeof val === 'object' && val !== null) {
        if ('toMillis' in val && typeof val.toMillis === 'function') {
            const ms = val.toMillis();
            return Number.isFinite(ms) ? ms : 0;
        }
        if ('seconds' in val && typeof val.seconds === 'number') {
            const seconds = val.seconds;
            const nanos = 'nanoseconds' in val && typeof val.nanoseconds === 'number'
                ? val.nanoseconds
                : 0;
            const ms = seconds * 1000 + Math.floor(nanos / 1e6);
            return Number.isFinite(ms) ? ms : 0;
        }
    }
    return 0;
}
function toOptionalMillisLike(val) {
    if (val === null || val === undefined)
        return null;
    const ms = toMillisLike(val);
    return ms > 0 ? ms : null;
}
/**
 * Detects legacy-imported submissions with zero Firestore reads so bulk imports do not
 * trigger an N² Cloud Function storm.
 */
function isLegacyImportedSubmission(doc) {
    if (!doc)
        return false;
    const submittedBy = doc.submittedBy;
    if (typeof submittedBy === 'object' && submittedBy !== null && !Array.isArray(submittedBy)) {
        const sb = submittedBy;
        if (typeof sb.uid === 'string' && sb.uid.startsWith('legacy_'))
            return true;
        if (typeof sb.discordId === 'string' && sb.discordId.startsWith('legacy_'))
            return true;
    }
    const history = doc.history;
    if (Array.isArray(history) && history.length > 0) {
        const first = history[0];
        if (typeof first === 'object' && first !== null && !Array.isArray(first)) {
            const entry = first;
            if (entry.actorId === 'legacy_import' || entry.action === 'Legacy Import') {
                return true;
            }
        }
    }
    return false;
}
function extractSubmissionFields(doc) {
    return {
        status: (0, progression_1.normalizeTileStatusSimple)(typeof doc.status === 'string' ? doc.status : 'submitted'),
        isArchived: Boolean(doc.isArchived),
        completedAt: toOptionalMillisLike(doc.completedAt),
        submittedAt: toMillisLike(doc.submittedAt),
        reviewedAt: toOptionalMillisLike(doc.reviewedAt),
        tileId: typeof doc.tileId === 'string' ? doc.tileId : '',
        teamId: typeof doc.teamId === 'string' ? doc.teamId : '',
    };
}
function isInactiveDraft(rel) {
    return rel.isArchived || rel.status === 'partially_complete';
}
/**
 * Zero-read guard for `onSubmissionWritten`. Skips legacy import creates, draft-only writes,
 * and metadata-only edits that cannot affect scoring or board unlocks.
 */
function shouldRunSubmissionProgressionSync(before, after) {
    if (!before && !after)
        return false;
    if (!before && after) {
        if (isLegacyImportedSubmission(after))
            return false;
        return !isInactiveDraft(extractSubmissionFields(after));
    }
    if (before && !after) {
        return !isInactiveDraft(extractSubmissionFields(before));
    }
    const b = extractSubmissionFields(before);
    const a = extractSubmissionFields(after);
    if (isInactiveDraft(b) && isInactiveDraft(a))
        return false;
    return (b.status !== a.status ||
        b.isArchived !== a.isArchived ||
        b.completedAt !== a.completedAt ||
        b.submittedAt !== a.submittedAt ||
        b.reviewedAt !== a.reviewedAt ||
        b.tileId !== a.tileId ||
        b.teamId !== a.teamId);
}
/**
 * Zero-read guard for `onAdjustmentWritten`. Skips already-revoked and no-op edits.
 */
function shouldRunAdjustmentProgressionSync(before, after) {
    if (!before && !after)
        return false;
    if (!before && after)
        return after.isRevoked !== true;
    if (before && !after)
        return before.isRevoked !== true;
    const bRevoked = before.isRevoked === true;
    const aRevoked = after.isRevoked === true;
    if (bRevoked && aRevoked)
        return false;
    const bTeamId = typeof before.teamId === 'string' ? before.teamId : '';
    const aTeamId = typeof after.teamId === 'string' ? after.teamId : '';
    const bScope = before.scope === 'board' ? 'board' : 'event';
    const aScope = after.scope === 'board' ? 'board' : 'event';
    const bBoardId = typeof before.boardId === 'string' ? before.boardId : null;
    const aBoardId = typeof after.boardId === 'string' ? after.boardId : null;
    const bDelta = typeof before.delta === 'number' ? before.delta : 0;
    const aDelta = typeof after.delta === 'number' ? after.delta : 0;
    const bCreatedAt = toMillisLike(before.createdAt);
    const aCreatedAt = toMillisLike(after.createdAt);
    return (bRevoked !== aRevoked ||
        bTeamId !== aTeamId ||
        bScope !== aScope ||
        bBoardId !== aBoardId ||
        bDelta !== aDelta ||
        bCreatedAt !== aCreatedAt);
}
const MAX_SUMMARY_ACTIVITY_ITEMS = 40;
const MAX_SUMMARY_TIMELINE_EVENTS = 350;
function isStarterBoard(board) {
    if (!board)
        return true;
    return board.order === 0 || !board.unlockConditions || board.unlockConditions.length === 0;
}
function resolveEventPlayers(state, rosterNames, includeContributors) {
    if (!includeContributors)
        return [];
    const names = [];
    const seen = new Set();
    const playerIds = Array.isArray(state.playerIds) ? state.playerIds : [];
    const fallbackNames = Array.isArray(state.players) ? state.players : [];
    if (playerIds.length > 0) {
        playerIds.forEach((uid, idx) => {
            const resolved = rosterNames?.[uid] || fallbackNames[idx] || uid;
            if (resolved && !seen.has(resolved)) {
                seen.add(resolved);
                names.push(resolved);
            }
        });
    }
    else {
        for (const rawName of fallbackNames) {
            const trimmed = rawName.trim();
            if (trimmed && !seen.has(trimmed)) {
                seen.add(trimmed);
                names.push(trimmed);
            }
        }
    }
    return names;
}
function buildTeamSpoilerSafeFeedAndTimeline(params) {
    const { teamId, tileStates, teamAdjustments, boards, mergedTiles, config, vis, useTilePoints, scoreOnVerifiedOnly, rosterNames, } = params;
    const needActivity = vis.showActivityFeed;
    const needTimeline = vis.showProgressChart && vis.showRivalScores;
    if (!needActivity && !needTimeline) {
        return { activity: [], timeline: [], unmaskedByBoard: {} };
    }
    const isMultiBoard = boards.length > 1;
    const defaultBoardId = boards[0]?.id;
    const boardById = new Map(boards.map((b) => [b.id, b]));
    const shouldMaskNonStarter = isMultiBoard && config.boardVisibility === 'private' && vis.maskLockedBoardActivity;
    const activity = [];
    const timeline = [];
    const unmaskedByBoard = {};
    const ensureBoardBucket = (bid) => {
        if (!unmaskedByBoard[bid]) {
            unmaskedByBoard[bid] = { activity: [], timeline: [] };
        }
        return unmaskedByBoard[bid];
    };
    for (const [tileId, state] of Object.entries(tileStates || {})) {
        if (!(0, progression_1.isTileStatusScored)(state.status, scoreOnVerifiedOnly))
            continue;
        const tile = mergedTiles[tileId];
        const boardId = (0, progression_1.getTileBoardId)(tile ?? { id: tileId }, defaultBoardId);
        const board = boardById.get(boardId);
        const isMasked = Boolean(shouldMaskNonStarter && !isStarterBoard(board));
        const pts = tile?.points ?? state.pointsAwarded ?? 0;
        const compTs = (0, progression_1.resolveTileCompletionTime)(state);
        const players = resolveEventPlayers(state, rosterNames, vis.showActivityContributors);
        const maskedTitle = !vis.showRivalStage
            ? 'Hidden Board Tile'
            : board?.hideTitleUntilUnlocked
                ? `Board ${board.order + 1} Tile`
                : `${board?.title?.trim() || `Board ${(board?.order ?? 0) + 1}`} Tile`;
        const realTileName = tile?.name || tileId;
        const safeTileName = isMasked ? maskedTitle : realTileName;
        if (needActivity && compTs > 0) {
            activity.push({
                teamId,
                boardId: isMasked && !vis.showRivalStage ? null : boardId,
                tileId: isMasked ? '' : tileId,
                tileName: safeTileName,
                tilePoints: vis.showRivalScores ? pts : 0,
                status: state.status,
                timestamp: compTs,
                players,
                isMasked,
            });
            if (isMasked) {
                ensureBoardBucket(boardId).activity.push({
                    teamId,
                    boardId,
                    tileId,
                    tileName: realTileName,
                    tilePoints: vis.showRivalScores ? pts : 0,
                    status: state.status,
                    timestamp: compTs,
                    players,
                    isMasked: false,
                });
            }
        }
        const delta = useTilePoints ? pts : 1;
        if (needTimeline && compTs > 0 && delta > 0) {
            timeline.push({
                teamId,
                timestamp: compTs,
                kind: 'tile',
                delta,
                boardId: isMasked && !vis.showRivalStage ? null : boardId,
                tileId: isMasked ? null : tileId,
                tileName: safeTileName,
                isBonusTile: Boolean(tile?.isBonusTile),
                players,
                reason: null,
                isMasked,
            });
            if (isMasked) {
                // Never duplicate adjustment events here; adjustments remain unmasked on `standings/summary`.
                ensureBoardBucket(boardId).timeline.push({
                    teamId,
                    timestamp: compTs,
                    kind: 'tile',
                    delta,
                    boardId,
                    tileId,
                    tileName: realTileName,
                    isBonusTile: Boolean(tile?.isBonusTile),
                    players,
                    reason: null,
                    isMasked: false,
                });
            }
        }
    }
    if (needTimeline && useTilePoints) {
        for (const adj of teamAdjustments) {
            if (adj.isRevoked || adj.delta === 0 || adj.createdAt <= 0)
                continue;
            timeline.push({
                teamId,
                timestamp: adj.createdAt,
                kind: 'adjustment',
                delta: adj.delta,
                boardId: adj.scope === 'board' ? adj.boardId ?? null : null,
                tileId: null,
                tileName: null,
                isBonusTile: false,
                players: [],
                reason: adj.reason ?? null,
                isMasked: false,
            });
        }
    }
    return { activity, timeline, unmaskedByBoard };
}
function createProgressionSyncModule(store, options) {
    const getNow = options?.now ?? Date.now;
    async function loadMergedTiles(eventId, boardDocs, defaultBoardId) {
        const mergedTiles = {};
        if (boardDocs.length > 0) {
            const sortedBoards = [...boardDocs].sort((a, b) => a.order - b.order);
            for (const boardDoc of sortedBoards) {
                for (const [tileId, tile] of Object.entries(boardDoc.tiles || {})) {
                    mergedTiles[tileId] = {
                        ...tile,
                        id: tile.id || tileId,
                        boardId: tile.boardId || boardDoc.id,
                    };
                }
            }
        }
        else {
            const legacyTiles = await store.getLegacyBoardTiles(eventId);
            for (const [tileId, tile] of Object.entries(legacyTiles)) {
                mergedTiles[tileId] = {
                    ...tile,
                    id: tile.id || tileId,
                    boardId: (0, progression_1.getTileBoardId)(tile, defaultBoardId),
                };
            }
        }
        return mergedTiles;
    }
    function evaluateTeamProgressionEntry(params) {
        const { teamId, boards, mergedTiles, teamSubs, teamAdjustments, currentAccess, scoreOnVerifiedOnly, boardUnlockOnVerifiedOnly, raceFinishConditions, progressionTiers, now, } = params;
        const { tileStates: baseTileStates } = (0, progression_1.buildBaseTileStatesFromSubmissions)({
            latestByTile: teamSubs,
            tiles: mergedTiles,
            scoreOnVerifiedOnly,
            includeDisplayFields: true,
        });
        const manualUnlockedBoardIds = normalizeStringList(currentAccess?.manualUnlockedBoardIds);
        const manualLockedBoardIds = normalizeStringList(currentAccess?.manualLockedBoardIds);
        const evaluated = (0, progression_1.evaluateTeamStanding)({
            teamId,
            boards,
            tiles: mergedTiles,
            baseTileStates,
            adjustments: teamAdjustments,
            scoreOnVerifiedOnly,
            boardUnlockOnVerifiedOnly,
            raceFinishConditions,
            accessOverride: {
                manualUnlockedBoardIds,
                manualLockedBoardIds,
            },
            progressionTiers,
        });
        const nextUnlockedNormalized = normalizeStringList(evaluated.progression.unlockedBoardIds);
        const prevUnlockedNormalized = normalizeStringList(currentAccess?.unlockedBoardIds);
        const accessUpdate = !currentAccess || !stringListsEqual(prevUnlockedNormalized, nextUnlockedNormalized)
            ? {
                teamId,
                unlockedBoardIds: evaluated.progression.unlockedBoardIds,
                manualUnlockedBoardIds,
                manualLockedBoardIds,
                updatedAt: now,
            }
            : null;
        // Spoiler-safe entry: intentionally omits `progressionReachedTileId`
        const entry = (0, progression_1.toSpoilerSafeStandingsEntry)(evaluated, { rank: 1 });
        return {
            entry,
            accessUpdate,
            tileStates: evaluated.progression.tileStates,
        };
    }
    async function syncEventProgression(eventId, preloaded) {
        const [status, config] = preloaded
            ? [preloaded.status, preloaded.config]
            : await Promise.all([
                store.getEventStatus(eventId),
                store.getEventConfig(eventId),
            ]);
        if (status === 'archived') {
            return { skipped: true, reason: 'archived' };
        }
        if (!config) {
            return { skipped: true, reason: 'missing_config' };
        }
        const needAccess = needsTeamAccessSync(config);
        const needSummary = needsStandingsSummarySync(config);
        if (!needAccess && !needSummary) {
            return { skipped: true, reason: 'not_required' };
        }
        const vis = (0, progression_1.resolveVisibilityConfig)(config.visibilityConfig);
        const needAccessRank = needSummary && vis.standingsScope === 'top_3';
        const needRosterNames = needSummary &&
            vis.showActivityContributors &&
            (vis.showActivityFeed || (vis.showProgressChart && vis.showRivalScores));
        let teamIds;
        let rosterNamesByTeam = {};
        if (needRosterNames && store.listTeamRosterNames) {
            rosterNamesByTeam = await store.listTeamRosterNames(eventId);
            teamIds = Object.keys(rosterNamesByTeam);
        }
        else {
            teamIds = await store.listTeamIds(eventId);
        }
        if (status === 'draft' && teamIds.length === 0) {
            return { skipped: true, reason: 'not_required' };
        }
        const [boardDocs, activeSubmissions, activeAdjustments, existingAccess, existingBoardActivity] = await Promise.all([
            store.listBoards(eventId),
            store.listActiveSubmissions(eventId),
            store.listActiveAdjustments(eventId),
            needAccess || needAccessRank
                ? store.listTeamAccess(eventId)
                : Promise.resolve({}),
            needSummary && store.listBoardActivity
                ? store.listBoardActivity(eventId)
                : Promise.resolve({}),
        ]);
        const boards = (0, progression_1.resolveEventBoards)(config.boards, config.boardTitle || 'Main Board');
        const defaultBoardId = boards[0]?.id;
        const scoringMode = config.scoringMode ?? 'total_points';
        const useTilePoints = (0, progression_1.resolveUseTilePoints)(config);
        const effectiveRanking = (0, progression_1.resolveEffectiveRankingConfig)(config);
        const scoreOnVerifiedOnly = config.scoreOnVerifiedOnly ?? true;
        const boardUnlockOnVerifiedOnly = config.boardUnlockOnVerifiedOnly ?? true;
        const raceFinishConditions = config.raceFinishConditions ?? [];
        const mergedTiles = await loadMergedTiles(eventId, boardDocs, defaultBoardId);
        const latestByTeam = new Map();
        for (const sub of activeSubmissions) {
            if (sub.isArchived)
                continue;
            let map = latestByTeam.get(sub.teamId);
            if (!map) {
                map = {};
                latestByTeam.set(sub.teamId, map);
            }
            const prev = map[sub.tileId];
            if (!prev || sub.submittedAt >= prev.submittedAt) {
                map[sub.tileId] = sub;
            }
        }
        const adjustmentsByTeam = new Map();
        for (const adj of activeAdjustments) {
            if (adj.isRevoked)
                continue;
            const list = adjustmentsByTeam.get(adj.teamId);
            if (list) {
                list.push(adj);
            }
            else {
                adjustmentsByTeam.set(adj.teamId, [adj]);
            }
        }
        const now = getNow();
        const teamAccessUpdates = [];
        const pendingAccessByTeam = new Map();
        const entries = [];
        const teamStatesByTeam = new Map();
        for (const teamId of teamIds) {
            const { entry, accessUpdate, tileStates } = evaluateTeamProgressionEntry({
                teamId,
                boards,
                mergedTiles,
                teamSubs: latestByTeam.get(teamId) || {},
                teamAdjustments: adjustmentsByTeam.get(teamId) || [],
                currentAccess: existingAccess[teamId],
                scoreOnVerifiedOnly,
                boardUnlockOnVerifiedOnly,
                raceFinishConditions,
                progressionTiers: effectiveRanking.progressionTiers,
                now,
            });
            if (needAccess && accessUpdate) {
                pendingAccessByTeam.set(teamId, accessUpdate);
            }
            entries.push(entry);
            if (needSummary) {
                teamStatesByTeam.set(teamId, tileStates);
            }
        }
        let standingsSummary = null;
        let standingsCount = 0;
        const boardActivityUpdates = [];
        const deleteBoardActivityIds = [];
        if (needSummary) {
            const rankedEntries = (0, progression_1.rankStandingsWithConfig)(entries, effectiveRanking, useTilePoints);
            if (needAccessRank) {
                const rankedByTeamId = new Map(rankedEntries.map((r) => [r.teamId, r]));
                const fallbackBoardId = defaultBoardId ?? progression_1.DEFAULT_BOARD_ID;
                for (const teamId of teamIds) {
                    const existing = existingAccess[teamId];
                    const pending = pendingAccessByTeam.get(teamId);
                    const ranked = rankedByTeamId.get(teamId);
                    const nextRank = ranked?.rank ?? null;
                    const nextMetric = ranked?.rankedByMetric ?? null;
                    const nextLabel = ranked?.rankedByLabel ?? null;
                    const rankChanged = !existing ||
                        (existing.currentRank ?? null) !== nextRank ||
                        (existing.rankedByMetric ?? null) !== nextMetric ||
                        (existing.rankedByLabel ?? null) !== nextLabel;
                    if (pending || rankChanged) {
                        teamAccessUpdates.push({
                            teamId,
                            unlockedBoardIds: pending?.unlockedBoardIds ?? existing?.unlockedBoardIds ?? [fallbackBoardId],
                            manualUnlockedBoardIds: pending?.manualUnlockedBoardIds ??
                                normalizeStringList(existing?.manualUnlockedBoardIds),
                            manualLockedBoardIds: pending?.manualLockedBoardIds ??
                                normalizeStringList(existing?.manualLockedBoardIds),
                            currentRank: nextRank,
                            rankedByMetric: nextMetric,
                            rankedByLabel: nextLabel,
                            updatedAt: now,
                        });
                    }
                }
            }
            else {
                for (const accessUpdate of pendingAccessByTeam.values()) {
                    teamAccessUpdates.push(accessUpdate);
                }
            }
            const summaryEntries = config.boardVisibility === 'private'
                ? (0, progression_1.redactStandingsSummaryForVisibility)(rankedEntries, config.visibilityConfig)
                : rankedEntries;
            const allowedTeamIds = new Set(summaryEntries.map((e) => e.teamId));
            const allActivity = [];
            const allTimeline = [];
            const needBoardActivity = needsBoardActivityDocs(config, boards, vis);
            const nonStarterBoards = boards.filter((b) => !isStarterBoard(b));
            const nonStarterBoardIds = new Set(nonStarterBoards.map((b) => b.id));
            const unmaskedActivityByBoard = new Map();
            const unmaskedTimelineByBoard = new Map();
            for (const teamId of allowedTeamIds) {
                const built = buildTeamSpoilerSafeFeedAndTimeline({
                    teamId,
                    tileStates: teamStatesByTeam.get(teamId) || {},
                    teamAdjustments: adjustmentsByTeam.get(teamId) || [],
                    boards,
                    mergedTiles,
                    config,
                    vis,
                    useTilePoints,
                    scoreOnVerifiedOnly,
                    rosterNames: rosterNamesByTeam[teamId],
                });
                allActivity.push(...built.activity);
                allTimeline.push(...built.timeline);
                if (needBoardActivity) {
                    for (const [bid, bucket] of Object.entries(built.unmaskedByBoard)) {
                        if (!nonStarterBoardIds.has(bid))
                            continue;
                        if (bucket.activity.length > 0) {
                            const list = unmaskedActivityByBoard.get(bid);
                            if (list)
                                list.push(...bucket.activity);
                            else
                                unmaskedActivityByBoard.set(bid, [...bucket.activity]);
                        }
                        if (bucket.timeline.length > 0) {
                            const list = unmaskedTimelineByBoard.get(bid);
                            if (list)
                                list.push(...bucket.timeline);
                            else
                                unmaskedTimelineByBoard.set(bid, [...bucket.timeline]);
                        }
                    }
                }
            }
            if (needBoardActivity) {
                for (const board of nonStarterBoards) {
                    const bAct = vis.showActivityFeed
                        ? (unmaskedActivityByBoard.get(board.id) || [])
                            .sort((a, b) => b.timestamp - a.timestamp)
                            .slice(0, MAX_SUMMARY_ACTIVITY_ITEMS)
                        : [];
                    const bTime = vis.showProgressChart && vis.showRivalScores
                        ? (unmaskedTimelineByBoard.get(board.id) || [])
                            .sort((a, b) => a.timestamp - b.timestamp)
                            .slice(-MAX_SUMMARY_TIMELINE_EVENTS)
                        : [];
                    boardActivityUpdates.push({
                        eventId,
                        boardId: board.id,
                        recentActivity: bAct,
                        timelineEvents: bTime,
                        updatedAt: now,
                    });
                }
                for (const existingId of Object.keys(existingBoardActivity)) {
                    if (!nonStarterBoardIds.has(existingId)) {
                        deleteBoardActivityIds.push(existingId);
                    }
                }
            }
            else {
                for (const existingId of Object.keys(existingBoardActivity)) {
                    deleteBoardActivityIds.push(existingId);
                }
            }
            const recentActivity = vis.showActivityFeed
                ? allActivity
                    .sort((a, b) => b.timestamp - a.timestamp)
                    .slice(0, MAX_SUMMARY_ACTIVITY_ITEMS)
                : [];
            const timelineEvents = vis.showProgressChart && vis.showRivalScores
                ? allTimeline
                    .sort((a, b) => a.timestamp - b.timestamp)
                    .slice(-MAX_SUMMARY_TIMELINE_EVENTS)
                : [];
            standingsSummary = {
                eventId,
                scoringMode,
                entries: summaryEntries,
                recentActivity,
                timelineEvents,
                updatedAt: now,
            };
            standingsCount = summaryEntries.length;
        }
        else {
            for (const accessUpdate of pendingAccessByTeam.values()) {
                teamAccessUpdates.push(accessUpdate);
            }
        }
        if (teamAccessUpdates.length > 0 ||
            standingsSummary !== null ||
            boardActivityUpdates.length > 0 ||
            deleteBoardActivityIds.length > 0) {
            await store.commitProgressionUpdates(eventId, {
                teamAccessUpdates,
                standingsSummary,
                ...(boardActivityUpdates.length > 0 ? { boardActivityUpdates } : {}),
                ...(deleteBoardActivityIds.length > 0 ? { deleteBoardActivityIds } : {}),
            });
        }
        return {
            skipped: false,
            teamAccessUpdatedCount: teamAccessUpdates.length,
            standingsCount,
            scoringMode,
        };
    }
    async function syncTeamProgression(eventId, teamId, options) {
        const [status, config] = await Promise.all([
            store.getEventStatus(eventId),
            store.getEventConfig(eventId),
        ]);
        if (status === 'archived') {
            return { skipped: true, reason: 'archived' };
        }
        if (!config) {
            return { skipped: true, reason: 'missing_config' };
        }
        const needAccess = needsTeamAccessSync(config);
        const needSummary = needsStandingsSummarySync(config);
        if (!needAccess && !needSummary) {
            return { skipped: true, reason: 'not_required' };
        }
        const scoreOnVerifiedOnly = config.scoreOnVerifiedOnly ?? true;
        const boardUnlockOnVerifiedOnly = config.boardUnlockOnVerifiedOnly ?? true;
        if (options?.submissionHint &&
            scoreOnVerifiedOnly &&
            boardUnlockOnVerifiedOnly) {
            const beforeNorm = options.submissionHint.beforeStatus
                ? (0, progression_1.normalizeTileStatusSimple)(options.submissionHint.beforeStatus)
                : null;
            const afterNorm = options.submissionHint.afterStatus
                ? (0, progression_1.normalizeTileStatusSimple)(options.submissionHint.afterStatus)
                : null;
            if (beforeNorm !== 'verified' && afterNorm !== 'verified') {
                return { skipped: true, reason: 'not_required' };
            }
        }
        const boards = (0, progression_1.resolveEventBoards)(config.boards, config.boardTitle || 'Main Board');
        const vis = (0, progression_1.resolveVisibilityConfig)(config.visibilityConfig);
        const needBoardActivity = needSummary && needsBoardActivityDocs(config, boards, vis);
        const nonStarterBoards = boards.filter((b) => !isStarterBoard(b));
        // Redacted or top-3-scoped summaries strip data needed for incremental re-ranking,
        // so fall back to a clean full recompute reusing the already-loaded status & config.
        let existingSummary = null;
        let existingBoardActivity = {};
        if (needSummary) {
            if (config.boardVisibility === 'private' &&
                (!vis.showRivalStage || !vis.showRivalScores || vis.standingsScope === 'top_3')) {
                return syncEventProgression(eventId, { status, config });
            }
            const [loadedSummary, loadedBoardActivity] = await Promise.all([
                store.getStandingsSummary(eventId),
                needBoardActivity && store.listBoardActivity
                    ? store.listBoardActivity(eventId)
                    : Promise.resolve({}),
            ]);
            existingSummary = loadedSummary;
            existingBoardActivity = loadedBoardActivity;
            if (!existingSummary || !existingSummary.entries.some((e) => e.teamId === teamId)) {
                return syncEventProgression(eventId, { status, config });
            }
            if (needBoardActivity &&
                store.listBoardActivity &&
                nonStarterBoards.some((b) => !existingBoardActivity[b.id])) {
                return syncEventProgression(eventId, { status, config });
            }
        }
        const needRosterNames = needSummary &&
            vis.showActivityContributors &&
            (vis.showActivityFeed || (vis.showProgressChart && vis.showRivalScores));
        const [boardDocs, teamSubmissions, teamAdjustments, currentAccess, rosterNamesByTeam] = await Promise.all([
            store.listBoards(eventId),
            store.listTeamActiveSubmissions(eventId, teamId),
            store.listTeamActiveAdjustments(eventId, teamId),
            needAccess ? store.getTeamAccess(eventId, teamId) : Promise.resolve(null),
            needRosterNames && store.listTeamRosterNames
                ? store.listTeamRosterNames(eventId)
                : Promise.resolve({}),
        ]);
        const defaultBoardId = boards[0]?.id;
        const scoringMode = config.scoringMode ?? 'total_points';
        const useTilePoints = (0, progression_1.resolveUseTilePoints)(config);
        const effectiveRanking = (0, progression_1.resolveEffectiveRankingConfig)(config);
        const raceFinishConditions = config.raceFinishConditions ?? [];
        const mergedTiles = await loadMergedTiles(eventId, boardDocs, defaultBoardId);
        const latestTeamSubs = (0, progression_1.selectLatestSubmissionsByTile)(teamSubmissions);
        const activeTeamAdjustments = teamAdjustments.filter((adj) => !adj.isRevoked);
        const now = getNow();
        const { entry, accessUpdate, tileStates } = evaluateTeamProgressionEntry({
            teamId,
            boards,
            mergedTiles,
            teamSubs: latestTeamSubs,
            teamAdjustments: activeTeamAdjustments,
            currentAccess,
            scoreOnVerifiedOnly,
            boardUnlockOnVerifiedOnly,
            raceFinishConditions,
            progressionTiers: effectiveRanking.progressionTiers,
            now,
        });
        const teamAccessUpdates = needAccess && accessUpdate ? [accessUpdate] : [];
        let standingsSummary = null;
        let standingsCount = 0;
        const boardActivityUpdates = [];
        if (needSummary && existingSummary) {
            const mergedEntries = existingSummary.entries.map((existing) => existing.teamId === teamId ? entry : existing);
            const rankedEntries = (0, progression_1.rankStandingsWithConfig)(mergedEntries, effectiveRanking, useTilePoints);
            const teamBuilt = buildTeamSpoilerSafeFeedAndTimeline({
                teamId,
                tileStates,
                teamAdjustments: activeTeamAdjustments,
                boards,
                mergedTiles,
                config,
                vis,
                useTilePoints,
                scoreOnVerifiedOnly,
                rosterNames: rosterNamesByTeam[teamId],
            });
            const recentActivity = vis.showActivityFeed
                ? [
                    ...(existingSummary.recentActivity || []).filter((item) => item.teamId !== teamId),
                    ...teamBuilt.activity,
                ]
                    .sort((a, b) => b.timestamp - a.timestamp)
                    .slice(0, MAX_SUMMARY_ACTIVITY_ITEMS)
                : [];
            const timelineEvents = vis.showProgressChart && vis.showRivalScores
                ? [
                    ...(existingSummary.timelineEvents || []).filter((ev) => ev.teamId !== teamId),
                    ...teamBuilt.timeline,
                ]
                    .sort((a, b) => a.timestamp - b.timestamp)
                    .slice(-MAX_SUMMARY_TIMELINE_EVENTS)
                : [];
            standingsSummary = {
                eventId,
                scoringMode,
                entries: rankedEntries,
                recentActivity,
                timelineEvents,
                updatedAt: now,
            };
            standingsCount = rankedEntries.length;
            if (needBoardActivity) {
                for (const board of nonStarterBoards) {
                    const prevDoc = existingBoardActivity[board.id];
                    const bucket = teamBuilt.unmaskedByBoard[board.id];
                    const nextActivity = vis.showActivityFeed
                        ? [
                            ...(prevDoc?.recentActivity || []).filter((item) => item.teamId !== teamId),
                            ...(bucket?.activity || []),
                        ]
                            .sort((a, b) => b.timestamp - a.timestamp)
                            .slice(0, MAX_SUMMARY_ACTIVITY_ITEMS)
                        : [];
                    const nextTimeline = vis.showProgressChart && vis.showRivalScores
                        ? [
                            ...(prevDoc?.timelineEvents || []).filter((ev) => ev.teamId !== teamId),
                            ...(bucket?.timeline || []),
                        ]
                            .sort((a, b) => a.timestamp - b.timestamp)
                            .slice(-MAX_SUMMARY_TIMELINE_EVENTS)
                        : [];
                    boardActivityUpdates.push({
                        eventId,
                        boardId: board.id,
                        recentActivity: nextActivity,
                        timelineEvents: nextTimeline,
                        updatedAt: now,
                    });
                }
            }
        }
        if (teamAccessUpdates.length > 0 ||
            standingsSummary !== null ||
            boardActivityUpdates.length > 0) {
            await store.commitProgressionUpdates(eventId, {
                teamAccessUpdates,
                standingsSummary,
                ...(boardActivityUpdates.length > 0 ? { boardActivityUpdates } : {}),
            });
        }
        return {
            skipped: false,
            teamAccessUpdatedCount: teamAccessUpdates.length,
            standingsCount,
            scoringMode,
        };
    }
    return {
        syncEventProgression,
        syncTeamProgression,
    };
}
function createInMemoryProgressionStore(initial = {}) {
    const standingsByEvent = new Map();
    const boardActivityByEvent = new Map();
    for (const [eventId, map] of Object.entries(initial.boardActivity || {})) {
        boardActivityByEvent.set(eventId, structuredClone(map));
    }
    const teamAccessByEvent = new Map();
    for (const [eventId, accessMap] of Object.entries(initial.teamAccess || {})) {
        teamAccessByEvent.set(eventId, structuredClone(accessMap));
    }
    const store = {
        standingsByEvent,
        boardActivityByEvent,
        teamAccessByEvent,
        commitCount: 0,
        teamAccessWrites: 0,
        standingsWrites: 0,
        boardActivityWrites: 0,
        configReads: 0,
        fullSubmissionListReads: 0,
        teamSubmissionListReads: 0,
        async getEventStatus(eventId) {
            return initial.eventStatus?.[eventId] ?? 'active';
        },
        async getEventConfig(eventId) {
            store.configReads += 1;
            const cfg = initial.configs?.[eventId] ?? null;
            return cfg ? structuredClone(cfg) : null;
        },
        async getStandingsSummary(eventId) {
            const summary = standingsByEvent.get(eventId) ?? null;
            return summary ? structuredClone(summary) : null;
        },
        async listBoardActivity(eventId) {
            return structuredClone(boardActivityByEvent.get(eventId) || {});
        },
        async getTeamAccess(eventId, teamId) {
            const doc = teamAccessByEvent.get(eventId)?.[teamId] ?? null;
            return doc ? structuredClone(doc) : null;
        },
        async listBoards(eventId) {
            return structuredClone(initial.boards?.[eventId] || []);
        },
        async getLegacyBoardTiles(eventId) {
            return structuredClone(initial.legacyTiles?.[eventId] || {});
        },
        async listTeamIds(eventId) {
            return [...(initial.teamIds?.[eventId] || [])];
        },
        async listActiveSubmissions(eventId) {
            store.fullSubmissionListReads += 1;
            return structuredClone((initial.submissions?.[eventId] || []).filter((s) => !s.isArchived));
        },
        async listTeamActiveSubmissions(eventId, teamId) {
            store.teamSubmissionListReads += 1;
            return structuredClone((initial.submissions?.[eventId] || []).filter((s) => s.teamId === teamId && !s.isArchived));
        },
        async listActiveAdjustments(eventId) {
            return structuredClone((initial.adjustments?.[eventId] || []).filter((a) => !a.isRevoked));
        },
        async listTeamActiveAdjustments(eventId, teamId) {
            return structuredClone((initial.adjustments?.[eventId] || []).filter((a) => a.teamId === teamId && !a.isRevoked));
        },
        async listTeamAccess(eventId) {
            return structuredClone(teamAccessByEvent.get(eventId) || {});
        },
        async commitProgressionUpdates(eventId, payload) {
            store.commitCount += 1;
            const currentMap = { ...(teamAccessByEvent.get(eventId) || {}) };
            for (const doc of payload.teamAccessUpdates) {
                currentMap[doc.teamId] = structuredClone(doc);
                store.teamAccessWrites += 1;
            }
            teamAccessByEvent.set(eventId, currentMap);
            if (payload.standingsSummary !== null) {
                standingsByEvent.set(eventId, structuredClone(payload.standingsSummary));
                store.standingsWrites += 1;
            }
            if ((payload.boardActivityUpdates && payload.boardActivityUpdates.length > 0) ||
                (payload.deleteBoardActivityIds && payload.deleteBoardActivityIds.length > 0)) {
                const nextActivityMap = { ...(boardActivityByEvent.get(eventId) || {}) };
                for (const id of payload.deleteBoardActivityIds || []) {
                    delete nextActivityMap[id];
                }
                for (const doc of payload.boardActivityUpdates || []) {
                    nextActivityMap[doc.boardId] = structuredClone(doc);
                    store.boardActivityWrites += 1;
                }
                boardActivityByEvent.set(eventId, nextActivityMap);
            }
        },
    };
    return store;
}
//# sourceMappingURL=progressionSync.js.map