import type {
  EvidenceItem,
  Submission,
  SubmissionChange,
  SubmissionReviewer,
  SubmissionStatus,
  TeamDefinition,
  TeamRosterMember,
  TileDefinition,
  TileProgressStatus,
} from '../types';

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

export function validateSubmissionEvidence(
  items: EvidenceItem[],
  targetStatus: 'partially_complete' | 'submitted'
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
      try {
        const parsed = new URL(item.url);
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
          return {
            ok: false,
            error: `Invalid URL format: "${item.url}". Must start with http:// or https://`,
          };
        }
      } catch {
        return {
          ok: false,
          error: `Invalid URL format: "${item.url}". Must start with http:// or https://`,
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
  if (!url) return false;
  return Boolean(
    url.match(/\.(jpeg|jpg|gif|png|webp)($|\?)/i) ||
      url.includes('imgur.com') ||
      url.includes('gyazo.com') ||
      url.includes('discordapp.com') ||
      url.includes('postimg.cc')
  );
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

export function canEditTeamSubmission(params: {
  isArchived: boolean;
  isOffline: boolean;
  status: TileProgressStatus;
  isAuthenticated: boolean;
  isMyTeam: boolean;
  isMod: boolean;
  isGodView: boolean;
}): boolean {
  const { isArchived, isOffline, status, isAuthenticated, isMyTeam, isMod, isGodView } = params;
  return (
    !isArchived &&
    !isOffline &&
    status !== 'verified' &&
    isAuthenticated &&
    (isMyTeam || (isMod && isGodView))
  );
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

  const evidenceResult = validateSubmissionEvidence(params.evidence, targetStatus);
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
    notes: params.notes || undefined,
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
  if (params.newStatus === undefined) {
    // Same-status admin edit (e.g. contributor edits) or archive preserves completedAt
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
    notes: nextFeedback || undefined,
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
