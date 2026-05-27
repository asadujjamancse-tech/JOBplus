/**
 * ValidationQueue
 *
 * BullMQ queue for URL validation jobs.
 * Workers pick up batches of job IDs, validate their URLs via
 * URLValidationService, and update job statuses in the database.
 *
 * Job data: { jobIds: string[] } — batch of job record IDs to validate
 * Rate limit: 30 validations/minute (enforced inside the worker)
 * Retries: 2 attempts with fixed 3 s delay
 */
import { Queue, type QueueOptions } from 'bullmq';
import { getRedis } from '@/infrastructure/redis/redis';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

export const VALIDATION_QUEUE_NAME = 'url-validation';

/** Number of retry attempts for a failed validation batch */
const MAX_ATTEMPTS = 2;

/** Fixed retry delay (ms) — validation failures are usually transient */
const RETRY_DELAY_MS = 3_000;

/** Recommended batch size when enqueuing — keeps each job short */
export const VALIDATION_BATCH_SIZE = 20;

// ---------------------------------------------------------------------------
// Job type interfaces
// ---------------------------------------------------------------------------

export interface ValidationJobData {
  /** Array of Prisma Job.id values to validate */
  jobIds: string[];
  /** Reason for this validation run (e.g. 'scheduled', 'post-scrape', 'user-request') */
  reason?: 'scheduled' | 'post-scrape' | 'user-request';
}

export interface ValidationJobResult {
  processed: number;
  valid: number;
  invalid: number;
  expired: number;
  errors: string[];
  durationMs: number;
}

// ---------------------------------------------------------------------------
// Queue factory
// ---------------------------------------------------------------------------

let validationQueueInstance: Queue<ValidationJobData, ValidationJobResult> | null =
  null;

/**
 * Create (or return the cached) BullMQ URL validation queue.
 *
 * Queue-level defaults:
 * - 2 attempts with a 3 s fixed backoff
 * - Completed jobs removed after 12 h (200 max)
 * - Failed jobs retained for 3 days (200 max)
 */
export function createValidationQueue(): Queue<
  ValidationJobData,
  ValidationJobResult
> {
  if (validationQueueInstance) return validationQueueInstance;

  const connection = { url: process.env.REDIS_URL ?? "redis://localhost:6379" };

  const options: QueueOptions = {
    connection,
    defaultJobOptions: {
      attempts: MAX_ATTEMPTS,
      backoff: {
        type: 'fixed',
        delay: RETRY_DELAY_MS,
      },
      removeOnComplete: {
        age: 12 * 60 * 60, // 12 hours
        count: 200,
      },
      removeOnFail: {
        age: 3 * 24 * 60 * 60, // 3 days
        count: 200,
      },
    },
  };

  validationQueueInstance = new Queue<ValidationJobData, ValidationJobResult>(
    VALIDATION_QUEUE_NAME,
    options
  );

  return validationQueueInstance;
}

/**
 * Convenience helper — enqueue a URL validation job for a batch of job IDs.
 * Automatically chunks large arrays into VALIDATION_BATCH_SIZE pieces
 * to keep individual jobs short and avoid BullMQ timeout pressure.
 *
 * @param jobIds  - Array of job record IDs to validate
 * @param reason  - Why this validation was triggered
 */
export async function enqueueValidationJobs(
  jobIds: string[],
  reason: ValidationJobData['reason'] = 'scheduled'
) {
  const queue = createValidationQueue();
  const jobs = [];

  // Chunk into batches
  for (let i = 0; i < jobIds.length; i += VALIDATION_BATCH_SIZE) {
    const batch = jobIds.slice(i, i + VALIDATION_BATCH_SIZE);
    jobs.push(
      queue.add(`validate:batch`, { jobIds: batch, reason })
    );
  }

  return Promise.all(jobs);
}
