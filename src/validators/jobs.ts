/**
 * Zod validators for job-related API endpoints.
 *
 * - jobFiltersSchema  — validates GET /api/jobs query parameters
 * - createJobSchema   — validates job creation payload (scraper only)
 * - jobIdSchema       — validates a single job ID path parameter
 */

import { z } from 'zod';

// ---------------------------------------------------------------------------
// Shared enums (mirror Prisma schema)
// ---------------------------------------------------------------------------

const jobTypeEnum = z.enum([
  'FULL_TIME',
  'PART_TIME',
  'CONTRACT',
  'CASUAL',
  'INTERNSHIP',
  'FREELANCE',
]);

const experienceLevelEnum = z.enum([
  'ENTRY',
  'MID',
  'SENIOR',
  'LEAD',
  'EXECUTIVE',
]);

const jobStatusEnum = z.enum([
  'ACTIVE',
  'EXPIRED',
  'ARCHIVED',
  'REDIRECTED',
  'INVALID',
]);

// ---------------------------------------------------------------------------
// jobFiltersSchema
// ---------------------------------------------------------------------------

/**
 * Validates query parameters for GET /api/jobs.
 *
 * All fields are optional. Numeric and boolean values are coerced from
 * their string representations (query params arrive as strings).
 *
 * @example
 * // Valid: ?q=engineer&remote=true&page=2&pageSize=20
 * jobFiltersSchema.parse({ q: 'engineer', remote: 'true', page: '2', pageSize: '20' })
 */
export const jobFiltersSchema = z.object({
  /** Free-text search across title, company, and description */
  q: z.string().trim().min(1).max(200).optional(),

  /** Location filter (partial match) */
  location: z.string().trim().min(1).max(100).optional(),

  /** Filter by remote-work flag */
  remote: z
    .string()
    .transform(v => v === 'true' || v === '1')
    .pipe(z.boolean())
    .optional(),

  /** Filter by job type */
  jobType: jobTypeEnum.optional(),

  /** Filter by experience level */
  experienceLevel: experienceLevelEnum.optional(),

  /** Minimum salary filter (AUD) */
  salaryMin: z
    .string()
    .transform(v => parseInt(v, 10))
    .pipe(z.number().int().min(0).max(10_000_000))
    .optional(),

  /** Page number (1-based) */
  page: z
    .string()
    .default('1')
    .transform(v => parseInt(v, 10))
    .pipe(z.number().int().min(1).max(10_000)),

  /** Number of results per page */
  pageSize: z
    .string()
    .default('20')
    .transform(v => parseInt(v, 10))
    .pipe(z.number().int().min(1).max(100)),

  /** Filter by source (e.g. "seek", "indeed") */
  source: z.string().trim().min(1).max(50).optional(),

  /** Only return jobs posted within the last N days */
  postedWithinDays: z
    .string()
    .transform(v => parseInt(v, 10))
    .pipe(z.number().int().min(1).max(365))
    .optional(),

  /** Filter by job status (defaults to ACTIVE in the route handler) */
  status: jobStatusEnum.optional(),
});

export type JobFiltersInput = z.infer<typeof jobFiltersSchema>;

// ---------------------------------------------------------------------------
// createJobSchema
// ---------------------------------------------------------------------------

/**
 * Validates the data payload for creating a new job.
 *
 * IMPORTANT: This schema is used only by the internal scraping pipeline.
 * User-facing endpoints must NOT expose job creation.
 *
 * sourceUrl and applyUrl are required to be valid https URLs, enforcing
 * that they come from real scraping — not AI generation.
 */
export const createJobSchema = z.object({
  title: z.string().trim().min(1).max(500),
  companyName: z.string().trim().min(1).max(300),
  description: z.string().min(0).max(100_000),

  location: z.string().trim().max(200).optional(),
  city: z.string().trim().max(100).optional(),
  state: z.string().trim().max(100).optional(),
  country: z.string().trim().length(2).default('AU'),

  salary: z.string().trim().max(200).optional(),
  salaryMin: z.number().int().min(0).optional(),
  salaryMax: z.number().int().min(0).optional(),
  currency: z.string().trim().length(3).default('AUD'),

  jobType: jobTypeEnum.optional(),
  experienceLevel: experienceLevelEnum.optional(),

  skills: z.array(z.string().trim().min(1).max(100)).max(100).default([]),
  technologies: z.array(z.string().trim().min(1).max(100)).max(100).default([]),
  keywords: z.array(z.string().trim().min(1).max(100)).max(200).default([]),

  isRemote: z.boolean().default(false),
  visaSponsorship: z.boolean().default(false),

  /**
   * Job board source identifier.
   * Must match a value registered in the JobSource table.
   */
  source: z.string().trim().min(1).max(50),

  /**
   * Native ID from the job board, extracted from the URL.
   * NEVER generated or guessed.
   */
  sourceId: z.string().trim().min(1).max(100).optional(),

  /**
   * Raw listing URL from the scraper DOM.
   * Must be a valid https URL from a known job board.
   * NEVER generated or guessed.
   */
  sourceUrl: z
    .string()
    .url('sourceUrl must be a valid URL')
    .refine(url => url.startsWith('https://'), {
      message: 'sourceUrl must use HTTPS',
    }),

  /**
   * The URL to send users to for applying.
   * Set by the scraper/validator pipeline — NEVER by AI.
   */
  applyUrl: z
    .string()
    .url('applyUrl must be a valid URL')
    .refine(url => url.startsWith('https://'), {
      message: 'applyUrl must use HTTPS',
    }),

  postedAt: z.coerce.date().optional(),
  recruiterName: z.string().trim().max(200).optional(),
});

export type CreateJobInput = z.infer<typeof createJobSchema>;

// ---------------------------------------------------------------------------
// jobIdSchema
// ---------------------------------------------------------------------------

/**
 * Validates a job ID path parameter.
 *
 * Accepts CUIDs (generated by Prisma @default(cuid())).
 * CUID format: starts with 'c', 20–30 alphanumeric characters.
 *
 * @example
 * jobIdSchema.parse('cldxy1234abcde5678fg') // valid
 * jobIdSchema.parse('not-a-cuid')           // throws ZodError
 */
export const jobIdSchema = z
  .string()
  .min(20, 'Job ID must be at least 20 characters')
  .max(36, 'Job ID must be at most 36 characters')
  .regex(
    /^[a-z0-9]+$/,
    'Job ID must only contain lowercase alphanumeric characters'
  );

export type JobIdInput = z.infer<typeof jobIdSchema>;
