import { describe, it, expect } from 'vitest';
import {
  EVENT_ACCENT_PRESETS,
  buildCanvasBackgroundThemeUpdate,
  buildThemeOverridesUpdate,
  getEventAccentPresetId,
  getEventCanvasBackground,
  isEventSurfaceTintEnabled,
  normalizeHexColor,
  resolveCanvasBackdropColor,
  resolveEventThemeVariables,
} from '../src/domain/eventTheme';
import type { ThemeMode } from '../src/types/ui';

const BASE_THEMES: ThemeMode[] = ['dark', 'light', 'australian'];
const REQUIRED_ACCENT_KEYS = [
  '--accent-primary',
  '--accent-secondary',
  '--accent-gradient',
  '--accent-glow',
  '--accent-text',
  '--border-active',
];
const SURFACE_TINT_KEYS = ['--bg-app', '--bg-surface', '--bg-surface-elevated'];

describe('Curated Event Accent Theme (src/domain/eventTheme.ts)', () => {
  it('returns empty variables for default, null, undefined, or unknown preset IDs', () => {
    expect(resolveEventThemeVariables(null, 'dark')).toEqual({});
    expect(resolveEventThemeVariables(undefined, 'light')).toEqual({});
    expect(resolveEventThemeVariables({}, 'australian')).toEqual({});
    expect(resolveEventThemeVariables({ accentPreset: 'default' }, 'dark')).toEqual({});
    expect(resolveEventThemeVariables({ accentPreset: 'not_a_real_preset' }, 'dark')).toEqual({});
    expect(getEventAccentPresetId({ accentPreset: 'bogus' })).toBe('default');
  });

  it('resolves all 6 accent CSS vars for every non-default preset across all 3 base themes', () => {
    const nonDefault = EVENT_ACCENT_PRESETS.filter((p) => p.id !== 'default');
    expect(nonDefault.length).toBe(7);

    for (const preset of nonDefault) {
      for (const theme of BASE_THEMES) {
        const vars = resolveEventThemeVariables({ accentPreset: preset.id }, theme);
        for (const key of REQUIRED_ACCENT_KEYS) {
          expect(typeof vars[key]).toBe('string');
          expect(vars[key].length).toBeGreaterThan(0);
        }
        for (const tintKey of SURFACE_TINT_KEYS) {
          expect(vars[tintKey]).toBeUndefined();
        }
      }
    }
  });

  it('adds surface tint variables only when surfaceTint is "true"', () => {
    const withoutTint = resolveEventThemeVariables(
      { accentPreset: 'deep_ocean', surfaceTint: 'false' },
      'dark'
    );
    expect(isEventSurfaceTintEnabled({ accentPreset: 'deep_ocean', surfaceTint: 'false' })).toBe(false);
    for (const key of SURFACE_TINT_KEYS) {
      expect(withoutTint[key]).toBeUndefined();
    }

    const withTint = resolveEventThemeVariables(
      { accentPreset: 'deep_ocean', surfaceTint: 'true' },
      'dark'
    );
    expect(isEventSurfaceTintEnabled({ accentPreset: 'deep_ocean', surfaceTint: 'true' })).toBe(true);
    for (const key of SURFACE_TINT_KEYS) {
      expect(typeof withTint[key]).toBe('string');
      expect(withTint[key].length).toBeGreaterThan(0);
    }
  });

  it('preserves unrelated keys in buildThemeOverridesUpdate and returns null when reset cleanly', () => {
    expect(buildThemeOverridesUpdate(null, 'default', false)).toBeNull();
    expect(buildThemeOverridesUpdate({ accentPreset: 'crimson', surfaceTint: 'true' }, 'default', false)).toBeNull();

    const updated = buildThemeOverridesUpdate({ customKey: 'keep' }, 'crimson', true);
    expect(updated).toEqual({
      customKey: 'keep',
      accentPreset: 'crimson',
      surfaceTint: 'true',
    });

    const resetKeepingOther = buildThemeOverridesUpdate(updated, 'default', false);
    expect(resetKeepingOther).toEqual({ customKey: 'keep' });
  });

  it('normalizes hex backdrop colors, preserves accent keys, and resolves per-board precedence', () => {
    expect(normalizeHexColor('  #0Af  ')).toBe('#00aaff');
    expect(normalizeHexColor('#112233')).toBe('#112233');
    expect(normalizeHexColor('not-a-hex')).toBeNull();
    expect(normalizeHexColor('')).toBeNull();

    const withBackdrop = buildCanvasBackgroundThemeUpdate(
      { accentPreset: 'deep_ocean', surfaceTint: 'true' },
      '#0D2238'
    );
    expect(withBackdrop).toEqual({
      accentPreset: 'deep_ocean',
      surfaceTint: 'true',
      canvasBackground: '#0d2238',
    });
    expect(getEventCanvasBackground(withBackdrop)).toBe('#0d2238');

    // Resetting accent preset to default preserves custom backdrop
    expect(buildThemeOverridesUpdate(withBackdrop, 'default', false)).toEqual({
      canvasBackground: '#0d2238',
    });

    // Clearing backdrop preserves accent keys
    expect(buildCanvasBackgroundThemeUpdate(withBackdrop, null)).toEqual({
      accentPreset: 'deep_ocean',
      surfaceTint: 'true',
    });

    // Per-board > event default > null (auto theme); censored mode hides per-board color
    expect(
      resolveCanvasBackdropColor({
        boardCanvasBackgroundColor: '#000000',
        themeOverrides: withBackdrop,
      })
    ).toBe('#000000');
    expect(
      resolveCanvasBackdropColor({
        boardCanvasBackgroundColor: null,
        themeOverrides: withBackdrop,
      })
    ).toBe('#0d2238');
    expect(
      resolveCanvasBackdropColor({
        boardCanvasBackgroundColor: '#000000',
        themeOverrides: withBackdrop,
        isCensored: true,
      })
    ).toBe('#0d2238');
    expect(
      resolveCanvasBackdropColor({
        boardCanvasBackgroundColor: null,
        themeOverrides: null,
      })
    ).toBeNull();
  });
});
