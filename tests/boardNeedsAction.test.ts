import { describe, expect, it } from 'vitest';
import {
  pickNextNeedsActionBoard,
  summarizeTeamNeedsAction,
} from '../src/domain/boardNeedsAction';
import { resolveTileStyle } from '../src/domain/tileStyle';
import type { TileDefinition } from '../src/types';

describe('Cross-Board Needs Action Helper & Attention Pulse Color', () => {
  const boards = [
    { id: 'board_3', order: 2 },
    { id: 'board_1', order: 0 },
    { id: 'board_2', order: 1 },
  ];

  it('aggregates needs_action tiles across all boards in board order and tracks unresolved IDs', () => {
    const summary = summarizeTeamNeedsAction({
      tileStates: {
        T1: { status: 'verified' },
        T2: { status: 'needs_action' },
        T3: { status: 'needs_action' },
        T4: { status: 'needs_action' },
        T5: { status: 'needs_action' },
        T6: { status: 'submitted' },
      },
      boards,
      knownTiles: {
        T2: { boardId: 'board_3' },
        T3: { boardId: null }, // falls back to defaultBoardId ('board_1')
        T4: { boardId: 'board_3' },
        // T5 intentionally missing (unloaded board doc)
      },
      defaultBoardId: 'board_1',
    });

    expect(summary.totalCount).toBe(4);
    expect(summary.tileIds).toEqual(['T2', 'T3', 'T4', 'T5']);
    expect(summary.countsByBoardId).toEqual({
      board_1: 1,
      board_3: 2,
    });
    expect(summary.boardIdsWithAction).toEqual(['board_1', 'board_3']);
    expect(summary.unresolvedTileIds).toEqual(['T5']);
  });

  it('returns empty summary when no tiles need action', () => {
    const summary = summarizeTeamNeedsAction({
      tileStates: { T1: { status: 'verified' }, T2: { status: 'unlocked' } },
      boards,
      knownTiles: { T1: { boardId: 'board_1' }, T2: { boardId: 'board_2' } },
      defaultBoardId: 'board_1',
    });

    expect(summary.totalCount).toBe(0);
    expect(summary.boardIdsWithAction).toEqual([]);
    expect(summary.unresolvedTileIds).toEqual([]);
  });

  it('picks the first flagged board or cycles cleanly on repeat clicks', () => {
    expect(pickNextNeedsActionBoard([], 'board_1')).toBeNull();
    expect(pickNextNeedsActionBoard(['board_2'], 'board_1')).toBe('board_2');
    expect(pickNextNeedsActionBoard(['board_2'], 'board_2')).toBe('board_2');

    const flagged = ['board_1', 'board_3'];
    expect(pickNextNeedsActionBoard(flagged, 'board_2')).toBe('board_1');
    expect(pickNextNeedsActionBoard(flagged, 'board_1')).toBe('board_3');
    expect(pickNextNeedsActionBoard(flagged, 'board_3')).toBe('board_1');
  });

  it('exposes rawFillColor on resolveTileStyle respecting tile overrides', () => {
    const baseTile: TileDefinition = {
      id: 'T1',
      docId: 'T1',
      name: 'Test',
      description: '',
      points: 1,
      shape: 'hexagon',
      polygonPoints: [],
      bounds: { x: 0, y: 0, width: 100, height: 100 },
      rotation: 0,
      prerequisites: [],
      overrides: { needs_action: { color: '#f59e0b' } },
      iconUrl: null,
      wikiUrl: null,
      tier: 'medium',
      category: 'pvm',
      isCensored: false,
      customStyles: null,
    };

    expect(resolveTileStyle(baseTile, 'needs_action', null).rawFillColor).toBe('#f59e0b');
    expect(
      resolveTileStyle({ ...baseTile, overrides: null }, 'needs_action', null).rawFillColor
    ).toBe('#ff0600');
  });
});
