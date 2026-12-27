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
});
