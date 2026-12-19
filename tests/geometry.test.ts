import { describe, it, expect } from 'vitest';
import { generatePolygonPoints, isPointInPolygon, clamp } from '../src/utils/geometry';

describe('Geometry Utils', () => {
  it('generates rectangle points', () => {
    const points = generatePolygonPoints('rectangle', 200, 100);
    expect(points).toBe('0,0 200,0 200,100 0,100');
  });

  it('generates triangle points', () => {
    const points = generatePolygonPoints('triangle', 200, 100);
    expect(points).toBe('100,0 200,100 0,100');
  });

  it('generates hexagon points', () => {
    const points = generatePolygonPoints('hexagon', 200, 100);
    expect(points).toBe('50,0 150,0 200,50 150,100 50,100 0,50');
  });

  it('generates diamond points', () => {
    const points = generatePolygonPoints('diamond', 200, 100);
    expect(points).toBe('100,0 200,50 100,100 0,50');
  });

  it('supports custom polygon points', () => {
    const custom = [
      { x: 10, y: 10 },
      { x: 50, y: 0 },
      { x: 90, y: 10 },
    ];
    const points = generatePolygonPoints('polygon', 100, 100, custom);
    expect(points).toBe('10.00,10.00 50.00,0.00 90.00,10.00');
  });

  it('correctly detects point in polygon', () => {
    const square = [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 100 },
      { x: 0, y: 100 },
    ];

    expect(isPointInPolygon({ x: 50, y: 50 }, square)).toBe(true);
    expect(isPointInPolygon({ x: 150, y: 50 }, square)).toBe(false);
  });

  it('clamps numerical values', () => {
    expect(clamp(15, 0, 10)).toBe(10);
    expect(clamp(-5, 0, 10)).toBe(0);
    expect(clamp(5, 0, 10)).toBe(5);
  });
});
