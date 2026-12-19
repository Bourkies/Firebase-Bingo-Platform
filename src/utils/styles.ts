import type {
  TileDefinition,
  TileProgressStatus,
  TileShape,
  EventConfig,
  StatusStyleDefinition,
} from '../types';

export interface ResolvedTileStyle {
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

export const STATUS_ALIASES: Record<string, string[]> = {
  locked: ['locked', 'Locked'],
  unlocked: ['unlocked', 'Unlocked'],
  partially_complete: [
    'partially_complete',
    'Partially Complete',
    'PartiallyComplete',
    'in_progress',
  ],
  submitted: ['submitted', 'Submitted'],
  verified: ['verified', 'Verified'],
  needs_action: [
    'needs_action',
    'Requires Action',
    'RequiresAction',
    'Needs Action',
    'NeedsAction',
    'rejected',
  ],
};

export const DEFAULT_STATUS_STYLES: Record<string, StatusStyleDefinition> = {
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
    stampScale: 0,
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

export function getConfigDefaultShape(config?: EventConfig | null): TileShape | null {
  const styles = config?.statusStyles;
  if (!styles) return null;
  for (const key of ['locked', 'unlocked', 'verified'] as const) {
    const aliases = STATUS_ALIASES[key] || [key];
    for (const alias of aliases) {
      const candidate = styles[alias]?.shape;
      if (candidate) {
        return normalizeShapeName(String(candidate), 'rectangle');
      }
    }
  }
  return null;
}

/**
 * 3-Tier Style Resolver
 * Level 1: Global Status Defaults (from eventConfig.statusStyles or DEFAULT_STATUS_STYLES)
 * Level 2: Tile-Level Geometry (shape, bounds, name, points)
 * Level 3: Tile-Level Visual Overrides (from tile.overrides[status])
 */
export function resolveTileStyle(
  tile: TileDefinition,
  status: TileProgressStatus,
  config?: EventConfig | null
): ResolvedTileStyle {
  let canonicalStatus: string = status;
  for (const [key, aliases] of Object.entries(STATUS_ALIASES)) {
    if (aliases.includes(status)) {
      canonicalStatus = key;
      break;
    }
  }

  const configStyles = config?.statusStyles;
  let statusStyle: Partial<StatusStyleDefinition> | undefined;

  if (configStyles) {
    const aliases = STATUS_ALIASES[canonicalStatus] || [canonicalStatus];
    for (const alias of aliases) {
      if (configStyles[alias]) {
        statusStyle = configStyles[alias];
        break;
      }
    }
  }

  const level1 = {
    ...(DEFAULT_STATUS_STYLES[canonicalStatus] || DEFAULT_STATUS_STYLES.locked),
    ...(statusStyle || {}),
  };

  let tileOverride: Record<string, unknown> = {};
  if (tile.overrides) {
    const aliases = STATUS_ALIASES[canonicalStatus] || [canonicalStatus];
    for (const alias of aliases) {
      if (tile.overrides[alias] && typeof tile.overrides[alias] === 'object') {
        tileOverride = tile.overrides[alias] as Record<string, unknown>;
        break;
      }
    }
  }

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
  const rawOpacity = Number(getProp<number | string>('opacity', level1.opacity));
  const rawBorderColor = getProp<string>('borderColor', level1.borderColor);
  const rawBorderWidth = Number(getProp<number | string>('borderWidth', level1.borderWidth));
  const rawHoverBorderColor = getProp<string>('hoverBorderColor', level1.hoverBorderColor);
  const rawHoverBorderWidth = Number(getProp<number | string>('hoverBorderWidth', level1.hoverBorderWidth));
  const rawUseStamp = Boolean(getProp<boolean>('useStampByDefault', level1.useStampByDefault));
  const rawStampImageUrl = getProp<string | null>('stampImageUrl', level1.stampImageUrl || null);
  const rawStampScale = Number(getProp<number | string>('stampScale', level1.stampScale));
  const rawStampRotation = Number(getProp<number | string>('stampRotation', level1.stampRotation));
  const rawStampPosition = getProp<string>('stampPosition', level1.stampPosition);
  const overrideShape = tileOverride.shape ? normalizeShapeName(String(tileOverride.shape), tile.shape) : null;
  const level1ExplicitShape = statusStyle?.shape
    ? normalizeShapeName(String(statusStyle.shape), tile.shape)
    : null;
  const resolvedShape: TileShape =
    overrideShape ||
    (tile.shape && tile.shape !== 'rectangle' ? tile.shape : null) ||
    level1ExplicitShape ||
    tile.shape ||
    'rectangle';

  let textColor = '#94a3b8';
  if (canonicalStatus === 'verified') textColor = '#6ee7b7';
  else if (canonicalStatus === 'submitted') textColor = '#93c5fd';
  else if (canonicalStatus === 'partially_complete') textColor = '#fcd34d';
  else if (canonicalStatus === 'needs_action') textColor = '#fca5a5';
  else if (canonicalStatus === 'unlocked') textColor = '#fbbf24';

  const safeOpacity = isNaN(rawOpacity) ? 0.4 : rawOpacity;
  const safeBorderWidth = isNaN(rawBorderWidth) ? 2 : rawBorderWidth;
  const safeHoverWidth = isNaN(rawHoverBorderWidth) ? 4 : rawHoverBorderWidth;
  const resolvedStrokeColor =
    rawBorderColor === 'transparent'
      ? safeBorderWidth === 0
        ? 'transparent'
        : 'rgba(100, 116, 139, 0.4)'
      : rawBorderColor || (safeBorderWidth > 0 ? 'rgba(100, 116, 139, 0.4)' : 'transparent');

  return {
    fillColor: hexToRgba(rawColor, safeOpacity),
    fillOpacity: safeOpacity,
    strokeColor: resolvedStrokeColor,
    strokeWidth: safeBorderWidth,
    hoverStrokeColor: rawHoverBorderColor || '#00b8d4',
    hoverStrokeWidth: safeHoverWidth,
    textColor,
    shape: resolvedShape,
    useStamp: rawUseStamp && Boolean(rawStampImageUrl),
    stampImageUrl: rawStampImageUrl,
    stampScale: isNaN(rawStampScale) ? 1 : rawStampScale,
    stampRotation: isNaN(rawStampRotation) ? 0 : rawStampRotation,
    stampPosition: rawStampPosition || 'center',
  };
}
