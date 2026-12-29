import { describe, expect, it } from 'vitest';
import {
  BOARD_HERO_COLLAPSE_BREAKPOINT_PX,
  MAX_CANVAS_SCALE,
  MIN_CANVAS_SCALE,
  MOBILE_TOUCH_MEDIA_QUERY,
  clampCanvasPan,
  computeBoardCanvasHeightPx,
  computeFitScale,
  computeFluidBoardHeroHeightPx,
  computePinchTransform,
  filterBoardTilesBySearch,
  isCanvasZoomedIn,
  isMobileTouchViewport,
  loadBoardSessionState,
  resolveInitialBoardTeamId,
  saveBoardSessionState,
  searchVisibleBoardTiles,
  stripMarkdownForSearch,
} from '../src/utils/boardViewport';

function createMemoryStorage() {
  const data = new Map<string, string>();
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      data.set(key, value);
    },
  };
}

describe('boardViewport utilities', () => {
  it('computes a continuous fluid hero banner height across the 900px collapse breakpoint', () => {
    expect(BOARD_HERO_COLLAPSE_BREAKPOINT_PX).toBe(900);
    expect(computeFluidBoardHeroHeightPx(300)).toBe(96);
    expect(computeFluidBoardHeroHeightPx(0)).toBe(96);
    expect(computeFluidBoardHeroHeightPx(1600)).toBe(176);

    const below = computeFluidBoardHeroHeightPx(899);
    const at = computeFluidBoardHeroHeightPx(900);
    const above = computeFluidBoardHeroHeightPx(901);
    expect(Math.abs(above - below)).toBeLessThanOrEqual(1);
    expect(at).toBe(140);
  });

  it('computes aspect-tall canvas height across wide, ultra-wide, square, portrait, and presets', () => {
    // Wide 3:2 shrinks naturally instead of leaving dead space
    expect(
      computeBoardCanvasHeightPx({
        containerWidth: 900,
        viewportHeight: 900,
        virtualWidth: 3000,
        virtualHeight: 2000,
        preset: 'auto',
      })
    ).toBe(624);

    // Ultra-wide shrinks tightly
    expect(
      computeBoardCanvasHeightPx({
        containerWidth: 1000,
        viewportHeight: 900,
        virtualWidth: 3600,
        virtualHeight: 1400,
        preset: 'auto',
      })
    ).toBe(413);

    // Portrait caps at 88vh
    expect(
      computeBoardCanvasHeightPx({
        containerWidth: 1000,
        viewportHeight: 900,
        virtualWidth: 1500,
        virtualHeight: 2200,
        preset: 'auto',
      })
    ).toBe(792);

    // Square respects 88vh cap when tall
    expect(
      computeBoardCanvasHeightPx({
        containerWidth: 1000,
        viewportHeight: 800,
        virtualWidth: 2000,
        virtualHeight: 2000,
        preset: 'auto',
      })
    ).toBe(704);

    // Presets
    expect(
      computeBoardCanvasHeightPx({
        containerWidth: 1000,
        viewportHeight: 1000,
        virtualWidth: 1500,
        virtualHeight: 2200,
        preset: 'compact',
      })
    ).toBe(480);

    expect(
      computeBoardCanvasHeightPx({
        containerWidth: 1000,
        viewportHeight: 1000,
        virtualWidth: 3600,
        virtualHeight: 1400,
        preset: 'tall',
      })
    ).toBe(850);

    // Small viewport floor
    expect(
      computeBoardCanvasHeightPx({
        containerWidth: 320,
        viewportHeight: 500,
        virtualWidth: 3600,
        virtualHeight: 1400,
        preset: 'auto',
      })
    ).toBe(280);
  });

  it('exposes mobile touch media query and safely returns false outside browsers', () => {
    expect(MOBILE_TOUCH_MEDIA_QUERY).toBe('(hover: none) and (pointer: coarse)');
    expect(isMobileTouchViewport()).toBe(false);
  });

  it('persists and validates board session state safely', () => {
    const storage = createMemoryStorage();
    saveBoardSessionState(
      'ev_1',
      {
        teamId: 'team_a',
        boardId: 'board_2',
        heightPreset: 'tall',
        transformsByBoardId: {
          board_1: { scale: 1.25, panX: 40, panY: -20 },
          board_2: { scale: 0.75, panX: 0, panY: 12 },
        },
      },
      storage
    );

    expect(loadBoardSessionState('ev_1', storage)).toEqual({
      teamId: 'team_a',
      boardId: 'board_2',
      heightPreset: 'tall',
      transformsByBoardId: {
        board_1: { scale: 1.25, panX: 40, panY: -20 },
        board_2: { scale: 0.75, panX: 0, panY: 12 },
      },
    });

    // Malformed JSON and invalid transforms recover cleanly
    storage.setItem('bingo_board_session_v1_bad', '{not-json');
    expect(loadBoardSessionState('bad', storage)).toEqual({
      teamId: null,
      boardId: null,
      heightPreset: 'auto',
      transformsByBoardId: {},
    });

    storage.setItem(
      'bingo_board_session_v1_partial',
      JSON.stringify({
        teamId: 'team_x',
        heightPreset: 'invalid',
        transformsByBoardId: {
          b1: { scale: -1, panX: 0, panY: 0 },
          b2: { scale: 1.5, panX: 10, panY: 20 },
        },
      })
    );
    expect(loadBoardSessionState('partial', storage)).toEqual({
      teamId: 'team_x',
      boardId: null,
      heightPreset: 'auto',
      transformsByBoardId: {
        b2: { scale: 1.5, panX: 10, panY: 20 },
      },
    });

    // Throwing storage never crashes
    const brokenStorage = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('quota');
      },
    };
    expect(() =>
      saveBoardSessionState(
        'ev_1',
        { teamId: 't1', boardId: 'b1', heightPreset: 'auto', transformsByBoardId: {} },
        brokenStorage
      )
    ).not.toThrow();
    expect(loadBoardSessionState('ev_1', brokenStorage)).toEqual({
      teamId: null,
      boardId: null,
      heightPreset: 'auto',
      transformsByBoardId: {},
    });
  });

  it('resolves initial board team under session_own semantics', () => {
    const teams = ['t1', 't2', 't3'];

    // Fresh tab: picks own team
    expect(
      resolveInitialBoardTeamId({
        userTeamId: 't2',
        isTeamLockedToOwn: false,
        sessionTeamId: null,
        availableTeamIds: teams,
        currentSelectedTeamId: null,
      })
    ).toBe('t2');

    // Return within session: keeps last viewed rival
    expect(
      resolveInitialBoardTeamId({
        userTeamId: 't2',
        isTeamLockedToOwn: false,
        sessionTeamId: 't3',
        availableTeamIds: teams,
        currentSelectedTeamId: null,
      })
    ).toBe('t3');

    // Stale/deleted session team falls back to own team
    expect(
      resolveInitialBoardTeamId({
        userTeamId: 't2',
        isTeamLockedToOwn: false,
        sessionTeamId: 't_deleted',
        availableTeamIds: teams,
        currentSelectedTeamId: null,
      })
    ).toBe('t2');

    // Locked-to-own private board overrides session rival
    expect(
      resolveInitialBoardTeamId({
        userTeamId: 't2',
        isTeamLockedToOwn: true,
        sessionTeamId: 't3',
        availableTeamIds: teams,
        currentSelectedTeamId: 't1',
      })
    ).toBe('t2');

    // Spectator with no own or session team defaults to first available
    expect(
      resolveInitialBoardTeamId({
        userTeamId: null,
        isTeamLockedToOwn: false,
        sessionTeamId: null,
        availableTeamIds: teams,
        currentSelectedTeamId: null,
      })
    ).toBe('t1');
  });

  it('filters board tiles by status and search query without leaking censored names', () => {
    const items = [
      { tile: { id: 'P1', name: 'Dragon defender' }, status: 'verified' },
      { tile: { id: 'P2', name: 'Fire cape' }, status: 'needs_action' },
      { tile: { id: 'P3', name: 'Hespori seed' }, status: 'unlocked' },
    ];

    expect(
      filterBoardTilesBySearch(items, {
        activeFilter: 'needs_action',
        searchQuery: '',
        isCensored: false,
      }).map((i) => i.tile.id)
    ).toEqual(['P2']);

    expect(
      filterBoardTilesBySearch(items, {
        activeFilter: 'all',
        searchQuery: 'dragon',
        isCensored: false,
      }).map((i) => i.tile.id)
    ).toEqual(['P1']);

    // Censored mode prevents name probing while still matching tile ID
    expect(
      filterBoardTilesBySearch(items, {
        activeFilter: 'all',
        searchQuery: 'dragon',
        isCensored: true,
      })
    ).toEqual([]);

    expect(
      filterBoardTilesBySearch(items, {
        activeFilter: 'all',
        searchQuery: 'p2',
        isCensored: true,
      }).map((i) => i.tile.id)
    ).toEqual(['P2']);
  });

  it('strips Markdown syntax, URLs, and Discord timestamps for clean search snippets', () => {
    const raw =
      '**Get** a [Barronite mace](https://oldschool.runescape.wiki/w/Barronite_mace)\n![Ref](https://i.postimg.cc/abc/drop.png)\n- Before <t:1798467000:R>';
    const clean = stripMarkdownForSearch(raw);
    expect(clean).toBe('Get a Barronite mace Ref Before');
    expect(clean).not.toContain('https://');
    expect(clean).not.toContain('postimg');
    expect(clean).not.toContain('<t:');
  });

  it('searches across visible boards by ID, name, description, and status with censoring safety and ranking', () => {
    const items = [
      {
        tile: { id: 'T12', name: 'Barrows Unique', description: 'Any brother item' },
        status: 'unlocked',
        boardId: 'b1',
        boardTitle: 'Stage 1',
        boardOrder: 0,
      },
      {
        tile: { id: 'T1', name: 'Dragon Warhammer', description: 'See https://postimg.cc/xyz' },
        status: 'verified',
        boardId: 'b1',
        boardTitle: 'Stage 1',
        boardOrder: 0,
      },
      {
        tile: { id: 'B2-T1', name: 'Zulrah Drop', description: 'Obtain **magic fang**' },
        status: 'needs_action',
        boardId: 'b2',
        boardTitle: 'Stage 2',
        boardOrder: 1,
      },
    ];
    const getStatusLabel = (s: string) =>
      s === 'verified' ? 'Verified' : s === 'needs_action' ? 'Needs Action' : 'Unlocked';

    // Exact ID ranks ahead of prefix / substring ID matches
    expect(
      searchVisibleBoardTiles(items, { query: 't1', isCensored: false, getStatusLabel }).map(
        (r) => r.tile.id
      )
    ).toEqual(['T1', 'T12', 'B2-T1']);

    // Description match ignores raw Markdown URLs
    expect(
      searchVisibleBoardTiles(items, { query: 'postimg', isCensored: false, getStatusLabel })
    ).toEqual([]);
    expect(
      searchVisibleBoardTiles(items, { query: 'magic fang', isCensored: false, getStatusLabel }).map(
        (r) => r.tile.id
      )
    ).toEqual(['B2-T1']);

    // Status match works across boards
    expect(
      searchVisibleBoardTiles(items, {
        query: 'needs action',
        isCensored: false,
        getStatusLabel,
      }).map((r) => r.tile.id)
    ).toEqual(['B2-T1']);

    // Censored mode matches ID only and strips description
    expect(
      searchVisibleBoardTiles(items, { query: 'magic fang', isCensored: true, getStatusLabel })
    ).toEqual([]);
    const censoredIdMatch = searchVisibleBoardTiles(items, {
      query: 't12',
      isCensored: true,
      getStatusLabel,
    });
    expect(censoredIdMatch.map((r) => r.tile.id)).toEqual(['T12']);
    expect(censoredIdMatch[0].plainDescription).toBe('');
  });

  it('computes fit scale cleanly for desktop and narrow 320px/375px mobile viewports', () => {
    // 3000x2000 board on 320x280 phone must drop below legacy 0.12 floor to avoid clipping
    const smallPhoneScale = computeFitScale(320, 280, 3000, 2000);
    expect(smallPhoneScale).toBeCloseTo(288 / 3000, 4);
    expect(smallPhoneScale).toBeLessThan(0.12);
    expect(smallPhoneScale).toBeGreaterThanOrEqual(MIN_CANVAS_SCALE);

    // 3000x2000 board on 375x320 phone
    const phoneScale = computeFitScale(375, 320, 3000, 2000);
    expect(phoneScale).toBeCloseTo(343 / 3000, 4);
    expect(phoneScale).toBeLessThan(0.12);

    // Desktop 1200x700 container
    expect(computeFitScale(1200, 700, 3000, 2000)).toBeCloseTo(668 / 2000, 4);

    // Huge board still respects MIN_CANVAS_SCALE floor
    expect(computeFitScale(320, 240, 10000, 8000)).toBe(MIN_CANVAS_SCALE);

    // Invalid dimensions fall back safely to 1
    expect(computeFitScale(0, 500, 3000, 2000)).toBe(1);
    expect(computeFitScale(500, 500, 0, 2000)).toBe(1);
  });

  it('detects zoomed-in state with a 3% tolerance around fit scale', () => {
    expect(isCanvasZoomedIn(0.5, 0.5)).toBe(false);
    expect(isCanvasZoomedIn(0.51, 0.5)).toBe(false);
    expect(isCanvasZoomedIn(0.515, 0.5)).toBe(false);
    expect(isCanvasZoomedIn(0.52, 0.5)).toBe(true);
    expect(isCanvasZoomedIn(1.2, 0.3)).toBe(true);
    expect(isCanvasZoomedIn(0.5, 0)).toBe(false);
  });

  it('softly clamps canvas pan so the board stays reachable and Fit stays centered', () => {
    // Fit centered invariant on narrow phone
    const fitScale = computeFitScale(375, 320, 3000, 2000);
    const centeredX = (375 - 3000 * fitScale) / 2;
    const centeredY = (320 - 2000 * fitScale) / 2;
    expect(
      clampCanvasPan({
        panX: centeredX,
        panY: centeredY,
        scale: fitScale,
        containerWidth: 375,
        containerHeight: 320,
        virtualWidth: 3000,
        virtualHeight: 2000,
      })
    ).toEqual({ x: centeredX, y: centeredY });

    // Trying to fling a zoomed-in board way off-screen clamps within edge clearance
    const pad = Math.min(72, Math.max(20, Math.round(Math.min(375, 320) * 0.18)));
    const zoomedScale = 0.5; // 1500x1000 rendered inside 375x320
    const flungRight = clampCanvasPan({
      panX: 5000,
      panY: 5000,
      scale: zoomedScale,
      containerWidth: 375,
      containerHeight: 320,
      virtualWidth: 3000,
      virtualHeight: 2000,
    });
    expect(flungRight).toEqual({ x: pad, y: pad });

    const flungLeft = clampCanvasPan({
      panX: -5000,
      panY: -5000,
      scale: zoomedScale,
      containerWidth: 375,
      containerHeight: 320,
      virtualWidth: 3000,
      virtualHeight: 2000,
    });
    expect(flungLeft).toEqual({
      x: 375 - 1500 - pad,
      y: 320 - 1000 - pad,
    });
  });

  it('computes 2-finger pinch zoom anchored to midpoint with simultaneous pan and bounds', () => {
    // Pure 2x zoom centered at midpoint (200, 150) keeps that virtual point stationary
    const zoomed = computePinchTransform({
      startPanX: 40,
      startPanY: 30,
      startScale: 0.5,
      startMidX: 200,
      startMidY: 150,
      startDistance: 100,
      currentMidX: 200,
      currentMidY: 150,
      currentDistance: 200,
    });
    expect(zoomed.scale).toBeCloseTo(1.0, 5);
    const startVx = (200 - 40) / 0.5;
    const startVy = (150 - 30) / 0.5;
    expect((200 - zoomed.panX) / zoomed.scale).toBeCloseTo(startVx, 5);
    expect((150 - zoomed.panY) / zoomed.scale).toBeCloseTo(startVy, 5);

    // Pure 2-finger pan keeps scale constant and shifts pan by midpoint delta
    const panned = computePinchTransform({
      startPanX: 10,
      startPanY: 20,
      startScale: 1,
      startMidX: 100,
      startMidY: 100,
      startDistance: 120,
      currentMidX: 145,
      currentMidY: 80,
      currentDistance: 120,
    });
    expect(panned).toEqual({ scale: 1, panX: 55, panY: 0 });

    // Clamps to minScale / maxScale
    const tooSmall = computePinchTransform({
      startPanX: 0,
      startPanY: 0,
      startScale: 0.2,
      startMidX: 100,
      startMidY: 100,
      startDistance: 200,
      currentMidX: 100,
      currentMidY: 100,
      currentDistance: 10,
      minScale: 0.1,
    });
    expect(tooSmall.scale).toBe(0.1);

    const tooLarge = computePinchTransform({
      startPanX: 0,
      startPanY: 0,
      startScale: 2,
      startMidX: 100,
      startMidY: 100,
      startDistance: 50,
      currentMidX: 100,
      currentMidY: 100,
      currentDistance: 500,
    });
    expect(tooLarge.scale).toBe(MAX_CANVAS_SCALE);
  });
});
