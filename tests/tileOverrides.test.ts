import { describe, expect, it } from 'vitest';
import {
  STAMP_POSITION_OPTIONS,
  TILE_OVERRIDES_EXPORT_FORMAT,
  TILE_OVERRIDES_EXPORT_VERSION,
  countTileOverrides,
  getOverriddenStatuses,
  mergeTileOverrides,
  parseTileOverridesJson,
  serializeTileOverrides,
} from '../src/domain/tileStyle';

describe('Tile Override Studio Domain Helpers & 9 Stamp Positions', () => {
  it('exposes all 9 stamp positions including edge centers', () => {
    const values = STAMP_POSITION_OPTIONS.map((o) => o.value);
    expect(values).toEqual([
      'center',
      'top-left',
      'top-center',
      'top-right',
      'left-center',
      'right-center',
      'bottom-left',
      'bottom-center',
      'bottom-right',
    ]);
  });

  it('counts and lists overridden statuses in editor order', () => {
    const overrides = {
      unlocked: { color: '#f59e0b', opacity: 0.2 },
      verified: { borderColor: '#fde047' },
    };
    expect(countTileOverrides(overrides)).toBe(3);
    expect(getOverriddenStatuses(overrides)).toEqual(['verified', 'unlocked']);
    expect(countTileOverrides(null)).toBe(0);
    expect(getOverriddenStatuses(null)).toEqual([]);
  });

  it('serializes and round-trips wrapped JSON snippets cleanly', () => {
    const overrides = {
      unlocked: {
        borderColor: '#fbbf24',
        borderWidth: 4,
        stampPosition: 'top-center',
        useStampByDefault: true,
      },
    };
    const json = serializeTileOverrides(overrides);
    const parsedEnvelope = JSON.parse(json) as {
      format: string;
      version: number;
      overrides: Record<string, Record<string, unknown>>;
    };
    expect(parsedEnvelope.format).toBe(TILE_OVERRIDES_EXPORT_FORMAT);
    expect(parsedEnvelope.version).toBe(TILE_OVERRIDES_EXPORT_VERSION);

    const parsed = parseTileOverridesJson(json);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.overrides).toEqual(overrides);
      expect(parsed.statusCount).toBe(1);
      expect(parsed.propCount).toBe(4);
      expect(parsed.warnings).toEqual([]);
    }
  });

  it('supports raw JSON, expands __ALL__ with status precedence, and warns on unknown keys', () => {
    const res = parseTileOverridesJson(
      JSON.stringify({
        __ALL__: { borderColor: '#fbbf24', borderWidth: 4, bogusProp: 'nope' },
        verified: { borderColor: '#10b981' },
        notAStatus: { color: '#fff' },
      })
    );

    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.statusCount).toBe(6);
      expect(res.overrides?.unlocked?.borderColor).toBe('#fbbf24');
      expect(res.overrides?.verified?.borderColor).toBe('#10b981');
      expect(res.overrides?.verified?.borderWidth).toBe(4);
      expect(res.warnings.length).toBeGreaterThanOrEqual(2);
    }
  });

  it('rejects empty, malformed, and non-object JSON payloads', () => {
    expect(parseTileOverridesJson('   ').ok).toBe(false);
    expect(parseTileOverridesJson('{bad').ok).toBe(false);
    expect(parseTileOverridesJson('[1, 2, 3]').ok).toBe(false);
    expect(parseTileOverridesJson('"hello"').ok).toBe(false);
  });

  it('merges and replaces tile overrides per status', () => {
    const existing = {
      unlocked: { color: '#111111', borderWidth: 2 },
      verified: { color: '#222222' },
    };
    const incoming = {
      unlocked: { borderColor: '#fbbf24', borderWidth: 4 },
    };

    expect(mergeTileOverrides(existing, incoming, 'replace')).toEqual({
      unlocked: { borderColor: '#fbbf24', borderWidth: 4 },
    });

    expect(mergeTileOverrides(existing, incoming, 'merge')).toEqual({
      unlocked: { color: '#111111', borderWidth: 4, borderColor: '#fbbf24' },
      verified: { color: '#222222' },
    });

    expect(mergeTileOverrides(existing, null, 'replace')).toBeNull();
  });
});
