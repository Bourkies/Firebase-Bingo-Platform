import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  createLogger,
  setLogLevel,
  getLogLevel,
  isDebugLoggingEnabled,
  setDebugLoggingEnabled,
  LOG_LEVEL_PRIORITIES,
} from '../src/utils/logger';

describe('Leveled Logger Engine (src/utils/logger.ts)', () => {
  beforeEach(() => {
    setLogLevel('DEBUG');
    vi.restoreAllMocks();
  });

  it('should get and set log levels correctly', () => {
    setLogLevel('WARN');
    expect(getLogLevel()).toBe('WARN');

    setLogLevel('TRACE');
    expect(getLogLevel()).toBe('TRACE');

    setLogLevel('ERROR');
    expect(getLogLevel()).toBe('ERROR');
  });

  it('should respect LOG_LEVEL_PRIORITIES ordering', () => {
    expect(LOG_LEVEL_PRIORITIES.TRACE).toBeLessThan(LOG_LEVEL_PRIORITIES.DEBUG);
    expect(LOG_LEVEL_PRIORITIES.DEBUG).toBeLessThan(LOG_LEVEL_PRIORITIES.INFO);
    expect(LOG_LEVEL_PRIORITIES.INFO).toBeLessThan(LOG_LEVEL_PRIORITIES.WARN);
    expect(LOG_LEVEL_PRIORITIES.WARN).toBeLessThan(LOG_LEVEL_PRIORITIES.ERROR);
    expect(LOG_LEVEL_PRIORITIES.ERROR).toBeLessThan(LOG_LEVEL_PRIORITIES.SILENT);
  });

  it('should suppress logs below the active log level', () => {
    const consoleDebugSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    const consoleInfoSpy = vi.spyOn(console, 'info').mockImplementation(() => {});
    const consoleWarnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    setLogLevel('WARN');
    const log = createLogger('TestModule');

    log.trace('Trace message');
    log.debug('Debug message');
    log.info('Info message');
    expect(consoleDebugSpy).not.toHaveBeenCalled();
    expect(consoleInfoSpy).not.toHaveBeenCalled();

    log.warn('Warn message');
    expect(consoleWarnSpy).toHaveBeenCalledTimes(1);

    log.error('Error message');
    expect(consoleErrorSpy).toHaveBeenCalledTimes(1);
  });

  it('should emit all logs when level is TRACE', () => {
    const consoleLogSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    const consoleInfoSpy = vi.spyOn(console, 'info').mockImplementation(() => {});
    const consoleWarnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    setLogLevel('TRACE');
    const log = createLogger('Auth');

    log.trace('trace log');
    log.debug('debug log');
    log.info('info log');
    log.warn('warn log');
    log.error('error log');

    expect(consoleLogSpy).toHaveBeenCalledTimes(2); // trace and debug use console.log
    expect(consoleInfoSpy).toHaveBeenCalledTimes(1);
    expect(consoleWarnSpy).toHaveBeenCalledTimes(1);
    expect(consoleErrorSpy).toHaveBeenCalledTimes(1);
  });

  it('should silence all logs when level is SILENT', () => {
    const consoleLogSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    const consoleInfoSpy = vi.spyOn(console, 'info').mockImplementation(() => {});
    const consoleWarnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    setLogLevel('SILENT');
    const log = createLogger('Firestore');

    log.trace('trace log');
    log.debug('debug log');
    log.info('info log');
    log.warn('warn log');
    log.error('error log');

    expect(consoleLogSpy).not.toHaveBeenCalled();
    expect(consoleInfoSpy).not.toHaveBeenCalled();
    expect(consoleWarnSpy).not.toHaveBeenCalled();
    expect(consoleErrorSpy).not.toHaveBeenCalled();
  });

  it('reports and toggles debug logging state cleanly', () => {
    setLogLevel('TRACE');
    expect(isDebugLoggingEnabled()).toBe(true);

    setLogLevel('DEBUG');
    expect(isDebugLoggingEnabled()).toBe(true);

    setLogLevel('INFO');
    expect(isDebugLoggingEnabled()).toBe(false);

    setLogLevel('WARN');
    expect(isDebugLoggingEnabled()).toBe(false);

    setLogLevel('ERROR');
    expect(isDebugLoggingEnabled()).toBe(false);

    setLogLevel('SILENT');
    expect(isDebugLoggingEnabled()).toBe(false);

    expect(setDebugLoggingEnabled(true)).toBe('DEBUG');
    expect(getLogLevel()).toBe('DEBUG');
    expect(isDebugLoggingEnabled()).toBe(true);

    expect(setDebugLoggingEnabled(false)).toBe('WARN');
    expect(getLogLevel()).toBe('WARN');
    expect(isDebugLoggingEnabled()).toBe(false);
  });
});
