/**
 * ValidationWorker
 *
 * Processes batches of job IDs from the URL validation queue.
 * For each job ID:
 *   1. Fetches the current applyUrl from the database
 *   2. Runs URLValidationService to check the URL
 *   3. Updates the job's status and lastValidatedAt fields
 *
 * Rate limit: URLValidationService internally limits concurrency to 5
 * simultaneous HTTP requests per batch, keeping us within job-board limits.
 * The queue is further limited to 30 validations/minute by worker concurrency
 * and the VALIDATION_BATCH_SIZE (20) per job.
 */
import { Worker, type Job, type WorkerOptions } from 'bullmq';
import { getRedis } from '@/infrastructure/redis/redis';
import {
  URLValidationService,
  UrlStatus,
} from '@/services/url-validation/URLValidationService';
import { prisma } from '@/infrastructure/database/prisma';
import { createLogger } from '@/infrastructure/logger/logger';
import {
  VALIDATION_QUEUE_NAME,
  type ValidationJobData,
  type ValidationJobResult,
} from '@/services/queues/validation.queue';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

/** Max concurrent validation jobs per worker process */
const WORKER_CONCURRENCY = 3;

/** Lock duration — each batch of 20 can take up to 30 s */
const LOCK_DURATION_MS = 60_000; // 1 minute

const log = createLogger('ValidationWorker');

// Singleton validator instance shared across all jobs
const validator = new URLValidationService({ timeout: 12_000 });

// ---------------------------------------------------------------------------
// Job status mapping
// ---------------------------------------------------------------------------

/**
 * Maps a UrlStatus to the Prisma JobStatus enum value stored in the DB.
 */
function urlStatusToJobStatus(
  urlStatus: UrlStatus
): 'ACTIVE' | 'EXPIRED' | 'INVALID' | 'REDIRECTED' {
  switch (urlStatus) {
    case UrlStatus.VALID:
      return 'ACTIVE';
    case UrlStatus.REDIRECTED:
      return 'REDIRECTED';
    case UrlStatus.EXPIRED:
      return 'EXPIRED';
    case UrlStatus.INVALID:
    case UrlStatus.UNKNOWN:
    case UrlStatus.RATE_LIMITED:
    default:
      return 'INVALID';
  }
}

// ---------------------------------------------------------------------------
// Job processor
// ---------------------------------------------------------------------------

async function processValidationJob(
  job: Job<ValidationJobData, ValidationJobResult>
): Promise<ValidationJobResult> {
  const { jobIds, reason } = job.data;
  const startTime = Date.now();

  const jobLog = log.child({
    jobId: job.id,
    batchSize: jobIds.length,
    reason: reason ?? 'scheduled',
    attempt: job.attemptsMade + 1,
  });

  jobLog.info('Validation job started');
  await job.updateProgress(5);

  const result: ValidationJobResult = {
    processed: 0,
    valid: 0,
    invalid: 0,
    expired: 0,
    errors: [],
    durationMs: 0,
  };

  // Step 1: Fetch current applyUrl for each job ID from the database
  let jobRecords: { id: string; applyUrl: string }[] = [];
  try {
    jobRecords = await prisma.job.findMany({
      where: { id: { in: jobIds } },
      select: { id: true, applyUrl: true },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    jobLog.error('Failed to fetch job records from DB', { error: message });
    throw err; // Trigger BullMQ retry
  }

  await job.updateProgress(20);

  if (jobRecords.length === 0) {
    jobLog.warn('No job records found for provided IDs', { jobIds });
    return { ...result, durationMs: Date.now() - startTime };
  }

  // Step 2: Validate all URLs concurrently (capped at 5 concurrent by URLValidationService)
  const urls = jobRecords.map((r) => r.applyUrl);
  let validationResults;

  try {
    validationResults = await validator.validateBatch(urls, 5);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    jobLog.error('URLValidationService.validateBatch failed', { error: message });
    throw err;
  }

  await job.updateProgress(70);

  // Step 3: Update each job record in the database
  const updatePromises = jobRecords.map(async (record, index) => {
    const validation = validationResults[index];
    if (!validation) return;

    const newStatus = urlStatusToJobStatus(validation.status);
    const finalUrl =
      validation.finalUrl && validation.finalUrl !== record.applyUrl
        ? validation.finalUrl
        : undefined;

    jobLog.debug('Updating job status', {
      jobDbId: record.id,
      url: record.applyUrl,
      urlStatus: validation.status,
      newJobStatus: newStatus,
      responseTimeMs: validation.responseTimeMs,
    });

    try {
      await prisma.job.update({
        where: { id: record.id },
        data: {
          status: newStatus,
          lastValidatedAt: new Date(),
          ...(finalUrl ? { applyUrl: finalUrl } : {}),
        },
      });

      // Tally results
      result.processed++;
      if (newStatus === 'ACTIVE') result.valid++;
      else if (newStatus === 'EXPIRED') result.expired++;
      else result.invalid++;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      jobLog.error('Failed to update job record', {
        jobDbId: record.id,
        error: message,
      });
      result.errors.push(`${record.id}: ${message}`);
    }
  });

  await Promise.all(updatePromises);
  await job.updateProgress(100);

  result.durationMs = Date.now() - startTime;

  jobLog.info('Validation job completed', {
    processed: result.processed,
    valid: result.valid,
    invalid: result.invalid,
    expired: result.expired,
    errorCount: result.errors.length,
    durationMs: result.durationMs,
  });

  return result;
}

// ---------------------------------------------------------------------------
// Worker factory
// ---------------------------------------------------------------------------

let validationWorkerInstance: Worker<
  ValidationJobData,
  ValidationJobResult
> | null = null;

/**
 * Create and start the URL validation worker.
 */
export function createValidationWorker(): Worker<
  ValidationJobData,
  ValidationJobResult
> {
  if (validationWorkerInstance) return validationWorkerInstance;

  const connection = { url: process.env.REDIS_URL ?? "redis://localhost:6379" };

  const options: WorkerOptions = {
    connection,
    concurrency: WORKER_CONCURRENCY,
    lockDuration: LOCK_DURATION_MS,
    autorun: true,
  };

  validationWorkerInstance = new Worker<ValidationJobData, ValidationJobResult>(
    VALIDATION_QUEUE_NAME,
    processValidationJob,
    options
  );

  validationWorkerInstance.on('completed', (job, result) => {
    log.info('Validation job completed', {
      jobId: job.id,
      processed: result.processed,
      valid: result.valid,
      expired: result.expired,
    });
  });

  validationWorkerInstance.on('failed', (job, err) => {
    log.error('Validation job failed', {
      jobId: job?.id,
      error: err.message,
      attemptsMade: job?.attemptsMade,
    });
  });

  validationWorkerInstance.on('error', (err) => {
    log.error('ValidationWorker error', { error: err.message });
  });

  log.info('ValidationWorker started', {
    queue: VALIDATION_QUEUE_NAME,
    concurrency: WORKER_CONCURRENCY,
  });

  return validationWorkerInstance;
}

/**
 * Gracefully shut down the validation worker.
 */
export async function shutdownValidationWorker(): Promise<void> {
  if (!validationWorkerInstance) return;
  log.info('ValidationWorker shutting down...');
  await validationWorkerInstance.close();
  validationWorkerInstance = null;
  log.info('ValidationWorker shut down');
}
