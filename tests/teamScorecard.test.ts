import { describe, it, expect } from 'vitest';
import {
  buildRosterOnlyTeamScorecard,
  buildScoreboard,
} from '../src/domain/scoring';
import { TeamDefinitionSchema } from '../src/types/team';
import type { TeamDefinition, TeamProgress, TileDefinition } from '../src/types';

const makeTile = (id: string, points: number): TileDefinition => ({
  id,
  docId: id,
  name: id,
  description: '',
  points,
  shape: 'rectangle',
  polygonPoints: [],
  bounds: { x: 0, y: 0, width: 100, height: 100 },
  rotation: 0,
  prerequisites: [],
  isCensored: false,
});

const makeTeam = (overrides: Partial<TeamDefinition> = {}): TeamDefinition => ({
  id: 'team_a',
  name: 'Alpha',
  primaryColor: '#e11d48',
  secondaryColor: '#f59e0b',
  color: '#e11d48',
  captainId: 'uid_cap',
  captainName: 'Cap',
  iconUrl: null,
  bannerUrl: null,
  members: ['Cap', 'Bob', 'Alice', 'Zero'],
  roster: [
    { uid: 'uid_cap', discordId: '1', displayName: 'Cap', avatarUrl: null, isCaptain: true, isLegacyAccount: false, hasLoggedIn: true },
    { uid: 'uid_bob', discordId: '2', displayName: 'Bob', avatarUrl: null, isCaptain: false, isLegacyAccount: false, hasLoggedIn: true },
    { uid: 'uid_alice', discordId: '3', displayName: 'Alice', avatarUrl: null, isCaptain: false, isLegacyAccount: false, hasLoggedIn: true },
    { uid: 'uid_zero', discordId: '4', displayName: 'Zero', avatarUrl: null, isCaptain: false, isLegacyAccount: false, hasLoggedIn: true },
  ],
  votedMvpIds: ['uid_bob', 'uid_zero'],
  createdAt: 1,
  updatedAt: 1,
  ...overrides,
});

describe('Team Scorecard & Multi-MVP support', () => {
  it('defaults votedMvpIds to [] for existing live team docs without the field (Rule 6)', () => {
    const parsed = TeamDefinitionSchema.parse({
      id: 'legacy_team',
      name: 'Legacy Team',
    });
    expect(parsed.votedMvpIds).toEqual([]);
  });

  it('pins captains first, includes 0-tile members, awards ties to all leaders, and resolves multiple voted MVPs', () => {
    const team = makeTeam();
    const tiles: Record<string, TileDefinition> = {
      T1: makeTile('T1', 10),
      T2: makeTile('T2', 10),
      T3: makeTile('T3', 2),
    };
    const progress: TeamProgress = {
      teamId: 'team_a',
      tileStates: {
        T1: {
          status: 'verified',
          timestamp: 100,
          completedAt: 100,
          playerIds: ['uid_alice'],
          players: ['Alice'],
          pointsAwarded: 10,
          evidence: [],
        },
        T2: {
          status: 'verified',
          timestamp: 200,
          completedAt: 200,
          playerIds: ['uid_bob'],
          players: ['Bob'],
          pointsAwarded: 10,
          evidence: [],
        },
        T3: {
          status: 'verified',
          timestamp: 300,
          completedAt: 300,
          playerIds: ['uid_former'],
          players: ['Former'],
          pointsAwarded: 2,
          evidence: [],
        },
      },
      totalScore: 22,
      completedTileCount: 3,
      lastSubmissionTime: 300,
      lastVerificationTime: 300,
      lastCompletionTime: 300,
      tieBreakers: { totalCompletionTimeMs: 0, hardTilesCompleted: 0, mvpPlayerId: null, firstToFinalTileTime: null },
      updatedAt: 300,
    };

    const snap = buildScoreboard({
      teams: { team_a: team },
      teamProgress: { team_a: progress },
      tiles,
      rules: { scoreOnVerifiedOnly: true },
    });

    const card = snap.teamScorecards.team_a;
    expect(card).toBeDefined();
    expect(card.captains).toEqual([{ uid: 'uid_cap', displayName: 'Cap' }]);
    expect(card.votedMvps.map((v) => v.uid).sort()).toEqual(['uid_bob', 'uid_zero']);

    // Alice and Bob tie at 10.0 pts and 1 tile; Former also ties at 1 tile!
    expect(card.pointsMvpLeaders.map((l) => l.name)).toEqual(['Alice', 'Bob']);
    expect(card.tilesMvpLeaders.map((l) => l.name)).toEqual(['Alice', 'Bob', 'Former']);

    // Captain pinned first, then 10pt tied pair alphabetically (Alice, Bob), then Former (2pt), then Zero (0pt)
    expect(card.members.map((m) => m.displayName)).toEqual([
      'Cap',
      'Alice',
      'Bob',
      'Former',
      'Zero',
    ]);
    expect(card.members.find((m) => m.uid === 'uid_former')?.isOnRoster).toBe(false);
    expect(card.members.find((m) => m.uid === 'uid_zero')?.tilesCompleted).toBe(0);
    expect(card.members.find((m) => m.uid === 'uid_zero')?.isVotedMvp).toBe(true);
  });

  it('builds spoiler-free roster-only scorecards hiding rival stats', () => {
    const team = makeTeam();
    const ro = buildRosterOnlyTeamScorecard(team);
    expect(ro.captains).toEqual([{ uid: 'uid_cap', displayName: 'Cap' }]);
    expect(ro.votedMvps.map((v) => v.uid)).toEqual(['uid_bob', 'uid_zero']);
    expect(ro.pointsMvpLeaders).toEqual([]);
    expect(ro.tilesMvpLeaders).toEqual([]);
    expect(ro.members[0].uid).toBe('uid_cap');
    expect(ro.members.every((m) => m.tilesCompleted === 0 && m.splitPoints === 0)).toBe(true);
    expect(ro.members.every((m) => !m.isPointsMvp && !m.isTilesMvp)).toBe(true);
  });
});
