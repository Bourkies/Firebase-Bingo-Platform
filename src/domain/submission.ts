import type {
  BoardIndexEntry,
  ConditionExpression,
  EvidenceItem,
  EvidenceLinkPolicy,
  ScoreAdjustment,
  ScoringMode,
  Submission,
  SubmissionChange,
  SubmissionReviewer,
  SubmissionStatus,
  TeamDefinition,
  TeamProgress,
  TeamRosterMember,
  TileDefinition,
} from '../types';
import { validateSingleEvidenceUrl } from './evidenceLinks';
import { buildTeamProgress } from './scoring';

export type CompletionTimePolicy = 'keep' | 'reset';
export type FeedbackPresetCategory = 'minor_fix' | 'incomplete';

export interface FeedbackPreset {
  id: string;
  label: string;
  category: FeedbackPresetCategory;
  defaultCompletionTimePolicy: CompletionTimePolicy;
}

export const MODERATION_FEEDBACK_PRESETS: readonly FeedbackPreset[] = [
  {
    id: 'broken_link',
    label: 'Evidence image / link is broken or unreadable',
    category: 'minor_fix',
    defaultCompletionTimePolicy: 'keep',
  },
  {
    id: 'missing_timestamp',
    label: 'Missing in-game timestamp or chat log verification',
    category: 'minor_fix',
    defaultCompletionTimePolicy: 'keep',
  },
  {
    id: 'insufficient_context',
    label: 'Insufficient UI context (please include full client view)',
    category: 'minor_fix',
    defaultCompletionTimePolicy: 'keep',
  },
  {
    id: 'verify_contributors',
    label: 'Please verify contributing team members',
    category: 'minor_fix',
    defaultCompletionTimePolicy: 'keep',
  },
  {
    id: 'incorrect_criteria',
    label: 'Incorrect item / kill count / challenge criteria',
    category: 'incomplete',
    defaultCompletionTimePolicy: 'reset',
  },
  {
    id: 'task_incomplete',
    label: 'Tile task not yet completed',
    category: 'incomplete',
    defaultCompletionTimePolicy: 'reset',
  },
] as const;

export function formatModerationFeedback(
  presetId: string,
  notes?: string | null
): { preset: FeedbackPreset; feedback: string } {
  const preset =
    MODERATION_FEEDBACK_PRESETS.find((p) => p.id === presetId) ?? MODERATION_FEEDBACK_PRESETS[0];
  const trimmed = (notes ?? '').trim();
  if (!trimmed) {
    return { preset, feedback: preset.label };
  }
  if (trimmed === preset.label || trimmed.startsWith(`${preset.label}:`)) {
    return { preset, feedback: trimmed };
  }
  return { preset, feedback: `${preset.label}: ${trimmed}` };
}

export function resolveModerationCompletedAtOverride(params: {
  existing: Pick<Submission, 'status' | 'completedAt'>;
  editedCompletedAtMs: number | null;
  targetStatus?: SubmissionStatus;
  completionTimePolicy?: CompletionTimePolicy;
}): number | null | undefined {
  const { existing, editedCompletedAtMs, targetStatus, completionTimePolicy } = params;
  const originalCompletedAt = existing.completedAt ?? null;
  const hasCompletedAtEdit =
    existing.status !== 'partially_complete' && editedCompletedAtMs !== originalCompletedAt;
  const shouldApplyOverride =
    hasCompletedAtEdit &&
    targetStatus !== 'partially_complete' &&
    !(targetStatus === 'needs_action' && completionTimePolicy === 'reset');
  return shouldApplyOverride ? editedCompletedAtMs : undefined;
}

export type ReviewSortColumn =
  | 'status'
  | 'tileId'
  | 'tileName'
  | 'teamName'
  | 'submittedAt'
  | 'lastEdited';

export type ReviewSortDirection = 'ascending' | 'descending';

export class SubmissionConflictError extends Error {
  readonly latestSubmission: Submission | null;
  readonly actorName: string;

  constructor(
    latestSubmission: Submission | null,
    actorName: string = getSubmissionLastActorName(latestSubmission),
    message?: string
  ) {
    super(
      message ||
        `This submission was updated by ${actorName} while you were editing. Load the latest version and try again.`
    );
    this.name = 'SubmissionConflictError';
    this.latestSubmission = latestSubmission;
    this.actorName = actorName;
  }
}

export class SubmissionValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SubmissionValidationError';
  }
}

export function getSubmissionLastEditedAt(sub: Submission): number {
  if (!sub.history || sub.history.length === 0) return sub.submittedAt;
  return sub.history.reduce(
    (max, entry) => (entry.timestamp > max ? entry.timestamp : max),
    sub.submittedAt
  );
}

export function getSubmissionLastActorName(sub: Submission | null): string {
  if (!sub) return 'another user';
  if (sub.history && sub.history.length > 0) {
    const latest = sub.history.reduce((best, entry) =>
      entry.timestamp >= best.timestamp ? entry : best
    );
    if (latest.actorName?.trim()) return latest.actorName.trim();
  }
  if (sub.submittedBy?.displayName?.trim()) return sub.submittedBy.displayName.trim();
  return 'another user';
}

export function getSubmissionRevision(sub: Submission | null): string {
  if (!sub) return 'none';
  return `${sub.id}:${sub.history?.length ?? 0}:${getSubmissionLastEditedAt(sub)}`;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

/**
 * Formats epoch ms as `YYYY-MM-DDTHH:mm:ss` for `<input type="datetime-local" step="1">`.
 */
export function formatTimestampForDateTimeInput(
  ts: number | null | undefined,
  useUtc: boolean
): string {
  if (typeof ts !== 'number' || !Number.isFinite(ts) || ts <= 0) return '';
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return '';
  const y = useUtc ? d.getUTCFullYear() : d.getFullYear();
  const m = (useUtc ? d.getUTCMonth() : d.getMonth()) + 1;
  const day = useUtc ? d.getUTCDate() : d.getDate();
  const h = useUtc ? d.getUTCHours() : d.getHours();
  const min = useUtc ? d.getUTCMinutes() : d.getMinutes();
  const sec = useUtc ? d.getUTCSeconds() : d.getSeconds();
  return `${y}-${pad2(m)}-${pad2(day)}T${pad2(h)}:${pad2(min)}:${pad2(sec)}`;
}

/**
 * Parses `YYYY-MM-DDTHH:mm` or `YYYY-MM-DDTHH:mm:ss` into epoch ms in UTC or Local time.
 */
export function parseDateTimeInputToTimestamp(
  value: string,
  useUtc: boolean
): number | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const match = trimmed.match(
    /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/
  );
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = match[6] ? Number(match[6]) : 0;

  const ts = useUtc
    ? Date.UTC(year, month - 1, day, hour, minute, second)
    : new Date(year, month - 1, day, hour, minute, second).getTime();

  return Number.isFinite(ts) && ts > 0 ? ts : null;
}

export function cleanEvidenceItems(items: EvidenceItem[]): EvidenceItem[] {
  return items
    .map((ev) => ({
      id: ev.id,
      label: ev.label.trim(),
      url: ev.url.trim(),
    }))
    .filter((ev) => ev.url.length > 0 || ev.label.length > 0);
}

export type EvidenceValidationResult =
  | { ok: true; evidence: EvidenceItem[]; primaryUrl: string | null }
  | { ok: false; error: string };

export interface EvidenceValidationOptions {
  policy?: EvidenceLinkPolicy | null;
  eventGuildId?: string | null;
}

export function validateSubmissionEvidence(
  items: EvidenceItem[],
  targetStatus: 'partially_complete' | 'submitted',
  options?: EvidenceValidationOptions
): EvidenceValidationResult {
  const cleaned = cleanEvidenceItems(items);
  const nonEmptyUrls = cleaned.filter((e) => e.url.length > 0);

  if (targetStatus === 'submitted') {
    if (nonEmptyUrls.length === 0) {
      return {
        ok: false,
        error: 'Please provide at least one evidence URL before submitting for verification.',
      };
    }

    for (const item of nonEmptyUrls) {
      const check = validateSingleEvidenceUrl(
        item.url,
        options?.policy,
        options?.eventGuildId
      );
      if (!check.ok) {
        return {
          ok: false,
          error: check.reason,
        };
      }
    }
  }

  return {
    ok: true,
    evidence: cleaned,
    primaryUrl: nonEmptyUrls[0]?.url || null,
  };
}

export function isPreviewableImageUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    const path = parsed.pathname.toLowerCase();

    // Discord message jump links are never direct previewable images.
    if (
      (host === 'discord.com' ||
        host === 'www.discord.com' ||
        host === 'ptb.discord.com' ||
        host === 'canary.discord.com' ||
        host === 'discordapp.com' ||
        host === 'www.discordapp.com') &&
      path.startsWith('/channels/')
    ) {
      return false;
    }

    if (/\.(jpeg|jpg|gif|png|webp)$/i.test(path)) return true;

    return (
      host === 'cdn.discordapp.com' ||
      host === 'media.discordapp.net' ||
      host === 'i.imgur.com' ||
      host === 'i.postimg.cc' ||
      host === 'i.gyazo.com' ||
      host === 'i.ibb.co' ||
      host === 'i.prntscr.com' ||
      host === 'image.prntscr.com'
    );
  } catch {
    return false;
  }
}

export function resolveContributors(
  selectedIds: string[],
  roster: TeamRosterMember[],
  fallback?: {
    actor?: { uid: string; displayName: string } | null;
    existing?: Submission | null;
  }
): { ids: string[]; names: string[] } {
  const existing = fallback?.existing ?? null;
  const actor = fallback?.actor ?? null;

  const rosterByUid = new Map<string, string>();
  for (const member of roster) {
    if (member.uid) {
      rosterByUid.set(member.uid, member.displayName || member.uid);
    }
  }

  const existingByUid = new Map<string, string>();
  if (existing?.contributingPlayerIds?.length) {
    for (let i = 0; i < existing.contributingPlayerIds.length; i++) {
      const uid = existing.contributingPlayerIds[i]?.trim();
      const name = existing.contributingPlayers?.[i]?.trim();
      if (uid && name && !existingByUid.has(uid)) {
        existingByUid.set(uid, name);
      }
    }
  }

  const seen = new Set<string>();
  const ids: string[] = [];
  const names: string[] = [];

  for (const rawId of selectedIds) {
    const uid = rawId?.trim();
    if (!uid || seen.has(uid)) continue;
    seen.add(uid);

    const displayName =
      rosterByUid.get(uid) ||
      existingByUid.get(uid) ||
      (actor && actor.uid === uid ? actor.displayName : '') ||
      uid;

    ids.push(uid);
    names.push(displayName);
  }

  // Preserve legacy name-only entries when there are no IDs selected or recorded
  if (
    ids.length === 0 &&
    (existing?.contributingPlayerIds?.length ?? 0) === 0 &&
    (existing?.contributingPlayers?.length ?? 0) > 0
  ) {
    return {
      ids: [],
      names: [...(existing?.contributingPlayers ?? [])],
    };
  }

  return { ids, names };
}

export function shouldPromptMissingContributors(
  targetStatus: 'partially_complete' | 'submitted',
  selectedPlayerIds: readonly string[]
): boolean {
  return targetStatus === 'submitted' && selectedPlayerIds.length === 0;
}

export function isSelfTeamReview(
  eventMember: { teamId?: string | null } | null | undefined,
  submission: Pick<Submission, 'teamId'> | null | undefined
): boolean {
  if (!eventMember?.teamId || !submission?.teamId) return false;
  return eventMember.teamId === submission.teamId;
}

const formatEvidenceSummary = (items: EvidenceItem[]): string => {
  if (!items || items.length === 0) return 'None';
  return items
    .map((ev, i) => `${ev.label || `Evidence ${i + 1}`}: ${ev.url || '(empty)'}`)
    .join('; ');
};

export function computeSubmissionDiffs(
  prev: Partial<Submission> | null,
  next: {
    status?: SubmissionStatus;
    contributingPlayers?: string[];
    notes?: string | null;
    evidence?: EvidenceItem[];
    adminFeedback?: string | null;
    completedAt?: number | null;
    isArchived?: boolean;
  }
): SubmissionChange[] {
  const diffs: SubmissionChange[] = [];
  if (!prev) {
    diffs.push({ field: 'Status', from: 'N/A', to: next.status || 'submitted' });
    if (next.contributingPlayers?.length) {
      diffs.push({
        field: 'Players',
        from: 'N/A',
        to: next.contributingPlayers.join(', '),
      });
    }
    if (next.evidence?.length) {
      diffs.push({
        field: 'Evidence',
        from: 'N/A',
        to: formatEvidenceSummary(next.evidence),
      });
    }
    if (next.notes) {
      diffs.push({ field: 'Notes', from: 'N/A', to: next.notes });
    }
    return diffs;
  }

  if (next.status !== undefined && next.status !== prev.status) {
    diffs.push({
      field: 'Status',
      from: String(prev.status || ''),
      to: String(next.status),
    });
  }

  if (next.contributingPlayers !== undefined) {
    const oldP = (prev.contributingPlayers || []).join(', ') || 'None';
    const newP = next.contributingPlayers.join(', ') || 'None';
    if (oldP !== newP) {
      diffs.push({ field: 'Players', from: oldP, to: newP });
    }
  }

  if (next.notes !== undefined) {
    const oldN = prev.notes || '';
    const newN = next.notes || '';
    if (oldN !== newN) {
      diffs.push({ field: 'Notes', from: oldN || '(empty)', to: newN || '(empty)' });
    }
  }

  if (next.evidence !== undefined) {
    const oldE = formatEvidenceSummary(prev.evidence || []);
    const newE = formatEvidenceSummary(next.evidence);
    if (oldE !== newE) {
      diffs.push({ field: 'Evidence', from: oldE, to: newE });
    }
  }

  if (next.adminFeedback !== undefined) {
    const oldF = prev.adminFeedback || '';
    const newF = next.adminFeedback || '';
    if (oldF !== newF) {
      diffs.push({
        field: 'AdminFeedback',
        from: oldF || '(none)',
        to: newF || '(cleared)',
      });
    }
  }

  if (next.completedAt !== undefined) {
    const prevTs = prev.completedAt ?? null;
    const nextTs = next.completedAt ?? null;
    if (prevTs !== nextTs) {
      diffs.push({
        field: 'CompletedAt',
        from: prevTs !== null ? new Date(prevTs).toISOString() : '(unset)',
        to:
          nextTs !== null
            ? new Date(nextTs).toISOString()
            : prevTs !== null
              ? '(reset)'
              : '(unset)',
      });
    }
  }

  if (next.isArchived !== undefined && next.isArchived !== prev.isArchived) {
    diffs.push({
      field: 'Archived',
      from: String(Boolean(prev.isArchived)),
      to: String(Boolean(next.isArchived)),
    });
  }

  return diffs;
}

export interface PrepareTeamSubmissionParams {
  eventId: string;
  tileId: string;
  tileName: string;
  teamId: string;
  teamName: string;
  actor: {
    uid?: string;
    discordId: string;
    displayName: string;
    avatarUrl?: string | null;
  };
  contributingPlayerIds: string[];
  contributingPlayers: string[];
  evidence: EvidenceItem[];
  notes: string | null;
  targetStatus: 'partially_complete' | 'submitted';
  actionLabel?: string;
  evidenceLinkPolicy?: EvidenceLinkPolicy | null;
  eventGuildId?: string | null;
  existing: Submission | null;
  now?: number;
}

export function prepareTeamSubmission(params: PrepareTeamSubmissionParams): Submission {
  const { existing, targetStatus, now = Date.now() } = params;

  if (existing) {
    if (existing.isArchived) {
      throw new SubmissionValidationError('Cannot modify an archived submission.');
    }
    if (existing.status === 'verified') {
      throw new SubmissionValidationError(
        'Cannot modify a submission that has already been verified.'
      );
    }
  }

  const evidenceResult = validateSubmissionEvidence(params.evidence, targetStatus, {
    policy: params.evidenceLinkPolicy,
    eventGuildId: params.eventGuildId,
  });
  if (!evidenceResult.ok) {
    throw new SubmissionValidationError(evidenceResult.error);
  }

  const { evidence: cleanEvidence, primaryUrl } = evidenceResult;
  const subId = existing?.id || `${params.teamId}_${params.tileId}_${now.toString(36)}`;
  const isCompleting = targetStatus === 'submitted';

  let completedAt: number | null;
  if (!existing) {
    completedAt = isCompleting ? now : null;
  } else if (isCompleting) {
    completedAt = existing.completedAt ?? now;
  } else if (existing.status === 'submitted') {
    // Voluntary Revert to Draft always resets Completion Time
    completedAt = null;
  } else {
    // Staying in partially_complete OR saving draft from needs_action preserves whatever completedAt was left
    completedAt = existing.completedAt ?? null;
  }

  const adminFeedback: string | null = !existing
    ? null
    : isCompleting
      ? null
      : existing.adminFeedback ?? null;

  const changes = computeSubmissionDiffs(existing, {
    status: targetStatus,
    contributingPlayers: params.contributingPlayers,
    notes: params.notes,
    evidence: cleanEvidence,
    adminFeedback,
    completedAt,
  });

  const action =
    params.actionLabel ||
    (!existing
      ? isCompleting
        ? 'Create Submission'
        : 'Create Draft'
      : existing.status === 'needs_action' && isCompleting
        ? 'Resubmit After Feedback'
        : existing.status === 'submitted' && !isCompleting
          ? 'Revert to Draft'
          : existing.status === 'partially_complete' && isCompleting
            ? 'Submit Draft'
            : 'Update Submission');

  const historyEntry = {
    timestamp: now,
    action,
    actorId: params.actor.uid || params.actor.discordId,
    actorName: params.actor.displayName,
    notes: params.notes || null,
    changes,
  };

  return {
    id: subId,
    eventId: params.eventId,
    tileId: params.tileId,
    tileName: params.tileName,
    teamId: params.teamId,
    teamName: params.teamName,
    submittedBy: existing?.submittedBy || {
      uid: params.actor.uid,
      discordId: params.actor.discordId,
      displayName: params.actor.displayName,
      avatarUrl: params.actor.avatarUrl ?? null,
    },
    contributingPlayerIds: params.contributingPlayerIds,
    contributingPlayers: params.contributingPlayers,
    evidence: cleanEvidence,
    evidenceUrl: primaryUrl,
    notes: params.notes,
    status: targetStatus,
    adminFeedback,
    reviewedBy: existing?.reviewedBy ?? null,
    reviewedAt: existing?.reviewedAt ?? null,
    submittedAt: existing?.submittedAt || now,
    completedAt,
    isArchived: false,
    history: [...(existing?.history || []), historyEntry],
  };
}

export interface PrepareModerationParams {
  existing: Submission;
  reviewer: SubmissionReviewer;
  newStatus?: SubmissionStatus;
  feedback?: string | null;
  completionTimePolicy?: CompletionTimePolicy;
  completedAtOverride?: number | null;
  contributingPlayerIds?: string[];
  contributingPlayers?: string[];
  archive?: boolean;
  now?: number;
}

export function prepareModerationAction(params: PrepareModerationParams): Submission {
  const { existing, reviewer, now = Date.now() } = params;
  const targetStatus = params.newStatus ?? existing.status;
  const nextArchive = params.archive !== undefined ? params.archive : existing.isArchived;
  const nextPlayers = params.contributingPlayers ?? existing.contributingPlayers;
  const nextPlayerIds = params.contributingPlayerIds ?? existing.contributingPlayerIds;
  const policy: CompletionTimePolicy = params.completionTimePolicy ?? 'keep';

  const nextFeedback =
    targetStatus === 'needs_action'
      ? params.feedback !== undefined
        ? params.feedback
        : existing.adminFeedback ?? null
      : targetStatus === 'verified'
        ? null
        : params.feedback !== undefined
          ? params.feedback
          : existing.adminFeedback ?? null;

  let nextCompletedAt: number | null;
  if (params.completedAtOverride !== undefined) {
    if (targetStatus === 'partially_complete') {
      throw new SubmissionValidationError(
        'Cannot set a Completion Time on a draft submission.'
      );
    }
    if (
      params.completedAtOverride !== null &&
      (!Number.isFinite(params.completedAtOverride) || params.completedAtOverride <= 0)
    ) {
      throw new SubmissionValidationError('Completion Time must be a valid timestamp.');
    }
    nextCompletedAt = params.completedAtOverride;
  } else if (params.newStatus === undefined) {
    // Same-status admin edit (e.g. contributor or timestamp edits) or archive preserves completedAt
    nextCompletedAt = existing.completedAt ?? null;
  } else if (targetStatus === 'verified') {
    // Draft -> verified stamps now instead of draft creation submittedAt
    nextCompletedAt = existing.completedAt ?? now;
  } else if (targetStatus === 'needs_action') {
    if (policy === 'reset') {
      nextCompletedAt = null;
    } else if (existing.completedAt !== null && existing.completedAt !== undefined) {
      nextCompletedAt = existing.completedAt;
    } else if (existing.status === 'submitted' || existing.status === 'verified') {
      nextCompletedAt = existing.submittedAt;
    } else {
      nextCompletedAt = null;
    }
  } else if (targetStatus === 'partially_complete') {
    // Mod Revert to Draft always resets Completion Time
    nextCompletedAt = null;
  } else {
    // Target status is 'submitted'
    nextCompletedAt = existing.completedAt ?? now;
  }

  const changes = computeSubmissionDiffs(existing, {
    status: targetStatus,
    contributingPlayers: nextPlayers,
    adminFeedback: nextFeedback,
    completedAt: nextCompletedAt,
    isArchived: nextArchive,
  });

  const actionName =
    params.archive === true && !existing.isArchived
      ? 'Archive Submission'
      : targetStatus !== existing.status
        ? `Admin: ${targetStatus}`
        : 'Admin Edit';

  const historyEntry = {
    timestamp: now,
    action: actionName,
    actorId: reviewer.uid || reviewer.discordId,
    actorName: reviewer.displayName,
    notes: nextFeedback || null,
    changes,
  };

  return {
    ...existing,
    status: targetStatus,
    adminFeedback: nextFeedback,
    contributingPlayerIds: nextPlayerIds,
    contributingPlayers: nextPlayers,
    reviewedBy: reviewer,
    reviewedAt: now,
    completedAt: nextCompletedAt,
    isArchived: nextArchive,
    history: [...(existing.history || []), historyEntry],
  };
}

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

export function filterAndSortReviewQueue(params: {
  submissions: Submission[];
  statusFilters: Record<SubmissionStatus, boolean>;
  teamFilter: string;
  searchTerm: string;
  tiles: Record<string, TileDefinition>;
  teams: Record<string, TeamDefinition>;
  sortCol: ReviewSortColumn;
  sortDir: ReviewSortDirection;
}): Submission[] {
  const { submissions, statusFilters, teamFilter, searchTerm, tiles, teams, sortCol, sortDir } =
    params;
  const q = searchTerm.trim().toLowerCase();

  const filtered = submissions.filter((sub) => {
    if (!statusFilters[sub.status]) return false;
    if (teamFilter !== 'all' && sub.teamId !== teamFilter) return false;
    if (q) {
      const tileName = (tiles[sub.tileId]?.name || sub.tileName || '').toLowerCase();
      const teamName = (teams[sub.teamId]?.name || sub.teamName || '').toLowerCase();
      const players = (sub.contributingPlayers || []).join(' ').toLowerCase();
      const hay =
        `${sub.tileId} ${tileName} ${teamName} ${players} ${sub.submittedBy.displayName}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const factor = sortDir === 'ascending' ? 1 : -1;
  return filtered.sort((a, b) => {
    if (sortCol === 'submittedAt') return factor * (a.submittedAt - b.submittedAt);
    if (sortCol === 'lastEdited') {
      return factor * (getSubmissionLastEditedAt(a) - getSubmissionLastEditedAt(b));
    }
    const valA =
      sortCol === 'tileName'
        ? tiles[a.tileId]?.name || a.tileName || a.tileId
        : sortCol === 'teamName'
          ? teams[a.teamId]?.name || a.teamName || a.teamId
          : sortCol === 'status'
            ? a.status
            : a.tileId;
    const valB =
      sortCol === 'tileName'
        ? tiles[b.tileId]?.name || b.tileName || b.tileId
        : sortCol === 'teamName'
          ? teams[b.teamId]?.name || b.teamName || b.teamId
          : sortCol === 'status'
            ? b.status
            : b.tileId;
    return factor * collator.compare(valA, valB);
  });
}

// ============================================================================
// Submission Persistence Seam & Service
// ============================================================================

export interface BoardScoringContext {
  tiles: Record<string, TileDefinition>;
  scoreOnVerifiedOnly: boolean;
  scoringMode?: ScoringMode;
  boards?: BoardIndexEntry[];
  boardUnlockOnVerifiedOnly?: boolean;
  raceFinishConditions?: ConditionExpression;
  adjustments?: ScoreAdjustment[];
}

export interface SaveTeamSubmissionInput {
  eventId: string;
  tileId: string;
  tileName: string;
  teamId: string;
  teamName: string;
  actor: {
    uid?: string;
    discordId: string;
    displayName: string;
    avatarUrl?: string | null;
  };
  contributingPlayerIds: string[];
  contributingPlayers: string[];
  evidence: EvidenceItem[];
  notes: string | null;
  targetStatus: 'partially_complete' | 'submitted';
  actionLabel?: string;
  existingSubmissionId?: string | null;
  expectedRevision?: string;
  evidenceLinkPolicy?: EvidenceLinkPolicy | null;
  eventGuildId?: string | null;
}

export interface ModerateSubmissionInput {
  submissionId: string;
  eventId: string;
  reviewer: SubmissionReviewer;
  newStatus?: SubmissionStatus;
  feedback?: string | null;
  completionTimePolicy?: CompletionTimePolicy;
  completedAtOverride?: number | null;
  contributingPlayerIds?: string[];
  contributingPlayers?: string[];
  archive?: boolean;
  expectedRevision?: string;
}

export interface SubmissionStore {
  findActiveTeamTileSubmission(
    eventId: string,
    teamId: string,
    tileId: string
  ): Promise<Submission | null>;
  transactSubmission(
    eventId: string,
    targetDocId: string | null,
    compute: (liveSub: Submission | null) => Submission
  ): Promise<Submission>;
  listActiveSubmissions(eventId: string, teamId?: string): Promise<Submission[]>;
  getBoardScoringContext(eventId: string, teamId?: string): Promise<BoardScoringContext>;
  listTeamIds(eventId: string): Promise<string[]>;
  saveTeamProgress(eventId: string, progressList: TeamProgress[]): Promise<void>;
}

export interface SubmissionService {
  saveTeamSubmission(params: SaveTeamSubmissionInput): Promise<Submission>;
  moderateSubmission(params: ModerateSubmissionInput): Promise<Submission>;
  recalculateTeamProgress(eventId: string, teamId: string): Promise<TeamProgress>;
  recalculateAllEventProgress(eventId: string): Promise<void>;
}

export function createSubmissionService(
  store: SubmissionStore,
  options?: { now?: () => number }
): SubmissionService {
  const getNow = options?.now ?? Date.now;

  async function syncTeamProgress(eventId: string, teamId: string): Promise<TeamProgress> {
    const [submissions, scoringContext] = await Promise.all([
      store.listActiveSubmissions(eventId, teamId),
      store.getBoardScoringContext(eventId, teamId),
    ]);

    const progress = buildTeamProgress({
      teamId,
      submissions,
      tiles: scoringContext.tiles,
      rules: {
        scoreOnVerifiedOnly: scoringContext.scoreOnVerifiedOnly,
        scoringMode: scoringContext.scoringMode,
        boards: scoringContext.boards,
        boardUnlockOnVerifiedOnly: scoringContext.boardUnlockOnVerifiedOnly,
        raceFinishConditions: scoringContext.raceFinishConditions,
      },
      adjustments: scoringContext.adjustments,
      updatedAt: getNow(),
    });

    await store.saveTeamProgress(eventId, [progress]);
    return progress;
  }

  return {
    async saveTeamSubmission(params: SaveTeamSubmissionInput): Promise<Submission> {
      const now = getNow();
      let targetDocId = params.existingSubmissionId ?? null;

      if (!targetDocId) {
        const found = await store.findActiveTeamTileSubmission(
          params.eventId,
          params.teamId,
          params.tileId
        );
        if (found) {
          if (
            params.expectedRevision !== undefined &&
            params.expectedRevision !== getSubmissionRevision(found)
          ) {
            throw new SubmissionConflictError(found, getSubmissionLastActorName(found));
          }
          targetDocId = found.id;
        }
      }

      const saved = await store.transactSubmission(params.eventId, targetDocId, (liveSub) => {
        if (
          params.expectedRevision !== undefined &&
          getSubmissionRevision(liveSub) !== params.expectedRevision
        ) {
          throw new SubmissionConflictError(liveSub, getSubmissionLastActorName(liveSub));
        }

        return prepareTeamSubmission({
          eventId: params.eventId,
          tileId: params.tileId,
          tileName: params.tileName,
          teamId: params.teamId,
          teamName: params.teamName,
          actor: params.actor,
          contributingPlayerIds: params.contributingPlayerIds,
          contributingPlayers: params.contributingPlayers,
          evidence: params.evidence,
          notes: params.notes,
          targetStatus: params.targetStatus,
          actionLabel: params.actionLabel,
          evidenceLinkPolicy: params.evidenceLinkPolicy,
          eventGuildId: params.eventGuildId,
          existing: liveSub,
          now,
        });
      });

      await syncTeamProgress(params.eventId, params.teamId);
      return saved;
    },

    async moderateSubmission(params: ModerateSubmissionInput): Promise<Submission> {
      const now = getNow();

      const updated = await store.transactSubmission(
        params.eventId,
        params.submissionId,
        (liveSub) => {
          if (!liveSub) {
            throw new Error(`Submission ${params.submissionId} not found`);
          }

          if (
            params.expectedRevision !== undefined &&
            getSubmissionRevision(liveSub) !== params.expectedRevision
          ) {
            throw new SubmissionConflictError(liveSub, getSubmissionLastActorName(liveSub));
          }

          return prepareModerationAction({
            existing: liveSub,
            reviewer: params.reviewer,
            newStatus: params.newStatus,
            feedback: params.feedback,
            completionTimePolicy: params.completionTimePolicy,
            completedAtOverride: params.completedAtOverride,
            contributingPlayerIds: params.contributingPlayerIds,
            contributingPlayers: params.contributingPlayers,
            archive: params.archive,
            now,
          });
        }
      );

      await syncTeamProgress(params.eventId, updated.teamId);
      return updated;
    },

    async recalculateTeamProgress(eventId: string, teamId: string): Promise<TeamProgress> {
      return syncTeamProgress(eventId, teamId);
    },

    async recalculateAllEventProgress(eventId: string): Promise<void> {
      const teamIds = await store.listTeamIds(eventId);
      if (teamIds.length === 0) {
        return;
      }

      const [scoringContext, allActiveSubmissions] = await Promise.all([
        store.getBoardScoringContext(eventId),
        store.listActiveSubmissions(eventId),
      ]);

      const submissionsByTeam = new Map<string, Submission[]>();
      for (const sub of allActiveSubmissions) {
        const list = submissionsByTeam.get(sub.teamId);
        if (list) {
          list.push(sub);
        } else {
          submissionsByTeam.set(sub.teamId, [sub]);
        }
      }

      const updatedAt = getNow();
      const progressList = teamIds.map((teamId) =>
        buildTeamProgress({
          teamId,
          submissions: submissionsByTeam.get(teamId) ?? [],
          tiles: scoringContext.tiles,
          rules: {
            scoreOnVerifiedOnly: scoringContext.scoreOnVerifiedOnly,
            scoringMode: scoringContext.scoringMode,
            boards: scoringContext.boards,
            boardUnlockOnVerifiedOnly: scoringContext.boardUnlockOnVerifiedOnly,
            raceFinishConditions: scoringContext.raceFinishConditions,
          },
          adjustments: scoringContext.adjustments,
          updatedAt,
        })
      );

      await store.saveTeamProgress(eventId, progressList);
    },
  };
}

// ============================================================================
// In-Memory Submission Store Adapter (Testing)
// ============================================================================

export type BeforeTransactionHook = (context: {
  eventId: string;
  targetDocId: string | null;
}) => void | Promise<void>;

export interface SubmissionReadCounts {
  findActiveTeamTileSubmission: number;
  transactionReads: number;
  listActiveTeamSubmissions: number;
  listAllActiveEventSubmissions: number;
  boardScoringContext: number;
  listTeamIds: number;
  progressBatchWrites: number;
  progressDocsWritten: number;
}

export interface InMemorySubmissionStoreInitial {
  submissions?: Submission[];
  teamIdsByEvent?: Record<string, string[]>;
  scoringContextByEvent?: Record<string, BoardScoringContext>;
  progressByEvent?: Record<string, TeamProgress[]>;
  onBeforeTransaction?: BeforeTransactionHook;
}

export interface InMemorySubmissionStore extends SubmissionStore {
  submissions: Map<string, Submission>;
  teamIdsByEvent: Map<string, string[]>;
  scoringContextByEvent: Map<string, BoardScoringContext>;
  progress: Map<string, TeamProgress>;
  readCounts: SubmissionReadCounts;
  setBeforeTransactionHook(hook: BeforeTransactionHook | null): void;
  getProgress(eventId: string, teamId: string): TeamProgress | null;
  getSubmission(eventId: string, submissionId: string): Submission | null;
  resetReadCounts(): void;
}

function cloneValue<T>(value: T): T {
  return structuredClone(value);
}

function eventSubKey(eventId: string, docId: string): string {
  return `${eventId}::${docId}`;
}

export function createInMemorySubmissionStore(
  initial?: InMemorySubmissionStoreInitial
): InMemorySubmissionStore {
  const submissions = new Map<string, Submission>();
  for (const sub of initial?.submissions ?? []) {
    submissions.set(eventSubKey(sub.eventId, sub.id), cloneValue(sub));
  }

  const teamIdsByEvent = new Map<string, string[]>();
  for (const [eventId, ids] of Object.entries(initial?.teamIdsByEvent ?? {})) {
    teamIdsByEvent.set(eventId, [...ids]);
  }

  const scoringContextByEvent = new Map<string, BoardScoringContext>();
  for (const [eventId, ctx] of Object.entries(initial?.scoringContextByEvent ?? {})) {
    scoringContextByEvent.set(eventId, cloneValue(ctx));
  }

  const progress = new Map<string, TeamProgress>();
  for (const [eventId, list] of Object.entries(initial?.progressByEvent ?? {})) {
    for (const entry of list) {
      progress.set(eventSubKey(eventId, entry.teamId), cloneValue(entry));
    }
  }

  let beforeTxHook: BeforeTransactionHook | null = initial?.onBeforeTransaction ?? null;

  const readCounts: SubmissionReadCounts = {
    findActiveTeamTileSubmission: 0,
    transactionReads: 0,
    listActiveTeamSubmissions: 0,
    listAllActiveEventSubmissions: 0,
    boardScoringContext: 0,
    listTeamIds: 0,
    progressBatchWrites: 0,
    progressDocsWritten: 0,
  };

  return {
    submissions,
    teamIdsByEvent,
    scoringContextByEvent,
    progress,
    readCounts,

    setBeforeTransactionHook(hook) {
      beforeTxHook = hook;
    },

    getProgress(eventId, teamId) {
      const found = progress.get(eventSubKey(eventId, teamId));
      return found ? cloneValue(found) : null;
    },

    getSubmission(eventId, submissionId) {
      const found = submissions.get(eventSubKey(eventId, submissionId));
      return found ? cloneValue(found) : null;
    },

    resetReadCounts() {
      readCounts.findActiveTeamTileSubmission = 0;
      readCounts.transactionReads = 0;
      readCounts.listActiveTeamSubmissions = 0;
      readCounts.listAllActiveEventSubmissions = 0;
      readCounts.boardScoringContext = 0;
      readCounts.listTeamIds = 0;
      readCounts.progressBatchWrites = 0;
      readCounts.progressDocsWritten = 0;
    },

    async findActiveTeamTileSubmission(eventId, teamId, tileId) {
      readCounts.findActiveTeamTileSubmission += 1;
      const matches = Array.from(submissions.values())
        .filter(
          (sub) =>
            sub.eventId === eventId &&
            sub.teamId === teamId &&
            sub.tileId === tileId &&
            !sub.isArchived
        )
        .sort((a, b) => b.submittedAt - a.submittedAt);

      return matches.length > 0 ? cloneValue(matches[0]) : null;
    },

    async transactSubmission(eventId, targetDocId, compute) {
      if (beforeTxHook) {
        await beforeTxHook({ eventId, targetDocId });
      }
      readCounts.transactionReads += 1;
      const liveSub = targetDocId
        ? submissions.get(eventSubKey(eventId, targetDocId)) ?? null
        : null;
      const next = compute(liveSub ? cloneValue(liveSub) : null);
      submissions.set(eventSubKey(eventId, next.id), cloneValue(next));
      return cloneValue(next);
    },

    async listActiveSubmissions(eventId, teamId) {
      if (teamId !== undefined) {
        readCounts.listActiveTeamSubmissions += 1;
      } else {
        readCounts.listAllActiveEventSubmissions += 1;
      }
      return Array.from(submissions.values())
        .filter(
          (sub) =>
            sub.eventId === eventId &&
            !sub.isArchived &&
            (teamId === undefined || sub.teamId === teamId)
        )
        .map((sub) => cloneValue(sub));
    },

    async getBoardScoringContext(eventId) {
      readCounts.boardScoringContext += 1;
      const ctx = scoringContextByEvent.get(eventId);
      if (!ctx) {
        return { tiles: {}, scoreOnVerifiedOnly: true };
      }
      return cloneValue(ctx);
    },

    async listTeamIds(eventId) {
      readCounts.listTeamIds += 1;
      return [...(teamIdsByEvent.get(eventId) ?? [])];
    },

    async saveTeamProgress(eventId, progressList) {
      if (progressList.length === 0) return;
      readCounts.progressBatchWrites += 1;
      readCounts.progressDocsWritten += progressList.length;
      for (const entry of progressList) {
        progress.set(eventSubKey(eventId, entry.teamId), cloneValue(entry));
      }
    },
  };
}

// ============================================================================
// Pure Live Revision Guard State Machine
// ============================================================================

export type LiveSubmissionGuardMode = 'allow_empty' | 'require_existing';

export type LiveSubmissionHydrationKind = 'none' | 'initial' | 'refresh';

export interface LiveSubmissionConflict {
  submission: Submission | null;
  actorName: string;
  isRemoteRemoved: boolean;
}

export interface LiveSubmissionGuardState {
  entityKey: string | null;
  mode: LiveSubmissionGuardMode;
  hydrated: boolean;
  loadedSubmission: Submission | null;
  loadedRevision: string;
  isDirty: boolean;
  remoteConflict: LiveSubmissionConflict | null;
  isRemotelyRemoved: boolean;
  hydrationVersion: number;
  lastHydrationKind: LiveSubmissionHydrationKind;
}

export type LiveSubmissionGuardAction =
  | { type: 'reset'; entityKey?: string | null }
  | { type: 'receive_snapshot'; entityKey: string; submission: Submission | null }
  | { type: 'receive_fallback_snapshot'; entityKey: string; submission: Submission | null }
  | { type: 'mark_dirty' }
  | { type: 'save_conflict'; latestSubmission: Submission | null; actorName?: string }
  | { type: 'accept_remote' }
  | { type: 'commit_saved'; submission: Submission };

export function createInitialLiveSubmissionGuardState(
  mode: LiveSubmissionGuardMode = 'allow_empty'
): LiveSubmissionGuardState {
  return {
    entityKey: null,
    mode,
    hydrated: false,
    loadedSubmission: null,
    loadedRevision: 'none',
    isDirty: false,
    remoteConflict: null,
    isRemotelyRemoved: false,
    hydrationVersion: 0,
    lastHydrationKind: 'none',
  };
}

function hydrateGuardState(
  state: LiveSubmissionGuardState,
  entityKey: string,
  submission: Submission | null,
  kind: 'initial' | 'refresh'
): LiveSubmissionGuardState {
  return {
    ...state,
    entityKey,
    hydrated: true,
    loadedSubmission: submission,
    loadedRevision: getSubmissionRevision(submission),
    isDirty: false,
    remoteConflict: null,
    isRemotelyRemoved: false,
    hydrationVersion: state.hydrationVersion + 1,
    lastHydrationKind: kind,
  };
}

export function reduceLiveSubmissionGuard(
  state: LiveSubmissionGuardState,
  action: LiveSubmissionGuardAction
): LiveSubmissionGuardState {
  switch (action.type) {
    case 'reset': {
      return {
        ...createInitialLiveSubmissionGuardState(state.mode),
        entityKey: action.entityKey ?? null,
        hydrationVersion: state.hydrationVersion,
      };
    }

    case 'receive_fallback_snapshot': {
      if (state.hydrated && state.entityKey === action.entityKey) {
        return state;
      }
      return hydrateGuardState(state, action.entityKey, action.submission, 'initial');
    }

    case 'receive_snapshot': {
      if (!state.hydrated || state.entityKey !== action.entityKey) {
        if (state.mode === 'require_existing' && action.submission === null) {
          return {
            ...createInitialLiveSubmissionGuardState(state.mode),
            entityKey: action.entityKey,
            hydrationVersion: state.hydrationVersion,
          };
        }
        return hydrateGuardState(state, action.entityKey, action.submission, 'initial');
      }

      if (
        state.mode === 'require_existing' &&
        (action.submission === null || action.submission.isArchived)
      ) {
        const actorName = state.remoteConflict?.isRemoteRemoved
          ? state.remoteConflict.actorName
          : action.submission
            ? getSubmissionLastActorName(action.submission)
            : 'another moderator';
        return {
          ...state,
          isRemotelyRemoved: true,
          remoteConflict: {
            submission: action.submission,
            actorName,
            isRemoteRemoved: true,
          },
        };
      }

      const incomingRev = getSubmissionRevision(action.submission);
      if (incomingRev === state.loadedRevision) {
        return state;
      }

      if (!state.isDirty) {
        return hydrateGuardState(state, action.entityKey, action.submission, 'refresh');
      }

      return {
        ...state,
        remoteConflict: {
          submission: action.submission,
          actorName: getSubmissionLastActorName(action.submission),
          isRemoteRemoved: action.submission === null || action.submission.isArchived,
        },
      };
    }

    case 'mark_dirty': {
      if (state.isDirty) return state;
      return { ...state, isDirty: true };
    }

    case 'save_conflict': {
      const isRemoved =
        action.latestSubmission === null || action.latestSubmission.isArchived;
      return {
        ...state,
        isRemotelyRemoved:
          state.mode === 'require_existing' && isRemoved ? true : state.isRemotelyRemoved,
        remoteConflict: {
          submission: action.latestSubmission,
          actorName: action.actorName || getSubmissionLastActorName(action.latestSubmission),
          isRemoteRemoved: isRemoved,
        },
      };
    }

    case 'accept_remote': {
      if (!state.remoteConflict) return state;
      if (state.mode === 'require_existing' && state.remoteConflict.isRemoteRemoved) {
        return state;
      }
      return hydrateGuardState(
        state,
        state.entityKey ?? '',
        state.remoteConflict.submission,
        'refresh'
      );
    }

    case 'commit_saved': {
      return hydrateGuardState(
        state,
        state.entityKey ?? action.submission.id,
        action.submission,
        'refresh'
      );
    }
  }
}
