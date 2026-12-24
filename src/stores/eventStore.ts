import { create } from 'zustand';
import type { EventConfig, EventMeta, PackedTilesDoc, TileDefinition } from '../types';
import { useConnectionStore } from './connectionStore';
import {
  subscribeAppRegistry,
  subscribeEvents,
  subscribeEventConfig,
  subscribeBoardTiles,
  getEventConfig,
  getBoardTiles,
} from '../services/firestore';
import { createLogger } from '../utils/logger';

const log = createLogger('Board');

export const DEFAULT_BASE_CONFIG: EventConfig = {
  id: 'default',
  pageTitle: 'OSRS Clan Bingo 2026',
  boardTitle: 'Clan Championship Board',
  organizationName: 'Community Platform',
  boardImageUrl: null,
  virtualWidth: 3000,
  virtualHeight: 2000,
  boardVisibility: 'public',
  setupModeEnabled: false,
  censorTilesBeforeEvent: false,
  scoreOnVerifiedOnly: true,
  unlockOnVerifiedOnly: false,
  enableOverviewPage: true,
  adminPrivateViewPolicy: 'allow_toggle',
  discordGuildId: null,
  displayNamePreference: 'discord',
  wikiApiUrl: 'https://oldschool.runescape.wiki/api.php',
  startTime: null,
  endTime: null,
  showTileNames: true,
  showScoreboard: true,
  maxPageWidth: 1600,
  welcomeMessage: null,
  evidenceFieldLabel: 'Evidence links:',
  loadFirstTeamByDefault: false,
  color: '#a0a0a0',
  statusStyles: null,
  themeOverrides: null,
  createdAt: Date.now(),
  updatedAt: Date.now(),
};

interface EventState {
  eventId: string;
  defaultSiteEventId: string;
  events: EventMeta[];
  config: EventConfig;
  tiles: Record<string, TileDefinition>;
  tileOrder: string[];
  isLoading: boolean;
  isLoaded: boolean;
  isInitialized: boolean;
  hasUserSelectedEvent: boolean;
  error: string | null;
  selectedTileId: string | null;

  setEventId: (id: string) => void;
  switchEvent: (id: string) => void;
  setSelectedTileId: (id: string | null) => void;
  loadEventData: (eventId?: string) => Promise<void>;
  subscribeEventRegistry: () => () => void;
  subscribeToEvent: (eventId?: string) => () => void;
}

export const useEventStore = create<EventState>((set, get) => ({
  eventId: 'default',
  defaultSiteEventId: 'default',
  events: [],
  config: DEFAULT_BASE_CONFIG,
  tiles: {},
  tileOrder: [],
  isLoading: false,
  isLoaded: false,
  isInitialized: false,
  hasUserSelectedEvent: false,
  error: null,
  selectedTileId: null,

  setEventId: (eventId) => set({ eventId, isLoaded: false }),

  switchEvent: (eventId) => {
    log.info(`Switching active viewed event to [${eventId}]`);
    set({
      eventId,
      hasUserSelectedEvent: true,
      isLoaded: false,
      tiles: {},
      tileOrder: [],
      selectedTileId: null,
    });
  },

  setSelectedTileId: (selectedTileId) => set({ selectedTileId }),

  loadEventData: async (eventId = 'default') => {
    set({ isLoading: true, error: null });
    log.debug(`Loading event data for [${eventId}]...`);
    try {
      const [config, packedTiles] = await Promise.all([
        getEventConfig(eventId),
        getBoardTiles(eventId),
      ]);

      const count = packedTiles?.tiles ? Object.keys(packedTiles.tiles).length : 0;
      set({
        config: config || { ...DEFAULT_BASE_CONFIG, id: eventId },
        tiles: packedTiles?.tiles || {},
        tileOrder: packedTiles?.tileOrder || [],
        isInitialized: Boolean(packedTiles && Object.keys(packedTiles.tiles).length > 0),
        isLoaded: true,
        isLoading: false,
      });
      log.info(`Loaded event [${eventId}] - Tiles: ${count}`);
    } catch (err: any) {
      log.warn('Could not fetch remote event data:', err);
      set({
        config: { ...DEFAULT_BASE_CONFIG, id: eventId },
        tiles: {},
        tileOrder: [],
        isInitialized: false,
        isLoaded: false,
        isLoading: false,
      });
    }
  },

  subscribeEventRegistry: () => {
    let latestRegistryActiveId: string | null = null;

    const unsubRegistry = subscribeAppRegistry(
      (reg) => {
        if (reg?.activeEventId) {
          latestRegistryActiveId = reg.activeEventId;
          set({ defaultSiteEventId: reg.activeEventId });
          if (!get().hasUserSelectedEvent && get().eventId !== reg.activeEventId) {
            set({ eventId: reg.activeEventId, isLoaded: false });
          }
        }
      },
      (err) => log.warn('Registry listener error:', err)
    );

    const unsubEvents = subscribeEvents(
      (events) => {
        set({ events });
        if (!get().hasUserSelectedEvent && !latestRegistryActiveId && events.length > 0) {
          const active = events.find((e) => e.status === 'active') || events[0];
          if (active && get().eventId === 'default' && active.id !== 'default') {
            set({ eventId: active.id, isLoaded: false });
          }
        }
      },
      (err) => log.warn('Events listener error:', err)
    );

    return () => {
      unsubRegistry();
      unsubEvents();
    };
  },

  subscribeToEvent: (eventId) => {
    const targetId = eventId || get().eventId || 'default';
    log.debug(`Setting up event subscription for [${targetId}]...`);
    let configReceived = false;
    let tilesReceived = false;

    const markLoadedIfReady = () => {
      if (configReceived && tilesReceived) {
        set({ isLoaded: true });
      }
    };

    const unsubConfig = subscribeEventConfig(
      targetId,
      (config) => {
        configReceived = true;
        if (config) {
          set({ config });
        } else {
          set({ config: { ...DEFAULT_BASE_CONFIG, id: targetId } });
        }
        markLoadedIfReady();
        useConnectionStore.getState().setIsDbConnected(true);
      },
      (err) => {
        log.warn('Config subscription offline / error:', err);
        useConnectionStore.getState().setIsDbConnected(false);
      }
    );

    const unsubTiles = subscribeBoardTiles(
      targetId,
      (doc: PackedTilesDoc | null) => {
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
        useConnectionStore.getState().setIsDbConnected(true);
      },
      (err) => {
        log.warn('Tiles subscription offline / error:', err);
        useConnectionStore.getState().setIsDbConnected(false);
      }
    );

    return () => {
      log.debug(`Cleaning up event subscriptions for [${targetId}]`);
      unsubConfig();
      unsubTiles();
    };
  },
}));
