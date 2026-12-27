export const OSRS_WIKI_API_BASE = 'https://oldschool.runescape.wiki/api.php';
export const OSRS_WIKI_USER_AGENT = 'AUOSRS-Bingo-Platform/2.0 (https://bingo.auosrs-stats.com)';
export const OSRS_WIKI_ALLOWED_HOSTS = new Set([
  'oldschool.runescape.wiki',
  'www.oldschool.runescape.wiki',
]);
export const OSRS_WIKI_ALLOWED_THUMB_WIDTHS = new Set([96, 160, 240]);
export const OSRS_WIKI_MIN_QUERY_LENGTH = 2;
export const OSRS_WIKI_MAX_QUERY_LENGTH = 80;
export const OSRS_WIKI_MAX_FILE_TITLE_LENGTH = 500;

export interface OsrsWikiSearchItem {
  title: string;
  thumbUrl: string;
  originalUrl: string | null;
  width: number | null;
  height: number | null;
}

export interface OsrsWikiFileResult {
  title: string;
  label: string;
  thumbUrl: string;
  originalUrl: string;
  width: number;
  height: number;
  thumbWidth: number;
  thumbHeight: number;
  sizeBytes: number;
}

export type LookupOsrsWikiIconInput =
  | { mode: 'search'; query?: string }
  | { mode: 'file'; urlOrTitle?: string; width?: number };

export interface LookupOsrsWikiIconResult {
  mode: 'search' | 'file';
  items: OsrsWikiSearchItem[];
  file: OsrsWikiFileResult | null;
  cached: boolean;
  error: string | null;
}

export interface MediaWikiPage {
  index?: number;
  title?: string;
  thumbnail?: { source?: string; width?: number; height?: number };
  original?: { source?: string };
  imageinfo?: Array<{
    url?: string;
    thumburl?: string;
    width?: number;
    height?: number;
    thumbwidth?: number;
    thumbheight?: number;
    size?: number;
  }>;
}

export interface MediaWikiResponse {
  query?: {
    pages?: Record<string, MediaWikiPage>;
  };
}

export function isSafeHttpsUrl(raw: unknown): raw is string {
  return typeof raw === 'string' && raw.startsWith('https://');
}

export function normalizeOsrsWikiThumbWidth(raw?: number): 96 | 160 | 240 {
  if (typeof raw === 'number' && OSRS_WIKI_ALLOWED_THUMB_WIDTHS.has(raw)) {
    return raw as 96 | 160 | 240;
  }
  return 160;
}

export function validateOsrsWikiSearchQuery(
  raw: unknown
): { query: string; error: null } | { query: ''; error: string } {
  const query = typeof raw === 'string' ? raw.trim() : '';
  if (query.length < OSRS_WIKI_MIN_QUERY_LENGTH || query.length > OSRS_WIKI_MAX_QUERY_LENGTH) {
    return {
      query: '',
      error: `Enter ${OSRS_WIKI_MIN_QUERY_LENGTH} to ${OSRS_WIKI_MAX_QUERY_LENGTH} characters to search the OSRS Wiki.`,
    };
  }
  return { query, error: null };
}

/**
 * Strictly parses an OSRS Wiki `File:...` title or URL.
 * Rejects non-wiki hosts, over-length strings, bare `File:` prefixes, and arbitrary paths (SSRF-safe).
 */
export function parseOsrsWikiFileTitle(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > OSRS_WIKI_MAX_FILE_TITLE_LENGTH) return null;

  if (/^file:/i.test(trimmed)) {
    const clean = trimmed.replace(/\s+/g, '_');
    return clean.length > 5 ? clean : null;
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
  if (!OSRS_WIKI_ALLOWED_HOSTS.has(parsed.hostname.toLowerCase())) return null;

  const match = /^\/w\/(File:[^?#]+)$/i.exec(parsed.pathname);
  if (!match) return null;

  try {
    const decoded = decodeURIComponent(match[1]).replace(/\s+/g, '_');
    return decoded.length > 5 ? decoded : null;
  } catch {
    return null;
  }
}

export function buildOsrsWikiSearchParams(
  query: string,
  options?: { corsOrigin?: boolean }
): URLSearchParams {
  const qs = new URLSearchParams({
    action: 'query',
    generator: 'prefixsearch',
    gpssearch: query,
    gpslimit: '10',
    prop: 'pageimages',
    piprop: 'thumbnail|original',
    pithumbsize: '160',
    format: 'json',
  });
  if (options?.corsOrigin) {
    qs.set('origin', '*');
  }
  return qs;
}

export function buildOsrsWikiFileParams(
  title: string,
  width: number,
  options?: { corsOrigin?: boolean }
): URLSearchParams {
  const qs = new URLSearchParams({
    action: 'query',
    titles: title,
    prop: 'imageinfo',
    iiprop: 'url|size',
    iiurlwidth: String(normalizeOsrsWikiThumbWidth(width)),
    format: 'json',
  });
  if (options?.corsOrigin) {
    qs.set('origin', '*');
  }
  return qs;
}

export function mapMediaWikiSearchResponse(data: MediaWikiResponse): OsrsWikiSearchItem[] {
  const pages = Object.values(data?.query?.pages || {}).sort(
    (a, b) => (a.index ?? 999) - (b.index ?? 999)
  );

  const items: OsrsWikiSearchItem[] = [];
  for (const page of pages) {
    const thumbUrl = page.thumbnail?.source || page.original?.source;
    if (!page.title || !isSafeHttpsUrl(thumbUrl)) continue;
    items.push({
      title: page.title,
      thumbUrl,
      originalUrl: isSafeHttpsUrl(page.original?.source) ? page.original.source : null,
      width: typeof page.thumbnail?.width === 'number' ? page.thumbnail.width : null,
      height: typeof page.thumbnail?.height === 'number' ? page.thumbnail.height : null,
    });
  }
  return items;
}

export function mapMediaWikiFileResponse(
  title: string,
  data: MediaWikiResponse
): OsrsWikiFileResult | null {
  const page = Object.values(data?.query?.pages || {})[0];
  const info = page?.imageinfo?.[0];

  if (!info || !isSafeHttpsUrl(info.url)) {
    return null;
  }

  const scaledUrl = isSafeHttpsUrl(info.thumburl) ? info.thumburl : info.url;
  const cleanLabel = title
    .replace(/^File:/i, '')
    .replace(/_/g, ' ')
    .replace(/\.[a-z0-9]+$/i, '');

  return {
    title,
    label: cleanLabel,
    thumbUrl: scaledUrl,
    originalUrl: info.url,
    width: typeof info.width === 'number' ? info.width : 0,
    height: typeof info.height === 'number' ? info.height : 0,
    thumbWidth: typeof info.thumbwidth === 'number' ? info.thumbwidth : info.width ?? 0,
    thumbHeight: typeof info.thumbheight === 'number' ? info.thumbheight : info.height ?? 0,
    sizeBytes: typeof info.size === 'number' ? info.size : 0,
  };
}
