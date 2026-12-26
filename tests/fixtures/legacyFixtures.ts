import fs from 'node:fs';
import path from 'node:path';

export const LEGACY_EXAMPLE_DIR = path.resolve(
  __dirname,
  '../../_legacy_archive/Example and test config'
);

const LOCAL_LEGACY_FILES = [
  'bingo-config-export_chicken.json',
  'bingo-tiles-export_AU_25.csv',
  'bingo-tiles-export_chicken.csv',
  'bingo-submissions-export_chicken.csv',
] as const;

export const hasLocalLegacyExports = LOCAL_LEGACY_FILES.every((file) =>
  fs.existsSync(path.join(LEGACY_EXAMPLE_DIR, file))
);

/**
 * Self-contained, anonymized synthetic legacy 1.0 JSON config fixture
 * using generic OSRS names (no real clan data).
 */
export const LEGACY_CONFIG_JSON = JSON.stringify({
  config: {
    pageTitle: 'Synthetic Legacy Bingo',
    boardTitle: 'Gielinor Test Board',
    startTime: '2025-09-24T12:00:00.000Z',
    endTime: '2025-10-01T12:00:00.000Z',
    createdAt: '2025-09-20T00:00:00.000Z',
    aspectRatio: '16:9',
  },
  styles: {
    locked: {
      shape: 'hexagon',
      color: '#1e293b',
      opacity: 0.75,
      borderColor: '#475569',
      borderWidth: 2,
      hoverBorderColor: '#38bdf8',
      hoverBorderWidth: 3,
      stampScale: 1,
      stampRotation: 0,
      stampPosition: 'center',
      useStampByDefault: false,
    },
    unlocked: {
      shape: 'hexagon',
      color: '#0f172a',
      opacity: 0.5,
      borderColor: '#22d3ee',
      borderWidth: 2,
      hoverBorderColor: '#67e8f9',
      hoverBorderWidth: 3,
      stampScale: 1,
      stampRotation: 0,
      stampPosition: 'center',
      useStampByDefault: false,
    },
    verified: {
      shape: 'hexagon',
      color: '#064e3b',
      opacity: 0.65,
      borderColor: '#10b981',
      borderWidth: 3,
      hoverBorderColor: '#34d399',
      hoverBorderWidth: 4,
      stampScale: 1,
      stampRotation: 0,
      stampPosition: 'center',
      useStampByDefault: true,
    },
  },
});

function csvCell(value: string): string {
  return `"${value.replace(/"/g, '""')}"`;
}

/**
 * Self-contained RFC-4180 legacy 1.0 tiles CSV covering apostrophes,
 * escaped JSON prerequisites, multiline quoted Overrides (JSON),
 * unit-suffixed stampRotation ("201deg"), and multi-point tiles.
 */
export const LEGACY_TILES_CSV = [
  'TileID,Name,Description,Points,Left (%),Top (%),Width (%),Height (%),Rotation,Prerequisites,Overrides (JSON)',
  'E1,Defeat Zulrah,Obtain any unique drop from Zulrah,1,10,10,8,8,0,,',
  'E2,Defeat Vorkath,Obtain a Vorkath head or unique,1,20,10,8,8,0,,',
  'E3,Defeat Jad,Earn a Fire Cape,1,30,10,8,8,0,,',
  'E4,Defeat Barrows,Loot any Barrows piece,1,40,10,8,8,0,,',
  'S1,Bandos Chestplate,Loot from General Graardor,2,10,25,8,8,0,,',
  'S2,Armadyl Crossbow,Loot from Commander Zilyana,2,20,25,8,8,0,,',
  'S3,Dragon Warhammer,Loot from Lizardman Shamans,2,30,25,8,8,0,,',
  'PP0,Starter KC,Complete 10 boss kills,1,40,25,8,8,0,,',
  `E5,Raid Key Tile,Requires branch completion,3,50,10,8,8,0,${csvCell('[["E1","E2"],["E3"],["E4"]]')},`,
  `M6,Obtain an Osmumten's fang,Tombs of Amascut purple drop,2,60,10,8,8,0,,`,
  `Test!,Multiline Override Tile,Exercises multiline quoted JSON overrides,3,70,10,8,8,0,,${csvCell('{\n  "unlocked": {\n    "shape": "diamond"\n  },\n  "locked": {\n    "borderColor": "#ff0000",\n    "stampRotation": "201deg"\n  }\n}')}`,
  `Test tile,Opacity Override Tile,Exercises locked opacity override,1,80,10,8,8,0,,${csvCell('{\n  "locked": {\n    "opacity": 0.35\n  }\n}')}`,
  `T1,God Wars Grandmaster,Three-branch prerequisite tile,5,50,25,8,8,0,${csvCell('[["S1","S2","PP0"],["S1","S3","PP0"],["S2","S3","PP0"]]')},`,
].join('\n');

const MULTI_EVIDENCE_JSON = JSON.stringify([
  { label: 'Kill Screenshot', url: 'https://example.com/evidence/kill-1.png' },
  { label: 'Collection Log', url: 'https://example.com/evidence/clog-1.png' },
]);

const HISTORY_JSON = JSON.stringify([
  {
    timestamp: '2025-09-25T14:00:00.000Z',
    action: 'Submitted',
    user: { uid: 'legacy_alice', name: 'Alice' },
    notes: 'Initial drop proof uploaded',
    changes: [],
  },
  {
    timestamp: '2025-09-25T15:30:00.000Z',
    action: 'Verified',
    user: { uid: 'legacy_mod', name: 'Mod Bob' },
    notes: 'Confirmed collection log',
    changes: [{ field: 'status', from: 'submitted', to: 'verified' }],
  },
]);

/**
 * Self-contained RFC-4180 legacy 1.0 submissions CSV covering multiple teams,
 * multi-evidence arrays, history diffs, multiline notes/feedback, and
 * unclaimable legacy_* accounts.
 */
export const LEGACY_SUBMISSIONS_CSV = [
  'docId,Team,id,AdminVerified,IsComplete,RequiresAction,PlayerNames,Evidence,Timestamp,CompletionTimestamp,AdminFeedback,Notes,history',
  `sub_synth_1,team_zamorak,T1,true,true,false,"Alice, Charlie",${csvCell(MULTI_EVIDENCE_JSON)},2025-09-25T14:00:00.000Z,2025-09-25T15:30:00.000Z,${csvCell('Looks great!\nVerified cleanly.')},${csvCell('Line 1 note\nLine 2 note')},${csvCell(HISTORY_JSON)}`,
  `sub_synth_2,team_saradomin,M6,true,true,false,"Bob",https://example.com/evidence/fang.png,2025-09-26T10:00:00.000Z,2025-09-26T10:15:00.000Z,Approved,Solo purple drop,`,
  `sub_synth_3,team_zamorak,E1,false,true,false,"Alice",https://example.com/evidence/zulrah.png,2025-09-26T12:00:00.000Z,,Pending review,Waiting for mod check,`,
].join('\n');

export const LEGACY_TILE_COUNT = 13;
export const LEGACY_SUBMISSION_COUNT = 3;
