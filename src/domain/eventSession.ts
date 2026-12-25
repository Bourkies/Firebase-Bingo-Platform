import type {
  AppRegistryConfig,
  BoardDoc,
  EventConfig,
  EventMeta,
  EventPrivateConfig,
  PackedTilesDoc,
  ScoreAdjustment,
  StandingsSummaryDoc,
  TeamAccessDoc,
  TeamDefinition,
  TeamProgress,
} from '../types';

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
