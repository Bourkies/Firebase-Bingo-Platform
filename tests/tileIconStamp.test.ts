import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  autoArrangeTileIconLayers,
  computeNewLayerPosition,
  MAX_TILE_ICON_LAYERS,
  normalizeTileIconStamp,
  resolveTileIdentityStamp,
  sanitizeTileIconUrl,
} from '../src/utils/tileIconStamp';
import {
  clearOsrsWikiLookupCache,
  lookupOsrsWikiIconCore,
  parseOsrsWikiFileTitle,
} from '../functions/src/core/osrsWikiLookup';

describe('tileIconStamp utilities', () => {
  it('sanitizes URLs to http/https only', () => {
    expect(sanitizeTileIconUrl('https://oldschool.runescape.wiki/images/thumb/foo.png')).toBe(
      'https://oldschool.runescape.wiki/images/thumb/foo.png'
    );
    expect(sanitizeTileIconUrl('javascript:alert(1)')).toBeNull();
    expect(sanitizeTileIconUrl('data:image/png;base64,abc')).toBeNull();
    expect(sanitizeTileIconUrl('')).toBeNull();
  });

  it('normalizes layers, drops invalid URLs, caps at 6, and returns null when empty', () => {
    expect(normalizeTileIconStamp(null)).toBeNull();
    expect(normalizeTileIconStamp({ frame: 'badge', shadow: true, layers: [] })).toBeNull();
    expect(
      normalizeTileIconStamp({
        frame: 'badge',
        shadow: true,
        layers: [{ url: 'javascript:bad', x: 50, y: 50, scale: 1, rotation: 0 }],
      })
    ).toBeNull();

    const many = Array.from({ length: 9 }, (_, i) => ({
      url: `https://example.com/${i}.png`,
      x: i === 0 ? -10 : i === 1 ? 150 : 50,
      y: 50,
      scale: i === 0 ? 0.05 : i === 1 ? 3 : 0.7,
      rotation: i === 0 ? -300 : i === 1 ? 300 : 10,
    }));

    const result = normalizeTileIconStamp({
      frame: 'darkcircle',
      shadow: false,
      layers: many,
    });

    expect(result).not.toBeNull();
    expect(result!.frame).toBe('darkcircle');
    expect(result!.shadow).toBe(false);
    expect(result!.layers).toHaveLength(MAX_TILE_ICON_LAYERS);
    expect(result!.layers[0]).toMatchObject({ x: 0, scale: 0.2, rotation: -180 });
    expect(result!.layers[1]).toMatchObject({ x: 100, scale: 1.6, rotation: 180 });
  });

  it('resolves iconStamp first, falls back to legacy iconUrl, and returns null when absent', () => {
    expect(resolveTileIdentityStamp(null)).toBeNull();
    expect(resolveTileIdentityStamp({ iconUrl: null, iconStamp: null })).toBeNull();

    const fromLegacy = resolveTileIdentityStamp({
      iconUrl: 'https://example.com/item.png',
      iconStamp: null,
    });
    expect(fromLegacy?.layers).toHaveLength(1);
    expect(fromLegacy?.layers[0].url).toBe('https://example.com/item.png');

    const fromStamp = resolveTileIdentityStamp({
      iconUrl: 'https://example.com/legacy.png',
      iconStamp: {
        frame: 'transparent',
        shadow: true,
        layers: [{ url: 'https://example.com/new.png', x: 40, y: 60, scale: 0.8, rotation: -12 }],
      },
    });
    expect(fromStamp?.frame).toBe('transparent');
    expect(fromStamp?.layers[0].url).toBe('https://example.com/new.png');
  });

  it('offsets new layers without mutating existing layers and arranges presets on demand', () => {
    expect(computeNewLayerPosition(0)).toEqual({ x: 50, y: 50, scale: 0.78 });
    expect(computeNewLayerPosition(1)).toEqual({ x: 64, y: 64, scale: 0.62 });

    const base = [
      { url: 'https://example.com/1.png', x: 10, y: 20, scale: 0.9, rotation: 30 },
      { url: 'https://example.com/2.png', x: 80, y: 80, scale: 0.5, rotation: -20 },
    ];
    const arranged = autoArrangeTileIconLayers(base, 'boss_drop');
    expect(arranged[0]).toMatchObject({ x: 42, y: 44, scale: 0.84, rotation: 0 });
    expect(arranged[1]).toMatchObject({ x: 74, y: 74, scale: 0.48, rotation: -8 });
    // Original input must stay unmutated
    expect(base[0].x).toBe(10);
  });
});

describe('osrsWikiLookup core (Cloud Functions)', () => {
  beforeEach(() => {
    clearOsrsWikiLookupCache();
  });

  it('parses valid OSRS Wiki File: URLs/titles and rejects non-wiki hosts', () => {
    expect(
      parseOsrsWikiFileTitle(
        'https://oldschool.runescape.wiki/w/File:Dragonfire_shield_(uncharged)_detail.png'
      )
    ).toBe('File:Dragonfire_shield_(uncharged)_detail.png');
    expect(parseOsrsWikiFileTitle('File:Vorkath head.png')).toBe('File:Vorkath_head.png');
    expect(parseOsrsWikiFileTitle('https://evil.example/w/File:Bad.png')).toBeNull();
    expect(parseOsrsWikiFileTitle('https://oldschool.runescape.wiki/w/Vorkath')).toBeNull();
  });

  it('searches Wiki thumbnails and caches repeat lookups', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        query: {
          pages: {
            '1': {
              index: 1,
              title: 'Vorkath',
              thumbnail: { source: 'https://oldschool.runescape.wiki/images/thumb/Vorkath.png/160px-Vorkath.png', width: 160, height: 120 },
            },
          },
        },
      }),
    });

    const first = await lookupOsrsWikiIconCore(
      { mode: 'search', query: 'Vorkath' },
      fetchMock as unknown as typeof fetch
    );
    expect(first.cached).toBe(false);
    expect(first.items).toHaveLength(1);
    expect(first.items[0].title).toBe('Vorkath');

    const second = await lookupOsrsWikiIconCore(
      { mode: 'search', query: 'vorkath' },
      fetchMock as unknown as typeof fetch
    );
    expect(second.cached).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('resolves File: scaled thumbnail metadata and returns errors for invalid input', async () => {
    const invalid = await lookupOsrsWikiIconCore({
      mode: 'file',
      urlOrTitle: 'https://evil.example/w/File:Bad.png',
    });
    expect(invalid.file).toBeNull();
    expect(invalid.error).toBeTruthy();

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        query: {
          pages: {
            '99': {
              imageinfo: [
                {
                  url: 'https://oldschool.runescape.wiki/images/DFS.png',
                  thumburl: 'https://oldschool.runescape.wiki/images/thumb/DFS.png/160px-DFS.png',
                  width: 800,
                  height: 800,
                  thumbwidth: 160,
                  thumbheight: 160,
                  size: 150000,
                },
              ],
            },
          },
        },
      }),
    });

    const res = await lookupOsrsWikiIconCore(
      { mode: 'file', urlOrTitle: 'File:DFS.png', width: 160 },
      fetchMock as unknown as typeof fetch
    );
    expect(res.error).toBeNull();
    expect(res.file).toMatchObject({
      title: 'File:DFS.png',
      label: 'DFS',
      thumbUrl: 'https://oldschool.runescape.wiki/images/thumb/DFS.png/160px-DFS.png',
      thumbWidth: 160,
      sizeBytes: 150000,
    });
  });
});
