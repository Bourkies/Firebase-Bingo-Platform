"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.parsePostimgUrl = parsePostimgUrl;
exports.extractPostimgOriginalFromHtml = extractPostimgOriginalFromHtml;
exports.resolveBoardImageUrlCore = resolveBoardImageUrlCore;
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
const FETCH_TIMEOUT_MS = 7000;
const MAX_URL_LENGTH = 2048;
function decodeBasicHtmlEntities(raw) {
    return raw
        .replace(/&amp;/gi, '&')
        .replace(/&#0*39;/g, "'")
        .replace(/&quot;/gi, '"');
}
function getHtmlAttribute(tagHtml, attrName) {
    const re = new RegExp(`\\b${attrName}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i');
    const match = re.exec(tagHtml);
    if (!match)
        return null;
    const raw = (match[1] ?? match[2] ?? '').trim();
    return raw ? decodeBasicHtmlEntities(raw) : null;
}
/**
 * Strictly parses Postimg viewer page links and direct CDN image links.
 * Returns null for any non-Postimg URL or unrecognized path.
 */
function parsePostimgUrl(rawUrl) {
    const trimmed = rawUrl.trim();
    if (!trimmed || trimmed.length > MAX_URL_LENGTH)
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
 * Extracts both the best full-resolution `https://i.postimg.cc/...` URL and (when distinct)
 * the compressed preview URL from a Postimg viewer HTML page.
 * Prefers `id="download"` (original full-res) over `id="direct"` and `og:image`.
 */
function extractPostimgOriginalFromHtml(html) {
    const candidates = [];
    const downloadTag = /<a\b[^>]*\bid\s*=\s*["']download["'][^>]*>/i.exec(html)?.[0];
    if (downloadTag) {
        candidates.push({
            source: 'download',
            url: getHtmlAttribute(downloadTag, 'href'),
            infoLabel: getHtmlAttribute(downloadTag, 'title'),
        });
    }
    const directTag = /<input\b[^>]*\bid\s*=\s*["']direct["'][^>]*>/i.exec(html)?.[0];
    if (directTag) {
        candidates.push({
            source: 'direct',
            url: getHtmlAttribute(directTag, 'value'),
            infoLabel: null,
        });
    }
    const ogTag = /<meta\b[^>]*\bproperty\s*=\s*["']og:image["'][^>]*>/i.exec(html)?.[0];
    if (ogTag) {
        candidates.push({
            source: 'og_image',
            url: getHtmlAttribute(ogTag, 'content'),
            infoLabel: null,
        });
    }
    const validCandidates = [];
    for (const candidate of candidates) {
        if (!candidate.url)
            continue;
        const parsed = parsePostimgUrl(candidate.url);
        if (!parsed || parsed.kind !== 'direct')
            continue;
        if (!parsed.cleanedUrl.toLowerCase().startsWith('https://'))
            continue;
        validCandidates.push({
            source: candidate.source,
            cleanedUrl: parsed.cleanedUrl,
            infoLabel: candidate.infoLabel,
        });
    }
    if (validCandidates.length === 0) {
        return null;
    }
    const primary = validCandidates[0];
    const lowResCandidate = validCandidates.find((c) => (c.source === 'direct' || c.source === 'og_image') &&
        c.cleanedUrl !== primary.cleanedUrl);
    return {
        resolvedUrl: primary.cleanedUrl,
        lowResUrl: lowResCandidate ? lowResCandidate.cleanedUrl : null,
        source: primary.source,
        infoLabel: primary.infoLabel,
    };
}
/**
 * SSRF-safe Postimg full-resolution URL resolver.
 * Never fetches arbitrary user URLs: only constructs `https://postimg.cc/<validatedToken>`.
 */
async function resolveBoardImageUrlCore(input, fetchImpl = fetch) {
    const trimmed = typeof input.url === 'string' ? input.url.trim() : '';
    if (!trimmed || trimmed.length > MAX_URL_LENGTH) {
        return {
            resolvedUrl: null,
            lowResUrl: null,
            provider: null,
            upgraded: false,
            infoLabel: null,
            error: 'Please enter a valid URL.',
        };
    }
    const parsed = parsePostimgUrl(trimmed);
    if (!parsed) {
        return {
            resolvedUrl: trimmed,
            lowResUrl: null,
            provider: null,
            upgraded: false,
            infoLabel: null,
            error: null,
        };
    }
    const lookupUrl = `https://postimg.cc/${encodeURIComponent(parsed.token)}`;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
    try {
        const response = await fetchImpl(lookupUrl, {
            method: 'GET',
            headers: {
                Accept: 'text/html',
            },
            signal: controller.signal,
        });
        if (response.ok) {
            const html = await response.text();
            const extracted = extractPostimgOriginalFromHtml(html);
            if (extracted) {
                return {
                    resolvedUrl: extracted.resolvedUrl,
                    lowResUrl: extracted.lowResUrl,
                    provider: 'postimg',
                    upgraded: extracted.resolvedUrl !== trimmed,
                    infoLabel: extracted.infoLabel,
                    error: null,
                };
            }
        }
    }
    catch {
        // Fall through to graceful direct-URL or page-error fallback
    }
    finally {
        clearTimeout(timeout);
    }
    if (parsed.kind === 'direct') {
        return {
            resolvedUrl: parsed.cleanedUrl,
            lowResUrl: null,
            provider: 'postimg',
            upgraded: parsed.cleanedUrl !== trimmed,
            infoLabel: null,
            error: null,
        };
    }
    return {
        resolvedUrl: null,
        lowResUrl: null,
        provider: 'postimg',
        upgraded: false,
        infoLabel: null,
        error: 'Could not extract a direct image from this Postimg page link. Try copying the "Download original image" link.',
    };
}
//# sourceMappingURL=imageUrlResolver.js.map