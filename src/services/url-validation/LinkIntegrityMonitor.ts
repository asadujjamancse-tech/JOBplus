/**
 * LinkIntegrityMonitor
 *
 * Monitors the health of all stored job apply URLs by periodically
 * validating them and reporting aggregate statistics.
 *
 * Architecture:
 * - Delegates per-URL checking to URLValidationService
 * - Processes jobs in batches to avoid rate limiting
 * - Retains an in-memory history of the last 100 health check runs
 * - Supports scheduled periodic checks via setInterval
 *
 * Usage:
 *   const monitor = new LinkIntegrityMonitor();
 *   await monitor.runHealthCheck(jobs);
 *   monitor.schedulePeriodicCheck(6); // every 6 hours
 *   console.log(monitor.getHealthReport());
 */

import { URLValidationService, UrlStatus } from './URLValidationService';

export interface JobLink {
  id: string;
  applyUrl: string;
}

export interface HealthCheckSummary {
  /** ISO timestamp when this check ran */
  runAt: string;
  /** Total number of URLs checked */
  total: number;
  /** URLs returning 2xx and not expired */
  valid: number;
  /** URLs whose content indicates the job is closed */
  expired: number;
  /** URLs returning 4xx/5xx or with invalid format */
  invalid: number;
  /** URLs that hit rate limits (429) */
  rateLimited: number;
  /** URLs that failed with a network or timeout error */
  errors: number;
  /** Duration of the full check in milliseconds */
  durationMs: number;
}

export interface HealthReport {
  /** Most recent check summary, or null if no check has run */
  latestCheck: HealthCheckSummary | null;
  /** Total number of checks performed this session */
  totalChecks: number;
  /** Average valid rate across all historical checks (0–1) */
  averageValidRate: number;
  /** History of last up-to-100 check summaries */
  history: HealthCheckSummary[];
}

export interface PerUrlCheckResult {
  jobId: string;
  url: string;
  status: UrlStatus;
  isExpired: boolean;
  isAccessible: boolean;
  responseTimeMs: number;
  error?: string;
}

const MAX_HISTORY = 100;

export class LinkIntegrityMonitor {
  private readonly validator: URLValidationService;
  private readonly history: HealthCheckSummary[] = [];
  private intervalHandle: ReturnType<typeof setInterval> | null = null;

  constructor(options: { timeout?: number } = {}) {
    this.validator = new URLValidationService({ timeout: options.timeout });
  }

  /**
   * Run a full health check against all provided job links.
   * Validates every URL, logs results as structured JSON, and stores
   * the summary in history.
   *
   * @param jobs - Array of job IDs and their apply URLs to validate
   * @param concurrency - Max simultaneous HTTP requests (default: 5)
   * @returns HealthCheckSummary with aggregate pass/fail counts
   */
  async runHealthCheck(
    jobs: JobLink[],
    concurrency = 5
  ): Promise<HealthCheckSummary> {
    const startTime = Date.now();
    const runAt = new Date().toISOString();

    console.log(
      JSON.stringify({
        level: 'info',
        service: 'LinkIntegrityMonitor',
        event: 'health_check_start',
        total: jobs.length,
        runAt,
      })
    );

    const urls = jobs.map(j => j.applyUrl);
    const validationResults = await this.validator.validateBatch(
      urls,
      concurrency
    );

    // Map results back to job IDs
    const perUrl: PerUrlCheckResult[] = validationResults.map((result, i) => ({
      jobId: jobs[i].id,
      url: result.url,
      status: result.status,
      isExpired: result.isExpired,
      isAccessible: result.isAccessible,
      responseTimeMs: result.responseTimeMs,
      error: result.error,
    }));

    // Log each individual result for audit trail
    for (const r of perUrl) {
      console.log(
        JSON.stringify({
          level: r.isAccessible ? 'debug' : 'warn',
          service: 'LinkIntegrityMonitor',
          event: 'url_check',
          jobId: r.jobId,
          url: r.url,
          status: r.status,
          isExpired: r.isExpired,
          isAccessible: r.isAccessible,
          responseTimeMs: r.responseTimeMs,
          error: r.error ?? null,
        })
      );
    }

    const summary: HealthCheckSummary = {
      runAt,
      total: perUrl.length,
      valid: perUrl.filter(r => r.status === UrlStatus.VALID || r.status === UrlStatus.REDIRECTED).length,
      expired: perUrl.filter(r => r.status === UrlStatus.EXPIRED || r.isExpired).length,
      invalid: perUrl.filter(r => r.status === UrlStatus.INVALID).length,
      rateLimited: perUrl.filter(r => r.status === UrlStatus.RATE_LIMITED).length,
      errors: perUrl.filter(r => r.status === UrlStatus.UNKNOWN).length,
      durationMs: Date.now() - startTime,
    };

    // Store in history, capped at MAX_HISTORY
    this.history.push(summary);
    if (this.history.length > MAX_HISTORY) {
      this.history.shift();
    }

    console.log(
      JSON.stringify({
        level: 'info',
        service: 'LinkIntegrityMonitor',
        event: 'health_check_complete',
        summary,
      })
    );

    return summary;
  }

  /**
   * Schedule a recurring health check at a fixed interval.
   * The check runs immediately when scheduled, then repeats every
   * `intervalHours` hours.
   *
   * Calling this method again replaces any existing schedule.
   *
   * @param intervalHours - Hours between each check
   * @param jobsFetcher - Async function that returns the current job list
   */
  schedulePeriodicCheck(
    intervalHours: number,
    jobsFetcher: () => Promise<JobLink[]>
  ): void {
    // Clear any existing schedule
    if (this.intervalHandle !== null) {
      clearInterval(this.intervalHandle);
      this.intervalHandle = null;
    }

    const intervalMs = intervalHours * 60 * 60 * 1000;

    const run = async () => {
      try {
        const jobs = await jobsFetcher();
        await this.runHealthCheck(jobs);
      } catch (err) {
        console.log(
          JSON.stringify({
            level: 'error',
            service: 'LinkIntegrityMonitor',
            event: 'scheduled_check_error',
            error: err instanceof Error ? err.message : String(err),
            timestamp: new Date().toISOString(),
          })
        );
      }
    };

    // Run immediately, then on interval
    void run();
    this.intervalHandle = setInterval(() => void run(), intervalMs);

    console.log(
      JSON.stringify({
        level: 'info',
        service: 'LinkIntegrityMonitor',
        event: 'schedule_registered',
        intervalHours,
        nextRunAt: new Date(Date.now() + intervalMs).toISOString(),
      })
    );
  }

  /**
   * Stop any active periodic check schedule.
   */
  stopSchedule(): void {
    if (this.intervalHandle !== null) {
      clearInterval(this.intervalHandle);
      this.intervalHandle = null;
      console.log(
        JSON.stringify({
          level: 'info',
          service: 'LinkIntegrityMonitor',
          event: 'schedule_stopped',
          timestamp: new Date().toISOString(),
        })
      );
    }
  }

  /**
   * Get a summary report of all health checks performed in this session.
   * Includes the latest result, total check count, and rolling averages.
   *
   * @returns HealthReport aggregating session history
   */
  getHealthReport(): HealthReport {
    const latestCheck = this.history.length > 0
      ? this.history[this.history.length - 1]
      : null;

    const totalChecks = this.history.length;

    const averageValidRate =
      totalChecks === 0
        ? 0
        : this.history.reduce((sum, h) => {
            return sum + (h.total > 0 ? h.valid / h.total : 0);
          }, 0) / totalChecks;

    return {
      latestCheck,
      totalChecks,
      averageValidRate: Math.round(averageValidRate * 10000) / 10000, // 4dp
      history: [...this.history],
    };
  }

  /**
   * Return the raw check history (up to last 100 runs).
   */
  getHistory(): HealthCheckSummary[] {
    return [...this.history];
  }

  /**
   * Clear the in-memory check history.
   */
  clearHistory(): void {
    this.history.length = 0;
  }
}
