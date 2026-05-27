# JobPulse – Scalability Plan

**Platform:** JobPulse Enterprise AI Job Platform  
**Document Type:** Scalability Architecture  
**Date:** 2026-05-27  
**Target Scale:** 1M users, 50M jobs, 10K concurrent sessions

---

## 1. Horizontal Scaling Strategy

### 1.1 Architectural Layers and Scaling Axes

| Layer | Technology | Scaling Mechanism | Scale Trigger |
|---|---|---|---|
| Frontend | Vercel (Next.js) | Automatic edge scaling | N/A — serverless |
| API routes | Vercel Functions | Automatic scaling | N/A — serverless |
| Scraping workers | Railway (Node.js) | Manual replica count | Queue depth > 5K |
| AI workers | Railway (Node.js) | Manual replica count | Queue depth > 1K |
| Email workers | Railway (Node.js) | Manual replica count | Queue depth > 10K |
| Database (write) | Supabase PostgreSQL | Vertical scale first | CPU > 70% sustained |
| Database (read) | Supabase read replicas | Add replicas | Read latency > 50ms |
| Cache | Redis (Upstash) | Cluster mode | Memory > 80% |
| Queue broker | Redis (BullMQ) | Cluster mode (separate instance) | Memory > 80% |

### 1.2 Worker Scaling Model

Workers are stateless — each worker process connects to Redis for job pickup and PostgreSQL for reads/writes. Scaling is additive: add replicas, no coordination required.

```
                    Redis (BullMQ)
                    ┌────────────┐
                    │  Queues    │
                    └─────┬──────┘
                          │
            ┌─────────────┼─────────────┐
            ▼             ▼             ▼
     Worker Replica 1  Worker Replica 2  Worker Replica 3
     (scraping)        (scraping)        (scraping)
            │             │             │
            └─────────────┴─────────────┘
                          │
                    PostgreSQL
```

### 1.3 Database Read Scaling

All read-heavy queries (search, job listing, match scoring) are routed to read replicas via Prisma's `datasourceReplicas` (Prisma Accelerate) or a PgBouncer routing layer.

```typescript
// Prisma client with read/write split
const prismaWrite = new PrismaClient({ datasources: { db: { url: process.env.DATABASE_URL } } });
const prismaRead  = new PrismaClient({ datasources: { db: { url: process.env.DATABASE_READ_URL } } });
```

Write operations (job creation, application submission) always use the primary. Read operations (search, dashboard) use read replicas.

---

## 2. Redis Caching Layer

### 2.1 Cache Architecture

Two Redis instances:
1. **Cache Redis** — application-level caching (Upstash Redis with REST API for edge-compatible access)
2. **Queue Redis** — BullMQ job queues (dedicated instance, not shared with cache to prevent resource contention)

### 2.2 Cache Key Strategy

| Cache Key Pattern | Content | TTL | Invalidation Trigger |
|---|---|---|---|
| `jobs:search:{hash}` | Search result page (job IDs + metadata) | 2 min | New jobs ingested for matching query |
| `jobs:detail:{jobId}` | Full job detail object | 10 min | Job status change |
| `jobs:active:count` | Total active job count | 5 min | Job ingestion/expiry |
| `user:matches:{userId}:{page}` | Personalised job matches | 30 min | Resume updated, new jobs ingested |
| `ats:score:{resumeId}:{jobId}` | ATS score result | 24h | Resume or job updated |
| `cover_letter:{hash}` | Generated cover letter | 7 days | Manual invalidation only |
| `search:filters:locations` | Available location options | 1h | New jobs ingested |
| `platform:stats:{platform}` | Job count by platform | 15 min | Scrape run completed |
| `session:{sessionId}` | User session data | 1h sliding | User activity |
| `rate_limit:ai:{userId}` | AI generation counter | End of day | N/A (count only) |

### 2.3 Cache Implementation Pattern

```typescript
// packages/cache/cache.service.ts
export class CacheService {
  async getOrSet<T>(
    key: string,
    fetcher: () => Promise<T>,
    ttlSeconds: number
  ): Promise<T> {
    const cached = await this.redis.get(key);
    if (cached) return JSON.parse(cached) as T;
    const fresh = await fetcher();
    await this.redis.setex(key, ttlSeconds, JSON.stringify(fresh));
    return fresh;
  }

  async invalidatePattern(pattern: string): Promise<void> {
    // Use Redis SCAN (not KEYS — never KEYS in production)
    const keys = await this.scanKeys(pattern);
    if (keys.length > 0) await this.redis.del(...keys);
  }
}
```

### 2.4 Cache Warming Strategy

On each scraping run completion, a `warm-cache` job is enqueued that pre-populates:
- Top 50 most-searched queries
- Top 20 most-viewed job listings
- All location filter options

This ensures cache hit rates remain high on fresh deployments.

---

## 3. BullMQ Queue Topology

### 3.1 Queue Definitions

```typescript
// packages/queue/queues.ts

export const Queues = {
  SCRAPE:       'scrape',        // Scraping jobs (platform + search params)
  VALIDATE:     'validate',      // URL validation jobs
  AI_PARSE:     'ai-parse',      // AI job description parsing
  AI_RESUME:    'ai-resume',     // AI resume parsing
  AI_MATCH:     'ai-match',      // Resume–job match scoring
  AI_COVER:     'ai-cover',      // Cover letter generation
  AI_ATS:       'ai-ats',        // ATS scoring
  AUTO_APPLY:   'auto-apply',    // Auto-apply submissions
  EMAIL:        'email',         // Email delivery
  FRESHNESS:    'freshness',     // Job freshness validation
  WARM_CACHE:   'warm-cache',    // Cache warming
  DEAD_LETTER:  'dead-letter',   // Failed jobs from all queues
} as const;
```

### 3.2 Queue Configuration

| Queue | Concurrency | Rate Limit | Max Retries | Backoff | Priority Lanes |
|---|---|---|---|---|---|
| `scrape` | 5 per worker | 2 req/s per domain | 3 | Exponential 30s | Yes (1=high, 10=low) |
| `validate` | 20 per worker | 10 req/s global | 2 | Fixed 10s | No |
| `ai-parse` | 3 per worker | 5 req/s (Claude limit) | 3 | Exponential 60s | Yes |
| `ai-resume` | 3 per worker | 5 req/s | 3 | Exponential 60s | Yes (user-triggered=high) |
| `ai-match` | 5 per worker | 10 req/s | 2 | Fixed 30s | No |
| `ai-cover` | 2 per worker | 2 req/s | 2 | Exponential 30s | Yes (user-triggered=high) |
| `ai-ats` | 3 per worker | 5 req/s | 2 | Exponential 30s | Yes |
| `auto-apply` | 1 per worker | 1 req/5s | 1 | Fixed 60s | No |
| `email` | 10 per worker | 100 req/s (Resend) | 3 | Exponential 30s | Yes |
| `freshness` | 10 per worker | 5 req/s | 2 | Fixed 30s | No |

### 3.3 Queue Flow Diagram

```
Cron Scheduler
      │
      ├── Every 6h ──► scrape queue (SEEK, Indeed, LinkedIn, Glassdoor)
      ├── Every 6h ──► freshness queue (validate existing jobs)
      └── Every 1h ──► warm-cache queue

scrape queue
      │
      ▼
  [ScrapingWorker]
      │
      ├── extracted URLs ──► validate queue
      └── scrape errors ──► dead-letter queue

validate queue
      │
      ▼
  [ValidationWorker]
      │
      ├── valid new jobs ──► ai-parse queue
      ├── expired jobs   ──► UPDATE jobs SET status='expired'
      └── dead links     ──► INSERT dead_links

ai-parse queue
      │
      ▼
  [AIWorker: JobParserAgent]
      │
      ├── parsed job data ──► INSERT/UPDATE jobs, job_embeddings
      └── parse failures  ──► dead-letter queue + alert

User actions (real-time):
      │
      ├── resume upload ──► ai-resume queue (HIGH priority)
      ├── request ATS   ──► ai-ats queue (HIGH priority)
      ├── generate cover letter ──► ai-cover queue (HIGH priority)
      └── trigger auto-apply   ──► auto-apply queue
```

### 3.4 Dead Letter Queue

All queues forward unrecoverable failures to `dead-letter`. A monitoring process reads this queue and:
1. Logs to `scrape_errors` or `ai_generations` with `status = 'failed'`
2. Fires a Slack alert if failure rate exceeds threshold
3. Allows manual replay via admin dashboard

---

## 4. Database Indexing Strategy

### 4.1 Core Indexes

```sql
-- Job search (most common query)
CREATE INDEX idx_jobs_search
  ON jobs (status, posted_at DESC)
  WHERE status = 'active';

-- Full-text search
CREATE INDEX idx_jobs_fts
  ON jobs USING GIN(
    to_tsvector('english', title || ' ' || COALESCE(description, ''))
  );

-- Location filter
CREATE INDEX idx_jobs_location
  ON jobs (location_state, location_city)
  WHERE status = 'active';

-- Salary filter
CREATE INDEX idx_jobs_salary
  ON jobs (salary_min, salary_max)
  WHERE status = 'active' AND salary_min IS NOT NULL;

-- Platform filter
CREATE INDEX idx_jobs_platform
  ON jobs (source_platform, posted_at DESC)
  WHERE status = 'active';

-- Freshness check (worker query)
CREATE INDEX idx_jobs_freshness
  ON jobs (last_validated_at)
  WHERE status = 'active';

-- Deduplication
CREATE UNIQUE INDEX idx_jobs_source
  ON jobs (source_platform, source_id);

CREATE INDEX idx_jobs_fingerprint
  ON jobs (content_fingerprint);

-- pgvector similarity search (HNSW for speed)
CREATE INDEX idx_job_embeddings_hnsw
  ON job_embeddings USING hnsw (embedding vector_cosine_ops)
  WITH (m = 16, ef_construction = 64);

CREATE INDEX idx_resume_embeddings_hnsw
  ON resume_embeddings USING hnsw (embedding vector_cosine_ops)
  WITH (m = 16, ef_construction = 64);

-- User queries
CREATE INDEX idx_applications_user
  ON applications (user_id, created_at DESC);

CREATE INDEX idx_resumes_user
  ON resumes (user_id, created_at DESC);

-- ATS scores (cache lookup)
CREATE UNIQUE INDEX idx_ats_scores_pair
  ON ats_scores (resume_id, job_id);

-- Audit log (time-series queries)
CREATE INDEX idx_audit_logs_time
  ON audit_logs (created_at DESC, user_id);
```

### 4.2 Index Maintenance

- `REINDEX CONCURRENTLY` scheduled monthly (off-peak) for bloated indexes
- `pg_stat_user_indexes` monitored weekly — unused indexes dropped
- `EXPLAIN ANALYZE` run on all new queries in code review

### 4.3 Partitioning Strategy

At 10M+ jobs, partition `jobs` table by range on `created_at`:

```sql
CREATE TABLE jobs (
  ...
) PARTITION BY RANGE (created_at);

CREATE TABLE jobs_2026_q1 PARTITION OF jobs
  FOR VALUES FROM ('2026-01-01') TO ('2026-04-01');

CREATE TABLE jobs_2026_q2 PARTITION OF jobs
  FOR VALUES FROM ('2026-04-01') TO ('2026-07-01');
-- etc.
```

Queries with `WHERE created_at > NOW() - INTERVAL '90 days'` use partition pruning automatically.

---

## 5. CDN Strategy

### 5.1 Asset Delivery

| Asset Type | CDN | Cache Policy |
|---|---|---|
| Static JS/CSS bundles | Vercel Edge Network | Immutable (hash in filename) |
| Next.js Image optimisation | Vercel Image CDN | 1 year (responsive sizes) |
| Resume PDFs (private) | Supabase Storage (signed URLs) | No CDN — auth required |
| Open Graph images | Vercel Edge | 24h |
| Company logos | Supabase Storage + CDN | 7 days |
| API responses (public jobs) | Vercel Edge Cache | 60s (stale-while-revalidate) |

### 5.2 Edge Caching for Job Pages

Public job listing pages (`/jobs/[jobId]`) are statically rendered via Next.js `generateStaticParams` for the top 10,000 most-viewed jobs, served from Vercel's edge network globally. Less-popular jobs use ISR (Incremental Static Regeneration) with a 60-second revalidation period.

```typescript
// app/jobs/[jobId]/page.tsx
export const revalidate = 60; // ISR: regenerate after 60s

export async function generateStaticParams() {
  // Pre-generate top 10K jobs at build time
  const topJobs = await getTopViewedJobs(10000);
  return topJobs.map(j => ({ jobId: j.id }));
}
```

---

## 6. Rate Limiting Approach

### 6.1 Rate Limiting Layers

```
Internet
   │
   ▼
Vercel Edge (WAF + DDoS protection)
   │
   ▼
Next.js Middleware (Redis-backed rate limiting per IP/user)
   │
   ▼
API Route handlers (per-endpoint limits)
   │
   ▼
BullMQ (per-domain scraping limits, per-user AI limits)
   │
   ▼
External APIs (respect provider rate limits)
```

### 6.2 Per-Endpoint Limits

| Endpoint | Anonymous | Free User | Pro User | Enterprise |
|---|---|---|---|---|
| `GET /api/jobs/search` | 30/min | 60/min | 300/min | Unlimited |
| `POST /api/resume` | — | 5/day | 20/day | Unlimited |
| `POST /api/ats/score` | — | 5/day | Unlimited | Unlimited |
| `POST /api/cover-letter` | — | 3/day | 20/day | Unlimited |
| `POST /api/auto-apply` | — | 5/day | 50/day | Unlimited |
| `GET /api/jobs/[id]` | 100/min | 200/min | 500/min | Unlimited |

### 6.3 Redis Rate Limit Implementation

Using `@upstash/ratelimit` with sliding window algorithm:

```typescript
import { Ratelimit } from '@upstash/ratelimit';
import { Redis } from '@upstash/redis';

const ratelimit = new Ratelimit({
  redis: Redis.fromEnv(),
  limiter: Ratelimit.slidingWindow(60, '1 m'),
  analytics: true,
  prefix: 'jobpulse:rl',
});

// In Next.js middleware
const { success, limit, remaining, reset } = await ratelimit.limit(identifier);
if (!success) {
  return new Response('Too Many Requests', {
    status: 429,
    headers: {
      'X-RateLimit-Limit': limit.toString(),
      'X-RateLimit-Remaining': remaining.toString(),
      'X-RateLimit-Reset': reset.toString(),
      'Retry-After': Math.ceil((reset - Date.now()) / 1000).toString(),
    },
  });
}
```

### 6.4 Scraping Rate Limits

Per-domain request limits enforced in `packages/scraper/rate-limiter.ts`:

| Domain | Max Req/Second | Min Delay Between Requests |
|---|---|---|
| seek.com.au | 0.5 | 2s |
| indeed.com | 0.5 | 2s |
| linkedin.com | 0.2 | 5s |
| glassdoor.com | 0.3 | 3s |

---

## 7. Multi-Tenant Readiness

### 7.1 Tenant Model

JobPulse supports two tenant types:
1. **Candidates** — individual users, isolated by `user_id`
2. **Organisations** — employer accounts, isolated by `org_id`

### 7.2 Data Isolation

All tenant-scoped tables have `user_id` or `org_id` foreign keys. PostgreSQL RLS enforces isolation at the database layer — application code cannot accidentally read another tenant's data.

```sql
-- Every tenant-scoped table has RLS
ALTER TABLE resumes ENABLE ROW LEVEL SECURITY;
ALTER TABLE applications ENABLE ROW LEVEL SECURITY;
ALTER TABLE auto_apply_configs ENABLE ROW LEVEL SECURITY;
ALTER TABLE ats_scores ENABLE ROW LEVEL SECURITY;
-- etc.
```

### 7.3 Organisation Hierarchy

```
Organisation
   ├── Admin (full access)
   ├── Recruiter (can view candidates, manage job posts)
   └── Viewer (read-only analytics)
```

RBAC roles enforced in middleware:
```typescript
type OrgRole = 'admin' | 'recruiter' | 'viewer';

function requireOrgRole(role: OrgRole) {
  return async (req: Request) => {
    const membership = await getOrgMembership(req.userId, req.orgId);
    if (!hasRole(membership.role, role)) throw new ForbiddenError();
  };
}
```

### 7.4 Future: True Multi-Tenant SaaS

For enterprise customers requiring complete data isolation (separate database schemas), the architecture supports schema-per-tenant via Prisma's `--schema` flag. This is a Phase 11+ consideration when enterprise customers require it.

---

## 8. Cost Optimisation

### 8.1 AI API Cost Controls

| Strategy | Implementation | Estimated Saving |
|---|---|---|
| Response caching | Cache AI output by content hash in Redis (7-day TTL) | 40–60% |
| Batch processing | Use Claude's Batch API for non-urgent parsing (50% cheaper) | 50% on batch jobs |
| Model tiering | Use Claude Haiku for simple tasks (keyword extraction), Sonnet for complex (cover letters) | 30–40% |
| Token reduction | Truncate job descriptions to 2000 tokens for parsing (vs 10K+ raw HTML) | 50% on token count |
| Per-user budgets | Daily AI cost cap per user tier; queue paused when exceeded | Prevents runaway costs |

### 8.2 Cost Budget Targets

| Resource | Monthly Budget (1K users) | Monthly Budget (100K users) |
|---|---|---|
| Claude API | $200 | $8,000 |
| OpenAI API | $100 | $3,000 |
| Supabase | $25 (Pro) | $599 (Team) |
| Railway (workers) | $50 | $500 |
| Vercel | $20 | $150 |
| Redis (Upstash) | $10 | $200 |
| BrightData proxies | $100 | $500 |
| **Total** | **~$505** | **~$12,950** |

### 8.3 Infrastructure Cost Monitoring

- Weekly cost report generated by `cost-report.yml` GitHub Action
- Per-resource cost tracked in Datadog
- Alert fires if daily AI API spend exceeds $200
- Unused resources (idle workers at 0 queue depth) auto-scaled to zero outside business hours
