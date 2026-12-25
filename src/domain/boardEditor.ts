import {
  type EventConfig,
  type EventMember,
  type EventMeta,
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
import type { LegacySubmissionsResult } from './boardImport';
import { buildEventMetaFromConfig } from './eventLifecycle';
import { buildTeamProgress } from './scoring';
import {
  CANONICAL_TILE_STATUSES,
  NUMERIC_STYLE_KEYS,
  applyShapeToBoardStylesAndTiles,
  getConfigDefaultShape,
  getStatusStyleDefinition,
  normalizeShapeName,
  normalizeStatusStylesMap,
  normalizeTileOverridesMap,
  normalizeTileStatus,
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

export interface BoardDocument {
  config: EventConfig;
  tiles: Record<string, TileDefinition>;
  tileOrder: string[];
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
  ensureEventMeta?: { setAsDefaultIfEmpty: boolean };
  updatedAt?: number;
}

export interface ImportLegacySubmissionsParams {
  eventId: string;
  result: LegacySubmissionsResult;
  ensureEventMeta?: { config: EventConfig; setAsDefaultIfEmpty: boolean };
}

export interface LegacySubmissionsImportSummary {
  submissionCount: number;
  teamCount: number;
  legacyUserCount: number;
  memberCount: number;
  progressCount: number;
}

export interface BoardPersistenceAdapter {
  saveBoard(params: SaveBoardParams): Promise<void>;
  importLegacySubmissions(
    params: ImportLegacySubmissionsParams
  ): Promise<LegacySubmissionsImportSummary>;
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
  | { type: 'add_prereq'; tileId: string; groupIndex: number; prereqId: string }
  | { type: 'remove_prereq'; tileId: string; groupIndex: number; prereqId: string }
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
export function computeBoardSignature(doc: BoardDocument): string {
  return stableStringify({
    config: { ...doc.config, updatedAt: 0 },
    tiles: doc.tiles,
    tileOrder: doc.tileOrder,
  });
}

export function createBoardEditorState(
  eventId: string,
  document: BoardDocument
): BoardEditorState {
  const cloned = cloneBoardDocument(document);
  return {
    eventId,
    document: cloned,
    selectedTileId: cloned.tileOrder[0] || '',
    past: [],
    future: [],
    isDirty: false,
    baseSignature: computeBoardSignature(cloned),
    remotePending: null,
    lastImportWarnings: [],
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

  const remoteSig = computeBoardSignature(remoteDoc);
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
    const cloned = cloneBoardDocument(remoteDoc);
    const nextSelected =
      state.selectedTileId && cloned.tiles[state.selectedTileId]
        ? state.selectedTileId
        : cloned.tileOrder[0] || '';
    return {
      ...state,
      document: cloned,
      selectedTileId: nextSelected,
      past: [],
      future: [],
      baseSignature: remoteSig,
      remotePending: null,
    };
  }

  return {
    ...state,
    remotePending: cloneBoardDocument(remoteDoc),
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
    for (const group of getNormalizedPrereqGroups(tile)) {
      for (const reqId of group) {
        if (reqId === tileId) return true;
        if (!visited.has(reqId)) stack.push(reqId);
      }
    }
  }
  return false;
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

  // 1. Dangling references
  for (const [tileId, tile] of Object.entries(tiles)) {
    const seenMissing = new Set<string>();
    for (const group of getNormalizedPrereqGroups(tile)) {
      for (const reqId of group) {
        if (!tiles[reqId] && !seenMissing.has(reqId)) {
          seenMissing.add(reqId);
          warnings.push({
            code: 'dangling_prerequisite',
            tileId,
            message: `Tile "${tileId}" references missing prerequisite "${reqId}".`,
          });
        }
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
      for (const group of getNormalizedPrereqGroups(tile)) {
        for (const reqId of group) {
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
    for (const group of getNormalizedPrereqGroups(target)) {
      for (const srcId of group) {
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
    selectedTileId?: string;
    lastImportWarnings?: BoardImportWarning[];
  } = {}
): BoardEditorState {
  const recordHistory = options.recordHistory ?? true;
  const past = recordHistory ? pushPast(state.past, state.document) : state.past;
  const future = recordHistory ? [] : state.future;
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
      return {
        ok: true,
        state: commitDocument(state, { ...doc, config: nextConfig }),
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
          config: { ...doc.config, virtualHeight: newHeight },
          tiles: rescaled,
          tileOrder: doc.tileOrder,
        }),
      };
    }

    case 'add_tile': {
      const newId = generateUniqueTileId(doc.tiles, doc.tileOrder);
      const defaultShape = getConfigDefaultShape(doc.config) || 'hexagon';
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
          doc.config.virtualWidth || 3000,
          doc.config.virtualHeight || 2000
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
      const merged: TileDefinition = { ...existing, ...command.updates };
      if (command.updates.bounds) {
        merged.bounds = clampTileBounds(
          command.updates.bounds,
          doc.config.virtualWidth || 3000,
          doc.config.virtualHeight || 2000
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
          doc.config.virtualWidth || 3000,
          doc.config.virtualHeight || 2000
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
      const prunedTiles = pruneDeletedTileFromPrerequisites(remaining, command.tileId);
      const nextOrder = doc.tileOrder.filter((id) => id !== command.tileId);
      const nextSelected =
        state.selectedTileId === command.tileId
          ? nextOrder[0] || ''
          : state.selectedTileId;
      return {
        ok: true,
        state: commitDocument(
          state,
          { ...doc, tiles: prunedTiles, tileOrder: nextOrder },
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
        if (k === oldId) {
          nextTiles[nextId] = {
            ...t,
            id: nextId,
            docId: nextId,
            prerequisites: updatedPrereqs,
          };
        } else {
          nextTiles[k] = { ...t, prerequisites: updatedPrereqs };
        }
      }
      const nextOrder = doc.tileOrder.map((id) => (id === oldId ? nextId : id));
      return {
        ok: true,
        state: commitDocument(
          state,
          { ...doc, tiles: nextTiles, tileOrder: nextOrder },
          { selectedTileId: nextId }
        ),
      };
    }

    case 'nudge_tile': {
      const tile = doc.tiles[command.tileId];
      if (!tile) return { ok: true, state };
      const nextBounds = clampTileBounds(
        {
          ...tile.bounds,
          [command.axis]: tile.bounds[command.axis] + command.delta,
        },
        doc.config.virtualWidth || 3000,
        doc.config.virtualHeight || 2000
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
      const nextBounds = clampTileBounds(
        {
          ...tile.bounds,
          x: Math.round(tile.bounds.x / grid) * grid,
          y: Math.round(tile.bounds.y / grid) * grid,
        },
        doc.config.virtualWidth || 3000,
        doc.config.virtualHeight || 2000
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
      const vw = doc.config.virtualWidth || 3000;
      const vh = doc.config.virtualHeight || 2000;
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
      const vw = doc.config.virtualWidth || 3000;
      const vh = doc.config.virtualHeight || 2000;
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

    case 'add_prereq': {
      const tile = doc.tiles[command.tileId];
      if (!tile) return { ok: true, state };
      const prereqId = command.prereqId.trim();
      if (!prereqId || !doc.tiles[prereqId]) {
        return { ok: false, error: `Prerequisite tile "${prereqId}" does not exist.`, state };
      }
      if (prereqId === command.tileId) {
        return { ok: false, error: 'A tile cannot depend on itself.', state };
      }
      if (wouldCreatePrereqCycle(doc.tiles, command.tileId, prereqId)) {
        return {
          ok: false,
          error: 'Adding this prerequisite would create a circular dependency.',
          state,
        };
      }

      const groups = getNormalizedPrereqGroups(tile).map((g) => [...g]);
      if (command.groupIndex >= groups.length) {
        groups.push([prereqId]);
      } else if (!groups[command.groupIndex].includes(prereqId)) {
        groups[command.groupIndex].push(prereqId);
      } else {
        return { ok: true, state };
      }

      return {
        ok: true,
        state: commitDocument(state, {
          ...doc,
          tiles: {
            ...doc.tiles,
            [command.tileId]: { ...tile, prerequisites: groups },
          },
        }),
      };
    }

    case 'remove_prereq': {
      const tile = doc.tiles[command.tileId];
      if (!tile) return { ok: true, state };
      const groups = getNormalizedPrereqGroups(tile)
        .map((g, idx) =>
          idx === command.groupIndex ? g.filter((id) => id !== command.prereqId) : g
        )
        .filter((g) => g.length > 0);
      return {
        ok: true,
        state: commitDocument(state, {
          ...doc,
          tiles: {
            ...doc.tiles,
            [command.tileId]: { ...tile, prerequisites: groups },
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
      upsertMeta(params.eventId, cloned.config, params.ensureEventMeta, now);
      store.saveCount++;
    },

    async importLegacySubmissions(
      params: ImportLegacySubmissionsParams
    ): Promise<LegacySubmissionsImportSummary> {
      const now = Date.now();
      if (params.ensureEventMeta) {
        upsertMeta(
          params.eventId,
          params.ensureEventMeta.config,
          { setAsDefaultIfEmpty: params.ensureEventMeta.setAsDefaultIfEmpty },
          now
        );
      }

      const { result, eventId } = params;
      for (const u of Object.values(result.legacyUsers)) {
        store.legacyUsers[u.uid] = { ...store.legacyUsers[u.uid], ...u };
      }
      store.teams[eventId] = { ...(store.teams[eventId] || {}), ...result.teams };
      store.eventMembers[eventId] = {
        ...(store.eventMembers[eventId] || {}),
        ...result.eventMembers,
      };
      store.teamProgress[eventId] = {
        ...(store.teamProgress[eventId] || {}),
        ...result.teamProgress,
      };
      const existingSubs = store.importedSubmissions[eventId] || [];
      const subMap = new Map<string, Submission>(existingSubs.map((s) => [s.id, s]));
      for (const s of result.submissions) {
        subMap.set(s.id, s);
      }
      store.importedSubmissions[eventId] = Array.from(subMap.values());

      return {
        submissionCount: result.submissions.length,
        teamCount: Object.keys(result.teams).length,
        legacyUserCount: Object.keys(result.legacyUsers).length,
        memberCount: Object.keys(result.eventMembers).length,
        progressCount: Object.keys(result.teamProgress).length,
      };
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
