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
} from '../shared/osrsWiki';

export {
  parseOsrsWikiFileTitle,
  type LookupOsrsWikiIconInput,
  type LookupOsrsWikiIconResult,
  type OsrsWikiFileResult,
  type OsrsWikiSearchItem,
};

const FETCH_TIMEOUT_MS = 7000;
const CACHE_TTL_MS = 30 * 60 * 1000;
const MAX_CACHE_ENTRIES = 250;

interface CacheEntry {
  expiresAt: number;
  result: LookupOsrsWikiIconResult;
}

const memoryCache = new Map<string, CacheEntry>();

export function clearOsrsWikiLookupCache(): void {
  memoryCache.clear();
}

function getCached(key: string): LookupOsrsWikiIconResult | null {
  const entry = memoryCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    memoryCache.delete(key);
    return null;
  }
  return { ...entry.result, cached: true };
}

function setCached(key: string, result: LookupOsrsWikiIconResult): void {
  if (memoryCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = memoryCache.keys().next().value;
    if (oldestKey) memoryCache.delete(oldestKey);
  }
  memoryCache.set(key, {
    expiresAt: Date.now() + CACHE_TTL_MS,
    result,
  });
}

/**
 * SSRF-safe, polite OSRS Wiki icon lookup core (search & File: thumbnail scaling).
 * Always hits strictly `https://oldschool.runescape.wiki/api.php` with an identifying User-Agent.
 */
export async function lookupOsrsWikiIconCore(
  input: LookupOsrsWikiIconInput,
  fetchImpl: typeof fetch = fetch,
  options?: { bypassCache?: boolean }
): Promise<LookupOsrsWikiIconResult> {
  if (input.mode === 'search') {
    const validated = validateOsrsWikiSearchQuery(input.query);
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
    if (!options?.bypassCache) {
      const hit = getCached(cacheKey);
      if (hit) return hit;
    }

    const qs = buildOsrsWikiSearchParams(query);

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

    try {
      const res = await fetchImpl(`${OSRS_WIKI_API_BASE}?${qs.toString()}`, {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          'User-Agent': OSRS_WIKI_USER_AGENT,
        },
        signal: controller.signal,
      });

      if (!res.ok) {
        return {
          mode: 'search',
          items: [],
          file: null,
          cached: false,
          error: `OSRS Wiki returned HTTP ${res.status}. Please try again shortly.`,
        };
      }

      const data = (await res.json()) as MediaWikiResponse;
      const items = mapMediaWikiSearchResponse(data);

      const result: LookupOsrsWikiIconResult = {
        mode: 'search',
        items,
        file: null,
        cached: false,
        error: null,
      };
      setCached(cacheKey, result);
      return result;
    } catch {
      return {
        mode: 'search',
        items: [],
        file: null,
        cached: false,
        error: 'Could not reach the OSRS Wiki right now.',
      };
    } finally {
      clearTimeout(timer);
    }
  }

  // mode === 'file'
  const rawTitle = typeof input.urlOrTitle === 'string' ? input.urlOrTitle : '';
  const title = parseOsrsWikiFileTitle(rawTitle);
  if (!title) {
    return {
      mode: 'file',
      items: [],
      file: null,
      cached: false,
      error: 'Enter a valid OSRS Wiki File: URL or "File:Item_name.png".',
    };
  }

  const thumbWidth = normalizeOsrsWikiThumbWidth(input.width);
  const cacheKey = `file:${title.toLowerCase()}:${thumbWidth}`;
  if (!options?.bypassCache) {
    const hit = getCached(cacheKey);
    if (hit) return hit;
  }

  const qs = buildOsrsWikiFileParams(title, thumbWidth);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

  try {
    const res = await fetchImpl(`${OSRS_WIKI_API_BASE}?${qs.toString()}`, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        'User-Agent': OSRS_WIKI_USER_AGENT,
      },
      signal: controller.signal,
    });

    if (!res.ok) {
      return {
        mode: 'file',
        items: [],
        file: null,
        cached: false,
        error: `OSRS Wiki returned HTTP ${res.status}. Please try again shortly.`,
      };
    }

    const data = (await res.json()) as MediaWikiResponse;
    const file = mapMediaWikiFileResponse(title, data);

    if (!file) {
      return {
        mode: 'file',
        items: [],
        file: null,
        cached: false,
        error: 'File was not found on the OSRS Wiki.',
      };
    }

    const result: LookupOsrsWikiIconResult = {
      mode: 'file',
      items: [],
      file,
      cached: false,
      error: null,
    };
    setCached(cacheKey, result);
    return result;
  } catch {
    return {
      mode: 'file',
      items: [],
      file: null,
      cached: false,
      error: 'Could not reach the OSRS Wiki right now.',
    };
  } finally {
    clearTimeout(timer);
  }
}
