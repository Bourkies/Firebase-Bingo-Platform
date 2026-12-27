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

export interface TeamBannerResponsiveConfig {
  narrowWidthPx: number;
  mediumWidthPx: number;
  wideWidthPx: number;
  narrowHeightPx: number;
  wideHeightPx: number;
}

/**
 * Single source of truth for responsive team banner heights/aspect ratios.
 * Keep CSS custom properties in `src/index.css` (`--team-banner-*`) in sync when tuning.
 */
export const TEAM_BANNER_CONFIG: Readonly<TeamBannerResponsiveConfig> = {
  narrowWidthPx: 335,
  mediumWidthPx: 670,
  wideWidthPx: 1560,
  narrowHeightPx: 92,
  wideHeightPx: 230,
};

export interface TeamBannerViewportMetric {
  w: number;
  h: number;
  ar: number;
}

export interface TeamBannerMetrics {
  slope: number;
  intercept: number;
  tMedium: number;
  narrow: TeamBannerViewportMetric;
  medium: TeamBannerViewportMetric;
  wide: TeamBannerViewportMetric;
  cssClampCqi: string;
  cssClampVw: string;
}

export function getTeamBannerMetrics(
  cfg: Readonly<TeamBannerResponsiveConfig> = TEAM_BANNER_CONFIG
): TeamBannerMetrics {
  const slope = (cfg.wideHeightPx - cfg.narrowHeightPx) / Math.max(1, cfg.wideWidthPx - cfg.narrowWidthPx);
  const intercept = cfg.narrowHeightPx - slope * cfg.narrowWidthPx;
  const heightAt = (w: number): number => clampNumber(intercept + slope * w, cfg.narrowHeightPx, cfg.wideHeightPx, cfg.narrowHeightPx);
  const tMedium = clampNumber(
    (cfg.mediumWidthPx - cfg.narrowWidthPx) / Math.max(1, cfg.wideWidthPx - cfg.narrowWidthPx),
    0,
    1,
    0.5
  );

  const narrowH = heightAt(cfg.narrowWidthPx);
  const mediumH = heightAt(cfg.mediumWidthPx);
  const wideH = heightAt(cfg.wideWidthPx);
  const slopeCoeff = (slope * 100).toFixed(2);
  const interceptPx = intercept.toFixed(1);

  return {
    slope,
    intercept,
    tMedium,
    narrow: { w: cfg.narrowWidthPx, h: narrowH, ar: cfg.narrowWidthPx / narrowH },
    medium: { w: cfg.mediumWidthPx, h: mediumH, ar: cfg.mediumWidthPx / mediumH },
    wide: { w: cfg.wideWidthPx, h: wideH, ar: cfg.wideWidthPx / wideH },
    cssClampCqi: `clamp(${cfg.narrowHeightPx}px, calc(${interceptPx}px + ${slopeCoeff}cqi), ${cfg.wideHeightPx}px)`,
    cssClampVw: `clamp(${cfg.narrowHeightPx}px, calc(${interceptPx}px + ${slopeCoeff}vw), ${cfg.wideHeightPx}px)`,
  };
}

export type BannerGeomCase = 'wide_in_narrow' | 'narrow_in_wide' | 'cross';

export interface BannerVisibleRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export function getBannerGeomCase(imgAr: number, narrowAr: number, wideAr: number): BannerGeomCase {
  if (imgAr <= narrowAr + 0.001) return 'wide_in_narrow';
  if (imgAr >= wideAr - 0.001) return 'narrow_in_wide';
  return 'cross';
}

export function computeBannerVisibleRect(
  imgAr: number,
  boxAr: number,
  px: number,
  py: number,
  zoom: number
): BannerVisibleRect {
  const safeImgAr = Math.max(0.01, imgAr);
  const safeBoxAr = Math.max(0.01, boxAr);
  const z = Math.max(1, zoom);
  const w1 = safeImgAr > safeBoxAr ? safeBoxAr / safeImgAr : 1;
  const h1 = safeImgAr > safeBoxAr ? 1 : safeImgAr / safeBoxAr;
  const w = w1 / z;
  const h = h1 / z;
  const fx = clampNumber(px, 0, 100, 50) / 100;
  const fy = clampNumber(py, 0, 100, 50) / 100;
  return {
    x: fx * (1 - w),
    y: fy * (1 - h),
    w,
    h,
  };
}

export function bannerRectTopToPct(pos: number, size: number): number {
  const slack = 1 - size;
  if (slack <= 1e-6) return 50;
  return roundTo(clampNumber((pos / slack) * 100, 0, 100, 50), 1);
}

export interface FullBannerCropValue {
  x: number;
  y: number;
  wideX: number;
  wideY: number;
  zoom: number;
}

/**
 * Keeps the inner viewport neatly inside the outer viewport whenever one strictly contains the other.
 */
export function clampBannerInnerCrop(
  crop: FullBannerCropValue,
  imgAr: number,
  narrowAr: number,
  wideAr: number
): FullBannerCropValue {
  const geomCase = getBannerGeomCase(imgAr, narrowAr, wideAr);
  const next: FullBannerCropValue = {
    x: roundTo(clampNumber(crop.x, 0, 100, 50), 1),
    y: roundTo(clampNumber(crop.y, 0, 100, 50), 1),
    wideX: roundTo(clampNumber(crop.wideX, 0, 100, 50), 1),
    wideY: roundTo(clampNumber(crop.wideY, 0, 100, 50), 1),
    zoom: roundTo(clampNumber(crop.zoom, 1, 3, 1), 2),
  };

  const nRect = computeBannerVisibleRect(imgAr, narrowAr, next.x, next.y, next.zoom);
  const wRect = computeBannerVisibleRect(imgAr, wideAr, next.wideX, next.wideY, next.zoom);

  if (geomCase === 'wide_in_narrow') {
    next.wideX = next.x;
    const maxWideTop = Math.max(nRect.y, nRect.y + (nRect.h - wRect.h));
    const clampedWideTop = clampNumber(wRect.y, nRect.y, maxWideTop, nRect.y);
    next.wideY = bannerRectTopToPct(clampedWideTop, wRect.h);
  } else if (geomCase === 'narrow_in_wide') {
    next.y = next.wideY;
    const maxNarrowLeft = Math.max(wRect.x, wRect.x + (wRect.w - nRect.w));
    const clampedNarrowLeft = clampNumber(nRect.x, wRect.x, maxNarrowLeft, wRect.x);
    next.x = bannerRectTopToPct(clampedNarrowLeft, nRect.w);
  }

  return next;
}

export interface TeamImageCropValue {
  x: number;
  y: number;
  zoom: number;
  wideX?: number;
  wideY?: number;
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
 * Omits `wideX`/`wideY` when unset or equal to `x`/`y` so Firestore docs stay minimal.
 * Returns `undefined` when at the default centered 1x framing.
 */
export function normalizeTeamImageCrop(
  crop?: Partial<TeamImageCropValue> | null
): TeamImageCropValue | undefined {
  if (!crop) return undefined;
  const x = roundTo(clampNumber(crop.x, 0, 100, DEFAULT_TEAM_IMAGE_CROP.x), 1);
  const y = roundTo(clampNumber(crop.y, 0, 100, DEFAULT_TEAM_IMAGE_CROP.y), 1);
  const zoom = roundTo(clampNumber(crop.zoom, 1, 3, DEFAULT_TEAM_IMAGE_CROP.zoom), 2);
  const rawWideX =
    typeof crop.wideX === 'number' && Number.isFinite(crop.wideX)
      ? roundTo(clampNumber(crop.wideX, 0, 100, x), 1)
      : undefined;
  const rawWideY =
    typeof crop.wideY === 'number' && Number.isFinite(crop.wideY)
      ? roundTo(clampNumber(crop.wideY, 0, 100, y), 1)
      : undefined;

  const wideX = rawWideX !== undefined && rawWideX !== x ? rawWideX : undefined;
  const wideY = rawWideY !== undefined && rawWideY !== y ? rawWideY : undefined;

  if (
    x === DEFAULT_TEAM_IMAGE_CROP.x &&
    y === DEFAULT_TEAM_IMAGE_CROP.y &&
    zoom === DEFAULT_TEAM_IMAGE_CROP.zoom &&
    wideX === undefined &&
    wideY === undefined
  ) {
    return undefined;
  }

  const result: TeamImageCropValue = { x, y, zoom };
  if (wideX !== undefined) result.wideX = wideX;
  if (wideY !== undefined) result.wideY = wideY;
  return result;
}

/**
 * Resolves a stored crop object (or null/undefined) to concrete clamped values.
 */
export function resolveTeamImageCrop(
  crop?: Partial<TeamImageCropValue> | null
): TeamImageCropValue {
  return normalizeTeamImageCrop(crop) ?? { ...DEFAULT_TEAM_IMAGE_CROP };
}

/**
 * True when the banner stores an independent wide-viewport focal point distinct from narrow `(x, y)`.
 */
export function hasIndependentWideCrop(crop?: Partial<TeamImageCropValue> | null): boolean {
  if (!crop) return false;
  const normalized = normalizeTeamImageCrop(crop);
  if (!normalized) return false;
  return normalized.wideX !== undefined || normalized.wideY !== undefined;
}

/**
 * Linearly interpolates `(x, y)` toward `(wideX, wideY)` across the configured banner width range.
 */
export function resolveResponsiveBannerCrop(
  crop: Partial<TeamImageCropValue> | null | undefined,
  containerWidthPx: number,
  cfg: Readonly<TeamBannerResponsiveConfig> = TEAM_BANNER_CONFIG
): { x: number; y: number; zoom: number } {
  const resolved = resolveTeamImageCrop(crop);
  const wideX = resolved.wideX ?? resolved.x;
  const wideY = resolved.wideY ?? resolved.y;
  const t = clampNumber(
    (containerWidthPx - cfg.narrowWidthPx) / Math.max(1, cfg.wideWidthPx - cfg.narrowWidthPx),
    0,
    1,
    0.5
  );
  return {
    x: roundTo(resolved.x + (wideX - resolved.x) * t, 1),
    y: roundTo(resolved.y + (wideY - resolved.y) * t, 1),
    zoom: resolved.zoom,
  };
}

/**
 * Converts a team image crop into CSS object-fit/object-position/transform properties.
 * When `containerWidthPx` is provided, interpolates between narrow `(x, y)` and wide `(wideX, wideY)`.
 */
export function resolveTeamImageStyle(
  crop?: Partial<TeamImageCropValue> | null,
  containerWidthPx?: number
): {
  objectFit: 'cover';
  objectPosition: string;
  transformOrigin: string;
  transform?: string;
} {
  const resolved =
    typeof containerWidthPx === 'number' && Number.isFinite(containerWidthPx) && containerWidthPx > 0
      ? resolveResponsiveBannerCrop(crop, containerWidthPx)
      : resolveTeamImageCrop(crop);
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
    return 'Low resolution for a wide banner — recommended ~1500×300px (5:1) for crisp display.';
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
