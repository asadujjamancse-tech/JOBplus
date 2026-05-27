export const JOB_BOARDS = ['seek', 'indeed', 'jora', 'linkedin', 'glassdoor', 'careerone'] as const;
export type JobBoard = (typeof JOB_BOARDS)[number];

export const JOB_FRESHNESS_DAYS: Record<JobBoard, number> = {
  seek: 30,
  indeed: 14,
  jora: 14,
  linkedin: 21,
  glassdoor: 30,
  careerone: 30,
};

export const REVALIDATION_INTERVAL_HOURS = 24;
export const MAX_RETRY_ATTEMPTS = 3;
export const DEFAULT_PAGE_SIZE = 20;
export const MAX_PAGE_SIZE = 100;

export const APPLICATION_STATUS_LABELS: Record<string, string> = {
  DRAFT: 'Draft',
  APPLIED: 'Applied',
  SCREENING: 'Screening',
  INTERVIEW: 'Interview',
  OFFER: 'Offer Received',
  REJECTED: 'Rejected',
  WITHDRAWN: 'Withdrawn',
};

export const APPLICATION_STATUS_COLORS: Record<string, string> = {
  DRAFT: 'gray',
  APPLIED: 'blue',
  SCREENING: 'yellow',
  INTERVIEW: 'purple',
  OFFER: 'green',
  REJECTED: 'red',
  WITHDRAWN: 'gray',
};
