import { describe, it, expect } from 'vitest';
import {
  UserProfileSchema,
  isUserAdmin,
  isUserMod,
  isUserCaptain,
  TileDefinitionSchema,
  PackedTilesDocSchema,
  TeamDefinitionSchema,
  TeamProgressSchema,
  SubmissionSchema,
  EventConfigSchema,
  LeaderboardSummarySchema,
} from '../src/types';

describe('Zod Schema Validation Tests', () => {
  describe('UserProfileSchema & Role Helpers', () => {
    it('validates a standard player profile with defaults', () => {
      const parsed = UserProfileSchema.parse({
        discordId: '123456789012345678',
        username: 'TestUser#1234',
        displayName: 'TestPlayer',
      });

      expect(parsed.discordId).toBe('123456789012345678');
      expect(parsed.roles).toEqual(['player']);
      expect(parsed.teamId).toBeNull();
      expect(parsed.privilegedViewMode).toBe('competitor');
      expect(isUserAdmin(parsed)).toBe(false);
      expect(isUserMod(parsed)).toBe(false);
      expect(isUserCaptain(parsed)).toBe(false);
    });

    it('correctly checks admin, mod, and captain permissions', () => {
      const adminProfile = UserProfileSchema.parse({
        discordId: 'admin_1',
        username: 'AdminUser',
        displayName: 'BossAdmin',
        roles: ['admin'],
        privilegedViewMode: 'god_view',
      });

      expect(isUserAdmin(adminProfile)).toBe(true);
      expect(isUserMod(adminProfile)).toBe(true);
      expect(isUserCaptain(adminProfile, 'team_1')).toBe(true);
      expect(adminProfile.privilegedViewMode).toBe('god_view');

      const captainProfile = UserProfileSchema.parse({
        discordId: 'cap_1',
        username: 'CapUser',
        displayName: 'CaptainJack',
        roles: ['captain', 'player'],
        teamId: 'team_alpha',
      });

      expect(isUserAdmin(captainProfile)).toBe(false);
      expect(isUserMod(captainProfile)).toBe(false);
      expect(isUserCaptain(captainProfile, 'team_alpha')).toBe(true);
      expect(isUserCaptain(captainProfile, 'team_beta')).toBe(false);
    });
  });

  describe('TileDefinitionSchema & PackedTilesDocSchema', () => {
    it('validates tile definitions and parses legacy prerequisite formats', () => {
      // DNF array format: (A1 AND A2) OR (B1)
      const tile1 = TileDefinitionSchema.parse({
        id: 'A1',
        name: 'Kill Zulrah',
        points: 5,
        shape: 'hexagon',
        prerequisites: [['A0', 'B0'], ['C0']],
      });
      expect(tile1.shape).toBe('hexagon');
      expect(tile1.prerequisites).toEqual([['A0', 'B0'], ['C0']]);

      // Legacy JSON string format
      const tile2 = TileDefinitionSchema.parse({
        id: 'B1',
        name: 'Vorkath Head',
        points: 3,
        prerequisites: '[["A1"]]',
      });
      expect(tile2.prerequisites).toEqual([['A1']]);

      // Legacy comma-separated string format
      const tile3 = TileDefinitionSchema.parse({
        id: 'C1',
        name: 'Fire Cape',
        prerequisites: 'A1, A2',
      });
      expect(tile3.prerequisites).toEqual([['A1', 'A2']]);
    });

    it('validates a packed tiles document for single-read board bundling', () => {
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
    it('validates team definition and progress metrics', () => {
      const team = TeamDefinitionSchema.parse({
        id: 'team_01',
        name: 'Varrock Warriors',
        color: '#3b82f6',
        captainId: 'discord_cap1',
        members: ['discord_cap1', 'discord_p2'],
      });

      expect(team.name).toBe('Varrock Warriors');
      expect(team.members).toHaveLength(2);

      const progress = TeamProgressSchema.parse({
        teamId: 'team_01',
        tileStates: {
          A1: {
            status: 'verified',
            pointsAwarded: 10,
            players: ['discord_p2'],
          },
          A2: {
            status: 'submitted',
            pointsAwarded: 0,
            evidenceUrl: 'https://imgur.com/example.png',
          },
        },
        totalScore: 10,
        completedTileCount: 1,
      });

      expect(progress.totalScore).toBe(10);
      expect(progress.tileStates['A1'].status).toBe('verified');
      expect(progress.tileStates['A2'].status).toBe('submitted');
    });
  });

  describe('SubmissionSchema & Evidence Validation', () => {
    it('validates submission payload and evidence URL', () => {
      const sub = SubmissionSchema.parse({
        id: 'team_01_A1_12345',
        eventId: 'event_2026',
        tileId: 'A1',
        teamId: 'team_01',
        submittedBy: {
          discordId: 'discord_player1',
          displayName: 'IronmanBwana',
        },
        contributingPlayers: ['IronmanBwana', 'GIM_Partner'],
        evidenceUrl: 'https://cdn.discordapp.com/attachments/123/456/screenshot.png',
        notes: 'Got the drop on 45 kc!',
        status: 'pending',
      });

      expect(sub.status).toBe('pending');
      expect(sub.contributingPlayers).toEqual(['IronmanBwana', 'GIM_Partner']);
    });

    it('rejects invalid evidence URLs', () => {
      expect(() => {
        SubmissionSchema.parse({
          id: 'sub_bad',
          tileId: 'A1',
          teamId: 'team_01',
          submittedBy: { discordId: '1', displayName: 'Player' },
          evidenceUrl: 'not-a-valid-url',
        });
      }).toThrow();
    });
  });

  describe('EventConfigSchema & Visibility Settings', () => {
    it('validates event config with default public visibility', () => {
      const config = EventConfigSchema.parse({
        pageTitle: 'Summer Bingo 2026',
        boardTitle: 'Wilderness & Slayer Board',
        virtualWidth: 3000,
        virtualHeight: 2000,
      });

      expect(config.boardVisibility).toBe('public');
      expect(config.setupModeEnabled).toBe(false);
      expect(config.censorTilesBeforeEvent).toBe(false);
      expect(config.adminPrivateViewPolicy).toBe('allow_toggle');
    });

    it('supports private visibility mode and admin fair play policy', () => {
      const privateConfig = EventConfigSchema.parse({
        boardVisibility: 'private',
        adminPrivateViewPolicy: 'force_own_team_if_player',
        setupModeEnabled: true,
        censorTilesBeforeEvent: true,
      });

      expect(privateConfig.boardVisibility).toBe('private');
      expect(privateConfig.adminPrivateViewPolicy).toBe('force_own_team_if_player');
      expect(privateConfig.setupModeEnabled).toBe(true);
    });
  });

  describe('LeaderboardSummarySchema', () => {
    it('validates pre-aggregated leaderboard rankings and MVPs', () => {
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
        mvpPlayers: [
          {
            discordId: 'discord_mvp',
            displayName: 'TopScorer',
            teamId: 'team_01',
            completionsCount: 8,
          },
        ],
      });

      expect(summary.rankings[0].rank).toBe(1);
      expect(summary.mvpPlayers[0].displayName).toBe('TopScorer');
    });
  });
});
