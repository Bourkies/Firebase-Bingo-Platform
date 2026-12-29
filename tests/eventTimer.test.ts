import { describe, expect, it } from 'vitest';
import {
  formatExactCountdown,
  formatSmartCountdown,
  resolveEventTimer,
  shouldTickEventTimer,
} from '../src/utils/eventTimer';

const SEC = 1000;
const MIN = 60 * SEC;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

describe('formatSmartCountdown', () => {
  it('formats >= 24h using days and hours only', () => {
    expect(formatSmartCountdown(31 * DAY + 5 * HOUR + 27 * MIN + 18 * SEC)).toBe('31d 5h');
    expect(formatSmartCountdown(DAY)).toBe('1d 0h');
  });

  it('formats 1h..24h using hours and minutes only', () => {
    expect(formatSmartCountdown(15 * HOUR + 43 * MIN + 22 * SEC)).toBe('15h 43m');
    expect(formatSmartCountdown(HOUR)).toBe('1h 0m');
  });

  it('formats < 1h using minutes and seconds', () => {
    expect(formatSmartCountdown(18 * MIN + 40 * SEC)).toBe('18m 40s');
    expect(formatSmartCountdown(0)).toBe('0m 0s');
    expect(formatSmartCountdown(-5000)).toBe('0m 0s');
  });
});

describe('formatExactCountdown', () => {
  it('includes all units down to seconds across boundaries', () => {
    expect(formatExactCountdown(31 * DAY + 5 * HOUR + 27 * MIN + 18 * SEC)).toBe(
      '31d 5h 27m 18s'
    );
    expect(formatExactCountdown(15 * HOUR + 43 * MIN + 22 * SEC)).toBe('15h 43m 22s');
    expect(formatExactCountdown(18 * MIN + 40 * SEC)).toBe('18m 40s');
    expect(formatExactCountdown(-1000)).toBe('0m 0s');
  });
});

describe('resolveEventTimer', () => {
  const baseNow = Date.UTC(2027, 0, 1, 12, 0, 0);

  it('returns null when event is archived', () => {
    expect(
      resolveEventTimer({
        startTime: baseNow + 2 * DAY,
        endTime: baseNow + 10 * DAY,
        status: 'archived',
        nowMs: baseNow,
        locale: 'en-AU',
      })
    ).toBeNull();
  });

  it('returns null when neither startTime nor endTime is set', () => {
    expect(
      resolveEventTimer({
        startTime: null,
        endTime: null,
        status: 'active',
        nowMs: baseNow,
        locale: 'en-AU',
      })
    ).toBeNull();
  });

  it('resolves pre-event timer with short 2-unit label and exact tooltip', () => {
    const startTime = baseNow + 31 * DAY + 5 * HOUR + 27 * MIN + 18 * SEC;
    const endTime = startTime + 7 * DAY;
    const res = resolveEventTimer({
      startTime,
      endTime,
      status: 'draft',
      nowMs: baseNow,
      locale: 'en-AU',
    });
    expect(res).not.toBeNull();
    expect(res?.phase).toBe('pre');
    expect(res?.label).toBe('Starts 31d 5h');
    expect(res?.drawerHeading).toBe('Starts in 31d 5h 27m 18s');
    expect(res?.tooltip).toContain('Exact: 31d 5h 27m 18s');
    expect(res?.tooltip).toContain('Starts: ');
    expect(res?.tooltip).toContain('Ends: ');
  });

  it('resolves live event timer staying in green live phase even under 6h', () => {
    const startTime = baseNow - 3 * DAY;
    const endTime = baseNow + 2 * HOUR + 14 * MIN + 33 * SEC;
    const res = resolveEventTimer({
      startTime,
      endTime,
      status: 'active',
      nowMs: baseNow,
      locale: 'en-AU',
    });
    expect(res?.phase).toBe('live');
    expect(res?.label).toBe('Ends 2h 14m');
    expect(res?.drawerHeading).toBe('Ends in 2h 14m 33s');
    expect(res?.tooltip).toContain('Exact: 2h 14m 33s');
  });

  it('resolves ended event window when past endTime', () => {
    const res = resolveEventTimer({
      startTime: baseNow - 10 * DAY,
      endTime: baseNow - 1 * HOUR,
      status: 'active',
      nowMs: baseNow,
      locale: 'en-AU',
    });
    expect(res?.phase).toBe('ended');
    expect(res?.label).toBe('Ended');
    expect(res?.drawerHeading).toBe('Event Window Ended');
    expect(res?.tooltip).toContain('Event window has ended');
  });

  it('returns null after startTime when no endTime is configured', () => {
    expect(
      resolveEventTimer({
        startTime: baseNow - 10 * MIN,
        endTime: null,
        status: 'active',
        nowMs: baseNow,
        locale: 'en-AU',
      })
    ).toBeNull();
  });
});

describe('shouldTickEventTimer', () => {
  const now = Date.UTC(2027, 0, 1, 12, 0, 0);

  it('returns false when archived, ended, or missing timestamps', () => {
    expect(shouldTickEventTimer({ startTime: now + DAY, status: 'archived', nowMs: now })).toBe(
      false
    );
    expect(
      shouldTickEventTimer({ startTime: now - 2 * DAY, endTime: now - DAY, status: 'active', nowMs: now })
    ).toBe(false);
    expect(shouldTickEventTimer({ status: 'active', nowMs: now })).toBe(false);
  });

  it('returns true when pre-event or live', () => {
    expect(shouldTickEventTimer({ startTime: now + HOUR, status: 'draft', nowMs: now })).toBe(true);
    expect(
      shouldTickEventTimer({ startTime: now - HOUR, endTime: now + HOUR, status: 'active', nowMs: now })
    ).toBe(true);
  });
});
