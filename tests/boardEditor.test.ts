import fs from 'node:fs';
import path from 'node:path';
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
  classifyImportPayload,
  orderImportItems,
  importBoardPayload,
  serializeBoardExport,
  computePrereqLines,
  createInMemoryBoardPersistence,
  BoardEditorValidationError,
  type BoardDocument,
  type BoardEditorState,
} from '../src/domain/boardEditor';
import { buildDefaultEventConfig } from '../src/domain/eventLifecycle';
import { convertLegacySubmissionsToModern2 } from '../src/utils/legacyMigration';
import type { TileDefinition } from '../src/types';

const legacyExampleDir = path.resolve(
  __dirname,
  '../_legacy_archive/Example and test config'
);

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

    it('blocks self-references and multi-hop circular prerequisites', () => {
      let state = createBoardEditorState(
        'event_a',
        makeDoc({
          A: makeTile('A'),
          B: makeTile('B', { prerequisites: [['A']] }),
          C: makeTile('C', { prerequisites: [['B']] }),
        })
      );

      const selfRes = applyBoardCommand(state, {
        type: 'add_prereq',
        tileId: 'A',
        groupIndex: 0,
        prereqId: 'A',
      });
      expect(selfRes.ok).toBe(false);

      const cycleRes = applyBoardCommand(state, {
        type: 'add_prereq',
        tileId: 'A',
        groupIndex: 0,
        prereqId: 'C',
      });
      expect(cycleRes.ok).toBe(false);
      if (!cycleRes.ok) {
        expect(cycleRes.error).toContain('circular');
      }

      // Valid non-cyclic OR branch succeeds and creates a new group
      state = mustApply(state, {
        type: 'add_prereq',
        tileId: 'C',
        groupIndex: 1,
        prereqId: 'A',
      });
      expect(state.document.tiles.C.prerequisites).toEqual([['B'], ['A']]);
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

  describe('Unified board importer & exporter', () => {
    it('round-trips Modern 2.0 JSON and rejects malformed 2.0 payloads via Zod', () => {
      const doc = makeDoc(STARTER_TEMPLATE_TILES, { pageTitle: 'Roundtrip Event' });
      const json = serializeBoardExport(doc);
      const res = importBoardPayload(json, makeDoc(), 'event_new');
      expect(res.format).toBe('modern_2_0');
      expect(res.document.config.id).toBe('event_new');
      expect(res.tileCount).toBe(Object.keys(STARTER_TEMPLATE_TILES).length);

      expect(() =>
        importBoardPayload(
          JSON.stringify({ tiles: { T1: { id: 'T1', points: 'oops' } }, tileOrder: ['T1'] }),
          makeDoc(),
          'event_new'
        )
      ).toThrow(BoardEditorValidationError);
    });

    it('supports partial 2.0 JSON (config-only shape backfill & tiles-only without tileOrder)', () => {
      const existing = makeDoc(
        { T1: makeTile('T1', { shape: 'rectangle' }) },
        { pageTitle: 'Keep Me' }
      );
      const configOnly = importBoardPayload(
        JSON.stringify({
          config: {
            statusStyles: {
              locked: {
                color: '#000000',
                opacity: 0.5,
                borderColor: '#334155',
                borderWidth: 1,
                hoverBorderColor: '#00b8d4',
                hoverBorderWidth: 3,
                stampScale: 1,
                stampRotation: 0,
                stampPosition: 'center',
                useStampByDefault: false,
                shape: 'hexagon',
              },
            },
          },
        }),
        existing,
        'event_a'
      );
      expect(configOnly.hasConfig).toBe(true);
      expect(configOnly.hasTiles).toBe(false);
      expect(configOnly.document.tiles.T1.shape).toBe('hexagon');

      const tilesOnly = importBoardPayload(
        JSON.stringify({ tiles: { X1: makeTile('X1') } }),
        existing,
        'event_a'
      );
      expect(tilesOnly.hasTiles).toBe(true);
      expect(tilesOnly.document.config.pageTitle).toBe('Keep Me');
      expect(tilesOnly.document.tileOrder).toEqual(['X1']);
    });

    it('strips self-refs and empty groups and reports dangling/cycle warnings without blocking import', () => {
      const raw = JSON.stringify({
        tiles: {
          A: makeTile('A', { prerequisites: [['A'], [], ['MISSING'], ['B']] }),
          B: makeTile('B', { prerequisites: [['A']] }),
        },
        tileOrder: ['A', 'B'],
      });
      const res = importBoardPayload(raw, makeDoc(), 'event_warn');
      expect(res.document.tiles.A.prerequisites).toEqual([['MISSING'], ['B']]);
      expect(res.warnings.some((w) => w.code === 'self_reference_stripped')).toBe(true);
      expect(res.warnings.some((w) => w.code === 'empty_group_stripped')).toBe(true);
      expect(res.warnings.some((w) => w.code === 'dangling_prerequisite')).toBe(true);
      expect(res.warnings.some((w) => w.code === 'prerequisite_cycle')).toBe(true);
    });

    it('auto-detects real legacy chicken config JSON and AU_25 / chicken CSV exports', () => {
      const chickenConfig = fs.readFileSync(
        path.join(legacyExampleDir, 'bingo-config-export_chicken.json'),
        'utf8'
      );
      const auTilesCsv = fs.readFileSync(
        path.join(legacyExampleDir, 'bingo-tiles-export_AU_25.csv'),
        'utf8'
      );
      const chickenTilesCsv = fs.readFileSync(
        path.join(legacyExampleDir, 'bingo-tiles-export_chicken.csv'),
        'utf8'
      );

      const cfgRes = importBoardPayload(chickenConfig, makeDoc(), 'au_2025');
      expect(cfgRes.format).toBe('legacy_1_0_json');
      expect(cfgRes.hasConfig).toBe(true);

      const auRes = importBoardPayload(auTilesCsv, cfgRes.document, 'au_2025');
      expect(auRes.format).toBe('legacy_1_0_csv');
      expect(auRes.tileCount).toBe(74);

      const chkRes = importBoardPayload(chickenTilesCsv, makeDoc(), 'chicken_legacy');
      expect(chkRes.format).toBe('legacy_1_0_csv');
      expect(chkRes.tileCount).toBe(105);
    });
  });

  describe('In-memory BoardPersistenceAdapter', () => {
    it('saves board atomically with EventMeta auto-registration and imports legacy submissions', async () => {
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

      const chickenSubsCsv = fs.readFileSync(
        path.join(legacyExampleDir, 'bingo-submissions-export_chicken.csv'),
        'utf8'
      );
      const legacyResult = convertLegacySubmissionsToModern2(
        chickenSubsCsv,
        'spring_2026',
        doc.tiles,
        true
      );
      const summary = await adapter.importLegacySubmissions({
        eventId: 'spring_2026',
        result: legacyResult,
      });
      expect(summary.submissionCount).toBe(53);
      expect(adapter.store.importedSubmissions.spring_2026).toHaveLength(53);
    });

    it('recalculates team progress when tiles are saved after submissions were imported', async () => {
      const adapter = createInMemoryBoardPersistence();
      const chickenTilesCsv = fs.readFileSync(
        path.join(legacyExampleDir, 'bingo-tiles-export_chicken.csv'),
        'utf8'
      );
      const chickenSubsCsv = fs.readFileSync(
        path.join(legacyExampleDir, 'bingo-submissions-export_chicken.csv'),
        'utf8'
      );

      // Import submissions FIRST with empty tiles -> falls back to default 1pt per tile
      const subsResult = convertLegacySubmissionsToModern2(
        chickenSubsCsv,
        'order_test',
        {},
        true
      );
      await adapter.importLegacySubmissions({
        eventId: 'order_test',
        result: subsResult,
      });
      const initialTotal = Object.values(adapter.store.teamProgress.order_test).reduce(
        (sum, p) => sum + p.totalScore,
        0
      );

      // Import tiles AFTER submissions, then recalculate with real tile point weights
      const importedTiles = importBoardPayload(chickenTilesCsv, makeDoc(), 'order_test');
      await adapter.saveBoard({
        eventId: 'order_test',
        document: importedTiles.document,
      });
      await adapter.recalculateEventProgress!('order_test');

      expect(adapter.store.recalculateCount).toBe(1);
      const expectedTotal = Object.values(
        convertLegacySubmissionsToModern2(
          chickenSubsCsv,
          'order_test',
          importedTiles.document.tiles,
          true
        ).teamProgress
      ).reduce((sum, p) => sum + p.totalScore, 0);
      const rebuiltTotal = Object.values(adapter.store.teamProgress.order_test).reduce(
        (sum, p) => sum + p.totalScore,
        0
      );
      expect(rebuiltTotal).toBe(expectedTotal);
      expect(rebuiltTotal).not.toBe(initialTotal);
    });
  });

  describe('Unified import classifier & ordering', () => {
    it('classifies all supported formats, flags invalid input, and orders Config → Tiles → Submissions', () => {
      const chickenConfig = fs.readFileSync(
        path.join(legacyExampleDir, 'bingo-config-export_chicken.json'),
        'utf8'
      );
      const auTilesCsv = fs.readFileSync(
        path.join(legacyExampleDir, 'bingo-tiles-export_AU_25.csv'),
        'utf8'
      );
      const chickenSubsCsv = fs.readFileSync(
        path.join(legacyExampleDir, 'bingo-submissions-export_chicken.csv'),
        'utf8'
      );
      const modern2 = serializeBoardExport(makeDoc({ T1: makeTile('T1') }));

      const cfg = classifyImportPayload(chickenConfig, 'config.json');
      const tiles = classifyImportPayload(auTilesCsv, 'tiles.csv');
      const subs = classifyImportPayload(chickenSubsCsv, 'subs.csv');
      const v2 = classifyImportPayload(modern2, 'board_2.0.json');
      const bad = classifyImportPayload('foo,bar\n1,2', 'bad.csv');

      expect(cfg.kind).toBe('legacy_1_0_config');
      expect(tiles.kind).toBe('legacy_1_0_tiles');
      expect(subs.kind).toBe('legacy_1_0_submissions');
      expect(v2.kind).toBe('modern_2_0_board');
      expect(bad.kind).toBe('unknown');

      const ordered = orderImportItems([subs, tiles, cfg]);
      expect(ordered.map((item) => item.kind)).toEqual([
        'legacy_1_0_config',
        'legacy_1_0_tiles',
        'legacy_1_0_submissions',
      ]);
    });
  });
});
