import { create } from 'zustand';
import type { BoardDoc, EventConfig, EventMeta, PackedTilesDoc, TileDefinition } from '../types';
import { buildDefaultEventConfig } from '../domain/eventLifecycle';
import { resolveFallbackEventId } from '../domain/navigation';
import type { EventSessionGateway } from '../domain/eventSession';
import { firestoreEventSessionGateway } from '../services/firestore/eventSession';
import { useConnectionStore } from './connectionStore';
import { useUIStore } from './uiStore';
import { createLogger } from '../utils/logger';

const log = createLogger('Board');

export interface EventStoreHooks {
  onConnectionChange?: (connected: boolean) => void;
  onFirestoreError?: (err: unknown) => void;
  shouldSuppressAutoSelect?: () => boolean;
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
  subscribeToEvent: (eventId?: string, options?: SubscribeToEventOptions) => () => void;
  subscribePrivateConfig: (eventId: string) => () => void;
  ensureBoardDocSubscription: (eventId: string, boardId: string) => void;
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

export function createEventStore(
  gateway: EventSessionGateway,
  hooks?: EventStoreHooks
) {
  let registryGeneration = 0;
  let configGeneration = 0;
  let tilesGeneration = 0;
  let privateConfigGeneration = 0;
  let boardDocsGeneration = 0;
  const boardDocUnsubs = new Map<string, () => void>();

  const teardownBoardDocListeners = () => {
    boardDocsGeneration += 1;
    for (const unsub of boardDocUnsubs.values()) {
      unsub();
    }
    boardDocUnsubs.clear();
  };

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
      teardownBoardDocListeners();
      set({
        eventId,
        hasUserSelectedEvent: true,
        config: buildResetConfig(eventId, get().events),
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

      const unsubRegistry = gateway.subscribeAppRegistry(
        (reg) => {
          if (gen !== registryGeneration) return;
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
                updates.eventId = reg.activeEventId;
                updates.config = buildResetConfig(reg.activeEventId, get().events);
                updates.privateBoardImageUrl = null;
                updates.privateBoardImageLowResUrl = null;
                updates.privateRulesUrl = null;
                updates.privateRecapUrl = null;
                updates.tiles = {};
                updates.tileOrder = [];
                updates.boardDocsById = {};
                updates.isLoaded = false;
                updates.isConfigLoaded = false;
                updates.isTilesLoaded = false;
                updates.isInitialized = false;
                teardownBoardDocListeners();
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
          set({ isRegistrySettled: true });
        }
      );

      const unsubEvents = gateway.subscribeEvents(
        (events) => {
          if (gen !== registryGeneration) return;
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
              updates.eventId = fallbackId;
              updates.config = buildResetConfig(fallbackId, events);
              updates.privateBoardImageUrl = null;
              updates.privateBoardImageLowResUrl = null;
              updates.privateRulesUrl = null;
              updates.privateRecapUrl = null;
              updates.tiles = {};
              updates.tileOrder = [];
              updates.boardDocsById = {};
              updates.isLoaded = false;
              updates.isConfigLoaded = false;
              updates.isTilesLoaded = false;
              updates.isInitialized = false;
              teardownBoardDocListeners();
            }
          }
          set(updates);
        },
        (err) => {
          if (gen !== registryGeneration) return;
          log.warn('Events listener error:', err);
          set({ isEventsSettled: true });
        }
      );

      return () => {
        if (gen === registryGeneration) {
          registryGeneration += 1;
        }
        unsubRegistry();
        unsubEvents();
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

    subscribeToEvent: (eventId, options) => {
      const targetId = eventId || get().eventId || 'default';
      set({ isConfigLoaded: false, isTilesLoaded: false, isLoaded: false });
      const unsubConfig = get().subscribeEventConfigOnly(targetId);
      const unsubTiles = get().subscribeBoardTilesOnly(targetId, options);
      return () => {
        unsubConfig();
        unsubTiles();
      };
    },

    ensureBoardDocSubscription: (eventId, boardId) => {
      if (!eventId || !boardId || !gateway.subscribeBoardDoc) return;
      if (get().eventId !== eventId) return;
      const cacheKey = `${eventId}::${boardId}`;
      if (boardDocUnsubs.has(cacheKey)) return;
      const gen = boardDocsGeneration;

      const unsub = gateway.subscribeBoardDoc(
        eventId,
        boardId,
        (doc) => {
          if (gen !== boardDocsGeneration || get().eventId !== eventId) return;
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
        (err) => {
          if (gen !== boardDocsGeneration || get().eventId !== eventId) return;
          log.warn(`Board doc [${eventId}/${boardId}] unavailable:`, err);
          const unsubCurrent = boardDocUnsubs.get(cacheKey);
          if (unsubCurrent) {
            unsubCurrent();
            boardDocUnsubs.delete(cacheKey);
          }
        }
      );

      boardDocUnsubs.set(cacheKey, unsub);
    },

    clearBoardDocSubscriptions: () => {
      teardownBoardDocListeners();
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
