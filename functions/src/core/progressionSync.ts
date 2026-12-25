/**
 * Deep, Firebase-free Cloud Functions core for maintaining trusted `teamAccess/{teamId}`
 * documents and 1-read spoiler-free `standings/summary` snapshots.
 *
 * IMPORTANT: Do not import `firebase-admin` or `firebase-functions` here.
 */
import {
  compareStandingsSummaryEntries,
  getTileBoardId,
  normalizeTileStatusSimple,
  resolveEventBoards,
  resolveTeamProgression,
  type BoardIndexEntryLike,
  type ConditionExpressionLike,
  type ScoreAdjustmentLike,
  type ScoringModeLike,
  type StandingsSummaryDocLike,
  type StandingsSummaryEntryLike,
  type TileDefinitionLike,
  type TileProgressStateLike,
} from '../shared/progression';

export interface StoredProgressionConfig {
  boardTitle?: string;
  scoringMode?: ScoringModeLike;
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
  updatedAt: number;
}

export interface ProgressionCommitPayload {
  teamAccessUpdates: StoredTeamAccessDoc[];
  standingsSummary: StandingsSummaryDocLike;
}

export interface ProgressionStore {
  getEventStatus(eventId: string): Promise<string | null>;
  getEventConfig(eventId: string): Promise<StoredProgressionConfig | null>;
  listBoards(eventId: string): Promise<StoredBoardEntry[]>;
  getLegacyBoardTiles(eventId: string): Promise<Record<string, TileDefinitionLike>>;
  listTeamIds(eventId: string): Promise<string[]>;
  listActiveSubmissions(eventId: string): Promise<StoredSubmissionLike[]>;
  listActiveAdjustments(eventId: string): Promise<ScoreAdjustmentLike[]>;
  listTeamAccess(eventId: string): Promise<Record<string, StoredTeamAccessDoc>>;
  commitProgressionUpdates(
    eventId: string,
    payload: ProgressionCommitPayload
  ): Promise<void>;
}

export type ProgressionSyncResult =
  | { skipped: true; reason: 'archived' | 'missing_config' }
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
    'scoringMode',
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

function isTileScored(status: string, scoreOnVerifiedOnly: boolean): boolean {
  const canonical = normalizeTileStatusSimple(status);
  return scoreOnVerifiedOnly
    ? canonical === 'verified'
    : canonical === 'verified' || canonical === 'submitted';
}

function resolveCompletionTime(state: TileProgressStateLike): number {
  return state.completedAt ?? state.timestamp ?? state.verifiedAt ?? 0;
}

export function createProgressionSyncModule(
  store: ProgressionStore,
  options?: { now?: () => number }
) {
  const getNow = options?.now ?? Date.now;

  return {
    async syncEventProgression(eventId: string): Promise<ProgressionSyncResult> {
      const status = await store.getEventStatus(eventId);
      if (status === 'archived') {
        return { skipped: true, reason: 'archived' };
      }

      const [config, boardDocs, teamIds, activeSubmissions, activeAdjustments, existingAccess] =
        await Promise.all([
          store.getEventConfig(eventId),
          store.listBoards(eventId),
          store.listTeamIds(eventId),
          store.listActiveSubmissions(eventId),
          store.listActiveAdjustments(eventId),
          store.listTeamAccess(eventId),
        ]);

      if (!config) {
        return { skipped: true, reason: 'missing_config' };
      }

      const boards = resolveEventBoards(config.boards, config.boardTitle || 'Main Board');
      const defaultBoardId = boards[0]?.id;
      const scoringMode: ScoringModeLike = config.scoringMode ?? 'total_points';
      const scoreOnVerifiedOnly = config.scoreOnVerifiedOnly ?? true;
      const boardUnlockOnVerifiedOnly = config.boardUnlockOnVerifiedOnly ?? true;
      const raceFinishConditions = config.raceFinishConditions ?? [];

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
      const entries: StandingsSummaryEntryLike[] = [];

      for (const teamId of teamIds) {
        const teamSubs = latestByTeam.get(teamId) || {};
        const baseTileStates: Record<string, TileProgressStateLike> = {};

        for (const [tileId, sub] of Object.entries(teamSubs)) {
          const tile = mergedTiles[tileId];
          const points = tile?.points ?? 1;
          const scored = isTileScored(sub.status, scoreOnVerifiedOnly);
          const canonical = normalizeTileStatusSimple(sub.status);
          const completedAt =
            canonical === 'verified' || canonical === 'submitted'
              ? sub.completedAt ?? sub.submittedAt
              : null;
          const verifiedAt =
            canonical === 'verified'
              ? sub.reviewedAt ?? sub.completedAt ?? sub.submittedAt
              : null;

          baseTileStates[tileId] = {
            status: canonical,
            timestamp: sub.submittedAt,
            completedAt,
            verifiedAt,
            verifiedBy: null,
            playerIds: sub.contributingPlayerIds || [],
            players: sub.contributingPlayers || [],
            pointsAwarded: scored ? points : 0,
            evidence: [],
            evidenceUrl: null,
            submissionId: sub.id,
            adminFeedback: null,
          };
        }

        const currentAccess = existingAccess[teamId];
        const manualUnlockedBoardIds = normalizeStringList(currentAccess?.manualUnlockedBoardIds);
        const manualLockedBoardIds = normalizeStringList(currentAccess?.manualLockedBoardIds);

        const progression = resolveTeamProgression({
          boards,
          tiles: mergedTiles,
          baseTileStates,
          adjustments: adjustmentsByTeam.get(teamId) || [],
          scoreOnVerifiedOnly,
          boardUnlockOnVerifiedOnly,
          raceFinishConditions,
          accessOverride: {
            manualUnlockedBoardIds,
            manualLockedBoardIds,
          },
        });

        const nextUnlockedNormalized = normalizeStringList(progression.unlockedBoardIds);
        const prevUnlockedNormalized = normalizeStringList(currentAccess?.unlockedBoardIds);
        if (
          !currentAccess ||
          !stringListsEqual(prevUnlockedNormalized, nextUnlockedNormalized)
        ) {
          teamAccessUpdates.push({
            teamId,
            unlockedBoardIds: progression.unlockedBoardIds,
            manualUnlockedBoardIds,
            manualLockedBoardIds,
            updatedAt: now,
          });
        }

        let completedCount = 0;
        let lastCompletionTime = 0;
        for (const state of Object.values(progression.tileStates)) {
          if (!isTileScored(state.status, scoreOnVerifiedOnly)) continue;
          completedCount += 1;
          const ts = resolveCompletionTime(state);
          if (ts > lastCompletionTime) {
            lastCompletionTime = ts;
          }
        }

        const furthestBoardId = progression.furthestBoardId ?? boards[0]?.id ?? null;
        entries.push({
          teamId,
          rank: 1,
          score: progression.totalScore,
          completedCount,
          furthestBoardId,
          furthestBoardOrder: progression.furthestBoardOrder,
          furthestBoardScore: furthestBoardId
            ? progression.boardScores[furthestBoardId] ?? 0
            : 0,
          furthestBoardTileCount: furthestBoardId
            ? progression.boardTileCounts[furthestBoardId] ?? 0
            : 0,
          finishedAt: progression.finishedAt,
          lastCompletionTime,
          boardScores: progression.boardScores,
          boardTileCounts: progression.boardTileCounts,
          bonusTileScore: progression.bonusTileScore,
          adjustmentScore: progression.adjustmentScore,
        });
      }

      entries.sort((a, b) => compareStandingsSummaryEntries(a, b, scoringMode));
      const rankedEntries = entries.map((entry, idx) => ({
        ...entry,
        rank: idx + 1,
      }));

      const standingsSummary: StandingsSummaryDocLike = {
        eventId,
        scoringMode,
        entries: rankedEntries,
        updatedAt: now,
      };

      await store.commitProgressionUpdates(eventId, {
        teamAccessUpdates,
        standingsSummary,
      });

      return {
        skipped: false,
        teamAccessUpdatedCount: teamAccessUpdates.length,
        standingsCount: rankedEntries.length,
        scoringMode,
      };
    },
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
}

export interface InMemoryProgressionStore extends ProgressionStore {
  standingsByEvent: Map<string, StandingsSummaryDocLike>;
  teamAccessByEvent: Map<string, Record<string, StoredTeamAccessDoc>>;
  commitCount: number;
  teamAccessWrites: number;
}

export function createInMemoryProgressionStore(
  initial: InMemoryProgressionInitial = {}
): InMemoryProgressionStore {
  const standingsByEvent = new Map<string, StandingsSummaryDocLike>();
  const teamAccessByEvent = new Map<string, Record<string, StoredTeamAccessDoc>>();
  for (const [eventId, accessMap] of Object.entries(initial.teamAccess || {})) {
    teamAccessByEvent.set(eventId, structuredClone(accessMap));
  }

  const store: InMemoryProgressionStore = {
    standingsByEvent,
    teamAccessByEvent,
    commitCount: 0,
    teamAccessWrites: 0,

    async getEventStatus(eventId) {
      return initial.eventStatus?.[eventId] ?? 'active';
    },

    async getEventConfig(eventId) {
      const cfg = initial.configs?.[eventId] ?? null;
      return cfg ? structuredClone(cfg) : null;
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
      return structuredClone(
        (initial.submissions?.[eventId] || []).filter((s) => !s.isArchived)
      );
    },

    async listActiveAdjustments(eventId) {
      return structuredClone(
        (initial.adjustments?.[eventId] || []).filter((a) => !a.isRevoked)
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
      standingsByEvent.set(eventId, structuredClone(payload.standingsSummary));
    },
  };

  return store;
}
