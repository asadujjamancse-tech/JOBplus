# JobPulse — AI-Powered Job Search Platform

> Enterprise-grade job automation platform for the Australian market

[![CI](https://github.com/your-org/SmartJOBfinder/actions/workflows/ci.yml/badge.svg)](https://github.com/your-org/SmartJOBfinder/actions/workflows/ci.yml)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.x-blue)](https://www.typescriptlang.org/)
[![Next.js](https://img.shields.io/badge/Next.js-16-black)](https://nextjs.org/)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

---

## Features

- **Real job scraping** — Playwright-powered scrapers extract live listings from Seek (Indeed, Jora, LinkedIn coming soon). No fake or hallucinated URLs ever enter the system.
- **URL integrity monitoring** — Every job URL is validated on ingest and re-checked every 6 hours. Dead links are automatically marked expired.
- **AI-powered cover letters** — Claude-backed cover letter generation personalised to each job description and your resume.
- **ATS scoring** — Instant applicant-tracking-system compatibility scores with keyword gap analysis.
- **Resume optimization** — AI rewrite suggestions tailored to a target role or industry.
- **Application Kanban tracker** — Drag-and-drop board to manage every stage of your pipeline (Applied → Screening → Interview → Offer).
- **Recruiter CRM** — Track contacts, notes, and outreach history per company.
- **Multi-agent AI system** — Orchestrated Claude agents for cover letters, ATS analysis, resume rewrites, and job validation.
- **Background job queues** — BullMQ workers for scraping, URL validation, and AI generation — fully decoupled from the web server.

---

## Tech Stack

| Layer | Technology |
|---|---|
| **Frontend** | Next.js 16 (App Router), React 19, Tailwind CSS 4, Framer Motion |
| **UI Components** | Radix UI primitives, Lucide icons, Recharts |
| **State / Data** | TanStack Query v5, Zustand, React Hook Form + Zod |
| **Backend** | Next.js API Routes (Edge-compatible), BullMQ workers |
| **AI / Agents** | Anthropic Claude (`@anthropic-ai/sdk`), OpenAI SDK |
| **Database** | PostgreSQL 16, Prisma ORM v7 (26-model schema) |
| **Queue / Cache** | Redis 7, BullMQ v5 |
| **Scraping** | Playwright (Chromium), Axios |
| **Logging** | Custom structured JSON logger (zero-dependency) |
| **Infrastructure** | Docker (multi-stage), Docker Compose, GitHub Actions CI/CD |
| **Deployment** | Vercel (app), Docker for workers |

---

## Quick Start

### Prerequisites

- Node.js 20+
- Docker & Docker Compose (for local Postgres + Redis)
- A Anthropic API key ([console.anthropic.com](https://console.anthropic.com))

### 1. Clone and install

```bash
git clone https://github.com/your-org/SmartJOBfinder.git
cd SmartJOBfinder
npm install
```

### 2. Configure environment

```bash
cp .env.example .env.local
```

Edit `.env.local` with your values (see [Environment Variables](#environment-variables) below).

### 3. Start infrastructure (Postgres + Redis)

```bash
docker compose up -d postgres redis
```

### 4. Run database migrations

```bash
npx prisma migrate dev
npx prisma generate
```

### 5. Start the development server

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

### 6. (Optional) Start background workers

In a separate terminal:

```bash
npx tsx src/worker.ts
```

---

## Running the Full Stack with Docker

```bash
# Build and start everything (app + workers + postgres + redis)
docker compose up --build

# Scale workers horizontally
docker compose up --scale worker=3

# Tear down (preserves volumes)
docker compose down

# Tear down and wipe all data
docker compose down -v
```

---

## Architecture

### URL Safety Guarantee

**No AI ever generates a job URL.** Every URL in the system originates from Playwright DOM extraction in `SeekScraper`. URLs are validated on ingest by `URLValidationService` (HTTP + content analysis) and re-validated every 6 hours by the `DeadLinkWorker`. Jobs that fail validation are marked `EXPIRED` or `INVALID` and hidden from users.

### Queue Architecture

```
Web Request ──► ScrapingQueue  ──► ScrapingWorker  ──► Playwright ──► DB
                ValidationQueue ──► ValidationWorker ──► URLValidationService ──► DB
                AIGenerationQueue ──► AIGenerationWorker ──► Claude API ──► DB
                DeadLinkQueue (cron, 6h) ──► DeadLinkWorker ──► URLValidationService ──► DB
```

All queues are backed by Redis via BullMQ. Workers run in a separate Node.js process (`src/worker.ts`) that can be scaled independently of the Next.js web server.

### AI Agent System

The `AgentOrchestrator` manages four specialised Claude agents:

| Agent | Role |
|---|---|
| `CoverLetterAgent` | Generates tailored cover letters from resume + job description |
| `ATSOptimizationAgent` | Scores resume against ATS keywords, returns gap analysis |
| `ResumeOptimizationAgent` | Rewrites resume sections for a target role |
| `JobValidationAgent` | Verifies job legitimacy and extracts structured data |

---

## Scripts

```bash
npm run dev          # Next.js dev server with hot reload
npm run build        # Production Next.js build
npm run start        # Start production server
npm run lint         # ESLint
npx tsc --noEmit     # TypeScript type check
npx prisma studio    # Prisma visual DB browser
npx prisma migrate dev  # Run pending migrations
```

---

## Health Check

```
GET /api/health
```

Returns `200 OK` when database and Redis are reachable, `503 Service Unavailable` when degraded.

```json
{
  "status": "healthy",
  "timestamp": "2025-05-27T10:00:00.000Z",
  "version": "0.1.0",
  "uptime": 3600,
  "checks": {
    "database": { "ok": true, "latencyMs": 3 },
    "redis":    { "ok": true, "latencyMs": 1 },
    "queues": {
      "scraping":     { "waiting": 0, "active": 1, "completed": 42 },
      "validation":   { "waiting": 5, "active": 3, "completed": 210 },
      "aiGeneration": { "waiting": 0, "active": 0, "completed": 87 }
    }
  }
}
```

---

## Environment Variables

| Variable | Required | Description |
|---|---|---|
| `DATABASE_URL` | Yes | PostgreSQL connection string (`postgresql://user:pass@host:5432/db`) |
| `REDIS_URL` | Yes | Redis connection string (`redis://host:6379`) |
| `ANTHROPIC_API_KEY` | Yes | Anthropic Claude API key |
| `OPENAI_API_KEY` | No | OpenAI API key (optional fallback) |
| `NEXTAUTH_SECRET` | Yes (prod) | NextAuth.js secret (min 32 chars) |
| `NEXTAUTH_URL` | Yes (prod) | Canonical app URL (`https://jobpulse.app`) |
| `NODE_ENV` | No | `development` / `production` (default: development) |
| `LOG_LEVEL` | No | `debug` / `info` / `warn` / `error` (default: info in prod) |
| `POSTGRES_USER` | No | Docker Compose DB user (default: `jobpulse`) |
| `POSTGRES_PASSWORD` | No | Docker Compose DB password |
| `POSTGRES_DB` | No | Docker Compose DB name (default: `jobpulse`) |

See `.env.example` for a template with all variables.

---

## Project Structure

```
src/
├── app/                    # Next.js App Router pages + API routes
│   └── api/
│       ├── health/         # GET /api/health
│       └── jobs/           # GET/POST /api/jobs, GET /api/jobs/[id]
├── components/             # React UI components
│   └── jobs/               # JobCard, JobSearchBar, SourceFilter
├── infrastructure/
│   ├── database/           # Prisma client singleton
│   ├── logger/             # Structured JSON logger
│   ├── queue/              # BullMQ queue registry (singleton accessors)
│   └── redis/              # ioredis client singleton
├── services/
│   ├── ai/                 # Claude agents + orchestrator
│   ├── queues/             # Queue definitions (scraping, validation, ai)
│   ├── scraping/           # ScrapingEngine + SeekScraper (Playwright)
│   ├── url-validation/     # URLValidationService + helpers
│   └── workers/            # BullMQ workers (scraping, validation, dead-link)
├── lib/                    # Shared utilities, constants, error types
├── types/                  # TypeScript type definitions
└── utils/                  # Pure utility functions
prisma/
└── schema.prisma           # 26-model PostgreSQL schema
```

---

## Contributing

1. Fork the repository
2. Create a feature branch (`git checkout -b feat/my-feature`)
3. Commit your changes (`git commit -m 'feat: add my feature'`)
4. Push to the branch (`git push origin feat/my-feature`)
5. Open a pull request

Please ensure `npm run lint` and `npx tsc --noEmit` pass before submitting.

---

## License

MIT © 2025 JobPulse
