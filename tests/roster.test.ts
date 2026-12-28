import { describe, it, expect } from 'vitest';
import {
  buildFallbackUserForEventMember,
  buildLegacyUserStub,
  buildRosterMemberLookup,
  buildTeamAssignableUserGroups,
  classifyDiscordMemberAddInput,
  classifyEventStaffAddInput,
  createInMemoryRosterStore,
  createRosterService,
  filterAddableDiscordUsers,
  filterAssignableStaffUsers,
  getDiscordIdentityDisplay,
  getTeamCaptainNames,
  planRemoveMemberFromTeam,
  planTeamBrandingUpdate,
  rebuildTeamRosterFromMembers,
  resolveContributorDisplays,
  resolveContributorNames,
  resolveRosterMemberDisplayName,
} from '../src/domain/roster';
import type { EventMember, ScoreAdjustment, Submission, UserProfile } from '../src/types';
import {
  TEAM_COLOR_PALETTE,
  TeamColorConflictError,
  UNASSIGNED_TEAM_COLOR,
} from '../src/domain/teamColors';

describe('Deep Roster & Team Branding Service (In-Memory Adapter)', () => {
  const setup = (
    initial?: Parameters<typeof createInMemoryRosterStore>[0],
    nowFn: () => number = () => 1000
  ) => {
    const store = createInMemoryRosterStore(initial);
    const roster = createRosterService(store, nowFn);
    return { adapter: store, store, roster };
  };

  it('creates teams in unassigned neutral gray with cycling trim colors', async () => {
    const { roster } = setup();
    const t1 = await roster.createTeam({ eventId: 'ev1', id: 't1', name: 'One' });
    const t2 = await roster.createTeam({ eventId: 'ev1', id: 't2', name: 'Two' });

    expect(t1.primaryColor).toBeNull();
    expect(t1.color).toBe(UNASSIGNED_TEAM_COLOR);
    expect(t1.secondaryColor).toBe(TEAM_COLOR_PALETTE[0].hex);
    expect(t2.secondaryColor).toBe(TEAM_COLOR_PALETTE[1].hex);
  });

  it('pre-registers a Discord snowflake, assigns them to a team with adminName, and resolves names per event config', async () => {
    const { adapter, roster } = setup();
    await roster.createTeam({ eventId: 'ev1', id: 't1', name: 'Alpha' });

    const user = await roster.preRegisterAndAssignMember({
      eventId: 'ev1',
      discordId: '100000000000000010',
      adminName: 'PreJoinRSN',
      teamId: 't1',
      isCaptain: true,
      eventConfig: { displayNamePreference: 'discord' },
    });

    expect(user.hasLoggedIn).toBe(false);
    const member = adapter.state.members.get('ev1::discord_100000000000000010');
    expect(member?.displayName).toBe('PreJoinRSN');
    expect(member?.adminName).toBe('PreJoinRSN');
    expect(member?.isCaptain).toBe(true);

    const team = adapter.state.teams.get('t1');
    expect(team?.captainId).toBe(user.uid);
    expect(team?.captainName).toBe('PreJoinRSN');
    expect(team?.members).toEqual(['PreJoinRSN']);
  });

  it('supports multiple captains per team, promotes remaining co-captain into summary fields, moves users across teams, and removes users by uid alone', async () => {
    const { adapter, roster } = setup();
    await roster.createTeam({ eventId: 'ev1', id: 't1', name: 'Alpha' });
    await roster.createTeam({ eventId: 'ev1', id: 't2', name: 'Beta' });

    const u1 = await roster.preRegisterAndAssignMember({
      eventId: 'ev1',
      discordId: '100000000000000001',
      adminName: 'CapOne',
      teamId: 't1',
      isCaptain: true,
    });
    const u2 = await roster.preRegisterAndAssignMember({
      eventId: 'ev1',
      discordId: '100000000000000002',
      adminName: 'CapTwo',
      teamId: 't1',
      isCaptain: true,
    });

    // Both members remain captains on t1; summary retains existing captainId (u1)
    expect(adapter.state.members.get(`ev1::${u1.uid}`)?.isCaptain).toBe(true);
    expect(adapter.state.members.get(`ev1::${u2.uid}`)?.isCaptain).toBe(true);
    expect(
      adapter.state.teams
        .get('t1')
        ?.roster.filter((r) => r.isCaptain)
        .map((r) => r.uid)
    ).toEqual([u1.uid, u2.uid]);
    expect(adapter.state.teams.get('t1')?.captainId).toBe(u1.uid);
    expect(adapter.state.teams.get('t1')?.captainName).toBe('CapOne');

    // Demoting u1 leaves u2 as captain and updates summary fields to u2
    await roster.assignUserToTeam({
      eventId: 'ev1',
      user: u1,
      teamId: 't1',
      isCaptain: false,
    });
    expect(adapter.state.members.get(`ev1::${u1.uid}`)?.isCaptain).toBe(false);
    expect(adapter.state.members.get(`ev1::${u2.uid}`)?.isCaptain).toBe(true);
    expect(adapter.state.teams.get('t1')?.captainId).toBe(u2.uid);
    expect(adapter.state.teams.get('t1')?.captainName).toBe('CapTwo');

    // Promote u1 back, then move u2 to t2 -> u1 stays captain of t1, u2 is captain of t2
    await roster.assignUserToTeam({
      eventId: 'ev1',
      user: u1,
      teamId: 't1',
      isCaptain: true,
    });
    await roster.assignUserToTeam({
      eventId: 'ev1',
      user: u2,
      teamId: 't2',
      isCaptain: true,
    });
    expect(adapter.state.teams.get('t1')?.captainId).toBe(u1.uid);
    expect(adapter.state.teams.get('t1')?.captainName).toBe('CapOne');
    expect(adapter.state.teams.get('t1')?.roster.map((r) => r.uid)).toEqual([u1.uid]);
    expect(adapter.state.teams.get('t2')?.captainId).toBe(u2.uid);

    // Add u3 as co-captain of t2, then remove u2 -> u3 becomes summary captain
    const u3 = await roster.preRegisterAndAssignMember({
      eventId: 'ev1',
      discordId: '100000000000000003',
      adminName: 'CapThree',
      teamId: 't2',
      isCaptain: true,
    });
    await roster.removeUserFromTeam('ev1', u2.uid);
    expect(adapter.state.members.get(`ev1::${u2.uid}`)?.teamId).toBeNull();
    expect(adapter.state.members.get(`ev1::${u2.uid}`)?.isCaptain).toBe(false);
    expect(adapter.state.teams.get('t2')?.captainId).toBe(u3.uid);
    expect(adapter.state.teams.get('t2')?.captainName).toBe('CapThree');

    // Remove last captain u3 -> summary fields clear to null
    await roster.removeUserFromTeam('ev1', u3.uid);
    expect(adapter.state.teams.get('t2')?.captainId).toBeNull();
    expect(adapter.state.teams.get('t2')?.captainName).toBeNull();
    expect(adapter.state.teams.get('t2')?.roster).toHaveLength(0);

    // Pure planRemoveMemberFromTeam preserves remaining co-captain
    const teamWithTwo = adapter.state.teams.get('t1')!;
    const removePlan = planRemoveMemberFromTeam({
      uid: u1.uid,
      existingMember: adapter.state.members.get(`ev1::${u1.uid}`) ?? null,
      team: {
        ...teamWithTwo,
        captainId: u1.uid,
        captainName: 'CapOne',
        roster: [
          ...teamWithTwo.roster,
          {
            uid: u2.uid,
            discordId: u2.discordId,
            displayName: 'CapTwo',
            avatarUrl: null,
            isCaptain: true,
            isLegacyAccount: false,
            hasLoggedIn: false,
          },
        ],
      },
      now: 2000,
    });
    expect(removePlan.nextTeam?.captainId).toBe(u2.uid);
    expect(removePlan.nextTeam?.captainName).toBe('CapTwo');
  });

  it('updates per-event adminName and forceAdminName and syncs the team roster snapshot', async () => {
    const { adapter, roster } = setup();
    await roster.createTeam({ eventId: 'ev1', id: 't1', name: 'Alpha' });

    const u = await roster.preRegisterAndAssignMember({
      eventId: 'ev1',
      discordId: '100000000000000020',
      adminName: 'RosterName',
      teamId: 't1',
      isCaptain: true,
    });

    // Simulate Discord login profile on user
    adapter.state.users.set(u.uid, {
      ...u,
      hasLoggedIn: true,
      discordDisplayName: 'DiscordLive',
    });

    const forced = await roster.updateEventMemberIdentity({
      eventId: 'ev1',
      uid: u.uid,
      adminName: 'ForcedName',
      forceAdminName: true,
      eventConfig: { displayNamePreference: 'discord' },
    });
    expect(forced.displayName).toBe('ForcedName');
    expect(adapter.state.teams.get('t1')?.captainName).toBe('ForcedName');

    const unforced = await roster.updateEventMemberIdentity({
      eventId: 'ev1',
      uid: u.uid,
      forceAdminName: false,
      eventConfig: { displayNamePreference: 'discord' },
    });
    expect(unforced.displayName).toBe('DiscordLive');
    expect(adapter.state.teams.get('t1')?.captainName).toBe('DiscordLive');
  });

  it('enforces unique ordered color pairs across teams when updating branding', async () => {
    const { roster } = setup();
    await roster.createTeam({ eventId: 'ev1', id: 't1', name: 'Alpha' });
    await roster.createTeam({ eventId: 'ev1', id: 't2', name: 'Beta' });

    const crimson = TEAM_COLOR_PALETTE[0].hex;
    const gold = TEAM_COLOR_PALETTE[2].hex;

    const updated = await roster.updateTeamBranding({
      eventId: 'ev1',
      teamId: 't1',
      updates: {
        name: 'Alpha Prime',
        primaryColor: crimson,
        secondaryColor: gold,
        iconUrl: 'https://img.example/icon.png',
        bannerUrl: 'https://img.example/banner.png',
      },
    });
    expect(updated.color).toBe(crimson);
    expect(updated.iconUrl).toBe('https://img.example/icon.png');
    expect(updated.bannerUrl).toBe('https://img.example/banner.png');

    await expect(
      roster.updateTeamBranding({
        eventId: 'ev1',
        teamId: 't2',
        updates: { primaryColor: crimson, secondaryColor: gold },
      })
    ).rejects.toThrow(TeamColorConflictError);

    // Reversed pair succeeds
    const beta = await roster.updateTeamBranding({
      eventId: 'ev1',
      teamId: 't2',
      updates: { primaryColor: gold, secondaryColor: crimson },
    });
    expect(beta.primaryColor).toBe(gold);
    expect(beta.secondaryColor).toBe(crimson);
  });

  it('deletes a team and unassigns all its members', async () => {
    const { adapter, roster } = setup();
    await roster.createTeam({ eventId: 'ev1', id: 't1', name: 'Alpha' });
    const u = await roster.preRegisterAndAssignMember({
      eventId: 'ev1',
      discordId: '100000000000000030',
      adminName: 'Solo',
      teamId: 't1',
      isCaptain: true,
    });

    await roster.deleteTeam('ev1', 't1');
    expect(adapter.state.teams.has('t1')).toBe(false);
    expect(adapter.state.progressIds.has('t1')).toBe(false);
    expect(adapter.state.members.get(`ev1::${u.uid}`)?.teamId).toBeNull();
    expect(adapter.state.members.get(`ev1::${u.uid}`)?.isCaptain).toBe(false);
  });

  it('removes a member from an event atomically while preserving global user and other events', async () => {
    const { adapter, roster } = setup();
    await roster.createTeam({ eventId: 'ev1', id: 't1', name: 'Alpha' });

    const u = await roster.preRegisterAndAssignMember({
      eventId: 'ev1',
      discordId: '100000000000000040',
      adminName: 'Ev1Name',
      teamId: 't1',
      isCaptain: true,
    });
    // Also register the same user in another event
    await roster.preRegisterAndAssignMember({
      eventId: 'ev2',
      discordId: '100000000000000040',
      adminName: 'Ev2Name',
      teamId: null,
    });

    await roster.removeMemberFromEvent('ev1', u.uid);

    expect(adapter.state.members.has(`ev1::${u.uid}`)).toBe(false);
    expect(adapter.state.teams.get('t1')?.captainId).toBeNull();
    expect(adapter.state.teams.get('t1')?.captainName).toBeNull();
    expect(adapter.state.teams.get('t1')?.roster).toHaveLength(0);
    expect(adapter.state.teams.get('t1')?.members).toHaveLength(0);
    // Global profile & other event stay intact
    expect(adapter.state.users.has(u.uid)).toBe(true);
    expect(adapter.state.members.get(`ev2::${u.uid}`)?.adminName).toBe('Ev2Name');

    // Idempotent second call
    await expect(roster.removeMemberFromEvent('ev1', u.uid)).resolves.toBeUndefined();
  });

  it('filters addable Discord-linked users and classifies unified Add Member inputs', () => {
    const baseUser: UserProfile = {
      uid: 'discord_100000000000000101',
      discordId: '100000000000000101',
      isLegacyAccount: false,
      hasLoggedIn: true,
      isSiteAdmin: false,
      discordUsername: 'cooluser',
      discordDisplayName: 'Cool Global',
      discordGuildProfiles: {
        guild_1: { nickname: 'ClanNick', avatarUrl: null },
      },
      username: 'cooluser',
      displayName: 'Cool Global',
      avatarUrl: null,
      privilegedViewMode: 'competitor',
      createdForEventId: null,
      createdAt: 1,
      updatedAt: 1,
    };
    const alreadyMember: UserProfile = {
      ...baseUser,
      uid: 'discord_100000000000000102',
      discordId: '100000000000000102',
      discordUsername: 'in_event',
      discordDisplayName: 'Already Here',
      displayName: 'Already Here',
      discordGuildProfiles: {},
    };
    const preJoinUser: UserProfile = {
      ...baseUser,
      uid: 'discord_100000000000000103',
      discordId: '100000000000000103',
      hasLoggedIn: false,
      discordUsername: null,
      discordDisplayName: null,
      displayName: '100000000000000103',
      discordGuildProfiles: {},
    };
    const legacyUser: UserProfile = {
      ...baseUser,
      uid: 'legacy_old_player',
      discordId: 'legacy_old_player',
      isLegacyAccount: true,
      hasLoggedIn: false,
      discordUsername: null,
      discordDisplayName: null,
      displayName: 'Old Player',
      discordGuildProfiles: {},
    };

    const allUsers = [baseUser, alreadyMember, preJoinUser, legacyUser];
    const existingMemberUids = new Set([alreadyMember.uid]);
    const usersByDiscordId = new Map(
      allUsers.filter((u) => !u.isLegacyAccount).map((u) => [u.discordId, u])
    );

    // Search excludes legacy, pre-join, and already-registered members
    expect(
      filterAddableDiscordUsers({
        users: allUsers,
        existingMemberUids,
        query: '',
        eventGuildId: 'guild_1',
      }).map((u) => u.uid)
    ).toEqual([baseUser.uid]);

    // Matches guild nickname, global display name, @handle, and snowflake
    expect(
      filterAddableDiscordUsers({
        users: allUsers,
        existingMemberUids,
        query: 'clannick',
        eventGuildId: 'guild_1',
      })
    ).toHaveLength(1);
    expect(
      filterAddableDiscordUsers({
        users: allUsers,
        existingMemberUids,
        query: 'cooluser',
        eventGuildId: 'guild_1',
      })
    ).toHaveLength(1);
    expect(
      filterAddableDiscordUsers({
        users: allUsers,
        existingMemberUids,
        query: '100000000000000101',
        eventGuildId: 'guild_1',
      })
    ).toHaveLength(1);

    expect(
      classifyDiscordMemberAddInput({
        rawInput: '',
        usersByDiscordId,
        existingMemberUids,
      }).kind
    ).toBe('empty');
    expect(
      classifyDiscordMemberAddInput({
        rawInput: 'clannick',
        usersByDiscordId,
        existingMemberUids,
      }).kind
    ).toBe('search_only');
    expect(
      classifyDiscordMemberAddInput({
        rawInput: alreadyMember.discordId,
        usersByDiscordId,
        existingMemberUids,
      }).kind
    ).toBe('already_member');
    expect(
      classifyDiscordMemberAddInput({
        rawInput: baseUser.discordId,
        usersByDiscordId,
        existingMemberUids,
      }).kind
    ).toBe('existing_linked');
    expect(
      classifyDiscordMemberAddInput({
        rawInput: preJoinUser.discordId,
        usersByDiscordId,
        existingMemberUids,
      }).kind
    ).toBe('existing_prejoin');
    expect(
      classifyDiscordMemberAddInput({
        rawInput: '999999999999999999',
        usersByDiscordId,
        existingMemberUids,
      }).kind
    ).toBe('new_prejoin');
  });

  it('groups assignable users with event members first using effective event names', () => {
    const makeProfile = (overrides: Partial<UserProfile>): UserProfile => ({
      uid: 'discord_000000000000000000',
      discordId: '000000000000000000',
      isLegacyAccount: false,
      hasLoggedIn: true,
      isSiteAdmin: false,
      discordUsername: null,
      discordDisplayName: null,
      discordGuildProfiles: {},
      username: '',
      displayName: 'User',
      avatarUrl: null,
      privilegedViewMode: 'competitor',
      createdForEventId: null,
      createdAt: 1,
      updatedAt: 1,
      ...overrides,
    });

    const chicken = makeProfile({
      uid: 'discord_236755525700681729',
      discordId: '236755525700681729',
      discordDisplayName: 'Chickenspree - knee how',
      discordUsername: 'chickenspree',
      displayName: 'Chickenspree - knee how',
    });
    const otherTeamUser = makeProfile({
      uid: 'discord_300000000000000001',
      discordId: '300000000000000001',
      discordDisplayName: 'AlphaPlayer',
      discordUsername: 'alpha_user',
      displayName: 'AlphaPlayer',
    });
    const alreadyOnActive = makeProfile({
      uid: 'discord_300000000000000002',
      discordId: '300000000000000002',
      discordDisplayName: 'ActiveMember',
      displayName: 'ActiveMember',
    });
    const siteOnly = makeProfile({
      uid: 'discord_300000000000000003',
      discordId: '300000000000000003',
      discordDisplayName: 'OutsideUser',
      discordUsername: 'outside_u',
      displayName: 'OutsideUser',
    });
    const legacy = buildLegacyUserStub({ rawName: 'OldPlayer', eventId: 'ev_1' });

    const teams = {
      team_active: {
        id: 'team_active',
        name: 'Test Team',
        color: '#a0a0a0',
        members: ['ActiveMember'],
        roster: [],
        createdAt: 1,
        updatedAt: 1,
      },
      team_other: {
        id: 'team_other',
        name: 'Zamorak',
        color: '#e11d48',
        members: ['AlphaPlayer'],
        roster: [],
        createdAt: 1,
        updatedAt: 1,
      },
    };

    const members = [
      {
        uid: chicken.uid,
        discordId: chicken.discordId,
        eventId: 'ev_1',
        role: 'event_admin' as const,
        teamId: null,
        isCaptain: false,
        adminName: 'Chickenspree',
        forceAdminName: true,
        displayName: 'Chickenspree',
        avatarUrl: null,
        updatedAt: 100,
      },
      {
        uid: otherTeamUser.uid,
        discordId: otherTeamUser.discordId,
        eventId: 'ev_1',
        role: 'player' as const,
        teamId: 'team_other',
        isCaptain: false,
        adminName: null,
        forceAdminName: false,
        displayName: 'AlphaPlayer',
        avatarUrl: null,
        updatedAt: 100,
      },
      {
        uid: alreadyOnActive.uid,
        discordId: alreadyOnActive.discordId,
        eventId: 'ev_1',
        role: 'player' as const,
        teamId: 'team_active',
        isCaptain: false,
        adminName: null,
        forceAdminName: false,
        displayName: 'ActiveMember',
        avatarUrl: null,
        updatedAt: 100,
      },
    ];

    const grouped = buildTeamAssignableUserGroups({
      users: [chicken, otherTeamUser, alreadyOnActive, siteOnly, legacy],
      members,
      teams,
      activeTeamId: 'team_active',
      activeTeamRosterUids: new Set([alreadyOnActive.uid]),
      query: '',
      eventConfig: { displayNamePreference: 'discord' },
    });

    expect(grouped.inEvent.map((o) => o.uid)).toEqual([otherTeamUser.uid, chicken.uid]);
    expect(grouped.inEvent.find((o) => o.uid === chicken.uid)?.effectiveName).toBe('Chickenspree');
    expect(grouped.inEvent.find((o) => o.uid === chicken.uid)?.secondaryLabel).toContain(
      'Chickenspree - knee how'
    );
    expect(grouped.inEvent.find((o) => o.uid === otherTeamUser.uid)?.currentTeamName).toBe(
      'Zamorak'
    );
    expect(grouped.otherSiteUsers.map((o) => o.uid)).toEqual([siteOnly.uid]);

    // Search matches effective name, Discord handle, and raw snowflake ID
    const byHandle = buildTeamAssignableUserGroups({
      users: [chicken, otherTeamUser, alreadyOnActive, siteOnly, legacy],
      members,
      teams,
      activeTeamId: 'team_active',
      activeTeamRosterUids: new Set([alreadyOnActive.uid]),
      query: 'knee how',
      eventConfig: { displayNamePreference: 'discord' },
    });
    expect(byHandle.inEvent.map((o) => o.uid)).toEqual([chicken.uid]);
    expect(byHandle.otherSiteUsers).toEqual([]);
  });

  it('updates votedMvpIds with dedupe/roster check and prunes removed members from votedMvpIds', () => {
    const team = {
      id: 't1',
      name: 'Alpha',
      primaryColor: null,
      secondaryColor: null,
      color: '#a0a0a0',
      captainId: 'discord_1',
      captainName: 'Cap',
      iconUrl: null,
      bannerUrl: null,
      members: ['Cap', 'Player'],
      roster: [
        { uid: 'discord_1', discordId: '1', displayName: 'Cap', avatarUrl: null, isCaptain: true, isLegacyAccount: false, hasLoggedIn: true },
        { uid: 'discord_2', discordId: '2', displayName: 'Player', avatarUrl: null, isCaptain: false, isLegacyAccount: false, hasLoggedIn: true },
      ],
      votedMvpIds: [],
      createdAt: 1,
      updatedAt: 1,
    };

    const updated = planTeamBrandingUpdate({
      team,
      existingTeams: [team],
      updates: {
        votedMvpIds: ['discord_2', 'discord_2', 'not_on_roster'],
      },
      now: 500,
    });
    expect(updated.votedMvpIds).toEqual(['discord_2']);

    const removed = planRemoveMemberFromTeam({
      uid: 'discord_2',
      existingMember: null,
      team: updated,
      now: 600,
    });
    expect(removed.nextTeam?.votedMvpIds).toEqual([]);
  });

  it('persists custom iconCrop/bannerCrop, strips defaults, and clears crops when URLs are removed', () => {
    const team = {
      id: 't1',
      name: 'Alpha',
      primaryColor: '#3b82f6',
      secondaryColor: '#eab308',
      color: '#3b82f6',
      captainId: null,
      captainName: null,
      iconUrl: 'https://img.example/icon.png',
      bannerUrl: 'https://img.example/banner.png',
      members: [],
      roster: [],
      votedMvpIds: [],
      createdAt: 1,
      updatedAt: 1,
    };

    const withCrops = planTeamBrandingUpdate({
      team,
      existingTeams: [team],
      updates: {
        iconCrop: { x: 25, y: 75, zoom: 1.5 },
        bannerCrop: { x: 50, y: 15, zoom: 1.2 },
      },
      now: 100,
    });
    expect(withCrops.iconCrop).toEqual({ x: 25, y: 75, zoom: 1.5 });
    expect(withCrops.bannerCrop).toEqual({ x: 50, y: 15, zoom: 1.2 });

    // Resetting to default removes the keys cleanly
    const resetDefault = planTeamBrandingUpdate({
      team: withCrops,
      existingTeams: [withCrops],
      updates: {
        iconCrop: { x: 50, y: 50, zoom: 1 },
        bannerCrop: { x: 50, y: 50, zoom: 1 },
      },
      now: 200,
    });
    expect('iconCrop' in resetDefault).toBe(false);
    expect('bannerCrop' in resetDefault).toBe(false);

    // Clearing the URL automatically strips its crop
    const clearedUrls = planTeamBrandingUpdate({
      team: withCrops,
      existingTeams: [withCrops],
      updates: {
        iconUrl: null,
        bannerUrl: '',
      },
      now: 300,
    });
    expect(clearedUrls.iconUrl).toBeNull();
    expect(clearedUrls.bannerUrl).toBeNull();
    expect('iconCrop' in clearedUrls).toBe(false);
    expect('bannerCrop' in clearedUrls).toBe(false);

    // iconExpression persists when no custom iconUrl is set, preserves when omitted, and clears on explicit null
    const withExpr = planTeamBrandingUpdate({
      team: clearedUrls,
      existingTeams: [clearedUrls],
      updates: { iconExpression: 'wink' },
      now: 400,
    });
    expect(withExpr.iconExpression).toBe('wink');

    const preservedExpr = planTeamBrandingUpdate({
      team: withExpr,
      existingTeams: [withExpr],
      updates: { name: 'Renamed' },
      now: 500,
    });
    expect(preservedExpr.iconExpression).toBe('wink');

    const clearedExpr = planTeamBrandingUpdate({
      team: withExpr,
      existingTeams: [withExpr],
      updates: { iconExpression: null },
      now: 600,
    });
    expect('iconExpression' in clearedExpr).toBe(false);

    // Hard uniqueness: non-classic icon claimed by another team throws
    const teamB: TeamDefinition = {
      ...team,
      id: 'team_b',
      name: 'Bravo',
      primaryColor: '#3b82f6',
      secondaryColor: '#06b6d4',
      color: '#3b82f6',
      iconUrl: null,
      iconExpression: 'classic',
    };
    expect(() =>
      planTeamBrandingUpdate({
        team: teamB,
        existingTeams: [withExpr, teamB],
        updates: { iconExpression: 'wink' },
        now: 700,
      })
    ).toThrow(/already used by/i);

    // 'classic' is exempt and can be shared by multiple teams
    const sharedClassic = planTeamBrandingUpdate({
      team: teamB,
      existingTeams: [{ ...withExpr, iconExpression: 'classic' }, teamB],
      updates: { iconExpression: 'classic' },
      now: 750,
    });
    expect(sharedClassic.iconExpression).toBe('classic');

    // Setting a custom iconUrl resets iconExpression to 'classic' and releases the preset
    const withCustomIcon = planTeamBrandingUpdate({
      team: withExpr,
      existingTeams: [withExpr, teamB],
      updates: { iconUrl: 'https://i.imgur.com/custom.png' },
      now: 800,
    });
    expect(withCustomIcon.iconUrl).toBe('https://i.imgur.com/custom.png');
    expect(withCustomIcon.iconExpression).toBe('classic');

    const claimedWink = planTeamBrandingUpdate({
      team: teamB,
      existingTeams: [withCustomIcon, teamB],
      updates: { iconExpression: 'wink' },
      now: 850,
    });
    expect(claimedWink.iconExpression).toBe('wink');

    // Team with existing iconUrl does not block its legacy iconExpression
    const legacyCustomTeam: TeamDefinition = {
      ...withExpr,
      iconUrl: 'https://i.imgur.com/legacy.png',
      iconExpression: 'dragon',
    };
    const claimedDragon = planTeamBrandingUpdate({
      team: teamB,
      existingTeams: [legacyCustomTeam, teamB],
      updates: { iconExpression: 'dragon' },
      now: 900,
    });
    expect(claimedDragon.iconExpression).toBe('dragon');

    // Updating a team's own name preserves its claimed iconExpression without self-conflict
    const renamedSelf = planTeamBrandingUpdate({
      team: claimedDragon,
      existingTeams: [claimedDragon],
      updates: { name: 'Bravo Renamed' },
      now: 950,
    });
    expect(renamedSelf.iconExpression).toBe('dragon');

    // Resetting both primaryColor and secondaryColor to null returns to Unassigned Gray and frees the colorway pair
    const resetGray = planTeamBrandingUpdate({
      team: renamedSelf,
      existingTeams: [renamedSelf],
      updates: { primaryColor: null, secondaryColor: null },
      now: 1000,
    });
    expect(resetGray.primaryColor).toBeNull();
    expect(resetGray.secondaryColor).toBeNull();

    const reclaimedPair = planTeamBrandingUpdate({
      team: { ...team, id: 'team_c', name: 'Charlie', primaryColor: null, secondaryColor: null },
      existingTeams: [resetGray],
      updates: { primaryColor: '#3b82f6', secondaryColor: '#06b6d4' },
      now: 1050,
    });
    expect(reclaimedPair.primaryColor).toBe('#3b82f6');
    expect(reclaimedPair.secondaryColor).toBe('#06b6d4');
  });

  it('deleteTeam runs planTeamProgressReset across archive, hard_delete (draft/active), and archived events', async () => {
    const makeSub = (id: string, teamId: string, isArchived = false): Submission => ({
      id,
      eventId: 'ev1',
      tileId: 'T1',
      tileName: 'Tile 1',
      teamId,
      teamName: 'Alpha',
      submittedBy: {
        uid: 'discord_100000000000000030',
        discordId: '100000000000000030',
        displayName: 'Solo',
        avatarUrl: null,
      },
      contributingPlayerIds: ['discord_100000000000000030'],
      contributingPlayers: ['Solo'],
      evidence: [{ id: 'e1', label: 'Proof', url: 'https://i.imgur.com/a.png' }],
      evidenceUrl: 'https://i.imgur.com/a.png',
      notes: null,
      status: 'verified',
      adminFeedback: null,
      reviewedBy: null,
      reviewedAt: null,
      submittedAt: 100,
      completedAt: 100,
      isArchived,
      history: [],
    });

    const makeAdj = (id: string, teamId: string, isRevoked = false): ScoreAdjustment => ({
      id,
      eventId: 'ev1',
      teamId,
      scope: 'event',
      boardId: null,
      delta: 3,
      reason: 'Bonus',
      actorUid: 'discord_admin',
      actorName: 'Admin',
      createdAt: 100,
      isRevoked,
      revokedAt: isRevoked ? 200 : null,
      revokedByUid: isRevoked ? 'discord_admin' : null,
      revokedByName: isRevoked ? 'Admin' : null,
      revokeReason: isRevoked ? 'Old' : null,
    });

    const actor = { uid: 'discord_admin', discordId: 'admin', displayName: 'EventBoss' };

    // 1. Archive mode on active event
    const activeArc = setup(
      {
        eventStatuses: { ev1: 'active' },
        submissions: [
          makeSub('s_open', 't1', false),
          makeSub('s_already_arch', 't1', true),
          makeSub('s_other', 't2', false),
        ],
        adjustments: [makeAdj('a_open', 't1', false), makeAdj('a_other', 't2', false)],
        teamAccessIds: ['t1', 't2'],
      },
      () => 5000
    );
    await activeArc.roster.createTeam({ eventId: 'ev1', id: 't1', name: 'Alpha' });
    await activeArc.roster.createTeam({ eventId: 'ev1', id: 't2', name: 'Beta' });
    const u1 = await activeArc.roster.preRegisterAndAssignMember({
      eventId: 'ev1',
      discordId: '100000000000000030',
      adminName: 'Solo',
      teamId: 't1',
      isCaptain: true,
    });
    await activeArc.roster.deleteTeam('ev1', 't1', { mode: 'archive', actor });
    expect(activeArc.store.state.teams.has('t1')).toBe(false);
    expect(activeArc.store.state.progressIds.has('t1')).toBe(false);
    expect(activeArc.store.state.teamAccessIds.has('t1')).toBe(false);
    expect(activeArc.store.state.progressIds.has('t2')).toBe(true);
    expect(activeArc.store.state.teamAccessIds.has('t2')).toBe(true);
    expect(activeArc.store.state.members.get(`ev1::${u1.uid}`)?.teamId).toBeNull();
    expect(activeArc.store.state.members.get(`ev1::${u1.uid}`)?.isCaptain).toBe(false);
    expect(activeArc.store.state.submissions.get('s_open')?.isArchived).toBe(true);
    expect(activeArc.store.state.submissions.get('s_open')?.history).toHaveLength(1);
    expect(activeArc.store.state.submissions.get('s_already_arch')?.history).toHaveLength(0);
    expect(activeArc.store.state.submissions.get('s_other')?.isArchived).toBe(false);
    expect(activeArc.store.state.adjustments.get('a_open')?.isRevoked).toBe(true);
    expect(activeArc.store.state.adjustments.get('a_open')?.revokedByName).toBe('EventBoss');
    expect(activeArc.store.state.adjustments.get('a_other')?.isRevoked).toBe(false);

    // 2. Hard delete on draft event deletes both submissions and adjustments
    const draftHard = setup(
      {
        eventStatuses: { ev1: 'draft' },
        submissions: [makeSub('s1', 't1')],
        adjustments: [makeAdj('a1', 't1')],
      },
      () => 6000
    );
    await draftHard.roster.createTeam({ eventId: 'ev1', id: 't1', name: 'Alpha' });
    await draftHard.roster.deleteTeam('ev1', 't1', { mode: 'hard_delete', actor });
    expect(draftHard.store.state.teams.has('t1')).toBe(false);
    expect(draftHard.store.state.submissions.size).toBe(0);
    expect(draftHard.store.state.adjustments.size).toBe(0);

    // 3. Hard delete on active event deletes submissions, revokes (never deletes) adjustments
    const activeHard = setup(
      {
        eventStatuses: { ev1: 'active' },
        submissions: [makeSub('s1', 't1')],
        adjustments: [makeAdj('a1', 't1')],
      },
      () => 7000
    );
    await activeHard.roster.createTeam({ eventId: 'ev1', id: 't1', name: 'Alpha' });
    await activeHard.roster.deleteTeam('ev1', 't1', { mode: 'hard_delete', actor });
    expect(activeHard.store.state.teams.has('t1')).toBe(false);
    expect(activeHard.store.state.submissions.size).toBe(0);
    expect(activeHard.store.state.adjustments.has('a1')).toBe(true);
    expect(activeHard.store.state.adjustments.get('a1')?.isRevoked).toBe(true);

    // 4. Archived event blocks team deletion and leaves team intact
    const archivedEvt = setup({ eventStatuses: { ev1: 'archived' } });
    await archivedEvt.roster.createTeam({ eventId: 'ev1', id: 't1', name: 'Alpha' });
    await expect(
      archivedEvt.roster.deleteTeam('ev1', 't1', { mode: 'archive', actor })
    ).rejects.toThrow(/archived/i);
    expect(archivedEvt.store.state.teams.has('t1')).toBe(true);
  });

  it('updateEventMemberRole and assignUserToTeam resolve uid cache misses via store and fallback only when absent', async () => {
    const realUser: UserProfile = {
      uid: 'discord_100000000000000077',
      discordId: '100000000000000077',
      isLegacyAccount: false,
      hasLoggedIn: true,
      isSiteAdmin: false,
      discordUsername: 'guild_hero',
      discordDisplayName: 'GlobalHero',
      discordGuildProfiles: {
        g_1: { nickname: 'GuildHero', avatarUrl: 'https://cdn/g.png' },
      },
      username: 'guild_hero',
      displayName: 'GlobalHero',
      avatarUrl: 'https://cdn/global.png',
      privilegedViewMode: 'competitor',
      createdForEventId: null,
      createdAt: 1,
      updatedAt: 1,
    };

    const orphanMember: EventMember = {
      uid: 'discord_100000000000000088',
      discordId: '100000000000000088',
      eventId: 'ev1',
      role: 'player',
      teamId: 't1',
      isCaptain: false,
      adminName: 'OrphanNick',
      forceAdminName: false,
      displayName: 'OrphanNick',
      avatarUrl: null,
      updatedAt: 10,
    };

    const { store, roster } = setup({
      users: [realUser],
      members: [
        {
          uid: realUser.uid,
          discordId: realUser.discordId,
          eventId: 'ev1',
          role: 'player',
          teamId: 't1',
          isCaptain: false,
          adminName: 'CustomAdmin',
          forceAdminName: false,
          displayName: 'StaleName',
          avatarUrl: null,
          updatedAt: 10,
        },
        orphanMember,
      ],
    });
    await roster.createTeam({ eventId: 'ev1', id: 't1', name: 'Alpha' });

    // updateEventMemberRole by uid loads realUser from store and preserves team/adminName
    const promoted = await roster.updateEventMemberRole({
      eventId: 'ev1',
      uid: realUser.uid,
      role: 'event_mod',
      eventConfig: { discordGuildId: 'g_1', displayNamePreference: 'discord' },
    });
    expect(promoted).toMatchObject({
      role: 'event_mod',
      teamId: 't1',
      isCaptain: false,
      adminName: 'CustomAdmin',
      displayName: 'GuildHero',
      avatarUrl: 'https://cdn/g.png',
    });

    // assignUserToTeam by uid loads realUser from store and keeps hasLoggedIn=true + GuildHero
    await roster.assignUserToTeam({
      eventId: 'ev1',
      uid: realUser.uid,
      teamId: 't1',
      isCaptain: true,
      eventConfig: { discordGuildId: 'g_1', displayNamePreference: 'discord' },
    });
    const entry = store.state.teams.get('t1')?.roster.find((r) => r.uid === realUser.uid);
    expect(entry).toMatchObject({
      displayName: 'GuildHero',
      avatarUrl: 'https://cdn/g.png',
      hasLoggedIn: true,
      isCaptain: true,
    });

    // When global user doc genuinely does not exist, falls back to buildFallbackUserForEventMember
    const orphanRole = await roster.updateEventMemberRole({
      eventId: 'ev1',
      uid: orphanMember.uid,
      role: 'event_admin',
      fallbackMember: orphanMember,
      eventConfig: { displayNamePreference: 'discord' },
    });
    expect(orphanRole).toMatchObject({
      role: 'event_admin',
      teamId: 't1',
      displayName: 'OrphanNick',
    });

    await roster.assignUserToTeam({
      eventId: 'ev1',
      uid: orphanMember.uid,
      fallbackMember: orphanMember,
      teamId: 't1',
      isCaptain: true,
      eventConfig: { displayNamePreference: 'discord' },
    });
    const orphanEntry = store.state.teams.get('t1')?.roster.find((r) => r.uid === orphanMember.uid);
    expect(orphanEntry).toMatchObject({
      displayName: 'OrphanNick',
      hasLoggedIn: false,
      isCaptain: true,
    });
  });

  it('rebuildTeamRosterFromMembers sorts numerically, prunes votedMvpIds, and enforces 4-step hasLoggedIn precedence', () => {
    const members: EventMember[] = [
      {
        uid: 'discord_10',
        discordId: '10',
        eventId: 'ev1',
        role: 'player',
        teamId: 't1',
        isCaptain: false,
        adminName: null,
        forceAdminName: false,
        displayName: 'Player 10',
        avatarUrl: null,
        updatedAt: 1,
      },
      {
        uid: 'discord_2',
        discordId: '2',
        eventId: 'ev1',
        role: 'player',
        teamId: 't1',
        isCaptain: false,
        adminName: null,
        forceAdminName: false,
        displayName: 'Player 2',
        avatarUrl: null,
        updatedAt: 1,
      },
      {
        uid: 'discord_cap',
        discordId: '99',
        eventId: 'ev1',
        role: 'player',
        teamId: 't1',
        isCaptain: true,
        adminName: null,
        forceAdminName: false,
        displayName: 'ZedCaptain',
        avatarUrl: null,
        updatedAt: 1,
      },
      {
        uid: 'legacy_old',
        discordId: 'legacy_old',
        eventId: 'ev1',
        role: 'player',
        teamId: 't1',
        isCaptain: false,
        adminName: null,
        forceAdminName: false,
        displayName: 'Ancient',
        avatarUrl: null,
        updatedAt: 1,
      },
      {
        uid: 'discord_prev_only',
        discordId: '55',
        eventId: 'ev1',
        role: 'player',
        teamId: 't1',
        isCaptain: false,
        adminName: null,
        forceAdminName: false,
        displayName: 'PrevLogged',
        avatarUrl: null,
        updatedAt: 1,
      },
      {
        uid: 'discord_unknown',
        discordId: '66',
        eventId: 'ev1',
        role: 'player',
        teamId: 't1',
        isCaptain: false,
        adminName: null,
        forceAdminName: false,
        displayName: 'UnknownStub',
        avatarUrl: null,
        updatedAt: 1,
      },
    ];

    const usersByUid = new Map<string, Pick<UserProfile, 'uid' | 'hasLoggedIn' | 'isLegacyAccount'>>([
      ['legacy_old', { uid: 'legacy_old', hasLoggedIn: true, isLegacyAccount: true }],
      ['discord_cap', { uid: 'discord_cap', hasLoggedIn: false, isLegacyAccount: false }],
      ['discord_2', { uid: 'discord_2', hasLoggedIn: true, isLegacyAccount: false }],
    ]);

    const previousRosterByUid = new Map([
      ['discord_cap', { uid: 'discord_cap', hasLoggedIn: true }], // overridden by usersByUid=false
      ['discord_prev_only', { uid: 'discord_prev_only', hasLoggedIn: true }],
    ]);

    const rebuilt = rebuildTeamRosterFromMembers({
      teamId: 't1',
      members,
      existingVotedMvpIds: ['discord_2', 'not_on_team'],
      usersByUid,
      previousRosterByUid,
    });

    expect(rebuilt.captainId).toBe('discord_cap');
    expect(rebuilt.captainName).toBe('ZedCaptain');
    expect(rebuilt.votedMvpIds).toEqual(['discord_2']);
    expect(rebuilt.roster.map((r) => r.displayName)).toEqual([
      'ZedCaptain',
      'Ancient',
      'Player 2',
      'Player 10',
      'PrevLogged',
      'UnknownStub',
    ]);
    const byUid = new Map(rebuilt.roster.map((r) => [r.uid, r]));
    // 1. legacy -> always false
    expect(byUid.get('legacy_old')?.hasLoggedIn).toBe(false);
    // 2. usersByUid beats previousRosterByUid
    expect(byUid.get('discord_cap')?.hasLoggedIn).toBe(false);
    expect(byUid.get('discord_2')?.hasLoggedIn).toBe(true);
    // 3. previousRosterByUid when missing from usersByUid
    expect(byUid.get('discord_prev_only')?.hasLoggedIn).toBe(true);
    // 4. conservative default false
    expect(byUid.get('discord_unknown')?.hasLoggedIn).toBe(false);
    expect(byUid.get('discord_10')?.hasLoggedIn).toBe(false);
  });

  it('exports canonical getDiscordIdentityDisplay and buildFallbackUserForEventMember', () => {
    const user: UserProfile = {
      uid: 'discord_123456789012345678',
      discordId: '123456789012345678',
      isLegacyAccount: false,
      hasLoggedIn: true,
      isSiteAdmin: false,
      discordUsername: 'handle_name',
      discordDisplayName: 'Global Name',
      discordGuildProfiles: {
        guild_1: { nickname: 'ClanNick', avatarUrl: null },
      },
      username: 'handle_name',
      displayName: 'Global Name',
      avatarUrl: null,
      privilegedViewMode: 'competitor',
      createdForEventId: null,
      createdAt: 1,
      updatedAt: 1,
    };

    expect(getDiscordIdentityDisplay(user, 'guild_1')).toEqual({
      guildNick: 'ClanNick',
      globalDisplay: 'Global Name',
      username: 'handle_name',
      primaryName: 'ClanNick',
      showHandle: 'handle_name',
      isGuildNick: true,
    });

    expect(getDiscordIdentityDisplay(user, null)).toEqual({
      guildNick: null,
      globalDisplay: 'Global Name',
      username: 'handle_name',
      primaryName: 'Global Name',
      showHandle: 'handle_name',
      isGuildNick: false,
    });

    const fallback = buildFallbackUserForEventMember({
      uid: 'discord_123456789012345678',
      discordId: '123456789012345678',
      eventId: 'ev1',
      role: 'player',
      teamId: null,
      isCaptain: false,
      adminName: 'RosterFallback',
      forceAdminName: false,
      displayName: 'RosterFallback',
      avatarUrl: 'https://cdn/av.png',
      updatedAt: 42,
    });
    expect(fallback.displayName).toBe('RosterFallback');
    expect(fallback.avatarUrl).toBe('https://cdn/av.png');
    expect(fallback.hasLoggedIn).toBe(false);
    expect(fallback.isLegacyAccount).toBe(false);
  });

  it('filters assignable staff candidates and classifies EventStaffModal unified input', () => {
    const makeProfile = (overrides: Partial<UserProfile>): UserProfile => ({
      uid: 'discord_000000000000000000',
      discordId: '000000000000000000',
      isLegacyAccount: false,
      hasLoggedIn: true,
      isSiteAdmin: false,
      discordUsername: null,
      discordDisplayName: null,
      discordGuildProfiles: {},
      username: '',
      displayName: 'User',
      avatarUrl: null,
      privilegedViewMode: 'competitor',
      createdForEventId: null,
      createdAt: 1,
      updatedAt: 1,
      ...overrides,
    });

    const adminUser = makeProfile({
      uid: 'discord_100000000000000201',
      discordId: '100000000000000201',
      displayName: 'AlreadyAdmin',
      discordDisplayName: 'AlreadyAdmin',
    });
    const playerUser = makeProfile({
      uid: 'discord_100000000000000202',
      discordId: '100000000000000202',
      displayName: 'TeamPlayer',
      discordDisplayName: 'TeamPlayer',
      discordUsername: 'tp_handle',
    });
    const preJoinUser = makeProfile({
      uid: 'discord_100000000000000203',
      discordId: '100000000000000203',
      hasLoggedIn: false,
      displayName: '100000000000000203',
    });
    const outsideUser = makeProfile({
      uid: 'discord_100000000000000204',
      discordId: '100000000000000204',
      displayName: 'OutsideUser',
      discordDisplayName: 'OutsideUser',
    });
    const legacyUser = buildLegacyUserStub({ rawName: 'LegacyGuy', eventId: 'ev1' });

    const staffMembers: EventMember[] = [
      {
        uid: adminUser.uid,
        discordId: adminUser.discordId,
        eventId: 'ev1',
        role: 'event_admin',
        teamId: null,
        isCaptain: false,
        adminName: null,
        forceAdminName: false,
        displayName: 'AlreadyAdmin',
        avatarUrl: null,
        updatedAt: 1,
      },
      {
        uid: playerUser.uid,
        discordId: playerUser.discordId,
        eventId: 'ev1',
        role: 'player',
        teamId: 'team_a',
        isCaptain: false,
        adminName: 'PlayerAdminName',
        forceAdminName: false,
        displayName: 'PlayerAdminName',
        avatarUrl: null,
        updatedAt: 1,
      },
    ];

    const candidates = filterAssignableStaffUsers({
      users: [adminUser, playerUser, preJoinUser, outsideUser, legacyUser],
      eventMembers: staffMembers,
      query: '',
    });

    // Excludes existing staff & legacy; INCLUDES player members (sorted first) and pre-join users
    expect(candidates.map((c) => c.user.uid)).toEqual([
      playerUser.uid,
      preJoinUser.uid,
      outsideUser.uid,
    ]);
    expect(candidates.find((c) => c.user.uid === playerUser.uid)?.isInEvent).toBe(true);
    expect(candidates.find((c) => c.user.uid === playerUser.uid)?.hasTeam).toBe(true);
    expect(candidates.find((c) => c.user.uid === preJoinUser.uid)?.isPreJoin).toBe(true);

    const usersByDiscordId = new Map(
      [adminUser, playerUser, preJoinUser, outsideUser].map((u) => [u.discordId, u])
    );
    const staffByUid = new Map(
      staffMembers
        .filter((m) => m.role === 'event_admin' || m.role === 'event_mod')
        .map((m) => [m.uid, m])
    );

    expect(classifyEventStaffAddInput({ rawInput: '', usersByDiscordId, staffByUid }).kind).toBe('empty');
    expect(classifyEventStaffAddInput({ rawInput: 'outside', usersByDiscordId, staffByUid }).kind).toBe('search_only');
    expect(classifyEventStaffAddInput({ rawInput: adminUser.discordId, usersByDiscordId, staffByUid })).toMatchObject({
      kind: 'already_staff',
      existingRole: 'event_admin',
    });
    expect(classifyEventStaffAddInput({ rawInput: playerUser.discordId, usersByDiscordId, staffByUid }).kind).toBe('existing_linked');
    expect(classifyEventStaffAddInput({ rawInput: preJoinUser.discordId, usersByDiscordId, staffByUid }).kind).toBe('existing_prejoin');
    expect(classifyEventStaffAddInput({ rawInput: '999999999999999999', usersByDiscordId, staffByUid }).kind).toBe('new_prejoin');
  });

  it('deduplicates contributor displays, prefers live roster metadata, and falls back to legacy names', () => {
    const roster = [
      {
        uid: 'discord_1',
        discordId: '100',
        displayName: 'NewAlice',
        avatarUrl: 'https://cdn.example/alice.png',
        isCaptain: true,
        isLegacyAccount: false,
        hasLoggedIn: true,
      },
      {
        uid: 'discord_2',
        discordId: '200',
        displayName: 'Bob',
        avatarUrl: null,
        isCaptain: false,
        isLegacyAccount: false,
        hasLoggedIn: true,
      },
    ];

    const resolved = resolveContributorDisplays({
      playerIds: [' discord_1 ', 'discord_1', 'discord_missing', '', 'discord_2'],
      fallbackNames: ['OldAlice', 'DupAlice', 'DepartedPlayer', 'Ignored', 'OldBob'],
      roster,
    });
    expect(resolved).toEqual([
      {
        key: 'discord_1',
        uid: 'discord_1',
        displayName: 'NewAlice',
        avatarUrl: 'https://cdn.example/alice.png',
      },
      {
        key: 'discord_missing',
        uid: 'discord_missing',
        displayName: 'DepartedPlayer',
        avatarUrl: null,
      },
      {
        key: 'discord_2',
        uid: 'discord_2',
        displayName: 'Bob',
        avatarUrl: null,
      },
    ]);

    expect(
      resolveContributorNames({
        playerIds: ['discord_1', 'discord_1', 'discord_raw_only'],
        fallbackNames: ['OldAlice', 'OldAlice'],
        roster,
      })
    ).toEqual(['NewAlice', 'discord_raw_only']);

    // Uses prebuilt lookup map when supplied
    const lookup = buildRosterMemberLookup(roster);
    expect(
      resolveContributorDisplays({
        playerIds: ['discord_1'],
        fallbackNames: ['Stale'],
        rosterByUid: lookup,
      })
    ).toEqual([
      {
        key: 'discord_1',
        uid: 'discord_1',
        displayName: 'NewAlice',
        avatarUrl: 'https://cdn.example/alice.png',
      },
    ]);

    // Legacy name-only entries when playerIds is empty or whitespace
    expect(
      resolveContributorDisplays({
        playerIds: ['  ', ''],
        fallbackNames: ['LegacyOne', '  ', 'LegacyTwo'],
        roster,
      })
    ).toEqual([
      { key: 'LegacyOne_0', uid: null, displayName: 'LegacyOne', avatarUrl: null },
      { key: 'LegacyTwo_2', uid: null, displayName: 'LegacyTwo', avatarUrl: null },
    ]);

    // Submitter resolution prefers uid, then discordId, then stored displayName
    expect(
      resolveRosterMemberDisplayName(
        { uid: 'discord_1', discordId: '200', displayName: 'OldName' },
        roster
      )
    ).toBe('NewAlice');
    expect(
      resolveRosterMemberDisplayName(
        { uid: undefined, discordId: '200', displayName: 'OldBob' },
        roster
      )
    ).toBe('Bob');
    expect(
      resolveRosterMemberDisplayName(
        { uid: 'discord_999', discordId: '999', displayName: 'Guest' },
        roster
      )
    ).toBe('Guest');
  });

  it('resolves captain display names for 0, 1, 2+ captains, legacy captainId, and captainName fallback', () => {
    expect(
      getTeamCaptainNames({ roster: [], captainId: null, captainName: null })
    ).toEqual([]);
    expect(
      getTeamCaptainNames({ roster: [], captainId: null, captainName: 'LegacyCap' })
    ).toEqual(['LegacyCap']);
    expect(
      getTeamCaptainNames({
        captainId: 'discord_2',
        captainName: 'CapTwo',
        roster: [
          {
            uid: 'discord_1',
            discordId: '1',
            displayName: 'CapOne',
            avatarUrl: null,
            isCaptain: true,
            isLegacyAccount: false,
            hasLoggedIn: true,
          },
          {
            uid: 'discord_2',
            discordId: '2',
            displayName: 'CapTwo',
            avatarUrl: null,
            isCaptain: false,
            isLegacyAccount: false,
            hasLoggedIn: true,
          },
          {
            uid: 'discord_3',
            discordId: '3',
            displayName: 'Player',
            avatarUrl: null,
            isCaptain: false,
            isLegacyAccount: false,
            hasLoggedIn: true,
          },
        ],
      })
    ).toEqual(['CapOne', 'CapTwo']);
  });

  it('rebuildTeamRosterFromMembers preserves preferredCaptainId when multiple co-captains exist', () => {
    const members: EventMember[] = [
      {
        uid: 'discord_1',
        discordId: '1',
        eventId: 'ev1',
        role: 'player',
        teamId: 't1',
        isCaptain: true,
        adminName: null,
        forceAdminName: false,
        displayName: 'AlphaCap',
        avatarUrl: null,
        updatedAt: 1,
      },
      {
        uid: 'discord_2',
        discordId: '2',
        eventId: 'ev1',
        role: 'player',
        teamId: 't1',
        isCaptain: true,
        adminName: null,
        forceAdminName: false,
        displayName: 'ZetaCap',
        avatarUrl: null,
        updatedAt: 1,
      },
    ];
    const rebuilt = rebuildTeamRosterFromMembers({
      teamId: 't1',
      members,
      preferredCaptainId: 'discord_2',
    });
    expect(rebuilt.captainId).toBe('discord_2');
    expect(rebuilt.captainName).toBe('ZetaCap');
  });
});
