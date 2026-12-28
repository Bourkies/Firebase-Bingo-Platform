import { describe, it, expect } from 'vitest';
import { commitBufferedNumber } from '../src/components/ui/BufferedNumberInput';
import {
  buildChartTimeTicks,
  clampChartWindow,
  clampChartYWindow,
  computeScoreboardChartDimensions,
  computeVisibleMaxScore,
  MIN_CHART_WINDOW_MS,
  panChartWindow,
  panChartYWindow,
  zoomChartWindow,
  zoomChartYWindow,
} from '../src/components/scoreboard/ScoreboardProgressChart';
import type { ScoreChartPoint } from '../src/domain/scoring';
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
  it('fits narrow mobile screens cleanly without rigid overflow', () => {
    expect(computeScoreboardChartDimensions(360)).toEqual({ width: 360, height: 240 });
    expect(computeScoreboardChartDimensions(240)).toEqual({ width: 320, height: 240 });
    expect(computeScoreboardChartDimensions(560)).toEqual({ width: 560, height: 240 });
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

    const narrow = buildChartTimeTicks(start, end, 480);
    expect(narrow.map((t) => t.frac)).toEqual([0, 1]);
    expect(narrow[0].anchor).toBe('start');
    expect(narrow[1].anchor).toBe('end');

    const medium = buildChartTimeTicks(start, end, 760);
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

  it('formats concise same-day time ticks when zoomed into a tight window', () => {
    const localStart = new Date(2026, 0, 16, 10, 0, 0).getTime();
    const localEnd = localStart + 2 * 3_600_000;
    const ticks = buildChartTimeTicks(localStart, localEnd, 1200);
    expect(ticks).toHaveLength(5);
    expect(new Set(ticks.map((t) => t.label)).size).toBe(5);
  });
});

describe('ScoreboardProgressChart window helpers', () => {
  const minTs = Date.UTC(2026, 0, 1, 0, 0, 0);
  const day = 86_400_000;
  const maxTs = minTs + 10 * day;

  it('zooms around anchorFrac and returns null when zooming back out to full span', () => {
    const zoomed = zoomChartWindow({
      currentWindow: null,
      minTs,
      maxTs,
      factor: 2,
      anchorFrac: 0.25,
    });
    expect(zoomed).not.toBeNull();
    expect(zoomed!.endTs - zoomed!.startTs).toBeCloseTo(5 * day, 0);
    // Anchor at 25% of full span stays at 25% of zoomed span
    expect(zoomed!.startTs + (zoomed!.endTs - zoomed!.startTs) * 0.25).toBeCloseTo(
      minTs + 2.5 * day,
      0
    );

    const reset = zoomChartWindow({
      currentWindow: zoomed,
      minTs,
      maxTs,
      factor: 0.4,
      anchorFrac: 0.5,
    });
    expect(reset).toBeNull();
  });

  it('clamps max zoom and pan strictly inside [minTs, maxTs]', () => {
    const shortMax = minTs + 60 * 60 * 1000; // 1h
    const overZoomed = zoomChartWindow({
      currentWindow: null,
      minTs,
      maxTs: shortMax,
      factor: 1000,
      anchorFrac: 0.5,
    });
    expect(overZoomed).not.toBeNull();
    expect(overZoomed!.endTs - overZoomed!.startTs).toBe(MIN_CHART_WINDOW_MS);

    const clamped = clampChartWindow(
      { startTs: minTs - day, endTs: minTs + day },
      minTs,
      maxTs
    );
    expect(clamped.startTs).toBe(minTs);
    expect(clamped.endTs).toBe(minTs + 2 * day);

    const pannedRight = panChartWindow({
      currentWindow: { startTs: maxTs - 2 * day, endTs: maxTs },
      minTs,
      maxTs,
      deltaFrac: 0.8,
    });
    expect(pannedRight.startTs).toBe(maxTs - 2 * day);
    expect(pannedRight.endTs).toBe(maxTs);
  });

  it('auto-scales visible Y max including carried baseline score', () => {
    const series: ScoreChartPoint[] = [
      {
        timestamp: minTs,
        activeTeamId: 'team_a',
        scores: { team_a: 10, team_b: 0 },
        kind: 'tile',
        delta: 10,
        tileId: 'T1',
        tileName: 'Tile 1',
        tileIconStamp: null,
        isBonusTile: false,
        players: ['Alice'],
        reason: null,
      },
      {
        timestamp: minTs + 2 * day,
        activeTeamId: 'team_b',
        scores: { team_a: 10, team_b: 25 },
        kind: 'tile',
        delta: 25,
        tileId: 'T2',
        tileName: 'Tile 2',
        tileIconStamp: null,
        isBonusTile: false,
        players: ['Bob'],
        reason: null,
      },
      {
        timestamp: maxTs,
        activeTeamId: 'team_a',
        scores: { team_a: 200, team_b: 25 },
        kind: 'tile',
        delta: 190,
        tileId: 'T3',
        tileName: 'Tile 3',
        tileIconStamp: null,
        isBonusTile: false,
        players: ['Alice'],
        reason: null,
      },
    ];

    expect(computeVisibleMaxScore(series, ['team_a', 'team_b'], minTs + day, minTs + 3 * day)).toBe(25);
    expect(computeVisibleMaxScore(series, ['team_a'], minTs + day, minTs + 3 * day)).toBe(10);
    expect(computeVisibleMaxScore(series, ['team_a', 'team_b'], minTs, maxTs)).toBe(200);
  });

  it('supports 2D Y-axis zoom, pan, and clamping inside [0, fullMaxVal]', () => {
    const zoomed = zoomChartYWindow({
      currentWindow: null,
      fullMaxVal: 100,
      factor: 2,
      anchorFracFromBottom: 0.4,
    });
    expect(zoomed).not.toBeNull();
    expect(zoomed!.maxVal - zoomed!.minVal).toBeCloseTo(50, 5);
    expect(zoomed!.minVal + 50 * 0.4).toBeCloseTo(40, 5);

    const pannedUp = panChartYWindow({
      currentWindow: zoomed!,
      fullMaxVal: 100,
      deltaFrac: 2,
    });
    expect(pannedUp.maxVal).toBe(100);
    expect(pannedUp.minVal).toBe(50);

    const clampedLow = clampChartYWindow({ minVal: -20, maxVal: 30 }, 100);
    expect(clampedLow).toEqual({ minVal: 0, maxVal: 50 });

    const reset = zoomChartYWindow({
      currentWindow: zoomed,
      fullMaxVal: 100,
      factor: 0.3,
    });
    expect(reset).toBeNull();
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
