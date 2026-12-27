import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  MAX_POSTIMG_URL_LENGTH,
  inspectPostimgUrl,
  parsePostimgUrl,
} from '../functions/src/shared/postimg';
import {
  OSRS_WIKI_MAX_FILE_TITLE_LENGTH,
  OSRS_WIKI_MAX_QUERY_LENGTH,
  buildOsrsWikiFileParams,
  buildOsrsWikiSearchParams,
  isSafeHttpsUrl,
  mapMediaWikiFileResponse,
  mapMediaWikiSearchResponse,
  normalizeOsrsWikiThumbWidth,
  parseOsrsWikiFileTitle,
  validateOsrsWikiSearchQuery,
} from '../functions/src/shared/osrsWiki';
import {
  resolveBoardImageUrl,
  type ResolveBoardImageUrlResponse,
} from '../src/services/imageResolver';
import { createWikiLookupClient } from '../src/services/wikiLookup';
import { createPostimgResolutionController } from '../src/features/setup/postimgResolutionController';

describe('shared Postimg parser (functions/src/shared/postimg.ts)', () => {
  it('parses www.postimg.cc, s1.postimg.org, and ?dl=1 links accurately', () => {
    expect(parsePostimgUrl('https://www.postimg.cc/k2SVND3Z')).toEqual({
      kind: 'page',
      token: 'k2SVND3Z',
      cleanedUrl: 'https://www.postimg.cc/k2SVND3Z',
      hadDownloadParam: false,
    });

    expect(parsePostimgUrl('https://s1.postimg.org/AbCd1234/board.png?dl=1')).toEqual({
      kind: 'direct',
      token: 'AbCd1234',
      cleanedUrl: 'https://s1.postimg.org/AbCd1234/board.png',
      hadDownloadParam: true,
    });

    expect(inspectPostimgUrl('https://www.postimg.cc/k2SVND3Z')).toEqual({
      isPostimg: true,
      isViewerPage: true,
      cleanedUrl: 'https://www.postimg.cc/k2SVND3Z',
    });
  });

  it('rejects over-length (>2048), reserved, and non-http(s) URLs in both parse and inspect', () => {
    const overLong = `https://i.postimg.cc/AbCd1234/${'a'.repeat(MAX_POSTIMG_URL_LENGTH)}.png`;
    expect(parsePostimgUrl(overLong)).toBeNull();
    expect(inspectPostimgUrl(overLong)).toEqual({
      isPostimg: false,
      isViewerPage: false,
      cleanedUrl: overLong,
    });

    expect(parsePostimgUrl('javascript:alert(1)')).toBeNull();
    expect(parsePostimgUrl('ftp://postimg.cc/k2SVND3Z')).toBeNull();
    expect(parsePostimgUrl('https://postimg.cc/login')).toBeNull();
    expect(inspectPostimgUrl('https://postimg.cc/gallery')).toEqual({
      isPostimg: false,
      isViewerPage: false,
      cleanedUrl: 'https://postimg.cc/gallery',
    });
  });
});

describe('shared OSRS Wiki parser & MediaWiki mappers (functions/src/shared/osrsWiki.ts)', () => {
  it('accepts www.oldschool.runescape.wiki and bare File: titles, rejects bare prefix and >500 chars', () => {
    expect(
      parseOsrsWikiFileTitle('https://www.oldschool.runescape.wiki/w/File:Twisted%20bow.png')
    ).toBe('File:Twisted_bow.png');
    expect(parseOsrsWikiFileTitle('File:Abyssal whip.png')).toBe('File:Abyssal_whip.png');

    expect(parseOsrsWikiFileTitle('File:')).toBeNull();
    expect(parseOsrsWikiFileTitle('   file:   ')).toBeNull();
    expect(parseOsrsWikiFileTitle(`File:${'x'.repeat(OSRS_WIKI_MAX_FILE_TITLE_LENGTH)}.png`)).toBeNull();
    expect(parseOsrsWikiFileTitle('https://evil.example/w/File:Bad.png')).toBeNull();
    expect(parseOsrsWikiFileTitle('ftp://oldschool.runescape.wiki/w/File:Bad.png')).toBeNull();
  });

  it('validates search queries (2..80 chars) and normalizes thumb widths to 96 | 160 | 240', () => {
    expect(validateOsrsWikiSearchQuery(' a ').error).toBe(
      'Enter 2 to 80 characters to search the OSRS Wiki.'
    );
    expect(validateOsrsWikiSearchQuery('x'.repeat(OSRS_WIKI_MAX_QUERY_LENGTH + 1)).error).toBe(
      'Enter 2 to 80 characters to search the OSRS Wiki.'
    );
    expect(validateOsrsWikiSearchQuery('  Vorkath  ')).toEqual({
      query: 'Vorkath',
      error: null,
    });

    expect(normalizeOsrsWikiThumbWidth(96)).toBe(96);
    expect(normalizeOsrsWikiThumbWidth(240)).toBe(240);
    expect(normalizeOsrsWikiThumbWidth(128)).toBe(160);
    expect(normalizeOsrsWikiThumbWidth(undefined)).toBe(160);
  });

  it('builds MediaWiki query params with optional origin=* for CORS', () => {
    const serverSearch = buildOsrsWikiSearchParams('Vorkath');
    expect(serverSearch.get('gpssearch')).toBe('Vorkath');
    expect(serverSearch.has('origin')).toBe(false);

    const corsSearch = buildOsrsWikiSearchParams('Vorkath', { corsOrigin: true });
    expect(corsSearch.get('origin')).toBe('*');

    const corsFile = buildOsrsWikiFileParams('File:DFS.png', 240, { corsOrigin: true });
    expect(corsFile.get('titles')).toBe('File:DFS.png');
    expect(corsFile.get('iiurlwidth')).toBe('240');
    expect(corsFile.get('origin')).toBe('*');
  });

  it('maps search responses sorted by index and drops non-https thumbnails', () => {
    expect(isSafeHttpsUrl('https://oldschool.runescape.wiki/a.png')).toBe(true);
    expect(isSafeHttpsUrl('http://oldschool.runescape.wiki/a.png')).toBe(false);

    const items = mapMediaWikiSearchResponse({
      query: {
        pages: {
          '2': {
            index: 2,
            title: 'Zulrah',
            thumbnail: {
              source: 'https://oldschool.runescape.wiki/images/Zulrah.png',
              width: 160,
              height: 120,
            },
            original: { source: 'http://insecure.example/Zulrah.png' },
          },
          '1': {
            index: 1,
            title: 'Abyssal demon',
            thumbnail: {
              source: 'https://oldschool.runescape.wiki/images/Demon.png',
            },
          },
          '3': {
            index: 3,
            title: 'Insecure Only',
            thumbnail: { source: 'http://example.com/bad.png' },
          },
        },
      },
    });

    expect(items).toEqual([
      {
        title: 'Abyssal demon',
        thumbUrl: 'https://oldschool.runescape.wiki/images/Demon.png',
        originalUrl: null,
        width: null,
        height: null,
      },
      {
        title: 'Zulrah',
        thumbUrl: 'https://oldschool.runescape.wiki/images/Zulrah.png',
        originalUrl: null,
        width: 160,
        height: 120,
      },
    ]);
  });

  it('maps file responses with thumburl fallback and clean label derivation', () => {
    expect(
      mapMediaWikiFileResponse('File:Twisted_bow_detail.png', {
        query: {
          pages: {
            '1': {
              imageinfo: [
                {
                  url: 'https://oldschool.runescape.wiki/images/Twisted_bow_detail.png',
                  width: 600,
                  height: 400,
                  size: 12345,
                },
              ],
            },
          },
        },
      })
    ).toEqual({
      title: 'File:Twisted_bow_detail.png',
      label: 'Twisted bow detail',
      thumbUrl: 'https://oldschool.runescape.wiki/images/Twisted_bow_detail.png',
      originalUrl: 'https://oldschool.runescape.wiki/images/Twisted_bow_detail.png',
      width: 600,
      height: 400,
      thumbWidth: 600,
      thumbHeight: 400,
      sizeBytes: 12345,
    });

    expect(mapMediaWikiFileResponse('File:Missing.png', { query: { pages: {} } })).toBeNull();
  });
});

describe('client media service seams (src/services/imageResolver.ts & wikiLookup.ts)', () => {
  it('resolveBoardImageUrl short-circuits empty, over-length, and non-Postimg URLs without calling Cloud Function', async () => {
    const callResolve = vi.fn();

    expect(await resolveBoardImageUrl('   ', { callResolve })).toEqual({
      resolvedUrl: null,
      lowResUrl: null,
      provider: null,
      upgraded: false,
      infoLabel: null,
      error: 'Please enter a valid URL.',
    });

    const overLong = `https://i.postimg.cc/AbCd1234/${'a'.repeat(MAX_POSTIMG_URL_LENGTH)}.png`;
    expect(await resolveBoardImageUrl(overLong, { callResolve })).toEqual({
      resolvedUrl: null,
      lowResUrl: null,
      provider: null,
      upgraded: false,
      infoLabel: null,
      error: 'Please enter a valid URL.',
    });

    expect(await resolveBoardImageUrl('https://i.imgur.com/abc.png', { callResolve })).toEqual({
      resolvedUrl: 'https://i.imgur.com/abc.png',
      lowResUrl: null,
      provider: null,
      upgraded: false,
      infoLabel: null,
      error: null,
    });

    expect(callResolve).not.toHaveBeenCalled();
  });

  it('resolveBoardImageUrl invokes callable for Postimg URLs and falls back cleanly on error', async () => {
    const callOk = vi.fn(async () => ({
      resolvedUrl: 'https://i.postimg.cc/full/board.png',
      lowResUrl: 'https://i.postimg.cc/low/board.png',
      provider: 'postimg' as const,
      upgraded: true,
      infoLabel: '2000 x 1500',
      error: null,
    }));

    const okRes = await resolveBoardImageUrl('https://postimg.cc/k2SVND3Z', { callResolve: callOk });
    expect(callOk).toHaveBeenCalledWith('https://postimg.cc/k2SVND3Z');
    expect(okRes.resolvedUrl).toBe('https://i.postimg.cc/full/board.png');
    expect(okRes.lowResUrl).toBe('https://i.postimg.cc/low/board.png');

    const callFail = vi.fn(async () => {
      throw new Error('offline');
    });

    const directFallback = await resolveBoardImageUrl(
      'https://i.postimg.cc/AbCd1234/board.png?dl=1',
      { callResolve: callFail }
    );
    expect(directFallback).toEqual({
      resolvedUrl: 'https://i.postimg.cc/AbCd1234/board.png',
      lowResUrl: null,
      provider: 'postimg',
      upgraded: true,
      infoLabel: null,
      error: null,
    });

    const pageFallback = await resolveBoardImageUrl('https://postimg.cc/k2SVND3Z', {
      callResolve: callFail,
    });
    expect(pageFallback.resolvedUrl).toBeNull();
    expect(pageFallback.error).toContain('direct image URL');
  });

  it('createWikiLookupClient shares validation (www host, bare File:, length bounds), caches, and falls back to CORS fetch', async () => {
    const store = new Map<string, string>();
    const storage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
    };
    const sleep = vi.fn(async () => undefined);
    const callLookup = vi.fn(async () => {
      throw new Error('function unavailable');
    });
    const fetchImpl = vi.fn(async (url: string | URL | Request) => {
      const s = String(url);
      if (s.includes('gpssearch=')) {
        return new Response(
          JSON.stringify({
            query: {
              pages: {
                '1': {
                  index: 1,
                  title: 'Vorkath',
                  thumbnail: {
                    source: 'https://oldschool.runescape.wiki/images/Vorkath.png',
                    width: 160,
                    height: 120,
                  },
                },
              },
            },
          }),
          { status: 200 }
        );
      }
      return new Response(
        JSON.stringify({
          query: {
            pages: {
              '2': {
                imageinfo: [
                  {
                    url: 'https://oldschool.runescape.wiki/images/Twisted_bow.png',
                    thumburl: 'https://oldschool.runescape.wiki/images/thumb/Twisted_bow.png',
                    width: 500,
                    height: 500,
                    thumbwidth: 160,
                    thumbheight: 160,
                    size: 9000,
                  },
                ],
              },
            },
          },
        }),
        { status: 200 }
      );
    });

    const client = createWikiLookupClient({
      callLookup,
      fetchImpl: fetchImpl as unknown as typeof fetch,
      storage,
      now: () => 1_000_000,
      sleep,
    });

    // Validation bounds
    expect((await client.resolveOsrsWikiFileIcon('File:')).error).toBeTruthy();
    expect(
      (await client.resolveOsrsWikiFileIcon(`File:${'a'.repeat(OSRS_WIKI_MAX_FILE_TITLE_LENGTH)}.png`))
        .error
    ).toBeTruthy();
    expect(
      (await client.searchOsrsWikiIcons('a'.repeat(OSRS_WIKI_MAX_QUERY_LENGTH + 1))).error
    ).toBe(
      'Enter 2 to 80 characters to search the OSRS Wiki.'
    );
    expect(callLookup).not.toHaveBeenCalled();

    // Accepts www.oldschool.runescape.wiki and falls back to CORS fetch
    const fileRes = await client.resolveOsrsWikiFileIcon(
      'https://www.oldschool.runescape.wiki/w/File:Twisted_bow.png',
      160
    );
    expect(fileRes.error).toBeNull();
    expect(fileRes.cached).toBe(false);
    expect(fileRes.file?.label).toBe('Twisted bow');
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(String(fetchImpl.mock.calls[0][0])).toContain('origin=*');

    // Repeat file lookup served from cache
    const cachedFileRes = await client.resolveOsrsWikiFileIcon('File:Twisted_bow.png', 160);
    expect(cachedFileRes.cached).toBe(true);
    expect(cachedFileRes.file?.title).toBe('File:Twisted_bow.png');
    expect(fetchImpl).toHaveBeenCalledTimes(1);

    // Search fallback & cache
    const searchRes = await client.searchOsrsWikiIcons('Vorkath');
    expect(searchRes.error).toBeNull();
    expect(searchRes.items).toHaveLength(1);
    expect(searchRes.items[0].title).toBe('Vorkath');
    expect(fetchImpl).toHaveBeenCalledTimes(2);

    const cachedSearch = await client.searchOsrsWikiIcons('vorkath');
    expect(cachedSearch.cached).toBe(true);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });
});

interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
}

function createDeferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

function makeUpgradedResult(
  resolvedUrl: string,
  lowResUrl: string | null = null,
  infoLabel: string | null = null
): ResolveBoardImageUrlResponse {
  return {
    resolvedUrl,
    lowResUrl,
    provider: 'postimg',
    upgraded: true,
    infoLabel,
    error: null,
  };
}

describe('createPostimgResolutionController', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('debounces primary resolves, cancels stale timers, and drops stale responses on input/context/dispose', async () => {
    vi.useFakeTimers();
    const pending = new Map<string, Deferred<ResolveBoardImageUrlResponse>>();
    const resolveFn = vi.fn((url: string) => {
      const d = createDeferred<ResolveBoardImageUrlResponse>();
      pending.set(url, d);
      return d.promise;
    });
    const onStateChange = vi.fn();
    const applyUrl = vi.fn();

    const controller = createPostimgResolutionController({
      initialContextKey: 'ev1:primary',
      resolveFn,
      debounceMs: 450,
      onStateChange,
    });

    // Debounce cancels earlier timer
    controller.schedulePrimary('https://postimg.cc/aaaa1111', applyUrl);
    vi.advanceTimersByTime(300);
    controller.schedulePrimary('https://postimg.cc/bbbb2222', applyUrl);
    vi.advanceTimersByTime(450);

    expect(resolveFn).toHaveBeenCalledTimes(1);
    expect(resolveFn).toHaveBeenCalledWith('https://postimg.cc/bbbb2222');

    // Context change invalidates in-flight primary resolution
    controller.setContext('ev2:primary');
    pending.get('https://postimg.cc/bbbb2222')?.resolve(
      makeUpgradedResult('https://i.postimg.cc/bbbb/full.png')
    );
    await Promise.resolve();
    await Promise.resolve();
    expect(applyUrl).not.toHaveBeenCalled();

    // New input mid-flight invalidates earlier triggerPrimary
    controller.triggerPrimary('https://postimg.cc/cccc3333', applyUrl);
    controller.schedulePrimary('https://i.imgur.com/override.png', applyUrl);
    pending.get('https://postimg.cc/cccc3333')?.resolve(
      makeUpgradedResult('https://i.postimg.cc/cccc/full.png')
    );
    await Promise.resolve();
    await Promise.resolve();
    expect(applyUrl).not.toHaveBeenCalled();

    // Dispose invalidates in-flight primary resolution
    controller.triggerPrimary('https://postimg.cc/dddd4444', applyUrl);
    controller.dispose();
    pending.get('https://postimg.cc/dddd4444')?.resolve(
      makeUpgradedResult('https://i.postimg.cc/dddd/full.png')
    );
    await Promise.resolve();
    await Promise.resolve();
    expect(applyUrl).not.toHaveBeenCalled();
  });

  it('runs auxiliary field resolutions independently and ignores stale completions on edit, context change, or dispose', async () => {
    const pending = new Map<string, Deferred<ResolveBoardImageUrlResponse>>();
    const resolveFn = vi.fn((url: string) => {
      const d = createDeferred<ResolveBoardImageUrlResponse>();
      pending.set(url, d);
      return d.promise;
    });

    const controller = createPostimgResolutionController({
      initialContextKey: 'ev1:multiboard:board_1',
      resolveFn,
    });

    const applyCover = vi.fn();
    const applyCensored = vi.fn();

    // Non-Postimg URLs never call resolveFn
    controller.resolveField('coverImageUrl', 'https://i.imgur.com/cover.png', applyCover);
    expect(resolveFn).not.toHaveBeenCalled();

    // Independent slots run concurrently without cancelling each other
    controller.resolveField('coverImageUrl', 'https://postimg.cc/cover111', applyCover);
    controller.resolveField('censoredBoardImageUrl', 'https://postimg.cc/censor22', applyCensored);
    expect(resolveFn).toHaveBeenCalledTimes(2);

    // Editing cover field invalidates only cover, not censored
    controller.markFieldInput('coverImageUrl', 'https://postimg.cc/coverNew');
    pending.get('https://postimg.cc/cover111')?.resolve(
      makeUpgradedResult('https://i.postimg.cc/cover111/full.png')
    );
    pending.get('https://postimg.cc/censor22')?.resolve(
      makeUpgradedResult('https://i.postimg.cc/censor22/full.png')
    );
    await Promise.resolve();
    await Promise.resolve();

    expect(applyCover).not.toHaveBeenCalled();
    expect(applyCensored).toHaveBeenCalledWith({
      url: 'https://i.postimg.cc/censor22/full.png',
      lowResUrl: null,
    });

    // Cross-event switch with same board_1 invalidates all auxiliary slots
    controller.resolveField('coverImageUrl', 'https://postimg.cc/cover333', applyCover);
    controller.setContext('ev2:multiboard:board_1');
    pending.get('https://postimg.cc/cover333')?.resolve(
      makeUpgradedResult('https://i.postimg.cc/cover333/full.png')
    );
    await Promise.resolve();
    await Promise.resolve();
    expect(applyCover).not.toHaveBeenCalled();

    // Dispose invalidates in-flight auxiliary slot
    controller.resolveField('coverImageUrl', 'https://postimg.cc/cover444', applyCover);
    controller.dispose();
    pending.get('https://postimg.cc/cover444')?.resolve(
      makeUpgradedResult('https://i.postimg.cc/cover444/full.png')
    );
    await Promise.resolve();
    await Promise.resolve();
    expect(applyCover).not.toHaveBeenCalled();
  });

  it('guards one-shot image insert resolutions against context change, input change, cancel, and dispose', async () => {
    const pending = new Map<string, Deferred<ResolveBoardImageUrlResponse>>();
    const resolveFn = vi.fn((url: string) => {
      const d = createDeferred<ResolveBoardImageUrlResponse>();
      pending.set(url, d);
      return d.promise;
    });

    const controller = createPostimgResolutionController({
      initialContextKey: 'ev1:board_1:tile_1',
      resolveFn,
    });

    const onStart = vi.fn();
    const onResolved = vi.fn();
    const onSettled = vi.fn();

    // Cancel before settlement drops response and does not fire stale onResolved
    controller.resolveOneShot('descImage', 'https://postimg.cc/tile1111', {
      onStart,
      onResolved,
      onSettled,
    });
    expect(onStart).toHaveBeenCalledTimes(1);
    controller.cancelField('descImage');
    pending.get('https://postimg.cc/tile1111')?.resolve(
      makeUpgradedResult('https://i.postimg.cc/tile1111/full.png')
    );
    await Promise.resolve();
    await Promise.resolve();
    expect(onResolved).not.toHaveBeenCalled();
    expect(onSettled).not.toHaveBeenCalled();

    // Tile switch invalidates in-flight one-shot resolution
    controller.resolveOneShot('descImage', 'https://postimg.cc/tile2222', {
      onStart,
      onResolved,
      onSettled,
    });
    controller.setContext('ev1:board_1:tile_2');
    pending.get('https://postimg.cc/tile2222')?.resolve(
      makeUpgradedResult('https://i.postimg.cc/tile2222/full.png')
    );
    await Promise.resolve();
    await Promise.resolve();
    expect(onResolved).not.toHaveBeenCalled();

    // Active resolution commits and settles
    controller.resolveOneShot('descImage', 'https://postimg.cc/tile3333', {
      onStart,
      onResolved,
      onSettled,
    });
    pending.get('https://postimg.cc/tile3333')?.resolve(
      makeUpgradedResult('https://i.postimg.cc/tile3333/full.png')
    );
    await Promise.resolve();
    await Promise.resolve();
    expect(onResolved).toHaveBeenCalledTimes(1);
    expect(onResolved).toHaveBeenCalledWith(
      expect.objectContaining({ resolvedUrl: 'https://i.postimg.cc/tile3333/full.png' })
    );
    expect(onSettled).toHaveBeenCalledTimes(1);
  });

  it('keeps working after a StrictMode-style dispose and fresh controller recreation for both plain and Postimg URLs', async () => {
    const resolveFn = vi.fn(async (url: string) =>
      makeUpgradedResult(url.replace('https://postimg.cc/', 'https://i.postimg.cc/') + '/full.png')
    );

    const first = createPostimgResolutionController({
      initialContextKey: 'ev1:board_1:tile_1',
      resolveFn,
    });
    first.dispose();

    const disposedResolved = vi.fn();
    first.resolveOneShot('descImage', 'https://example.com/plain.png', {
      onResolved: disposedResolved,
    });
    expect(disposedResolved).not.toHaveBeenCalled();

    const second = createPostimgResolutionController({
      initialContextKey: 'ev1:board_1:tile_1',
      resolveFn,
    });
    const plainResolved = vi.fn();
    second.resolveOneShot('descImage', 'https://example.com/plain.png', {
      onResolved: plainResolved,
    });
    expect(plainResolved).toHaveBeenCalledWith(
      expect.objectContaining({ resolvedUrl: 'https://example.com/plain.png' })
    );

    const postimgResolved = vi.fn();
    second.resolveOneShot('descImage', 'https://postimg.cc/reborn', {
      onResolved: postimgResolved,
    });
    await Promise.resolve();
    await Promise.resolve();
    expect(postimgResolved).toHaveBeenCalledWith(
      expect.objectContaining({ resolvedUrl: 'https://i.postimg.cc/reborn/full.png' })
    );
    second.dispose();
  });
});
