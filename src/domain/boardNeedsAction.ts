export interface NeedsActionBoardRef {
  id: string;
  order: number;
}

export interface NeedsActionTileRef {
  boardId?: string | null;
}

export interface NeedsActionStateRef {
  status?: string | null;
}

export interface TeamNeedsActionSummary {
  totalCount: number;
  tileIds: string[];
  countsByBoardId: Record<string, number>;
  boardIdsWithAction: string[];
  unresolvedTileIds: string[];
}

/**
 * Summarizes every `needs_action` tile across all boards from a team's single
 * progress map (`progression.tileStates`). Zero extra reads when tile metadata
 * is already known; tiles from unloaded per-board docs are listed in `unresolvedTileIds`.
 */
export function summarizeTeamNeedsAction(params: {
  tileStates: Record<string, NeedsActionStateRef | undefined>;
  boards: ReadonlyArray<NeedsActionBoardRef>;
  knownTiles: Record<string, NeedsActionTileRef | undefined>;
  defaultBoardId: string;
}): TeamNeedsActionSummary {
  const { tileStates, boards, knownTiles, defaultBoardId } = params;
  const countsByBoardId: Record<string, number> = {};
  const tileIds: string[] = [];
  const unresolvedTileIds: string[] = [];

  for (const [tileId, state] of Object.entries(tileStates)) {
    if (state?.status !== 'needs_action') continue;
    tileIds.push(tileId);
    const tileMeta = knownTiles[tileId];
    if (!tileMeta) {
      unresolvedTileIds.push(tileId);
      continue;
    }
    const boardId =
      tileMeta.boardId && tileMeta.boardId.trim().length > 0
        ? tileMeta.boardId.trim()
        : defaultBoardId;
    countsByBoardId[boardId] = (countsByBoardId[boardId] ?? 0) + 1;
  }

  const orderedBoards = [...boards].sort((a, b) => a.order - b.order);
  const boardIdsWithAction = orderedBoards
    .map((b) => b.id)
    .filter((id) => (countsByBoardId[id] ?? 0) > 0);

  return {
    totalCount: tileIds.length,
    tileIds,
    countsByBoardId,
    boardIdsWithAction,
    unresolvedTileIds,
  };
}

/**
 * Picks the next board containing a `needs_action` tile when clicking the hero alert:
 * - Not on a flagged board -> jumps to the first flagged board (in board order).
 * - Already on a flagged board -> cycles to the next flagged board (wrapping around).
 */
export function pickNextNeedsActionBoard(
  boardIdsWithAction: readonly string[],
  activeBoardId: string
): string | null {
  if (boardIdsWithAction.length === 0) return null;
  const currentIdx = boardIdsWithAction.indexOf(activeBoardId);
  if (currentIdx === -1) return boardIdsWithAction[0];
  return boardIdsWithAction[(currentIdx + 1) % boardIdsWithAction.length];
}
