/**
 * JobService
 *
 * Application-layer service encapsulating all job-related business logic.
 * All database access goes through this service — route handlers and
 * API routes should never call Prisma directly.
 *
 * IMPORTANT: `createJob` is intentionally restricted to the scraping pipeline.
 * Job records are NEVER created by AI agents or user-facing endpoints.
 */

import { type Prisma } from '@prisma/client';

import { prisma } from '@/infrastructure/database/prisma';
import { createLogger } from '@/infrastructure/logger/logger';
import { NotFoundError, DatabaseError, ConflictError } from '@/lib/errors';
import type { Job, JobFilters, JobStatus, PaginatedResponse } from '@/types';

const log = createLogger('JobService');

// ---------------------------------------------------------------------------
// Input types for service methods
// ---------------------------------------------------------------------------

/** Pagination parameters accepted by list methods */
export interface PaginationParams {
  page: number;
  pageSize: number;
}

/**
 * Data required to create a new job record.
 * Only the scraping pipeline should call `createJob` with this type.
 */
export interface CreateJobData {
  title: string;
  companyName: string;
  description: string;
  location?: string;
  city?: string;
  state?: string;
  country?: string;
  salary?: string;
  salaryMin?: number;
  salaryMax?: number;
  currency?: string;
  jobType?: Job['jobType'];
  experienceLevel?: Job['experienceLevel'];
  skills?: string[];
  technologies?: string[];
  keywords?: string[];
  isRemote?: boolean;
  visaSponsorship?: boolean;
  source: string;
  sourceId?: string;
  /** Raw URL from DOM — extracted by scraper, NEVER generated */
  sourceUrl: string;
  /** Validated apply URL — set during scraping, NEVER AI-generated */
  applyUrl: string;
  postedAt?: Date;
  recruiterName?: string;
}

// ---------------------------------------------------------------------------
// JobService
// ---------------------------------------------------------------------------

/**
 * Central service for all job-related operations.
 * Instantiate once and share via dependency injection or module singleton.
 */
export class JobService {
  // -------------------------------------------------------------------------
  // Search & retrieval
  // -------------------------------------------------------------------------

  /**
   * Search jobs with optional filters and pagination.
   *
   * @param filters    - Field-level filters (keyword, location, remote, etc.)
   * @param pagination - Page number and size
   * @returns Paginated list of jobs matching the criteria
   */
  async searchJobs(
    filters: JobFilters,
    pagination: PaginationParams
  ): Promise<PaginatedResponse<Job>> {
    const { page, pageSize } = pagination;
    const skip = (page - 1) * pageSize;

    log.debug('searchJobs called', { filters, pagination });

    const where = this.buildWhereClause(filters);

    try {
      const [rows, total] = await prisma.$transaction([
        prisma.job.findMany({
          where,
          skip,
          take: pageSize,
          orderBy: { postedAt: 'desc' },
        }),
        prisma.job.count({ where }),
      ]);

      const jobs = rows.map(r => this.serialise(r));

      return {
        data: jobs,
        total,
        page,
        pageSize,
        hasMore: skip + jobs.length < total,
      };
    } catch (err) {
      throw new DatabaseError('Failed to search jobs', {
        error: err instanceof Error ? err.message : String(err),
        filters,
      });
    }
  }

  /**
   * Fetch a single job by its CUID.
   *
   * @param id - The job's CUID
   * @returns The job, or null if not found
   */
  async getJobById(id: string): Promise<Job | null> {
    log.debug('getJobById called', { id });

    try {
      const job = await prisma.job.findUnique({ where: { id } });
      return job ? this.serialise(job) : null;
    } catch (err) {
      throw new DatabaseError('Failed to fetch job by ID', {
        id,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  // -------------------------------------------------------------------------
  // Mutations — scraping pipeline only
  // -------------------------------------------------------------------------

  /**
   * Create a new job record.
   *
   * IMPORTANT: This method is called exclusively by the scraping pipeline.
   * Job URLs are sourced directly from DOM scraping — never from AI.
   *
   * @param data - The scraped job data to persist
   * @returns The newly created Job
   * @throws ConflictError if a job with the same sourceRef already exists
   */
  async createJob(data: CreateJobData): Promise<Job> {
    const sourceRef = data.sourceId ? `${data.source}:${data.sourceId}` : undefined;
    log.debug('createJob called', { source: data.source, sourceRef });

    try {
      const job = await prisma.job.create({
        data: {
          title: data.title,
          companyName: data.companyName,
          description: data.description,
          location: data.location,
          city: data.city,
          state: data.state,
          country: data.country ?? 'AU',
          salary: data.salary,
          salaryMin: data.salaryMin,
          salaryMax: data.salaryMax,
          currency: data.currency ?? 'AUD',
          jobType: data.jobType,
          experienceLevel: data.experienceLevel,
          skills: data.skills ?? [],
          technologies: data.technologies ?? [],
          keywords: data.keywords ?? [],
          isRemote: data.isRemote ?? false,
          visaSponsorship: data.visaSponsorship ?? false,
          source: data.source,
          sourceId: data.sourceId,
          sourceUrl: data.sourceUrl,
          applyUrl: data.applyUrl,
          sourceRef,
          status: 'ACTIVE',
          postedAt: data.postedAt,
          recruiterName: data.recruiterName,
          lastValidatedAt: new Date(),
        },
      });

      log.info('Job created', { id: job.id, source: data.source, sourceRef });
      return this.serialise(job);
    } catch (err) {
      // Prisma unique constraint violation
      if (
        err instanceof Error &&
        err.message.includes('Unique constraint') &&
        sourceRef
      ) {
        throw new ConflictError(`Job already exists: ${sourceRef}`, { sourceRef });
      }
      throw new DatabaseError('Failed to create job', {
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  /**
   * Update the validation status of a job.
   *
   * @param id     - The job's CUID
   * @param status - New JobStatus value
   * @throws NotFoundError if the job does not exist
   */
  async updateJobStatus(id: string, status: JobStatus): Promise<void> {
    log.debug('updateJobStatus called', { id, status });

    try {
      const exists = await prisma.job.findUnique({ where: { id }, select: { id: true } });
      if (!exists) throw new NotFoundError(`Job not found: ${id}`, { id });

      await prisma.job.update({
        where: { id },
        data: { status, updatedAt: new Date() },
      });

      log.info('Job status updated', { id, status });
    } catch (err) {
      if (err instanceof NotFoundError) throw err;
      throw new DatabaseError('Failed to update job status', {
        id,
        status,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  // -------------------------------------------------------------------------
  // Maintenance
  // -------------------------------------------------------------------------

  /**
   * Return jobs whose URLs have not been validated recently.
   *
   * @param limitHours - Minimum age (in hours) since last validation
   * @returns Jobs that are due for URL revalidation
   */
  async getJobsNeedingValidation(limitHours: number): Promise<Job[]> {
    const cutoff = new Date();
    cutoff.setHours(cutoff.getHours() - limitHours);

    log.debug('getJobsNeedingValidation called', { limitHours, cutoff });

    try {
      const rows = await prisma.job.findMany({
        where: {
          status: 'ACTIVE',
          OR: [
            { lastValidatedAt: null },
            { lastValidatedAt: { lt: cutoff } },
          ],
        },
        orderBy: { lastValidatedAt: 'asc' },
      });

      log.info('Jobs needing validation', { count: rows.length, limitHours });
      return rows.map(r => this.serialise(r));
    } catch (err) {
      throw new DatabaseError('Failed to fetch jobs needing validation', {
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  /**
   * Remove duplicate job records, keeping the earliest created record per sourceRef.
   *
   * @returns Number of duplicate records removed
   */
  async deduplicateJobs(): Promise<number> {
    log.info('deduplicateJobs started');

    try {
      // Find all sourceRefs that appear more than once
      const duplicates = await prisma.$queryRaw<{ sourceRef: string; count: bigint }[]>`
        SELECT "sourceRef", COUNT(*) as count
        FROM "Job"
        WHERE "sourceRef" IS NOT NULL
        GROUP BY "sourceRef"
        HAVING COUNT(*) > 1
      `;

      let removed = 0;

      for (const dup of duplicates) {
        // Find all jobs for this sourceRef, ordered oldest-first
        const jobs = await prisma.job.findMany({
          where: { sourceRef: dup.sourceRef },
          orderBy: { createdAt: 'asc' },
          select: { id: true },
        });

        // Keep the first (oldest), delete the rest
        const toDelete = jobs.slice(1).map(j => j.id);
        if (toDelete.length === 0) continue;

        await prisma.job.deleteMany({ where: { id: { in: toDelete } } });
        removed += toDelete.length;
        log.debug('Removed duplicate jobs', { sourceRef: dup.sourceRef, count: toDelete.length });
      }

      log.info('Deduplication complete', { removed });
      return removed;
    } catch (err) {
      throw new DatabaseError('Failed to deduplicate jobs', {
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  // -------------------------------------------------------------------------
  // Private helpers
  // -------------------------------------------------------------------------

  /**
   * Build a Prisma `where` clause from JobFilters.
   *
   * @param filters - User-supplied filter values
   */
  private buildWhereClause(filters: JobFilters): Prisma.JobWhereInput {
    const where: Prisma.JobWhereInput = {
      status: filters.status ?? 'ACTIVE',
    };

    if (filters.query) {
      where.OR = [
        { title: { contains: filters.query, mode: 'insensitive' } },
        { companyName: { contains: filters.query, mode: 'insensitive' } },
        { description: { contains: filters.query, mode: 'insensitive' } },
      ];
    }

    if (filters.location) {
      where.location = { contains: filters.location, mode: 'insensitive' };
    }

    if (filters.remote !== undefined) {
      where.isRemote = filters.remote;
    }

    if (filters.jobType) {
      where.jobType = filters.jobType;
    }

    if (filters.experienceLevel) {
      where.experienceLevel = filters.experienceLevel;
    }

    if (filters.salaryMin !== undefined) {
      where.salaryMin = { gte: filters.salaryMin };
    }

    if (filters.visaSponsorship !== undefined) {
      where.visaSponsorship = filters.visaSponsorship;
    }

    if (filters.source) {
      where.source = filters.source;
    }

    if (filters.skills && filters.skills.length > 0) {
      where.skills = { hasSome: filters.skills };
    }

    if (filters.postedWithinDays !== undefined) {
      const cutoff = new Date();
      cutoff.setDate(cutoff.getDate() - filters.postedWithinDays);
      where.postedAt = { gte: cutoff };
    }

    return where;
  }

  /**
   * Convert a Prisma Job row to the shared Job domain type.
   *
   * @param row - Raw row from Prisma
   * @returns Serialised Job with ISO timestamp strings
   */
  private serialise(row: Prisma.JobGetPayload<object>): Job {
    return {
      id: row.id,
      title: row.title,
      companyName: row.companyName,
      companyId: row.companyId ?? undefined,
      description: row.description,
      location: row.location ?? undefined,
      city: row.city ?? undefined,
      state: row.state ?? undefined,
      country: row.country,
      latitude: row.latitude ?? undefined,
      longitude: row.longitude ?? undefined,
      salary: row.salary ?? undefined,
      salaryMin: row.salaryMin ?? undefined,
      salaryMax: row.salaryMax ?? undefined,
      currency: row.currency,
      jobType: row.jobType ?? undefined,
      experienceLevel: row.experienceLevel ?? undefined,
      skills: row.skills,
      technologies: row.technologies,
      keywords: row.keywords,
      isRemote: row.isRemote,
      visaSponsorship: row.visaSponsorship,
      source: row.source,
      sourceId: row.sourceId ?? undefined,
      sourceUrl: row.sourceUrl,
      canonicalUrl: row.canonicalUrl ?? undefined,
      applyUrl: row.applyUrl,
      status: row.status,
      postedAt: row.postedAt?.toISOString(),
      expiresAt: row.expiresAt?.toISOString(),
      lastValidatedAt: row.lastValidatedAt?.toISOString(),
      recruiterName: row.recruiterName ?? undefined,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }
}

/** Shared singleton instance */
export const jobService = new JobService();

// ---------------------------------------------------------------------------
// Type mapper: Prisma null fields → undefined (API type compatibility)
// ---------------------------------------------------------------------------
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function toApiJob(raw: any): import('@/types/jobs').Job {
  return {
    ...raw,
    salaryMin:       raw.salaryMin       ?? undefined,
    salaryMax:       raw.salaryMax       ?? undefined,
    latitude:        raw.latitude        ?? undefined,
    longitude:       raw.longitude       ?? undefined,
    city:            raw.city            ?? undefined,
    state:           raw.state           ?? undefined,
    salary:          raw.salary          ?? undefined,
    sourceId:        raw.sourceId        ?? undefined,
    canonicalUrl:    raw.canonicalUrl    ?? undefined,
    postedAt:        raw.postedAt?.toISOString()   ?? undefined,
    expiresAt:       raw.expiresAt?.toISOString()  ?? undefined,
    lastValidatedAt: raw.lastValidatedAt?.toISOString() ?? undefined,
    recruiterName:   raw.recruiterName   ?? undefined,
    jobType:         raw.jobType         ?? undefined,
    experienceLevel: raw.experienceLevel ?? undefined,
    location:        raw.location        ?? undefined,
    createdAt:       raw.createdAt.toISOString(),
    updatedAt:       raw.updatedAt.toISOString(),
  };
}
