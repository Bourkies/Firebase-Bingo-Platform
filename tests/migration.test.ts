import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect } from 'vitest';
import {
  executeBoardImportBatch,
  importBoardPayload,
} from '../src/domain/boardImport';
import {
  createInMemoryBoardPersistence,
  type BoardDocument,
} from '../src/domain/boardEditor';
import { buildDefaultEventConfig } from '../src/domain/eventLifecycle';
import { packedTilesDocConverter } from '../src/services/converters';
import {
  EventConfigSchema,
  EventMemberSchema,
  SubmissionSchema,
  TeamDefinitionSchema,
  TeamProgressSchema,
  UserProfileSchema,
} from '../src/types';

const legacyExampleDir = path.resolve(
  __dirname,
  '../_legacy_archive/Example and test config'
);

function emptyDoc(eventId: string): BoardDocument {
  return {
    config: buildDefaultEventConfig({ id: eventId }),
    tiles: {},
    tileOrder: [],
  };
}

describe('Legacy Migration Utilities & Real Export Datasets', () => {
  it('parses RFC-4180 CSV with OSRS apostrophes and doubled quotes cleanly', () => {
    const csv = `TileID,Name,Description,Prerequisites\nM6,Obtain an Osmumten's fang,"Farmer's Outfit & ""E5""","[[""E1"",""E2""]]"\n`;
    const res = importBoardPayload(csv, emptyDoc('rfc_test'), 'rfc_test');
    expect(res.format).toBe('legacy_1_0_csv');
    expect(res.tileCount).toBe(1);
    const tile = res.document.tiles['M6'];
    expect(tile.id).toBe('M6');
    expect(tile.name).toBe("Obtain an Osmumten's fang");
    expect(tile.description).toBe('Farmer\'s Outfit & "E5"');
    expect(tile.prerequisites).toEqual([['E1', 'E2']]);
  });

  it('converts real legacy config JSON + AU_25 CSV tiles preserving apostrophes, TileID, escaped JSON prereqs, and Hexagon shape', () => {
    const configJson = fs.readFileSync(
      path.join(legacyExampleDir, 'bingo-config-export_chicken.json'),
      'utf8'
    );
    const auTilesCsv = fs.readFileSync(
      path.join(legacyExampleDir, 'bingo-tiles-export_AU_25.csv'),
      'utf8'
    );

    const configResult = importBoardPayload(configJson, emptyDoc('au_2025'), 'au_2025');
    expect(configResult.hasConfig).toBe(true);
    expect(configResult.document.config.pageTitle).toBe('AU Bingo');
    expect(configResult.document.config.statusStyles?.locked?.shape).toBe('hexagon');

    const tilesResult = importBoardPayload(auTilesCsv, configResult.document, 'au_2025');
    expect(tilesResult.hasTiles).toBe(true);
    expect(tilesResult.tileCount).toBe(74);

    // Check E5 with escaped JSON prerequisites: [[""E1"",""E2""],[""E3""],[""E4""]]
    const tileE5 = tilesResult.document.tiles['E5'];
    expect(tileE5).toBeDefined();
    expect(tileE5.shape).toBe('hexagon');
    expect(tileE5.rotation).toBe(0);
    expect(tileE5.prerequisites).toEqual([['E1', 'E2'], ['E3'], ['E4']]);

    // Check M6 with apostrophe: "Obtain an Osmumten's fang"
    const tileM6 = tilesResult.document.tiles['M6'];
    expect(tileM6).toBeDefined();
    expect(tileM6.name).toBe("Obtain an Osmumten's fang");
    expect(tileM6.points).toBe(2);
  });

  it('converts real legacy chicken tiles CSV & submissions CSV with multi-evidence arrays, history diffs, and unclaimable legacy_* accounts', async () => {
    const chickenTilesCsv = fs.readFileSync(
      path.join(legacyExampleDir, 'bingo-tiles-export_chicken.csv'),
      'utf8'
    );
    const chickenSubsCsv = fs.readFileSync(
      path.join(legacyExampleDir, 'bingo-submissions-export_chicken.csv'),
      'utf8'
    );

    const persistence = createInMemoryBoardPersistence();
    const res = await executeBoardImportBatch({
      eventId: 'chicken_legacy',
      currentDocument: emptyDoc('chicken_legacy'),
      items: [
        { name: 'bingo-submissions-export_chicken.csv', rawInput: chickenSubsCsv },
        { name: 'bingo-tiles-export_chicken.csv', rawInput: chickenTilesCsv },
      ],
      isOnline: true,
      persistence,
    });

    expect(res.ok).toBe(true);
    if (!res.ok) return;

    // 118 file lines collapse to 105 real tiles due to multiline quoted Overrides (JSON)
    expect(res.document.tileOrder.length).toBe(105);
    expect(res.document.tiles['Test!']?.overrides?.unlocked?.shape).toBe('diamond');
    expect(res.document.tiles['Test!']?.overrides?.locked?.borderColor).toBe('#ff0000');
    expect(res.document.tiles['Test!']?.overrides?.locked?.stampRotation).toBe(201);
    expect(res.document.tiles['Test tile']?.overrides?.locked?.opacity).toBe(0.35);
    expect(res.document.tiles['T1']?.prerequisites).toEqual([
      ['S1', 'S2', 'PP0'],
      ['S1', 'S3', 'PP0'],
      ['S2', 'S3', 'PP0'],
    ]);

    // 56 file lines collapse to 53 real submission records due to multiline notes/feedback
    const subs = persistence.store.importedSubmissions['chicken_legacy'];
    expect(subs.length).toBe(53);
    const multiEvidenceSub = subs.find((s) => s.id === '54SEDBo9h8EH1wRttDHH');
    expect(multiEvidenceSub?.evidence.length).toBe(2);
    expect(multiEvidenceSub?.history.length).toBeGreaterThan(0);

    const teams = persistence.store.teams['chicken_legacy'];
    expect(Object.keys(teams).length).toBeGreaterThanOrEqual(2);
    expect(Object.keys(persistence.store.legacyUsers).length).toBeGreaterThan(0);

    Object.values(persistence.store.legacyUsers).forEach((u) => {
      expect(u.uid.startsWith('legacy_')).toBe(true);
      expect(u.isLegacyAccount).toBe(true);
    });

    const verifiedTeams = Object.values(persistence.store.teamProgress['chicken_legacy']).filter(
      (p) => p.completedTileCount > 0
    );
    expect(verifiedTeams.length).toBeGreaterThan(0);
    verifiedTeams.forEach((p) => {
      expect(p.totalScore).toBeGreaterThan(0);
    });
  });

  it('parses ISO string dates in legacy config without producing NaN timestamps', () => {
    const legacyWithIsoDates = JSON.stringify({
      config: {
        pageTitle: 'ISO Date Event',
        startTime: '2025-09-24T12:00:00.000Z',
        endTime: '2025-10-01T12:00:00.000Z',
        createdAt: '2025-09-20T00:00:00.000Z',
      },
      styles: {},
    });
    const res = importBoardPayload(legacyWithIsoDates, emptyDoc('iso_test'), 'iso_test');
    expect(res.document.config.startTime).toBe(Date.parse('2025-09-24T12:00:00.000Z'));
    expect(res.document.config.endTime).toBe(Date.parse('2025-10-01T12:00:00.000Z'));
    expect(res.document.config.createdAt).toBe(Date.parse('2025-09-20T00:00:00.000Z'));
    expect(Number.isNaN(res.document.config.startTime)).toBe(false);
    expect(Number.isNaN(res.document.config.endTime)).toBe(false);
    expect(Number.isNaN(res.document.config.createdAt)).toBe(false);
  });

  it('rejects submissions CSV passed directly into board import and mismatched JSON/CSV payloads', async () => {
    const chickenSubsCsv = fs.readFileSync(
      path.join(legacyExampleDir, 'bingo-submissions-export_chicken.csv'),
      'utf8'
    );

    expect(() =>
      importBoardPayload(chickenSubsCsv, emptyDoc('ev_1'), 'ev_1')
    ).toThrow(/Legacy Submissions file/i);

    const persistence = createInMemoryBoardPersistence();
    const badBatch = await executeBoardImportBatch({
      eventId: 'ev_1',
      currentDocument: emptyDoc('ev_1'),
      items: [
        {
          name: 'subs.json',
          rawInput: JSON.stringify([{ Team: 'Alpha', id: 'T1', Status: 'verified' }]),
        },
        {
          name: 'bad.json',
          rawInput: JSON.stringify({ randomKey: 123 }),
        },
      ],
      isOnline: true,
      persistence,
    });
    expect(badBatch.ok).toBe(false);
    if (!badBatch.ok) {
      expect(badBatch.code).toBe('invalid_item');
    }
    expect(persistence.store.saveCount).toBe(0);
  });

  it('produces outputs that pass strict Zod schemas and packedTilesDocConverter validation', async () => {
    const configJson = fs.readFileSync(
      path.join(legacyExampleDir, 'bingo-config-export_chicken.json'),
      'utf8'
    );
    const chickenTilesCsv = fs.readFileSync(
      path.join(legacyExampleDir, 'bingo-tiles-export_chicken.csv'),
      'utf8'
    );
    const chickenSubsCsv = fs.readFileSync(
      path.join(legacyExampleDir, 'bingo-submissions-export_chicken.csv'),
      'utf8'
    );

    const persistence = createInMemoryBoardPersistence();
    const res = await executeBoardImportBatch({
      eventId: 'chicken_strict',
      currentDocument: emptyDoc('chicken_strict'),
      items: [
        { name: 'config.json', rawInput: configJson },
        { name: 'tiles.csv', rawInput: chickenTilesCsv },
        { name: 'subs.csv', rawInput: chickenSubsCsv },
      ],
      isOnline: true,
      persistence,
    });

    expect(res.ok).toBe(true);
    if (!res.ok) return;

    expect(() => EventConfigSchema.parse(res.document.config)).not.toThrow();
    expect(() =>
      packedTilesDocConverter.toFirestore({
        eventId: 'chicken_strict',
        tiles: res.document.tiles,
        tileOrder: res.document.tileOrder,
        version: 2,
        updatedAt: Date.now(),
      })
    ).not.toThrow();

    for (const user of Object.values(persistence.store.legacyUsers)) {
      expect(() => UserProfileSchema.parse(user)).not.toThrow();
    }
    for (const team of Object.values(persistence.store.teams['chicken_strict'])) {
      expect(() => TeamDefinitionSchema.parse(team)).not.toThrow();
    }
    for (const member of Object.values(persistence.store.eventMembers['chicken_strict'])) {
      expect(() => EventMemberSchema.parse(member)).not.toThrow();
    }
    for (const sub of persistence.store.importedSubmissions['chicken_strict']) {
      expect(() => SubmissionSchema.parse(sub)).not.toThrow();
    }
    for (const progress of Object.values(persistence.store.teamProgress['chicken_strict'])) {
      expect(() => TeamProgressSchema.parse(progress)).not.toThrow();
    }
  });
});
