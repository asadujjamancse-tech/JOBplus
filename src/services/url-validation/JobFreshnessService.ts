/**
 * JobFreshnessService
 *
 * Determines whether a job posting is fresh, stale, or expired based on
 * its age and the typical turnover rate of the job board it came from.
 *
 * Design principles:
 * - High-turnover boards (Indeed, Jora) expire jobs faster than slower boards.
 * - Jobs whose apply URL has never been validated are treated as needing a check.
 * - A job marked expired in the database is always treated as expired regardless of age.
 */

/** Supported source boards with known freshness characteristics. */
export type JobSource =
  | 'seek'
  | 'indeed'
  | 'jora'
  | 'linkedin'
  | 'glassdoor'
  | 'careerone'
  | 'other';

/**
 * Staleness bucket for a job posting.
 *
 * - FRESH    — posted recently, within the board's freshness window
 * - STALE    — older than the freshness window but not yet confirmed expired
 * - EXPIRED  — confirmed expired (either by age threshold or URL validation)
 * - UNKNOWN  — no postedAt date available, cannot determine age
 */
export type Staleness = 'FRESH' | 'STALE' | 'EXPIRED' | 'UNKNOWN';

export interface JobRecord {
  id: string;
  postedAt: Date | null;
  expiresAt: Date | null;
  /** Database-level status. 'expired' overrides freshness calculations. */
  status: 'active' | 'expired' | 'filled' | 'unknown';
  /** Last time the apply URL was validated by URLValidationService. */
  lastValidatedAt: Date | null;
  applyUrl: string;
  source: JobSource;
}

export interface FreshnessResult {
  /** Whether the job is considered fresh and likely still accepting applications. */
  isFresh: boolean;
  /** Age of the posting in whole days, or null if postedAt is unknown. */
  daysOld: number | null;
  /** Human-readable staleness bucket. */
  staleness: Staleness;
  /**
   * Whether the apply URL should be re-validated.
   * True when: never validated, or last validation was > 24 hours ago.
   */
  shouldRevalidate: boolean;
}

/**
 * Freshness windows by source board (in days).
 * High-turnover boards close applications faster, so we use shorter windows.
 */
const FRESHNESS_WINDOWS: Record<JobSource, number> = {
  seek: 30,
  indeed: 14,
  jora: 14,
  linkedin: 21,
  glassdoor: 30,
  careerone: 21,
  other: 30,
};

/** Maximum age before a job is considered definitively expired (days). */
const HARD_EXPIRY_DAYS: Record<JobSource, number> = {
  seek: 90,
  indeed: 60,
  jora: 60,
  linkedin: 90,
  glassdoor: 90,
  careerone: 90,
  other: 90,
};

/** Re-validate every 24 hours. */
const REVALIDATION_INTERVAL_MS = 24 * 60 * 60 * 1000;

export class JobFreshnessService {
  /**
   * Assess the freshness of a job posting.
   *
   * @param job - The job record to evaluate
   * @returns FreshnessResult describing age, staleness, and revalidation need
   */
  assessFreshness(job: JobRecord): FreshnessResult {
    const shouldRevalidate = this.shouldRevalidate(job);

    // If the database already marks this job as expired or filled, honour that.
    if (job.status === 'expired' || job.status === 'filled') {
      return {
        isFresh: false,
        daysOld: this.computeDaysOld(job.postedAt),
        staleness: 'EXPIRED',
        shouldRevalidate,
      };
    }

    // If an explicit expiry date is set and has passed, it's expired.
    if (job.expiresAt && job.expiresAt < new Date()) {
      return {
        isFresh: false,
        daysOld: this.computeDaysOld(job.postedAt),
        staleness: 'EXPIRED',
        shouldRevalidate,
      };
    }

    // No post date — we cannot determine age.
    if (!job.postedAt) {
      return {
        isFresh: false,
        daysOld: null,
        staleness: 'UNKNOWN',
        shouldRevalidate,
      };
    }

    const daysOld = this.computeDaysOld(job.postedAt) ?? 0;
    const freshnessWindow = FRESHNESS_WINDOWS[job.source] ?? 30;
    const hardExpiry = HARD_EXPIRY_DAYS[job.source] ?? 90;

    let staleness: Staleness;
    if (daysOld >= hardExpiry) {
      staleness = 'EXPIRED';
    } else if (daysOld >= freshnessWindow) {
      staleness = 'STALE';
    } else {
      staleness = 'FRESH';
    }

    return {
      isFresh: staleness === 'FRESH',
      daysOld,
      staleness,
      shouldRevalidate,
    };
  }

  /**
   * Determine whether a job's apply URL should be re-validated via HTTP.
   * Returns true if the URL has never been validated, or was last checked
   * more than 24 hours ago.
   *
   * @param job - Job record to check
   * @returns true if the URL needs re-validation
   */
  shouldRevalidate(job: JobRecord): boolean {
    if (!job.lastValidatedAt) return true;
    const age = Date.now() - job.lastValidatedAt.getTime();
    return age > REVALIDATION_INTERVAL_MS;
  }

  /**
   * Mark a job as expired.
   * In a full implementation this would persist to the database.
   * Currently logs the action for audit trail purposes.
   *
   * @param jobId - The ID of the job to mark as expired
   */
  markAsExpired(jobId: string): void {
    console.log(
      JSON.stringify({
        level: 'info',
        service: 'JobFreshnessService',
        action: 'markAsExpired',
        jobId,
        timestamp: new Date().toISOString(),
        message: `Job ${jobId} marked as expired`,
      })
    );
    // TODO(persistence): update job status in database
    // await db.jobs.update({ id: jobId }, { status: 'expired', expiredAt: new Date() });
  }

  /**
   * Batch-assess freshness for multiple jobs.
   * Returns results in the same order as the input array.
   *
   * @param jobs - Array of job records to assess
   * @returns Array of FreshnessResult objects
   */
  assessBatch(jobs: JobRecord[]): Array<{ job: JobRecord; freshness: FreshnessResult }> {
    return jobs.map(job => ({ job, freshness: this.assessFreshness(job) }));
  }

  /**
   * Get jobs that are stale and should be prioritised for URL re-validation.
   *
   * @param jobs - Array of job records to filter
   * @returns Jobs that are stale or have never been validated
   */
  getJobsNeedingValidation(jobs: JobRecord[]): JobRecord[] {
    return jobs.filter(job => {
      const result = this.assessFreshness(job);
      return result.shouldRevalidate && result.staleness !== 'EXPIRED';
    });
  }

  // ---------------------------------------------------------------------------
  // Private helpers
  // ---------------------------------------------------------------------------

  /**
   * Compute the number of whole days since a given date.
   *
   * @param date - The date to measure from, or null
   * @returns Days elapsed as a non-negative integer, or null if date is null
   */
  private computeDaysOld(date: Date | null): number | null {
    if (!date) return null;
    const msPerDay = 24 * 60 * 60 * 1000;
    const elapsed = Date.now() - date.getTime();
    return Math.max(0, Math.floor(elapsed / msPerDay));
  }
}
