import type { EventStatus } from '../types/event';
import type { AppRoute } from '../types/ui';

const WELCOME_SEEN_STORAGE_PREFIX = 'bingo_welcome_seen_';

/**
 * Deterministic 32-bit FNV-1a hex hash of the trimmed announcement text.
 * Returns an empty string for blank/whitespace-only messages.
 */
export function hashAnnouncementMessage(message: string | null | undefined): string {
  const normalized = (message ?? '').trim();
  if (!normalized) return '';
  let hash = 0x811c9dc5;
  for (let i = 0; i < normalized.length; i += 1) {
    hash ^= normalized.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

export function getWelcomeSeenStorageKey(eventId: string): string {
  return `${WELCOME_SEEN_STORAGE_PREFIX}${eventId}`;
}

function getDefaultStorage(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

export function hasSeenWelcomeAnnouncement(
  eventId: string,
  message: string | null | undefined,
  storage: Storage | null = getDefaultStorage()
): boolean {
  const hash = hashAnnouncementMessage(message);
  if (!hash || !eventId || !storage) return false;
  try {
    return storage.getItem(getWelcomeSeenStorageKey(eventId)) === hash;
  } catch {
    return false;
  }
}

export function markWelcomeAnnouncementSeen(
  eventId: string,
  message: string | null | undefined,
  storage: Storage | null = getDefaultStorage()
): void {
  const hash = hashAnnouncementMessage(message);
  if (!hash || !eventId || !storage) return;
  try {
    storage.setItem(getWelcomeSeenStorageKey(eventId), hash);
  } catch {
    // Ignore storage quota or private browsing write failures
  }
}

export interface ShouldAutoOpenWelcomeParams {
  eventId: string;
  route: AppRoute;
  status: EventStatus;
  isLoaded: boolean;
  welcomeMessage: string | null | undefined;
  isBlockedBySetupMode: boolean;
  isBlockedByAuth: boolean;
  isEventAccessBlocked: boolean;
  isPreviewActive: boolean;
  hasPendingRecap: boolean;
  isAnyOtherModalOpen: boolean;
  storage?: Storage | null;
}

/**
 * Determines whether the Welcome Announcement popup should automatically open
 * when entering an event.
 */
export function shouldAutoOpenWelcomeAnnouncement(
  params: ShouldAutoOpenWelcomeParams
): boolean {
  if (!params.isLoaded) return false;
  if (params.status !== 'active') return false;
  if (params.route !== 'board' && params.route !== 'overview') return false;
  if (!hashAnnouncementMessage(params.welcomeMessage)) return false;
  if (params.isBlockedBySetupMode || params.isBlockedByAuth || params.isEventAccessBlocked) {
    return false;
  }
  if (params.isPreviewActive) return false;
  if (params.hasPendingRecap || params.isAnyOtherModalOpen) return false;
  return !hasSeenWelcomeAnnouncement(params.eventId, params.welcomeMessage, params.storage);
}
