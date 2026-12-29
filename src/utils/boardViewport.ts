export const BOARD_HERO_COLLAPSE_BREAKPOINT_PX = 900;

export const MIN_CANVAS_SCALE = 0.06;
export const MAX_CANVAS_SCALE = 3.5;

export const MOBILE_TOUCH_MEDIA_QUERY = '(hover: none) and (pointer: coarse)';

/**
 * Detects phones and touch-primary tablets (`(hover: none) and (pointer: coarse)`),
 * leaving desktop PCs and touchscreen laptops with a mouse/trackpad unaffected.
 */
export function isMobileTouchViewport(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia(MOBILE_TOUCH_MEDIA_QUERY).matches;
}

export type BoardCanvasHeightPreset = 'auto' | 'compact' | 'tall';

export interface BoardViewTransform {
  scale: number;
  panX: number;
  panY: number;
}

export interface BoardSessionState {
  teamId: string | null;
  boardId: string | null;
  heightPreset: BoardCanvasHeightPreset;
  transformsByBoardId: Record<string, BoardViewTransform>;
}

const VALID_HEIGHT_PRESETS: ReadonlySet<string> = new Set([
  'auto',
  'compact',
  'tall',
]);

export function getBoardSessionStorageKey(eventId: string): string {
  return `bingo_board_session_v1_${eventId}`;
}

export function createEmptyBoardSessionState(): BoardSessionState {
  return {
    teamId: null,
    boardId: null,
    heightPreset: 'auto',
    transformsByBoardId: {},
  };
}

/**
 * Computes the scale that fits the virtual board inside the container with 16px breathing room
 * on each side. Allows scaling below 0.12 so large boards fit cleanly on 320px–375px phones.
 */
export function computeFitScale(
  containerWidth: number,
  containerHeight: number,
  virtualWidth: number,
  virtualHeight: number
): number {
  if (
    !Number.isFinite(containerWidth) ||
    !Number.isFinite(containerHeight) ||
    !Number.isFinite(virtualWidth) ||
    !Number.isFinite(virtualHeight) ||
    containerWidth <= 0 ||
    containerHeight <= 0 ||
    virtualWidth <= 0 ||
    virtualHeight <= 0
  ) {
    return 1;
  }
  const scaleX = (containerWidth - 32) / virtualWidth;
  const scaleY = (containerHeight - 32) / virtualHeight;
  return Math.max(MIN_CANVAS_SCALE, Math.min(2.5, Math.min(scaleX, scaleY)));
}

/**
 * Returns true when the canvas is meaningfully zoomed in past its Fit scale
 * (with a 3% tolerance so floating-point rounding never traps touch scrolling).
 */
export function isCanvasZoomedIn(scale: number, fitScale: number): boolean {
  return (
    Number.isFinite(scale) &&
    Number.isFinite(fitScale) &&
    fitScale > 0 &&
    scale > fitScale * 1.03
  );
}

/**
 * Softly clamps canvas pan coordinates so the board can never be flung off-screen,
 * while guaranteeing the centered Fit position is always inside the allowed range
 * and leaving comfortable edge clearance for floating toolbar controls.
 */
export function clampCanvasPan(input: {
  panX: number;
  panY: number;
  scale: number;
  containerWidth: number;
  containerHeight: number;
  virtualWidth: number;
  virtualHeight: number;
}): { x: number; y: number } {
  const { panX, panY, scale, containerWidth, containerHeight, virtualWidth, virtualHeight } = input;
  if (
    containerWidth <= 0 ||
    containerHeight <= 0 ||
    virtualWidth <= 0 ||
    virtualHeight <= 0 ||
    scale <= 0
  ) {
    return { x: panX, y: panY };
  }

  const boardW = virtualWidth * scale;
  const boardH = virtualHeight * scale;
  const pad = Math.min(72, Math.max(20, Math.round(Math.min(containerWidth, containerHeight) * 0.18)));

  const centeredX = (containerWidth - boardW) / 2;
  const minX =
    boardW <= containerWidth - pad * 2
      ? Math.min(centeredX, pad)
      : containerWidth - boardW - pad;
  const maxX =
    boardW <= containerWidth - pad * 2
      ? Math.max(centeredX, containerWidth - boardW - pad)
      : pad;

  const centeredY = (containerHeight - boardH) / 2;
  const minY =
    boardH <= containerHeight - pad * 2
      ? Math.min(centeredY, pad)
      : containerHeight - boardH - pad;
  const maxY =
    boardH <= containerHeight - pad * 2
      ? Math.max(centeredY, containerHeight - boardH - pad)
      : pad;

  return {
    x: Math.max(minX, Math.min(maxX, panX)),
    y: Math.max(minY, Math.min(maxY, panY)),
  };
}

/**
 * Computes scale and pan for a 2-finger pinch + simultaneous pan gesture,
 * anchoring the virtual point under the initial midpoint to the current midpoint.
 */
export function computePinchTransform(input: {
  startPanX: number;
  startPanY: number;
  startScale: number;
  startMidX: number;
  startMidY: number;
  startDistance: number;
  currentMidX: number;
  currentMidY: number;
  currentDistance: number;
  minScale?: number;
  maxScale?: number;
}): { scale: number; panX: number; panY: number } {
  const minScale = input.minScale ?? MIN_CANVAS_SCALE;
  const maxScale = input.maxScale ?? MAX_CANVAS_SCALE;
  const ratio = Math.max(10, input.currentDistance) / Math.max(10, input.startDistance);
  const scale = Math.max(minScale, Math.min(maxScale, input.startScale * ratio));
  const safeStartScale = input.startScale > 0 ? input.startScale : 1;
  const vx = (input.startMidX - input.startPanX) / safeStartScale;
  const vy = (input.startMidY - input.startPanY) / safeStartScale;
  return {
    scale,
    panX: input.currentMidX - vx * scale,
    panY: input.currentMidY - vy * scale,
  };
}

/**
 * Continuous fluid height curve for the Board Hero banner (`medium`: 96px–176px).
 * Produces the exact same pixel height immediately above and below the 900px collapse
 * breakpoint so desktop-to-mobile transitions never jump abruptly.
 */
export function computeFluidBoardHeroHeightPx(containerWidthPx: number): number {
  const safeWidth = Number.isFinite(containerWidthPx) ? Math.max(0, containerWidthPx) : 0;
  return Math.round(Math.max(96, Math.min(176, 66 + safeWidth * 0.082)));
}

/**
 * Computes the virtual board canvas container height for `aspect_tall` sizing mode.
 * Wide boards shrink neatly to their natural aspect ratio; tall/portrait boards cap at 88vh
 * unless the user chooses the `compact` or `tall` toolbar preset.
 */
export function computeBoardCanvasHeightPx(input: {
  containerWidth: number;
  viewportHeight: number;
  virtualWidth: number;
  virtualHeight: number;
  preset: BoardCanvasHeightPreset;
}): number {
  const safeVh = Number.isFinite(input.viewportHeight)
    ? Math.max(320, input.viewportHeight)
    : 800;

  if (input.preset === 'compact') {
    return Math.max(300, Math.round(safeVh * 0.48));
  }
  if (input.preset === 'tall') {
    return Math.max(460, Math.round(safeVh * 0.85));
  }

  const safeCw = Number.isFinite(input.containerWidth)
    ? Math.max(240, input.containerWidth)
    : 960;
  const safeVw =
    Number.isFinite(input.virtualWidth) && input.virtualWidth > 0 ? input.virtualWidth : 3000;
  const safeBoardH =
    Number.isFinite(input.virtualHeight) && input.virtualHeight > 0 ? input.virtualHeight : 2000;

  const naturalH = Math.ceil(safeCw * (safeBoardH / safeVw) + 24);
  const max88 = Math.max(320, Math.round(safeVh * 0.88));
  return Math.max(280, Math.min(max88, naturalH));
}

function isValidTransform(value: unknown): value is BoardViewTransform {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.scale === 'number' &&
    Number.isFinite(candidate.scale) &&
    candidate.scale > 0 &&
    typeof candidate.panX === 'number' &&
    Number.isFinite(candidate.panX) &&
    typeof candidate.panY === 'number' &&
    Number.isFinite(candidate.panY)
  );
}

function resolveDefaultSessionStorage(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.sessionStorage : null;
  } catch {
    return null;
  }
}

export function loadBoardSessionState(
  eventId: string,
  storage?: Pick<Storage, 'getItem'> | null
): BoardSessionState {
  const empty = createEmptyBoardSessionState();
  if (!eventId) return empty;
  const target = storage === undefined ? resolveDefaultSessionStorage() : storage;
  if (!target) return empty;

  try {
    const raw = target.getItem(getBoardSessionStorageKey(eventId));
    if (!raw) return empty;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return empty;
    const obj = parsed as Record<string, unknown>;

    const teamId = typeof obj.teamId === 'string' && obj.teamId.trim() ? obj.teamId : null;
    const boardId = typeof obj.boardId === 'string' && obj.boardId.trim() ? obj.boardId : null;
    const heightPreset: BoardCanvasHeightPreset =
      typeof obj.heightPreset === 'string' && VALID_HEIGHT_PRESETS.has(obj.heightPreset)
        ? (obj.heightPreset as BoardCanvasHeightPreset)
        : 'auto';

    const transformsByBoardId: Record<string, BoardViewTransform> = {};
    if (obj.transformsByBoardId && typeof obj.transformsByBoardId === 'object') {
      for (const [key, val] of Object.entries(obj.transformsByBoardId as Record<string, unknown>)) {
        if (isValidTransform(val)) {
          transformsByBoardId[key] = {
            scale: val.scale,
            panX: val.panX,
            panY: val.panY,
          };
        }
      }
    }

    return { teamId, boardId, heightPreset, transformsByBoardId };
  } catch {
    return empty;
  }
}

export function saveBoardSessionState(
  eventId: string,
  state: BoardSessionState,
  storage?: Pick<Storage, 'setItem'> | null
): void {
  if (!eventId) return;
  const target = storage === undefined ? resolveDefaultSessionStorage() : storage;
  if (!target) return;

  try {
    target.setItem(getBoardSessionStorageKey(eventId), JSON.stringify(state));
  } catch {
    // Ignore storage quota / private browsing errors
  }
}

/**
 * Resolves the initial team displayed on the Board Page under `session_own` semantics:
 * - Locked-to-own private boards always pin to the user's own team.
 * - Otherwise prefer last viewed team in the current tab session, then own team,
 *   then current selected team, then the first available team.
 */
export function resolveInitialBoardTeamId(input: {
  userTeamId: string | null;
  isTeamLockedToOwn: boolean;
  sessionTeamId: string | null;
  availableTeamIds: readonly string[];
  currentSelectedTeamId: string | null;
}): string | null {
  const { userTeamId, isTeamLockedToOwn, sessionTeamId, availableTeamIds, currentSelectedTeamId } =
    input;

  if (isTeamLockedToOwn) {
    return userTeamId && availableTeamIds.includes(userTeamId) ? userTeamId : null;
  }
  if (sessionTeamId && availableTeamIds.includes(sessionTeamId)) {
    return sessionTeamId;
  }
  if (userTeamId && availableTeamIds.includes(userTeamId)) {
    return userTeamId;
  }
  if (currentSelectedTeamId && availableTeamIds.includes(currentSelectedTeamId)) {
    return currentSelectedTeamId;
  }
  return availableTeamIds[0] ?? null;
}

/**
 * Filters rendered board tiles by status chip and inline search query.
 * When `isCensored` is true, tile names are never matched so spoiler titles cannot be probed.
 */
export function filterBoardTilesBySearch<T extends { id: string; name: string }, S extends string = string>(
  items: ReadonlyArray<{ tile: T; status: S }>,
  input: {
    activeFilter: string;
    searchQuery: string;
    isCensored: boolean;
  }
): Array<{ tile: T; status: S }> {
  const normalizedQuery = input.searchQuery.trim().toLowerCase();
  return items.filter(({ tile, status }) => {
    if (input.activeFilter !== 'all' && status !== input.activeFilter) {
      return false;
    }
    if (!normalizedQuery) return true;
    if (tile.id.toLowerCase().includes(normalizedQuery)) return true;
    if (!input.isCensored && tile.name.toLowerCase().includes(normalizedQuery)) return true;
    return false;
  });
}

/**
 * Strips Markdown formatting, URLs, and Discord timestamp tags into a clean single-line
 * string suitable for text search and compact result snippets.
 */
export function stripMarkdownForSearch(raw: string): string {
  if (!raw) return '';
  return raw
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/<t:-?\d{1,13}(?::[tTdDfFR])?>/g, ' ')
    .replace(/https?:\/\/\S+/gi, ' ')
    .replace(/[*~_`]+/g, '')
    .replace(/^\s*[-*]\s+/gm, '')
    .replace(/^\s*\d+\.\s+/gm, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export interface SearchableBoardTileInput<
  T extends { id: string; name: string; description?: string },
  S extends string = string,
> {
  tile: T;
  status: S;
  boardId: string;
  boardTitle: string;
  boardOrder: number;
}

export interface BoardTileSearchResult<
  T extends { id: string; name: string; description?: string },
  S extends string = string,
> extends SearchableBoardTileInput<T, S> {
  plainDescription: string;
}

/**
 * Searches visible/unlocked board tiles by ID, name, Markdown-stripped description,
 * and status label. Respects `isCensored` so spoiler titles/descriptions cannot be probed.
 */
export function searchVisibleBoardTiles<
  T extends { id: string; name: string; description?: string },
  S extends string = string,
>(
  items: ReadonlyArray<SearchableBoardTileInput<T, S>>,
  input: {
    query: string;
    isCensored: boolean;
    getStatusLabel: (status: S) => string;
  }
): Array<BoardTileSearchResult<T, S>> {
  const q = input.query.trim().toLowerCase();
  if (!q) return [];

  const scored: Array<{
    rank: number;
    idx: number;
    result: BoardTileSearchResult<T, S>;
  }> = [];

  for (let i = 0; i < items.length; i += 1) {
    const item = items[i];
    const idLower = item.tile.id.toLowerCase();
    const nameLower = input.isCensored ? '' : (item.tile.name || '').toLowerCase();
    const plainDescription = input.isCensored
      ? ''
      : stripMarkdownForSearch(item.tile.description || '');
    const descLower = plainDescription.toLowerCase();
    const statusLower = input.isCensored
      ? ''
      : input.getStatusLabel(item.status).toLowerCase();

    let rank = -1;
    if (idLower === q) rank = 0;
    else if (idLower.startsWith(q)) rank = 1;
    else if (idLower.includes(q)) rank = 2;
    else if (!input.isCensored && nameLower.includes(q)) rank = 3;
    else if (!input.isCensored && (descLower.includes(q) || statusLower.includes(q))) rank = 4;

    if (rank === -1) continue;
    scored.push({
      rank,
      idx: i,
      result: {
        ...item,
        plainDescription,
      },
    });
  }

  scored.sort((a, b) => {
    if (a.rank !== b.rank) return a.rank - b.rank;
    if (a.result.boardOrder !== b.result.boardOrder) {
      return a.result.boardOrder - b.result.boardOrder;
    }
    return a.idx - b.idx;
  });

  return scored.map((entry) => entry.result);
}
