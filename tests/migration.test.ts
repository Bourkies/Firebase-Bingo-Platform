import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect } from 'vitest';
import {
  convertLegacyBoardToModern2,
  convertLegacySubmissionsToModern2,
  parseCSV,
} from '../src/utils/legacyMigration';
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

describe('Legacy Migration Utilities & Real Export Datasets', () => {
  it('parses RFC-4180 CSV with OSRS apostrophes and doubled quotes cleanly', () => {
    const csv = `TileID,Name,Description,Prerequisites\nM6,Obtain an Osmumten's fang,"Farmer's Outfit & ""E5""",[[""E1"",""E2""]]\n`;
    const rows = parseCSV(csv);
    expect(rows).toHaveLength(1);
    expect(rows[0].TileID).toBe('M6');
    expect(rows[0].Name).toBe("Obtain an Osmumten's fang");
    expect(rows[0].Description).toBe('Farmer\'s Outfit & "E5"');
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

    const configResult = convertLegacyBoardToModern2(configJson, { eventId: 'au_2025' });
    expect(configResult.hasConfig).toBe(true);
    expect(configResult.config.pageTitle).toBe('AU Bingo');
    expect(configResult.config.statusStyles?.locked?.shape).toBe('hexagon');

    const tilesResult = convertLegacyBoardToModern2(auTilesCsv, {
      existingConfig: configResult.config,
      eventId: 'au_2025',
    });

    expect(tilesResult.hasTiles).toBe(true);
    expect(tilesResult.packedTiles.tileOrder.length).toBe(74);

    // Check E5 with escaped JSON prerequisites: [[""E1"",""E2""],[""E3""],[""E4""]]
    const tileE5 = tilesResult.packedTiles.tiles['E5'];
    expect(tileE5).toBeDefined();
    expect(tileE5.shape).toBe('hexagon');
    expect(tileE5.rotation).toBe(0);
    expect(tileE5.prerequisites).toEqual([['E1', 'E2'], ['E3'], ['E4']]);

    // Check M6 with apostrophe: "Obtain an Osmumten's fang"
    const tileM6 = tilesResult.packedTiles.tiles['M6'];
    expect(tileM6).toBeDefined();
    expect(tileM6.name).toBe("Obtain an Osmumten's fang");
    expect(tileM6.points).toBe(2);
  });

  it('converts real legacy chicken tiles CSV & submissions CSV with multi-evidence arrays, history diffs, and unclaimable legacy_* accounts', () => {
    const chickenTilesCsv = fs.readFileSync(
      path.join(legacyExampleDir, 'bingo-tiles-export_chicken.csv'),
      'utf8'
    );
    const chickenSubsCsv = fs.readFileSync(
      path.join(legacyExampleDir, 'bingo-submissions-export_chicken.csv'),
      'utf8'
    );

    const { packedTiles } = convertLegacyBoardToModern2(chickenTilesCsv, {
      eventId: 'chicken_legacy',
    });
    // 118 file lines collapse to 105 real tiles due to multiline quoted Overrides (JSON)
    expect(packedTiles.tileOrder.length).toBe(105);
    expect(packedTiles.tiles['Test!']?.overrides?.unlocked?.shape).toBe('diamond');
    expect(packedTiles.tiles['Test!']?.overrides?.locked?.borderColor).toBe('#ff0000');
    expect(packedTiles.tiles['Test!']?.overrides?.locked?.stampRotation).toBe(201);
    expect(packedTiles.tiles['Test tile']?.overrides?.locked?.opacity).toBe(0.35);
    expect(packedTiles.tiles['T1']?.prerequisites).toEqual([
      ['S1', 'S2', 'PP0'],
      ['S1', 'S3', 'PP0'],
      ['S2', 'S3', 'PP0'],
    ]);

    const subsResult = convertLegacySubmissionsToModern2(
      chickenSubsCsv,
      'chicken_legacy',
      packedTiles.tiles,
      true
    );

    // 56 file lines collapse to 53 real submission records due to multiline notes/feedback
    expect(subsResult.submissions.length).toBe(53);
    const multiEvidenceSub = subsResult.submissions.find((s) => s.id === '54SEDBo9h8EH1wRttDHH');
    expect(multiEvidenceSub?.evidence.length).toBe(2);
    expect(multiEvidenceSub?.history.length).toBeGreaterThan(0);
    expect(Object.keys(subsResult.teams).length).toBeGreaterThanOrEqual(2);
    expect(Object.keys(subsResult.legacyUsers).length).toBeGreaterThan(0);

    // Ensure all generated legacy user accounts have unclaimable legacy_* UIDs
    Object.values(subsResult.legacyUsers).forEach((u) => {
      expect(u.uid.startsWith('legacy_')).toBe(true);
      expect(u.isLegacyAccount).toBe(true);
    });

    // Ensure verified submissions contribute real totalScore and completedTileCount
    const verifiedTeams = Object.values(subsResult.teamProgress).filter(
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
    });
    const res = convertLegacyBoardToModern2(legacyWithIsoDates, { eventId: 'iso_test' });
    expect(res.config.startTime).toBe(Date.parse('2025-09-24T12:00:00.000Z'));
    expect(res.config.endTime).toBe(Date.parse('2025-10-01T12:00:00.000Z'));
    expect(res.config.createdAt).toBe(Date.parse('2025-09-20T00:00:00.000Z'));
    expect(Number.isNaN(res.config.startTime)).toBe(false);
    expect(Number.isNaN(res.config.endTime)).toBe(false);
    expect(Number.isNaN(res.config.createdAt)).toBe(false);
  });

  it('rejects board config JSON and tiles CSV pasted into submissions import, and vice versa', () => {
    const configJson = fs.readFileSync(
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

    expect(() => convertLegacySubmissionsToModern2(configJson, 'ev_1')).toThrow(
      /Board\/Config JSON/i
    );
    expect(() => convertLegacySubmissionsToModern2(auTilesCsv, 'ev_1')).toThrow(
      /Legacy Tiles CSV\/JSON/i
    );
    expect(() => convertLegacyBoardToModern2(chickenSubsCsv, { eventId: 'ev_1' })).toThrow(
      /Legacy Submissions file/i
    );
  });

  it('produces outputs that pass strict Zod schemas and packedTilesDocConverter validation', () => {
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

    const configResult = convertLegacyBoardToModern2(configJson, { eventId: 'chicken_strict' });
    expect(() => EventConfigSchema.parse(configResult.config)).not.toThrow();

    const tilesResult = convertLegacyBoardToModern2(chickenTilesCsv, {
      existingConfig: configResult.config,
      eventId: 'chicken_strict',
    });
    expect(() => EventConfigSchema.parse(tilesResult.config)).not.toThrow();
    expect(() => packedTilesDocConverter.toFirestore(tilesResult.packedTiles)).not.toThrow();

    const subsResult = convertLegacySubmissionsToModern2(
      chickenSubsCsv,
      'chicken_strict',
      tilesResult.packedTiles.tiles,
      tilesResult.config.scoreOnVerifiedOnly
    );

    for (const user of Object.values(subsResult.legacyUsers)) {
      expect(() => UserProfileSchema.parse(user)).not.toThrow();
    }
    for (const team of Object.values(subsResult.teams)) {
      expect(() => TeamDefinitionSchema.parse(team)).not.toThrow();
    }
    for (const member of Object.values(subsResult.eventMembers)) {
      expect(() => EventMemberSchema.parse(member)).not.toThrow();
    }
    for (const sub of subsResult.submissions) {
      expect(() => SubmissionSchema.parse(sub)).not.toThrow();
    }
    for (const progress of Object.values(subsResult.teamProgress)) {
      expect(() => TeamProgressSchema.parse(progress)).not.toThrow();
    }
  });
});
