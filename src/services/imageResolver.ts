import { httpsCallable } from 'firebase/functions';
import {
  MAX_POSTIMG_URL_LENGTH,
  inspectPostimgUrl,
  parsePostimgUrl,
  type ParsedPostimgUrl,
  type PostimgUrlInfo,
} from '../../functions/src/shared/postimg';
import { functions } from './firebase';

export {
  MAX_POSTIMG_URL_LENGTH,
  inspectPostimgUrl,
  parsePostimgUrl,
  type ParsedPostimgUrl,
  type PostimgUrlInfo,
};

export interface ResolveBoardImageUrlResponse {
  resolvedUrl: string | null;
  lowResUrl?: string | null;
  provider: 'postimg' | null;
  upgraded: boolean;
  infoLabel: string | null;
  error: string | null;
}

export interface ResolveBoardImageUrlDeps {
  callResolve?: (url: string) => Promise<ResolveBoardImageUrlResponse>;
}

async function defaultCallResolve(url: string): Promise<ResolveBoardImageUrlResponse> {
  const callable = httpsCallable<{ url: string }, ResolveBoardImageUrlResponse>(
    functions,
    'resolveBoardImageUrl'
  );
  const result = await callable({ url });
  return result.data;
}

/**
 * Calls the `resolveBoardImageUrl` Cloud Function to upgrade Postimg links to full resolution.
 * Short-circuits empty, over-length, and non-Postimg URLs client-side to avoid wasted invocations.
 * Falls back cleanly when offline or before the function is deployed.
 */
export async function resolveBoardImageUrl(
  rawUrl: string,
  deps?: ResolveBoardImageUrlDeps
): Promise<ResolveBoardImageUrlResponse> {
  const trimmed = rawUrl.trim();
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

  const callResolve = deps?.callResolve ?? defaultCallResolve;

  try {
    const data = await callResolve(trimmed);
    return {
      ...data,
      lowResUrl: data.lowResUrl ?? null,
    };
  } catch {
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
        'Could not auto-resolve this Postimg page link right now. Paste the direct image URL (i.postimg.cc/...) instead.',
    };
  }
}
