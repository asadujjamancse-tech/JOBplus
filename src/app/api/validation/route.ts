/**
 * POST /api/validation
 *
 * Validates job URLs on demand.
 * Body: { jobIds: string[] } — max 50 per request
 * Returns validation results for each job.
 */

import { NextRequest, NextResponse } from 'next/server';
import { z, ZodError } from 'zod';

import { prisma } from '@/infrastructure/database/prisma';
import { createLogger } from '@/infrastructure/logger/logger';
import { URLValidationService, UrlStatus } from '@/services/url-validation/URLValidationService';
import { ValidationError } from '@/lib/errors';
import type { JobValidationResult } from '@/types';

const log = createLogger('POST /api/validation');

/** Maximum number of jobs that can be validated in a single request */
const MAX_JOBS_PER_REQUEST = 50;

// ---------------------------------------------------------------------------
// Request schema
// ---------------------------------------------------------------------------

const validationRequestSchema = z.object({
  jobIds: z
    .array(z.string().min(1))
    .min(1, 'At least one job ID is required')
    .max(MAX_JOBS_PER_REQUEST, `Maximum ${MAX_JOBS_PER_REQUEST} jobs per request`),
});

// ---------------------------------------------------------------------------
// Response types
// ---------------------------------------------------------------------------

interface ValidationResponse {
  results: JobValidationResult[];
  processed: number;
  failed: number;
  durationMs: number;
}

// ---------------------------------------------------------------------------
// Route handler
// ---------------------------------------------------------------------------

/**
 * POST /api/validation
 *
 * Validates job URLs for the given job IDs, updating each job's status
 * in the database and returning a per-job result array.
 *
 * Rate limit: max 50 job IDs per call (enforced by schema).
 *
 * @returns 200 with validation results for all requested jobs
 * @returns 400 on invalid request body
 * @returns 500 on unexpected errors
 */
export async function POST(req: NextRequest): Promise<NextResponse> {
  const requestId = crypto.randomUUID();
  const reqLog = log.child({ requestId });
  const startTime = Date.now();

  // -------------------------------------------------------------------------
  // 1. Parse & validate request body
  // -------------------------------------------------------------------------
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { success: false, error: 'Request body must be valid JSON', data: null },
      { status: 400, headers: { 'X-Request-Id': requestId } }
    );
  }

  let jobIds: string[];
  try {
    const parsed = validationRequestSchema.parse(body);
    jobIds = parsed.jobIds;
  } catch (err) {
    if (err instanceof ZodError) {
      const ve = new ValidationError('Invalid request body', { issues: err.issues });
      reqLog.warn('Validation schema error', { issues: err.issues });
      return NextResponse.json(
        { success: false, error: ve.message, data: null },
        { status: 400, headers: { 'X-Request-Id': requestId } }
      );
    }
    throw err;
  }

  reqLog.info('Validation request received', { count: jobIds.length });

  // -------------------------------------------------------------------------
  // 2. Fetch jobs from database
  // -------------------------------------------------------------------------
  const jobs = await prisma.job.findMany({
    where: { id: { in: jobIds } },
    select: { id: true, applyUrl: true, status: true },
  });

  const foundIds = new Set(jobs.map(j => j.id));
  const notFound = jobIds.filter(id => !foundIds.has(id));
  if (notFound.length > 0) {
    reqLog.warn('Some job IDs not found', { notFound });
  }

  // -------------------------------------------------------------------------
  // 3. Validate URLs
  // -------------------------------------------------------------------------
  const validator = new URLValidationService({ timeout: 10_000 });
  const results: JobValidationResult[] = [];
  let failed = 0;

  for (const job of jobs) {
    try {
      const validation = await validator.validateUrl(job.applyUrl);

      // Determine new job status from validation outcome
      const newStatus =
        validation.isExpired || validation.status === UrlStatus.INVALID
          ? 'EXPIRED'
          : validation.status === UrlStatus.REDIRECTED
          ? 'REDIRECTED'
          : 'ACTIVE';

      // Update job record
      await prisma.job.update({
        where: { id: job.id },
        data: {
          status: newStatus,
          lastValidatedAt: new Date(),
          validationError: validation.error ?? null,
          ...(validation.finalUrl &&
            validation.finalUrl !== job.applyUrl &&
            validation.status === UrlStatus.REDIRECTED && {
              canonicalUrl: validation.finalUrl,
            }),
        },
      });

      // Log validation event
      await prisma.jobValidation.create({
        data: {
          jobId: job.id,
          checkedAt: validation.checkedAt,
          httpStatus: validation.httpStatus ?? null,
          isAccessible: validation.isAccessible,
          isExpired: validation.isExpired,
          redirectUrl: validation.finalUrl ?? null,
          responseMs: validation.responseTimeMs,
          error: validation.error ?? null,
        },
      });

      results.push({
        jobId: job.id,
        isValid: validation.isAccessible,
        status: newStatus,
        applyUrl: validation.finalUrl ?? job.applyUrl,
        error: validation.error,
        checkedAt: validation.checkedAt.toISOString(),
      });

      reqLog.debug('Job validated', { jobId: job.id, status: newStatus });
    } catch (err) {
      failed++;
      const message = err instanceof Error ? err.message : String(err);
      reqLog.error('Validation error for job', { jobId: job.id, error: message });

      results.push({
        jobId: job.id,
        isValid: false,
        status: 'INVALID',
        applyUrl: job.applyUrl,
        error: message,
        checkedAt: new Date().toISOString(),
      });
    }
  }

  // Add placeholder results for job IDs that were not found
  for (const id of notFound) {
    results.push({
      jobId: id,
      isValid: false,
      status: 'INVALID',
      applyUrl: '',
      error: 'Job not found',
      checkedAt: new Date().toISOString(),
    });
  }

  // -------------------------------------------------------------------------
  // 4. Return results
  // -------------------------------------------------------------------------
  const durationMs = Date.now() - startTime;
  reqLog.info('Validation batch complete', { processed: jobs.length, failed, durationMs });

  const response: ValidationResponse = {
    results,
    processed: jobs.length,
    failed,
    durationMs,
  };

  return NextResponse.json(
    { success: true, data: response },
    { status: 200, headers: { 'X-Request-Id': requestId } }
  );
}
