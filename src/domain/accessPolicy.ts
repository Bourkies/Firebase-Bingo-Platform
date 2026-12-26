import type {
  AdminPrivateViewPolicy,
  EventConfig,
  EventMeta,
  EventStatus,
  ScoreboardVisibility,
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

import {
  canAccessEventDirectly,
  canViewEventOnHome,
} from './eventLifecycle';

export type ScoreboardBlockedReason =
  | 'setup_mode'
  | 'censored'
  | 'disabled'
  | 'auth_required'
  | null;

export function resolveScoreboardVisibility(
  config: Pick<
    EventConfig,
    'boardVisibility' | 'enableOverviewPage' | 'scoreboardVisibility'
  >
): ScoreboardVisibility {
  if (config.scoreboardVisibility) {
    if (
      config.boardVisibility === 'public' &&
      config.scoreboardVisibility === 'own_team_only'
    ) {
      return 'public';
    }
    return config.scoreboardVisibility;
  }
  if (config.enableOverviewPage === false) {
    return 'disabled';
  }
  return config.boardVisibility === 'private' ? 'own_team_only' : 'public';
}

export type RoleBadgeLabel =
  | 'Event Admin'
  | 'Event Mod'
  | 'Captain'
  | 'Player'
  | 'Spectator';

export type SiteRoleBadgeLabel = 'Site Admin' | 'Member' | 'Spectator';

export interface EventAccessPolicyInput {
  userProfile: UserProfile | null | undefined;
  eventMember: EventMember | null | undefined;
  userMemberships?: Record<string, EventMember | undefined>;
  privilegedViewMode: PrivilegedViewMode;
  config: Pick<
    EventConfig,
    | 'boardVisibility'
    | 'adminPrivateViewPolicy'
    | 'setupModeEnabled'
    | 'censorTilesBeforeEvent'
    | 'showRulesWhenCensored'
    | 'enableOverviewPage'
    | 'scoreboardVisibility'
    | 'captainOnlySubmissions'
  >;
  eventMeta?: Pick<EventMeta, 'status' | 'isHiddenFromHome'> | null;
  eventStatus?: EventStatus | null | undefined;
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
  siteRoleBadgeLabel: SiteRoleBadgeLabel;

  // Direct event access (draft / archived+hidden gates)
  eventAccess: {
    isBlocked: boolean;
    blockedReason: 'draft' | 'hidden_archived' | null;
  };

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
    rules: boolean;
    reviewQueue: boolean;
    teams: boolean;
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
    visibility: ScoreboardVisibility;
    isStandingsOnly: boolean;
    blockedReason: ScoreboardBlockedReason;
    showSetupModeWarning: boolean;
    canBypassGatesWithGodView: boolean;
    canViewAllTeams: boolean;
    isTeamLockedToOwn: boolean;
    filterVisibleTeams: <T extends { id: string }>(teams: Record<string, T>) => Record<string, T>;
    canSeeContributorNames: boolean;
  };

  // SubmissionModal view/edit permissions (own-team only on Board; no cross-team edits)
  submission: {
    isOwnTeam: (teamId: string | null | undefined) => boolean;
    canViewDetails: (teamId: string | null | undefined) => boolean;
    canEdit: (teamId: string | null | undefined, status: TileProgressStatus) => boolean;
  };

  // Review Queue (AdminPage) — always accessible to Mods & Admins regardless of Fair Play
  reviewQueue: {
    canAccess: boolean;
    canModerate: boolean;
    canManageAdjustments: boolean;
  };

  // Teams & Branding Hub (TeamsPage)
  // Captains edit branding only for their own team; Admins manage all teams & rosters.
  teamsHub: {
    canAccess: boolean;
    canManageAllTeams: boolean;
    myCaptainTeamId: string | null;
    canCreateTeam: boolean;
    canDeleteTeam: boolean;
    canResetTeamProgress: boolean;
    canPromoteCaptain: boolean;
    canMutateRoster: boolean;
    canEditBranding: boolean;
    canSetVotedMvps: boolean;
    canRemoveMember: () => boolean;
  };

  // Users & Roles Hub (UsersPage) — strictly Event Admin only
  usersHub: {
    canAccess: boolean;
    canPreRegister: boolean;
    canAssignEventRoleOnPreRegister: boolean;
    canEditEventRole: (targetUser: Pick<UserProfile, 'isLegacyAccount'>) => boolean;
    canEditTeamAssignment: (targetUser: Pick<UserProfile, 'isLegacyAccount'>) => boolean;
    canToggleCaptain: (
      targetUser: Pick<UserProfile, 'isLegacyAccount'>,
      targetMember?: Pick<EventMember, 'teamId'> | null
    ) => boolean;
    canEditMemberAdminName: (targetUser: Pick<UserProfile, 'isLegacyAccount'>) => boolean;
    canRemoveEventMember: (
      targetMember: Pick<EventMember, 'uid' | 'role'>,
      eventAdminCount?: number
    ) => boolean;
  };

  // Site Admin Hub (SiteAdminPage) — strictly Site Admin only
  siteAdmin: {
    canAccess: boolean;
    canManageSite: boolean;
    canToggleSiteAdmin: (targetUser: Pick<UserProfile, 'uid' | 'isLegacyAccount'>) => boolean;
  };

  // Board Designer (SetupPage) — local draft editing remains allowed offline
  designer: {
    canAccess: boolean;
    isReadOnly: boolean;
    canManageLifecycle: boolean;
    canResetEventProgress: boolean;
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
    userMemberships,
    privilegedViewMode,
    config,
    eventMeta,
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

  // Event-scoped badge: never shows Site Admin inside an event
  const roleBadgeLabel: RoleBadgeLabel = !isAuthenticated
    ? 'Spectator'
    : isEventAdmin
      ? 'Event Admin'
      : isEventMod
        ? 'Event Mod'
        : isEventCaptain
          ? 'Captain'
          : 'Player';

  const siteRoleBadgeLabel: SiteRoleBadgeLabel = !isAuthenticated
    ? 'Spectator'
    : isSiteAdmin
      ? 'Site Admin'
      : 'Member';

  const effectiveEventStatus = eventMeta?.status ?? eventStatus ?? null;
  const effectiveEventMeta =
    eventMeta ??
    (effectiveEventStatus
      ? { status: effectiveEventStatus, isHiddenFromHome: false }
      : null);

  const directAccess = canAccessEventDirectly(effectiveEventMeta, eventMember);
  const eventAccess = {
    isBlocked: !directAccess.allowed,
    blockedReason: directAccess.reason,
  };

  const isArchived = effectiveEventStatus === 'archived';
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
  const canClickLockedTiles = !isBlockedBySetupMode && !isCensored;

  const scoreboardVisibility = resolveScoreboardVisibility(config);
  const isStandingsOnly =
    isPrivateBoard &&
    !canViewAllTeams &&
    (scoreboardVisibility === 'public' || scoreboardVisibility === 'members_only');

  const scoreboardBlockedReason: ScoreboardBlockedReason = isEffectiveGodView
    ? null
    : config.setupModeEnabled
      ? 'setup_mode'
      : config.censorTilesBeforeEvent
        ? 'censored'
        : scoreboardVisibility === 'disabled'
          ? 'disabled'
          : scoreboardVisibility === 'members_only' && !eventMember
            ? 'auth_required'
            : null;

  const isOwnTeam = (teamId: string | null | undefined): boolean =>
    Boolean(isAuthenticated && userTeamId && teamId && userTeamId === teamId);

  const myCaptainTeamId = !isEventAdmin && isEventCaptain ? userTeamId : null;
  const canAccessUsersHub = isEventAdmin;
  const canAdminMutateEvent = isEventAdmin && !isArchived && !isOffline;
  const canAccessTeamsHub = isEventAdmin || isEventCaptain;

  return {
    uid,
    isAuthenticated,
    userTeamId,
    isSiteAdmin,
    isEventAdmin,
    isEventMod,
    isEventCaptain,
    roleBadgeLabel,
    siteRoleBadgeLabel,
    eventAccess,

    isArchived,
    isOffline,
    isPrivateBoard,
    isEffectiveGodView,

    godView,

    nav: {
      board: true,
      scoreboard:
        (scoreboardVisibility !== 'disabled' &&
          (scoreboardVisibility !== 'members_only' || Boolean(eventMember))) ||
        isEffectiveGodView,
      rules:
        !eventAccess.isBlocked &&
        !isBlockedBySetupMode &&
        (!isCensored || Boolean(config.showRulesWhenCensored)),
      reviewQueue: isEventMod,
      teams: canAccessTeamsHub,
      users: canAccessUsersHub,
      designer: isEventAdmin,
      getVisibleEvents: (events: EventMeta[], _currentEventId: string) =>
        events.filter((ev) => {
          const memberForEvent =
            userMemberships?.[ev.id] ??
            (eventMember && eventMember.eventId === ev.id ? eventMember : undefined);
          return canViewEventOnHome(ev, memberForEvent);
        }),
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
      visibility: scoreboardVisibility,
      isStandingsOnly,
      blockedReason: scoreboardBlockedReason,
      showSetupModeWarning,
      canBypassGatesWithGodView,
      canViewAllTeams,
      isTeamLockedToOwn,
      filterVisibleTeams,
      canSeeContributorNames: scoreboardBlockedReason === null && !isStandingsOnly,
    },

    submission: {
      isOwnTeam,
      canViewDetails: (teamId: string | null | undefined) =>
        Boolean(teamId && (isOwnTeam(teamId) || isEffectiveGodView)),
      // No cross-team submission edits on the Board (even for Admins in God View).
      canEdit: (teamId: string | null | undefined, status: TileProgressStatus) =>
        !isArchived &&
        !isOffline &&
        !isBlockedBySetupMode &&
        !isCensored &&
        status !== 'verified' &&
        status !== 'locked' &&
        isOwnTeam(teamId) &&
        (!config.captainOnlySubmissions || eventMember?.isCaptain === true),
    },

    reviewQueue: {
      canAccess: isEventMod,
      canModerate: isEventMod && !isArchived && !isOffline,
      canManageAdjustments: isEventMod && !isArchived && !isOffline,
    },

    teamsHub: {
      canAccess: canAccessTeamsHub,
      canManageAllTeams: isEventAdmin,
      myCaptainTeamId,
      canCreateTeam: canAdminMutateEvent,
      canDeleteTeam: canAdminMutateEvent,
      canResetTeamProgress: canAdminMutateEvent,
      canPromoteCaptain: canAdminMutateEvent,
      canMutateRoster: canAdminMutateEvent,
      canEditBranding: canAccessTeamsHub && !isArchived && !isOffline,
      canSetVotedMvps: canAccessTeamsHub && !isArchived && !isOffline,
      canRemoveMember: () => canAdminMutateEvent,
    },

    usersHub: {
      canAccess: canAccessUsersHub,
      canPreRegister: canAdminMutateEvent,
      canAssignEventRoleOnPreRegister: isEventAdmin,
      canEditEventRole: (targetUser) => canAdminMutateEvent && !targetUser.isLegacyAccount,
      canEditTeamAssignment: (targetUser) => canAdminMutateEvent && !targetUser.isLegacyAccount,
      canToggleCaptain: (targetUser, targetMember) =>
        canAdminMutateEvent && !targetUser.isLegacyAccount && Boolean(targetMember?.teamId),
      canEditMemberAdminName: (targetUser) => canAdminMutateEvent && !targetUser.isLegacyAccount,
      canRemoveEventMember: (targetMember, eventAdminCount) => {
        if (!canAdminMutateEvent) return false;
        if (targetMember.uid === uid) return false;
        if (
          targetMember.role === 'event_admin' &&
          eventAdminCount !== undefined &&
          eventAdminCount <= 1
        ) {
          return false;
        }
        return true;
      },
    },

    siteAdmin: {
      canAccess: isSiteAdmin,
      canManageSite: isSiteAdmin && !isOffline,
      canToggleSiteAdmin: (targetUser) =>
        isSiteAdmin && !isOffline && !targetUser.isLegacyAccount && targetUser.uid !== uid,
    },

    designer: {
      canAccess: isEventAdmin,
      // Offline local-draft board editing stays available on non-archived events.
      isReadOnly: isArchived,
      canManageLifecycle: isEventAdmin && !isOffline,
      canResetEventProgress:
        isEventAdmin && !isOffline && (eventMeta?.status ?? eventStatus) === 'draft',
    },
  };
}
