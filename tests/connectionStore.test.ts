import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  createConnectionStore,
  type ConnectionEventTarget,
} from '../src/stores/connectionStore';
import { getLogLevel, setLogLevel } from '../src/utils/logger';

function makeEventTarget(): ConnectionEventTarget & {
  emit: (type: string) => void;
  getListenerCount: (type: string) => number;
} {
  const listeners = new Map<string, Set<EventListener>>();
  return {
    addEventListener(type, listener) {
      let set = listeners.get(type);
      if (!set) {
        set = new Set();
        listeners.set(type, set);
      }
      set.add(listener);
    },
    removeEventListener(type, listener) {
      listeners.get(type)?.delete(listener);
    },
    emit(type) {
      const set = listeners.get(type);
      if (!set) return;
      for (const listener of Array.from(set)) {
        listener(new Event(type));
      }
    },
    getListenerCount(type) {
      return listeners.get(type)?.size ?? 0;
    },
  };
}

describe('createConnectionStore & startConnectionMonitor', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('registers zero listeners and timers until startConnectionMonitor is called', async () => {
    const target = makeEventTarget();
    const fetchFn = vi.fn<typeof fetch>().mockResolvedValue(new Response());

    createConnectionStore({
      isUsingEmulators: true,
      getNavigatorOnline: () => true,
      getHostname: () => 'localhost',
      fetchFn,
      eventTarget: target,
      registerSyncListener: () => () => {},
    });

    await vi.advanceTimersByTimeAsync(20000);
    expect(target.getListenerCount('online')).toBe(0);
    expect(target.getListenerCount('offline')).toBe(0);
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it('polls on startup and interval, handles online/offline events, and tears down cleanly', async () => {
    let online = true;
    const target = makeEventTarget();
    const fetchFn = vi.fn<typeof fetch>().mockResolvedValue(new Response());

    const store = createConnectionStore({
      isUsingEmulators: true,
      getNavigatorOnline: () => online,
      getHostname: () => 'localhost',
      fetchFn,
      eventTarget: target,
      registerSyncListener: () => () => {},
      initialProbeDelayMs: 100,
      pollIntervalMs: 8000,
    });

    const stop = store.getState().startConnectionMonitor();
    expect(target.getListenerCount('online')).toBe(1);
    expect(target.getListenerCount('offline')).toBe(1);

    // Initial 100ms probe
    await vi.advanceTimersByTimeAsync(100);
    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(store.getState().isDbConnected).toBe(true);

    // 8s interval probe
    await vi.advanceTimersByTimeAsync(8000);
    expect(fetchFn).toHaveBeenCalledTimes(2);

    // Offline event updates state immediately
    online = false;
    target.emit('offline');
    expect(store.getState().isOnline).toBe(false);
    expect(store.getState().isDbConnected).toBe(false);

    // Online event marks reconnecting and triggers probe
    online = true;
    target.emit('online');
    expect(store.getState().isOnline).toBe(true);
    expect(store.getState().isReconnecting).toBe(true);
    await Promise.resolve();
    expect(fetchFn).toHaveBeenCalledTimes(3);

    // Teardown clears all listeners and timers
    stop();
    expect(target.getListenerCount('online')).toBe(0);
    expect(target.getListenerCount('offline')).toBe(0);

    await vi.advanceTimersByTimeAsync(30000);
    expect(fetchFn).toHaveBeenCalledTimes(3);
  });

  it('ref-counts StrictMode double-mounts and aborts in-flight probes on final teardown', async () => {
    const target = makeEventTarget();
    let capturedSignal: AbortSignal | undefined;
    let rejectFetch: ((reason: Error) => void) | null = null;

    const fetchFn = vi.fn<typeof fetch>((_input, init) => {
      capturedSignal = init?.signal ?? undefined;
      return new Promise<Response>((_resolve, reject) => {
        rejectFetch = reject;
      });
    });

    const store = createConnectionStore({
      isUsingEmulators: true,
      getNavigatorOnline: () => true,
      getHostname: () => 'localhost',
      fetchFn,
      eventTarget: target,
      registerSyncListener: () => () => {},
      initialProbeDelayMs: 50,
      pollIntervalMs: 8000,
    });

    const stop1 = store.getState().startConnectionMonitor();
    const stop2 = store.getState().startConnectionMonitor();
    expect(target.getListenerCount('online')).toBe(1);

    await vi.advanceTimersByTimeAsync(50);
    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(capturedSignal?.aborted).toBe(false);

    // Stopping first caller keeps monitor alive (and double-calling stop1 is a no-op)
    stop1();
    stop1();
    expect(target.getListenerCount('online')).toBe(1);
    expect(capturedSignal?.aborted).toBe(false);

    // Stopping last caller aborts in-flight fetch and removes listeners
    stop2();
    expect(target.getListenerCount('online')).toBe(0);
    expect(capturedSignal?.aborted).toBe(true);

    rejectFetch?.(new Error('aborted'));
    await Promise.resolve();
    expect(store.getState().isDbConnected).toBe(false);
  });

  it('registers sync listener once across double-mounts, records syncs, and unregisters on final teardown', () => {
    const target = makeEventTarget();
    const fetchFn = vi.fn<typeof fetch>().mockResolvedValue(new Response());

    let activeListener: (() => void) | null = null;
    const unregister = vi.fn(() => {
      activeListener = null;
    });
    const registerSyncListener = vi.fn((listener: () => void) => {
      activeListener = listener;
      return unregister;
    });

    const store = createConnectionStore({
      isUsingEmulators: true,
      getNavigatorOnline: () => true,
      getHostname: () => 'localhost',
      fetchFn,
      eventTarget: target,
      registerSyncListener,
      initialProbeDelayMs: 1000,
      pollIntervalMs: 8000,
    });

    expect(registerSyncListener).not.toHaveBeenCalled();

    const stop1 = store.getState().startConnectionMonitor();
    const stop2 = store.getState().startConnectionMonitor();
    expect(registerSyncListener).toHaveBeenCalledTimes(1);

    store.getState().setIsReconnecting(true);
    activeListener?.();
    expect(store.getState().isDbConnected).toBe(true);
    expect(store.getState().isReconnecting).toBe(false);
    const firstSyncTime = store.getState().lastSyncTime;
    expect(firstSyncTime).not.toBeNull();

    // First teardown keeps sync listener attached
    stop1();
    expect(unregister).not.toHaveBeenCalled();

    // Final teardown unregisters sync listener
    stop2();
    expect(unregister).toHaveBeenCalledTimes(1);

    store.getState().setIsDbConnected(false);
    store.getState().setIsReconnecting(true);
    activeListener?.();
    expect(store.getState().isDbConnected).toBe(false);
    expect(store.getState().isReconnecting).toBe(true);
    expect(store.getState().lastSyncTime).toBe(firstSyncTime);
  });

  it('logs recordSync only on disconnected/reconnecting -> connected transitions', () => {
    const prevLevel = getLogLevel();
    setLogLevel('DEBUG');
    const infoSpy = vi.spyOn(console, 'info').mockImplementation(() => {});
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});

    try {
      const store = createConnectionStore({
        isUsingEmulators: true,
        getNavigatorOnline: () => true,
        getHostname: () => 'localhost',
        eventTarget: null,
        registerSyncListener: () => () => {},
      });

      // Starts disconnected (emulator mode) -> first sync logs transition
      store.getState().recordSync();
      expect(infoSpy).toHaveBeenCalledTimes(1);
      expect(infoSpy.mock.calls[0].join(' ')).toContain('CONNECTED (via sync)');

      // Repeated syncs while connected emit no logs
      store.getState().recordSync();
      store.getState().recordSync();
      expect(infoSpy).toHaveBeenCalledTimes(1);
      expect(logSpy).not.toHaveBeenCalled();

      // Reconnecting -> sync logs transition again
      store.getState().setIsReconnecting(true);
      store.getState().recordSync();
      expect(infoSpy).toHaveBeenCalledTimes(2);
    } finally {
      setLogLevel(prevLevel);
      infoSpy.mockRestore();
      logSpy.mockRestore();
    }
  });
});
