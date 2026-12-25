export const OAUTH_STATE_STORAGE_KEY = 'bingo_discord_oauth_state';
export const OAUTH_STATE_TTL_MS = 15 * 60 * 1000;

export interface OAuthStateStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

interface StoredOAuthState {
  nonce: string;
  returnHash: string | null;
  createdAt: number;
}

export interface VerifyOAuthStateResult {
  valid: boolean;
  returnHash: string | null;
  error?: string;
}

export function createOAuthStateNonce(): string {
  const cryptoObj = globalThis.crypto;
  if (cryptoObj?.randomUUID) {
    return cryptoObj.randomUUID();
  }
  if (cryptoObj?.getRandomValues) {
    const bytes = new Uint8Array(16);
    cryptoObj.getRandomValues(bytes);
    return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  }
  return `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
}

function normalizeReturnHash(raw?: string | null): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed === '#') return null;
  return trimmed.startsWith('#') ? trimmed : `#${trimmed}`;
}

export function saveOAuthPendingState(
  storage: OAuthStateStorage,
  params: { nonce: string; returnHash?: string | null; now?: number }
): void {
  const payload: StoredOAuthState = {
    nonce: params.nonce,
    returnHash: normalizeReturnHash(params.returnHash),
    createdAt: params.now ?? Date.now(),
  };
  storage.setItem(OAUTH_STATE_STORAGE_KEY, JSON.stringify(payload));
}

export function consumeStoredReturnHash(storage: OAuthStateStorage): string | null {
  const raw = storage.getItem(OAUTH_STATE_STORAGE_KEY);
  storage.removeItem(OAUTH_STATE_STORAGE_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<StoredOAuthState>;
    return normalizeReturnHash(parsed.returnHash ?? null);
  } catch {
    return null;
  }
}

export function consumeAndVerifyOAuthState(
  storage: OAuthStateStorage,
  returnedState: string | null | undefined,
  now: number = Date.now()
): VerifyOAuthStateResult {
  const raw = storage.getItem(OAUTH_STATE_STORAGE_KEY);
  if (raw !== null) {
    storage.removeItem(OAUTH_STATE_STORAGE_KEY);
  }

  if (!raw) {
    return {
      valid: false,
      returnHash: null,
      error: 'Missing or expired OAuth state. Please try logging in again.',
    };
  }

  let parsed: Partial<StoredOAuthState>;
  try {
    parsed = JSON.parse(raw) as Partial<StoredOAuthState>;
  } catch {
    return {
      valid: false,
      returnHash: null,
      error: 'Corrupted OAuth state. Please try logging in again.',
    };
  }

  const returnHash = normalizeReturnHash(parsed.returnHash ?? null);

  if (
    typeof parsed.nonce !== 'string' ||
    !parsed.nonce ||
    typeof parsed.createdAt !== 'number'
  ) {
    return {
      valid: false,
      returnHash: null,
      error: 'Invalid OAuth state payload. Please try logging in again.',
    };
  }

  if (now - parsed.createdAt > OAUTH_STATE_TTL_MS || now < parsed.createdAt) {
    return {
      valid: false,
      returnHash: null,
      error: 'OAuth login session expired. Please try logging in again.',
    };
  }

  if (!returnedState || returnedState !== parsed.nonce) {
    return {
      valid: false,
      returnHash: null,
      error: 'OAuth state mismatch. Please try logging in again.',
    };
  }

  return {
    valid: true,
    returnHash,
  };
}
