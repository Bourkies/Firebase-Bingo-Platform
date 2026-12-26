import type {
  TileDefinition,
  TileIconFrame,
  TileIconLayer,
  TileIconStamp,
} from '../types';

export const MAX_TILE_ICON_LAYERS = 6;

export type TileIconArrangePreset = 'single' | 'boss_drop' | 'row' | 'grid' | 'fan';

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function roundTo(val: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round(val * factor) / factor;
}

/**
 * Validates that a tile identity icon URL uses http:// or https:// and stays bounded.
 */
export function sanitizeTileIconUrl(raw: string | null | undefined): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 600) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

/**
 * Sanitizes, clamps, and caps a multi-layer tile icon stamp.
 * Returns `null` when empty so Firestore tile documents stay minimal and render zero blank boxes.
 */
export function normalizeTileIconStamp(
  stamp?: Partial<TileIconStamp> | null
): TileIconStamp | null {
  if (!stamp || !Array.isArray(stamp.layers)) return null;

  const frame: TileIconFrame =
    stamp.frame === 'darkcircle' || stamp.frame === 'transparent' || stamp.frame === 'badge'
      ? stamp.frame
      : 'badge';
  const shadow = stamp.shadow !== false;

  const cleanedLayers: TileIconLayer[] = [];
  for (const raw of stamp.layers) {
    if (!raw) continue;
    const url = sanitizeTileIconUrl(raw.url);
    if (!url) continue;

    const x = roundTo(clamp(Number.isFinite(raw.x) ? raw.x : 50, 0, 100), 1);
    const y = roundTo(clamp(Number.isFinite(raw.y) ? raw.y : 50, 0, 100), 1);
    const scale = roundTo(clamp(Number.isFinite(raw.scale) ? raw.scale : 0.78, 0.2, 1.6), 2);
    const rotation = Math.round(clamp(Number.isFinite(raw.rotation) ? raw.rotation : 0, -180, 180));
    const opacityRaw =
      typeof raw.opacity === 'number' && Number.isFinite(raw.opacity)
        ? roundTo(clamp(raw.opacity, 0.2, 1), 2)
        : 1;
    const cleanLabel = typeof raw.label === 'string' ? raw.label.trim().slice(0, 120) : '';

    const layer: TileIconLayer = {
      url,
      x,
      y,
      scale,
      rotation,
      ...(cleanLabel ? { label: cleanLabel } : {}),
      ...(raw.flipX ? { flipX: true } : {}),
      ...(opacityRaw < 1 ? { opacity: opacityRaw } : {}),
    };

    cleanedLayers.push(layer);
    if (cleanedLayers.length >= MAX_TILE_ICON_LAYERS) break;
  }

  if (cleanedLayers.length === 0) return null;

  return {
    frame,
    shadow,
    layers: cleanedLayers,
  };
}

/**
 * Resolves a tile's player-facing identity emblem.
 * Prefers `tile.iconStamp`, falls back cleanly to legacy `tile.iconUrl`, and returns `null` if neither exists.
 */
export function resolveTileIdentityStamp(
  tile?: Pick<TileDefinition, 'iconStamp' | 'iconUrl'> | null
): TileIconStamp | null {
  if (!tile) return null;
  const normalizedStamp = normalizeTileIconStamp(tile.iconStamp);
  if (normalizedStamp) return normalizedStamp;

  const fallbackUrl = sanitizeTileIconUrl(tile.iconUrl);
  if (!fallbackUrl) return null;

  return {
    frame: 'badge',
    shadow: true,
    layers: [
      {
        url: fallbackUrl,
        x: 50,
        y: 50,
        scale: 0.84,
        rotation: 0,
      },
    ],
  };
}

/**
 * Computes a gentle offset position for a newly added layer without modifying existing layers.
 */
export function computeNewLayerPosition(existingCount: number): {
  x: number;
  y: number;
  scale: number;
} {
  const offsets: Array<[number, number]> = [
    [0, 0],
    [14, 14],
    [-14, 14],
    [14, -14],
    [-14, -14],
    [0, -18],
  ];
  const [ox, oy] = offsets[Math.max(0, existingCount) % offsets.length];
  return {
    x: clamp(50 + ox, 15, 85),
    y: clamp(50 + oy, 15, 85),
    scale: existingCount === 0 ? 0.78 : 0.62,
  };
}

/**
 * Explicit user-triggered auto-arrange presets (never invoked automatically on layer add).
 */
export function autoArrangeTileIconLayers(
  layers: TileIconLayer[],
  preset: TileIconArrangePreset
): TileIconLayer[] {
  const n = layers.length;
  if (n === 0) return [];

  const next = layers.map((l) => ({ ...l }));

  if (preset === 'single') {
    next[0] = { ...next[0], x: 50, y: 50, scale: 0.84, rotation: 0 };
    return next;
  }

  if (preset === 'boss_drop') {
    next[0] = { ...next[0], x: 42, y: 44, scale: 0.84, rotation: 0 };
    if (n >= 2) {
      next[1] = { ...next[1], x: 74, y: 74, scale: 0.48, rotation: -8 };
    }
    for (let i = 2; i < n; i += 1) {
      next[i] = { ...next[i], x: clamp(24 + (i - 2) * 24, 16, 84), y: 78, scale: 0.36, rotation: 0 };
    }
    return next;
  }

  if (preset === 'row') {
    const scale = n <= 2 ? 0.54 : n === 3 ? 0.42 : 0.34;
    return next.map((l, i) => ({
      ...l,
      x: n === 1 ? 50 : Math.round(20 + (i * 60) / (n - 1)),
      y: 50,
      scale,
      rotation: 0,
    }));
  }

  if (preset === 'grid') {
    const coords: Array<[number, number]> = [
      [29, 29],
      [71, 29],
      [29, 71],
      [71, 71],
      [50, 50],
      [50, 22],
    ];
    const scale = n <= 4 ? 0.46 : 0.36;
    return next.map((l, i) => {
      const [x, y] = coords[i % coords.length];
      return { ...l, x, y, scale, rotation: 0 };
    });
  }

  // 'fan'
  const spread = Math.min(28, 56 / Math.max(1, n - 1));
  const startAngle = -((n - 1) * 14) / 2;
  return next.map((l, i) => {
    const offset = i - (n - 1) / 2;
    return {
      ...l,
      x: Math.round(50 + offset * spread),
      y: Math.round(52 + Math.abs(offset) * 6),
      scale: n <= 2 ? 0.62 : 0.5,
      rotation: Math.round(startAngle + i * 14),
    };
  });
}
