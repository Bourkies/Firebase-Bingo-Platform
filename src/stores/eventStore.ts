import { create } from 'zustand';
import type { BoardDoc, EventConfig, EventMeta, PackedTilesDoc, TileDefinition } from '../types';
import { buildDefaultEventConfig } from '../domain/eventLifecycle';
import { resolveFallbackEventId } from '../domain/navigation';
import {
  createKeyedListenerCache,
  type EventSessionGateway,
} from '../domain/eventSession';
import { firestoreEventSessionGateway } from '../services/firestore/eventSession';
import { useConnectionStore } from './connectionStore';
import { useUIStore } from './uiStore';
import { createLogger } from '../utils/logger';

const log = createLogger('Board');

const DEFAULT_REGISTRY_RETRY_DELAYS_MS = [1500, 4000, 10000, 20000];

export interface EventStoreHooks {
  onConnectionChange?: (connected: boolean) => void;
  onFirestoreError?: (err: unknown) => void;
  shouldSuppressAutoSelect?: () => boolean;
  retryDelaysMs?: number[];
}

export interface SubscribeToEventOptions {
  skipTiles?: boolean;
}

export interface EventState {
  eventId: string;
  defaultSiteEventId: string;
  siteTitle: string;
  events: EventMeta[];
  config: EventConfig;
  privateBoardImageUrl: string | null;
  privateBoardImageLowResUrl: string | null;
  privateRulesUrl: string | null;
  privateRecapUrl: string | null;
  tiles: Record<string, TileDefinition>;
  tileOrder: string[];
  boardDocsById: Record<string, BoardDoc>;
  isLoading: boolean;
  isLoaded: boolean;
  isConfigLoaded: boolean;
  isTilesLoaded: boolean;
  isInitialized: boolean;
  isRegistrySettled: boolean;
  isEventsSettled: boolean;
  hasUserSelectedEvent: boolean;
  error: string | null;
  selectedTileId: string | null;

  switchEvent: (id: string) => void;
  setSelectedTileId: (id: string | null) => void;
  applySavedPrivateConfig: (
    eventId: string,
    privateConfig: {
      boardImageUrl: string | null;
      boardImageLowResUrl: string | null;
      rulesUrl: string | null;
      recapUrl?: string | null;
    }
  ) => void;
  subscribeEventRegistry: () => () => void;
  subscribeEventConfigOnly: (eventId?: string) => () => void;
  subscribeBoardTilesOnly: (
    eventId?: string,
    options?: SubscribeToEventOptions
  ) => () => void;
  subscribePrivateConfig: (eventId: string) => () => void;
  ensureBoardDocSubscription: (
    eventId: string,
    boardId: string,
    scopeKey?: string
  ) => void;
  clearBoardDocSubscriptions: () => void;
}

function buildResetConfig(eventId: string, events: EventMeta[]): EventConfig {
  const meta = events.find((e) => e.id === eventId);
  return buildDefaultEventConfig({
    id: eventId,
    ...(meta
      ? {
          pageTitle: meta.title,
          organizationName: meta.organizationName,
        }
      : {}),
  });
}

function buildEventResetPatch(eventId: string, events: EventMeta[]): Partial<EventState> {
  return {
    eventId,
    config: buildResetConfig(eventId, events),
    privateBoardImageUrl: null,
    privateBoardImageLowResUrl: null,
    privateRulesUrl: null,
    privateRecapUrl: null,
    tiles: {},
    tileOrder: [],
    boardDocsById: {},
    isLoaded: false,
    isConfigLoaded: false,
    isTilesLoaded: false,
    isInitialized: false,
  };
}

export function createEventStore(
  gateway: EventSessionGateway,
  hooks?: EventStoreHooks
) {
  let registryGeneration = 0;
  let configGeneration = 0;
  let tilesGeneration = 0;
  let privateConfigGeneration = 0;
  const boardDocCache = createKeyedListenerCache<BoardDoc>();

  return create<EventState>((set, get) => ({
    eventId: 'default',
    defaultSiteEventId: 'default',
    siteTitle: 'OSRS Clan Bingo',
    events: [],
    config: buildDefaultEventConfig(),
    privateBoardImageUrl: null,
    privateBoardImageLowResUrl: null,
    privateRulesUrl: null,
    privateRecapUrl: null,
    tiles: {},
    tileOrder: [],
    boardDocsById: {},
    isLoading: false,
    isLoaded: false,
    isConfigLoaded: false,
    isTilesLoaded: false,
    isInitialized: false,
    isRegistrySettled: false,
    isEventsSettled: false,
    hasUserSelectedEvent: false,
    error: null,
    selectedTileId: null,

    switchEvent: (eventId) => {
      log.info(`Switching active viewed event to [${eventId}]`);
      configGeneration += 1;
      tilesGeneration += 1;
      privateConfigGeneration += 1;
      boardDocCache.clear();
      set({
        ...buildEventResetPatch(eventId, get().events),
        hasUserSelectedEvent: true,
        selectedTileId: null,
      });
    },

    setSelectedTileId: (selectedTileId) => set({ selectedTileId }),

    applySavedPrivateConfig: (eventId, privateConfig) => {
      if (get().eventId !== eventId) return;
      set({
        privateBoardImageUrl: privateConfig.boardImageUrl?.trim() || null,
        privateBoardImageLowResUrl: privateConfig.boardImageLowResUrl?.trim() || null,
        privateRulesUrl: privateConfig.rulesUrl?.trim() || null,
        privateRecapUrl:
          privateConfig.recapUrl !== undefined
            ? privateConfig.recapUrl?.trim() || null
            : get().privateRecapUrl,
      });
    },

    subscribeEventRegistry: () => {
      const gen = ++registryGeneration;
      const retryDelaysMs = hooks?.retryDelaysMs ?? DEFAULT_REGISTRY_RETRY_DELAYS_MS;

      let registryUnsub: (() => void) | null = null;
      let eventsUnsub: (() => void) | null = null;
      let registryRetryTimer: ReturnType<typeof setTimeout> | null = null;
      let eventsRetryTimer: ReturnType<typeof setTimeout> | null = null;

      const clearRegistryListener = () => {
        if (registryRetryTimer !== null) {
          clearTimeout(registryRetryTimer);
          registryRetryTimer = null;
        }
        if (registryUnsub) {
          const unsub = registryUnsub;
          registryUnsub = null;
          unsub();
        }
      };

      const clearEventsListener = () => {
        if (eventsRetryTimer !== null) {
          clearTimeout(eventsRetryTimer);
          eventsRetryTimer = null;
        }
        if (eventsUnsub) {
          const unsub = eventsUnsub;
          eventsUnsub = null;
          unsub();
        }
      };

      const attachRegistry = (attempt: number) => {
        if (gen !== registryGeneration) return;
        clearRegistryListener();
        let syncErrored = false;
        let registered = false;
        let nextAttempt = attempt;

        const unsub = gateway.subscribeAppRegistry(
          (reg) => {
            if (gen !== registryGeneration) return;
            nextAttempt = 0;
            if (reg) {
              const updates: Partial<EventState> = {
                siteTitle: reg.siteTitle || 'OSRS Clan Bingo',
                isRegistrySettled: true,
              };
              if (reg.activeEventId) {
                updates.defaultSiteEventId = reg.activeEventId;
                const suppressAuto = Boolean(hooks?.shouldSuppressAutoSelect?.());
                if (
                  !suppressAuto &&
                  !get().hasUserSelectedEvent &&
                  get().eventId !== reg.activeEventId
                ) {
                  Object.assign(updates, buildEventResetPatch(reg.activeEventId, get().events));
                  boardDocCache.clear();
                }
              }
              set(updates);
            } else {
              set({ isRegistrySettled: true });
            }
          },
          (err) => {
            if (gen !== registryGeneration) return;
            log.warn('Registry listener error:', err);
            syncErrored = true;
            if (registered) {
              clearRegistryListener();
            }
            set({ isRegistrySettled: true });
            if (nextAttempt < retryDelaysMs.length) {
              const delayMs = retryDelaysMs[nextAttempt];
              const retryAttempt = nextAttempt + 1;
              registryRetryTimer = setTimeout(() => {
                registryRetryTimer = null;
                if (gen !== registryGeneration) return;
                attachRegistry(retryAttempt);
              }, delayMs);
            }
          }
        );

        if (syncErrored || gen !== registryGeneration) {
          unsub();
          return;
        }
        registryUnsub = unsub;
        registered = true;
      };

      const attachEvents = (attempt: number) => {
        if (gen !== registryGeneration) return;
        clearEventsListener();
        let syncErrored = false;
        let registered = false;
        let nextAttempt = attempt;

        const unsub = gateway.subscribeEvents(
          (events) => {
            if (gen !== registryGeneration) return;
            nextAttempt = 0;
            const updates: Partial<EventState> = {
              events,
              isEventsSettled: true,
            };
            const suppressAuto = Boolean(hooks?.shouldSuppressAutoSelect?.());
            if (
              !suppressAuto &&
              !get().hasUserSelectedEvent &&
              get().eventId === 'default' &&
              events.length > 0
            ) {
              const fallbackId = resolveFallbackEventId({
                events,
                defaultSiteEventId: get().defaultSiteEventId,
              });
              if (fallbackId !== 'default') {
                Object.assign(updates, buildEventResetPatch(fallbackId, events));
                boardDocCache.clear();
              }
            }
            set(updates);
          },
          (err) => {
            if (gen !== registryGeneration) return;
            log.warn('Events listener error:', err);
            syncErrored = true;
            if (registered) {
              clearEventsListener();
            }
            set({ isEventsSettled: true });
            if (nextAttempt < retryDelaysMs.length) {
              const delayMs = retryDelaysMs[nextAttempt];
              const retryAttempt = nextAttempt + 1;
              eventsRetryTimer = setTimeout(() => {
                eventsRetryTimer = null;
                if (gen !== registryGeneration) return;
                attachEvents(retryAttempt);
              }, delayMs);
            }
          }
        );

        if (syncErrored || gen !== registryGeneration) {
          unsub();
          return;
        }
        eventsUnsub = unsub;
        registered = true;
      };

      attachRegistry(0);
      attachEvents(0);

      return () => {
        if (gen === registryGeneration) {
          registryGeneration += 1;
        }
        clearRegistryListener();
        clearEventsListener();
      };
    },

    subscribeEventConfigOnly: (eventId) => {
      const targetId = eventId || get().eventId || 'default';
      const gen = ++configGeneration;
      log.debug(`Setting up config subscription for [${targetId}]...`);

      const unsubConfig = gateway.subscribeEventConfig(
        targetId,
        (config) => {
          if (gen !== configGeneration || get().eventId !== targetId) return;
          const nextConfig = config ?? buildResetConfig(targetId, get().events);
          set({
            config: nextConfig,
            isConfigLoaded: true,
            isLoaded: get().isTilesLoaded,
          });
          hooks?.onConnectionChange?.(true);
        },
        (err) => {
          if (gen !== configGeneration || get().eventId !== targetId) return;
          log.warn('Config subscription offline / error:', err);
          if ((err as { code?: string })?.code !== 'permission-denied') {
            hooks?.onConnectionChange?.(false);
          }
        }
      );

      return () => {
        log.debug(`Cleaning up config subscription for [${targetId}]`);
        if (gen === configGeneration) {
          configGeneration += 1;
        }
        unsubConfig();
      };
    },

    subscribeBoardTilesOnly: (eventId, options) => {
      const targetId = eventId || get().eventId || 'default';
      const skipTiles = Boolean(options?.skipTiles);
      const gen = ++tilesGeneration;
      log.debug(`Setting up tiles subscription for [${targetId}] (skipTiles=${skipTiles})...`);

      if (skipTiles) {
        set({
          tiles: {},
          tileOrder: [],
          isInitialized: false,
          isTilesLoaded: true,
          isLoaded: get().isConfigLoaded,
        });
        return () => {
          if (gen === tilesGeneration) {
            tilesGeneration += 1;
          }
        };
      }

      const unsubTiles = gateway.subscribeBoardTiles(
        targetId,
        (doc: PackedTilesDoc | null) => {
          if (gen !== tilesGeneration || get().eventId !== targetId) return;
          if (doc && doc.tiles) {
            const count = Object.keys(doc.tiles).length;
            set({
              tiles: doc.tiles,
              tileOrder: doc.tileOrder || Object.keys(doc.tiles),
              isInitialized: count > 0,
              isTilesLoaded: true,
              isLoaded: get().isConfigLoaded,
            });
          } else {
            set({
              tiles: {},
              tileOrder: [],
              isInitialized: false,
              isTilesLoaded: true,
              isLoaded: get().isConfigLoaded,
            });
          }
          hooks?.onConnectionChange?.(true);
        },
        (err) => {
          if (gen !== tilesGeneration || get().eventId !== targetId) return;
          log.warn('Tiles subscription offline / error:', err);
          if ((err as { code?: string })?.code !== 'permission-denied') {
            hooks?.onConnectionChange?.(false);
          }
        }
      );

      return () => {
        log.debug(`Cleaning up tiles subscription for [${targetId}]`);
        if (gen === tilesGeneration) {
          tilesGeneration += 1;
        }
        unsubTiles();
      };
    },

    ensureBoardDocSubscription: (eventId, boardId, scopeKey) => {
      const subscribeBoardDoc = gateway.subscribeBoardDoc;
      if (!eventId || !boardId || !subscribeBoardDoc) return;
      if (get().eventId !== eventId) return;

      boardDocCache.ensure({
        scopeId: scopeKey ? `${eventId}::${scopeKey}` : eventId,
        key: boardId,
        subscribe: (onUpdate, onError) => subscribeBoardDoc(eventId, boardId, onUpdate, onError),
        onScopeChange: () => {
          if (Object.keys(get().boardDocsById).length > 0) {
            set({ boardDocsById: {} });
          }
        },
        onUpdate: (doc) => {
          if (get().eventId !== eventId) return;
          set((state) => {
            if (doc) {
              return {
                boardDocsById: {
                  ...state.boardDocsById,
                  [boardId]: doc,
                },
              };
            }
            if (!(boardId in state.boardDocsById)) return state;
            const next = { ...state.boardDocsById };
            delete next[boardId];
            return { boardDocsById: next };
          });
        },
        onError: (err) => {
          log.warn(`Board doc [${eventId}/${boardId}] unavailable:`, err);
        },
      });
    },

    clearBoardDocSubscriptions: () => {
      boardDocCache.clear();
      if (Object.keys(get().boardDocsById).length > 0) {
        set({ boardDocsById: {} });
      }
    },

    subscribePrivateConfig: (eventId) => {
      const targetId = eventId || get().eventId || 'default';
      const gen = ++privateConfigGeneration;

      const unsub = gateway.subscribeEventPrivateConfig(
        targetId,
        (priv) => {
          if (gen !== privateConfigGeneration || get().eventId !== targetId) return;
          set({
            privateBoardImageUrl: priv?.boardImageUrl ?? null,
            privateBoardImageLowResUrl: priv?.boardImageLowResUrl ?? null,
            privateRulesUrl: priv?.rulesUrl ?? null,
            privateRecapUrl: priv?.recapUrl ?? null,
          });
        },
        (err) => {
          if (gen !== privateConfigGeneration || get().eventId !== targetId) return;
          log.warn(`Private config unavailable for [${targetId}]:`, err);
          hooks?.onFirestoreError?.(err);
          set({
            privateBoardImageUrl: null,
            privateBoardImageLowResUrl: null,
            privateRulesUrl: null,
            privateRecapUrl: null,
          });
        }
      );

      return () => {
        if (gen === privateConfigGeneration) {
          privateConfigGeneration += 1;
        }
        unsub();
        set({
          privateBoardImageUrl: null,
          privateBoardImageLowResUrl: null,
          privateRulesUrl: null,
          privateRecapUrl: null,
        });
      };
    },
  }));
}

export const useEventStore = createEventStore(firestoreEventSessionGateway, {
  onConnectionChange: (connected) =>
    useConnectionStore.getState().setIsDbConnected(connected),
  onFirestoreError: (err) =>
    useConnectionStore.getState().reportFirestoreError(err),
  shouldSuppressAutoSelect: () => useUIStore.getState().pendingBareRoute !== null,
});
