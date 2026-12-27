import { create } from 'zustand';
import type { UserProfile } from '../types';
import { listAllUsers } from '../services/firestore/roster';
import { createLogger } from '../utils/logger';

const log = createLogger('Users');

export const DEFAULT_USERS_CACHE_TTL_MS = 5 * 60 * 1000;

export interface EnsureUsersOptions {
  force?: boolean;
  ttlMs?: number;
}

export interface UsersState {
  users: UserProfile[];
  isLoading: boolean;
  lastFetchedAt: number | null;
  error: string | null;

  ensureUsersLoaded: (options?: EnsureUsersOptions) => Promise<UserProfile[]>;
  upsertUser: (user: UserProfile) => void;
  patchUser: (uid: string, patch: Partial<UserProfile>) => void;
  clearUsersCache: () => void;
}

export interface UsersStoreDeps {
  fetchUsers: () => Promise<UserProfile[]>;
  now?: () => number;
}

export function createUsersStore(deps: UsersStoreDeps) {
  const getNow = deps.now ?? Date.now;
  let inFlightPromise: Promise<UserProfile[]> | null = null;
  let cacheGeneration = 0;

  return create<UsersState>((set, get) => ({
    users: [],
    isLoading: false,
    lastFetchedAt: null,
    error: null,

    ensureUsersLoaded: async (options) => {
      const ttlMs = options?.ttlMs ?? DEFAULT_USERS_CACHE_TTL_MS;
      const force = Boolean(options?.force);
      const { lastFetchedAt, users } = get();

      if (!force && lastFetchedAt !== null && getNow() - lastFetchedAt < ttlMs) {
        return users;
      }

      if (inFlightPromise && !force) {
        return inFlightPromise;
      }

      const gen = ++cacheGeneration;
      set({ isLoading: true, error: null });

      const request = deps
        .fetchUsers()
        .then((fetched) => {
          if (gen !== cacheGeneration) {
            return get().users;
          }
          set({
            users: fetched,
            isLoading: false,
            lastFetchedAt: getNow(),
            error: null,
          });
          log.debug(`Cached ${fetched.length} global user profile(s)`);
          return fetched;
        })
        .catch((err: unknown) => {
          if (gen === cacheGeneration) {
            const message = err instanceof Error ? err.message : 'Failed to load users';
            log.warn('Failed to fetch users cache:', err);
            set({ isLoading: false, error: message });
          }
          throw err;
        })
        .finally(() => {
          if (inFlightPromise === request) {
            inFlightPromise = null;
          }
        });

      inFlightPromise = request;
      return request;
    },

    upsertUser: (user) => {
      set((state) => {
        const idx = state.users.findIndex((u) => u.uid === user.uid);
        if (idx === -1) {
          return { users: [...state.users, user] };
        }
        const next = [...state.users];
        next[idx] = user;
        return { users: next };
      });
    },

    patchUser: (uid, patch) => {
      set((state) => {
        const idx = state.users.findIndex((u) => u.uid === uid);
        if (idx === -1) return state;
        const next = [...state.users];
        next[idx] = { ...next[idx], ...patch };
        return { users: next };
      });
    },

    clearUsersCache: () => {
      cacheGeneration += 1;
      inFlightPromise = null;
      set({
        users: [],
        isLoading: false,
        lastFetchedAt: null,
        error: null,
      });
    },
  }));
}

export const useUsersStore = createUsersStore({
  fetchUsers: listAllUsers,
});
