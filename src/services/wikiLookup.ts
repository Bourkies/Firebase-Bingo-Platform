import { httpsCallable } from 'firebase/functions';
import {
  OSRS_WIKI_API_BASE,
  OSRS_WIKI_USER_AGENT,
  buildOsrsWikiFileParams,
  buildOsrsWikiSearchParams,
  mapMediaWikiFileResponse,
  mapMediaWikiSearchResponse,
  normalizeOsrsWikiThumbWidth,
  parseOsrsWikiFileTitle,
  validateOsrsWikiSearchQuery,
  type LookupOsrsWikiIconInput,
  type LookupOsrsWikiIconResult,
  type MediaWikiResponse,
  type OsrsWikiFileResult,
  type OsrsWikiSearchItem,
} from '../../functions/src/shared/osrsWiki';
import { functions } from './firebase';
import {
  inspectPostimgUrl,
  resolveBoardImageUrl,
  type ResolveBoardImageUrlResponse,
} from './imageResolver';
import { sanitizeTileIconUrl } from '../utils/tileIconStamp';

export type WikiSearchItem = OsrsWikiSearchItem;
export type WikiFileResult = OsrsWikiFileResult;
export type WikiLookupResponse = LookupOsrsWikiIconResult;

const CLIENT_CACHE_KEY = 'bingo_osrs_wiki_icon_cache_v1';
const CLIENT_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const MAX_CLIENT_CACHE_ENTRIES = 100;
const CLIENT_COOLDOWN_MS = 1000;

interface StoredCacheMap {
  [key: string]: {
    expiresAt: number;
    data: WikiLookupResponse;
  };
}

export interface KeyValueStorageLike {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
}

export interface WikiLookupClientDeps {
  callLookup?: (input: LookupOsrsWikiIconInput) => Promise<WikiLookupResponse>;
  fetchImpl?: typeof fetch;
  storage?: KeyValueStorageLike | null;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
  resolveBoardImage?: (rawUrl: string) => Promise<ResolveBoardImageUrlResponse>;
}

export interface WikiLookupClient {
  searchOsrsWikiIcons: (rawQuery: string) => Promise<WikiLookupResponse>;
  resolveOsrsWikiFileIcon: (
    rawUrlOrTitle: string,
    width?: 96 | 160 | 240
  ) => Promise<WikiLookupResponse>;
  resolveDirectIconImageUrl: (
    rawUrl: string
  ) => Promise<{ url: string | null; usedLowRes: boolean; error: string | null }>;
}

function getDefaultStorage(): KeyValueStorageLike | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

async function defaultCallLookup(input: LookupOsrsWikiIconInput): Promise<WikiLookupResponse> {
  const callable = httpsCallable<LookupOsrsWikiIconInput, WikiLookupResponse>(
    functions,
    'lookupOsrsWikiIcon'
  );
  const response = await callable(input);
  return response.data;
}

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function createWikiLookupClient(deps?: WikiLookupClientDeps): WikiLookupClient {
  const callLookup = deps?.callLookup ?? defaultCallLookup;
  const fetchImpl = deps?.fetchImpl ?? fetch;
  const storage = deps && 'storage' in deps ? deps.storage ?? null : getDefaultStorage();
  const now = deps?.now ?? Date.now;
  const sleep = deps?.sleep ?? defaultSleep;
  const resolveBoardImage = deps?.resolveBoardImage ?? resolveBoardImageUrl;

  let lastRemoteFetchAt = 0;

  function loadClientCache(): StoredCacheMap {
    if (!storage) return {};
    try {
      const raw = storage.getItem(CLIENT_CACHE_KEY);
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
    if (now() > entry.expiresAt) return null;
    return { ...entry.data, cached: true };
  }

  function writeClientCache(key: string, data: WikiLookupResponse): void {
    if (!storage) return;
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
      map[key] = { expiresAt: now() + CLIENT_CACHE_TTL_MS, data };
      storage.setItem(CLIENT_CACHE_KEY, JSON.stringify(map));
    } catch {
      // Ignore storage quota or private browsing write failures
    }
  }

  async function waitForCooldown(): Promise<void> {
    const waitMs = CLIENT_COOLDOWN_MS - (now() - lastRemoteFetchAt);
    if (waitMs > 0) {
      await sleep(waitMs);
    }
    lastRemoteFetchAt = now();
  }

  async function fallbackCorsWikiSearch(query: string): Promise<WikiLookupResponse> {
    const qs = buildOsrsWikiSearchParams(query, { corsOrigin: true });
    const res = await fetchImpl(`${OSRS_WIKI_API_BASE}?${qs.toString()}`, {
      headers: {
        'Api-User-Agent': OSRS_WIKI_USER_AGENT,
      },
    });
    if (!res.ok) {
      return { mode: 'search', items: [], file: null, cached: false, error: `Wiki HTTP ${res.status}` };
    }
    const data = (await res.json()) as MediaWikiResponse;
    return {
      mode: 'search',
      items: mapMediaWikiSearchResponse(data),
      file: null,
      cached: false,
      error: null,
    };
  }

  async function fallbackCorsWikiFile(
    title: string,
    width: 96 | 160 | 240
  ): Promise<WikiLookupResponse> {
    const qs = buildOsrsWikiFileParams(title, width, { corsOrigin: true });
    const res = await fetchImpl(`${OSRS_WIKI_API_BASE}?${qs.toString()}`, {
      headers: {
        'Api-User-Agent': OSRS_WIKI_USER_AGENT,
      },
    });
    if (!res.ok) {
      return { mode: 'file', items: [], file: null, cached: false, error: `Wiki HTTP ${res.status}` };
    }
    const data = (await res.json()) as MediaWikiResponse;
    const file = mapMediaWikiFileResponse(title, data);
    if (!file) {
      return {
        mode: 'file',
        items: [],
        file: null,
        cached: false,
        error: 'File not found on OSRS Wiki.',
      };
    }
    return {
      mode: 'file',
      items: [],
      file,
      cached: false,
      error: null,
    };
  }

  return {
    async searchOsrsWikiIcons(rawQuery: string): Promise<WikiLookupResponse> {
      const validated = validateOsrsWikiSearchQuery(rawQuery);
      if (validated.error) {
        return {
          mode: 'search',
          items: [],
          file: null,
          cached: false,
          error: validated.error,
        };
      }
      const { query } = validated;

      const cacheKey = `search:${query.toLowerCase()}`;
      const cached = readClientCache(cacheKey);
      if (cached) return cached;

      await waitForCooldown();

      try {
        const data = await callLookup({ mode: 'search', query });
        if (data && !data.error) {
          writeClientCache(cacheKey, data);
        }
        return data;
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
    },

    async resolveOsrsWikiFileIcon(
      rawUrlOrTitle: string,
      width: 96 | 160 | 240 = 160
    ): Promise<WikiLookupResponse> {
      const title = parseOsrsWikiFileTitle(rawUrlOrTitle);
      if (!title) {
        return {
          mode: 'file',
          items: [],
          file: null,
          cached: false,
          error: 'Enter a valid OSRS Wiki File: URL or "File:Item_name.png".',
        };
      }

      const normalizedWidth = normalizeOsrsWikiThumbWidth(width);
      const cacheKey = `file:${title.toLowerCase()}:${normalizedWidth}`;
      const cached = readClientCache(cacheKey);
      if (cached) return cached;

      await waitForCooldown();

      try {
        const data = await callLookup({
          mode: 'file',
          urlOrTitle: title,
          width: normalizedWidth,
        });
        if (data && !data.error) {
          writeClientCache(cacheKey, data);
        }
        return data;
      } catch {
        try {
          const fallback = await fallbackCorsWikiFile(title, normalizedWidth);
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
    },

    async resolveDirectIconImageUrl(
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

      const res = await resolveBoardImage(clean);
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
    },
  };
}

const defaultWikiLookupClient = createWikiLookupClient();

/**
 * Searches OSRS Wiki items/bosses with localStorage caching + Cloud Function proxy (CORS fallback).
 */
export function searchOsrsWikiIcons(rawQuery: string): Promise<WikiLookupResponse> {
  return defaultWikiLookupClient.searchOsrsWikiIcons(rawQuery);
}

/**
 * Resolves an OSRS Wiki `File:` link into a scaled thumbnail URL with caching.
 */
export function resolveOsrsWikiFileIcon(
  rawUrlOrTitle: string,
  width: 96 | 160 | 240 = 160
): Promise<WikiLookupResponse> {
  return defaultWikiLookupClient.resolveOsrsWikiFileIcon(rawUrlOrTitle, width);
}

/**
 * Validates a direct/GIF/Postimg URL for a tile icon, preferring Postimg's lightweight `lowResUrl`.
 */
export function resolveDirectIconImageUrl(
  rawUrl: string
): Promise<{ url: string | null; usedLowRes: boolean; error: string | null }> {
  return defaultWikiLookupClient.resolveDirectIconImageUrl(rawUrl);
}
