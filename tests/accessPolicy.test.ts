import { describe, it, expect } from 'vitest';
import {
  normalizeViewAsSelection,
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
      expect(
        resolveScoreboardVisibility({ boardVisibility: 'members_only', enableOverviewPage: true })
      ).toBe('members_only');
      expect(
        resolveScoreboardVisibility({
          boardVisibility: 'members_only',
          enableOverviewPage: true,
          scoreboardVisibility: 'own_team_only',
        })
      ).toBe('members_only');
      expect(
        resolveScoreboardVisibility({ boardVisibility: 'members_only', enableOverviewPage: false })
      ).toBe('disabled');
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
      expect(spectator.scoreboard.canSeeContributorNames).toBe(true);
      expect(spectator.scoreboard.blockedReason).toBeNull();
      expect(spectator.nav.scoreboard).toBe(true);

      const spectatorNoContrib = resolveEventAccessPolicy(
        baseInput({
          config: {
            ...baseConfig,
            boardVisibility: 'private',
            scoreboardVisibility: 'public',
            visibilityConfig: {
              showRivalStage: true,
              showRivalScores: true,
              showProgressChart: true,
              showActivityFeed: true,
              showActivityContributors: false,
              maskLockedBoardActivity: true,
              standingsScope: 'all',
            },
          },
        })
      );
      expect(spectatorNoContrib.scoreboard.canSeeContributorNames).toBe(false);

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
      expect(memberMembersOnly.scoreboard.canSeeContributorNames).toBe(true);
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

  describe('Event Admin View As preview mode', () => {
    it('normalizeViewAsSelection clears team for spectator and auto-selects first team for captain when available', () => {
      expect(
        normalizeViewAsSelection(
          { role: 'spectator', teamId: 'team_a', eventState: 'current' },
          ['team_a', 'team_b']
        )
      ).toEqual({ role: 'spectator', teamId: null, eventState: 'current' });

      expect(
        normalizeViewAsSelection(
          { role: 'captain', teamId: null, eventState: 'simulate_live' },
          ['team_a', 'team_b']
        )
      ).toEqual({ role: 'captain', teamId: 'team_a', eventState: 'simulate_live' });

      expect(
        normalizeViewAsSelection(
          { role: 'captain', teamId: null, eventState: 'simulate_live' },
          []
        )
      ).toEqual({ role: 'captain', teamId: null, eventState: 'simulate_live' });

      expect(
        normalizeViewAsSelection(
          { role: 'player', teamId: 'missing_team', eventState: 'current' },
          ['team_a', 'team_b']
        )
      ).toEqual({ role: 'player', teamId: null, eventState: 'current' });

      expect(
        normalizeViewAsSelection(
          { role: 'captain', teamId: 'missing_team', eventState: 'current' },
          ['team_a', 'team_b']
        )
      ).toEqual({ role: 'captain', teamId: 'team_a', eventState: 'current' });
    });

    it('restricts preview.canUse to Event Admins and ignores viewAs for all other roles', () => {
      const admin = resolveEventAccessPolicy(
        baseInput({
          userProfile: makeProfile(),
          eventMember: makeMember({ role: 'event_admin', teamId: null }),
        })
      );
      expect(admin.preview.canUse).toBe(true);
      expect(admin.preview.isActive).toBe(false);

      const nonAdmins: EventAccessPolicyInput[] = [
        baseInput({ viewAs: { role: 'captain', teamId: 'team_a', eventState: 'simulate_live' } }),
        baseInput({
          userProfile: makeProfile({ isSiteAdmin: true }),
          eventMember: null,
          viewAs: { role: 'event_mod', teamId: null, eventState: 'simulate_live' },
        }),
        baseInput({
          userProfile: makeProfile(),
          eventMember: makeMember({ role: 'event_mod', teamId: null }),
          viewAs: { role: 'player', teamId: 'team_a', eventState: 'simulate_live' },
        }),
        baseInput({
          userProfile: makeProfile(),
          eventMember: makeMember({ role: 'player', teamId: 'team_a', isCaptain: true }),
          viewAs: { role: 'spectator', teamId: null, eventState: 'simulate_live' },
        }),
      ];

      for (const input of nonAdmins) {
        const res = resolveEventAccessPolicy(input);
        expect(res.preview.canUse).toBe(false);
        expect(res.preview.isActive).toBe(false);
        expect(res.preview.isReadOnly).toBe(false);
      }
    });

    it('enforces Fair-Play lock on private boards with force_own_team_if_player', () => {
      const playingAdmin = resolveEventAccessPolicy(
        baseInput({
          userProfile: makeProfile(),
          eventMember: makeMember({ role: 'event_admin', teamId: 'team_a' }),
          config: {
            ...baseConfig,
            boardVisibility: 'private',
            adminPrivateViewPolicy: 'force_own_team_if_player',
          },
          viewAs: { role: 'captain', teamId: 'team_b', eventState: 'simulate_live' },
        })
      );
      expect(playingAdmin.preview.canUse).toBe(false);
      expect(playingAdmin.preview.isActive).toBe(false);
      expect(playingAdmin.userTeamId).toBe('team_a');

      const teamlessAdmin = resolveEventAccessPolicy(
        baseInput({
          userProfile: makeProfile(),
          eventMember: makeMember({ role: 'event_admin', teamId: null }),
          config: {
            ...baseConfig,
            boardVisibility: 'private',
            adminPrivateViewPolicy: 'force_own_team_if_player',
          },
          viewAs: { role: 'captain', teamId: 'team_b', eventState: 'simulate_live' },
        })
      );
      expect(teamlessAdmin.preview.canUse).toBe(true);
      expect(teamlessAdmin.preview.isActive).toBe(true);
      expect(teamlessAdmin.userTeamId).toBe('team_b');
    });

    it('simulates Spectator, Player, Captain, and Event Mod permissions accurately', () => {
      const adminProfile = makeProfile({ isSiteAdmin: true });
      const adminMember = makeMember({ role: 'event_admin', teamId: null });
      const privateCaptainConfig: EventAccessPolicyInput['config'] = {
        ...baseConfig,
        boardVisibility: 'private',
        scoreboardVisibility: 'members_only',
        captainOnlySubmissions: true,
      };

      const spectator = resolveEventAccessPolicy(
        baseInput({
          userProfile: adminProfile,
          eventMember: adminMember,
          privilegedViewMode: 'god_view',
          config: privateCaptainConfig,
          viewAs: { role: 'spectator', teamId: 'team_a', eventState: 'current' },
        })
      );
      expect(spectator.preview.isActive).toBe(true);
      expect(spectator.preview.isReadOnly).toBe(true);
      expect(spectator.isAuthenticated).toBe(false);
      expect(spectator.userTeamId).toBeNull();
      expect(spectator.godView.showToggle).toBe(false);
      expect(spectator.nav.reviewQueue).toBe(false);
      expect(spectator.nav.designer).toBe(false);
      expect(spectator.nav.teams).toBe(false);
      expect(spectator.nav.users).toBe(false);
      expect(spectator.scoreboard.blockedReason).toBe('auth_required');
      expect(spectator.board.filterVisibleTeams(sampleTeams)).toEqual({});
      expect(spectator.submission.canEdit('team_a', 'unlocked')).toBe(false);
      expect(spectator.siteAdmin.canAccess).toBe(false);

      const player = resolveEventAccessPolicy(
        baseInput({
          userProfile: adminProfile,
          eventMember: adminMember,
          config: privateCaptainConfig,
          viewAs: { role: 'player', teamId: 'team_a', eventState: 'current' },
        })
      );
      expect(player.roleBadgeLabel).toBe('Player');
      expect(player.submission.isOwnTeam('team_a')).toBe(true);
      expect(player.submission.canEdit('team_a', 'unlocked')).toBe(false);
      expect(player.nav.teams).toBe(false);
      expect(player.nav.reviewQueue).toBe(false);
      expect(player.nav.designer).toBe(false);
      expect(player.board.filterVisibleTeams(sampleTeams)).toEqual({ team_a: sampleTeams.team_a });

      const teamlessPlayer = resolveEventAccessPolicy(
        baseInput({
          userProfile: adminProfile,
          eventMember: adminMember,
          config: privateCaptainConfig,
          viewAs: { role: 'player', teamId: null, eventState: 'current' },
        })
      );
      expect(teamlessPlayer.userTeamId).toBeNull();
      expect(teamlessPlayer.submission.isOwnTeam('team_a')).toBe(false);
      expect(teamlessPlayer.board.filterVisibleTeams(sampleTeams)).toEqual({});

      const captain = resolveEventAccessPolicy(
        baseInput({
          userProfile: adminProfile,
          eventMember: adminMember,
          config: privateCaptainConfig,
          viewAs: { role: 'captain', teamId: 'team_b', eventState: 'current' },
        })
      );
      expect(captain.roleBadgeLabel).toBe('Captain');
      expect(captain.nav.teams).toBe(true);
      expect(captain.teamsHub.myCaptainTeamId).toBe('team_b');
      expect(captain.teamsHub.canEditBranding).toBe(true);
      expect(captain.teamsHub.canSetVotedMvps).toBe(true);
      expect(captain.teamsHub.canMutateRoster).toBe(false);
      expect(captain.submission.canEdit('team_b', 'unlocked')).toBe(true);
      expect(captain.submission.canEdit('team_a', 'unlocked')).toBe(false);

      const mod = resolveEventAccessPolicy(
        baseInput({
          userProfile: adminProfile,
          eventMember: adminMember,
          privilegedViewMode: 'god_view',
          config: privateCaptainConfig,
          viewAs: { role: 'event_mod', teamId: 'team_a', eventState: 'current' },
        })
      );
      expect(mod.roleBadgeLabel).toBe('Event Mod');
      expect(mod.isEffectiveGodView).toBe(false);
      expect(mod.godView.showToggle).toBe(false);
      expect(mod.nav.reviewQueue).toBe(true);
      expect(mod.nav.designer).toBe(false);
      expect(mod.nav.users).toBe(false);
      expect(mod.reviewQueue.canModerate).toBe(true);
      expect(mod.reviewQueue.canManageAdjustments).toBe(true);
      expect(mod.preview.realIsEventAdmin).toBe(true);
      expect(mod.preview.realIsEventMod).toBe(true);
    });

    it('simulates Current, Live, and Censored event states on a draft setup event', () => {
      const draftInput = (
        eventState: 'current' | 'simulate_live' | 'simulate_censored',
        showRulesWhenCensored = false
      ) =>
        resolveEventAccessPolicy(
          baseInput({
            userProfile: makeProfile(),
            eventMember: makeMember({ role: 'event_admin', teamId: null }),
            eventStatus: 'draft',
            config: {
              ...baseConfig,
              setupModeEnabled: true,
              censorTilesBeforeEvent: true,
              showRulesWhenCensored,
            },
            viewAs: { role: 'player', teamId: 'team_a', eventState },
          })
        );

      const current = draftInput('current');
      expect(current.eventAccess.isBlocked).toBe(true);
      expect(current.eventAccess.blockedReason).toBe('draft');
      expect(current.preview.canUsePrivateBoardArt).toBe(false);
      expect(current.preview.canUsePrivateRules).toBe(false);

      const live = draftInput('simulate_live');
      expect(live.eventAccess.isBlocked).toBe(false);
      expect(live.board.isBlockedBySetupMode).toBe(false);
      expect(live.board.isCensored).toBe(false);
      expect(live.preview.canUsePrivateBoardArt).toBe(true);
      expect(live.preview.canUsePrivateRules).toBe(true);
      expect(live.nav.rules).toBe(true);

      const censoredHiddenRules = draftInput('simulate_censored', false);
      expect(censoredHiddenRules.eventAccess.isBlocked).toBe(false);
      expect(censoredHiddenRules.board.isCensored).toBe(true);
      expect(censoredHiddenRules.scoreboard.blockedReason).toBe('censored');
      expect(censoredHiddenRules.preview.canUsePrivateBoardArt).toBe(false);
      expect(censoredHiddenRules.nav.rules).toBe(false);
      expect(censoredHiddenRules.preview.canUsePrivateRules).toBe(false);

      const censoredShownRules = draftInput('simulate_censored', true);
      expect(censoredShownRules.board.isCensored).toBe(true);
      expect(censoredShownRules.nav.rules).toBe(true);
      expect(censoredShownRules.preview.canUsePrivateRules).toBe(true);
    });
  });

  describe('members_only boards, visibilityConfig, and recap document visibility', () => {
    it('blocks non-members on members_only boards and defaults scoreboardVisibility to members_only', () => {
      const spectator = resolveEventAccessPolicy(
        baseInput({
          config: {
            ...baseConfig,
            boardVisibility: 'members_only',
            scoreboardVisibility: undefined,
          },
        })
      );
      expect(spectator.board.isBlockedByAuth).toBe(true);
      expect(spectator.board.canViewAllTeams).toBe(false);
      expect(spectator.scoreboard.visibility).toBe('members_only');
      expect(spectator.scoreboard.blockedReason).toBe('auth_required');

      const member = resolveEventAccessPolicy(
        baseInput({
          userProfile: makeProfile(),
          eventMember: makeMember({ role: 'player', teamId: 'team_a' }),
          config: {
            ...baseConfig,
            boardVisibility: 'members_only',
            scoreboardVisibility: undefined,
          },
        })
      );
      expect(member.board.isBlockedByAuth).toBe(false);
      expect(member.board.canViewAllTeams).toBe(true);
      expect(member.scoreboard.blockedReason).toBeNull();
    });

    it('applies visibilityConfig to players and lifts it in God View', () => {
      const visCfg = {
        showRivalStage: false,
        showRivalScores: false,
        showProgressChart: false,
        showActivityFeed: false,
        showActivityContributors: false,
        maskLockedBoardActivity: true,
        standingsScope: 'top_3' as const,
      };
      const player = resolveEventAccessPolicy(
        baseInput({
          userProfile: makeProfile(),
          eventMember: makeMember({ role: 'player', teamId: 'team_a' }),
          config: { ...baseConfig, visibilityConfig: visCfg },
        })
      );
      expect(player.scoreboard.visibilityConfig).toEqual(visCfg);
      expect(player.scoreboard.canSeeContributorNames).toBe(false);

      const godAdmin = resolveEventAccessPolicy(
        baseInput({
          userProfile: makeProfile({ privilegedViewMode: 'god_view' }),
          eventMember: makeMember({ role: 'event_admin', teamId: null }),
          privilegedViewMode: 'god_view',
          config: { ...baseConfig, visibilityConfig: visCfg },
        })
      );
      expect(godAdmin.scoreboard.visibilityConfig).toEqual({
        showRivalStage: true,
        showRivalScores: true,
        showProgressChart: true,
        showActivityFeed: true,
        showActivityContributors: true,
        maskLockedBoardActivity: false,
        standingsScope: 'all',
      });
      expect(godAdmin.scoreboard.canSeeContributorNames).toBe(true);
    });

    it('gates nav.recap across archived_only, always, and staff_only', () => {
      const playerLiveArchivedOnly = resolveEventAccessPolicy(
        baseInput({
          userProfile: makeProfile(),
          eventMember: makeMember({ role: 'player', teamId: 'team_a' }),
          eventMeta: { status: 'active', isHiddenFromHome: false },
          config: { ...baseConfig, recapUrl: 'https://docs.google.com/presentation/d/abc/edit', recapVisibility: 'archived_only' },
        })
      );
      expect(playerLiveArchivedOnly.nav.recap).toBe(false);

      const playerArchived = resolveEventAccessPolicy(
        baseInput({
          userProfile: makeProfile(),
          eventMember: makeMember({ role: 'player', teamId: 'team_a' }),
          eventMeta: { status: 'archived', isHiddenFromHome: false },
          config: { ...baseConfig, recapUrl: 'https://docs.google.com/presentation/d/abc/edit', recapVisibility: 'archived_only' },
        })
      );
      expect(playerArchived.nav.recap).toBe(true);

      const playerStaffOnly = resolveEventAccessPolicy(
        baseInput({
          userProfile: makeProfile(),
          eventMember: makeMember({ role: 'player', teamId: 'team_a' }),
          eventMeta: { status: 'archived', isHiddenFromHome: false },
          config: { ...baseConfig, recapUrl: 'https://docs.google.com/presentation/d/abc/edit', recapVisibility: 'staff_only' },
        })
      );
      expect(playerStaffOnly.nav.recap).toBe(false);

      const modStaffOnly = resolveEventAccessPolicy(
        baseInput({
          userProfile: makeProfile(),
          eventMember: makeMember({ role: 'event_mod', teamId: null }),
          eventMeta: { status: 'active', isHiddenFromHome: false },
          config: { ...baseConfig, recapUrl: 'https://docs.google.com/presentation/d/abc/edit', recapVisibility: 'staff_only' },
        })
      );
      expect(modStaffOnly.nav.recap).toBe(true);

      const modArchivedOnly = resolveEventAccessPolicy(
        baseInput({
          userProfile: makeProfile(),
          eventMember: makeMember({ role: 'event_mod', teamId: null }),
          eventMeta: { status: 'active', isHiddenFromHome: false },
          config: { ...baseConfig, recapUrl: 'https://docs.google.com/presentation/d/abc/edit', recapVisibility: 'archived_only' },
        })
      );
      expect(modArchivedOnly.nav.recap).toBe(false);
      expect(modArchivedOnly.nav.canUsePrivateRecap).toBe(false);

      const fairPlayAdminArchivedOnly = resolveEventAccessPolicy(
        baseInput({
          userProfile: makeProfile({ privilegedViewMode: 'competitor' }),
          eventMember: makeMember({ role: 'event_admin', teamId: 'team_a' }),
          privilegedViewMode: 'competitor',
          eventMeta: { status: 'active', isHiddenFromHome: false },
          config: { ...baseConfig, recapUrl: 'https://docs.google.com/presentation/d/abc/edit', recapVisibility: 'archived_only' },
        })
      );
      expect(fairPlayAdminArchivedOnly.nav.recap).toBe(false);
      expect(fairPlayAdminArchivedOnly.nav.canUsePrivateRecap).toBe(false);

      const godAdminArchivedOnly = resolveEventAccessPolicy(
        baseInput({
          userProfile: makeProfile({ privilegedViewMode: 'god_view' }),
          eventMember: makeMember({ role: 'event_admin', teamId: 'team_a' }),
          privilegedViewMode: 'god_view',
          eventMeta: { status: 'active', isHiddenFromHome: false },
          config: { ...baseConfig, recapUrl: 'https://docs.google.com/presentation/d/abc/edit', recapVisibility: 'archived_only' },
        })
      );
      expect(godAdminArchivedOnly.nav.recap).toBe(true);
      expect(godAdminArchivedOnly.nav.canUsePrivateRecap).toBe(true);

      expect(modStaffOnly.nav.canUsePrivateRecap).toBe(true);
    });

    it('restricts board.canBypassBoardLocks strictly to effective God View', () => {
      const spectator = resolveEventAccessPolicy(baseInput({}));
      expect(spectator.board.canBypassBoardLocks).toBe(false);

      const player = resolveEventAccessPolicy(
        baseInput({
          userProfile: makeProfile(),
          eventMember: makeMember({ role: 'player', teamId: 'team_a' }),
        })
      );
      expect(player.board.canBypassBoardLocks).toBe(false);

      const mod = resolveEventAccessPolicy(
        baseInput({
          userProfile: makeProfile({ privilegedViewMode: 'god_view' }),
          eventMember: makeMember({ role: 'event_mod', teamId: null }),
          privilegedViewMode: 'god_view',
        })
      );
      expect(mod.board.canBypassBoardLocks).toBe(false);

      const fairPlayAdmin = resolveEventAccessPolicy(
        baseInput({
          userProfile: makeProfile({ privilegedViewMode: 'competitor' }),
          eventMember: makeMember({ role: 'event_admin', teamId: 'team_a' }),
          privilegedViewMode: 'competitor',
        })
      );
      expect(fairPlayAdmin.board.canBypassBoardLocks).toBe(false);

      const lockedPlayingAdmin = resolveEventAccessPolicy(
        baseInput({
          userProfile: makeProfile({ privilegedViewMode: 'god_view' }),
          eventMember: makeMember({ role: 'event_admin', teamId: 'team_a' }),
          privilegedViewMode: 'god_view',
          config: {
            ...baseConfig,
            boardVisibility: 'private',
            adminPrivateViewPolicy: 'force_own_team_if_player',
          },
        })
      );
      expect(lockedPlayingAdmin.board.canBypassBoardLocks).toBe(false);

      const viewAsMod = resolveEventAccessPolicy(
        baseInput({
          userProfile: makeProfile({ privilegedViewMode: 'god_view' }),
          eventMember: makeMember({ role: 'event_admin', teamId: null }),
          privilegedViewMode: 'god_view',
          viewAs: { role: 'event_mod', teamId: 'team_a', eventState: 'current' },
        })
      );
      expect(viewAsMod.board.canBypassBoardLocks).toBe(false);

      const godAdmin = resolveEventAccessPolicy(
        baseInput({
          userProfile: makeProfile({ privilegedViewMode: 'god_view' }),
          eventMember: makeMember({ role: 'event_admin', teamId: 'team_a' }),
          privilegedViewMode: 'god_view',
        })
      );
      expect(godAdmin.board.canBypassBoardLocks).toBe(true);
    });

    it('exposes canonical private-asset flags matching preview flags across states', () => {
      const player = resolveEventAccessPolicy(
        baseInput({
          userProfile: makeProfile(),
          eventMember: makeMember({ role: 'player', teamId: 'team_a' }),
          config: { ...baseConfig, setupModeEnabled: false, censorTilesBeforeEvent: false },
        })
      );
      expect(player.board.canUsePrivateArt).toBe(false);
      expect(player.nav.canUsePrivateRules).toBe(false);
      expect(player.nav.canUsePrivateRecap).toBe(false);

      const draftFairPlay = resolveEventAccessPolicy(
        baseInput({
          userProfile: makeProfile({ privilegedViewMode: 'competitor' }),
          eventMember: makeMember({ role: 'event_admin', teamId: null }),
          privilegedViewMode: 'competitor',
          eventStatus: 'draft',
          config: {
            ...baseConfig,
            setupModeEnabled: true,
            censorTilesBeforeEvent: true,
            showRulesWhenCensored: false,
            recapVisibility: 'staff_only',
          },
        })
      );
      expect(draftFairPlay.board.canUsePrivateArt).toBe(false);
      expect(draftFairPlay.nav.canUsePrivateRules).toBe(false);
      expect(draftFairPlay.nav.canUsePrivateRecap).toBe(false);

      const censoredShowRules = resolveEventAccessPolicy(
        baseInput({
          userProfile: makeProfile({ privilegedViewMode: 'competitor' }),
          eventMember: makeMember({ role: 'event_mod', teamId: null }),
          privilegedViewMode: 'competitor',
          eventStatus: 'active',
          config: {
            ...baseConfig,
            setupModeEnabled: false,
            censorTilesBeforeEvent: true,
            showRulesWhenCensored: true,
            recapVisibility: 'staff_only',
          },
        })
      );
      expect(censoredShowRules.board.canUsePrivateArt).toBe(false);
      expect(censoredShowRules.nav.canUsePrivateRules).toBe(true);
      expect(censoredShowRules.nav.canUsePrivateRecap).toBe(true);

      const viewAsLive = resolveEventAccessPolicy(
        baseInput({
          userProfile: makeProfile(),
          eventMember: makeMember({ role: 'event_admin', teamId: null }),
          eventStatus: 'draft',
          config: {
            ...baseConfig,
            setupModeEnabled: true,
            censorTilesBeforeEvent: true,
            showRulesWhenCensored: false,
            recapVisibility: 'staff_only',
          },
          viewAs: { role: 'player', teamId: 'team_a', eventState: 'simulate_live' },
        })
      );
      expect(viewAsLive.board.canUsePrivateArt).toBe(true);
      expect(viewAsLive.nav.canUsePrivateRules).toBe(true);
      expect(viewAsLive.board.canUsePrivateArt).toBe(viewAsLive.preview.canUsePrivateBoardArt);
      expect(viewAsLive.nav.canUsePrivateRules).toBe(viewAsLive.preview.canUsePrivateRules);
      expect(viewAsLive.nav.canUsePrivateRecap).toBe(viewAsLive.preview.canUsePrivateRecap);
    });
  });
});
