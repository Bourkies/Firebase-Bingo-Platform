export type CapturedLogLevel = 'DEBUG' | 'LOG' | 'INFO' | 'WARN' | 'ERROR';

export interface CapturedLogEntry {
  id: number;
  timestamp: number;
  level: CapturedLogLevel;
  message: string;
  repeatCount: number;
}

export interface DevSessionContext {
  route: string;
  url: string;
  eventId: string;
  eventCount: number;
  tileCount: number;
  isEventLoaded: boolean;
  userSummary: string;
  connectionSummary: string;
}

const MAX_ENTRIES = 500;
const MAX_ARG_JSON_LENGTH = 1000;

let nextEntryId = 1;
let entries: CapturedLogEntry[] = [];
const listeners = new Set<() => void>();
let activeUninstall: (() => void) | null = null;
let notifyScheduled = false;

function flushListeners(): void {
  notifyScheduled = false;
  listeners.forEach((fn) => {
    try {
      fn();
    } catch {
      // Prevent listener errors from cascading through console capture
    }
  });
}

function notifyListeners(): void {
  if (notifyScheduled) return;
  notifyScheduled = true;
  if (typeof queueMicrotask === 'function') {
    queueMicrotask(flushListeners);
  } else {
    void Promise.resolve().then(flushListeners);
  }
}

function safeJsonStringify(value: unknown): string {
  const seen = new WeakSet<object>();
  try {
    const raw = JSON.stringify(value, (_key, val: unknown) => {
      if (typeof val === 'bigint') return val.toString();
      if (typeof val === 'object' && val !== null) {
        if (seen.has(val)) return '[Circular]';
        seen.add(val);
      }
      return val;
    });
    if (raw === undefined) return String(value);
    if (raw.length > MAX_ARG_JSON_LENGTH) {
      return `${raw.slice(0, MAX_ARG_JSON_LENGTH)}... [truncated ${raw.length - MAX_ARG_JSON_LENGTH} chars]`;
    }
    return raw;
  } catch {
    return String(value);
  }
}

function formatSingleArg(arg: unknown): string {
  if (arg === null) return 'null';
  if (arg === undefined) return 'undefined';
  if (typeof arg === 'string') return arg;
  if (typeof arg === 'number' || typeof arg === 'boolean' || typeof arg === 'bigint') {
    return String(arg);
  }
  if (arg instanceof Error) {
    const errWithCode = arg as Error & { code?: unknown };
    const codeSuffix = errWithCode.code ? `[${String(errWithCode.code)}]` : '';
    const stackLines = arg.stack
      ? arg.stack
          .split('\n')
          .slice(1, 4)
          .map((l) => l.trim())
          .filter(Boolean)
          .join(' | ')
      : '';
    return stackLines
      ? `${arg.name}${codeSuffix}: ${arg.message} (${stackLines})`
      : `${arg.name}${codeSuffix}: ${arg.message}`;
  }
  if (typeof arg === 'object') {
    return safeJsonStringify(arg);
  }
  return String(arg);
}

/**
 * Formats browser console arguments into clean plain text, stripping `%c` styling tokens
 * and their paired CSS style strings emitted by styled loggers like `createLogger`.
 */
export function formatConsoleArgs(args: unknown[]): string {
  if (args.length === 0) return '';

  let index = 0;
  const parts: string[] = [];

  if (typeof args[0] === 'string' && args[0].includes('%c')) {
    const styleMatches = args[0].match(/%c/g);
    const styleCount = styleMatches ? styleMatches.length : 0;
    const cleanedFirst = args[0].replace(/%c/g, '').trim();
    if (cleanedFirst) {
      parts.push(cleanedFirst);
    }
    index = 1 + styleCount;
  }

  for (; index < args.length; index++) {
    parts.push(formatSingleArg(args[index]));
  }

  return parts.join(' ').trim();
}

export function recordDevLog(level: CapturedLogLevel, args: unknown[]): void {
  const message = formatConsoleArgs(args);
  if (!message) return;

  const last = entries[entries.length - 1];
  if (last && last.level === level && last.message === message) {
    entries = [
      ...entries.slice(0, entries.length - 1),
      { ...last, timestamp: Date.now(), repeatCount: last.repeatCount + 1 },
    ];
    notifyListeners();
    return;
  }

  const entry: CapturedLogEntry = {
    id: nextEntryId++,
    timestamp: Date.now(),
    level,
    message,
    repeatCount: 1,
  };

  entries =
    entries.length >= MAX_ENTRIES
      ? [...entries.slice(entries.length - MAX_ENTRIES + 1), entry]
      : [...entries, entry];

  notifyListeners();
}

export function getDevLogs(): CapturedLogEntry[] {
  return entries;
}

export function clearDevLogs(): void {
  entries = [];
  notifyListeners();
}

export function subscribeDevLogs(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * Installs non-destructive interceptors on `console.{debug,log,info,warn,error}` and
 * global browser error events. Idempotent; returns an uninstall function that restores originals.
 */
export function installDevConsoleCapture(): () => void {
  if (activeUninstall) {
    return activeUninstall;
  }

  const origDebug = console.debug.bind(console);
  const origLog = console.log.bind(console);
  const origInfo = console.info.bind(console);
  const origWarn = console.warn.bind(console);
  const origError = console.error.bind(console);

  console.debug = (...args: unknown[]) => {
    recordDevLog('DEBUG', args);
    origDebug(...args);
  };
  console.log = (...args: unknown[]) => {
    recordDevLog('LOG', args);
    origLog(...args);
  };
  console.info = (...args: unknown[]) => {
    recordDevLog('INFO', args);
    origInfo(...args);
  };
  console.warn = (...args: unknown[]) => {
    recordDevLog('WARN', args);
    origWarn(...args);
  };
  console.error = (...args: unknown[]) => {
    recordDevLog('ERROR', args);
    origError(...args);
  };

  const hasWindow = typeof window !== 'undefined' && typeof window.addEventListener === 'function';

  const handleWindowError = (event: ErrorEvent) => {
    const location = event.filename ? ` @ ${event.filename}:${event.lineno}:${event.colno}` : '';
    const detail = event.error instanceof Error ? event.error : event.message || 'Uncaught error';
    recordDevLog('ERROR', [`[Uncaught Error]${location}`, detail]);
  };

  const handleUnhandledRejection = (event: PromiseRejectionEvent) => {
    recordDevLog('ERROR', ['[Unhandled Rejection]', event.reason]);
  };

  if (hasWindow) {
    window.addEventListener('error', handleWindowError);
    window.addEventListener('unhandledrejection', handleUnhandledRejection);
  }

  activeUninstall = () => {
    console.debug = origDebug;
    console.log = origLog;
    console.info = origInfo;
    console.warn = origWarn;
    console.error = origError;

    if (hasWindow) {
      window.removeEventListener('error', handleWindowError);
      window.removeEventListener('unhandledrejection', handleUnhandledRejection);
    }

    activeUninstall = null;
  };

  return activeUninstall;
}

function formatClockTime(ts: number): string {
  const d = new Date(ts);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  const ss = String(d.getSeconds()).padStart(2, '0');
  const ms = String(d.getMilliseconds()).padStart(3, '0');
  return `${hh}:${mm}:${ss}.${ms}`;
}

export function formatDevSessionReport(
  context: DevSessionContext,
  logEntries: CapturedLogEntry[] = entries
): string {
  const errorCount = logEntries.filter((e) => e.level === 'ERROR').length;
  const warnCount = logEntries.filter((e) => e.level === 'WARN').length;

  const headerLines = [
    `### Bingo Dev Session Report`,
    `- **Generated:** ${new Date().toISOString()}`,
    `- **URL:** ${context.url}`,
    `- **Route:** #${context.route}`,
    `- **Event:** ${context.eventId} (events: ${context.eventCount}, tiles: ${context.tileCount}, loaded: ${context.isEventLoaded})`,
    `- **User:** ${context.userSummary}`,
    `- **Connection:** ${context.connectionSummary}`,
    `- **Captured Entries:** ${logEntries.length} (errors: ${errorCount}, warnings: ${warnCount})`,
    '',
    '```text',
    ...logEntries.map((e) => {
      const suffix = e.repeatCount > 1 ? ` (x${e.repeatCount})` : '';
      return `[${formatClockTime(e.timestamp)}] [${e.level}] ${e.message}${suffix}`;
    }),
    '```',
  ];

  return headerLines.join('\n');
}
