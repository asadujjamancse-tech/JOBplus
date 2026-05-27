/**
 * Job domain types — shared across frontend and backend.
 * These mirror the Prisma schema but are decoupled for API responses.
 */

export type JobStatus = 'ACTIVE' | 'EXPIRED' | 'ARCHIVED' | 'REDIRECTED' | 'INVALID';
export type JobType = 'FULL_TIME' | 'PART_TIME' | 'CONTRACT' | 'CASUAL' | 'INTERNSHIP' | 'FREELANCE';
export type ExperienceLevel = 'ENTRY' | 'MID' | 'SENIOR' | 'LEAD' | 'EXECUTIVE';

export interface Job {
  id: string;
  title: string;
  companyName: string;
  companyId?: string;
  description: string;
  location?: string;
  city?: string;
  state?: string;
  country: string;
  latitude?: number;
  longitude?: number;
  salary?: string;
  salaryMin?: number;
  salaryMax?: number;
  currency: string;
  jobType?: JobType;
  experienceLevel?: ExperienceLevel;
  skills: string[];
  technologies: string[];
  keywords: string[];
  isRemote: boolean;
  visaSponsorship: boolean;
  source: string;
  sourceId?: string;
  /** Direct URL from scraper — may expire. Always validated before display. */
  sourceUrl: string;
  /** Validated canonical URL or fallback to search URL. */
  canonicalUrl?: string;
  /** The URL we send users to apply. Always validated. */
  applyUrl: string;
  status: JobStatus;
  postedAt?: string;
  expiresAt?: string;
  lastValidatedAt?: string;
  recruiterName?: string;
  createdAt: string;
  updatedAt: string;
}

export interface JobFilters {
  query?: string;
  location?: string;
  remote?: boolean;
  jobType?: JobType;
  experienceLevel?: ExperienceLevel;
  salaryMin?: number;
  visaSponsorship?: boolean;
  source?: string;
  skills?: string[];
  postedWithinDays?: number;
  status?: JobStatus;
}

export interface JobSearchResult {
  jobs: Job[];
  total: number;
  page: number;
  pageSize: number;
  hasMore: boolean;
}

export interface JobValidationResult {
  jobId: string;
  isValid: boolean;
  status: JobStatus;
  applyUrl: string;
  error?: string;
  checkedAt: string;
}
