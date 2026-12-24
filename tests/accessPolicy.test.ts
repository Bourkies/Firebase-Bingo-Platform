import { describe, it, expect } from 'vitest';
import {
  resolveEventAccessPolicy,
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
  preJoinName: null,
  discordUsername: 'tester',
  discordDisplayName: 'Tester',
  discordGuildNickname: null,
  userDisplayNameOverride: null,
  adminDisplayNameOverride: null,
  username: 'tester',
  displayName: 'Tester',
  avatarUrl: null,
  isNameLocked: false,
  hasSetDisplayName: true,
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
    status: 'active',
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
    status: 'draft',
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
    status: 'archived',
    isLegacyImport: false,
    startTime: null,
    endTime: null,
    createdAt: 1,
    updatedAt: 1,
  },
];

describe('Event Access Policy', () => {
  describe('role matrix & navigation', () => {
    it('gives spectators public read-only access and hides draft events unless active', () => {
      const p = resolveEventAccessPolicy(baseInput());
      expect(p.isAuthenticated).toBe(false);
      expect(p.roleBadgeLabel).toBe('Spectator');
      expect(p.godView.showToggle).toBe(false);
      expect(p.nav).toMatchObject({
        board: true,
        scoreboard: true,
        reviewQueue: false,
        captains: false,
        users: false,
        designer: false,
      });
      expect(p.scoreboard.canSeeContributorNames).toBe(false);
      expect(p.submission.canEdit('team_a', 'unlocked')).toBe(false);
      expect(p.nav.getVisibleEvents(sampleEvents, 'ev_active').map((e) => e.id)).toEqual([
        'ev_active',
        'ev_archived',
      ]);
      expect(p.nav.getVisibleEvents(sampleEvents, 'ev_draft').map((e) => e.id)).toEqual([
        'ev_active',
        'ev_draft',
        'ev_archived',
      ]);
    });

    it('lets signed-in players edit only their own unlocked/submitted/needs_action tiles', () => {
      const p = resolveEventAccessPolicy(
        baseInput({
          userProfile: makeProfile(),
          eventMember: makeMember({ role: 'player', teamId: 'team_a', isCaptain: false }),
        })
      );
      expect(p.roleBadgeLabel).toBe('Player');
      expect(p.godView.showToggle).toBe(false);
      expect(p.scoreboard.canSeeContributorNames).toBe(true);
      expect(p.nav.getVisibleEvents(sampleEvents, 'ev_active').map((e) => e.id)).toEqual([
        'ev_active',
        'ev_draft',
        'ev_archived',
      ]);
      expect(p.submission.canEdit('team_a', 'unlocked')).toBe(true);
      expect(p.submission.canEdit('team_a', 'partially_complete')).toBe(true);
      expect(p.submission.canEdit('team_a', 'submitted')).toBe(true);
      expect(p.submission.canEdit('team_a', 'needs_action')).toBe(true);
      expect(p.submission.canEdit('team_a', 'verified')).toBe(false);
      expect(p.submission.canEdit('team_a', 'locked')).toBe(false);
      expect(p.submission.canEdit('team_b', 'unlocked')).toBe(false);
      expect(p.nav.reviewQueue).toBe(false);
      expect(p.nav.captains).toBe(false);
      expect(p.nav.users).toBe(false);
      expect(p.nav.designer).toBe(false);
    });

    it('grants captains own-team roster management without admin controls', () => {
      const p = resolveEventAccessPolicy(
        baseInput({
          userProfile: makeProfile(),
          eventMember: makeMember({ role: 'player', teamId: 'team_a', isCaptain: true }),
        })
      );
      expect(p.roleBadgeLabel).toBe('Captain');
      expect(p.nav.captains).toBe(true);
      expect(p.nav.users).toBe(true);
      expect(p.nav.reviewQueue).toBe(false);
      expect(p.nav.designer).toBe(false);
      expect(p.captainHub.canManageAllTeams).toBe(false);
      expect(p.captainHub.myCaptainTeamId).toBe('team_a');
      expect(p.captainHub.canCreateTeam).toBe(false);
      expect(p.captainHub.canDeleteTeam).toBe(false);
      expect(p.captainHub.canPromoteCaptain).toBe(false);
      expect(p.captainHub.canMutateRoster).toBe(true);
      expect(p.captainHub.canRemoveMember({ isCaptain: false, isLegacyAccount: false })).toBe(true);
      expect(p.captainHub.canRemoveMember({ isCaptain: true, isLegacyAccount: false })).toBe(false);
      expect(p.captainHub.canRemoveMember({ isCaptain: false, isLegacyAccount: true })).toBe(false);
      expect(p.usersHub.canAssignEventRoleOnPreRegister).toBe(false);
      expect(
        p.usersHub.canEditTeamAssignment(
          { isLegacyAccount: false },
          { teamId: null, role: 'player', isCaptain: false }
        )
      ).toBe(true);
      expect(
        p.usersHub.canEditTeamAssignment(
          { isLegacyAccount: false },
          { teamId: 'team_a', role: 'player', isCaptain: false }
        )
      ).toBe(true);
      expect(
        p.usersHub.canEditTeamAssignment(
          { isLegacyAccount: false },
          { teamId: 'team_b', role: 'player', isCaptain: false }
        )
      ).toBe(false);
      expect(
        p.usersHub.canEditTeamAssignment(
          { isLegacyAccount: false },
          { teamId: 'team_a', role: 'event_mod', isCaptain: false }
        )
      ).toBe(false);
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
      expect(p.reviewQueue).toEqual({ canAccess: true, canModerate: true });

      // No Designer / Captains / Users
      expect(p.nav.designer).toBe(false);
      expect(p.nav.captains).toBe(false);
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
      expect(censored.board.canOpenTileModal('unlocked')).toBe(false);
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
      expect(p.captainHub.canMutateRoster).toBe(false);
      expect(p.captainHub.canCreateTeam).toBe(false);
      expect(p.captainHub.canDeleteTeam).toBe(false);
      expect(p.usersHub.canPreRegister).toBe(false);
      expect(p.usersHub.canEditEventRole({ isLegacyAccount: false })).toBe(false);
      expect(p.usersHub.canEditTeamAssignment({ isLegacyAccount: false }, null)).toBe(false);
      expect(
        p.usersHub.canToggleCaptain({ isLegacyAccount: false }, { teamId: 'team_a' })
      ).toBe(false);
      expect(p.designer.isReadOnly).toBe(true);

      // Preserved Site Admin controls
      expect(p.designer.showMultiEventManager).toBe(true);
      expect(p.designer.canManageEvents).toBe(true);
      expect(p.usersHub.canManageSiteNameOverride).toBe(true);
      expect(
        p.usersHub.canToggleSiteAdmin({ uid: 'discord_other', isLegacyAccount: false })
      ).toBe(true);
      expect(
        p.usersHub.canToggleSiteAdmin({ uid: 'discord_siteadmin', isLegacyAccount: false })
      ).toBe(false);
      expect(
        p.usersHub.canToggleSiteAdmin({ uid: 'legacy_old', isLegacyAccount: true })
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
      expect(p.captainHub.canMutateRoster).toBe(false);
      expect(p.captainHub.canCreateTeam).toBe(false);
      expect(p.usersHub.canPreRegister).toBe(false);
      expect(p.usersHub.canManageSiteNameOverride).toBe(false);
      expect(
        p.usersHub.canToggleSiteAdmin({ uid: 'discord_other', isLegacyAccount: false })
      ).toBe(false);
      expect(p.designer.canManageEvents).toBe(false);
      expect(p.designer.isReadOnly).toBe(false);
    });
  });
});
