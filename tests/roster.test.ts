import { describe, it, expect } from 'vitest';
import {
  createInMemoryRosterAdapter,
  createRosterService,
} from '../src/domain/roster';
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
});
