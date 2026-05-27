/**
 * GET /api/jobs/[id]
 *
 * Returns a single job by ID.
 * Re-validates the job URL if lastValidatedAt is > 24h ago.
 */

import { NextRequest, NextResponse } from 'next/server';

import { prisma } from '@/infrastructure/database/prisma';
import { createLogger } from '@/infrastructure/logger/logger';
import { URLValidationService, UrlStatus } from '@/services/url-validation/URLValidationService';
import { jobIdSchema } from '@/validators/jobs';
import { NotFoundError } from '@/lib/errors';
import type { ApiResponse, Job } from '@/types';

const log = createLogger('GET /api/jobs/[id]');

/** Jobs not validated within this window trigger a background re-check */
const REVALIDATION_WINDOW_HOURS = 24;

interface RouteContext {
  params: Promise<{ id: string }>;
}

/**
 * GET /api/jobs/[id]
 *
 * Returns full job details for the given CUID.
 * Fires a background URL re-validation if the job has not been checked
 * within the last 24 hours (fire-and-forget — does not block the response).
 *
 * @returns 200 with ApiResponse<Job>
 * @returns 400 if the ID format is invalid
 * @returns 404 if no job with that ID exists
 * @returns 500 on unexpected errors
 */
export async function GET(
  _req: NextRequest,
  context: RouteContext
): Promise<NextResponse> {
  const { id } = await context.params;
  const requestId = crypto.randomUUID();
  const reqLog = log.child({ requestId, jobId: id });

  // -------------------------------------------------------------------------
  // 1. Validate ID format
  // -------------------------------------------------------------------------
  const parseResult = jobIdSchema.safeParse(id);
  if (!parseResult.success) {
    reqLog.warn('Invalid job ID format', { id });
    return NextResponse.json(
      { success: false, error: 'Invalid job ID', data: null },
      { status: 400, headers: { 'X-Request-Id': requestId } }
    );
  }

  try {
    // -----------------------------------------------------------------------
    // 2. Fetch job from database
    // -----------------------------------------------------------------------
    const job = await prisma.job.findUnique({
      where: { id },
    });

    if (!job) {
      reqLog.info('Job not found', { id });
      throw new NotFoundError(`Job not found: ${id}`, { jobId: id });
    }

    reqLog.info('Job fetched', { id, title: job.title });

    // -----------------------------------------------------------------------
    // 3. Trigger background revalidation if stale (fire-and-forget)
    // -----------------------------------------------------------------------
    if (shouldRevalidate(job.lastValidatedAt)) {
      reqLog.debug('Triggering background URL revalidation', { id });
      // Intentionally not awaited — response is returned immediately
      revalidateJobUrl(id, job.applyUrl).catch(err => {
        reqLog.warn('Background revalidation failed', {
          id,
          error: err instanceof Error ? err.message : String(err),
        });
      });
    }

    // -----------------------------------------------------------------------
    // 4. Serialise and return
    // -----------------------------------------------------------------------
    const serialised: Job = {
      id: job.id,
      title: job.title,
      companyName: job.companyName,
      companyId: job.companyId ?? undefined,
      description: job.description,
      location: job.location ?? undefined,
      city: job.city ?? undefined,
      state: job.state ?? undefined,
      country: job.country,
      latitude: job.latitude ?? undefined,
      longitude: job.longitude ?? undefined,
      salary: job.salary ?? undefined,
      salaryMin: job.salaryMin ?? undefined,
      salaryMax: job.salaryMax ?? undefined,
      currency: job.currency,
      jobType: job.jobType ?? undefined,
      experienceLevel: job.experienceLevel ?? undefined,
      skills: job.skills,
      technologies: job.technologies,
      keywords: job.keywords,
      isRemote: job.isRemote,
      visaSponsorship: job.visaSponsorship,
      source: job.source,
      sourceId: job.sourceId ?? undefined,
      sourceUrl: job.sourceUrl,
      canonicalUrl: job.canonicalUrl ?? undefined,
      applyUrl: job.applyUrl,
      status: job.status,
      postedAt: job.postedAt?.toISOString(),
      expiresAt: job.expiresAt?.toISOString(),
      lastValidatedAt: job.lastValidatedAt?.toISOString(),
      recruiterName: job.recruiterName ?? undefined,
      createdAt: job.createdAt.toISOString(),
      updatedAt: job.updatedAt.toISOString(),
    };

    const response: ApiResponse<Job> = {
      data: serialised,
      success: true,
    };

    return NextResponse.json(response, {
      status: 200,
      headers: { 'X-Request-Id': requestId },
    });
  } catch (err) {
    if (err instanceof NotFoundError) {
      return NextResponse.json(
        { success: false, error: err.message, data: null },
        { status: 404, headers: { 'X-Request-Id': requestId } }
      );
    }

    reqLog.error('Unexpected error fetching job', {
      id,
      error: err instanceof Error ? err.message : String(err),
    });
    return NextResponse.json(
      { success: false, error: 'Internal server error', data: null },
      { status: 500, headers: { 'X-Request-Id': requestId } }
    );
  }
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Determine whether a job's URL should be re-validated.
 *
 * @param lastValidatedAt - The job's lastValidatedAt timestamp (may be null)
 * @returns true if the job has never been validated or was last checked > 24h ago
 */
function shouldRevalidate(lastValidatedAt: Date | null): boolean {
  if (!lastValidatedAt) return true;
  const ageMs = Date.now() - lastValidatedAt.getTime();
  return ageMs > REVALIDATION_WINDOW_HOURS * 60 * 60 * 1000;
}

/**
 * Validate the job's apply URL and update the database with the result.
 * This runs as a background fire-and-forget task.
 *
 * @param jobId    - The job's CUID
 * @param applyUrl - Current apply URL to check
 */
async function revalidateJobUrl(jobId: string, applyUrl: string): Promise<void> {
  const validator = new URLValidationService({ timeout: 10_000 });
  const result = await validator.validateUrl(applyUrl);

  const newStatus =
    result.isExpired || result.status === UrlStatus.INVALID
      ? 'EXPIRED'
      : result.status === UrlStatus.REDIRECTED
      ? 'REDIRECTED'
      : 'ACTIVE';

  await prisma.job.update({
    where: { id: jobId },
    data: {
      status: newStatus,
      lastValidatedAt: new Date(),
      validationError: result.error ?? null,
      // Update applyUrl if a clean redirect was detected
      ...(result.finalUrl &&
        result.finalUrl !== applyUrl &&
        result.status === UrlStatus.REDIRECTED && { canonicalUrl: result.finalUrl }),
    },
  });

  // Record the validation event
  await prisma.jobValidation.create({
    data: {
      jobId,
      checkedAt: result.checkedAt,
      httpStatus: result.httpStatus ?? null,
      isAccessible: result.isAccessible,
      isExpired: result.isExpired,
      redirectUrl: result.finalUrl ?? null,
      responseMs: result.responseTimeMs,
      error: result.error ?? null,
    },
  });
}
