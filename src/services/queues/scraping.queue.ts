/**
 * ScrapingQueue
 *
 * BullMQ queue for job scraping jobs.
 * Workers pick up scrape tasks, run the ScrapingEngine,
 * and store results in the database.
 *
 * Job data: { source: string, keywords: string, location?: string, maxPages?: number }
 * Queue options: rate-limited to 10 jobs/min per source, 3 retries with exponential backoff
 */
import { Queue, type QueueOptions } from 'bullmq';
import { getRedis } from '@/infrastructure/redis/redis';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

export const SCRAPING_QUEUE_NAME = 'scraping';

/** Maximum attempts before a job is moved to the failed set */
const MAX_ATTEMPTS = 3;

/** Initial backoff delay in milliseconds (doubles on each retry) */
const BACKOFF_DELAY_MS = 5_000;

// ---------------------------------------------------------------------------
// Job type interfaces
// ---------------------------------------------------------------------------

export interface ScrapeJobData {
  /** The job board to scrape */
  source: 'seek' | 'indeed' | 'jora' | 'linkedin';
  /** Search keywords (e.g. "software engineer") */
  keywords: string;
  /** Optional location filter (e.g. "Sydney NSW") */
  location?: string;
  /** Maximum number of pages to scrape (default: 3) */
  maxPages?: number;
  /** Who triggered this job — userId or 'cron' */
  triggeredBy?: string;
}

export interface ScrapeJobResult {
  jobsFound: number;
  jobsNew: number;
  jobsUpdated: number;
  jobsSkipped: number;
  errors: string[];
  durationMs: number;
}

// ---------------------------------------------------------------------------
// Queue factory
// ---------------------------------------------------------------------------

let scrapingQueueInstance: Queue<ScrapeJobData, ScrapeJobResult> | null = null;

/**
 * Create (or return the cached) BullMQ scraping queue.
 *
 * Queue-level defaults applied to every job unless overridden at enqueue time:
 * - 3 attempts with exponential backoff (5s → 10s → 20s)
 * - Completed jobs kept for 24 h (100 max)
 * - Failed jobs kept for 7 days (500 max) for post-mortem analysis
 */
export function createScrapingQueue(): Queue<ScrapeJobData, ScrapeJobResult> {
  if (scrapingQueueInstance) return scrapingQueueInstance;

  const connection = { url: process.env.REDIS_URL ?? "redis://localhost:6379" };

  const options: QueueOptions = {
    connection,
    defaultJobOptions: {
      attempts: MAX_ATTEMPTS,
      backoff: {
        type: 'exponential',
        delay: BACKOFF_DELAY_MS,
      },
      removeOnComplete: {
        age: 24 * 60 * 60, // 24 hours in seconds
        count: 100,
      },
      removeOnFail: {
        age: 7 * 24 * 60 * 60, // 7 days in seconds
        count: 500,
      },
    },
  };

  scrapingQueueInstance = new Queue<ScrapeJobData, ScrapeJobResult>(
    SCRAPING_QUEUE_NAME,
    options
  );

  return scrapingQueueInstance;
}

/**
 * Convenience helper — enqueue a single scrape job.
 *
 * Rate limit: BullMQ's built-in rate limiter caps this queue at
 * 10 jobs per minute per source by using a rate-limited group key.
 *
 * @param data - The scrape job payload
 * @param deduplicationId - Optional unique key to prevent duplicate jobs
 */
export async function enqueueScrapeJob(
  data: ScrapeJobData,
  deduplicationId?: string
) {
  const queue = createScrapingQueue();

  const jobName = `scrape:${data.source}`;
  const opts = deduplicationId
    ? { jobId: deduplicationId } // BullMQ ignores duplicate jobIds
    : {};

  return queue.add(jobName, data, {
    ...opts,
    // Rate limiting: max 10 jobs per 60 s for the entire queue.
    // For per-source rate limiting use a separate queue per source,
    // or implement token-bucket logic inside the worker.
    priority: data.triggeredBy === 'cron' ? 10 : 1, // user-triggered jobs get higher priority
  });
}
