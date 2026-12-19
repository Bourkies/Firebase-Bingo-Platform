import { describe, it, expect } from 'vitest';
import {
  UserProfileSchema,
  EventMemberSchema,
  resolveDisplayName,
  makeLegacyAccountUid,
  isValidDiscordSnowflake,
  isSiteAdmin,
  isEventAdmin,
  isEventMod,
  isEventCaptain,
  TileDefinitionSchema,
  PackedTilesDocSchema,
  TeamDefinitionSchema,
  TeamProgressSchema,
  SubmissionSchema,
  EventConfigSchema,
  LeaderboardSummarySchema,
} from '../src/types';

describe('Zod Schema Validation & Multi-Event RBAC Tests', () => {
  describe('UserProfileSchema, Name Hierarchy & Role Helpers', () => {
    it('enforces the display name hierarchy: adminOverride > userOverride > discordGuild > discordDisplay > preJoin > discordUsername', () => {
      expect(
        resolveDisplayName({
          discordId: '123456789012345678',
          preJoinName: 'PreJoin',
        })
      ).toBe('PreJoin');

      expect(
        resolveDisplayName({
          discordId: '123456789012345678',
          preJoinName: 'PreJoin',
          discordDisplayName: 'DiscordDisplay',
        })
      ).toBe('DiscordDisplay');

      expect(
        resolveDisplayName({
          discordId: '123456789012345678',
          preJoinName: 'PreJoin',
          discordDisplayName: 'DiscordDisplay',
          discordGuildNickname: 'ClanNick',
        })
      ).toBe('ClanNick');

      expect(
        resolveDisplayName({
          discordId: '123456789012345678',
          preJoinName: 'PreJoin',
          discordDisplayName: 'DiscordDisplay',
          userDisplayNameOverride: 'UserRSN',
        })
      ).toBe('UserRSN');

      expect(
        resolveDisplayName({
          discordId: '123456789012345678',
          preJoinName: 'PreJoin',
          discordDisplayName: 'DiscordDisplay',
          userDisplayNameOverride: 'UserRSN',
          adminDisplayNameOverride: 'AdminForcedRSN',
        })
      ).toBe('AdminForcedRSN');
    });

    it('creates unclaimable legacy_* UIDs and validates Discord snowflakes', () => {
      expect(isValidDiscordSnowflake('123456789012345678')).toBe(true);
      expect(isValidDiscordSnowflake('not-a-snowflake')).toBe(false);
      const legacyUid = makeLegacyAccountUid('Bourkes_2');
      expect(legacyUid).toBe('legacy_bourkes_2');
      expect(legacyUid.startsWith('discord_')).toBe(false);
    });

    it('checks Site Admin, Event Admin, Event Mod, and Event Captain permissions', () => {
      const siteAdmin = UserProfileSchema.parse({
        discordId: '100000000000000001',
        discordDisplayName: 'BossSiteAdmin',
        isSiteAdmin: true,
        privilegedViewMode: 'god_view',
      });
      expect(isSiteAdmin(siteAdmin)).toBe(true);
      expect(isEventAdmin(siteAdmin, null)).toBe(true);
      expect(isEventMod(siteAdmin, null)).toBe(true);
      expect(isEventCaptain(siteAdmin, null, 'team_zamorak')).toBe(true);

      const normalUser = UserProfileSchema.parse({
        discordId: '100000000000000002',
        discordDisplayName: 'EventStaff',
        isSiteAdmin: false,
      });

      const eventAdminMember = EventMemberSchema.parse({
        uid: normalUser.uid,
        discordId: normalUser.discordId,
        eventId: 'ev_1',
        role: 'event_admin',
      });
      expect(isSiteAdmin(normalUser)).toBe(false);
      expect(isEventAdmin(normalUser, eventAdminMember)).toBe(true);
      expect(isEventMod(normalUser, eventAdminMember)).toBe(true);

      const eventModMember = EventMemberSchema.parse({
        uid: normalUser.uid,
        discordId: normalUser.discordId,
        eventId: 'ev_1',
        role: 'event_mod',
      });
      expect(isEventAdmin(normalUser, eventModMember)).toBe(false);
      expect(isEventMod(normalUser, eventModMember)).toBe(true);

      const captainMember = EventMemberSchema.parse({
        uid: normalUser.uid,
        discordId: normalUser.discordId,
        eventId: 'ev_1',
        role: 'player',
        teamId: 'team_alpha',
        isCaptain: true,
      });
      expect(isEventCaptain(normalUser, captainMember, 'team_alpha')).toBe(true);
      expect(isEventCaptain(normalUser, captainMember, 'team_beta')).toBe(false);
    });
  });

  describe('TileDefinitionSchema & PackedTilesDocSchema', () => {
    it('validates tile definitions, shapes, and legacy prerequisite formats', () => {
      const tile1 = TileDefinitionSchema.parse({
        id: 'A1',
        name: 'Kill Zulrah',
        points: 5,
        shape: 'hexagon',
        prerequisites: [['A0', 'B0'], ['C0']],
      });
      expect(tile1.shape).toBe('hexagon');
      expect(tile1.prerequisites).toEqual([['A0', 'B0'], ['C0']]);

      const tile2 = TileDefinitionSchema.parse({
        id: 'B1',
        name: 'Vorkath Head',
        points: 3,
        shape: 'triangle-down',
        prerequisites: '[["A1"]]',
      });
      expect(tile2.shape).toBe('triangle-down');
      expect(tile2.prerequisites).toEqual([['A1']]);

      const tile3 = TileDefinitionSchema.parse({
        id: 'C1',
        name: 'Fire Cape',
        prerequisites: 'A1, A2',
      });
      expect(tile3.prerequisites).toEqual([['A1', 'A2']]);
    });

    it('validates a packed tiles document', () => {
      const packedDoc = PackedTilesDocSchema.parse({
        eventId: 'event_2026',
        tiles: {
          A1: { id: 'A1', name: 'Tile A1', points: 10 },
          A2: { id: 'A2', name: 'Tile A2', points: 20 },
        },
        tileOrder: ['A1', 'A2'],
      });

      expect(packedDoc.eventId).toBe('event_2026');
      expect(packedDoc.tiles['A1'].points).toBe(10);
      expect(packedDoc.tileOrder).toEqual(['A1', 'A2']);
    });
  });

  describe('TeamDefinitionSchema & TeamProgressSchema', () => {
    it('validates team roster and unified tile progress statuses', () => {
      const team = TeamDefinitionSchema.parse({
        id: 'team_01',
        name: 'Varrock Warriors',
        color: '#3b82f6',
        captainId: 'discord_100000000000000001',
        members: ['Cap', 'Player2'],
      });
      expect(team.name).toBe('Varrock Warriors');

      const progress = TeamProgressSchema.parse({
        teamId: 'team_01',
        tileStates: {
          A1: { status: 'verified', pointsAwarded: 10, players: ['Player2'] },
          A2: { status: 'pending' as any, pointsAwarded: 0 },
          A3: { status: 'in_progress' as any, pointsAwarded: 0 },
          A4: { status: 'rejected' as any, pointsAwarded: 0 },
        },
        totalScore: 10,
        completedTileCount: 1,
      });

      expect(progress.tileStates['A1'].status).toBe('verified');
      expect(progress.tileStates['A3'].status).toBe('partially_complete');
      expect(progress.tileStates['A4'].status).toBe('needs_action');
    });
  });

  describe('SubmissionSchema & Multi-Evidence Normalization', () => {
    it('validates multi-link evidence and normalizes legacy status values', () => {
      const sub = SubmissionSchema.parse({
        id: 'team_01_A1_12345',
        eventId: 'event_2026',
        tileId: 'A1',
        teamId: 'team_01',
        submittedBy: {
          discordId: '100000000000000005',
          displayName: 'IronmanBwana',
        },
        contributingPlayers: ['IronmanBwana', 'GIM_Partner'],
        evidence: [
          { id: '1', label: 'Drop Log', url: 'https://imgur.com/1.png' },
          { id: '2', label: 'Chat', url: 'https://imgur.com/2.png' },
        ],
        notes: 'Got the drop on 45 kc!',
        status: 'pending',
      });

      expect(sub.status).toBe('submitted');
      expect(sub.evidence).toHaveLength(2);
      expect(sub.evidenceUrl).toBe('https://imgur.com/1.png');
    });
  });

  describe('EventConfigSchema & LeaderboardSummarySchema', () => {
    it('validates event config defaults and unlockOnVerifiedOnly', () => {
      const config = EventConfigSchema.parse({
        pageTitle: 'Summer Bingo 2026',
        unlockOnVerifiedOnly: true,
        boardVisibility: 'private',
      });

      expect(config.boardVisibility).toBe('private');
      expect(config.unlockOnVerifiedOnly).toBe(true);
    });

    it('validates LeaderboardSummarySchema', () => {
      const summary = LeaderboardSummarySchema.parse({
        eventId: 'event_2026',
        rankings: [
          {
            teamId: 'team_01',
            teamName: 'Team Alpha',
            color: '#ef4444',
            score: 150,
            completedCount: 12,
            rank: 1,
            lastUpdate: Date.now(),
          },
        ],
      });
      expect(summary.rankings[0].rank).toBe(1);
    });
  });
});
