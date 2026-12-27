import { z } from 'zod';
import {
  DEFAULT_BOARD_ID,
  EventConfigSchema,
  EventMemberSchema,
  PackedTilesDocSchema,
  ScoreAdjustmentSchema,
  TeamDefinitionSchema,
  SubmissionSchema,
  isValidDiscordSnowflake,
  type BoardDoc,
  type EventConfig,
  type EventMember,
  type EventStatus,
  type ScoreAdjustment,
  type Submission,
  type TeamAccessDoc,
  type TeamDefinition,
  type TeamProgress,
  type TeamRosterMember,
  type TileDefinition,
  type UserProfile,
} from '../types';
import {
  BoardEditorValidationError,
  backfillPrimaryBoardCanvasMeta,
  clampVirtualDimension,
  cloneBoardDocument,
  diagnoseBoardPrerequisites,
  getNormalizedPrereqGroups,
  sanitizeTilePrerequisites,
  type BoardCanvasMeta,
  type BoardDocument,
  type BoardImportWarning,
  type SaveBoardParams,
} from './boardEditor';
import { buildDefaultEventConfig } from './eventLifecycle';
import { buildPreJoinUserStub } from './roster';
import { buildTeamProgress } from './scoring';
import { applyConfigShapeBackfill } from './tileStyle';
import { createLogger } from '../utils/logger';

const log = createLogger('EventCheckpoint');

// ============================================================================
// Constants & Section Definitions
// ============================================================================

export const EVENT_CHECKPOINT_FORMAT = 'bingo-platform-export';
export const EVENT_CHECKPOINT_VERSION = '2.1';

export type CheckpointSectionKey =
  | 'config'
  | 'boards'
  | 'teams'
  | 'members'
  | 'progress';

export const CHECKPOINT_SECTIONS: readonly CheckpointSectionKey[] = [
  'config',
  'boards',
  'teams',
  'members',
  'progress',
];

export type CheckpointImportMode = 'merge' | 'replace';

export const BOARD_ONLY_SECTIONS: ReadonlySet<CheckpointSectionKey> = new Set([
  'config',
  'boards',
]);

// ============================================================================
// Zod Schemas (strict validation, additive backward compatibility)
// ============================================================================

export const BoardCanvasMetaSchema = z.object({
  boardImageUrl: z.string().nullable().default(null),
  boardImageLowResUrl: z.string().optional().nullable().default(null),
  canvasBackgroundColor: z.string().optional().nullable().default(null),
  virtualWidth: z.number().positive().default(3000),
  virtualHeight: z.number().positive().default(2000),
});

export const CheckpointLegacyUserSchema = z.object({
  uid: z.string().min(1),
  discordId: z.string().min(1),
  displayName: z.string().default(''),
  isLegacyAccount: z.literal(true).default(true),
});
export type CheckpointLegacyUser = z.infer<typeof CheckpointLegacyUserSchema>;

export const CheckpointTeamAccessOverrideSchema = z.object({
  teamId: z.string().min(1),
  manualUnlockedBoardIds: z.array(z.string()).default([]),
  manualLockedBoardIds: z.array(z.string()).default([]),
});
export type CheckpointTeamAccessOverride = z.infer<
  typeof CheckpointTeamAccessOverrideSchema
>;

// ============================================================================
// Public Types
// ============================================================================

export interface EventCheckpointPayload {
  format: typeof EVENT_CHECKPOINT_FORMAT;
  exportVersion: typeof EVENT_CHECKPOINT_VERSION;
  exportedAt: number;
  sourceEventId: string;
  sourceEventTitle: string;
  sections: CheckpointSectionKey[];
  config?: EventConfig;
  tiles?: Record<string, TileDefinition>;
  tileOrder?: string[];
  boardMetaById?: Record<string, BoardCanvasMeta>;
  teams?: TeamDefinition[];
  members?: EventMember[];
  legacyUsers?: CheckpointLegacyUser[];
  submissions?: Submission[];
  adjustments?: ScoreAdjustment[];
  teamAccessOverrides?: CheckpointTeamAccessOverride[];
}

export interface CheckpointCounts {
  boardCount: number;
  tileCount: number;
  teamCount: number;
  memberCount: number;
  legacyUserCount: number;
  submissionCount: number;
  adjustmentCount: number;
  activeAdjustmentCount: number;
  revokedAdjustmentCount: number;
  overrideCount: number;
}

export interface ParsedEventCheckpoint {
  formatVersion: '2.1' | '2.0';
  exportedAt: number | null;
  sourceEventId: string | null;
  sourceEventTitle: string | null;
  availableSections: CheckpointSectionKey[];
  counts: CheckpointCounts;
  config?: EventConfig;
  tiles?: Record<string, TileDefinition>;
  tileOrder?: string[];
  boardMetaById?: Record<string, BoardCanvasMeta>;
  teams?: TeamDefinition[];
  members?: EventMember[];
  legacyUsers?: CheckpointLegacyUser[];
  submissions?: Submission[];
  adjustments?: ScoreAdjustment[];
  teamAccessOverrides?: CheckpointTeamAccessOverride[];
}

export interface EventExportSnapshot {
  boardMetaById?: Record<string, BoardCanvasMeta>;
  teams?: TeamDefinition[];
  members?: EventMember[];
  legacyUsers?: CheckpointLegacyUser[];
  submissions?: Submission[];
  adjustments?: ScoreAdjustment[];
  teamAccessDocs?: TeamAccessDoc[];
}

export interface CheckpointImportActor {
  uid: string;
  discordId: string;
  displayName: string;
  isSiteAdmin: boolean;
}

export interface CheckpointTargetState {
  teams: TeamDefinition[];
  members: EventMember[];
  submissions: Submission[];
  adjustments: ScoreAdjustment[];
  teamAccessDocs: TeamAccessDoc[];
  existingUserUids: Set<string>;
}

export interface CheckpointAdjustmentRevokePatch {
  id: string;
  revokedAt: number;
  revokedByUid: string;
  revokedByName: string;
  revokeReason: string;
}

export interface SectionDiff {
  add: number;
  update: number;
  remove: number;
  revoke: number;
  skip: number;
}

export type CheckpointWarningCode =
  | 'board_prerequisite'
  | 'cleared_team_assignment'
  | 'orphaned_member_cleared'
  | 'self_lockout_protected'
  | 'missing_submission_team'
  | 'missing_submission_tile'
  | 'missing_adjustment_team'
  | 'missing_override_team'
  | 'legacy_user_stub_skipped'
  | 'adjustment_immutable_conflict'
  | 'adjustment_already_revoked'
  | 'active_event_progress_restore';

export interface CheckpointWarning {
  code: CheckpointWarningCode;
  message: string;
}

export interface CheckpointImportPlan {
  eventId: string;
  mode: CheckpointImportMode;
  sections: CheckpointSectionKey[];
  nextBoardDocument: BoardDocument | null;
  hasConfigChange: boolean;
  hasBoardsChange: boolean;
  boardWarnings: BoardImportWarning[];
  usersToCreate: UserProfile[];
  teamsToUpsert: TeamDefinition[];
  teamIdsToDelete: string[];
  membersToUpsert: EventMember[];
  memberUidsToDelete: string[];
  submissionsToUpsert: Submission[];
  submissionIdsToDelete: string[];
  adjustmentsToCreate: ScoreAdjustment[];
  adjustmentsToRevoke: CheckpointAdjustmentRevokePatch[];
  adjustmentIdsToDelete: string[];
  teamAccessToUpsert: TeamAccessDoc[];
  deletedTeamProgressAndAccessIds: string[];
  shouldRecalculateProgress: boolean;
  diff: Record<CheckpointSectionKey, SectionDiff> & {
    totalDestructiveCount: number;
  };
  warnings: CheckpointWarning[];
}

export interface CheckpointPersistenceAdapter {
  saveBoard(params: SaveBoardParams): Promise<void>;
  readEventSnapshot(
    eventId: string,
    sections: CheckpointSectionKey[]
  ): Promise<EventExportSnapshot>;
  readTargetState(
    eventId: string,
    params: {
      sections: CheckpointSectionKey[];
      candidateUserUids: string[];
    }
  ): Promise<CheckpointTargetState>;
  applyCheckpointPlan(
    eventId: string,
    plan: CheckpointImportPlan
  ): Promise<void>;
  recalculateEventProgress(eventId: string): Promise<void>;
}

export type CheckpointImportErrorCode =
  | 'empty'
  | 'read_only'
  | 'offline'
  | 'validation'
  | 'persistence';

export type ExecuteCheckpointImportResult =
  | {
      ok: true;
      plan: CheckpointImportPlan;
      boardSaved: boolean;
      recalculated: boolean;
      document: BoardDocument | null;
      hasTiles: boolean;
      boardWarnings: BoardImportWarning[];
      warnings: CheckpointWarning[];
    }
  | {
      ok: false;
      code: CheckpointImportErrorCode;
      title: string;
      error: string;
      boardSaved?: boolean;
      document?: BoardDocument;
      hasTiles?: boolean;
      boardWarnings?: BoardImportWarning[];
    };

// ============================================================================
// Private Helpers
// ============================================================================

const DISCORD_UID_REGEX = /^discord_(\d{17,20})$/;

function isPlainObject(val: unknown): val is Record<string, unknown> {
  return Boolean(val) && typeof val === 'object' && !Array.isArray(val);
}

function formatZodIssues(
  issues: Array<{ path: Array<string | number>; message: string }>
): string {
  return issues
    .slice(0, 5)
    .map((issue) =>
      issue.path.length > 0 ? `${issue.path.join('.')}: ${issue.message}` : issue.message
    )
    .join('; ');
}

function isLegacyUid(uid: string | null | undefined): uid is string {
  return Boolean(uid && uid.startsWith('legacy_'));
}

function orderSections(sections: Iterable<CheckpointSectionKey>): CheckpointSectionKey[] {
  const set = new Set(sections);
  return CHECKPOINT_SECTIONS.filter((key) => set.has(key));
}

function reconcileTileOrder(
  tiles: Record<string, TileDefinition>,
  rawOrder: string[]
): string[] {
  const seen = new Set<string>();
  const order: string[] = [];
  for (const id of rawOrder) {
    if (tiles[id] && !seen.has(id)) {
      seen.add(id);
      order.push(id);
    }
  }
  for (const id of Object.keys(tiles)) {
    if (!seen.has(id)) {
      seen.add(id);
      order.push(id);
    }
  }
  return order;
}

function sanitizeAndDiagnoseTiles(
  tiles: Record<string, TileDefinition>
): { sanitizedTiles: Record<string, TileDefinition>; warnings: BoardImportWarning[] } {
  const warnings: BoardImportWarning[] = [];
  const sanitizedTiles: Record<string, TileDefinition> = {};
  for (const [id, tile] of Object.entries(tiles)) {
    const clean = sanitizeTilePrerequisites(id, getNormalizedPrereqGroups(tile));
    if (clean.strippedSelfRefs > 0) {
      warnings.push({
        code: 'self_reference_stripped',
        tileId: id,
        message: `Removed ${clean.strippedSelfRefs} self-referencing prerequisite(s) from tile "${id}".`,
      });
    }
    if (clean.strippedEmptyGroups > 0) {
      warnings.push({
        code: 'empty_group_stripped',
        tileId: id,
        message: `Removed ${clean.strippedEmptyGroups} empty prerequisite group(s) from tile "${id}".`,
      });
    }
    sanitizedTiles[id] = {
      ...tile,
      id,
      docId: tile.docId || id,
      prerequisites: clean.prerequisites,
    };
  }
  warnings.push(...diagnoseBoardPrerequisites(sanitizedTiles));
  return { sanitizedTiles, warnings };
}

function emptyDiff(): SectionDiff {
  return { add: 0, update: 0, remove: 0, revoke: 0, skip: 0 };
}

function normalizeAdjustmentCore(adj: ScoreAdjustment): string {
  return JSON.stringify({
    teamId: adj.teamId,
    scope: adj.scope,
    boardId: adj.boardId ?? null,
    delta: adj.delta,
    reason: adj.reason,
    actorUid: adj.actorUid,
    actorName: adj.actorName,
    createdAt: adj.createdAt,
  });
}

function isScoringOrUnlockConfigChanged(prev: EventConfig, next: EventConfig): boolean {
  return (
    prev.scoreOnVerifiedOnly !== next.scoreOnVerifiedOnly ||
    prev.scoringMode !== next.scoringMode ||
    prev.useTilePoints !== next.useTilePoints ||
    prev.boardUnlockOnVerifiedOnly !== next.boardUnlockOnVerifiedOnly ||
    JSON.stringify(prev.boards ?? null) !== JSON.stringify(next.boards ?? null) ||
    JSON.stringify(prev.raceFinishConditions ?? null) !==
      JSON.stringify(next.raceFinishConditions ?? null) ||
    JSON.stringify(prev.rankingConfig ?? null) !== JSON.stringify(next.rankingConfig ?? null)
  );
}

function buildRosterForTeam(
  teamId: string,
  membersMap: Map<string, EventMember>,
  existingVotedMvpIds: string[]
): {
  roster: TeamRosterMember[];
  members: string[];
  captainId: string | null;
  captainName: string | null;
  votedMvpIds: string[];
} {
  const teamMembers = Array.from(membersMap.values())
    .filter((m) => m.teamId === teamId)
    .sort((a, b) => {
      if (a.isCaptain !== b.isCaptain) return a.isCaptain ? -1 : 1;
      const nameA = a.displayName || a.adminName || a.discordId || a.uid;
      const nameB = b.displayName || b.adminName || b.discordId || b.uid;
      return nameA.localeCompare(nameB, undefined, { sensitivity: 'base' });
    });

  const roster: TeamRosterMember[] = teamMembers.map((m) => {
    const isLegacy = m.uid.startsWith('legacy_');
    const displayName = m.displayName || m.adminName || m.discordId || m.uid;
    return {
      uid: m.uid,
      discordId: m.discordId,
      displayName,
      avatarUrl: m.avatarUrl ?? null,
      isCaptain: Boolean(m.isCaptain),
      isLegacyAccount: isLegacy,
      hasLoggedIn: !isLegacy,
    };
  });

  const memberNames = roster
    .map((r) => r.displayName.trim())
    .filter(Boolean);

  const firstCaptain = roster.find((r) => r.isCaptain) ?? null;
  const rosterUidSet = new Set(roster.map((r) => r.uid));
  const votedMvpIds = existingVotedMvpIds.filter((uid) => rosterUidSet.has(uid));

  return {
    roster,
    members: memberNames,
    captainId: firstCaptain?.uid ?? null,
    captainName: firstCaptain?.displayName ?? null,
    votedMvpIds,
  };
}

function resolveCandidateBoardCount(
  config: EventConfig | undefined,
  boardMetaById: Record<string, BoardCanvasMeta> | undefined,
  tiles: Record<string, TileDefinition> | undefined
): number {
  const ids = new Set<string>();
  if (config?.boards && config.boards.length > 0) {
    for (const b of config.boards) ids.add(b.id);
  }
  if (boardMetaById) {
    for (const id of Object.keys(boardMetaById)) ids.add(id);
  }
  if (tiles) {
    for (const t of Object.values(tiles)) {
      if (t.boardId) ids.add(t.boardId);
    }
  }
  if (ids.size > 0) return ids.size;
  return tiles && Object.keys(tiles).length > 0 ? 1 : 0;
}

function collectLegacyUsersForExport(params: {
  members?: EventMember[];
  submissions?: Submission[];
  snapshotLegacyUsers?: CheckpointLegacyUser[];
}): CheckpointLegacyUser[] {
  const byUid = new Map<string, CheckpointLegacyUser>();

  const registerFallback = (uid: string, fallbackName: string) => {
    if (!isLegacyUid(uid) || byUid.has(uid)) return;
    byUid.set(uid, {
      uid,
      discordId: uid,
      displayName: fallbackName.trim() || uid.replace(/^legacy_/, ''),
      isLegacyAccount: true,
    });
  };

  for (const u of params.snapshotLegacyUsers ?? []) {
    if (isLegacyUid(u.uid)) {
      byUid.set(u.uid, {
        uid: u.uid,
        discordId: u.discordId || u.uid,
        displayName: u.displayName || u.uid.replace(/^legacy_/, ''),
        isLegacyAccount: true,
      });
    }
  }

  for (const m of params.members ?? []) {
    registerFallback(m.uid, m.displayName || m.adminName || '');
  }

  for (const s of params.submissions ?? []) {
    if (isLegacyUid(s.submittedBy.uid)) {
      registerFallback(s.submittedBy.uid, s.submittedBy.displayName || '');
    } else if (isLegacyUid(s.submittedBy.discordId)) {
      registerFallback(s.submittedBy.discordId, s.submittedBy.displayName || '');
    }
    const ids = s.contributingPlayerIds || [];
    const names = s.contributingPlayers || [];
    for (let i = 0; i < ids.length; i++) {
      if (isLegacyUid(ids[i])) {
        registerFallback(ids[i], names[i] || '');
      }
    }
  }

  return Array.from(byUid.values()).sort((a, b) => a.uid.localeCompare(b.uid));
}

function buildConfigForImport(
  targetEventId: string,
  currentConfig: EventConfig,
  importedConfig: EventConfig
): EventConfig {
  // Always rebuild from fresh defaults so restoring an older checkpoint does NOT
  // retain stale fields added after that checkpoint was created.
  const defaults = buildDefaultEventConfig({
    id: targetEventId,
    createdAt: currentConfig.createdAt || importedConfig.createdAt,
  });

  const mergedCandidate = {
    ...defaults,
    ...importedConfig,
    id: targetEventId,
    createdAt: currentConfig.createdAt || importedConfig.createdAt || defaults.createdAt,
    updatedAt: Date.now(),
  };

  const check = EventConfigSchema.safeParse(mergedCandidate);
  if (!check.success) {
    throw new BoardEditorValidationError(
      `Invalid event config: ${formatZodIssues(check.error.issues)}`
    );
  }

  return {
    ...check.data,
    id: targetEventId,
    virtualWidth: clampVirtualDimension(check.data.virtualWidth, 3000),
    virtualHeight: clampVirtualDimension(check.data.virtualHeight, 2000),
  };
}

function sectionRequiresFirestore(section: CheckpointSectionKey): boolean {
  return section === 'teams' || section === 'members' || section === 'progress';
}

export function sectionsRequireOnline(sections: CheckpointSectionKey[]): boolean {
  return sections.some(sectionRequiresFirestore);
}

export interface CheckpointReadRequirements {
  needTeams: boolean;
  needMembers: boolean;
  needProgress: boolean;
  needCandidateUids: boolean;
}

export function resolveCheckpointReadRequirements(
  sections: CheckpointSectionKey[]
): CheckpointReadRequirements {
  const set = new Set(sections);
  const needTeams = set.has('teams') || set.has('members') || set.has('progress');
  const needMembers = set.has('teams') || set.has('members');
  const needProgress = set.has('progress');
  return {
    needTeams,
    needMembers,
    needProgress,
    needCandidateUids: sectionsRequireOnline(sections),
  };
}

export interface CompletedImportSummary {
  completedAt: number;
  sourceLabel: string;
  eventId: string;
  mode: CheckpointImportMode;
  boardSaved: boolean;
  recalculated: boolean;
  items: string[];
  warningCount: number;
}

export function formatCheckpointExportSummary(payload: EventCheckpointPayload): string {
  const parts: string[] = [];
  if (payload.config) parts.push('config');
  if (payload.tiles) parts.push(`${Object.keys(payload.tiles).length} tiles`);
  if (payload.teams) parts.push(`${payload.teams.length} teams`);
  if (payload.members) parts.push(`${payload.members.length} members`);
  if (payload.submissions) parts.push(`${payload.submissions.length} submissions`);
  if (payload.adjustments && payload.adjustments.length > 0) {
    parts.push(`${payload.adjustments.length} adjustments`);
  }
  return parts.join(', ');
}

export function buildCheckpointImportSummary(params: {
  plan: CheckpointImportPlan;
  eventId: string;
  sourceLabel: string;
  mode: CheckpointImportMode;
  boardSaved: boolean;
  recalculated: boolean;
  warningCount: number;
  completedAt?: number;
}): CompletedImportSummary {
  const { plan, eventId, sourceLabel, mode, boardSaved, recalculated, warningCount } = params;
  const completedAt = params.completedAt ?? Date.now();

  if (!boardSaved && plan.nextBoardDocument) {
    const offlineItems: string[] = [];
    if (plan.hasConfigChange) {
      offlineItems.push(`Config "${plan.nextBoardDocument.config.pageTitle ?? eventId}"`);
    }
    if (plan.hasBoardsChange) {
      offlineItems.push(`${plan.nextBoardDocument.tileOrder.length} tile(s)`);
    }
    return {
      completedAt,
      sourceLabel,
      eventId,
      mode,
      boardSaved: false,
      recalculated: false,
      items: offlineItems,
      warningCount,
    };
  }

  const items: string[] = [];
  if (plan.hasConfigChange) {
    items.push(`config "${plan.nextBoardDocument?.config.pageTitle ?? eventId}"`);
  }
  if (plan.hasBoardsChange) {
    items.push(`${plan.nextBoardDocument?.tileOrder.length ?? 0} tiles`);
  }
  if (plan.sections.includes('teams')) {
    items.push(
      `${plan.diff.teams.add + plan.diff.teams.update} team(s)` +
        (plan.diff.teams.remove > 0 ? `, -${plan.diff.teams.remove} removed` : '')
    );
  }
  if (plan.sections.includes('members')) {
    items.push(
      `${plan.diff.members.add + plan.diff.members.update} member(s)` +
        (plan.diff.members.remove > 0 ? `, -${plan.diff.members.remove} removed` : '')
    );
  }
  if (plan.sections.includes('progress')) {
    items.push(
      `${plan.submissionsToUpsert.length} submission(s)` +
        (plan.adjustmentsToCreate.length > 0
          ? `, ${plan.adjustmentsToCreate.length} new adjustment(s)`
          : '') +
        (plan.diff.progress.remove > 0
          ? `, -${plan.diff.progress.remove} removed`
          : '') +
        (plan.diff.progress.revoke > 0
          ? `, ${plan.diff.progress.revoke} revoked`
          : '')
    );
  }
  if (recalculated) {
    items.push('scores recalculated');
  }

  return {
    completedAt,
    sourceLabel,
    eventId,
    mode,
    boardSaved,
    recalculated,
    items,
    warningCount,
  };
}

export function collectCandidateUserUids(
  checkpoint: ParsedEventCheckpoint,
  sections: CheckpointSectionKey[]
): string[] {
  const uids = new Set<string>();
  const sectionSet = new Set(sections);

  if (sectionSet.has('members')) {
    for (const m of checkpoint.members ?? []) {
      uids.add(m.uid);
    }
  }
  if (sectionSet.has('members') || sectionSet.has('progress')) {
    for (const u of checkpoint.legacyUsers ?? []) {
      if (isLegacyUid(u.uid)) {
        uids.add(u.uid);
      }
    }
  }
  return Array.from(uids);
}

// ============================================================================
// Export Builders
// ============================================================================

export function buildCheckpointFilename(
  titleOrEventId: string,
  sections: CheckpointSectionKey[],
  now: number = Date.now()
): string {
  const ordered = orderSections(sections);
  const slug =
    titleOrEventId
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '') || 'event';

  let tag = 'custom';
  if (ordered.length === CHECKPOINT_SECTIONS.length) {
    tag = 'checkpoint';
  } else if (
    ordered.length === 2 &&
    ordered[0] === 'config' &&
    ordered[1] === 'boards'
  ) {
    tag = 'board_template';
  }

  const dateStr = new Date(now).toISOString().slice(0, 10);
  return `${slug}_${tag}_${dateStr}_v${EVENT_CHECKPOINT_VERSION}.json`;
}

export function buildEventCheckpoint(params: {
  eventId: string;
  document: BoardDocument;
  sections: CheckpointSectionKey[];
  snapshot?: EventExportSnapshot;
  now?: number;
}): EventCheckpointPayload {
  const { eventId, document, snapshot = {} } = params;
  const now = params.now ?? Date.now();
  const orderedSections = orderSections(params.sections);

  if (orderedSections.length === 0) {
    throw new BoardEditorValidationError('Select at least one section to export.');
  }

  const sectionSet = new Set(orderedSections);
  const payload: EventCheckpointPayload = {
    format: EVENT_CHECKPOINT_FORMAT,
    exportVersion: EVENT_CHECKPOINT_VERSION,
    exportedAt: now,
    sourceEventId: eventId,
    sourceEventTitle: document.config.pageTitle || eventId,
    sections: orderedSections,
  };

  if (sectionSet.has('config')) {
    const validatedConfig = EventConfigSchema.parse({
      ...document.config,
      id: eventId,
    });
    payload.config = validatedConfig;
  }

  if (sectionSet.has('boards')) {
    const packed = PackedTilesDocSchema.parse({
      eventId,
      tiles: document.tiles,
      tileOrder: reconcileTileOrder(document.tiles, document.tileOrder),
      version: 2,
      updatedAt: now,
    });
    payload.tiles = packed.tiles;
    payload.tileOrder = packed.tileOrder;

    // Merge snapshot board meta underneath local draft meta so unsaved edits win
    // and Boards 2..N artwork/dimensions are never lost.
    const mergedMeta: Record<string, BoardCanvasMeta> = {};
    for (const [bId, meta] of Object.entries(snapshot.boardMetaById ?? {})) {
      mergedMeta[bId] = BoardCanvasMetaSchema.parse(meta);
    }
    for (const [bId, meta] of Object.entries(document.boardMetaById ?? {})) {
      mergedMeta[bId] = BoardCanvasMetaSchema.parse(meta);
    }
    const primaryBoardId = document.config.boards?.[0]?.id || DEFAULT_BOARD_ID;
    const isSingleBoard = !document.config.boards || document.config.boards.length <= 1;
    const existingPrimary = mergedMeta[primaryBoardId];
    if (!existingPrimary) {
      mergedMeta[primaryBoardId] = BoardCanvasMetaSchema.parse({
        boardImageUrl: document.config.boardImageUrl ?? null,
        boardImageLowResUrl: document.config.boardImageLowResUrl ?? null,
        canvasBackgroundColor: null,
        virtualWidth: document.config.virtualWidth || 3000,
        virtualHeight: document.config.virtualHeight || 2000,
      });
    } else {
      mergedMeta[primaryBoardId] = BoardCanvasMetaSchema.parse(
        backfillPrimaryBoardCanvasMeta(document.config, existingPrimary, {
          syncDimensions: isSingleBoard,
        })
      );
    }
    payload.boardMetaById = mergedMeta;
  }

  if (sectionSet.has('teams')) {
    payload.teams = [...(snapshot.teams ?? [])]
      .map((t) => TeamDefinitionSchema.parse(t))
      .sort((a, b) => a.id.localeCompare(b.id));
  }

  if (sectionSet.has('members')) {
    payload.members = [...(snapshot.members ?? [])]
      .map((m) => EventMemberSchema.parse(m))
      .sort((a, b) => a.uid.localeCompare(b.uid));
  }

  if (sectionSet.has('progress')) {
    payload.submissions = [...(snapshot.submissions ?? [])]
      .map((s) => SubmissionSchema.parse(s))
      .sort((a, b) => a.id.localeCompare(b.id));

    payload.adjustments = [...(snapshot.adjustments ?? [])]
      .map((a) => ScoreAdjustmentSchema.parse(a))
      .sort((a, b) => a.id.localeCompare(b.id));

    payload.teamAccessOverrides = (snapshot.teamAccessDocs ?? [])
      .filter(
        (doc) =>
          (doc.manualUnlockedBoardIds && doc.manualUnlockedBoardIds.length > 0) ||
          (doc.manualLockedBoardIds && doc.manualLockedBoardIds.length > 0)
      )
      .map((doc) =>
        CheckpointTeamAccessOverrideSchema.parse({
          teamId: doc.teamId,
          manualUnlockedBoardIds: doc.manualUnlockedBoardIds ?? [],
          manualLockedBoardIds: doc.manualLockedBoardIds ?? [],
        })
      )
      .sort((a, b) => a.teamId.localeCompare(b.teamId));
  }

  if (sectionSet.has('members') || sectionSet.has('progress')) {
    const legacyUsers = collectLegacyUsersForExport({
      members: payload.members,
      submissions: payload.submissions,
      snapshotLegacyUsers: snapshot.legacyUsers,
    });
    if (legacyUsers.length > 0) {
      payload.legacyUsers = legacyUsers;
    }
  }

  log.info(
    `Built v${EVENT_CHECKPOINT_VERSION} checkpoint for [${eventId}] sections=[${orderedSections.join(',')}]`
  );
  return payload;
}

export function serializeEventCheckpoint(payload: EventCheckpointPayload): string {
  return JSON.stringify(payload, null, 2);
}

// ============================================================================
// Parser (supports v2.1 Checkpoints + older v2.0 { config, tiles, tileOrder })
// ============================================================================

export function parseEventCheckpoint(rawInput: string): ParsedEventCheckpoint {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    throw new BoardEditorValidationError(
      'No import data provided. Select a .json checkpoint file or paste its contents.'
    );
  }

  if (!trimmed.startsWith('{')) {
    throw new BoardEditorValidationError(
      'Only v2.1 Checkpoint JSON and v2.0 Board JSON objects are supported. Legacy 1.0 CSV/array imports have been removed.'
    );
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch (err) {
    throw new BoardEditorValidationError(
      `Invalid JSON syntax: ${err instanceof Error ? err.message : String(err)}`
    );
  }

  if (!isPlainObject(parsed)) {
    throw new BoardEditorValidationError(
      'Invalid JSON structure: expected a JSON object.'
    );
  }

  const isV21 =
    parsed.format === EVENT_CHECKPOINT_FORMAT || parsed.exportVersion === EVENT_CHECKPOINT_VERSION;

  const availableSections: CheckpointSectionKey[] = [];
  let config: EventConfig | undefined;
  let tiles: Record<string, TileDefinition> | undefined;
  let tileOrder: string[] | undefined;
  let boardMetaById: Record<string, BoardCanvasMeta> | undefined;
  let teams: TeamDefinition[] | undefined;
  let members: EventMember[] | undefined;
  let legacyUsers: CheckpointLegacyUser[] | undefined;
  let submissions: Submission[] | undefined;
  let adjustments: ScoreAdjustment[] | undefined;
  let teamAccessOverrides: CheckpointTeamAccessOverride[] | undefined;

  if (isPlainObject(parsed.config)) {
    const check = EventConfigSchema.safeParse(parsed.config);
    if (!check.success) {
      throw new BoardEditorValidationError(
        `Invalid config section: ${formatZodIssues(check.error.issues)}`
      );
    }
    config = check.data;
    availableSections.push('config');
  }

  if (isPlainObject(parsed.tiles)) {
    const tileKeys = Object.keys(parsed.tiles);
    const candidateOrder = Array.isArray(parsed.tileOrder)
      ? parsed.tileOrder.map(String)
      : tileKeys;
    const packedCheck = PackedTilesDocSchema.safeParse({
      eventId: typeof parsed.sourceEventId === 'string' ? parsed.sourceEventId : 'import',
      tiles: parsed.tiles,
      tileOrder: candidateOrder,
      version: typeof parsed.version === 'number' ? parsed.version : 2,
      updatedAt: Date.now(),
    });
    if (!packedCheck.success) {
      throw new BoardEditorValidationError(
        `Invalid boards/tiles section: ${formatZodIssues(packedCheck.error.issues)}`
      );
    }
    tiles = packedCheck.data.tiles;
    tileOrder = reconcileTileOrder(tiles, packedCheck.data.tileOrder);

    if (isPlainObject(parsed.boardMetaById)) {
      const metaOut: Record<string, BoardCanvasMeta> = {};
      for (const [boardId, rawMeta] of Object.entries(parsed.boardMetaById)) {
        const metaCheck = BoardCanvasMetaSchema.safeParse(rawMeta);
        if (!metaCheck.success) {
          throw new BoardEditorValidationError(
            `Invalid boardMetaById["${boardId}"]: ${formatZodIssues(metaCheck.error.issues)}`
          );
        }
        metaOut[boardId] = metaCheck.data;
      }
      if (Object.keys(metaOut).length > 0) {
        boardMetaById = metaOut;
      }
    }

    availableSections.push('boards');
  }

  if (Array.isArray(parsed.teams)) {
    teams = parsed.teams.map((entry, idx) => {
      const check = TeamDefinitionSchema.safeParse(entry);
      if (!check.success) {
        throw new BoardEditorValidationError(
          `Invalid teams[${idx}]: ${formatZodIssues(check.error.issues)}`
        );
      }
      return check.data;
    });
    availableSections.push('teams');
  }

  if (Array.isArray(parsed.members)) {
    members = parsed.members.map((entry, idx) => {
      const check = EventMemberSchema.safeParse(entry);
      if (!check.success) {
        throw new BoardEditorValidationError(
          `Invalid members[${idx}]: ${formatZodIssues(check.error.issues)}`
        );
      }
      return check.data;
    });
    availableSections.push('members');
  }

  if (Array.isArray(parsed.legacyUsers)) {
    legacyUsers = parsed.legacyUsers.map((entry, idx) => {
      const check = CheckpointLegacyUserSchema.safeParse(entry);
      if (!check.success) {
        throw new BoardEditorValidationError(
          `Invalid legacyUsers[${idx}]: ${formatZodIssues(check.error.issues)}`
        );
      }
      return check.data;
    });
  }

  const hasSubmissions = Array.isArray(parsed.submissions);
  const hasAdjustments = Array.isArray(parsed.adjustments);
  const hasOverrides = Array.isArray(parsed.teamAccessOverrides);

  if (hasSubmissions) {
    submissions = (parsed.submissions as unknown[]).map((entry, idx) => {
      const check = SubmissionSchema.safeParse(entry);
      if (!check.success) {
        throw new BoardEditorValidationError(
          `Invalid submissions[${idx}]: ${formatZodIssues(check.error.issues)}`
        );
      }
      return check.data;
    });
  }

  if (hasAdjustments) {
    adjustments = (parsed.adjustments as unknown[]).map((entry, idx) => {
      const check = ScoreAdjustmentSchema.safeParse(entry);
      if (!check.success) {
        throw new BoardEditorValidationError(
          `Invalid adjustments[${idx}]: ${formatZodIssues(check.error.issues)}`
        );
      }
      return check.data;
    });
  }

  if (hasOverrides) {
    teamAccessOverrides = (parsed.teamAccessOverrides as unknown[]).map((entry, idx) => {
      const check = CheckpointTeamAccessOverrideSchema.safeParse(entry);
      if (!check.success) {
        throw new BoardEditorValidationError(
          `Invalid teamAccessOverrides[${idx}]: ${formatZodIssues(check.error.issues)}`
        );
      }
      return check.data;
    });
  }

  if (hasSubmissions || hasAdjustments || hasOverrides) {
    availableSections.push('progress');
  }

  if (availableSections.length === 0) {
    throw new BoardEditorValidationError(
      'Unrecognized checkpoint JSON: expected config, tiles, teams, members, or progress sections.'
    );
  }

  const activeAdjustmentCount = (adjustments ?? []).filter((a) => !a.isRevoked).length;
  const revokedAdjustmentCount = (adjustments ?? []).filter((a) => a.isRevoked).length;

  return {
    formatVersion: isV21 ? '2.1' : '2.0',
    exportedAt: typeof parsed.exportedAt === 'number' ? parsed.exportedAt : null,
    sourceEventId:
      typeof parsed.sourceEventId === 'string' && parsed.sourceEventId.trim()
        ? parsed.sourceEventId.trim()
        : null,
    sourceEventTitle:
      typeof parsed.sourceEventTitle === 'string' && parsed.sourceEventTitle.trim()
        ? parsed.sourceEventTitle.trim()
        : null,
    availableSections: orderSections(availableSections),
    counts: {
      boardCount: resolveCandidateBoardCount(config, boardMetaById, tiles),
      tileCount: tileOrder ? tileOrder.length : tiles ? Object.keys(tiles).length : 0,
      teamCount: teams?.length ?? 0,
      memberCount: members?.length ?? 0,
      legacyUserCount: legacyUsers?.length ?? 0,
      submissionCount: submissions?.length ?? 0,
      adjustmentCount: adjustments?.length ?? 0,
      activeAdjustmentCount,
      revokedAdjustmentCount,
      overrideCount: teamAccessOverrides?.length ?? 0,
    },
    config,
    tiles,
    tileOrder,
    boardMetaById,
    teams,
    members,
    legacyUsers,
    submissions,
    adjustments,
    teamAccessOverrides,
  };
}

// ============================================================================
// Pure Dry-Run Import Planner
// ============================================================================

export function planCheckpointImport(params: {
  eventId: string;
  eventStatus: EventStatus;
  currentDocument: BoardDocument;
  existingTarget: CheckpointTargetState;
  checkpoint: ParsedEventCheckpoint;
  options: {
    sections: CheckpointSectionKey[];
    mode: CheckpointImportMode;
    includeStaffRoles: boolean;
    actor: CheckpointImportActor;
    now?: number;
  };
}): CheckpointImportPlan {
  const { eventId, eventStatus, currentDocument, existingTarget, checkpoint, options } = params;
  const now = options.now ?? Date.now();
  const mode = options.mode;
  const selected = orderSections(
    options.sections.filter((s) => checkpoint.availableSections.includes(s))
  );
  const selectedSet = new Set(selected);

  const warnings: CheckpointWarning[] = [];
  const diff: Record<CheckpointSectionKey, SectionDiff> & {
    totalDestructiveCount: number;
  } = {
    config: emptyDiff(),
    boards: emptyDiff(),
    teams: emptyDiff(),
    members: emptyDiff(),
    progress: emptyDiff(),
    totalDestructiveCount: 0,
  };

  // --------------------------------------------------------------------------
  // 1. Board Document (`config` / `boards`) — never touches event lifecycle status
  // --------------------------------------------------------------------------
  let nextBoardDocument: BoardDocument | null = null;
  let hasConfigChange = false;
  let hasBoardsChange = false;
  let boardWarnings: BoardImportWarning[] = [];
  let scoringConfigChanged = false;

  if (selectedSet.has('config') || selectedSet.has('boards')) {
    let nextConfig = { ...currentDocument.config, id: eventId };
    let nextTiles = { ...currentDocument.tiles };
    let nextOrder = [...currentDocument.tileOrder];
    let nextBoardMeta = currentDocument.boardMetaById
      ? { ...currentDocument.boardMetaById }
      : undefined;

    if (selectedSet.has('config') && checkpoint.config) {
      nextConfig = buildConfigForImport(eventId, currentDocument.config, checkpoint.config);
      hasConfigChange = true;
      scoringConfigChanged = isScoringOrUnlockConfigChanged(currentDocument.config, nextConfig);
      diff.config.update = 1;
    }

    if (selectedSet.has('boards') && checkpoint.tiles) {
      nextTiles = { ...checkpoint.tiles };
      nextOrder = reconcileTileOrder(nextTiles, checkpoint.tileOrder ?? Object.keys(nextTiles));
      if (checkpoint.boardMetaById) {
        nextBoardMeta = {};
        for (const [bId, meta] of Object.entries(checkpoint.boardMetaById)) {
          nextBoardMeta[bId] = {
            ...meta,
            virtualWidth: clampVirtualDimension(meta.virtualWidth, 3000),
            virtualHeight: clampVirtualDimension(meta.virtualHeight, 2000),
          };
        }
      }
      hasBoardsChange = true;
    }

    // Backfill primary board artwork from config when older single-board exports
    // stored null on boardMetaById[primaryBoardId] while config holds the real URL.
    const primaryBoardIdForMeta = nextConfig.boards?.[0]?.id || DEFAULT_BOARD_ID;
    const primaryMeta = nextBoardMeta?.[primaryBoardIdForMeta];
    if (nextBoardMeta && primaryMeta) {
      nextBoardMeta[primaryBoardIdForMeta] = backfillPrimaryBoardCanvasMeta(
        nextConfig,
        primaryMeta
      );
    }

    // Config-only shape backfill matches prior v2.0 behavior
    if (hasConfigChange && !hasBoardsChange && nextOrder.length > 0) {
      nextTiles = applyConfigShapeBackfill(nextTiles, nextConfig);
    }

    const sanitized = sanitizeAndDiagnoseTiles(nextTiles);
    nextTiles = sanitized.sanitizedTiles;
    boardWarnings = sanitized.warnings;

    if (hasBoardsChange) {
      const existingTileIds = new Set(Object.keys(currentDocument.tiles));
      const incomingTileIds = new Set(Object.keys(nextTiles));
      for (const id of incomingTileIds) {
        if (existingTileIds.has(id)) diff.boards.update++;
        else diff.boards.add++;
      }
      for (const id of existingTileIds) {
        if (!incomingTileIds.has(id)) diff.boards.remove++;
      }
    }

    if (boardWarnings.length > 0) {
      warnings.push({
        code: 'board_prerequisite',
        message: `${boardWarnings.length} board prerequisite warning(s) detected.`,
      });
    }

    nextBoardDocument = {
      config: nextConfig,
      tiles: nextTiles,
      tileOrder: nextOrder,
      ...(nextBoardMeta ? { boardMetaById: nextBoardMeta } : {}),
    };
  }

  const finalBoardDoc = nextBoardDocument ?? currentDocument;
  const finalTileIds = new Set(Object.keys(finalBoardDoc.tiles));
  const primaryBoardId = finalBoardDoc.config.boards?.[0]?.id || DEFAULT_BOARD_ID;

  // --------------------------------------------------------------------------
  // 2. Teams & Members (in-memory reconciliation + roster rebuild)
  // --------------------------------------------------------------------------
  const existingTeamsById = new Map(existingTarget.teams.map((t) => [t.id, t]));
  const existingMembersByUid = new Map(existingTarget.members.map((m) => [m.uid, m]));

  const finalTeamsMap = new Map<string, TeamDefinition>();
  const teamsToUpsertById = new Map<string, TeamDefinition>();
  const teamIdsToDelete: string[] = [];

  if (selectedSet.has('teams')) {
    const incomingTeamIds = new Set<string>();
    for (const incoming of checkpoint.teams ?? []) {
      incomingTeamIds.add(incoming.id);
      const existing = existingTeamsById.get(incoming.id);
      const nextTeam: TeamDefinition = {
        ...incoming,
        createdAt: existing ? existing.createdAt : incoming.createdAt || now,
        updatedAt: now,
      };
      finalTeamsMap.set(nextTeam.id, nextTeam);
      teamsToUpsertById.set(nextTeam.id, nextTeam);
      if (existing) diff.teams.update++;
      else diff.teams.add++;
    }

    if (mode === 'replace') {
      for (const existing of existingTarget.teams) {
        if (!incomingTeamIds.has(existing.id)) {
          teamIdsToDelete.push(existing.id);
          diff.teams.remove++;
        }
      }
    } else {
      for (const existing of existingTarget.teams) {
        if (!finalTeamsMap.has(existing.id)) {
          finalTeamsMap.set(existing.id, existing);
        }
      }
    }
  } else {
    for (const existing of existingTarget.teams) {
      finalTeamsMap.set(existing.id, existing);
    }
  }

  const finalTeamIds = new Set(finalTeamsMap.keys());
  const finalMembersMap = new Map<string, EventMember>();
  const membersToUpsertByUid = new Map<string, EventMember>();
  const memberUidsToDelete: string[] = [];

  const actorExistingMember = existingMembersByUid.get(options.actor.uid);
  const protectActorAdmin = actorExistingMember?.role === 'event_admin';
  let clearedTeamAssignments = 0;
  let orphanedMembersCleared = 0;
  let selfLockoutProtected = false;

  if (selectedSet.has('members')) {
    const incomingMemberUids = new Set<string>();
    for (const incoming of checkpoint.members ?? []) {
      incomingMemberUids.add(incoming.uid);
      const existing = existingMembersByUid.get(incoming.uid);

      let nextRole = incoming.role;
      if (!options.includeStaffRoles && incoming.role !== 'player') {
        if (protectActorAdmin && incoming.uid === options.actor.uid) {
          nextRole = 'event_admin';
          selfLockoutProtected = true;
        } else {
          nextRole = 'player';
        }
      } else if (
        protectActorAdmin &&
        incoming.uid === options.actor.uid &&
        nextRole !== 'event_admin'
      ) {
        nextRole = 'event_admin';
        selfLockoutProtected = true;
      }

      let nextTeamId = incoming.teamId ?? null;
      let nextIsCaptain = Boolean(incoming.isCaptain);
      if (nextTeamId && !finalTeamIds.has(nextTeamId)) {
        nextTeamId = null;
        nextIsCaptain = false;
        clearedTeamAssignments++;
      }

      const nextMember: EventMember = {
        ...incoming,
        eventId,
        role: nextRole,
        teamId: nextTeamId,
        isCaptain: nextTeamId ? nextIsCaptain : false,
        updatedAt: now,
      };
      finalMembersMap.set(nextMember.uid, nextMember);
      membersToUpsertByUid.set(nextMember.uid, nextMember);
      if (existing) diff.members.update++;
      else diff.members.add++;
    }

    if (mode === 'replace') {
      for (const existing of existingTarget.members) {
        if (!incomingMemberUids.has(existing.uid)) {
          if (protectActorAdmin && existing.uid === options.actor.uid) {
            finalMembersMap.set(existing.uid, existing);
            selfLockoutProtected = true;
          } else {
            memberUidsToDelete.push(existing.uid);
            diff.members.remove++;
          }
        }
      }
    } else {
      for (const existing of existingTarget.members) {
        if (!finalMembersMap.has(existing.uid)) {
          finalMembersMap.set(existing.uid, existing);
        }
      }
    }
  } else {
    // Members not selected: keep existing target members, but clear orphaned teamId
    // if Teams Replace deleted their team.
    const deletedTeamSet = new Set(teamIdsToDelete);
    for (const existing of existingTarget.members) {
      if (existing.teamId && deletedTeamSet.has(existing.teamId)) {
        const cleared: EventMember = {
          ...existing,
          teamId: null,
          isCaptain: false,
          updatedAt: now,
        };
        finalMembersMap.set(existing.uid, cleared);
        membersToUpsertByUid.set(existing.uid, cleared);
        orphanedMembersCleared++;
      } else {
        finalMembersMap.set(existing.uid, existing);
      }
    }
  }

  if (selfLockoutProtected) {
    warnings.push({
      code: 'self_lockout_protected',
      message:
        'Protected your own Event Admin membership so this import cannot lock you out.',
    });
  }
  if (clearedTeamAssignments > 0) {
    warnings.push({
      code: 'cleared_team_assignment',
      message: `Cleared team assignment on ${clearedTeamAssignments} imported member(s) whose team does not exist in this event.`,
    });
  }
  if (orphanedMembersCleared > 0) {
    warnings.push({
      code: 'orphaned_member_cleared',
      message: `Unassigned ${orphanedMembersCleared} existing member(s) whose team was removed by Replace mode.`,
    });
  }

  // Q8: Rebuild roster / members / captainId / captainName / valid votedMvpIds on affected teams
  // whenever Teams or Members changed so teams/* and members/* stay 100% consistent.
  if (selectedSet.has('teams') || selectedSet.has('members')) {
    const affectedTeamIds = new Set<string>();
    if (selectedSet.has('teams')) {
      for (const id of teamsToUpsertById.keys()) affectedTeamIds.add(id);
    }
    if (selectedSet.has('members')) {
      for (const m of membersToUpsertByUid.values()) {
        if (m.teamId) affectedTeamIds.add(m.teamId);
        const prev = existingMembersByUid.get(m.uid);
        if (prev?.teamId) affectedTeamIds.add(prev.teamId);
      }
      for (const uid of memberUidsToDelete) {
        const prev = existingMembersByUid.get(uid);
        if (prev?.teamId) affectedTeamIds.add(prev.teamId);
      }
    }

    for (const teamId of affectedTeamIds) {
      const team = finalTeamsMap.get(teamId);
      if (!team) continue;
      const existing = existingTeamsById.get(teamId);
      const rebuilt = buildRosterForTeam(
        teamId,
        finalMembersMap,
        team.votedMvpIds ?? []
      );
      const updatedTeam: TeamDefinition = {
        ...team,
        roster: rebuilt.roster,
        members: rebuilt.members,
        captainId: rebuilt.captainId,
        captainName: rebuilt.captainName,
        votedMvpIds: rebuilt.votedMvpIds,
        createdAt: existing ? existing.createdAt : team.createdAt || now,
        updatedAt: now,
      };
      finalTeamsMap.set(teamId, updatedTeam);
      teamsToUpsertById.set(teamId, updatedTeam);
    }
  }

  // --------------------------------------------------------------------------
  // 3. Global `users/{uid}` Stubs (never overwrite existing profiles)
  // --------------------------------------------------------------------------
  const usersToCreateByUid = new Map<string, UserProfile>();
  let skippedLegacyUserStubs = 0;

  if (selectedSet.has('members')) {
    for (const member of membersToUpsertByUid.values()) {
      if (existingTarget.existingUserUids.has(member.uid)) continue;
      if (usersToCreateByUid.has(member.uid)) continue;

      const discordMatch = DISCORD_UID_REGEX.exec(member.uid);
      if (discordMatch && isValidDiscordSnowflake(discordMatch[1])) {
        const stub = buildPreJoinUserStub({
          discordId: discordMatch[1],
          createdForEventId: eventId,
          isSiteAdmin: false,
          now,
        });
        const label = (member.displayName || member.adminName || '').trim();
        usersToCreateByUid.set(
          member.uid,
          label ? { ...stub, displayName: label } : stub
        );
      }
    }
  }

  if (selectedSet.has('members') || selectedSet.has('progress')) {
    const legacyCandidates = new Map<string, CheckpointLegacyUser>();
    for (const u of checkpoint.legacyUsers ?? []) {
      if (isLegacyUid(u.uid)) legacyCandidates.set(u.uid, u);
    }
    if (selectedSet.has('members')) {
      for (const m of membersToUpsertByUid.values()) {
        if (isLegacyUid(m.uid) && !legacyCandidates.has(m.uid)) {
          legacyCandidates.set(m.uid, {
            uid: m.uid,
            discordId: m.discordId || m.uid,
            displayName: m.displayName || m.adminName || m.uid.replace(/^legacy_/, ''),
            isLegacyAccount: true,
          });
        }
      }
    }

    for (const legacy of legacyCandidates.values()) {
      if (existingTarget.existingUserUids.has(legacy.uid)) continue;
      if (usersToCreateByUid.has(legacy.uid)) continue;

      if (options.actor.isSiteAdmin) {
        usersToCreateByUid.set(legacy.uid, {
          uid: legacy.uid,
          discordId: legacy.discordId || legacy.uid,
          isLegacyAccount: true,
          hasLoggedIn: false,
          isSiteAdmin: false,
          discordUsername: null,
          discordDisplayName: null,
          discordGuildProfiles: {},
          username: '',
          displayName: legacy.displayName || legacy.uid.replace(/^legacy_/, ''),
          avatarUrl: null,
          privilegedViewMode: 'competitor',
          createdForEventId: eventId,
          createdAt: now,
          updatedAt: now,
        });
      } else {
        skippedLegacyUserStubs++;
      }
    }
  }

  if (skippedLegacyUserStubs > 0) {
    warnings.push({
      code: 'legacy_user_stub_skipped',
      message: `Skipped creating ${skippedLegacyUserStubs} global legacy_* user profile(s) (Site Admin only). Event rosters and scoreboards still display their names normally.`,
    });
  }

  // --------------------------------------------------------------------------
  // 4. Progress (`submissions`, `adjustments`, `teamAccessOverrides`)
  // --------------------------------------------------------------------------
  const submissionsToUpsert: Submission[] = [];
  const submissionIdsToDelete: string[] = [];
  const adjustmentsToCreate: ScoreAdjustment[] = [];
  const adjustmentsToRevoke: CheckpointAdjustmentRevokePatch[] = [];
  const adjustmentIdsToDelete: string[] = [];
  const teamAccessToUpsert: TeamAccessDoc[] = [];

  if (selectedSet.has('progress')) {
    if (eventStatus === 'active') {
      warnings.push({
        code: 'active_event_progress_restore',
        message:
          'You are importing progress into an Active event. Scores and board unlocks will recalculate immediately.',
      });
    }

    // Submissions
    const existingSubsById = new Map(existingTarget.submissions.map((s) => [s.id, s]));
    const incomingSubIds = new Set<string>();
    let missingSubTeams = 0;
    let missingSubTiles = 0;

    for (const sub of checkpoint.submissions ?? []) {
      incomingSubIds.add(sub.id);
      if (!sub.isArchived) {
        if (!finalTeamIds.has(sub.teamId)) missingSubTeams++;
        if (!finalTileIds.has(sub.tileId)) missingSubTiles++;
      }
      submissionsToUpsert.push({ ...sub, eventId });
      if (existingSubsById.has(sub.id)) diff.progress.update++;
      else diff.progress.add++;
    }

    if (mode === 'replace') {
      for (const existing of existingTarget.submissions) {
        if (!incomingSubIds.has(existing.id)) {
          submissionIdsToDelete.push(existing.id);
          diff.progress.remove++;
        }
      }
    }

    if (missingSubTeams > 0) {
      warnings.push({
        code: 'missing_submission_team',
        message: `${missingSubTeams} active submission(s) reference a teamId missing from this event.`,
      });
    }
    if (missingSubTiles > 0) {
      warnings.push({
        code: 'missing_submission_tile',
        message: `${missingSubTiles} active submission(s) reference a tileId missing from the board.`,
      });
    }

    // Adjustments (Q7: 2-step create-then-revoke for revoked adjustments)
    const existingAdjById = new Map(existingTarget.adjustments.map((a) => [a.id, a]));
    const incomingAdjIds = new Set<string>();
    let missingAdjTeams = 0;
    let adjCoreConflicts = 0;
    let adjAlreadyRevoked = 0;

    for (const adj of checkpoint.adjustments ?? []) {
      incomingAdjIds.add(adj.id);
      if (!finalTeamIds.has(adj.teamId)) missingAdjTeams++;

      const existing = existingAdjById.get(adj.id);
      if (!existing) {
        adjustmentsToCreate.push({
          ...adj,
          eventId,
          isRevoked: false,
          revokedAt: null,
          revokedByUid: null,
          revokedByName: null,
          revokeReason: null,
        });
        diff.progress.add++;

        if (adj.isRevoked) {
          adjustmentsToRevoke.push({
            id: adj.id,
            revokedAt: adj.revokedAt ?? now,
            revokedByUid: adj.revokedByUid ?? options.actor.uid,
            revokedByName: adj.revokedByName ?? options.actor.displayName,
            revokeReason: adj.revokeReason ?? 'Restored as revoked from checkpoint',
          });
          diff.progress.revoke++;
        }
      } else if (normalizeAdjustmentCore(existing) !== normalizeAdjustmentCore(adj)) {
        adjCoreConflicts++;
        diff.progress.skip++;
      } else if (adj.isRevoked && !existing.isRevoked) {
        adjustmentsToRevoke.push({
          id: adj.id,
          revokedAt: adj.revokedAt ?? now,
          revokedByUid: adj.revokedByUid ?? options.actor.uid,
          revokedByName: adj.revokedByName ?? options.actor.displayName,
          revokeReason: adj.revokeReason ?? 'Restored as revoked from checkpoint',
        });
        diff.progress.revoke++;
      } else if (!adj.isRevoked && existing.isRevoked) {
        adjAlreadyRevoked++;
        diff.progress.skip++;
      } else {
        diff.progress.skip++;
      }
    }

    if (mode === 'replace') {
      for (const existing of existingTarget.adjustments) {
        if (!incomingAdjIds.has(existing.id)) {
          if (eventStatus === 'draft') {
            adjustmentIdsToDelete.push(existing.id);
            diff.progress.remove++;
          } else if (!existing.isRevoked) {
            adjustmentsToRevoke.push({
              id: existing.id,
              revokedAt: now,
              revokedByUid: options.actor.uid,
              revokedByName: options.actor.displayName,
              revokeReason: 'Revoked by Checkpoint Restore',
            });
            diff.progress.revoke++;
          }
        }
      }
    }

    if (missingAdjTeams > 0) {
      warnings.push({
        code: 'missing_adjustment_team',
        message: `${missingAdjTeams} score adjustment(s) reference a teamId missing from this event.`,
      });
    }
    if (adjCoreConflicts > 0) {
      warnings.push({
        code: 'adjustment_immutable_conflict',
        message: `Skipped ${adjCoreConflicts} adjustment(s) whose ID already exists with different immutable fields.`,
      });
    }
    if (adjAlreadyRevoked > 0) {
      warnings.push({
        code: 'adjustment_already_revoked',
        message: `Kept ${adjAlreadyRevoked} existing adjustment(s) revoked because revoked audit records cannot be un-revoked.`,
      });
    }

    // Team access manual board overrides
    const existingAccessByTeam = new Map(
      existingTarget.teamAccessDocs.map((d) => [d.teamId, d])
    );
    const incomingOverrideTeams = new Set<string>();
    let missingOverrideTeams = 0;

    for (const ov of checkpoint.teamAccessOverrides ?? []) {
      incomingOverrideTeams.add(ov.teamId);
      if (!finalTeamIds.has(ov.teamId)) {
        missingOverrideTeams++;
        continue;
      }
      const existing = existingAccessByTeam.get(ov.teamId);
      teamAccessToUpsert.push({
        teamId: ov.teamId,
        unlockedBoardIds: existing?.unlockedBoardIds ?? [primaryBoardId],
        manualUnlockedBoardIds: ov.manualUnlockedBoardIds ?? [],
        manualLockedBoardIds: ov.manualLockedBoardIds ?? [],
        updatedAt: now,
      });
      if (existing) diff.progress.update++;
      else diff.progress.add++;
    }

    if (mode === 'replace') {
      const deletedTeamSet = new Set(teamIdsToDelete);
      for (const existing of existingTarget.teamAccessDocs) {
        if (deletedTeamSet.has(existing.teamId)) continue;
        if (incomingOverrideTeams.has(existing.teamId)) continue;
        if (
          (existing.manualUnlockedBoardIds?.length ?? 0) > 0 ||
          (existing.manualLockedBoardIds?.length ?? 0) > 0
        ) {
          teamAccessToUpsert.push({
            ...existing,
            manualUnlockedBoardIds: [],
            manualLockedBoardIds: [],
            updatedAt: now,
          });
          diff.progress.update++;
        }
      }
    }

    if (missingOverrideTeams > 0) {
      warnings.push({
        code: 'missing_override_team',
        message: `Skipped ${missingOverrideTeams} board access override(s) for team(s) missing from this event.`,
      });
    }
  }

  diff.totalDestructiveCount =
    diff.teams.remove +
    diff.members.remove +
    diff.progress.remove +
    diff.progress.revoke;

  const shouldRecalculateProgress =
    selectedSet.has('progress') ||
    selectedSet.has('boards') ||
    teamIdsToDelete.length > 0 ||
    scoringConfigChanged;

  return {
    eventId,
    mode,
    sections: selected,
    nextBoardDocument,
    hasConfigChange,
    hasBoardsChange,
    boardWarnings,
    usersToCreate: Array.from(usersToCreateByUid.values()),
    teamsToUpsert: Array.from(teamsToUpsertById.values()),
    teamIdsToDelete,
    membersToUpsert: Array.from(membersToUpsertByUid.values()),
    memberUidsToDelete,
    submissionsToUpsert,
    submissionIdsToDelete,
    adjustmentsToCreate,
    adjustmentsToRevoke,
    adjustmentIdsToDelete,
    teamAccessToUpsert,
    deletedTeamProgressAndAccessIds: [...teamIdsToDelete],
    shouldRecalculateProgress,
    diff,
    warnings,
  };
}

// ============================================================================
// Unified Import Executor
// ============================================================================

export async function executeCheckpointImport(params: {
  eventId: string;
  eventStatus: EventStatus;
  currentDocument: BoardDocument;
  checkpoint: ParsedEventCheckpoint;
  sections: CheckpointSectionKey[];
  mode: CheckpointImportMode;
  includeStaffRoles: boolean;
  actor: CheckpointImportActor;
  isOnline: boolean;
  ensureEventMeta?: { setAsDefaultIfEmpty: boolean };
  persistence: CheckpointPersistenceAdapter;
  prefetchedTargetState?: CheckpointTargetState;
}): Promise<ExecuteCheckpointImportResult> {
  const {
    eventId,
    eventStatus,
    currentDocument,
    checkpoint,
    mode,
    includeStaffRoles,
    actor,
    isOnline,
    ensureEventMeta,
    persistence,
  } = params;

  if (eventStatus === 'archived') {
    return {
      ok: false,
      code: 'read_only',
      title: 'Archived Event',
      error: 'Archived events are read-only. Restore or switch to a draft/active event to import.',
    };
  }

  const selected = orderSections(
    params.sections.filter((s) => checkpoint.availableSections.includes(s))
  );
  if (selected.length === 0) {
    return {
      ok: false,
      code: 'empty',
      title: 'No Sections Selected',
      error: 'Select at least one available section to import.',
    };
  }

  const needsOnline = sectionsRequireOnline(selected);
  if (needsOnline && !isOnline) {
    return {
      ok: false,
      code: 'offline',
      title: 'Offline',
      error:
        'Importing teams, members, or progress requires an active Firebase connection. Uncheck those sections to import the board offline, or reconnect.',
    };
  }

  // Offline board-only path: update local draft without Firestore writes
  if (!isOnline) {
    let plan: CheckpointImportPlan;
    try {
      plan = planCheckpointImport({
        eventId,
        eventStatus,
        currentDocument,
        existingTarget: {
          teams: [],
          members: [],
          submissions: [],
          adjustments: [],
          teamAccessDocs: [],
          existingUserUids: new Set(),
        },
        checkpoint,
        options: { sections: selected, mode, includeStaffRoles, actor },
      });
    } catch (err) {
      return {
        ok: false,
        code: 'validation',
        title: 'Import Failed',
        error: err instanceof Error ? err.message : 'Unable to plan import.',
      };
    }

    return {
      ok: true,
      plan,
      boardSaved: false,
      recalculated: false,
      document: plan.nextBoardDocument,
      hasTiles: plan.hasBoardsChange,
      boardWarnings: plan.boardWarnings,
      warnings: plan.warnings,
    };
  }

  let boardSaved = false;
  let plan: CheckpointImportPlan;

  try {
    const targetState =
      params.prefetchedTargetState ??
      (needsOnline
        ? await persistence.readTargetState(eventId, {
            sections: selected,
            candidateUserUids: collectCandidateUserUids(checkpoint, selected),
          })
        : {
            teams: [],
            members: [],
            submissions: [],
            adjustments: [],
            teamAccessDocs: [],
            existingUserUids: new Set<string>(),
          });

    plan = planCheckpointImport({
      eventId,
      eventStatus,
      currentDocument,
      existingTarget: targetState,
      checkpoint,
      options: { sections: selected, mode, includeStaffRoles, actor },
    });
  } catch (err) {
    return {
      ok: false,
      code: 'validation',
      title: 'Import Failed',
      error: err instanceof Error ? err.message : 'Unable to prepare checkpoint import.',
    };
  }

  try {
    if (plan.nextBoardDocument) {
      await persistence.saveBoard({
        eventId,
        document: plan.nextBoardDocument,
        ensureEventMeta,
      });
      boardSaved = true;
    }

    const hasCollectionOps =
      plan.usersToCreate.length > 0 ||
      plan.teamsToUpsert.length > 0 ||
      plan.teamIdsToDelete.length > 0 ||
      plan.membersToUpsert.length > 0 ||
      plan.memberUidsToDelete.length > 0 ||
      plan.submissionsToUpsert.length > 0 ||
      plan.submissionIdsToDelete.length > 0 ||
      plan.adjustmentsToCreate.length > 0 ||
      plan.adjustmentsToRevoke.length > 0 ||
      plan.adjustmentIdsToDelete.length > 0 ||
      plan.teamAccessToUpsert.length > 0 ||
      plan.deletedTeamProgressAndAccessIds.length > 0;

    if (hasCollectionOps) {
      await persistence.applyCheckpointPlan(eventId, plan);
    }

    let recalculated = false;
    if (plan.shouldRecalculateProgress) {
      await persistence.recalculateEventProgress(eventId);
      recalculated = true;
    }

    log.info(
      `Executed v${checkpoint.formatVersion} import into [${eventId}] mode=${mode} sections=[${selected.join(',')}] recalc=${recalculated}`
    );

    return {
      ok: true,
      plan,
      boardSaved,
      recalculated,
      document: plan.nextBoardDocument,
      hasTiles: plan.hasBoardsChange,
      boardWarnings: plan.boardWarnings,
      warnings: plan.warnings,
    };
  } catch (err) {
    return {
      ok: false,
      code: 'persistence',
      title: 'Import Failed',
      error: err instanceof Error ? err.message : 'Error writing checkpoint to Firestore.',
      boardSaved,
      document: boardSaved ? plan.nextBoardDocument ?? undefined : undefined,
      hasTiles: boardSaved ? plan.hasBoardsChange : undefined,
      boardWarnings: boardSaved ? plan.boardWarnings : undefined,
    };
  }
}

// ============================================================================
// In-Memory Persistence Adapter (Vitest — mirrors Firestore rules invariants)
// ============================================================================

export interface InMemoryCheckpointStore {
  boards: Record<string, BoardDocument>;
  boardDocs: Record<string, Record<string, BoardDoc>>;
  users: Record<string, UserProfile>;
  teams: Record<string, Record<string, TeamDefinition>>;
  members: Record<string, Record<string, EventMember>>;
  submissions: Record<string, Record<string, Submission>>;
  adjustments: Record<string, Record<string, ScoreAdjustment>>;
  teamAccess: Record<string, Record<string, TeamAccessDoc>>;
  teamProgress: Record<string, Record<string, TeamProgress>>;
  eventStatuses: Record<string, EventStatus>;
  saveBoardCount: number;
  applyPlanCount: number;
  recalculateCount: number;
}

export function createInMemoryCheckpointPersistence(
  initialStatusByEvent: Record<string, EventStatus> = {}
): CheckpointPersistenceAdapter & { store: InMemoryCheckpointStore } {
  const store: InMemoryCheckpointStore = {
    boards: {},
    boardDocs: {},
    users: {},
    teams: {},
    members: {},
    submissions: {},
    adjustments: {},
    teamAccess: {},
    teamProgress: {},
    eventStatuses: { ...initialStatusByEvent },
    saveBoardCount: 0,
    applyPlanCount: 0,
    recalculateCount: 0,
  };

  return {
    store,

    async saveBoard(params: SaveBoardParams): Promise<void> {
      const cloned = cloneBoardDocument(params.document);
      cloned.config.id = params.eventId;
      store.boards[params.eventId] = cloned;
      if (cloned.boardMetaById) {
        const eventBoardDocs: Record<string, BoardDoc> = {};
        const boardEntries = cloned.config.boards ?? [];
        for (const [bId, meta] of Object.entries(cloned.boardMetaById)) {
          const idx = boardEntries.findIndex((b) => b.id === bId);
          eventBoardDocs[bId] = {
            id: bId,
            eventId: params.eventId,
            order: idx >= 0 ? boardEntries[idx].order : 0,
            title: idx >= 0 ? boardEntries[idx].title : cloned.config.boardTitle,
            boardImageUrl: meta.boardImageUrl,
            boardImageLowResUrl: meta.boardImageLowResUrl ?? null,
            canvasBackgroundColor: meta.canvasBackgroundColor ?? null,
            virtualWidth: meta.virtualWidth,
            virtualHeight: meta.virtualHeight,
            tiles: cloned.tiles,
            tileOrder: cloned.tileOrder,
            version: 3,
            updatedAt: params.updatedAt ?? Date.now(),
          };
        }
        store.boardDocs[params.eventId] = eventBoardDocs;
      }
      store.saveBoardCount++;
    },

    async readEventSnapshot(
      eventId: string,
      sections: CheckpointSectionKey[]
    ): Promise<EventExportSnapshot> {
      const set = new Set(sections);
      const snapshot: EventExportSnapshot = {};

      if (set.has('boards')) {
        const docs = store.boardDocs[eventId] ?? {};
        const meta: Record<string, BoardCanvasMeta> = {};
        for (const d of Object.values(docs)) {
          meta[d.id] = {
            boardImageUrl: d.boardImageUrl ?? null,
            boardImageLowResUrl: d.boardImageLowResUrl ?? null,
            canvasBackgroundColor: d.canvasBackgroundColor ?? null,
            virtualWidth: d.virtualWidth,
            virtualHeight: d.virtualHeight,
          };
        }
        if (Object.keys(meta).length > 0) snapshot.boardMetaById = meta;
      }

      if (set.has('teams')) {
        snapshot.teams = Object.values(store.teams[eventId] ?? {});
      }

      if (set.has('members')) {
        snapshot.members = Object.values(store.members[eventId] ?? {});
      }

      if (set.has('progress')) {
        snapshot.submissions = Object.values(store.submissions[eventId] ?? {});
        snapshot.adjustments = Object.values(store.adjustments[eventId] ?? {});
        snapshot.teamAccessDocs = Object.values(store.teamAccess[eventId] ?? {});
      }

      if (set.has('members') || set.has('progress')) {
        const legacyUids = new Set<string>();
        for (const m of snapshot.members ?? []) {
          if (isLegacyUid(m.uid)) legacyUids.add(m.uid);
        }
        for (const s of snapshot.submissions ?? []) {
          if (isLegacyUid(s.submittedBy.uid)) legacyUids.add(s.submittedBy.uid);
          for (const pid of s.contributingPlayerIds ?? []) {
            if (isLegacyUid(pid)) legacyUids.add(pid);
          }
        }
        snapshot.legacyUsers = Array.from(legacyUids)
          .map((uid) => store.users[uid])
          .filter((u): u is UserProfile => Boolean(u && u.isLegacyAccount))
          .map((u) => ({
            uid: u.uid,
            discordId: u.discordId,
            displayName: u.displayName,
            isLegacyAccount: true as const,
          }));
      }

      return snapshot;
    },

    async readTargetState(
      eventId: string,
      params: { sections: CheckpointSectionKey[]; candidateUserUids: string[] }
    ): Promise<CheckpointTargetState> {
      const req = resolveCheckpointReadRequirements(params.sections);
      const existingUserUids = new Set<string>();
      if (req.needCandidateUids) {
        for (const uid of params.candidateUserUids) {
          if (store.users[uid]) existingUserUids.add(uid);
        }
      }

      return {
        teams: req.needTeams ? Object.values(store.teams[eventId] ?? {}) : [],
        members: req.needMembers ? Object.values(store.members[eventId] ?? {}) : [],
        submissions: req.needProgress
          ? Object.values(store.submissions[eventId] ?? {})
          : [],
        adjustments: req.needProgress
          ? Object.values(store.adjustments[eventId] ?? {})
          : [],
        teamAccessDocs: req.needProgress
          ? Object.values(store.teamAccess[eventId] ?? {})
          : [],
        existingUserUids,
      };
    },

    async applyCheckpointPlan(eventId: string, plan: CheckpointImportPlan): Promise<void> {
      const status = store.eventStatuses[eventId] ?? 'active';

      // Mirror firestore.rules: usersToCreate must not overwrite existing users
      for (const u of plan.usersToCreate) {
        if (store.users[u.uid]) {
          throw new Error(`Rule violation: attempted to overwrite existing user ${u.uid}`);
        }
        store.users[u.uid] = { ...u };
      }

      store.teams[eventId] ??= {};
      for (const t of plan.teamsToUpsert) {
        const existing = store.teams[eventId][t.id];
        if (existing && existing.createdAt !== t.createdAt) {
          throw new Error(`Rule violation: team ${t.id} createdAt is immutable`);
        }
        store.teams[eventId][t.id] = { ...t };
      }

      store.members[eventId] ??= {};
      for (const m of plan.membersToUpsert) {
        store.members[eventId][m.uid] = { ...m };
      }

      store.submissions[eventId] ??= {};
      for (const s of plan.submissionsToUpsert) {
        store.submissions[eventId][s.id] = { ...s };
      }

      store.adjustments[eventId] ??= {};
      for (const a of plan.adjustmentsToCreate) {
        if (a.isRevoked) {
          throw new Error(`Rule violation: adjustment ${a.id} must be created with isRevoked=false`);
        }
        store.adjustments[eventId][a.id] = { ...a };
      }

      // Phase 2: revoke patches
      for (const r of plan.adjustmentsToRevoke) {
        const target = store.adjustments[eventId][r.id];
        if (!target) throw new Error(`Missing adjustment ${r.id} for revoke`);
        store.adjustments[eventId][r.id] = {
          ...target,
          isRevoked: true,
          revokedAt: r.revokedAt,
          revokedByUid: r.revokedByUid,
          revokedByName: r.revokedByName,
          revokeReason: r.revokeReason,
        };
      }

      store.teamAccess[eventId] ??= {};
      for (const ov of plan.teamAccessToUpsert) {
        store.teamAccess[eventId][ov.teamId] = { ...ov };
      }

      // Phase 3: deletes
      for (const id of plan.submissionIdsToDelete) {
        delete store.submissions[eventId][id];
      }
      for (const id of plan.adjustmentIdsToDelete) {
        if (status !== 'draft') {
          throw new Error(`Rule violation: cannot hard-delete adjustment ${id} on non-draft event`);
        }
        delete store.adjustments[eventId][id];
      }
      for (const uid of plan.memberUidsToDelete) {
        delete store.members[eventId][uid];
      }
      for (const id of plan.teamIdsToDelete) {
        delete store.teams[eventId][id];
      }
      store.teamProgress[eventId] ??= {};
      for (const id of plan.deletedTeamProgressAndAccessIds) {
        delete store.teamProgress[eventId][id];
        delete store.teamAccess[eventId][id];
      }

      store.applyPlanCount++;
    },

    async recalculateEventProgress(eventId: string): Promise<void> {
      const board = store.boards[eventId];
      const submissions = Object.values(store.submissions[eventId] ?? {});
      const adjustments = Object.values(store.adjustments[eventId] ?? {});
      const tiles = board?.tiles ?? {};
      const rules = {
        scoreOnVerifiedOnly: board?.config.scoreOnVerifiedOnly ?? true,
        scoringMode: board?.config.scoringMode,
        boards: board?.config.boards,
        boardUnlockOnVerifiedOnly: board?.config.boardUnlockOnVerifiedOnly,
        raceFinishConditions: board?.config.raceFinishConditions,
      };

      const nextProgress: Record<string, TeamProgress> = {};
      for (const teamId of Object.keys(store.teams[eventId] ?? {})) {
        nextProgress[teamId] = buildTeamProgress({
          teamId,
          submissions,
          tiles,
          rules,
          adjustments,
        });
      }
      store.teamProgress[eventId] = nextProgress;
      store.recalculateCount++;
    },
  };
}
