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
  wikiApiUrl: 'https://oldschool.runescape.wiki/api.php',
  startTime: null,
  endTime: null,
  showTileNames: true,
  showScoreboard: true,
  maxPageWidth: 1600,
  welcomeMessage: null,
  evidenceFieldLabel: 'Evidence links:',
  loadFirstTeamByDefault: false,
  promptForDisplayNameOnLogin: true,
  color: '#a0a0a0',
  statusStyles: null,
  themeOverrides: null,
  createdAt: Date.now(),
  updatedAt: Date.now(),
};

export const STARTER_TEMPLATE_TILES: Record<string, TileDefinition> = {
  tile_1: {
    id: 'tile_1',
    docId: 'tile_1',
    name: 'Barrows Gloves',
    description: 'Obtain a pair of Barrows Gloves or complete Recipe for Disaster.',
    points: 3,
    shape: 'hexagon',
    polygonPoints: [],
    bounds: { x: 300, y: 350, width: 280, height: 240 },
    rotation: 0,
    prerequisites: [],
    overrides: null,
    iconUrl: null,
    wikiUrl: 'https://oldschool.runescape.wiki/w/Barrows_gloves',
    tier: 'medium',
    category: 'questing',
    isCensored: false,
    customStyles: null,
  },
  tile_2: {
    id: 'tile_2',
    docId: 'tile_2',
    name: 'Fire Cape',
    description: 'Defeat TzTok-Jad in the TzHaar Fight Cave.',
    points: 2,
    shape: 'hexagon',
    polygonPoints: [],
    bounds: { x: 620, y: 350, width: 280, height: 240 },
    rotation: 0,
    prerequisites: [['tile_1']],
    overrides: null,
    iconUrl: null,
    wikiUrl: 'https://oldschool.runescape.wiki/w/Fire_cape',
    tier: 'medium',
    category: 'bossing',
    isCensored: false,
    customStyles: null,
  },
  tile_3: {
    id: 'tile_3',
    docId: 'tile_3',
    name: 'Zulrah Unique',
    description: 'Obtain any unique drop from Zulrah (Blowpipe, Magic Fang, Serpentine Visage, Onyx).',
    points: 4,
    shape: 'hexagon',
    polygonPoints: [],
    bounds: { x: 940, y: 350, width: 280, height: 240 },
    rotation: 0,
    prerequisites: [['tile_1']],
    overrides: null,
    iconUrl: null,
    wikiUrl: 'https://oldschool.runescape.wiki/w/Zulrah',
    tier: 'hard',
    category: 'bossing',
    isCensored: false,
    customStyles: null,
  },
  tile_4: {
    id: 'tile_4',
    docId: 'tile_4',
    name: 'Bandos Tassets',
    description: 'Obtain Bandos Tassets from General Graardor or his bodyguards.',
    points: 5,
    shape: 'hexagon',
    polygonPoints: [],
    bounds: { x: 1260, y: 350, width: 280, height: 240 },
    rotation: 0,
    prerequisites: [['tile_2', 'tile_3']],
    overrides: null,
    iconUrl: null,
    wikiUrl: 'https://oldschool.runescape.wiki/w/Bandos_tassets',
    tier: 'hard',
    category: 'gwd',
    isCensored: false,
    customStyles: null,
  },
  tile_5: {
    id: 'tile_5',
    docId: 'tile_5',
    name: 'Infernal Cape',
    description: 'Complete the Inferno and obtain the Infernal Cape.',
    points: 15,
    shape: 'triangle',
    polygonPoints: [],
    bounds: { x: 1580, y: 350, width: 280, height: 240 },
    rotation: 0,
    prerequisites: [['tile_4']],
    overrides: null,
    iconUrl: null,
    wikiUrl: 'https://oldschool.runescape.wiki/w/Infernal_cape',
    tier: 'elite',
    category: 'endgame',
    isCensored: false,
    customStyles: null,
  },
  tile_6: {
    id: 'tile_6',
    docId: 'tile_6',
    name: 'Torva Platebody',
    description: 'Obtain a Torva Platebody from Nex.',
    points: 10,
    shape: 'rectangle',
    polygonPoints: [],
    bounds: { x: 940, y: 640, width: 280, height: 240 },
    rotation: 0,
    prerequisites: [['tile_3']],
    overrides: null,
    iconUrl: null,
    wikiUrl: 'https://oldschool.runescape.wiki/w/Torva_platebody',
    tier: 'elite',
    category: 'nex',
    isCensored: false,
    customStyles: null,
  },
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
  updateLocalConfig: (partial: Partial<EventConfig>) => void;
  loadStarterTemplate: () => void;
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

  updateLocalConfig: (partial) => {
    set((state) => ({ config: { ...state.config, ...partial } }));
  },

  loadStarterTemplate: () => {
    log.info('Loaded starter template with 6 tiles');
    set({
      tiles: { ...STARTER_TEMPLATE_TILES },
      tileOrder: Object.keys(STARTER_TEMPLATE_TILES),
      selectedTileId: 'tile_1',
      isInitialized: true,
      isLoaded: true,
    });
  },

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
