const PLAYER_AVATAR_COLORS = [
  '#ef4444',
  '#3b82f6',
  '#10b981',
  '#f59e0b',
  '#8b5cf6',
  '#ec4899',
  '#06b6d4',
  '#f97316',
] as const;

/**
 * Formats an activity feed completion timestamp using compact hybrid buckets:
 * - `< 1 min`: `Just now`
 * - `1–59 min`: `Xm ago`
 * - `1h–5h 59m` (`< 6h`): `Xh Ym ago` (or `Xh ago` when minutes are 0)
 * - `6h–23h 59m` (`< 24h`): `Xh ago`
 * - `>= 24h`: short localized date & time (e.g. `27 Dec, 12:53 pm`)
 */
export function formatSmartActivityTimestamp(
  timestampMs: number,
  nowMs: number = Date.now(),
  locale?: string
): string {
  if (!Number.isFinite(timestampMs) || timestampMs <= 0) {
    return '';
  }
  const safeNow = Number.isFinite(nowMs) ? nowMs : Date.now();
  const diffMs = Math.max(0, safeNow - timestampMs);
  const ageMinutes = diffMs / 60_000;

  if (ageMinutes < 1) {
    return 'Just now';
  }
  if (ageMinutes < 60) {
    return `${Math.floor(ageMinutes)}m ago`;
  }
  if (ageMinutes < 360) {
    const hours = Math.floor(ageMinutes / 60);
    const minutes = Math.floor(ageMinutes % 60);
    return minutes > 0 ? `${hours}h ${minutes}m ago` : `${hours}h ago`;
  }
  if (ageMinutes < 1440) {
    return `${Math.floor(ageMinutes / 60)}h ago`;
  }

  return new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(timestampMs));
}

/**
 * Returns a deterministic high-contrast avatar background color for fallback initials.
 */
export function getPlayerAvatarColor(name: string): string {
  const input = (name || '?').trim();
  let hash = 0;
  for (let i = 0; i < input.length; i += 1) {
    hash = (hash * 31 + input.charCodeAt(i)) >>> 0;
  }
  return PLAYER_AVATAR_COLORS[hash % PLAYER_AVATAR_COLORS.length];
}
