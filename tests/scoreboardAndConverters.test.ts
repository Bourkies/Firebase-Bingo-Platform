import { describe, it, expect } from 'vitest';
import {
  FirestoreSchemaError,
  createZodConverter,
  packedTilesDocConverter,
} from '../src/services/converters';
import { TeamDefinitionSchema } from '../src/types';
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
});
