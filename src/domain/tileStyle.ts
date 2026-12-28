import type {
  EventConfig,
  StatusStyleDefinition,
  TileDefinition,
  TileShape,
} from '../types';

/**
 * Canonical Tile Progress & Submission Status lists.
 * Defined here with strictly type-only imports from `../types` to guarantee
 * zero runtime circular dependencies with Zod schemas in `src/types/*`.
 */
export const CANONICAL_TILE_STATUSES = [
  'locked',
  'unlocked',
  'partially_complete',
  'submitted',
  'needs_action',
  'verified',
] as const;
export type CanonicalTileStatus = (typeof CANONICAL_TILE_STATUSES)[number];

export const CANONICAL_SUBMISSION_STATUSES = [
  'partially_complete',
  'submitted',
  'needs_action',
  'verified',
] as const;
export type CanonicalSubmissionStatus = (typeof CANONICAL_SUBMISSION_STATUSES)[number];

/** Status tab / preview display order in Setup & StatusStylesTab. */
export const STYLE_EDITOR_STATUS_ORDER: readonly CanonicalTileStatus[] = [
  'verified',
  'submitted',
  'partially_complete',
  'needs_action',
  'unlocked',
  'locked',
] as const;

/** Review queue checkbox order in AdminPage. */
export const REVIEW_QUEUE_STATUS_ORDER: readonly CanonicalSubmissionStatus[] = [
  'submitted',
  'needs_action',
  'partially_complete',
  'verified',
] as const;

/** Board filter pill order in BoardPage. */
export const BOARD_FILTER_STATUS_ORDER: readonly CanonicalTileStatus[] = [
  'unlocked',
  'partially_complete',
  'submitted',
  'needs_action',
  'verified',
  'locked',
] as const;

export interface TileStatusMetadata {
  key: CanonicalTileStatus;
  label: string;
  shortLabel: string;
  filterLabel: string;
  badgeClass: string;
  textColor: string;
}

export const TILE_STATUS_META: Record<CanonicalTileStatus, TileStatusMetadata> = {
  locked: {
    key: 'locked',
    label: 'Locked',
    shortLabel: 'Locked',
    filterLabel: 'Locked',
    badgeClass: 'badge-locked',
    textColor: '#94a3b8',
  },
  unlocked: {
    key: 'unlocked',
    label: 'Unlocked',
    shortLabel: 'Unlocked',
    filterLabel: 'Unlocked',
    badgeClass: 'badge-unlocked',
    textColor: '#fbbf24',
  },
  partially_complete: {
    key: 'partially_complete',
    label: 'Draft / Partial',
    shortLabel: 'Draft',
    filterLabel: 'Drafts',
    badgeClass: 'badge-partially-complete',
    textColor: '#fcd34d',
  },
  submitted: {
    key: 'submitted',
    label: 'Submitted',
    shortLabel: 'Submitted',
    filterLabel: 'Submitted',
    badgeClass: 'badge-submitted',
    textColor: '#93c5fd',
  },
  needs_action: {
    key: 'needs_action',
    label: 'Needs Action',
    shortLabel: 'Needs Action',
    filterLabel: 'Needs Action',
    badgeClass: 'badge-needs-action',
    textColor: '#fca5a5',
  },
  verified: {
    key: 'verified',
    label: 'Verified',
    shortLabel: 'Verified',
    filterLabel: 'Verified',
    badgeClass: 'badge-verified',
    textColor: '#6ee7b7',
  },
};

export const OVERRIDE_PROPERTY_KEYS = [
  'color',
  'opacity',
  'borderColor',
  'borderWidth',
  'hoverBorderColor',
  'hoverBorderWidth',
  'useStampByDefault',
  'stampImageUrl',
  'stampScale',
  'stampRotation',
  'stampPosition',
  'shape',
] as const;

export const STAMP_POSITION_OPTIONS: readonly { value: string; label: string }[] = [
  { value: 'center', label: 'Center' },
  { value: 'top-left', label: 'Top Left' },
  { value: 'top-center', label: 'Top Center' },
  { value: 'top-right', label: 'Top Right' },
  { value: 'left-center', label: 'Left Center' },
  { value: 'right-center', label: 'Right Center' },
  { value: 'bottom-left', label: 'Bottom Left' },
  { value: 'bottom-center', label: 'Bottom Center' },
  { value: 'bottom-right', label: 'Bottom Right' },
] as const;

export const TILE_OVERRIDES_EXPORT_FORMAT = 'bingo-tile-overrides' as const;
export const TILE_OVERRIDES_EXPORT_VERSION = 1 as const;
export type TileOverridesMap = Record<string, Record<string, unknown>>;

const OVERRIDE_PROPERTY_KEY_SET = new Set<string>(OVERRIDE_PROPERTY_KEYS);

export const NUMERIC_STYLE_KEYS = new Set<string>([
  'opacity',
  'borderWidth',
  'hoverBorderWidth',
  'stampScale',
  'stampRotation',
]);

export interface ResolvedTileStyle {
  rawFillColor: string;
  fillColor: string;
  fillOpacity: number;
  strokeColor: string;
  strokeWidth: number;
  hoverStrokeColor: string;
  hoverStrokeWidth: number;
  textColor: string;
  shape: TileShape;
  useStamp: boolean;
  stampImageUrl: string | null;
  stampScale: number;
  stampRotation: number;
  stampPosition: string;
}

const CANONICAL_STATUS_LOOKUP: Readonly<Record<string, CanonicalTileStatus>> = {
  locked: 'locked',
  unlocked: 'unlocked',
  partially_complete: 'partially_complete',
  partiallycomplete: 'partially_complete',
  in_progress: 'partially_complete',
  inprogress: 'partially_complete',
  draft: 'partially_complete',
  submitted: 'submitted',
  pending: 'submitted',
  needs_action: 'needs_action',
  needsaction: 'needs_action',
  requires_action: 'needs_action',
  requiresaction: 'needs_action',
  rejected: 'needs_action',
  verified: 'verified',
  approved: 'verified',
};

const SUBMISSION_STATUS_SET = new Set<string>(CANONICAL_SUBMISSION_STATUSES);

const BASE_FALLBACK_STYLE: StatusStyleDefinition = {
  color: '#000000',
  opacity: 0.4,
  borderColor: 'transparent',
  borderWidth: 0,
  hoverBorderColor: '#00b8d4',
  hoverBorderWidth: 4,
  stampImageUrl: null,
  stampScale: 1,
  stampRotation: 0,
  stampPosition: 'center',
  useStampByDefault: false,
  shape: null,
};

export const DEFAULT_STATUS_STYLES: Record<CanonicalTileStatus, StatusStyleDefinition> = {
  locked: {
    color: '#000000',
    opacity: 0.45,
    borderColor: '#334155',
    borderWidth: 1,
    hoverBorderColor: '#00b8d4',
    hoverBorderWidth: 3,
    stampImageUrl: 'https://i.postimg.cc/0j3djkfP/lockedstampnobg.png',
    stampScale: 0.8,
    stampRotation: 0,
    stampPosition: 'center',
    useStampByDefault: true,
    shape: 'hexagon',
  },
  unlocked: {
    color: '#000000',
    opacity: 0,
    borderColor: 'rgba(148, 163, 184, 0.45)',
    borderWidth: 1.5,
    hoverBorderColor: '#00b8d4',
    hoverBorderWidth: 4,
    stampImageUrl: null,
    stampScale: 1,
    stampRotation: 0,
    stampPosition: 'center',
    useStampByDefault: false,
    shape: 'hexagon',
  },
  partially_complete: {
    color: '#fffe00',
    opacity: 0.3,
    borderColor: '#f59e0b',
    borderWidth: 2.5,
    hoverBorderColor: '#00b8d4',
    hoverBorderWidth: 4,
    stampImageUrl: 'https://i.postimg.cc/jqZR9W8G/partiallycompletedstampnobg.png',
    stampScale: 1,
    stampRotation: 0,
    stampPosition: 'center',
    useStampByDefault: true,
    shape: 'hexagon',
  },
  submitted: {
    color: '#00acff',
    opacity: 0.45,
    borderColor: '#3b82f6',
    borderWidth: 2,
    hoverBorderColor: '#00b8d4',
    hoverBorderWidth: 3,
    stampImageUrl: 'https://i.postimg.cc/7ZYkVTtX/submittedstampnobg.png',
    stampScale: 1,
    stampRotation: 0,
    stampPosition: 'center',
    useStampByDefault: true,
    shape: 'hexagon',
  },
  verified: {
    color: '#00ff06',
    opacity: 0.4,
    borderColor: '#10b981',
    borderWidth: 2,
    hoverBorderColor: '#00b8d4',
    hoverBorderWidth: 3,
    stampImageUrl: 'https://i.postimg.cc/TYTMdD6B/verifiedstampnobg.png',
    stampScale: 1,
    stampRotation: 0,
    stampPosition: 'center',
    useStampByDefault: true,
    shape: 'hexagon',
  },
  needs_action: {
    color: '#ff0600',
    opacity: 0.35,
    borderColor: '#ef4444',
    borderWidth: 3,
    hoverBorderColor: '#00b8d4',
    hoverBorderWidth: 4,
    stampImageUrl: 'https://i.postimg.cc/L6Dgx6fX/needsattentionstampnobg.png',
    stampScale: 1,
    stampRotation: 0,
    stampPosition: 'center',
    useStampByDefault: true,
    shape: 'hexagon',
  },
};

/**
 * Normalizes any known status alias (case-, whitespace-, hyphen-, and underscore-insensitive)
 * to a canonical `TileProgressStatus`, returning `null` for unknown values.
 */
export function normalizeTileStatus(raw: unknown): CanonicalTileStatus | null {
  if (typeof raw !== 'string') return null;
  const key = raw.trim().toLowerCase().replace(/[\s-]+/g, '_');
  return CANONICAL_STATUS_LOOKUP[key] ?? null;
}

export function isSubmissionStatus(raw: unknown): raw is CanonicalSubmissionStatus {
  return typeof raw === 'string' && SUBMISSION_STATUS_SET.has(raw);
}

/**
 * Normalizes any known submission status alias to a canonical `CanonicalSubmissionStatus`,
 * rejecting `locked`, `unlocked`, and unknown strings with `null`.
 */
export function normalizeSubmissionStatus(raw: unknown): CanonicalSubmissionStatus | null {
  const canonical = normalizeTileStatus(raw);
  return isSubmissionStatus(canonical) ? canonical : null;
}

function isTruthyLegacyFlag(val: unknown): boolean {
  if (val === true) return true;
  if (typeof val === 'string') return val.trim().toLowerCase() === 'true';
  return false;
}

/**
 * Resolves a legacy submission record's status from boolean flags and raw status string.
 * Precedence: verified > needs_action > submitted > partially_complete.
 */
export function resolveLegacySubmissionStatus(raw: {
  status?: unknown;
  AdminVerified?: unknown;
  RequiresAction?: unknown;
  IsComplete?: unknown;
}): CanonicalSubmissionStatus {
  const statusFromField = normalizeSubmissionStatus(raw.status);
  if (isTruthyLegacyFlag(raw.AdminVerified) || statusFromField === 'verified') {
    return 'verified';
  }
  if (isTruthyLegacyFlag(raw.RequiresAction) || statusFromField === 'needs_action') {
    return 'needs_action';
  }
  if (isTruthyLegacyFlag(raw.IsComplete) || statusFromField === 'submitted') {
    return 'submitted';
  }
  return 'partially_complete';
}

export function hexToRgba(hex: string, opacity: number = 1): string {
  if (!hex || hex === 'transparent') return 'transparent';
  if (hex.startsWith('rgba') || hex.startsWith('rgb')) return hex;

  let c = hex.replace('#', '');
  if (c.length === 3) {
    c = c
      .split('')
      .map((char) => char + char)
      .join('');
  }
  if (c.length !== 6) return hex;

  const r = parseInt(c.substring(0, 2), 16);
  const g = parseInt(c.substring(2, 4), 16);
  const b = parseInt(c.substring(4, 6), 16);

  return `rgba(${r}, ${g}, ${b}, ${opacity})`;
}

/**
 * Parses a finite numeric style value, stripping trailing `px`, `deg`, or `%` units.
 */
export function parseStyleNumber(raw: unknown): number | null {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? raw : null;
  }
  if (typeof raw === 'string') {
    const cleaned = raw.replace(/px|deg|%/gi, '').trim();
    if (!cleaned) return null;
    const parsed = Number(cleaned);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

/**
 * Parses a boolean style value from a boolean or case-insensitive `'true'` / `'false'` string.
 */
export function parseStyleBoolean(raw: unknown): boolean | null {
  if (typeof raw === 'boolean') return raw;
  if (typeof raw === 'string') {
    const lower = raw.trim().toLowerCase();
    if (lower === 'true') return true;
    if (lower === 'false') return false;
  }
  return null;
}

export function normalizeShapeName(raw?: string | null, fallback: TileShape = 'rectangle'): TileShape {
  if (!raw) return fallback;
  const s = raw.toLowerCase().trim();
  if (s.includes('hex')) return 'hexagon';
  if (s === 'triangle-down' || s.includes('down')) return 'triangle-down';
  if (s.includes('tri')) return 'triangle';
  if (s.includes('diamond')) return 'diamond';
  if (s.includes('circle') || s.includes('ellipse')) return 'circle';
  if (s.includes('poly')) return 'polygon';
  if (s.includes('rect') || s.includes('square')) return 'rectangle';
  return fallback;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Normalizes a single Level 1 `StatusStyleDefinition` entry, stripping unit suffixes
 * and canonicalizing `shape` names.
 */
export function normalizeStatusStyleEntry(
  raw: Record<string, unknown>,
  base: StatusStyleDefinition = BASE_FALLBACK_STYLE
): StatusStyleDefinition {
  const opacity = parseStyleNumber(raw.opacity) ?? base.opacity;
  const borderWidth = parseStyleNumber(raw.borderWidth) ?? base.borderWidth;
  const hoverBorderWidth = parseStyleNumber(raw.hoverBorderWidth) ?? base.hoverBorderWidth;
  const stampScale = parseStyleNumber(raw.stampScale) ?? base.stampScale;
  const stampRotation = parseStyleNumber(raw.stampRotation) ?? base.stampRotation;
  const useStampByDefault = parseStyleBoolean(raw.useStampByDefault) ?? base.useStampByDefault;

  let shape: TileShape | null = base.shape ? normalizeShapeName(String(base.shape), 'rectangle') : null;
  if (raw.shape !== undefined) {
    shape =
      typeof raw.shape === 'string' && raw.shape.trim().length > 0
        ? normalizeShapeName(raw.shape, 'rectangle')
        : null;
  }

  return {
    color: typeof raw.color === 'string' && raw.color ? raw.color : base.color,
    opacity,
    borderColor:
      typeof raw.borderColor === 'string' && raw.borderColor ? raw.borderColor : base.borderColor,
    borderWidth,
    hoverBorderColor:
      typeof raw.hoverBorderColor === 'string' && raw.hoverBorderColor
        ? raw.hoverBorderColor
        : base.hoverBorderColor,
    hoverBorderWidth,
    stampImageUrl:
      raw.stampImageUrl !== undefined
        ? typeof raw.stampImageUrl === 'string' && raw.stampImageUrl.length > 0
          ? raw.stampImageUrl
          : null
        : base.stampImageUrl ?? null,
    stampScale,
    stampRotation,
    stampPosition:
      typeof raw.stampPosition === 'string' && raw.stampPosition
        ? raw.stampPosition
        : base.stampPosition,
    useStampByDefault,
    shape,
  };
}

/**
 * Eagerly canonicalizes a `statusStyles` map:
 * - Maps legacy alias keys (e.g. `"Requires Action"`, `"Locked"`) to canonical keys
 * - Drops unrecognized status keys
 * - Canonical keys take precedence over alias keys when both exist
 * - Normalizes unit-suffixed numbers, booleans, and shape names
 */
export function normalizeStatusStylesMap(raw: unknown): Record<string, StatusStyleDefinition> | null {
  if (!isPlainRecord(raw)) return null;

  const aliasEntries: Array<[CanonicalTileStatus, Record<string, unknown>]> = [];
  const canonicalEntries: Array<[CanonicalTileStatus, Record<string, unknown>]> = [];

  for (const [key, val] of Object.entries(raw)) {
    if (!isPlainRecord(val)) continue;
    const canonical = normalizeTileStatus(key);
    if (!canonical) continue;
    if (key === canonical) {
      canonicalEntries.push([canonical, val]);
    } else {
      aliasEntries.push([canonical, val]);
    }
  }

  const result: Record<string, StatusStyleDefinition> = {};
  for (const [canonical, val] of aliasEntries) {
    result[canonical] = normalizeStatusStyleEntry(val);
  }
  for (const [canonical, val] of canonicalEntries) {
    result[canonical] = normalizeStatusStyleEntry(val, result[canonical] ?? BASE_FALLBACK_STYLE);
  }

  return Object.keys(result).length > 0 ? result : null;
}

/**
 * Normalizes a single Level 3 per-tile override property map:
 * - Numeric fields strip `px`/`deg`/`%` suffixes and store finite numbers
 * - `useStampByDefault` stores a boolean
 * - `shape` stores a canonical `TileShape`
 */
export function normalizeTileOverrideEntry(raw: Record<string, unknown>): Record<string, unknown> {
  const normalized: Record<string, unknown> = {};

  for (const [prop, val] of Object.entries(raw)) {
    if (val === undefined) continue;
    if (NUMERIC_STYLE_KEYS.has(prop)) {
      const num = parseStyleNumber(val);
      if (num !== null) normalized[prop] = num;
    } else if (prop === 'useStampByDefault') {
      const bool = parseStyleBoolean(val);
      if (bool !== null) normalized[prop] = bool;
    } else if (prop === 'shape') {
      if (typeof val === 'string' && val.trim().length > 0) {
        normalized[prop] = normalizeShapeName(val, 'rectangle');
      }
    } else {
      normalized[prop] = val;
    }
  }

  return normalized;
}

/**
 * Eagerly canonicalizes a `tile.overrides` map:
 * - Maps legacy alias keys (e.g. `"Unlocked"`, `"Locked"`) to canonical keys
 * - Drops unrecognized status keys and empty override objects
 * - Merges alias entries first and exact canonical entries second (canonical properties win)
 * - Normalizes override values (shape, numeric units, booleans)
 */
export function normalizeTileOverridesMap(
  raw: unknown
): Record<string, Record<string, unknown>> | null {
  if (!isPlainRecord(raw)) return null;

  const aliasEntries: Array<[CanonicalTileStatus, Record<string, unknown>]> = [];
  const canonicalEntries: Array<[CanonicalTileStatus, Record<string, unknown>]> = [];

  for (const [key, val] of Object.entries(raw)) {
    if (!isPlainRecord(val)) continue;
    const canonical = normalizeTileStatus(key);
    if (!canonical) continue;
    if (key === canonical) {
      canonicalEntries.push([canonical, val]);
    } else {
      aliasEntries.push([canonical, val]);
    }
  }

  const merged: Record<string, Record<string, unknown>> = {};
  for (const [canonical, val] of aliasEntries) {
    const clean = normalizeTileOverrideEntry(val);
    if (Object.keys(clean).length > 0) {
      merged[canonical] = { ...(merged[canonical] || {}), ...clean };
    }
  }
  for (const [canonical, val] of canonicalEntries) {
    const clean = normalizeTileOverrideEntry(val);
    if (Object.keys(clean).length > 0) {
      merged[canonical] = { ...(merged[canonical] || {}), ...clean };
    }
  }

  return Object.keys(merged).length > 0 ? merged : null;
}

/**
 * Defensive lookup helper that prefers the exact canonical key and falls back to
 * scanning alias keys for unparsed/raw objects.
 */
function findStyleEntryForStatus<T>(
  map: Record<string, T> | null | undefined,
  canonical: CanonicalTileStatus
): T | undefined {
  if (!map || typeof map !== 'object') return undefined;
  if (Object.prototype.hasOwnProperty.call(map, canonical) && map[canonical] !== undefined) {
    return map[canonical];
  }
  for (const [key, value] of Object.entries(map)) {
    if (normalizeTileStatus(key) === canonical && value !== undefined) {
      return value;
    }
  }
  return undefined;
}

/**
 * Resolves the effective Level 1 `StatusStyleDefinition` for a given status,
 * merging any configured overrides over `DEFAULT_STATUS_STYLES[canonical]`.
 */
export function getStatusStyleDefinition(
  status: CanonicalTileStatus | string,
  config?: EventConfig | null
): StatusStyleDefinition {
  const canonical = normalizeTileStatus(status) ?? 'locked';
  const base = DEFAULT_STATUS_STYLES[canonical];
  const configured = findStyleEntryForStatus(config?.statusStyles, canonical);
  if (!configured || !isPlainRecord(configured)) {
    return { ...base };
  }
  return normalizeStatusStyleEntry(configured, base);
}

/**
 * Resolves the board's configured Level 1 default shape (if any) from
 * `locked`, `unlocked`, or `verified` status styles.
 */
export function getConfigDefaultShape(config?: EventConfig | null): TileShape | null {
  const styles = config?.statusStyles;
  if (!styles) return null;
  for (const key of ['locked', 'unlocked', 'verified'] as const) {
    const entry = findStyleEntryForStatus(styles, key);
    if (entry?.shape) {
      return normalizeShapeName(String(entry.shape), 'rectangle');
    }
  }
  return null;
}

/**
 * 3-Tier Style Resolver:
 * - Level 1: Global Status Defaults (from `eventConfig.statusStyles` merged over `DEFAULT_STATUS_STYLES`)
 * - Level 2: Tile-Level Geometry (`shape`, `bounds`, `name`, `points`)
 * - Level 3: Tile-Level Visual Overrides (from `tile.overrides[status]`)
 */
export function resolveTileStyle(
  tile: TileDefinition,
  status: CanonicalTileStatus | string,
  config?: EventConfig | null
): ResolvedTileStyle {
  const canonicalStatus: CanonicalTileStatus = normalizeTileStatus(status) ?? 'locked';
  const statusStyle = findStyleEntryForStatus(config?.statusStyles, canonicalStatus);
  const level1 = getStatusStyleDefinition(canonicalStatus, config);

  const rawOverride = findStyleEntryForStatus(
    tile.overrides as Record<string, unknown> | null | undefined,
    canonicalStatus
  );
  const tileOverride: Record<string, unknown> = isPlainRecord(rawOverride) ? rawOverride : {};

  const getProp = <T,>(prop: string, fallback: T): T => {
    if (tileOverride[prop] !== undefined && tileOverride[prop] !== null) {
      return tileOverride[prop] as T;
    }
    const level1Map = level1 as Record<string, unknown>;
    if (level1Map[prop] !== undefined && level1Map[prop] !== null) {
      return level1Map[prop] as T;
    }
    return fallback;
  };

  const rawColor = getProp<string>('color', level1.color);
  const rawOpacity = parseStyleNumber(getProp<unknown>('opacity', level1.opacity));
  const rawBorderColor = getProp<string>('borderColor', level1.borderColor);
  const rawBorderWidth = parseStyleNumber(getProp<unknown>('borderWidth', level1.borderWidth));
  const rawHoverBorderColor = getProp<string>('hoverBorderColor', level1.hoverBorderColor);
  const rawHoverBorderWidth = parseStyleNumber(
    getProp<unknown>('hoverBorderWidth', level1.hoverBorderWidth)
  );
  const explicitTileUseStamp = parseStyleBoolean(tileOverride.useStampByDefault);
  const hasExplicitTileStampUrl =
    typeof tileOverride.stampImageUrl === 'string' &&
    tileOverride.stampImageUrl.trim().length > 0;
  const rawUseStamp =
    explicitTileUseStamp !== null
      ? explicitTileUseStamp
      : hasExplicitTileStampUrl
        ? true
        : Boolean(level1.useStampByDefault);
  const rawStampImageUrl = getProp<string | null>('stampImageUrl', level1.stampImageUrl ?? null);
  const explicitTileStampScale = parseStyleNumber(tileOverride.stampScale);
  const rawStampScale = parseStyleNumber(getProp<unknown>('stampScale', level1.stampScale));
  const safeStampScale =
    explicitTileStampScale !== null
      ? explicitTileStampScale
      : hasExplicitTileStampUrl && (rawStampScale === null || rawStampScale <= 0)
        ? 1
        : (rawStampScale ?? 1);
  const rawStampRotation = parseStyleNumber(
    getProp<unknown>('stampRotation', level1.stampRotation)
  );
  const rawStampPosition = getProp<string>('stampPosition', level1.stampPosition);

  const overrideShape =
    typeof tileOverride.shape === 'string' && tileOverride.shape.trim().length > 0
      ? normalizeShapeName(tileOverride.shape, tile.shape)
      : null;
  const level1ExplicitShape =
    typeof statusStyle?.shape === 'string' && statusStyle.shape.trim().length > 0
      ? normalizeShapeName(statusStyle.shape, tile.shape)
      : null;

  const resolvedShape: TileShape =
    overrideShape ||
    (tile.shape && tile.shape !== 'rectangle' ? tile.shape : null) ||
    level1ExplicitShape ||
    tile.shape ||
    'rectangle';

  const safeOpacity = rawOpacity ?? 0.4;
  const safeBorderWidth = rawBorderWidth ?? 2;
  const safeHoverWidth = rawHoverBorderWidth ?? 4;
  const resolvedStrokeColor =
    rawBorderColor === 'transparent'
      ? safeBorderWidth === 0
        ? 'transparent'
        : 'rgba(100, 116, 139, 0.4)'
      : rawBorderColor || (safeBorderWidth > 0 ? 'rgba(100, 116, 139, 0.4)' : 'transparent');

  return {
    rawFillColor: rawColor || '#ef4444',
    fillColor: hexToRgba(rawColor, safeOpacity),
    fillOpacity: safeOpacity,
    strokeColor: resolvedStrokeColor,
    strokeWidth: safeBorderWidth,
    hoverStrokeColor: rawHoverBorderColor || '#00b8d4',
    hoverStrokeWidth: safeHoverWidth,
    textColor: TILE_STATUS_META[canonicalStatus].textColor,
    shape: resolvedShape,
    useStamp: rawUseStamp && Boolean(rawStampImageUrl),
    stampImageUrl: rawStampImageUrl,
    stampScale: safeStampScale,
    stampRotation: rawStampRotation ?? 0,
    stampPosition: rawStampPosition || 'center',
  };
}

/**
 * Upgrades default `'rectangle'` tiles to the config's Level 1 default shape (if non-rectangle).
 */
export function applyConfigShapeBackfill(
  tiles: Record<string, TileDefinition>,
  config?: EventConfig | null
): Record<string, TileDefinition> {
  const cfgShape = getConfigDefaultShape(config);
  if (!cfgShape || cfgShape === 'rectangle') return tiles;
  const reshaped: Record<string, TileDefinition> = {};
  for (const [id, tile] of Object.entries(tiles)) {
    reshaped[id] = tile.shape === 'rectangle' ? { ...tile, shape: cfgShape } : tile;
  }
  return reshaped;
}

/**
 * Applies a shape uniformly across all 6 canonical Level 1 status styles and every tile on the board.
 */
export function applyShapeToBoardStylesAndTiles(
  config: EventConfig,
  tiles: Record<string, TileDefinition>,
  shape: TileShape
): {
  statusStyles: Record<string, StatusStyleDefinition>;
  tiles: Record<string, TileDefinition>;
} {
  const nextStyles: Record<string, StatusStyleDefinition> = {
    ...(normalizeStatusStylesMap(config.statusStyles) || {}),
  };
  for (const st of CANONICAL_TILE_STATUSES) {
    nextStyles[st] = {
      ...getStatusStyleDefinition(st, config),
      shape,
    };
  }
  const nextTiles: Record<string, TileDefinition> = {};
  for (const [id, tile] of Object.entries(tiles)) {
    nextTiles[id] = { ...tile, shape };
  }
  return { statusStyles: nextStyles, tiles: nextTiles };
}

/**
 * Counts total override property entries across canonical statuses.
 */
export function countTileOverrides(overrides?: TileOverridesMap | null): number {
  const normalized = normalizeTileOverridesMap(overrides);
  if (!normalized) return 0;
  let total = 0;
  for (const props of Object.values(normalized)) {
    total += Object.keys(props).length;
  }
  return total;
}

/**
 * Returns canonical statuses (in editor order) that currently carry at least one override.
 */
export function getOverriddenStatuses(
  overrides?: TileOverridesMap | null
): CanonicalTileStatus[] {
  const normalized = normalizeTileOverridesMap(overrides);
  if (!normalized) return [];
  return STYLE_EDITOR_STATUS_ORDER.filter(
    (st) => normalized[st] && Object.keys(normalized[st]).length > 0
  );
}

/**
 * Serializes a tile's overrides into a portable JSON snippet suitable for clipboard export.
 */
export function serializeTileOverrides(overrides?: TileOverridesMap | null): string {
  const normalized = normalizeTileOverridesMap(overrides);
  return JSON.stringify(
    {
      format: TILE_OVERRIDES_EXPORT_FORMAT,
      version: TILE_OVERRIDES_EXPORT_VERSION,
      overrides: normalized ?? {},
    },
    null,
    2
  );
}

export type ParseTileOverridesJsonResult =
  | {
      ok: true;
      overrides: TileOverridesMap | null;
      statusCount: number;
      propCount: number;
      warnings: string[];
    }
  | { ok: false; error: string };

/**
 * Parses either a `{ format: "bingo-tile-overrides", overrides: {...} }` snippet or raw
 * `tile.overrides` JSON. Expands `"__ALL__"` across all 6 canonical statuses (status-specific
 * keys win) and drops unknown statuses/properties with clear warnings.
 */
export function parseTileOverridesJson(raw: string): ParseTileOverridesJsonResult {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: false, error: 'Paste JSON overrides to import.' };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch (err) {
    return {
      ok: false,
      error: `Invalid JSON: ${err instanceof Error ? err.message : 'could not parse input'}.`,
    };
  }

  if (!isPlainRecord(parsed)) {
    return { ok: false, error: 'Expected a JSON object containing status overrides.' };
  }

  let rawMap: unknown = parsed;
  if ('overrides' in parsed && (parsed.format === TILE_OVERRIDES_EXPORT_FORMAT || isPlainRecord(parsed.overrides))) {
    if (parsed.overrides === null) {
      return { ok: true, overrides: null, statusCount: 0, propCount: 0, warnings: [] };
    }
    if (!isPlainRecord(parsed.overrides)) {
      return { ok: false, error: 'The "overrides" field must be a JSON object.' };
    }
    rawMap = parsed.overrides;
  }

  const warnings: string[] = [];
  const sourceRecord = rawMap as Record<string, unknown>;
  const expanded: Record<string, Record<string, unknown>> = {};

  const pickAllowedProps = (obj: Record<string, unknown>, label: string): Record<string, unknown> => {
    const clean: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(obj)) {
      if (!OVERRIDE_PROPERTY_KEY_SET.has(k)) {
        warnings.push(`Ignored unknown property "${label}.${k}".`);
        continue;
      }
      clean[k] = v;
    }
    return clean;
  };

  if (sourceRecord.__ALL__ !== undefined) {
    if (isPlainRecord(sourceRecord.__ALL__)) {
      const allClean = pickAllowedProps(sourceRecord.__ALL__, '__ALL__');
      if (Object.keys(allClean).length > 0) {
        for (const st of CANONICAL_TILE_STATUSES) {
          expanded[st] = { ...allClean };
        }
      }
    } else {
      warnings.push('Ignored non-object "__ALL__" entry.');
    }
  }

  for (const [key, val] of Object.entries(sourceRecord)) {
    if (key === '__ALL__') continue;
    const canonical = normalizeTileStatus(key);
    if (!canonical) {
      warnings.push(`Ignored unknown status "${key}".`);
      continue;
    }
    if (!isPlainRecord(val)) {
      warnings.push(`Ignored non-object entry for status "${key}".`);
      continue;
    }
    const clean = pickAllowedProps(val, canonical);
    if (Object.keys(clean).length > 0) {
      expanded[canonical] = { ...(expanded[canonical] || {}), ...clean };
    }
  }

  const normalized = normalizeTileOverridesMap(expanded);
  const statusCount = normalized ? Object.keys(normalized).length : 0;
  const propCount = countTileOverrides(normalized);

  return {
    ok: true,
    overrides: normalized,
    statusCount,
    propCount,
    warnings,
  };
}

/**
 * Combines incoming overrides with existing tile overrides using replace or per-status merge.
 */
export function mergeTileOverrides(
  existing: TileOverridesMap | null | undefined,
  incoming: TileOverridesMap | null | undefined,
  mode: 'replace' | 'merge'
): TileOverridesMap | null {
  const cleanIncoming = normalizeTileOverridesMap(incoming);
  if (mode === 'replace') {
    return cleanIncoming;
  }

  const cleanExisting = normalizeTileOverridesMap(existing);
  if (!cleanExisting) return cleanIncoming;
  if (!cleanIncoming) return cleanExisting;

  const merged: TileOverridesMap = {};
  for (const st of CANONICAL_TILE_STATUSES) {
    const baseProps = cleanExisting[st];
    const nextProps = cleanIncoming[st];
    if (baseProps || nextProps) {
      merged[st] = { ...(baseProps || {}), ...(nextProps || {}) };
    }
  }
  return Object.keys(merged).length > 0 ? merged : null;
}
