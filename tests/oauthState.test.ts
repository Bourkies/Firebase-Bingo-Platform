import { describe, it, expect } from 'vitest';
import {
  OAUTH_STATE_STORAGE_KEY,
  OAUTH_STATE_TTL_MS,
  consumeAndVerifyOAuthState,
  consumeStoredReturnHash,
  createOAuthStateNonce,
  saveOAuthPendingState,
  type OAuthStateStorage,
} from '../src/domain/oauthState';

function makeMemoryStorage(): OAuthStateStorage & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value);
    },
    removeItem: (key) => {
      data.delete(key);
    },
  };
}

describe('oauthState domain helper', () => {
  it('generates non-empty unique nonces', () => {
    const a = createOAuthStateNonce();
    const b = createOAuthStateNonce();
    expect(a.length).toBeGreaterThanOrEqual(16);
    expect(b.length).toBeGreaterThanOrEqual(16);
    expect(a).not.toBe(b);
  });

  it('verifies a matching nonce and preserves normalized returnHash (one-time use)', () => {
    const storage = makeMemoryStorage();
    saveOAuthPendingState(storage, {
      nonce: 'nonce_123',
      returnHash: '#event/summer_2026/board',
      now: 1000,
    });

    const first = consumeAndVerifyOAuthState(storage, 'nonce_123', 2000);
    expect(first).toEqual({
      valid: true,
      returnHash: '#event/summer_2026/board',
    });
    expect(storage.data.has(OAUTH_STATE_STORAGE_KEY)).toBe(false);

    // Replay rejected
    const replay = consumeAndVerifyOAuthState(storage, 'nonce_123', 2500);
    expect(replay.valid).toBe(false);
    expect(replay.returnHash).toBeNull();
  });

  it('rejects mismatched or missing state and clears stored entry', () => {
    const storage = makeMemoryStorage();
    saveOAuthPendingState(storage, {
      nonce: 'expected_nonce',
      returnHash: '#site-admin',
      now: 1000,
    });

    const mismatch = consumeAndVerifyOAuthState(storage, 'wrong_nonce', 1500);
    expect(mismatch.valid).toBe(false);
    expect(mismatch.returnHash).toBeNull();
    expect(storage.data.has(OAUTH_STATE_STORAGE_KEY)).toBe(false);

    const missing = consumeAndVerifyOAuthState(storage, null, 1600);
    expect(missing.valid).toBe(false);
  });

  it('rejects expired state beyond TTL', () => {
    const storage = makeMemoryStorage();
    saveOAuthPendingState(storage, {
      nonce: 'nonce_old',
      returnHash: '#event/ev1/overview',
      now: 1000,
    });

    const expired = consumeAndVerifyOAuthState(
      storage,
      'nonce_old',
      1000 + OAUTH_STATE_TTL_MS + 1
    );
    expect(expired.valid).toBe(false);
    expect(expired.returnHash).toBeNull();
    expect(storage.data.has(OAUTH_STATE_STORAGE_KEY)).toBe(false);
  });

  it('rejects corrupt stored JSON safely', () => {
    const storage = makeMemoryStorage();
    storage.setItem(OAUTH_STATE_STORAGE_KEY, '{not-json');

    const res = consumeAndVerifyOAuthState(storage, 'anything', 1000);
    expect(res.valid).toBe(false);
    expect(storage.data.has(OAUTH_STATE_STORAGE_KEY)).toBe(false);
  });

  it('consumes and returns stored returnHash on OAuth error/cancel', () => {
    const storage = makeMemoryStorage();
    saveOAuthPendingState(storage, {
      nonce: 'nonce_cancel',
      returnHash: 'event/ev2/board',
      now: 1000,
    });

    expect(consumeStoredReturnHash(storage)).toBe('#event/ev2/board');
    expect(storage.data.has(OAUTH_STATE_STORAGE_KEY)).toBe(false);
    expect(consumeStoredReturnHash(storage)).toBeNull();
  });
});
