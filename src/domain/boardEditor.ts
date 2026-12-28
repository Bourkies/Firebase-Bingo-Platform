import {
  DEFAULT_BOARD_ID,
  type BoardDoc,
  type BoardIndexEntry,
  type ConditionExpression,
  type EventConfig,
  type EventMember,
  type EventMeta,
  type EventStatus,
  type StatusStyleDefinition,
  type Submission,
  type TeamDefinition,
  type TeamProgress,
  type TileBounds,
  type TileDefinition,
  type TileProgressStatus,
  type TileShape,
  type UserProfile,
} from '../types';
import {
  getReferencedTileIds,
  getTileBoardId,
  resolveEventBoards,
  resolveScoreboardVisibility,
} from './conditions';
import {
  buildEventMetaConfigPatch,
  buildEventMetaFromConfig,
  projectBoardStorage,
} from './eventLifecycle';
import {
  applyRankingEditorAction,
  type RankingEditorAction,
} from './rankingEditor';
import { buildTeamProgress } from './scoring';
import {
  CANONICAL_TILE_STATUSES,
  NUMERIC_STYLE_KEYS,
  applyShapeToBoardStylesAndTiles,
  getConfigDefaultShape,
  getStatusStyleDefinition,
  mergeTileOverrides,
  normalizeShapeName,
  normalizeStatusStylesMap,
  normalizeTileOverridesMap,
  normalizeTileStatus,
  type TileOverridesMap,
  parseStyleBoolean,
  parseStyleNumber,
} from './tileStyle';

export const MAX_EDITOR_HISTORY = 40;
export const MIN_VIRTUAL_DIM = 300;
export const MAX_VIRTUAL_DIM = 20000;
export const MIN_TILE_SIZE = 24;

export const STARTER_TEMPLATE_TILES: Record<string, TileDefinition> = {
  tile_1: {
    id: 'tile_1',
    docId: 'tile_1',
    name: 'Barrows Gloves',
    description: 'Obtain a pair of Barrows Gloves or complete Recipe for Disaster.',
    points: 3,
    shape: 'hexagon',
    polygonPoints: [],
    bounds: { x: 300, y: 350, width: 280, height: 240 },
    rotation: 0,
    prerequisites: [],
    overrides: null,
    iconUrl: null,
    wikiUrl: 'https://oldschool.runescape.wiki/w/Barrows_gloves',
    tier: 'medium',
    category: 'questing',
    isCensored: false,
    customStyles: null,
  },
  tile_2: {
    id: 'tile_2',
    docId: 'tile_2',
    name: 'Fire Cape',
    description: 'Defeat TzTok-Jad in the TzHaar Fight Cave.',
    points: 2,
    shape: 'hexagon',
    polygonPoints: [],
    bounds: { x: 620, y: 350, width: 280, height: 240 },
    rotation: 0,
    prerequisites: [['tile_1']],
    overrides: null,
    iconUrl: null,
    wikiUrl: 'https://oldschool.runescape.wiki/w/Fire_cape',
    tier: 'medium',
    category: 'bossing',
    isCensored: false,
    customStyles: null,
  },
  tile_3: {
    id: 'tile_3',
    docId: 'tile_3',
    name: 'Zulrah Unique',
    description: 'Obtain any unique drop from Zulrah (Blowpipe, Magic Fang, Serpentine Visage, Onyx).',
    points: 4,
    shape: 'hexagon',
    polygonPoints: [],
    bounds: { x: 940, y: 350, width: 280, height: 240 },
    rotation: 0,
    prerequisites: [['tile_1']],
    overrides: null,
    iconUrl: null,
    wikiUrl: 'https://oldschool.runescape.wiki/w/Zulrah',
    tier: 'hard',
    category: 'bossing',
    isCensored: false,
    customStyles: null,
  },
  tile_4: {
    id: 'tile_4',
    docId: 'tile_4',
    name: 'Bandos Tassets',
    description: 'Obtain Bandos Tassets from General Graardor or his bodyguards.',
    points: 5,
    shape: 'hexagon',
    polygonPoints: [],
    bounds: { x: 1260, y: 350, width: 280, height: 240 },
    rotation: 0,
    prerequisites: [['tile_2', 'tile_3']],
    overrides: null,
    iconUrl: null,
    wikiUrl: 'https://oldschool.runescape.wiki/w/Bandos_tassets',
    tier: 'hard',
    category: 'gwd',
    isCensored: false,
    customStyles: null,
  },
  tile_5: {
    id: 'tile_5',
    docId: 'tile_5',
    name: 'Infernal Cape',
    description: 'Complete the Inferno and obtain the Infernal Cape.',
    points: 15,
    shape: 'triangle',
    polygonPoints: [],
    bounds: { x: 1580, y: 350, width: 280, height: 240 },
    rotation: 0,
    prerequisites: [['tile_4']],
    overrides: null,
    iconUrl: null,
    wikiUrl: 'https://oldschool.runescape.wiki/w/Infernal_cape',
    tier: 'elite',
    category: 'endgame',
    isCensored: false,
    customStyles: null,
  },
  tile_6: {
    id: 'tile_6',
    docId: 'tile_6',
    name: 'Torva Platebody',
    description: 'Obtain a Torva Platebody from Nex.',
    points: 10,
    shape: 'rectangle',
    polygonPoints: [],
    bounds: { x: 940, y: 640, width: 280, height: 240 },
    rotation: 0,
    prerequisites: [['tile_3']],
    overrides: null,
    iconUrl: null,
    wikiUrl: 'https://oldschool.runescape.wiki/w/Torva_platebody',
    tier: 'elite',
    category: 'nex',
    isCensored: false,
    customStyles: null,
  },
};

export interface BoardCanvasMeta {
  boardImageUrl: string | null;
  boardImageLowResUrl?: string | null;
  canvasBackgroundColor?: string | null;
  virtualWidth: number;
  virtualHeight: number;
}

export interface BoardDocument {
  config: EventConfig;
  tiles: Record<string, TileDefinition>;
  tileOrder: string[];
  boardMetaById?: Record<string, BoardCanvasMeta>;
}

export interface BoardImportWarning {
  code:
    | 'dangling_prerequisite'
    | 'prerequisite_cycle'
    | 'empty_group_stripped'
    | 'self_reference_stripped';
  tileId: string;
  message: string;
}

export interface BoardEditorState {
  eventId: string;
  document: BoardDocument;
  activeBoardId: string;
  selectedTileId: string;
  past: BoardDocument[];
  future: BoardDocument[];
  isDirty: boolean;
  baseSignature: string;
  remotePending: BoardDocument | null;
  lastImportWarnings: BoardImportWarning[];
}

export type BoardCommandResult =
  | { ok: true; state: BoardEditorState; warnings?: BoardImportWarning[] }
  | { ok: false; error: string; state: BoardEditorState };

export interface SaveBoardParams {
  eventId: string;
  document: BoardDocument;
  previousDocument?: BoardDocument | null;
  existingEventMeta?: EventMeta | null;
  ensureEventMeta?: { setAsDefaultIfEmpty: boolean };
  updatedAt?: number;
}

export interface BoardSavePlan {
  writePrivateConfig: boolean;
  writePublicConfig: boolean;
  writeLegacyTiles: boolean;
  changedBoardIds: string[];
  pruneRemovedBoards: boolean;
  writeEventMeta: boolean;
}

export interface BoardPersistenceAdapter {
  saveBoard(params: SaveBoardParams): Promise<void>;
  listBoardDocs(eventId: string): Promise<BoardDoc[]>;
  recalculateEventProgress?: (eventId: string) => Promise<void>;
}

export class BoardEditorValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'BoardEditorValidationError';
  }
}

export type BoardEditorCommand =
  | { type: 'select_tile'; tileId: string }
  | { type: 'select_board'; boardId: string }
  | { type: 'add_board'; title?: string }
  | {
      type: 'update_board';
      boardId: string;
      updates?: Partial<BoardIndexEntry>;
      canvasUpdates?: Partial<BoardCanvasMeta>;
    }
  | { type: 'reorder_board'; boardId: string; direction: 'up' | 'down' }
  | { type: 'delete_board'; boardId: string }
  | { type: 'undo' }
  | { type: 'redo' }
  | { type: 'update_config'; partial: Partial<EventConfig> }
  | { type: 'match_image_aspect'; imageWidth: number; imageHeight: number }
  | { type: 'add_tile' }
  | {
      type: 'update_tile';
      tileId: string;
      updates: Partial<TileDefinition>;
      recordHistory?: boolean;
    }
  | { type: 'duplicate_tile'; tileId: string }
  | { type: 'delete_tile'; tileId: string }
  | { type: 'rename_tile_id'; oldId: string; newId: string }
  | { type: 'nudge_tile'; tileId: string; axis: 'x' | 'y'; delta: number }
  | { type: 'snap_tile_to_grid'; tileId: string; gridSize?: number }
  | { type: 'center_tile'; tileId: string }
  | { type: 'begin_drag_snapshot' }
  | {
      type: 'apply_drag_gesture';
      tileId: string;
      mode: 'move' | 'resize';
      origBounds: TileBounds;
      dx: number;
      dy: number;
    }
  | {
      type: 'update_status_style';
      status: TileProgressStatus;
      updates: Partial<StatusStyleDefinition>;
    }
  | { type: 'apply_shape_to_all'; shape: TileShape }
  | {
      type: 'set_tile_override';
      tileId: string;
      status: string;
      prop: string;
      rawValue: string;
    }
  | { type: 'remove_tile_override'; tileId: string; status: string; prop: string }
  | {
      type: 'replace_tile_overrides';
      tileId: string;
      overrides: TileOverridesMap | null;
    }
  | {
      type: 'apply_tile_overrides_bulk';
      tileIds: string[];
      overrides: TileOverridesMap | null;
      mode: 'replace' | 'merge';
    }
  | {
      type: 'set_tile_conditions';
      tileId: string;
      unlockConditions: ConditionExpression;
    }
  | { type: 'update_ranking'; action: RankingEditorAction }
  | { type: 'load_starter_template' }
  | {
      type: 'apply_imported_board';
      document: BoardDocument;
      hasTiles: boolean;
      warnings: BoardImportWarning[];
    };

// ============================================================================
// Cloning, Fingerprinting & Remote Reconciliation
// ============================================================================

export function cloneBoardDocument(doc: BoardDocument): BoardDocument {
  if (typeof structuredClone === 'function') {
    try {
      return structuredClone(doc);
    } catch {
      // Fall through to JSON clone
    }
  }
  return JSON.parse(JSON.stringify(doc)) as BoardDocument;
}

function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableStringify(item)).join(',')}]`;
  }
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  return `{${keys
    .filter((k) => obj[k] !== undefined)
    .map((k) => `${JSON.stringify(k)}:${stableStringify(obj[k])}`)
    .join(',')}}`;
}

/**
 * Computes a deterministic signature of a BoardDocument while omitting volatile
 * `config.updatedAt` so our own save echoed back by Firestore `onSnapshot` never
 * triggers a false "Board updated remotely" banner.
 */
/**
 * Backfills primary board artwork URLs (and optionally virtual dimensions) from EventConfig
 * when the per-board metadata record omits them. Never attaches config.boardImageLowResUrl
 * onto a distinct non-empty boardImageUrl.
 */
export function backfillPrimaryBoardCanvasMeta(
  config: Pick<
    EventConfig,
    'boardImageUrl' | 'boardImageLowResUrl' | 'virtualWidth' | 'virtualHeight'
  >,
  meta: BoardCanvasMeta,
  options?: { syncDimensions?: boolean }
): BoardCanvasMeta {
  const metaUrl = meta.boardImageUrl?.trim() || null;
  const metaLowRes = meta.boardImageLowResUrl?.trim() || null;
  const cfgUrl = config.boardImageUrl?.trim() || null;
  const cfgLowRes = config.boardImageLowResUrl?.trim() || null;

  let boardImageUrl = meta.boardImageUrl;
  let boardImageLowResUrl = meta.boardImageLowResUrl ?? null;

  if (!metaUrl && cfgUrl) {
    boardImageUrl = cfgUrl;
    boardImageLowResUrl = metaLowRes ?? cfgLowRes ?? null;
  } else if (metaUrl && !metaLowRes && cfgLowRes && metaUrl === cfgUrl) {
    boardImageLowResUrl = cfgLowRes;
  }

  return {
    ...meta,
    boardImageUrl,
    boardImageLowResUrl,
    ...(options?.syncDimensions
      ? {
          virtualWidth: config.virtualWidth || meta.virtualWidth || 3000,
          virtualHeight: config.virtualHeight || meta.virtualHeight || 2000,
        }
      : {}),
  };
}

function getTileCanvasDimensions(
  doc: BoardDocument,
  tile: TileDefinition
): { virtualWidth: number; virtualHeight: number } {
  const primaryBoardId = doc.config.boards?.[0]?.id ?? DEFAULT_BOARD_ID;
  const meta = getBoardCanvasMeta(doc, getTileBoardId(tile, primaryBoardId));
  return {
    virtualWidth: meta.virtualWidth || 3000,
    virtualHeight: meta.virtualHeight || 2000,
  };
}

export function getBoardCanvasMeta(
  doc: BoardDocument,
  boardId: string
): BoardCanvasMeta {
  const saved = doc.boardMetaById?.[boardId];
  const isSingleBoard = !doc.config.boards || doc.config.boards.length <= 1;
  const primaryBoardId = doc.config.boards?.[0]?.id ?? DEFAULT_BOARD_ID;
  const canFallbackToConfig = isSingleBoard || boardId === primaryBoardId;
  if (saved) {
    const normalized: BoardCanvasMeta = {
      ...saved,
      canvasBackgroundColor: saved.canvasBackgroundColor ?? null,
    };
    return canFallbackToConfig
      ? backfillPrimaryBoardCanvasMeta(doc.config, normalized)
      : normalized;
  }
  return {
    boardImageUrl: doc.config.boardImageUrl ?? null,
    boardImageLowResUrl: doc.config.boardImageLowResUrl ?? null,
    canvasBackgroundColor: null,
    virtualWidth: doc.config.virtualWidth || 3000,
    virtualHeight: doc.config.virtualHeight || 2000,
  };
}

export function filterBoardTiles(
  doc: BoardDocument,
  boardId: string
): { tiles: Record<string, TileDefinition>; tileOrder: string[] } {
  const boards = doc.config.boards;
  if (!boards || boards.length <= 1) {
    return { tiles: doc.tiles, tileOrder: doc.tileOrder };
  }
  const defaultBoardId = boards[0]?.id ?? DEFAULT_BOARD_ID;
  const tiles: Record<string, TileDefinition> = {};
  const tileOrder: string[] = [];
  for (const id of doc.tileOrder) {
    const tile = doc.tiles[id];
    if (!tile) continue;
    if (getTileBoardId(tile, defaultBoardId) === boardId) {
      tiles[id] = tile;
      tileOrder.push(id);
    }
  }
  return { tiles, tileOrder };
}

function pruneConditionReferences(
  condition: ConditionExpression | undefined,
  removedTileIds: Set<string>,
  removedBoardIds: Set<string>
): ConditionExpression | undefined {
  if (!condition) return undefined;
  return condition
    .map((group) => ({
      allOf: (group.allOf || [])
        .map((clause) => {
          if (clause.type === 'tile') {
            return removedTileIds.has(clause.tileId) ? null : clause;
          }
          if (clause.type === 'board_points' || clause.type === 'board_tiles') {
            const remaining = clause.boardIds.filter((id) => !removedBoardIds.has(id));
            return remaining.length > 0 ? { ...clause, boardIds: remaining } : null;
          }
          if (clause.type === 'all_standard_tiles') {
            return removedBoardIds.has(clause.boardId) ? null : clause;
          }
          return clause;
        })
        .filter((c): c is NonNullable<typeof c> => c !== null),
    }))
    .filter((group) => group.allOf.length > 0);
}

function rewriteTileIdInCondition(
  condition: ConditionExpression | undefined,
  oldId: string,
  newId: string
): ConditionExpression | undefined {
  if (!condition) return undefined;
  return condition.map((group) => ({
    allOf: (group.allOf || []).map((clause) =>
      clause.type === 'tile' && clause.tileId === oldId
        ? { ...clause, tileId: newId }
        : clause
    ),
  }));
}

function normalizeOptionalUrl(val: string | null | undefined): string | null {
  return val?.trim() || null;
}

export function computeConfigSignature(config: EventConfig): string {
  return stableStringify({ ...config, updatedAt: 0 });
}

function buildMultiBoardDocSnapshot(doc: BoardDocument, boardId: string, order: number, title: string) {
  const slice = filterBoardTiles(doc, boardId);
  const meta = getBoardCanvasMeta(doc, boardId);
  return {
    id: boardId,
    order,
    title,
    boardImageUrl: normalizeOptionalUrl(meta.boardImageUrl),
    boardImageLowResUrl: normalizeOptionalUrl(meta.boardImageLowResUrl),
    canvasBackgroundColor: meta.canvasBackgroundColor ?? null,
    virtualWidth: meta.virtualWidth,
    virtualHeight: meta.virtualHeight,
    tiles: slice.tiles,
    tileOrder: slice.tileOrder,
  };
}

function buildSingleBoardDocSnapshot(doc: BoardDocument) {
  const { config, tiles, tileOrder } = doc;
  const primaryBoardId = config.boards?.[0]?.id || DEFAULT_BOARD_ID;
  const primaryBoardTitle = config.boards?.[0]?.title || config.boardTitle || 'Main Board';
  return {
    id: primaryBoardId,
    order: 0,
    title: primaryBoardTitle,
    boardImageUrl: normalizeOptionalUrl(config.boardImageUrl),
    boardImageLowResUrl: normalizeOptionalUrl(config.boardImageLowResUrl),
    setupModeEnabled: Boolean(config.setupModeEnabled),
    censorTilesBeforeEvent: Boolean(config.censorTilesBeforeEvent),
    virtualWidth: config.virtualWidth || 3000,
    virtualHeight: config.virtualHeight || 2000,
    tiles,
    tileOrder,
  };
}

/**
 * Computes a minimal incremental Firestore write plan comparing `previousDoc` against `nextDoc`.
 * Falls back to a full sync whenever `previousDoc` is omitted or event metadata does not yet exist.
 */
export function computeBoardSavePlan(
  previousDoc: BoardDocument | null | undefined,
  nextDoc: BoardDocument,
  options?: { existingMetaExists?: boolean; eventStatus?: EventStatus }
): BoardSavePlan {
  const nextOrderedBoards = resolveEventBoards(
    nextDoc.config.boards,
    nextDoc.config.boardTitle || 'Main Board'
  );
  const isNextMultiBoard = Boolean(nextDoc.config.boards && nextDoc.config.boards.length > 1);
  const nextPrimaryId = nextDoc.config.boards?.[0]?.id || DEFAULT_BOARD_ID;

  if (!previousDoc || options?.existingMetaExists === false) {
    return {
      writePrivateConfig: true,
      writePublicConfig: true,
      writeLegacyTiles: true,
      changedBoardIds: isNextMultiBoard
        ? nextOrderedBoards.map((b) => b.id)
        : [nextPrimaryId],
      pruneRemovedBoards: isNextMultiBoard,
      writeEventMeta: true,
    };
  }

  const effectiveStatus: EventStatus = options?.eventStatus ?? 'active';
  const prevProjection = projectBoardStorage({
    config: previousDoc.config,
    status: effectiveStatus,
    now: 0,
  });
  const nextProjection = projectBoardStorage({
    config: nextDoc.config,
    status: effectiveStatus,
    now: 0,
  });

  const prevOrderedBoards = resolveEventBoards(
    previousDoc.config.boards,
    previousDoc.config.boardTitle || 'Main Board'
  );
  const isPrevMultiBoard = Boolean(
    previousDoc.config.boards && previousDoc.config.boards.length > 1
  );

  const privateUrlsChanged =
    prevProjection.realBoardImageUrl !== nextProjection.realBoardImageUrl ||
    prevProjection.realBoardImageLowResUrl !== nextProjection.realBoardImageLowResUrl ||
    prevProjection.realRulesUrl !== nextProjection.realRulesUrl ||
    prevProjection.realRecapUrl !== nextProjection.realRecapUrl;
  const protectionFlippedOn =
    (!prevProjection.isProtected && nextProjection.isProtected) ||
    (!prevProjection.isRulesProtected && nextProjection.isRulesProtected) ||
    (!prevProjection.isRecapProtected && nextProjection.isRecapProtected);
  const writePrivateConfig = privateUrlsChanged || protectionFlippedOn;

  const writePublicConfig =
    computeConfigSignature(previousDoc.config) !== computeConfigSignature(nextDoc.config);

  const writeLegacyTiles =
    stableStringify(previousDoc.tiles) !== stableStringify(nextDoc.tiles) ||
    stableStringify(previousDoc.tileOrder) !== stableStringify(nextDoc.tileOrder);

  let changedBoardIds: string[] = [];
  if (isNextMultiBoard) {
    const prevMap = new Map<string, string>();
    if (isPrevMultiBoard) {
      for (const board of prevOrderedBoards) {
        prevMap.set(
          board.id,
          stableStringify(
            buildMultiBoardDocSnapshot(previousDoc, board.id, board.order, board.title)
          )
        );
      }
    }
    for (const board of nextOrderedBoards) {
      const nextSnap = stableStringify(
        buildMultiBoardDocSnapshot(nextDoc, board.id, board.order, board.title)
      );
      if (prevMap.get(board.id) !== nextSnap) {
        changedBoardIds.push(board.id);
      }
    }
  } else if (isPrevMultiBoard) {
    changedBoardIds = [nextPrimaryId];
  } else {
    const prevSnap = stableStringify(buildSingleBoardDocSnapshot(previousDoc));
    const nextSnap = stableStringify(buildSingleBoardDocSnapshot(nextDoc));
    if (prevSnap !== nextSnap) {
      changedBoardIds = [nextPrimaryId];
    }
  }

  const nextIdSet = new Set(
    isNextMultiBoard ? nextOrderedBoards.map((b) => b.id) : [nextPrimaryId]
  );
  const pruneRemovedBoards =
    (isPrevMultiBoard && !isNextMultiBoard) ||
    prevOrderedBoards.some((b) => !nextIdSet.has(b.id));

  const writeEventMeta =
    stableStringify(
      buildEventMetaConfigPatch({
        config: previousDoc.config,
        status: effectiveStatus,
        now: 0,
      })
    ) !==
    stableStringify(
      buildEventMetaConfigPatch({
        config: nextDoc.config,
        status: effectiveStatus,
        now: 0,
      })
    );

  return {
    writePrivateConfig,
    writePublicConfig,
    writeLegacyTiles,
    changedBoardIds,
    pruneRemovedBoards,
    writeEventMeta,
  };
}

export function computeBoardSignature(doc: BoardDocument): string {
  const payload: Record<string, unknown> = {
    config: { ...doc.config, updatedAt: 0 },
    tiles: doc.tiles,
    tileOrder: doc.tileOrder,
  };
  if (doc.boardMetaById && Object.keys(doc.boardMetaById).length > 0) {
    payload.boardMetaById = doc.boardMetaById;
  }
  return stableStringify(payload);
}

export const FIRESTORE_DOC_LIMIT_BYTES = 1_048_576;
export const BOARD_SIZE_WARNING_BYTES = 700 * 1024;
export const BOARD_SIZE_CRITICAL_BYTES = 920 * 1024;
const FIRESTORE_ENCODING_OVERHEAD = 1.25;

export interface PackedBoardSizeEstimate {
  legacyBytes: number;
  maxBoardBytes: number;
  maxBoardId: string;
  limitBytes: number;
  status: 'ok' | 'warning' | 'critical';
}

function estimateUtf8Bytes(raw: string): number {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(raw).length;
  }
  return raw.length * 2;
}

/**
 * Estimates serialized Firestore document size (JSON UTF-8 bytes x 1.25 overhead)
 * for both the combined legacy `board/tiles` doc and each per-board `boards/{boardId}` doc.
 */
export function estimatePackedBoardSize(doc: BoardDocument): PackedBoardSizeEstimate {
  const legacyRaw = JSON.stringify({
    tiles: doc.tiles,
    tileOrder: doc.tileOrder,
    version: 2,
  });
  const legacyBytes = Math.ceil(estimateUtf8Bytes(legacyRaw) * FIRESTORE_ENCODING_OVERHEAD);

  const orderedBoards = resolveEventBoards(
    doc.config.boards,
    doc.config.boardTitle || 'Main Board'
  );
  let maxBoardBytes = 0;
  let maxBoardId = orderedBoards[0]?.id || DEFAULT_BOARD_ID;

  for (const board of orderedBoards) {
    const slice = filterBoardTiles(doc, board.id);
    const boardRaw = JSON.stringify({
      id: board.id,
      title: board.title,
      tiles: slice.tiles,
      tileOrder: slice.tileOrder,
      version: 3,
    });
    const est = Math.ceil(estimateUtf8Bytes(boardRaw) * FIRESTORE_ENCODING_OVERHEAD);
    if (est > maxBoardBytes) {
      maxBoardBytes = est;
      maxBoardId = board.id;
    }
  }

  const peakBytes = Math.max(legacyBytes, maxBoardBytes);
  const status: PackedBoardSizeEstimate['status'] =
    peakBytes >= BOARD_SIZE_CRITICAL_BYTES
      ? 'critical'
      : peakBytes >= BOARD_SIZE_WARNING_BYTES
        ? 'warning'
        : 'ok';

  return {
    legacyBytes,
    maxBoardBytes,
    maxBoardId,
    limitBytes: FIRESTORE_DOC_LIMIT_BYTES,
    status,
  };
}

export function createBoardEditorState(
  eventId: string,
  document: BoardDocument
): BoardEditorState {
  const cloned = cloneBoardDocument(document);
  const boards = resolveEventBoards(cloned.config.boards, cloned.config.boardTitle);
  return {
    eventId,
    document: cloned,
    activeBoardId: boards[0]?.id ?? DEFAULT_BOARD_ID,
    selectedTileId: cloned.tileOrder[0] || '',
    past: [],
    future: [],
    isDirty: false,
    baseSignature: computeBoardSignature(cloned),
    remotePending: null,
    lastImportWarnings: [],
  };
}

/**
 * Hydrates per-board artwork/dimension metadata loaded from `events/{eventId}/boards/*`
 * without marking the editor dirty or pushing an undo snapshot.
 */
export function hydrateBoardCanvasMeta(
  state: BoardEditorState,
  metaById: Record<string, BoardCanvasMeta>
): BoardEditorState {
  const boards = resolveEventBoards(
    state.document.config.boards,
    state.document.config.boardTitle
  );
  const primaryBoardId = boards[0]?.id;
  const sanitizedIncoming: Record<string, BoardCanvasMeta> = { ...metaById };

  // Never let a null boards/board_1.boardImageUrl wipe primary private artwork
  if (primaryBoardId && sanitizedIncoming[primaryBoardId]) {
    sanitizedIncoming[primaryBoardId] = backfillPrimaryBoardCanvasMeta(
      state.document.config,
      sanitizedIncoming[primaryBoardId]
    );
  }

  // When dirty, preserve local unsaved board metadata edits over incoming hydration
  const mergedMeta = state.isDirty
    ? { ...sanitizedIncoming, ...(state.document.boardMetaById || {}) }
    : { ...(state.document.boardMetaById || {}), ...sanitizedIncoming };

  const nextDoc: BoardDocument = {
    ...state.document,
    boardMetaById: mergedMeta,
  };
  if (state.isDirty) {
    return {
      ...state,
      document: nextDoc,
    };
  }
  return {
    ...state,
    document: nextDoc,
    baseSignature: computeBoardSignature(nextDoc),
  };
}

export function reconcileRemoteBoard(
  state: BoardEditorState,
  eventId: string,
  remoteDoc: BoardDocument
): BoardEditorState {
  if (eventId !== state.eventId) {
    return createBoardEditorState(eventId, remoteDoc);
  }

  const effectiveRemote: BoardDocument =
    remoteDoc.boardMetaById === undefined && state.document.boardMetaById
      ? { ...remoteDoc, boardMetaById: state.document.boardMetaById }
      : remoteDoc;

  const remoteSig = computeBoardSignature(effectiveRemote);
  const localSig = computeBoardSignature(state.document);

  if (remoteSig === state.baseSignature || remoteSig === localSig) {
    return {
      ...state,
      baseSignature: remoteSig,
      remotePending: null,
      isDirty: remoteSig === localSig ? false : state.isDirty,
    };
  }

  if (!state.isDirty) {
    const cloned = cloneBoardDocument(effectiveRemote);
    const boards = resolveEventBoards(cloned.config.boards, cloned.config.boardTitle);
    const nextActiveBoardId = boards.some((b) => b.id === state.activeBoardId)
      ? state.activeBoardId
      : boards[0]?.id ?? DEFAULT_BOARD_ID;
    const nextSelected =
      state.selectedTileId && cloned.tiles[state.selectedTileId]
        ? state.selectedTileId
        : cloned.tileOrder[0] || '';
    return {
      ...state,
      document: cloned,
      activeBoardId: nextActiveBoardId,
      selectedTileId: nextSelected,
      past: [],
      future: [],
      baseSignature: remoteSig,
      remotePending: null,
    };
  }

  return {
    ...state,
    remotePending: cloneBoardDocument(effectiveRemote),
  };
}

export function acceptRemoteBoard(state: BoardEditorState): BoardEditorState {
  if (!state.remotePending) return state;
  return createBoardEditorState(state.eventId, state.remotePending);
}

export function dismissRemoteBoard(state: BoardEditorState): BoardEditorState {
  if (!state.remotePending) return state;
  return { ...state, remotePending: null };
}

export function markBoardSaved(
  state: BoardEditorState,
  savedDoc: BoardDocument
): BoardEditorState {
  const savedSig = computeBoardSignature(savedDoc);
  const stillDirty = computeBoardSignature(state.document) !== savedSig;
  return {
    ...state,
    baseSignature: savedSig,
    isDirty: stillDirty,
    remotePending: stillDirty ? state.remotePending : null,
  };
}

// ============================================================================
// Bounds & Prerequisite Graph Integrity
// ============================================================================

export function clampVirtualDimension(val: number, fallback: number): number {
  if (!Number.isFinite(val)) return fallback;
  return Math.max(MIN_VIRTUAL_DIM, Math.min(MAX_VIRTUAL_DIM, Math.round(val)));
}

export function clampTileBounds(
  bounds: TileBounds,
  virtualWidth: number,
  virtualHeight: number
): TileBounds {
  const safeVW = clampVirtualDimension(virtualWidth, 3000);
  const safeVH = clampVirtualDimension(virtualHeight, 2000);
  const width = Math.max(MIN_TILE_SIZE, Math.min(safeVW, Math.round(bounds.width)));
  const height = Math.max(MIN_TILE_SIZE, Math.min(safeVH, Math.round(bounds.height)));
  const x = Math.max(0, Math.min(Math.max(0, safeVW - width), Math.round(bounds.x)));
  const y = Math.max(0, Math.min(Math.max(0, safeVH - height), Math.round(bounds.y)));
  return { x, y, width, height };
}

export function getNormalizedPrereqGroups(tile?: TileDefinition | null): string[][] {
  if (!tile || !Array.isArray(tile.prerequisites)) return [];
  return tile.prerequisites.map((group) =>
    Array.isArray(group) ? group.map(String) : [String(group)]
  );
}

function getTileReferencedPrereqIds(tile: TileDefinition): string[] {
  const seen = new Set<string>();
  for (const group of getNormalizedPrereqGroups(tile)) {
    for (const reqId of group) {
      if (reqId) seen.add(reqId);
    }
  }
  if (tile.unlockConditions && tile.unlockConditions.length > 0) {
    for (const reqId of getReferencedTileIds(tile.unlockConditions)) {
      if (reqId) seen.add(reqId);
    }
  }
  return Array.from(seen);
}

export function wouldCreatePrereqCycle(
  tiles: Record<string, TileDefinition>,
  tileId: string,
  candidatePrereqId: string
): boolean {
  if (tileId === candidatePrereqId) return true;
  const visited = new Set<string>();
  const stack: string[] = [candidatePrereqId];

  while (stack.length > 0) {
    const currentId = stack.pop()!;
    if (currentId === tileId) return true;
    if (visited.has(currentId)) continue;
    visited.add(currentId);

    const tile = tiles[currentId];
    if (!tile) continue;
    for (const reqId of getTileReferencedPrereqIds(tile)) {
      if (reqId === tileId) return true;
      if (!visited.has(reqId)) stack.push(reqId);
    }
  }
  return false;
}

function validateTileConditionReferences(
  tiles: Record<string, TileDefinition>,
  tileId: string,
  referencedTileIds: string[]
): string | null {
  for (const reqId of referencedTileIds) {
    if (!tiles[reqId]) {
      return `Prerequisite tile "${reqId}" does not exist.`;
    }
    if (reqId === tileId) {
      return 'A tile cannot depend on itself.';
    }
    if (wouldCreatePrereqCycle(tiles, tileId, reqId)) {
      return 'Adding this prerequisite would create a circular dependency.';
    }
  }
  return null;
}

function deriveLegacyPrerequisitesFromCondition(
  unlockConditions: ConditionExpression
): string[][] {
  const onlyTileClauses = unlockConditions.every((g) =>
    (g.allOf || []).every((c) => c.type === 'tile')
  );
  if (!onlyTileClauses) return [];
  return unlockConditions
    .map((g) =>
      (g.allOf || [])
        .map((c) => (c.type === 'tile' ? c.tileId : ''))
        .filter(Boolean)
    )
    .filter((g) => g.length > 0);
}

export function pruneDeletedTileFromPrerequisites(
  tiles: Record<string, TileDefinition>,
  deletedId: string
): Record<string, TileDefinition> {
  const nextTiles: Record<string, TileDefinition> = {};
  for (const [id, tile] of Object.entries(tiles)) {
    const rawGroups = getNormalizedPrereqGroups(tile);
    const prunedGroups = rawGroups
      .map((group) => group.filter((reqId) => reqId !== deletedId))
      .filter((group) => group.length > 0);
    const changed =
      prunedGroups.length !== rawGroups.length ||
      prunedGroups.some((g, i) => g.length !== rawGroups[i].length);
    nextTiles[id] = changed ? { ...tile, prerequisites: prunedGroups } : tile;
  }
  return nextTiles;
}

export function sanitizeTilePrerequisites(
  tileId: string,
  prerequisites: string[][]
): {
  prerequisites: string[][];
  strippedSelfRefs: number;
  strippedEmptyGroups: number;
} {
  let strippedSelfRefs = 0;
  let strippedEmptyGroups = 0;
  const sanitized: string[][] = [];

  for (const rawGroup of prerequisites) {
    const group = Array.isArray(rawGroup) ? rawGroup : [String(rawGroup)];
    if (group.length === 0) {
      strippedEmptyGroups++;
      continue;
    }
    const seen = new Set<string>();
    const cleanedGroup: string[] = [];
    for (const rawReq of group) {
      const reqId = String(rawReq).trim();
      if (!reqId) continue;
      if (reqId === tileId) {
        strippedSelfRefs++;
        continue;
      }
      if (!seen.has(reqId)) {
        seen.add(reqId);
        cleanedGroup.push(reqId);
      }
    }
    if (cleanedGroup.length === 0) {
      strippedEmptyGroups++;
    } else {
      sanitized.push(cleanedGroup);
    }
  }

  return { prerequisites: sanitized, strippedSelfRefs, strippedEmptyGroups };
}

export function diagnoseBoardPrerequisites(
  tiles: Record<string, TileDefinition>
): BoardImportWarning[] {
  const warnings: BoardImportWarning[] = [];

  // 1. Dangling references across both legacy prerequisites and unified unlockConditions
  for (const [tileId, tile] of Object.entries(tiles)) {
    for (const reqId of getTileReferencedPrereqIds(tile)) {
      if (!tiles[reqId]) {
        warnings.push({
          code: 'dangling_prerequisite',
          tileId,
          message: `Tile "${tileId}" references missing prerequisite "${reqId}".`,
        });
      }
    }
  }

  // 2. 3-color DFS cycle detection (0 = unvisited, 1 = visiting, 2 = visited)
  const color = new Map<string, 0 | 1 | 2>();
  const reportedCycleTiles = new Set<string>();

  const dfs = (tileId: string, stack: string[]) => {
    color.set(tileId, 1);
    const tile = tiles[tileId];
    if (tile) {
      for (const reqId of getTileReferencedPrereqIds(tile)) {
        if (!tiles[reqId]) continue;
        const reqColor = color.get(reqId) ?? 0;
        if (reqColor === 1) {
          const cycleStart = stack.indexOf(reqId);
          const cyclePath =
            cycleStart >= 0
              ? [...stack.slice(cycleStart), reqId]
              : [tileId, reqId];
          if (!reportedCycleTiles.has(reqId)) {
            reportedCycleTiles.add(reqId);
            warnings.push({
              code: 'prerequisite_cycle',
              tileId: reqId,
              message: `Circular prerequisite detected: ${cyclePath.join(' → ')}.`,
            });
          }
        } else if (reqColor === 0) {
          dfs(reqId, [...stack, reqId]);
        }
      }
    }
    color.set(tileId, 2);
  };

  for (const tileId of Object.keys(tiles)) {
    if ((color.get(tileId) ?? 0) === 0) {
      dfs(tileId, [tileId]);
    }
  }

  return warnings;
}

export function computePrereqLines(
  tiles: Record<string, TileDefinition>,
  mode: 'hide' | 'selected' | 'all',
  selectedTileId: string
): Array<{ x1: number; y1: number; x2: number; y2: number }> {
  if (mode === 'hide') return [];
  const lines: Array<{ x1: number; y1: number; x2: number; y2: number }> = [];
  const list =
    mode === 'selected' && selectedTileId
      ? [tiles[selectedTileId]].filter(Boolean)
      : Object.values(tiles);

  for (const target of list) {
    const seenSrc = new Set<string>();
    for (const group of getNormalizedPrereqGroups(target)) {
      for (const srcId of group) {
        seenSrc.add(srcId);
      }
    }
    if (target.unlockConditions && target.unlockConditions.length > 0) {
      for (const srcId of getReferencedTileIds(target.unlockConditions)) {
        seenSrc.add(srcId);
      }
    }
    for (const srcId of seenSrc) {
      const src = tiles[srcId];
      if (!src) continue;
      lines.push({
        x1: src.bounds.x + src.bounds.width / 2,
        y1: src.bounds.y + src.bounds.height / 2,
        x2: target.bounds.x + target.bounds.width / 2,
        y2: target.bounds.y + target.bounds.height / 2,
      });
    }
  }
  return lines;
}

/**
 * Rescales existing tile Y positions & heights when virtualHeight changes to match a background image.
 */
function rescaleTilesToVirtualHeight(
  tiles: Record<string, TileDefinition>,
  oldHeight: number,
  newHeight: number
): Record<string, TileDefinition> {
  if (!oldHeight || !newHeight || oldHeight === newHeight) return tiles;
  const ratio = newHeight / oldHeight;
  const rescaled: Record<string, TileDefinition> = {};
  Object.entries(tiles).forEach(([id, tile]) => {
    rescaled[id] = {
      ...tile,
      bounds: {
        ...tile.bounds,
        y: Math.round(tile.bounds.y * ratio),
        height: Math.max(MIN_TILE_SIZE, Math.round(tile.bounds.height * ratio)),
      },
    };
  });
  return rescaled;
}

// ============================================================================
// Pure Command Dispatcher
// ============================================================================

function pushPast(past: BoardDocument[], snapshot: BoardDocument): BoardDocument[] {
  const next = [...past, cloneBoardDocument(snapshot)];
  if (next.length > MAX_EDITOR_HISTORY) {
    return next.slice(next.length - MAX_EDITOR_HISTORY);
  }
  return next;
}

function commitDocument(
  state: BoardEditorState,
  nextDoc: BoardDocument,
  options: {
    recordHistory?: boolean;
    activeBoardId?: string;
    selectedTileId?: string;
    lastImportWarnings?: BoardImportWarning[];
  } = {}
): BoardEditorState {
  const recordHistory = options.recordHistory ?? true;
  const past = recordHistory ? pushPast(state.past, state.document) : state.past;
  const future = recordHistory ? [] : state.future;
  const boards = resolveEventBoards(nextDoc.config.boards, nextDoc.config.boardTitle);
  const nextActiveBoardId =
    options.activeBoardId !== undefined
      ? options.activeBoardId
      : boards.some((b) => b.id === state.activeBoardId)
        ? state.activeBoardId
        : boards[0]?.id ?? DEFAULT_BOARD_ID;
  const nextSelected =
    options.selectedTileId !== undefined
      ? options.selectedTileId
      : state.selectedTileId && nextDoc.tiles[state.selectedTileId]
        ? state.selectedTileId
        : nextDoc.tileOrder[0] || '';
  const isDirty = computeBoardSignature(nextDoc) !== state.baseSignature;

  return {
    ...state,
    document: nextDoc,
    activeBoardId: nextActiveBoardId,
    selectedTileId: nextSelected,
    past,
    future,
    isDirty,
    lastImportWarnings: options.lastImportWarnings ?? state.lastImportWarnings,
  };
}

function generateUniqueTileId(
  tiles: Record<string, TileDefinition>,
  tileOrder: string[]
): string {
  let idx = tileOrder.length + 1;
  while (tiles[String(idx).padStart(5, '0')]) {
    idx++;
  }
  return String(idx).padStart(5, '0');
}

function pruneReferencesFromBoardDocument(
  doc: BoardDocument,
  removedTileIds: Set<string>,
  removedBoardIds: Set<string>
): { config: EventConfig; tiles: Record<string, TileDefinition> } {
  let prunedRaw = doc.tiles;
  for (const tid of removedTileIds) {
    prunedRaw = pruneDeletedTileFromPrerequisites(prunedRaw, tid);
  }
  const finalizedTiles: Record<string, TileDefinition> = {};
  for (const [id, tile] of Object.entries(prunedRaw)) {
    if (tile.unlockConditions && tile.unlockConditions.length > 0) {
      finalizedTiles[id] = {
        ...tile,
        unlockConditions: pruneConditionReferences(
          tile.unlockConditions,
          removedTileIds,
          removedBoardIds
        ),
      };
    } else {
      finalizedTiles[id] = tile;
    }
  }

  const nextBoards = doc.config.boards?.map((b, i) => ({
    ...b,
    unlockConditions:
      removedBoardIds.size > 0 && i === 0
        ? []
        : pruneConditionReferences(
            b.unlockConditions,
            removedTileIds,
            removedBoardIds
          ) || [],
  }));
  const nextRaceFinish = doc.config.raceFinishConditions
    ? pruneConditionReferences(
        doc.config.raceFinishConditions,
        removedTileIds,
        removedBoardIds
      )
    : undefined;
  const nextConfig: EventConfig = {
    ...doc.config,
    ...(nextBoards ? { boards: nextBoards } : {}),
    ...(doc.config.raceFinishConditions
      ? { raceFinishConditions: nextRaceFinish }
      : {}),
    ...(doc.config.rankingConfig
      ? {
          rankingConfig: {
            ...doc.config.rankingConfig,
            progressionTiers: (doc.config.rankingConfig.progressionTiers || []).map(
              (tier) => ({
                ...tier,
                tileIds: tier.tileIds.filter((id) => !removedTileIds.has(id)),
              })
            ),
          },
        }
      : {}),
  };

  return { config: nextConfig, tiles: finalizedTiles };
}

export function applyBoardCommand(
  state: BoardEditorState,
  command: BoardEditorCommand
): BoardCommandResult {
  const doc = state.document;

  switch (command.type) {
    case 'select_tile': {
      return {
        ok: true,
        state: { ...state, selectedTileId: command.tileId },
      };
    }

    case 'select_board': {
      const boardSlice = filterBoardTiles(doc, command.boardId);
      const nextSelected =
        state.selectedTileId && boardSlice.tiles[state.selectedTileId]
          ? state.selectedTileId
          : boardSlice.tileOrder[0] || '';
      return {
        ok: true,
        state: {
          ...state,
          activeBoardId: command.boardId,
          selectedTileId: nextSelected,
        },
      };
    }

    case 'add_board': {
      const existingBoards = resolveEventBoards(
        doc.config.boards,
        doc.config.boardTitle || 'Main Board'
      );
      const existingIds = new Set(existingBoards.map((b) => b.id));
      let idx = existingBoards.length + 1;
      while (existingIds.has(`board_${idx}`)) {
        idx++;
      }
      const newBoardId = `board_${idx}`;
      const newBoard: BoardIndexEntry = {
        id: newBoardId,
        order: existingBoards.length,
        title: command.title?.trim() || `Board ${existingBoards.length + 1}`,
        hideTitleUntilUnlocked: false,
        coverImageUrl: null,
        censoredBoardImageUrl: null,
        unlockConditions: [],
      };

      const nextMetaById: Record<string, BoardCanvasMeta> = {
        ...(doc.boardMetaById || {}),
      };
      if (!nextMetaById[existingBoards[0].id]) {
        nextMetaById[existingBoards[0].id] = {
          boardImageUrl: doc.config.boardImageUrl ?? null,
          boardImageLowResUrl: doc.config.boardImageLowResUrl ?? null,
          canvasBackgroundColor: null,
          virtualWidth: doc.config.virtualWidth || 3000,
          virtualHeight: doc.config.virtualHeight || 2000,
        };
      }
      nextMetaById[newBoardId] = {
        boardImageUrl: null,
        boardImageLowResUrl: null,
        canvasBackgroundColor: null,
        virtualWidth: doc.config.virtualWidth || 3000,
        virtualHeight: doc.config.virtualHeight || 2000,
      };

      // Stamp boardId on existing unstamped tiles so multi-board filtering stays exact
      const stampedTiles: Record<string, TileDefinition> = {};
      const primaryBoardId = existingBoards[0].id;
      for (const [id, tile] of Object.entries(doc.tiles)) {
        stampedTiles[id] = tile.boardId ? tile : { ...tile, boardId: primaryBoardId };
      }

      return {
        ok: true,
        state: commitDocument(
          state,
          {
            ...doc,
            config: {
              ...doc.config,
              boards: [...existingBoards, newBoard],
              boardUnlockOnVerifiedOnly: doc.config.boardUnlockOnVerifiedOnly ?? true,
            },
            tiles: stampedTiles,
            boardMetaById: nextMetaById,
          },
          { activeBoardId: newBoardId, selectedTileId: '' }
        ),
      };
    }

    case 'update_board': {
      const boards = resolveEventBoards(
        doc.config.boards,
        doc.config.boardTitle || 'Main Board'
      );
      const nextBoards = boards.map((b) =>
        b.id === command.boardId && command.updates
          ? { ...b, ...command.updates }
          : b
      );
      const nextMetaById: Record<string, BoardCanvasMeta> = {
        ...(doc.boardMetaById || {}),
      };
      let nextConfig: EventConfig = { ...doc.config, boards: nextBoards };

      const targetBoard = nextBoards.find((b) => b.id === command.boardId);
      if (targetBoard && targetBoard.order === 0 && command.updates?.title !== undefined) {
        nextConfig = { ...nextConfig, boardTitle: targetBoard.title };
      }

      if (command.canvasUpdates) {
        const currentMeta = getBoardCanvasMeta(doc, command.boardId);
        const nextImageUrl =
          command.canvasUpdates.boardImageUrl !== undefined
            ? command.canvasUpdates.boardImageUrl
            : currentMeta.boardImageUrl;
        const nextLowResUrl =
          command.canvasUpdates.boardImageLowResUrl !== undefined
            ? command.canvasUpdates.boardImageLowResUrl
            : command.canvasUpdates.boardImageUrl !== undefined &&
                command.canvasUpdates.boardImageUrl !== currentMeta.boardImageUrl
              ? null
              : currentMeta.boardImageLowResUrl ?? null;
        const updatedMeta: BoardCanvasMeta = {
          boardImageUrl: nextImageUrl,
          boardImageLowResUrl: nextLowResUrl,
          canvasBackgroundColor:
            command.canvasUpdates.canvasBackgroundColor !== undefined
              ? command.canvasUpdates.canvasBackgroundColor
              : (currentMeta.canvasBackgroundColor ?? null),
          virtualWidth:
            command.canvasUpdates.virtualWidth !== undefined
              ? clampVirtualDimension(
                  command.canvasUpdates.virtualWidth,
                  currentMeta.virtualWidth
                )
              : currentMeta.virtualWidth,
          virtualHeight:
            command.canvasUpdates.virtualHeight !== undefined
              ? clampVirtualDimension(
                  command.canvasUpdates.virtualHeight,
                  currentMeta.virtualHeight
                )
              : currentMeta.virtualHeight,
        };
        nextMetaById[command.boardId] = updatedMeta;
        if (targetBoard && targetBoard.order === 0) {
          nextConfig = {
            ...nextConfig,
            boardImageUrl: updatedMeta.boardImageUrl,
            boardImageLowResUrl: updatedMeta.boardImageLowResUrl ?? null,
            virtualWidth: updatedMeta.virtualWidth,
            virtualHeight: updatedMeta.virtualHeight,
          };
        }
      }

      return {
        ok: true,
        state: commitDocument(state, {
          ...doc,
          config: nextConfig,
          boardMetaById: nextMetaById,
        }),
      };
    }

    case 'reorder_board': {
      const boards = resolveEventBoards(
        doc.config.boards,
        doc.config.boardTitle || 'Main Board'
      );
      const idx = boards.findIndex((b) => b.id === command.boardId);
      if (idx < 0) return { ok: true, state };
      const swapIdx = command.direction === 'up' ? idx - 1 : idx + 1;
      if (swapIdx < 0 || swapIdx >= boards.length) return { ok: true, state };
      const reordered = [...boards];
      [reordered[idx], reordered[swapIdx]] = [reordered[swapIdx], reordered[idx]];
      const normalized = reordered.map((b, i) => ({
        ...b,
        order: i,
        unlockConditions: i === 0 ? [] : b.unlockConditions,
      }));
      const primaryBoard = normalized[0];
      const primaryMeta = getBoardCanvasMeta(doc, primaryBoard.id);
      return {
        ok: true,
        state: commitDocument(state, {
          ...doc,
          config: {
            ...doc.config,
            boards: normalized,
            boardTitle: primaryBoard.title,
            boardImageUrl: primaryMeta.boardImageUrl,
            boardImageLowResUrl: primaryMeta.boardImageLowResUrl ?? null,
            virtualWidth: primaryMeta.virtualWidth,
            virtualHeight: primaryMeta.virtualHeight,
          },
        }),
      };
    }

    case 'delete_board': {
      const boards = resolveEventBoards(
        doc.config.boards,
        doc.config.boardTitle || 'Main Board'
      );
      if (boards.length <= 1) {
        return { ok: false, error: 'Cannot delete the only board.', state };
      }
      if (!boards.some((b) => b.id === command.boardId)) {
        return { ok: true, state };
      }

      const defaultBoardId = boards[0].id;
      const removedTileIds = new Set<string>();
      const remainingTiles: Record<string, TileDefinition> = {};
      for (const [id, tile] of Object.entries(doc.tiles)) {
        if (getTileBoardId(tile, defaultBoardId) === command.boardId) {
          removedTileIds.add(id);
        } else {
          remainingTiles[id] = tile;
        }
      }
      const removedBoardIds = new Set([command.boardId]);

      // Prune deleted board and tiles from remaining tiles, boards, race finish, and progressionTiers
      const pruned = pruneReferencesFromBoardDocument(
        {
          ...doc,
          config: {
            ...doc.config,
            boards: boards
              .filter((b) => b.id !== command.boardId)
              .map((b, i) => ({ ...b, order: i })),
          },
          tiles: remainingTiles,
        },
        removedTileIds,
        removedBoardIds
      );
      const nextBoards = pruned.config.boards!;
      const finalizedTiles = pruned.tiles;

      const nextMetaById = { ...(doc.boardMetaById || {}) };
      delete nextMetaById[command.boardId];
      const newPrimaryMeta =
        nextMetaById[nextBoards[0].id] || getBoardCanvasMeta(doc, nextBoards[0].id);

      const nextOrder = doc.tileOrder.filter((id) => !removedTileIds.has(id));
      const nextActiveBoardId =
        state.activeBoardId === command.boardId
          ? nextBoards[0].id
          : state.activeBoardId;
      const nextSelected = removedTileIds.has(state.selectedTileId)
        ? nextOrder.find(
            (id) =>
              getTileBoardId(finalizedTiles[id], nextBoards[0].id) === nextActiveBoardId
          ) || ''
        : state.selectedTileId;

      return {
        ok: true,
        state: commitDocument(
          state,
          {
            ...doc,
            config: {
              ...pruned.config,
              boardTitle: nextBoards[0].title,
              boardImageUrl: newPrimaryMeta.boardImageUrl,
              boardImageLowResUrl: newPrimaryMeta.boardImageLowResUrl ?? null,
              virtualWidth: newPrimaryMeta.virtualWidth,
              virtualHeight: newPrimaryMeta.virtualHeight,
            },
            tiles: finalizedTiles,
            tileOrder: nextOrder,
            boardMetaById: nextMetaById,
          },
          { activeBoardId: nextActiveBoardId, selectedTileId: nextSelected }
        ),
      };
    }

    case 'undo': {
      if (state.past.length === 0) return { ok: true, state };
      const previous = state.past[state.past.length - 1];
      const nextPast = state.past.slice(0, -1);
      const nextFuture = [cloneBoardDocument(doc), ...state.future];
      const nextSelected =
        state.selectedTileId && previous.tiles[state.selectedTileId]
          ? state.selectedTileId
          : previous.tileOrder[0] || '';
      return {
        ok: true,
        state: {
          ...state,
          document: previous,
          selectedTileId: nextSelected,
          past: nextPast,
          future: nextFuture,
          isDirty: computeBoardSignature(previous) !== state.baseSignature,
        },
      };
    }

    case 'redo': {
      if (state.future.length === 0) return { ok: true, state };
      const next = state.future[0];
      const nextFuture = state.future.slice(1);
      const nextPast = pushPast(state.past, doc);
      const nextSelected =
        state.selectedTileId && next.tiles[state.selectedTileId]
          ? state.selectedTileId
          : next.tileOrder[0] || '';
      return {
        ok: true,
        state: {
          ...state,
          document: next,
          selectedTileId: nextSelected,
          past: nextPast,
          future: nextFuture,
          isDirty: computeBoardSignature(next) !== state.baseSignature,
        },
      };
    }

    case 'update_config': {
      const nextConfig: EventConfig = {
        ...doc.config,
        ...command.partial,
        id: state.eventId,
      };
      if (
        command.partial.boardImageUrl !== undefined &&
        command.partial.boardImageLowResUrl === undefined &&
        command.partial.boardImageUrl !== doc.config.boardImageUrl
      ) {
        nextConfig.boardImageLowResUrl = null;
      }
      if (command.partial.virtualWidth !== undefined) {
        nextConfig.virtualWidth = clampVirtualDimension(
          command.partial.virtualWidth,
          doc.config.virtualWidth || 3000
        );
      }
      if (command.partial.virtualHeight !== undefined) {
        nextConfig.virtualHeight = clampVirtualDimension(
          command.partial.virtualHeight,
          doc.config.virtualHeight || 2000
        );
      }

      // Coupled EventConfig invariants (respect explicit overrides in the same partial)
      if (
        command.partial.boardVisibility !== undefined &&
        command.partial.scoreboardVisibility === undefined
      ) {
        const currentScoreVis = resolveScoreboardVisibility(doc.config);
        if (
          command.partial.boardVisibility === 'public' &&
          currentScoreVis === 'own_team_only'
        ) {
          nextConfig.scoreboardVisibility = 'public';
          if (command.partial.enableOverviewPage === undefined) {
            nextConfig.enableOverviewPage = true;
          }
        } else if (
          command.partial.boardVisibility === 'members_only' &&
          currentScoreVis === 'own_team_only'
        ) {
          nextConfig.scoreboardVisibility = 'members_only';
          if (command.partial.enableOverviewPage === undefined) {
            nextConfig.enableOverviewPage = true;
          }
        }
      }
      if (
        command.partial.scoreboardVisibility !== undefined &&
        command.partial.enableOverviewPage === undefined
      ) {
        nextConfig.enableOverviewPage =
          command.partial.scoreboardVisibility !== 'disabled';
      }
      if (
        command.partial.defaultTileLabelMode !== undefined &&
        command.partial.showTileNames === undefined
      ) {
        nextConfig.showTileNames = command.partial.defaultTileLabelMode !== 'none';
      }

      // Keep single-board boardMetaById[primaryBoardId] in sync with config artwork/dimension edits
      const isSingleBoard = !nextConfig.boards || nextConfig.boards.length <= 1;
      const primaryBoardId = nextConfig.boards?.[0]?.id ?? DEFAULT_BOARD_ID;
      let nextBoardMetaById = doc.boardMetaById;
      if (
        isSingleBoard &&
        doc.boardMetaById?.[primaryBoardId] &&
        (command.partial.boardImageUrl !== undefined ||
          command.partial.boardImageLowResUrl !== undefined ||
          command.partial.virtualWidth !== undefined ||
          command.partial.virtualHeight !== undefined)
      ) {
        const existingPrimary = doc.boardMetaById[primaryBoardId];
        nextBoardMetaById = {
          ...doc.boardMetaById,
          [primaryBoardId]: {
            ...existingPrimary,
            boardImageUrl: nextConfig.boardImageUrl ?? null,
            boardImageLowResUrl: nextConfig.boardImageLowResUrl ?? null,
            virtualWidth: nextConfig.virtualWidth || existingPrimary.virtualWidth || 3000,
            virtualHeight: nextConfig.virtualHeight || existingPrimary.virtualHeight || 2000,
          },
        };
      }

      return {
        ok: true,
        state: commitDocument(state, {
          ...doc,
          config: nextConfig,
          ...(nextBoardMetaById ? { boardMetaById: nextBoardMetaById } : {}),
        }),
      };
    }

    case 'update_ranking': {
      const partial = applyRankingEditorAction(doc.config, command.action);
      if (Object.keys(partial).length === 0) {
        return { ok: true, state };
      }
      return {
        ok: true,
        state: commitDocument(state, {
          ...doc,
          config: {
            ...doc.config,
            ...partial,
            id: state.eventId,
          },
        }),
      };
    }

    case 'match_image_aspect': {
      if (command.imageWidth <= 0 || command.imageHeight <= 0) {
        return {
          ok: false,
          error: 'Background image dimensions are unavailable.',
          state,
        };
      }
      const isMultiBoard = Boolean(doc.config.boards && doc.config.boards.length > 1);
      if (isMultiBoard) {
        const meta = getBoardCanvasMeta(doc, state.activeBoardId);
        const newHeight = clampVirtualDimension(
          Math.round(meta.virtualWidth * (command.imageHeight / command.imageWidth)),
          meta.virtualHeight
        );
        if (newHeight === meta.virtualHeight) {
          return { ok: true, state };
        }
        const activeSlice = filterBoardTiles(doc, state.activeBoardId);
        const rescaledSlice = rescaleTilesToVirtualHeight(
          activeSlice.tiles,
          meta.virtualHeight,
          newHeight
        );
        const nextTiles = { ...doc.tiles, ...rescaledSlice };
        const nextMetaById = {
          ...(doc.boardMetaById || {}),
          [state.activeBoardId]: { ...meta, virtualHeight: newHeight },
        };
        const isFirstBoard = doc.config.boards?.[0]?.id === state.activeBoardId;
        return {
          ok: true,
          state: commitDocument(state, {
            ...doc,
            config: isFirstBoard
              ? { ...doc.config, virtualHeight: newHeight }
              : doc.config,
            tiles: nextTiles,
            boardMetaById: nextMetaById,
          }),
        };
      }

      const oldHeight = doc.config.virtualHeight || 2000;
      const virtualWidth = doc.config.virtualWidth || 3000;
      const newHeight = clampVirtualDimension(
        Math.round(virtualWidth * (command.imageHeight / command.imageWidth)),
        oldHeight
      );
      if (newHeight === oldHeight) {
        return { ok: true, state };
      }
      const rescaled = rescaleTilesToVirtualHeight(doc.tiles, oldHeight, newHeight);
      return {
        ok: true,
        state: commitDocument(state, {
          ...doc,
          config: { ...doc.config, virtualHeight: newHeight },
          tiles: rescaled,
          tileOrder: doc.tileOrder,
        }),
      };
    }

    case 'add_tile': {
      const newId = generateUniqueTileId(doc.tiles, doc.tileOrder);
      const defaultShape = getConfigDefaultShape(doc.config) || 'hexagon';
      const isMultiBoard = Boolean(doc.config.boards && doc.config.boards.length > 1);
      const canvasMeta = getBoardCanvasMeta(doc, state.activeBoardId);
      const offsetIdx = doc.tileOrder.length % 5;
      const newTile: TileDefinition = {
        id: newId,
        docId: newId,
        name: `Challenge Tile ${doc.tileOrder.length + 1}`,
        description: 'Describe the drop, speedrun, or challenge criteria...',
        points: 5,
        shape: defaultShape,
        polygonPoints: [],
        bounds: clampTileBounds(
          {
            x: 350 + offsetIdx * 60,
            y: 250 + offsetIdx * 60,
            width: 240,
            height: 200,
          },
          canvasMeta.virtualWidth,
          canvasMeta.virtualHeight
        ),
        rotation: 0,
        prerequisites: [],
        overrides: null,
        iconUrl: null,
        wikiUrl: null,
        tier: 'medium',
        category: 'pvm',
        isCensored: false,
        customStyles: null,
        ...(isMultiBoard ? { boardId: state.activeBoardId } : {}),
      };
      return {
        ok: true,
        state: commitDocument(
          state,
          {
            ...doc,
            tiles: { ...doc.tiles, [newId]: newTile },
            tileOrder: [...doc.tileOrder, newId],
          },
          { selectedTileId: newId }
        ),
      };
    }

    case 'update_tile': {
      const existing = doc.tiles[command.tileId];
      if (!existing) return { ok: true, state };
      if (
        command.updates.unlockConditions !== undefined ||
        command.updates.prerequisites !== undefined
      ) {
        const candidateTile: TileDefinition = { ...existing, ...command.updates };
        const candidateRefs = new Set<string>();
        if (command.updates.unlockConditions !== undefined) {
          for (const reqId of getReferencedTileIds(command.updates.unlockConditions)) {
            candidateRefs.add(reqId);
          }
        }
        if (command.updates.prerequisites !== undefined) {
          for (const group of getNormalizedPrereqGroups(candidateTile)) {
            for (const reqId of group) {
              if (reqId) candidateRefs.add(reqId);
            }
          }
        }
        const validationError = validateTileConditionReferences(
          doc.tiles,
          command.tileId,
          Array.from(candidateRefs)
        );
        if (validationError) {
          return { ok: false, error: validationError, state };
        }
      }
      const merged: TileDefinition = { ...existing, ...command.updates };
      if (command.updates.bounds) {
        const { virtualWidth, virtualHeight } = getTileCanvasDimensions(doc, merged);
        merged.bounds = clampTileBounds(
          command.updates.bounds,
          virtualWidth,
          virtualHeight
        );
      }
      return {
        ok: true,
        state: commitDocument(
          state,
          {
            ...doc,
            tiles: { ...doc.tiles, [command.tileId]: merged },
          },
          { recordHistory: command.recordHistory ?? true }
        ),
      };
    }

    case 'duplicate_tile': {
      const source = doc.tiles[command.tileId];
      if (!source) return { ok: true, state };
      const newId = generateUniqueTileId(doc.tiles, doc.tileOrder);
      const sourceCopy = cloneBoardDocument({ config: doc.config, tiles: { [command.tileId]: source }, tileOrder: [command.tileId] }).tiles[command.tileId];
      const { virtualWidth, virtualHeight } = getTileCanvasDimensions(doc, source);
      const duplicated: TileDefinition = {
        ...sourceCopy,
        id: newId,
        docId: newId,
        name: `${source.name} (Copy)`,
        bounds: clampTileBounds(
          {
            ...source.bounds,
            x: source.bounds.x + 40,
            y: source.bounds.y + 40,
          },
          virtualWidth,
          virtualHeight
        ),
      };
      return {
        ok: true,
        state: commitDocument(
          state,
          {
            ...doc,
            tiles: { ...doc.tiles, [newId]: duplicated },
            tileOrder: [...doc.tileOrder, newId],
          },
          { selectedTileId: newId }
        ),
      };
    }

    case 'delete_tile': {
      if (!doc.tiles[command.tileId]) return { ok: true, state };
      const remaining = { ...doc.tiles };
      delete remaining[command.tileId];
      const pruned = pruneReferencesFromBoardDocument(
        { ...doc, tiles: remaining },
        new Set([command.tileId]),
        new Set<string>()
      );
      const nextOrder = doc.tileOrder.filter((id) => id !== command.tileId);
      const nextSelected =
        state.selectedTileId === command.tileId
          ? nextOrder[0] || ''
          : state.selectedTileId;
      return {
        ok: true,
        state: commitDocument(
          state,
          { ...doc, config: pruned.config, tiles: pruned.tiles, tileOrder: nextOrder },
          { selectedTileId: nextSelected }
        ),
      };
    }

    case 'rename_tile_id': {
      const oldId = command.oldId;
      const nextId = command.newId.trim();
      if (!doc.tiles[oldId]) return { ok: true, state };
      if (!nextId) {
        return { ok: false, error: 'Tile ID cannot be empty.', state };
      }
      if (nextId === oldId) return { ok: true, state };
      if (doc.tiles[nextId]) {
        return { ok: false, error: `Tile ID "${nextId}" already exists.`, state };
      }
      const nextTiles: Record<string, TileDefinition> = {};
      for (const [k, t] of Object.entries(doc.tiles)) {
        const updatedPrereqs = getNormalizedPrereqGroups(t).map((g) =>
          g.map((reqId) => (reqId === oldId ? nextId : reqId))
        );
        const updatedUnlockConditions = t.unlockConditions
          ? rewriteTileIdInCondition(t.unlockConditions, oldId, nextId)
          : undefined;
        const baseTile: TileDefinition = {
          ...t,
          prerequisites: updatedPrereqs,
          ...(t.unlockConditions ? { unlockConditions: updatedUnlockConditions } : {}),
        };
        if (k === oldId) {
          nextTiles[nextId] = {
            ...baseTile,
            id: nextId,
            docId: nextId,
          };
        } else {
          nextTiles[k] = baseTile;
        }
      }
      const nextBoards = doc.config.boards?.map((b) => ({
        ...b,
        unlockConditions:
          rewriteTileIdInCondition(b.unlockConditions, oldId, nextId) || [],
      }));
      const nextRaceFinish = doc.config.raceFinishConditions
        ? rewriteTileIdInCondition(doc.config.raceFinishConditions, oldId, nextId)
        : undefined;
      const nextConfig: EventConfig = {
        ...doc.config,
        ...(nextBoards ? { boards: nextBoards } : {}),
        ...(doc.config.raceFinishConditions
          ? { raceFinishConditions: nextRaceFinish }
          : {}),
        ...(doc.config.rankingConfig
          ? {
              rankingConfig: {
                ...doc.config.rankingConfig,
                progressionTiers: (doc.config.rankingConfig.progressionTiers || []).map(
                  (tier) => ({
                    ...tier,
                    tileIds: tier.tileIds.map((id) => (id === oldId ? nextId : id)),
                  })
                ),
              },
            }
          : {}),
      };
      const nextOrder = doc.tileOrder.map((id) => (id === oldId ? nextId : id));
      return {
        ok: true,
        state: commitDocument(
          state,
          { ...doc, config: nextConfig, tiles: nextTiles, tileOrder: nextOrder },
          { selectedTileId: nextId }
        ),
      };
    }

    case 'nudge_tile': {
      const tile = doc.tiles[command.tileId];
      if (!tile) return { ok: true, state };
      const { virtualWidth, virtualHeight } = getTileCanvasDimensions(doc, tile);
      const nextBounds = clampTileBounds(
        {
          ...tile.bounds,
          [command.axis]: tile.bounds[command.axis] + command.delta,
        },
        virtualWidth,
        virtualHeight
      );
      return {
        ok: true,
        state: commitDocument(state, {
          ...doc,
          tiles: { ...doc.tiles, [command.tileId]: { ...tile, bounds: nextBounds } },
        }),
      };
    }

    case 'snap_tile_to_grid': {
      const tile = doc.tiles[command.tileId];
      if (!tile) return { ok: true, state };
      const grid = Math.max(1, command.gridSize ?? 20);
      const { virtualWidth, virtualHeight } = getTileCanvasDimensions(doc, tile);
      const nextBounds = clampTileBounds(
        {
          ...tile.bounds,
          x: Math.round(tile.bounds.x / grid) * grid,
          y: Math.round(tile.bounds.y / grid) * grid,
        },
        virtualWidth,
        virtualHeight
      );
      return {
        ok: true,
        state: commitDocument(state, {
          ...doc,
          tiles: { ...doc.tiles, [command.tileId]: { ...tile, bounds: nextBounds } },
        }),
      };
    }

    case 'center_tile': {
      const tile = doc.tiles[command.tileId];
      if (!tile) return { ok: true, state };
      const { virtualWidth: vw, virtualHeight: vh } = getTileCanvasDimensions(doc, tile);
      const nextBounds = clampTileBounds(
        {
          ...tile.bounds,
          x: Math.round((vw - tile.bounds.width) / 2),
          y: Math.round((vh - tile.bounds.height) / 2),
        },
        vw,
        vh
      );
      return {
        ok: true,
        state: commitDocument(state, {
          ...doc,
          tiles: { ...doc.tiles, [command.tileId]: { ...tile, bounds: nextBounds } },
        }),
      };
    }

    case 'begin_drag_snapshot': {
      return {
        ok: true,
        state: {
          ...state,
          past: pushPast(state.past, doc),
          future: [],
        },
      };
    }

    case 'apply_drag_gesture': {
      const tile = doc.tiles[command.tileId];
      if (!tile) return { ok: true, state };
      const { virtualWidth: vw, virtualHeight: vh } = getTileCanvasDimensions(doc, tile);
      const rawBounds: TileBounds =
        command.mode === 'move'
          ? {
              ...command.origBounds,
              x: command.origBounds.x + command.dx,
              y: command.origBounds.y + command.dy,
            }
          : {
              ...command.origBounds,
              width: command.origBounds.width + command.dx,
              height: command.origBounds.height + command.dy,
            };
      const nextBounds = clampTileBounds(rawBounds, vw, vh);
      return {
        ok: true,
        state: commitDocument(
          state,
          {
            ...doc,
            tiles: { ...doc.tiles, [command.tileId]: { ...tile, bounds: nextBounds } },
          },
          { recordHistory: false }
        ),
      };
    }

    case 'update_status_style': {
      const canonicalStatus = normalizeTileStatus(command.status);
      if (!canonicalStatus) {
        return { ok: false, error: `Unknown status "${command.status}".`, state };
      }
      const currentStyles = normalizeStatusStylesMap(doc.config.statusStyles) || {};
      const baseStyle = getStatusStyleDefinition(canonicalStatus, {
        ...doc.config,
        statusStyles: currentStyles,
      });
      const normalizedUpdates: Partial<StatusStyleDefinition> = { ...command.updates };
      if (normalizedUpdates.shape !== undefined) {
        normalizedUpdates.shape =
          typeof normalizedUpdates.shape === 'string' && normalizedUpdates.shape.trim().length > 0
            ? normalizeShapeName(normalizedUpdates.shape, 'rectangle')
            : null;
      }
      return {
        ok: true,
        state: commitDocument(state, {
          ...doc,
          config: {
            ...doc.config,
            statusStyles: {
              ...currentStyles,
              [canonicalStatus]: { ...baseStyle, ...normalizedUpdates },
            },
          },
        }),
      };
    }

    case 'apply_shape_to_all': {
      const { statusStyles: nextStyles, tiles: nextTiles } = applyShapeToBoardStylesAndTiles(
        doc.config,
        doc.tiles,
        command.shape
      );
      return {
        ok: true,
        state: commitDocument(state, {
          ...doc,
          config: { ...doc.config, statusStyles: nextStyles },
          tiles: nextTiles,
        }),
      };
    }

    case 'set_tile_override': {
      const tile = doc.tiles[command.tileId];
      if (!tile) return { ok: true, state };
      const prop = command.prop.trim();
      if (!prop) {
        return { ok: false, error: 'Override property is required.', state };
      }

      let parsedVal: unknown = command.rawValue;
      if (prop === 'useStampByDefault') {
        const boolVal = parseStyleBoolean(command.rawValue);
        if (boolVal === null) {
          return {
            ok: false,
            error: `Override "${prop}" requires true or false.`,
            state,
          };
        }
        parsedVal = boolVal;
      } else if (NUMERIC_STYLE_KEYS.has(prop)) {
        const num = parseStyleNumber(command.rawValue);
        if (num === null) {
          return {
            ok: false,
            error: `Override "${prop}" requires a valid number.`,
            state,
          };
        }
        parsedVal = num;
      } else if (prop === 'shape') {
        if (!command.rawValue.trim()) {
          return {
            ok: false,
            error: 'Override "shape" cannot be empty.',
            state,
          };
        }
        parsedVal = normalizeShapeName(command.rawValue, 'rectangle');
      } else if (prop === 'stampImageUrl') {
        parsedVal = command.rawValue.trim();
      } else {
        const maybeBool = parseStyleBoolean(command.rawValue);
        if (maybeBool !== null) parsedVal = maybeBool;
      }

      const targets: TileProgressStatus[] =
        command.status === '__ALL__'
          ? [...CANONICAL_TILE_STATUSES]
          : (() => {
              const canonical = normalizeTileStatus(command.status);
              return canonical ? [canonical] : [];
            })();
      if (targets.length === 0) {
        return { ok: false, error: `Unknown override status "${command.status}".`, state };
      }

      const existingOverrides: Record<string, Record<string, unknown>> = {
        ...(normalizeTileOverridesMap(tile.overrides) || {}),
      };
      for (const stKey of targets) {
        existingOverrides[stKey] = {
          ...(existingOverrides[stKey] || {}),
          [prop]: parsedVal,
        };
      }
      return {
        ok: true,
        state: commitDocument(state, {
          ...doc,
          tiles: {
            ...doc.tiles,
            [command.tileId]: { ...tile, overrides: existingOverrides },
          },
        }),
      };
    }

    case 'remove_tile_override': {
      const tile = doc.tiles[command.tileId];
      if (!tile?.overrides) return { ok: true, state };
      const canonical = normalizeTileStatus(command.status);
      const nextOverrides = normalizeTileOverridesMap(tile.overrides);
      if (!nextOverrides || !canonical) return { ok: true, state };
      const statusObj = { ...(nextOverrides[canonical] || {}) };
      delete statusObj[command.prop];
      if (Object.keys(statusObj).length === 0) {
        delete nextOverrides[canonical];
      } else {
        nextOverrides[canonical] = statusObj;
      }
      return {
        ok: true,
        state: commitDocument(state, {
          ...doc,
          tiles: {
            ...doc.tiles,
            [command.tileId]: {
              ...tile,
              overrides: Object.keys(nextOverrides).length > 0 ? nextOverrides : null,
            },
          },
        }),
      };
    }

    case 'replace_tile_overrides': {
      const tile = doc.tiles[command.tileId];
      if (!tile) return { ok: true, state };
      const normalized = normalizeTileOverridesMap(command.overrides);
      return {
        ok: true,
        state: commitDocument(state, {
          ...doc,
          tiles: {
            ...doc.tiles,
            [command.tileId]: {
              ...tile,
              overrides: normalized,
            },
          },
        }),
      };
    }

    case 'apply_tile_overrides_bulk': {
      const uniqueIds = Array.from(new Set(command.tileIds)).filter((id) => Boolean(doc.tiles[id]));
      if (uniqueIds.length === 0) {
        return { ok: false, error: 'Select at least one valid tile to update.', state };
      }
      const nextTiles: Record<string, TileDefinition> = { ...doc.tiles };
      for (const id of uniqueIds) {
        const tile = doc.tiles[id];
        if (!tile) continue;
        nextTiles[id] = {
          ...tile,
          overrides: mergeTileOverrides(tile.overrides, command.overrides, command.mode),
        };
      }
      return {
        ok: true,
        state: commitDocument(state, {
          ...doc,
          tiles: nextTiles,
        }),
      };
    }

    case 'set_tile_conditions': {
      const tile = doc.tiles[command.tileId];
      if (!tile) return { ok: true, state };
      const referencedIds = getReferencedTileIds(command.unlockConditions);
      const validationError = validateTileConditionReferences(
        doc.tiles,
        command.tileId,
        referencedIds
      );
      if (validationError) {
        return { ok: false, error: validationError, state };
      }
      const legacyPrereqs = deriveLegacyPrerequisitesFromCondition(
        command.unlockConditions
      );
      return {
        ok: true,
        state: commitDocument(state, {
          ...doc,
          tiles: {
            ...doc.tiles,
            [command.tileId]: {
              ...tile,
              unlockConditions: command.unlockConditions,
              prerequisites: legacyPrereqs,
            },
          },
        }),
      };
    }

    case 'load_starter_template': {
      const starterTiles = cloneBoardDocument({
        config: doc.config,
        tiles: STARTER_TEMPLATE_TILES,
        tileOrder: Object.keys(STARTER_TEMPLATE_TILES),
      });
      return {
        ok: true,
        state: commitDocument(state, starterTiles, {
          selectedTileId: 'tile_1',
          lastImportWarnings: [],
        }),
      };
    }

    case 'apply_imported_board': {
      return {
        ok: true,
        warnings: command.warnings,
        state: commitDocument(state, cloneBoardDocument(command.document), {
          selectedTileId: command.hasTiles
            ? command.document.tileOrder[0] || ''
            : state.selectedTileId,
          lastImportWarnings: command.warnings,
        }),
      };
    }
  }
}

// ============================================================================
// In-Memory Persistence Adapter (Vitest Seam)
// ============================================================================

export interface InMemoryBoardPersistenceState {
  savedBoards: Record<string, BoardDocument>;
  boardDocs: Record<string, BoardDoc[]>;
  eventMetas: Record<string, EventMeta>;
  activeEventId: string | null;
  importedSubmissions: Record<string, Submission[]>;
  legacyUsers: Record<string, UserProfile>;
  teams: Record<string, Record<string, TeamDefinition>>;
  eventMembers: Record<string, Record<string, EventMember>>;
  teamProgress: Record<string, Record<string, TeamProgress>>;
  saveCount: number;
  recalculateCount: number;
}

export function createInMemoryBoardPersistence(): BoardPersistenceAdapter & {
  store: InMemoryBoardPersistenceState;
} {
  const store: InMemoryBoardPersistenceState = {
    savedBoards: {},
    boardDocs: {},
    eventMetas: {},
    activeEventId: null,
    importedSubmissions: {},
    legacyUsers: {},
    teams: {},
    eventMembers: {},
    teamProgress: {},
    saveCount: 0,
    recalculateCount: 0,
  };

  const upsertMeta = (
    eventId: string,
    config: EventConfig,
    options: { setAsDefaultIfEmpty: boolean } | undefined,
    now: number
  ) => {
    const existing = store.eventMetas[eventId];
    if (existing) {
      store.eventMetas[eventId] = buildEventMetaFromConfig({
        eventId,
        config,
        existingMeta: existing,
        now,
      });
    } else if (options) {
      store.eventMetas[eventId] = buildEventMetaFromConfig({
        eventId,
        config,
        status: 'active',
        now,
      });
      if (options.setAsDefaultIfEmpty) {
        store.activeEventId = eventId;
      }
    }
  };

  return {
    store,

    async saveBoard(params: SaveBoardParams): Promise<void> {
      const now = params.updatedAt ?? Date.now();
      const cloned = cloneBoardDocument(params.document);
      cloned.config.id = params.eventId;
      cloned.config.updatedAt = now;
      store.savedBoards[params.eventId] = cloned;

      const orderedBoards = resolveEventBoards(
        cloned.config.boards,
        cloned.config.boardTitle || 'Main Board'
      );
      store.boardDocs[params.eventId] = orderedBoards.map((board) => {
        const slice = filterBoardTiles(cloned, board.id);
        const meta = getBoardCanvasMeta(cloned, board.id);
        return {
          id: board.id,
          eventId: params.eventId,
          order: board.order,
          title: board.title,
          boardImageUrl: meta.boardImageUrl ?? null,
          boardImageLowResUrl: meta.boardImageLowResUrl ?? null,
          canvasBackgroundColor: meta.canvasBackgroundColor ?? null,
          virtualWidth: meta.virtualWidth,
          virtualHeight: meta.virtualHeight,
          tiles: slice.tiles,
          tileOrder: slice.tileOrder,
          version: 3,
          updatedAt: now,
        };
      });

      upsertMeta(params.eventId, cloned.config, params.ensureEventMeta, now);
      store.saveCount++;
    },

    async listBoardDocs(eventId: string): Promise<BoardDoc[]> {
      return [...(store.boardDocs[eventId] ?? [])].sort((a, b) => a.order - b.order);
    },

    async recalculateEventProgress(eventId: string): Promise<void> {
      const board = store.savedBoards[eventId];
      const submissions = store.importedSubmissions[eventId] || [];
      const tiles = board?.tiles || {};
      const rules = {
        scoreOnVerifiedOnly: board?.config.scoreOnVerifiedOnly ?? true,
      };
      const teamIds = new Set<string>(Object.keys(store.teams[eventId] || {}));
      for (const sub of submissions) {
        if (!sub.isArchived) {
          teamIds.add(sub.teamId);
        }
      }
      const nextProgress: Record<string, TeamProgress> = {};
      for (const teamId of teamIds) {
        nextProgress[teamId] = buildTeamProgress({
          teamId,
          submissions,
          tiles,
          rules,
        });
      }
      store.teamProgress[eventId] = nextProgress;
      store.recalculateCount++;
    },
  };
}
