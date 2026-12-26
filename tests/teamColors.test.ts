import { describe, it, expect } from 'vitest';
import {
  DEFAULT_TEAM_IMAGE_CROP,
  TEAM_COLOR_PALETTE,
  UNASSIGNED_TEAM_COLOR,
  buildTeamAccentGradient,
  colorPairKey,
  getLegacyAssignedColorPair,
  getStartingUnassignedTrim,
  getTakenColorPairs,
  getTeamImageResolutionHint,
  normalizeTeamImageCrop,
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

    expect(getTeamImageResolutionHint('banner', 400, 100)).toContain('1600×200');
    expect(getTeamImageResolutionHint('banner', 1200, 200)).toBeNull();
    expect(getTeamImageResolutionHint('icon', 32, 32)).toContain('256×256');
    expect(getTeamImageResolutionHint('icon', 128, 128)).toBeNull();
  });
});
