import { describe, it, expect } from 'vitest';
import {
  FirestoreSchemaError,
  boardDocConverter,
  createZodConverter,
  packedTilesDocConverter,
} from '../src/services/converters';
import {
  ScoreAdjustmentSchema,
  StandingsSummaryDocSchema,
  SubmissionSchema,
  TeamAccessDocSchema,
  TeamDefinitionSchema,
} from '../src/types';
import { computeSubmissionDiffs } from '../src/domain/submission';

describe('Converters & Submission Diffs', () => {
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

  it('throws FirestoreSchemaError on invalid createZodConverter writes and reads', () => {
    const teamConverter = createZodConverter(TeamDefinitionSchema, 'TeamDefinition');

    expect(() =>
      teamConverter.toFirestore({
        id: '',
        name: 'Broken Team',
      } as unknown as Parameters<typeof teamConverter.toFirestore>[0])
    ).toThrow(FirestoreSchemaError);

    expect(() =>
      teamConverter.fromFirestore({
        id: 't1',
        ref: { path: 'events/ev_1/teams/t1' },
        data: () => ({ id: 't1', name: '' }),
      } as Parameters<typeof teamConverter.fromFirestore>[0])
    ).toThrow(FirestoreSchemaError);
  });

  it('throws FirestoreSchemaError on invalid packedTilesDocConverter writes and reads', () => {
    expect(() =>
      packedTilesDocConverter.toFirestore({
        eventId: 'ev_1',
        tiles: { bad: { points: 'not-a-number' } },
      } as unknown as Parameters<typeof packedTilesDocConverter.toFirestore>[0])
    ).toThrow(FirestoreSchemaError);

    expect(() =>
      packedTilesDocConverter.fromFirestore({
        id: 'tiles',
        ref: { path: 'events/ev_1/board/tiles' },
        data: () => ({
          eventId: 'ev_1',
          tiles: { T1: { id: 'T1', points: 'corrupt' } },
          tileOrder: ['T1'],
          version: 2,
          updatedAt: 1700000000000,
        }),
      } as Parameters<typeof packedTilesDocConverter.fromFirestore>[0])
    ).toThrow(FirestoreSchemaError);
  });

  it('round-trips boardDocConverter prerequisites and validates teamAccess, adjustments, and standings converters', () => {
    const boardData = {
      id: 'plankton',
      eventId: 'ev_k',
      order: 0,
      title: 'Plankton',
      boardImageUrl: 'https://example.com/plankton.png',
      virtualWidth: 3000,
      virtualHeight: 2000,
      tileOrder: ['P1'],
      version: 3,
      updatedAt: 1700000000000,
      tiles: {
        P1: {
          id: 'P1',
          docId: 'P1',
          name: 'Dragon Defender',
          description: '',
          points: 1,
          shape: 'rectangle' as const,
          polygonPoints: [],
          bounds: { x: 0, y: 0, width: 100, height: 100 },
          rotation: 0,
          prerequisites: [['P0']],
          overrides: null,
          iconUrl: null,
          wikiUrl: null,
          tier: null,
          category: null,
          isCensored: false,
          customStyles: null,
          boardId: 'plankton',
          isBonusTile: false,
        },
      },
    };

    const fsBoard = boardDocConverter.toFirestore(boardData);
    expect(fsBoard.tiles.P1.prerequisites[0]).toEqual({ reqs: ['P0'] });

    const restored = boardDocConverter.fromFirestore({
      id: 'plankton',
      ref: { path: 'events/ev_k/boards/plankton' },
      data: () => fsBoard,
    } as Parameters<typeof boardDocConverter.fromFirestore>[0]);
    expect(restored.tiles.P1.prerequisites).toEqual([['P0']]);
    expect(restored.tiles.P1.boardId).toBe('plankton');

    const accessConv = createZodConverter(TeamAccessDocSchema, 'TeamAccessDoc');
    expect(() =>
      accessConv.toFirestore({ teamId: '' } as Parameters<typeof accessConv.toFirestore>[0])
    ).toThrow(FirestoreSchemaError);

    const adjConv = createZodConverter(ScoreAdjustmentSchema, 'ScoreAdjustment');
    expect(() =>
      adjConv.toFirestore({
        id: 'a1',
        teamId: 't1',
        delta: 5,
        reason: '',
        actorUid: 'u1',
        actorName: 'Admin',
      } as Parameters<typeof adjConv.toFirestore>[0])
    ).toThrow(FirestoreSchemaError);

    const standingsConv = createZodConverter(StandingsSummaryDocSchema, 'StandingsSummaryDoc');
    expect(() =>
      standingsConv.fromFirestore({
        id: 'summary',
        ref: { path: 'events/ev_k/standings/summary' },
        data: () => ({ scoringMode: 'invalid_mode' }),
      } as Parameters<typeof standingsConv.fromFirestore>[0])
    ).toThrow(FirestoreSchemaError);
  });

  it('strips nested undefined keys in createZodConverter.toFirestore (including submission history notes)', () => {
    const subConverter = createZodConverter(SubmissionSchema, 'Submission');
    const serialized = subConverter.toFirestore({
      id: 'sub_undef_test',
      eventId: 'ev_test',
      tileId: 'T1',
      teamId: 'team_a',
      submittedBy: {
        uid: 'discord_1',
        discordId: '1',
        displayName: 'ChaosLord',
        avatarUrl: undefined,
      },
      contributingPlayerIds: ['discord_1'],
      contributingPlayers: ['ChaosLord'],
      evidence: [],
      evidenceUrl: null,
      notes: undefined,
      status: 'verified',
      adminFeedback: null,
      reviewedBy: null,
      reviewedAt: 1000,
      submittedAt: 1000,
      completedAt: 1000,
      isArchived: false,
      history: [
        {
          timestamp: 1000,
          action: 'Admin: verified',
          actorId: 'discord_99',
          actorName: 'Mod',
          notes: undefined,
          changes: [{ field: 'Status', from: 'submitted', to: 'verified' }],
        },
      ],
    } as Parameters<typeof subConverter.toFirestore>[0]);

    expect('notes' in serialized).toBe(false);
    expect('avatarUrl' in serialized.submittedBy).toBe(false);
    expect('notes' in serialized.history[0]).toBe(false);
  });
});
