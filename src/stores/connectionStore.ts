import { create } from 'zustand';
import { isUsingEmulators } from '../services/firebase';
import { createLogger } from '../utils/logger';

const log = createLogger('Connection');

interface ConnectionState {
  isOnline: boolean;
  isDbConnected: boolean;
  hasBoardLoaded: boolean;
  isReconnecting: boolean;
  lastSyncTime: number | null;

  setIsOnline: (status: boolean) => void;
  setIsDbConnected: (status: boolean) => void;
  setHasBoardLoaded: (status: boolean) => void;
  setIsReconnecting: (status: boolean) => void;
  recordSync: () => void;
  checkHealth: () => Promise<boolean>;
}

export const useConnectionStore = create<ConnectionState>((set, get) => ({
  isOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
  isDbConnected: isUsingEmulators ? false : typeof navigator !== 'undefined' ? navigator.onLine : true,
  hasBoardLoaded: false,
  isReconnecting: false,
  lastSyncTime: null,

  setIsOnline: (isOnline) => {
    log.info(`Browser online status: ${isOnline ? 'ONLINE' : 'OFFLINE'}`);
    set({ isOnline });
  },
  setIsDbConnected: (isDbConnected) => {
    if (get().isDbConnected !== isDbConnected) {
      log.info(`Firestore DB connection state: ${isDbConnected ? 'CONNECTED' : 'DISCONNECTED'}`);
    }
    set({ isDbConnected, isReconnecting: false });
  },
  setHasBoardLoaded: (hasBoardLoaded) => set({ hasBoardLoaded }),
  setIsReconnecting: (isReconnecting) => set({ isReconnecting }),
  recordSync: () => {
    log.debug('Firestore sync recorded.');
    set({ lastSyncTime: Date.now(), isDbConnected: true, isReconnecting: false });
  },

  checkHealth: async () => {
    if (typeof window === 'undefined' || !navigator.onLine) {
      set({ isDbConnected: false });
      return false;
    }

    if (isUsingEmulators) {
      const host = window.location.hostname;
      const candidateUrls = [
        `http://${host}:8080/`,
        'http://127.0.0.1:8080/',
        'http://localhost:8080/',
      ];

      for (const url of Array.from(new Set(candidateUrls))) {
        try {
          const controller = new AbortController();
          const timeoutId = setTimeout(() => controller.abort(), 1200);
          await fetch(url, {
            method: 'GET',
            mode: 'no-cors',
            signal: controller.signal,
          });
          clearTimeout(timeoutId);
          if (!get().isDbConnected) {
            log.info(`Firestore emulator health probe: CONNECTED (${url})`);
          }
          set({ isDbConnected: true, isReconnecting: false });
          return true;
        } catch {
          // try next candidate
        }
      }

      if (get().isDbConnected) {
        log.warn('Firestore emulator health probe: UNREACHABLE (port 8080)');
      }
      set({ isDbConnected: false });
      return false;
    }

    // Production mode: rely on navigator.onLine + snapshot sync events
    const online = navigator.onLine;
    set({ isDbConnected: online, isReconnecting: false });
    return online;
  },
}));

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => {
    useConnectionStore.getState().setIsOnline(true);
    useConnectionStore.getState().setIsReconnecting(true);
    useConnectionStore.getState().checkHealth();
  });

  window.addEventListener('offline', () => {
    useConnectionStore.getState().setIsOnline(false);
    useConnectionStore.getState().setIsDbConnected(false);
  });

  setTimeout(() => {
    useConnectionStore.getState().checkHealth();
  }, 100);

  setInterval(() => {
    useConnectionStore.getState().checkHealth();
  }, 8000);
}
