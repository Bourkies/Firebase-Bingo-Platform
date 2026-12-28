import type {
  BoardIndexEntry,
  TeamDefinition,
  TeamIconExpression,
  TeamProgress,
  TileDefinition,
} from '../../types';

/**
 * 100% generic OSRS-themed 15-team dataset for the Designer's live Scoreboard preview.
 * Uses unique ordered pairs from the official 10-color TEAM_COLOR_PALETTE.
 */

export interface SampleDataset {
  boards: BoardIndexEntry[];
  tiles: Record<string, TileDefinition>;
  teams: Record<string, TeamDefinition>;
  teamProgress: Record<string, TeamProgress>;
  defaultViewerTeamId: string;
}

const T0 = Date.UTC(2026, 11, 20, 12, 0, 0);
const H = 3600 * 1000;

interface SampleTeamSpec {
  id: string;
  name: string;
  primary: string;
  secondary: string;
  expression: TeamIconExpression;
  players: string[];
  unlockedBoardCount: number;
}

const SAMPLE_TEAM_SPECS: readonly SampleTeamSpec[] = [
  { id: 'sample_1', name: 'Dragonfire Wardens of Mount Karuulm', primary: '#ef4444', secondary: '#f97316', expression: 'crown', players: ['Olm', 'ScytheSplit', 'TorvaDreamer'], unlockedBoardCount: 3 },
  { id: 'sample_2', name: 'KBD Club', primary: '#eab308', secondary: '#ef4444', expression: 'shield', players: ['KBD', 'PrinceBlack'], unlockedBoardCount: 2 },
  { id: 'sample_3', name: "Order of the Wise Old Man's Partyhat", primary: '#3b82f6', secondary: '#eab308', expression: 'star', players: ['WiseOldManAlt', 'Dionysius', 'SoteMazeRunner'], unlockedBoardCount: 2 },
  { id: 'sample_4', name: 'Barrows', primary: '#8b5cf6', secondary: '#8b5cf6', expression: 'determined', players: ['Crypt', 'Verac'], unlockedBoardCount: 1 },
  { id: 'sample_5', name: 'Tempoross Stormchasers United', primary: '#06b6d4', secondary: '#3b82f6', expression: 'bolt', players: ['Storm', 'Harpoonist'], unlockedBoardCount: 1 },
  { id: 'sample_6', name: 'Moss Giants', primary: '#10b981', secondary: '#eab308', expression: 'diamond', players: ['BobsAxe', 'Ivy', 'BryophytaFan'], unlockedBoardCount: 1 },
  { id: 'sample_7', name: 'Alchemical Hydra Enjoyers Guild', primary: '#84cc16', secondary: '#06b6d4', expression: 'wink', players: ['KonarTaskPlz'], unlockedBoardCount: 1 },
  { id: 'sample_8', name: 'Zulrah', primary: '#10b981', secondary: '#ec4899', expression: 'hexagon', players: ['Snk', 'Blowpipe'], unlockedBoardCount: 1 },
  { id: 'sample_9', name: 'The Knights Who Say Nice', primary: '#ec4899', secondary: '#ec4899', expression: 'heart', players: ['Nice', 'Graceful'], unlockedBoardCount: 1 },
  { id: 'sample_10', name: 'Pest Control Boat Three Veterans', primary: '#f97316', secondary: '#06b6d4', expression: 'cool', players: ['PestControlPro'], unlockedBoardCount: 1 },
  { id: 'sample_11', name: 'Varrock West', primary: '#b45309', secondary: '#eab308', expression: 'triangle', players: ['Flip', 'GEClerk'], unlockedBoardCount: 1 },
  { id: 'sample_12', name: 'Chambers of Xeric Deathless Attempts', primary: '#8b5cf6', secondary: '#06b6d4', expression: 'surprised', players: ['OlmHead'], unlockedBoardCount: 1 },
  { id: 'sample_13', name: 'Skillers', primary: '#84cc16', secondary: '#84cc16', expression: 'sleepy', players: ['WCLvl99'], unlockedBoardCount: 1 },
  { id: 'sample_14', name: 'Sins of the Father Speedrunners', primary: '#ef4444', secondary: '#8b5cf6', expression: 'grin', players: ['Vanstrom'], unlockedBoardCount: 1 },
  { id: 'sample_15', name: 'Goblin Diplomacy', primary: '#3b82f6', secondary: '#f97316', expression: 'classic', players: ['Loo'], unlockedBoardCount: 1 },
];

interface SampleCompletionSpec {
  offsetH: number;
  teamId: string;
  boardIdx: number;
  tileId: string;
  tileName: string;
  pts: number;
  status: 'verified' | 'submitted';
  playerIdxs: number[];
}

const SAMPLE_COMPLETIONS: readonly SampleCompletionSpec[] = [
  { offsetH: 0.4, teamId: 'sample_1', boardIdx: 0, tileId: 'L1-01', tileName: 'Ham Joint Drop', pts: 6, status: 'verified', playerIdxs: [0] },
  { offsetH: 0.8, teamId: 'sample_2', boardIdx: 0, tileId: 'L1-02', tileName: 'Draconic Visage', pts: 7, status: 'verified', playerIdxs: [0] },
  { offsetH: 1.1, teamId: 'sample_6', boardIdx: 0, tileId: 'L1-03', tileName: 'Bryophyta Essence', pts: 5, status: 'verified', playerIdxs: [0, 1] },
  { offsetH: 1.5, teamId: 'sample_3', boardIdx: 0, tileId: 'L1-04', tileName: 'Blue Partyhat Clue', pts: 6, status: 'verified', playerIdxs: [0] },
  { offsetH: 1.9, teamId: 'sample_4', boardIdx: 0, tileId: 'L1-05', tileName: 'Dharok Greataxe', pts: 6, status: 'verified', playerIdxs: [0] },
  { offsetH: 2.3, teamId: 'sample_7', boardIdx: 0, tileId: 'L1-06', tileName: 'Hydra Claw', pts: 5, status: 'verified', playerIdxs: [0] },
  { offsetH: 2.7, teamId: 'sample_1', boardIdx: 0, tileId: 'L1-07', tileName: 'Sarachnis Cudgel', pts: 7, status: 'verified', playerIdxs: [1, 0] },
  { offsetH: 3.1, teamId: 'sample_5', boardIdx: 0, tileId: 'L1-08', tileName: 'Tome of Water', pts: 6, status: 'verified', playerIdxs: [0] },
  { offsetH: 3.4, teamId: 'sample_8', boardIdx: 0, tileId: 'L1-09', tileName: 'Tanzanite Fang', pts: 6, status: 'verified', playerIdxs: [0] },
  { offsetH: 3.8, teamId: 'sample_9', boardIdx: 0, tileId: 'L1-10', tileName: 'Nice', pts: 5, status: 'verified', playerIdxs: [0] },
  { offsetH: 4.1, teamId: 'sample_10', boardIdx: 0, tileId: 'L1-11', tileName: 'Full Void Set', pts: 5, status: 'verified', playerIdxs: [0] },
  { offsetH: 4.5, teamId: 'sample_2', boardIdx: 0, tileId: 'L1-12', tileName: 'KBD Heads', pts: 8, status: 'verified', playerIdxs: [1] },
  { offsetH: 4.9, teamId: 'sample_11', boardIdx: 0, tileId: 'L1-01', tileName: 'Bronze Med Helm', pts: 4, status: 'verified', playerIdxs: [0] },
  { offsetH: 5.3, teamId: 'sample_1', boardIdx: 1, tileId: 'M2-01', tileName: 'Scythe of Vitur', pts: 10, status: 'verified', playerIdxs: [0, 1] },
  { offsetH: 5.7, teamId: 'sample_12', boardIdx: 0, tileId: 'L1-04', tileName: 'Twisted Buckler', pts: 7, status: 'verified', playerIdxs: [0] },
  { offsetH: 6.0, teamId: 'sample_6', boardIdx: 0, tileId: 'L1-05', tileName: 'Granite Hammer', pts: 6, status: 'verified', playerIdxs: [0] },
  { offsetH: 6.3, teamId: 'sample_3', boardIdx: 0, tileId: 'L1-06', tileName: 'Sanguinesti Staff', pts: 8, status: 'verified', playerIdxs: [1] },
  { offsetH: 6.7, teamId: 'sample_13', boardIdx: 0, tileId: 'L1-07', tileName: 'Heron Pet', pts: 6, status: 'verified', playerIdxs: [0] },
  { offsetH: 7.0, teamId: 'sample_4', boardIdx: 0, tileId: 'L1-08', tileName: 'Ahrim Robetop', pts: 8, status: 'verified', playerIdxs: [0, 1] },
  { offsetH: 7.3, teamId: 'sample_14', boardIdx: 0, tileId: 'L1-09', tileName: 'Darkmeyer Outfit', pts: 4, status: 'verified', playerIdxs: [0] },
  { offsetH: 7.6, teamId: 'sample_2', boardIdx: 1, tileId: 'M2-04', tileName: 'Justiciar Faceguard', pts: 9, status: 'verified', playerIdxs: [0] },
  { offsetH: 7.9, teamId: 'sample_5', boardIdx: 0, tileId: 'L1-10', tileName: 'Dragon Harpoon', pts: 7, status: 'verified', playerIdxs: [0] },
  { offsetH: 8.2, teamId: 'sample_7', boardIdx: 0, tileId: 'L1-11', tileName: 'Hydra Leather', pts: 6, status: 'verified', playerIdxs: [0] },
  { offsetH: 8.5, teamId: 'sample_15', boardIdx: 0, tileId: 'L1-02', tileName: 'Orange Dye', pts: 2, status: 'verified', playerIdxs: [0] },
  { offsetH: 8.9, teamId: 'sample_1', boardIdx: 2, tileId: 'K3-02', tileName: 'Twisted Bow', pts: 11, status: 'verified', playerIdxs: [0, 2] },
  { offsetH: 9.2, teamId: 'sample_3', boardIdx: 1, tileId: 'M2-05', tileName: 'Avernic Defender', pts: 12, status: 'verified', playerIdxs: [2] },
  { offsetH: 9.6, teamId: 'sample_8', boardIdx: 0, tileId: 'L1-12', tileName: 'Magic Fang', pts: 7, status: 'submitted', playerIdxs: [0] },
  { offsetH: 10.0, teamId: 'sample_9', boardIdx: 0, tileId: 'L1-03', tileName: 'Zenyte Shard', pts: 6, status: 'verified', playerIdxs: [1] },
  { offsetH: 10.4, teamId: 'sample_10', boardIdx: 0, tileId: 'L1-04', tileName: 'Elite Void Top', pts: 5, status: 'verified', playerIdxs: [0] },
  { offsetH: 10.8, teamId: 'sample_6', boardIdx: 0, tileId: 'L1-06', tileName: 'Mossy Key Drop', pts: 6, status: 'submitted', playerIdxs: [1, 0] },
  { offsetH: 11.2, teamId: 'sample_1', boardIdx: 2, tileId: 'K3-07', tileName: 'Torva Platebody', pts: 8, status: 'verified', playerIdxs: [2] },
  { offsetH: 11.6, teamId: 'sample_4', boardIdx: 0, tileId: 'L1-11', tileName: 'Torag Hammers', pts: 8, status: 'verified', playerIdxs: [1] },
];

export function buildSamplePreviewDataset(isMultiBoard: boolean): SampleDataset {
  const boards: BoardIndexEntry[] = isMultiBoard
    ? [
        {
          id: 'board_1',
          order: 0,
          title: 'Lumbridge',
          hideTitleUntilUnlocked: false,
          coverImageUrl: null,
          censoredBoardImageUrl: null,
          unlockConditions: [],
        },
        {
          id: 'board_2',
          order: 1,
          title: 'Morytania',
          hideTitleUntilUnlocked: false,
          coverImageUrl: null,
          censoredBoardImageUrl: null,
          unlockConditions: [{ allOf: [{ type: 'board_points', boardIds: ['board_1'], minPoints: 12 }] }],
        },
        {
          id: 'board_3',
          order: 2,
          title: 'Kourend',
          hideTitleUntilUnlocked: true,
          coverImageUrl: null,
          censoredBoardImageUrl: null,
          unlockConditions: [{ allOf: [{ type: 'board_points', boardIds: ['board_2'], minPoints: 15 }] }],
        },
      ]
    : [
        {
          id: 'board_1',
          order: 0,
          title: 'Main Board',
          hideTitleUntilUnlocked: false,
          coverImageUrl: null,
          censoredBoardImageUrl: null,
          unlockConditions: [],
        },
      ];

  const tiles: Record<string, TileDefinition> = {};
  const teams: Record<string, TeamDefinition> = {};
  const teamProgress: Record<string, TeamProgress> = {};

  for (const spec of SAMPLE_TEAM_SPECS) {
    const roster = spec.players.map((displayName, idx) => ({
      uid: `sample_uid_${spec.id}_${idx}`,
      discordId: `${spec.id}_${idx}`,
      displayName,
      avatarUrl: null,
      isCaptain: idx === 0,
      isLegacyAccount: false,
      hasLoggedIn: true,
    }));
    teams[spec.id] = {
      id: spec.id,
      name: spec.name,
      primaryColor: spec.primary,
      secondaryColor: spec.secondary,
      color: spec.primary,
      captainId: roster[0].uid,
      captainName: roster[0].displayName,
      iconUrl: null,
      iconExpression: spec.expression,
      bannerUrl: null,
      members: spec.players,
      roster,
      votedMvpIds: [],
      createdAt: T0,
      updatedAt: T0,
    };
    const unlockedBoardIds = isMultiBoard
      ? boards.slice(0, spec.unlockedBoardCount).map((b) => b.id)
      : ['board_1'];
    teamProgress[spec.id] = {
      teamId: spec.id,
      tileStates: {},
      totalScore: 0,
      completedTileCount: 0,
      lastSubmissionTime: null,
      lastVerificationTime: null,
      lastCompletionTime: null,
      tieBreakers: {
        totalCompletionTimeMs: 0,
        hardTilesCompleted: 0,
        mvpPlayerId: null,
        firstToFinalTileTime: null,
      },
      updatedAt: T0,
      unlockedBoardIds,
      furthestBoardId: unlockedBoardIds[unlockedBoardIds.length - 1] ?? 'board_1',
      furthestBoardOrder: unlockedBoardIds.length - 1,
    };
  }

  for (const comp of SAMPLE_COMPLETIONS) {
    const boardId = isMultiBoard ? boards[comp.boardIdx]?.id ?? 'board_1' : 'board_1';
    if (!tiles[comp.tileId]) {
      tiles[comp.tileId] = {
        id: comp.tileId,
        docId: comp.tileId,
        boardId,
        name: comp.tileName,
        description: '',
        points: comp.pts,
        shape: 'rectangle',
        polygonPoints: [],
        bounds: { x: 0, y: 0, width: 100, height: 100 },
        rotation: 0,
        prerequisites: [],
        isCensored: false,
      };
    }

    const team = teams[comp.teamId];
    const prog = teamProgress[comp.teamId];
    if (!team || !prog) continue;
    const ts = T0 + comp.offsetH * H;
    const playerIds = comp.playerIdxs.map((idx) => team.roster[idx]?.uid ?? team.roster[0].uid);
    const players = comp.playerIdxs.map(
      (idx) => team.roster[idx]?.displayName ?? team.roster[0].displayName
    );
    prog.tileStates[comp.tileId] = {
      status: comp.status,
      timestamp: ts,
      completedAt: ts,
      verifiedAt: comp.status === 'verified' ? ts : null,
      verifiedBy: null,
      playerIds,
      players,
      pointsAwarded: comp.pts,
      evidence: [],
      evidenceUrl: null,
      submissionId: null,
      adminFeedback: null,
    };
    prog.totalScore += comp.pts;
    prog.completedTileCount += 1;
    prog.lastCompletionTime = Math.max(prog.lastCompletionTime ?? 0, ts);
    prog.lastSubmissionTime = Math.max(prog.lastSubmissionTime ?? 0, ts);
    if (comp.status === 'verified') {
      prog.lastVerificationTime = Math.max(prog.lastVerificationTime ?? 0, ts);
    }
    prog.updatedAt = ts;
  }

  return {
    boards,
    tiles,
    teams,
    teamProgress,
    defaultViewerTeamId: 'sample_6', // Moss Giants (#6) so Top 3 + Own gap divider is immediately visible!
  };
}
