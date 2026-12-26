import type {
  EventStatus,
  ScoreAdjustment,
  Submission,
  SubmissionHistoryEntry,
} from '../types';

export type ResetCleanupMode = 'archive' | 'hard_delete';

export interface ResetActor {
  uid: string;
  discordId: string;
  displayName: string;
}

export interface SubmissionArchivePatch {
  id: string;
  history: SubmissionHistoryEntry[];
}

export interface AdjustmentRevokePatch {
  id: string;
  revokedAt: number;
  revokedByUid: string;
  revokedByName: string;
  revokeReason: string;
}

export interface ProgressResetWritePlan {
  deleteSubmissionIds: string[];
  archiveSubmissions: SubmissionArchivePatch[];
  deleteAdjustmentIds: string[];
  revokeAdjustments: AdjustmentRevokePatch[];
  deleteProgressTeamIds: string[];
  deleteTeamAccessTeamIds: string[];
  deleteStandingsSummary: boolean;
}

export interface ProgressResetSummary {
  mode: ResetCleanupMode;
  submissionsAffected: number;
  adjustmentsDeleted: number;
  adjustmentsRevoked: number;
  progressCleared: number;
  teamAccessCleared: number;
  standingsCleared: boolean;
}

export interface ProgressResetStore {
  getEventStatus(eventId: string): Promise<EventStatus>;
  listSubmissions(eventId: string, teamId?: string): Promise<Submission[]>;
  listAdjustments(eventId: string, teamId?: string): Promise<ScoreAdjustment[]>;
  listProgressTeamIds(eventId: string): Promise<string[]>;
  listTeamAccessTeamIds(eventId: string): Promise<string[]>;
  applyResetPlan(eventId: string, plan: ProgressResetWritePlan): Promise<void>;
}

const MAX_SUBMISSION_HISTORY = 100;

/**
 * Builds a rule-safe archive patch for a submission (`history.length <= 100`).
 * Never includes `updatedAt` because `firestore.rules` `isValidSubmission` disallows it.
 */
export function buildSubmissionArchivePatch(
  sub: Submission,
  actor: ResetActor,
  action: string,
  reason: string,
  now: number
): SubmissionArchivePatch {
  const entry: SubmissionHistoryEntry = {
    action,
    actorId: actor.discordId || actor.uid,
    actorName: actor.displayName,
    timestamp: now,
    notes: reason,
    changes: [
      {
        field: 'isArchived',
        from: 'false',
        to: 'true',
      },
    ],
  };

  const combined = [...(sub.history || []), entry];
  const history =
    combined.length > MAX_SUBMISSION_HISTORY
      ? combined.slice(combined.length - MAX_SUBMISSION_HISTORY)
      : combined;

  return { id: sub.id, history };
}

export function planTeamProgressReset(params: {
  teamId: string;
  eventStatus: EventStatus;
  mode: ResetCleanupMode;
  actor: ResetActor;
  submissions: Submission[];
  adjustments: ScoreAdjustment[];
  reason?: string;
  now?: number;
}): ProgressResetWritePlan {
  const { teamId, eventStatus, mode, actor } = params;
  if (eventStatus === 'archived') {
    throw new Error('Cannot reset team progress on an archived event.');
  }

  const now = params.now ?? Date.now();
  const reason = params.reason?.trim() || 'Team progress reset by Event Admin.';
  const teamSubs = params.submissions.filter((s) => s.teamId === teamId);
  const teamAdjs = params.adjustments.filter((a) => a.teamId === teamId);

  const deleteSubmissionIds: string[] = [];
  const archiveSubmissions: SubmissionArchivePatch[] = [];
  const deleteAdjustmentIds: string[] = [];
  const revokeAdjustments: AdjustmentRevokePatch[] = [];

  if (mode === 'hard_delete') {
    for (const sub of teamSubs) {
      deleteSubmissionIds.push(sub.id);
    }
    // Preserve live audit records on active events: hard-delete adjustments only in Draft.
    if (eventStatus === 'draft') {
      for (const adj of teamAdjs) {
        deleteAdjustmentIds.push(adj.id);
      }
    } else {
      for (const adj of teamAdjs) {
        if (!adj.isRevoked) {
          revokeAdjustments.push({
            id: adj.id,
            revokedAt: now,
            revokedByUid: actor.uid,
            revokedByName: actor.displayName,
            revokeReason: reason,
          });
        }
      }
    }
  } else {
    for (const sub of teamSubs) {
      if (!sub.isArchived) {
        archiveSubmissions.push(
          buildSubmissionArchivePatch(sub, actor, 'Archived (Team Reset)', reason, now)
        );
      }
    }
    for (const adj of teamAdjs) {
      if (!adj.isRevoked) {
        revokeAdjustments.push({
          id: adj.id,
          revokedAt: now,
          revokedByUid: actor.uid,
          revokedByName: actor.displayName,
          revokeReason: reason,
        });
      }
    }
  }

  return {
    deleteSubmissionIds,
    archiveSubmissions,
    deleteAdjustmentIds,
    revokeAdjustments,
    deleteProgressTeamIds: [teamId],
    deleteTeamAccessTeamIds: [teamId],
    deleteStandingsSummary: false,
  };
}

export function planEventProgressReset(params: {
  eventStatus: EventStatus;
  mode: ResetCleanupMode;
  actor: ResetActor;
  submissions: Submission[];
  adjustments: ScoreAdjustment[];
  progressTeamIds: string[];
  teamAccessTeamIds: string[];
  reason?: string;
  now?: number;
}): ProgressResetWritePlan {
  const { eventStatus, mode, actor } = params;
  if (eventStatus !== 'draft') {
    throw new Error(
      'Whole-event progress reset is only allowed while the event is in Draft status.'
    );
  }

  const now = params.now ?? Date.now();
  const reason = params.reason?.trim() || 'Draft event progress reset by Event Admin.';

  const deleteSubmissionIds: string[] = [];
  const archiveSubmissions: SubmissionArchivePatch[] = [];
  const deleteAdjustmentIds: string[] = [];
  const revokeAdjustments: AdjustmentRevokePatch[] = [];

  if (mode === 'hard_delete') {
    for (const sub of params.submissions) {
      deleteSubmissionIds.push(sub.id);
    }
    for (const adj of params.adjustments) {
      deleteAdjustmentIds.push(adj.id);
    }
  } else {
    for (const sub of params.submissions) {
      if (!sub.isArchived) {
        archiveSubmissions.push(
          buildSubmissionArchivePatch(sub, actor, 'Archived (Draft Reset)', reason, now)
        );
      }
    }
    for (const adj of params.adjustments) {
      if (!adj.isRevoked) {
        revokeAdjustments.push({
          id: adj.id,
          revokedAt: now,
          revokedByUid: actor.uid,
          revokedByName: actor.displayName,
          revokeReason: reason,
        });
      }
    }
  }

  return {
    deleteSubmissionIds,
    archiveSubmissions,
    deleteAdjustmentIds,
    revokeAdjustments,
    deleteProgressTeamIds: Array.from(new Set(params.progressTeamIds)),
    deleteTeamAccessTeamIds: Array.from(new Set(params.teamAccessTeamIds)),
    deleteStandingsSummary: true,
  };
}

function summarizePlan(mode: ResetCleanupMode, plan: ProgressResetWritePlan): ProgressResetSummary {
  return {
    mode,
    submissionsAffected: plan.deleteSubmissionIds.length + plan.archiveSubmissions.length,
    adjustmentsDeleted: plan.deleteAdjustmentIds.length,
    adjustmentsRevoked: plan.revokeAdjustments.length,
    progressCleared: plan.deleteProgressTeamIds.length,
    teamAccessCleared: plan.deleteTeamAccessTeamIds.length,
    standingsCleared: plan.deleteStandingsSummary,
  };
}

export interface ResetTeamProgressParams {
  eventId: string;
  teamId: string;
  mode: ResetCleanupMode;
  actor: ResetActor;
  reason?: string;
}

export interface ResetEventProgressParams {
  eventId: string;
  mode: ResetCleanupMode;
  actor: ResetActor;
  reason?: string;
}

export interface ProgressResetService {
  resetTeamProgress(params: ResetTeamProgressParams): Promise<ProgressResetSummary>;
  resetEventProgress(params: ResetEventProgressParams): Promise<ProgressResetSummary>;
}

export function createProgressResetService(
  store: ProgressResetStore,
  nowFn: () => number = () => Date.now()
): ProgressResetService {
  return {
    async resetTeamProgress(params) {
      const [eventStatus, submissions, adjustments] = await Promise.all([
        store.getEventStatus(params.eventId),
        store.listSubmissions(params.eventId, params.teamId),
        store.listAdjustments(params.eventId, params.teamId),
      ]);

      const plan = planTeamProgressReset({
        teamId: params.teamId,
        eventStatus,
        mode: params.mode,
        actor: params.actor,
        submissions,
        adjustments,
        reason: params.reason,
        now: nowFn(),
      });

      await store.applyResetPlan(params.eventId, plan);
      return summarizePlan(params.mode, plan);
    },

    async resetEventProgress(params) {
      const eventStatus = await store.getEventStatus(params.eventId);
      if (eventStatus !== 'draft') {
        throw new Error(
          'Whole-event progress reset is only allowed while the event is in Draft status.'
        );
      }

      const [submissions, adjustments, progressTeamIds, teamAccessTeamIds] = await Promise.all([
        store.listSubmissions(params.eventId),
        store.listAdjustments(params.eventId),
        store.listProgressTeamIds(params.eventId),
        store.listTeamAccessTeamIds(params.eventId),
      ]);

      const plan = planEventProgressReset({
        eventStatus,
        mode: params.mode,
        actor: params.actor,
        submissions,
        adjustments,
        progressTeamIds,
        teamAccessTeamIds,
        reason: params.reason,
        now: nowFn(),
      });

      await store.applyResetPlan(params.eventId, plan);
      return summarizePlan(params.mode, plan);
    },
  };
}

export interface InMemoryProgressResetState {
  eventStatus: EventStatus;
  submissions: Map<string, Submission>;
  adjustments: Map<string, ScoreAdjustment>;
  progressTeamIds: Set<string>;
  teamAccessTeamIds: Set<string>;
  hasStandingsSummary: boolean;
}

export function createInMemoryProgressResetStore(initial?: {
  eventStatus?: EventStatus;
  submissions?: Submission[];
  adjustments?: ScoreAdjustment[];
  progressTeamIds?: string[];
  teamAccessTeamIds?: string[];
  hasStandingsSummary?: boolean;
}): ProgressResetStore & { state: InMemoryProgressResetState } {
  const state: InMemoryProgressResetState = {
    eventStatus: initial?.eventStatus ?? 'draft',
    submissions: new Map((initial?.submissions || []).map((s) => [s.id, { ...s }])),
    adjustments: new Map((initial?.adjustments || []).map((a) => [a.id, { ...a }])),
    progressTeamIds: new Set(initial?.progressTeamIds || []),
    teamAccessTeamIds: new Set(initial?.teamAccessTeamIds || []),
    hasStandingsSummary: Boolean(initial?.hasStandingsSummary),
  };

  return {
    state,
    async getEventStatus() {
      return state.eventStatus;
    },
    async listSubmissions(_eventId, teamId) {
      const all = Array.from(state.submissions.values());
      return teamId ? all.filter((s) => s.teamId === teamId) : all;
    },
    async listAdjustments(_eventId, teamId) {
      const all = Array.from(state.adjustments.values());
      return teamId ? all.filter((a) => a.teamId === teamId) : all;
    },
    async listProgressTeamIds() {
      return Array.from(state.progressTeamIds);
    },
    async listTeamAccessTeamIds() {
      return Array.from(state.teamAccessTeamIds);
    },
    async applyResetPlan(_eventId, plan) {
      for (const id of plan.deleteSubmissionIds) {
        state.submissions.delete(id);
      }
      for (const patch of plan.archiveSubmissions) {
        const cur = state.submissions.get(patch.id);
        if (cur) {
          state.submissions.set(patch.id, {
            ...cur,
            isArchived: true,
            history: patch.history,
          });
        }
      }
      for (const id of plan.deleteAdjustmentIds) {
        state.adjustments.delete(id);
      }
      for (const patch of plan.revokeAdjustments) {
        const cur = state.adjustments.get(patch.id);
        if (cur) {
          state.adjustments.set(patch.id, {
            ...cur,
            isRevoked: true,
            revokedAt: patch.revokedAt,
            revokedByUid: patch.revokedByUid,
            revokedByName: patch.revokedByName,
            revokeReason: patch.revokeReason,
          });
        }
      }
      for (const tid of plan.deleteProgressTeamIds) {
        state.progressTeamIds.delete(tid);
      }
      for (const tid of plan.deleteTeamAccessTeamIds) {
        state.teamAccessTeamIds.delete(tid);
      }
      if (plan.deleteStandingsSummary) {
        state.hasStandingsSummary = false;
      }
    },
  };
}
