/**
 * url.ts
 *
 * Utility functions for URL manipulation, sanitization, and job-board detection.
 * All functions are pure (no side effects) and safe to call on untrusted input.
 */

import { CanonicalUrlResolver, JobBoard } from '../services/url-validation/CanonicalUrlResolver';

// ---------------------------------------------------------------------------
// Tracking parameter removal
// ---------------------------------------------------------------------------

/**
 * Query parameter names (and prefixes) that are tracking-only and carry
 * no meaningful information for the user or our system.
 */
const TRACKING_PARAMS = new Set([
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_term',
  'utm_content',
  'fbclid',
  'gclid',
  'msclkid',
  'dclid',
  'zanpid',
  'mc_cid',
  'mc_eid',
  '_hsenc',
  '_hsmi',
  'hsCtaTracking',
  'ref',
  'referrer',
  'source',
]);

/**
 * Sanitize a URL by:
 * 1. Normalising the scheme and hostname to lowercase
 * 2. Removing all known tracking query parameters (utm_*, fbclid, gclid, etc.)
 * 3. Removing empty fragments
 *
 * Returns the original string if it cannot be parsed as a URL.
 *
 * @param url - Raw URL string, possibly containing tracking parameters
 * @returns Cleaned URL string
 *
 * @example
 * sanitizeUrl('https://au.indeed.com/jobs?q=dev&utm_source=google&fbclid=abc')
 * // => 'https://au.indeed.com/jobs?q=dev'
 */
export function sanitizeUrl(url: string): string {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return url; // not a valid URL — return as-is
  }

  const cleaned = new URLSearchParams();
  for (const [key, value] of parsed.searchParams.entries()) {
    // Drop exact matches and prefix matches (e.g. utm_*)
    const isTracking =
      TRACKING_PARAMS.has(key) ||
      key.startsWith('utm_') ||
      key.startsWith('_');
    if (!isTracking) {
      cleaned.append(key, value);
    }
  }

  parsed.search = cleaned.toString();
  parsed.hash = ''; // strip fragments

  return parsed.toString();
}

// ---------------------------------------------------------------------------
// Job board detection
// ---------------------------------------------------------------------------

/**
 * Map of hostname patterns to canonical board names.
 * Longer / more specific entries should come first.
 */
const BOARD_HOSTNAME_MAP: Array<{ pattern: RegExp; board: string }> = [
  { pattern: /(?:^|\.)seek\.com\.au$/, board: 'seek' },
  { pattern: /(?:^|\.)au\.seek\.com$/, board: 'seek' },
  { pattern: /(?:^|\.)au\.indeed\.com$/, board: 'indeed' },
  { pattern: /(?:^|\.)indeed\.com$/, board: 'indeed' },
  { pattern: /(?:^|\.)au\.jora\.com$/, board: 'jora' },
  { pattern: /(?:^|\.)jora\.com$/, board: 'jora' },
  { pattern: /(?:^|\.)linkedin\.com$/, board: 'linkedin' },
  { pattern: /(?:^|\.)glassdoor\.com\.au$/, board: 'glassdoor' },
  { pattern: /(?:^|\.)glassdoor\.com$/, board: 'glassdoor' },
  { pattern: /(?:^|\.)careerone\.com\.au$/, board: 'careerone' },
  { pattern: /(?:^|\.)adzuna\.com\.au$/, board: 'adzuna' },
];

/**
 * Extract the job board name from a URL hostname.
 * Returns null for unrecognised hosts.
 *
 * @param url - URL to inspect
 * @returns Board identifier string ('seek', 'indeed', etc.) or null
 *
 * @example
 * extractJobBoardFromUrl('https://www.seek.com.au/job/12345') // => 'seek'
 * extractJobBoardFromUrl('https://example.com/jobs/foo')     // => null
 */
export function extractJobBoardFromUrl(url: string): string | null {
  let hostname: string;
  try {
    hostname = new URL(url).hostname.toLowerCase();
  } catch {
    return null;
  }

  for (const { pattern, board } of BOARD_HOSTNAME_MAP) {
    if (pattern.test(hostname)) return board;
  }
  return null;
}

// ---------------------------------------------------------------------------
// Job URL detection
// ---------------------------------------------------------------------------

/**
 * Path patterns that strongly suggest a URL points to a specific job posting
 * rather than a search results page or board homepage.
 */
const JOB_PAGE_PATH_PATTERNS = [
  /\/job\/[\w-]+/i,          // seek, jora: /job/12345
  /\/jobs\/view\//i,         // linkedin: /jobs/view/12345
  /\/viewjob/i,              // indeed: /viewjob?jk=
  /\/job-listing\//i,
  /\/apply\//i,
  /\/careers\/.*\/[\w-]+$/i, // company career pages
];

/**
 * Determine whether a URL looks like a specific job posting page
 * (as opposed to a search results page or a job board homepage).
 *
 * @param url - URL to inspect
 * @returns true if the URL appears to be a direct job posting link
 *
 * @example
 * isJobUrl('https://www.seek.com.au/job/12345678')   // => true
 * isJobUrl('https://www.seek.com.au/software-engineer-jobs') // => false
 */
export function isJobUrl(url: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }

  // Must be from a known board
  if (!extractJobBoardFromUrl(url)) return false;

  const pathAndQuery = parsed.pathname + parsed.search;
  return JOB_PAGE_PATH_PATTERNS.some(p => p.test(pathAndQuery));
}

// ---------------------------------------------------------------------------
// Search URL builder (delegates to CanonicalUrlResolver)
// ---------------------------------------------------------------------------

const resolver = new CanonicalUrlResolver();

/**
 * Build a canonical job search URL for the given board, job title, and location.
 * Delegates to CanonicalUrlResolver — never generates fabricated job IDs.
 *
 * Throws if `board` is not a recognised job board identifier.
 *
 * @param board - Job board name ('seek', 'indeed', 'jora', 'linkedin', etc.)
 * @param title - Job title to search for
 * @param location - Location string (e.g. 'Sydney NSW', 'Melbourne')
 * @returns A valid search URL for that board
 *
 * @example
 * buildJobSearchUrl('seek', 'Software Engineer', 'Sydney NSW')
 * // => 'https://www.seek.com.au/Software%20Engineer-jobs/sydney-nsw'
 */
export function buildJobSearchUrl(
  board: string,
  title: string,
  location: string
): string {
  return resolver.buildSearchUrl(board as JobBoard, { title, location });
}

// ---------------------------------------------------------------------------
// Sensitive URL masking
// ---------------------------------------------------------------------------

/**
 * Patterns of query parameter names that may contain secrets or tokens.
 * Values for these parameters will be replaced with '***' in logs.
 */
const SENSITIVE_PARAM_PATTERNS = [
  /token/i,
  /api[_-]?key/i,
  /secret/i,
  /password/i,
  /auth/i,
  /access/i,
  /session/i,
  /credential/i,
  /bearer/i,
];

/**
 * Mask sensitive values in a URL for safe inclusion in log output.
 * Replaces the values of any query parameters whose names suggest they
 * carry authentication or secret data.
 *
 * Also masks basic-auth credentials in the URL itself (user:pass@host).
 *
 * @param url - URL string that may contain secrets
 * @returns URL string with sensitive values replaced by '***'
 *
 * @example
 * maskSensitiveUrl('https://api.example.com/jobs?token=abc123&q=dev')
 * // => 'https://api.example.com/jobs?token=***&q=dev'
 */
export function maskSensitiveUrl(url: string): string {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return url; // not parseable — return as-is, we don't know what's in it
  }

  // Mask basic-auth credentials
  if (parsed.username) parsed.username = '***';
  if (parsed.password) parsed.password = '***';

  const masked = new URLSearchParams();
  for (const [key, value] of parsed.searchParams.entries()) {
    const isSensitive = SENSITIVE_PARAM_PATTERNS.some(p => p.test(key));
    masked.append(key, isSensitive ? '***' : value);
  }

  parsed.search = masked.toString();
  return parsed.toString();
}
