import { describe, it, expect } from 'vitest';
import {
  MAX_EDITOR_HISTORY,
  STARTER_TEMPLATE_TILES,
  createBoardEditorState,
  reconcileRemoteBoard,
  acceptRemoteBoard,
  dismissRemoteBoard,
  markBoardSaved,
  applyBoardCommand,
  computeBoardSavePlan,
  diagnoseBoardPrerequisites,
  estimatePackedBoardSize,
  BOARD_SIZE_WARNING_BYTES,
  computePrereqLines,
  createInMemoryBoardPersistence,
  filterBoardTiles,
  getBoardCanvasMeta,
  hydrateBoardCanvasMeta,
  type BoardDocument,
  type BoardEditorState,
} from '../src/domain/boardEditor';
import { buildDefaultEventConfig } from '../src/domain/eventLifecycle';
import type { TileDefinition } from '../src/types';

function makeTile(id: string, overrides: Partial<TileDefinition> = {}): TileDefinition {
  return {
    id,
    docId: id,
    name: `Tile ${id}`,
    description: `Desc ${id}`,
    points: 5,
    shape: 'hexagon',
    polygonPoints: [],
    bounds: { x: 100, y: 100, width: 200, height: 180 },
    rotation: 0,
    prerequisites: [],
    overrides: null,
    iconUrl: null,
    wikiUrl: null,
    tier: 'medium',
    category: 'pvm',
    isCensored: false,
    customStyles: null,
    ...overrides,
  };
}

function makeDoc(
  tiles: Record<string, TileDefinition> = {},
  configOverrides: Partial<BoardDocument['config']> = {}
): BoardDocument {
  return {
    config: buildDefaultEventConfig({ id: 'event_a', ...configOverrides }),
    tiles,
    tileOrder: Object.keys(tiles),
  };
}

function mustApply(
  state: BoardEditorState,
  command: Parameters<typeof applyBoardCommand>[1]
): BoardEditorState {
  const res = applyBoardCommand(state, command);
  expect(res.ok).toBe(true);
  return res.state;
}

describe('Board Editor Engine', () => {
  describe('Remote reconciliation & cross-event safety', () => {
    it('ignores own save echo even when config.updatedAt changes', () => {
      const initial = createBoardEditorState('event_a', makeDoc({ T1: makeTile('T1') }));
      const edited = mustApply(initial, {
        type: 'update_config',
        partial: { pageTitle: 'Renamed Event' },
      });
      const saved = markBoardSaved(edited, edited.document);
      expect(saved.isDirty).toBe(false);

      const echoedRemote = makeDoc(
        { T1: makeTile('T1') },
        { pageTitle: 'Renamed Event', updatedAt: Date.now() + 5000 }
      );
      const reconciled = reconcileRemoteBoard(saved, 'event_a', echoedRemote);
      expect(reconciled.remotePending).toBeNull();
      expect(reconciled.isDirty).toBe(false);
    });

    it('hydrates seamlessly when clean and protects unsaved drafts when dirty', () => {
      const initial = createBoardEditorState('event_a', makeDoc({ T1: makeTile('T1') }));
      const remoteV2 = makeDoc({ T1: makeTile('T1', { name: 'Remote Edit' }) });

      const cleanUpdate = reconcileRemoteBoard(initial, 'event_a', remoteV2);
      expect(cleanUpdate.document.tiles.T1.name).toBe('Remote Edit');
      expect(cleanUpdate.remotePending).toBeNull();

      const dirtyLocal = mustApply(cleanUpdate, {
        type: 'update_tile',
        tileId: 'T1',
        updates: { name: 'Local Draft' },
      });
      const remoteV3 = makeDoc({ T1: makeTile('T1', { name: 'Concurrent Remote' }) });
      const guarded = reconcileRemoteBoard(dirtyLocal, 'event_a', remoteV3);
      expect(guarded.document.tiles.T1.name).toBe('Local Draft');
      expect(guarded.remotePending?.tiles.T1.name).toBe('Concurrent Remote');

      const dismissed = dismissRemoteBoard(guarded);
      expect(dismissed.remotePending).toBeNull();
      expect(dismissed.document.tiles.T1.name).toBe('Local Draft');

      const accepted = acceptRemoteBoard(guarded);
      expect(accepted.document.tiles.T1.name).toBe('Concurrent Remote');
      expect(accepted.isDirty).toBe(false);
      expect(accepted.past).toHaveLength(0);
    });

    it('resets undo/redo stacks when switching eventId', () => {
      let state = createBoardEditorState('event_a', makeDoc({ T1: makeTile('T1') }));
      state = mustApply(state, {
        type: 'update_tile',
        tileId: 'T1',
        updates: { name: 'Event A Edit' },
      });
      expect(state.past).toHaveLength(1);

      const switched = reconcileRemoteBoard(
        state,
        'event_b',
        makeDoc({ B1: makeTile('B1') }, { id: 'event_b' })
      );
      expect(switched.eventId).toBe('event_b');
      expect(switched.past).toHaveLength(0);
      expect(switched.future).toHaveLength(0);
      expect(switched.selectedTileId).toBe('B1');

      const afterUndo = mustApply(switched, { type: 'undo' });
      expect(afterUndo.document.tiles.B1).toBeDefined();
      expect(afterUndo.document.tiles.T1).toBeUndefined();
    });

    it('keeps dirty flag if edits happen while a save is in flight', () => {
      const initial = createBoardEditorState('event_a', makeDoc({ T1: makeTile('T1') }));
      const edit1 = mustApply(initial, {
        type: 'update_tile',
        tileId: 'T1',
        updates: { points: 10 },
      });
      const edit2 = mustApply(edit1, {
        type: 'update_tile',
        tileId: 'T1',
        updates: { points: 20 },
      });
      const afterSave = markBoardSaved(edit2, edit1.document);
      expect(afterSave.isDirty).toBe(true);
    });
  });

  describe('History, bounds & drag gestures', () => {
    it('caps undo history at MAX_EDITOR_HISTORY and clears dirty flag when undone to baseline', () => {
      let state = createBoardEditorState('event_a', makeDoc({ T1: makeTile('T1') }));
      for (let i = 1; i <= MAX_EDITOR_HISTORY + 10; i++) {
        state = mustApply(state, {
          type: 'update_tile',
          tileId: 'T1',
          updates: { points: i },
        });
      }
      expect(state.past).toHaveLength(MAX_EDITOR_HISTORY);

      const fresh = createBoardEditorState('event_a', makeDoc({ T1: makeTile('T1') }));
      const changed = mustApply(fresh, {
        type: 'update_tile',
        tileId: 'T1',
        updates: { points: 99 },
      });
      expect(changed.isDirty).toBe(true);
      const undone = mustApply(changed, { type: 'undo' });
      expect(undone.isDirty).toBe(false);
    });

    it('batches drag gesture moves under a single undo snapshot and clamps bounds', () => {
      let state = createBoardEditorState(
        'event_a',
        makeDoc({ T1: makeTile('T1', { bounds: { x: 100, y: 100, width: 200, height: 180 } }) })
      );
      state = mustApply(state, { type: 'begin_drag_snapshot' });
      state = mustApply(state, {
        type: 'apply_drag_gesture',
        tileId: 'T1',
        mode: 'move',
        origBounds: { x: 100, y: 100, width: 200, height: 180 },
        dx: 5000,
        dy: -500,
      });
      state = mustApply(state, {
        type: 'apply_drag_gesture',
        tileId: 'T1',
        mode: 'move',
        origBounds: { x: 100, y: 100, width: 200, height: 180 },
        dx: 50,
        dy: 40,
      });
      expect(state.past).toHaveLength(1);
      expect(state.document.tiles.T1.bounds).toEqual({
        x: 150,
        y: 140,
        width: 200,
        height: 180,
      });

      const undone = mustApply(state, { type: 'undo' });
      expect(undone.document.tiles.T1.bounds.x).toBe(100);
    });

    it('rescales tile Y/height on match_image_aspect and clamps virtual dimensions', () => {
      let state = createBoardEditorState(
        'event_a',
        makeDoc(
          { T1: makeTile('T1', { bounds: { x: 100, y: 500, width: 200, height: 200 } }) },
          { virtualWidth: 3000, virtualHeight: 2000 }
        )
      );
      state = mustApply(state, {
        type: 'match_image_aspect',
        imageWidth: 3000,
        imageHeight: 1500,
      });
      expect(state.document.config.virtualHeight).toBe(1500);
      expect(state.document.tiles.T1.bounds.y).toBe(375);
      expect(state.document.tiles.T1.bounds.height).toBe(150);

      state = mustApply(state, {
        type: 'update_config',
        partial: { virtualWidth: 50, virtualHeight: 99999 },
      });
      expect(state.document.config.virtualWidth).toBe(300);
      expect(state.document.config.virtualHeight).toBe(20000);
    });
  });

  describe('Tile CRUD & prerequisite graph integrity', () => {
    it('prunes deleted tile from AND/OR groups and drops emptied groups', () => {
      const state = createBoardEditorState(
        'event_a',
        makeDoc({
          X: makeTile('X'),
          Y: makeTile('Y'),
          Z: makeTile('Z'),
          A: makeTile('A', { prerequisites: [['X', 'Y']] }),
          B: makeTile('B', { prerequisites: [['X'], ['Z']] }),
          C: makeTile('C', { prerequisites: [['X']] }),
        })
      );

      const after = mustApply(state, { type: 'delete_tile', tileId: 'X' });
      expect(after.document.tiles.X).toBeUndefined();
      expect(after.document.tiles.A.prerequisites).toEqual([['Y']]);
      expect(after.document.tiles.B.prerequisites).toEqual([['Z']]);
      expect(after.document.tiles.C.prerequisites).toEqual([]);
    });

    it('blocks self-references, missing tiles, and multi-hop circular dependencies across mixed unlockConditions', () => {
      let state = createBoardEditorState(
        'event_a',
        makeDoc({
          A: makeTile('A'),
          B: makeTile('B', { prerequisites: [['A']] }),
          C: makeTile('C', {
            unlockConditions: [
              {
                allOf: [
                  { type: 'tile', tileId: 'B' },
                  { type: 'board_points', boardIds: ['board_1'], minPoints: 5 },
                ],
              },
            ],
          }),
        })
      );

      const selfRes = applyBoardCommand(state, {
        type: 'set_tile_conditions',
        tileId: 'A',
        unlockConditions: [{ allOf: [{ type: 'tile', tileId: 'A' }] }],
      });
      expect(selfRes.ok).toBe(false);

      const missingRes = applyBoardCommand(state, {
        type: 'set_tile_conditions',
        tileId: 'A',
        unlockConditions: [{ allOf: [{ type: 'tile', tileId: 'MISSING' }] }],
      });
      expect(missingRes.ok).toBe(false);

      const cycleRes = applyBoardCommand(state, {
        type: 'set_tile_conditions',
        tileId: 'A',
        unlockConditions: [{ allOf: [{ type: 'tile', tileId: 'C' }] }],
      });
      expect(cycleRes.ok).toBe(false);
      if (!cycleRes.ok) {
        expect(cycleRes.error).toContain('circular');
      }

      // Defense in depth: update_tile also rejects cyclic unlockConditions or prerequisites
      const updateCycleRes = applyBoardCommand(state, {
        type: 'update_tile',
        tileId: 'A',
        updates: {
          unlockConditions: [{ allOf: [{ type: 'tile', tileId: 'C' }] }],
        },
      });
      expect(updateCycleRes.ok).toBe(false);

      const updatePrereqCycleRes = applyBoardCommand(state, {
        type: 'update_tile',
        tileId: 'A',
        updates: { prerequisites: [['B']] },
      });
      expect(updatePrereqCycleRes.ok).toBe(false);

      // Pure-tile unlockConditions mirror into legacy prerequisites automatically
      state = mustApply(state, {
        type: 'set_tile_conditions',
        tileId: 'C',
        unlockConditions: [
          { allOf: [{ type: 'tile', tileId: 'B' }] },
          { allOf: [{ type: 'tile', tileId: 'A' }] },
        ],
      });
      expect(state.document.tiles.C.prerequisites).toEqual([['B'], ['A']]);

      // Mixed unlockConditions clear legacy prerequisites mirror
      state = mustApply(state, {
        type: 'set_tile_conditions',
        tileId: 'C',
        unlockConditions: [
          {
            allOf: [
              { type: 'tile', tileId: 'B' },
              { type: 'board_points', boardIds: ['board_1'], minPoints: 10 },
            ],
          },
        ],
      });
      expect(state.document.tiles.C.prerequisites).toEqual([]);
    });

    it('diagnoseBoardPrerequisites detects dangling refs and cycles in mixed unlockConditions without duplicates', () => {
      const warnings = diagnoseBoardPrerequisites({
        A: makeTile('A', {
          prerequisites: [['B']],
          unlockConditions: [{ allOf: [{ type: 'tile', tileId: 'B' }] }],
        }),
        B: makeTile('B', {
          unlockConditions: [
            {
              allOf: [
                { type: 'tile', tileId: 'A' },
                { type: 'tile', tileId: 'NOPE' },
                { type: 'board_points', boardIds: ['board_1'], minPoints: 5 },
              ],
            },
          ],
        }),
      });
      expect(warnings.filter((w) => w.code === 'dangling_prerequisite')).toHaveLength(1);
      expect(warnings.filter((w) => w.code === 'prerequisite_cycle')).toHaveLength(1);
    });

    it('renames tile IDs across prerequisites and rejects duplicate/blank IDs', () => {
      const state = createBoardEditorState(
        'event_a',
        makeDoc({
          T1: makeTile('T1'),
          T2: makeTile('T2', { prerequisites: [['T1']] }),
        })
      );

      expect(
        applyBoardCommand(state, { type: 'rename_tile_id', oldId: 'T1', newId: '   ' }).ok
      ).toBe(false);
      expect(
        applyBoardCommand(state, { type: 'rename_tile_id', oldId: 'T1', newId: 'T2' }).ok
      ).toBe(false);

      const renamed = mustApply(state, {
        type: 'rename_tile_id',
        oldId: 'T1',
        newId: 'START',
      });
      expect(renamed.document.tiles.START).toBeDefined();
      expect(renamed.document.tiles.T2.prerequisites).toEqual([['START']]);
      expect(renamed.selectedTileId).toBe('START');
    });

    it('computes connector lines for hide, selected, and all modes', () => {
      const tiles = {
        A: makeTile('A', { bounds: { x: 0, y: 0, width: 100, height: 100 } }),
        B: makeTile('B', {
          bounds: { x: 200, y: 0, width: 100, height: 100 },
          prerequisites: [['A']],
        }),
        C: makeTile('C', {
          bounds: { x: 400, y: 0, width: 100, height: 100 },
          prerequisites: [['B']],
        }),
      };

      expect(computePrereqLines(tiles, 'hide', 'B')).toHaveLength(0);
      expect(computePrereqLines(tiles, 'selected', 'B')).toEqual([
        { x1: 50, y1: 50, x2: 250, y2: 50 },
      ]);
      expect(computePrereqLines(tiles, 'all', 'B')).toHaveLength(2);
    });

    it('validates numeric Level 3 overrides and supports __ALL__ status targeting', () => {
      let state = createBoardEditorState('event_a', makeDoc({ T1: makeTile('T1') }));
      const badRes = applyBoardCommand(state, {
        type: 'set_tile_override',
        tileId: 'T1',
        status: 'verified',
        prop: 'opacity',
        rawValue: 'not-a-number',
      });
      expect(badRes.ok).toBe(false);

      state = mustApply(state, {
        type: 'set_tile_override',
        tileId: 'T1',
        status: '__ALL__',
        prop: 'opacity',
        rawValue: '0.75',
      });
      expect(state.document.tiles.T1.overrides?.verified?.opacity).toBe(0.75);
      expect(state.document.tiles.T1.overrides?.locked?.opacity).toBe(0.75);

      state = mustApply(state, {
        type: 'remove_tile_override',
        tileId: 'T1',
        status: 'locked',
        prop: 'opacity',
      });
      expect(state.document.tiles.T1.overrides?.locked).toBeUndefined();
    });

    it('applies shape across all 6 canonical statuses and tiles', () => {
      const state = createBoardEditorState(
        'event_a',
        makeDoc({
          T1: makeTile('T1', { shape: 'rectangle' }),
          T2: makeTile('T2', { shape: 'diamond' }),
        })
      );
      const updated = mustApply(state, { type: 'apply_shape_to_all', shape: 'circle' });
      expect(updated.document.tiles.T1.shape).toBe('circle');
      expect(updated.document.tiles.T2.shape).toBe('circle');
      expect(updated.document.config.statusStyles?.verified?.shape).toBe('circle');
      expect(updated.document.config.statusStyles?.locked?.shape).toBe('circle');
    });
  });

  describe('Applying imported board & persistence adapter', () => {
    it('applies imported board as a single atomic undo snapshot with warnings and selection update', () => {
      const initial = createBoardEditorState('event_a', makeDoc({ OLD: makeTile('OLD') }));
      const importedDoc = makeDoc(STARTER_TEMPLATE_TILES, { pageTitle: 'Imported Board' });
      const warnings = [
        {
          code: 'dangling_prerequisite' as const,
          tileId: 'tile_1',
          message: 'Test warning',
        },
      ];

      const afterImport = mustApply(initial, {
        type: 'apply_imported_board',
        document: importedDoc,
        hasTiles: true,
        warnings,
      });

      expect(afterImport.past).toHaveLength(1);
      expect(afterImport.selectedTileId).toBe('tile_1');
      expect(afterImport.document.config.pageTitle).toBe('Imported Board');
      expect(afterImport.lastImportWarnings).toEqual(warnings);
      expect(afterImport.isDirty).toBe(true);

      const undone = mustApply(afterImport, { type: 'undo' });
      expect(undone.document.tiles.OLD).toBeDefined();
      expect(undone.isDirty).toBe(false);
    });

    it('saves board atomically with EventMeta auto-registration', async () => {
      const adapter = createInMemoryBoardPersistence();
      const doc = makeDoc({ T1: makeTile('T1') }, { pageTitle: 'Spring Bingo' });

      await adapter.saveBoard({
        eventId: 'spring_2026',
        document: doc,
        ensureEventMeta: { setAsDefaultIfEmpty: true },
        updatedAt: 123456,
      });

      expect(adapter.store.saveCount).toBe(1);
      expect(adapter.store.activeEventId).toBe('spring_2026');
      expect(adapter.store.eventMetas.spring_2026.title).toBe('Spring Bingo');
      expect(adapter.store.savedBoards.spring_2026.config.updatedAt).toBe(123456);
    });
  });

  describe('ADR-0010 Multi-Board Commands & Condition Integrity', () => {
    it('transitions single-board to multi-board, stamps boardId on new tiles, reorders, and isolates canvas meta', () => {
      const initial = createBoardEditorState(
        'krillion',
        makeDoc(
          { P1: makeTile('P1') },
          { boardTitle: 'Plankton', boardImageUrl: 'https://example.com/p.png', virtualHeight: 1800 }
        )
      );

      let state = mustApply(initial, { type: 'add_board', title: 'Too Clever' });
      expect(state.document.config.boards).toHaveLength(2);
      expect(state.document.config.boards?.[0].id).toBe('board_1');
      expect(state.document.config.boards?.[0].title).toBe('Plankton');
      expect(state.document.config.boards?.[1].id).toBe('board_2');
      expect(state.document.config.boards?.[1].title).toBe('Too Clever');
      expect(state.activeBoardId).toBe('board_2');
      expect(state.document.tiles.P1.boardId).toBe('board_1');
      expect(getBoardCanvasMeta(state.document, 'board_1').boardImageUrl).toBe(
        'https://example.com/p.png'
      );
      expect(getBoardCanvasMeta(state.document, 'board_2').boardImageUrl).toBeNull();

      state = mustApply(state, { type: 'add_tile' });
      const b2TileId = state.selectedTileId;
      expect(state.document.tiles[b2TileId].boardId).toBe('board_2');

      expect(filterBoardTiles(state.document, 'board_1').tileOrder).toEqual(['P1']);
      expect(filterBoardTiles(state.document, 'board_2').tileOrder).toEqual([b2TileId]);

      state = mustApply(state, {
        type: 'update_board',
        boardId: 'board_2',
        canvasUpdates: { boardImageUrl: 'https://example.com/t.png', virtualHeight: 2200 },
      });
      expect(getBoardCanvasMeta(state.document, 'board_2')).toEqual({
        boardImageUrl: 'https://example.com/t.png',
        boardImageLowResUrl: null,
        canvasBackgroundColor: null,
        virtualWidth: 3000,
        virtualHeight: 2200,
      });

      state = mustApply(state, {
        type: 'update_board',
        boardId: 'board_2',
        canvasUpdates: { canvasBackgroundColor: '#0d2238' },
      });
      expect(getBoardCanvasMeta(state.document, 'board_2').canvasBackgroundColor).toBe('#0d2238');
      expect(getBoardCanvasMeta(state.document, 'board_1').canvasBackgroundColor).toBeNull();

      // Hydrating canvas meta when clean keeps isDirty=false
      const clean = markBoardSaved(state, state.document);
      const hydrated = hydrateBoardCanvasMeta(clean, {
        board_2: { boardImageUrl: 'https://example.com/t2.png', virtualWidth: 3000, virtualHeight: 2200 },
      });
      expect(hydrated.isDirty).toBe(false);
      expect(getBoardCanvasMeta(hydrated.document, 'board_2').boardImageUrl).toBe(
        'https://example.com/t2.png'
      );

      // Reorder board_2 up -> becomes order 0 and clears its unlockConditions
      state = mustApply(state, {
        type: 'update_board',
        boardId: 'board_2',
        updates: {
          unlockConditions: [{ allOf: [{ type: 'tile', tileId: 'P1' }] }],
        },
      });
      state = mustApply(state, { type: 'reorder_board', boardId: 'board_2', direction: 'up' });
      expect(state.document.config.boards?.map((b) => b.id)).toEqual(['board_2', 'board_1']);
      expect(state.document.config.boards?.[0].unlockConditions).toEqual([]);
    });

    it('rewrites and prunes unlockConditions & raceFinishConditions on tile rename, tile delete, and board delete', () => {
      const initial = createBoardEditorState(
        'krillion',
        makeDoc(
          {
            P1: makeTile('P1', { boardId: 'board_1' }),
            P_GATE: makeTile('P_GATE', { boardId: 'board_1' }),
          },
          {
            boards: [
              {
                id: 'board_1',
                order: 0,
                title: 'Plankton',
                hideTitleUntilUnlocked: false,
                coverImageUrl: null,
                censoredBoardImageUrl: null,
                unlockConditions: [],
              },
              {
                id: 'board_2',
                order: 1,
                title: 'Too Clever',
                hideTitleUntilUnlocked: false,
                coverImageUrl: null,
                censoredBoardImageUrl: null,
                unlockConditions: [
                  {
                    allOf: [
                      { type: 'board_points', boardIds: ['board_1'], minPoints: 10 },
                      { type: 'tile', tileId: 'P_GATE' },
                    ],
                  },
                ],
              },
            ],
            raceFinishConditions: [{ allOf: [{ type: 'tile', tileId: 'P_GATE' }] }],
          }
        )
      );

      // Rename P_GATE -> P_DESCENT rewrites conditions
      let state = mustApply(initial, {
        type: 'rename_tile_id',
        oldId: 'P_GATE',
        newId: 'P_DESCENT',
      });
      expect(state.document.config.boards?.[1].unlockConditions?.[0].allOf[1]).toEqual({
        type: 'tile',
        tileId: 'P_DESCENT',
      });
      expect(state.document.config.raceFinishConditions?.[0].allOf[0]).toEqual({
        type: 'tile',
        tileId: 'P_DESCENT',
      });

      // Delete P_DESCENT prunes it cleanly
      state = mustApply(state, { type: 'delete_tile', tileId: 'P_DESCENT' });
      expect(state.document.config.boards?.[1].unlockConditions?.[0].allOf).toEqual([
        { type: 'board_points', boardIds: ['board_1'], minPoints: 10 },
      ]);
      expect(state.document.config.raceFinishConditions).toEqual([]);

      // Cannot delete the last remaining board after deleting board_2
      state = mustApply(state, { type: 'delete_board', boardId: 'board_2' });
      expect(state.document.config.boards).toHaveLength(1);
      const blocked = applyBoardCommand(state, { type: 'delete_board', boardId: 'board_1' });
      expect(blocked.ok).toBe(false);
    });
  });

  describe('computeBoardSavePlan incremental diffing', () => {
    function makeSixBoardDoc(): BoardDocument {
      const boards = Array.from({ length: 6 }, (_, i) => ({
        id: `board_${i + 1}`,
        order: i,
        title: `Board ${i + 1}`,
        hideTitleUntilUnlocked: false,
        coverImageUrl: null,
        censoredBoardImageUrl: null,
        unlockConditions: [],
      }));
      const tiles: Record<string, TileDefinition> = {};
      const boardMetaById: NonNullable<BoardDocument['boardMetaById']> = {};
      for (let i = 1; i <= 6; i++) {
        tiles[`T${i}`] = makeTile(`T${i}`, { boardId: `board_${i}` });
        boardMetaById[`board_${i}`] = {
          boardImageUrl: `https://example.com/b${i}.png`,
          boardImageLowResUrl: null,
          canvasBackgroundColor: null,
          virtualWidth: 3000,
          virtualHeight: 2000,
        };
      }
      return {
        config: buildDefaultEventConfig({ id: 'ev_six', boards }),
        tiles,
        tileOrder: Object.keys(tiles),
        boardMetaById,
      };
    }

    it('writes all docs and prunes on full save when previousDocument is missing', () => {
      const doc = makeSixBoardDoc();
      const plan = computeBoardSavePlan(undefined, doc, { existingMetaExists: true });
      expect(plan).toEqual({
        writePrivateConfig: true,
        writePublicConfig: true,
        writeLegacyTiles: true,
        changedBoardIds: ['board_1', 'board_2', 'board_3', 'board_4', 'board_5', 'board_6'],
        pruneRemovedBoards: true,
        writeEventMeta: true,
      });
    });

    it('writes only the modified board slice when editing one tile description', () => {
      const prev = makeSixBoardDoc();
      const next: BoardDocument = {
        ...prev,
        tiles: {
          ...prev.tiles,
          T2: { ...prev.tiles.T2, description: 'Updated line 1\nLine 2' },
        },
      };
      const plan = computeBoardSavePlan(prev, next, { existingMetaExists: true });
      expect(plan).toEqual({
        writePrivateConfig: false,
        writePublicConfig: false,
        writeLegacyTiles: true,
        changedBoardIds: ['board_2'],
        pruneRemovedBoards: false,
        writeEventMeta: false,
      });
    });

    it('writes only config docs when updating rulesUrl', () => {
      const prev = makeSixBoardDoc();
      const next: BoardDocument = {
        ...prev,
        config: {
          ...prev.config,
          rulesUrl: 'https://docs.google.com/document/d/abc/edit',
        },
      };
      const plan = computeBoardSavePlan(prev, next, { existingMetaExists: true });
      expect(plan).toEqual({
        writePrivateConfig: true,
        writePublicConfig: true,
        writeLegacyTiles: false,
        changedBoardIds: [],
        pruneRemovedBoards: false,
        writeEventMeta: false,
      });
    });

    it('writes only changed artwork board and flags pruneRemovedBoards when deleting a board', () => {
      const prev = makeSixBoardDoc();
      const artNext: BoardDocument = {
        ...prev,
        boardMetaById: {
          ...prev.boardMetaById!,
          board_3: {
            ...prev.boardMetaById!.board_3,
            boardImageUrl: 'https://example.com/b3-v2.png',
          },
        },
      };
      expect(computeBoardSavePlan(prev, artNext, { existingMetaExists: true })).toEqual({
        writePrivateConfig: false,
        writePublicConfig: false,
        writeLegacyTiles: false,
        changedBoardIds: ['board_3'],
        pruneRemovedBoards: false,
        writeEventMeta: false,
      });

      const deletedState = mustApply(createBoardEditorState('ev_six', prev), {
        type: 'delete_board',
        boardId: 'board_6',
      });
      const deletePlan = computeBoardSavePlan(prev, deletedState.document, {
        existingMetaExists: true,
      });
      expect(deletePlan.pruneRemovedBoards).toBe(true);
      expect(deletePlan.changedBoardIds).toEqual([]);
      expect(deletePlan.writeLegacyTiles).toBe(true);
    });

    it('marks writePrivateConfig when only recapUrl changes and flags oversized packed boards', () => {
      const base = makeDoc({ T1: makeTile('T1') });
      const recapNext = {
        ...base,
        config: {
          ...base.config,
          recapUrl: 'https://docs.google.com/document/d/recap-123/edit',
        },
      };
      const plan = computeBoardSavePlan(base, recapNext, { existingMetaExists: true });
      expect(plan.writePrivateConfig).toBe(true);

      const smallEstimate = estimatePackedBoardSize(base);
      expect(smallEstimate.status).toBe('ok');
      expect(smallEstimate.legacyBytes).toBeLessThan(BOARD_SIZE_WARNING_BYTES);

      const bigDesc = 'x'.repeat(25_000);
      const hugeTiles = { ...base.tiles };
      const hugeOrder = [...base.tileOrder];
      for (let i = 0; i < 25; i++) {
        const id = `BIG_${i}`;
        hugeOrder.push(id);
        hugeTiles[id] = {
          ...base.tiles[base.tileOrder[0]],
          id,
          name: `Big Tile ${i}`,
          description: bigDesc,
        };
      }
      const largeEstimate = estimatePackedBoardSize({
        ...base,
        tiles: hugeTiles,
        tileOrder: hugeOrder,
      });
      expect(['warning', 'critical']).toContain(largeEstimate.status);
    });

    it('sets writePrivateConfig when spoiler protection flags flip false -> true without URL changes', () => {
      const base = makeDoc(
        { T1: makeTile('T1') },
        {
          boardImageUrl: 'https://example.com/board.png',
          rulesUrl: 'https://docs.google.com/document/d/rules',
          recapUrl: 'https://docs.google.com/presentation/d/recap',
          setupModeEnabled: false,
          censorTilesBeforeEvent: false,
          showRulesWhenCensored: true,
          recapVisibility: 'always',
        }
      );

      const setupFlip = { ...base, config: { ...base.config, setupModeEnabled: true } };
      expect(computeBoardSavePlan(base, setupFlip, { existingMetaExists: true, eventStatus: 'active' }).writePrivateConfig).toBe(true);

      const censorFlip = { ...base, config: { ...base.config, censorTilesBeforeEvent: true } };
      expect(computeBoardSavePlan(base, censorFlip, { existingMetaExists: true, eventStatus: 'active' }).writePrivateConfig).toBe(true);

      const rulesFlip = {
        ...base,
        config: { ...base.config, censorTilesBeforeEvent: true, showRulesWhenCensored: false },
      };
      const prevCensored = {
        ...base,
        config: { ...base.config, censorTilesBeforeEvent: true, showRulesWhenCensored: true },
      };
      expect(
        computeBoardSavePlan(prevCensored, rulesFlip, { existingMetaExists: true, eventStatus: 'active' })
          .writePrivateConfig
      ).toBe(true);

      const recapFlip = { ...base, config: { ...base.config, recapVisibility: 'staff_only' as const } };
      expect(computeBoardSavePlan(base, recapFlip, { existingMetaExists: true, eventStatus: 'active' }).writePrivateConfig).toBe(true);
    });
  });

  describe('Pass 3 Candidate #3: per-Board bounds, pruning, coupled config & adapter parity', () => {
    it('clamps all 6 geometry commands against the tile own board dimensions on Board 2+', () => {
      const doc: BoardDocument = {
        config: buildDefaultEventConfig({
          id: 'ev_bounds',
          virtualWidth: 3000,
          virtualHeight: 2000,
          boards: [
            {
              id: 'board_1',
              order: 0,
              title: 'Board 1',
              hideTitleUntilUnlocked: false,
              coverImageUrl: null,
              censoredBoardImageUrl: null,
              unlockConditions: [],
            },
            {
              id: 'board_2',
              order: 1,
              title: 'Board 2',
              hideTitleUntilUnlocked: false,
              coverImageUrl: null,
              censoredBoardImageUrl: null,
              unlockConditions: [],
            },
          ],
        }),
        tiles: {
          B2: makeTile('B2', {
            boardId: 'board_2',
            bounds: { x: 4000, y: 3000, width: 200, height: 180 },
          }),
        },
        tileOrder: ['B2'],
        boardMetaById: {
          board_1: {
            boardImageUrl: null,
            virtualWidth: 3000,
            virtualHeight: 2000,
          },
          board_2: {
            boardImageUrl: null,
            virtualWidth: 5000,
            virtualHeight: 4000,
          },
        },
      };

      let state = createBoardEditorState('ev_bounds', doc);

      // update_tile preserves coords > Board 1 (3000x2000) within Board 2 (5000x4000)
      state = mustApply(state, {
        type: 'update_tile',
        tileId: 'B2',
        updates: { bounds: { x: 4200, y: 3500, width: 200, height: 180 } },
      });
      expect(state.document.tiles.B2.bounds.x).toBe(4200);
      expect(state.document.tiles.B2.bounds.y).toBe(3500);

      // nudge_tile stays in Board 2 range
      state = mustApply(state, { type: 'nudge_tile', tileId: 'B2', axis: 'x', delta: 100 });
      expect(state.document.tiles.B2.bounds.x).toBe(4300);

      // snap_tile_to_grid stays in Board 2 range
      state = mustApply(state, { type: 'snap_tile_to_grid', tileId: 'B2', gridSize: 20 });
      expect(state.document.tiles.B2.bounds.x).toBe(4300);

      // duplicate_tile stays in Board 2 range
      state = mustApply(state, { type: 'duplicate_tile', tileId: 'B2' });
      const dupId = state.selectedTileId;
      expect(state.document.tiles[dupId].bounds.x).toBe(4340);
      expect(state.document.tiles[dupId].bounds.y).toBe(3540);

      // apply_drag_gesture clamps to Board 2 max (5000 - 200 = 4800, 4000 - 180 = 3820)
      state = mustApply(state, {
        type: 'apply_drag_gesture',
        tileId: 'B2',
        mode: 'move',
        origBounds: { x: 4300, y: 3500, width: 200, height: 180 },
        dx: 2000,
        dy: 2000,
      });
      expect(state.document.tiles.B2.bounds.x).toBe(4800);
      expect(state.document.tiles.B2.bounds.y).toBe(3820);

      // center_tile centers on Board 2 (5000x4000)
      state = mustApply(state, { type: 'center_tile', tileId: 'B2' });
      expect(state.document.tiles.B2.bounds.x).toBe(2400);
      expect(state.document.tiles.B2.bounds.y).toBe(1910);
    });

    it('delete_board prunes removed tileIds from config.rankingConfig.progressionTiers', () => {
      const initial = createBoardEditorState(
        'ev_prune',
        makeDoc(
          {
            T1: makeTile('T1', { boardId: 'board_1' }),
            T2: makeTile('T2', { boardId: 'board_2' }),
          },
          {
            boards: [
              {
                id: 'board_1',
                order: 0,
                title: 'Board 1',
                hideTitleUntilUnlocked: false,
                coverImageUrl: null,
                censoredBoardImageUrl: null,
                unlockConditions: [],
              },
              {
                id: 'board_2',
                order: 1,
                title: 'Board 2',
                hideTitleUntilUnlocked: false,
                coverImageUrl: null,
                censoredBoardImageUrl: null,
                unlockConditions: [],
              },
            ],
            rankingConfig: {
              preset: 'tile_progression_race',
              slots: [{ metric: 'tile_progression' }],
              remainingRule: { metric: 'tile_count' },
              progressionTiers: [
                { id: 'tier_1', label: 'Finals', tileIds: ['T2', 'T1'] },
              ],
            },
          }
        )
      );

      const after = mustApply(initial, { type: 'delete_board', boardId: 'board_2' });
      expect(after.document.config.rankingConfig?.progressionTiers?.[0].tileIds).toEqual(['T1']);
    });

    it('update_config enforces coupled invariants and syncs single-board primary boardMetaById', () => {
      const doc: BoardDocument = {
        ...makeDoc(
          { T1: makeTile('T1') },
          {
            boardVisibility: 'private',
            scoreboardVisibility: 'own_team_only',
            enableOverviewPage: false,
            defaultTileLabelMode: 'both',
            showTileNames: true,
            boardImageUrl: 'https://img/old.png',
            boardImageLowResUrl: 'https://img/old-low.png',
            virtualWidth: 3000,
            virtualHeight: 2000,
          }
        ),
        boardMetaById: {
          board_1: {
            boardImageUrl: 'https://img/old.png',
            boardImageLowResUrl: 'https://img/old-low.png',
            canvasBackgroundColor: '#112233',
            virtualWidth: 3000,
            virtualHeight: 2000,
          },
        },
      };
      let state = createBoardEditorState('event_a', doc);

      // Leaving private while own_team_only coerces scoreboardVisibility + enableOverviewPage
      state = mustApply(state, {
        type: 'update_config',
        partial: { boardVisibility: 'public' },
      });
      expect(state.document.config.scoreboardVisibility).toBe('public');
      expect(state.document.config.enableOverviewPage).toBe(true);

      // scoreboardVisibility syncs enableOverviewPage
      state = mustApply(state, {
        type: 'update_config',
        partial: { scoreboardVisibility: 'disabled' },
      });
      expect(state.document.config.enableOverviewPage).toBe(false);

      // defaultTileLabelMode syncs showTileNames
      state = mustApply(state, {
        type: 'update_config',
        partial: { defaultTileLabelMode: 'none' },
      });
      expect(state.document.config.showTileNames).toBe(false);

      // Single-board artwork/dimension changes sync boardMetaById.board_1
      state = mustApply(state, {
        type: 'update_config',
        partial: { boardImageUrl: 'https://img/new.png', virtualWidth: 3600 },
      });
      expect(state.document.boardMetaById?.board_1).toEqual({
        boardImageUrl: 'https://img/new.png',
        boardImageLowResUrl: null,
        canvasBackgroundColor: '#112233',
        virtualWidth: 3600,
        virtualHeight: 2000,
      });
    });

    it('update_ranking applies RankingEditorAction as one undoable snapshot', () => {
      const initial = createBoardEditorState(
        'event_a',
        makeDoc({ T1: makeTile('T1') }, { useTilePoints: true })
      );
      const next = mustApply(initial, {
        type: 'update_ranking',
        action: { type: 'set_preset', preset: 'tile_count' },
      });
      expect(next.document.config.useTilePoints).toBe(false);
      expect(next.document.config.scoringMode).toBe('tile_count');
      expect(next.past).toHaveLength(1);

      const undone = mustApply(next, { type: 'undo' });
      expect(undone.document.config.useTilePoints).toBe(true);
    });

    it('in-memory BoardPersistenceAdapter implements listBoardDocs sorted by order', async () => {
      const adapter = createInMemoryBoardPersistence();
      const doc = makeDoc(
        { T1: makeTile('T1', { boardId: 'board_1' }), T2: makeTile('T2', { boardId: 'board_2' }) },
        {
          boards: [
            {
              id: 'board_1',
              order: 0,
              title: 'Stage 1',
              hideTitleUntilUnlocked: false,
              coverImageUrl: null,
              censoredBoardImageUrl: null,
              unlockConditions: [],
            },
            {
              id: 'board_2',
              order: 1,
              title: 'Stage 2',
              hideTitleUntilUnlocked: false,
              coverImageUrl: null,
              censoredBoardImageUrl: null,
              unlockConditions: [],
            },
          ],
        }
      );
      await adapter.saveBoard({ eventId: 'ev_list', document: doc, updatedAt: 500 });
      const listed = await adapter.listBoardDocs('ev_list');
      expect(listed.map((d) => d.id)).toEqual(['board_1', 'board_2']);
      expect(listed[0].tileOrder).toEqual(['T1']);
      expect(listed[1].tileOrder).toEqual(['T2']);
    });
  });

  describe('replace_tile_overrides & apply_tile_overrides_bulk', () => {
    it('replaces a single tile overrides map and clears to null when empty', () => {
      const doc = makeDoc({ T1: makeTile('T1', { overrides: { locked: { opacity: 0.9 } } }) });
      let state = createBoardEditorState('ev_ov', doc);

      state = mustApply(state, {
        type: 'replace_tile_overrides',
        tileId: 'T1',
        overrides: { unlocked: { borderColor: '#fbbf24', borderWidth: 4 } },
      });
      expect(state.document.tiles.T1.overrides).toEqual({
        unlocked: { borderColor: '#fbbf24', borderWidth: 4 },
      });

      state = mustApply(state, {
        type: 'replace_tile_overrides',
        tileId: 'T1',
        overrides: null,
      });
      expect(state.document.tiles.T1.overrides).toBeNull();
    });

    it('applies bulk overrides across multiple tiles atomically in merge and replace modes with 1-step undo', () => {
      const doc = makeDoc({
        B1: makeTile('B1', { overrides: null }),
        B2: makeTile('B2', { overrides: { unlocked: { color: '#111111', borderWidth: 2 } } }),
        B3: makeTile('B3', { overrides: { verified: { color: '#222222' } } }),
      });
      let state = createBoardEditorState('ev_bulk', doc);

      // Merge mode preserves existing unrelated keys
      state = mustApply(state, {
        type: 'apply_tile_overrides_bulk',
        tileIds: ['B2', 'B3', 'B2'],
        overrides: { unlocked: { borderColor: '#fbbf24', borderWidth: 4 } },
        mode: 'merge',
      });
      expect(state.document.tiles.B2.overrides).toEqual({
        unlocked: { color: '#111111', borderWidth: 4, borderColor: '#fbbf24' },
      });
      expect(state.document.tiles.B3.overrides).toEqual({
        verified: { color: '#222222' },
        unlocked: { borderColor: '#fbbf24', borderWidth: 4 },
      });

      // Single undo reverts BOTH B2 and B3 simultaneously
      state = mustApply(state, { type: 'undo' });
      expect(state.document.tiles.B2.overrides).toEqual({
        unlocked: { color: '#111111', borderWidth: 2 },
      });
      expect(state.document.tiles.B3.overrides).toEqual({
        verified: { color: '#222222' },
      });

      // Replace mode overwrites targets completely
      state = mustApply(state, {
        type: 'apply_tile_overrides_bulk',
        tileIds: ['B2', 'B3'],
        overrides: { unlocked: { borderColor: '#ef4444' } },
        mode: 'replace',
      });
      expect(state.document.tiles.B2.overrides).toEqual({
        unlocked: { borderColor: '#ef4444' },
      });
      expect(state.document.tiles.B3.overrides).toEqual({
        unlocked: { borderColor: '#ef4444' },
      });

      // Rejects when no valid tileIds exist
      const invalid = applyBoardCommand(state, {
        type: 'apply_tile_overrides_bulk',
        tileIds: ['MISSING'],
        overrides: { unlocked: { borderColor: '#ef4444' } },
        mode: 'replace',
      });
      expect(invalid.ok).toBe(false);
    });
  });
});
