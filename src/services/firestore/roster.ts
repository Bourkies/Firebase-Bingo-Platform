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
import { planTeamProgressReset } from '../../domain/progressReset';
import { buildResetPlanBatchOps } from './progressReset';
import {
  buildNewTeam,
  buildPreJoinUserStub,
  createRosterService,
  planMemberIdentityUpdate,
  planRemoveMemberFromTeam,
  planTeamAssignment,
  planTeamBrandingUpdate,
  resolveMemberSnapshot,
  type RosterStoreAdapter,
} from '../../domain/roster';
import { validateTeamColorPair } from '../../domain/teamColors';
import {
  extractDiscordId,
  makeUserUid,
  type EventMember,
  type UserProfile,
} from '../../types';
import { commitInChunks, log, observeQuery } from './shared';

async function getUserProfile(discordIdOrUid: string): Promise<UserProfile | null> {
  const ref = userDocRef(discordIdOrUid);
  const snap = await getDoc(ref);
  log.debug(`getUserProfile [${discordIdOrUid}] exists:`, snap.exists());
  return snap.exists() ? snap.data() : null;
}

export function subscribeUsers(
  onUpdate: (users: UserProfile[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  return observeQuery(
    usersCollectionRef(),
    (snap) => snap.docs.map((d) => d.data()),
    onUpdate,
    {
      onError,
      errorMessage: 'Error listening to users:',
    }
  );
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

type TeamAssignmentPlanInput = Parameters<typeof planTeamAssignment>[0];

interface RunTeamAssignmentParams {
  eventId: string;
  user: UserProfile;
  targetTeamId: string | null;
  isCaptain: boolean;
  eventConfig: TeamAssignmentPlanInput['eventConfig'];
  roleOverride?: TeamAssignmentPlanInput['roleOverride'];
  adminNameOverride?: TeamAssignmentPlanInput['adminNameOverride'];
  forceAdminNameOverride?: TeamAssignmentPlanInput['forceAdminNameOverride'];
}

async function runTeamAssignmentTransaction(
  params: RunTeamAssignmentParams
): Promise<EventMember> {
  const {
    eventId,
    user,
    targetTeamId,
    isCaptain,
    eventConfig,
    roleOverride,
    adminNameOverride,
    forceAdminNameOverride,
  } = params;
  const memberRef = eventMemberDocRef(eventId, user.uid);
  const existingMemberSnap = await getDoc(memberRef);
  const hintOldTeamId = existingMemberSnap.exists() ? existingMemberSnap.data().teamId : null;
  const hintNewTeamSnap = targetTeamId
    ? await getDoc(teamDocRef(eventId, targetTeamId))
    : null;
  const hintPrevCapUid =
    isCaptain && hintNewTeamSnap?.exists() ? hintNewTeamSnap.data().captainId : null;

  return runTransaction(db, async (tx) => {
    const mSnap = await tx.get(memberRef);
    const existingMember = mSnap.exists() ? mSnap.data() : null;
    const oldTeamId = existingMember?.teamId ?? hintOldTeamId ?? null;

    const oldTeam =
      oldTeamId && oldTeamId !== targetTeamId
        ? ((await tx.get(teamDocRef(eventId, oldTeamId))).data() ?? null)
        : null;
    const newTeam = targetTeamId
      ? ((await tx.get(teamDocRef(eventId, targetTeamId))).data() ?? null)
      : null;
    const effectivePrevCapUid = newTeam?.captainId ?? hintPrevCapUid;
    const prevCaptainMember =
      isCaptain && effectivePrevCapUid && effectivePrevCapUid !== user.uid
        ? ((await tx.get(eventMemberDocRef(eventId, effectivePrevCapUid))).data() ?? null)
        : null;

    const plan = planTeamAssignment({
      eventId,
      user,
      existingMember,
      oldTeam,
      newTeam,
      prevCaptainMember,
      targetTeamId,
      isCaptain: Boolean(targetTeamId && isCaptain),
      eventConfig,
      roleOverride,
      adminNameOverride,
      forceAdminNameOverride,
    });

    tx.set(memberRef, plan.nextMember);
    if (plan.nextPrevCaptainMember) {
      tx.set(
        eventMemberDocRef(eventId, plan.nextPrevCaptainMember.uid),
        plan.nextPrevCaptainMember
      );
    }
    if (plan.nextOldTeam) {
      tx.set(teamDocRef(eventId, plan.nextOldTeam.id), plan.nextOldTeam);
    }
    if (plan.nextNewTeam) {
      tx.set(teamDocRef(eventId, plan.nextNewTeam.id), plan.nextNewTeam);
    }

    return plan.nextMember;
  });
}

const firestoreRosterAdapter: RosterStoreAdapter = {
  async preRegisterAndAssignMember(params) {
    const cleanId = extractDiscordId(params.discordId);
    const uid = makeUserUid(cleanId);
    let user = await getUserProfile(uid);
    if (!user) {
      user = buildPreJoinUserStub({
        discordId: cleanId,
        createdForEventId: params.eventId,
      });
      await setDoc(userDocRef(uid), user);
    }

    await runTeamAssignmentTransaction({
      eventId: params.eventId,
      user,
      targetTeamId: params.teamId ?? null,
      isCaptain: Boolean(params.teamId && params.isCaptain),
      eventConfig: params.eventConfig,
      roleOverride: params.role,
      adminNameOverride: params.adminName,
      forceAdminNameOverride: params.forceAdminName,
    });

    log.info(`Pre-registered & assigned [${uid}] in event [${params.eventId}]`);
    return user;
  },

  async assignUserToTeam(params) {
    return runTeamAssignmentTransaction({
      eventId: params.eventId,
      user: params.user,
      targetTeamId: params.teamId,
      isCaptain: Boolean(params.teamId && params.isCaptain),
      eventConfig: params.eventConfig,
    });
  },

  async removeUserFromTeam(eventId, uid) {
    const memberRef = eventMemberDocRef(eventId, uid);
    const existingMemberSnap = await getDoc(memberRef);
    const hintTeamId = existingMemberSnap.exists() ? existingMemberSnap.data().teamId : null;

    await runTransaction(db, async (tx) => {
      const mSnap = await tx.get(memberRef);
      const existingMember = mSnap.exists() ? mSnap.data() : null;
      const effectiveTeamId = existingMember?.teamId ?? hintTeamId ?? null;
      const team = effectiveTeamId
        ? ((await tx.get(teamDocRef(eventId, effectiveTeamId))).data() ?? null)
        : null;

      const plan = planRemoveMemberFromTeam({ uid, existingMember, team });
      if (plan.nextMember) {
        tx.set(memberRef, plan.nextMember);
      }
      if (plan.nextTeam) {
        tx.set(teamDocRef(eventId, plan.nextTeam.id), plan.nextTeam);
      }
    });
  },

  async removeMemberFromEvent(eventId, uid) {
    const memberRef = eventMemberDocRef(eventId, uid);
    const existingMemberSnap = await getDoc(memberRef);
    if (!existingMemberSnap.exists()) return;
    const hintTeamId = existingMemberSnap.data().teamId ?? null;

    await runTransaction(db, async (tx) => {
      const mSnap = await tx.get(memberRef);
      if (!mSnap.exists()) return;
      const existingMember = mSnap.data();
      const effectiveTeamId = existingMember.teamId ?? hintTeamId ?? null;
      const team = effectiveTeamId
        ? ((await tx.get(teamDocRef(eventId, effectiveTeamId))).data() ?? null)
        : null;

      const plan = planRemoveMemberFromTeam({ uid, existingMember, team });
      if (plan.nextTeam) {
        tx.set(teamDocRef(eventId, plan.nextTeam.id), plan.nextTeam);
      }
      tx.delete(memberRef);
    });

    log.info(`Removed member [${uid}] from event [${eventId}]`);
  },

  async updateEventMemberRole(params) {
    const { eventId, user, role, eventConfig } = params;
    const memberRef = eventMemberDocRef(eventId, user.uid);

    return runTransaction(db, async (tx) => {
      const mSnap = await tx.get(memberRef);
      const existing = mSnap.exists() ? mSnap.data() : null;
      const { displayName, avatarUrl } = resolveMemberSnapshot({
        user,
        adminName: existing?.adminName ?? null,
        forceAdminName: Boolean(existing?.forceAdminName),
        eventConfig,
      });

      const updated: EventMember = {
        uid: user.uid,
        discordId: user.discordId,
        eventId,
        role,
        teamId: existing?.teamId ?? null,
        isCaptain: existing?.isCaptain ?? false,
        adminName: existing?.adminName ?? null,
        forceAdminName: Boolean(existing?.forceAdminName),
        displayName,
        avatarUrl,
        updatedAt: Date.now(),
      };
      tx.set(memberRef, updated);
      return updated;
    });
  },

  async updateEventMemberIdentity(params) {
    const { eventId, uid, adminName, forceAdminName, eventConfig } = params;
    const user = await getUserProfile(uid);
    if (!user) throw new Error(`User [${uid}] not found`);

    const memberRef = eventMemberDocRef(eventId, uid);
    const hintSnap = await getDoc(memberRef);
    const hintTeamId = hintSnap.exists() ? hintSnap.data().teamId : null;

    return runTransaction(db, async (tx) => {
      const mSnap = await tx.get(memberRef);
      if (!mSnap.exists()) {
        throw new Error(`Member [${uid}] not found in event [${eventId}]`);
      }
      const existingMember = mSnap.data();
      const effectiveTeamId = existingMember.teamId ?? hintTeamId ?? null;
      const team = effectiveTeamId
        ? ((await tx.get(teamDocRef(eventId, effectiveTeamId))).data() ?? null)
        : null;

      const plan = planMemberIdentityUpdate({
        user,
        existingMember,
        team,
        eventConfig,
        adminName,
        forceAdminName,
      });
      tx.set(memberRef, plan.nextMember);
      if (plan.nextTeam) {
        tx.set(teamDocRef(eventId, plan.nextTeam.id), plan.nextTeam);
      }
      return plan.nextMember;
    });
  },

  async createTeam(params) {
    const teamIdsSnap = await getDocs(teamsCollectionRef(params.eventId));
    const existingIds = teamIdsSnap.docs.map((d) => d.id);
    const ref = teamDocRef(params.eventId, params.id);

    return runTransaction(db, async (tx) => {
      const targetSnap = await tx.get(ref);
      if (targetSnap.exists()) {
        throw new Error(`Team "${params.id}" already exists.`);
      }

      const otherSnaps = await Promise.all(
        existingIds
          .filter((id) => id !== params.id)
          .map((id) => tx.get(teamDocRef(params.eventId, id)))
      );
      const existingTeams = otherSnaps
        .filter((s) => s.exists())
        .map((s) => s.data());

      if (params.primaryColor !== undefined && params.primaryColor !== null) {
        validateTeamColorPair({
          primaryColor: params.primaryColor,
          secondaryColor: params.secondaryColor ?? params.primaryColor,
          existingTeams,
        });
      }

      const team = buildNewTeam({
        id: params.id,
        name: params.name,
        existingTeamCount: existingTeams.length,
        primaryColor: params.primaryColor,
        secondaryColor: params.secondaryColor,
        iconUrl: params.iconUrl,
        bannerUrl: params.bannerUrl,
      });
      tx.set(ref, team);
      return team;
    });
  },

  async updateTeamBranding(params) {
    const teamIdsSnap = await getDocs(teamsCollectionRef(params.eventId));
    const allIds = Array.from(new Set([...teamIdsSnap.docs.map((d) => d.id), params.teamId]));
    const targetRef = teamDocRef(params.eventId, params.teamId);

    return runTransaction(db, async (tx) => {
      const snaps = await Promise.all(
        allIds.map((id) => tx.get(teamDocRef(params.eventId, id)))
      );
      const existingTeams = snaps.filter((s) => s.exists()).map((s) => s.data());
      const team = existingTeams.find((t) => t.id === params.teamId);
      if (!team) {
        throw new Error(`Team "${params.teamId}" not found.`);
      }

      const updated = planTeamBrandingUpdate({
        team,
        existingTeams,
        updates: params.updates,
      });
      tx.set(targetRef, updated);
      return updated;
    });
  },

  async deleteTeam(eventId, teamId, options) {
    const [membersSnap, subsSnap, adjsSnap, metaSnap] = await Promise.all([
      getDocs(query(eventMembersCollectionRef(eventId), where('teamId', '==', teamId))),
      getDocs(query(submissionsCollectionRef(eventId), where('teamId', '==', teamId))),
      getDocs(query(adjustmentsCollectionRef(eventId), where('teamId', '==', teamId))),
      options?.eventStatus ? Promise.resolve(null) : getDoc(eventMetaDocRef(eventId)),
    ]);

    const eventStatus =
      options?.eventStatus ?? (metaSnap?.exists() ? metaSnap.data().status : 'active');
    const mode = options?.mode ?? 'archive';
    const actor = options?.actor ?? {
      uid: 'system',
      discordId: 'system',
      displayName: 'Event Admin',
    };
    const now = Date.now();
    const ops: Array<(batch: WriteBatch) => void> = [];

    for (const d of membersSnap.docs) {
      ops.push((batch) =>
        batch.update(d.ref, { teamId: null, isCaptain: false, updatedAt: now })
      );
    }

    const plan = planTeamProgressReset({
      teamId,
      eventStatus,
      mode,
      actor,
      submissions: subsSnap.docs.map((d) => d.data()),
      adjustments: adjsSnap.docs.map((d) => d.data()),
      reason: `Team "${teamId}" deleted by Event Admin.`,
      now,
    });

    ops.push(...buildResetPlanBatchOps(eventId, plan));
    ops.push((batch) => batch.delete(teamDocRef(eventId, teamId)));

    await commitInChunks(ops);
  },
};

const rosterService = createRosterService(firestoreRosterAdapter);

export const preRegisterAndAssignMember = rosterService.preRegisterAndAssignMember;
export const assignUserToTeam = rosterService.assignUserToTeam;
export const removeUserFromTeam = rosterService.removeUserFromTeam;
export const removeMemberFromEvent = rosterService.removeMemberFromEvent;
export const updateEventMemberRole = rosterService.updateEventMemberRole;
export const updateEventMemberIdentity = rosterService.updateEventMemberIdentity;
export const createTeam = rosterService.createTeam;
export const updateTeamBranding = rosterService.updateTeamBranding;
export const deleteTeam = rosterService.deleteTeam;
