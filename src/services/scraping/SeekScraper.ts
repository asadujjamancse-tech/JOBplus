/**
 * SeekScraper
 *
 * Scrapes real job listings from seek.com.au using Playwright.
 * Returns structured job data with REAL URLs only.
 *
 * Architecture:
 * - Uses stealth mode to avoid bot detection
 * - Respects rate limits (configurable delay between requests)
 * - Extracts all job metadata available on page
 * - Never generates or fabricates job IDs or URLs
 * - All URLs come directly from DOM href attributes
 */

// NOTE: `playwright` must be installed:  npm install playwright
// and browsers installed: npx playwright install chromium
import { chromium, type Browser, type BrowserContext, type Page } from 'playwright';

import { createLogger } from '@/infrastructure/logger/logger';
import { ScrapingError } from '@/lib/errors';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/**
 * Options controlling a single Seek scrape run.
 */
export interface SeekScraperOptions {
  /** Search keyword(s), e.g. "software engineer" or "react developer" */
  keywords: string;
  /** Location slug, e.g. "sydney-nsw" — defaults to "australia" */
  location?: string;
  /** Maximum number of result pages to scrape (default: 3) */
  maxPages?: number;
  /** When true, appends remote-work filter to the URL */
  remote?: boolean;
  /** Milliseconds to wait between page navigations (default: 2000) */
  delayMs?: number;
}

/**
 * A single job listing extracted directly from the Seek DOM.
 * Every field comes from the page — nothing is generated or fabricated.
 */
export interface ScrapedJob {
  title: string;
  companyName: string;
  location: string;
  salary?: string;
  jobType?: string;
  postedAt?: string;
  /** Real URL from DOM — NEVER generated */
  sourceUrl: string;
  /** Real ID extracted from the URL path — NEVER generated */
  sourceId: string;
  source: 'seek';
  descriptionSnippet?: string;
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const BASE_URL = 'https://www.seek.com.au';

/**
 * CSS / data-attribute selectors for Seek's job listing page.
 * These may need updating if Seek changes their DOM structure.
 */
const SELECTORS = {
  /** Container for a single job card */
  jobCard: '[data-automation="normalJob"], article[data-card-type="JobCard"]',
  /** Job title link */
  titleLink: '[data-automation="jobTitle"], h3 a',
  /** Company name element */
  company: '[data-automation="jobCompany"], [data-automation="advertiser-name"]',
  /** Location text */
  location: '[data-automation="jobLocation"], [data-automation="job-location"]',
  /** Salary element (optional) */
  salary: '[data-automation="jobSalary"], [data-automation="job-salary"]',
  /** Job type / work type element */
  jobType: '[data-automation="jobWorkType"], [data-automation="workType"]',
  /** Posted date element */
  postedAt: '[data-automation="jobListingDate"], time',
  /** Short description snippet */
  description: '[data-automation="jobShortDescription"], [data-automation="job-description"]',
  /** "Next page" pagination button */
  nextPage: '[data-automation="page-next"], a[aria-label="Next"]',
  /** Indicates results have loaded */
  resultsLoaded: '[data-automation="searchResults"], [role="main"] article',
};

// ---------------------------------------------------------------------------
// SeekScraper class
// ---------------------------------------------------------------------------

/**
 * Playwright-based scraper for seek.com.au.
 *
 * Usage:
 * ```ts
 * const scraper = new SeekScraper();
 * const jobs = await scraper.scrape({ keywords: 'typescript developer', location: 'sydney-nsw', maxPages: 2 });
 * await scraper.close();
 * ```
 */
export class SeekScraper {
  private browser: Browser | null = null;
  private context: BrowserContext | null = null;
  private readonly log = createLogger('SeekScraper');

  // ---------------------------------------------------------------------------
  // Public API
  // ---------------------------------------------------------------------------

  /**
   * Scrape job listings from seek.com.au matching the given options.
   *
   * @param options - Search parameters (keywords, location, pages, remote flag)
   * @returns Array of ScrapedJob objects with real URLs from the DOM
   * @throws ScrapingError if the browser fails or results cannot be loaded
   */
  async scrape(options: SeekScraperOptions): Promise<ScrapedJob[]> {
    const {
      keywords,
      location = 'australia',
      maxPages = 3,
      remote = false,
      delayMs = 2000,
    } = options;

    this.log.info('Seek scrape started', { keywords, location, maxPages, remote });

    const allJobs: ScrapedJob[] = [];

    try {
      await this.launchBrowser();
      const page = await this.newPage();

      for (let pageNum = 1; pageNum <= maxPages; pageNum++) {
        const url = this.buildSearchUrl(keywords, location, pageNum, remote);
        this.log.debug('Navigating to search page', { url, pageNum });

        try {
          await page.goto(url, { waitUntil: 'networkidle', timeout: 30_000 });
          await this.waitForResults(page);
        } catch (navErr) {
          this.log.warn('Navigation failed, stopping pagination', {
            pageNum,
            error: (navErr as Error).message,
          });
          break;
        }

        const jobs = await this.extractJobsFromPage(page);
        this.log.info('Extracted jobs from page', { pageNum, count: jobs.length });

        allJobs.push(...jobs);

        // Stop if no results on this page
        if (jobs.length === 0) {
          this.log.info('No jobs found on page, stopping pagination', { pageNum });
          break;
        }

        // Stop if there is no next page button
        const hasNext = await page.$(SELECTORS.nextPage);
        if (!hasNext || pageNum === maxPages) break;

        // Respectful delay between pages
        await this.sleep(delayMs);
      }

      this.log.info('Seek scrape complete', { total: allJobs.length, keywords });
      return allJobs;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      this.log.error('Seek scrape failed', { error: message, keywords });
      throw new ScrapingError(`SeekScraper failed: ${message}`, { keywords, location });
    }
  }

  /**
   * Close the Playwright browser. Call this when done with the scraper.
   */
  async close(): Promise<void> {
    if (this.context) {
      await this.context.close().catch(() => undefined);
      this.context = null;
    }
    if (this.browser) {
      await this.browser.close().catch(() => undefined);
      this.browser = null;
    }
    this.log.debug('Browser closed');
  }

  // ---------------------------------------------------------------------------
  // Private — browser lifecycle
  // ---------------------------------------------------------------------------

  /** Launch headless Chromium with anti-detection settings. */
  private async launchBrowser(): Promise<void> {
    this.browser = await chromium.launch({
      headless: true,
      args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-blink-features=AutomationControlled',
        '--disable-infobars',
      ],
    });

    this.context = await this.browser.newContext({
      userAgent:
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 ' +
        '(KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
      viewport: { width: 1280, height: 800 },
      locale: 'en-AU',
      timezoneId: 'Australia/Sydney',
      extraHTTPHeaders: {
        'Accept-Language': 'en-AU,en;q=0.9',
        'Accept-Encoding': 'gzip, deflate, br',
      },
    });

    // Remove the webdriver property to reduce detection surface
    await this.context.addInitScript(() => {
      Object.defineProperty(navigator, 'webdriver', { get: () => undefined });
    });
  }

  /** Open a new page in the existing context. */
  private async newPage(): Promise<Page> {
    if (!this.context) throw new ScrapingError('Browser context not initialised');
    return this.context.newPage();
  }

  // ---------------------------------------------------------------------------
  // Private — URL building
  // ---------------------------------------------------------------------------

  /**
   * Build a Seek search URL from parameters.
   *
   * @example
   * buildSearchUrl('software engineer', 'sydney-nsw', 1, false)
   * → "https://www.seek.com.au/software-engineer-jobs/in-sydney-nsw?page=1"
   */
  private buildSearchUrl(
    keywords: string,
    location: string,
    page: number,
    remote: boolean
  ): string {
    const slug = keywords.trim().toLowerCase().replace(/\s+/g, '-');
    const locationSlug = location.trim().toLowerCase().replace(/\s+/g, '-');

    const params = new URLSearchParams();
    if (page > 1) params.set('page', String(page));
    if (remote) params.set('worktype', '5'); // Seek's remote work filter value

    const query = params.toString() ? `?${params.toString()}` : '';
    return `${BASE_URL}/${slug}-jobs/in-${locationSlug}${query}`;
  }

  // ---------------------------------------------------------------------------
  // Private — result waiting
  // ---------------------------------------------------------------------------

  /**
   * Wait until at least one job card is visible or a short timeout elapses.
   */
  private async waitForResults(page: Page): Promise<void> {
    try {
      await page.waitForSelector(SELECTORS.resultsLoaded, { timeout: 15_000 });
    } catch {
      // Page may still have partial results — continue and extract what we can
      this.log.warn('Timeout waiting for result cards; proceeding with partial content');
    }
  }

  // ---------------------------------------------------------------------------
  // Private — data extraction
  // ---------------------------------------------------------------------------

  /**
   * Extract all job listings visible on the current page.
   *
   * IMPORTANT: sourceUrl and sourceId are always taken directly from the DOM.
   * They are never synthesised, guessed, or AI-generated.
   *
   * @param page - Playwright Page at a Seek search results URL
   * @returns Array of ScrapedJob extracted from visible job cards
   */
  private async extractJobsFromPage(page: Page): Promise<ScrapedJob[]> {
    const cards = await page.$$(SELECTORS.jobCard);
    this.log.debug('Found job cards on page', { count: cards.length });

    const jobs: ScrapedJob[] = [];

    for (const card of cards) {
      try {
        // --- Title & URL (MUST come from the href attribute directly) ---
        const titleEl = await card.$(SELECTORS.titleLink);
        const title = (await titleEl?.textContent())?.trim() ?? '';

        // href is extracted directly from the DOM — never generated
        const rawHref = await titleEl?.getAttribute('href');
        if (!rawHref) {
          this.log.warn('Job card has no href — skipping', { title });
          continue;
        }

        // Normalise to absolute URL
        const sourceUrl = rawHref.startsWith('http')
          ? rawHref
          : `${BASE_URL}${rawHref}`;

        // Extract the real Seek job ID from the URL path
        // Seek URLs look like: /job/12345678?...
        const sourceId = this.extractJobId(sourceUrl);
        if (!sourceId) {
          this.log.warn('Could not extract job ID from URL — skipping', { sourceUrl });
          continue;
        }

        // --- Metadata ---
        const companyName =
          (await (await card.$(SELECTORS.company))?.textContent())?.trim() ?? 'Unknown';

        const location =
          (await (await card.$(SELECTORS.location))?.textContent())?.trim() ?? '';

        const salary =
          (await (await card.$(SELECTORS.salary))?.textContent())?.trim() || undefined;

        const jobType =
          (await (await card.$(SELECTORS.jobType))?.textContent())?.trim() || undefined;

        const postedAt =
          (await (await card.$(SELECTORS.postedAt))?.textContent())?.trim() || undefined;

        const descriptionSnippet =
          (await (await card.$(SELECTORS.description))?.textContent())?.trim() || undefined;

        if (!title || !companyName) {
          this.log.debug('Skipping incomplete job card', { sourceUrl });
          continue;
        }

        jobs.push({
          title,
          companyName,
          location,
          salary,
          jobType,
          postedAt,
          sourceUrl,
          sourceId,
          source: 'seek',
          descriptionSnippet,
        });
      } catch (cardErr) {
        this.log.warn('Error extracting job card', {
          error: (cardErr as Error).message,
        });
        // Continue to next card rather than aborting the entire page
      }
    }

    return jobs;
  }

  /**
   * Extract the numeric Seek job ID from a job URL.
   *
   * Seek URL format: https://www.seek.com.au/job/12345678
   *
   * @param url - The full job URL from the DOM
   * @returns The job ID string, or null if it cannot be determined
   */
  private extractJobId(url: string): string | null {
    try {
      const parsed = new URL(url);
      // Path examples:  /job/12345678  or  /job/12345678?...
      const match = parsed.pathname.match(/\/job\/(\d+)/);
      return match ? match[1] : null;
    } catch {
      return null;
    }
  }

  // ---------------------------------------------------------------------------
  // Private — utilities
  // ---------------------------------------------------------------------------

  private sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}
