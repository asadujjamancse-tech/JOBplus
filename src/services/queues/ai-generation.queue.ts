/**
 * AIGenerationQueue
 *
 * BullMQ queue for AI-powered content generation tasks:
 *   - Cover letter generation
 *   - ATS score analysis
 *   - Resume optimization
 *
 * Concurrency: 5 workers process jobs in parallel (Claude API has generous rate limits)
 * Retries: 3 attempts with exponential backoff to handle transient API errors
 * Priority: cover_letter and ats_score requests from users take priority over batch jobs
 */
import { Queue, type QueueOptions } from 'bullmq';
import { getRedis } from '@/infrastructure/redis/redis';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

export const AI_GENERATION_QUEUE_NAME = 'ai-generation';

/** Worker-level concurrency — how many jobs run in parallel per worker process */
export const AI_WORKER_CONCURRENCY = 5;

const MAX_ATTEMPTS = 3;
const BACKOFF_DELAY_MS = 10_000; // 10 s initial, doubles on each retry

// ---------------------------------------------------------------------------
// Job type interfaces
// ---------------------------------------------------------------------------

export type AIGenerationType = 'cover_letter' | 'ats_score' | 'resume_optimize';

export interface AIGenerationJobData {
  /** The type of AI generation task to perform */
  type: AIGenerationType;
  /** The user requesting the generation */
  userId: string;
  /** Task-specific payload — varies by type */
  payload: Record<string, unknown>;
}

/** Returned by the worker after successful generation */
export interface AIGenerationJobResult {
  type: AIGenerationType;
  userId: string;
  /** The generated content or analysis */
  output: Record<string, unknown>;
  /** Tokens consumed (for cost tracking) */
  tokensUsed?: number;
  durationMs: number;
}

// ---------------------------------------------------------------------------
// Typed payload interfaces (for consumer type-safety)
// ---------------------------------------------------------------------------

export interface CoverLetterPayload extends Record<string, unknown> {
  jobId: string;
  resumeText: string;
  jobTitle: string;
  companyName: string;
  jobDescription: string;
  tone?: 'professional' | 'friendly' | 'assertive';
}

export interface ATSScorePayload extends Record<string, unknown> {
  jobId: string;
  resumeText: string;
  jobDescription: string;
}

export interface ResumeOptimizePayload extends Record<string, unknown> {
  resumeText: string;
  targetJobTitle: string;
  targetIndustry?: string;
  jobDescription?: string;
}

// ---------------------------------------------------------------------------
// Queue factory
// ---------------------------------------------------------------------------

let aiGenerationQueueInstance: Queue<
  AIGenerationJobData,
  AIGenerationJobResult
> | null = null;

/**
 * Create (or return the cached) BullMQ AI generation queue.
 *
 * Queue-level defaults:
 * - 3 attempts, exponential backoff starting at 10 s
 * - Completed jobs kept for 48 h (500 max) — users may need to re-fetch results
 * - Failed jobs kept for 7 days (300 max) for support debugging
 * - Long timeout: 120 s per job (LLM inference can be slow)
 */
export function createAIGenerationQueue(): Queue<
  AIGenerationJobData,
  AIGenerationJobResult
> {
  if (aiGenerationQueueInstance) return aiGenerationQueueInstance;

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
        age: 48 * 60 * 60, // 48 hours
        count: 500,
      },
      removeOnFail: {
        age: 7 * 24 * 60 * 60, // 7 days
        count: 300,
      },
    },
  };

  aiGenerationQueueInstance = new Queue<
    AIGenerationJobData,
    AIGenerationJobResult
  >(AI_GENERATION_QUEUE_NAME, options);

  return aiGenerationQueueInstance;
}

// ---------------------------------------------------------------------------
// Typed enqueue helpers
// ---------------------------------------------------------------------------

/**
 * Enqueue a cover letter generation job.
 */
export async function enqueueCoverLetterJob(
  userId: string,
  payload: CoverLetterPayload
) {
  return createAIGenerationQueue().add(
    'cover_letter',
    { type: 'cover_letter', userId, payload },
    { priority: 1 } // highest priority — user is waiting
  );
}

/**
 * Enqueue an ATS score analysis job.
 */
export async function enqueueATSScoreJob(
  userId: string,
  payload: ATSScorePayload
) {
  return createAIGenerationQueue().add(
    'ats_score',
    { type: 'ats_score', userId, payload },
    { priority: 1 }
  );
}

/**
 * Enqueue a resume optimization job.
 */
export async function enqueueResumeOptimizeJob(
  userId: string,
  payload: ResumeOptimizePayload
) {
  return createAIGenerationQueue().add(
    'resume_optimize',
    { type: 'resume_optimize', userId, payload },
    { priority: 2 } // slightly lower priority — typically not real-time
  );
}
