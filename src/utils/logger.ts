export type LogLevel = 'TRACE' | 'DEBUG' | 'INFO' | 'WARN' | 'ERROR' | 'SILENT';

export const LOG_LEVEL_PRIORITIES: Record<LogLevel, number> = {
  TRACE: 0,
  DEBUG: 1,
  INFO: 2,
  WARN: 3,
  ERROR: 4,
  SILENT: 5,
};

// Default level: DEBUG in dev mode, WARN in production
function getDefaultLogLevel(): LogLevel {
  if (typeof window !== 'undefined') {
    const urlParams = new URLSearchParams(window.location.search);
    const urlLevel = urlParams.get('log_level')?.toUpperCase() as LogLevel;
    if (urlLevel && LOG_LEVEL_PRIORITIES[urlLevel] !== undefined) {
      return urlLevel;
    }

    const savedLevel = localStorage.getItem('BINGO_LOG_LEVEL')?.toUpperCase() as LogLevel;
    if (savedLevel && LOG_LEVEL_PRIORITIES[savedLevel] !== undefined) {
      return savedLevel;
    }
  }

  return typeof import.meta !== 'undefined' && import.meta.env?.DEV ? 'DEBUG' : 'WARN';
}

let currentLogLevel: LogLevel = getDefaultLogLevel();

export function setLogLevel(level: LogLevel): void {
  currentLogLevel = level;
  if (typeof window !== 'undefined') {
    localStorage.setItem('BINGO_LOG_LEVEL', level);
  }
}

export function getLogLevel(): LogLevel {
  return currentLogLevel;
}

export interface Logger {
  trace: (...args: any[]) => void;
  debug: (...args: any[]) => void;
  info: (...args: any[]) => void;
  warn: (...args: any[]) => void;
  error: (...args: any[]) => void;
}

export const MODULE_COLORS: Record<string, string> = {
  Auth: '#38bdf8',
  Firestore: '#f59e0b',
  Board: '#10b981',
  Canvas: '#8b5cf6',
  Prereqs: '#ec4899',
  Migration: '#06b6d4',
  BoardImport: '#06b6d4',
  Admin: '#ef4444',
  Teams: '#3b82f6',
  Connection: '#14b8a6',
  Setup: '#a855f7',
  Scoreboard: '#eab308',
  Captain: '#f97316',
  UI: '#ec4899',
  Default: '#94a3b8',
};

export function createLogger(moduleName: string): Logger {
  const modColor = MODULE_COLORS[moduleName] || MODULE_COLORS.Default;

  const shouldLog = (level: LogLevel): boolean => {
    return LOG_LEVEL_PRIORITIES[level] >= LOG_LEVEL_PRIORITIES[currentLogLevel];
  };

  const formatPrefix = (level: LogLevel) => {
    return [
      `%c[${moduleName}]%c[${level}]`,
      `color: ${modColor}; font-weight: bold; padding: 1px 4px; border-radius: 3px; background: rgba(255,255,255,0.06);`,
      `color: ${level === 'ERROR' ? '#ef4444' : level === 'WARN' ? '#f59e0b' : '#94a3b8'}; font-weight: bold; margin-left: 4px;`,
    ];
  };

  return {
    trace: (...args: any[]) => {
      if (shouldLog('TRACE')) {
        console.log(...formatPrefix('TRACE'), ...args);
      }
    },
    debug: (...args: any[]) => {
      if (shouldLog('DEBUG')) {
        console.log(...formatPrefix('DEBUG'), ...args);
      }
    },
    info: (...args: any[]) => {
      if (shouldLog('INFO')) {
        console.info(...formatPrefix('INFO'), ...args);
      }
    },
    warn: (...args: any[]) => {
      if (shouldLog('WARN')) {
        console.warn(...formatPrefix('WARN'), ...args);
      }
    },
    error: (...args: any[]) => {
      if (shouldLog('ERROR')) {
        console.error(...formatPrefix('ERROR'), ...args);
      }
    },
  };
}
