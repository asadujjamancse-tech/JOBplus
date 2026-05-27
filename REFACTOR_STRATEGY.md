# JobPulse – Incremental Build Strategy

**Platform:** JobPulse Enterprise AI Job Platform  
**Document Type:** Phased build roadmap  
**Date:** 2026-05-27  
**Methodology:** Vertical slice delivery — each phase produces working, testable, deployable functionality

---

## Guiding Principles

1. **No phase produces dead code.** Every phase delivers value that persists into production.
2. **Tests accompany every phase.** No untested code is promoted to the next phase.
3. **Real data from phase 1 onward.** No mock or AI-generated job fixtures after the validation pipeline is built.
4. **Each phase has a clear "done" definition.** Work does not move to the next phase until acceptance criteria are met.

---

## Phase Map

```
Phase 0  →  Phase 1  →  Phase 2  →  Phase 3  →  Phase 4
Docs          URL          Stack        DB           AI
              System       Setup        Schema       Agents

Phase 5  →  Phase 6  →  Phase 7  →  Phase 8  →  Phase 9
Scraping      Resume       ATS          Auto         Dashboard
Engine        Intel        Scoring      Apply        UI

Phase 10  →  Phase 11
Clean         DevOps
Architecture
```

---

## Phase 0: Documentation + Architecture

### Description

Establish the full architectural vision, known failure modes, build strategy, security requirements, and scalability plan before a single line of application code is written. This phase is complete when the engineering team can build Phase 1 without design questions.

### Files to Create

```
ARCHITECTURE_AUDIT.md      ← this document set
BUG_REPORT.md
REFACTOR_STRATEGY.md
SCALABILITY_PLAN.md
SECURITY_AUDIT.md
```

### Dependencies

None. This is the starting point.

### Success Criteria

- All five documentation files exist and contain production-quality technical content
- Architecture reviewed and approved by lead engineer
- Risk register populated with mitigations assigned

---

## Phase 1: Real Job Link System

### Description

Build the URL validation pipeline before anything else. This is the foundational layer that ensures every job that enters the database is real, reachable, and structurally valid. Phases 3–5 build on top of this.

### Files to Create

```
packages/scraper/
├── url-validator.ts          # URLValidationService
├── freshness-checker.ts      # JobFreshnessService
├── dead-link-detector.ts     # DeadLinkDetector
├── canonical-urls.ts         # Per-platform canonical search URL builders
└── url-patterns.ts           # Per-platform URL regex schemas

packages/validation/
└── schemas/
    ├── job-url.schema.ts
    └── job-raw.schema.ts

packages/queue/
├── queues.ts                 # BullMQ queue definitions (validation queue only)
└── jobs/
    └── validate-url.job.ts

apps/workers/
└── validation-worker.ts      # Standalone Node.js worker

__tests__/
└── url-validator.test.ts     # Unit + integration tests
```

### Key Implementation Details

**URLValidationService:**
```typescript
export class URLValidationService {
  async validate(url: string): Promise<ValidationResult>;
  async validateBatch(urls: string[]): Promise<ValidationResult[]>;
  isKnownBadPattern(url: string): boolean;
  extractSourceId(url: string, platform: JobPlatform): string | null;
}
```

**Canonical URL builders (examples):**
```typescript
// SEEK — real search endpoint, never constructed job URLs
seekSearchURL({ keywords, location, dateRange }: SEEKSearchParams): string
// => https://www.seek.com.au/jobs?keywords=...&location=...&daterange=7

// Indeed
indeedSearchURL({ query, location, fromAge }: IndeedSearchParams): string
```

**JobFreshnessService:**
- BullMQ repeatable job: every 6 hours
- Checks all jobs where `last_validated_at < NOW() - INTERVAL '24h'`
- Updates `status`, `last_validated_at`, `expired_at`

### Dependencies

- Redis (local Docker)
- Node.js 20+
- TypeScript + ts-node for worker execution

### Success Criteria

- `validateJobURL()` correctly classifies 50 real and 50 fake SEEK URLs
- ValidationWorker processes 1000 URL validations without memory leak
- Dead-link detector correctly identifies 404, DNS failure, and 5xx cases
- All tests pass (`pnpm test packages/scraper`)

---

## Phase 2: Enterprise Tech Stack Setup

### Description

Scaffold the full monorepo, configure all tooling, connect to Supabase, set up CI, and deploy a "hello world" version of each app to their respective hosts. No business logic yet — just infrastructure.

### Files to Create

```
turbo.json
pnpm-workspace.yaml
package.json (root)
.gitignore
.env.example

apps/web/
├── package.json
├── next.config.ts
├── tsconfig.json
├── tailwind.config.ts
└── app/
    ├── layout.tsx
    └── page.tsx           # Placeholder homepage

apps/workers/
├── package.json
├── tsconfig.json
└── index.ts               # Worker process entry point

packages/config/
├── env.ts                 # Typed env validation with Zod
└── constants.ts

packages/db/
├── package.json
└── prisma-client.ts       # Re-export of PrismaClient singleton

docker/
├── docker-compose.yml     # PostgreSQL + Redis for local dev
└── .env.docker

.github/
└── workflows/
    ├── ci.yml             # Lint + typecheck + test on PR
    ├── deploy-web.yml     # Vercel deployment on main merge
    └── deploy-workers.yml # Railway deployment on main merge
```

### Key Configuration Details

**Turborepo pipeline (`turbo.json`):**
```json
{
  "pipeline": {
    "build": { "dependsOn": ["^build"], "outputs": [".next/**", "dist/**"] },
    "test":  { "dependsOn": ["^build"] },
    "lint":  {},
    "typecheck": {}
  }
}
```

**Environment validation (`packages/config/env.ts`):**
```typescript
const envSchema = z.object({
  DATABASE_URL:            z.string().url(),
  DIRECT_URL:              z.string().url(),
  REDIS_URL:               z.string().url(),
  SUPABASE_URL:            z.string().url(),
  SUPABASE_ANON_KEY:       z.string().min(1),
  SUPABASE_SERVICE_KEY:    z.string().min(1),
  ANTHROPIC_API_KEY:       z.string().min(1),
  OPENAI_API_KEY:          z.string().min(1),
  NEXT_PUBLIC_SUPABASE_URL: z.string().url(),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().min(1),
});
```

### Dependencies

- Phase 0 docs finalised
- Supabase project created
- Railway/Vercel accounts configured
- GitHub repository created

### Success Criteria

- `pnpm install` succeeds from repo root
- `pnpm dev` starts Next.js and workers without errors
- `docker-compose up` starts PostgreSQL and Redis
- CI pipeline passes on first PR
- Next.js app deployed to Vercel
- Worker process deployed to Railway (idle, no queues yet)

---

## Phase 3: Database Schema

### Description

Define the full PostgreSQL schema via Prisma. 25+ tables covering jobs, users, resumes, applications, organisations, AI outputs, audit logs, and queue state. Apply RLS policies.

### Files to Create

```
packages/db/
├── schema.prisma          # Full schema definition
├── migrations/
│   └── 0001_initial.sql
└── seed/
    ├── seed.ts            # Seeds with real scraped test data only
    └── test-jobs.json     # 50 real job records from manual scrape

prisma.schema             # Root symlink
```

### Key Tables (25+)

| Table | Purpose |
|---|---|
| `users` | Candidate + employer accounts (Supabase Auth sync) |
| `organisations` | Employer organisations (multi-tenant) |
| `org_members` | User–organisation membership + roles |
| `jobs` | Core job listing records |
| `job_sources` | Scrape metadata per job |
| `job_embeddings` | pgvector embeddings for similarity search |
| `job_duplicates` | Cross-platform duplicate cross-references |
| `dead_links` | URL validation failure log |
| `resumes` | Uploaded resume metadata |
| `resume_parsed` | AI-extracted resume fields |
| `resume_embeddings` | pgvector embeddings for resume matching |
| `job_matches` | Pre-computed candidate–job match scores |
| `ats_scores` | ATS scoring results per resume+job pair |
| `cover_letters` | AI-generated cover letters |
| `applications` | Job application records |
| `application_events` | Application status history |
| `auto_apply_configs` | Candidate auto-apply preferences |
| `auto_apply_runs` | Auto-apply execution log |
| `ai_generations` | Log of all AI API calls (cost tracking) |
| `scrape_runs` | Scraping session records |
| `scrape_errors` | Per-URL scrape failures |
| `rate_limit_counters` | Per-user rate limit state (Redis-backed, mirrored) |
| `notifications` | In-app notifications |
| `email_events` | Email delivery log |
| `audit_logs` | Security audit trail |
| `feature_flags` | Per-org/user feature toggles |

### RLS Policies (examples)

```sql
-- Users can only see their own resumes
CREATE POLICY "resume_owner_only"
ON resumes FOR ALL
USING (user_id = auth.uid());

-- Job listings are publicly readable
CREATE POLICY "jobs_public_read"
ON jobs FOR SELECT
USING (status = 'active');

-- Org members can see their org's data
CREATE POLICY "org_member_access"
ON organisations FOR SELECT
USING (id IN (
  SELECT org_id FROM org_members WHERE user_id = auth.uid()
));
```

### Dependencies

- Phase 2 (Supabase connected, Prisma configured)
- pgvector extension enabled on Supabase project

### Success Criteria

- `prisma migrate deploy` applies cleanly to a fresh database
- All 25+ tables exist with correct column types, indexes, and constraints
- RLS policies enforced: test confirms cross-user data isolation
- Seed script populates 50 real job records, 5 test users, 2 test organisations
- `prisma validate` passes with zero warnings

---

## Phase 4: AI Agent System

### Description

Build the 10 AI agents that power the platform's intelligence layer. Each agent is an isolated module with a defined input schema, prompt template, output schema, and error handling.

### Files to Create

```
packages/ai/
├── claude-client.ts
├── openai-client.ts
├── agents/
│   ├── job-parser.agent.ts          # Agent 1: Parse raw job HTML → structured data
│   ├── resume-parser.agent.ts       # Agent 2: Parse resume text → structured fields
│   ├── match-scorer.agent.ts        # Agent 3: Score resume–job fit (0–100)
│   ├── ats-scorer.agent.ts          # Agent 4: ATS keyword scoring
│   ├── cover-letter.agent.ts        # Agent 5: Generate personalised cover letter
│   ├── interview-prep.agent.ts      # Agent 6: Generate interview questions
│   ├── salary-analyser.agent.ts     # Agent 7: Salary benchmarking from data
│   ├── job-recommender.agent.ts     # Agent 8: Personalised job recommendations
│   ├── skill-gap.agent.ts           # Agent 9: Identify missing skills
│   └── application-writer.agent.ts # Agent 10: Auto-apply form field completion
├── prompts/
│   └── [agent-name].prompt.ts       # Prompt templates per agent
└── schemas/
    └── [agent-name].schema.ts       # Zod input/output schemas per agent
```

### Agent Design Pattern

Every agent follows this interface:
```typescript
interface Agent<TInput, TOutput> {
  name: string;
  model: 'claude-3-5-sonnet' | 'gpt-4o';
  execute(input: TInput): Promise<AgentResult<TOutput>>;
  validate(output: unknown): TOutput;  // Zod parsing
}
```

Agents log every API call to `ai_generations` table (model, tokens_in, tokens_out, cost_usd, latency_ms).

### Dependencies

- Phase 3 (database for logging)
- Phase 1 (URL validation — job-parser receives only validated job pages)
- Claude and OpenAI API keys in environment

### Success Criteria

- Each agent has unit tests with mocked API responses
- Each agent has integration tests against real APIs (rate-limited, tagged `slow`)
- Zero agents produce output that fails their own Zod output schema
- Cover letter agent tested with 10 resume + job pairs; output reviewed by human

---

## Phase 5: Job Scraping Engine

### Description

Build the Playwright-based scraping engine with browser pool management, per-site scrapers, proxy rotation, and rate limiting. Connect to ValidationWorker from Phase 1.

### Files to Create

```
packages/scraper/
├── browser-pool.ts              # Playwright browser instance pool
├── page-navigator.ts            # Common navigation helpers (cookie consent, etc.)
├── rate-limiter.ts              # Per-domain request rate limiting
├── proxy-manager.ts             # BrightData proxy rotation
├── sites/
│   ├── seek.scraper.ts
│   ├── indeed.scraper.ts
│   ├── linkedin.scraper.ts
│   └── glassdoor.scraper.ts
├── extractors/
│   ├── job-list.extractor.ts    # Extract job cards from search results
│   └── job-detail.extractor.ts  # Extract full job description from detail page
└── robots-checker.ts            # Respect robots.txt

apps/workers/
└── scraping-worker.ts

packages/queue/
└── jobs/
    └── scrape-platform.job.ts
```

### Scraping Safety Rules

1. Always check `robots.txt` before scraping a new domain
2. Minimum 2-second delay between requests per domain (configurable)
3. User-agent rotation from realistic browser user-agent pool
4. Proxy rotation on 429 or bot-detection responses
5. Maximum 3 retries per URL before logging to `scrape_errors`
6. Scraping sessions logged to `scrape_runs` with start time, end time, jobs found, errors

### Dependencies

- Phase 1 (URLValidationService — all extracted URLs run through it)
- Phase 3 (database tables: `jobs`, `job_sources`, `scrape_runs`, `scrape_errors`)
- Phase 2 (BullMQ queue infrastructure)
- BrightData/Oxylabs proxy credentials

### Success Criteria

- SEEK scraper extracts 100+ real jobs from a single search run
- All extracted URLs pass URLValidationService with > 95% success rate
- No duplicate jobs created from two consecutive runs of the same search
- Worker survives 4-hour continuous scraping run without memory leak or crash
- `scrape_runs` table shows accurate job counts and error rates

---

## Phase 6: Resume Intelligence

### Description

Build the full resume upload, parsing, embedding, and storage pipeline.

### Files to Create

```
apps/web/app/(dashboard)/resume/
├── page.tsx                    # Resume management page
├── upload/
│   └── page.tsx
└── [resumeId]/
    └── page.tsx                # Resume detail + parsed fields review

apps/web/components/resume/
├── ResumeUpload.tsx
├── ResumePreview.tsx
├── ParsedFieldsReview.tsx      # Candidate can correct AI-parsed fields
└── SkillsEditor.tsx

apps/web/app/api/resume/
├── route.ts                    # Upload endpoint
└── [resumeId]/
    └── route.ts

packages/queue/jobs/
└── parse-resume.job.ts

apps/workers/
└── resume-worker.ts
```

### Resume Pipeline

```
PDF upload → Supabase Storage → parse-resume queue
  → pdf-parse (text extraction with structure)
  → ResumeParserAgent (Claude)
  → Zod validation
  → resume_parsed table
  → embedding generation (OpenAI text-embedding-3-large)
  → resume_embeddings table (pgvector)
  → trigger job matching update
```

### Dependencies

- Phase 3 (`resumes`, `resume_parsed`, `resume_embeddings` tables)
- Phase 4 (ResumeParserAgent)
- Supabase Storage configured

### Success Criteria

- PDF and DOCX uploads succeed and produce parsed records
- Candidate can review and correct AI-parsed fields
- Failed parses flagged for retry, not silently dropped
- Resume embeddings stored and queryable via pgvector

---

## Phase 7: ATS Scoring

### Description

Build the ATS (Applicant Tracking System) scoring engine that compares a candidate's resume against a specific job description and produces a keyword match score, section-by-section analysis, and improvement recommendations.

### Files to Create

```
packages/ai/agents/ats-scorer.agent.ts   # (Phase 4 skeleton → full implementation)

apps/web/app/(dashboard)/ats/
├── page.tsx                              # ATS score dashboard
└── [jobId]/
    └── page.tsx                          # Score for specific job

apps/web/components/ats/
├── ATSScoreCard.tsx                      # Overall score + breakdown
├── KeywordMatcher.tsx                    # Found/missing keywords
└── ImprovementSuggestions.tsx

apps/web/app/api/ats/
└── score/
    └── route.ts

packages/queue/jobs/
└── generate-ats-score.job.ts
```

### ATS Score Output Schema

```typescript
const ATSScoreSchema = z.object({
  overall_score: z.number().min(0).max(100),
  keyword_score: z.number().min(0).max(100),
  experience_score: z.number().min(0).max(100),
  skills_score: z.number().min(0).max(100),
  education_score: z.number().min(0).max(100),
  matched_keywords: z.array(z.string()),
  missing_keywords: z.array(z.string()),
  improvements: z.array(z.object({
    section: z.string(),
    suggestion: z.string(),
    priority: z.enum(['high', 'medium', 'low']),
  })),
});
```

### Dependencies

- Phase 4 (ATSScorerAgent)
- Phase 6 (resume_parsed records)
- Phase 3 (`ats_scores` table)

### Success Criteria

- ATS score generated for a resume + job pair in < 5 seconds
- Scores are deterministic for the same input (cached by content hash)
- UI renders score breakdown with actionable improvement items
- Rate limiting enforced (see BUG-009)

---

## Phase 8: Auto-Apply Workflow

### Description

Build the auto-apply engine that can submit job applications on behalf of candidates using Playwright to fill in application forms, with full audit logging and candidate confirmation steps.

### Files to Create

```
packages/scraper/sites/apply/
├── seek-apply.ts              # SEEK application form automation
├── indeed-apply.ts            # Indeed Easy Apply automation
└── apply-base.ts              # Shared form-filling utilities

packages/ai/agents/
└── application-writer.agent.ts  # (Phase 4 skeleton → full implementation)

apps/web/app/(dashboard)/auto-apply/
├── page.tsx                      # Auto-apply configuration
└── runs/
    └── page.tsx                  # Application history

apps/web/components/auto-apply/
├── AutoApplyConfig.tsx
├── ApplicationHistory.tsx
└── ApplicationReview.tsx         # Candidate review before submission

packages/queue/jobs/
└── auto-apply.job.ts

apps/workers/
└── apply-worker.ts              # Dedicated worker (separate from scraping)
```

### Safety Controls

- **Candidate confirmation required** before any application is submitted (unless explicitly enabled in config)
- **Daily application limit** enforced per candidate (configurable, default 10/day)
- **No application submitted without a valid, active job URL** (re-validated at apply time)
- Full application content saved to `applications` table before submission
- Screenshot captured of submitted application for audit

### Dependencies

- Phase 5 (Playwright browser pool)
- Phase 6 (resume data for form filling)
- Phase 7 (ATS score — only auto-apply if score > threshold)
- Phase 3 (`applications`, `auto_apply_configs`, `auto_apply_runs` tables)

### Success Criteria

- SEEK Easy Apply form completed and submitted in test environment
- Application record created before submission (not after — handles partial failures)
- Candidate confirmation flow tested end-to-end
- Daily limit enforced; 11th application blocked with clear UI message

---

## Phase 9: Dashboard UI Redesign

### Description

Redesign and polish the full candidate and employer dashboard UI. All data is now real (from Phases 1–8). Focus on information architecture, performance, and UX clarity.

### Files to Create / Refactor

```
apps/web/app/(dashboard)/
├── page.tsx                     # Main dashboard — job matches, activity feed
├── jobs/
│   ├── page.tsx                 # Job search + filter
│   └── [jobId]/
│       └── page.tsx             # Job detail + ATS score + apply CTA
├── applications/
│   └── page.tsx                 # Application tracker (Kanban)
├── insights/
│   └── page.tsx                 # Job market insights, skill gap analysis
└── settings/
    └── page.tsx

apps/web/components/
├── ui/                          # Full Shadcn/ui component set
├── jobs/
│   ├── JobCard.tsx              # Responsive job card with ATS indicator
│   ├── JobFilter.tsx            # Advanced filter sidebar
│   └── JobSearch.tsx            # Real-time search with debounce
├── dashboard/
│   ├── ActivityFeed.tsx
│   ├── MatchScoreWidget.tsx
│   └── ApplicationKanban.tsx
└── layout/
    ├── Sidebar.tsx
    └── TopNav.tsx
```

### Performance Requirements

- Job listing page: First Contentful Paint < 1.2s on 3G
- Search results: < 150ms response (Redis-cached hot queries)
- Dashboard load: Streaming via Next.js 15 `loading.tsx` — skeleton shown within 100ms

### Dependencies

- All previous phases (UI renders real data)

### Success Criteria

- Lighthouse score > 90 on Performance, Accessibility, Best Practices
- Mobile-responsive at 375px, 768px, 1280px breakpoints
- All interactive elements accessible (keyboard navigable, ARIA labels)
- Real user testing: 5 candidates complete application flow without assistance

---

## Phase 10: Clean Architecture Refactor

### Description

After all features are built and working, apply clean architecture patterns: extract domain logic from framework code, enforce dependency direction, eliminate circular imports, and reduce coupling between packages.

### Refactoring Targets

```
packages/
├── domain/                        # Pure domain logic (no framework deps)
│   ├── job/
│   │   ├── job.entity.ts
│   │   ├── job.repository.interface.ts
│   │   └── job.service.ts
│   ├── resume/
│   └── application/
├── infrastructure/                # Framework-specific implementations
│   ├── prisma/
│   │   ├── job.repository.ts
│   │   └── resume.repository.ts
│   └── redis/
│       └── cache.service.ts
└── application/                   # Use cases / orchestration
    ├── job-match.usecase.ts
    ├── auto-apply.usecase.ts
    └── generate-cover-letter.usecase.ts
```

### Dependency Rule

```
Domain ← Application ← Infrastructure
Domain ← Application ← UI (Next.js routes)
```

Domain layer has zero framework dependencies. Infrastructure implements domain interfaces.

### Dependencies

- All previous phases complete and tested

### Success Criteria

- No circular dependency warnings in TypeScript
- Domain layer has zero imports from `@prisma/client`, `next/*`, or `bullmq`
- All existing tests pass after refactor
- Bundle size unchanged or reduced

---

## Phase 11: DevOps

### Description

Production-grade DevOps: observability, alerting, deployment automation, database backup, security scanning, and cost monitoring.

### Files to Create

```
.github/workflows/
├── security-scan.yml            # Trivy + npm audit on every PR
├── e2e-tests.yml                # Playwright E2E on staging before deploy
└── cost-report.yml              # Weekly AI API cost report

docker/
├── Dockerfile.workers
└── docker-compose.prod.yml

monitoring/
├── sentry.config.ts
├── datadog.config.ts
└── alerts/
    ├── scraping-failure.alert.json
    ├── ai-api-error-rate.alert.json
    └── queue-depth.alert.json

scripts/
├── db-backup.sh                 # Automated PostgreSQL backup to S3
├── rotate-secrets.sh            # Secret rotation runbook
└── load-test.sh                 # k6 load test script
```

### Observability Stack

| Tool | Purpose |
|---|---|
| Sentry | Error tracking (frontend + workers) |
| Datadog | Infrastructure metrics, APM |
| Vercel Analytics | Web vitals, real user monitoring |
| PgHero | PostgreSQL query performance |
| BullMQ Dashboard | Queue depth, job failure rates |

### Key Alerts

| Alert | Threshold | Channel |
|---|---|---|
| Scraping failure rate | > 10% in 1h | PagerDuty |
| AI API error rate | > 5% in 15m | Slack + PagerDuty |
| Queue depth (any) | > 10,000 jobs | Slack |
| Dead link rate | > 20% in 24h | Slack |
| Database CPU | > 80% sustained 5m | PagerDuty |

### Dependencies

- All previous phases deployed to staging

### Success Criteria

- Zero-downtime deployments verified (rolling deploy on Railway)
- Sentry capturing errors from all three surfaces (web, workers, AI)
- Automated database backup running daily, restore tested
- Security scan (`npm audit --audit-level=high`) returns zero high/critical issues
- Load test: 500 concurrent users, < 500ms p95 response on job search
