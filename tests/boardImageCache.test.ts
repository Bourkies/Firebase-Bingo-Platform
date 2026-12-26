import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  clearBoardImageCache,
  getBoardImageCacheSize,
  getCachedBoardImage,
  loadAndDecodeBoardImage,
  resolveProgressiveImageStrategy,
} from '../src/utils/boardImageCache';

interface FakeImageBehavior {
  shouldFail?: boolean;
  width?: number;
  height?: number;
}

describe('boardImageCache (src/utils/boardImageCache.ts)', () => {
  const originalImage = globalThis.Image;
  let createdCount = 0;
  let behaviors = new Map<string, FakeImageBehavior>();

  class FakeImage {
    decoding = 'auto';
    naturalWidth = 0;
    naturalHeight = 0;
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;
    private _src = '';

    constructor() {
      createdCount += 1;
    }

    get src() {
      return this._src;
    }

    set src(value: string) {
      this._src = value;
      const cfg = behaviors.get(value) || { width: 1500, height: 2200 };
      queueMicrotask(() => {
        if (cfg.shouldFail) {
          this.onerror?.();
        } else {
          this.naturalWidth = cfg.width ?? 1500;
          this.naturalHeight = cfg.height ?? 2200;
          this.onload?.();
        }
      });
    }

    decode(): Promise<void> {
      return Promise.resolve();
    }
  }

  beforeEach(() => {
    clearBoardImageCache();
    createdCount = 0;
    behaviors = new Map();
    globalThis.Image = FakeImage as unknown as typeof Image;
  });

  afterEach(() => {
    clearBoardImageCache();
    globalThis.Image = originalImage;
  });

  it('caches decoded images and avoids creating duplicate Image instances on cache hit', async () => {
    const url = 'https://i.postimg.cc/test1/board.jpg';
    const first = await loadAndDecodeBoardImage(url);
    expect(first.status).toBe('loaded');
    expect(first.width).toBe(1500);
    expect(first.height).toBe(2200);
    expect(createdCount).toBe(1);

    const second = await loadAndDecodeBoardImage(url);
    expect(second.status).toBe('loaded');
    expect(createdCount).toBe(1);
    expect(getCachedBoardImage(url)?.width).toBe(1500);
  });

  it('deduplicates concurrent in-flight loads for the same URL', async () => {
    const url = 'https://i.postimg.cc/test2/board.jpg';
    const [a, b] = await Promise.all([
      loadAndDecodeBoardImage(url),
      loadAndDecodeBoardImage(url),
    ]);
    expect(a.status).toBe('loaded');
    expect(b.status).toBe('loaded');
    expect(createdCount).toBe(1);
  });

  it('evicts the least recently used entry beyond the 10-image cap', async () => {
    for (let i = 1; i <= 11; i += 1) {
      await loadAndDecodeBoardImage(`https://i.postimg.cc/cap${i}/board.jpg`);
    }
    expect(getBoardImageCacheSize()).toBe(10);
    expect(getCachedBoardImage('https://i.postimg.cc/cap1/board.jpg')).toBeNull();
    expect(getCachedBoardImage('https://i.postimg.cc/cap11/board.jpg')).not.toBeNull();
  });

  it('does not permanently cache errors so retries can succeed', async () => {
    const url = 'https://i.postimg.cc/retry1/board.jpg';
    behaviors.set(url, { shouldFail: true });

    const failed = await loadAndDecodeBoardImage(url);
    expect(failed.status).toBe('error');
    expect(getCachedBoardImage(url)).toBeNull();

    behaviors.set(url, { shouldFail: false, width: 4400, height: 2800 });
    const recovered = await loadAndDecodeBoardImage(url);
    expect(recovered.status).toBe('loaded');
    expect(recovered.width).toBe(4400);
    expect(createdCount).toBe(2);
  });
});

describe('resolveProgressiveImageStrategy (Option B progressive loading)', () => {
  const full = 'https://i.postimg.cc/full1234/board.jpg';
  const low = 'https://i.postimg.cc/low12345/board.jpg';

  it('returns idle when no full-res URL is provided', () => {
    expect(
      resolveProgressiveImageStrategy({
        fullResUrl: '  ',
        lowResUrl: low,
        preferLowRes: false,
        fullResCached: false,
        lowResCached: false,
      })
    ).toEqual({ mode: 'idle' });
  });

  it('stays on low-res only when preferLowRes is enabled and distinct lowResUrl exists', () => {
    expect(
      resolveProgressiveImageStrategy({
        fullResUrl: full,
        lowResUrl: low,
        preferLowRes: true,
        fullResCached: true,
        lowResCached: false,
      })
    ).toEqual({
      mode: 'low_res_only',
      primaryUrl: low,
      fallbackUrl: full,
    });
  });

  it('displays full-res immediately when already cached (never flashes low-res)', () => {
    expect(
      resolveProgressiveImageStrategy({
        fullResUrl: full,
        lowResUrl: low,
        preferLowRes: false,
        fullResCached: true,
        lowResCached: true,
      })
    ).toEqual({
      mode: 'full_res_immediate',
      url: full,
    });
  });

  it('uses progressive mode when full-res is uncached and a distinct low-res preview exists', () => {
    expect(
      resolveProgressiveImageStrategy({
        fullResUrl: full,
        lowResUrl: low,
        preferLowRes: false,
        fullResCached: false,
        lowResCached: false,
      })
    ).toEqual({
      mode: 'progressive',
      lowResUrl: low,
      fullResUrl: full,
      initialUrl: null,
    });

    expect(
      resolveProgressiveImageStrategy({
        fullResUrl: full,
        lowResUrl: low,
        preferLowRes: false,
        fullResCached: false,
        lowResCached: true,
      })
    ).toEqual({
      mode: 'progressive',
      lowResUrl: low,
      fullResUrl: full,
      initialUrl: low,
    });
  });

  it('falls back to full_res_only when no distinct low-res preview exists', () => {
    expect(
      resolveProgressiveImageStrategy({
        fullResUrl: full,
        lowResUrl: '',
        preferLowRes: false,
        fullResCached: false,
        lowResCached: false,
      })
    ).toEqual({ mode: 'full_res_only', url: full });

    expect(
      resolveProgressiveImageStrategy({
        fullResUrl: full,
        lowResUrl: full,
        preferLowRes: true,
        fullResCached: false,
        lowResCached: false,
      })
    ).toEqual({ mode: 'full_res_only', url: full });
  });
});
