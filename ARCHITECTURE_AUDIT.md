# JobPulse – Architecture Audit

**Platform:** JobPulse Enterprise AI Job Platform  
**Build Type:** Greenfield  
**Date:** 2026-05-27  
**Status:** Pre-development / Planning

---

## 1. Executive Summary

JobPulse is a greenfield enterprise AI job platform. There is no legacy codebase to migrate; every architectural decision is made from first principles. This document captures the planned architecture, the rationale behind each technology choice, data flows, known risks, and the scalability roadmap.

The platform's core value proposition is delivering **verified, real-time job listings** with AI-powered resume matching, ATS scoring, and auto-apply automation — without the hallucinated job URLs and stale data that plague AI-generated job platforms.

---

## 2. Planned Tech Stack

### 2.1 Stack Overview

| Layer | Technology | Version |
|---|---|---|
| Frontend | Next.js | 15 (App Router) |
| Language | TypeScript | 5.x strict |
| Database | PostgreSQL via Supabase | 15+ |
| ORM | Prisma | 5.x |
| Cache / Queue | Redis + BullMQ | Redis 7, BullMQ 5 |
| Auth | Supabase Auth | latest |
| AI | Anthropic Claude API + OpenAI API | Claude 3.5 Sonnet, GPT-4o |
| Scraping | Playwright | 1.44+ |
| Proxy Rotation | BrightData / Oxylabs | — |
| Email | Resend | — |
| File Storage | Supabase Storage (S3-compatible) | — |
| Deployment | Vercel (frontend) + Railway/Fly.io (workers) | — |
| CI/CD | GitHub Actions | — |
| Monitoring | Sentry + Datadog | — |

### 2.2 Rationale

**Next.js 15 (App Router)**  
Server Components eliminate client-side data-fetching waterfalls for job listing pages. Streaming allows progressive rendering of AI-generated content. The App Router's nested layouts map cleanly onto the dashboard/employer/candidate sections. Next.js 15 includes the Turbopack bundler for sub-second hot reload in development.

**TypeScript (strict mode)**  
End-to-end type safety across API routes, Prisma models, Zod schemas, and React components. Strict mode catches null-related bugs at compile time — essential when handling nullable fields from job scraping.

**PostgreSQL + Prisma**  
PostgreSQL's full-text search (`tsvector`/`tsquery`) and JSONB columns are native fits for job search and semi-structured job data. Prisma provides a type-safe query layer, migration history, and relation management. Supabase hosts PostgreSQL with row-level security (RLS) enforced at the database layer.

**Redis + BullMQ**  
BullMQ's job queue abstracts scraping, AI generation, email delivery, and URL validation into isolated worker processes. Redis provides sub-millisecond caching for hot job listings, search results, and session data. BullMQ supports retries, backoff, rate-limiting per queue, and priority lanes.

**Supabase Auth**  
Supabase Auth provides JWT-based sessions, OAuth (Google, LinkedIn), magic link, and PKCE flow — without building auth from scratch. Row-Level Security policies enforce tenant isolation directly in the database.

**Claude API + OpenAI API**  
Claude 3.5 Sonnet is used for long-context resume analysis, cover letter generation, and job description parsing (up to 200K context). OpenAI GPT-4o handles structured output generation (JSON mode) for ATS scoring rubrics and job data normalization. Dual-provider design avoids vendor lock-in and enables fallback.

**Playwright**  
Playwright supports Chromium, Firefox, and WebKit with a single API. It handles JavaScript-rendered pages (React SPA job boards), cookie consent banners, and anti-bot detection avoidance via stealth plugins. Critical for scraping SEEK, Indeed, LinkedIn Jobs, and Glassdoor.

---

## 3. Folder / Module Structure

```
jobpulse/
├── apps/
│   ├── web/                          # Next.js 15 App Router frontend
│   │   ├── app/
│   │   │   ├── (auth)/               # Login, register, onboarding
│   │   │   ├── (dashboard)/          # Candidate dashboard
│   │   │   ├── (employer)/           # Employer portal
│   │   │   ├── api/                  # Next.js API routes (thin controllers)
│   │   │   └── layout.tsx
│   │   ├── components/
│   │   │   ├── ui/                   # Shadcn/ui primitives
│   │   │   ├── jobs/                 # JobCard, JobList, JobFilter
│   │   │   ├── resume/               # ResumeUpload, ResumePreview
│   │   │   └── dashboard/            # Analytics widgets
│   │   └── lib/
│   │       ├── api-client.ts         # Typed fetch wrapper
│   │       └── auth.ts               # Supabase client-side auth
│   └── workers/                      # BullMQ worker processes (Node.js)
│       ├── scraping-worker.ts
│       ├── validation-worker.ts
│       ├── ai-worker.ts
│       └── email-worker.ts
├── packages/
│   ├── db/                           # Prisma schema + migrations + seed
│   │   ├── schema.prisma
│   │   ├── migrations/
│   │   └── seed.ts
│   ├── queue/                        # BullMQ queue definitions + job types
│   │   ├── queues.ts
│   │   └── jobs/
│   ├── ai/                           # Claude + OpenAI wrappers
│   │   ├── claude-client.ts
│   │   ├── openai-client.ts
│   │   └── prompts/
│   ├── scraper/                      # Playwright scraping engine
│   │   ├── browser-pool.ts
│   │   ├── sites/                    # Per-site scrapers (SEEK, Indeed, etc.)
│   │   └── url-validator.ts
│   ├── validation/                   # Zod schemas (shared)
│   │   └── schemas/
│   └── config/                       # Shared env + constants
│       └── env.ts
├── prisma/                           # Root Prisma config (symlink to packages/db)
├── docker/                           # Docker Compose for local dev
│   ├── docker-compose.yml
│   └── postgres/
├── .github/
│   └── workflows/
│       ├── ci.yml
│       ├── deploy-web.yml
│       └── deploy-workers.yml
└── turbo.json                        # Turborepo build orchestration
```

---

## 4. Data Flow Diagrams

### 4.1 Job Ingestion Pipeline

```
┌─────────────────────────────────────────────────────────────────┐
│                      Job Ingestion Pipeline                     │
└─────────────────────────────────────────────────────────────────┘

  Scheduler (cron)
       │
       ▼
  ScrapeQueue ──► ScrapingWorker
  (BullMQ)              │
                        │  1. Launch Playwright browser
                        │  2. Navigate to canonical search URL
                        │  3. Extract job listings (title, company, location, URL)
                        │  4. Push raw job data to ValidationQueue
                        ▼
                  ValidationQueue ──► ValidationWorker
                  (BullMQ)                   │
                                             │  1. Validate URL format
                                             │  2. HTTP HEAD request (check 200/301)
                                             │  3. Check URL against known-bad pattern DB
                                             │  4. Deduplicate against existing records
                                             │  5. If valid → push to AIParseQueue
                                             │  6. If invalid → log to dead_links table
                                             ▼
                                       AIParseQueue ──► AIWorker (Claude)
                                       (BullMQ)              │
                                                             │  1. Parse full job description
                                                             │  2. Extract: skills, salary,
                                                             │     seniority, remote policy
                                                             │  3. Generate embedding vector
                                                             │  4. Write to PostgreSQL
                                                             ▼
                                                       PostgreSQL
                                                       (jobs table)
                                                             │
                                                             ▼
                                                       Redis cache
                                                       (invalidate
                                                        hot keys)
```

### 4.2 Resume Match Flow

```
  Candidate uploads resume (PDF/DOCX)
           │
           ▼
  Supabase Storage (raw file)
           │
           ▼
  ResumeParseQueue ──► AIWorker (Claude 200K context)
                               │
                               │  Extract: skills, experience,
                               │  education, keywords
                               ▼
                         resume_parsed table
                               │
                               ▼
                    MatchingEngine (pgvector cosine similarity)
                               │
                               ▼
                    Ranked job list → API → Dashboard UI
```

### 4.3 Authentication Flow

```
  Browser ──► Supabase Auth (PKCE / OAuth)
                     │
                     ▼
              JWT (access + refresh)
                     │
                     ▼
  Next.js API route  ──► Prisma query with RLS user context
                     │
                     ▼
              Response to client
```

---

## 5. Key Architectural Decisions

### 5.1 Monorepo (Turborepo)

**Decision:** All apps and packages live in a single Turborepo monorepo.  
**Rationale:** Shared TypeScript types between frontend, workers, and packages prevent drift. Turborepo's task graph caches build outputs — CI times stay fast even as the codebase grows. Single `pnpm install` for all dependencies.

### 5.2 Workers as Separate Processes (not serverless functions)

**Decision:** BullMQ workers run as long-lived Node.js processes on Railway/Fly.io, not as serverless functions.  
**Rationale:** Playwright requires a persistent browser context. Scraping sessions can exceed 30 seconds — well beyond Vercel's function timeout. Workers need control over memory (browser pools) and concurrency (rate limiting per domain).

### 5.3 Canonical Search URLs (not AI-generated job URLs)

**Decision:** The system never generates job URLs via AI. All URLs come from real scraping of canonical search endpoints.  
**Rationale:** This is the #1 source of hallucinated/broken links in AI job platforms (see BUG_REPORT.md). SEEK's job IDs are 8-digit integers that must be scraped, not guessed.

### 5.4 Dual AI Provider (Claude + OpenAI)

**Decision:** Claude handles long-context tasks; OpenAI handles structured output tasks.  
**Rationale:** Claude's 200K context window handles full resume + job description in a single prompt. OpenAI's JSON mode produces reliable structured output for scoring rubrics. If one provider is degraded, the other serves as fallback.

### 5.5 Row-Level Security at Database Layer

**Decision:** PostgreSQL RLS policies enforce tenant isolation, not just application code.  
**Rationale:** Defense in depth. If a bug bypasses application-level auth checks, the database layer still rejects unauthorized row access. Supabase makes RLS policy management straightforward.

### 5.6 pgvector for Embeddings

**Decision:** Store job and resume embeddings in PostgreSQL using the `pgvector` extension.  
**Rationale:** Avoids a separate vector database (Pinecone, Weaviate). For the initial scale (millions of jobs), pgvector with HNSW indexes provides sub-100ms similarity search. Migrating to a dedicated vector store is a later-phase option if needed.

---

## 6. Risk Register

| ID | Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|---|
| R-01 | SEEK/Indeed block Playwright scraper | High | High | Proxy rotation (BrightData), user-agent randomization, human-like delays, respect robots.txt |
| R-02 | Claude API rate limits under load | Medium | High | BullMQ rate-limited queues, OpenAI fallback, request queuing with backoff |
| R-03 | Job data goes stale (listings expire) | High | Medium | JobFreshnessService re-validates URLs every 24h, marks expired listings |
| R-04 | pgvector performance degrades at scale | Medium | Medium | HNSW index tuning, later migration path to Pinecone documented |
| R-05 | Supabase Auth JWT secret rotation | Low | High | Rotate via Supabase dashboard, invalidate all sessions, documented runbook |
| R-06 | PII data breach (resumes) | Low | Critical | Encrypted at rest (Supabase), RLS, access logs, data retention policy |
| R-07 | Worker process crash loses queued jobs | Medium | Medium | BullMQ persists jobs in Redis, retry on restart, dead-letter queue |
| R-08 | Turborepo cache poisoning in CI | Low | Medium | Cache keys include lockfile hash, isolated runner environments |
| R-09 | Cost overrun from AI API calls | Medium | Medium | Per-user AI budget limits, caching AI responses in Redis, batch processing |
| R-10 | LinkedIn scraping ToS violation | High | High | Use LinkedIn Jobs API where available, restrict LinkedIn scraping scope |

---

## 7. Scalability Approach

### 7.1 Horizontal Scaling

- **Frontend (Vercel):** Auto-scales edge functions globally. No action needed.
- **Workers:** Railway/Fly.io scales worker replicas independently. Scraping workers and AI workers scale on different axes (scraping is I/O-bound; AI is CPU/network-bound).
- **Database:** Supabase Pro provides connection pooling via PgBouncer. Read replicas handle reporting queries.

### 7.2 Caching Strategy

- **Redis L1 cache:** Hot job listings (TTL 5 min), search result pages (TTL 2 min), user session data (TTL 1h).
- **CDN (Vercel Edge Network):** Static assets, Open Graph images, public job listing pages.
- **AI response cache:** Parsed job descriptions cached by content hash — re-parsing identical job text is wasteful.

### 7.3 Queue Topology

See SCALABILITY_PLAN.md for full BullMQ queue topology.

### 7.4 Database Sharding Plan

Initial deployment uses a single Supabase project. At 10M+ jobs, partition the `jobs` table by `created_at` month. At 100M+, evaluate multi-region Supabase + read replicas per region.

### 7.5 Performance Targets

| Metric | Target |
|---|---|
| Job listing page (cached) | < 100ms TTFB |
| Search results (Redis hit) | < 150ms |
| Resume match ranking | < 2s |
| Job scrape cycle (full) | < 4h for 50K jobs |
| AI cover letter generation | < 8s |
