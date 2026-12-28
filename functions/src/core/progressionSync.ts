/**
 * Deep, Firebase-free Cloud Functions core for maintaining trusted `teamAccess/{teamId}`
 * documents and 1-read spoiler-free `standings/summary` snapshots.
 *
 * IMPORTANT: Do not import `firebase-admin` or `firebase-functions` here.
 */
import {
  DEFAULT_BOARD_ID,
  buildBaseTileStatesFromSubmissions,
  evaluateTeamStanding,
  getTileBoardId,
  isTileStatusScored,
  normalizeTileStatusSimple,
  rankStandingsWithConfig,
  redactStandingsSummaryForVisibility,
  resolveEffectiveRankingConfig,
  resolveEventBoards,
  resolveScoreboardVisibility,
  resolveTileCompletionTime,
  resolveUseTilePoints,
  resolveVisibilityConfig,
  selectLatestSubmissionsByTile,
  toSpoilerSafeStandingsEntry,
  type BoardActivityDocLike,
  type BoardIndexEntryLike,
  type BoardVisibilityLike,
  type ConditionExpressionLike,
  type ProgressionTierLike,
  type RankingConfigLike,
  type RankingMetricLike,
  type ScoreAdjustmentLike,
  type ScoreboardVisibilityLike,
  type ScoringModeLike,
  type StandingsActivityItemLike,
  type StandingsSummaryDocLike,
  type StandingsSummaryEntryLike,
  type StandingsTimelineEventLike,
  type TileDefinitionLike,
  type TileProgressStateLike,
  type VisibilityConfigLike,
} from '../shared/progression';

export interface StoredProgressionConfig {
  boardTitle?: string;
  boardVisibility?: BoardVisibilityLike;
  scoreboardVisibility?: ScoreboardVisibilityLike;
  visibilityConfig?: VisibilityConfigLike | null;
  enableOverviewPage?: boolean;
  scoringMode?: ScoringModeLike;
  useTilePoints?: boolean;
  rankingConfig?: RankingConfigLike | null;
  scoreOnVerifiedOnly?: boolean;
  boardUnlockOnVerifiedOnly?: boolean;
  boards?: BoardIndexEntryLike[];
  raceFinishConditions?: ConditionExpressionLike;
}

export interface StoredBoardEntry {
  id: string;
  order: number;
  tiles: Record<string, TileDefinitionLike>;
}

export interface StoredSubmissionLike {
  id: string;
  teamId: string;
  tileId: string;
  status: string;
  submittedAt: number;
  completedAt?: number | null;
  reviewedAt?: number | null;
  isArchived?: boolean;
  contributingPlayerIds?: string[];
  contributingPlayers?: string[];
}

export interface StoredTeamAccessDoc {
  teamId: string;
  unlockedBoardIds: string[];
  manualUnlockedBoardIds: string[];
  manualLockedBoardIds: string[];
  currentRank?: number | null;
  rankedByMetric?: RankingMetricLike | null;
  rankedByLabel?: string | null;
  updatedAt: number;
}

export interface ProgressionCommitPayload {
  teamAccessUpdates: StoredTeamAccessDoc[];
  standingsSummary: StandingsSummaryDocLike | null;
  boardActivityUpdates?: BoardActivityDocLike[];
  deleteBoardActivityIds?: string[];
}

export interface SubmissionSyncHint {
  beforeStatus?: string | null;
  afterStatus?: string | null;
}

export interface PreloadedEventContext {
  status: string | null;
  config: StoredProgressionConfig;
}

export interface ProgressionStore {
  getEventStatus(eventId: string): Promise<string | null>;
  getEventConfig(eventId: string): Promise<StoredProgressionConfig | null>;
  getStandingsSummary(eventId: string): Promise<StandingsSummaryDocLike | null>;
  listBoardActivity?(eventId: string): Promise<Record<string, BoardActivityDocLike>>;
  getTeamAccess(eventId: string, teamId: string): Promise<StoredTeamAccessDoc | null>;
  listBoards(eventId: string): Promise<StoredBoardEntry[]>;
  getLegacyBoardTiles(eventId: string): Promise<Record<string, TileDefinitionLike>>;
  listTeamIds(eventId: string): Promise<string[]>;
  listTeamRosterNames?(eventId: string): Promise<Record<string, Record<string, string>>>;
  listActiveSubmissions(eventId: string): Promise<StoredSubmissionLike[]>;
  listTeamActiveSubmissions(eventId: string, teamId: string): Promise<StoredSubmissionLike[]>;
  listActiveAdjustments(eventId: string): Promise<ScoreAdjustmentLike[]>;
  listTeamActiveAdjustments(eventId: string, teamId: string): Promise<ScoreAdjustmentLike[]>;
  listTeamAccess(eventId: string): Promise<Record<string, StoredTeamAccessDoc>>;
  commitProgressionUpdates(
    eventId: string,
    payload: ProgressionCommitPayload
  ): Promise<void>;
}

export type ProgressionSyncResult =
  | { skipped: true; reason: 'archived' | 'missing_config' | 'not_required' }
  | {
      skipped: false;
      teamAccessUpdatedCount: number;
      standingsCount: number;
      scoringMode: ScoringModeLike;
    };

function normalizeStringList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const unique = new Set<string>();
  for (const item of raw) {
    if (typeof item === 'string' && item.trim().length > 0) {
      unique.add(item.trim());
    }
  }
  return Array.from(unique).sort();
}

function stringListsEqual(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

/**
 * Prevents infinite trigger loops on `teamAccess/{teamId}`: returns `true` ONLY when
 * an Event Admin changed `manualUnlockedBoardIds` or `manualLockedBoardIds`.
 */
export function hasManualAccessOverridesChanged(
  before: Record<string, unknown> | undefined | null,
  after: Record<string, unknown> | undefined | null
): boolean {
  if (!after) return false;
  const beforeUnlocked = normalizeStringList(before?.manualUnlockedBoardIds);
  const afterUnlocked = normalizeStringList(after.manualUnlockedBoardIds);
  if (!stringListsEqual(beforeUnlocked, afterUnlocked)) return true;

  const beforeLocked = normalizeStringList(before?.manualLockedBoardIds);
  const afterLocked = normalizeStringList(after.manualLockedBoardIds);
  return !stringListsEqual(beforeLocked, afterLocked);
}

/**
 * Checks whether progression-relevant fields on `events/{eventId}/config/main` changed.
 */
export function hasProgressionConfigChanged(
  before: Record<string, unknown> | undefined | null,
  after: Record<string, unknown> | undefined | null
): boolean {
  if (!after) return false;
  if (!before) return true;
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

export function restorePrerequisites(raw: unknown): string[][] {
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

function normalizeBoardTileForProgression(id: string, rawTile: unknown): Record<string, unknown> {
  if (typeof rawTile !== 'object' || rawTile === null || Array.isArray(rawTile)) {
    return { id };
  }
  const t = rawTile as Record<string, unknown>;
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
export function hasProgressionBoardDocChanged(
  before: Record<string, unknown> | undefined | null,
  after: Record<string, unknown> | undefined | null
): boolean {
  if (!before && !after) return false;
  if (!before || !after) return true;

  const beforeOrder = typeof before.order === 'number' ? before.order : 0;
  const afterOrder = typeof after.order === 'number' ? after.order : 0;
  if (beforeOrder !== afterOrder) return true;

  const beforeTiles =
    typeof before.tiles === 'object' && before.tiles !== null && !Array.isArray(before.tiles)
      ? (before.tiles as Record<string, unknown>)
      : {};
  const afterTiles =
    typeof after.tiles === 'object' && after.tiles !== null && !Array.isArray(after.tiles)
      ? (after.tiles as Record<string, unknown>)
      : {};

  const beforeIds = Object.keys(beforeTiles).sort();
  const afterIds = Object.keys(afterTiles).sort();
  if (beforeIds.length !== afterIds.length) return true;
  for (let i = 0; i < beforeIds.length; i++) {
    if (beforeIds[i] !== afterIds[i]) return true;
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
export function needsTeamAccessSync(config: StoredProgressionConfig): boolean {
  const boards = resolveEventBoards(config.boards, config.boardTitle || 'Main Board');
  return boards.length > 1;
}

/**
 * Returns `true` when the event is a private board with a public or members-only
 * scoreboard and therefore needs a spoiler-free `standings/summary` snapshot.
 */
export function needsStandingsSummarySync(config: StoredProgressionConfig): boolean {
  const effective = resolveScoreboardVisibility(config);
  return (
    config.boardVisibility === 'private' &&
    (effective === 'public' || effective === 'members_only')
  );
}

/**
 * Returns `true` only when the event relies on server-maintained `teamAccess` (multi-board)
 * or spoiler-free `standings/summary` (private board with public/members-only scoreboard).
 */
export function needsServerProgressionSync(config: StoredProgressionConfig): boolean {
  return needsTeamAccessSync(config) || needsStandingsSummarySync(config);
}

/**
 * Returns `true` when private multi-board masking is active and at least one feed/chart
 * needs per-board spoiler-gated `events/{eventId}/boardActivity/{boardId}` docs.
 */
export function needsBoardActivityDocs(
  config: StoredProgressionConfig,
  boards: BoardIndexEntryLike[],
  vis: Required<VisibilityConfigLike>
): boolean {
  return (
    needsStandingsSummarySync(config) &&
    boards.length > 1 &&
    config.boardVisibility === 'private' &&
    vis.maskLockedBoardActivity &&
    (vis.showActivityFeed || (vis.showProgressChart && vis.showRivalScores))
  );
}

export function toMillisLike(val: unknown): number {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'object' && val !== null) {
    if ('toMillis' in val && typeof (val as { toMillis: unknown }).toMillis === 'function') {
      const ms = (val as { toMillis: () => number }).toMillis();
      return Number.isFinite(ms) ? ms : 0;
    }
    if ('seconds' in val && typeof (val as { seconds: unknown }).seconds === 'number') {
      const seconds = (val as { seconds: number }).seconds;
      const nanos =
        'nanoseconds' in val && typeof (val as { nanoseconds: unknown }).nanoseconds === 'number'
          ? (val as { nanoseconds: number }).nanoseconds
          : 0;
      const ms = seconds * 1000 + Math.floor(nanos / 1e6);
      return Number.isFinite(ms) ? ms : 0;
    }
  }
  return 0;
}

export function toOptionalMillisLike(val: unknown): number | null {
  if (val === null || val === undefined) return null;
  const ms = toMillisLike(val);
  return ms > 0 ? ms : null;
}

/**
 * Detects legacy-imported submissions with zero Firestore reads so bulk imports do not
 * trigger an N² Cloud Function storm.
 */
export function isLegacyImportedSubmission(
  doc: Record<string, unknown> | undefined | null
): boolean {
  if (!doc) return false;
  const submittedBy = doc.submittedBy;
  if (typeof submittedBy === 'object' && submittedBy !== null && !Array.isArray(submittedBy)) {
    const sb = submittedBy as Record<string, unknown>;
    if (typeof sb.uid === 'string' && sb.uid.startsWith('legacy_')) return true;
    if (typeof sb.discordId === 'string' && sb.discordId.startsWith('legacy_')) return true;
  }
  const history = doc.history;
  if (Array.isArray(history) && history.length > 0) {
    const first = history[0];
    if (typeof first === 'object' && first !== null && !Array.isArray(first)) {
      const entry = first as Record<string, unknown>;
      if (entry.actorId === 'legacy_import' || entry.action === 'Legacy Import') {
        return true;
      }
    }
  }
  return false;
}

interface SubmissionProgressionFields {
  status: string;
  isArchived: boolean;
  completedAt: number | null;
  submittedAt: number;
  reviewedAt: number | null;
  tileId: string;
  teamId: string;
}

function extractSubmissionFields(doc: Record<string, unknown>): SubmissionProgressionFields {
  return {
    status: normalizeTileStatusSimple(typeof doc.status === 'string' ? doc.status : 'submitted'),
    isArchived: Boolean(doc.isArchived),
    completedAt: toOptionalMillisLike(doc.completedAt),
    submittedAt: toMillisLike(doc.submittedAt),
    reviewedAt: toOptionalMillisLike(doc.reviewedAt),
    tileId: typeof doc.tileId === 'string' ? doc.tileId : '',
    teamId: typeof doc.teamId === 'string' ? doc.teamId : '',
  };
}

function isInactiveDraft(rel: SubmissionProgressionFields): boolean {
  return rel.isArchived || rel.status === 'partially_complete';
}

/**
 * Zero-read guard for `onSubmissionWritten`. Skips legacy import creates, draft-only writes,
 * and metadata-only edits that cannot affect scoring or board unlocks.
 */
export function shouldRunSubmissionProgressionSync(
  before: Record<string, unknown> | undefined | null,
  after: Record<string, unknown> | undefined | null
): boolean {
  if (!before && !after) return false;
  if (!before && after) {
    if (isLegacyImportedSubmission(after)) return false;
    return !isInactiveDraft(extractSubmissionFields(after));
  }
  if (before && !after) {
    return !isInactiveDraft(extractSubmissionFields(before));
  }
  const b = extractSubmissionFields(before!);
  const a = extractSubmissionFields(after!);
  if (isInactiveDraft(b) && isInactiveDraft(a)) return false;
  return (
    b.status !== a.status ||
    b.isArchived !== a.isArchived ||
    b.completedAt !== a.completedAt ||
    b.submittedAt !== a.submittedAt ||
    b.reviewedAt !== a.reviewedAt ||
    b.tileId !== a.tileId ||
    b.teamId !== a.teamId
  );
}

/**
 * Zero-read guard for `onAdjustmentWritten`. Skips already-revoked and no-op edits.
 */
export function shouldRunAdjustmentProgressionSync(
  before: Record<string, unknown> | undefined | null,
  after: Record<string, unknown> | undefined | null
): boolean {
  if (!before && !after) return false;
  if (!before && after) return after.isRevoked !== true;
  if (before && !after) return before.isRevoked !== true;

  const bRevoked = before!.isRevoked === true;
  const aRevoked = after!.isRevoked === true;
  if (bRevoked && aRevoked) return false;

  const bTeamId = typeof before!.teamId === 'string' ? before!.teamId : '';
  const aTeamId = typeof after!.teamId === 'string' ? after!.teamId : '';
  const bScope = before!.scope === 'board' ? 'board' : 'event';
  const aScope = after!.scope === 'board' ? 'board' : 'event';
  const bBoardId = typeof before!.boardId === 'string' ? before!.boardId : null;
  const aBoardId = typeof after!.boardId === 'string' ? after!.boardId : null;
  const bDelta = typeof before!.delta === 'number' ? before!.delta : 0;
  const aDelta = typeof after!.delta === 'number' ? after!.delta : 0;
  const bCreatedAt = toMillisLike(before!.createdAt);
  const aCreatedAt = toMillisLike(after!.createdAt);

  return (
    bRevoked !== aRevoked ||
    bTeamId !== aTeamId ||
    bScope !== aScope ||
    bBoardId !== aBoardId ||
    bDelta !== aDelta ||
    bCreatedAt !== aCreatedAt
  );
}

const MAX_SUMMARY_ACTIVITY_ITEMS = 40;
const MAX_SUMMARY_TIMELINE_EVENTS = 350;

function isStarterBoard(board: BoardIndexEntryLike | undefined): boolean {
  if (!board) return true;
  return board.order === 0 || !board.unlockConditions || board.unlockConditions.length === 0;
}

function resolveEventPlayers(
  state: TileProgressStateLike,
  rosterNames: Record<string, string> | undefined,
  includeContributors: boolean
): string[] {
  if (!includeContributors) return [];
  const names: string[] = [];
  const seen = new Set<string>();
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
  } else {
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

function buildTeamSpoilerSafeFeedAndTimeline(params: {
  teamId: string;
  tileStates: Record<string, TileProgressStateLike>;
  teamAdjustments: ScoreAdjustmentLike[];
  boards: BoardIndexEntryLike[];
  mergedTiles: Record<string, TileDefinitionLike>;
  config: StoredProgressionConfig;
  vis: Required<VisibilityConfigLike>;
  useTilePoints: boolean;
  scoreOnVerifiedOnly: boolean;
  rosterNames?: Record<string, string>;
}): {
  activity: StandingsActivityItemLike[];
  timeline: StandingsTimelineEventLike[];
  unmaskedByBoard: Record<
    string,
    {
      activity: StandingsActivityItemLike[];
      timeline: StandingsTimelineEventLike[];
    }
  >;
} {
  const {
    teamId,
    tileStates,
    teamAdjustments,
    boards,
    mergedTiles,
    config,
    vis,
    useTilePoints,
    scoreOnVerifiedOnly,
    rosterNames,
  } = params;

  const needActivity = vis.showActivityFeed;
  const needTimeline = vis.showProgressChart && vis.showRivalScores;
  if (!needActivity && !needTimeline) {
    return { activity: [], timeline: [], unmaskedByBoard: {} };
  }

  const isMultiBoard = boards.length > 1;
  const defaultBoardId = boards[0]?.id;
  const boardById = new Map(boards.map((b) => [b.id, b]));
  const shouldMaskNonStarter =
    isMultiBoard && config.boardVisibility === 'private' && vis.maskLockedBoardActivity;

  const activity: StandingsActivityItemLike[] = [];
  const timeline: StandingsTimelineEventLike[] = [];
  const unmaskedByBoard: Record<
    string,
    {
      activity: StandingsActivityItemLike[];
      timeline: StandingsTimelineEventLike[];
    }
  > = {};

  const ensureBoardBucket = (bid: string) => {
    if (!unmaskedByBoard[bid]) {
      unmaskedByBoard[bid] = { activity: [], timeline: [] };
    }
    return unmaskedByBoard[bid];
  };

  for (const [tileId, state] of Object.entries(tileStates || {})) {
    if (!isTileStatusScored(state.status, scoreOnVerifiedOnly)) continue;
    const tile = mergedTiles[tileId];
    const boardId = getTileBoardId(tile ?? { id: tileId }, defaultBoardId);
    const board = boardById.get(boardId);
    const isMasked = Boolean(shouldMaskNonStarter && !isStarterBoard(board));
    const pts = tile?.points ?? state.pointsAwarded ?? 0;
    const compTs = resolveTileCompletionTime(state);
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
      if (adj.isRevoked || adj.delta === 0 || adj.createdAt <= 0) continue;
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

export function createProgressionSyncModule(
  store: ProgressionStore,
  options?: { now?: () => number }
) {
  const getNow = options?.now ?? Date.now;

  async function loadMergedTiles(
    eventId: string,
    boardDocs: StoredBoardEntry[],
    defaultBoardId: string | undefined
  ): Promise<Record<string, TileDefinitionLike>> {
    const mergedTiles: Record<string, TileDefinitionLike> = {};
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
    } else {
      const legacyTiles = await store.getLegacyBoardTiles(eventId);
      for (const [tileId, tile] of Object.entries(legacyTiles)) {
        mergedTiles[tileId] = {
          ...tile,
          id: tile.id || tileId,
          boardId: getTileBoardId(tile, defaultBoardId),
        };
      }
    }
    return mergedTiles;
  }

  function evaluateTeamProgressionEntry(params: {
    teamId: string;
    boards: BoardIndexEntryLike[];
    mergedTiles: Record<string, TileDefinitionLike>;
    teamSubs: Record<string, StoredSubmissionLike>;
    teamAdjustments: ScoreAdjustmentLike[];
    currentAccess: StoredTeamAccessDoc | null | undefined;
    scoreOnVerifiedOnly: boolean;
    boardUnlockOnVerifiedOnly: boolean;
    raceFinishConditions: ConditionExpressionLike;
    progressionTiers: ProgressionTierLike[];
    now: number;
  }): {
    entry: StandingsSummaryEntryLike;
    accessUpdate: StoredTeamAccessDoc | null;
    tileStates: Record<string, TileProgressStateLike>;
  } {
    const {
      teamId,
      boards,
      mergedTiles,
      teamSubs,
      teamAdjustments,
      currentAccess,
      scoreOnVerifiedOnly,
      boardUnlockOnVerifiedOnly,
      raceFinishConditions,
      progressionTiers,
      now,
    } = params;

    const { tileStates: baseTileStates } = buildBaseTileStatesFromSubmissions({
      latestByTile: teamSubs,
      tiles: mergedTiles,
      scoreOnVerifiedOnly,
      includeDisplayFields: true,
    });

    const manualUnlockedBoardIds = normalizeStringList(currentAccess?.manualUnlockedBoardIds);
    const manualLockedBoardIds = normalizeStringList(currentAccess?.manualLockedBoardIds);

    const evaluated = evaluateTeamStanding({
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
    const accessUpdate: StoredTeamAccessDoc | null =
      !currentAccess || !stringListsEqual(prevUnlockedNormalized, nextUnlockedNormalized)
        ? {
            teamId,
            unlockedBoardIds: evaluated.progression.unlockedBoardIds,
            manualUnlockedBoardIds,
            manualLockedBoardIds,
            updatedAt: now,
          }
        : null;

    // Spoiler-safe entry: intentionally omits `progressionReachedTileId`
    const entry = toSpoilerSafeStandingsEntry(evaluated, { rank: 1 });

    return {
      entry,
      accessUpdate,
      tileStates: evaluated.progression.tileStates as Record<string, TileProgressStateLike>,
    };
  }

  async function syncEventProgression(
    eventId: string,
    preloaded?: PreloadedEventContext
  ): Promise<ProgressionSyncResult> {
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

    const vis = resolveVisibilityConfig(config.visibilityConfig);
    const needAccessRank = needSummary && vis.standingsScope === 'top_3';
    const needRosterNames =
      needSummary &&
      vis.showActivityContributors &&
      (vis.showActivityFeed || (vis.showProgressChart && vis.showRivalScores));

    let teamIds: string[];
    let rosterNamesByTeam: Record<string, Record<string, string>> = {};
    if (needRosterNames && store.listTeamRosterNames) {
      rosterNamesByTeam = await store.listTeamRosterNames(eventId);
      teamIds = Object.keys(rosterNamesByTeam);
    } else {
      teamIds = await store.listTeamIds(eventId);
    }
    if (status === 'draft' && teamIds.length === 0) {
      return { skipped: true, reason: 'not_required' };
    }

    const [boardDocs, activeSubmissions, activeAdjustments, existingAccess, existingBoardActivity] =
      await Promise.all([
        store.listBoards(eventId),
        store.listActiveSubmissions(eventId),
        store.listActiveAdjustments(eventId),
        needAccess || needAccessRank
          ? store.listTeamAccess(eventId)
          : Promise.resolve({} as Record<string, StoredTeamAccessDoc>),
        needSummary && store.listBoardActivity
          ? store.listBoardActivity(eventId)
          : Promise.resolve({} as Record<string, BoardActivityDocLike>),
      ]);

    const boards = resolveEventBoards(config.boards, config.boardTitle || 'Main Board');
    const defaultBoardId = boards[0]?.id;
    const scoringMode: ScoringModeLike = config.scoringMode ?? 'total_points';
    const useTilePoints = resolveUseTilePoints(config);
    const effectiveRanking = resolveEffectiveRankingConfig(config);
    const scoreOnVerifiedOnly = config.scoreOnVerifiedOnly ?? true;
    const boardUnlockOnVerifiedOnly = config.boardUnlockOnVerifiedOnly ?? true;
    const raceFinishConditions = config.raceFinishConditions ?? [];
    const mergedTiles = await loadMergedTiles(eventId, boardDocs, defaultBoardId);

    const latestByTeam = new Map<string, Record<string, StoredSubmissionLike>>();
    for (const sub of activeSubmissions) {
      if (sub.isArchived) continue;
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

    const adjustmentsByTeam = new Map<string, ScoreAdjustmentLike[]>();
    for (const adj of activeAdjustments) {
      if (adj.isRevoked) continue;
      const list = adjustmentsByTeam.get(adj.teamId);
      if (list) {
        list.push(adj);
      } else {
        adjustmentsByTeam.set(adj.teamId, [adj]);
      }
    }

    const now = getNow();
    const teamAccessUpdates: StoredTeamAccessDoc[] = [];
    const pendingAccessByTeam = new Map<string, StoredTeamAccessDoc>();
    const entries: StandingsSummaryEntryLike[] = [];
    const teamStatesByTeam = new Map<string, Record<string, TileProgressStateLike>>();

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

    let standingsSummary: StandingsSummaryDocLike | null = null;
    let standingsCount = 0;
    const boardActivityUpdates: BoardActivityDocLike[] = [];
    const deleteBoardActivityIds: string[] = [];

    if (needSummary) {
      const rankedEntries = rankStandingsWithConfig(
        entries,
        effectiveRanking,
        useTilePoints
      );

      if (needAccessRank) {
        const rankedByTeamId = new Map(rankedEntries.map((r) => [r.teamId, r]));
        const fallbackBoardId = defaultBoardId ?? DEFAULT_BOARD_ID;
        for (const teamId of teamIds) {
          const existing = existingAccess[teamId];
          const pending = pendingAccessByTeam.get(teamId);
          const ranked = rankedByTeamId.get(teamId);
          const nextRank = ranked?.rank ?? null;
          const nextMetric = ranked?.rankedByMetric ?? null;
          const nextLabel = ranked?.rankedByLabel ?? null;
          const rankChanged =
            !existing ||
            (existing.currentRank ?? null) !== nextRank ||
            (existing.rankedByMetric ?? null) !== nextMetric ||
            (existing.rankedByLabel ?? null) !== nextLabel;

          if (pending || rankChanged) {
            teamAccessUpdates.push({
              teamId,
              unlockedBoardIds:
                pending?.unlockedBoardIds ?? existing?.unlockedBoardIds ?? [fallbackBoardId],
              manualUnlockedBoardIds:
                pending?.manualUnlockedBoardIds ??
                normalizeStringList(existing?.manualUnlockedBoardIds),
              manualLockedBoardIds:
                pending?.manualLockedBoardIds ??
                normalizeStringList(existing?.manualLockedBoardIds),
              currentRank: nextRank,
              rankedByMetric: nextMetric,
              rankedByLabel: nextLabel,
              updatedAt: now,
            });
          }
        }
      } else {
        for (const accessUpdate of pendingAccessByTeam.values()) {
          teamAccessUpdates.push(accessUpdate);
        }
      }

      const summaryEntries =
        config.boardVisibility === 'private'
          ? redactStandingsSummaryForVisibility(rankedEntries, config.visibilityConfig)
          : rankedEntries;

      const allowedTeamIds = new Set(summaryEntries.map((e) => e.teamId));
      const allActivity: StandingsActivityItemLike[] = [];
      const allTimeline: StandingsTimelineEventLike[] = [];
      const needBoardActivity = needsBoardActivityDocs(config, boards, vis);
      const nonStarterBoards = boards.filter((b) => !isStarterBoard(b));
      const nonStarterBoardIds = new Set(nonStarterBoards.map((b) => b.id));
      const unmaskedActivityByBoard = new Map<string, StandingsActivityItemLike[]>();
      const unmaskedTimelineByBoard = new Map<string, StandingsTimelineEventLike[]>();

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
            if (!nonStarterBoardIds.has(bid)) continue;
            if (bucket.activity.length > 0) {
              const list = unmaskedActivityByBoard.get(bid);
              if (list) list.push(...bucket.activity);
              else unmaskedActivityByBoard.set(bid, [...bucket.activity]);
            }
            if (bucket.timeline.length > 0) {
              const list = unmaskedTimelineByBoard.get(bid);
              if (list) list.push(...bucket.timeline);
              else unmaskedTimelineByBoard.set(bid, [...bucket.timeline]);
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
          const bTime =
            vis.showProgressChart && vis.showRivalScores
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
      } else {
        for (const existingId of Object.keys(existingBoardActivity)) {
          deleteBoardActivityIds.push(existingId);
        }
      }

      const recentActivity = vis.showActivityFeed
        ? allActivity
            .sort((a, b) => b.timestamp - a.timestamp)
            .slice(0, MAX_SUMMARY_ACTIVITY_ITEMS)
        : [];
      const timelineEvents =
        vis.showProgressChart && vis.showRivalScores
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
    } else {
      for (const accessUpdate of pendingAccessByTeam.values()) {
        teamAccessUpdates.push(accessUpdate);
      }
    }

    if (
      teamAccessUpdates.length > 0 ||
      standingsSummary !== null ||
      boardActivityUpdates.length > 0 ||
      deleteBoardActivityIds.length > 0
    ) {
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

  async function syncTeamProgression(
    eventId: string,
    teamId: string,
    options?: { submissionHint?: SubmissionSyncHint }
  ): Promise<ProgressionSyncResult> {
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
    if (
      options?.submissionHint &&
      scoreOnVerifiedOnly &&
      boardUnlockOnVerifiedOnly
    ) {
      const beforeNorm = options.submissionHint.beforeStatus
        ? normalizeTileStatusSimple(options.submissionHint.beforeStatus)
        : null;
      const afterNorm = options.submissionHint.afterStatus
        ? normalizeTileStatusSimple(options.submissionHint.afterStatus)
        : null;
      if (beforeNorm !== 'verified' && afterNorm !== 'verified') {
        return { skipped: true, reason: 'not_required' };
      }
    }

    const boards = resolveEventBoards(config.boards, config.boardTitle || 'Main Board');
    const vis = resolveVisibilityConfig(config.visibilityConfig);
    const needBoardActivity = needSummary && needsBoardActivityDocs(config, boards, vis);
    const nonStarterBoards = boards.filter((b) => !isStarterBoard(b));

    // Redacted or top-3-scoped summaries strip data needed for incremental re-ranking,
    // so fall back to a clean full recompute reusing the already-loaded status & config.
    let existingSummary: StandingsSummaryDocLike | null = null;
    let existingBoardActivity: Record<string, BoardActivityDocLike> = {};
    if (needSummary) {
      if (
        config.boardVisibility === 'private' &&
        (!vis.showRivalStage || !vis.showRivalScores || vis.standingsScope === 'top_3')
      ) {
        return syncEventProgression(eventId, { status, config });
      }
      const [loadedSummary, loadedBoardActivity] = await Promise.all([
        store.getStandingsSummary(eventId),
        needBoardActivity && store.listBoardActivity
          ? store.listBoardActivity(eventId)
          : Promise.resolve({} as Record<string, BoardActivityDocLike>),
      ]);
      existingSummary = loadedSummary;
      existingBoardActivity = loadedBoardActivity;
      if (!existingSummary || !existingSummary.entries.some((e) => e.teamId === teamId)) {
        return syncEventProgression(eventId, { status, config });
      }
      if (
        needBoardActivity &&
        store.listBoardActivity &&
        nonStarterBoards.some((b) => !existingBoardActivity[b.id])
      ) {
        return syncEventProgression(eventId, { status, config });
      }
    }

    const needRosterNames =
      needSummary &&
      vis.showActivityContributors &&
      (vis.showActivityFeed || (vis.showProgressChart && vis.showRivalScores));

    const [boardDocs, teamSubmissions, teamAdjustments, currentAccess, rosterNamesByTeam] =
      await Promise.all([
        store.listBoards(eventId),
        store.listTeamActiveSubmissions(eventId, teamId),
        store.listTeamActiveAdjustments(eventId, teamId),
        needAccess ? store.getTeamAccess(eventId, teamId) : Promise.resolve(null),
        needRosterNames && store.listTeamRosterNames
          ? store.listTeamRosterNames(eventId)
          : Promise.resolve({} as Record<string, Record<string, string>>),
      ]);

    const defaultBoardId = boards[0]?.id;
    const scoringMode: ScoringModeLike = config.scoringMode ?? 'total_points';
    const useTilePoints = resolveUseTilePoints(config);
    const effectiveRanking = resolveEffectiveRankingConfig(config);
    const raceFinishConditions = config.raceFinishConditions ?? [];
    const mergedTiles = await loadMergedTiles(eventId, boardDocs, defaultBoardId);
    const latestTeamSubs = selectLatestSubmissionsByTile(teamSubmissions);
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
    let standingsSummary: StandingsSummaryDocLike | null = null;
    let standingsCount = 0;
    const boardActivityUpdates: BoardActivityDocLike[] = [];

    if (needSummary && existingSummary) {
      const mergedEntries = existingSummary.entries.map((existing) =>
        existing.teamId === teamId ? entry : existing
      );
      const rankedEntries = rankStandingsWithConfig(
        mergedEntries,
        effectiveRanking,
        useTilePoints
      );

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
      const timelineEvents =
        vis.showProgressChart && vis.showRivalScores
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
          const nextTimeline =
            vis.showProgressChart && vis.showRivalScores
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

    if (
      teamAccessUpdates.length > 0 ||
      standingsSummary !== null ||
      boardActivityUpdates.length > 0
    ) {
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

// ============================================================================
// In-Memory Progression Store Adapter (Testing)
// ============================================================================

export interface InMemoryProgressionInitial {
  eventStatus?: Record<string, string | null>;
  configs?: Record<string, StoredProgressionConfig | null>;
  boards?: Record<string, StoredBoardEntry[]>;
  legacyTiles?: Record<string, Record<string, TileDefinitionLike>>;
  teamIds?: Record<string, string[]>;
  submissions?: Record<string, StoredSubmissionLike[]>;
  adjustments?: Record<string, ScoreAdjustmentLike[]>;
  teamAccess?: Record<string, Record<string, StoredTeamAccessDoc>>;
  boardActivity?: Record<string, Record<string, BoardActivityDocLike>>;
}

export interface InMemoryProgressionStore extends ProgressionStore {
  standingsByEvent: Map<string, StandingsSummaryDocLike>;
  boardActivityByEvent: Map<string, Record<string, BoardActivityDocLike>>;
  teamAccessByEvent: Map<string, Record<string, StoredTeamAccessDoc>>;
  commitCount: number;
  teamAccessWrites: number;
  standingsWrites: number;
  boardActivityWrites: number;
  configReads: number;
  fullSubmissionListReads: number;
  teamSubmissionListReads: number;
}

export function createInMemoryProgressionStore(
  initial: InMemoryProgressionInitial = {}
): InMemoryProgressionStore {
  const standingsByEvent = new Map<string, StandingsSummaryDocLike>();
  const boardActivityByEvent = new Map<string, Record<string, BoardActivityDocLike>>();
  for (const [eventId, map] of Object.entries(initial.boardActivity || {})) {
    boardActivityByEvent.set(eventId, structuredClone(map));
  }
  const teamAccessByEvent = new Map<string, Record<string, StoredTeamAccessDoc>>();
  for (const [eventId, accessMap] of Object.entries(initial.teamAccess || {})) {
    teamAccessByEvent.set(eventId, structuredClone(accessMap));
  }

  const store: InMemoryProgressionStore = {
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
      return structuredClone(
        (initial.submissions?.[eventId] || []).filter((s) => !s.isArchived)
      );
    },

    async listTeamActiveSubmissions(eventId, teamId) {
      store.teamSubmissionListReads += 1;
      return structuredClone(
        (initial.submissions?.[eventId] || []).filter(
          (s) => s.teamId === teamId && !s.isArchived
        )
      );
    },

    async listActiveAdjustments(eventId) {
      return structuredClone(
        (initial.adjustments?.[eventId] || []).filter((a) => !a.isRevoked)
      );
    },

    async listTeamActiveAdjustments(eventId, teamId) {
      return structuredClone(
        (initial.adjustments?.[eventId] || []).filter(
          (a) => a.teamId === teamId && !a.isRevoked
        )
      );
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
      if (
        (payload.boardActivityUpdates && payload.boardActivityUpdates.length > 0) ||
        (payload.deleteBoardActivityIds && payload.deleteBoardActivityIds.length > 0)
      ) {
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
