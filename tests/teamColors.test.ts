import { describe, it, expect } from 'vitest';
import {
  DEFAULT_TEAM_IMAGE_CROP,
  TEAM_BANNER_CONFIG,
  TEAM_COLOR_PALETTE,
  UNASSIGNED_TEAM_COLOR,
  applyBannerFrameDrag,
  applyBannerPreviewPan,
  applyIconCropDrag,
  buildTeamAccentGradient,
  buildTeamFrameStyle,
  buildTeamGradient,
  buildTeamIconGradient,
  buildTeamVerticalBarGradient,
  clampBannerInnerCrop,
  colorPairKey,
  computeBannerVisibleRect,
  getBannerGeomCase,
  getLegacyAssignedColorPair,
  getStartingUnassignedTrim,
  getTakenColorPairs,
  getTeamBannerMetrics,
  getTeamIconSvgGradient,
  getTeamImageResolutionHint,
  TEAM_ACCENT_STYLE,
  hasIndependentWideCrop,
  hitTestBannerFrame,
  normalizeTeamImageCrop,
  resolveResponsiveBannerCrop,
  resolveTeamColors,
  resolveTeamImageStyle,
  toFullBannerCrop,
  toTeamImageCrop,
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

    // Single-source TEAM_ACCENT_STYLE invariants (allows free visual tuning without breaking tests)
    expect(Number.isFinite(TEAM_ACCENT_STYLE.frameAngleDeg)).toBe(true);
    expect(TEAM_ACCENT_STYLE.frameAngleDeg).toBeGreaterThanOrEqual(0);
    expect(TEAM_ACCENT_STYLE.frameAngleDeg).toBeLessThanOrEqual(360);
    expect(['primary_first', 'secondary_first']).toContain(TEAM_ACCENT_STYLE.colorOrder);
    for (const pct of [
      TEAM_ACCENT_STYLE.cardFixedPct,
      TEAM_ACCENT_STYLE.iconFixedPct,
      TEAM_ACCENT_STYLE.barFixedPct,
    ]) {
      expect(Number.isFinite(pct)).toBe(true);
      expect(pct).toBeGreaterThanOrEqual(0);
      expect(pct).toBeLessThanOrEqual(50);
    }
    expect(TEAM_ACCENT_STYLE.frameBorderWidth.trim().length).toBeGreaterThan(0);

    // Default helper calls follow TEAM_ACCENT_STYLE dynamically
    const sampleTwoTone = { primary: '#ef4444', secondary: '#eab308', isSolid: false };
    expect(buildTeamFrameStyle(sampleTwoTone)).toEqual({
      '--team-primary': '#ef4444',
      '--team-secondary': '#eab308',
      '--ta-border-gradient': buildTeamGradient(sampleTwoTone, {
        angleDeg: TEAM_ACCENT_STYLE.frameAngleDeg,
        fixedPct: TEAM_ACCENT_STYLE.cardFixedPct,
        colorOrder: TEAM_ACCENT_STYLE.colorOrder,
      }),
      borderWidth: TEAM_ACCENT_STYLE.frameBorderWidth,
    });
    expect(buildTeamVerticalBarGradient(sampleTwoTone)).toBe(
      buildTeamGradient(sampleTwoTone, {
        angleDeg: 180,
        fixedPct: TEAM_ACCENT_STYLE.barFixedPct,
        colorOrder: TEAM_ACCENT_STYLE.colorOrder,
      })
    );
    expect(buildTeamIconGradient(sampleTwoTone)).toBe(
      buildTeamGradient(sampleTwoTone, {
        angleDeg: TEAM_ACCENT_STYLE.frameAngleDeg,
        fixedPct: TEAM_ACCENT_STYLE.iconFixedPct,
        colorOrder: TEAM_ACCENT_STYLE.colorOrder,
      })
    );
    expect(getTeamIconSvgGradient(sampleTwoTone)).toEqual(
      getTeamIconSvgGradient(sampleTwoTone, TEAM_ACCENT_STYLE)
    );

    // Explicit config fixture verifies exact gradient formatting math
    const fixtureStyle = {
      frameAngleDeg: 135,
      colorOrder: 'primary_first' as const,
      cardFixedPct: 5,
      iconFixedPct: 5,
      barFixedPct: 5,
      frameBorderWidth: '2px',
    };
    expect(
      buildTeamGradient(
        { primary: '#ef4444', secondary: '#ef4444', isSolid: true },
        { angleDeg: 135, fixedPct: 5, colorOrder: 'primary_first' }
      )
    ).toBe('linear-gradient(135deg, #ef4444 0%, #ef4444 100%)');
    expect(
      buildTeamGradient(sampleTwoTone, {
        angleDeg: 135,
        fixedPct: 5,
        colorOrder: 'primary_first',
      })
    ).toBe('linear-gradient(135deg, #ef4444 0%, #ef4444 5%, #eab308 95%, #eab308 100%)');
    expect(
      buildTeamGradient(sampleTwoTone, {
        angleDeg: 225,
        fixedPct: 0,
        colorOrder: 'secondary_first',
      })
    ).toBe('linear-gradient(225deg, #eab308 0%, #ef4444 100%)');
    expect(
      buildTeamGradient(sampleTwoTone, { angleDeg: 180, fixedPct: 50 })
    ).toBe('linear-gradient(180deg, #ef4444 0%, #ef4444 50%, #eab308 50%, #eab308 100%)');
    expect(buildTeamFrameStyle(sampleTwoTone, fixtureStyle)).toEqual({
      '--team-primary': '#ef4444',
      '--team-secondary': '#eab308',
      '--ta-border-gradient':
        'linear-gradient(135deg, #ef4444 0%, #ef4444 5%, #eab308 95%, #eab308 100%)',
      borderWidth: '2px',
    });
    expect(buildTeamVerticalBarGradient(sampleTwoTone, fixtureStyle)).toBe(
      'linear-gradient(180deg, #ef4444 0%, #ef4444 5%, #eab308 95%, #eab308 100%)'
    );
    expect(buildTeamIconGradient(sampleTwoTone, fixtureStyle)).toBe(
      'linear-gradient(135deg, #ef4444 0%, #ef4444 5%, #eab308 95%, #eab308 100%)'
    );
    expect(getTeamIconSvgGradient(sampleTwoTone, fixtureStyle)).toEqual({
      x1: '0%',
      y1: '0%',
      x2: '100%',
      y2: '100%',
      stops: [
        { offset: '0%', color: '#ef4444' },
        { offset: '5%', color: '#ef4444' },
        { offset: '95%', color: '#eab308' },
        { offset: '100%', color: '#eab308' },
      ],
    });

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

  it('converts between FullBannerCropValue and minimal TeamImageCropValue', () => {
    expect(toFullBannerCrop({ x: 20, y: 80, zoom: 1.5 })).toEqual({
      x: 20,
      y: 80,
      wideX: 20,
      wideY: 80,
      zoom: 1.5,
    });
    expect(
      toTeamImageCrop({ x: 20.14, y: 120, wideX: 20.14, wideY: 40.26, zoom: 5 })
    ).toEqual({
      x: 20.1,
      y: 100,
      zoom: 3,
      wideY: 40.3,
    });
  });

  it('hit-tests all 3 banner geometry cases and drag pill overrides', () => {
    const metrics = getTeamBannerMetrics();
    const baseCrop = { x: 50, y: 50, wideX: 50, wideY: 50, zoom: 1 };
    const zoomedCrop = { x: 50, y: 50, wideX: 50, wideY: 50, zoom: 1.5 };

    // Case A: wide_in_narrow (16:9)
    expect(
      hitTestBannerFrame({
        u: 0.5,
        v: 0.5,
        crop: baseCrop,
        imgAr: 16 / 9,
        narrowAr: metrics.narrow.ar,
        wideAr: metrics.wide.ar,
      })
    ).toMatchObject({ mode: 'wide-inner', geomCase: 'wide_in_narrow', cursor: 'ns-resize', hoverTarget: 'wide' });

    expect(
      hitTestBannerFrame({
        u: 0.5,
        v: 0.5,
        crop: zoomedCrop,
        imgAr: 16 / 9,
        narrowAr: metrics.narrow.ar,
        wideAr: metrics.wide.ar,
      })
    ).toMatchObject({ mode: 'wide-inner', cursor: 'move', hoverTarget: 'wide' });

    expect(
      hitTestBannerFrame({
        u: 0.5,
        v: 0.02,
        crop: baseCrop,
        imgAr: 16 / 9,
        narrowAr: metrics.narrow.ar,
        wideAr: metrics.wide.ar,
      })
    ).toMatchObject({ mode: 'both', cursor: 'grab', hoverTarget: 'both' });

    expect(
      hitTestBannerFrame({
        u: 0,
        v: 0,
        pillRole: 'wide',
        crop: baseCrop,
        imgAr: 16 / 9,
        narrowAr: metrics.narrow.ar,
        wideAr: metrics.wide.ar,
      })
    ).toMatchObject({ mode: 'wide-inner', hoverTarget: 'wide' });

    expect(
      hitTestBannerFrame({
        u: 0.5,
        v: 0.5,
        pillRole: 'narrow',
        crop: baseCrop,
        imgAr: 16 / 9,
        narrowAr: metrics.narrow.ar,
        wideAr: metrics.wide.ar,
      })
    ).toMatchObject({ mode: 'both', hoverTarget: 'both' });

    // Case B: narrow_in_wide (8:1)
    expect(
      hitTestBannerFrame({
        u: 0.5,
        v: 0.5,
        crop: baseCrop,
        imgAr: 8,
        narrowAr: metrics.narrow.ar,
        wideAr: metrics.wide.ar,
      })
    ).toMatchObject({ mode: 'narrow-inner', geomCase: 'narrow_in_wide', cursor: 'ew-resize', hoverTarget: 'narrow' });

    expect(
      hitTestBannerFrame({
        u: 0.5,
        v: 0.5,
        crop: zoomedCrop,
        imgAr: 8,
        narrowAr: metrics.narrow.ar,
        wideAr: metrics.wide.ar,
      })
    ).toMatchObject({ mode: 'narrow-inner', cursor: 'move', hoverTarget: 'narrow' });

    expect(
      hitTestBannerFrame({
        u: 0.02,
        v: 0.5,
        crop: baseCrop,
        imgAr: 8,
        narrowAr: metrics.narrow.ar,
        wideAr: metrics.wide.ar,
      })
    ).toMatchObject({ mode: 'both', hoverTarget: 'both' });

    expect(
      hitTestBannerFrame({
        u: 0,
        v: 0,
        pillRole: 'narrow',
        crop: baseCrop,
        imgAr: 8,
        narrowAr: metrics.narrow.ar,
        wideAr: metrics.wide.ar,
      })
    ).toMatchObject({ mode: 'narrow-inner', hoverTarget: 'narrow' });

    expect(
      hitTestBannerFrame({
        u: 0.5,
        v: 0.5,
        pillRole: 'wide',
        crop: baseCrop,
        imgAr: 8,
        narrowAr: metrics.narrow.ar,
        wideAr: metrics.wide.ar,
      })
    ).toMatchObject({ mode: 'both', hoverTarget: 'both' });

    // Case C: cross (5:1)
    expect(
      hitTestBannerFrame({
        u: 0.5,
        v: 0.5,
        crop: baseCrop,
        imgAr: 5,
        narrowAr: metrics.narrow.ar,
        wideAr: metrics.wide.ar,
      })
    ).toMatchObject({ mode: 'cross-both', geomCase: 'cross', cursor: 'move', hoverTarget: 'both' });

    expect(
      hitTestBannerFrame({
        u: 0.5,
        v: 0.05,
        crop: baseCrop,
        imgAr: 5,
        narrowAr: metrics.narrow.ar,
        wideAr: metrics.wide.ar,
      })
    ).toMatchObject({ mode: 'narrow-only', hoverTarget: 'narrow' });

    expect(
      hitTestBannerFrame({
        u: 0.05,
        v: 0.5,
        crop: baseCrop,
        imgAr: 5,
        narrowAr: metrics.narrow.ar,
        wideAr: metrics.wide.ar,
      })
    ).toMatchObject({ mode: 'wide-only', hoverTarget: 'wide' });

    expect(
      hitTestBannerFrame({
        u: 0.02,
        v: 0.02,
        crop: baseCrop,
        imgAr: 5,
        narrowAr: metrics.narrow.ar,
        wideAr: metrics.wide.ar,
      })
    ).toMatchObject({ mode: 'both', hoverTarget: 'both' });

    expect(
      hitTestBannerFrame({
        u: 0.02,
        v: 0.02,
        pillRole: 'narrow',
        crop: baseCrop,
        imgAr: 5,
        narrowAr: metrics.narrow.ar,
        wideAr: metrics.wide.ar,
      })
    ).toMatchObject({ mode: 'narrow-only', hoverTarget: 'narrow' });

    expect(
      hitTestBannerFrame({
        u: 0.02,
        v: 0.02,
        pillRole: 'wide',
        crop: baseCrop,
        imgAr: 5,
        narrowAr: metrics.narrow.ar,
        wideAr: metrics.wide.ar,
      })
    ).toMatchObject({ mode: 'wide-only', hoverTarget: 'wide' });
  });

  it('applies all 6 banner frame drag modes, preview pans, and icon crop drags cleanly', () => {
    const metrics = getTeamBannerMetrics();
    const { ar: nAr } = metrics.narrow;
    const { ar: wAr } = metrics.wide;

    // 1. wide-inner on 16:9 (zoomed to allow horizontal outer shift too)
    const cropA = { x: 50, y: 50, wideX: 50, wideY: 50, zoom: 1.5 };
    const origNA = computeBannerVisibleRect(16 / 9, nAr, 50, 50, 1.5);
    const origWA = computeBannerVisibleRect(16 / 9, wAr, 50, 50, 1.5);
    const movedWideInner = applyBannerFrameDrag({
      mode: 'wide-inner',
      dxNorm: 0.1,
      dyNorm: -0.9, // Should clamp vertically inside origNA
      origNarrow: origNA,
      origWide: origWA,
      currentCrop: cropA,
      imgAr: 16 / 9,
      narrowAr: nAr,
      wideAr: wAr,
    });
    expect(movedWideInner.wideX).toBe(movedWideInner.x);
    expect(movedWideInner.wideY).toBeLessThan(50);
    const resNA = computeBannerVisibleRect(16 / 9, nAr, movedWideInner.x, movedWideInner.y, 1.5);
    const resWA = computeBannerVisibleRect(16 / 9, wAr, movedWideInner.wideX, movedWideInner.wideY, 1.5);
    expect(resWA.y).toBeGreaterThanOrEqual(resNA.y - 0.002);

    // 2. narrow-inner on 8:1
    const cropB = { x: 50, y: 50, wideX: 50, wideY: 50, zoom: 1.5 };
    const origNB = computeBannerVisibleRect(8, nAr, 50, 50, 1.5);
    const origWB = computeBannerVisibleRect(8, wAr, 50, 50, 1.5);
    const movedNarrowInner = applyBannerFrameDrag({
      mode: 'narrow-inner',
      dxNorm: 0.9, // Should clamp horizontally inside origWB
      dyNorm: -0.05,
      origNarrow: origNB,
      origWide: origWB,
      currentCrop: cropB,
      imgAr: 8,
      narrowAr: nAr,
      wideAr: wAr,
    });
    expect(movedNarrowInner.y).toBe(movedNarrowInner.wideY);
    expect(movedNarrowInner.x).toBeGreaterThan(50);

    // 3. cross (5:1): both, narrow-only, wide-only, cross-both
    const cropC = { x: 50, y: 50, wideX: 50, wideY: 50, zoom: 1 };
    const origNC = computeBannerVisibleRect(5, nAr, 50, 50, 1);
    const origWC = computeBannerVisibleRect(5, wAr, 50, 50, 1);

    const movedBothAt1x = applyBannerFrameDrag({
      mode: 'both',
      dxNorm: -0.5,
      dyNorm: 0.5,
      origNarrow: origNC,
      origWide: origWC,
      currentCrop: cropC,
      imgAr: 5,
      narrowAr: nAr,
      wideAr: wAr,
    });
    expect(movedBothAt1x).toEqual(cropC);

    const cropCZoomed = { x: 50, y: 50, wideX: 50, wideY: 50, zoom: 1.5 };
    const origNCZ = computeBannerVisibleRect(5, nAr, 50, 50, 1.5);
    const origWCZ = computeBannerVisibleRect(5, wAr, 50, 50, 1.5);
    const movedBoth = applyBannerFrameDrag({
      mode: 'both',
      dxNorm: -0.5,
      dyNorm: 0.5,
      origNarrow: origNCZ,
      origWide: origWCZ,
      currentCrop: cropCZoomed,
      imgAr: 5,
      narrowAr: nAr,
      wideAr: wAr,
    });
    expect(movedBoth.wideX).toBe(0);
    expect(movedBoth.y).toBe(100);

    // At zoom=1 in cross (5:1): narrow has horizontal slack (h=1), wide has vertical slack (w=1)
    const movedNarrowOnly = applyBannerFrameDrag({
      mode: 'narrow-only',
      dxNorm: -0.2,
      dyNorm: 0,
      origNarrow: origNC,
      origWide: origWC,
      currentCrop: cropC,
      imgAr: 5,
      narrowAr: nAr,
      wideAr: wAr,
    });
    expect(movedNarrowOnly.x).toBeLessThan(50);
    expect(movedNarrowOnly.wideX).toBe(50);

    const movedWideOnly = applyBannerFrameDrag({
      mode: 'wide-only',
      dxNorm: 0,
      dyNorm: 0.2,
      origNarrow: origNC,
      origWide: origWC,
      currentCrop: cropC,
      imgAr: 5,
      narrowAr: nAr,
      wideAr: wAr,
    });
    expect(movedWideOnly.wideY).toBeGreaterThan(50);
    expect(movedWideOnly.y).toBe(50);

    const movedCrossBoth = applyBannerFrameDrag({
      mode: 'cross-both',
      dxNorm: 0.1,
      dyNorm: -0.1,
      origNarrow: origNC,
      origWide: origWC,
      currentCrop: cropC,
      imgAr: 5,
      narrowAr: nAr,
      wideAr: wAr,
    });
    expect(movedCrossBoth.x).toBeGreaterThan(50);
    expect(movedCrossBoth.wideY).toBeLessThan(50);

    // 4. preview pans
    expect(
      applyBannerPreviewPan({
        mode: 'narrow',
        deltaX: 10,
        deltaY: -10,
        originCrop: cropC,
        imgAr: 5,
        narrowAr: nAr,
        wideAr: wAr,
      })
    ).toEqual({ x: 40, y: 60, wideX: 50, wideY: 50, zoom: 1 });

    expect(
      applyBannerPreviewPan({
        mode: 'wide',
        deltaX: -15,
        deltaY: 5,
        originCrop: cropC,
        imgAr: 5,
        narrowAr: nAr,
        wideAr: wAr,
      })
    ).toEqual({ x: 50, y: 50, wideX: 65, wideY: 45, zoom: 1 });

    expect(
      applyBannerPreviewPan({
        mode: 'medium',
        deltaX: 20,
        deltaY: 60,
        originCrop: cropC,
        imgAr: 5,
        narrowAr: nAr,
        wideAr: wAr,
      })
    ).toEqual({ x: 30, y: 0, wideX: 30, wideY: 0, zoom: 1 });

    // 5. icon crop drag
    expect(
      applyIconCropDrag({
        originCrop: { x: 50, y: 50, zoom: 2 },
        deltaX: 10,
        deltaY: -200,
      })
    ).toEqual({ x: 40, y: 100, zoom: 2 });
  });
});
