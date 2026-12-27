import { describe, it, expect } from 'vitest';
import {
  computeTileStatus,
  getDirectPrerequisiteIds,
  parsePrerequisites,
} from '../src/utils/prerequisites';
import type { TileDefinition, TileProgressState } from '../src/types';

const makeState = (status: TileProgressState['status']): TileProgressState => ({
  status,
  timestamp: Date.now(),
  completedAt: null,
  verifiedAt: null,
  verifiedBy: null,
  playerIds: [],
  players: ['Player1'],
  pointsAwarded: status === 'verified' ? 5 : 0,
  evidence: [],
  evidenceUrl: null,
  submissionId: null,
  adminFeedback: null,
});

describe('Prerequisites Engine', () => {
  const baseTile: TileDefinition = {
    id: 'tile_boss_nex',
    docId: 'tile_boss_nex',
    name: 'Kill Nex',
    description: 'Defeat Nex 5 times',
    points: 10,
    shape: 'rectangle',
    polygonPoints: [],
    bounds: { x: 100, y: 100, width: 200, height: 150 },
    rotation: 0,
    prerequisites: [['tile_gwd1', 'tile_gwd2'], ['tile_wildy_boss']],
    overrides: null,
    iconUrl: null,
    wikiUrl: null,
    tier: 'hard',
    category: 'bossing',
    isCensored: false,
    customStyles: null,
  };

  it('parses legacy string prerequisites properly', () => {
    expect(parsePrerequisites('tile1, tile2')).toEqual([['tile1', 'tile2']]);
    expect(parsePrerequisites('[["a","b"],["c"]]')).toEqual([['a', 'b'], ['c']]);
    expect(parsePrerequisites('')).toEqual([]);
  });

  it('unblocks tile when NO prerequisites are specified', () => {
    expect(
      computeTileStatus({ ...baseTile, prerequisites: [] }, { teamTileStates: {} })
    ).toBe('unlocked');
  });

  it('evaluates DNF (OR of ANDs) correctly', () => {
    const states: Record<string, TileProgressState> = {
      tile_wildy_boss: makeState('verified'),
    };
    expect(computeTileStatus(baseTile, { teamTileStates: states })).toBe('unlocked');
  });

  it('returns locked when neither branch is satisfied', () => {
    const states: Record<string, TileProgressState> = {
      tile_gwd1: makeState('verified'),
    };
    expect(computeTileStatus(baseTile, { teamTileStates: states })).toBe('locked');
  });

  it('respects unlockOnVerifiedOnly flag', () => {
    const states: Record<string, TileProgressState> = {
      tile_wildy_boss: makeState('submitted'),
    };
    expect(
      computeTileStatus(baseTile, { teamTileStates: states, unlockOnVerifiedOnly: true })
    ).toBe('locked');
    expect(
      computeTileStatus(baseTile, { teamTileStates: states, unlockOnVerifiedOnly: false })
    ).toBe('unlocked');
  });

  it('preserves needs_action and partially_complete statuses and never spoofs unlocked status', () => {
    expect(
      computeTileStatus(baseTile, {
        teamTileStates: { tile_boss_nex: makeState('needs_action') },
      })
    ).toBe('needs_action');

    expect(
      computeTileStatus(baseTile, {
        teamTileStates: { tile_boss_nex: makeState('partially_complete') },
      })
    ).toBe('partially_complete');

    expect(computeTileStatus(baseTile, { teamTileStates: {} })).toBe('locked');
  });

  it('flattens direct prerequisite IDs for hover highlighting', () => {
    expect(getDirectPrerequisiteIds(baseTile)).toEqual([
      'tile_gwd1',
      'tile_gwd2',
      'tile_wildy_boss',
    ]);
  });
});
