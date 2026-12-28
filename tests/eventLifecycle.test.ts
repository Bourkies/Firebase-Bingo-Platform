import { describe, it, expect } from 'vitest';
import {
  buildDefaultEventConfig,
  buildEventMetaConfigPatch,
  buildEventMetaFromConfig,
  canAccessEventDirectly,
  canViewEventOnHome,
  createEventLifecycleService,
  createInMemoryEventLifecycleStore,
  isEventBoardProtected,
  isEventRecapProtected,
  partitionHomeEvents,
  projectBoardStorage,
  resolveBoardBackgroundImageUrl,
  resolveEventPreviewImage,
  resolveEventRecapUrl,
  resolveFallbackActiveEventId,
  slugifyEventId,
} from '../src/domain/eventLifecycle';
import {
  EventConfigSchema,
  EventMetaSchema,
  EventPrivateConfigSchema,
  type EventMember,
  type EventMeta,
  type UserProfile,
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
  role: EventMember['role'],
  overrides: Partial<EventMember> = {}
): EventMember => ({
  uid: 'discord_100000000000000001',
  discordId: '100000000000000001',
  eventId,
  role,
  teamId: null,
  isCaptain: false,
  adminName: null,
  forceAdminName: false,
  displayName: 'User',
  avatarUrl: null,
  updatedAt: 1000,
  ...overrides,
});

const makeUser = (overrides: Partial<UserProfile> = {}): UserProfile => ({
  uid: 'discord_100000000000000001',
  discordId: '100000000000000001',
  isLegacyAccount: false,
  hasLoggedIn: true,
  isSiteAdmin: false,
  discordUsername: 'user_one',
  discordDisplayName: 'User One',
  discordGuildProfiles: {},
  username: 'user_one',
  displayName: 'User One',
  avatarUrl: 'https://cdn/global.png',
  privilegedViewMode: 'competitor',
  createdForEventId: null,
  createdAt: 1000,
  updatedAt: 1000,
  ...overrides,
});

describe('eventLifecycle pure helpers', () => {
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

    expect(resolveEventPreviewImage({ ...imgs, status: 'draft' })).toBe(imgs.coverImageUrl);
    expect(resolveEventPreviewImage({ ...imgs, status: 'active', setupModeEnabled: true })).toBe(imgs.coverImageUrl);
    expect(resolveEventPreviewImage({ ...imgs, status: 'active', censorTilesBeforeEvent: true })).toBe(imgs.coverImageUrl);
    expect(resolveEventPreviewImage({ ...imgs, status: 'active' })).toBe(imgs.coverImageUrl);

    expect(resolveEventPreviewImage({ ...imgs, coverImageUrl: null, status: 'draft' })).toBeNull();
    expect(resolveEventPreviewImage({ ...imgs, coverImageUrl: null, status: 'active', setupModeEnabled: true })).toBeNull();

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

    expect(resolveEventPreviewImage({ ...imgs, coverImageUrl: null, status: 'active' })).toBe(imgs.boardImageUrl);
    expect(resolveEventPreviewImage({ ...imgs, coverImageUrl: null, status: 'archived' })).toBe(imgs.boardImageUrl);
  });

  it('resolves Board background image URL respecting censorship and private config access', () => {
    const config = {
      boardImageUrl: 'https://img/public.png',
      censoredBoardImageUrl: 'https://img/censored.png',
    };

    // Censored always uses censoredBoardImageUrl (never leaks private/real board)
    expect(
      resolveBoardBackgroundImageUrl({
        config,
        privateBoardImageUrl: 'https://img/secret.png',
        isCensored: true,
        canUsePrivateBoardImage: true,
      })
    ).toBe('https://img/censored.png');

    // Fair-play non-staff Site Admin cannot read private image
    expect(
      resolveBoardBackgroundImageUrl({
        config: { boardImageUrl: null, censoredBoardImageUrl: null },
        privateBoardImageUrl: 'https://img/secret.png',
        isCensored: false,
        canUsePrivateBoardImage: false,
      })
    ).toBeNull();

    // Staff/SetupPage prefers private config image and falls back to public
    expect(
      resolveBoardBackgroundImageUrl({
        config: { boardImageUrl: null, censoredBoardImageUrl: null },
        privateBoardImageUrl: 'https://img/secret.png',
        isCensored: false,
        canUsePrivateBoardImage: true,
      })
    ).toBe('https://img/secret.png');
    expect(
      resolveBoardBackgroundImageUrl({
        config,
        privateBoardImageUrl: null,
        isCensored: false,
        canUsePrivateBoardImage: true,
      })
    ).toBe('https://img/public.png');
  });

  it('builds canonical default config, storage projection, and EventMeta consistently', () => {
    const cfg = buildDefaultEventConfig({
      id: 'ev_proj',
      pageTitle: 'Projection Test',
      boardImageUrl: ' https://img/real.png ',
      censoredBoardImageUrl: 'https://img/censored.png',
      censorTilesBeforeEvent: true,
      createdAt: 100,
      updatedAt: 200,
    });
    expect(EventConfigSchema.parse(cfg).id).toBe('ev_proj');

    const proj = projectBoardStorage({ config: cfg, status: 'active', now: 300 });
    expect(proj.isProtected).toBe(true);
    expect(proj.realBoardImageUrl).toBe('https://img/real.png');
    expect(proj.publicConfig.boardImageUrl).toBeNull();
    expect(proj.privateConfig).toEqual({
      boardImageUrl: 'https://img/real.png',
      boardImageLowResUrl: null,
      rulesUrl: null,
      recapUrl: null,
      updatedAt: 300,
    });
    expect(proj.previewImageUrl).toBe('https://img/censored.png');

    const meta = buildEventMetaFromConfig({
      eventId: 'ev_proj',
      config: cfg,
      existingMeta: makeEvent({ id: 'ev_proj', status: 'archived', isHiddenFromHome: true, isLegacyImport: true, createdAt: 50 }),
      now: 400,
    });
    expect(meta.status).toBe('archived');
    expect(meta.isHiddenFromHome).toBe(true);
    expect(meta.isLegacyImport).toBe(true);
    expect(meta.createdAt).toBe(50);
    expect(meta.previewImageUrl).toBe('https://img/censored.png');
  });

  it('enforces Home visibility and direct-link access rules', () => {
    const draft = makeEvent({ id: 'd', status: 'draft' });
    const setupActive = makeEvent({ id: 's', status: 'active', setupModeEnabled: true });
    const censoredActive = makeEvent({ id: 'c', status: 'active', censorTilesBeforeEvent: true });
    const live = makeEvent({ id: 'l', status: 'active' });
    const archVisible = makeEvent({ id: 'av', status: 'archived', isHiddenFromHome: false });
    const archHidden = makeEvent({ id: 'ah', status: 'archived', isHiddenFromHome: true });

    expect(canViewEventOnHome(draft, null)).toBe(false);
    expect(canViewEventOnHome(setupActive, makeMember('s', 'player'))).toBe(false);
    expect(canViewEventOnHome(censoredActive, null)).toBe(true);
    expect(canViewEventOnHome(live, null)).toBe(true);
    expect(canViewEventOnHome(archVisible, null)).toBe(true);
    expect(canViewEventOnHome(archHidden, null)).toBe(false);

    const mod = makeMember('x', 'event_mod');
    expect(canViewEventOnHome(draft, mod)).toBe(true);
    expect(canViewEventOnHome(setupActive, mod)).toBe(true);
    expect(canViewEventOnHome(archHidden, mod)).toBe(true);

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

    const publicPart = partitionHomeEvents(events, {}, 'draft_pinned');
    expect(publicPart.featuredEvent?.id).toBe('active_new');
    expect(publicPart.activeEvents.map((e) => e.id)).toEqual(['active_old']);
    expect(publicPart.staffOnlyEvents).toEqual([]);
    expect(publicPart.archivedEvents.map((e) => e.id)).toEqual(['arch_pub']);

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

  it('resolves fallback activeEventId deterministically', () => {
    expect(
      resolveFallbackActiveEventId([
        makeEvent({ id: 'arch_hid', status: 'archived', isHiddenFromHome: true, createdAt: 500 }),
        makeEvent({ id: 'arch_vis', status: 'archived', isHiddenFromHome: false, createdAt: 400 }),
        makeEvent({ id: 'act_setup', status: 'active', setupModeEnabled: true, createdAt: 300 }),
        makeEvent({ id: 'act_pub_old', status: 'active', createdAt: 100 }),
        makeEvent({ id: 'act_pub_new', status: 'active', createdAt: 200 }),
      ])
    ).toBe('act_pub_new');

    expect(
      resolveFallbackActiveEventId([
        makeEvent({ id: 'arch_vis', status: 'archived', isHiddenFromHome: false, createdAt: 400 }),
        makeEvent({ id: 'act_setup', status: 'active', setupModeEnabled: true, createdAt: 100 }),
      ])
    ).toBe('act_setup');

    expect(
      resolveFallbackActiveEventId([
        makeEvent({ id: 'draft_1', status: 'draft', createdAt: 500 }),
        makeEvent({ id: 'arch_vis', status: 'archived', isHiddenFromHome: false, createdAt: 200 }),
      ])
    ).toBe('arch_vis');

    expect(
      resolveFallbackActiveEventId([makeEvent({ id: 'only_draft', status: 'draft' })])
    ).toBe('only_draft');

    expect(resolveFallbackActiveEventId([])).toBe('default');
  });

  it('validates EventMeta, EventConfig, and EventPrivateConfig schemas with defaults', () => {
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

describe('createEventLifecycleService (in-memory rule-checking store)', () => {
  it('creates draft events with meta before bundle, deduped admins, and optional active pin', async () => {
    let clock = 5000;
    const store = createInMemoryEventLifecycleStore();
    const svc = createEventLifecycleService(store, () => ++clock);

    const meta = await svc.createEvent({
      id: ' Summer Bingo! ',
      title: 'Summer Bingo',
      organizationName: 'AU Clan',
      description: 'Fun event',
      initialAdmins: [
        { uid: 'discord_100000000000000001', discordId: '100000000000000001', displayName: 'Admin One' },
        { uid: 'discord_100000000000000001', discordId: '100000000000000001', displayName: 'Duplicate' },
      ],
      setAsActive: true,
    });

    expect(meta.id).toBe('summer_bingo');
    expect(meta.status).toBe('draft');
    expect(meta.setupModeEnabled).toBe(true);
    expect(store.state.opLog.slice(0, 2)).toEqual([
      'createEventMeta:summer_bingo',
      'commitInitialEventBundle:summer_bingo',
    ]);
    expect(store.state.configs.get('summer_bingo')?.setupModeEnabled).toBe(true);
    expect(store.state.privateConfigs.get('summer_bingo')?.boardImageUrl).toBeNull();
    expect(store.state.boardTiles.get('summer_bingo')?.tileOrder).toEqual([]);
    expect(store.state.members.size).toBe(1);
    expect(store.state.appRegistry?.activeEventId).toBe('summer_bingo');

    await expect(
      svc.createEvent({ id: 'summer_bingo', title: 'Dup' })
    ).rejects.toThrow(/already exists/i);
    await expect(
      svc.createEvent({ id: '!!!', title: 'Invalid' })
    ).rejects.toThrow(/required/i);
  });

  it('backfills config/private before stripping config/main on active -> draft when private config is missing', async () => {
    const store = createInMemoryEventLifecycleStore({
      events: [makeEvent({ id: 'ev_live', status: 'active' })],
      configs: [
        buildDefaultEventConfig({
          id: 'ev_live',
          boardImageUrl: 'https://img/real_board.png',
          setupModeEnabled: false,
          censorTilesBeforeEvent: false,
        }),
      ],
      // Intentionally omit privateConfigs to simulate pre-ADR-0008 / imported event
    });
    const svc = createEventLifecycleService(store, () => 9000);

    await svc.updateEventLifecycle({ eventId: 'ev_live', status: 'draft' });

    const backfillIdx = store.state.opLog.indexOf('saveEventPrivateConfig:ev_live');
    const stripIdx = store.state.opLog.indexOf('updateEventConfig:ev_live');
    expect(backfillIdx).toBeGreaterThanOrEqual(0);
    expect(backfillIdx).toBeLessThan(stripIdx);
    expect(store.state.privateConfigs.get('ev_live')?.boardImageUrl).toBe('https://img/real_board.png');
    expect(store.state.configs.get('ev_live')?.boardImageUrl).toBeNull();
    expect(store.state.events.get('ev_live')?.status).toBe('draft');
    expect(store.state.events.get('ev_live')?.previewImageUrl).toBeNull();
  });

  it('preserves setup/censor flags on draft -> active and restores boardImageUrl only when unprotected', async () => {
    const store = createInMemoryEventLifecycleStore({
      events: [
        makeEvent({ id: 'ev_setup', status: 'draft', setupModeEnabled: true }),
        makeEvent({ id: 'ev_ready', status: 'draft', setupModeEnabled: false }),
      ],
      configs: [
        buildDefaultEventConfig({ id: 'ev_setup', boardImageUrl: null, setupModeEnabled: true }),
        buildDefaultEventConfig({ id: 'ev_ready', boardImageUrl: null, setupModeEnabled: false }),
      ],
      privateConfigs: [
        { eventId: 'ev_setup', config: { boardImageUrl: 'https://img/setup.png', updatedAt: 1 } },
        { eventId: 'ev_ready', config: { boardImageUrl: 'https://img/ready.png', updatedAt: 1 } },
      ],
    });
    const svc = createEventLifecycleService(store, () => 9000);

    await svc.updateEventLifecycle({ eventId: 'ev_setup', status: 'active' });
    expect(store.state.configs.get('ev_setup')?.setupModeEnabled).toBe(true);
    expect(store.state.configs.get('ev_setup')?.boardImageUrl).toBeNull();
    expect(store.state.events.get('ev_setup')?.previewImageUrl).toBeNull();

    await svc.updateEventLifecycle({ eventId: 'ev_ready', status: 'active' });
    expect(store.state.configs.get('ev_ready')?.boardImageUrl).toBe('https://img/ready.png');
    expect(store.state.events.get('ev_ready')?.previewImageUrl).toBe('https://img/ready.png');
  });

  it('clears setupModeEnabled & censorTilesBeforeEvent and restores boardImageUrl before archiving', async () => {
    const store = createInMemoryEventLifecycleStore({
      events: [
        makeEvent({ id: 'ev_draft', status: 'draft', setupModeEnabled: true }),
        makeEvent({ id: 'ev_censored', status: 'active', censorTilesBeforeEvent: true }),
      ],
      configs: [
        buildDefaultEventConfig({ id: 'ev_draft', boardImageUrl: null, setupModeEnabled: true }),
        buildDefaultEventConfig({
          id: 'ev_censored',
          boardImageUrl: null,
          censoredBoardImageUrl: 'https://img/censor.png',
          censorTilesBeforeEvent: true,
        }),
      ],
      privateConfigs: [
        { eventId: 'ev_draft', config: { boardImageUrl: 'https://img/draft_art.png', updatedAt: 1 } },
        { eventId: 'ev_censored', config: { boardImageUrl: 'https://img/real_art.png', updatedAt: 1 } },
      ],
    });
    const svc = createEventLifecycleService(store, () => 9000);

    await svc.updateEventLifecycle({
      eventId: 'ev_draft',
      status: 'archived',
      isHiddenFromHome: false,
    });

    const draftCfgIdx = store.state.opLog.indexOf('updateEventConfig:ev_draft');
    const draftMetaIdx = store.state.opLog.indexOf('updateEventMeta:ev_draft:archived');
    expect(draftCfgIdx).toBeLessThan(draftMetaIdx);
    expect(store.state.configs.get('ev_draft')?.setupModeEnabled).toBe(false);
    expect(store.state.configs.get('ev_draft')?.censorTilesBeforeEvent).toBe(false);
    expect(store.state.configs.get('ev_draft')?.boardImageUrl).toBe('https://img/draft_art.png');
    expect(store.state.events.get('ev_draft')?.previewImageUrl).toBe('https://img/draft_art.png');

    await svc.updateEventLifecycle({
      eventId: 'ev_censored',
      status: 'archived',
      isHiddenFromHome: true,
    });
    expect(store.state.configs.get('ev_censored')?.censorTilesBeforeEvent).toBe(false);
    expect(store.state.configs.get('ev_censored')?.boardImageUrl).toBe('https://img/real_art.png');
    expect(store.state.events.get('ev_censored')?.isHiddenFromHome).toBe(true);
    expect(store.state.events.get('ev_censored')?.previewImageUrl).toBe('https://img/real_art.png');
  });

  it('toggles isHiddenFromHome on archived events using only the 4 allowed meta keys and zero config writes', async () => {
    const store = createInMemoryEventLifecycleStore({
      events: [makeEvent({ id: 'ev_arch', status: 'archived', isHiddenFromHome: false })],
      configs: [buildDefaultEventConfig({ id: 'ev_arch', boardImageUrl: 'https://img/arch.png' })],
    });
    const svc = createEventLifecycleService(store, () => 9000);

    await svc.updateEventLifecycle({
      eventId: 'ev_arch',
      status: 'archived',
      isHiddenFromHome: true,
    });

    expect(store.state.events.get('ev_arch')?.isHiddenFromHome).toBe(true);
    expect(store.state.opLog).toEqual(['updateEventMeta:ev_arch:archived']);
  });

  it('unarchives EventMeta first before updating config/private on archived -> active and archived -> draft', async () => {
    const store = createInMemoryEventLifecycleStore({
      events: [
        makeEvent({ id: 'ev_a1', status: 'archived', isHiddenFromHome: true }),
        makeEvent({ id: 'ev_a2', status: 'archived', isHiddenFromHome: true }),
      ],
      configs: [
        buildDefaultEventConfig({ id: 'ev_a1', boardImageUrl: 'https://img/a1.png' }),
        buildDefaultEventConfig({ id: 'ev_a2', boardImageUrl: 'https://img/a2.png' }),
      ],
    });
    const svc = createEventLifecycleService(store, () => 9000);

    await svc.updateEventLifecycle({ eventId: 'ev_a1', status: 'active' });
    expect(store.state.opLog.slice(0, 2)).toEqual([
      'updateEventMeta:ev_a1:active',
      'updateEventConfig:ev_a1',
    ]);
    expect(store.state.events.get('ev_a1')?.isHiddenFromHome).toBe(false);

    store.state.opLog.length = 0;
    await svc.updateEventLifecycle({ eventId: 'ev_a2', status: 'draft' });
    expect(store.state.opLog).toEqual([
      'updateEventMeta:ev_a2:draft',
      'saveEventPrivateConfig:ev_a2',
      'updateEventConfig:ev_a2',
    ]);
    expect(store.state.privateConfigs.get('ev_a2')?.boardImageUrl).toBe('https://img/a2.png');
    expect(store.state.configs.get('ev_a2')?.boardImageUrl).toBeNull();
  });

  it('purges all draft subdocuments (including orphaned progress and submissions) and repoints featured activeEventId', async () => {
    const store = createInMemoryEventLifecycleStore({
      appRegistry: {
        activeEventId: 'ev_draft',
        siteTitle: 'My Clan Bingo',
        updatedAt: 100,
      },
      events: [
        makeEvent({ id: 'ev_draft', status: 'draft', createdAt: 500 }),
        makeEvent({ id: 'ev_live', status: 'active', createdAt: 300 }),
        makeEvent({ id: 'ev_other_active', status: 'active', createdAt: 100 }),
      ],
      configs: [buildDefaultEventConfig({ id: 'ev_draft' })],
      privateConfigs: [{ eventId: 'ev_draft', config: { boardImageUrl: 'https://img/x.png', updatedAt: 1 } }],
      boardTiles: [{ eventId: 'ev_draft', tiles: {}, tileOrder: [], version: 2, updatedAt: 1 }],
      boards: [{ id: 'board_1', eventId: 'ev_draft' }],
      teamAccess: [{ teamId: 'team_1', eventId: 'ev_draft' }],
      adjustments: [{ id: 'adj_1', eventId: 'ev_draft' }],
      standingsSummary: [{ eventId: 'ev_draft' }],
      members: [makeMember('ev_draft', 'event_admin')],
      teams: [{ id: 'team_1', eventId: 'ev_draft', name: 'Team 1' }],
      progress: [
        { teamId: 'team_1', eventId: 'ev_draft' },
        { teamId: 'orphan_team', eventId: 'ev_draft' },
      ],
      submissions: [{ id: 'sub_1', eventId: 'ev_draft' }],
    });
    const svc = createEventLifecycleService(store, () => 9000);

    await svc.deleteDraftEvent('ev_draft');

    expect(store.state.opLog).toEqual([
      'purgeDraftSubdocuments:ev_draft',
      'deleteEventMeta:ev_draft',
      'saveAppRegistry:ev_live',
    ]);
    expect(store.state.events.has('ev_draft')).toBe(false);
    expect(store.state.configs.has('ev_draft')).toBe(false);
    expect(store.state.privateConfigs.has('ev_draft')).toBe(false);
    expect(store.state.boardTiles.has('ev_draft')).toBe(false);
    expect(store.state.boards.size).toBe(0);
    expect(store.state.teamAccess.size).toBe(0);
    expect(store.state.adjustments.size).toBe(0);
    expect(store.state.standingsSummary.has('ev_draft')).toBe(false);
    expect(store.state.members.size).toBe(0);
    expect(store.state.teams.size).toBe(0);
    expect(store.state.progress.size).toBe(0);
    expect(store.state.submissions.size).toBe(0);
    expect(store.state.appRegistry).toEqual({
      activeEventId: 'ev_live',
      siteTitle: 'My Clan Bingo',
      updatedAt: 9000,
    });

    // Reject non-draft deletion
    await expect(svc.deleteDraftEvent('ev_live')).rejects.toThrow(/draft/i);
    await expect(svc.deleteDraftEvent('missing')).rejects.toThrow(/does not exist/i);
  });

  it('assigns and removes event staff using guild display name resolution and preserves team fields', async () => {
    const guildUser = makeUser({
      discordGuildProfiles: {
        '999888777666555444': {
          nickname: 'ClanNick',
          avatarUrl: 'https://cdn/guild.png',
        },
      },
    });
    const store = createInMemoryEventLifecycleStore({
      events: [makeEvent({ id: 'ev_1', status: 'active' })],
      configs: [
        buildDefaultEventConfig({
          id: 'ev_1',
          discordGuildId: '999888777666555444',
          displayNamePreference: 'discord',
        }),
      ],
      users: [guildUser, makeUser({ uid: 'legacy_old', discordId: 'legacy_old', isLegacyAccount: true })],
      members: [
        makeMember('ev_1', 'player', {
          uid: guildUser.uid,
          teamId: 'team_alpha',
          isCaptain: true,
          adminName: 'CustomAdmin',
        }),
      ],
    });
    const svc = createEventLifecycleService(store, () => 9000);

    // Existing user preserves teamId/isCaptain/adminName and resolves guild nickname
    const assigned = await svc.assignEventStaff({
      eventId: 'ev_1',
      user: guildUser,
      role: 'event_mod',
    });
    expect(assigned.member).toMatchObject({
      role: 'event_mod',
      teamId: 'team_alpha',
      isCaptain: true,
      adminName: 'CustomAdmin',
      displayName: 'ClanNick',
      avatarUrl: 'https://cdn/guild.png',
    });

    // Removing staff demotes team member to player instead of deleting
    expect(await svc.removeEventStaff('ev_1', guildUser.uid)).toBe('demoted');
    expect(store.state.members.get(`ev_1::${guildUser.uid}`)?.role).toBe('player');

    // Pre-register new staff by snowflake in one call
    const preReg = await svc.assignEventStaff({
      eventId: 'ev_1',
      discordId: '200000000000000002',
      role: 'event_admin',
    });
    expect(preReg.user.hasLoggedIn).toBe(false);
    expect(preReg.member.role).toBe('event_admin');

    // Removing teamless staff deletes member doc
    expect(await svc.removeEventStaff('ev_1', preReg.user.uid)).toBe('deleted');
    expect(store.state.members.has(`ev_1::${preReg.user.uid}`)).toBe(false);
    expect(await svc.removeEventStaff('ev_1', preReg.user.uid)).toBe('not_found');

    // Reject legacy accounts and invalid snowflakes
    await expect(
      svc.assignEventStaff({
        eventId: 'ev_1',
        user: store.state.users.get('legacy_old')!,
        role: 'event_admin',
      })
    ).rejects.toThrow(/legacy/i);
    await expect(
      svc.assignEventStaff({
        eventId: 'ev_1',
        discordId: 'not-a-snowflake',
        role: 'event_mod',
      })
    ).rejects.toThrow(/snowflake/i);
  });

  it('enforces self-protection and legacy-account guards on setUserSiteAdmin and updates site settings', async () => {
    const actor = makeUser({ uid: 'discord_100000000000000001', isSiteAdmin: true });
    const other = makeUser({ uid: 'discord_200000000000000002', discordId: '200000000000000002', isSiteAdmin: false });
    const legacy = makeUser({ uid: 'legacy_bob', discordId: 'legacy_bob', isLegacyAccount: true });
    const store = createInMemoryEventLifecycleStore({
      users: [actor, other, legacy],
      appRegistry: { activeEventId: 'ev_1', siteTitle: 'Old Title', updatedAt: 1 },
    });
    const svc = createEventLifecycleService(store, () => 9000);

    await expect(
      svc.setUserSiteAdmin({ actorUid: actor.uid, targetUser: actor, isSiteAdmin: false })
    ).rejects.toThrow(/own Site Admin/i);
    await expect(
      svc.setUserSiteAdmin({ actorUid: actor.uid, targetUser: legacy, isSiteAdmin: true })
    ).rejects.toThrow(/legacy/i);

    await svc.setUserSiteAdmin({ actorUid: actor.uid, targetUser: other, isSiteAdmin: true });
    expect(store.state.users.get(other.uid)?.isSiteAdmin).toBe(true);

    await svc.updateSiteSettings({ siteTitle: '  New Clan Bingo  ' });
    expect(store.state.appRegistry).toEqual({
      activeEventId: 'ev_1',
      siteTitle: 'New Clan Bingo',
      updatedAt: 9000,
    });
  });

  it('protects rulesUrl in config/private when draft, setup, or censored unless showRulesWhenCensored is true', async () => {
    const rulesUrl = 'https://docs.google.com/document/d/rules123/edit';
    const baseCfg = buildDefaultEventConfig({
      id: 'ev_rules',
      pageTitle: 'Rules Test',
      rulesUrl,
      rulesLabel: 'Event Rules',
      censorTilesBeforeEvent: true,
      showRulesWhenCensored: false,
      createdAt: 10,
      updatedAt: 20,
    });

    // Censored + showRulesWhenCensored=false strips rulesUrl from config/main
    const hiddenProj = projectBoardStorage({ config: baseCfg, status: 'active', now: 30 });
    expect(hiddenProj.isRulesProtected).toBe(true);
    expect(hiddenProj.publicConfig.rulesUrl).toBeNull();
    expect(hiddenProj.privateConfig.rulesUrl).toBe(rulesUrl);

    // Censored + showRulesWhenCensored=true keeps rulesUrl in config/main
    const visibleCensoredProj = projectBoardStorage({
      config: { ...baseCfg, showRulesWhenCensored: true },
      status: 'active',
      now: 40,
    });
    expect(visibleCensoredProj.isRulesProtected).toBe(false);
    expect(visibleCensoredProj.publicConfig.rulesUrl).toBe(rulesUrl);

    // Draft always protects rulesUrl even if showRulesWhenCensored=true
    const draftProj = projectBoardStorage({
      config: { ...baseCfg, showRulesWhenCensored: true },
      status: 'draft',
      now: 50,
    });
    expect(draftProj.isRulesProtected).toBe(true);
    expect(draftProj.publicConfig.rulesUrl).toBeNull();
    expect(draftProj.privateConfig.rulesUrl).toBe(rulesUrl);

    // Active -> Draft backfills config/private before stripping config/main; Draft -> Archived restores rulesUrl
    const liveCfg = buildDefaultEventConfig({
      id: 'ev_live_rules',
      rulesUrl,
      censorTilesBeforeEvent: false,
      setupModeEnabled: false,
      createdAt: 10,
      updatedAt: 20,
    });
    const store = createInMemoryEventLifecycleStore({
      events: [makeEvent({ id: 'ev_live_rules', status: 'active' })],
      configs: [liveCfg],
    });
    const svc = createEventLifecycleService(store, () => 500);

    await svc.updateEventLifecycle({ eventId: 'ev_live_rules', status: 'draft' });
    expect(store.state.privateConfigs.get('ev_live_rules')?.rulesUrl).toBe(rulesUrl);
    expect(store.state.configs.get('ev_live_rules')?.rulesUrl).toBeNull();

    await svc.updateEventLifecycle({ eventId: 'ev_live_rules', status: 'archived' });
    expect(store.state.configs.get('ev_live_rules')?.rulesUrl).toBe(rulesUrl);

    // Rule 6: existing live config docs omitting rulesUrl/rulesLabel/showRulesWhenCensored parse cleanly
    const legacyParsed = EventConfigSchema.parse({ id: 'legacy_ev', pageTitle: 'Old Event' });
    expect(legacyParsed.rulesUrl).toBeNull();
    expect(legacyParsed.rulesLabel).toBeNull();
    expect(legacyParsed.showRulesWhenCensored).toBe(false);
    expect(legacyParsed.recapUrl).toBeNull();
    expect(legacyParsed.recapLabel).toBeNull();
    expect(legacyParsed.recapVisibility).toBe('archived_only');
    expect(legacyParsed.visibilityConfig).toBeUndefined();
  });

  it('protects recapUrl according to recapVisibility and un-strips on archive when not staff_only', async () => {
    const recapUrl = 'https://docs.google.com/presentation/d/recap123/edit';
    expect(
      isEventRecapProtected({ status: 'active', recapVisibility: 'archived_only' })
    ).toBe(true);
    expect(
      isEventRecapProtected({ status: 'archived', recapVisibility: 'archived_only' })
    ).toBe(false);
    expect(
      isEventRecapProtected({ status: 'archived', recapVisibility: 'staff_only' })
    ).toBe(true);
    expect(
      isEventRecapProtected({ status: 'active', recapVisibility: 'always' })
    ).toBe(false);

    expect(
      resolveEventRecapUrl({
        config: { recapUrl: null },
        privateRecapUrl: recapUrl,
        isRecapProtected: true,
        canUsePrivateRecap: true,
      })
    ).toBe(recapUrl);
    expect(
      resolveEventRecapUrl({
        config: { recapUrl },
        privateRecapUrl: null,
        isRecapProtected: true,
        canUsePrivateRecap: false,
      })
    ).toBeNull();

    const store = createInMemoryEventLifecycleStore({
      events: [makeEvent({ id: 'ev_recap', status: 'active' })],
      configs: [
        buildDefaultEventConfig({
          id: 'ev_recap',
          recapUrl,
          recapVisibility: 'archived_only',
        }),
      ],
    });
    const svc = createEventLifecycleService(store, () => 800);

    // Project hides archived_only recapUrl from public config while active
    const activeProj = projectBoardStorage({
      config: store.state.configs.get('ev_recap')!,
      status: 'active',
    });
    expect(activeProj.publicConfig.recapUrl).toBeNull();
    expect(activeProj.privateConfig.recapUrl).toBe(recapUrl);

    // Archiving restores recapUrl onto config/main automatically
    await svc.updateEventLifecycle({ eventId: 'ev_recap', status: 'archived' });
    expect(store.state.configs.get('ev_recap')?.recapUrl).toBe(recapUrl);
  });

  it('buildEventMetaConfigPatch produces the 11 synced fields matching buildEventMetaFromConfig', () => {
    const cfg = buildDefaultEventConfig({
      id: 'ev_patch',
      pageTitle: 'Summer Race',
      organizationName: 'AU OSRS',
      description: 'Multi-board event',
      coverImageUrl: 'https://img/cover.png',
      censoredBoardImageUrl: 'https://img/censored.png',
      boardImageUrl: 'https://img/real.png',
      setupModeEnabled: false,
      censorTilesBeforeEvent: true,
      enableOverviewPage: false,
      startTime: 10000,
      endTime: 20000,
    });
    const existing = makeEvent({
      id: 'ev_patch',
      title: 'Old Title',
      organizationName: 'Old Clan',
      status: 'active',
      createdAt: 500,
    });
    const patch = buildEventMetaConfigPatch({
      config: cfg,
      status: 'active',
      existingMeta: existing,
      now: 9999,
    });

    expect(Object.keys(patch).sort()).toEqual([
      'censorTilesBeforeEvent',
      'coverImageUrl',
      'description',
      'enableOverviewPage',
      'endTime',
      'organizationName',
      'previewImageUrl',
      'recapLabel',
      'recapUrl',
      'setupModeEnabled',
      'startTime',
      'title',
      'updatedAt',
    ]);
    expect(patch).toEqual({
      title: 'Summer Race',
      organizationName: 'AU OSRS',
      description: 'Multi-board event',
      coverImageUrl: 'https://img/cover.png',
      previewImageUrl: 'https://img/cover.png',
      setupModeEnabled: false,
      censorTilesBeforeEvent: true,
      enableOverviewPage: false,
      startTime: 10000,
      endTime: 20000,
      recapUrl: null,
      recapLabel: null,
      updatedAt: 9999,
    });

    const fullMeta = buildEventMetaFromConfig({
      eventId: 'ev_patch',
      config: cfg,
      existingMeta: existing,
      now: 9999,
    });
    for (const [key, value] of Object.entries(patch)) {
      expect(fullMeta[key as keyof EventMeta]).toEqual(value);
    }
  });

  it('updateEventLifecycle handles missing-config fallback and 4-key archived updates cleanly', async () => {
    const store = createInMemoryEventLifecycleStore({
      events: [
        makeEvent({
          id: 'ev_noconfig',
          status: 'active',
          setupModeEnabled: false,
          censorTilesBeforeEvent: false,
          coverImageUrl: 'https://img/cover.png',
        }),
      ],
      privateConfigs: [
        {
          eventId: 'ev_noconfig',
          config: {
            boardImageUrl: 'https://img/real.png',
            boardImageLowResUrl: null,
            rulesUrl: 'https://docs.google.com/document/d/r',
            recapUrl: 'https://docs.google.com/presentation/d/p',
            updatedAt: 100,
          },
        },
      ],
    });
    const svc = createEventLifecycleService(store, () => 2000);

    await svc.updateEventLifecycle({ eventId: 'ev_noconfig', status: 'draft' });
    expect(store.state.events.get('ev_noconfig')?.status).toBe('draft');
    expect(store.state.privateConfigs.get('ev_noconfig')?.boardImageUrl).toBe('https://img/real.png');

    await svc.updateEventLifecycle({
      eventId: 'ev_noconfig',
      status: 'archived',
      isHiddenFromHome: false,
    });
    expect(store.state.events.get('ev_noconfig')?.status).toBe('archived');
    expect(store.state.events.get('ev_noconfig')?.isHiddenFromHome).toBe(false);

    // Archived -> archived only passes the 4 allowed keys (enforced by in-memory store)
    await svc.updateEventLifecycle({
      eventId: 'ev_noconfig',
      status: 'archived',
      isHiddenFromHome: true,
    });
    expect(store.state.events.get('ev_noconfig')?.isHiddenFromHome).toBe(true);

    // Archived -> active unarchives first and works with missing config
    await svc.updateEventLifecycle({ eventId: 'ev_noconfig', status: 'active' });
    expect(store.state.events.get('ev_noconfig')?.status).toBe('active');
    expect(store.state.events.get('ev_noconfig')?.isHiddenFromHome).toBe(false);
  });

  it('assignEventStaff resolves uid cache misses via store, falls back to member snapshot, and supports archived events (ADR-0008)', async () => {
    const guildUser = makeUser({
      uid: 'discord_100000000000000001',
      discordId: '100000000000000001',
      discordGuildProfiles: {
        g_99: { nickname: 'ArchivedGuildNick', avatarUrl: 'https://cdn/arch-g.png' },
      },
    });
    const orphanMember = makeMember('ev_arch', 'event_mod', {
      uid: 'discord_300000000000000003',
      discordId: '300000000000000003',
      displayName: 'OrphanStaff',
      adminName: 'OrphanStaff',
      teamId: 'team_1',
    });

    const store = createInMemoryEventLifecycleStore({
      events: [makeEvent({ id: 'ev_arch', status: 'archived', isHiddenFromHome: false })],
      configs: [
        buildDefaultEventConfig({
          id: 'ev_arch',
          discordGuildId: 'g_99',
          displayNamePreference: 'discord',
        }),
      ],
      users: [guildUser],
      members: [
        makeMember('ev_arch', 'player', {
          uid: guildUser.uid,
          teamId: 'team_1',
          isCaptain: true,
        }),
        orphanMember,
      ],
    });
    const svc = createEventLifecycleService(store, () => 9500);

    // 1. Resolves real UserProfile from store even on an archived event
    const resolved = await svc.assignEventStaff({
      eventId: 'ev_arch',
      uid: guildUser.uid,
      role: 'event_admin',
    });
    expect(resolved.user.uid).toBe(guildUser.uid);
    expect(resolved.member).toMatchObject({
      role: 'event_admin',
      teamId: 'team_1',
      isCaptain: true,
      displayName: 'ArchivedGuildNick',
      avatarUrl: 'https://cdn/arch-g.png',
    });

    // 2. Falls back to existing member when global user doc is absent
    const fallbackAssigned = await svc.assignEventStaff({
      eventId: 'ev_arch',
      uid: orphanMember.uid,
      fallbackMember: orphanMember,
      role: 'event_admin',
    });
    expect(fallbackAssigned.member).toMatchObject({
      role: 'event_admin',
      teamId: 'team_1',
      displayName: 'OrphanStaff',
    });

    // 3. Rejects legacy accounts
    await expect(
      svc.assignEventStaff({
        eventId: 'ev_arch',
        uid: 'legacy_old_staff',
        fallbackMember: makeMember('ev_arch', 'player', {
          uid: 'legacy_old_staff',
          discordId: 'legacy_old_staff',
          displayName: 'OldLegacy',
        }),
        role: 'event_mod',
      })
    ).rejects.toThrow(/legacy/i);
  });

  it('publishes recap metadata to EventMeta on archive and lets admins update presentation while archived', async () => {
    const slidesUrl = 'https://docs.google.com/presentation/d/abc123/edit';
    const store = createInMemoryEventLifecycleStore({
      events: [makeEvent({ id: 'ev_recap_arch', status: 'active' })],
      configs: [
        buildDefaultEventConfig({
          id: 'ev_recap_arch',
          recapUrl: null,
          recapLabel: 'Closing Slides',
          recapVisibility: 'archived_only',
        }),
      ],
      privateConfigs: [
        {
          eventId: 'ev_recap_arch',
          config: {
            boardImageUrl: 'https://img/board.png',
            boardImageLowResUrl: null,
            rulesUrl: null,
            recapUrl: slidesUrl,
            updatedAt: 100,
          },
        },
      ],
    });
    const svc = createEventLifecycleService(store, () => 2000);

    // Archiving publishes archived_only recap onto EventMeta
    await svc.updateEventLifecycle({ eventId: 'ev_recap_arch', status: 'archived' });
    expect(store.state.events.get('ev_recap_arch')?.recapUrl).toBe(slidesUrl);
    expect(store.state.events.get('ev_recap_arch')?.recapLabel).toBe('Closing Slides');

    // Updating presentation while archived works with narrow allowed keys only
    const updatedSlidesUrl = 'https://docs.google.com/presentation/d/xyz789/edit';
    await svc.updateArchivedEventRecap({
      eventId: 'ev_recap_arch',
      recapUrl: updatedSlidesUrl,
      recapLabel: 'Final Recap',
      recapVisibility: 'archived_only',
    });
    expect(store.state.configs.get('ev_recap_arch')?.recapUrl).toBe(updatedSlidesUrl);
    expect(store.state.privateConfigs.get('ev_recap_arch')?.recapUrl).toBe(updatedSlidesUrl);
    expect(store.state.events.get('ev_recap_arch')?.recapUrl).toBe(updatedSlidesUrl);
    expect(store.state.events.get('ev_recap_arch')?.recapLabel).toBe('Final Recap');

    // Switching visibility to staff_only keeps private URL but clears public EventMeta & config/main
    await svc.updateArchivedEventRecap({
      eventId: 'ev_recap_arch',
      recapUrl: updatedSlidesUrl,
      recapLabel: 'Staff Deck',
      recapVisibility: 'staff_only',
    });
    expect(store.state.privateConfigs.get('ev_recap_arch')?.recapUrl).toBe(updatedSlidesUrl);
    expect(store.state.configs.get('ev_recap_arch')?.recapUrl).toBeNull();
    expect(store.state.events.get('ev_recap_arch')?.recapUrl).toBeNull();
    expect(store.state.events.get('ev_recap_arch')?.recapLabel).toBeNull();

    // Back to archived_only then unarchive clears public EventMeta.recapUrl again
    await svc.updateArchivedEventRecap({
      eventId: 'ev_recap_arch',
      recapUrl: updatedSlidesUrl,
      recapLabel: 'Final Recap',
      recapVisibility: 'archived_only',
    });
    await svc.updateEventLifecycle({ eventId: 'ev_recap_arch', status: 'active' });
    expect(store.state.events.get('ev_recap_arch')?.recapUrl).toBeNull();
    expect(store.state.events.get('ev_recap_arch')?.recapLabel).toBeNull();
    expect(store.state.privateConfigs.get('ev_recap_arch')?.recapUrl).toBe(updatedSlidesUrl);
  });
});
