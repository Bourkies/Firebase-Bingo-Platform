/**
 * Pure 10×10 Team Colorway palette & uniqueness validation engine.
 *
 * - Unassigned teams start with `primaryColor: null` (rendered in non-selectable neutral slate gray)
 *   and receive a cycling `secondaryColor` trim from the 10-color palette for initial visual distinction
 *   without reserving a selectable colorway slot.
 * - Assigned teams pick an ordered pair `(primaryColor, secondaryColor)` from the 10 curated colors
 *   (10 × 10 = 100 unique combinations; `primary === secondary` creates a solid single-color team).
 */

export const UNASSIGNED_TEAM_COLOR = '#94a3b8';

export interface PaletteColorOption {
  id: string;
  label: string;
  hex: string;
}

export const TEAM_COLOR_PALETTE: readonly PaletteColorOption[] = [
  { id: 'crimson', label: 'Crimson', hex: '#ef4444' },
  { id: 'orange', label: 'Tangerine', hex: '#f97316' },
  { id: 'gold', label: 'Gold', hex: '#eab308' },
  { id: 'lime', label: 'Lime', hex: '#84cc16' },
  { id: 'emerald', label: 'Emerald', hex: '#10b981' },
  { id: 'cyan', label: 'Cyan', hex: '#06b6d4' },
  { id: 'blue', label: 'Royal Blue', hex: '#3b82f6' },
  { id: 'violet', label: 'Violet', hex: '#8b5cf6' },
  { id: 'magenta', label: 'Magenta', hex: '#ec4899' },
  { id: 'bronze', label: 'Bronze', hex: '#b45309' },
] as const;

const PALETTE_BY_LOWER_HEX = new Map<string, PaletteColorOption>(
  TEAM_COLOR_PALETTE.map((c) => [c.hex.toLowerCase(), c])
);

export function normalizePaletteHex(hex?: string | null): string | null {
  if (typeof hex !== 'string') return null;
  const option = PALETTE_BY_LOWER_HEX.get(hex.trim().toLowerCase());
  return option ? option.hex : null;
}

export function isPaletteHex(hex?: string | null): boolean {
  return normalizePaletteHex(hex) !== null;
}

export function getPaletteLabel(hex?: string | null): string {
  if (!hex) return 'Unassigned Gray';
  const normalized = hex.trim().toLowerCase();
  if (normalized === UNASSIGNED_TEAM_COLOR.toLowerCase()) return 'Unassigned Gray';
  return PALETTE_BY_LOWER_HEX.get(normalized)?.label ?? hex;
}

/**
 * Assigns a cycling trim color from the 10-color palette to newly created unassigned teams.
 * Team 11 wraps cleanly back to index 0. Does not claim any selectable colorway slot.
 */
export function getStartingUnassignedTrim(existingTeamCount: number): string {
  const safeIdx = Math.max(0, Math.floor(existingTeamCount));
  return TEAM_COLOR_PALETTE[safeIdx % TEAM_COLOR_PALETTE.length].hex;
}

/**
 * Deterministically assigns distinct ordered palette pairs for legacy event imports.
 * Indices 0..9 receive solid pairs (i, i); indices 10..99 receive distinct two-tone pairs (i !== j).
 * Wraps modulo 100.
 */
export function getLegacyAssignedColorPair(teamIndex: number): {
  primaryColor: string;
  secondaryColor: string;
} {
  const n = TEAM_COLOR_PALETTE.length;
  const total = n * n;
  const idx = ((Math.floor(teamIndex) % total) + total) % total;

  if (idx < n) {
    const hex = TEAM_COLOR_PALETTE[idx].hex;
    return { primaryColor: hex, secondaryColor: hex };
  }

  const offset = idx - n;
  const primaryIdx = Math.floor(offset / (n - 1));
  const rawSecondaryIdx = offset % (n - 1);
  const secondaryIdx = rawSecondaryIdx >= primaryIdx ? rawSecondaryIdx + 1 : rawSecondaryIdx;

  return {
    primaryColor: TEAM_COLOR_PALETTE[primaryIdx].hex,
    secondaryColor: TEAM_COLOR_PALETTE[secondaryIdx].hex,
  };
}

export interface ResolvedTeamColors {
  primary: string;
  secondary: string;
  isAssigned: boolean;
  isSolid: boolean;
}

export function resolveTeamColors(
  team?: {
    primaryColor?: string | null;
    secondaryColor?: string | null;
    color?: string | null;
  } | null
): ResolvedTeamColors {
  const normalizedPrimary = normalizePaletteHex(team?.primaryColor);
  const normalizedSecondary = normalizePaletteHex(team?.secondaryColor);

  if (normalizedPrimary) {
    const secondary = normalizedSecondary ?? normalizedPrimary;
    return {
      primary: normalizedPrimary,
      secondary,
      isAssigned: true,
      isSolid: normalizedPrimary === secondary,
    };
  }

  const secondary = normalizedSecondary ?? UNASSIGNED_TEAM_COLOR;
  return {
    primary: UNASSIGNED_TEAM_COLOR,
    secondary,
    isAssigned: false,
    isSolid: UNASSIGNED_TEAM_COLOR === secondary,
  };
}

export interface TeamImageCropValue {
  x: number;
  y: number;
  zoom: number;
}

export const DEFAULT_TEAM_IMAGE_CROP: Readonly<TeamImageCropValue> = {
  x: 50,
  y: 50,
  zoom: 1,
};

function clampNumber(val: unknown, min: number, max: number, fallback: number): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return Math.max(min, Math.min(max, val));
}

function roundTo(val: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round(val * factor) / factor;
}

/**
 * Clamps and rounds a team image crop object.
 * Returns `undefined` when at the default centered 1x framing so Firestore docs stay minimal.
 */
export function normalizeTeamImageCrop(
  crop?: Partial<TeamImageCropValue> | null
): TeamImageCropValue | undefined {
  if (!crop) return undefined;
  const x = roundTo(clampNumber(crop.x, 0, 100, DEFAULT_TEAM_IMAGE_CROP.x), 1);
  const y = roundTo(clampNumber(crop.y, 0, 100, DEFAULT_TEAM_IMAGE_CROP.y), 1);
  const zoom = roundTo(clampNumber(crop.zoom, 1, 3, DEFAULT_TEAM_IMAGE_CROP.zoom), 2);
  if (
    x === DEFAULT_TEAM_IMAGE_CROP.x &&
    y === DEFAULT_TEAM_IMAGE_CROP.y &&
    zoom === DEFAULT_TEAM_IMAGE_CROP.zoom
  ) {
    return undefined;
  }
  return { x, y, zoom };
}

/**
 * Resolves a stored crop object (or null/undefined) to concrete clamped `{ x, y, zoom }` values.
 */
export function resolveTeamImageCrop(
  crop?: Partial<TeamImageCropValue> | null
): TeamImageCropValue {
  return normalizeTeamImageCrop(crop) ?? { ...DEFAULT_TEAM_IMAGE_CROP };
}

/**
 * Converts a team image crop into CSS object-fit/object-position/transform properties.
 */
export function resolveTeamImageStyle(crop?: Partial<TeamImageCropValue> | null): {
  objectFit: 'cover';
  objectPosition: string;
  transformOrigin: string;
  transform?: string;
} {
  const resolved = resolveTeamImageCrop(crop);
  const pos = `${resolved.x}% ${resolved.y}%`;
  return {
    objectFit: 'cover',
    objectPosition: pos,
    transformOrigin: pos,
    ...(resolved.zoom > 1 ? { transform: `scale(${resolved.zoom})` } : {}),
  };
}

/**
 * Builds a CSS solid color or split dual-tone gradient from resolved team colors.
 */
export function buildTeamAccentGradient(
  colors: Pick<ResolvedTeamColors, 'primary' | 'secondary' | 'isSolid'>,
  angle: string = '135deg'
): string {
  if (colors.isSolid) return colors.primary;
  return `linear-gradient(${angle}, ${colors.primary} 0%, ${colors.primary} 50%, ${colors.secondary} 50%, ${colors.secondary} 100%)`;
}

/**
 * Returns a gentle non-blocking resolution hint when a team icon or banner is very low-res.
 */
export function getTeamImageResolutionHint(
  kind: 'icon' | 'banner',
  width: number,
  height: number
): string | null {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return null;
  }
  if (kind === 'banner' && width < 600) {
    return 'Low resolution for a wide banner — recommended ~1600×200px (8:1) for crisp display.';
  }
  if (kind === 'icon' && width < 64) {
    return 'Low resolution icon — recommended square 256×256px (1:1).';
  }
  return null;
}

export function colorPairKey(primary: string, secondary: string): string {
  return `${primary.trim().toLowerCase()}|${secondary.trim().toLowerCase()}`;
}

export interface TeamColorEntry {
  id: string;
  name?: string;
  primaryColor?: string | null;
  secondaryColor?: string | null;
}

/**
 * Returns the set of claimed ordered `(primary|secondary)` keys across an event's teams.
 * Unassigned teams (`primaryColor == null` or not in palette) do not reserve any slot.
 */
export function getTakenColorPairs(
  teams: TeamColorEntry[],
  excludeTeamId?: string
): Set<string> {
  const taken = new Set<string>();
  for (const team of teams) {
    if (excludeTeamId && team.id === excludeTeamId) continue;
    const primary = normalizePaletteHex(team.primaryColor);
    if (!primary) continue;
    const secondary = normalizePaletteHex(team.secondaryColor) ?? primary;
    taken.add(colorPairKey(primary, secondary));
  }
  return taken;
}

export class TeamColorConflictError extends Error {
  readonly primaryColor: string;
  readonly secondaryColor: string;
  readonly conflictingTeamName: string;

  constructor(primaryColor: string, secondaryColor: string, conflictingTeamName: string) {
    const primaryLabel = getPaletteLabel(primaryColor);
    const secondaryLabel = getPaletteLabel(secondaryColor);
    const pairDesc =
      primaryColor.toLowerCase() === secondaryColor.toLowerCase()
        ? `${primaryLabel} (Solid)`
        : `${primaryLabel} / ${secondaryLabel}`;
    super(`The colorway ${pairDesc} is already claimed by "${conflictingTeamName}".`);
    this.name = 'TeamColorConflictError';
    this.primaryColor = primaryColor;
    this.secondaryColor = secondaryColor;
    this.conflictingTeamName = conflictingTeamName;
  }
}

export function validateTeamColorPair(params: {
  primaryColor: string | null;
  secondaryColor: string | null;
  existingTeams: TeamColorEntry[];
  excludeTeamId?: string;
}): { primaryColor: string | null; secondaryColor: string | null; color: string } {
  const { primaryColor, secondaryColor, existingTeams, excludeTeamId } = params;

  if (primaryColor === null) {
    const normalizedTrim = secondaryColor !== null ? normalizePaletteHex(secondaryColor) : null;
    if (secondaryColor !== null && !normalizedTrim) {
      throw new Error('Secondary trim color must be chosen from the 10-color team palette.');
    }
    return {
      primaryColor: null,
      secondaryColor: normalizedTrim,
      color: UNASSIGNED_TEAM_COLOR,
    };
  }

  const normalizedPrimary = normalizePaletteHex(primaryColor);
  if (!normalizedPrimary) {
    throw new Error('Primary color must be chosen from the 10-color team palette.');
  }

  const normalizedSecondary =
    secondaryColor === null ? normalizedPrimary : normalizePaletteHex(secondaryColor);
  if (!normalizedSecondary) {
    throw new Error('Secondary color must be chosen from the 10-color team palette.');
  }

  const targetKey = colorPairKey(normalizedPrimary, normalizedSecondary);
  for (const other of existingTeams) {
    if (excludeTeamId && other.id === excludeTeamId) continue;
    const otherPrimary = normalizePaletteHex(other.primaryColor);
    if (!otherPrimary) continue;
    const otherSecondary = normalizePaletteHex(other.secondaryColor) ?? otherPrimary;
    if (colorPairKey(otherPrimary, otherSecondary) === targetKey) {
      throw new TeamColorConflictError(
        normalizedPrimary,
        normalizedSecondary,
        other.name || other.id
      );
    }
  }

  return {
    primaryColor: normalizedPrimary,
    secondaryColor: normalizedSecondary,
    color: normalizedPrimary,
  };
}
