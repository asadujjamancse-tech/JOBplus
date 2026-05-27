/**
 * BullMQ Queue Registry
 *
 * Central singleton registry for all JobPulse BullMQ queues.
 * Provides:
 *  - Lazy singleton accessors for each queue
 *  - Typed convenience functions for adding jobs
 *  - A single shutdown function that drains all queues gracefully
 *
 * Import pattern:
 *   import { addScrapeJob, getScrapingQueue } from '@/infrastructure/queue/bullmq';
 *
 * Never import queue constructors directly in application code —
 * always use this registry to guarantee singleton behaviour.
 */

import {
  createScrapingQueue,
  enqueueScrapeJob,
  type ScrapeJobData,
  type ScrapeJobResult,
} from '@/services/queues/scraping.queue';

import {
  createValidationQueue,
  enqueueValidationJobs,
  type ValidationJobData,
  type ValidationJobResult,
} from '@/services/queues/validation.queue';

import {
  createAIGenerationQueue,
  enqueueCoverLetterJob,
  enqueueATSScoreJob,
  enqueueResumeOptimizeJob,
  type AIGenerationJobData,
  type AIGenerationJobResult,
  type CoverLetterPayload,
  type ATSScorePayload,
  type ResumeOptimizePayload,
} from '@/services/queues/ai-generation.queue';

import type { Queue } from 'bullmq';
import { createLogger } from '@/infrastructure/logger/logger';

const log = createLogger('QueueRegistry');

// ---------------------------------------------------------------------------
// Re-exports for consumers that need direct queue access
// ---------------------------------------------------------------------------

export type {
  ScrapeJobData,
  ScrapeJobResult,
  ValidationJobData,
  ValidationJobResult,
  AIGenerationJobData,
  AIGenerationJobResult,
  CoverLetterPayload,
  ATSScorePayload,
  ResumeOptimizePayload,
};

// ---------------------------------------------------------------------------
// Singleton queue accessors
// ---------------------------------------------------------------------------

/**
 * Returns the shared BullMQ scraping queue instance.
 * Creates it on first call.
 */
export function getScrapingQueue(): Queue<ScrapeJobData, ScrapeJobResult> {
  return createScrapingQueue();
}

/**
 * Returns the shared BullMQ URL validation queue instance.
 * Creates it on first call.
 */
export function getValidationQueue(): Queue<
  ValidationJobData,
  ValidationJobResult
> {
  return createValidationQueue();
}

/**
 * Returns the shared BullMQ AI generation queue instance.
 * Creates it on first call.
 */
export function getAIQueue(): Queue<
  AIGenerationJobData,
  AIGenerationJobResult
> {
  return createAIGenerationQueue();
}

// ---------------------------------------------------------------------------
// Convenience job-add functions
// ---------------------------------------------------------------------------

/**
 * Enqueue a scraping job for a specific source and search parameters.
 *
 * @example
 * await addScrapeJob({ source: 'seek', keywords: 'typescript developer', location: 'Sydney' });
 */
export async function addScrapeJob(
  data: ScrapeJobData,
  deduplicationId?: string
) {
  log.debug('Enqueuing scrape job', { source: data.source, keywords: data.keywords });
  return enqueueScrapeJob(data, deduplicationId);
}

/**
 * Enqueue URL validation jobs for a list of job record IDs.
 * Automatically chunks into batches of 20.
 *
 * @example
 * await addValidationJob(['clx123', 'clx456', 'clx789']);
 */
export async function addValidationJob(
  jobIds: string[],
  reason: ValidationJobData['reason'] = 'scheduled'
) {
  log.debug('Enqueuing validation jobs', { count: jobIds.length, reason });
  return enqueueValidationJobs(jobIds, reason);
}

/**
 * Enqueue an AI generation job.
 *
 * Prefer the typed helpers (addCoverLetterJob, addATSScoreJob, addResumeOptimizeJob)
 * unless you need to enqueue a raw job with a custom payload.
 */
export async function addAIJob(data: AIGenerationJobData) {
  const queue = getAIQueue();
  log.debug('Enqueuing AI generation job', {
    type: data.type,
    userId: data.userId,
  });
  return queue.add(data.type, data);
}

/**
 * Enqueue a cover letter generation job.
 */
export async function addCoverLetterJob(
  userId: string,
  payload: CoverLetterPayload
) {
  log.debug('Enqueuing cover letter job', { userId, jobId: payload.jobId });
  return enqueueCoverLetterJob(userId, payload);
}

/**
 * Enqueue an ATS score analysis job.
 */
export async function addATSScoreJob(
  userId: string,
  payload: ATSScorePayload
) {
  log.debug('Enqueuing ATS score job', { userId, jobId: payload.jobId });
  return enqueueATSScoreJob(userId, payload);
}

/**
 * Enqueue a resume optimization job.
 */
export async function addResumeOptimizeJob(
  userId: string,
  payload: ResumeOptimizePayload
) {
  log.debug('Enqueuing resume optimize job', { userId });
  return enqueueResumeOptimizeJob(userId, payload);
}

// ---------------------------------------------------------------------------
// Queue health / diagnostics
// ---------------------------------------------------------------------------

/**
 * Return a snapshot of counts for all queues.
 * Useful for the /api/health endpoint and monitoring dashboards.
 */
export async function getQueueStats() {
  const [scrapingCounts, validationCounts, aiCounts] = await Promise.all([
    getScrapingQueue().getJobCounts(
      'waiting',
      'active',
      'completed',
      'failed',
      'delayed'
    ),
    getValidationQueue().getJobCounts(
      'waiting',
      'active',
      'completed',
      'failed',
      'delayed'
    ),
    getAIQueue().getJobCounts(
      'waiting',
      'active',
      'completed',
      'failed',
      'delayed'
    ),
  ]);

  return {
    scraping: scrapingCounts,
    validation: validationCounts,
    aiGeneration: aiCounts,
  };
}

// ---------------------------------------------------------------------------
// Graceful shutdown
// ---------------------------------------------------------------------------

/**
 * Close all queue connections gracefully.
 * Call during process SIGTERM/SIGINT handling.
 * This does NOT drain in-flight jobs — use worker.close() for that.
 */
export async function shutdownAllQueues(): Promise<void> {
  log.info('Closing all BullMQ queue connections...');

  await Promise.allSettled([
    getScrapingQueue().close(),
    getValidationQueue().close(),
    getAIQueue().close(),
  ]);

  log.info('All BullMQ queue connections closed');
}
