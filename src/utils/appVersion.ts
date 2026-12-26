export interface AppBuildInfo {
  version: string;
  buildDateIso: string;
  gitSha: string;
  formattedDate: string;
  tooltip: string;
}

/**
 * Computes `major.minor.(basePatch + commitsSinceVersionChange)` from a semver base string.
 */
export function computeAppVersion(
  baseVersion: string,
  commitsSinceVersionChange: number
): string {
  const cleaned = baseVersion.trim().replace(/^v/i, '');
  const match = /^(\d+)\.(\d+)\.(\d+)/.exec(cleaned);
  if (!match) return '2.0.0';

  const major = Number(match[1]);
  const minor = Number(match[2]);
  const basePatch = Number(match[3]);
  const extra =
    Number.isFinite(commitsSinceVersionChange) && commitsSinceVersionChange > 0
      ? Math.floor(commitsSinceVersionChange)
      : 0;

  return `${major}.${minor}.${basePatch + extra}`;
}

/**
 * Formats an ISO build timestamp as a concise day-month-year label (e.g., `26 Dec 2026`).
 */
export function formatBuildDate(isoDate: string): string {
  if (!isoDate || !isoDate.trim()) return '';
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) return '';

  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(parsed);
}

/**
 * Formats a hover tooltip describing the deployed build version, optional short SHA, and timestamp.
 */
export function formatBuildTooltip(params: {
  version: string;
  buildDateIso: string;
  gitSha?: string;
}): string {
  const sha = params.gitSha?.trim() || '';
  const versionPart = sha
    ? `Build v${params.version} (${sha})`
    : `Build v${params.version}`;

  if (!params.buildDateIso || !params.buildDateIso.trim()) return versionPart;
  const parsed = new Date(params.buildDateIso);
  if (Number.isNaN(parsed.getTime())) return versionPart;

  const dateTime = new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(parsed);

  return `${versionPart} · ${dateTime}`;
}

/**
 * Reads Vite build-time metadata globals safely (also works when undefined in unit tests).
 */
export function getAppBuildInfo(): AppBuildInfo {
  const version = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '2.0.1';
  const buildDateIso = typeof __BUILD_DATE__ !== 'undefined' ? __BUILD_DATE__ : '';
  const gitSha = typeof __GIT_SHA__ !== 'undefined' ? __GIT_SHA__ : '';

  return {
    version,
    buildDateIso,
    gitSha,
    formattedDate: formatBuildDate(buildDateIso),
    tooltip: formatBuildTooltip({ version, buildDateIso, gitSha }),
  };
}
