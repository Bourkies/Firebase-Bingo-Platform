import {
  getDoc,
  getDocs,
  query,
  runTransaction,
  setDoc,
  where,
  type Unsubscribe,
  type WriteBatch,
} from 'firebase/firestore';
import { db } from '../firebase';
import {
  adjustmentsCollectionRef,
  eventMemberDocRef,
  eventMembersCollectionRef,
  eventMetaDocRef,
  submissionsCollectionRef,
  teamDocRef,
  teamsCollectionRef,
  userDocRef,
  usersCollectionRef,
} from '../converters';
import { buildResetPlanBatchOps } from './progressReset';
import {
  createRosterService,
  type RosterStore,
  type RosterTransaction,
} from '../../domain/roster';
import type { EventMember, UserProfile } from '../../types';
import { commitInChunks, log, observeQuery } from './shared';

export async function getUserProfile(discordIdOrUid: string): Promise<UserProfile | null> {
  const ref = userDocRef(discordIdOrUid);
  const snap = await getDoc(ref);
  log.debug(`getUserProfile [${discordIdOrUid}] exists:`, snap.exists());
  return snap.exists() ? snap.data() : null;
}

export async function listAllUsers(): Promise<UserProfile[]> {
  const snap = await getDocs(usersCollectionRef());
  return snap.docs.map((d) => d.data());
}

export function subscribeEventMembers(
  eventId: string,
  onUpdate: (members: EventMember[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  return observeQuery(
    eventMembersCollectionRef(eventId),
    (snap) => snap.docs.map((d) => d.data()),
    onUpdate,
    {
      onError,
      errorMessage: `Error listening to event members [${eventId}]:`,
    }
  );
}

const firestoreRosterStore: RosterStore = {
  getUserProfile,

  async saveUserProfile(user) {
    await setDoc(userDocRef(user.uid), user);
    log.info(`Created pre-join user stub [${user.uid}]`);
  },

  async listTeamIds(eventId) {
    const snap = await getDocs(teamsCollectionRef(eventId));
    return snap.docs.map((d) => d.id);
  },

  runTransaction(fn) {
    return runTransaction(db, async (tx) => {
      const adapterTx: RosterTransaction = {
        async getMember(eventId, uid) {
          const snap = await tx.get(eventMemberDocRef(eventId, uid));
          return snap.exists() ? snap.data() : null;
        },
        setMember(eventId, member) {
          tx.set(eventMemberDocRef(eventId, member.uid), member);
        },
        deleteMember(eventId, uid) {
          tx.delete(eventMemberDocRef(eventId, uid));
        },
        async getTeam(eventId, teamId) {
          const snap = await tx.get(teamDocRef(eventId, teamId));
          return snap.exists() ? snap.data() : null;
        },
        setTeam(eventId, team) {
          tx.set(teamDocRef(eventId, team.id), team);
        },
      };
      return fn(adapterTx);
    });
  },

  async getEventStatus(eventId) {
    const snap = await getDoc(eventMetaDocRef(eventId));
    return snap.exists() ? snap.data().status : 'active';
  },

  async listTeamMemberUids(eventId, teamId) {
    const snap = await getDocs(
      query(eventMembersCollectionRef(eventId), where('teamId', '==', teamId))
    );
    return snap.docs.map((d) => d.id);
  },

  async listTeamSubmissions(eventId, teamId) {
    const snap = await getDocs(
      query(submissionsCollectionRef(eventId), where('teamId', '==', teamId))
    );
    return snap.docs.map((d) => d.data());
  },

  async listTeamAdjustments(eventId, teamId) {
    const snap = await getDocs(
      query(adjustmentsCollectionRef(eventId), where('teamId', '==', teamId))
    );
    return snap.docs.map((d) => d.data());
  },

  async commitTeamDeletion(eventId, teamId, { memberUids, resetPlan, now }) {
    const ops: Array<(batch: WriteBatch) => void> = [];

    for (const uid of memberUids) {
      ops.push((batch) =>
        batch.update(eventMemberDocRef(eventId, uid), {
          teamId: null,
          isCaptain: false,
          updatedAt: now,
        })
      );
    }

    ops.push(...buildResetPlanBatchOps(eventId, resetPlan));
    ops.push((batch) => batch.delete(teamDocRef(eventId, teamId)));

    await commitInChunks(ops);
  },
};

const rosterService = createRosterService(firestoreRosterStore);

export const preRegisterAndAssignMember = rosterService.preRegisterAndAssignMember;
export const assignUserToTeam = rosterService.assignUserToTeam;
export const removeUserFromTeam = rosterService.removeUserFromTeam;
export const removeMemberFromEvent = rosterService.removeMemberFromEvent;
export const updateEventMemberRole = rosterService.updateEventMemberRole;
export const updateEventMemberIdentity = rosterService.updateEventMemberIdentity;
export const createTeam = rosterService.createTeam;
export const updateTeamBranding = rosterService.updateTeamBranding;
export const deleteTeam = rosterService.deleteTeam;
