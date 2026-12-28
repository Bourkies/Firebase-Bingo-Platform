export const BOARD_HERO_COLLAPSE_BREAKPOINT_PX = 900;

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
