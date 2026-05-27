/**
 * errors.ts
 *
 * Centralised error handling for the JobPulse API.
 *
 * Design principles:
 * - All application errors extend AppError so middleware can handle them uniformly.
 * - isOperational = true means the error is expected (bad input, not found, etc.)
 *   and should return a clean JSON response.
 * - isOperational = false means programmer error — log it and crash/restart.
 * - asyncHandler wraps async Express route handlers so thrown errors are forwarded
 *   to next() without boilerplate try/catch.
 * - withRetry provides exponential-backoff retries for transient failures.
 */

// Next.js API route error handler — no Express dependency needed

// ---------------------------------------------------------------------------
// Base error class
// ---------------------------------------------------------------------------

/**
 * Base class for all application-level errors.
 * Carries an HTTP status code, a machine-readable error code, and an
 * `isOperational` flag that distinguishes expected from unexpected failures.
 */
export class AppError extends Error {
  /** Machine-readable error code for clients to switch on. */
  public readonly code: string;
  /** HTTP status code to send in the response. */
  public readonly statusCode: number;
  /**
   * true  → expected, user-facing error (4xx) — log at warn level.
   * false → unexpected programmer/infrastructure error — log at error level.
   */
  public readonly isOperational: boolean;
  /** Optional structured metadata attached to the error. */
  public readonly meta?: Record<string, unknown>;

  constructor(
    message: string,
    code: string,
    statusCode: number,
    isOperational = true,
    meta?: Record<string, unknown>
  ) {
    super(message);
    this.name = this.constructor.name;
    this.code = code;
    this.statusCode = statusCode;
    this.isOperational = isOperational;
    this.meta = meta;
    // Restore prototype chain (required when targeting < ES2015)
    Object.setPrototypeOf(this, new.target.prototype);
    Error.captureStackTrace(this, this.constructor);
  }
}

// ---------------------------------------------------------------------------
// Derived error types
// ---------------------------------------------------------------------------

/**
 * Request payload failed schema or business-rule validation.
 * @example throw new ValidationError('email must be a valid address', { field: 'email' })
 */
export class ValidationError extends AppError {
  constructor(message: string, meta?: Record<string, unknown>) {
    super(message, 'VALIDATION_ERROR', 400, true, meta);
  }
}

/**
 * Requested resource does not exist.
 * @example throw new NotFoundError('Job not found', { jobId })
 */
export class NotFoundError extends AppError {
  constructor(message: string, meta?: Record<string, unknown>) {
    super(message, 'NOT_FOUND', 404, true, meta);
  }
}

/**
 * Caller is not authenticated or their token is invalid/expired.
 */
export class UnauthorizedError extends AppError {
  constructor(message = 'Authentication required', meta?: Record<string, unknown>) {
    super(message, 'UNAUTHORIZED', 401, true, meta);
  }
}

/**
 * Caller is authenticated but lacks permission for this action.
 */
export class ForbiddenError extends AppError {
  constructor(message = 'Insufficient permissions', meta?: Record<string, unknown>) {
    super(message, 'FORBIDDEN', 403, true, meta);
  }
}

/**
 * Too many requests from the caller or to a downstream service.
 * `retryAfterSeconds` will be surfaced in the Retry-After response header.
 */
export class RateLimitError extends AppError {
  public readonly retryAfterSeconds?: number;

  constructor(
    message = 'Rate limit exceeded',
    retryAfterSeconds?: number,
    meta?: Record<string, unknown>
  ) {
    super(message, 'RATE_LIMIT_EXCEEDED', 429, true, meta);
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

/**
 * Web scraping operation failed — e.g. CAPTCHA, blocked IP, site structure change.
 */
export class ScrapingError extends AppError {
  constructor(message: string, meta?: Record<string, unknown>) {
    super(message, 'SCRAPING_ERROR', 502, false, meta);
  }
}

/**
 * AI/LLM provider returned an error or an unusable response.
 */
export class AIError extends AppError {
  constructor(message: string, meta?: Record<string, unknown>) {
    super(message, 'AI_ERROR', 502, false, meta);
  }
}

/**
 * Database query or connection failed.
 */
export class DatabaseError extends AppError {
  constructor(message: string, meta?: Record<string, unknown>) {
    super(message, 'DATABASE_ERROR', 503, false, meta);
  }
}

/**
 * A stored job URL failed validation (returned 404, content indicates expired, etc.)
 */
export class UrlValidationError extends AppError {
  public readonly url: string;

  constructor(message: string, url: string, meta?: Record<string, unknown>) {
    super(message, 'URL_VALIDATION_ERROR', 422, true, { ...meta, url });
    this.url = url;
  }
}

/**
 * Conflict with existing resource state (e.g. duplicate record).
 */
export class ConflictError extends AppError {
  constructor(message: string, meta?: Record<string, unknown>) {
    super(message, 'CONFLICT', 409, true, meta);
  }
}

// ---------------------------------------------------------------------------
// Next.js API route error handler utilities
// ---------------------------------------------------------------------------

interface ErrorResponse {
  error: {
    code: string;
    message: string;
    meta?: Record<string, unknown>;
    requestId?: string;
  };
}

type ExpressLike = {
  headers: Record<string, string | string[] | undefined>;
  path: string;
  method: string;
};
type ResLike = { status: (c: number) => { json: (b: unknown) => void }; setHeader: (k: string, v: string) => void };
type NextLike = (err?: unknown) => void;

/**
 * Express error-handling middleware.
 * Must be registered AFTER all routes: `app.use(errorHandler)`.
 *
 * - Operational errors → structured JSON response at the error's status code.
 * - Non-operational errors → 500, message hidden from client, full stack logged.
 */
export function errorHandler(
  err: Error,
  req: ExpressLike,
  res: ResLike,
): void {
  const requestId = (req.headers['x-request-id'] as string) ?? undefined;

  if (err instanceof AppError && err.isOperational) {
    // Expected operational error — log at warn level
    console.warn(
      JSON.stringify({
        level: 'warn',
        service: 'errorHandler',
        code: err.code,
        message: err.message,
        statusCode: err.statusCode,
        meta: err.meta,
        requestId,
        path: req.path,
        method: req.method,
        timestamp: new Date().toISOString(),
      })
    );

    const body: ErrorResponse = {
      error: {
        code: err.code,
        message: err.message,
        ...(err.meta ? { meta: err.meta } : {}),
        ...(requestId ? { requestId } : {}),
      },
    };

    // Surface Retry-After header for rate limit errors
    if (err instanceof RateLimitError && err.retryAfterSeconds !== undefined) {
      res.setHeader('Retry-After', String(err.retryAfterSeconds));
    }

    res.status(err.statusCode).json(body);
    return;
  }

  // Unexpected/programmer error — log full detail, hide from client
  console.error(
    JSON.stringify({
      level: 'error',
      service: 'errorHandler',
      message: err.message,
      stack: err.stack,
      requestId,
      path: req.path,
      method: req.method,
      timestamp: new Date().toISOString(),
    })
  );

  res.status(500).json({
    error: {
      code: 'INTERNAL_SERVER_ERROR',
      message: 'An unexpected error occurred. Please try again later.',
      ...(requestId ? { requestId } : {}),
    },
  });
}

// ---------------------------------------------------------------------------
// asyncHandler — eliminates boilerplate try/catch in route handlers
// ---------------------------------------------------------------------------

type AsyncRouteHandler = (
  req: ExpressLike,
  res: ResLike,
  next: NextLike
) => Promise<unknown>;

/**
 * Wrap an async Express route handler so that any thrown error (or rejected
 * promise) is forwarded to next() and caught by errorHandler.
 *
 * @example
 * router.get('/jobs/:id', asyncHandler(async (req, res) => {
 *   const job = await jobService.findById(req.params.id);
 *   if (!job) throw new NotFoundError('Job not found');
 *   res.json(job);
 * }));
 */
export function asyncHandler(fn: AsyncRouteHandler) {
  return (req: ExpressLike, res: ResLike, next: NextLike): void => {
    fn(req, res, next).catch(next);
  };
}

// ---------------------------------------------------------------------------
// withRetry — generic retry utility with exponential back-off
// ---------------------------------------------------------------------------

export interface RetryOptions {
  maxAttempts: number;
  /** Base delay in milliseconds before the first retry. */
  delayMs: number;
  /** Multiplier applied to delayMs on each successive attempt. Defaults to 2. */
  backoffFactor?: number;
  /** Maximum delay cap in milliseconds. Defaults to 30 000. */
  maxDelayMs?: number;
  /**
   * Optional predicate — if provided, retry is only attempted when this
   * returns true for the thrown error. Useful to skip retrying 4xx errors.
   */
  retryIf?: (err: unknown) => boolean;
}

/**
 * Execute an async function with automatic retries and exponential back-off.
 *
 * @param fn          - Async function to attempt
 * @param maxAttempts - Maximum total attempts (including the first)
 * @param delayMs     - Initial delay between retries in milliseconds
 * @param options     - Extended options (backoff factor, max delay, predicate)
 * @returns The resolved value of fn on success
 * @throws  The last error if all attempts are exhausted
 *
 * @example
 * const data = await withRetry(() => fetch('https://api.example.com/data'), 3, 1000);
 */
export async function withRetry<T>(
  fn: () => Promise<T>,
  maxAttempts: number,
  delayMs: number,
  options: Partial<RetryOptions> = {}
): Promise<T> {
  const backoffFactor = options.backoffFactor ?? 2;
  const maxDelayMs = options.maxDelayMs ?? 30_000;
  const retryIf = options.retryIf;

  let lastError: unknown;
  let currentDelay = delayMs;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;

      const isLastAttempt = attempt === maxAttempts;
      const shouldRetry = retryIf ? retryIf(err) : true;

      if (isLastAttempt || !shouldRetry) {
        break;
      }

      console.warn(
        JSON.stringify({
          level: 'warn',
          service: 'withRetry',
          event: 'retry',
          attempt,
          maxAttempts,
          delayMs: currentDelay,
          error: err instanceof Error ? err.message : String(err),
          timestamp: new Date().toISOString(),
        })
      );

      await new Promise(resolve => setTimeout(resolve, currentDelay));
      currentDelay = Math.min(currentDelay * backoffFactor, maxDelayMs);
    }
  }

  throw lastError;
}
