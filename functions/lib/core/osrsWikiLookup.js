"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.parseOsrsWikiFileTitle = void 0;
exports.clearOsrsWikiLookupCache = clearOsrsWikiLookupCache;
exports.lookupOsrsWikiIconCore = lookupOsrsWikiIconCore;
const osrsWiki_1 = require("../shared/osrsWiki");
Object.defineProperty(exports, "parseOsrsWikiFileTitle", { enumerable: true, get: function () { return osrsWiki_1.parseOsrsWikiFileTitle; } });
const FETCH_TIMEOUT_MS = 7000;
const CACHE_TTL_MS = 30 * 60 * 1000;
const MAX_CACHE_ENTRIES = 250;
const memoryCache = new Map();
function clearOsrsWikiLookupCache() {
    memoryCache.clear();
}
function getCached(key) {
    const entry = memoryCache.get(key);
    if (!entry)
        return null;
    if (Date.now() > entry.expiresAt) {
        memoryCache.delete(key);
        return null;
    }
    return { ...entry.result, cached: true };
}
function setCached(key, result) {
    if (memoryCache.size >= MAX_CACHE_ENTRIES) {
        const oldestKey = memoryCache.keys().next().value;
        if (oldestKey)
            memoryCache.delete(oldestKey);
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
async function lookupOsrsWikiIconCore(input, fetchImpl = fetch, options) {
    if (input.mode === 'search') {
        const validated = (0, osrsWiki_1.validateOsrsWikiSearchQuery)(input.query);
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
            if (hit)
                return hit;
        }
        const qs = (0, osrsWiki_1.buildOsrsWikiSearchParams)(query);
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
        try {
            const res = await fetchImpl(`${osrsWiki_1.OSRS_WIKI_API_BASE}?${qs.toString()}`, {
                method: 'GET',
                headers: {
                    Accept: 'application/json',
                    'User-Agent': osrsWiki_1.OSRS_WIKI_USER_AGENT,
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
            const data = (await res.json());
            const items = (0, osrsWiki_1.mapMediaWikiSearchResponse)(data);
            const result = {
                mode: 'search',
                items,
                file: null,
                cached: false,
                error: null,
            };
            setCached(cacheKey, result);
            return result;
        }
        catch {
            return {
                mode: 'search',
                items: [],
                file: null,
                cached: false,
                error: 'Could not reach the OSRS Wiki right now.',
            };
        }
        finally {
            clearTimeout(timer);
        }
    }
    // mode === 'file'
    const rawTitle = typeof input.urlOrTitle === 'string' ? input.urlOrTitle : '';
    const title = (0, osrsWiki_1.parseOsrsWikiFileTitle)(rawTitle);
    if (!title) {
        return {
            mode: 'file',
            items: [],
            file: null,
            cached: false,
            error: 'Enter a valid OSRS Wiki File: URL or "File:Item_name.png".',
        };
    }
    const thumbWidth = (0, osrsWiki_1.normalizeOsrsWikiThumbWidth)(input.width);
    const cacheKey = `file:${title.toLowerCase()}:${thumbWidth}`;
    if (!options?.bypassCache) {
        const hit = getCached(cacheKey);
        if (hit)
            return hit;
    }
    const qs = (0, osrsWiki_1.buildOsrsWikiFileParams)(title, thumbWidth);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
    try {
        const res = await fetchImpl(`${osrsWiki_1.OSRS_WIKI_API_BASE}?${qs.toString()}`, {
            method: 'GET',
            headers: {
                Accept: 'application/json',
                'User-Agent': osrsWiki_1.OSRS_WIKI_USER_AGENT,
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
        const data = (await res.json());
        const file = (0, osrsWiki_1.mapMediaWikiFileResponse)(title, data);
        if (!file) {
            return {
                mode: 'file',
                items: [],
                file: null,
                cached: false,
                error: 'File was not found on the OSRS Wiki.',
            };
        }
        const result = {
            mode: 'file',
            items: [],
            file,
            cached: false,
            error: null,
        };
        setCached(cacheKey, result);
        return result;
    }
    catch {
        return {
            mode: 'file',
            items: [],
            file: null,
            cached: false,
            error: 'Could not reach the OSRS Wiki right now.',
        };
    }
    finally {
        clearTimeout(timer);
    }
}
//# sourceMappingURL=osrsWikiLookup.js.map