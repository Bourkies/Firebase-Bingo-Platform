import { describe, it, expect, vi } from 'vitest';
import { createInMemoryEventSessionGateway } from '../src/domain/eventSession';
import { createEventStore } from '../src/stores/eventStore';
import { createTeamStore } from '../src/stores/teamStore';
import { buildDefaultEventConfig, resolveEventRulesUrl } from '../src/domain/eventLifecycle';
import type { EventMeta, PackedTilesDoc, TeamDefinition, TeamProgress } from '../src/types';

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

  it('resets config on switchEvent and rejects stale Event A snapshots & errors', () => {
    const onConnectionChange = vi.fn();
    const gateway = createInMemoryEventSessionGateway();
    const eventStore = createEventStore(gateway, { onConnectionChange });
    const teamStore = createTeamStore(gateway);

    const unsubReg = eventStore.getState().subscribeEventRegistry();
    gateway.emitEvents([
      makeEventMeta({ id: 'ev_a', title: 'Alpha Bingo', organizationName: 'Alpha' }),
      makeEventMeta({ id: 'ev_b', title: 'Beta Bingo', organizationName: 'Beta' }),
    ]);

    // Subscribe to Event A (intentionally delay unsubA to simulate an in-flight snapshot race)
    eventStore.getState().switchEvent('ev_a');
    const unsubEvA = eventStore.getState().subscribeToEvent('ev_a');
    const unsubPrivA = eventStore.getState().subscribePrivateConfig('ev_a');
    const unsubTeamsA = teamStore.getState().subscribeToTeams('ev_a');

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

    const unsubEvB = eventStore.getState().subscribeToEvent('ev_b');
    const unsubPrivB = eventStore.getState().subscribePrivateConfig('ev_b');
    const unsubTeamsB = teamStore.getState().subscribeToTeams('ev_b');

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
    unsubEvA();
    unsubPrivA();
    unsubTeamsA();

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
    unsubEvB();
    unsubPrivB();
    unsubTeamsB();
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

  it('uses single-doc progress subscription for own_team scope and zero progress listeners for none', () => {
    const gateway = createInMemoryEventSessionGateway();
    const allSpy = vi.spyOn(gateway, 'subscribeAllTeamProgress');
    const docSpy = vi.spyOn(gateway, 'subscribeTeamProgressDoc');
    const teamStore = createTeamStore(gateway);

    const unsubOwn = teamStore.getState().subscribeToTeams('ev_priv', {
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

    const unsubNone = teamStore.getState().subscribeToTeams('ev_priv', {
      progressScope: 'none',
    });
    expect(allSpy).not.toHaveBeenCalled();
    expect(docSpy).toHaveBeenCalledTimes(1);
    expect(gateway.getListenerCounts().teamProgress).toBe(0);
    unsubNone();
  });

  it('skips board/tiles subscription when skipTiles is true and ignores permission-denied for offline status', () => {
    const onConnectionChange = vi.fn();
    const gateway = createInMemoryEventSessionGateway();
    const eventStore = createEventStore(gateway, { onConnectionChange });

    eventStore.getState().switchEvent('ev_draft');
    const unsubDraft = eventStore.getState().subscribeToEvent('ev_draft', { skipTiles: true });

    expect(gateway.getListenerCounts().eventConfig).toBe(1);
    expect(gateway.getListenerCounts().boardTiles).toBe(0);

    gateway.emitEventConfig('ev_draft', buildDefaultEventConfig({ id: 'ev_draft', setupModeEnabled: true }));
    expect(eventStore.getState().isLoaded).toBe(true);
    expect(eventStore.getState().tiles).toEqual({});
    expect(onConnectionChange).toHaveBeenCalledWith(true);
    unsubDraft();

    onConnectionChange.mockClear();
    eventStore.getState().switchEvent('ev_live');
    const unsubLive = eventStore.getState().subscribeToEvent('ev_live');

    const permErr = Object.assign(new Error('Missing or insufficient permissions'), {
      code: 'permission-denied',
    });
    gateway.emitBoardTilesError('ev_live', permErr);
    expect(onConnectionChange).not.toHaveBeenCalled();

    gateway.emitBoardTilesError('ev_live', new Error('network-down'));
    expect(onConnectionChange).toHaveBeenCalledWith(false);
    unsubLive();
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

    const unsub = eventStore.getState().subscribeToEvent('ev_draft_rules');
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
    unsub();
  });

  it('caches per-board doc & teamAccess subscriptions and clears them on switchEvent / clear', () => {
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
      },
      initialTeamAccess: {
        'ev_mb::t1': {
          teamId: 't1',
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
    expect(boardSpy).toHaveBeenCalledTimes(1);
    expect(eventStore.getState().boardDocsById.b1?.title).toBe('Board 1');

    teamStore.getState().ensureTeamAccessSubscription('ev_mb', 't1');
    teamStore.getState().ensureTeamAccessSubscription('ev_mb', 't1');
    expect(accessSpy).toHaveBeenCalledTimes(1);
    expect(teamStore.getState().teamAccessByTeam.t1?.unlockedBoardIds).toEqual(['b1']);

    eventStore.getState().switchEvent('ev_other');
    teamStore.getState().clearTeamAccessSubscriptions();
    expect(eventStore.getState().boardDocsById).toEqual({});
    expect(teamStore.getState().teamAccessByTeam).toEqual({});
    expect(gateway.getListenerCounts().boardDocs).toBe(0);
    expect(gateway.getListenerCounts().teamAccess).toBe(0);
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
