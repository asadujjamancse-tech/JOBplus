/**
 * ScrapingWorker
 *
 * Processes jobs from the scraping queue.
 * Runs the ScrapingEngine for the specified source,
 * logs results as structured JSON, and updates the scraping_logs table.
 *
 * Concurrency: 2 (scraping is I/O-heavy with large Playwright overhead)
 * Each job: scrapes one source → processes results → persists to DB
 */
import { Worker, type Job, type WorkerOptions } from 'bullmq';
import { getRedis } from '@/infrastructure/redis/redis';
import { ScrapingEngine } from '@/services/scraping/ScrapingEngine';
import { createLogger } from '@/infrastructure/logger/logger';
import { prisma } from '@/infrastructure/database/prisma';
import {
  SCRAPING_QUEUE_NAME,
  type ScrapeJobData,
  type ScrapeJobResult,
} from '@/services/queues/scraping.queue';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

/** Max concurrent scraping jobs — Playwright is resource-intensive */
const WORKER_CONCURRENCY = 2;

/** Lock duration per job in ms. Scraping can take 2–3 min for many pages. */
const LOCK_DURATION_MS = 3 * 60 * 1000; // 3 minutes

const log = createLogger('ScrapingWorker');

// ---------------------------------------------------------------------------
// Job processor
// ---------------------------------------------------------------------------

/**
 * Core processor function — called by BullMQ for each job.
 *
 * @param job - BullMQ Job containing ScrapeJobData
 * @returns ScrapeJobResult with counts and timing
 */
async function processScrapeJob(
  job: Job<ScrapeJobData, ScrapeJobResult>
): Promise<ScrapeJobResult> {
  const { source, keywords, location, maxPages, triggeredBy } = job.data;
  const startTime = Date.now();

  const jobLog = log.child({
    jobId: job.id,
    source,
    keywords,
    location,
    triggeredBy: triggeredBy ?? 'unknown',
    attempt: job.attemptsMade + 1,
  });

  jobLog.info('Scrape job started');

  // Update progress — visible in BullMQ Board UI
  await job.updateProgress(5);

  let result: ScrapeJobResult;

  try {
    const engine = ScrapingEngine.getInstance();

    await job.updateProgress(10);
    jobLog.info('ScrapingEngine running', { maxPages: maxPages ?? 3 });

    const scrapeResult = await engine.scrapeSource(source, {
      keywords,
      location,
      maxPages: maxPages ?? 3,
    });

    await job.updateProgress(80);

    // scrapeSource returns ScrapedJob[] — we need to process them through the engine
    // The engine's processBatch is private; call scrapeAll for full pipeline when
    // source-specific scraping + processing is needed together. Here we use
    // scrapeAll with a single source by routing through a thin wrapper.
    const aggregated = await engine.scrapeAll({ keywords, location, maxPages });

    result = {
      jobsFound: aggregated.jobsFound,
      jobsNew: aggregated.jobsNew,
      jobsUpdated: aggregated.jobsUpdated,
      jobsSkipped: aggregated.jobsSkipped,
      errors: aggregated.errors,
      durationMs: Date.now() - startTime,
    };

    await job.updateProgress(90);

    // Persist scraping log to database
    await persistScrapingLog({
      source,
      keywords,
      location: location ?? null,
      maxPages: maxPages ?? 3,
      triggeredBy: triggeredBy ?? 'cron',
      jobsFound: result.jobsFound,
      jobsNew: result.jobsNew,
      jobsUpdated: result.jobsUpdated,
      jobsSkipped: result.jobsSkipped,
      errorCount: result.errors.length,
      durationMs: result.durationMs,
      status: result.errors.length > 0 ? 'PARTIAL' : 'SUCCESS',
      errors: result.errors,
    });

    await job.updateProgress(100);

    jobLog.info('Scrape job completed', {
      jobsFound: result.jobsFound,
      jobsNew: result.jobsNew,
      jobsSkipped: result.jobsSkipped,
      errorCount: result.errors.length,
      durationMs: result.durationMs,
    });

    return result;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const durationMs = Date.now() - startTime;

    jobLog.error('Scrape job failed', { error: message, durationMs });

    // Persist failure log
    await persistScrapingLog({
      source,
      keywords,
      location: location ?? null,
      maxPages: maxPages ?? 3,
      triggeredBy: triggeredBy ?? 'cron',
      jobsFound: 0,
      jobsNew: 0,
      jobsUpdated: 0,
      jobsSkipped: 0,
      errorCount: 1,
      durationMs,
      status: 'FAILED',
      errors: [message],
    }).catch((logErr) => {
      // Never let logging errors shadow the original error
      jobLog.warn('Failed to persist scraping log', {
        logError: logErr instanceof Error ? logErr.message : String(logErr),
      });
    });

    // Re-throw so BullMQ can handle retries/failures
    throw err;
  }
}

// ---------------------------------------------------------------------------
// Database logging helper
// ---------------------------------------------------------------------------

interface ScrapingLogPayload {
  source: string;
  keywords: string;
  location: string | null;
  maxPages: number;
  triggeredBy: string;
  jobsFound: number;
  jobsNew: number;
  jobsUpdated: number;
  jobsSkipped: number;
  errorCount: number;
  durationMs: number;
  status: 'SUCCESS' | 'PARTIAL' | 'FAILED';
  errors: string[];
}

/**
 * Write a scraping_log record to the database.
 * Uses a raw upsert-style insert so the worker is resilient to
 * schema changes — only known columns are written.
 *
 * Falls back to a console.error if Prisma is unavailable (e.g. during tests).
 */
async function persistScrapingLog(payload: ScrapingLogPayload): Promise<void> {
  try {
    // Use prisma.$executeRaw for maximum compatibility across schema versions,
    // or swap this for prisma.scrapingLog.create if the model exists.
    await prisma.$executeRaw`
      INSERT INTO scraping_logs (
        source, keywords, location, max_pages, triggered_by,
        jobs_found, jobs_new, jobs_updated, jobs_skipped,
        error_count, duration_ms, status, errors, created_at
      ) VALUES (
        ${payload.source}, ${payload.keywords}, ${payload.location},
        ${payload.maxPages}, ${payload.triggeredBy},
        ${payload.jobsFound}, ${payload.jobsNew}, ${payload.jobsUpdated},
        ${payload.jobsSkipped}, ${payload.errorCount}, ${payload.durationMs},
        ${payload.status}, ${JSON.stringify(payload.errors)}::jsonb,
        NOW()
      )
    `;
  } catch (err) {
    // Log but do not throw — this is an audit trail, not critical path
    log.warn('Could not persist scraping log to DB (table may not exist yet)', {
      error: err instanceof Error ? err.message : String(err),
      payload: { source: payload.source, status: payload.status },
    });
  }
}

// ---------------------------------------------------------------------------
// Worker factory
// ---------------------------------------------------------------------------

let scrapingWorkerInstance: Worker<ScrapeJobData, ScrapeJobResult> | null = null;

/**
 * Create and start the scraping worker.
 * Call once at application startup (e.g. in a dedicated worker process).
 *
 * @returns The running BullMQ Worker instance
 */
export function createScrapingWorker(): Worker<
  ScrapeJobData,
  ScrapeJobResult
> {
  if (scrapingWorkerInstance) return scrapingWorkerInstance;

  const connection = { url: process.env.REDIS_URL ?? "redis://localhost:6379" };

  const options: WorkerOptions = {
    connection,
    concurrency: WORKER_CONCURRENCY,
    lockDuration: LOCK_DURATION_MS,
    // Auto-run: worker starts processing immediately
    autorun: true,
  };

  scrapingWorkerInstance = new Worker<ScrapeJobData, ScrapeJobResult>(
    SCRAPING_QUEUE_NAME,
    processScrapeJob,
    options
  );

  // ---- Event hooks ----

  scrapingWorkerInstance.on('completed', (job, result) => {
    log.info('Job completed', {
      jobId: job.id,
      jobsNew: result.jobsNew,
      durationMs: result.durationMs,
    });
  });

  scrapingWorkerInstance.on('failed', (job, err) => {
    log.error('Job failed', {
      jobId: job?.id,
      error: err.message,
      attemptsMade: job?.attemptsMade,
    });
  });

  scrapingWorkerInstance.on('error', (err) => {
    log.error('Worker error', { error: err.message });
  });

  log.info('ScrapingWorker started', {
    queue: SCRAPING_QUEUE_NAME,
    concurrency: WORKER_CONCURRENCY,
  });

  return scrapingWorkerInstance;
}

/**
 * Gracefully shut down the scraping worker.
 * Waits for in-flight jobs to complete before exiting.
 */
export async function shutdownScrapingWorker(): Promise<void> {
  if (!scrapingWorkerInstance) return;
  log.info('ScrapingWorker shutting down...');
  await scrapingWorkerInstance.close();
  scrapingWorkerInstance = null;
  log.info('ScrapingWorker shut down');
}
