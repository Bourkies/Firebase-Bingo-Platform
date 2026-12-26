import { describe, it, expect } from 'vitest';
import {
  classifyFirestoreError,
  extractFirestoreErrorCode,
} from '../src/utils/firestoreErrors';
import { createConnectionStore } from '../src/stores/connectionStore';

describe('firestoreErrors classifier & quota banner state', () => {
  it('classifies resource-exhausted by code and message fallback', () => {
    const byCode = classifyFirestoreError(
      Object.assign(new Error('Quota limit hit'), { code: 'firestore/resource-exhausted' })
    );
    expect(byCode.kind).toBe('quota_exceeded');
    expect(byCode.code).toBe('resource-exhausted');
    expect(byCode.isQuotaExceeded).toBe(true);
    expect(byCode.title).toContain('Quota');

    const byMessage = classifyFirestoreError(
      new Error('Error: Quota exceeded for quota metric')
    );
    expect(byMessage.kind).toBe('quota_exceeded');
    expect(byMessage.isQuotaExceeded).toBe(true);
  });

  it('classifies permission-denied, unavailable, FirestoreSchemaError, and unknown errors', () => {
    const perm = classifyFirestoreError(
      Object.assign(new Error('Missing or insufficient permissions.'), {
        code: 'permission-denied',
      })
    );
    expect(perm.kind).toBe('permission_denied');
    expect(perm.isQuotaExceeded).toBe(false);
    expect(perm.message).toContain('firestore.rules');

    const unavail = classifyFirestoreError(new Error('Service UNAVAILABLE'));
    expect(unavail.kind).toBe('unavailable');
    expect(unavail.isQuotaExceeded).toBe(false);

    const schemaErr = new Error('Invalid field foo');
    schemaErr.name = 'FirestoreSchemaError';
    const schema = classifyFirestoreError(schemaErr);
    expect(schema.kind).toBe('schema_invalid');
    expect(schema.message).toBe('Invalid field foo');

    const unknown = classifyFirestoreError(new Error('Boom'));
    expect(unknown.kind).toBe('unknown');
    expect(unknown.message).toBe('Boom');
    expect(extractFirestoreErrorCode(null)).toBe('');
  });

  it('sets quotaError only for quota_exceeded and clears on live server sync or dismiss', () => {
    const store = createConnectionStore({
      isUsingEmulators: false,
      getNavigatorOnline: () => true,
      eventTarget: null,
      registerSyncListener: () => () => {},
      registerErrorListener: () => () => {},
    });

    // Non-quota errors must not show the global quota banner
    store.getState().reportFirestoreError(
      Object.assign(new Error('Denied'), { code: 'permission-denied' })
    );
    expect(store.getState().quotaError).toBeNull();

    // Quota error triggers the banner
    store.getState().reportFirestoreError(
      Object.assign(new Error('Quota exceeded'), { code: 'resource-exhausted' })
    );
    expect(store.getState().quotaError).not.toBeNull();
    expect(store.getState().quotaError?.title).toContain('Quota');

    // Cached snapshot must NOT clear quota banner
    store.getState().recordSync({ fromCache: true });
    expect(store.getState().quotaError).not.toBeNull();

    // Live server snapshot clears quota banner automatically
    store.getState().recordSync({ fromCache: false });
    expect(store.getState().quotaError).toBeNull();

    // Manual dismiss clears banner
    store.getState().reportFirestoreError(
      Object.assign(new Error('Quota exceeded'), { code: 'resource-exhausted' })
    );
    expect(store.getState().quotaError).not.toBeNull();
    store.getState().clearQuotaError();
    expect(store.getState().quotaError).toBeNull();
  });
});
