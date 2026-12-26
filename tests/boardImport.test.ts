import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect, vi } from 'vitest';
import {
  classifyImportPayload,
  orderImportItems,
  importBoardPayload,
  executeBoardImportBatch,
  serializeBoardExport,
} from '../src/domain/boardImport';
import {
  BoardEditorValidationError,
  STARTER_TEMPLATE_TILES,
  createInMemoryBoardPersistence,
  type BoardDocument,
} from '../src/domain/boardEditor';
import { buildDefaultEventConfig } from '../src/domain/eventLifecycle';
import type { TileDefinition } from '../src/types';

import {
  LEGACY_CONFIG_JSON,
  LEGACY_EXAMPLE_DIR,
  LEGACY_SUBMISSIONS_CSV,
  LEGACY_SUBMISSION_COUNT,
  LEGACY_TILES_CSV,
  LEGACY_TILE_COUNT,
  hasLocalLegacyExports,
} from './fixtures/legacyFixtures';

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

describe('Board Import Module', () => {
  describe('Single-file import & export', () => {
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

    it('auto-detects synthetic legacy config JSON and CSV exports', () => {
      const cfgRes = importBoardPayload(LEGACY_CONFIG_JSON, makeDoc(), 'synth_2025');
      expect(cfgRes.format).toBe('legacy_1_0_json');
      expect(cfgRes.hasConfig).toBe(true);

      const tilesRes = importBoardPayload(LEGACY_TILES_CSV, cfgRes.document, 'synth_2025');
      expect(tilesRes.format).toBe('legacy_1_0_csv');
      expect(tilesRes.tileCount).toBe(LEGACY_TILE_COUNT);
    });
  });

  describe('Classifier & execution ordering', () => {
    it('classifies all supported formats, rejects tileOrder-only JSON, and orders Config → Tiles → Submissions', () => {
      const modern2 = serializeBoardExport(makeDoc({ T1: makeTile('T1') }));

      const cfg = classifyImportPayload(LEGACY_CONFIG_JSON, 'config.json');
      const tiles = classifyImportPayload(LEGACY_TILES_CSV, 'tiles.csv');
      const subs = classifyImportPayload(LEGACY_SUBMISSIONS_CSV, 'subs.csv');
      const v2 = classifyImportPayload(modern2, 'board_2.0.json');
      const badCsv = classifyImportPayload('foo,bar\n1,2', 'bad.csv');
      const tileOrderOnly = classifyImportPayload(
        JSON.stringify({ tileOrder: ['T1', 'T2'] }),
        'order_only.json'
      );

      expect(cfg.kind).toBe('legacy_1_0_config');
      expect(tiles.kind).toBe('legacy_1_0_tiles');
      expect(subs.kind).toBe('legacy_1_0_submissions');
      expect(v2.kind).toBe('modern_2_0_board');
      expect(badCsv.kind).toBe('unknown');
      expect(tileOrderOnly.kind).toBe('unknown');

      const ordered = orderImportItems([subs, tiles, cfg]);
      expect(ordered.map((item) => item.kind)).toEqual([
        'legacy_1_0_config',
        'legacy_1_0_tiles',
        'legacy_1_0_submissions',
      ]);
    });
  });

  describe('executeBoardImportBatch pipeline', () => {
    it('executes out-of-order mixed batch (Submissions + Tiles + Config) with 1 save, 1 submission import, and 0 redundant recalcs', async () => {
      const persistence = createInMemoryBoardPersistence();
      const saveSpy = vi.spyOn(persistence, 'saveBoard');
      const importSubsSpy = vi.spyOn(persistence, 'importLegacySubmissions');

      const res = await executeBoardImportBatch({
        eventId: 'mixed_batch',
        currentDocument: makeDoc(),
        items: [
          { name: 'subs.csv', rawInput: LEGACY_SUBMISSIONS_CSV },
          { name: 'tiles.csv', rawInput: LEGACY_TILES_CSV },
          { name: 'config.json', rawInput: LEGACY_CONFIG_JSON },
        ],
        isOnline: true,
        ensureEventMeta: { setAsDefaultIfEmpty: true },
        persistence,
      });

      expect(res.ok).toBe(true);
      if (!res.ok) return;

      expect(saveSpy).toHaveBeenCalledTimes(1);
      expect(importSubsSpy).toHaveBeenCalledTimes(1);
      expect(persistence.store.recalculateCount).toBe(0);
      expect(res.boardChanged).toBe(true);
      expect(res.boardSaved).toBe(true);
      expect(res.hasConfig).toBe(true);
      expect(res.hasTiles).toBe(true);
      expect(res.summary.tileCount).toBe(LEGACY_TILE_COUNT);
      expect(res.summary.submissionCount).toBe(LEGACY_SUBMISSION_COUNT);
      expect(res.summary.recalculated).toBe(false);
      expect(persistence.store.activeEventId).toBe('mixed_batch');
      expect(persistence.store.eventMetas.mixed_batch.title).toBe('Synthetic Legacy Bingo');
    });

    it('recalculates team progress when tiles are imported in a batch after existing submissions', async () => {
      const persistence = createInMemoryBoardPersistence();

      // Batch 1: import submissions with empty tiles (falls back to 1pt/tile)
      const subsBatch = await executeBoardImportBatch({
        eventId: 'order_test',
        currentDocument: makeDoc(),
        items: [{ name: 'subs.csv', rawInput: LEGACY_SUBMISSIONS_CSV }],
        isOnline: true,
        persistence,
      });
      expect(subsBatch.ok).toBe(true);
      const initialTotal = Object.values(persistence.store.teamProgress.order_test).reduce(
        (sum, p) => sum + p.totalScore,
        0
      );

      // Batch 2: import tiles AFTER submissions -> must trigger recalculateEventProgress
      const tilesBatch = await executeBoardImportBatch({
        eventId: 'order_test',
        currentDocument: makeDoc(),
        items: [{ name: 'tiles.csv', rawInput: LEGACY_TILES_CSV }],
        isOnline: true,
        persistence,
      });
      expect(tilesBatch.ok).toBe(true);
      if (!tilesBatch.ok) return;
      expect(tilesBatch.summary.recalculated).toBe(true);
      expect(persistence.store.recalculateCount).toBe(1);

      const rebuiltTotal = Object.values(persistence.store.teamProgress.order_test).reduce(
        (sum, p) => sum + p.totalScore,
        0
      );
      expect(rebuiltTotal).not.toBe(initialTotal);
      expect(rebuiltTotal).toBeGreaterThan(initialTotal);
    });

    it('skips progress recalculation for config-only 2.0 JSON that does not alter scoreOnVerifiedOnly', async () => {
      const persistence = createInMemoryBoardPersistence();
      const currentDoc = makeDoc(
        { T1: makeTile('T1') },
        { pageTitle: 'Original', scoreOnVerifiedOnly: true }
      );

      const res = await executeBoardImportBatch({
        eventId: 'event_a',
        currentDocument: currentDoc,
        items: [
          {
            name: 'config_only.json',
            rawInput: JSON.stringify({
              config: { pageTitle: 'Renamed Only', scoreOnVerifiedOnly: true },
            }),
          },
        ],
        isOnline: true,
        persistence,
      });

      expect(res.ok).toBe(true);
      if (!res.ok) return;
      expect(res.hasConfig).toBe(true);
      expect(res.hasTiles).toBe(false);
      expect(res.summary.recalculated).toBe(false);
      expect(persistence.store.recalculateCount).toBe(0);
      expect(persistence.store.saveCount).toBe(1);
    });

    it('triggers progress recalculation for config-only 2.0 and legacy 1.0 imports that flip scoreOnVerifiedOnly', async () => {
      const persistence = createInMemoryBoardPersistence();
      const currentDoc = makeDoc(
        { T1: makeTile('T1') },
        { scoreOnVerifiedOnly: true }
      );

      // Modern 2.0 config-only flip
      const v2Res = await executeBoardImportBatch({
        eventId: 'event_a',
        currentDocument: currentDoc,
        items: [
          {
            name: 'rules.json',
            rawInput: JSON.stringify({ config: { scoreOnVerifiedOnly: false } }),
          },
        ],
        isOnline: true,
        persistence,
      });
      expect(v2Res.ok).toBe(true);
      if (!v2Res.ok) return;
      expect(v2Res.summary.recalculated).toBe(true);
      expect(persistence.store.recalculateCount).toBe(1);

      // Legacy 1.0 config-only flip back
      const legacyRes = await executeBoardImportBatch({
        eventId: 'event_a',
        currentDocument: v2Res.document,
        items: [
          {
            name: 'legacy_cfg.json',
            rawInput: JSON.stringify({
              globalConfig: { pageTitle: 'Legacy Flip', scoreOnVerifiedOnly: true },
            }),
          },
        ],
        isOnline: true,
        persistence,
      });
      expect(legacyRes.ok).toBe(true);
      if (!legacyRes.ok) return;
      expect(legacyRes.summary.recalculated).toBe(true);
      expect(persistence.store.recalculateCount).toBe(2);
    });

    it('merges multiple legacy submission files into one importLegacySubmissions call with deduplication and sequential colorways', async () => {
      const persistence = createInMemoryBoardPersistence();
      const importSubsSpy = vi.spyOn(persistence, 'importLegacySubmissions');
      const currentDoc = makeDoc(
        {
          T1: makeTile('T1', { points: 4 }),
          T2: makeTile('T2', { points: 6 }),
        },
        { scoreOnVerifiedOnly: true }
      );

      const file1 = JSON.stringify([
        {
          docId: 'sub_1',
          Team: 'Alpha',
          id: 'T1',
          AdminVerified: true,
          PlayerNames: 'Alice',
          Timestamp: 1000,
        },
        {
          docId: 'sub_dup',
          Team: 'Beta',
          id: 'T2',
          IsComplete: true,
          PlayerNames: 'Bob',
          Timestamp: 1500,
        },
      ]);

      const file2 = JSON.stringify([
        {
          docId: 'sub_dup',
          Team: 'Beta',
          id: 'T2',
          AdminVerified: true,
          PlayerNames: 'Bob',
          Timestamp: 2000,
        },
        {
          docId: 'sub_3',
          Team: 'Alpha',
          id: 'T2',
          AdminVerified: true,
          PlayerNames: 'Alice, Carol',
          Timestamp: 2500,
        },
      ]);

      const res = await executeBoardImportBatch({
        eventId: 'merge_test',
        currentDocument: currentDoc,
        items: [
          { name: 'subs_part1.json', rawInput: file1 },
          { name: 'subs_part2.json', rawInput: file2 },
        ],
        isOnline: true,
        persistence,
      });

      expect(res.ok).toBe(true);
      if (!res.ok) return;

      expect(importSubsSpy).toHaveBeenCalledTimes(1);
      expect(persistence.store.importedSubmissions.merge_test).toHaveLength(3);
      expect(res.summary.submissionCount).toBe(3);
      expect(res.summary.teamCount).toBe(2);

      // Team progress combines both files for Alpha (4 + 6 = 10) and honors later file for sub_dup on Beta (6)
      const progress = persistence.store.teamProgress.merge_test;
      expect(progress.Alpha.totalScore).toBe(10);
      expect(progress.Beta.totalScore).toBe(6);

      // Sequential unique Team Colorways assigned across union of teams
      const teams = persistence.store.teams.merge_test;
      expect(
        `${teams.Alpha.primaryColor}:${teams.Alpha.secondaryColor}`
      ).not.toBe(`${teams.Beta.primaryColor}:${teams.Beta.secondaryColor}`);
    });

    it('fails fast with zero writes when a later file in a mixed batch is invalid', async () => {
      const persistence = createInMemoryBoardPersistence();
      const resBad = await executeBoardImportBatch({
        eventId: 'fail_fast_invalid',
        currentDocument: makeDoc(),
        items: [
          {
            name: 'config.json',
            rawInput: JSON.stringify({ config: { pageTitle: 'Should Not Save' } }),
          },
          {
            name: 'tiles.json',
            rawInput: JSON.stringify({ tiles: { T1: makeTile('T1') } }),
          },
          {
            name: 'empty_subs.csv',
            rawInput: 'Team,id,Status\n',
          },
        ],
        isOnline: true,
        persistence,
      });

      expect(resBad.ok).toBe(false);
      if (!resBad.ok) {
        expect(resBad.code).toBe('invalid_item');
      }
      expect(persistence.store.saveCount).toBe(0);
      expect(persistence.store.importedSubmissions.fail_fast_invalid).toBeUndefined();

      // Pre-classified submission item with invalid rawInput fails during upfront batch conversion
      const persistence2 = createInMemoryBoardPersistence();
      const resValidationFail = await executeBoardImportBatch({
        eventId: 'fail_fast_validation',
        currentDocument: makeDoc(),
        items: [
          {
            name: 'config.json',
            rawInput: JSON.stringify({ config: { pageTitle: 'Should Not Save' } }),
          },
          {
            name: 'tiles.json',
            rawInput: JSON.stringify({ tiles: { T1: makeTile('T1') } }),
          },
          {
            name: 'corrupt_subs.json',
            rawInput: '{}',
            kind: 'legacy_1_0_submissions',
            label: 'Legacy 1.0 Submissions JSON',
            detail: '1 rows',
          },
        ],
        isOnline: true,
        persistence: persistence2,
      });

      expect(resValidationFail.ok).toBe(false);
      if (!resValidationFail.ok) {
        expect(resValidationFail.code).toBe('validation');
      }
      expect(persistence2.store.saveCount).toBe(0);
      expect(persistence2.store.importedSubmissions.fail_fast_validation).toBeUndefined();
    });

    it('enforces all-or-nothing offline policy (allows board-only draft, rejects submissions & mixed batches)', async () => {
      const persistence = createInMemoryBoardPersistence();
      const boardOnly = await executeBoardImportBatch({
        eventId: 'offline_ev',
        currentDocument: makeDoc(),
        items: [
          {
            name: 'board.json',
            rawInput: serializeBoardExport(makeDoc({ T1: makeTile('T1') })),
          },
        ],
        isOnline: false,
        persistence,
      });
      expect(boardOnly.ok).toBe(true);
      if (!boardOnly.ok) return;
      expect(boardOnly.boardSaved).toBe(false);
      expect(boardOnly.boardChanged).toBe(true);
      expect(boardOnly.document.tileOrder).toEqual(['T1']);
      expect(persistence.store.saveCount).toBe(0);

      const mixedOffline = await executeBoardImportBatch({
        eventId: 'offline_ev',
        currentDocument: makeDoc(),
        items: [
          {
            name: 'board.json',
            rawInput: serializeBoardExport(makeDoc({ T1: makeTile('T1') })),
          },
          {
            name: 'subs.json',
            rawInput: JSON.stringify([{ Team: 'Alpha', id: 'T1', Status: 'verified' }]),
          },
        ],
        isOnline: false,
        persistence,
      });
      expect(mixedOffline.ok).toBe(false);
      if (!mixedOffline.ok) {
        expect(mixedOffline.code).toBe('offline');
      }
      expect(persistence.store.saveCount).toBe(0);

      const subsOnlyOffline = await executeBoardImportBatch({
        eventId: 'offline_ev',
        currentDocument: makeDoc(),
        items: [
          {
            name: 'subs.json',
            rawInput: JSON.stringify([{ Team: 'Alpha', id: 'T1', Status: 'verified' }]),
          },
        ],
        isOnline: false,
        persistence,
      });
      expect(subsOnlyOffline.ok).toBe(false);
      if (!subsOnlyOffline.ok) {
        expect(subsOnlyOffline.code).toBe('offline');
      }
    });

    it('computes prerequisite warnings against the final merged board without leaking stale warnings', async () => {
      const persistence = createInMemoryBoardPersistence();
      const brokenCurrentDoc = makeDoc({
        OLD_BROKEN: makeTile('OLD_BROKEN', { prerequisites: [['MISSING']] }),
      });

      const res = await executeBoardImportBatch({
        eventId: 'warn_final',
        currentDocument: brokenCurrentDoc,
        items: [
          {
            name: 'config.json',
            rawInput: JSON.stringify({ config: { pageTitle: 'New Title' } }),
          },
          {
            name: 'tiles.json',
            rawInput: JSON.stringify({
              tiles: {
                A: makeTile('A', { prerequisites: [] }),
                B: makeTile('B', { prerequisites: [['A']] }),
              },
            }),
          },
        ],
        isOnline: true,
        persistence,
      });

      expect(res.ok).toBe(true);
      if (!res.ok) return;
      expect(res.warnings).toHaveLength(0);
      expect(res.summary.warningCount).toBe(0);
    });

    it('reports boardSaved: true and returns saved document if a later persistence step fails', async () => {
      const persistence = createInMemoryBoardPersistence();
      vi.spyOn(persistence, 'importLegacySubmissions').mockRejectedValueOnce(
        new Error('Simulated network drop')
      );

      const res = await executeBoardImportBatch({
        eventId: 'partial_fail',
        currentDocument: makeDoc(),
        items: [
          {
            name: 'board.json',
            rawInput: serializeBoardExport(makeDoc({ T1: makeTile('T1') })),
          },
          {
            name: 'subs.json',
            rawInput: JSON.stringify([{ Team: 'Alpha', id: 'T1', Status: 'verified' }]),
          },
        ],
        isOnline: true,
        persistence,
      });

      expect(res.ok).toBe(false);
      if (res.ok) return;
      expect(res.code).toBe('persistence');
      expect(res.boardSaved).toBe(true);
      expect(res.document?.tileOrder).toEqual(['T1']);
      expect(res.hasTiles).toBe(true);
      expect(persistence.store.saveCount).toBe(1);
    });

    it('rejects empty import batches upfront with code empty', async () => {
      const persistence = createInMemoryBoardPersistence();
      const res = await executeBoardImportBatch({
        eventId: 'empty_ev',
        currentDocument: makeDoc(),
        items: [{ name: 'blank.csv', rawInput: '   \n  ' }],
        isOnline: true,
        persistence,
      });

      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.code).toBe('empty');
      }
      expect(persistence.store.saveCount).toBe(0);
    });
  });
});

describe.skipIf(!hasLocalLegacyExports)('Local real legacy exports (dev machine only)', () => {
  it('classifies and imports real AU_25 (74 tiles) and chicken (105 tiles, 53 submissions) exports', async () => {
    const chickenConfig = fs.readFileSync(
      path.join(LEGACY_EXAMPLE_DIR, 'bingo-config-export_chicken.json'),
      'utf8'
    );
    const auTilesCsv = fs.readFileSync(
      path.join(LEGACY_EXAMPLE_DIR, 'bingo-tiles-export_AU_25.csv'),
      'utf8'
    );
    const chickenTilesCsv = fs.readFileSync(
      path.join(LEGACY_EXAMPLE_DIR, 'bingo-tiles-export_chicken.csv'),
      'utf8'
    );
    const chickenSubsCsv = fs.readFileSync(
      path.join(LEGACY_EXAMPLE_DIR, 'bingo-submissions-export_chicken.csv'),
      'utf8'
    );

    const cfgRes = importBoardPayload(chickenConfig, makeDoc(), 'au_2025');
    expect(cfgRes.format).toBe('legacy_1_0_json');
    expect(cfgRes.hasConfig).toBe(true);

    const auRes = importBoardPayload(auTilesCsv, cfgRes.document, 'au_2025');
    expect(auRes.format).toBe('legacy_1_0_csv');
    expect(auRes.tileCount).toBe(74);

    const persistence = createInMemoryBoardPersistence();
    const batchRes = await executeBoardImportBatch({
      eventId: 'chicken_local_check',
      currentDocument: makeDoc(),
      items: [
        { name: 'subs.csv', rawInput: chickenSubsCsv },
        { name: 'tiles.csv', rawInput: chickenTilesCsv },
        { name: 'config.json', rawInput: chickenConfig },
      ],
      isOnline: true,
      persistence,
    });
    expect(batchRes.ok).toBe(true);
    if (!batchRes.ok) return;
    expect(batchRes.summary.tileCount).toBe(105);
    expect(batchRes.summary.submissionCount).toBe(53);
  });
});
