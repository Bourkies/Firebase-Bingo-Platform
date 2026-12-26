import { describe, it, expect } from 'vitest';
import { EventConfigSchema } from '../src/types/event';
import {
  computeTileLabelLayout,
  resolveDefaultTileLabelMode,
  resolveShowTilePointsBadge,
} from '../src/components/board/SvgTile';

describe('EventConfigSchema backward compatibility for tile label/badge settings', () => {
  it('parses pre-change live configs missing new optional fields safely', () => {
    const legacyShape = EventConfigSchema.parse({
      id: 'live_ev_1',
      pageTitle: 'Live Event',
      showTileNames: false,
    });
    expect(legacyShape.defaultTileLabelMode).toBeNull();
    expect(legacyShape.showTilePointsBadge).toBe(true);
    expect(legacyShape.tileLabelFontSize).toBeNull();
    expect(resolveDefaultTileLabelMode(legacyShape)).toBe('none');
    expect(resolveShowTilePointsBadge(legacyShape)).toBe(true);
  });

  it('parses explicit new fields when supplied', () => {
    const modern = EventConfigSchema.parse({
      id: 'live_ev_2',
      defaultTileLabelMode: 'id',
      showTilePointsBadge: false,
      tileLabelFontSize: 28,
    });
    expect(resolveDefaultTileLabelMode(modern)).toBe('id');
    expect(resolveShowTilePointsBadge(modern)).toBe(false);
    expect(modern.tileLabelFontSize).toBe(28);
  });
});

describe('resolveDefaultTileLabelMode & resolveShowTilePointsBadge', () => {
  it('falls back to legacy showTileNames when defaultTileLabelMode is unset', () => {
    expect(resolveDefaultTileLabelMode({ showTileNames: true, defaultTileLabelMode: null })).toBe('name');
    expect(resolveDefaultTileLabelMode({ showTileNames: false, defaultTileLabelMode: null })).toBe('none');
    expect(resolveDefaultTileLabelMode({ showTileNames: false, defaultTileLabelMode: 'both' })).toBe('both');
  });

  it('always hides points badge in tile_count mode regardless of override', () => {
    expect(resolveShowTilePointsBadge({ scoringMode: 'tile_count', showTilePointsBadge: true }, true)).toBe(false);
    expect(resolveShowTilePointsBadge({ scoringMode: 'total_points', showTilePointsBadge: false }, null)).toBe(false);
    expect(resolveShowTilePointsBadge({ scoringMode: 'total_points', showTilePointsBadge: false }, true)).toBe(true);
    expect(resolveShowTilePointsBadge({ scoringMode: 'total_points', showTilePointsBadge: true }, false)).toBe(false);
  });
});

describe('computeTileLabelLayout', () => {
  it('auto-scales short IDs larger than long names and scales beyond the old 20px cap', () => {
    const idLayout = computeTileLabelLayout({
      text: 'A1',
      width: 240,
      height: 200,
      isCompactShape: false,
    });
    const nameLayout = computeTileLabelLayout({
      text: 'Obtain a Dragon defender',
      width: 240,
      height: 200,
      isCompactShape: false,
    });

    expect(idLayout.fontSize).toBeGreaterThan(nameLayout.fontSize);
    expect(nameLayout.fontSize).toBeGreaterThan(20);
    expect(nameLayout.lines.length).toBeGreaterThanOrEqual(2);
  });

  it('uses an identical fixed uniform font size across different tile sizes', () => {
    const small = computeTileLabelLayout({
      text: 'Dragon defender',
      width: 140,
      height: 140,
      isCompactShape: false,
      fixedFontSize: 28,
    });
    const large = computeTileLabelLayout({
      text: 'Dragon defender',
      width: 380,
      height: 300,
      isCompactShape: false,
      fixedFontSize: 28,
    });

    expect(small.fontSize).toBe(28);
    expect(large.fontSize).toBe(28);
  });

  it('wraps long labels cleanly and clamps overflow with ellipsis', () => {
    const wrapped = computeTileLabelLayout({
      text: 'Obtain a very long multi-word rare boss drop from deep inside the dungeon',
      width: 220,
      height: 160,
      isCompactShape: true,
      fixedFontSize: 24,
    });

    expect(wrapped.lines.length).toBeGreaterThanOrEqual(1);
    expect(wrapped.lines.length).toBeLessThanOrEqual(3);
    expect(wrapped.lines[wrapped.lines.length - 1].endsWith('…')).toBe(true);
  });
});
