/**
 * DeadLinkWorker
 *
 * Periodically checks all ACTIVE jobs for dead links.
 * Marks expired/invalid jobs accordingly.
 * Triggered every 6 hours via a BullMQ repeatable cron job.
 *
 * Strategy:
 *  1. Fetch all ACTIVE jobs that haven't been validated in the last 6 hours
 *  2. Process in batches of 50 using URLValidationService
 *  3. Update job statuses in the database
 *  4. Log a structured summary of the sweep
 *
 * This worker runs in the same worker process as other workers.
 * The cron scheduling is managed via BullMQ's built-in repeatable jobs,
 * registered in the queue registry (src/infrastructure/queue/bullmq.ts).
 */
import { Worker, Queue, type Job, type WorkerOptions } from 'bullmq';
import { getRedis } from '@/infrastructure/redis/redis';
import {
  URLValidationService,
  UrlStatus,
} from '@/services/url-validation/URLValidationService';
import { prisma } from '@/infrastructure/database/prisma';
import { createLogger } from '@/infrastructure/logger/logger';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

export const DEAD_LINK_QUEUE_NAME = 'dead-link-sweep';

/** Batch size for processing jobs in each sweep */
const BATCH_SIZE = 50;

/** Only re-validate jobs that haven't been checked in this many hours */
const REVALIDATION_THRESHOLD_HOURS = 6;

/** Concurrency for HTTP validation requests within a single batch */
const URL_VALIDATION_CONCURRENCY = 5;

/** Lock duration for the sweep job — can take several minutes for large DBs */
const LOCK_DURATION_MS = 10 * 60 * 1000; // 10 minutes

/** Cron expression: run every 6 hours */
const SWEEP_CRON = '0 */6 * * *';

const log = createLogger('DeadLinkWorker');
const validator = new URLValidationService({ timeout: 15_000 });

// ---------------------------------------------------------------------------
// Job interfaces
// ---------------------------------------------------------------------------

export interface DeadLinkSweepJobData {
  /** Optionally restrict sweep to a specific source (e.g. 'seek') */
  source?: string;
  /** Manual trigger reason for logging */
  triggeredBy?: 'cron' | 'manual';
}

export interface DeadLinkSweepResult {
  totalChecked: number;
  markedExpired: number;
  markedInvalid: number;
  markedRedirected: number;
  remainedActive: number;
  errors: string[];
  durationMs: number;
}

// ---------------------------------------------------------------------------
// Status mapper (mirrors validation.worker.ts)
// ---------------------------------------------------------------------------

function urlStatusToJobStatus(
  status: UrlStatus
): 'ACTIVE' | 'EXPIRED' | 'INVALID' | 'REDIRECTED' {
  switch (status) {
    case UrlStatus.VALID:
      return 'ACTIVE';
    case UrlStatus.REDIRECTED:
      return 'REDIRECTED';
    case UrlStatus.EXPIRED:
      return 'EXPIRED';
    default:
      return 'INVALID';
  }
}

// ---------------------------------------------------------------------------
// Core processor
// ---------------------------------------------------------------------------

async function processDeadLinkSweep(
  job: Job<DeadLinkSweepJobData, DeadLinkSweepResult>
): Promise<DeadLinkSweepResult> {
  const { source, triggeredBy = 'cron' } = job.data;
  const startTime = Date.now();

  const sweepLog = log.child({ jobId: job.id, triggeredBy, source: source ?? 'all' });
  sweepLog.info('Dead-link sweep started');

  const result: DeadLinkSweepResult = {
    totalChecked: 0,
    markedExpired: 0,
    markedInvalid: 0,
    markedRedirected: 0,
    remainedActive: 0,
    errors: [],
    durationMs: 0,
  };

  const thresholdDate = new Date(
    Date.now() - REVALIDATION_THRESHOLD_HOURS * 60 * 60 * 1000
  );

  // Build the filter — only ACTIVE jobs not recently validated
  const whereClause = {
    status: 'ACTIVE' as const,
    OR: [
      { lastValidatedAt: null },
      { lastValidatedAt: { lt: thresholdDate } },
    ],
    ...(source ? { source } : {}),
  };

  // Count total jobs to sweep for progress reporting
  const totalJobs = await prisma.job.count({ where: whereClause });
  sweepLog.info('Jobs to sweep', { total: totalJobs });

  if (totalJobs === 0) {
    sweepLog.info('No jobs require validation — sweep complete');
    return { ...result, durationMs: Date.now() - startTime };
  }

  let offset = 0;
  let batchNumber = 0;

  while (offset < totalJobs) {
    batchNumber++;
    const progressPct = Math.floor((offset / totalJobs) * 90);
    await job.updateProgress(progressPct);

    // Fetch next batch
    let batch: { id: string; applyUrl: string; sourceRef: string }[];
    try {
      batch = await prisma.job.findMany({
        where: { ...whereClause, sourceRef: { not: null } },
        select: { id: true, applyUrl: true, sourceRef: true },
        take: BATCH_SIZE,
        skip: offset,
        orderBy: { lastValidatedAt: 'asc' }, // oldest-first
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      sweepLog.error('Failed to fetch batch from DB', {
        batch: batchNumber,
        offset,
        error: message,
      });
      result.errors.push(`DB fetch batch ${batchNumber}: ${message}`);
      break;
    }

    if (batch.length === 0) break;

    sweepLog.debug('Processing batch', {
      batch: batchNumber,
      size: batch.length,
      offset,
    });

    // Validate all URLs in the batch
    const urls = batch.map((r) => r.applyUrl);
    let validationResults;
    try {
      validationResults = await validator.validateBatch(
        urls,
        URL_VALIDATION_CONCURRENCY
      );
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      sweepLog.error('URLValidationService failed for batch', {
        batch: batchNumber,
        error: message,
      });
      result.errors.push(`Validation batch ${batchNumber}: ${message}`);
      offset += BATCH_SIZE;
      continue;
    }

    // Update statuses in parallel within the batch
    const updatePromises = batch.map(async (record, index) => {
      const validation = validationResults[index];
      if (!validation) return;

      const newStatus = urlStatusToJobStatus(validation.status);
      const finalUrl =
        validation.finalUrl && validation.finalUrl !== record.applyUrl
          ? validation.finalUrl
          : undefined;

      try {
        await prisma.job.update({
          where: { id: record.id },
          data: {
            status: newStatus,
            lastValidatedAt: new Date(),
            ...(finalUrl ? { applyUrl: finalUrl } : {}),
          },
        });

        result.totalChecked++;
        switch (newStatus) {
          case 'ACTIVE':
            result.remainedActive++;
            break;
          case 'EXPIRED':
            result.markedExpired++;
            sweepLog.debug('Job marked expired', {
              sourceRef: record.sourceRef,
              url: record.applyUrl,
            });
            break;
          case 'INVALID':
            result.markedInvalid++;
            sweepLog.debug('Job marked invalid', {
              sourceRef: record.sourceRef,
              url: record.applyUrl,
              urlStatus: validation.status,
            });
            break;
          case 'REDIRECTED':
            result.markedRedirected++;
            break;
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        sweepLog.error('Failed to update job', {
          jobDbId: record.id,
          sourceRef: record.sourceRef,
          error: message,
        });
        result.errors.push(`Update ${record.id}: ${message}`);
      }
    });

    await Promise.all(updatePromises);

    offset += BATCH_SIZE;

    // Brief pause between batches to reduce DB load
    if (offset < totalJobs) {
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
  }

  await job.updateProgress(100);
  result.durationMs = Date.now() - startTime;

  sweepLog.info('Dead-link sweep complete', {
    totalChecked: result.totalChecked,
    markedExpired: result.markedExpired,
    markedInvalid: result.markedInvalid,
    markedRedirected: result.markedRedirected,
    remainedActive: result.remainedActive,
    errorCount: result.errors.length,
    durationMs: result.durationMs,
  });

  return result;
}

// ---------------------------------------------------------------------------
// Worker factory
// ---------------------------------------------------------------------------

let deadLinkWorkerInstance: Worker<
  DeadLinkSweepJobData,
  DeadLinkSweepResult
> | null = null;

/**
 * Create and start the dead-link sweep worker.
 * Also registers the repeatable cron job (every 6 hours) if not already registered.
 */
export async function createDeadLinkWorker(): Promise<
  Worker<DeadLinkSweepJobData, DeadLinkSweepResult>
> {
  if (deadLinkWorkerInstance) return deadLinkWorkerInstance;

  const connection = { url: process.env.REDIS_URL ?? "redis://localhost:6379" };

  const options: WorkerOptions = {
    connection,
    concurrency: 1, // Only one sweep at a time
    lockDuration: LOCK_DURATION_MS,
    autorun: true,
  };

  deadLinkWorkerInstance = new Worker<DeadLinkSweepJobData, DeadLinkSweepResult>(
    DEAD_LINK_QUEUE_NAME,
    processDeadLinkSweep,
    options
  );

  deadLinkWorkerInstance.on('completed', (job, result) => {
    log.info('Dead-link sweep completed', {
      jobId: job.id,
      totalChecked: result.totalChecked,
      markedExpired: result.markedExpired,
      markedInvalid: result.markedInvalid,
      durationMs: result.durationMs,
    });
  });

  deadLinkWorkerInstance.on('failed', (job, err) => {
    log.error('Dead-link sweep failed', {
      jobId: job?.id,
      error: err.message,
    });
  });

  deadLinkWorkerInstance.on('error', (err) => {
    log.error('DeadLinkWorker error', { error: err.message });
  });

  // Register the repeatable cron job so the queue self-schedules
  const queue = new Queue<DeadLinkSweepJobData, DeadLinkSweepResult>(
    DEAD_LINK_QUEUE_NAME,
    { connection }
  );

  await queue.add(
    'dead-link-sweep:cron',
    { triggeredBy: 'cron' },
    {
      repeat: { pattern: SWEEP_CRON },
      jobId: 'dead-link-sweep-cron', // stable ID prevents duplicate registrations
    }
  );

  log.info('DeadLinkWorker started', {
    queue: DEAD_LINK_QUEUE_NAME,
    cron: SWEEP_CRON,
  });

  return deadLinkWorkerInstance;
}

/**
 * Gracefully shut down the dead-link worker.
 */
export async function shutdownDeadLinkWorker(): Promise<void> {
  if (!deadLinkWorkerInstance) return;
  log.info('DeadLinkWorker shutting down...');
  await deadLinkWorkerInstance.close();
  deadLinkWorkerInstance = null;
  log.info('DeadLinkWorker shut down');
}
