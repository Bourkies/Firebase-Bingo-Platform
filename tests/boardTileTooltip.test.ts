import { describe, it, expect } from 'vitest';
import { computeTooltipCoords } from '../src/components/ui/FloatingPopoverTooltip';

describe('computeTooltipCoords (FloatingPopoverTooltip)', () => {
  it('places tooltip offset down-right from pointer when space permits', () => {
    expect(computeTooltipCoords(200, 150, 260, 120, 1280, 720)).toEqual({
      left: 216,
      top: 166,
    });
  });

  it('flips left when pointer is near the right viewport edge', () => {
    expect(computeTooltipCoords(1200, 150, 260, 120, 1280, 720)).toEqual({
      left: 924,
      top: 166,
    });
  });

  it('flips upward when pointer is near the bottom viewport edge', () => {
    expect(computeTooltipCoords(200, 680, 260, 120, 1280, 720)).toEqual({
      left: 216,
      top: 544,
    });
  });

  it('clamps tooltip inside viewport padding on tiny viewports', () => {
    expect(computeTooltipCoords(5, 5, 300, 200, 280, 180)).toEqual({
      left: 12,
      top: 12,
    });
  });
});
