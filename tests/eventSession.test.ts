import { describe, it, expect, vi } from 'vitest';
import {
  createInMemoryEventSessionGateway,
  resolveEventSubscriptionScope,
} from '../src/domain/eventSession';
import { createEventStore } from '../src/stores/eventStore';
import { createTeamStore } from '../src/stores/teamStore';
import { buildDefaultEventConfig, resolveEventRulesUrl } from '../src/domain/eventLifecycle';
import type {
  EventMember,
  EventMeta,
  PackedTilesDoc,
  TeamDefinition,
  TeamProgress,
  UserProfile,
} from '../src/types';

function makeEventMeta(overrides: Partial<EventMeta> = {}): EventMeta {
  return {
    id: 'ev_a',
    title: 'Alpha Bingo',
    organizationName: 'Alpha Clan',
    description: null,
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
  };
}

function makeTilesDoc(tileId: string): PackedTilesDoc {
  return {
    tileOrder: [tileId],
    tiles: {
      [tileId]: {
        id: tileId,
        name: `Tile ${tileId}`,
        description: '',
        points: 10,
        category: 'PvM',
        shape: 'rectangle',
        bounds: { x: 0, y: 0, width: 100, height: 100, rotation: 0 },
        prerequisites: [],
      },
    },
    updatedAt: 1000,
  };
}

function makeTeam(id: string, name: string): TeamDefinition {
  return {
    id,
    name,
    color: '#ffffff',
    primaryColor: '#ffffff',
    secondaryColor: '#000000',
    memberIds: [],
    createdAt: 1000,
    updatedAt: 1000,
  };
}

function makeProgress(teamId: string): TeamProgress {
  return {
    teamId,
    tileStates: {},
    totalPoints: 25,
    completedCount: 1,
    verifiedCount: 1,
    updatedAt: 1000,
  };
}

describe('EventStore & TeamStore via EventSessionGateway Seam', () => {
  it('settles registry and events flags on both snapshots and errors', () => {
    const gateway = createInMemoryEventSessionGateway();
    const store = createEventStore(gateway);

    const unsub = store.getState().subscribeEventRegistry();
    expect(store.getState().isRegistrySettled).toBe(false);
    expect(store.getState().isEventsSettled).toBe(false);

    gateway.emitAppRegistryError(new Error('offline'));
    expect(store.getState().isRegistrySettled).toBe(true);
    expect(store.getState().isEventsSettled).toBe(false);

    gateway.emitEventsError(new Error('offline'));
    expect(store.getState().isEventsSettled).toBe(true);

    unsub();
    expect(gateway.getListenerCounts().appRegistry).toBe(0);
    expect(gateway.getListenerCounts().events).toBe(0);
  });

  it('auto-selects featured event before user chooses, and respects switchEvent afterwards', () => {
    const gateway = createInMemoryEventSessionGateway();
    const store = createEventStore(gateway);
    const unsub = store.getState().subscribeEventRegistry();

    gateway.emitAppRegistry({ activeEventId: 'ev_featured', siteTitle: 'Clan Hub' });
    expect(store.getState().siteTitle).toBe('Clan Hub');
    expect(store.getState().defaultSiteEventId).toBe('ev_featured');
    expect(store.getState().eventId).toBe('ev_featured');
    expect(store.getState().hasUserSelectedEvent).toBe(false);

    // User manually switches to another event
    store.getState().switchEvent('ev_manual');
    expect(store.getState().hasUserSelectedEvent).toBe(true);
    expect(store.getState().eventId).toBe('ev_manual');

    // Registry updates should NOT hijack the user's explicit selection
    gateway.emitAppRegistry({ activeEventId: 'ev_new_featured', siteTitle: 'Clan Hub 2' });
    expect(store.getState().defaultSiteEventId).toBe('ev_new_featured');
    expect(store.getState().eventId).toBe('ev_manual');

    unsub();
  });

  it('suppresses registry auto-select when shouldSuppressAutoSelect returns true', () => {
    const gateway = createInMemoryEventSessionGateway();
    const store = createEventStore(gateway, { shouldSuppressAutoSelect: () => true });
    const unsub = store.getState().subscribeEventRegistry();

    gateway.emitAppRegistry({ activeEventId: 'ev_featured', siteTitle: 'Site' });
    gateway.emitEvents([makeEventMeta({ id: 'ev_featured' })]);
    expect(store.getState().eventId).toBe('default');
    expect(store.getState().isRegistrySettled).toBe(true);
    expect(store.getState().isEventsSettled).toBe(true);

    unsub();
  });

  it('resets config on switchEvent and rejects stale Event A snapshots & errors across split subscriptions', () => {
    const onConnectionChange = vi.fn();
    const gateway = createInMemoryEventSessionGateway();
    const eventStore = createEventStore(gateway, { onConnectionChange });
    const teamStore = createTeamStore(gateway);

    expect('subscribeToEvent' in eventStore.getState()).toBe(false);
    expect('subscribeToTeams' in teamStore.getState()).toBe(false);

    const unsubReg = eventStore.getState().subscribeEventRegistry();
    gateway.emitEvents([
      makeEventMeta({ id: 'ev_a', title: 'Alpha Bingo', organizationName: 'Alpha' }),
      makeEventMeta({ id: 'ev_b', title: 'Beta Bingo', organizationName: 'Beta' }),
    ]);

    // Subscribe to Event A (intentionally delay unsubA to simulate an in-flight snapshot race)
    eventStore.getState().switchEvent('ev_a');
    const unsubConfigA = eventStore.getState().subscribeEventConfigOnly('ev_a');
    const unsubTilesA = eventStore.getState().subscribeBoardTilesOnly('ev_a');
    const unsubPrivA = eventStore.getState().subscribePrivateConfig('ev_a');
    const unsubTeamsA = teamStore.getState().subscribeTeamsList('ev_a');
    const unsubProgA = teamStore.getState().subscribeTeamProgress('ev_a');

    gateway.emitEventConfig('ev_a', buildDefaultEventConfig({ id: 'ev_a', pageTitle: 'Alpha Live' }));
    gateway.emitBoardTiles('ev_a', makeTilesDoc('t_a'));
    gateway.emitEventPrivateConfig('ev_a', { boardImageUrl: 'https://img/a.png', updatedAt: 1 });
    gateway.emitTeams('ev_a', [makeTeam('team_a', 'Team A')]);
    gateway.emitTeamProgress('ev_a', [makeProgress('team_a')]);
    expect(eventStore.getState().isLoaded).toBe(true);
    expect(eventStore.getState().isInitialized).toBe(true);
    expect(eventStore.getState().privateBoardImageUrl).toBe('https://img/a.png');
    expect(teamStore.getState().teams.team_a?.name).toBe('Team A');

    onConnectionChange.mockClear();

    // Rapid switch to Event B before Event A's old React effect cleanup runs
    eventStore.getState().switchEvent('ev_b');
    expect(eventStore.getState().config.pageTitle).toBe('Beta Bingo');
    expect(eventStore.getState().config.organizationName).toBe('Beta');
    expect(eventStore.getState().isLoaded).toBe(false);
    expect(eventStore.getState().isInitialized).toBe(false);
    expect(eventStore.getState().privateBoardImageUrl).toBeNull();

    const unsubConfigB = eventStore.getState().subscribeEventConfigOnly('ev_b');
    const unsubTilesB = eventStore.getState().subscribeBoardTilesOnly('ev_b');
    const unsubPrivB = eventStore.getState().subscribePrivateConfig('ev_b');
    const unsubTeamsB = teamStore.getState().subscribeTeamsList('ev_b');
    const unsubProgB = teamStore.getState().subscribeTeamProgress('ev_b');

    // Emit stale Event A updates & errors while Event B is active
    gateway.emitEventConfig('ev_a', buildDefaultEventConfig({ id: 'ev_a', pageTitle: 'STALE A' }));
    gateway.emitEventConfigError('ev_a', new Error('stale err'));
    gateway.emitBoardTiles('ev_a', makeTilesDoc('t_stale'));
    gateway.emitEventPrivateConfig('ev_a', { boardImageUrl: 'https://img/stale.png', updatedAt: 2 });
    gateway.emitTeams('ev_a', [makeTeam('team_stale', 'Stale Team')]);
    gateway.emitTeamProgress('ev_a', [makeProgress('team_stale')]);

    expect(eventStore.getState().config.pageTitle).toBe('Beta Bingo');
    expect(eventStore.getState().tiles).toEqual({});
    expect(eventStore.getState().privateBoardImageUrl).toBeNull();
    expect(eventStore.getState().isLoaded).toBe(false);
    expect(onConnectionChange).not.toHaveBeenCalled();
    expect(teamStore.getState().teams).toEqual({});
    expect(teamStore.getState().teamProgress).toEqual({});

    // Old Event A cleanup must NOT invalidate Event B's active generation
    unsubConfigA();
    unsubTilesA();
    unsubPrivA();
    unsubTeamsA();
    unsubProgA();

    gateway.emitEventConfig('ev_b', buildDefaultEventConfig({ id: 'ev_b', pageTitle: 'Beta Live' }));
    expect(eventStore.getState().isLoaded).toBe(false);
    gateway.emitBoardTiles('ev_b', makeTilesDoc('t_b'));
    expect(eventStore.getState().isLoaded).toBe(true);
    expect(eventStore.getState().config.pageTitle).toBe('Beta Live');
    expect(eventStore.getState().tileOrder).toEqual(['t_b']);
    expect(onConnectionChange).toHaveBeenCalledWith(true);

    gateway.emitEventPrivateConfig('ev_b', { boardImageUrl: 'https://img/b.png', updatedAt: 3 });
    expect(eventStore.getState().privateBoardImageUrl).toBe('https://img/b.png');

    gateway.emitTeams('ev_b', [makeTeam('team_b', 'Team B')]);
    gateway.emitTeamProgress('ev_b', [makeProgress('team_b')]);
    expect(teamStore.getState().teams.team_b?.name).toBe('Team B');
    expect(teamStore.getState().teamProgress.team_b?.totalPoints).toBe(25);

    // Full teardown leaves zero active listeners
    unsubConfigB();
    unsubTilesB();
    unsubPrivB();
    unsubTeamsB();
    unsubProgB();
    unsubReg();

    expect(gateway.getListenerCounts()).toEqual({
      appRegistry: 0,
      events: 0,
      eventConfig: 0,
      eventPrivateConfig: 0,
      boardTiles: 0,
      teams: 0,
      teamProgress: 0,
      boardDocs: 0,
      teamAccess: 0,
      standingsSummary: 0,
      adjustments: 0,
    });
  });

  it('uses single-doc progress subscription for own_team scope and zero progress listeners for none without tearing down teams list', () => {
    const gateway = createInMemoryEventSessionGateway();
    const teamsSpy = vi.spyOn(gateway, 'subscribeTeams');
    const allSpy = vi.spyOn(gateway, 'subscribeAllTeamProgress');
    const docSpy = vi.spyOn(gateway, 'subscribeTeamProgressDoc');
    const teamStore = createTeamStore(gateway);

    const unsubTeams = teamStore.getState().subscribeTeamsList('ev_priv');
    gateway.emitTeams('ev_priv', [makeTeam('team_a', 'Team A'), makeTeam('team_b', 'Team B')]);
    expect(teamsSpy).toHaveBeenCalledTimes(1);

    const unsubOwn = teamStore.getState().subscribeTeamProgress('ev_priv', {
      progressScope: 'own_team',
      ownTeamId: 'team_a',
    });
    expect(allSpy).not.toHaveBeenCalled();
    expect(docSpy).toHaveBeenCalledTimes(1);
    expect(docSpy).toHaveBeenCalledWith(
      'ev_priv',
      'team_a',
      expect.any(Function),
      expect.any(Function)
    );

    gateway.emitTeamProgress('ev_priv', [makeProgress('team_a'), makeProgress('team_b')]);
    expect(Object.keys(teamStore.getState().teamProgress)).toEqual(['team_a']);
    unsubOwn();
    expect(gateway.getListenerCounts().teamProgress).toBe(0);
    // Teams list remains subscribed independently
    expect(gateway.getListenerCounts().teams).toBe(1);
    expect(Object.keys(teamStore.getState().teams)).toEqual(['team_a', 'team_b']);

    const unsubNone = teamStore.getState().subscribeTeamProgress('ev_priv', {
      progressScope: 'none',
    });
    expect(allSpy).not.toHaveBeenCalled();
    expect(docSpy).toHaveBeenCalledTimes(1);
    expect(gateway.getListenerCounts().teamProgress).toBe(0);
    expect(teamsSpy).toHaveBeenCalledTimes(1);
    unsubNone();
    unsubTeams();
  });

  it('skips board/tiles subscription independently when skipTiles is true and ignores permission-denied for offline status', () => {
    const onConnectionChange = vi.fn();
    const gateway = createInMemoryEventSessionGateway();
    const configSpy = vi.spyOn(gateway, 'subscribeEventConfig');
    const eventStore = createEventStore(gateway, { onConnectionChange });

    eventStore.getState().switchEvent('ev_draft');
    const unsubConfig = eventStore.getState().subscribeEventConfigOnly('ev_draft');
    const unsubDraftTiles = eventStore
      .getState()
      .subscribeBoardTilesOnly('ev_draft', { skipTiles: true });

    expect(gateway.getListenerCounts().eventConfig).toBe(1);
    expect(gateway.getListenerCounts().boardTiles).toBe(0);

    gateway.emitEventConfig('ev_draft', buildDefaultEventConfig({ id: 'ev_draft', setupModeEnabled: true }));
    expect(eventStore.getState().isLoaded).toBe(true);
    expect(eventStore.getState().tiles).toEqual({});
    expect(onConnectionChange).toHaveBeenCalledWith(true);

    // Toggling skipTiles off attaches tiles listener without re-subscribing config
    unsubDraftTiles();
    const unsubLiveTiles = eventStore
      .getState()
      .subscribeBoardTilesOnly('ev_draft', { skipTiles: false });
    expect(configSpy).toHaveBeenCalledTimes(1);
    expect(gateway.getListenerCounts().boardTiles).toBe(1);
    unsubLiveTiles();
    unsubConfig();

    onConnectionChange.mockClear();
    eventStore.getState().switchEvent('ev_live');
    const unsubLiveConfig = eventStore.getState().subscribeEventConfigOnly('ev_live');
    const unsubLive = eventStore.getState().subscribeBoardTilesOnly('ev_live');

    const permErr = Object.assign(new Error('Missing or insufficient permissions'), {
      code: 'permission-denied',
    });
    gateway.emitBoardTilesError('ev_live', permErr);
    expect(onConnectionChange).not.toHaveBeenCalled();

    gateway.emitBoardTilesError('ev_live', new Error('network-down'));
    expect(onConnectionChange).toHaveBeenCalledWith(false);
    unsubLive();
    unsubLiveConfig();
  });

  it('preserves saved rulesUrl on Draft/Censored events via applySavedPrivateConfig despite stale null config/main echo', () => {
    const gateway = createInMemoryEventSessionGateway();
    const onFirestoreError = vi.fn();
    const eventStore = createEventStore(gateway, { onFirestoreError });

    eventStore.getState().switchEvent('ev_draft_rules');
    eventStore.getState().applySavedPrivateConfig('ev_other', {
      boardImageUrl: 'https://example.com/other.png',
      boardImageLowResUrl: null,
      rulesUrl: 'https://docs.google.com/document/d/other/edit',
    });
    expect(eventStore.getState().privateRulesUrl).toBeNull();

    // Designer synchronously caches private config fields after save completes
    eventStore.getState().applySavedPrivateConfig('ev_draft_rules', {
      boardImageUrl: 'https://example.com/board.png',
      boardImageLowResUrl: 'https://example.com/board-low.png',
      rulesUrl: 'https://docs.google.com/document/d/real-rules/edit',
    });

    const unsubConfig = eventStore.getState().subscribeEventConfigOnly('ev_draft_rules');
    const unsubTiles = eventStore.getState().subscribeBoardTilesOnly('ev_draft_rules');
    // Public config/main echoes rulesUrl: null while event is Draft/Censored
    gateway.emitEventConfig(
      'ev_draft_rules',
      buildDefaultEventConfig({
        id: 'ev_draft_rules',
        censorTilesBeforeEvent: true,
        showRulesWhenCensored: false,
        rulesUrl: null,
      })
    );

    const resolvedForAdmin = resolveEventRulesUrl({
      config: eventStore.getState().config,
      privateRulesUrl: eventStore.getState().privateRulesUrl,
      isRulesProtected: false,
      canUsePrivateRules: true,
    });
    expect(resolvedForAdmin).toBe('https://docs.google.com/document/d/real-rules/edit');
    expect(eventStore.getState().privateBoardImageUrl).toBe('https://example.com/board.png');
    unsubConfig();
    unsubTiles();
  });

  it('caches per-board doc & teamAccess subscriptions, evicts failed keys for retry, and clears on event change', () => {
    const gateway = createInMemoryEventSessionGateway({
      initialBoardDocs: {
        'ev_mb::b1': {
          id: 'b1',
          eventId: 'ev_mb',
          order: 0,
          title: 'Board 1',
          boardImageUrl: null,
          virtualWidth: 3000,
          virtualHeight: 2000,
          tiles: {},
          tileOrder: [],
          version: 3,
          updatedAt: 1,
        },
        'ev_mb::b2': {
          id: 'b2',
          eventId: 'ev_mb',
          order: 1,
          title: 'Board 2',
          boardImageUrl: null,
          virtualWidth: 3000,
          virtualHeight: 2000,
          tiles: {},
          tileOrder: [],
          version: 3,
          updatedAt: 1,
        },
      },
      initialTeamAccess: {
        'ev_mb::t1': {
          teamId: 't1',
          unlockedBoardIds: ['b1'],
          manualUnlockedBoardIds: [],
          manualLockedBoardIds: [],
          updatedAt: 1,
        },
        'ev_mb::t2': {
          teamId: 't2',
          unlockedBoardIds: ['b1'],
          manualUnlockedBoardIds: [],
          manualLockedBoardIds: [],
          updatedAt: 1,
        },
      },
    });
    const boardSpy = vi.spyOn(gateway, 'subscribeBoardDoc');
    const accessSpy = vi.spyOn(gateway, 'subscribeTeamAccess');

    const eventStore = createEventStore(gateway);
    const teamStore = createTeamStore(gateway);

    eventStore.getState().switchEvent('ev_mb');
    eventStore.getState().ensureBoardDocSubscription('ev_mb', 'b1');
    eventStore.getState().ensureBoardDocSubscription('ev_mb', 'b1');
    eventStore.getState().ensureBoardDocSubscription('ev_mb', 'b2');
    expect(boardSpy).toHaveBeenCalledTimes(2);
    expect(eventStore.getState().boardDocsById.b1?.title).toBe('Board 1');
    expect(eventStore.getState().boardDocsById.b2?.title).toBe('Board 2');

    // Error on b1 evicts only b1, keeps b2 intact, and allows re-subscription
    gateway.emitBoardDocError('ev_mb', 'b1', new Error('permission-denied'));
    expect(gateway.getListenerCounts().boardDocs).toBe(1);
    eventStore.getState().ensureBoardDocSubscription('ev_mb', 'b1');
    expect(boardSpy).toHaveBeenCalledTimes(3);
    expect(gateway.getListenerCounts().boardDocs).toBe(2);

    teamStore.getState().ensureTeamAccessSubscription('ev_mb', 't1');
    teamStore.getState().ensureTeamAccessSubscription('ev_mb', 't1');
    teamStore.getState().ensureTeamAccessSubscription('ev_mb', 't2');
    expect(accessSpy).toHaveBeenCalledTimes(2);
    expect(teamStore.getState().teamAccessByTeam.t1?.unlockedBoardIds).toEqual(['b1']);

    // Error on t1 evicts only t1, keeps t2 intact, and allows re-subscription
    gateway.emitTeamAccessError('ev_mb', 't1', new Error('permission-denied'));
    expect(gateway.getListenerCounts().teamAccess).toBe(1);
    teamStore.getState().ensureTeamAccessSubscription('ev_mb', 't1');
    expect(accessSpy).toHaveBeenCalledTimes(3);
    expect(gateway.getListenerCounts().teamAccess).toBe(2);

    // subscribeTeamsList for a different event clears prior event's teamAccess listeners
    const unsubOtherTeams = teamStore.getState().subscribeTeamsList('ev_other');
    expect(teamStore.getState().teamAccessByTeam).toEqual({});
    expect(gateway.getListenerCounts().teamAccess).toBe(0);
    unsubOtherTeams();

    eventStore.getState().switchEvent('ev_other');
    expect(eventStore.getState().boardDocsById).toEqual({});
    expect(gateway.getListenerCounts().boardDocs).toBe(0);
  });

  it('resets stale event state consistently on switchEvent, registry auto-select, and events fallback auto-select', () => {
    const gateway = createInMemoryEventSessionGateway();
    const eventStore = createEventStore(gateway);
    const unsubReg = eventStore.getState().subscribeEventRegistry();

    eventStore.getState().applySavedPrivateConfig('default', {
      boardImageUrl: 'https://img/old.png',
      boardImageLowResUrl: 'https://img/old-low.png',
      rulesUrl: 'https://rules/old',
      recapUrl: 'https://recap/old',
    });
    gateway.emitAppRegistry({ activeEventId: 'ev_reg', siteTitle: 'Hub' });
    expect(eventStore.getState().eventId).toBe('ev_reg');
    expect(eventStore.getState().privateBoardImageUrl).toBeNull();
    expect(eventStore.getState().privateBoardImageLowResUrl).toBeNull();
    expect(eventStore.getState().privateRulesUrl).toBeNull();
    expect(eventStore.getState().privateRecapUrl).toBeNull();
    expect(eventStore.getState().isLoaded).toBe(false);
    expect(eventStore.getState().isConfigLoaded).toBe(false);
    expect(eventStore.getState().isTilesLoaded).toBe(false);
    expect(eventStore.getState().isInitialized).toBe(false);
    unsubReg();

    // Events fallback auto-select also clears stale state cleanly
    const gateway2 = createInMemoryEventSessionGateway();
    const eventStore2 = createEventStore(gateway2);
    const unsubReg2 = eventStore2.getState().subscribeEventRegistry();
    eventStore2.getState().applySavedPrivateConfig('default', {
      boardImageUrl: 'https://img/old2.png',
      boardImageLowResUrl: null,
      rulesUrl: 'https://rules/old2',
      recapUrl: 'https://recap/old2',
    });
    gateway2.emitEvents([makeEventMeta({ id: 'ev_fb', title: 'Fallback Event' })]);
    expect(eventStore2.getState().eventId).toBe('ev_fb');
    expect(eventStore2.getState().config.pageTitle).toBe('Fallback Event');
    expect(eventStore2.getState().privateBoardImageUrl).toBeNull();
    expect(eventStore2.getState().privateRulesUrl).toBeNull();
    expect(eventStore2.getState().privateRecapUrl).toBeNull();
    expect(eventStore2.getState().tiles).toEqual({});
    expect(eventStore2.getState().boardDocsById).toEqual({});
    unsubReg2();
  });

  it('lifts adjustments into teamStore with scoped filtering and cleans up on teardown', () => {
    const gateway = createInMemoryEventSessionGateway({
      initialAdjustments: {
        ev_adj: [
          {
            id: 'a1',
            eventId: 'ev_adj',
            teamId: 't1',
            scope: 'event',
            boardId: null,
            delta: 5,
            reason: 'Bonus',
            actorUid: 'u1',
            actorName: 'Admin',
            createdAt: 1,
            isRevoked: false,
          },
          {
            id: 'a2',
            eventId: 'ev_adj',
            teamId: 't2',
            scope: 'event',
            boardId: null,
            delta: -2,
            reason: 'Penalty',
            actorUid: 'u1',
            actorName: 'Admin',
            createdAt: 2,
            isRevoked: false,
          },
        ],
      },
    });
    const teamStore = createTeamStore(gateway);

    const unsubOwn = teamStore.getState().subscribeEventAdjustments('ev_adj', {
      scope: 'own_team',
      ownTeamId: 't1',
    });
    expect(teamStore.getState().adjustments.map((a) => a.id)).toEqual(['a1']);
    unsubOwn();
    expect(gateway.getListenerCounts().adjustments).toBe(0);

    const unsubNone = teamStore.getState().subscribeEventAdjustments('ev_adj', {
      scope: 'none',
    });
    expect(teamStore.getState().adjustments).toEqual([]);
    expect(gateway.getListenerCounts().adjustments).toBe(0);
    unsubNone();
  });
});

describe('resolveEventSubscriptionScope (firestore.rules mirror)', () => {
  const makeProfile = (overrides: Partial<UserProfile> = {}): UserProfile => ({
    uid: 'discord_u1',
    discordId: 'u1',
    isLegacyAccount: false,
    hasLoggedIn: true,
    isSiteAdmin: false,
    discordUsername: 'u1',
    discordDisplayName: 'Player 1',
    discordGuildProfiles: {},
    username: 'u1',
    displayName: 'Player 1',
    avatarUrl: null,
    privilegedViewMode: 'competitor',
    createdForEventId: null,
    createdAt: 1000,
    updatedAt: 1000,
    ...overrides,
  });

  const makeMember = (overrides: Partial<EventMember> = {}): EventMember => ({
    uid: 'discord_u1',
    discordId: 'u1',
    eventId: 'ev_1',
    role: 'player',
    teamId: 'team_a',
    isCaptain: false,
    adminName: null,
    forceAdminName: false,
    displayName: 'Player 1',
    avatarUrl: null,
    updatedAt: 1000,
    ...overrides,
  });

  it('restricts non-staff (including non-staff Site Admin) on draft, setupModeEnabled, and hidden archived events', () => {
    const siteAdminProfile = makeProfile({ isSiteAdmin: true });
    const restrictedCases = [
      {
        label: 'draft meta',
        eventMeta: makeEventMeta({ status: 'draft' }),
        config: buildDefaultEventConfig({ id: 'ev_a' }),
      },
      {
        label: 'setupModeEnabled meta',
        eventMeta: makeEventMeta({ status: 'active', setupModeEnabled: true }),
        config: buildDefaultEventConfig({ id: 'ev_a', setupModeEnabled: false }),
      },
      {
        label: 'setupModeEnabled config',
        eventMeta: makeEventMeta({ status: 'active', setupModeEnabled: false }),
        config: buildDefaultEventConfig({ id: 'ev_a', setupModeEnabled: true }),
      },
      {
        label: 'hidden archived meta',
        eventMeta: makeEventMeta({ status: 'archived', isHiddenFromHome: true }),
        config: buildDefaultEventConfig({ id: 'ev_a' }),
      },
    ];

    for (const c of restrictedCases) {
      const scope = resolveEventSubscriptionScope({
        userProfile: siteAdminProfile,
        activeEventMember: null,
        eventMeta: c.eventMeta,
        config: c.config,
        isConfigLoaded: true,
        isEventLoaded: true,
        isMembershipsReady: true,
      });
      expect(scope.isStaff, c.label).toBe(false);
      expect(scope.isRestrictedForCaller, c.label).toBe(true);
      expect(scope.skipBoardTiles, c.label).toBe(true);
      expect(scope.privateConfig, c.label).toBe(false);
      expect(scope.progressScope, c.label).toBe('none');
      expect(scope.adjustmentsScope, c.label).toBe('none');
      expect(scope.canReadProtectedBoardData, c.label).toBe(false);
      expect(scope.canSubscribeTeamAccess('team_a'), c.label).toBe(false);
      expect(scope.canSubscribeBoardDoc('b1', true), c.label).toBe(false);
      expect(
        scope.canSubscribeStandingsSummary({ isStandingsOnly: true, isScoreboardUnblocked: true }),
        c.label
      ).toBe(false);
    }
  });

  it('grants real Event Admin and Event Mod full Firestore read scope even on restricted/private events', () => {
    for (const role of ['event_admin', 'event_mod'] as const) {
      const scope = resolveEventSubscriptionScope({
        userProfile: makeProfile({ privilegedViewMode: 'competitor' }),
        activeEventMember: makeMember({ role, teamId: 'team_a' }),
        eventMeta: makeEventMeta({ status: 'draft', setupModeEnabled: true }),
        config: buildDefaultEventConfig({
          id: 'ev_a',
          boardVisibility: 'private',
          setupModeEnabled: true,
          censorTilesBeforeEvent: true,
        }),
        isConfigLoaded: true,
        isEventLoaded: true,
        isMembershipsReady: true,
      });

      expect(scope.isStaff).toBe(true);
      expect(scope.isRestrictedForCaller).toBe(false);
      expect(scope.skipBoardTiles).toBe(false);
      expect(scope.privateConfig).toBe(true);
      expect(scope.progressScope).toBe('all');
      expect(scope.adjustmentsScope).toBe('all');
      expect(scope.canReadProtectedBoardData).toBe(true);
      expect(scope.canSubscribeTeamAccess('team_b')).toBe(true);
      expect(scope.canSubscribeBoardDoc('b2', true)).toBe(true);
      expect(scope.canSubscribeBoardDoc('b2', false)).toBe(false);
      expect(
        scope.canSubscribeStandingsSummary({ isStandingsOnly: true, isScoreboardUnblocked: true })
      ).toBe(true);
    }
  });

  it('allows public active reads for spectators while enforcing board unlock on board docs', () => {
    const scope = resolveEventSubscriptionScope({
      userProfile: null,
      activeEventMember: null,
      eventMeta: makeEventMeta({ status: 'active' }),
      config: buildDefaultEventConfig({ id: 'ev_a', boardVisibility: 'public' }),
      isConfigLoaded: true,
      isEventLoaded: true,
      isMembershipsReady: true,
    });

    expect(scope.progressScope).toBe('all');
    expect(scope.adjustmentsScope).toBe('all');
    expect(scope.ownTeamId).toBeNull();
    expect(scope.canSubscribeTeamAccess('team_b')).toBe(true);
    expect(scope.canSubscribeBoardDoc('b1', true)).toBe(true);
    expect(scope.canSubscribeBoardDoc('b2', false)).toBe(false);
  });

  it('blocks non-members on members_only boards (including teamAccess and board docs) and allows members without a team', () => {
    const configMembersOnly = buildDefaultEventConfig({
      id: 'ev_a',
      boardVisibility: 'members_only',
    });

    const spectatorScope = resolveEventSubscriptionScope({
      userProfile: null,
      activeEventMember: null,
      eventMeta: makeEventMeta({ status: 'active' }),
      config: configMembersOnly,
      isConfigLoaded: true,
      isEventLoaded: true,
      isMembershipsReady: true,
    });
    expect(spectatorScope.progressScope).toBe('none');
    expect(spectatorScope.adjustmentsScope).toBe('none');
    expect(spectatorScope.canSubscribeTeamAccess('team_a')).toBe(false);
    expect(spectatorScope.canSubscribeBoardDoc('b1', true)).toBe(false);
    expect(
      spectatorScope.canSubscribeStandingsSummary({
        isStandingsOnly: true,
        isScoreboardUnblocked: true,
      })
    ).toBe(false);

    // Explicit public scoreboardVisibility allows standings summary even on members_only board
    const spectatorWithPublicStandings = resolveEventSubscriptionScope({
      userProfile: null,
      activeEventMember: null,
      eventMeta: makeEventMeta({ status: 'active' }),
      config: buildDefaultEventConfig({
        id: 'ev_a',
        boardVisibility: 'members_only',
        scoreboardVisibility: 'public',
      }),
      isConfigLoaded: true,
      isEventLoaded: true,
      isMembershipsReady: true,
    });
    expect(
      spectatorWithPublicStandings.canSubscribeStandingsSummary({
        isStandingsOnly: true,
        isScoreboardUnblocked: true,
      })
    ).toBe(true);

    // Event member with no team gets full members_only access
    const memberScope = resolveEventSubscriptionScope({
      userProfile: makeProfile(),
      activeEventMember: makeMember({ teamId: null }),
      eventMeta: makeEventMeta({ status: 'active' }),
      config: configMembersOnly,
      isConfigLoaded: true,
      isEventLoaded: true,
      isMembershipsReady: true,
    });
    expect(memberScope.progressScope).toBe('all');
    expect(memberScope.adjustmentsScope).toBe('all');
    expect(memberScope.canSubscribeTeamAccess('team_a')).toBe(true);
    expect(memberScope.canSubscribeBoardDoc('b1', true)).toBe(true);
    expect(
      memberScope.canSubscribeStandingsSummary({
        isStandingsOnly: true,
        isScoreboardUnblocked: true,
      })
    ).toBe(true);
  });

  it('scopes private board reads to own team and gates standings/summary properly', () => {
    const privatePublicStandings = buildDefaultEventConfig({
      id: 'ev_a',
      boardVisibility: 'private',
      scoreboardVisibility: 'public',
    });

    // Unassigned member on private board
    const unassignedScope = resolveEventSubscriptionScope({
      userProfile: makeProfile(),
      activeEventMember: makeMember({ teamId: null }),
      eventMeta: makeEventMeta({ status: 'active' }),
      config: privatePublicStandings,
      isConfigLoaded: true,
      isEventLoaded: true,
      isMembershipsReady: true,
    });
    expect(unassignedScope.progressScope).toBe('none');
    expect(unassignedScope.adjustmentsScope).toBe('none');
    expect(unassignedScope.ownTeamId).toBeNull();
    expect(unassignedScope.canSubscribeTeamAccess('team_a')).toBe(false);
    expect(
      unassignedScope.canSubscribeStandingsSummary({
        isStandingsOnly: true,
        isScoreboardUnblocked: true,
      })
    ).toBe(true);

    // Assigned member on private board
    const teamScope = resolveEventSubscriptionScope({
      userProfile: makeProfile(),
      activeEventMember: makeMember({ teamId: 'team_a' }),
      eventMeta: makeEventMeta({ status: 'active' }),
      config: privatePublicStandings,
      isConfigLoaded: true,
      isEventLoaded: true,
      isMembershipsReady: true,
    });
    expect(teamScope.progressScope).toBe('own_team');
    expect(teamScope.adjustmentsScope).toBe('own_team');
    expect(teamScope.ownTeamId).toBe('team_a');
    expect(teamScope.canSubscribeTeamAccess('team_a')).toBe(true);
    expect(teamScope.canSubscribeTeamAccess('team_b')).toBe(false);

    // Censored, own_team_only, and disabled deny standings/summary for non-staff
    for (const cfg of [
      buildDefaultEventConfig({
        id: 'ev_a',
        boardVisibility: 'private',
        scoreboardVisibility: 'public',
        censorTilesBeforeEvent: true,
      }),
      buildDefaultEventConfig({
        id: 'ev_a',
        boardVisibility: 'private',
        scoreboardVisibility: 'own_team_only',
      }),
      buildDefaultEventConfig({
        id: 'ev_a',
        boardVisibility: 'private',
        scoreboardVisibility: 'disabled',
      }),
    ]) {
      const s = resolveEventSubscriptionScope({
        userProfile: makeProfile(),
        activeEventMember: makeMember({ teamId: 'team_a' }),
        eventMeta: makeEventMeta({ status: 'active' }),
        config: cfg,
        isConfigLoaded: true,
        isEventLoaded: true,
        isMembershipsReady: true,
      });
      expect(
        s.canSubscribeStandingsSummary({ isStandingsOnly: true, isScoreboardUnblocked: true })
      ).toBe(false);
    }
  });

  it('holds back protected scopes while memberships or config are unsettled', () => {
    const notReadyMemberships = resolveEventSubscriptionScope({
      userProfile: makeProfile(),
      activeEventMember: makeMember({ teamId: 'team_a' }),
      eventMeta: makeEventMeta({ status: 'active' }),
      config: buildDefaultEventConfig({ id: 'ev_a', boardVisibility: 'public' }),
      isConfigLoaded: true,
      isEventLoaded: true,
      isMembershipsReady: false,
    });
    expect(notReadyMemberships.progressScope).toBe('none');
    expect(notReadyMemberships.adjustmentsScope).toBe('none');
    expect(notReadyMemberships.canReadProtectedBoardData).toBe(false);
    expect(notReadyMemberships.canSubscribeTeamAccess('team_a')).toBe(false);
    expect(notReadyMemberships.canSubscribeBoardDoc('b1', true)).toBe(false);
    expect(
      notReadyMemberships.canSubscribeStandingsSummary({
        isStandingsOnly: true,
        isScoreboardUnblocked: true,
      })
    ).toBe(false);

    const notLoadedConfig = resolveEventSubscriptionScope({
      userProfile: makeProfile(),
      activeEventMember: makeMember({ teamId: 'team_a' }),
      eventMeta: makeEventMeta({ status: 'active' }),
      config: buildDefaultEventConfig({ id: 'ev_a', boardVisibility: 'public' }),
      isConfigLoaded: false,
      isEventLoaded: false,
      isMembershipsReady: true,
    });
    expect(notLoadedConfig.progressScope).toBe('none');
    expect(notLoadedConfig.adjustmentsScope).toBe('none');
    expect(notLoadedConfig.canReadProtectedBoardData).toBe(false);
    expect(notLoadedConfig.canSubscribeTeamAccess('team_a')).toBe(false);
    expect(notLoadedConfig.canSubscribeBoardDoc('b1', true)).toBe(false);
    expect(
      notLoadedConfig.canSubscribeStandingsSummary({
        isStandingsOnly: true,
        isScoreboardUnblocked: true,
      })
    ).toBe(false);
    expect(notLoadedConfig.skipBoardTiles).toBe(true);
  });

  it('skips board/tiles for non-staff callers on members_only events until membership is confirmed', () => {
    const membersOnlyConfig = buildDefaultEventConfig({
      id: 'ev_members',
      boardVisibility: 'members_only',
    });

    const spectator = resolveEventSubscriptionScope({
      userProfile: null,
      activeEventMember: null,
      eventMeta: makeEventMeta({ id: 'ev_members', status: 'active' }),
      config: membersOnlyConfig,
      isConfigLoaded: true,
      isEventLoaded: true,
      isMembershipsReady: true,
    });
    expect(spectator.skipBoardTiles).toBe(true);
    expect(spectator.canSubscribeBoardDoc('board_1', true)).toBe(false);

    const member = resolveEventSubscriptionScope({
      userProfile: makeProfile(),
      activeEventMember: makeMember({ eventId: 'ev_members', teamId: 'team_a' }),
      eventMeta: makeEventMeta({ id: 'ev_members', status: 'active' }),
      config: membersOnlyConfig,
      isConfigLoaded: true,
      isEventLoaded: true,
      isMembershipsReady: true,
    });
    expect(member.skipBoardTiles).toBe(false);
    expect(member.canSubscribeBoardDoc('board_1', true)).toBe(true);
    // Must remain false when the caller's own team has not unlocked board_2
    expect(member.canSubscribeBoardDoc('board_2', false)).toBe(false);

    const staff = resolveEventSubscriptionScope({
      userProfile: makeProfile(),
      activeEventMember: makeMember({ eventId: 'ev_members', role: 'event_mod' }),
      eventMeta: makeEventMeta({ id: 'ev_members', status: 'active' }),
      config: membersOnlyConfig,
      isConfigLoaded: true,
      isEventLoaded: true,
      isMembershipsReady: true,
    });
    expect(staff.skipBoardTiles).toBe(false);
    expect(staff.canSubscribeBoardDoc('board_2', true)).toBe(true);
  });

  it('retries subscribeEvents after an initial error and cancels pending retry on teardown', () => {
    vi.useFakeTimers();
    try {
      const gateway = createInMemoryEventSessionGateway();
      const store = createEventStore(gateway, { retryDelaysMs: [100, 250] });
      const unsub = store.getState().subscribeEventRegistry();
      expect(gateway.getListenerCounts().events).toBe(1);

      gateway.emitEventsError(new Error('stream reset'));
      expect(store.getState().isEventsSettled).toBe(true);
      expect(gateway.getListenerCounts().events).toBe(0);

      vi.advanceTimersByTime(100);
      expect(gateway.getListenerCounts().events).toBe(1);

      gateway.emitEvents([makeEventMeta({ id: 'ev_recovered', title: 'Recovered Event' })]);
      expect(store.getState().events.map((e) => e.id)).toEqual(['ev_recovered']);

      gateway.emitEventsError(new Error('transient'));
      expect(gateway.getListenerCounts().events).toBe(0);
      unsub();
      vi.advanceTimersByTime(500);
      expect(gateway.getListenerCounts().events).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it('clears cached boardDocs & teamAccess listeners when listenerScopeKey changes for the same event', () => {
    const gateway = createInMemoryEventSessionGateway();
    const eventStore = createEventStore(gateway);
    const teamStore = createTeamStore(gateway);
    eventStore.getState().switchEvent('ev_race');

    const scopeMod = resolveEventSubscriptionScope({
      userProfile: makeProfile({ uid: 'discord_mod' }),
      activeEventMember: makeMember({ uid: 'discord_mod', eventId: 'ev_race', role: 'event_mod', teamId: null }),
      eventMeta: makeEventMeta({ id: 'ev_race', status: 'active' }),
      config: buildDefaultEventConfig({ id: 'ev_race', boardVisibility: 'private' }),
      isConfigLoaded: true,
      isEventLoaded: true,
      isMembershipsReady: true,
    });
    const scopePlayer = resolveEventSubscriptionScope({
      userProfile: makeProfile({ uid: 'discord_p1' }),
      activeEventMember: makeMember({ uid: 'discord_p1', eventId: 'ev_race', role: 'player', teamId: 'team_saradomin' }),
      eventMeta: makeEventMeta({ id: 'ev_race', status: 'active' }),
      config: buildDefaultEventConfig({ id: 'ev_race', boardVisibility: 'private' }),
      isConfigLoaded: true,
      isEventLoaded: true,
      isMembershipsReady: true,
    });
    expect(scopeMod.listenerScopeKey).toBe('discord_mod::event_mod::none');
    expect(scopePlayer.listenerScopeKey).toBe('discord_p1::player::team_saradomin');

    // Mod caches tier_2 and rival team_zamorak access
    eventStore.getState().ensureBoardDocSubscription('ev_race', 'tier_2', scopeMod.listenerScopeKey);
    teamStore.getState().ensureTeamAccessSubscription('ev_race', 'team_zamorak', scopeMod.listenerScopeKey);
    gateway.emitBoardDoc('ev_race', 'tier_2', {
      id: 'tier_2',
      eventId: 'ev_race',
      order: 1,
      title: 'Tier 2',
      boardImageUrl: null,
      virtualWidth: 3000,
      virtualHeight: 2000,
      tiles: {},
      tileOrder: [],
      version: 3,
      updatedAt: 1,
    });
    gateway.emitTeamAccess('ev_race', 'team_zamorak', {
      teamId: 'team_zamorak',
      unlockedBoardIds: ['board_1', 'tier_2'],
      manualUnlockedBoardIds: [],
      manualLockedBoardIds: [],
      updatedAt: 1,
    });
    expect(eventStore.getState().boardDocsById.tier_2?.title).toBe('Tier 2');
    expect(teamStore.getState().teamAccessByTeam.team_zamorak?.unlockedBoardIds).toContain('tier_2');
    expect(gateway.getListenerCounts().boardDocs).toBe(1);
    expect(gateway.getListenerCounts().teamAccess).toBe(1);

    // Switching to Saradomin player tears down mod listeners and clears stale cached docs
    eventStore.getState().ensureBoardDocSubscription('ev_race', 'board_1', scopePlayer.listenerScopeKey);
    teamStore.getState().ensureTeamAccessSubscription('ev_race', 'team_saradomin', scopePlayer.listenerScopeKey);
    expect(eventStore.getState().boardDocsById.tier_2).toBeUndefined();
    expect(teamStore.getState().teamAccessByTeam.team_zamorak).toBeUndefined();
    expect(gateway.getListenerCounts().boardDocs).toBe(1);
    expect(gateway.getListenerCounts().teamAccess).toBe(1);
  });

  it('enforces canSubscribeBoardActivity across spectator, locked/unlocked, members_only, censored, and staff', () => {
    const baseMeta = makeEventMeta({ id: 'ev_ba', status: 'active' });
    const privatePublicSb = buildDefaultEventConfig({
      id: 'ev_ba',
      boardVisibility: 'private',
      scoreboardVisibility: 'public',
      censorTilesBeforeEvent: false,
    });
    const privateMembersSb = buildDefaultEventConfig({
      id: 'ev_ba',
      boardVisibility: 'private',
      scoreboardVisibility: 'members_only',
      censorTilesBeforeEvent: false,
    });
    const censoredConfig = buildDefaultEventConfig({
      id: 'ev_ba',
      boardVisibility: 'private',
      scoreboardVisibility: 'public',
      censorTilesBeforeEvent: true,
    });

    const spectatorScope = resolveEventSubscriptionScope({
      userProfile: null,
      activeEventMember: null,
      eventMeta: baseMeta,
      config: privatePublicSb,
      isConfigLoaded: true,
      isEventLoaded: true,
      isMembershipsReady: true,
    });
    expect(
      spectatorScope.canSubscribeBoardActivity({
        boardId: 'board_2',
        isStandingsOnly: true,
        isScoreboardUnblocked: true,
        isUnlockedForCaller: false,
      })
    ).toBe(false);
    expect(
      spectatorScope.canSubscribeBoardActivity({
        boardId: 'board_2',
        isStandingsOnly: true,
        isScoreboardUnblocked: true,
        isUnlockedForCaller: true,
      })
    ).toBe(true);

    const spectatorMembersScope = resolveEventSubscriptionScope({
      userProfile: null,
      activeEventMember: null,
      eventMeta: baseMeta,
      config: privateMembersSb,
      isConfigLoaded: true,
      isEventLoaded: true,
      isMembershipsReady: true,
    });
    expect(
      spectatorMembersScope.canSubscribeBoardActivity({
        boardId: 'board_2',
        isStandingsOnly: true,
        isScoreboardUnblocked: true,
        isUnlockedForCaller: true,
      })
    ).toBe(false);

    const censoredPlayerScope = resolveEventSubscriptionScope({
      userProfile: makeProfile({ uid: 'discord_p1' }),
      activeEventMember: makeMember({ uid: 'discord_p1', eventId: 'ev_ba', role: 'player', teamId: 't1' }),
      eventMeta: baseMeta,
      config: censoredConfig,
      isConfigLoaded: true,
      isEventLoaded: true,
      isMembershipsReady: true,
    });
    expect(
      censoredPlayerScope.canSubscribeBoardActivity({
        boardId: 'board_2',
        isStandingsOnly: true,
        isScoreboardUnblocked: true,
        isUnlockedForCaller: true,
      })
    ).toBe(false);

    const staffScope = resolveEventSubscriptionScope({
      userProfile: makeProfile({ uid: 'discord_admin' }),
      activeEventMember: makeMember({ uid: 'discord_admin', eventId: 'ev_ba', role: 'event_admin', teamId: null }),
      eventMeta: baseMeta,
      config: censoredConfig,
      isConfigLoaded: true,
      isEventLoaded: true,
      isMembershipsReady: true,
    });
    expect(
      staffScope.canSubscribeBoardActivity({
        boardId: 'board_2',
        isStandingsOnly: true,
        isScoreboardUnblocked: true,
        isUnlockedForCaller: true,
      })
    ).toBe(true);
    expect(
      staffScope.canSubscribeBoardActivity({
        boardId: 'board_2',
        isStandingsOnly: false,
        isScoreboardUnblocked: true,
        isUnlockedForCaller: true,
      })
    ).toBe(false);
  });
});
