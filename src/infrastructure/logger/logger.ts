/**
 * logger.ts
 *
 * Structured JSON logger built on the native `console` API (zero dependencies).
 *
 * Features:
 * - Log levels: debug, info, warn, error
 * - Structured JSON output in production; human-readable in development
 * - `createLogger(service)` factory for per-module loggers
 * - Child logger support for adding persistent metadata (e.g. requestId)
 * - Automatic ISO timestamp on every line
 * - Log level filtering via LOG_LEVEL env var
 *
 * Usage:
 *   import { createLogger } from './infrastructure/logger/logger';
 *   const log = createLogger('JobFreshnessService');
 *   log.info('Assessed freshness', { jobId: '123', staleness: 'FRESH' });
 *   log.child({ requestId: 'abc-123' }).warn('Slow URL check', { ms: 4500 });
 */

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

export interface LogEntry {
  level: LogLevel;
  message: string;
  service: string;
  timestamp: string;
  [key: string]: unknown;
}

export interface Logger {
  debug(message: string, meta?: Record<string, unknown>): void;
  info(message: string, meta?: Record<string, unknown>): void;
  warn(message: string, meta?: Record<string, unknown>): void;
  error(message: string, meta?: Record<string, unknown>): void;
  /**
   * Create a child logger that merges the given metadata into every log entry.
   * Useful for attaching request IDs, user IDs, or job IDs to a series of logs.
   *
   * @param meta - Key-value pairs to merge into all child log entries
   */
  child(meta: Record<string, unknown>): Logger;
}

// ---------------------------------------------------------------------------
// Level ordering for filtering
// ---------------------------------------------------------------------------

const LEVEL_PRIORITY: Record<LogLevel, number> = {
  debug: 0,
  info: 1,
  warn: 2,
  error: 3,
};

// ---------------------------------------------------------------------------
// Environment detection
// ---------------------------------------------------------------------------

const IS_PRODUCTION =
  (process.env.NODE_ENV ?? 'development') === 'production';

/**
 * Resolve minimum log level from LOG_LEVEL env var.
 * Defaults to 'debug' in development, 'info' in production.
 */
function resolveMinLevel(): LogLevel {
  const envLevel = process.env.LOG_LEVEL?.toLowerCase() as LogLevel | undefined;
  if (envLevel && envLevel in LEVEL_PRIORITY) return envLevel;
  return IS_PRODUCTION ? 'info' : 'debug';
}

const MIN_LEVEL_PRIORITY = LEVEL_PRIORITY[resolveMinLevel()];

// ---------------------------------------------------------------------------
// ANSI colour helpers (development only)
// ---------------------------------------------------------------------------

const LEVEL_COLOURS: Record<LogLevel, string> = {
  debug: '\x1b[36m', // cyan
  info: '\x1b[32m',  // green
  warn: '\x1b[33m',  // yellow
  error: '\x1b[31m', // red
};
const RESET = '\x1b[0m';

// ---------------------------------------------------------------------------
// Core emit function
// ---------------------------------------------------------------------------

function emit(
  level: LogLevel,
  service: string,
  message: string,
  baseMeta: Record<string, unknown>,
  extra?: Record<string, unknown>
): void {
  // Filter below minimum level
  if (LEVEL_PRIORITY[level] < MIN_LEVEL_PRIORITY) return;

  const entry: LogEntry = {
    level,
    message,
    service,
    timestamp: new Date().toISOString(),
    ...baseMeta,
    ...(extra ?? {}),
  };

  if (IS_PRODUCTION) {
    // Production: compact JSON on a single line — easy to parse with tools
    const line = JSON.stringify(entry);
    if (level === 'error') {
      console.error(line);
    } else if (level === 'warn') {
      console.warn(line);
    } else {
      console.log(line);
    }
  } else {
    // Development: coloured, human-readable output
    const colour = LEVEL_COLOURS[level];
    const levelTag = `${colour}[${level.toUpperCase().padEnd(5)}]${RESET}`;
    const serviceTag = `\x1b[90m[${service}]${RESET}`;
    const ts = entry.timestamp;

    // Build a compact metadata string (exclude the core fields)
    const { level: _l, message: _m, service: _s, timestamp: _t, ...restMeta } = entry;
    const metaStr =
      Object.keys(restMeta).length > 0
        ? ' ' + JSON.stringify(restMeta)
        : '';

    const line = `${ts} ${levelTag} ${serviceTag} ${message}${metaStr}`;

    if (level === 'error') {
      console.error(line);
    } else if (level === 'warn') {
      console.warn(line);
    } else {
      console.log(line);
    }
  }
}

// ---------------------------------------------------------------------------
// Logger implementation
// ---------------------------------------------------------------------------

class LoggerImpl implements Logger {
  private readonly service: string;
  private readonly baseMeta: Record<string, unknown>;

  constructor(service: string, baseMeta: Record<string, unknown> = {}) {
    this.service = service;
    this.baseMeta = baseMeta;
  }

  debug(message: string, meta?: Record<string, unknown>): void {
    emit('debug', this.service, message, this.baseMeta, meta);
  }

  info(message: string, meta?: Record<string, unknown>): void {
    emit('info', this.service, message, this.baseMeta, meta);
  }

  warn(message: string, meta?: Record<string, unknown>): void {
    emit('warn', this.service, message, this.baseMeta, meta);
  }

  error(message: string, meta?: Record<string, unknown>): void {
    emit('error', this.service, message, this.baseMeta, meta);
  }

  /**
   * Return a new Logger that includes all of this logger's base metadata
   * plus the additional fields provided here.
   *
   * @param meta - Extra fields to attach to all child log entries
   */
  child(meta: Record<string, unknown>): Logger {
    return new LoggerImpl(this.service, { ...this.baseMeta, ...meta });
  }
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Create a named logger for a specific service or module.
 * The `service` string appears in every log entry so you can filter by module.
 *
 * @param service - Name of the service or module (e.g. 'URLValidationService')
 * @returns Logger instance bound to that service name
 *
 * @example
 * const log = createLogger('ScraperService');
 * log.info('Scrape started', { board: 'seek', keyword: 'software engineer' });
 * const reqLog = log.child({ requestId: 'req-abc-123' });
 * reqLog.warn('Rate limited by board', { board: 'seek', retryAfter: 30 });
 */
export function createLogger(service: string): Logger {
  return new LoggerImpl(service);
}

/**
 * Default root logger.
 * Prefer `createLogger(service)` in modules; use this for top-level scripts.
 */
export const logger = createLogger('app');
