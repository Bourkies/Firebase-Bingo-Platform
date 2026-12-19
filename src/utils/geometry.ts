import type { TilePoint, TileShape } from '../types';

/**
 * Generates an SVG polygon `points` string for standard shapes within a normalized coordinate bounding box (0 0 width height).
 * Note: 'circle' is rendered as an SVG <ellipse> in SvgTile, and 'rectangle' as <rect>.
 */
export function generatePolygonPoints(
  shape: TileShape,
  width: number,
  height: number,
  customPoints?: TilePoint[]
): string {
  if (shape === 'polygon' && customPoints && customPoints.length > 0) {
    return customPoints
      .map((p) => {
        const x = p.x <= 1 ? p.x * width : p.x;
        const y = p.y <= 1 ? p.y * height : p.y;
        return `${x.toFixed(2)},${y.toFixed(2)}`;
      })
      .join(' ');
  }

  const w = width;
  const h = height;

  switch (shape) {
    case 'rectangle':
      return `0,0 ${w},0 ${w},${h} 0,${h}`;

    case 'triangle':
      // Upward pointing triangle
      return `${w / 2},0 ${w},${h} 0,${h}`;

    case 'triangle-down':
      // Downward pointing triangle
      return `0,0 ${w},0 ${w / 2},${h}`;

    case 'hexagon':
      // Flat-top / pointed-side hexagon matching legacy clip-path: (25% 0%, 75% 0%, 100% 50%, 75% 100%, 25% 100%, 0% 50%)
      return `${w * 0.25},0 ${w * 0.75},0 ${w},${h * 0.5} ${w * 0.75},${h} ${w * 0.25},${h} 0,${h * 0.5}`;

    case 'diamond':
      return `${w / 2},0 ${w},${h / 2} ${w / 2},${h} 0,${h / 2}`;

    default:
      return `0,0 ${w},0 ${w},${h} 0,${h}`;
  }
}

export function isPointInPolygon(point: TilePoint, polygon: TilePoint[]): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const xi = polygon[i].x;
    const yi = polygon[i].y;
    const xj = polygon[j].x;
    const yj = polygon[j].y;

    const intersect =
      yi > point.y !== yj > point.y &&
      point.x < ((xj - xi) * (point.y - yi)) / (yj - yi) + xi;

    if (intersect) inside = !inside;
  }
  return inside;
}

export function clamp(val: number, min: number, max: number): number {
  return Math.min(Math.max(val, min), max);
}
