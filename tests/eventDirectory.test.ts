import { describe, it, expect } from 'vitest';
import {
  canAccessEventDirectly,
  canViewEventOnHome,
  isEventBoardProtected,
  partitionHomeEvents,
  resolveEventPreviewImage,
  slugifyEventId,
} from '../src/domain/eventDirectory';
import {
  EventConfigSchema,
  EventMetaSchema,
  EventPrivateConfigSchema,
  type EventMember,
  type EventMeta,
} from '../src/types';

const makeEvent = (overrides: Partial<EventMeta> = {}): EventMeta => ({
  id: 'ev_1',
  title: 'Event 1',
  organizationName: 'Clan',
  description: 'A great bingo',
  coverImageUrl: null,
  previewImageUrl: null,
  status: 'active',
  setupModeEnabled: false,
  censorTilesBeforeEvent: false,
  enableOverviewPage: true,
  isHiddenFromHome: false,
  isLegacyImport: false,
  startTime: null,
  endTime: null,
  createdAt: 1000,
  updatedAt: 1000,
  ...overrides,
});

const makeMember = (
  eventId: string,
  role: EventMember['role']
): EventMember => ({
  uid: 'discord_1',
  discordId: '1',
  eventId,
  role,
  teamId: null,
  isCaptain: false,
  adminName: null,
  forceAdminName: false,
  displayName: 'User',
  avatarUrl: null,
  updatedAt: 1000,
});

describe('eventDirectory domain module', () => {
  it('slugifies event IDs cleanly', () => {
    expect(slugifyEventId(' Summer Clan Bingo 2026! ')).toBe('summer_clan_bingo_2026');
    expect(slugifyEventId('__au-2025__')).toBe('au-2025');
  });

  it('detects spoiler-protected boards accurately', () => {
    expect(isEventBoardProtected({ status: 'draft', setupModeEnabled: false, censorTilesBeforeEvent: false })).toBe(true);
    expect(isEventBoardProtected({ status: 'active', setupModeEnabled: true, censorTilesBeforeEvent: false })).toBe(true);
    expect(isEventBoardProtected({ status: 'active', setupModeEnabled: false, censorTilesBeforeEvent: true })).toBe(true);
    expect(isEventBoardProtected({ status: 'active', setupModeEnabled: false, censorTilesBeforeEvent: false })).toBe(false);
    expect(isEventBoardProtected({ status: 'archived', setupModeEnabled: false, censorTilesBeforeEvent: false })).toBe(false);
  });

  it('resolves Home preview image with strict spoiler-safe priority', () => {
    const imgs = {
      coverImageUrl: 'https://img/cover.png',
      censoredBoardImageUrl: 'https://img/censored.png',
      boardImageUrl: 'https://img/real.png',
    };

    // Cover image always wins in every mode
    expect(resolveEventPreviewImage({ ...imgs, status: 'draft' })).toBe(imgs.coverImageUrl);
    expect(resolveEventPreviewImage({ ...imgs, status: 'active', setupModeEnabled: true })).toBe(imgs.coverImageUrl);
    expect(resolveEventPreviewImage({ ...imgs, status: 'active', censorTilesBeforeEvent: true })).toBe(imgs.coverImageUrl);
    expect(resolveEventPreviewImage({ ...imgs, status: 'active' })).toBe(imgs.coverImageUrl);

    // Without cover image: draft & setup return null (never leak boardImageUrl or censored)
    expect(resolveEventPreviewImage({ ...imgs, coverImageUrl: null, status: 'draft' })).toBeNull();
    expect(resolveEventPreviewImage({ ...imgs, coverImageUrl: null, status: 'active', setupModeEnabled: true })).toBeNull();

    // Censor mode without cover image: uses censoredBoardImageUrl or null (never real board)
    expect(
      resolveEventPreviewImage({
        ...imgs,
        coverImageUrl: null,
        status: 'active',
        censorTilesBeforeEvent: true,
      })
    ).toBe(imgs.censoredBoardImageUrl);
    expect(
      resolveEventPreviewImage({
        coverImageUrl: null,
        censoredBoardImageUrl: null,
        boardImageUrl: imgs.boardImageUrl,
        status: 'active',
        censorTilesBeforeEvent: true,
      })
    ).toBeNull();

    // Active / archived uncensored without cover image: uses real boardImageUrl
    expect(resolveEventPreviewImage({ ...imgs, coverImageUrl: null, status: 'active' })).toBe(imgs.boardImageUrl);
    expect(resolveEventPreviewImage({ ...imgs, coverImageUrl: null, status: 'archived' })).toBe(imgs.boardImageUrl);
  });

  it('enforces Home visibility and direct-link access rules', () => {
    const draft = makeEvent({ id: 'd', status: 'draft' });
    const setupActive = makeEvent({ id: 's', status: 'active', setupModeEnabled: true });
    const censoredActive = makeEvent({ id: 'c', status: 'active', censorTilesBeforeEvent: true });
    const live = makeEvent({ id: 'l', status: 'active' });
    const archVisible = makeEvent({ id: 'av', status: 'archived', isHiddenFromHome: false });
    const archHidden = makeEvent({ id: 'ah', status: 'archived', isHiddenFromHome: true });

    // Regular player / spectator
    expect(canViewEventOnHome(draft, null)).toBe(false);
    expect(canViewEventOnHome(setupActive, makeMember('s', 'player'))).toBe(false);
    expect(canViewEventOnHome(censoredActive, null)).toBe(true);
    expect(canViewEventOnHome(live, null)).toBe(true);
    expect(canViewEventOnHome(archVisible, null)).toBe(true);
    expect(canViewEventOnHome(archHidden, null)).toBe(false);

    // Event staff sees all
    const mod = makeMember('x', 'event_mod');
    expect(canViewEventOnHome(draft, mod)).toBe(true);
    expect(canViewEventOnHome(setupActive, mod)).toBe(true);
    expect(canViewEventOnHome(archHidden, mod)).toBe(true);

    // Direct access gates
    expect(canAccessEventDirectly(draft, null)).toEqual({ allowed: false, reason: 'draft' });
    expect(canAccessEventDirectly(archHidden, null)).toEqual({ allowed: false, reason: 'hidden_archived' });
    expect(canAccessEventDirectly(archHidden, mod)).toEqual({ allowed: true, reason: null });
    expect(canAccessEventDirectly(archVisible, null)).toEqual({ allowed: true, reason: null });
  });

  it('partitions Home events and falls back Featured Event cleanly', () => {
    const events = [
      makeEvent({ id: 'draft_pinned', status: 'draft', createdAt: 5000 }),
      makeEvent({ id: 'active_new', status: 'active', createdAt: 4000 }),
      makeEvent({ id: 'active_old', status: 'active', createdAt: 3000 }),
      makeEvent({ id: 'arch_pub', status: 'archived', isHiddenFromHome: false, createdAt: 2000 }),
      makeEvent({ id: 'arch_hid', status: 'archived', isHiddenFromHome: true, createdAt: 1000 }),
    ];

    // Non-staff: pinned draft falls back to newest active event
    const publicPart = partitionHomeEvents(events, {}, 'draft_pinned');
    expect(publicPart.featuredEvent?.id).toBe('active_new');
    expect(publicPart.activeEvents.map((e) => e.id)).toEqual(['active_old']);
    expect(publicPart.staffOnlyEvents).toEqual([]);
    expect(publicPart.archivedEvents.map((e) => e.id)).toEqual(['arch_pub']);

    // Event admin on draft & hidden archived sees them in staffOnlyEvents
    const staffPart = partitionHomeEvents(
      events,
      {
        draft_pinned: makeMember('draft_pinned', 'event_admin'),
        arch_hid: makeMember('arch_hid', 'event_admin'),
      },
      'draft_pinned'
    );
    expect(staffPart.featuredEvent?.id).toBe('active_new');
    expect(staffPart.staffOnlyEvents.map((e) => e.id)).toEqual(['draft_pinned', 'arch_hid']);
  });

  it('validates new EventMeta, EventConfig, and EventPrivateConfig schemas with defaults', () => {
    const meta = EventMetaSchema.parse({ id: 'legacy_ev' });
    expect(meta.description).toBeNull();
    expect(meta.coverImageUrl).toBeNull();
    expect(meta.previewImageUrl).toBeNull();
    expect(meta.setupModeEnabled).toBe(false);
    expect(meta.censorTilesBeforeEvent).toBe(false);
    expect(meta.enableOverviewPage).toBe(true);
    expect(meta.isHiddenFromHome).toBe(false);

    const cfg = EventConfigSchema.parse({ id: 'legacy_ev' });
    expect(cfg.description).toBeNull();
    expect(cfg.coverImageUrl).toBeNull();
    expect(cfg.censoredBoardImageUrl).toBeNull();

    const priv = EventPrivateConfigSchema.parse({ boardImageUrl: 'https://img/secret.png' });
    expect(priv.boardImageUrl).toBe('https://img/secret.png');
  });
});
