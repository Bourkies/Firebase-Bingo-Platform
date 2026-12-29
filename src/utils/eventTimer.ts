import type { EventStatus } from '@/types';

export type EventTimerPhase = 'pre' | 'live' | 'ended';

export interface ResolvedEventTimer {
  phase: EventTimerPhase;
  /** Compact 2-unit label (e.g. `Starts 31d 5h`, `Ends 15h 43m`, `Ended`). */
  label: string;
  /** Full exact heading for the mobile drawer card. */
  drawerHeading: string;
  /** Multi-line hover/focus tooltip with exact countdown and local window dates. */
  tooltip: string;
  startFormatted: string | null;
  endFormatted: string | null;
}

export interface EventTimerParams {
  startTime?: number | null;
  endTime?: number | null;
  status?: EventStatus | null;
  nowMs: number;
  locale?: string;
}

function isValidTimestamp(value: number | null | undefined): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

/**
 * 2-unit smart countdown format:
 * - >= 24h: `${d}d ${h}h`
 * - 1h..24h: `${h}h ${m}m`
 * - < 1h: `${m}m ${s}s`
 */
export function formatSmartCountdown(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const d = Math.floor(totalSec / 86400);
  const h = Math.floor((totalSec % 86400) / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (d >= 1) return `${d}d ${h}h`;
  if (h >= 1) return `${h}h ${m}m`;
  return `${m}m ${s}s`;
}

/**
 * Full exact countdown format for hover tooltips and the mobile drawer card.
 */
export function formatExactCountdown(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const d = Math.floor(totalSec / 86400);
  const h = Math.floor((totalSec % 86400) / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (d >= 1) return `${d}d ${h}h ${m}m ${s}s`;
  if (h >= 1) return `${h}h ${m}m ${s}s`;
  return `${m}m ${s}s`;
}

export function formatEventWindowDate(ms: number, locale?: string): string {
  return new Intl.DateTimeFormat(locale, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(ms));
}

export function shouldTickEventTimer(params: Omit<EventTimerParams, 'locale'>): boolean {
  const { startTime, endTime, status, nowMs } = params;
  if (status === 'archived') return false;
  if (isValidTimestamp(startTime) && nowMs < startTime) return true;
  if (isValidTimestamp(endTime) && nowMs < endTime) return true;
  return false;
}

export function resolveEventTimer(params: EventTimerParams): ResolvedEventTimer | null {
  const { startTime, endTime, status, nowMs, locale } = params;
  if (status === 'archived') return null;

  const hasStart = isValidTimestamp(startTime);
  const hasEnd = isValidTimestamp(endTime);
  if (!hasStart && !hasEnd) return null;

  const startFormatted = hasStart ? formatEventWindowDate(startTime, locale) : null;
  const endFormatted = hasEnd ? formatEventWindowDate(endTime, locale) : null;

  const dateLines: string[] = [];
  if (startFormatted) dateLines.push(`Starts: ${startFormatted}`);
  if (endFormatted) dateLines.push(`Ends: ${endFormatted}`);

  if (hasStart && nowMs < startTime) {
    const remain = startTime - nowMs;
    const exact = formatExactCountdown(remain);
    return {
      phase: 'pre',
      label: `Starts ${formatSmartCountdown(remain)}`,
      drawerHeading: `Starts in ${exact}`,
      tooltip: [`Exact: ${exact}`, ...dateLines].join('\n'),
      startFormatted,
      endFormatted,
    };
  }

  if (hasEnd && nowMs < endTime) {
    const remain = endTime - nowMs;
    const exact = formatExactCountdown(remain);
    return {
      phase: 'live',
      label: `Ends ${formatSmartCountdown(remain)}`,
      drawerHeading: `Ends in ${exact}`,
      tooltip: [`Exact: ${exact}`, ...dateLines].join('\n'),
      startFormatted,
      endFormatted,
    };
  }

  if (hasEnd && nowMs >= endTime) {
    return {
      phase: 'ended',
      label: 'Ended',
      drawerHeading: 'Event Window Ended',
      tooltip: ['Event window has ended', ...dateLines].join('\n'),
      startFormatted,
      endFormatted,
    };
  }

  return null;
}
