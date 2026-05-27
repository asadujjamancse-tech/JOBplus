/**
 * URLValidationService
 *
 * Core service for validating job URLs before displaying them to users.
 * Prevents hallucinated/expired job links from reaching the UI.
 *
 * Architecture: Uses HTTP GET requests with full redirect following.
 * Detects expired job pages via HTTP status codes and content analysis.
 */
import axios, { AxiosError } from 'axios';

export enum UrlStatus {
  VALID = 'VALID',
  INVALID = 'INVALID',
  EXPIRED = 'EXPIRED',
  REDIRECTED = 'REDIRECTED',
  RATE_LIMITED = 'RATE_LIMITED',
  UNKNOWN = 'UNKNOWN',
}

export interface UrlValidationResult {
  url: string;
  status: UrlStatus;
  httpStatus?: number;
  finalUrl?: string; // after redirects
  isExpired: boolean;
  isAccessible: boolean;
  responseTimeMs: number;
  error?: string;
  checkedAt: Date;
}

// Patterns that indicate a job posting has been removed
const EXPIRED_PATTERNS = [
  /this job (is no longer|has expired|has been filled|has closed)/i,
  /job (not found|no longer available|has been removed)/i,
  /position (has been filled|is no longer available)/i,
  /sorry.*this.*job/i,
  /listing.*expired/i,
  /404|page not found/i,
  /no longer accepting/i,
];

export class URLValidationService {
  private readonly timeout: number;
  private readonly userAgent: string;

  constructor(options: { timeout?: number } = {}) {
    this.timeout = options.timeout ?? 10000;
    this.userAgent =
      'Mozilla/5.0 (compatible; JobPulseBot/1.0; +https://jobpulse.app/bot)';
  }

  /**
   * Validate a single job URL.
   * Returns structured result with status, accessibility, and expiry info.
   *
   * @param url - The job posting URL to validate
   * @returns UrlValidationResult with full diagnostic info
   */
  async validateUrl(url: string): Promise<UrlValidationResult> {
    const startTime = Date.now();
    const checkedAt = new Date();

    if (!this.isValidUrlFormat(url)) {
      return {
        url,
        status: UrlStatus.INVALID,
        isExpired: false,
        isAccessible: false,
        responseTimeMs: 0,
        error: 'Invalid URL format',
        checkedAt,
      };
    }

    try {
      const response = await axios.get(url, {
        timeout: this.timeout,
        maxRedirects: 5,
        headers: { 'User-Agent': this.userAgent },
        validateStatus: () => true, // don't throw on 4xx/5xx
      });

      const responseTimeMs = Date.now() - startTime;
      const finalUrl: string =
        (response.request as { res?: { responseUrl?: string } })?.res
          ?.responseUrl ?? url;
      const httpStatus = response.status;

      if (httpStatus === 429) {
        return {
          url,
          status: UrlStatus.RATE_LIMITED,
          httpStatus,
          isExpired: false,
          isAccessible: false,
          responseTimeMs,
          checkedAt,
        };
      }

      if (httpStatus >= 400) {
        return {
          url,
          status: UrlStatus.INVALID,
          httpStatus,
          finalUrl,
          isExpired: httpStatus === 404,
          isAccessible: false,
          responseTimeMs,
          checkedAt,
        };
      }

      // Check if page content indicates expired job
      const content =
        typeof response.data === 'string'
          ? response.data
          : JSON.stringify(response.data);
      const isExpired = EXPIRED_PATTERNS.some(p => p.test(content));

      const wasRedirected = finalUrl !== url;

      return {
        url,
        status: isExpired
          ? UrlStatus.EXPIRED
          : wasRedirected
          ? UrlStatus.REDIRECTED
          : UrlStatus.VALID,
        httpStatus,
        finalUrl,
        isExpired,
        isAccessible: !isExpired,
        responseTimeMs,
        checkedAt,
      };
    } catch (err) {
      const error = err as AxiosError;
      return {
        url,
        status: UrlStatus.UNKNOWN,
        isExpired: false,
        isAccessible: false,
        responseTimeMs: Date.now() - startTime,
        error: error.message,
        checkedAt,
      };
    }
  }

  /**
   * Validate multiple URLs concurrently with rate limiting.
   * Default: 5 concurrent requests to avoid overwhelming job boards.
   *
   * @param urls - Array of URLs to validate
   * @param concurrency - Max simultaneous requests (default: 5)
   * @returns Array of UrlValidationResult in input order
   */
  async validateBatch(
    urls: string[],
    concurrency = 5
  ): Promise<UrlValidationResult[]> {
    const results: UrlValidationResult[] = [];
    for (let i = 0; i < urls.length; i += concurrency) {
      const batch = urls.slice(i, i + concurrency);
      const batchResults = await Promise.all(
        batch.map(url => this.validateUrl(url))
      );
      results.push(...batchResults);
      // Brief pause between batches to respect rate limits
      if (i + concurrency < urls.length) {
        await this.sleep(500);
      }
    }
    return results;
  }

  /**
   * Quick pre-flight check: is this URL format valid at all?
   * Avoids unnecessary HTTP requests for obviously bad URLs.
   *
   * @param url - URL string to check
   * @returns true if URL is syntactically valid http/https
   */
  private isValidUrlFormat(url: string): boolean {
    try {
      const parsed = new URL(url);
      return ['http:', 'https:'].includes(parsed.protocol);
    } catch {
      return false;
    }
  }

  private sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}
