import { describe, it, expect } from 'vitest';
import {
  SubmissionSchema,
  TileProgressStateSchema,
  TileDefinitionSchema,
  EventConfigSchema,
} from '../src/types';
import { computeTileStatus } from '../src/utils/prerequisites';
import { resolveTileStyle } from '../src/domain/tileStyle';
import type { TileProgressState } from '../src/types';

describe('Moderation, 3-Tier Styling & Designer Integration Tests', () => {
  it('validates structured moderator feedback and field-diff audit history', () => {
    const submission = SubmissionSchema.parse({
      id: 'sub_12345',
      eventId: 'event_winter_2026',
      tileId: 'tile_zulrah',
      tileName: 'Zulrah Unique Drop',
      teamId: 'team_zamorak',
      teamName: 'Order of Zamorak',
      submittedBy: {
        discordId: '100000000000000005',
        displayName: 'SnakeSlayer',
      },
      contributingPlayers: ['SnakeSlayer', 'MagePro'],
      evidence: [{ id: 'ev_1', label: 'Blowpipe', url: 'https://imgur.com/zulrah_drop.png' }],
      notes: 'Got blowpipe at 45 KC!',
      status: 'needs_action',
      adminFeedback: 'Missing in-game timestamp',
      reviewedBy: {
        discordId: '100000000000000003',
        displayName: 'HeadJudge',
      },
      reviewedAt: 1723456789000,
      history: [
        {
          timestamp: 1723450000000,
          action: 'Create Submission',
          actorId: 'discord_100000000000000005',
          actorName: 'SnakeSlayer',
          changes: [{ field: 'Status', from: 'N/A', to: 'submitted' }],
        },
        {
          timestamp: 1723456789000,
          action: 'Admin: needs_action',
          actorId: 'discord_100000000000000003',
          actorName: 'HeadJudge',
          changes: [{ field: 'Status', from: 'submitted', to: 'needs_action' }],
        },
      ],
    });

    expect(submission.status).toBe('needs_action');
    expect(submission.history[1].changes[0]).toEqual({
      field: 'Status',
      from: 'submitted',
      to: 'needs_action',
    });
  });

  it('validates TileProgressState with adminFeedback', () => {
    const tileState = TileProgressStateSchema.parse({
      status: 'needs_action',
      timestamp: 1723450000000,
      players: ['PlayerOne'],
      evidenceUrl: 'https://imgur.com/screenshot.png',
      adminFeedback: 'Crop is too small.',
      verifiedBy: 'ModSarah',
    });

    expect(tileState.status).toBe('needs_action');
    expect(tileState.adminFeedback).toBe('Crop is too small.');
  });

  it('applies Level 3 tile visual overrides over Level 1 status defaults', () => {
    const eventConfig = EventConfigSchema.parse({
      statusStyles: {
        verified: {
          color: '#10b981',
          opacity: 0.5,
          borderColor: '#34d399',
          borderWidth: 2,
          hoverBorderColor: '#00b8d4',
          hoverBorderWidth: 4,
          stampImageUrl: 'https://cdn.example/global_check.svg',
          stampScale: 1.0,
          stampRotation: 0,
          useStampByDefault: true,
        },
      },
    });

    const tileWithOverride = TileDefinitionSchema.parse({
      id: 'tile_boss_special',
      name: 'Inferno Cape',
      points: 50,
      bounds: { x: 100, y: 100, width: 200, height: 200 },
      overrides: {
        verified: {
          color: '#ffd700',
          opacity: 0.8,
          stampImageUrl: 'https://cdn.example/inferno_trophy.svg',
          stampScale: 1.5,
          stampRotation: 15,
        },
      },
    });

    const resolved = resolveTileStyle(tileWithOverride, 'verified', eventConfig);
    expect(resolved.fillColor).toContain('255, 215, 0');
    expect(resolved.stampImageUrl).toBe('https://cdn.example/inferno_trophy.svg');
    expect(resolved.stampScale).toBe(1.5);
    expect(resolved.stampRotation).toBe(15);
    expect(resolved.useStamp).toBe(true);
  });

  it('correctly resolves DNF prerequisites', () => {
    const tile = TileDefinitionSchema.parse({
      id: 'tile_raids',
      name: 'Chambers of Xeric',
      prerequisites: [['tile_cox_scout', 'tile_overloads'], ['tile_master_raider']],
    });

    const makeState = (status: TileProgressState['status']): TileProgressState => ({
      status,
      timestamp: Date.now(),
      completedAt: null,
      verifiedAt: null,
      verifiedBy: null,
      playerIds: [],
      players: [],
      pointsAwarded: 1,
      evidence: [],
      evidenceUrl: null,
      submissionId: null,
      adminFeedback: null,
    });

    expect(computeTileStatus(tile, { teamTileStates: {} })).toBe('locked');
    expect(
      computeTileStatus(tile, {
        teamTileStates: { tile_cox_scout: makeState('verified') },
      })
    ).toBe('locked');
    expect(
      computeTileStatus(tile, {
        teamTileStates: {
          tile_cox_scout: makeState('verified'),
          tile_overloads: makeState('verified'),
        },
      })
    ).toBe('unlocked');
    expect(
      computeTileStatus(tile, {
        teamTileStates: { tile_master_raider: makeState('verified') },
      })
    ).toBe('unlocked');
  });

  it('inherits Level 1 statusStyles.shape for rectangle tiles while preserving non-rectangle and Level 3 override shapes', () => {
    const configWithHex = EventConfigSchema.parse({
      statusStyles: {
        locked: {
          color: '#2e2e2e',
          opacity: 0.5,
          borderColor: '#008040',
          borderWidth: 0,
          hoverBorderColor: '#00b8d4',
          hoverBorderWidth: 4,
          shape: 'hexagon',
        },
      },
    });

    const rectTile = TileDefinitionSchema.parse({
      id: 'T1',
      name: 'Rect Tile',
      shape: 'rectangle',
      bounds: { x: 0, y: 0, width: 100, height: 100 },
    });
    const triTile = TileDefinitionSchema.parse({
      id: 'T2',
      name: 'Tri Tile',
      shape: 'triangle',
      bounds: { x: 0, y: 0, width: 100, height: 100 },
      overrides: {
        locked: { shape: 'diamond' },
      },
    });

    const resInherited = resolveTileStyle(rectTile, 'locked', configWithHex);
    expect(resInherited.shape).toBe('hexagon');
    expect(resInherited.strokeWidth).toBe(0);

    const resExplicitOverride = resolveTileStyle(triTile, 'locked', configWithHex);
    expect(resExplicitOverride.shape).toBe('diamond');

    const configNoStyles = EventConfigSchema.parse({ statusStyles: null });
    expect(resolveTileStyle(rectTile, 'locked', configNoStyles).shape).toBe('rectangle');
  });
});
