import { describe, it, expect } from 'vitest';
import {
  DEFAULT_TEAM_IMAGE_CROP,
  TEAM_BANNER_CONFIG,
  TEAM_COLOR_PALETTE,
  UNASSIGNED_TEAM_COLOR,
  buildTeamAccentGradient,
  clampBannerInnerCrop,
  colorPairKey,
  computeBannerVisibleRect,
  getBannerGeomCase,
  getLegacyAssignedColorPair,
  getStartingUnassignedTrim,
  getTakenColorPairs,
  getTeamBannerMetrics,
  getTeamImageResolutionHint,
  hasIndependentWideCrop,
  normalizeTeamImageCrop,
  resolveResponsiveBannerCrop,
  resolveTeamColors,
  resolveTeamImageStyle,
  TeamColorConflictError,
  validateTeamColorPair,
} from '../src/domain/teamColors';

describe('10×10 Team Colorway Palette & Uniqueness Engine', () => {
  it('provides exactly 10 palette colors yielding 100 distinct legacy ordered pairs', () => {
    expect(TEAM_COLOR_PALETTE).toHaveLength(10);

    const seen = new Set<string>();
    for (let i = 0; i < 100; i++) {
      const pair = getLegacyAssignedColorPair(i);
      const key = colorPairKey(pair.primaryColor, pair.secondaryColor);
      expect(seen.has(key)).toBe(false);
      seen.add(key);
    }
    expect(seen.size).toBe(100);
  });

  it('assigns solid colors for the first 10 legacy teams and wraps cleanly at 100', () => {
    const first = getLegacyAssignedColorPair(0);
    expect(first.primaryColor).toBe(first.secondaryColor);
    const wrapped = getLegacyAssignedColorPair(100);
    expect(wrapped).toEqual(first);
  });

  it('cycles starting unassigned trim colors across the 10-color palette and wraps at team 11', () => {
    expect(getStartingUnassignedTrim(0)).toBe(TEAM_COLOR_PALETTE[0].hex);
    expect(getStartingUnassignedTrim(9)).toBe(TEAM_COLOR_PALETTE[9].hex);
    expect(getStartingUnassignedTrim(10)).toBe(TEAM_COLOR_PALETTE[0].hex);
  });

  it('renders unassigned teams in neutral slate gray without claiming any selectable slot', () => {
    const colors = resolveTeamColors({
      primaryColor: null,
      secondaryColor: TEAM_COLOR_PALETTE[2].hex,
    });
    expect(colors).toEqual({
      primary: UNASSIGNED_TEAM_COLOR,
      secondary: TEAM_COLOR_PALETTE[2].hex,
      isAssigned: false,
      isSolid: false,
    });

    const taken = getTakenColorPairs([
      { id: 'unassigned', primaryColor: null, secondaryColor: TEAM_COLOR_PALETTE[2].hex },
    ]);
    expect(taken.size).toBe(0);
  });

  it('treats ordered pairs (A, B) and (B, A) as distinct and rejects exact duplicates', () => {
    const red = TEAM_COLOR_PALETTE[0].hex;
    const gold = TEAM_COLOR_PALETTE[2].hex;
    const existing = [
      { id: 'team_a', name: 'Alpha', primaryColor: red, secondaryColor: gold },
    ];

    // Reversed pair is allowed
    const reversed = validateTeamColorPair({
      primaryColor: gold,
      secondaryColor: red,
      existingTeams: existing,
      excludeTeamId: 'team_b',
    });
    expect(reversed).toEqual({ primaryColor: gold, secondaryColor: red, color: gold });

    // Same team keeping its own pair is allowed
    const own = validateTeamColorPair({
      primaryColor: red,
      secondaryColor: gold,
      existingTeams: existing,
      excludeTeamId: 'team_a',
    });
    expect(own.primaryColor).toBe(red);

    // Another team claiming identical ordered pair throws TeamColorConflictError
    expect(() =>
      validateTeamColorPair({
        primaryColor: red,
        secondaryColor: gold,
        existingTeams: existing,
        excludeTeamId: 'team_b',
      })
    ).toThrow(TeamColorConflictError);
  });

  it('rejects non-palette colors', () => {
    expect(() =>
      validateTeamColorPair({
        primaryColor: '#123456',
        secondaryColor: '#123456',
        existingTeams: [],
      })
    ).toThrow();
  });

  it('normalizes team image crops, omits defaults, builds styles/gradients, and gives soft resolution hints', () => {
    expect(normalizeTeamImageCrop(undefined)).toBeUndefined();
    expect(normalizeTeamImageCrop(DEFAULT_TEAM_IMAGE_CROP)).toBeUndefined();
    expect(normalizeTeamImageCrop({ x: 50, y: 50, zoom: 1 })).toBeUndefined();

    expect(normalizeTeamImageCrop({ x: -5, y: 120, zoom: 4.5 })).toEqual({
      x: 0,
      y: 100,
      zoom: 3,
    });
    expect(normalizeTeamImageCrop({ x: 33.36, y: 66.64, zoom: 1.456 })).toEqual({
      x: 33.4,
      y: 66.6,
      zoom: 1.46,
    });

    expect(resolveTeamImageStyle(null)).toEqual({
      objectFit: 'cover',
      objectPosition: '50% 50%',
      transformOrigin: '50% 50%',
    });
    expect(resolveTeamImageStyle({ x: 20, y: 80, zoom: 1.5 })).toEqual({
      objectFit: 'cover',
      objectPosition: '20% 80%',
      transformOrigin: '20% 80%',
      transform: 'scale(1.5)',
    });

    expect(
      buildTeamAccentGradient({ primary: '#ef4444', secondary: '#ef4444', isSolid: true })
    ).toBe('#ef4444');
    expect(
      buildTeamAccentGradient({ primary: '#ef4444', secondary: '#eab308', isSolid: false }, '90deg')
    ).toBe('linear-gradient(90deg, #ef4444 0%, #ef4444 50%, #eab308 50%, #eab308 100%)');

    expect(getTeamImageResolutionHint('banner', 400, 100)).toContain('1500×300');
    expect(getTeamImageResolutionHint('banner', 1200, 200)).toBeNull();
    expect(getTeamImageResolutionHint('icon', 32, 32)).toContain('256×256');
    expect(getTeamImageResolutionHint('icon', 128, 128)).toBeNull();
  });

  it('computes responsive banner metrics, independent wideX/wideY normalization, clamping, and interpolation', () => {
    const metrics = getTeamBannerMetrics(TEAM_BANNER_CONFIG);
    expect(metrics.narrow.w).toBe(335);
    expect(metrics.narrow.h).toBe(92);
    expect(metrics.narrow.ar).toBeCloseTo(335 / 92, 2);
    expect(metrics.medium.w).toBe(670);
    expect(metrics.medium.ar).toBeCloseTo(5.17, 1);
    expect(metrics.wide.w).toBe(1560);
    expect(metrics.wide.h).toBe(230);
    expect(metrics.wide.ar).toBeCloseTo(1560 / 230, 2);

    // Omitting wideX/wideY when equal to x/y keeps Firestore docs minimal
    expect(normalizeTeamImageCrop({ x: 50, y: 50, wideX: 50, wideY: 50, zoom: 1 })).toBeUndefined();
    expect(normalizeTeamImageCrop({ x: 40, y: 30, wideX: 40, wideY: 30, zoom: 1 })).toEqual({
      x: 40,
      y: 30,
      zoom: 1,
    });
    expect(normalizeTeamImageCrop({ x: 50, y: 50, wideY: 20, zoom: 1 })).toEqual({
      x: 50,
      y: 50,
      zoom: 1,
      wideY: 20,
    });
    expect(hasIndependentWideCrop({ x: 50, y: 50, zoom: 1 })).toBe(false);
    expect(hasIndependentWideCrop({ x: 50, y: 50, wideY: 20, zoom: 1 })).toBe(true);

    // Interpolation across narrow -> medium -> wide
    const dualCrop = { x: 20, y: 80, wideX: 80, wideY: 20, zoom: 1.5 };
    expect(resolveResponsiveBannerCrop(dualCrop, 335)).toEqual({ x: 20, y: 80, zoom: 1.5 });
    expect(resolveResponsiveBannerCrop(dualCrop, 1560)).toEqual({ x: 80, y: 20, zoom: 1.5 });
    const mid = resolveResponsiveBannerCrop(dualCrop, 947.5);
    expect(mid.x).toBeCloseTo(50, 1);
    expect(mid.y).toBeCloseTo(50, 1);
    expect(resolveTeamImageStyle(dualCrop, 1560)).toEqual({
      objectFit: 'cover',
      objectPosition: '80% 20%',
      transformOrigin: '80% 20%',
      transform: 'scale(1.5)',
    });
    // Without width, preserves backward-compatible narrow coordinates
    expect(resolveTeamImageStyle(dualCrop)).toEqual({
      objectFit: 'cover',
      objectPosition: '20% 80%',
      transformOrigin: '20% 80%',
      transform: 'scale(1.5)',
    });

    // Geometry case detection & visible rect math
    expect(getBannerGeomCase(16 / 9, metrics.narrow.ar, metrics.wide.ar)).toBe('wide_in_narrow');
    expect(getBannerGeomCase(8, metrics.narrow.ar, metrics.wide.ar)).toBe('narrow_in_wide');
    expect(getBannerGeomCase(5, metrics.narrow.ar, metrics.wide.ar)).toBe('cross');

    const rect16x9 = computeBannerVisibleRect(16 / 9, metrics.narrow.ar, 50, 50, 1);
    expect(rect16x9.w).toBe(1);
    expect(rect16x9.h).toBeCloseTo((16 / 9) / metrics.narrow.ar, 3);

    // Case A (16:9): Wide must stay vertically inside Narrow, wideX syncs to x
    const clampedA = clampBannerInnerCrop(
      { x: 35, y: 0, wideX: 90, wideY: 100, zoom: 1 },
      16 / 9,
      metrics.narrow.ar,
      metrics.wide.ar
    );
    expect(clampedA.wideX).toBe(35);
    const nRectA = computeBannerVisibleRect(16 / 9, metrics.narrow.ar, clampedA.x, clampedA.y, 1);
    const wRectA = computeBannerVisibleRect(16 / 9, metrics.wide.ar, clampedA.wideX, clampedA.wideY, 1);
    expect(wRectA.y).toBeGreaterThanOrEqual(nRectA.y - 0.002);
    expect(wRectA.y + wRectA.h).toBeLessThanOrEqual(nRectA.y + nRectA.h + 0.002);

    // Case B (8:1): Narrow must stay horizontally inside Wide, y syncs to wideY
    const clampedB = clampBannerInnerCrop(
      { x: 100, y: 10, wideX: 0, wideY: 40, zoom: 1 },
      8,
      metrics.narrow.ar,
      metrics.wide.ar
    );
    expect(clampedB.y).toBe(40);
    const nRectB = computeBannerVisibleRect(8, metrics.narrow.ar, clampedB.x, clampedB.y, 1);
    const wRectB = computeBannerVisibleRect(8, metrics.wide.ar, clampedB.wideX, clampedB.wideY, 1);
    expect(nRectB.x).toBeGreaterThanOrEqual(wRectB.x - 0.002);
    expect(nRectB.x + nRectB.w).toBeLessThanOrEqual(wRectB.x + wRectB.w + 0.002);
  });
});
