import { describe, it, expect } from 'vitest';
import {
  UserProfileSchema,
  EventMemberSchema,
  resolveEventDisplayName,
  makeLegacyAccountUid,
  isValidDiscordSnowflake,
  isSiteAdmin,
  isEventAdmin,
  isEventMod,
  isEventCaptain,
  TileDefinitionSchema,
  PackedTilesDocSchema,
  TeamDefinitionSchema,
  TEAM_ICON_EXPRESSIONS,
  TeamProgressSchema,
  SubmissionSchema,
  EventConfigSchema,
  ConditionExpressionSchema,
  BoardDocSchema,
  TeamAccessDocSchema,
  ScoreAdjustmentSchema,
  StandingsSummaryDocSchema,
  BoardActivityDocSchema,
} from '../src/types';
import { TEAM_ICON_EXPRESSION_META } from '../src/components/ui/TeamSwatch';

describe('Zod Schema Validation & Multi-Event RBAC Tests', () => {
  describe('UserProfileSchema, Name Hierarchy & Role Helpers', () => {
    it('enforces the per-event display name hierarchy: forceAdminName > preference(discord/admin) > fallback', () => {
      expect(
        resolveEventDisplayName({
          discordId: '123456789012345678',
          adminName: 'PreJoinAdmin',
          preference: 'discord',
        })
      ).toBe('PreJoinAdmin');

      expect(
        resolveEventDisplayName({
          discordId: '123456789012345678',
          adminName: 'PreJoinAdmin',
          discordDisplayName: 'DiscordDisplay',
          preference: 'discord',
        })
      ).toBe('DiscordDisplay');

      expect(
        resolveEventDisplayName({
          discordId: '123456789012345678',
          adminName: 'PreJoinAdmin',
          discordDisplayName: 'DiscordDisplay',
          discordGuildProfiles: {
            '999888777666555444': { nickname: 'ClanNick', avatarUrl: null },
          },
          eventGuildId: '999888777666555444',
          preference: 'discord',
        })
      ).toBe('ClanNick');

      expect(
        resolveEventDisplayName({
          discordId: '123456789012345678',
          adminName: 'AdminRosterName',
          discordDisplayName: 'DiscordDisplay',
          preference: 'admin',
        })
      ).toBe('AdminRosterName');

      expect(
        resolveEventDisplayName({
          discordId: '123456789012345678',
          adminName: 'AdminForcedRSN',
          forceAdminName: true,
          discordDisplayName: 'DiscordDisplay',
          discordGuildProfiles: {
            '999888777666555444': { nickname: 'ClanNick', avatarUrl: null },
          },
          eventGuildId: '999888777666555444',
          preference: 'discord',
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
      // Site Admin does NOT automatically inherit event-level permissions
      expect(isEventAdmin(siteAdmin, null)).toBe(false);
      expect(isEventMod(siteAdmin, null)).toBe(false);
      expect(isEventCaptain(siteAdmin, null, 'team_zamorak')).toBe(false);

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

    it('keeps live tiles without iconStamp valid and validates multi-layer iconStamp bounds (Rule 6)', () => {
      const legacy = TileDefinitionSchema.parse({ id: 'L1', name: 'Live Tile' });
      expect(legacy.iconStamp).toBeUndefined();

      const stamped = TileDefinitionSchema.parse({
        id: 'S1',
        name: 'Vorkath',
        iconStamp: {
          frame: 'darkcircle',
          shadow: true,
          layers: [
            { url: 'https://oldschool.runescape.wiki/images/thumb/Vorkath.png', x: 42, y: 44, scale: 0.84, rotation: 0 },
            { url: 'https://oldschool.runescape.wiki/images/thumb/Visage.png', x: 74, y: 74, scale: 0.48, rotation: -8 },
          ],
        },
      });
      expect(stamped.iconStamp?.layers).toHaveLength(2);

      expect(() =>
        TileDefinitionSchema.parse({
          id: 'BAD',
          name: 'Too Many Layers',
          iconStamp: {
            frame: 'badge',
            shadow: true,
            layers: Array.from({ length: 7 }, (_, i) => ({
              url: `https://example.com/${i}.png`,
            })),
          },
        })
      ).toThrow();
    });
  });

  describe('TeamDefinitionSchema & TeamProgressSchema', () => {
    it('validates team roster and unified tile progress statuses', () => {
      const team = TeamDefinitionSchema.parse({
        id: 'team_01',
        name: 'Varrock Warriors',
        primaryColor: '#3b82f6',
        secondaryColor: '#eab308',
        iconUrl: 'https://img.example/icon.png',
        bannerUrl: 'https://img.example/banner.png',
        captainId: 'discord_100000000000000001',
        members: ['Cap', 'Player2'],
      });
      expect(team.name).toBe('Varrock Warriors');
      expect(team.color).toBe('#3b82f6');
      expect(team.iconUrl).toBe('https://img.example/icon.png');
      expect(team.bannerUrl).toBe('https://img.example/banner.png');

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

    it('keeps live teams without iconCrop/bannerCrop valid and validates crop bounds (Rule 6)', () => {
      const legacy = TeamDefinitionSchema.parse({
        id: 'team_live',
        name: 'Live Team',
      });
      expect(legacy.iconCrop).toBeUndefined();
      expect(legacy.bannerCrop).toBeUndefined();

      const framed = TeamDefinitionSchema.parse({
        id: 'team_framed',
        name: 'Framed Team',
        iconCrop: { x: 30, y: 70, zoom: 1.5 },
        bannerCrop: { x: 50, y: 20, zoom: 2 },
      });
      expect(framed.iconCrop).toEqual({ x: 30, y: 70, zoom: 1.5 });
      expect(framed.bannerCrop).toEqual({ x: 50, y: 20, zoom: 2 });

      const dualFramed = TeamDefinitionSchema.parse({
        id: 'team_dual',
        name: 'Dual Framed Team',
        bannerCrop: { x: 40, y: 30, wideX: 60, wideY: 75, zoom: 1.25 },
      });
      expect(dualFramed.bannerCrop).toEqual({ x: 40, y: 30, wideX: 60, wideY: 75, zoom: 1.25 });

      expect(() =>
        TeamDefinitionSchema.parse({
          id: 'team_bad',
          name: 'Bad Crop',
          bannerCrop: { x: 150, y: 50, zoom: 1 },
        })
      ).toThrow();
      expect(() =>
        TeamDefinitionSchema.parse({
          id: 'team_bad_wide',
          name: 'Bad Wide Crop',
          bannerCrop: { x: 50, y: 50, wideY: 120, zoom: 1 },
        })
      ).toThrow();
      expect(() =>
        TeamDefinitionSchema.parse({
          id: 'team_bad_zoom',
          name: 'Bad Zoom',
          iconCrop: { x: 50, y: 50, zoom: 5 },
        })
      ).toThrow();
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

  describe('EventConfigSchema', () => {
    it('validates event config defaults and unlockOnVerifiedOnly', () => {
      const config = EventConfigSchema.parse({
        pageTitle: 'Summer Bingo 2026',
        unlockOnVerifiedOnly: true,
        boardVisibility: 'private',
        discordGuildId: '999888777666555444',
        displayNamePreference: 'admin',
      });

      expect(config.boardVisibility).toBe('private');
      expect(config.unlockOnVerifiedOnly).toBe(true);
      expect(config.discordGuildId).toBe('999888777666555444');
      expect(config.displayNamePreference).toBe('admin');
    });
  });

  describe('ADR-0010 Multi-Board, Condition, Access, Adjustment & Standings Schemas', () => {
    it('validates ConditionExpressionSchema with Firestore-safe allOf objects', () => {
      const expr = ConditionExpressionSchema.parse([
        {
          allOf: [
            { type: 'board_points', boardIds: ['b1', 'b2'], minPoints: 25 },
            { type: 'tile', tileId: 'P_DESCENT' },
          ],
        },
        {
          allOf: [{ type: 'all_standard_tiles', boardId: 'b1' }],
        },
      ]);
      expect(expr).toHaveLength(2);
      expect(expr[0].allOf).toHaveLength(2);
    });

    it('validates BoardDoc, TeamAccessDoc, ScoreAdjustment, and StandingsSummaryDoc', () => {
      const boardDoc = BoardDocSchema.parse({
        id: 'plankton',
        eventId: 'krillion_2027',
        order: 0,
        title: 'Plankton',
        tiles: {
          P1: {
            id: 'P1',
            name: 'Dragon defender',
            points: 1,
            boardId: 'plankton',
            isBonusTile: false,
          },
        },
        tileOrder: ['P1'],
      });
      expect(boardDoc.version).toBe(3);
      expect(boardDoc.tiles.P1.boardId).toBe('plankton');

      const access = TeamAccessDocSchema.parse({ teamId: 'team_a' });
      expect(access.unlockedBoardIds).toEqual(['board_1']);
      expect(access.manualLockedBoardIds).toEqual([]);

      const adj = ScoreAdjustmentSchema.parse({
        id: 'adj_1',
        teamId: 'team_a',
        scope: 'board',
        boardId: 'plankton',
        delta: 5,
        reason: 'Daily bounty winner',
        actorUid: 'discord_1',
        actorName: 'Admin',
      });
      expect(adj.isRevoked).toBe(false);
      expect(adj.delta).toBe(5);

      const summary = StandingsSummaryDocSchema.parse({
        eventId: 'krillion_2027',
        scoringMode: 'board_race',
        entries: [
          {
            teamId: 'team_a',
            rank: 1,
            score: 42,
            completedCount: 8,
            furthestBoardId: 'schooler',
            furthestBoardOrder: 2,
          },
        ],
      });
      expect(summary.entries[0].rank).toBe(1);
      expect(summary.scoringMode).toBe('board_race');

      const boardActivity = BoardActivityDocSchema.parse({
        eventId: 'krillion_2027',
        boardId: 'too_clever',
      });
      expect(boardActivity.boardId).toBe('too_clever');
      expect(boardActivity.recentActivity).toEqual([]);
      expect(boardActivity.timelineEvents).toEqual([]);
    });

    it('preserves backwards compatibility on legacy EventConfig, TileDefinition, and TeamProgress', () => {
      const config = EventConfigSchema.parse({ pageTitle: 'Legacy' });
      expect(config.scoringMode).toBeUndefined();
      expect(config.boards).toBeUndefined();

      const tile = TileDefinitionSchema.parse({ id: 'L1', name: 'Legacy Tile' });
      expect(tile.boardId).toBeUndefined();
      expect(tile.isBonusTile).toBeUndefined();

      const progress = TeamProgressSchema.parse({ teamId: 'team_legacy' });
      expect(progress.boardScores).toBeUndefined();
      expect(progress.unlockedBoardIds).toBeUndefined();
    });

    it('keeps legacy EventConfig.visibilityConfig, StandingsSummaryDoc, and TeamDefinition.iconExpression backward-compatible (Rule 6)', () => {
      const legacyConfig = EventConfigSchema.parse({
        pageTitle: 'Live Legacy Vis',
        visibilityConfig: {
          showRivalStage: true,
          showRivalScores: false,
          showProgressChart: true,
          showActivityFeed: false,
          standingsScope: 'top_3',
        },
      });
      expect(legacyConfig.visibilityConfig?.showActivityContributors).toBe(true);
      expect(legacyConfig.visibilityConfig?.maskLockedBoardActivity).toBe(true);

      const legacySummary = StandingsSummaryDocSchema.parse({
        eventId: 'live_ev',
        entries: [],
      });
      expect(legacySummary.recentActivity).toEqual([]);
      expect(legacySummary.timelineEvents).toEqual([]);

      const legacyAccess = TeamAccessDocSchema.parse({
        teamId: 'team_legacy',
      });
      expect(legacyAccess.currentRank).toBeUndefined();
      expect(legacyAccess.rankedByMetric).toBeUndefined();
      expect(legacyAccess.rankedByLabel).toBeUndefined();

      const rankedAccess = TeamAccessDocSchema.parse({
        teamId: 'team_10',
        currentRank: 10,
        rankedByMetric: 'board_progression',
        rankedByLabel: 'Board Race',
      });
      expect(rankedAccess.currentRank).toBe(10);
      expect(rankedAccess.rankedByMetric).toBe('board_progression');
      expect(rankedAccess.rankedByLabel).toBe('Board Race');

      const legacyTeam = TeamDefinitionSchema.parse({
        id: 't_legacy',
        name: 'Legacy Mascot Team',
      });
      expect(legacyTeam.iconExpression).toBeUndefined();

      const exprTeam = TeamDefinitionSchema.parse({
        id: 't_expr',
        name: 'Cool Mascot Team',
        iconExpression: 'cool',
      });
      expect(exprTeam.iconExpression).toBe('cool');

      for (const expr of TEAM_ICON_EXPRESSIONS) {
        const presetTeam = TeamDefinitionSchema.parse({
          id: `t_${expr}`,
          name: `${expr} Team`,
          iconExpression: expr,
        });
        expect(presetTeam.iconExpression).toBe(expr);
      }

      expect(TEAM_ICON_EXPRESSION_META.map((m) => m.id).sort()).toEqual(
        [...TEAM_ICON_EXPRESSIONS].sort()
      );
      expect(TEAM_ICON_EXPRESSIONS.length).toBe(108);
      expect(new Set(TEAM_ICON_EXPRESSIONS).size).toBe(108);

      expect(() =>
        TeamDefinitionSchema.parse({
          id: 't_bad',
          name: 'Bad Mascot Team',
          iconExpression: 'invalid_face',
        })
      ).toThrow();
    });
  });
});
