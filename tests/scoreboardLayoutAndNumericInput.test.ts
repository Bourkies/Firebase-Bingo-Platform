import { describe, it, expect } from 'vitest';
import { commitBufferedNumber } from '../src/components/ui/BufferedNumberInput';
import {
  buildChartTimeTicks,
  computeScoreboardChartDimensions,
} from '../src/features/scoreboard/ScoreboardPage';
import { hasTruncatedOverflow } from '../src/features/home/HomePage';

describe('commitBufferedNumber (BufferedNumberInput)', () => {
  it('commits valid numeric strings and detects no-op unchanged values', () => {
    expect(commitBufferedNumber('4500', 3000, { min: 300, max: 20000 })).toEqual({
      value: 4500,
      changed: true,
      display: '4500',
    });

    expect(commitBufferedNumber(' 3000 ', 3000, { min: 300, max: 20000 })).toEqual({
      value: 3000,
      changed: false,
      display: '3000',
    });
  });

  it('reverts empty or non-numeric input to fallbackValue without firing change', () => {
    expect(commitBufferedNumber('', 3000, { min: 300, max: 20000 })).toEqual({
      value: 3000,
      changed: false,
      display: '3000',
    });

    expect(commitBufferedNumber('   ', 2000, { min: 300, max: 20000 })).toEqual({
      value: 2000,
      changed: false,
      display: '2000',
    });

    expect(commitBufferedNumber('abc', 2000, { min: 300, max: 20000 })).toEqual({
      value: 2000,
      changed: false,
      display: '2000',
    });
  });

  it('clamps to min and max only on commit', () => {
    expect(commitBufferedNumber('12', 3000, { min: 300, max: 20000 })).toEqual({
      value: 300,
      changed: true,
      display: '300',
    });

    expect(commitBufferedNumber('99999', 3000, { min: 300, max: 20000 })).toEqual({
      value: 20000,
      changed: true,
      display: '20000',
    });
  });

  it('rounds by default and preserves decimals when integer is false', () => {
    expect(commitBufferedNumber('1234.6', 1000)).toEqual({
      value: 1235,
      changed: true,
      display: '1235',
    });

    expect(commitBufferedNumber('12.5', 10, { integer: false, min: 0 })).toEqual({
      value: 12.5,
      changed: true,
      display: '12.5',
    });
  });
});

describe('computeScoreboardChartDimensions (ScoreboardPage)', () => {
  it('enforces minimum floor on narrow screens', () => {
    expect(computeScoreboardChartDimensions(360)).toEqual({ width: 560, height: 260 });
    expect(computeScoreboardChartDimensions(560)).toEqual({ width: 560, height: 260 });
  });

  it('scales proportionally on medium desktop widths', () => {
    expect(computeScoreboardChartDimensions(1100)).toEqual({ width: 1100, height: 319 });
  });

  it('stretches full width on wide screens and caps vertical height at 400px', () => {
    expect(computeScoreboardChartDimensions(1400)).toEqual({ width: 1400, height: 400 });
    expect(computeScoreboardChartDimensions(1900)).toEqual({ width: 1900, height: 400 });
  });

  it('falls back safely when width is zero or invalid', () => {
    expect(computeScoreboardChartDimensions(0)).toEqual({ width: 1100, height: 319 });
    expect(computeScoreboardChartDimensions(Number.NaN)).toEqual({ width: 1100, height: 319 });
  });
});

describe('buildChartTimeTicks (ScoreboardPage)', () => {
  const day = 86_400_000;
  const start = Date.UTC(2026, 0, 16, 12, 0, 0);

  it('returns a single start tick when timestamps collapse', () => {
    const ticks = buildChartTimeTicks(start, start, 1200);
    expect(ticks).toHaveLength(1);
    expect(ticks[0].anchor).toBe('start');
    expect(ticks[0].frac).toBe(0);
  });

  it('adapts tick density across narrow, medium, and wide widths', () => {
    const end = start + 10 * day;

    const narrow = buildChartTimeTicks(start, end, 600);
    expect(narrow.map((t) => t.frac)).toEqual([0, 1]);
    expect(narrow[0].anchor).toBe('start');
    expect(narrow[1].anchor).toBe('end');

    const medium = buildChartTimeTicks(start, end, 800);
    expect(medium.map((t) => t.frac)).toEqual([0, 0.5, 1]);
    expect(medium[1].anchor).toBe('middle');

    const wide = buildChartTimeTicks(start, end, 1200);
    expect(wide.map((t) => t.frac)).toEqual([0, 0.25, 0.5, 0.75, 1]);
  });

  it('includes time of day and keeps intermediate ticks for spans under 48 hours', () => {
    const end = start + 12 * 3_600_000;
    const ticks = buildChartTimeTicks(start, end, 1200);
    expect(ticks).toHaveLength(5);
    expect(new Set(ticks.map((t) => t.label)).size).toBe(5);
  });
});

describe('hasTruncatedOverflow (HomePage)', () => {
  it('detects real overflow while ignoring sub-pixel rounding', () => {
    expect(hasTruncatedOverflow(120, 80)).toBe(true);
    expect(hasTruncatedOverflow(81, 80)).toBe(false);
    expect(hasTruncatedOverflow(80, 80)).toBe(false);
    expect(hasTruncatedOverflow(Number.NaN, 80)).toBe(false);
  });
});
