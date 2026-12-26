import { httpsCallable } from 'firebase/functions';
import { functions } from './firebase';
import { inspectPostimgUrl, resolveBoardImageUrl } from './imageResolver';
import { sanitizeTileIconUrl } from '../utils/tileIconStamp';

export interface WikiSearchItem {
  title: string;
  thumbUrl: string;
  originalUrl: string | null;
  width: number | null;
  height: number | null;
}

export interface WikiFileResult {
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

export interface WikiLookupResponse {
  mode: 'search' | 'file';
  items: WikiSearchItem[];
  file: WikiFileResult | null;
  cached: boolean;
  error: string | null;
}

const CLIENT_CACHE_KEY = 'bingo_osrs_wiki_icon_cache_v1';
const CLIENT_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const MAX_CLIENT_CACHE_ENTRIES = 100;
const CLIENT_COOLDOWN_MS = 1000;
const WIKI_API_BASE = 'https://oldschool.runescape.wiki/api.php';

let lastRemoteFetchAt = 0;

interface StoredCacheMap {
  [key: string]: {
    expiresAt: number;
    data: WikiLookupResponse;
  };
}

function loadClientCache(): StoredCacheMap {
  try {
    const raw = window.localStorage.getItem(CLIENT_CACHE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as StoredCacheMap)
      : {};
  } catch {
    return {};
  }
}

function readClientCache(key: string): WikiLookupResponse | null {
  const map = loadClientCache();
  const entry = map[key];
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) return null;
  return { ...entry.data, cached: true };
}

function writeClientCache(key: string, data: WikiLookupResponse): void {
  try {
    const map = loadClientCache();
    const keys = Object.keys(map);
    if (keys.length >= MAX_CLIENT_CACHE_ENTRIES) {
      keys
        .sort((a, b) => (map[a]?.expiresAt ?? 0) - (map[b]?.expiresAt ?? 0))
        .slice(0, keys.length - MAX_CLIENT_CACHE_ENTRIES + 1)
        .forEach((k) => {
          delete map[k];
        });
    }
    map[key] = { expiresAt: Date.now() + CLIENT_CACHE_TTL_MS, data };
    window.localStorage.setItem(CLIENT_CACHE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota or private browsing write failures
  }
}

function parseClientWikiFileTitle(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^file:/i.test(trimmed)) return trimmed.replace(/\s+/g, '_');
  try {
    const u = new URL(trimmed);
    if (u.hostname.toLowerCase() !== 'oldschool.runescape.wiki') return null;
    const match = /^\/w\/(File:[^?#]+)$/i.exec(u.pathname);
    if (!match) return null;
    return decodeURIComponent(match[1]).replace(/\s+/g, '_');
  } catch {
    return null;
  }
}

async function waitForCooldown(): Promise<void> {
  const waitMs = CLIENT_COOLDOWN_MS - (Date.now() - lastRemoteFetchAt);
  if (waitMs > 0) {
    await new Promise((resolve) => setTimeout(resolve, waitMs));
  }
  lastRemoteFetchAt = Date.now();
}

interface MediaWikiPage {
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

async function fallbackCorsWikiSearch(query: string): Promise<WikiLookupResponse> {
  const qs = new URLSearchParams({
    action: 'query',
    generator: 'prefixsearch',
    gpssearch: query,
    gpslimit: '10',
    prop: 'pageimages',
    piprop: 'thumbnail|original',
    pithumbsize: '160',
    format: 'json',
    origin: '*',
  });
  const res = await fetch(`${WIKI_API_BASE}?${qs.toString()}`, {
    headers: {
      'Api-User-Agent': 'AUOSRS-Bingo-Platform/2.0 (https://bingo.auosrs-stats.com)',
    },
  });
  if (!res.ok) {
    return { mode: 'search', items: [], file: null, cached: false, error: `Wiki HTTP ${res.status}` };
  }
  const data = (await res.json()) as { query?: { pages?: Record<string, MediaWikiPage> } };
  const items: WikiSearchItem[] = Object.values(data?.query?.pages || {})
    .sort((a, b) => (a.index ?? 999) - (b.index ?? 999))
    .map((p) => {
      const thumbUrl = p.thumbnail?.source || p.original?.source || '';
      if (!p.title || !thumbUrl.startsWith('https://')) return null;
      return {
        title: p.title,
        thumbUrl,
        originalUrl: p.original?.source?.startsWith('https://') ? p.original.source : null,
        width: typeof p.thumbnail?.width === 'number' ? p.thumbnail.width : null,
        height: typeof p.thumbnail?.height === 'number' ? p.thumbnail.height : null,
      };
    })
    .filter((v): v is WikiSearchItem => v !== null);
  return { mode: 'search', items, file: null, cached: false, error: null };
}

async function fallbackCorsWikiFile(urlOrTitle: string, width: number): Promise<WikiLookupResponse> {
  const title = parseClientWikiFileTitle(urlOrTitle);
  if (!title) {
    return {
      mode: 'file',
      items: [],
      file: null,
      cached: false,
      error: 'Enter a valid OSRS Wiki File: URL or "File:Item_name.png".',
    };
  }
  const qs = new URLSearchParams({
    action: 'query',
    titles: title,
    prop: 'imageinfo',
    iiprop: 'url|size',
    iiurlwidth: String(width),
    format: 'json',
    origin: '*',
  });
  const res = await fetch(`${WIKI_API_BASE}?${qs.toString()}`, {
    headers: {
      'Api-User-Agent': 'AUOSRS-Bingo-Platform/2.0 (https://bingo.auosrs-stats.com)',
    },
  });
  if (!res.ok) {
    return { mode: 'file', items: [], file: null, cached: false, error: `Wiki HTTP ${res.status}` };
  }
  const data = (await res.json()) as { query?: { pages?: Record<string, MediaWikiPage> } };
  const page = Object.values(data?.query?.pages || {})[0];
  const info = page?.imageinfo?.[0];
  if (!info || !info.url?.startsWith('https://')) {
    return { mode: 'file', items: [], file: null, cached: false, error: 'File not found on OSRS Wiki.' };
  }
  const cleanLabel = title
    .replace(/^File:/i, '')
    .replace(/_/g, ' ')
    .replace(/\.[a-z0-9]+$/i, '');
  return {
    mode: 'file',
    items: [],
    file: {
      title,
      label: cleanLabel,
      thumbUrl: info.thumburl?.startsWith('https://') ? info.thumburl : info.url,
      originalUrl: info.url,
      width: info.width ?? 0,
      height: info.height ?? 0,
      thumbWidth: info.thumbwidth ?? info.width ?? 0,
      thumbHeight: info.thumbheight ?? info.height ?? 0,
      sizeBytes: info.size ?? 0,
    },
    cached: false,
    error: null,
  };
}

/**
 * Searches OSRS Wiki items/bosses with localStorage caching + Cloud Function proxy (CORS fallback).
 */
export async function searchOsrsWikiIcons(rawQuery: string): Promise<WikiLookupResponse> {
  const query = rawQuery.trim();
  if (query.length < 2) {
    return { mode: 'search', items: [], file: null, cached: false, error: 'Type at least 2 characters to search.' };
  }

  const cacheKey = `search:${query.toLowerCase()}`;
  const cached = readClientCache(cacheKey);
  if (cached) return cached;

  await waitForCooldown();

  try {
    const callable = httpsCallable<
      { mode: 'search'; query: string },
      WikiLookupResponse
    >(functions, 'lookupOsrsWikiIcon');
    const response = await callable({ mode: 'search', query });
    if (response.data && !response.data.error) {
      writeClientCache(cacheKey, response.data);
    }
    return response.data;
  } catch {
    try {
      const fallback = await fallbackCorsWikiSearch(query);
      if (!fallback.error) writeClientCache(cacheKey, fallback);
      return fallback;
    } catch {
      return {
        mode: 'search',
        items: [],
        file: null,
        cached: false,
        error: 'Could not reach the OSRS Wiki right now.',
      };
    }
  }
}

/**
 * Resolves an OSRS Wiki `File:` link into a scaled thumbnail URL with caching.
 */
export async function resolveOsrsWikiFileIcon(
  rawUrlOrTitle: string,
  width: 96 | 160 | 240 = 160
): Promise<WikiLookupResponse> {
  const title = parseClientWikiFileTitle(rawUrlOrTitle);
  if (!title) {
    return {
      mode: 'file',
      items: [],
      file: null,
      cached: false,
      error: 'Enter a valid OSRS Wiki File: URL or "File:Item_name.png".',
    };
  }

  const cacheKey = `file:${title.toLowerCase()}:${width}`;
  const cached = readClientCache(cacheKey);
  if (cached) return cached;

  await waitForCooldown();

  try {
    const callable = httpsCallable<
      { mode: 'file'; urlOrTitle: string; width: number },
      WikiLookupResponse
    >(functions, 'lookupOsrsWikiIcon');
    const response = await callable({ mode: 'file', urlOrTitle: title, width });
    if (response.data && !response.data.error) {
      writeClientCache(cacheKey, response.data);
    }
    return response.data;
  } catch {
    try {
      const fallback = await fallbackCorsWikiFile(title, width);
      if (!fallback.error) writeClientCache(cacheKey, fallback);
      return fallback;
    } catch {
      return {
        mode: 'file',
        items: [],
        file: null,
        cached: false,
        error: 'Could not reach the OSRS Wiki right now.',
      };
    }
  }
}

/**
 * Validates a direct/GIF/Postimg URL for a tile icon, preferring Postimg's lightweight `lowResUrl`.
 */
export async function resolveDirectIconImageUrl(
  rawUrl: string
): Promise<{ url: string | null; usedLowRes: boolean; error: string | null }> {
  const clean = sanitizeTileIconUrl(rawUrl);
  if (!clean) {
    return { url: null, usedLowRes: false, error: 'Enter a valid https:// or http:// image URL.' };
  }

  const postimgInfo = inspectPostimgUrl(clean);
  if (!postimgInfo.isPostimg) {
    return { url: clean, usedLowRes: false, error: null };
  }

  const res = await resolveBoardImageUrl(clean);
  if (res.lowResUrl) {
    const safeLow = sanitizeTileIconUrl(res.lowResUrl);
    if (safeLow) return { url: safeLow, usedLowRes: true, error: null };
  }
  if (res.resolvedUrl) {
    const safeFull = sanitizeTileIconUrl(res.resolvedUrl);
    if (safeFull) return { url: safeFull, usedLowRes: false, error: null };
  }
  return {
    url: null,
    usedLowRes: false,
    error: res.error || 'Could not resolve this Postimg link.',
  };
}
