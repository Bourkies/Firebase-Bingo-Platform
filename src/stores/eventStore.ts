import { create } from 'zustand';
import type { EventConfig, EventMeta, PackedTilesDoc, TileDefinition } from '../types';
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
  isLoading: boolean;
  isLoaded: boolean;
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
  subscribeToEvent: (eventId?: string, options?: SubscribeToEventOptions) => () => void;
  subscribePrivateConfig: (eventId: string) => () => void;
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
  let eventGeneration = 0;
  let privateConfigGeneration = 0;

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
    isLoading: false,
    isLoaded: false,
    isInitialized: false,
    isRegistrySettled: false,
    isEventsSettled: false,
    hasUserSelectedEvent: false,
    error: null,
    selectedTileId: null,

    switchEvent: (eventId) => {
      log.info(`Switching active viewed event to [${eventId}]`);
      eventGeneration += 1;
      privateConfigGeneration += 1;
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
        isLoaded: false,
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
                updates.isLoaded = false;
                updates.isInitialized = false;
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
              updates.isLoaded = false;
              updates.isInitialized = false;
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

    subscribeToEvent: (eventId, options) => {
      const targetId = eventId || get().eventId || 'default';
      const skipTiles = Boolean(options?.skipTiles);
      const gen = ++eventGeneration;
      log.debug(`Setting up event subscription for [${targetId}] (skipTiles=${skipTiles})...`);
      let configReceived = false;
      let tilesReceived = skipTiles;

      if (skipTiles) {
        set({ tiles: {}, tileOrder: [], isInitialized: false });
      }

      const markLoadedIfReady = () => {
        if (configReceived && tilesReceived) {
          set({ isLoaded: true });
        }
      };

      const unsubConfig = gateway.subscribeEventConfig(
        targetId,
        (config) => {
          if (gen !== eventGeneration || get().eventId !== targetId) return;
          configReceived = true;
          if (config) {
            set({ config });
          } else {
            set({ config: buildResetConfig(targetId, get().events) });
          }
          markLoadedIfReady();
          hooks?.onConnectionChange?.(true);
        },
        (err) => {
          if (gen !== eventGeneration || get().eventId !== targetId) return;
          log.warn('Config subscription offline / error:', err);
          if ((err as { code?: string })?.code !== 'permission-denied') {
            hooks?.onConnectionChange?.(false);
          }
        }
      );

      const unsubTiles = skipTiles
        ? () => {}
        : gateway.subscribeBoardTiles(
            targetId,
            (doc: PackedTilesDoc | null) => {
              if (gen !== eventGeneration || get().eventId !== targetId) return;
              tilesReceived = true;
              if (doc && doc.tiles) {
                const count = Object.keys(doc.tiles).length;
                set({
                  tiles: doc.tiles,
                  tileOrder: doc.tileOrder || Object.keys(doc.tiles),
                  isInitialized: count > 0,
                });
              } else {
                set({ tiles: {}, tileOrder: [], isInitialized: false });
              }
              markLoadedIfReady();
              hooks?.onConnectionChange?.(true);
            },
            (err) => {
              if (gen !== eventGeneration || get().eventId !== targetId) return;
              log.warn('Tiles subscription offline / error:', err);
              if ((err as { code?: string })?.code !== 'permission-denied') {
                hooks?.onConnectionChange?.(false);
              }
            }
          );

      return () => {
        log.debug(`Cleaning up event subscriptions for [${targetId}]`);
        if (gen === eventGeneration) {
          eventGeneration += 1;
        }
        unsubConfig();
        unsubTiles();
      };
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
