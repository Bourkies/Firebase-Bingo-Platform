"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.clearOsrsWikiLookupCache = clearOsrsWikiLookupCache;
exports.parseOsrsWikiFileTitle = parseOsrsWikiFileTitle;
exports.lookupOsrsWikiIconCore = lookupOsrsWikiIconCore;
const WIKI_API_BASE = 'https://oldschool.runescape.wiki/api.php';
const WIKI_USER_AGENT = 'AUOSRS-Bingo-Platform/2.0 (https://bingo.auosrs-stats.com)';
const ALLOWED_WIKI_HOSTS = new Set(['oldschool.runescape.wiki', 'www.oldschool.runescape.wiki']);
const ALLOWED_THUMB_WIDTHS = new Set([96, 160, 240]);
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
function normalizeThumbWidth(raw) {
    if (typeof raw === 'number' && ALLOWED_THUMB_WIDTHS.has(raw)) {
        return raw;
    }
    return 160;
}
/**
 * Strictly parses an OSRS Wiki `File:...` title or URL.
 * Rejects non-wiki hosts and arbitrary paths (SSRF-safe).
 */
function parseOsrsWikiFileTitle(raw) {
    const trimmed = raw.trim();
    if (!trimmed || trimmed.length > 500)
        return null;
    if (/^file:/i.test(trimmed)) {
        const clean = trimmed.replace(/\s+/g, '_');
        return clean.length > 5 ? clean : null;
    }
    let parsed;
    try {
        parsed = new URL(trimmed);
    }
    catch {
        return null;
    }
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:')
        return null;
    if (!ALLOWED_WIKI_HOSTS.has(parsed.hostname.toLowerCase()))
        return null;
    const match = /^\/w\/(File:[^?#]+)$/i.exec(parsed.pathname);
    if (!match)
        return null;
    try {
        return decodeURIComponent(match[1]).replace(/\s+/g, '_');
    }
    catch {
        return null;
    }
}
function isSafeHttpsUrl(raw) {
    return typeof raw === 'string' && raw.startsWith('https://');
}
/**
 * SSRF-safe, polite OSRS Wiki icon lookup core (search & File: thumbnail scaling).
 * Always hits strictly `https://oldschool.runescape.wiki/api.php` with an identifying User-Agent.
 */
async function lookupOsrsWikiIconCore(input, fetchImpl = fetch, options) {
    if (input.mode === 'search') {
        const query = typeof input.query === 'string' ? input.query.trim() : '';
        if (query.length < 2 || query.length > 80) {
            return {
                mode: 'search',
                items: [],
                file: null,
                cached: false,
                error: 'Enter 2 to 80 characters to search the OSRS Wiki.',
            };
        }
        const cacheKey = `search:${query.toLowerCase()}`;
        if (!options?.bypassCache) {
            const hit = getCached(cacheKey);
            if (hit)
                return hit;
        }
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
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
        try {
            const res = await fetchImpl(`${WIKI_API_BASE}?${qs.toString()}`, {
                method: 'GET',
                headers: {
                    Accept: 'application/json',
                    'User-Agent': WIKI_USER_AGENT,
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
            const pages = Object.values(data?.query?.pages || {})
                .sort((a, b) => (a.index ?? 999) - (b.index ?? 999));
            const items = [];
            for (const page of pages) {
                const thumbUrl = page.thumbnail?.source || page.original?.source;
                if (!page.title || !isSafeHttpsUrl(thumbUrl))
                    continue;
                items.push({
                    title: page.title,
                    thumbUrl,
                    originalUrl: isSafeHttpsUrl(page.original?.source) ? page.original.source : null,
                    width: typeof page.thumbnail?.width === 'number' ? page.thumbnail.width : null,
                    height: typeof page.thumbnail?.height === 'number' ? page.thumbnail.height : null,
                });
            }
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
    const thumbWidth = normalizeThumbWidth(input.width);
    const cacheKey = `file:${title.toLowerCase()}:${thumbWidth}`;
    if (!options?.bypassCache) {
        const hit = getCached(cacheKey);
        if (hit)
            return hit;
    }
    const qs = new URLSearchParams({
        action: 'query',
        titles: title,
        prop: 'imageinfo',
        iiprop: 'url|size',
        iiurlwidth: String(thumbWidth),
        format: 'json',
    });
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
    try {
        const res = await fetchImpl(`${WIKI_API_BASE}?${qs.toString()}`, {
            method: 'GET',
            headers: {
                Accept: 'application/json',
                'User-Agent': WIKI_USER_AGENT,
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
        const page = Object.values(data?.query?.pages || {})[0];
        const info = page?.imageinfo?.[0];
        if (!info || !isSafeHttpsUrl(info.url)) {
            return {
                mode: 'file',
                items: [],
                file: null,
                cached: false,
                error: 'File was not found on the OSRS Wiki.',
            };
        }
        const scaledUrl = isSafeHttpsUrl(info.thumburl) ? info.thumburl : info.url;
        const cleanLabel = title
            .replace(/^File:/i, '')
            .replace(/_/g, ' ')
            .replace(/\.[a-z0-9]+$/i, '');
        const result = {
            mode: 'file',
            items: [],
            file: {
                title,
                label: cleanLabel,
                thumbUrl: scaledUrl,
                originalUrl: info.url,
                width: typeof info.width === 'number' ? info.width : 0,
                height: typeof info.height === 'number' ? info.height : 0,
                thumbWidth: typeof info.thumbwidth === 'number' ? info.thumbwidth : info.width ?? 0,
                thumbHeight: typeof info.thumbheight === 'number' ? info.thumbheight : info.height ?? 0,
                sizeBytes: typeof info.size === 'number' ? info.size : 0,
            },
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