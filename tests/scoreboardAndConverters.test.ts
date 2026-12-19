import { describe, it, expect } from 'vitest';
import { packedTilesDocConverter } from '../src/services/converters';
import { computeSubmissionDiffs } from '../src/services/firestore';
import {
  calculateScoreboardData,
  calculateTeamMvps,
  buildScoreChartSeries,
} from '../src/utils/scoreboard';
import type { TeamDefinition, TeamProgress, TileDefinition } from '../src/types';

describe('Converters, Diffs & Scoreboard Calculations', () => {
  it('serializes and deserializes PackedTilesDoc polygonPoints & prerequisites cleanly', () => {
    const docData = {
      eventId: 'ev_1',
      tileOrder: ['T1'],
      version: 2,
      updatedAt: 1700000000000,
      tiles: {
        T1: {
          id: 'T1',
          docId: 'T1',
          name: 'Test Poly',
          description: '',
          points: 3,
          shape: 'polygon' as const,
          polygonPoints: [
            { x: 0, y: 0 },
            { x: 100, y: 50 },
            { x: 0, y: 100 },
          ],
          bounds: { x: 10, y: 20, width: 100, height: 100 },
          rotation: 0,
          prerequisites: [['A1', 'A2'], ['B1']],
          overrides: null,
          iconUrl: null,
          wikiUrl: null,
          tier: null,
          category: null,
          isCensored: false,
          customStyles: null,
        },
      },
    };

    const firestoreShape = packedTilesDocConverter.toFirestore(docData);
    // No nested arrays in Firestore output
    expect(Array.isArray(firestoreShape.tiles.T1.prerequisites[0])).toBe(false);
    expect(firestoreShape.tiles.T1.prerequisites[0]).toEqual({ reqs: ['A1', 'A2'] });
    expect(firestoreShape.tiles.T1.polygonPoints[1]).toEqual({ x: 100, y: 50 });

    const restored = packedTilesDocConverter.fromFirestore({
      id: 'tiles',
      ref: { path: 'events/ev_1/board/tiles' },
      data: () => firestoreShape,
    } as any);

    expect(restored.tiles.T1.prerequisites).toEqual([['A1', 'A2'], ['B1']]);
    expect(restored.tiles.T1.polygonPoints).toEqual([
      { x: 0, y: 0 },
      { x: 100, y: 50 },
      { x: 0, y: 100 },
    ]);
  });

  it('computes structured submission field diffs', () => {
    const diffs = computeSubmissionDiffs(
      {
        status: 'submitted',
        contributingPlayers: ['PlayerA'],
        notes: 'Old note',
        evidence: [{ id: '1', label: 'Pic 1', url: 'https://imgur.com/a.png' }],
      },
      {
        status: 'needs_action',
        contributingPlayers: ['PlayerA', 'PlayerB'],
        adminFeedback: 'Include timestamp',
      }
    );

    expect(diffs).toEqual([
      { field: 'Status', from: 'submitted', to: 'needs_action' },
      { field: 'Players', from: 'PlayerA', to: 'PlayerA, PlayerB' },
      { field: 'AdminFeedback', from: '(none)', to: 'Include timestamp' },
    ]);
  });

  it('ranks tied teams by earliest completion tie-breaker and splits MVP points evenly', () => {
    const tiles: Record<string, TileDefinition> = {
      T1: {
        id: 'T1',
        docId: 'T1',
        name: 'Bandos',
        description: '',
        points: 10,
        shape: 'hexagon',
        polygonPoints: [],
        bounds: { x: 0, y: 0, width: 100, height: 100 },
        rotation: 0,
        prerequisites: [],
        overrides: null,
        iconUrl: null,
        wikiUrl: null,
        tier: 'hard',
        category: 'pvm',
        isCensored: false,
        customStyles: null,
      },
    };

    const teams: Record<string, TeamDefinition> = {
      team_a: {
        id: 'team_a',
        name: 'Team A',
        color: '#ef4444',
        captainId: null,
        members: ['Alice', 'Bob'],
        roster: [],
        createdAt: 1,
        updatedAt: 1,
      },
      team_b: {
        id: 'team_b',
        name: 'Team B',
        color: '#3b82f6',
        captainId: null,
        members: ['Charlie'],
        roster: [],
        createdAt: 1,
        updatedAt: 1,
      },
    };

    const progress: Record<string, TeamProgress> = {
      team_a: {
        teamId: 'team_a',
        totalScore: 10,
        completedTileCount: 1,
        lastSubmissionTime: 2000,
        lastVerificationTime: 2500,
        lastCompletionTime: 2500,
        tieBreakers: { totalCompletionTimeMs: 0, hardTilesCompleted: 1, mvpPlayerId: null, firstToFinalTileTime: null },
        updatedAt: 2500,
        tileStates: {
          T1: {
            status: 'verified',
            timestamp: 2000,
            completedAt: 2000,
            verifiedAt: 2500,
            verifiedBy: 'Mod',
            playerIds: [],
            players: ['Alice', 'Bob'],
            pointsAwarded: 10,
            evidence: [],
            evidenceUrl: null,
            submissionId: 's1',
            adminFeedback: null,
          },
        },
      },
      team_b: {
        teamId: 'team_b',
        totalScore: 10,
        completedTileCount: 1,
        lastSubmissionTime: 1000,
        lastVerificationTime: 1500,
        lastCompletionTime: 1500,
        tieBreakers: { totalCompletionTimeMs: 0, hardTilesCompleted: 1, mvpPlayerId: null, firstToFinalTileTime: null },
        updatedAt: 1500,
        tileStates: {
          T1: {
            status: 'verified',
            timestamp: 1000,
            completedAt: 1000,
            verifiedAt: 1500,
            verifiedBy: 'Mod',
            playerIds: [],
            players: ['Charlie'],
            pointsAwarded: 10,
            evidence: [],
            evidenceUrl: null,
            submissionId: 's2',
            adminFeedback: null,
          },
        },
      },
    };

    const ranked = calculateScoreboardData(teams, progress, tiles, true);
    expect(ranked[0].team.id).toBe('team_b'); // Earlier verified time wins tie-breaker!
    expect(ranked[1].team.id).toBe('team_a');

    const mvps = calculateTeamMvps(ranked, progress, tiles, true);
    const teamAMvp = mvps.find((m) => m.teamId === 'team_a');
    expect(teamAMvp?.pointsMvp.value).toBe(5); // 10 points split between Alice & Bob = 5 each!

    const series = buildScoreChartSeries(teams, progress, tiles, true);
    expect(series).toHaveLength(2);
    expect(series[0].activeTeamId).toBe('team_b');
    expect(series[1].scores.team_a).toBe(10);
  });
});
