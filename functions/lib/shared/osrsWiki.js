"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.OSRS_WIKI_MAX_FILE_TITLE_LENGTH = exports.OSRS_WIKI_MAX_QUERY_LENGTH = exports.OSRS_WIKI_MIN_QUERY_LENGTH = exports.OSRS_WIKI_ALLOWED_THUMB_WIDTHS = exports.OSRS_WIKI_ALLOWED_HOSTS = exports.OSRS_WIKI_USER_AGENT = exports.OSRS_WIKI_API_BASE = void 0;
exports.isSafeHttpsUrl = isSafeHttpsUrl;
exports.normalizeOsrsWikiThumbWidth = normalizeOsrsWikiThumbWidth;
exports.validateOsrsWikiSearchQuery = validateOsrsWikiSearchQuery;
exports.parseOsrsWikiFileTitle = parseOsrsWikiFileTitle;
exports.buildOsrsWikiSearchParams = buildOsrsWikiSearchParams;
exports.buildOsrsWikiFileParams = buildOsrsWikiFileParams;
exports.mapMediaWikiSearchResponse = mapMediaWikiSearchResponse;
exports.mapMediaWikiFileResponse = mapMediaWikiFileResponse;
exports.OSRS_WIKI_API_BASE = 'https://oldschool.runescape.wiki/api.php';
exports.OSRS_WIKI_USER_AGENT = 'AUOSRS-Bingo-Platform/2.0 (https://bingo.auosrs-stats.com)';
exports.OSRS_WIKI_ALLOWED_HOSTS = new Set([
    'oldschool.runescape.wiki',
    'www.oldschool.runescape.wiki',
]);
exports.OSRS_WIKI_ALLOWED_THUMB_WIDTHS = new Set([96, 160, 240]);
exports.OSRS_WIKI_MIN_QUERY_LENGTH = 2;
exports.OSRS_WIKI_MAX_QUERY_LENGTH = 80;
exports.OSRS_WIKI_MAX_FILE_TITLE_LENGTH = 500;
function isSafeHttpsUrl(raw) {
    return typeof raw === 'string' && raw.startsWith('https://');
}
function normalizeOsrsWikiThumbWidth(raw) {
    if (typeof raw === 'number' && exports.OSRS_WIKI_ALLOWED_THUMB_WIDTHS.has(raw)) {
        return raw;
    }
    return 160;
}
function validateOsrsWikiSearchQuery(raw) {
    const query = typeof raw === 'string' ? raw.trim() : '';
    if (query.length < exports.OSRS_WIKI_MIN_QUERY_LENGTH || query.length > exports.OSRS_WIKI_MAX_QUERY_LENGTH) {
        return {
            query: '',
            error: `Enter ${exports.OSRS_WIKI_MIN_QUERY_LENGTH} to ${exports.OSRS_WIKI_MAX_QUERY_LENGTH} characters to search the OSRS Wiki.`,
        };
    }
    return { query, error: null };
}
/**
 * Strictly parses an OSRS Wiki `File:...` title or URL.
 * Rejects non-wiki hosts, over-length strings, bare `File:` prefixes, and arbitrary paths (SSRF-safe).
 */
function parseOsrsWikiFileTitle(raw) {
    const trimmed = raw.trim();
    if (!trimmed || trimmed.length > exports.OSRS_WIKI_MAX_FILE_TITLE_LENGTH)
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
    if (!exports.OSRS_WIKI_ALLOWED_HOSTS.has(parsed.hostname.toLowerCase()))
        return null;
    const match = /^\/w\/(File:[^?#]+)$/i.exec(parsed.pathname);
    if (!match)
        return null;
    try {
        const decoded = decodeURIComponent(match[1]).replace(/\s+/g, '_');
        return decoded.length > 5 ? decoded : null;
    }
    catch {
        return null;
    }
}
function buildOsrsWikiSearchParams(query, options) {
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
function buildOsrsWikiFileParams(title, width, options) {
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
function mapMediaWikiSearchResponse(data) {
    const pages = Object.values(data?.query?.pages || {}).sort((a, b) => (a.index ?? 999) - (b.index ?? 999));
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
    return items;
}
function mapMediaWikiFileResponse(title, data) {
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
//# sourceMappingURL=osrsWiki.js.map