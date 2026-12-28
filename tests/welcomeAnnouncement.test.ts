import { describe, expect, it } from 'vitest';
import {
  getWelcomeSeenStorageKey,
  hashAnnouncementMessage,
  hasSeenWelcomeAnnouncement,
  markWelcomeAnnouncementSeen,
  shouldAutoOpenWelcomeAnnouncement,
  type ShouldAutoOpenWelcomeParams,
} from '../src/utils/welcomeAnnouncement';

function makeMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(key: string) {
      return map.has(key) ? map.get(key)! : null;
    },
    key(index: number) {
      return Array.from(map.keys())[index] ?? null;
    },
    removeItem(key: string) {
      map.delete(key);
    },
    setItem(key: string, value: string) {
      map.set(key, String(value));
    },
  };
}

function makeBaseParams(
  storage: Storage,
  overrides: Partial<ShouldAutoOpenWelcomeParams> = {}
): ShouldAutoOpenWelcomeParams {
  return {
    eventId: 'ev_summer',
    route: 'board',
    status: 'active',
    isLoaded: true,
    welcomeMessage: 'Welcome to Summer Bingo! Check #rules before starting.',
    isBlockedBySetupMode: false,
    isBlockedByAuth: false,
    isEventAccessBlocked: false,
    isPreviewActive: false,
    hasPendingRecap: false,
    isAnyOtherModalOpen: false,
    storage,
    ...overrides,
  };
}

describe('welcomeAnnouncement', () => {
  it('computes deterministic hashes ignoring leading/trailing whitespace and empty values', () => {
    expect(hashAnnouncementMessage('')).toBe('');
    expect(hashAnnouncementMessage('   \n\t ')).toBe('');
    expect(hashAnnouncementMessage(null)).toBe('');

    const h1 = hashAnnouncementMessage('Hello clan!');
    const h2 = hashAnnouncementMessage('  Hello clan!  \n');
    const h3 = hashAnnouncementMessage('Hello clan! Update #2');

    expect(h1).toMatch(/^[0-9a-f]{8}$/);
    expect(h1).toBe(h2);
    expect(h1).not.toBe(h3);
  });

  it('persists seen state per event and re-opens when message changes mid-event', () => {
    const storage = makeMemoryStorage();
    expect(getWelcomeSeenStorageKey('ev_summer')).toBe('bingo_welcome_seen_ev_summer');
    expect(hasSeenWelcomeAnnouncement('ev_summer', 'Initial note', storage)).toBe(false);
    expect(
      shouldAutoOpenWelcomeAnnouncement(makeBaseParams(storage, { welcomeMessage: 'Initial note' }))
    ).toBe(true);

    markWelcomeAnnouncementSeen('ev_summer', 'Initial note', storage);
    expect(hasSeenWelcomeAnnouncement('ev_summer', 'Initial note', storage)).toBe(true);
    expect(
      shouldAutoOpenWelcomeAnnouncement(makeBaseParams(storage, { welcomeMessage: 'Initial note' }))
    ).toBe(false);

    // Different event still shows
    expect(
      shouldAutoOpenWelcomeAnnouncement(
        makeBaseParams(storage, { eventId: 'ev_winter', welcomeMessage: 'Initial note' })
      )
    ).toBe(true);

    // Mid-event update changes the hash so it auto-opens again
    expect(
      shouldAutoOpenWelcomeAnnouncement(
        makeBaseParams(storage, { welcomeMessage: 'Updated mid-event notice!' })
      )
    ).toBe(true);
  });

  it('enforces all auto-open guardrails', () => {
    const storage = makeMemoryStorage();
    expect(shouldAutoOpenWelcomeAnnouncement(makeBaseParams(storage, { route: 'overview' }))).toBe(
      true
    );
    expect(shouldAutoOpenWelcomeAnnouncement(makeBaseParams(storage, { isLoaded: false }))).toBe(
      false
    );
    expect(shouldAutoOpenWelcomeAnnouncement(makeBaseParams(storage, { status: 'draft' }))).toBe(
      false
    );
    expect(shouldAutoOpenWelcomeAnnouncement(makeBaseParams(storage, { status: 'archived' }))).toBe(
      false
    );
    expect(shouldAutoOpenWelcomeAnnouncement(makeBaseParams(storage, { route: 'home' }))).toBe(
      false
    );
    expect(shouldAutoOpenWelcomeAnnouncement(makeBaseParams(storage, { route: 'setup' }))).toBe(
      false
    );
    expect(
      shouldAutoOpenWelcomeAnnouncement(makeBaseParams(storage, { welcomeMessage: '   ' }))
    ).toBe(false);
    expect(
      shouldAutoOpenWelcomeAnnouncement(makeBaseParams(storage, { isBlockedBySetupMode: true }))
    ).toBe(false);
    expect(
      shouldAutoOpenWelcomeAnnouncement(makeBaseParams(storage, { isBlockedByAuth: true }))
    ).toBe(false);
    expect(
      shouldAutoOpenWelcomeAnnouncement(makeBaseParams(storage, { isEventAccessBlocked: true }))
    ).toBe(false);
    expect(
      shouldAutoOpenWelcomeAnnouncement(makeBaseParams(storage, { isPreviewActive: true }))
    ).toBe(false);
    expect(
      shouldAutoOpenWelcomeAnnouncement(makeBaseParams(storage, { hasPendingRecap: true }))
    ).toBe(false);
    expect(
      shouldAutoOpenWelcomeAnnouncement(makeBaseParams(storage, { isAnyOtherModalOpen: true }))
    ).toBe(false);
  });
});
