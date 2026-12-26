import { describe, it, expect } from 'vitest';
import {
  computeAppVersion,
  formatBuildDate,
  formatBuildTooltip,
} from '../src/utils/appVersion';

describe('appVersion helpers (src/utils/appVersion.ts)', () => {
  it('increments the patch segment cleanly from the base package.json version', () => {
    expect(computeAppVersion('2.0.1', 0)).toBe('2.0.1');
    expect(computeAppVersion('2.0.1', 3)).toBe('2.0.4');
    expect(computeAppVersion('v2.1.0', 0)).toBe('2.1.0');
    expect(computeAppVersion('2.1.0', 5)).toBe('2.1.5');
    expect(computeAppVersion('2.0.1', -2)).toBe('2.0.1');
    expect(computeAppVersion('2.0.1', Number.NaN)).toBe('2.0.1');
    expect(computeAppVersion('not-a-version', 4)).toBe('2.0.0');
  });

  it('formats valid ISO build dates and returns empty string for invalid input', () => {
    expect(formatBuildDate('2026-12-26T04:15:00.000Z')).toMatch(/2026/);
    expect(formatBuildDate('')).toBe('');
    expect(formatBuildDate('invalid-date')).toBe('');
  });

  it('formats tooltip with optional git SHA and timestamp', () => {
    const withSha = formatBuildTooltip({
      version: '2.0.4',
      buildDateIso: '2026-12-26T04:15:00.000Z',
      gitSha: 'a1b2c3d',
    });
    expect(withSha).toContain('Build v2.0.4 (a1b2c3d) · ');
    expect(withSha).toMatch(/2026/);

    const withoutSha = formatBuildTooltip({
      version: '2.0.1',
      buildDateIso: '2026-12-26T04:15:00.000Z',
      gitSha: '',
    });
    expect(withoutSha).toContain('Build v2.0.1 · ');
    expect(withoutSha).not.toContain('()');
  });
});
