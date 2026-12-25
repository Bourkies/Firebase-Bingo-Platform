import type {
  AppRegistryConfig,
  EventConfig,
  EventMeta,
  EventPrivateConfig,
  PackedTilesDoc,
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
    },

    emitTeamProgressError(eventId, error) {
      emitMapError(progressListeners, eventId, error);
    },

    getListenerCounts() {
      return {
        appRegistry: registryListeners.size,
        events: eventsListeners.size,
        eventConfig: countMapListeners(configListeners),
        eventPrivateConfig: countMapListeners(privateConfigListeners),
        boardTiles: countMapListeners(tilesListeners),
        teams: countMapListeners(teamsListeners),
        teamProgress: countMapListeners(progressListeners),
      };
    },
  };
}
