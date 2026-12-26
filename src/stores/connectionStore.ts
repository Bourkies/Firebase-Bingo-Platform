import { create } from 'zustand';
import { isUsingEmulators as defaultIsUsingEmulators } from '../services/firebase';
import {
  registerFirestoreErrorListener as defaultRegisterErrorListener,
  registerFirestoreSyncListener as defaultRegisterSyncListener,
} from '../services/firestore/shared';
import { classifyFirestoreError } from '../utils/firestoreErrors';
import { createLogger } from '../utils/logger';

const log = createLogger('Connection');

export interface QuotaErrorBannerState {
  title: string;
  message: string;
  occurredAt: number;
}

export interface ConnectionEventTarget {
  addEventListener(type: string, listener: EventListener): void;
  removeEventListener(type: string, listener: EventListener): void;
}

export interface ConnectionStoreDeps {
  isUsingEmulators?: boolean;
  getNavigatorOnline?: () => boolean;
  getHostname?: () => string | null;
  fetchFn?: typeof fetch;
  eventTarget?: ConnectionEventTarget | null;
  registerSyncListener?: (listener: (meta?: { fromCache?: boolean }) => void) => () => void;
  registerErrorListener?: (listener: (err: unknown) => void) => () => void;
  initialProbeDelayMs?: number;
  pollIntervalMs?: number;
  probeTimeoutMs?: number;
}

export interface ConnectionState {
  isOnline: boolean;
  isDbConnected: boolean;
  isReconnecting: boolean;
  lastSyncTime: number | null;
  quotaError: QuotaErrorBannerState | null;

  setIsOnline: (status: boolean) => void;
  setIsDbConnected: (status: boolean) => void;
  setIsReconnecting: (status: boolean) => void;
  recordSync: (meta?: { fromCache?: boolean }) => void;
  reportFirestoreError: (err: unknown) => void;
  clearQuotaError: () => void;
  checkHealth: () => Promise<boolean>;
  startConnectionMonitor: () => () => void;
}

const defaultGetNavigatorOnline = (): boolean =>
  typeof navigator !== 'undefined' ? navigator.onLine : true;

const defaultGetHostname = (): string | null =>
  typeof window !== 'undefined' ? window.location.hostname : null;

const defaultEventTarget = (): ConnectionEventTarget | null =>
  typeof window !== 'undefined' ? window : null;

export function createConnectionStore(deps: ConnectionStoreDeps = {}) {
  const isUsingEmulators = deps.isUsingEmulators ?? defaultIsUsingEmulators;
  const getNavigatorOnline = deps.getNavigatorOnline ?? defaultGetNavigatorOnline;
  const getHostname = deps.getHostname ?? defaultGetHostname;
  const fetchFn = deps.fetchFn ?? (typeof fetch === 'function' ? fetch : undefined);
  const getEventTarget = () =>
    'eventTarget' in deps ? (deps.eventTarget ?? null) : defaultEventTarget();
  const registerSyncListener = deps.registerSyncListener ?? defaultRegisterSyncListener;
  const registerErrorListener = deps.registerErrorListener ?? defaultRegisterErrorListener;
  const initialProbeDelayMs = deps.initialProbeDelayMs ?? 100;
  const pollIntervalMs = deps.pollIntervalMs ?? 8000;
  const probeTimeoutMs = deps.probeTimeoutMs ?? 1200;

  let activeMonitorCount = 0;
  let initialTimerId: ReturnType<typeof setTimeout> | null = null;
  let pollIntervalId: ReturnType<typeof setInterval> | null = null;
  let activeAbortController: AbortController | null = null;
  let probeGeneration = 0;
  let boundTarget: ConnectionEventTarget | null = null;
  let handleOnline: EventListener | null = null;
  let handleOffline: EventListener | null = null;
  let unregisterSyncListener: (() => void) | null = null;
  let unregisterErrorListener: (() => void) | null = null;

  const cancelInFlightProbe = () => {
    probeGeneration += 1;
    if (activeAbortController) {
      activeAbortController.abort();
      activeAbortController = null;
    }
  };

  const teardownMonitorResources = () => {
    if (boundTarget && handleOnline && handleOffline) {
      boundTarget.removeEventListener('online', handleOnline);
      boundTarget.removeEventListener('offline', handleOffline);
    }
    boundTarget = null;
    handleOnline = null;
    handleOffline = null;

    if (unregisterSyncListener) {
      unregisterSyncListener();
      unregisterSyncListener = null;
    }

    if (unregisterErrorListener) {
      unregisterErrorListener();
      unregisterErrorListener = null;
    }

    if (initialTimerId !== null) {
      clearTimeout(initialTimerId);
      initialTimerId = null;
    }
    if (pollIntervalId !== null) {
      clearInterval(pollIntervalId);
      pollIntervalId = null;
    }
    cancelInFlightProbe();
  };

  const initialOnline = getNavigatorOnline();

  return create<ConnectionState>((set, get) => ({
    isOnline: initialOnline,
    isDbConnected: isUsingEmulators ? false : initialOnline,
    isReconnecting: false,
    lastSyncTime: null,
    quotaError: null,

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

    setIsReconnecting: (isReconnecting) => set({ isReconnecting }),

    recordSync: (meta) => {
      const prev = get();
      if (!prev.isDbConnected || prev.isReconnecting) {
        log.info('Firestore DB connection state: CONNECTED (via sync)');
      }
      set({
        lastSyncTime: Date.now(),
        isDbConnected: true,
        isReconnecting: false,
        ...(meta?.fromCache === false && prev.quotaError !== null ? { quotaError: null } : {}),
      });
    },

    reportFirestoreError: (err) => {
      const classified = classifyFirestoreError(err);
      if (classified.isQuotaExceeded) {
        log.error(`${classified.title}: ${classified.message}`, err);
        set({
          quotaError: {
            title: classified.title,
            message: classified.message,
            occurredAt: Date.now(),
          },
        });
      }
    },

    clearQuotaError: () => {
      set({ quotaError: null });
    },

    checkHealth: async () => {
      const currentGen = ++probeGeneration;
      if (activeAbortController) {
        activeAbortController.abort();
        activeAbortController = null;
      }

      const hostname = getHostname();
      if (!hostname || !getNavigatorOnline()) {
        if (currentGen === probeGeneration) {
          set({ isDbConnected: false });
        }
        return false;
      }

      if (isUsingEmulators && fetchFn) {
        const candidateUrls = Array.from(
          new Set([
            `http://${hostname}:8080/`,
            'http://127.0.0.1:8080/',
            'http://localhost:8080/',
          ])
        );

        for (const url of candidateUrls) {
          if (currentGen !== probeGeneration) return false;
          const controller = new AbortController();
          activeAbortController = controller;
          const timeoutId = setTimeout(() => controller.abort(), probeTimeoutMs);
          try {
            await fetchFn(url, {
              method: 'GET',
              mode: 'no-cors',
              signal: controller.signal,
            });
            clearTimeout(timeoutId);
            if (activeAbortController === controller) {
              activeAbortController = null;
            }
            if (currentGen !== probeGeneration) return false;
            if (!get().isDbConnected) {
              log.info(`Firestore emulator health probe: CONNECTED (${url})`);
            }
            set({ isDbConnected: true, isReconnecting: false });
            return true;
          } catch {
            clearTimeout(timeoutId);
            if (activeAbortController === controller) {
              activeAbortController = null;
            }
            if (currentGen !== probeGeneration) return false;
          }
        }

        if (currentGen !== probeGeneration) return false;
        if (get().isDbConnected) {
          log.warn('Firestore emulator health probe: UNREACHABLE (port 8080)');
        }
        set({ isDbConnected: false });
        return false;
      }

      const online = getNavigatorOnline();
      if (currentGen === probeGeneration) {
        set({ isDbConnected: online, isReconnecting: false });
      }
      return online;
    },

    startConnectionMonitor: () => {
      activeMonitorCount += 1;
      if (activeMonitorCount === 1) {
        const target = getEventTarget();
        if (target) {
          handleOnline = () => {
            get().setIsOnline(true);
            get().setIsReconnecting(true);
            void get().checkHealth();
          };
          handleOffline = () => {
            get().setIsOnline(false);
            get().setIsDbConnected(false);
          };
          target.addEventListener('online', handleOnline);
          target.addEventListener('offline', handleOffline);
          boundTarget = target;
        }

        unregisterSyncListener = registerSyncListener((meta) => get().recordSync(meta));
        unregisterErrorListener = registerErrorListener((err) => get().reportFirestoreError(err));

        initialTimerId = setTimeout(() => {
          initialTimerId = null;
          void get().checkHealth();
        }, initialProbeDelayMs);

        pollIntervalId = setInterval(() => {
          void get().checkHealth();
        }, pollIntervalMs);
      }

      let stopped = false;
      return () => {
        if (stopped) return;
        stopped = true;
        activeMonitorCount = Math.max(0, activeMonitorCount - 1);
        if (activeMonitorCount === 0) {
          teardownMonitorResources();
        }
      };
    },
  }));
}

export const useConnectionStore = createConnectionStore();

export const startConnectionMonitor = (): (() => void) =>
  useConnectionStore.getState().startConnectionMonitor();
