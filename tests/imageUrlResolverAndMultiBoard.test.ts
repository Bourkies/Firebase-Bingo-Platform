import { describe, it, expect, vi } from 'vitest';
import {
  extractPostimgOriginalFromHtml,
  parsePostimgUrl,
  resolveBoardImageUrlCore,
} from '../functions/src/core/imageUrlResolver';
import { inspectPostimgUrl } from '../src/services/imageResolver';
import {
  applyBoardCommand,
  createBoardEditorState,
  hydrateBoardCanvasMeta,
  type BoardDocument,
} from '../src/domain/boardEditor';
import {
  buildDefaultEventConfig,
  projectBoardStorage,
} from '../src/domain/eventLifecycle';
import { BoardDocSchema, EventConfigSchema, EventPrivateConfigSchema } from '../src/types';

const SAMPLE_HTML_WITH_DOWNLOAD = `
<html>
  <head>
    <meta property="og:image" content="https://i.postimg.cc/qvb8TCmk/krillion-1-plankton.jpg">
  </head>
  <body>
    <a href="https://i.postimg.cc/vGMX5rf6/krillion-1-plankton.jpg?dl=1" id="download" title="1500 x 2200 - JPG 1.8 MB">Download original image</a>
    <input type="text" id="direct" value="https://i.postimg.cc/qvb8TCmk/krillion-1-plankton.jpg">
  </body>
</html>
`;

const SAMPLE_HTML_DIRECT_ONLY = `
<html>
  <body>
    <input type="text" id="direct" value="https://i.postimg.cc/AbCd1234/board.png">
  </body>
</html>
`;

describe('Postimg URL parser & HTML extractor', () => {
  it('parses all three Postimg URL formats and rejects non-Postimg or reserved URLs', () => {
    expect(parsePostimgUrl('https://postimg.cc/k2SVND3Z')).toEqual({
      kind: 'page',
      token: 'k2SVND3Z',
      cleanedUrl: 'https://postimg.cc/k2SVND3Z',
      hadDownloadParam: false,
    });

    expect(parsePostimgUrl('https://i.postimg.cc/qvb8TCmk/krillion-1-plankton.jpg')).toEqual({
      kind: 'direct',
      token: 'qvb8TCmk',
      cleanedUrl: 'https://i.postimg.cc/qvb8TCmk/krillion-1-plankton.jpg',
      hadDownloadParam: false,
    });

    expect(parsePostimgUrl('https://i.postimg.cc/9V0d2q5x/hex-tile-race.png?dl=1')).toEqual({
      kind: 'direct',
      token: '9V0d2q5x',
      cleanedUrl: 'https://i.postimg.cc/9V0d2q5x/hex-tile-race.png',
      hadDownloadParam: true,
    });

    expect(parsePostimgUrl('https://postimg.cc/gallery/abc12345')).toBeNull();
    expect(parsePostimgUrl('https://postimg.cc/gallery')).toBeNull();
    expect(parsePostimgUrl('https://example.com/k2SVND3Z')).toBeNull();
    expect(parsePostimgUrl('https://evil-postimg.cc/k2SVND3Z')).toBeNull();
  });

  it('client inspectPostimgUrl distinguishes viewer pages from direct image URLs', () => {
    expect(inspectPostimgUrl('https://postimg.cc/k2SVND3Z')).toEqual({
      isPostimg: true,
      isViewerPage: true,
      cleanedUrl: 'https://postimg.cc/k2SVND3Z',
    });

    expect(inspectPostimgUrl('https://i.postimg.cc/9V0d2q5x/hex-tile-race.png?dl=1')).toEqual({
      isPostimg: true,
      isViewerPage: false,
      cleanedUrl: 'https://i.postimg.cc/9V0d2q5x/hex-tile-race.png',
    });

    expect(inspectPostimgUrl('https://i.imgur.com/example.png')).toEqual({
      isPostimg: false,
      isViewerPage: false,
      cleanedUrl: 'https://i.imgur.com/example.png',
    });
  });

  it('prefers id="download" over id="direct" and og:image, stripping ?dl=1 and returning lowResUrl', () => {
    expect(extractPostimgOriginalFromHtml(SAMPLE_HTML_WITH_DOWNLOAD)).toEqual({
      resolvedUrl: 'https://i.postimg.cc/vGMX5rf6/krillion-1-plankton.jpg',
      lowResUrl: 'https://i.postimg.cc/qvb8TCmk/krillion-1-plankton.jpg',
      source: 'download',
      infoLabel: '1500 x 2200 - JPG 1.8 MB',
    });

    expect(extractPostimgOriginalFromHtml(SAMPLE_HTML_DIRECT_ONLY)).toEqual({
      resolvedUrl: 'https://i.postimg.cc/AbCd1234/board.png',
      lowResUrl: null,
      source: 'direct',
      infoLabel: null,
    });

    const sameDownloadAndDirectHtml = `
      <a href="https://i.postimg.cc/AbCd1234/board.png?dl=1" id="download" title="1000 x 1000 - PNG 500 KB">Download</a>
      <input type="text" id="direct" value="https://i.postimg.cc/AbCd1234/board.png">
    `;
    expect(extractPostimgOriginalFromHtml(sameDownloadAndDirectHtml)).toEqual({
      resolvedUrl: 'https://i.postimg.cc/AbCd1234/board.png',
      lowResUrl: null,
      source: 'download',
      infoLabel: '1000 x 1000 - PNG 500 KB',
    });

    const badHostHtml = `<a href="https://evil.example/img.png" id="download">Download</a>`;
    expect(extractPostimgOriginalFromHtml(badHostHtml)).toBeNull();
  });
});

describe('resolveBoardImageUrlCore', () => {
  it('upgrades viewer page, compressed direct, and ?dl=1 links to clean full-res URL with lowResUrl', async () => {
    const mockFetch = vi.fn(async () => new Response(SAMPLE_HTML_WITH_DOWNLOAD, { status: 200 }));

    const fromPage = await resolveBoardImageUrlCore(
      { url: 'https://postimg.cc/k2SVND3Z' },
      mockFetch as unknown as typeof fetch
    );
    expect(fromPage).toEqual({
      resolvedUrl: 'https://i.postimg.cc/vGMX5rf6/krillion-1-plankton.jpg',
      lowResUrl: 'https://i.postimg.cc/qvb8TCmk/krillion-1-plankton.jpg',
      provider: 'postimg',
      upgraded: true,
      infoLabel: '1500 x 2200 - JPG 1.8 MB',
      error: null,
    });
    expect(mockFetch).toHaveBeenCalledWith(
      'https://postimg.cc/k2SVND3Z',
      expect.objectContaining({ method: 'GET' })
    );

    const fromCompressed = await resolveBoardImageUrlCore(
      { url: 'https://i.postimg.cc/qvb8TCmk/krillion-1-plankton.jpg' },
      mockFetch as unknown as typeof fetch
    );
    expect(fromCompressed.resolvedUrl).toBe('https://i.postimg.cc/vGMX5rf6/krillion-1-plankton.jpg');
    expect(fromCompressed.lowResUrl).toBe('https://i.postimg.cc/qvb8TCmk/krillion-1-plankton.jpg');
    expect(fromCompressed.upgraded).toBe(true);
    expect(mockFetch).toHaveBeenCalledWith(
      'https://postimg.cc/qvb8TCmk',
      expect.objectContaining({ method: 'GET' })
    );
  });

  it('passes non-Postimg URLs through untouched without calling fetch', async () => {
    const mockFetch = vi.fn();
    const res = await resolveBoardImageUrlCore(
      { url: 'https://cdn.example.com/board.png' },
      mockFetch as unknown as typeof fetch
    );
    expect(res).toEqual({
      resolvedUrl: 'https://cdn.example.com/board.png',
      lowResUrl: null,
      provider: null,
      upgraded: false,
      infoLabel: null,
      error: null,
    });
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('falls back cleanly for direct URLs and returns an error for viewer pages on fetch failure', async () => {
    const failingFetch = vi.fn(async () => {
      throw new Error('network down');
    });

    const directFallback = await resolveBoardImageUrlCore(
      { url: 'https://i.postimg.cc/9V0d2q5x/hex-tile-race.png?dl=1' },
      failingFetch as unknown as typeof fetch
    );
    expect(directFallback).toEqual({
      resolvedUrl: 'https://i.postimg.cc/9V0d2q5x/hex-tile-race.png',
      lowResUrl: null,
      provider: 'postimg',
      upgraded: true,
      infoLabel: null,
      error: null,
    });

    const pageError = await resolveBoardImageUrlCore(
      { url: 'https://postimg.cc/k2SVND3Z' },
      failingFetch as unknown as typeof fetch
    );
    expect(pageError.resolvedUrl).toBeNull();
    expect(pageError.error).toContain('Download original image');
  });
});

describe('multi-board image metadata isolation in boardEditor', () => {
  function makeMultiBoardDoc(): BoardDocument {
    return {
      config: {
        ...buildDefaultEventConfig({ id: 'ev_mb', pageTitle: 'Multi Board Event' }),
        boardTitle: 'Board One',
        boardImageUrl: 'https://i.postimg.cc/b1/one.png',
        boardImageLowResUrl: 'https://i.postimg.cc/b1low/one.png',
        virtualWidth: 3000,
        virtualHeight: 2000,
        boards: [
          {
            id: 'board_1',
            order: 0,
            title: 'Board One',
            hideTitleUntilUnlocked: false,
            coverImageUrl: null,
            censoredBoardImageUrl: null,
            unlockConditions: [],
          },
          {
            id: 'board_2',
            order: 1,
            title: 'Board Two',
            hideTitleUntilUnlocked: false,
            coverImageUrl: null,
            censoredBoardImageUrl: null,
            unlockConditions: [],
          },
        ],
      },
      tiles: {},
      tileOrder: [],
      boardMetaById: {
        board_1: {
          boardImageUrl: 'https://i.postimg.cc/b1/one.png',
          boardImageLowResUrl: 'https://i.postimg.cc/b1low/one.png',
          virtualWidth: 3000,
          virtualHeight: 2000,
        },
        board_2: {
          boardImageUrl: 'https://i.postimg.cc/b2/two.png',
          boardImageLowResUrl: 'https://i.postimg.cc/b2low/two.png',
          virtualWidth: 4400,
          virtualHeight: 2800,
        },
      },
    };
  }

  it('syncs primary config artwork, low-res preview & dimensions on reorder_board and delete_board', () => {
    let state = createBoardEditorState('ev_mb', makeMultiBoardDoc());

    const reordered = applyBoardCommand(state, {
      type: 'reorder_board',
      boardId: 'board_2',
      direction: 'up',
    });
    expect(reordered.ok).toBe(true);
    state = reordered.state;
    expect(state.document.config.boardTitle).toBe('Board Two');
    expect(state.document.config.boardImageUrl).toBe('https://i.postimg.cc/b2/two.png');
    expect(state.document.config.boardImageLowResUrl).toBe('https://i.postimg.cc/b2low/two.png');
    expect(state.document.config.virtualWidth).toBe(4400);
    expect(state.document.config.virtualHeight).toBe(2800);

    const deleted = applyBoardCommand(state, {
      type: 'delete_board',
      boardId: 'board_2',
    });
    expect(deleted.ok).toBe(true);
    state = deleted.state;
    expect(state.document.config.boardTitle).toBe('Board One');
    expect(state.document.config.boardImageUrl).toBe('https://i.postimg.cc/b1/one.png');
    expect(state.document.config.boardImageLowResUrl).toBe('https://i.postimg.cc/b1low/one.png');
    expect(state.document.config.virtualWidth).toBe(3000);
    expect(state.document.config.virtualHeight).toBe(2000);
  });

  it('clears stale boardImageLowResUrl when manually editing boardImageUrl', () => {
    const state = createBoardEditorState('ev_mb', makeMultiBoardDoc());

    const updatedBoard = applyBoardCommand(state, {
      type: 'update_board',
      boardId: 'board_2',
      canvasUpdates: { boardImageUrl: 'https://cdn.example.com/new-b2.png' },
    });
    expect(updatedBoard.ok).toBe(true);
    expect(updatedBoard.state.document.boardMetaById?.board_2.boardImageLowResUrl).toBeNull();

    const updatedConfig = applyBoardCommand(state, {
      type: 'update_config',
      partial: { boardImageUrl: 'https://cdn.example.com/new-primary.png' },
    });
    expect(updatedConfig.ok).toBe(true);
    expect(updatedConfig.state.document.config.boardImageLowResUrl).toBeNull();
  });

  it('hydrateBoardCanvasMeta preserves local dirty edits and non-null private board_1 artwork', () => {
    let state = createBoardEditorState('ev_mb', makeMultiBoardDoc());

    const cleanHydrated = hydrateBoardCanvasMeta(state, {
      board_1: {
        boardImageUrl: null,
        virtualWidth: 3000,
        virtualHeight: 2000,
      },
      board_2: {
        boardImageUrl: 'https://i.postimg.cc/b2/remote.png',
        boardImageLowResUrl: 'https://i.postimg.cc/b2low/remote.png',
        virtualWidth: 4400,
        virtualHeight: 2800,
      },
    });
    expect(cleanHydrated.document.boardMetaById?.board_1.boardImageUrl).toBe(
      'https://i.postimg.cc/b1/one.png'
    );
    expect(cleanHydrated.document.boardMetaById?.board_1.boardImageLowResUrl).toBe(
      'https://i.postimg.cc/b1low/one.png'
    );
    expect(cleanHydrated.document.boardMetaById?.board_2.boardImageUrl).toBe(
      'https://i.postimg.cc/b2/remote.png'
    );

    const edited = applyBoardCommand(state, {
      type: 'update_board',
      boardId: 'board_2',
      canvasUpdates: { boardImageUrl: 'https://i.postimg.cc/b2/local-edit.png' },
    });
    state = edited.state;
    expect(state.isDirty).toBe(true);

    const dirtyHydrated = hydrateBoardCanvasMeta(state, {
      board_1: {
        boardImageUrl: null,
        virtualWidth: 3000,
        virtualHeight: 2000,
      },
      board_2: {
        boardImageUrl: 'https://i.postimg.cc/b2/stale-remote.png',
        virtualWidth: 4400,
        virtualHeight: 2800,
      },
    });
    expect(dirtyHydrated.document.boardMetaById?.board_2.boardImageUrl).toBe(
      'https://i.postimg.cc/b2/local-edit.png'
    );
  });

  it('strips boardImageLowResUrl in protected events and keeps live docs without it valid', () => {
    const config = buildDefaultEventConfig({
      id: 'ev_priv',
      pageTitle: 'Secret Event',
      boardImageUrl: 'https://i.postimg.cc/full/board.jpg',
      boardImageLowResUrl: 'https://i.postimg.cc/low/board.jpg',
      setupModeEnabled: true,
    });

    const protectedProj = projectBoardStorage({ config, status: 'draft' });
    expect(protectedProj.publicConfig.boardImageUrl).toBeNull();
    expect(protectedProj.publicConfig.boardImageLowResUrl).toBeNull();
    expect(protectedProj.privateConfig.boardImageUrl).toBe('https://i.postimg.cc/full/board.jpg');
    expect(protectedProj.privateConfig.boardImageLowResUrl).toBe(
      'https://i.postimg.cc/low/board.jpg'
    );

    const liveProj = projectBoardStorage({
      config: { ...config, setupModeEnabled: false },
      status: 'active',
    });
    expect(liveProj.publicConfig.boardImageLowResUrl).toBe('https://i.postimg.cc/low/board.jpg');

    // Rule 6: existing live docs omitting boardImageLowResUrl parse cleanly
    expect(() =>
      EventConfigSchema.parse({ id: 'legacy_ev', pageTitle: 'Live Event', boardImageUrl: 'https://i.postimg.cc/a/b.jpg' })
    ).not.toThrow();
    expect(() =>
      EventPrivateConfigSchema.parse({ boardImageUrl: 'https://i.postimg.cc/a/b.jpg' })
    ).not.toThrow();
    expect(() =>
      BoardDocSchema.parse({ id: 'board_1', eventId: 'legacy_ev', boardImageUrl: 'https://i.postimg.cc/a/b.jpg' })
    ).not.toThrow();
  });
});
