import type {
  AppRegistryConfig,
  BoardActivityDoc,
  BoardDoc,
  EventConfig,
  EventMember,
  EventMeta,
  EventPrivateConfig,
  PackedTilesDoc,
  ScoreAdjustment,
  StandingsSummaryDoc,
  TeamAccessDoc,
  TeamDefinition,
  TeamProgress,
  UserProfile,
} from '../types';
import { isEventMod } from '../types/user';
import { resolveScoreboardVisibility } from './conditions';

export type TeamProgressScope = 'all' | 'own_team' | 'none';

export interface EventSubscriptionScopeInput {
  userProfile: UserProfile | null | undefined;
  activeEventMember: EventMember | null | undefined;
  eventMeta: Pick<EventMeta, 'status' | 'setupModeEnabled' | 'isHiddenFromHome'> | null | undefined;
  config: Pick<
    EventConfig,
    | 'boardVisibility'
    | 'setupModeEnabled'
    | 'censorTilesBeforeEvent'
    | 'enableOverviewPage'
    | 'scoreboardVisibility'
  >;
  isConfigLoaded: boolean;
  isEventLoaded?: boolean;
  isMembershipsReady?: boolean;
}

export interface EventSubscriptionScope {
  listenerScopeKey: string;
  isStaff: boolean;
  isRestrictedForCaller: boolean;
  skipBoardTiles: boolean;
  privateConfig: boolean;
  progressScope: TeamProgressScope;
  adjustmentsScope: TeamProgressScope;
  ownTeamId: string | null;
  canReadProtectedBoardData: boolean;
  canSubscribeTeamAccess: (targetTeamId: string | null | undefined) => boolean;
  canSubscribeBoardDoc: (
    boardId: string | null | undefined,
    isUnlockedForViewer: boolean
  ) => boolean;
  canSubscribeStandingsSummary: (params: {
    isStandingsOnly: boolean;
    isScoreboardUnblocked: boolean;
  }) => boolean;
  canSubscribeBoardActivity: (params: {
    boardId: string | null | undefined;
    isStandingsOnly: boolean;
    isScoreboardUnblocked: boolean;
    isUnlockedForCaller: boolean;
  }) => boolean;
}

/**
 * Pure mirror of `firestore.rules` read scopes for the real authenticated caller
 * (never synthesized client-side View As Preview identity/state).
 */
export function resolveEventSubscriptionScope(
  input: EventSubscriptionScopeInput
): EventSubscriptionScope {
  const {
    userProfile,
    activeEventMember,
    eventMeta,
    config,
    isConfigLoaded,
    isEventLoaded = isConfigLoaded,
    isMembershipsReady = true,
  } = input;

  const isStaff = isEventMod(userProfile, activeEventMember);
  const isRestrictedForCaller =
    !isStaff &&
    Boolean(
      (eventMeta &&
        (eventMeta.status === 'draft' ||
          eventMeta.setupModeEnabled ||
          (eventMeta.status === 'archived' && eventMeta.isHiddenFromHome))) ||
        (isConfigLoaded && config.setupModeEnabled)
    );

  const boardVis = config.boardVisibility ?? 'public';
  const scoreboardVis = resolveScoreboardVisibility(config);
  const hasMembership = Boolean(activeEventMember);
  const memberTeamId = activeEventMember?.teamId ?? null;

  const readyForProtected = isMembershipsReady && isConfigLoaded && !isRestrictedForCaller;
  const scopedAccess: TeamProgressScope = !readyForProtected
    ? 'none'
    : isStaff
      ? 'all'
      : boardVis === 'members_only'
        ? hasMembership
          ? 'all'
          : 'none'
        : boardVis === 'private'
          ? memberTeamId
            ? 'own_team'
            : 'none'
          : 'all';

  const ownTeamId = scopedAccess === 'own_team' ? memberTeamId : null;
  const canReadProtectedBoardData =
    isMembershipsReady && isEventLoaded && !isRestrictedForCaller;

  const skipBoardTiles =
    isRestrictedForCaller ||
    (!isStaff && (!isConfigLoaded || (boardVis === 'members_only' && !hasMembership)));

  const listenerScopeKey = `${userProfile?.uid ?? 'anon'}::${activeEventMember?.role ?? 'none'}::${activeEventMember?.teamId ?? 'none'}`;

  return {
    listenerScopeKey,
    isStaff,
    isRestrictedForCaller,
    skipBoardTiles,
    privateConfig: isStaff,
    progressScope: scopedAccess,
    adjustmentsScope: scopedAccess,
    ownTeamId,
    canReadProtectedBoardData,
    canSubscribeTeamAccess: (targetTeamId) => {
      if (!readyForProtected || !targetTeamId) return false;
      if (isStaff || boardVis === 'public') return true;
      if (boardVis === 'members_only') return hasMembership;
      return Boolean(memberTeamId && memberTeamId === targetTeamId);
    },
    canSubscribeBoardDoc: (boardId, isUnlockedForViewer) => {
      if (!canReadProtectedBoardData || !boardId || !isUnlockedForViewer) return false;
      if (isStaff || boardVis !== 'members_only') return true;
      return hasMembership;
    },
    canSubscribeStandingsSummary: ({ isStandingsOnly, isScoreboardUnblocked }) => {
      if (!canReadProtectedBoardData || !isStandingsOnly || !isScoreboardUnblocked) {
        return false;
      }
      if (isStaff) return true;
      if (config.censorTilesBeforeEvent) return false;
      return scoreboardVis === 'public' || (scoreboardVis === 'members_only' && hasMembership);
    },
    canSubscribeBoardActivity: ({
      boardId,
      isStandingsOnly,
      isScoreboardUnblocked,
      isUnlockedForCaller,
    }) => {
      if (
        !canReadProtectedBoardData ||
        !isStandingsOnly ||
        !isScoreboardUnblocked ||
        !boardId ||
        !isUnlockedForCaller
      ) {
        return false;
      }
      if (isStaff) return true;
      if (config.censorTilesBeforeEvent) return false;
      return scoreboardVis === 'public' || (scoreboardVis === 'members_only' && hasMembership);
    },
  };
}

export type EventSessionUnsubscribe = () => void;

export interface EventSessionGateway {
  subscribeAppRegistry(
    onUpdate: (registry: AppRegistryConfig | null) => void,
    onError: (error: Error) => void
  ): EventSessionUnsubscribe;
  subscribeEvents(
    onUpdate: (events: EventMeta[]) => void,
    onError: (error: Error) => void
  ): EventSessionUnsubscribe;
  subscribeEventConfig(
    eventId: string,
    onUpdate: (config: EventConfig | null) => void,
    onError: (error: Error) => void
  ): EventSessionUnsubscribe;
  subscribeEventPrivateConfig(
    eventId: string,
    onUpdate: (privateConfig: EventPrivateConfig | null) => void,
    onError: (error: Error) => void
  ): EventSessionUnsubscribe;
  subscribeBoardTiles(
    eventId: string,
    onUpdate: (tilesDoc: PackedTilesDoc | null) => void,
    onError: (error: Error) => void
  ): EventSessionUnsubscribe;
  subscribeTeams(
    eventId: string,
    onUpdate: (teams: TeamDefinition[]) => void,
    onError: (error: Error) => void
  ): EventSessionUnsubscribe;
  subscribeAllTeamProgress(
    eventId: string,
    onUpdate: (progress: TeamProgress[]) => void,
    onError: (error: Error) => void
  ): EventSessionUnsubscribe;
  subscribeTeamProgressDoc?(
    eventId: string,
    teamId: string,
    onUpdate: (progress: TeamProgress | null) => void,
    onError: (error: Error) => void
  ): EventSessionUnsubscribe;
  subscribeBoardDoc?(
    eventId: string,
    boardId: string,
    onUpdate: (boardDoc: BoardDoc | null) => void,
    onError: (error: Error) => void
  ): EventSessionUnsubscribe;
  subscribeTeamAccess?(
    eventId: string,
    teamId: string,
    onUpdate: (access: TeamAccessDoc | null) => void,
    onError: (error: Error) => void
  ): EventSessionUnsubscribe;
  subscribeStandingsSummary?(
    eventId: string,
    onUpdate: (summary: StandingsSummaryDoc | null) => void,
    onError: (error: Error) => void
  ): EventSessionUnsubscribe;
  subscribeBoardActivity?(
    eventId: string,
    boardId: string,
    onUpdate: (activityDoc: BoardActivityDoc | null) => void,
    onError: (error: Error) => void
  ): EventSessionUnsubscribe;
  subscribeAdjustments?(
    eventId: string,
    teamIdFilter: string | null | undefined,
    onUpdate: (adjustments: ScoreAdjustment[]) => void,
    onError: (error: Error) => void
  ): EventSessionUnsubscribe;
}

interface ListenerEntry<T> {
  onUpdate: (value: T) => void;
  onError: (error: Error) => void;
}

export interface InMemoryEventSessionOptions {
  initialRegistry?: AppRegistryConfig | null;
  initialEvents?: EventMeta[];
  initialConfigs?: Record<string, EventConfig | null>;
  initialPrivateConfigs?: Record<string, EventPrivateConfig | null>;
  initialTilesDocs?: Record<string, PackedTilesDoc | null>;
  initialTeams?: Record<string, TeamDefinition[]>;
  initialProgress?: Record<string, TeamProgress[]>;
  initialBoardDocs?: Record<string, BoardDoc | null>;
  initialTeamAccess?: Record<string, TeamAccessDoc | null>;
  initialStandingsSummaries?: Record<string, StandingsSummaryDoc | null>;
  initialBoardActivity?: Record<string, BoardActivityDoc | null>;
  initialAdjustments?: Record<string, ScoreAdjustment[]>;
  deferInitialEmissions?: boolean;
}

export interface EventSessionListenerCounts {
  appRegistry: number;
  events: number;
  eventConfig: number;
  eventPrivateConfig: number;
  boardTiles: number;
  teams: number;
  teamProgress: number;
  boardDocs: number;
  teamAccess: number;
  standingsSummary: number;
  adjustments: number;
}

export interface KeyedListenerEnsureOptions<TValue> {
  scopeId: string;
  key: string;
  subscribe: (
    onUpdate: (value: TValue | null) => void,
    onError: (error: Error) => void
  ) => EventSessionUnsubscribe;
  onUpdate: (value: TValue | null) => void;
  onError?: (error: Error) => void;
  onScopeChange?: () => void;
}

export interface KeyedListenerCache<TValue> {
  ensure(options: KeyedListenerEnsureOptions<TValue>): void;
  clear(): void;
  getActiveScopeId(): string | null;
}

/**
 * Shared generation-guarded listener cache keyed by `(scopeId, key)`.
 * Tears down all cached listeners when `scopeId` changes and self-evicts
 * individual keys on either synchronous or asynchronous subscription errors.
 */
export function createKeyedListenerCache<TValue>(): KeyedListenerCache<TValue> {
  let generation = 0;
  let activeScopeId: string | null = null;
  const unsubs = new Map<string, EventSessionUnsubscribe>();

  const clear = (): void => {
    generation += 1;
    activeScopeId = null;
    for (const unsub of unsubs.values()) {
      unsub();
    }
    unsubs.clear();
  };

  return {
    ensure(options) {
      const { scopeId, key, subscribe, onUpdate, onError, onScopeChange } = options;
      if (!scopeId || !key) return;

      if (activeScopeId !== null && activeScopeId !== scopeId) {
        clear();
        onScopeChange?.();
      }
      activeScopeId = scopeId;

      const cacheKey = `${scopeId}::${key}`;
      if (unsubs.has(cacheKey)) return;

      const gen = generation;
      let syncErrored = false;
      let registered = false;

      const unsub = subscribe(
        (value) => {
          if (gen !== generation || activeScopeId !== scopeId) return;
          onUpdate(value);
        },
        (err) => {
          if (gen !== generation || activeScopeId !== scopeId) return;
          onError?.(err);
          if (registered) {
            const current = unsubs.get(cacheKey);
            if (current) {
              unsubs.delete(cacheKey);
              current();
            }
          } else {
            syncErrored = true;
          }
        }
      );

      if (syncErrored || gen !== generation || activeScopeId !== scopeId) {
        unsub();
        return;
      }

      unsubs.set(cacheKey, unsub);
      registered = true;
    },

    clear,

    getActiveScopeId() {
      return activeScopeId;
    },
  };
}

export interface InMemoryEventSessionGateway extends EventSessionGateway {
  emitAppRegistry(registry: AppRegistryConfig | null): void;
  emitAppRegistryError(error: Error): void;
  emitEvents(events: EventMeta[]): void;
  emitEventsError(error: Error): void;
  emitEventConfig(eventId: string, config: EventConfig | null): void;
  emitEventConfigError(eventId: string, error: Error): void;
  emitEventPrivateConfig(eventId: string, privateConfig: EventPrivateConfig | null): void;
  emitEventPrivateConfigError(eventId: string, error: Error): void;
  emitBoardTiles(eventId: string, tilesDoc: PackedTilesDoc | null): void;
  emitBoardTilesError(eventId: string, error: Error): void;
  emitTeams(eventId: string, teams: TeamDefinition[]): void;
  emitTeamsError(eventId: string, error: Error): void;
  emitTeamProgress(eventId: string, progress: TeamProgress[]): void;
  emitTeamProgressError(eventId: string, error: Error): void;
  emitBoardDoc(eventId: string, boardId: string, boardDoc: BoardDoc | null): void;
  emitBoardDocError(eventId: string, boardId: string, error: Error): void;
  emitTeamAccess(eventId: string, teamId: string, access: TeamAccessDoc | null): void;
  emitTeamAccessError(eventId: string, teamId: string, error: Error): void;
  emitAdjustments(eventId: string, adjustments: ScoreAdjustment[]): void;
  emitAdjustmentsError(eventId: string, error: Error): void;
  getListenerCounts(): EventSessionListenerCounts;
}

function addMapListener<T>(
  map: Map<string, Set<ListenerEntry<T>>>,
  key: string,
  entry: ListenerEntry<T>
): () => void {
  let set = map.get(key);
  if (!set) {
    set = new Set();
    map.set(key, set);
  }
  set.add(entry);
  return () => {
    const current = map.get(key);
    if (!current) return;
    current.delete(entry);
    if (current.size === 0) {
      map.delete(key);
    }
  };
}

function emitMapValue<T>(
  map: Map<string, Set<ListenerEntry<T>>>,
  key: string,
  value: T
): void {
  const entries = map.get(key);
  if (!entries) return;
  for (const entry of Array.from(entries)) {
    entry.onUpdate(value);
  }
}

function emitMapError<T>(
  map: Map<string, Set<ListenerEntry<T>>>,
  key: string,
  error: Error
): void {
  const entries = map.get(key);
  if (!entries) return;
  for (const entry of Array.from(entries)) {
    entry.onError(error);
  }
}

function countMapListeners<T>(map: Map<string, Set<ListenerEntry<T>>>): number {
  let count = 0;
  for (const set of map.values()) {
    count += set.size;
  }
  return count;
}

export function createInMemoryEventSessionGateway(
  options: InMemoryEventSessionOptions = {}
): InMemoryEventSessionGateway {
  const hasInitialRegistry = 'initialRegistry' in options;
  const hasInitialEvents = 'initialEvents' in options;
  const defer = Boolean(options.deferInitialEmissions);

  let registry: AppRegistryConfig | null = options.initialRegistry ?? null;
  let events: EventMeta[] = options.initialEvents ? [...options.initialEvents] : [];
  const configs = new Map<string, EventConfig | null>(
    Object.entries(options.initialConfigs ?? {})
  );
  const privateConfigs = new Map<string, EventPrivateConfig | null>(
    Object.entries(options.initialPrivateConfigs ?? {})
  );
  const tilesDocs = new Map<string, PackedTilesDoc | null>(
    Object.entries(options.initialTilesDocs ?? {})
  );
  const teamsMap = new Map<string, TeamDefinition[]>(
    Object.entries(options.initialTeams ?? {})
  );
  const progressMap = new Map<string, TeamProgress[]>(
    Object.entries(options.initialProgress ?? {})
  );
  const boardDocsMap = new Map<string, BoardDoc | null>(
    Object.entries(options.initialBoardDocs ?? {})
  );
  const teamAccessMap = new Map<string, TeamAccessDoc | null>(
    Object.entries(options.initialTeamAccess ?? {})
  );
  const standingsSummaryMap = new Map<string, StandingsSummaryDoc | null>(
    Object.entries(options.initialStandingsSummaries ?? {})
  );
  const boardActivityMap = new Map<string, BoardActivityDoc | null>(
    Object.entries(options.initialBoardActivity ?? {})
  );
  const adjustmentsMap = new Map<string, ScoreAdjustment[]>(
    Object.entries(options.initialAdjustments ?? {})
  );

  const registryListeners = new Set<ListenerEntry<AppRegistryConfig | null>>();
  const eventsListeners = new Set<ListenerEntry<EventMeta[]>>();
  const configListeners = new Map<string, Set<ListenerEntry<EventConfig | null>>>();
  const privateConfigListeners = new Map<
    string,
    Set<ListenerEntry<EventPrivateConfig | null>>
  >();
  const tilesListeners = new Map<string, Set<ListenerEntry<PackedTilesDoc | null>>>();
  const teamsListeners = new Map<string, Set<ListenerEntry<TeamDefinition[]>>>();
  const progressListeners = new Map<string, Set<ListenerEntry<TeamProgress[]>>>();
  const teamProgressDocListeners = new Map<
    string,
    Set<ListenerEntry<TeamProgress | null>>
  >();
  const boardDocListeners = new Map<string, Set<ListenerEntry<BoardDoc | null>>>();
  const teamAccessListeners = new Map<string, Set<ListenerEntry<TeamAccessDoc | null>>>();
  const standingsSummaryListeners = new Map<
    string,
    Set<ListenerEntry<StandingsSummaryDoc | null>>
  >();
  const boardActivityListeners = new Map<
    string,
    Set<ListenerEntry<BoardActivityDoc | null>>
  >();
  const adjustmentsListeners = new Map<string, Set<ListenerEntry<ScoreAdjustment[]>>>();

  return {
    subscribeAppRegistry(onUpdate, onError) {
      const entry: ListenerEntry<AppRegistryConfig | null> = { onUpdate, onError };
      registryListeners.add(entry);
      if (!defer && hasInitialRegistry) {
        onUpdate(registry);
      }
      return () => {
        registryListeners.delete(entry);
      };
    },

    subscribeEvents(onUpdate, onError) {
      const entry: ListenerEntry<EventMeta[]> = { onUpdate, onError };
      eventsListeners.add(entry);
      if (!defer && hasInitialEvents) {
        onUpdate([...events]);
      }
      return () => {
        eventsListeners.delete(entry);
      };
    },

    subscribeEventConfig(eventId, onUpdate, onError) {
      const entry: ListenerEntry<EventConfig | null> = { onUpdate, onError };
      const unsub = addMapListener(configListeners, eventId, entry);
      if (!defer && configs.has(eventId)) {
        onUpdate(configs.get(eventId) ?? null);
      }
      return unsub;
    },

    subscribeEventPrivateConfig(eventId, onUpdate, onError) {
      const entry: ListenerEntry<EventPrivateConfig | null> = { onUpdate, onError };
      const unsub = addMapListener(privateConfigListeners, eventId, entry);
      if (!defer && privateConfigs.has(eventId)) {
        onUpdate(privateConfigs.get(eventId) ?? null);
      }
      return unsub;
    },

    subscribeBoardTiles(eventId, onUpdate, onError) {
      const entry: ListenerEntry<PackedTilesDoc | null> = { onUpdate, onError };
      const unsub = addMapListener(tilesListeners, eventId, entry);
      if (!defer && tilesDocs.has(eventId)) {
        onUpdate(tilesDocs.get(eventId) ?? null);
      }
      return unsub;
    },

    subscribeTeams(eventId, onUpdate, onError) {
      const entry: ListenerEntry<TeamDefinition[]> = { onUpdate, onError };
      const unsub = addMapListener(teamsListeners, eventId, entry);
      if (!defer && teamsMap.has(eventId)) {
        onUpdate([...(teamsMap.get(eventId) ?? [])]);
      }
      return unsub;
    },

    subscribeAllTeamProgress(eventId, onUpdate, onError) {
      const entry: ListenerEntry<TeamProgress[]> = { onUpdate, onError };
      const unsub = addMapListener(progressListeners, eventId, entry);
      if (!defer && progressMap.has(eventId)) {
        onUpdate([...(progressMap.get(eventId) ?? [])]);
      }
      return unsub;
    },

    subscribeTeamProgressDoc(eventId, teamId, onUpdate, onError) {
      const key = `${eventId}:${teamId}`;
      const entry: ListenerEntry<TeamProgress | null> = { onUpdate, onError };
      const unsub = addMapListener(teamProgressDocListeners, key, entry);
      if (!defer && progressMap.has(eventId)) {
        const match = (progressMap.get(eventId) ?? []).find((p) => p.teamId === teamId) ?? null;
        onUpdate(match);
      }
      return unsub;
    },

    subscribeBoardDoc(eventId, boardId, onUpdate, onError) {
      const key = `${eventId}::${boardId}`;
      const entry: ListenerEntry<BoardDoc | null> = { onUpdate, onError };
      const unsub = addMapListener(boardDocListeners, key, entry);
      if (!defer && boardDocsMap.has(key)) {
        onUpdate(boardDocsMap.get(key) ?? null);
      }
      return unsub;
    },

    subscribeTeamAccess(eventId, teamId, onUpdate, onError) {
      const key = `${eventId}::${teamId}`;
      const entry: ListenerEntry<TeamAccessDoc | null> = { onUpdate, onError };
      const unsub = addMapListener(teamAccessListeners, key, entry);
      if (!defer && teamAccessMap.has(key)) {
        onUpdate(teamAccessMap.get(key) ?? null);
      }
      return unsub;
    },

    subscribeStandingsSummary(eventId, onUpdate, onError) {
      const entry: ListenerEntry<StandingsSummaryDoc | null> = { onUpdate, onError };
      const unsub = addMapListener(standingsSummaryListeners, eventId, entry);
      if (!defer && standingsSummaryMap.has(eventId)) {
        onUpdate(standingsSummaryMap.get(eventId) ?? null);
      }
      return unsub;
    },

    subscribeBoardActivity(eventId, boardId, onUpdate, onError) {
      const key = `${eventId}::${boardId}`;
      const entry: ListenerEntry<BoardActivityDoc | null> = { onUpdate, onError };
      const unsub = addMapListener(boardActivityListeners, key, entry);
      if (!defer && boardActivityMap.has(key)) {
        onUpdate(boardActivityMap.get(key) ?? null);
      }
      return unsub;
    },

    subscribeAdjustments(eventId, teamIdFilter, onUpdate, onError) {
      const key = teamIdFilter ? `${eventId}::${teamIdFilter}` : eventId;
      const entry: ListenerEntry<ScoreAdjustment[]> = { onUpdate, onError };
      const unsub = addMapListener(adjustmentsListeners, key, entry);
      if (!defer && adjustmentsMap.has(eventId)) {
        const list = adjustmentsMap.get(eventId) ?? [];
        onUpdate(teamIdFilter ? list.filter((a) => a.teamId === teamIdFilter) : [...list]);
      }
      return unsub;
    },

    emitAppRegistry(next) {
      registry = next;
      for (const entry of Array.from(registryListeners)) {
        entry.onUpdate(next);
      }
    },

    emitAppRegistryError(error) {
      for (const entry of Array.from(registryListeners)) {
        entry.onError(error);
      }
    },

    emitEvents(next) {
      events = [...next];
      for (const entry of Array.from(eventsListeners)) {
        entry.onUpdate([...next]);
      }
    },

    emitEventsError(error) {
      for (const entry of Array.from(eventsListeners)) {
        entry.onError(error);
      }
    },

    emitEventConfig(eventId, config) {
      configs.set(eventId, config);
      emitMapValue(configListeners, eventId, config);
    },

    emitEventConfigError(eventId, error) {
      emitMapError(configListeners, eventId, error);
    },

    emitEventPrivateConfig(eventId, privateConfig) {
      privateConfigs.set(eventId, privateConfig);
      emitMapValue(privateConfigListeners, eventId, privateConfig);
    },

    emitEventPrivateConfigError(eventId, error) {
      emitMapError(privateConfigListeners, eventId, error);
    },

    emitBoardTiles(eventId, tilesDoc) {
      tilesDocs.set(eventId, tilesDoc);
      emitMapValue(tilesListeners, eventId, tilesDoc);
    },

    emitBoardTilesError(eventId, error) {
      emitMapError(tilesListeners, eventId, error);
    },

    emitTeams(eventId, teams) {
      teamsMap.set(eventId, [...teams]);
      emitMapValue(teamsListeners, eventId, [...teams]);
    },

    emitTeamsError(eventId, error) {
      emitMapError(teamsListeners, eventId, error);
    },

    emitTeamProgress(eventId, progress) {
      progressMap.set(eventId, [...progress]);
      emitMapValue(progressListeners, eventId, [...progress]);
      const prefix = `${eventId}:`;
      for (const key of Array.from(teamProgressDocListeners.keys())) {
        if (!key.startsWith(prefix)) continue;
        const teamId = key.slice(prefix.length);
        const match = progress.find((p) => p.teamId === teamId) ?? null;
        emitMapValue(teamProgressDocListeners, key, match);
      }
    },

    emitTeamProgressError(eventId, error) {
      emitMapError(progressListeners, eventId, error);
      const prefix = `${eventId}:`;
      for (const key of Array.from(teamProgressDocListeners.keys())) {
        if (!key.startsWith(prefix)) continue;
        emitMapError(teamProgressDocListeners, key, error);
      }
    },

    emitBoardDoc(eventId, boardId, boardDoc) {
      const key = `${eventId}::${boardId}`;
      boardDocsMap.set(key, boardDoc);
      emitMapValue(boardDocListeners, key, boardDoc);
    },

    emitBoardDocError(eventId, boardId, error) {
      emitMapError(boardDocListeners, `${eventId}::${boardId}`, error);
    },

    emitTeamAccess(eventId, teamId, access) {
      const key = `${eventId}::${teamId}`;
      teamAccessMap.set(key, access);
      emitMapValue(teamAccessListeners, key, access);
    },

    emitTeamAccessError(eventId, teamId, error) {
      emitMapError(teamAccessListeners, `${eventId}::${teamId}`, error);
    },

    emitAdjustments(eventId, adjustments) {
      adjustmentsMap.set(eventId, [...adjustments]);
      emitMapValue(adjustmentsListeners, eventId, [...adjustments]);
      const prefix = `${eventId}::`;
      for (const key of Array.from(adjustmentsListeners.keys())) {
        if (!key.startsWith(prefix)) continue;
        const teamId = key.slice(prefix.length);
        emitMapValue(
          adjustmentsListeners,
          key,
          adjustments.filter((a) => a.teamId === teamId)
        );
      }
    },

    emitAdjustmentsError(eventId, error) {
      emitMapError(adjustmentsListeners, eventId, error);
      const prefix = `${eventId}::`;
      for (const key of Array.from(adjustmentsListeners.keys())) {
        if (!key.startsWith(prefix)) continue;
        emitMapError(adjustmentsListeners, key, error);
      }
    },

    getListenerCounts() {
      return {
        appRegistry: registryListeners.size,
        events: eventsListeners.size,
        eventConfig: countMapListeners(configListeners),
        eventPrivateConfig: countMapListeners(privateConfigListeners),
        boardTiles: countMapListeners(tilesListeners),
        teams: countMapListeners(teamsListeners),
        teamProgress:
          countMapListeners(progressListeners) + countMapListeners(teamProgressDocListeners),
        boardDocs: countMapListeners(boardDocListeners),
        teamAccess: countMapListeners(teamAccessListeners),
        standingsSummary: countMapListeners(standingsSummaryListeners),
        adjustments: countMapListeners(adjustmentsListeners),
      };
    },
  };
}
