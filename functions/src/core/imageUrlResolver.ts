import {
  MAX_POSTIMG_URL_LENGTH,
  parsePostimgUrl,
  type ParsedPostimgUrl,
} from '../shared/postimg';

export { parsePostimgUrl, type ParsedPostimgUrl };

export interface ResolveBoardImageUrlInput {
  url?: string;
}

export interface ResolveBoardImageUrlResult {
  resolvedUrl: string | null;
  lowResUrl: string | null;
  provider: 'postimg' | null;
  upgraded: boolean;
  infoLabel: string | null;
  error: string | null;
}

export interface ExtractedPostimgOriginal {
  resolvedUrl: string;
  lowResUrl: string | null;
  source: 'download' | 'direct' | 'og_image';
  infoLabel: string | null;
}

const FETCH_TIMEOUT_MS = 7000;

function decodeBasicHtmlEntities(raw: string): string {
  return raw
    .replace(/&amp;/gi, '&')
    .replace(/&#0*39;/g, "'")
    .replace(/&quot;/gi, '"');
}

function getHtmlAttribute(tagHtml: string, attrName: string): string | null {
  const re = new RegExp(`\\b${attrName}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i');
  const match = re.exec(tagHtml);
  if (!match) return null;
  const raw = (match[1] ?? match[2] ?? '').trim();
  return raw ? decodeBasicHtmlEntities(raw) : null;
}

/**
 * Extracts both the best full-resolution `https://i.postimg.cc/...` URL and (when distinct)
 * the compressed preview URL from a Postimg viewer HTML page.
 * Prefers `id="download"` (original full-res) over `id="direct"` and `og:image`.
 */
export function extractPostimgOriginalFromHtml(html: string): ExtractedPostimgOriginal | null {
  const candidates: Array<{
    source: 'download' | 'direct' | 'og_image';
    url: string | null;
    infoLabel: string | null;
  }> = [];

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

  const validCandidates: Array<{
    source: 'download' | 'direct' | 'og_image';
    cleanedUrl: string;
    infoLabel: string | null;
  }> = [];

  for (const candidate of candidates) {
    if (!candidate.url) continue;
    const parsed = parsePostimgUrl(candidate.url);
    if (!parsed || parsed.kind !== 'direct') continue;
    if (!parsed.cleanedUrl.toLowerCase().startsWith('https://')) continue;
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
  const lowResCandidate = validCandidates.find(
    (c) =>
      (c.source === 'direct' || c.source === 'og_image') &&
      c.cleanedUrl !== primary.cleanedUrl
  );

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
export async function resolveBoardImageUrlCore(
  input: ResolveBoardImageUrlInput,
  fetchImpl: typeof fetch = fetch
): Promise<ResolveBoardImageUrlResult> {
  const trimmed = typeof input.url === 'string' ? input.url.trim() : '';
  if (!trimmed || trimmed.length > MAX_POSTIMG_URL_LENGTH) {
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
  } catch {
    // Fall through to graceful direct-URL or page-error fallback
  } finally {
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
    error:
      'Could not extract a direct image from this Postimg page link. Try copying the "Download original image" link.',
  };
}
