import type {
  AdminPrivateViewPolicy,
  EventConfig,
  EventMeta,
  EventStatus,
  TeamRosterMember,
  TileProgressStatus,
} from '../types';
import {
  isEventAdmin as checkEventAdmin,
  isEventCaptain as checkEventCaptain,
  isEventMod as checkEventMod,
  isSiteAdmin as checkSiteAdmin,
  type EventMember,
  type PrivilegedViewMode,
  type UserProfile,
} from '../types/user';

export type ScoreboardBlockedReason = 'setup_mode' | 'censored' | 'disabled' | null;

export type RoleBadgeLabel =
  | 'Site Admin'
  | 'Event Admin'
  | 'Event Mod'
  | 'Captain'
  | 'Player'
  | 'Spectator';

export interface EventAccessPolicyInput {
  userProfile: UserProfile | null | undefined;
  eventMember: EventMember | null | undefined;
  privilegedViewMode: PrivilegedViewMode;
  config: Pick<
    EventConfig,
    | 'boardVisibility'
    | 'adminPrivateViewPolicy'
    | 'setupModeEnabled'
    | 'censorTilesBeforeEvent'
    | 'enableOverviewPage'
  >;
  eventStatus: EventStatus | null | undefined;
  isOnline: boolean;
  isDbConnected: boolean;
}

export interface EventAccessPolicy {
  // Identity & roles
  uid: string | null;
  isAuthenticated: boolean;
  userTeamId: string | null;
  isSiteAdmin: boolean;
  isEventAdmin: boolean;
  isEventMod: boolean;
  isEventCaptain: boolean;
  roleBadgeLabel: RoleBadgeLabel;

  // Environment
  isArchived: boolean;
  isOffline: boolean;
  isPrivateBoard: boolean;
  isEffectiveGodView: boolean;

  // Fair-Play / God-View controls (strictly Admin-only)
  godView: {
    showToggle: boolean;
    isLockedByPrivatePolicy: boolean;
    canToggle: boolean;
    isActive: boolean;
    lockedReason: string | null;
  };

  // Navbar visibility & event switcher filtering
  nav: {
    board: boolean;
    scoreboard: boolean;
    reviewQueue: boolean;
    captains: boolean;
    users: boolean;
    designer: boolean;
    getVisibleEvents: (events: EventMeta[], currentEventId: string) => EventMeta[];
  };

  // BoardPage gates & team visibility
  board: {
    isBlockedBySetupMode: boolean;
    showSetupModeWarning: boolean;
    isCensored: boolean;
    canBypassGatesWithGodView: boolean;
    canViewAllTeams: boolean;
    isTeamLockedToOwn: boolean;
    canClickLockedTiles: boolean;
    resolveEffectiveTeamId: (selectedTeamId: string | null) => string | null;
    filterVisibleTeams: <T extends { id: string }>(teams: Record<string, T>) => Record<string, T>;
    canOpenTileModal: (status: TileProgressStatus) => boolean;
  };

  // ScoreboardPage gates & team visibility
  scoreboard: {
    blockedReason: ScoreboardBlockedReason;
    showSetupModeWarning: boolean;
    canBypassGatesWithGodView: boolean;
    canViewAllTeams: boolean;
    isTeamLockedToOwn: boolean;
    filterVisibleTeams: <T extends { id: string }>(teams: Record<string, T>) => Record<string, T>;
    canSeeContributorNames: boolean;
  };

  // SubmissionModal edit permissions (own-team only on Board; no cross-team edits)
  submission: {
    isOwnTeam: (teamId: string | null | undefined) => boolean;
    canEdit: (teamId: string | null | undefined, status: TileProgressStatus) => boolean;
  };

  // Review Queue (AdminPage) — always accessible to Mods & Admins regardless of Fair Play
  reviewQueue: {
    canAccess: boolean;
    canModerate: boolean;
  };

  // Captain & Team Hub (CaptainPage)
  captainHub: {
    canAccess: boolean;
    canManageAllTeams: boolean;
    myCaptainTeamId: string | null;
    canCreateTeam: boolean;
    canDeleteTeam: boolean;
    canPromoteCaptain: boolean;
    canMutateRoster: boolean;
    canRemoveMember: (member: Pick<TeamRosterMember, 'isCaptain' | 'isLegacyAccount'>) => boolean;
  };

  // Users & Roles Hub (UsersPage)
  usersHub: {
    canAccess: boolean;
    myCaptainTeamId: string | null;
    canPreRegister: boolean;
    canAssignEventRoleOnPreRegister: boolean;
    canEditEventRole: (targetUser: Pick<UserProfile, 'isLegacyAccount'>) => boolean;
    canEditTeamAssignment: (
      targetUser: Pick<UserProfile, 'isLegacyAccount'>,
      targetMember?: Pick<EventMember, 'teamId' | 'role' | 'isCaptain'> | null
    ) => boolean;
    canToggleCaptain: (
      targetUser: Pick<UserProfile, 'isLegacyAccount'>,
      targetMember?: Pick<EventMember, 'teamId'> | null
    ) => boolean;
    canToggleSiteAdmin: (targetUser: Pick<UserProfile, 'uid' | 'isLegacyAccount'>) => boolean;
    canManageSiteNameOverride: boolean;
  };

  // Board Designer (SetupPage) — local draft editing remains allowed offline
  designer: {
    canAccess: boolean;
    isReadOnly: boolean;
    showMultiEventManager: boolean;
    canManageEvents: boolean;
  };
}

function makeTeamFilter(
  canViewAllTeams: boolean,
  userTeamId: string | null
): <T extends { id: string }>(teams: Record<string, T>) => Record<string, T> {
  return <T extends { id: string }>(teams: Record<string, T>): Record<string, T> => {
    if (canViewAllTeams) return teams;
    if (userTeamId && teams[userTeamId]) {
      return { [userTeamId]: teams[userTeamId] };
    }
    return {};
  };
}

export function resolveEventAccessPolicy(input: EventAccessPolicyInput): EventAccessPolicy {
  const {
    userProfile,
    eventMember,
    privilegedViewMode,
    config,
    eventStatus,
    isOnline,
    isDbConnected,
  } = input;

  const uid = userProfile?.uid ?? null;
  const isAuthenticated = Boolean(userProfile);
  const userTeamId = eventMember?.teamId ?? null;

  const isSiteAdmin = checkSiteAdmin(userProfile);
  const isEventAdmin = checkEventAdmin(userProfile, eventMember);
  const isEventMod = checkEventMod(userProfile, eventMember);
  const isEventCaptain = checkEventCaptain(userProfile, eventMember);

  const roleBadgeLabel: RoleBadgeLabel = !isAuthenticated
    ? 'Spectator'
    : isSiteAdmin
      ? 'Site Admin'
      : isEventAdmin
        ? 'Event Admin'
        : isEventMod
          ? 'Event Mod'
          : isEventCaptain
            ? 'Captain'
            : 'Player';

  const isArchived = eventStatus === 'archived';
  const isOffline = !isOnline || !isDbConnected;
  const isPrivateBoard = config.boardVisibility === 'private';
  const policyMode: AdminPrivateViewPolicy = config.adminPrivateViewPolicy ?? 'allow_toggle';

  // Strict Admin-only God View: Event Mods NEVER have God View.
  const isLockedByPrivatePolicy =
    isEventAdmin &&
    isPrivateBoard &&
    policyMode === 'force_own_team_if_player' &&
    userTeamId !== null;

  const isEffectiveGodView =
    isEventAdmin && !isLockedByPrivatePolicy && privilegedViewMode === 'god_view';

  const godView = {
    showToggle: isEventAdmin,
    isLockedByPrivatePolicy,
    canToggle: isEventAdmin && !isLockedByPrivatePolicy,
    isActive: isEffectiveGodView,
    lockedReason: isLockedByPrivatePolicy
      ? 'Fair Play locked: playing admins can only view their own team on private boards.'
      : null,
  };

  const canBypassGatesWithGodView = Boolean(
    isEventAdmin && !isEffectiveGodView && !isLockedByPrivatePolicy
  );

  const canViewAllTeams = !isPrivateBoard
    ? true
    : !isEventAdmin
      ? false
      : policyMode === 'all_teams'
        ? true
        : policyMode === 'force_own_team_if_player'
          ? userTeamId === null
          : isEffectiveGodView;

  const isTeamLockedToOwn = isPrivateBoard && !canViewAllTeams;
  const filterVisibleTeams = makeTeamFilter(canViewAllTeams, userTeamId);

  const isBlockedBySetupMode = Boolean(config.setupModeEnabled && !isEffectiveGodView);
  const showSetupModeWarning = Boolean(config.setupModeEnabled && isEffectiveGodView);
  const isCensored = Boolean(config.censorTilesBeforeEvent && !isEffectiveGodView);
  const canClickLockedTiles = isEffectiveGodView;

  const scoreboardBlockedReason: ScoreboardBlockedReason = isEffectiveGodView
    ? null
    : config.setupModeEnabled
      ? 'setup_mode'
      : config.censorTilesBeforeEvent
        ? 'censored'
        : config.enableOverviewPage === false
          ? 'disabled'
          : null;

  const isOwnTeam = (teamId: string | null | undefined): boolean =>
    Boolean(isAuthenticated && userTeamId && teamId && userTeamId === teamId);

  const myCaptainTeamId = !isEventAdmin ? userTeamId : null;
  const canAccessUsersHub = isSiteAdmin || isEventAdmin || isEventCaptain;
  const canMutateEventRoster = isEventCaptain && !isArchived && !isOffline;

  return {
    uid,
    isAuthenticated,
    userTeamId,
    isSiteAdmin,
    isEventAdmin,
    isEventMod,
    isEventCaptain,
    roleBadgeLabel,

    isArchived,
    isOffline,
    isPrivateBoard,
    isEffectiveGodView,

    godView,

    nav: {
      board: true,
      scoreboard: config.enableOverviewPage !== false || isEffectiveGodView,
      reviewQueue: isEventMod,
      captains: isEventCaptain,
      users: canAccessUsersHub,
      designer: isEventAdmin,
      getVisibleEvents: (events: EventMeta[], currentEventId: string) =>
        isAuthenticated
          ? events
          : events.filter((ev) => ev.status !== 'draft' || ev.id === currentEventId),
    },

    board: {
      isBlockedBySetupMode,
      showSetupModeWarning,
      isCensored,
      canBypassGatesWithGodView,
      canViewAllTeams,
      isTeamLockedToOwn,
      canClickLockedTiles,
      resolveEffectiveTeamId: (selectedTeamId: string | null) =>
        isTeamLockedToOwn ? userTeamId : selectedTeamId,
      filterVisibleTeams,
      canOpenTileModal: (status: TileProgressStatus) =>
        !isBlockedBySetupMode && !isCensored && (status !== 'locked' || canClickLockedTiles),
    },

    scoreboard: {
      blockedReason: scoreboardBlockedReason,
      showSetupModeWarning,
      canBypassGatesWithGodView,
      canViewAllTeams,
      isTeamLockedToOwn,
      filterVisibleTeams,
      canSeeContributorNames: isAuthenticated,
    },

    submission: {
      isOwnTeam,
      // No cross-team submission edits on the Board (even for Admins in God View).
      canEdit: (teamId: string | null | undefined, status: TileProgressStatus) =>
        !isArchived &&
        !isOffline &&
        !isBlockedBySetupMode &&
        !isCensored &&
        status !== 'verified' &&
        status !== 'locked' &&
        isOwnTeam(teamId),
    },

    reviewQueue: {
      canAccess: isEventMod,
      canModerate: isEventMod && !isArchived && !isOffline,
    },

    captainHub: {
      canAccess: isEventCaptain,
      canManageAllTeams: isEventAdmin,
      myCaptainTeamId,
      canCreateTeam: isEventAdmin && !isArchived && !isOffline,
      canDeleteTeam: isEventAdmin && !isArchived && !isOffline,
      canPromoteCaptain: isEventAdmin && !isArchived && !isOffline,
      canMutateRoster: canMutateEventRoster,
      canRemoveMember: (member) =>
        canMutateEventRoster && (isEventAdmin || (!member.isCaptain && !member.isLegacyAccount)),
    },

    usersHub: {
      canAccess: canAccessUsersHub,
      myCaptainTeamId,
      canPreRegister: canAccessUsersHub && !isArchived && !isOffline,
      canAssignEventRoleOnPreRegister: isEventAdmin,
      canEditEventRole: (targetUser) =>
        isEventAdmin && !isArchived && !isOffline && !targetUser.isLegacyAccount,
      canEditTeamAssignment: (targetUser, targetMember) =>
        !isArchived &&
        !isOffline &&
        !targetUser.isLegacyAccount &&
        (isEventAdmin ||
          Boolean(
            isEventCaptain &&
              myCaptainTeamId &&
              (!targetMember?.teamId || targetMember.teamId === myCaptainTeamId) &&
              (targetMember?.role || 'player') === 'player' &&
              !targetMember?.isCaptain
          )),
      canToggleCaptain: (targetUser, targetMember) =>
        isEventAdmin &&
        !isArchived &&
        !isOffline &&
        !targetUser.isLegacyAccount &&
        Boolean(targetMember?.teamId),
      canToggleSiteAdmin: (targetUser) =>
        isSiteAdmin && !isOffline && !targetUser.isLegacyAccount && targetUser.uid !== uid,
      canManageSiteNameOverride: isSiteAdmin && !isOffline,
    },

    designer: {
      canAccess: isEventAdmin,
      // Offline local-draft board editing stays available on non-archived events.
      isReadOnly: isArchived,
      showMultiEventManager: isSiteAdmin,
      canManageEvents: isSiteAdmin && !isOffline,
    },
  };
}
