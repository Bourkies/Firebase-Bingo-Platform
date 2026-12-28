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

export type BannerDragMode =
  | 'both'
  | 'wide-inner'
  | 'narrow-inner'
  | 'narrow-only'
  | 'wide-only'
  | 'cross-both';

export type BannerHoverTarget = 'narrow' | 'wide' | 'both';

export interface BannerHitTestResult {
  mode: BannerDragMode;
  geomCase: BannerGeomCase;
  narrowRect: BannerVisibleRect;
  wideRect: BannerVisibleRect;
  cursor: string;
  hoverTarget: BannerHoverTarget;
}

function insideRect(u: number, v: number, r: BannerVisibleRect): boolean {
  return u >= r.x && u <= r.x + r.w && v >= r.y && v <= r.y + r.h;
}

function hoverTargetForMode(mode: BannerDragMode): BannerHoverTarget {
  if (mode === 'wide-inner' || mode === 'wide-only') return 'wide';
  if (mode === 'narrow-inner' || mode === 'narrow-only') return 'narrow';
  return 'both';
}

export function toFullBannerCrop(
  crop?: Partial<TeamImageCropValue> | null
): FullBannerCropValue {
  const resolved = resolveTeamImageCrop(crop);
  return {
    x: resolved.x,
    y: resolved.y,
    wideX: resolved.wideX ?? resolved.x,
    wideY: resolved.wideY ?? resolved.y,
    zoom: resolved.zoom,
  };
}

export function toTeamImageCrop(full: FullBannerCropValue): TeamImageCropValue {
  const next: TeamImageCropValue = {
    x: roundTo(clampNumber(full.x, 0, 100, DEFAULT_TEAM_IMAGE_CROP.x), 1),
    y: roundTo(clampNumber(full.y, 0, 100, DEFAULT_TEAM_IMAGE_CROP.y), 1),
    zoom: roundTo(clampNumber(full.zoom, 1, 3, DEFAULT_TEAM_IMAGE_CROP.zoom), 2),
  };
  const wx = roundTo(clampNumber(full.wideX, 0, 100, next.x), 1);
  const wy = roundTo(clampNumber(full.wideY, 0, 100, next.y), 1);
  if (wx !== next.x) next.wideX = wx;
  if (wy !== next.y) next.wideY = wy;
  return next;
}

export function hitTestBannerFrame(params: {
  u: number;
  v: number;
  pillRole?: 'narrow' | 'wide' | null;
  crop: FullBannerCropValue;
  imgAr: number;
  narrowAr: number;
  wideAr: number;
}): BannerHitTestResult {
  const { u, v, pillRole = null, crop, imgAr, narrowAr, wideAr } = params;
  const geomCase = getBannerGeomCase(imgAr, narrowAr, wideAr);
  const narrowRect = computeBannerVisibleRect(imgAr, narrowAr, crop.x, crop.y, crop.zoom);
  const wideRect = computeBannerVisibleRect(imgAr, wideAr, crop.wideX, crop.wideY, crop.zoom);

  const makeResult = (mode: BannerDragMode, cursor: string): BannerHitTestResult => ({
    mode,
    geomCase,
    narrowRect,
    wideRect,
    cursor,
    hoverTarget: hoverTargetForMode(mode),
  });

  if (pillRole === 'wide') {
    if (geomCase === 'wide_in_narrow') {
      return makeResult('wide-inner', crop.zoom > 1.01 ? 'move' : 'ns-resize');
    }
    if (geomCase === 'narrow_in_wide') {
      return makeResult('both', 'grab');
    }
    return makeResult('wide-only', 'grab');
  }
  if (pillRole === 'narrow') {
    if (geomCase === 'narrow_in_wide') {
      return makeResult('narrow-inner', crop.zoom > 1.01 ? 'move' : 'ew-resize');
    }
    if (geomCase === 'wide_in_narrow') {
      return makeResult('both', 'grab');
    }
    return makeResult('narrow-only', 'grab');
  }

  const inNarrow = insideRect(u, v, narrowRect);
  const inWide = insideRect(u, v, wideRect);

  if (geomCase === 'wide_in_narrow') {
    if (inWide) {
      return makeResult('wide-inner', crop.zoom > 1.01 ? 'move' : 'ns-resize');
    }
    return makeResult('both', 'grab');
  }
  if (geomCase === 'narrow_in_wide') {
    if (inNarrow) {
      return makeResult('narrow-inner', crop.zoom > 1.01 ? 'move' : 'ew-resize');
    }
    return makeResult('both', 'grab');
  }
  if (inNarrow && inWide) return makeResult('cross-both', 'move');
  if (inNarrow) return makeResult('narrow-only', 'grab');
  if (inWide) return makeResult('wide-only', 'grab');
  return makeResult('both', 'grab');
}

export function applyBannerFrameDrag(params: {
  mode: BannerDragMode;
  dxNorm: number;
  dyNorm: number;
  origNarrow: BannerVisibleRect;
  origWide: BannerVisibleRect;
  currentCrop: FullBannerCropValue;
  imgAr?: number | null;
  narrowAr: number;
  wideAr: number;
}): FullBannerCropValue {
  const {
    mode,
    dxNorm,
    dyNorm,
    origNarrow: n0,
    origWide: w0,
    currentCrop,
    imgAr,
    narrowAr,
    wideAr,
  } = params;

  let nextX = currentCrop.x;
  let nextY = currentCrop.y;
  let nextWideX = currentCrop.wideX;
  let nextWideY = currentCrop.wideY;

  if (mode === 'both') {
    const uLeft = Math.min(n0.x, w0.x);
    const uTop = Math.min(n0.y, w0.y);
    const uRight = Math.max(n0.x + n0.w, w0.x + w0.w);
    const uBottom = Math.max(n0.y + n0.h, w0.y + w0.h);
    const shiftX = clampNumber(dxNorm, -uLeft, 1 - uRight, 0);
    const shiftY = clampNumber(dyNorm, -uTop, 1 - uBottom, 0);

    nextX = bannerRectTopToPct(n0.x + shiftX, n0.w);
    nextY = bannerRectTopToPct(n0.y + shiftY, n0.h);
    nextWideX = bannerRectTopToPct(w0.x + shiftX, w0.w);
    nextWideY = bannerRectTopToPct(w0.y + shiftY, w0.h);
  } else if (mode === 'wide-inner') {
    const maxWideTop = Math.max(n0.y, n0.y + (n0.h - w0.h));
    const nextWideTop = clampNumber(w0.y + dyNorm, n0.y, maxWideTop, n0.y);
    nextWideY = bannerRectTopToPct(nextWideTop, w0.h);
    if (1 - n0.w > 1e-4) {
      const nextLeft = clampNumber(n0.x + dxNorm, 0, 1 - n0.w, 0);
      nextX = bannerRectTopToPct(nextLeft, n0.w);
      nextWideX = nextX;
    }
  } else if (mode === 'narrow-inner') {
    const maxNarrowLeft = Math.max(w0.x, w0.x + (w0.w - n0.w));
    const nextNarrowLeft = clampNumber(n0.x + dxNorm, w0.x, maxNarrowLeft, w0.x);
    nextX = bannerRectTopToPct(nextNarrowLeft, n0.w);
    if (1 - w0.h > 1e-4) {
      const nextTop = clampNumber(w0.y + dyNorm, 0, 1 - w0.h, 0);
      nextWideY = bannerRectTopToPct(nextTop, w0.h);
      nextY = nextWideY;
    }
  } else if (mode === 'narrow-only') {
    nextX = bannerRectTopToPct(n0.x + dxNorm, n0.w);
    nextY = bannerRectTopToPct(n0.y + dyNorm, n0.h);
  } else if (mode === 'wide-only') {
    nextWideX = bannerRectTopToPct(w0.x + dxNorm, w0.w);
    nextWideY = bannerRectTopToPct(w0.y + dyNorm, w0.h);
  } else {
    nextX = bannerRectTopToPct(n0.x + dxNorm, n0.w);
    nextY = bannerRectTopToPct(n0.y + dyNorm, n0.h);
    nextWideX = bannerRectTopToPct(w0.x + dxNorm, w0.w);
    nextWideY = bannerRectTopToPct(w0.y + dyNorm, w0.h);
  }

  const next: FullBannerCropValue = {
    x: nextX,
    y: nextY,
    wideX: nextWideX,
    wideY: nextWideY,
    zoom: currentCrop.zoom,
  };
  return typeof imgAr === 'number' && imgAr > 0
    ? clampBannerInnerCrop(next, imgAr, narrowAr, wideAr)
    : next;
}

export function applyBannerPreviewPan(params: {
  mode: 'narrow' | 'medium' | 'wide';
  deltaX: number;
  deltaY: number;
  originCrop: FullBannerCropValue;
  imgAr?: number | null;
  narrowAr: number;
  wideAr: number;
}): FullBannerCropValue {
  const { mode, deltaX, deltaY, originCrop, imgAr, narrowAr, wideAr } = params;
  const next: FullBannerCropValue =
    mode === 'narrow'
      ? {
        ...originCrop,
        x: roundTo(clampNumber(originCrop.x - deltaX, 0, 100, originCrop.x), 1),
        y: roundTo(clampNumber(originCrop.y - deltaY, 0, 100, originCrop.y), 1),
      }
      : mode === 'wide'
        ? {
          ...originCrop,
          wideX: roundTo(clampNumber(originCrop.wideX - deltaX, 0, 100, originCrop.wideX), 1),
          wideY: roundTo(clampNumber(originCrop.wideY - deltaY, 0, 100, originCrop.wideY), 1),
        }
        : {
          x: roundTo(clampNumber(originCrop.x - deltaX, 0, 100, originCrop.x), 1),
          y: roundTo(clampNumber(originCrop.y - deltaY, 0, 100, originCrop.y), 1),
          wideX: roundTo(clampNumber(originCrop.wideX - deltaX, 0, 100, originCrop.wideX), 1),
          wideY: roundTo(clampNumber(originCrop.wideY - deltaY, 0, 100, originCrop.wideY), 1),
          zoom: originCrop.zoom,
        };

  return typeof imgAr === 'number' && imgAr > 0
    ? clampBannerInnerCrop(next, imgAr, narrowAr, wideAr)
    : next;
}

export function applyIconCropDrag(params: {
  originCrop: Pick<TeamImageCropValue, 'x' | 'y' | 'zoom'>;
  deltaX: number;
  deltaY: number;
}): TeamImageCropValue {
  const { originCrop, deltaX, deltaY } = params;
  return {
    x: roundTo(clampNumber(originCrop.x - deltaX, 0, 100, originCrop.x), 1),
    y: roundTo(clampNumber(originCrop.y - deltaY, 0, 100, originCrop.y), 1),
    zoom: originCrop.zoom,
  };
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
 * Single source of truth for team-colored gradient borders, icon frames, and vertical accent bars.
 * Change these values here to update every team-accented surface across the app simultaneously.
 */
export interface TeamAccentStyleConfig {
  frameAngleDeg: number;
  colorOrder: 'primary_first' | 'secondary_first';
  cardFixedPct: number;
  iconFixedPct: number;
  barFixedPct: number;
  frameBorderWidth: string;
}

export const TEAM_ACCENT_STYLE: Readonly<TeamAccentStyleConfig> = {
  frameAngleDeg: 135,
  colorOrder: 'primary_first',
  cardFixedPct: 15,
  iconFixedPct: 15,
  barFixedPct: 10,
  frameBorderWidth: '1px',
} as const;

type TeamColorStopInput = Pick<ResolvedTeamColors, 'primary' | 'secondary'> & {
  isSolid?: boolean;
};

function orderTeamGradientColors(
  colors: TeamColorStopInput,
  colorOrder: TeamAccentStyleConfig['colorOrder']
): { c1: string; c2: string } {
  return colorOrder === 'primary_first'
    ? { c1: colors.primary, c2: colors.secondary }
    : { c1: colors.secondary, c2: colors.primary };
}

/**
 * Builds a CSS `linear-gradient(...)` `<bg-image>` from resolved team colors (always valid
 * in multi-layer `background:` shorthands, even for solid single-color teams).
 */
export function buildTeamGradient(
  colors: TeamColorStopInput,
  options?: {
    angleDeg?: number;
    fixedPct?: number;
    colorOrder?: TeamAccentStyleConfig['colorOrder'];
  }
): string {
  const angleDeg = options?.angleDeg ?? TEAM_ACCENT_STYLE.frameAngleDeg;
  const colorOrder = options?.colorOrder ?? TEAM_ACCENT_STYLE.colorOrder;
  const fixedPct = Math.max(0, Math.min(50, options?.fixedPct ?? TEAM_ACCENT_STYLE.cardFixedPct));
  const { c1, c2 } = orderTeamGradientColors(colors, colorOrder);
  const isSolid = colors.isSolid ?? c1.toLowerCase() === c2.toLowerCase();

  if (isSolid) {
    return `linear-gradient(${angleDeg}deg, ${c1} 0%, ${c1} 100%)`;
  }
  if (fixedPct <= 0) {
    return `linear-gradient(${angleDeg}deg, ${c1} 0%, ${c2} 100%)`;
  }
  if (fixedPct >= 50) {
    return `linear-gradient(${angleDeg}deg, ${c1} 0%, ${c1} 50%, ${c2} 50%, ${c2} 100%)`;
  }
  return `linear-gradient(${angleDeg}deg, ${c1} 0%, ${c1} ${fixedPct}%, ${c2} ${100 - fixedPct}%, ${c2} 100%)`;
}

/**
 * Returns inline CSS custom properties & uniform border width for `.ta-frame` surfaces
 * (podium cards, activity cards, banners, board header, hover tooltip, and modal dialogs).
 */
export function buildTeamFrameStyle(
  colors: TeamColorStopInput,
  styleConfig: TeamAccentStyleConfig = TEAM_ACCENT_STYLE
): Record<string, string> {
  return {
    '--team-primary': colors.primary,
    '--team-secondary': colors.secondary,
    '--ta-border-gradient': buildTeamGradient(colors, {
      angleDeg: styleConfig.frameAngleDeg,
      fixedPct: styleConfig.cardFixedPct,
      colorOrder: styleConfig.colorOrder,
    }),
    borderWidth: styleConfig.frameBorderWidth,
  };
}

/**
 * Builds the top-to-bottom (`180deg`) vertical bar gradient used in Standings rows,
 * TeamPicker options, and Scorecard highlight stripes.
 */
export function buildTeamVerticalBarGradient(
  colors: TeamColorStopInput,
  styleConfig: TeamAccentStyleConfig = TEAM_ACCENT_STYLE
): string {
  return buildTeamGradient(colors, {
    angleDeg: 180,
    fixedPct: styleConfig.barFixedPct,
    colorOrder: styleConfig.colorOrder,
  });
}

/**
 * Builds the CSS border gradient for custom team image icon frames.
 */
export function buildTeamIconGradient(
  colors: TeamColorStopInput,
  styleConfig: TeamAccentStyleConfig = TEAM_ACCENT_STYLE
): string {
  return buildTeamGradient(colors, {
    angleDeg: styleConfig.frameAngleDeg,
    fixedPct: styleConfig.iconFixedPct,
    colorOrder: styleConfig.colorOrder,
  });
}

/**
 * Computes SVG `<linearGradient>` coordinates and `<stop>` offsets matching `TEAM_ACCENT_STYLE`.
 */
export function getTeamIconSvgGradient(
  colors: TeamColorStopInput,
  styleConfig: TeamAccentStyleConfig = TEAM_ACCENT_STYLE
): {
  x1: string;
  y1: string;
  x2: string;
  y2: string;
  stops: Array<{ offset: string; color: string }>;
} {
  const angle = ((styleConfig.frameAngleDeg % 360) + 360) % 360;
  let coords: { x1: string; y1: string; x2: string; y2: string };
  if (angle === 135) {
    coords = { x1: '0%', y1: '0%', x2: '100%', y2: '100%' };
  } else if (angle === 225) {
    coords = { x1: '100%', y1: '0%', x2: '0%', y2: '100%' };
  } else if (angle === 90) {
    coords = { x1: '0%', y1: '50%', x2: '100%', y2: '50%' };
  } else if (angle === 180) {
    coords = { x1: '50%', y1: '0%', x2: '50%', y2: '100%' };
  } else {
    const rad = ((angle - 90) * Math.PI) / 180;
    const dx = Math.cos(rad) * 50;
    const dy = Math.sin(rad) * 50;
    coords = {
      x1: `${Math.round(50 - dx)}%`,
      y1: `${Math.round(50 - dy)}%`,
      x2: `${Math.round(50 + dx)}%`,
      y2: `${Math.round(50 + dy)}%`,
    };
  }

  const { c1, c2 } = orderTeamGradientColors(colors, styleConfig.colorOrder);
  const f = Math.max(0, Math.min(50, styleConfig.iconFixedPct));
  const stops =
    colors.isSolid || c1.toLowerCase() === c2.toLowerCase()
      ? [
        { offset: '0%', color: c1 },
        { offset: '100%', color: c1 },
      ]
      : f <= 0
        ? [
          { offset: '0%', color: c1 },
          { offset: '100%', color: c2 },
        ]
        : f >= 50
          ? [
            { offset: '0%', color: c1 },
            { offset: '50%', color: c1 },
            { offset: '50%', color: c2 },
            { offset: '100%', color: c2 },
          ]
          : [
            { offset: '0%', color: c1 },
            { offset: `${f}%`, color: c1 },
            { offset: `${100 - f}%`, color: c2 },
            { offset: '100%', color: c2 },
          ];

  return { ...coords, stops };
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
