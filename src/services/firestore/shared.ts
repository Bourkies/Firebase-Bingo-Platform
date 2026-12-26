import {
  onSnapshot,
  writeBatch,
  type DocumentReference,
  type DocumentSnapshot,
  type Query,
  type QuerySnapshot,
  type Unsubscribe,
  type WriteBatch,
} from 'firebase/firestore';
import { db } from '../firebase';
import { createLogger } from '../../utils/logger';

export const log = createLogger('Firestore');

export const FIRESTORE_BATCH_LIMIT = 450;

export async function commitInChunks(
  ops: Array<(batch: WriteBatch) => void>,
  chunkSize: number = FIRESTORE_BATCH_LIMIT
): Promise<void> {
  if (ops.length === 0) return;
  for (let i = 0; i < ops.length; i += chunkSize) {
    const batch = writeBatch(db);
    const slice = ops.slice(i, i + chunkSize);
    for (const op of slice) {
      op(batch);
    }
    await batch.commit();
  }
}

const syncListeners = new Set<(meta?: { fromCache?: boolean }) => void>();
const errorListeners = new Set<(err: unknown) => void>();

export function registerFirestoreSyncListener(
  listener: (meta?: { fromCache?: boolean }) => void
): () => void {
  syncListeners.add(listener);
  let active = true;
  return () => {
    if (!active) return;
    active = false;
    syncListeners.delete(listener);
  };
}

function notifyFirestoreSync(meta?: { fromCache?: boolean }): void {
  for (const listener of Array.from(syncListeners)) {
    listener(meta);
  }
}

export function registerFirestoreErrorListener(
  listener: (err: unknown) => void
): () => void {
  errorListeners.add(listener);
  let active = true;
  return () => {
    if (!active) return;
    active = false;
    errorListeners.delete(listener);
  };
}

function notifyFirestoreError(err: unknown): void {
  for (const listener of Array.from(errorListeners)) {
    listener(err);
  }
}

export interface ObserveDocOptions<T> {
  onError?: (err: Error) => void;
  errorMessage?: string;
  errorLevel?: 'warn' | 'error';
  onSnapshot?: (snap: DocumentSnapshot<T>) => void;
}

export function observeDoc<T>(
  ref: DocumentReference<T>,
  onUpdate: (data: T | null) => void,
  options?: ObserveDocOptions<T>
): Unsubscribe {
  return onSnapshot(
    ref,
    (snap) => {
      notifyFirestoreSync({ fromCache: snap.metadata?.fromCache });
      options?.onSnapshot?.(snap);
      onUpdate(snap.exists() ? snap.data() : null);
    },
    (err) => {
      notifyFirestoreError(err);
      if (options?.errorMessage) {
        if (options.errorLevel === 'warn') {
          log.warn(options.errorMessage, err);
        } else {
          log.error(options.errorMessage, err);
        }
      }
      options?.onError?.(err);
    }
  );
}

export interface ObserveQueryOptions {
  onError?: (err: Error) => void;
  errorMessage?: string;
  errorLevel?: 'warn' | 'error';
}

export function observeQuery<T, R = T[]>(
  target: Query<T>,
  mapSnapshot: (snap: QuerySnapshot<T>) => R,
  onUpdate: (value: R) => void,
  options?: ObserveQueryOptions
): Unsubscribe {
  return onSnapshot(
    target,
    (snap) => {
      notifyFirestoreSync({ fromCache: snap.metadata?.fromCache });
      onUpdate(mapSnapshot(snap));
    },
    (err) => {
      notifyFirestoreError(err);
      if (options?.errorMessage) {
        if (options.errorLevel === 'warn') {
          log.warn(options.errorMessage, err);
        } else {
          log.error(options.errorMessage, err);
        }
      }
      options?.onError?.(err);
    }
  );
}
