import { describe, it, expect } from 'vitest';
import {
  formatSmartActivityTimestamp,
  getPlayerAvatarColor,
} from '../src/utils/activityTime';

describe('activityTime utilities', () => {
  const now = new Date(2026, 11, 28, 18, 0, 0).getTime();
  const min = 60_000;
  const hour = 60 * min;

  it('returns empty string for invalid or non-positive timestamps', () => {
    expect(formatSmartActivityTimestamp(0, now)).toBe('');
    expect(formatSmartActivityTimestamp(-5000, now)).toBe('');
    expect(formatSmartActivityTimestamp(Number.NaN, now)).toBe('');
  });

  it('formats hybrid relative buckets accurately under 24 hours and short date at >= 24 hours', () => {
    expect(formatSmartActivityTimestamp(now - 20_000, now)).toBe('Just now');
    expect(formatSmartActivityTimestamp(now + 5_000, now)).toBe('Just now'); // future clock skew clamped
    expect(formatSmartActivityTimestamp(now - 1 * min, now)).toBe('1m ago');
    expect(formatSmartActivityTimestamp(now - 59 * min, now)).toBe('59m ago');
    expect(formatSmartActivityTimestamp(now - 1 * hour, now)).toBe('1h ago');
    expect(formatSmartActivityTimestamp(now - (1 * hour + 20 * min), now)).toBe('1h 20m ago');
    expect(formatSmartActivityTimestamp(now - (5 * hour + 59 * min), now)).toBe('5h 59m ago');
    expect(formatSmartActivityTimestamp(now - 6 * hour, now)).toBe('6h ago');
    expect(formatSmartActivityTimestamp(now - (6 * hour + 45 * min), now)).toBe('6h ago');
    expect(formatSmartActivityTimestamp(now - 23 * hour, now)).toBe('23h ago');

    const older = formatSmartActivityTimestamp(now - 24 * hour, now, 'en-AU');
    expect(older).not.toMatch(/ago$/i);
    expect(older).toMatch(/27/);
    expect(older).toMatch(/Dec/i);
  });

  it('returns deterministic palette colors for player avatar fallback dots', () => {
    const a1 = getPlayerAvatarColor('Chickenspree');
    const a2 = getPlayerAvatarColor('Chickenspree');
    const trimmed = getPlayerAvatarColor('  Chickenspree  ');
    expect(a1).toBe(a2);
    expect(a1).toBe(trimmed);
    expect(a1).toMatch(/^#[0-9a-f]{6}$/i);
    expect(getPlayerAvatarColor('')).toMatch(/^#[0-9a-f]{6}$/i);
  });
});
