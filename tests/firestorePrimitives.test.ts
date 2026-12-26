import { describe, it, expect, vi, beforeEach } from 'vitest';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type {
  DocumentReference,
  DocumentSnapshot,
  Query,
  QuerySnapshot,
  WriteBatch,
} from 'firebase/firestore';

interface MockBatch {
  ops: number[];
  commit: ReturnType<typeof vi.fn<() => Promise<void>>>;
}

const mockBatches: MockBatch[] = [];
const mockWriteBatch = vi.fn(() => {
  const batch: MockBatch = {
    ops: [],
    commit: vi.fn<() => Promise<void>>().mockResolvedValue(undefined),
  };
  mockBatches.push(batch);
  return batch as unknown as WriteBatch;
});

type OnNext = (snap: unknown) => void;
type OnError = (err: Error) => void;

let lastOnNext: OnNext | null = null;
let lastOnError: OnError | null = null;
const mockUnsubscribe = vi.fn();
const mockOnSnapshot = vi.fn((_ref: unknown, onNext: OnNext, onError: OnError) => {
  lastOnNext = onNext;
  lastOnError = onError;
  return mockUnsubscribe;
});

vi.mock('firebase/firestore', () => ({
  writeBatch: () => mockWriteBatch(),
  onSnapshot: (ref: unknown, onNext: OnNext, onError: OnError) =>
    mockOnSnapshot(ref, onNext, onError),
}));

vi.mock('../src/services/firebase', () => ({
  db: {},
}));

import {
  FIRESTORE_BATCH_LIMIT,
  commitInChunks,
  observeDoc,
  observeQuery,
  registerFirestoreSyncListener,
} from '../src/services/firestore/shared';

function collectTsFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectTsFiles(full));
    } else if (/\.(ts|tsx)$/.test(entry.name)) {
      results.push(full);
    }
  }
  return results;
}

describe('commitInChunks', () => {
  beforeEach(() => {
    mockBatches.length = 0;
    mockWriteBatch.mockClear();
  });

  it('skips creating or committing batches when ops is empty', async () => {
    await commitInChunks([]);
    expect(mockWriteBatch).not.toHaveBeenCalled();
    expect(mockBatches).toHaveLength(0);
  });

  it('commits exactly 450 ops in a single batch', async () => {
    const applied: number[] = [];
    const ops = Array.from({ length: FIRESTORE_BATCH_LIMIT }, (_, idx) => (batch: WriteBatch) => {
      applied.push(idx);
      (batch as unknown as MockBatch).ops.push(idx);
    });

    await commitInChunks(ops);
    expect(mockWriteBatch).toHaveBeenCalledTimes(1);
    expect(mockBatches[0].ops).toHaveLength(450);
    expect(mockBatches[0].commit).toHaveBeenCalledTimes(1);
    expect(applied).toHaveLength(450);
  });

  it('splits 451 ops across two batches (450 + 1) in order', async () => {
    const ops = Array.from({ length: 451 }, (_, idx) => (batch: WriteBatch) => {
      (batch as unknown as MockBatch).ops.push(idx);
    });

    await commitInChunks(ops);
    expect(mockWriteBatch).toHaveBeenCalledTimes(2);
    expect(mockBatches[0].ops).toHaveLength(450);
    expect(mockBatches[0].ops[0]).toBe(0);
    expect(mockBatches[0].ops[449]).toBe(449);
    expect(mockBatches[1].ops).toEqual([450]);
    expect(mockBatches[0].commit).toHaveBeenCalledTimes(1);
    expect(mockBatches[1].commit).toHaveBeenCalledTimes(1);
  });

  it('respects custom chunkSize', async () => {
    const ops = Array.from({ length: 5 }, (_, idx) => (batch: WriteBatch) => {
      (batch as unknown as MockBatch).ops.push(idx);
    });

    await commitInChunks(ops, 2);
    expect(mockBatches.map((b) => b.ops)).toEqual([[0, 1], [2, 3], [4]]);
  });
});

describe('observeDoc, observeQuery & registerFirestoreSyncListener', () => {
  beforeEach(() => {
    mockOnSnapshot.mockClear();
    mockUnsubscribe.mockClear();
    lastOnNext = null;
    lastOnError = null;
  });

  it('notifies all registered sync listeners and supports idempotent unsubscribe', () => {
    const syncA = vi.fn();
    const syncB = vi.fn();
    const unsubA = registerFirestoreSyncListener(syncA);
    const unsubB = registerFirestoreSyncListener(syncB);

    const onUpdate = vi.fn();
    observeDoc({} as DocumentReference<{ title: string }>, onUpdate);

    lastOnNext?.({
      exists: () => true,
      data: () => ({ title: 'First' }),
    } as unknown as DocumentSnapshot<{ title: string }>);

    expect(syncA).toHaveBeenCalledTimes(1);
    expect(syncB).toHaveBeenCalledTimes(1);

    // Idempotent unsubscribe removes only A
    unsubA();
    unsubA();

    lastOnNext?.({
      exists: () => false,
      data: () => undefined,
    } as unknown as DocumentSnapshot<{ title: string }>);

    expect(syncA).toHaveBeenCalledTimes(1);
    expect(syncB).toHaveBeenCalledTimes(2);
    unsubB();
  });

  it('observeDoc emits data or null, invokes onSnapshot, forwards errors, and returns unsubscribe', () => {
    const sync = vi.fn();
    const unsubSync = registerFirestoreSyncListener(sync);

    const onUpdate = vi.fn();
    const onSnapshotHook = vi.fn();
    const onError = vi.fn();

    const unsub = observeDoc({} as DocumentReference<{ id: string }>, onUpdate, {
      onSnapshot: onSnapshotHook,
      onError,
      errorMessage: 'Doc error:',
    });

    expect(unsub).toBe(mockUnsubscribe);

    const existingSnap = {
      exists: () => true,
      data: () => ({ id: 'doc_1' }),
    };
    lastOnNext?.(existingSnap);
    expect(sync).toHaveBeenCalledTimes(1);
    expect(onSnapshotHook).toHaveBeenCalledWith(existingSnap);
    expect(onUpdate).toHaveBeenLastCalledWith({ id: 'doc_1' });

    const missingSnap = {
      exists: () => false,
      data: () => undefined,
    };
    lastOnNext?.(missingSnap);
    expect(sync).toHaveBeenCalledTimes(2);
    expect(onUpdate).toHaveBeenLastCalledWith(null);

    const err = new Error('permission-denied');
    lastOnError?.(err);
    expect(onError).toHaveBeenCalledWith(err);

    unsubSync();
  });

  it('observeQuery maps snapshots, notifies sync listeners, forwards errors, and returns unsubscribe', () => {
    const sync = vi.fn();
    const unsubSync = registerFirestoreSyncListener(sync);

    const onUpdate = vi.fn();
    const onError = vi.fn();

    const unsub = observeQuery(
      {} as Query<{ name: string }>,
      (snap) => snap.docs.map((d) => d.data().name.toUpperCase()),
      onUpdate,
      { onError, errorLevel: 'warn', errorMessage: 'Query error:' }
    );

    expect(unsub).toBe(mockUnsubscribe);

    lastOnNext?.({
      docs: [{ data: () => ({ name: 'alpha' }) }, { data: () => ({ name: 'beta' }) }],
    } as unknown as QuerySnapshot<{ name: string }>);

    expect(sync).toHaveBeenCalledTimes(1);
    expect(onUpdate).toHaveBeenCalledWith(['ALPHA', 'BETA']);

    const err = new Error('network-error');
    lastOnError?.(err);
    expect(onError).toHaveBeenCalledWith(err);

    unsubSync();
  });
});

describe('Static architectural guardrails for src/services/', () => {
  const rootDir = resolve(__dirname, '..');
  const servicesDir = join(rootDir, 'src', 'services');
  const storesImportPattern = /from\s+['"][^'"]*(?:\/|^|@\/)stores(?:\/|['"])/;
  const devImportPattern = /from\s+['"][^'"]*(?:\/|^|@\/)dev(?:\/|['"])/;

  it('has zero imports from stores/ or dev/ anywhere inside src/services/', () => {
    const files = collectTsFiles(servicesDir);
    expect(files.length).toBeGreaterThan(0);

    for (const file of files) {
      const content = readFileSync(file, 'utf8');
      expect(content, `${file} must not import from stores/`).not.toMatch(storesImportPattern);
      expect(content, `${file} must not import from dev/`).not.toMatch(devImportPattern);
    }
  });

  it('removes legacy monolith firestore.ts, eventSession.ts, and services/index.ts', () => {
    expect(existsSync(join(servicesDir, 'firestore.ts'))).toBe(false);
    expect(existsSync(join(servicesDir, 'eventSession.ts'))).toBe(false);
    expect(existsSync(join(servicesDir, 'index.ts'))).toBe(false);
  });
});
