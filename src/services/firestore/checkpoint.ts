import {
  documentId,
  getDocs,
  query,
  where,
  type WriteBatch,
} from 'firebase/firestore';
import {
  adjustmentDocRef,
  adjustmentsCollectionRef,
  boardsCollectionRef,
  eventMemberDocRef,
  eventMembersCollectionRef,
  submissionDocRef,
  submissionsCollectionRef,
  teamAccessCollectionRef,
  teamAccessDocRef,
  teamDocRef,
  teamProgressDocRef,
  teamsCollectionRef,
  userDocRef,
  usersCollectionRef,
} from '../converters';
import type { UserProfile } from '../../types';
import {
  resolveCheckpointReadRequirements,
  type CheckpointImportPlan,
  type CheckpointLegacyUser,
  type CheckpointPersistenceAdapter,
  type CheckpointSectionKey,
  type CheckpointTargetState,
  type EventExportSnapshot,
} from '../../domain/eventCheckpoint';
import type { BoardCanvasMeta } from '../../domain/boardEditor';
import { firestoreBoardPersistence } from './board';
import { buildAdjustmentRevokeBatchOp } from './progressReset';
import { recalculateAllEventProgress } from './submission';
import { commitInChunks, log } from './shared';

const FIRESTORE_IN_QUERY_LIMIT = 30;

function isLegacyUid(uid: string | null | undefined): uid is string {
  return Boolean(uid && uid.startsWith('legacy_'));
}

async function fetchUsersByUidsChunked(uids: string[]): Promise<UserProfile[]> {
  const uniqueUids = Array.from(new Set(uids.filter(Boolean)));
  if (uniqueUids.length === 0) return [];

  const chunks: string[][] = [];
  for (let i = 0; i < uniqueUids.length; i += FIRESTORE_IN_QUERY_LIMIT) {
    chunks.push(uniqueUids.slice(i, i + FIRESTORE_IN_QUERY_LIMIT));
  }

  const results = await Promise.all(
    chunks.map(async (chunk) => {
      try {
        const snap = await getDocs(
          query(usersCollectionRef(), where(documentId(), 'in', chunk))
        );
        return snap.docs.map((d) => d.data());
      } catch (err) {
        log.debug(`Chunked user lookup failed for ${chunk.length} uid(s):`, err);
        return [] as UserProfile[];
      }
    })
  );

  return results.flat();
}

async function readEventSnapshot(
  eventId: string,
  sections: CheckpointSectionKey[]
): Promise<EventExportSnapshot> {
  const set = new Set(sections);
  const snapshot: EventExportSnapshot = {};

  const tasks: Promise<void>[] = [];

  if (set.has('boards')) {
    tasks.push(
      getDocs(boardsCollectionRef(eventId)).then((snap) => {
        const meta: Record<string, BoardCanvasMeta> = {};
        for (const docSnap of snap.docs) {
          const d = docSnap.data();
          meta[d.id] = {
            boardImageUrl: d.boardImageUrl ?? null,
            boardImageLowResUrl: d.boardImageLowResUrl ?? null,
            canvasBackgroundColor: d.canvasBackgroundColor ?? null,
            virtualWidth: d.virtualWidth || 3000,
            virtualHeight: d.virtualHeight || 2000,
          };
        }
        if (Object.keys(meta).length > 0) {
          snapshot.boardMetaById = meta;
        }
      })
    );
  }

  if (set.has('teams')) {
    tasks.push(
      getDocs(teamsCollectionRef(eventId)).then((snap) => {
        snapshot.teams = snap.docs.map((d) => d.data());
      })
    );
  }

  if (set.has('members')) {
    tasks.push(
      getDocs(eventMembersCollectionRef(eventId)).then((snap) => {
        snapshot.members = snap.docs.map((d) => d.data());
      })
    );
  }

  if (set.has('progress')) {
    tasks.push(
      getDocs(submissionsCollectionRef(eventId)).then((snap) => {
        snapshot.submissions = snap.docs.map((d) => d.data());
      })
    );
    tasks.push(
      getDocs(adjustmentsCollectionRef(eventId)).then((snap) => {
        snapshot.adjustments = snap.docs.map((d) => d.data());
      })
    );
    tasks.push(
      getDocs(teamAccessCollectionRef(eventId)).then((snap) => {
        snapshot.teamAccessDocs = snap.docs.map((d) => d.data());
      })
    );
  }

  await Promise.all(tasks);

  // Targeted lookup for any legacy_* user profiles referenced by members/submissions
  if (set.has('members') || set.has('progress')) {
    const legacyUids = new Set<string>();
    for (const m of snapshot.members ?? []) {
      if (isLegacyUid(m.uid)) legacyUids.add(m.uid);
    }
    for (const s of snapshot.submissions ?? []) {
      if (isLegacyUid(s.submittedBy.uid)) legacyUids.add(s.submittedBy.uid);
      else if (isLegacyUid(s.submittedBy.discordId)) legacyUids.add(s.submittedBy.discordId);
      for (const pid of s.contributingPlayerIds ?? []) {
        if (isLegacyUid(pid)) legacyUids.add(pid);
      }
    }

    if (legacyUids.size > 0) {
      const fetchedUsers = await fetchUsersByUidsChunked(Array.from(legacyUids));
      const legacyUsers: CheckpointLegacyUser[] = [];
      for (const u of fetchedUsers) {
        if (u.isLegacyAccount) {
          legacyUsers.push({
            uid: u.uid,
            discordId: u.discordId,
            displayName: u.displayName,
            isLegacyAccount: true,
          });
        }
      }
      if (legacyUsers.length > 0) {
        snapshot.legacyUsers = legacyUsers;
      }
    }
  }

  return snapshot;
}

async function readTargetState(
  eventId: string,
  params: {
    sections: CheckpointSectionKey[];
    candidateUserUids: string[];
  }
): Promise<CheckpointTargetState> {
  const { needTeams, needMembers, needProgress, needCandidateUids } =
    resolveCheckpointReadRequirements(params.sections);

  const existingUsersByUid = new Map<
    string,
    Pick<UserProfile, 'uid' | 'hasLoggedIn' | 'isLegacyAccount'>
  >();

  const state: CheckpointTargetState = {
    teams: [],
    members: [],
    submissions: [],
    adjustments: [],
    teamAccessDocs: [],
    existingUserUids: new Set<string>(),
    existingUsersByUid,
  };

  const tasks: Promise<void>[] = [];

  if (needTeams) {
    tasks.push(
      getDocs(teamsCollectionRef(eventId)).then((snap) => {
        state.teams = snap.docs.map((d) => d.data());
      })
    );
  }

  if (needMembers) {
    tasks.push(
      getDocs(eventMembersCollectionRef(eventId)).then((snap) => {
        state.members = snap.docs.map((d) => d.data());
      })
    );
  }

  if (needProgress) {
    tasks.push(
      getDocs(submissionsCollectionRef(eventId)).then((snap) => {
        state.submissions = snap.docs.map((d) => d.data());
      })
    );
    tasks.push(
      getDocs(adjustmentsCollectionRef(eventId)).then((snap) => {
        state.adjustments = snap.docs.map((d) => d.data());
      })
    );
    tasks.push(
      getDocs(teamAccessCollectionRef(eventId)).then((snap) => {
        state.teamAccessDocs = snap.docs.map((d) => d.data());
      })
    );
  }

  await Promise.all(tasks);

  if (needCandidateUids) {
    const uidsToFetch = new Set<string>(params.candidateUserUids);
    if (needMembers) {
      for (const m of state.members) {
        if (m.uid) uidsToFetch.add(m.uid);
      }
    }
    if (uidsToFetch.size > 0) {
      const users = await fetchUsersByUidsChunked(Array.from(uidsToFetch));
      for (const u of users) {
        state.existingUserUids.add(u.uid);
        existingUsersByUid.set(u.uid, {
          uid: u.uid,
          hasLoggedIn: u.hasLoggedIn,
          isLegacyAccount: u.isLegacyAccount,
        });
      }
    }
  }

  return state;
}

async function applyCheckpointPlan(
  eventId: string,
  plan: CheckpointImportPlan
): Promise<void> {
  // Phase 1: creates & upserts (new global user stubs, teams, members, submissions,
  // un-revoked adjustments, and teamAccess manual overrides).
  const phase1Ops: Array<(batch: WriteBatch) => void> = [];

  for (const user of plan.usersToCreate) {
    phase1Ops.push((batch) => batch.set(userDocRef(user.uid), user));
  }
  for (const team of plan.teamsToUpsert) {
    phase1Ops.push((batch) => batch.set(teamDocRef(eventId, team.id), team));
  }
  for (const member of plan.membersToUpsert) {
    phase1Ops.push((batch) => batch.set(eventMemberDocRef(eventId, member.uid), member));
  }
  for (const sub of plan.submissionsToUpsert) {
    phase1Ops.push((batch) => batch.set(submissionDocRef(eventId, sub.id), sub));
  }
  for (const adj of plan.adjustmentsToCreate) {
    phase1Ops.push((batch) => batch.set(adjustmentDocRef(eventId, adj.id), adj));
  }
  for (const access of plan.teamAccessToUpsert) {
    phase1Ops.push((batch) => batch.set(teamAccessDocRef(eventId, access.teamId), access));
  }

  if (phase1Ops.length > 0) {
    await commitInChunks(phase1Ops);
  }

  // Phase 2: revoke patches for adjustments (must run AFTER Phase 1 create so
  // firestore.rules sees isRevoked: false on create and immutable core fields on update).
  if (plan.adjustmentsToRevoke.length > 0) {
    const phase2Ops = plan.adjustmentsToRevoke.map((patch) =>
      buildAdjustmentRevokeBatchOp(eventId, patch)
    );
    await commitInChunks(phase2Ops);
  }

  // Phase 3: deletes (Replace mode extras + deleted teams' progress & teamAccess docs).
  const phase3Ops: Array<(batch: WriteBatch) => void> = [];

  for (const subId of plan.submissionIdsToDelete) {
    phase3Ops.push((batch) => batch.delete(submissionDocRef(eventId, subId)));
  }
  for (const adjId of plan.adjustmentIdsToDelete) {
    phase3Ops.push((batch) => batch.delete(adjustmentDocRef(eventId, adjId)));
  }
  for (const uid of plan.memberUidsToDelete) {
    phase3Ops.push((batch) => batch.delete(eventMemberDocRef(eventId, uid)));
  }
  for (const teamId of plan.teamIdsToDelete) {
    phase3Ops.push((batch) => batch.delete(teamDocRef(eventId, teamId)));
  }
  for (const teamId of plan.deletedTeamProgressAndAccessIds) {
    phase3Ops.push((batch) => batch.delete(teamProgressDocRef(eventId, teamId)));
    phase3Ops.push((batch) => batch.delete(teamAccessDocRef(eventId, teamId)));
  }

  if (phase3Ops.length > 0) {
    await commitInChunks(phase3Ops);
  }

  log.info(
    `Applied checkpoint plan [${eventId}]: p1=${phase1Ops.length} p2=${plan.adjustmentsToRevoke.length} p3=${phase3Ops.length}`
  );
}

export const firestoreCheckpointPersistence: CheckpointPersistenceAdapter = {
  saveBoard: firestoreBoardPersistence.saveBoard,
  readEventSnapshot,
  readTargetState,
  applyCheckpointPlan,
  recalculateEventProgress: recalculateAllEventProgress,
};
