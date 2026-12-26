import { describe, it, expect } from 'vitest';
import {
  buildLegacyUserStub,
  buildTeamAssignableUserGroups,
  classifyDiscordMemberAddInput,
  createInMemoryRosterAdapter,
  createRosterService,
  filterAddableDiscordUsers,
  planRemoveMemberFromTeam,
  planTeamBrandingUpdate,
} from '../src/domain/roster';
import type { UserProfile } from '../src/types';
import {
  TEAM_COLOR_PALETTE,
  TeamColorConflictError,
  UNASSIGNED_TEAM_COLOR,
} from '../src/domain/teamColors';

describe('Deep Roster & Team Branding Service (In-Memory Adapter)', () => {
  const setup = () => {
    const adapter = createInMemoryRosterAdapter();
    const roster = createRosterService(adapter);
    return { adapter, roster };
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

  it('transfers captaincy atomically, moves users across teams, and removes users by uid alone', async () => {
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

    expect(adapter.state.members.get(`ev1::${u1.uid}`)?.isCaptain).toBe(false);
    expect(adapter.state.members.get(`ev1::${u2.uid}`)?.isCaptain).toBe(true);
    expect(adapter.state.teams.get('t1')?.captainId).toBe(u2.uid);

    // Move u2 to t2
    await roster.assignUserToTeam({
      eventId: 'ev1',
      user: u2,
      teamId: 't2',
      isCaptain: true,
    });
    expect(adapter.state.teams.get('t1')?.captainId).toBeNull();
    expect(adapter.state.teams.get('t1')?.roster.map((r) => r.uid)).toEqual([u1.uid]);
    expect(adapter.state.teams.get('t2')?.captainId).toBe(u2.uid);

    // Remove u2 by uid only (no fake UserProfile stub)
    await roster.removeUserFromTeam('ev1', u2.uid);
    expect(adapter.state.members.get(`ev1::${u2.uid}`)?.teamId).toBeNull();
    expect(adapter.state.members.get(`ev1::${u2.uid}`)?.isCaptain).toBe(false);
    expect(adapter.state.teams.get('t2')?.captainId).toBeNull();
    expect(adapter.state.teams.get('t2')?.roster).toHaveLength(0);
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
  });
});
