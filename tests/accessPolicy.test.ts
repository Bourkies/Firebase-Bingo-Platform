import { describe, it, expect } from 'vitest';
import {
  resolveEventAccessPolicy,
  resolveScoreboardVisibility,
  type EventAccessPolicyInput,
} from '../src/domain/accessPolicy';
import type { EventMeta } from '../src/types';
import type { EventMember, UserProfile } from '../src/types/user';

const makeProfile = (overrides: Partial<UserProfile> = {}): UserProfile => ({
  uid: 'discord_100000000000000005',
  discordId: '100000000000000005',
  isLegacyAccount: false,
  hasLoggedIn: true,
  isSiteAdmin: false,
  discordUsername: 'tester',
  discordDisplayName: 'Tester',
  discordGuildProfiles: {},
  username: 'tester',
  displayName: 'Tester',
  avatarUrl: null,
  privilegedViewMode: 'competitor',
  createdForEventId: null,
  createdAt: 1000,
  updatedAt: 1000,
  ...overrides,
});

const makeMember = (overrides: Partial<EventMember> = {}): EventMember => ({
  uid: 'discord_100000000000000005',
  discordId: '100000000000000005',
  eventId: 'ev_1',
  role: 'player',
  teamId: 'team_a',
  isCaptain: false,
  adminName: null,
  forceAdminName: false,
  displayName: 'Tester',
  avatarUrl: null,
  updatedAt: 1000,
  ...overrides,
});

const baseConfig: EventAccessPolicyInput['config'] = {
  boardVisibility: 'public',
  adminPrivateViewPolicy: 'allow_toggle',
  setupModeEnabled: false,
  censorTilesBeforeEvent: false,
  enableOverviewPage: true,
};

const baseInput = (
  overrides: Partial<EventAccessPolicyInput> = {}
): EventAccessPolicyInput => ({
  userProfile: null,
  eventMember: null,
  privilegedViewMode: 'competitor',
  config: baseConfig,
  eventStatus: 'active',
  isOnline: true,
  isDbConnected: true,
  ...overrides,
});

const sampleTeams = {
  team_a: { id: 'team_a', name: 'Alpha' },
  team_b: { id: 'team_b', name: 'Beta' },
};

const sampleEvents: EventMeta[] = [
  {
    id: 'ev_active',
    title: 'Active Event',
    organizationName: 'Clan',
    description: null,
    coverImageUrl: null,
    previewImageUrl: null,
    status: 'active',
    setupModeEnabled: false,
    censorTilesBeforeEvent: false,
    enableOverviewPage: true,
    isHiddenFromHome: false,
    isLegacyImport: false,
    startTime: null,
    endTime: null,
    createdAt: 1,
    updatedAt: 1,
  },
  {
    id: 'ev_draft',
    title: 'Draft Event',
    organizationName: 'Clan',
    description: null,
    coverImageUrl: null,
    previewImageUrl: null,
    status: 'draft',
    setupModeEnabled: true,
    censorTilesBeforeEvent: false,
    enableOverviewPage: true,
    isHiddenFromHome: false,
    isLegacyImport: false,
    startTime: null,
    endTime: null,
    createdAt: 1,
    updatedAt: 1,
  },
  {
    id: 'ev_archived',
    title: 'Archived Event',
    organizationName: 'Clan',
    description: null,
    coverImageUrl: null,
    previewImageUrl: null,
    status: 'archived',
    setupModeEnabled: false,
    censorTilesBeforeEvent: false,
    enableOverviewPage: true,
    isHiddenFromHome: false,
    isLegacyImport: false,
    startTime: null,
    endTime: null,
    createdAt: 1,
    updatedAt: 1,
  },
];

describe('Event Access Policy', () => {
  describe('role matrix & navigation', () => {
    it('gives spectators public read-only access and hides draft events from non-staff', () => {
      const p = resolveEventAccessPolicy(baseInput());
      expect(p.isAuthenticated).toBe(false);
      expect(p.roleBadgeLabel).toBe('Spectator');
      expect(p.siteRoleBadgeLabel).toBe('Spectator');
      expect(p.godView.showToggle).toBe(false);
      expect(p.nav).toMatchObject({
        board: true,
        scoreboard: true,
        reviewQueue: false,
        teams: false,
        users: false,
        designer: false,
      });
      expect(p.scoreboard.canSeeContributorNames).toBe(true);
      expect(p.submission.canEdit('team_a', 'unlocked')).toBe(false);
      expect(p.nav.getVisibleEvents(sampleEvents, 'ev_active').map((e) => e.id)).toEqual([
        'ev_active',
        'ev_archived',
      ]);
      expect(p.nav.getVisibleEvents(sampleEvents, 'ev_draft').map((e) => e.id)).toEqual([
        'ev_active',
        'ev_archived',
      ]);
    });

    it('lets signed-in players edit only their own unlocked/submitted/needs_action tiles and hides drafts', () => {
      const p = resolveEventAccessPolicy(
        baseInput({
          userProfile: makeProfile(),
          eventMember: makeMember({ role: 'player', teamId: 'team_a', isCaptain: false }),
        })
      );
      expect(p.roleBadgeLabel).toBe('Player');
      expect(p.siteRoleBadgeLabel).toBe('Member');
      expect(p.godView.showToggle).toBe(false);
      expect(p.scoreboard.canSeeContributorNames).toBe(true);
      expect(p.nav.getVisibleEvents(sampleEvents, 'ev_active').map((e) => e.id)).toEqual([
        'ev_active',
        'ev_archived',
      ]);
      expect(p.submission.canEdit('team_a', 'unlocked')).toBe(true);
      expect(p.submission.canEdit('team_a', 'partially_complete')).toBe(true);
      expect(p.submission.canEdit('team_a', 'submitted')).toBe(true);
      expect(p.submission.canEdit('team_a', 'needs_action')).toBe(true);
      expect(p.submission.canEdit('team_a', 'verified')).toBe(false);
      expect(p.submission.canEdit('team_a', 'locked')).toBe(false);
      expect(p.submission.canEdit('team_b', 'unlocked')).toBe(false);
      expect(p.board.canClickLockedTiles).toBe(true);
      expect(p.board.canOpenTileModal('locked')).toBe(true);
      expect(p.nav.reviewQueue).toBe(false);
      expect(p.nav.teams).toBe(false);
      expect(p.nav.users).toBe(false);
      expect(p.nav.designer).toBe(false);
    });

    it('decouples Site Admin from Event Admin inside events', () => {
      const p = resolveEventAccessPolicy(
        baseInput({
          userProfile: makeProfile({ isSiteAdmin: true, privilegedViewMode: 'god_view' }),
          eventMember: makeMember({ role: 'player', teamId: 'team_a' }),
          privilegedViewMode: 'god_view',
          eventMeta: { status: 'draft', isHiddenFromHome: false },
        })
      );
      expect(p.isSiteAdmin).toBe(true);
      expect(p.siteRoleBadgeLabel).toBe('Site Admin');
      expect(p.roleBadgeLabel).toBe('Player');
      expect(p.isEventAdmin).toBe(false);
      expect(p.isEventMod).toBe(false);
      expect(p.isEffectiveGodView).toBe(false);
      expect(p.godView.showToggle).toBe(false);
      expect(p.nav.designer).toBe(false);
      expect(p.nav.reviewQueue).toBe(false);
      expect(p.nav.users).toBe(false);
      expect(p.siteAdmin.canAccess).toBe(true);
      expect(p.siteAdmin.canManageSite).toBe(true);
      expect(p.eventAccess).toEqual({ isBlocked: true, blockedReason: 'draft' });
    });

    it('keeps full Fair-Play restrictions on playing non-staff Site Admins during active events', () => {
      const p = resolveEventAccessPolicy(
        baseInput({
          userProfile: makeProfile({ isSiteAdmin: true, privilegedViewMode: 'god_view' }),
          eventMember: makeMember({ role: 'player', teamId: 'team_a' }),
          privilegedViewMode: 'god_view',
          config: {
            boardVisibility: 'private',
            adminPrivateViewPolicy: 'all_teams',
            setupModeEnabled: true,
            censorTilesBeforeEvent: true,
            enableOverviewPage: false,
          },
          eventStatus: 'active',
        })
      );
      expect(p.isSiteAdmin).toBe(true);
      expect(p.isEventAdmin).toBe(false);
      expect(p.isEventMod).toBe(false);
      expect(p.godView.showToggle).toBe(false);
      expect(p.isEffectiveGodView).toBe(false);
      expect(p.board.isCensored).toBe(true);
      expect(p.board.isBlockedBySetupMode).toBe(true);
      expect(p.board.isTeamLockedToOwn).toBe(true);
      expect(p.board.canViewAllTeams).toBe(false);
      expect(p.scoreboard.blockedReason).toBe('setup_mode');
      expect(p.scoreboard.isTeamLockedToOwn).toBe(true);
      expect(p.board.filterVisibleTeams(sampleTeams)).toEqual({ team_a: sampleTeams.team_a });
    });

    it('blocks hidden archived events from non-staff while allowing event staff', () => {
      const nonStaff = resolveEventAccessPolicy(
        baseInput({
          userProfile: makeProfile({ isSiteAdmin: true }),
          eventMember: makeMember({ role: 'player', teamId: 'team_a' }),
          eventMeta: { status: 'archived', isHiddenFromHome: true },
        })
      );
      expect(nonStaff.eventAccess).toEqual({ isBlocked: true, blockedReason: 'hidden_archived' });

      const staff = resolveEventAccessPolicy(
        baseInput({
          userProfile: makeProfile(),
          eventMember: makeMember({ role: 'event_mod', teamId: null }),
          eventMeta: { status: 'archived', isHiddenFromHome: true },
        })
      );
      expect(staff.eventAccess).toEqual({ isBlocked: false, blockedReason: null });
    });

    it('grants captains branding-only access on their own team without roster or Users & Roles powers', () => {
      const p = resolveEventAccessPolicy(
        baseInput({
          userProfile: makeProfile(),
          eventMember: makeMember({ role: 'player', teamId: 'team_a', isCaptain: true }),
        })
      );
      expect(p.roleBadgeLabel).toBe('Captain');
      expect(p.nav.teams).toBe(true);
      expect(p.nav.users).toBe(false);
      expect(p.nav.reviewQueue).toBe(false);
      expect(p.nav.designer).toBe(false);
      expect(p.teamsHub.canAccess).toBe(true);
      expect(p.teamsHub.canManageAllTeams).toBe(false);
      expect(p.teamsHub.myCaptainTeamId).toBe('team_a');
      expect(p.teamsHub.canEditBranding).toBe(true);
      expect(p.teamsHub.canSetVotedMvps).toBe(true);
      expect(p.teamsHub.canCreateTeam).toBe(false);
      expect(p.teamsHub.canDeleteTeam).toBe(false);
      expect(p.teamsHub.canPromoteCaptain).toBe(false);
      expect(p.teamsHub.canMutateRoster).toBe(false);
      expect(p.teamsHub.canRemoveMember()).toBe(false);
      expect(p.usersHub.canAccess).toBe(false);
      expect(p.usersHub.canPreRegister).toBe(false);
      expect(p.usersHub.canEditTeamAssignment({ isLegacyAccount: false })).toBe(false);
      expect(p.usersHub.canEditMemberAdminName({ isLegacyAccount: false })).toBe(false);
    });
  });

  describe('strict Admin-only God View (Event Mods = Review Queue only)', () => {
    it('never grants Event Mods God View even when privilegedViewMode is god_view', () => {
      const p = resolveEventAccessPolicy(
        baseInput({
          userProfile: makeProfile({ privilegedViewMode: 'god_view' }),
          eventMember: makeMember({ role: 'event_mod', teamId: 'team_a' }),
          privilegedViewMode: 'god_view',
          config: {
            boardVisibility: 'private',
            adminPrivateViewPolicy: 'all_teams',
            setupModeEnabled: true,
            censorTilesBeforeEvent: true,
            enableOverviewPage: false,
          },
        })
      );

      expect(p.roleBadgeLabel).toBe('Event Mod');
      expect(p.isEventMod).toBe(true);
      expect(p.isEventAdmin).toBe(false);
      expect(p.isEffectiveGodView).toBe(false);
      expect(p.godView).toEqual({
        showToggle: false,
        isLockedByPrivatePolicy: false,
        canToggle: false,
        isActive: false,
        lockedReason: null,
      });

      // Review Queue always open
      expect(p.nav.reviewQueue).toBe(true);
      expect(p.reviewQueue).toEqual({
        canAccess: true,
        canModerate: true,
        canManageAdjustments: true,
      });

      // No Designer / Teams / Users
      expect(p.nav.designer).toBe(false);
      expect(p.nav.teams).toBe(false);
      expect(p.nav.users).toBe(false);
      expect(p.nav.scoreboard).toBe(false);

      // Treated identically to a normal player on Board & Scoreboard
      expect(p.board.isBlockedBySetupMode).toBe(true);
      expect(p.board.isCensored).toBe(true);
      expect(p.board.canBypassGatesWithGodView).toBe(false);
      expect(p.board.canViewAllTeams).toBe(false);
      expect(p.board.isTeamLockedToOwn).toBe(true);
      expect(p.board.canClickLockedTiles).toBe(false);
      expect(p.board.filterVisibleTeams(sampleTeams)).toEqual({ team_a: sampleTeams.team_a });
      expect(p.scoreboard.blockedReason).toBe('setup_mode');
      expect(p.scoreboard.canViewAllTeams).toBe(false);
      expect(p.submission.canEdit('team_b', 'unlocked')).toBe(false);
    });

    it('lets Event Admins toggle God View and blocks cross-team submission edits even in God View', () => {
      const p = resolveEventAccessPolicy(
        baseInput({
          userProfile: makeProfile({ privilegedViewMode: 'god_view' }),
          eventMember: makeMember({ role: 'event_admin', teamId: 'team_a' }),
          privilegedViewMode: 'god_view',
          config: {
            ...baseConfig,
            boardVisibility: 'private',
            adminPrivateViewPolicy: 'allow_toggle',
            setupModeEnabled: true,
            censorTilesBeforeEvent: true,
            enableOverviewPage: false,
          },
        })
      );

      expect(p.roleBadgeLabel).toBe('Event Admin');
      expect(p.isEffectiveGodView).toBe(true);
      expect(p.godView.showToggle).toBe(true);
      expect(p.godView.canToggle).toBe(true);
      expect(p.nav.scoreboard).toBe(true);
      expect(p.nav.designer).toBe(true);
      expect(p.board.isBlockedBySetupMode).toBe(false);
      expect(p.board.showSetupModeWarning).toBe(true);
      expect(p.board.isCensored).toBe(false);
      expect(p.board.canViewAllTeams).toBe(true);
      expect(p.board.canClickLockedTiles).toBe(true);
      expect(p.board.canOpenTileModal('locked')).toBe(true);
      expect(p.scoreboard.blockedReason).toBeNull();
      expect(p.scoreboard.showSetupModeWarning).toBe(true);
      expect(p.scoreboard.canViewAllTeams).toBe(true);

      // Own-team unlocked tile editable, cross-team & locked/verified tiles strictly read-only
      expect(p.submission.canEdit('team_a', 'unlocked')).toBe(true);
      expect(p.submission.canEdit('team_a', 'locked')).toBe(false);
      expect(p.submission.canEdit('team_a', 'verified')).toBe(false);
      expect(p.submission.canEdit('team_b', 'unlocked')).toBe(false);
      expect(p.submission.canEdit('team_b', 'submitted')).toBe(false);
    });
  });

  describe('Fair-Play mode & censorship / overview unification', () => {
    it('enforces censorship, setup mode, and disabled overview in Fair-Play mode for Admins', () => {
      const censored = resolveEventAccessPolicy(
        baseInput({
          userProfile: makeProfile({ isSiteAdmin: true, privilegedViewMode: 'competitor' }),
          eventMember: makeMember({ role: 'event_admin', teamId: 'team_a' }),
          privilegedViewMode: 'competitor',
          config: {
            ...baseConfig,
            censorTilesBeforeEvent: true,
            enableOverviewPage: true,
          },
        })
      );
      expect(censored.isEffectiveGodView).toBe(false);
      expect(censored.board.isCensored).toBe(true);
      expect(censored.board.canBypassGatesWithGodView).toBe(true);
      expect(censored.board.canClickLockedTiles).toBe(false);
      expect(censored.board.canOpenTileModal('unlocked')).toBe(false);
      expect(censored.board.canOpenTileModal('locked')).toBe(false);
      expect(censored.scoreboard.blockedReason).toBe('censored');
      expect(censored.scoreboard.canBypassGatesWithGodView).toBe(true);
      expect(censored.submission.canEdit('team_a', 'unlocked')).toBe(false);
      // Staff hubs remain role-gated even in Fair Play
      expect(censored.nav.reviewQueue).toBe(true);
      expect(censored.reviewQueue.canAccess).toBe(true);
      expect(censored.nav.designer).toBe(true);

      const disabledOverview = resolveEventAccessPolicy(
        baseInput({
          userProfile: makeProfile({ isSiteAdmin: true }),
          eventMember: makeMember({ role: 'event_admin', teamId: 'team_a' }),
          privilegedViewMode: 'competitor',
          config: { ...baseConfig, enableOverviewPage: false },
        })
      );
      expect(disabledOverview.nav.scoreboard).toBe(false);
      expect(disabledOverview.scoreboard.blockedReason).toBe('disabled');
    });
  });

  describe('adminPrivateViewPolicy modes', () => {
    it('force_own_team_if_player locks playing Site/Event Admins on private boards only', () => {
      const playingSiteAdminPrivate = resolveEventAccessPolicy(
        baseInput({
          userProfile: makeProfile({ isSiteAdmin: true, privilegedViewMode: 'god_view' }),
          eventMember: makeMember({ role: 'event_admin', teamId: 'team_a' }),
          privilegedViewMode: 'god_view',
          config: {
            ...baseConfig,
            boardVisibility: 'private',
            adminPrivateViewPolicy: 'force_own_team_if_player',
            censorTilesBeforeEvent: true,
          },
        })
      );
      expect(playingSiteAdminPrivate.godView.isLockedByPrivatePolicy).toBe(true);
      expect(playingSiteAdminPrivate.godView.canToggle).toBe(false);
      expect(playingSiteAdminPrivate.isEffectiveGodView).toBe(false);
      expect(playingSiteAdminPrivate.board.canViewAllTeams).toBe(false);
      expect(playingSiteAdminPrivate.board.isTeamLockedToOwn).toBe(true);
      expect(playingSiteAdminPrivate.board.canBypassGatesWithGodView).toBe(false);
      expect(playingSiteAdminPrivate.board.resolveEffectiveTeamId('team_b')).toBe('team_a');
      expect(playingSiteAdminPrivate.scoreboard.canViewAllTeams).toBe(false);
      expect(playingSiteAdminPrivate.designer.canAccess).toBe(true);
      expect(playingSiteAdminPrivate.reviewQueue.canAccess).toBe(true);

      // Teamless admin keeps God View
      const teamlessAdminPrivate = resolveEventAccessPolicy(
        baseInput({
          userProfile: makeProfile({ isSiteAdmin: true, privilegedViewMode: 'god_view' }),
          eventMember: makeMember({ role: 'event_admin', teamId: null }),
          privilegedViewMode: 'god_view',
          config: {
            ...baseConfig,
            boardVisibility: 'private',
            adminPrivateViewPolicy: 'force_own_team_if_player',
          },
        })
      );
      expect(teamlessAdminPrivate.godView.isLockedByPrivatePolicy).toBe(false);
      expect(teamlessAdminPrivate.godView.canToggle).toBe(true);
      expect(teamlessAdminPrivate.isEffectiveGodView).toBe(true);
      expect(teamlessAdminPrivate.board.canViewAllTeams).toBe(true);

      // Public board does NOT lock playing admin
      const playingAdminPublic = resolveEventAccessPolicy(
        baseInput({
          userProfile: makeProfile({ isSiteAdmin: true, privilegedViewMode: 'god_view' }),
          eventMember: makeMember({ role: 'event_admin', teamId: 'team_a' }),
          privilegedViewMode: 'god_view',
          config: {
            ...baseConfig,
            boardVisibility: 'public',
            adminPrivateViewPolicy: 'force_own_team_if_player',
          },
        })
      );
      expect(playingAdminPublic.godView.isLockedByPrivatePolicy).toBe(false);
      expect(playingAdminPublic.isEffectiveGodView).toBe(true);
    });

    it('all_teams shows all teams to Admins even in Fair Play without bypassing censor/setup', () => {
      const p = resolveEventAccessPolicy(
        baseInput({
          userProfile: makeProfile({ privilegedViewMode: 'competitor' }),
          eventMember: makeMember({ role: 'event_admin', teamId: 'team_a' }),
          privilegedViewMode: 'competitor',
          config: {
            ...baseConfig,
            boardVisibility: 'private',
            adminPrivateViewPolicy: 'all_teams',
            censorTilesBeforeEvent: true,
          },
        })
      );
      expect(p.isEffectiveGodView).toBe(false);
      expect(p.board.canViewAllTeams).toBe(true);
      expect(p.board.isTeamLockedToOwn).toBe(false);
      expect(p.scoreboard.canViewAllTeams).toBe(true);
      expect(p.board.isCensored).toBe(true);
      expect(p.board.canClickLockedTiles).toBe(false);
      expect(p.scoreboard.blockedReason).toBe('censored');
    });
  });

  describe('archived & offline rules', () => {
    it('locks event-scoped writes when archived even for Site Admin, while preserving lifecycle & global user controls', () => {
      const p = resolveEventAccessPolicy(
        baseInput({
          userProfile: makeProfile({ isSiteAdmin: true, uid: 'discord_siteadmin' }),
          eventMember: makeMember({ role: 'event_admin', teamId: 'team_a' }),
          privilegedViewMode: 'god_view',
          eventStatus: 'archived',
        })
      );

      expect(p.isArchived).toBe(true);
      expect(p.submission.canEdit('team_a', 'unlocked')).toBe(false);
      expect(p.reviewQueue.canModerate).toBe(false);
      expect(p.teamsHub.canMutateRoster).toBe(false);
      expect(p.teamsHub.canEditBranding).toBe(false);
      expect(p.teamsHub.canSetVotedMvps).toBe(false);
      expect(p.teamsHub.canCreateTeam).toBe(false);
      expect(p.teamsHub.canDeleteTeam).toBe(false);
      expect(p.usersHub.canPreRegister).toBe(false);
      expect(p.usersHub.canEditEventRole({ isLegacyAccount: false })).toBe(false);
      expect(p.usersHub.canEditTeamAssignment({ isLegacyAccount: false })).toBe(false);
      expect(p.usersHub.canEditMemberAdminName({ isLegacyAccount: false })).toBe(false);
      expect(
        p.usersHub.canToggleCaptain({ isLegacyAccount: false }, { teamId: 'team_a' })
      ).toBe(false);
      expect(
        p.usersHub.canRemoveEventMember({ uid: 'discord_other', role: 'player' }, 2)
      ).toBe(false);
      expect(p.designer.isReadOnly).toBe(true);

      // Preserved Site Admin & Event Admin lifecycle controls
      expect(p.designer.canManageLifecycle).toBe(true);
      expect(p.siteAdmin.canAccess).toBe(true);
      expect(p.siteAdmin.canManageSite).toBe(true);
      expect(
        p.siteAdmin.canToggleSiteAdmin({ uid: 'discord_other', isLegacyAccount: false })
      ).toBe(true);
      expect(
        p.siteAdmin.canToggleSiteAdmin({ uid: 'discord_siteadmin', isLegacyAccount: false })
      ).toBe(false);
      expect(
        p.siteAdmin.canToggleSiteAdmin({ uid: 'legacy_old', isLegacyAccount: true })
      ).toBe(false);
    });

    it('gates direct writes when offline while keeping Board Designer local drafts editable', () => {
      const p = resolveEventAccessPolicy(
        baseInput({
          userProfile: makeProfile({ isSiteAdmin: true, uid: 'discord_siteadmin' }),
          eventMember: makeMember({ role: 'event_admin', teamId: 'team_a' }),
          privilegedViewMode: 'god_view',
          eventStatus: 'active',
          isOnline: true,
          isDbConnected: false,
        })
      );

      expect(p.isOffline).toBe(true);
      expect(p.submission.canEdit('team_a', 'unlocked')).toBe(false);
      expect(p.reviewQueue.canModerate).toBe(false);
      expect(p.teamsHub.canMutateRoster).toBe(false);
      expect(p.teamsHub.canEditBranding).toBe(false);
      expect(p.teamsHub.canSetVotedMvps).toBe(false);
      expect(p.teamsHub.canCreateTeam).toBe(false);
      expect(p.usersHub.canPreRegister).toBe(false);
      expect(p.usersHub.canEditMemberAdminName({ isLegacyAccount: false })).toBe(false);
      expect(
        p.usersHub.canRemoveEventMember({ uid: 'discord_other', role: 'player' }, 2)
      ).toBe(false);
      expect(
        p.siteAdmin.canToggleSiteAdmin({ uid: 'discord_other', isLegacyAccount: false })
      ).toBe(false);
      expect(p.designer.canManageLifecycle).toBe(false);
      expect(p.designer.isReadOnly).toBe(false);
    });

    it('guards Event Admin member removal against self-removal, last admin, and non-admins', () => {
      const adminPolicy = resolveEventAccessPolicy(
        baseInput({
          userProfile: makeProfile({ uid: 'discord_admin1' }),
          eventMember: makeMember({ uid: 'discord_admin1', role: 'event_admin' }),
          eventStatus: 'active',
          isOnline: true,
          isDbConnected: true,
        })
      );
      expect(
        adminPolicy.usersHub.canRemoveEventMember({ uid: 'discord_other', role: 'player' }, 1)
      ).toBe(true);
      expect(
        adminPolicy.usersHub.canRemoveEventMember({ uid: 'discord_admin1', role: 'event_admin' }, 2)
      ).toBe(false);
      expect(
        adminPolicy.usersHub.canRemoveEventMember({ uid: 'discord_admin2', role: 'event_admin' }, 1)
      ).toBe(false);
      expect(
        adminPolicy.usersHub.canRemoveEventMember({ uid: 'discord_admin2', role: 'event_admin' }, 2)
      ).toBe(true);

      const modPolicy = resolveEventAccessPolicy(
        baseInput({
          userProfile: makeProfile({ uid: 'discord_mod1' }),
          eventMember: makeMember({ uid: 'discord_mod1', role: 'event_mod' }),
          eventStatus: 'active',
          isOnline: true,
          isDbConnected: true,
        })
      );
      expect(
        modPolicy.usersHub.canRemoveEventMember({ uid: 'discord_other', role: 'player' }, 2)
      ).toBe(false);
    });

    it('gates nav.rules during setup mode and censor mode unless showRulesWhenCensored or God View is active', () => {
      const activeSpectator = resolveEventAccessPolicy(baseInput());
      expect(activeSpectator.nav.rules).toBe(true);

      const censoredHidden = resolveEventAccessPolicy(
        baseInput({
          config: {
            ...baseConfig,
            censorTilesBeforeEvent: true,
            showRulesWhenCensored: false,
          },
        })
      );
      expect(censoredHidden.nav.rules).toBe(false);

      const censoredShown = resolveEventAccessPolicy(
        baseInput({
          config: {
            ...baseConfig,
            censorTilesBeforeEvent: true,
            showRulesWhenCensored: true,
          },
        })
      );
      expect(censoredShown.nav.rules).toBe(true);

      const setupHidden = resolveEventAccessPolicy(
        baseInput({
          config: {
            ...baseConfig,
            setupModeEnabled: true,
            showRulesWhenCensored: true,
          },
        })
      );
      expect(setupHidden.nav.rules).toBe(false);

      const godViewSetup = resolveEventAccessPolicy(
        baseInput({
          userProfile: makeProfile({ privilegedViewMode: 'god_view' }),
          eventMember: makeMember({ role: 'event_admin', teamId: null }),
          privilegedViewMode: 'god_view',
          config: {
            ...baseConfig,
            setupModeEnabled: true,
            censorTilesBeforeEvent: true,
            showRulesWhenCensored: false,
          },
        })
      );
      expect(godViewSetup.nav.rules).toBe(true);
    });

    it('gates canResetTeamProgress to non-archived Event Admins and canResetEventProgress to Draft Event Admins', () => {
      const draftAdmin = resolveEventAccessPolicy(
        baseInput({
          userProfile: makeProfile(),
          eventMember: makeMember({ role: 'event_admin', teamId: null }),
          eventStatus: 'draft',
        })
      );
      expect(draftAdmin.teamsHub.canResetTeamProgress).toBe(true);
      expect(draftAdmin.designer.canResetEventProgress).toBe(true);

      const activeAdmin = resolveEventAccessPolicy(
        baseInput({
          userProfile: makeProfile(),
          eventMember: makeMember({ role: 'event_admin', teamId: null }),
          eventStatus: 'active',
        })
      );
      expect(activeAdmin.teamsHub.canResetTeamProgress).toBe(true);
      expect(activeAdmin.designer.canResetEventProgress).toBe(false);

      const archivedAdmin = resolveEventAccessPolicy(
        baseInput({
          userProfile: makeProfile(),
          eventMember: makeMember({ role: 'event_admin', teamId: null }),
          eventStatus: 'archived',
        })
      );
      expect(archivedAdmin.teamsHub.canResetTeamProgress).toBe(false);
      expect(archivedAdmin.designer.canResetEventProgress).toBe(false);

      const offlineDraftAdmin = resolveEventAccessPolicy(
        baseInput({
          userProfile: makeProfile(),
          eventMember: makeMember({ role: 'event_admin', teamId: null }),
          eventStatus: 'draft',
          isDbConnected: false,
        })
      );
      expect(offlineDraftAdmin.teamsHub.canResetTeamProgress).toBe(false);
      expect(offlineDraftAdmin.designer.canResetEventProgress).toBe(false);

      const draftMod = resolveEventAccessPolicy(
        baseInput({
          userProfile: makeProfile(),
          eventMember: makeMember({ role: 'event_mod', teamId: null }),
          eventStatus: 'draft',
        })
      );
      expect(draftMod.teamsHub.canResetTeamProgress).toBe(false);
      expect(draftMod.designer.canResetEventProgress).toBe(false);
    });
  });

  describe('ADR-0010 Scoreboard Visibility, Standings-Only, Captain-Only Submissions & Adjustments', () => {
    it('derives resolveScoreboardVisibility from legacy enableOverviewPage and explicit settings', () => {
      expect(
        resolveScoreboardVisibility({ boardVisibility: 'public', enableOverviewPage: true })
      ).toBe('public');
      expect(
        resolveScoreboardVisibility({ boardVisibility: 'private', enableOverviewPage: true })
      ).toBe('own_team_only');
      expect(
        resolveScoreboardVisibility({ boardVisibility: 'public', enableOverviewPage: false })
      ).toBe('disabled');
      expect(
        resolveScoreboardVisibility({
          boardVisibility: 'private',
          enableOverviewPage: true,
          scoreboardVisibility: 'public',
        })
      ).toBe('public');
      expect(
        resolveScoreboardVisibility({
          boardVisibility: 'public',
          enableOverviewPage: true,
          scoreboardVisibility: 'own_team_only',
        })
      ).toBe('public');
    });

    it('enables standings-only view on private boards with public/members_only scoreboardVisibility', () => {
      const spectator = resolveEventAccessPolicy(
        baseInput({
          config: {
            ...baseConfig,
            boardVisibility: 'private',
            scoreboardVisibility: 'public',
          },
        })
      );
      expect(spectator.scoreboard.visibility).toBe('public');
      expect(spectator.scoreboard.isStandingsOnly).toBe(true);
      expect(spectator.scoreboard.canSeeContributorNames).toBe(false);
      expect(spectator.scoreboard.blockedReason).toBeNull();
      expect(spectator.nav.scoreboard).toBe(true);

      const spectatorMembersOnly = resolveEventAccessPolicy(
        baseInput({
          config: {
            ...baseConfig,
            boardVisibility: 'private',
            scoreboardVisibility: 'members_only',
          },
        })
      );
      expect(spectatorMembersOnly.scoreboard.blockedReason).toBe('auth_required');
      expect(spectatorMembersOnly.nav.scoreboard).toBe(false);

      const memberMembersOnly = resolveEventAccessPolicy(
        baseInput({
          userProfile: makeProfile(),
          eventMember: makeMember({ role: 'player', teamId: 'team_a' }),
          config: {
            ...baseConfig,
            boardVisibility: 'private',
            scoreboardVisibility: 'members_only',
          },
        })
      );
      expect(memberMembersOnly.scoreboard.blockedReason).toBeNull();
      expect(memberMembersOnly.scoreboard.isStandingsOnly).toBe(true);
      expect(memberMembersOnly.scoreboard.canSeeContributorNames).toBe(false);
      expect(memberMembersOnly.nav.scoreboard).toBe(true);
    });

    it('enforces captainOnlySubmissions and grants reviewQueue.canManageAdjustments to Mods/Admins', () => {
      const regularPlayer = resolveEventAccessPolicy(
        baseInput({
          userProfile: makeProfile(),
          eventMember: makeMember({ role: 'player', teamId: 'team_a', isCaptain: false }),
          config: { ...baseConfig, captainOnlySubmissions: true },
        })
      );
      expect(regularPlayer.submission.canEdit('team_a', 'unlocked')).toBe(false);
      expect(regularPlayer.reviewQueue.canManageAdjustments).toBe(false);

      const captain = resolveEventAccessPolicy(
        baseInput({
          userProfile: makeProfile(),
          eventMember: makeMember({ role: 'player', teamId: 'team_a', isCaptain: true }),
          config: { ...baseConfig, captainOnlySubmissions: true },
        })
      );
      expect(captain.submission.canEdit('team_a', 'unlocked')).toBe(true);
      expect(captain.submission.canEdit('team_b', 'unlocked')).toBe(false);

      const mod = resolveEventAccessPolicy(
        baseInput({
          userProfile: makeProfile(),
          eventMember: makeMember({ role: 'event_mod', teamId: null }),
        })
      );
      expect(mod.reviewQueue.canManageAdjustments).toBe(true);

      const archivedMod = resolveEventAccessPolicy(
        baseInput({
          userProfile: makeProfile(),
          eventMember: makeMember({ role: 'event_mod', teamId: null }),
          eventStatus: 'archived',
        })
      );
      expect(archivedMod.reviewQueue.canManageAdjustments).toBe(false);
    });

    it('restricts submission.canViewDetails to own team members and Event Admins in God View', () => {
      const spectator = resolveEventAccessPolicy(baseInput());
      expect(spectator.submission.canViewDetails('team_a')).toBe(false);
      expect(spectator.submission.canViewDetails(null)).toBe(false);
      expect(spectator.submission.canViewDetails(undefined)).toBe(false);

      const player = resolveEventAccessPolicy(
        baseInput({
          userProfile: makeProfile(),
          eventMember: makeMember({ role: 'player', teamId: 'team_a' }),
        })
      );
      expect(player.submission.canViewDetails('team_a')).toBe(true);
      expect(player.submission.canViewDetails('team_b')).toBe(false);
      expect(player.submission.canViewDetails(null)).toBe(false);

      const mod = resolveEventAccessPolicy(
        baseInput({
          userProfile: makeProfile(),
          eventMember: makeMember({ role: 'event_mod', teamId: 'team_a' }),
          privilegedViewMode: 'god_view',
        })
      );
      expect(mod.submission.canViewDetails('team_a')).toBe(true);
      expect(mod.submission.canViewDetails('team_b')).toBe(false);

      const fairPlayAdmin = resolveEventAccessPolicy(
        baseInput({
          userProfile: makeProfile(),
          eventMember: makeMember({ role: 'event_admin', teamId: 'team_a' }),
          privilegedViewMode: 'competitor',
        })
      );
      expect(fairPlayAdmin.submission.canViewDetails('team_a')).toBe(true);
      expect(fairPlayAdmin.submission.canViewDetails('team_b')).toBe(false);

      const godViewAdmin = resolveEventAccessPolicy(
        baseInput({
          userProfile: makeProfile(),
          eventMember: makeMember({ role: 'event_admin', teamId: 'team_a' }),
          privilegedViewMode: 'god_view',
        })
      );
      expect(godViewAdmin.submission.canViewDetails('team_a')).toBe(true);
      expect(godViewAdmin.submission.canViewDetails('team_b')).toBe(true);
      expect(godViewAdmin.submission.canViewDetails(null)).toBe(false);
    });
  });
});
