import { inspectPostimgUrl } from '../services/imageResolver';

export interface CachedBoardImage {
  url: string;
  status: 'loaded' | 'error';
  width: number;
  height: number;
  img?: HTMLImageElement;
}

const MAX_CACHED_IMAGES = 10;

const cache = new Map<string, CachedBoardImage>();
const inFlight = new Map<string, Promise<CachedBoardImage>>();

function touchLru(url: string, entry: CachedBoardImage): void {
  cache.delete(url);
  cache.set(url, entry);
  while (cache.size > MAX_CACHED_IMAGES) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey === undefined) break;
    cache.delete(oldestKey);
  }
}

export function getCachedBoardImage(url: string): CachedBoardImage | null {
  const trimmed = url.trim();
  if (!trimmed) return null;
  const entry = cache.get(trimmed);
  if (!entry || entry.status !== 'loaded') return null;
  touchLru(trimmed, entry);
  return entry;
}

/**
 * Downloads and fully decodes a board artwork image into a bounded in-memory LRU cache.
 * Holding the live `HTMLImageElement` keeps the decoded bitmap warm across SVG `<image>`
 * unmounts so switching boards repaints instantaneously instead of streaming top-to-bottom.
 */
export function loadAndDecodeBoardImage(url: string): Promise<CachedBoardImage> {
  const trimmed = url.trim();
  if (!trimmed) {
    return Promise.resolve({ url: '', status: 'error', width: 0, height: 0 });
  }

  const cached = getCachedBoardImage(trimmed);
  if (cached) {
    return Promise.resolve(cached);
  }

  const existingPromise = inFlight.get(trimmed);
  if (existingPromise) {
    return existingPromise;
  }

  const promise = new Promise<CachedBoardImage>((resolve) => {
    if (typeof Image === 'undefined') {
      resolve({ url: trimmed, status: 'error', width: 0, height: 0 });
      return;
    }

    const img = new Image();
    img.decoding = 'async';

    let settled = false;
    const finish = (entry: CachedBoardImage) => {
      if (settled) return;
      settled = true;
      inFlight.delete(trimmed);
      if (entry.status === 'loaded') {
        touchLru(trimmed, entry);
      }
      resolve(entry);
    };

    img.onload = () => {
      const width = img.naturalWidth;
      const height = img.naturalHeight;
      if (width <= 0 || height <= 0) {
        finish({ url: trimmed, status: 'error', width: 0, height: 0 });
        return;
      }

      const finalizeLoaded = () =>
        finish({ url: trimmed, status: 'loaded', width, height, img });

      if (typeof img.decode === 'function') {
        void img.decode().then(finalizeLoaded, finalizeLoaded);
      } else {
        finalizeLoaded();
      }
    };

    img.onerror = () => {
      finish({ url: trimmed, status: 'error', width: 0, height: 0 });
    };

    img.src = trimmed;
  });

  inFlight.set(trimmed, promise);
  return promise;
}

/**
 * Gently preloads an image URL into the decoded cache (ignores non-http(s) and Postimg viewer pages).
 */
export function preloadBoardImage(url?: string | null): void {
  const trimmed = url?.trim() || '';
  if (!trimmed) return;
  if (!/^https?:\/\//i.test(trimmed)) return;
  if (inspectPostimgUrl(trimmed).isViewerPage) return;
  if (getCachedBoardImage(trimmed) || inFlight.has(trimmed)) return;
  void loadAndDecodeBoardImage(trimmed);
}

export type ProgressiveImageStrategy =
  | { mode: 'idle' }
  | { mode: 'low_res_only'; primaryUrl: string; fallbackUrl: string }
  | { mode: 'full_res_immediate'; url: string }
  | { mode: 'progressive'; lowResUrl: string; fullResUrl: string; initialUrl: string | null }
  | { mode: 'full_res_only'; url: string };

/**
 * Pure strategy planner for progressive low-res -> full-res board image loading.
 * Guarantees full-res is painted immediately when already cached (never flashes low-res),
 * and stays on low-res only when the user enables Data Saver (`preferLowRes`).
 */
export function resolveProgressiveImageStrategy(params: {
  fullResUrl: string;
  lowResUrl: string;
  preferLowRes: boolean;
  fullResCached: boolean;
  lowResCached: boolean;
}): ProgressiveImageStrategy {
  const fullResUrl = params.fullResUrl.trim();
  const rawLowRes = params.lowResUrl.trim();
  const lowResUrl = rawLowRes && rawLowRes !== fullResUrl ? rawLowRes : '';

  if (!fullResUrl) {
    return { mode: 'idle' };
  }

  if (params.preferLowRes && lowResUrl) {
    return {
      mode: 'low_res_only',
      primaryUrl: lowResUrl,
      fallbackUrl: fullResUrl,
    };
  }

  if (params.fullResCached) {
    return { mode: 'full_res_immediate', url: fullResUrl };
  }

  if (lowResUrl) {
    return {
      mode: 'progressive',
      lowResUrl,
      fullResUrl,
      initialUrl: params.lowResCached ? lowResUrl : null,
    };
  }

  return { mode: 'full_res_only', url: fullResUrl };
}

export function clearBoardImageCache(): void {
  cache.clear();
  inFlight.clear();
}

export function getBoardImageCacheSize(): number {
  return cache.size;
}
