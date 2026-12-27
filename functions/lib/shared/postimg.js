"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.MAX_POSTIMG_URL_LENGTH = void 0;
exports.parsePostimgUrl = parsePostimgUrl;
exports.inspectPostimgUrl = inspectPostimgUrl;
exports.MAX_POSTIMG_URL_LENGTH = 2048;
const POSTIMG_PAGE_HOSTS = new Set(['postimg.cc', 'postimg.org', 'postimages.org']);
const POSTIMG_DIRECT_HOST_RE = /^(?:i|s\d+)\.postimg\.(?:cc|org)$/;
const POSTIMG_TOKEN_RE = /^[A-Za-z0-9]{6,16}$/;
const POSTIMG_PAGE_PATH_RE = /^\/([A-Za-z0-9]{6,16})(?:\/[^/?#]*)?$/;
const POSTIMG_DIRECT_PATH_RE = /^\/([A-Za-z0-9]{6,16})\/([^/?#]+)$/;
const RESERVED_POSTIMG_SEGMENTS = new Set([
    'gallery',
    'login',
    'signup',
    'faq',
    'terms',
    'privacy',
    'contact',
    'about',
    'files',
    'images',
    'upload',
    'app',
    'plugins',
    'web',
    'mod',
    'dmca',
    'abuse',
]);
/**
 * Strictly parses Postimg viewer page links and direct CDN image links.
 * Returns null for any non-Postimg URL, over-length input, or unrecognized path.
 */
function parsePostimgUrl(rawUrl) {
    const trimmed = rawUrl.trim();
    if (!trimmed || trimmed.length > exports.MAX_POSTIMG_URL_LENGTH)
        return null;
    let parsedUrl;
    try {
        parsedUrl = new URL(trimmed);
    }
    catch {
        return null;
    }
    if (parsedUrl.protocol !== 'https:' && parsedUrl.protocol !== 'http:') {
        return null;
    }
    const host = parsedUrl.hostname.toLowerCase().replace(/^www\./, '');
    if (POSTIMG_PAGE_HOSTS.has(host)) {
        const match = POSTIMG_PAGE_PATH_RE.exec(parsedUrl.pathname);
        if (!match)
            return null;
        const token = match[1];
        if (!POSTIMG_TOKEN_RE.test(token))
            return null;
        if (RESERVED_POSTIMG_SEGMENTS.has(token.toLowerCase()))
            return null;
        return {
            kind: 'page',
            token,
            cleanedUrl: trimmed,
            hadDownloadParam: false,
        };
    }
    if (POSTIMG_DIRECT_HOST_RE.test(host)) {
        const match = POSTIMG_DIRECT_PATH_RE.exec(parsedUrl.pathname);
        if (!match)
            return null;
        const token = match[1];
        if (!POSTIMG_TOKEN_RE.test(token))
            return null;
        const hadDownloadParam = parsedUrl.searchParams.has('dl');
        if (hadDownloadParam) {
            parsedUrl.searchParams.delete('dl');
        }
        return {
            kind: 'direct',
            token,
            cleanedUrl: parsedUrl.toString(),
            hadDownloadParam,
        };
    }
    return null;
}
/**
 * Browser- and server-safe classification of Postimg URLs derived from `parsePostimgUrl`.
 * Distinguishes viewer webpages (`postimg.cc/<code>`) from direct image URLs (`i.postimg.cc/...`).
 */
function inspectPostimgUrl(rawUrl) {
    const trimmed = rawUrl.trim();
    const parsed = parsePostimgUrl(trimmed);
    if (!parsed) {
        return { isPostimg: false, isViewerPage: false, cleanedUrl: trimmed };
    }
    return {
        isPostimg: true,
        isViewerPage: parsed.kind === 'page',
        cleanedUrl: parsed.cleanedUrl,
    };
}
//# sourceMappingURL=postimg.js.map