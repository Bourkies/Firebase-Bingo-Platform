import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  clearDevLogs,
  formatConsoleArgs,
  formatDevSessionReport,
  getDevLogs,
  installDevConsoleCapture,
} from '../src/utils/devConsoleCapture';
import { useUIStore } from '../src/stores/uiStore';

describe('Dev Console Log Capture (src/utils/devConsoleCapture.ts)', () => {
  let uninstall: (() => void) | null = null;

  beforeEach(() => {
    clearDevLogs();
  });

  afterEach(() => {
    if (uninstall) {
      uninstall();
      uninstall = null;
    }
    vi.restoreAllMocks();
  });

  it('strips %c styling tokens and CSS style args from createLogger calls', () => {
    const formatted = formatConsoleArgs([
      '%c[Setup]%c[ERROR]',
      'color: #a855f7; font-weight: bold;',
      'color: #ef4444; font-weight: bold;',
      'Legacy import failed:',
      new Error('Permission denied'),
    ]);

    expect(formatted).toContain('[Setup][ERROR]');
    expect(formatted).not.toContain('%c');
    expect(formatted).not.toContain('font-weight');
    expect(formatted).toContain('Legacy import failed:');
    expect(formatted).toContain('Error: Permission denied');
  });

  it('serializes circular objects safely without throwing', () => {
    const circular: Record<string, unknown> = { name: 'tile_1' };
    circular.self = circular;
    const formatted = formatConsoleArgs(['Circular check:', circular]);
    expect(formatted).toContain('Circular check:');
    expect(formatted).toContain('"name":"tile_1"');
    expect(formatted).toContain('[Circular]');
  });

  it('captures console calls while forwarding and restores console methods cleanly on uninstall', () => {
    const origLog = console.log;
    const origError = console.error;
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});

    uninstall = installDevConsoleCapture();
    console.log('Booted app', { eventId: 'au_25' });
    console.error('Rule failed', { code: 'permission-denied' });

    const logs = getDevLogs();
    expect(logs).toHaveLength(2);
    expect(logs[0].level).toBe('LOG');
    expect(logs[0].message).toContain('Booted app {"eventId":"au_25"}');
    expect(logs[1].level).toBe('ERROR');
    expect(logs[1].message).toContain('Rule failed');

    uninstall();
    uninstall = null;

    clearDevLogs();
    expect(getDevLogs()).toHaveLength(0);

    // Restore spies for clean globals
    console.log = origLog;
    console.error = origError;
  });

  it('formats a structured session diagnostic report with counts and log lines', () => {
    vi.spyOn(console, 'info').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const uninstallFn = installDevConsoleCapture();
    uninstall = uninstallFn;

    console.info('Loaded board tiles');
    console.warn('Slow network detected');

    const report = formatDevSessionReport({
      route: 'setup',
      url: 'http://localhost:5173/#setup',
      eventId: 'default',
      eventCount: 1,
      tileCount: 74,
      isEventLoaded: true,
      userSummary: 'Zezima (discord_100000000000000001, siteAdmin=true)',
      connectionSummary: 'online=true, db=true, emulators=true',
    });

    expect(report).toContain('### Bingo Dev Session Report');
    expect(report).toContain('**Route:** #setup');
    expect(report).toContain('**Event:** default (events: 1, tiles: 74, loaded: true)');
    expect(report).toContain('(errors: 0, warnings: 1)');
    expect(report).toContain('[INFO] Loaded board tiles');
    expect(report).toContain('[WARN] Slow network detected');
  });

  it('automatically logs error and warning toasts into console and dev log capture', () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    uninstall = installDevConsoleCapture();

    useUIStore.getState().addToast({
      type: 'error',
      title: 'Update Failed',
      message: 'PERMISSION_DENIED',
      duration: 0,
    });
    useUIStore.getState().addToast({
      type: 'warning',
      title: 'Heads Up',
      message: 'Rate limited',
      duration: 0,
    });
    useUIStore.getState().addToast({
      type: 'success',
      title: 'Saved',
      message: 'All good',
      duration: 0,
    });
    useUIStore.getState().addToast({
      type: 'info',
      title: 'Info',
      message: 'Just FYI',
      duration: 0,
    });

    expect(errSpy).toHaveBeenCalledTimes(1);
    expect(warnSpy).toHaveBeenCalledTimes(1);

    const logs = getDevLogs();
    expect(logs).toHaveLength(2);
    expect(logs[0].level).toBe('ERROR');
    expect(logs[0].message).toContain('[UI][ERROR]');
    expect(logs[0].message).toContain('Update Failed: PERMISSION_DENIED');
    expect(logs[1].level).toBe('WARN');
    expect(logs[1].message).toContain('[UI][WARN]');
    expect(logs[1].message).toContain('Heads Up: Rate limited');

    useUIStore.getState().clearToasts();
  });

  it('collapses consecutive identical console entries with repeatCount and renders (xN)', () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    uninstall = installDevConsoleCapture();

    vi.useFakeTimers();
    try {
      vi.setSystemTime(1000);
      console.log('Repeated message');
      const firstTs = getDevLogs()[0].timestamp;

      vi.setSystemTime(5000);
      console.log('Repeated message');
      console.log('Repeated message');
      console.log('Repeated message');
      console.log('Repeated message');

      // Different level with same message starts a new entry
      console.warn('Repeated message');
      // Different message starts a new entry
      console.log('Something else');

      const logs = getDevLogs();
      expect(logs).toHaveLength(3);
      expect(logs[0].level).toBe('LOG');
      expect(logs[0].message).toBe('Repeated message');
      expect(logs[0].repeatCount).toBe(5);
      expect(logs[0].timestamp).toBeGreaterThan(firstTs);
      expect(logs[1].level).toBe('WARN');
      expect(logs[1].repeatCount).toBe(1);
      expect(logs[2].message).toBe('Something else');
      expect(logs[2].repeatCount).toBe(1);

      const report = formatDevSessionReport({
        route: 'board',
        url: 'http://localhost:5173/#board',
        eventId: 'default',
        eventCount: 1,
        tileCount: 10,
        isEventLoaded: true,
        userSummary: 'Tester',
        connectionSummary: 'online=true, db=true, emulators=true',
      });

      expect(report).toContain('[LOG] Repeated message (x5)');
      expect(report).toContain('[WARN] Repeated message\n');
      expect(report).toContain('[LOG] Something else');
    } finally {
      vi.useRealTimers();
    }
  });
});
