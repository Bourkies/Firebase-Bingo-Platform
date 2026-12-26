import { httpsCallable } from 'firebase/functions';
import { functions } from './firebase';

export interface PostimgUrlInfo {
  isPostimg: boolean;
  isViewerPage: boolean;
  cleanedUrl: string;
}

export interface ResolveBoardImageUrlResponse {
  resolvedUrl: string | null;
  lowResUrl?: string | null;
  provider: 'postimg' | null;
  upgraded: boolean;
  infoLabel: string | null;
  error: string | null;
}

const POSTIMG_PAGE_HOSTS = new Set(['postimg.cc', 'postimg.org', 'postimages.org']);
const POSTIMG_DIRECT_HOST_RE = /^(?:i|s\d+)\.postimg\.(?:cc|org)$/;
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
 * Pure browser-safe inspection of Postimg URLs.
 * Distinguishes viewer webpages (`postimg.cc/<code>`) from direct image URLs (`i.postimg.cc/...`).
 */
export function inspectPostimgUrl(rawUrl: string): PostimgUrlInfo {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { isPostimg: false, isViewerPage: false, cleanedUrl: '' };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { isPostimg: false, isViewerPage: false, cleanedUrl: trimmed };
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { isPostimg: false, isViewerPage: false, cleanedUrl: trimmed };
  }

  const host = parsed.hostname.toLowerCase().replace(/^www\./, '');

  if (POSTIMG_PAGE_HOSTS.has(host)) {
    const match = POSTIMG_PAGE_PATH_RE.exec(parsed.pathname);
    if (match && !RESERVED_POSTIMG_SEGMENTS.has(match[1].toLowerCase())) {
      return { isPostimg: true, isViewerPage: true, cleanedUrl: trimmed };
    }
    return { isPostimg: false, isViewerPage: false, cleanedUrl: trimmed };
  }

  if (POSTIMG_DIRECT_HOST_RE.test(host) && POSTIMG_DIRECT_PATH_RE.test(parsed.pathname)) {
    if (parsed.searchParams.has('dl')) {
      parsed.searchParams.delete('dl');
    }
    return { isPostimg: true, isViewerPage: false, cleanedUrl: parsed.toString() };
  }

  return { isPostimg: false, isViewerPage: false, cleanedUrl: trimmed };
}

/**
 * Calls the `resolveBoardImageUrl` Cloud Function to upgrade Postimg links to full resolution.
 * Falls back cleanly when offline or before the function is deployed.
 */
export async function resolveBoardImageUrl(
  rawUrl: string
): Promise<ResolveBoardImageUrlResponse> {
  const trimmed = rawUrl.trim();
  const info = inspectPostimgUrl(trimmed);

  try {
    const callable = httpsCallable<{ url: string }, ResolveBoardImageUrlResponse>(
      functions,
      'resolveBoardImageUrl'
    );
    const result = await callable({ url: trimmed });
    return {
      ...result.data,
      lowResUrl: result.data.lowResUrl ?? null,
    };
  } catch {
    if (!info.isPostimg) {
      return {
        resolvedUrl: trimmed || null,
        lowResUrl: null,
        provider: null,
        upgraded: false,
        infoLabel: null,
        error: null,
      };
    }

    if (!info.isViewerPage) {
      return {
        resolvedUrl: info.cleanedUrl,
        lowResUrl: null,
        provider: 'postimg',
        upgraded: info.cleanedUrl !== trimmed,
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
        'Could not auto-resolve this Postimg page link right now. Paste the direct image URL (i.postimg.cc/...) instead.',
    };
  }
}
