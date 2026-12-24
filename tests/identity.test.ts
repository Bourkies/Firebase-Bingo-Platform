import { describe, it, expect } from 'vitest';
import {
  applyUserSnapshotToTeamRoster,
  resolveEventAvatarUrl,
  resolveEventDisplayNameWithSource,
  resolveGlobalDisplayName,
} from '../src/domain/identity';

describe('Shared Identity Resolution Module', () => {
  const baseUser = {
    discordId: '123456789012345678',
    discordDisplayName: 'GlobalDiscord',
    discordUsername: 'discord_user',
    avatarUrl: 'https://cdn.discordapp.com/avatars/123/global.png',
    discordGuildProfiles: {
      '999888777666555444': {
        nickname: 'ClanNick',
        avatarUrl: 'https://cdn.discordapp.com/guilds/999/users/123/avatars/guild.png',
      },
      '111222333444555666': {
        nickname: null,
        avatarUrl: null,
      },
    },
  };

  it('gives forceAdminName + adminName absolute top priority over Discord preference and guild nick', () => {
    const res = resolveEventDisplayNameWithSource({
      ...baseUser,
      eventGuildId: '999888777666555444',
      adminName: 'ForcedRSN',
      forceAdminName: true,
      preference: 'discord',
    });
    expect(res).toEqual({ name: 'ForcedRSN', source: 'admin_forced' });
  });

  it('ignores forceAdminName when adminName is empty/whitespace', () => {
    const res = resolveEventDisplayNameWithSource({
      ...baseUser,
      eventGuildId: '999888777666555444',
      adminName: '   ',
      forceAdminName: true,
      preference: 'discord',
    });
    expect(res).toEqual({ name: 'ClanNick', source: 'discord_guild' });
  });

  it('resolves discord preference: guild nick -> global display -> username -> adminName -> fallback', () => {
    expect(
      resolveEventDisplayNameWithSource({
        ...baseUser,
        eventGuildId: '999888777666555444',
        adminName: 'AdminRosterName',
        preference: 'discord',
      })
    ).toEqual({ name: 'ClanNick', source: 'discord_guild' });

    expect(
      resolveEventDisplayNameWithSource({
        ...baseUser,
        eventGuildId: '111222333444555666',
        adminName: 'AdminRosterName',
        preference: 'discord',
      })
    ).toEqual({ name: 'GlobalDiscord', source: 'discord_display' });

    expect(
      resolveEventDisplayNameWithSource({
        discordId: '123456789012345678',
        discordUsername: 'only_username',
        adminName: 'AdminRosterName',
        preference: 'discord',
      })
    ).toEqual({ name: 'only_username', source: 'discord_username' });

    // Pre-join user with no Discord fields falls back to adminName
    expect(
      resolveEventDisplayNameWithSource({
        discordId: '123456789012345678',
        adminName: 'PreJoinAdminName',
        preference: 'discord',
      })
    ).toEqual({ name: 'PreJoinAdminName', source: 'admin_name' });

    expect(
      resolveEventDisplayNameWithSource({
        discordId: '123456789012345678',
        preference: 'discord',
      })
    ).toEqual({ name: 'User #5678', source: 'fallback' });
  });

  it('resolves admin preference: adminName -> guild nick -> global display -> username -> fallback', () => {
    expect(
      resolveEventDisplayNameWithSource({
        ...baseUser,
        eventGuildId: '999888777666555444',
        adminName: 'RosterName',
        preference: 'admin',
      })
    ).toEqual({ name: 'RosterName', source: 'admin_name' });

    expect(
      resolveEventDisplayNameWithSource({
        ...baseUser,
        eventGuildId: '999888777666555444',
        adminName: null,
        preference: 'admin',
      })
    ).toEqual({ name: 'ClanNick', source: 'discord_guild' });
  });

  it('prefers guild avatar URL when configured and falls back to global avatar URL', () => {
    expect(
      resolveEventAvatarUrl({
        ...baseUser,
        eventGuildId: '999888777666555444',
      })
    ).toBe('https://cdn.discordapp.com/guilds/999/users/123/avatars/guild.png');

    expect(
      resolveEventAvatarUrl({
        ...baseUser,
        eventGuildId: '111222333444555666',
      })
    ).toBe('https://cdn.discordapp.com/avatars/123/global.png');
  });

  it('never reads cached displayName in resolveGlobalDisplayName', () => {
    expect(
      resolveGlobalDisplayName({
        discordId: '100000000000000099',
        discordDisplayName: null,
        discordUsername: null,
      })
    ).toBe('User #0099');
  });

  it('applyUserSnapshotToTeamRoster detects changes accurately and skips no-op writes', () => {
    const team = {
      captainId: 'discord_1',
      captainName: 'OldCap',
      roster: [
        {
          uid: 'discord_1',
          discordId: '1',
          displayName: 'OldCap',
          avatarUrl: null,
          isCaptain: true,
          isLegacyAccount: false,
          hasLoggedIn: false,
        },
      ],
    };

    const noop = applyUserSnapshotToTeamRoster(team, 'discord_1', {
      displayName: 'OldCap',
      avatarUrl: null,
      hasLoggedIn: false,
    });
    expect(noop.changed).toBe(false);

    const updated = applyUserSnapshotToTeamRoster(team, 'discord_1', {
      displayName: 'NewCap',
      avatarUrl: 'https://cdn.example/a.png',
      hasLoggedIn: true,
    });
    expect(updated.changed).toBe(true);
    expect(updated.nextCaptainName).toBe('NewCap');
    expect(updated.nextMembers).toEqual(['NewCap']);
    expect(updated.nextRoster[0]).toMatchObject({
      displayName: 'NewCap',
      avatarUrl: 'https://cdn.example/a.png',
      hasLoggedIn: true,
    });
  });
});
