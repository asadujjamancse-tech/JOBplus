/**
 * GET /api/jobs
 *
 * Returns paginated, filtered list of jobs.
 * Only returns ACTIVE jobs with validated URLs.
 *
 * Query params: q, location, remote, jobType, experienceLevel,
 *               salaryMin, page, pageSize, source, postedWithinDays
 */

import { NextRequest, NextResponse } from 'next/server';
import { ZodError } from 'zod';
import { Prisma } from '@prisma/client';

import { prisma } from '@/infrastructure/database/prisma';
import { createLogger } from '@/infrastructure/logger/logger';
import { jobFiltersSchema } from '@/validators/jobs';
import { ValidationError, DatabaseError } from '@/lib/errors';
import type { ApiResponse, JobSearchResult } from '@/types';
import { toApiJob } from '@/modules/jobs/service';

const log = createLogger('GET /api/jobs');

/**
 * GET /api/jobs
 *
 * Accepts query parameters matching jobFiltersSchema.
 * Always filters to status=ACTIVE unless the caller explicitly overrides.
 *
 * @returns 200 with ApiResponse<JobSearchResult> and X-Total-Count header
 * @returns 400 on invalid query params
 * @returns 500 on database errors
 */
export async function GET(req: NextRequest): Promise<NextResponse> {
  const requestId = crypto.randomUUID();
  const reqLog = log.child({ requestId });

  try {
    // -----------------------------------------------------------------------
    // 1. Parse & validate query parameters
    // -----------------------------------------------------------------------
    const searchParams = Object.fromEntries(req.nextUrl.searchParams.entries());
    reqLog.debug('Incoming request', { searchParams });

    const filters = jobFiltersSchema.parse(searchParams);

    const {
      q,
      location,
      remote,
      jobType,
      experienceLevel,
      salaryMin,
      page,
      pageSize,
      source,
      postedWithinDays,
      status,
    } = filters;

    // -----------------------------------------------------------------------
    // 2. Build Prisma where clause
    // -----------------------------------------------------------------------
    const where: Prisma.JobWhereInput = {
      status: status ?? 'ACTIVE',
    };

    if (q) {
      where.OR = [
        { title: { contains: q, mode: 'insensitive' } },
        { companyName: { contains: q, mode: 'insensitive' } },
        { description: { contains: q, mode: 'insensitive' } },
      ];
    }

    if (location) {
      where.location = { contains: location, mode: 'insensitive' };
    }

    if (remote !== undefined) {
      where.isRemote = remote;
    }

    if (jobType) {
      where.jobType = jobType;
    }

    if (experienceLevel) {
      where.experienceLevel = experienceLevel;
    }

    if (salaryMin !== undefined) {
      where.salaryMin = { gte: salaryMin };
    }

    if (source) {
      where.source = source;
    }

    if (postedWithinDays !== undefined) {
      const cutoff = new Date();
      cutoff.setDate(cutoff.getDate() - postedWithinDays);
      where.postedAt = { gte: cutoff };
    }

    // -----------------------------------------------------------------------
    // 3. Execute paginated query
    // -----------------------------------------------------------------------
    const skip = (page - 1) * pageSize;

    const [jobs, total] = await prisma.$transaction([
      prisma.job.findMany({
        where,
        skip,
        take: pageSize,
        orderBy: { postedAt: 'desc' },
        select: {
          id: true,
          title: true,
          companyName: true,
          companyId: true,
          description: true,
          location: true,
          city: true,
          state: true,
          country: true,
          salary: true,
          salaryMin: true,
          salaryMax: true,
          currency: true,
          jobType: true,
          experienceLevel: true,
          skills: true,
          technologies: true,
          keywords: true,
          isRemote: true,
          visaSponsorship: true,
          source: true,
          sourceId: true,
          sourceUrl: true,
          canonicalUrl: true,
          applyUrl: true,
          status: true,
          postedAt: true,
          expiresAt: true,
          lastValidatedAt: true,
          recruiterName: true,
          createdAt: true,
          updatedAt: true,
        },
      }),
      prisma.job.count({ where }),
    ]);

    reqLog.info('Jobs query complete', { total, page, pageSize, returned: jobs.length });

    // -----------------------------------------------------------------------
    // 4. Serialise and return
    // -----------------------------------------------------------------------
    const result: JobSearchResult = {
      jobs: jobs.map(toApiJob),
      total,
      page,
      pageSize,
      hasMore: skip + jobs.length < total,
    };

    const response: ApiResponse<JobSearchResult> = {
      data: result,
      success: true,
    };

    return NextResponse.json(response, {
      status: 200,
      headers: {
        'X-Total-Count': String(total),
        'X-Request-Id': requestId,
      },
    });
  } catch (err) {
    // -----------------------------------------------------------------------
    // Error handling
    // -----------------------------------------------------------------------
    if (err instanceof ZodError) {
      const validationErr = new ValidationError('Invalid query parameters', {
        issues: err.issues,
      });
      reqLog.warn('Validation failed', { issues: err.issues });
      return NextResponse.json(
        { success: false, error: validationErr.message, data: null },
        { status: 400, headers: { 'X-Request-Id': requestId } }
      );
    }

    const dbErr = new DatabaseError('Failed to fetch jobs', {
      error: err instanceof Error ? err.message : String(err),
    });
    reqLog.error('Database query failed', { error: dbErr.message });
    return NextResponse.json(
      { success: false, error: 'Failed to fetch jobs', data: null },
      { status: 503, headers: { 'X-Request-Id': requestId } }
    );
  }
}
