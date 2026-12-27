import { describe, it, expect, vi } from 'vitest';
import { createUsersStore } from '../src/stores/usersStore';
import type { UserProfile } from '../src/types';

function makeUser(uid: string, overrides: Partial<UserProfile> = {}): UserProfile {
  return {
    uid,
    discordId: uid.replace(/^discord_/, ''),
    isLegacyAccount: false,
    hasLoggedIn: true,
    isSiteAdmin: false,
    discordUsername: uid,
    discordDisplayName: uid,
    discordGuildProfiles: {},
    username: uid,
    displayName: uid,
    avatarUrl: null,
    privilegedViewMode: 'competitor',
    createdForEventId: null,
    createdAt: 1000,
    updatedAt: 1000,
    ...overrides,
  };
}

describe('usersStore TTL cache', () => {
  it('reuses cached users within TTL, deduplicates concurrent fetches, and refetches after TTL or force', async () => {
    let clock = 10_000;
    const fetchUsers = vi.fn(async () => [makeUser('discord_1'), makeUser('discord_2')]);
    const store = createUsersStore({ fetchUsers, now: () => clock });

    // Concurrent calls share one in-flight fetch
    const [a, b] = await Promise.all([
      store.getState().ensureUsersLoaded(),
      store.getState().ensureUsersLoaded(),
    ]);
    expect(fetchUsers).toHaveBeenCalledTimes(1);
    expect(a).toHaveLength(2);
    expect(b).toHaveLength(2);

    // Within TTL: 0 extra fetches
    clock += 60_000;
    await store.getState().ensureUsersLoaded();
    expect(fetchUsers).toHaveBeenCalledTimes(1);

    // Past TTL: refetches
    clock += 6 * 60_000;
    await store.getState().ensureUsersLoaded();
    expect(fetchUsers).toHaveBeenCalledTimes(2);

    // Force bypasses TTL
    await store.getState().ensureUsersLoaded({ force: true });
    expect(fetchUsers).toHaveBeenCalledTimes(3);
  });

  it('supports upsertUser, patchUser, and clearUsersCache without extra fetches', async () => {
    const fetchUsers = vi.fn(async () => [makeUser('discord_1', { isSiteAdmin: false })]);
    const store = createUsersStore({ fetchUsers });

    await store.getState().ensureUsersLoaded();
    store.getState().upsertUser(makeUser('discord_2', { displayName: 'New User' }));
    expect(store.getState().users).toHaveLength(2);

    store.getState().patchUser('discord_1', { isSiteAdmin: true });
    expect(store.getState().users.find((u) => u.uid === 'discord_1')?.isSiteAdmin).toBe(true);

    store.getState().clearUsersCache();
    expect(store.getState().users).toEqual([]);
    expect(store.getState().lastFetchedAt).toBeNull();
  });

  it('records fetch errors, resets loading state, and recovers on retry', async () => {
    let shouldFail = true;
    const fetchUsers = vi.fn(async () => {
      if (shouldFail) {
        throw new Error('Network down');
      }
      return [makeUser('discord_recovered')];
    });
    const store = createUsersStore({ fetchUsers, now: () => 50_000 });

    await expect(store.getState().ensureUsersLoaded()).rejects.toThrow('Network down');
    expect(store.getState().error).toBe('Network down');
    expect(store.getState().isLoading).toBe(false);
    expect(store.getState().lastFetchedAt).toBeNull();

    shouldFail = false;
    const recovered = await store.getState().ensureUsersLoaded();
    expect(recovered.map((u) => u.uid)).toEqual(['discord_recovered']);
    expect(store.getState().error).toBeNull();
    expect(store.getState().isLoading).toBe(false);
    expect(store.getState().lastFetchedAt).toBe(50_000);
  });

  it('ignores late resolve and late reject from fetches cancelled by clearUsersCache', async () => {
    let resolveFirst!: (users: UserProfile[]) => void;
    let rejectSecond!: (err: Error) => void;
    let call = 0;

    const fetchUsers = vi.fn(() => {
      call += 1;
      if (call === 1) {
        return new Promise<UserProfile[]>((res) => {
          resolveFirst = res;
        });
      }
      return new Promise<UserProfile[]>((_res, rej) => {
        rejectSecond = rej;
      });
    });
    const store = createUsersStore({ fetchUsers });

    const p1 = store.getState().ensureUsersLoaded();
    expect(store.getState().isLoading).toBe(true);
    store.getState().clearUsersCache();
    expect(store.getState().isLoading).toBe(false);

    resolveFirst([makeUser('discord_stale')]);
    const r1 = await p1;
    expect(r1).toEqual([]);
    expect(store.getState().users).toEqual([]);
    expect(store.getState().lastFetchedAt).toBeNull();
    expect(store.getState().error).toBeNull();

    const p2 = store.getState().ensureUsersLoaded();
    expect(store.getState().isLoading).toBe(true);
    store.getState().clearUsersCache();

    rejectSecond(new Error('Cancelled fetch failed'));
    await expect(p2).rejects.toThrow('Cancelled fetch failed');
    expect(store.getState().error).toBeNull();
    expect(store.getState().isLoading).toBe(false);
    expect(store.getState().users).toEqual([]);
  });

  it('discards stale in-flight resolve and reject superseded by force: true', async () => {
    let resolveOld!: (users: UserProfile[]) => void;
    let rejectOld!: (err: Error) => void;
    let resolveNew!: (users: UserProfile[]) => void;
    let call = 0;

    const fetchUsers = vi.fn(() => {
      call += 1;
      if (call === 1) {
        return new Promise<UserProfile[]>((res) => {
          resolveOld = res;
        });
      }
      if (call === 2) {
        return new Promise<UserProfile[]>((res) => {
          resolveNew = res;
        });
      }
      if (call === 3) {
        return new Promise<UserProfile[]>((_res, rej) => {
          rejectOld = rej;
        });
      }
      return Promise.resolve([makeUser('discord_newest')]);
    });
    const store = createUsersStore({ fetchUsers, now: () => 20_000 });

    // Case 1: older fetch resolves after newer forced fetch
    const oldPromise = store.getState().ensureUsersLoaded();
    const forcedPromise = store.getState().ensureUsersLoaded({ force: true });

    resolveNew([makeUser('discord_fresh')]);
    await forcedPromise;
    expect(store.getState().users.map((u) => u.uid)).toEqual(['discord_fresh']);

    resolveOld([makeUser('discord_stale')]);
    await oldPromise;
    expect(store.getState().users.map((u) => u.uid)).toEqual(['discord_fresh']);
    expect(store.getState().error).toBeNull();

    // Case 2: older fetch rejects after newer forced fetch resolves
    const oldFailPromise = store.getState().ensureUsersLoaded({ force: true });
    const newestPromise = store.getState().ensureUsersLoaded({ force: true });
    await newestPromise;
    expect(store.getState().users.map((u) => u.uid)).toEqual(['discord_newest']);

    rejectOld(new Error('Stale failure'));
    await expect(oldFailPromise).rejects.toThrow('Stale failure');
    expect(store.getState().users.map((u) => u.uid)).toEqual(['discord_newest']);
    expect(store.getState().error).toBeNull();
    expect(store.getState().isLoading).toBe(false);
  });
});
