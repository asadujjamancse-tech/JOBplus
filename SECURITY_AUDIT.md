# JobPulse – Security Audit

**Platform:** JobPulse Enterprise AI Job Platform  
**Document Type:** Pre-build Security Requirements  
**Date:** 2026-05-27  
**Standard:** OWASP Top 10 (2021), GDPR-adjacent data privacy

---

## 1. Authentication

### 1.1 Supabase Auth Configuration

Supabase Auth is the primary authentication provider. Required configuration:

| Setting | Value | Rationale |
|---|---|---|
| JWT expiry | 3600s (1h) | Short-lived tokens limit exposure window |
| Refresh token rotation | Enabled | Prevents refresh token reuse attacks |
| PKCE flow | Required for all OAuth | Prevents authorization code interception |
| Email confirmation | Required | Prevents account creation with fake emails |
| Password minimum length | 12 characters | NIST SP 800-63B compliant |
| Password complexity | Lower + upper + digit or symbol | Reduces brute-force success |
| Rate limit on auth endpoints | 5 attempts / 15 min per IP | Prevents credential stuffing |
| MFA (TOTP) | Optional for candidates, required for org admins | Protects employer data |

### 1.2 JWT Handling

```typescript
// NEVER store JWT in localStorage — use httpOnly cookies
// packages/auth/session.ts

export function setSession(response: NextResponse, session: Session) {
  response.cookies.set('sb-access-token', session.access_token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge: 3600,
    path: '/',
  });
  response.cookies.set('sb-refresh-token', session.refresh_token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge: 7 * 24 * 3600,  // 7 days
    path: '/',
  });
}
```

Tokens stored in `httpOnly` cookies are inaccessible to JavaScript — mitigates XSS token theft.

### 1.3 Role-Based Access Control (RBAC)

```typescript
type GlobalRole   = 'candidate' | 'org_admin' | 'platform_admin';
type OrgRole      = 'admin' | 'recruiter' | 'viewer';

// Every protected API route enforces role check
// apps/web/lib/auth/require-role.ts
export async function requireRole(
  req: Request,
  requiredRole: GlobalRole
): Promise<AuthenticatedUser> {
  const user = await getAuthenticatedUser(req);
  if (!user) throw new UnauthorizedError('Not authenticated');
  if (!hasGlobalRole(user, requiredRole)) throw new ForbiddenError('Insufficient permissions');
  return user;
}
```

### 1.4 Session Security Checklist

- [ ] `httpOnly` cookies for all auth tokens
- [ ] `Secure` flag on all cookies in production
- [ ] `SameSite=Lax` on all cookies
- [ ] JWT signature verified on every API request (Supabase middleware)
- [ ] Refresh token rotation enabled
- [ ] Session invalidated on password change
- [ ] Session invalidated on explicit logout (revoke refresh token via Supabase API)

---

## 2. Input Validation

### 2.1 Zod as the Universal Validation Layer

All inputs — from HTTP request bodies, query parameters, URL params, form data, file uploads, and AI outputs — are validated with Zod before processing.

**Rule: No raw user data reaches the database, AI, or business logic layer without Zod validation.**

```typescript
// packages/validation/schemas/job-search.schema.ts
export const JobSearchSchema = z.object({
  query:     z.string().min(1).max(500).trim(),
  location:  z.string().max(200).trim().optional(),
  salaryMin: z.number().min(0).max(10_000_000).optional(),
  salaryMax: z.number().min(0).max(10_000_000).optional(),
  page:      z.number().int().min(1).max(1000).default(1),
  limit:     z.number().int().min(1).max(50).default(20),
  platforms: z.array(z.enum(['seek', 'indeed', 'linkedin', 'glassdoor'])).optional(),
}).refine(
  data => !data.salaryMin || !data.salaryMax || data.salaryMin <= data.salaryMax,
  { message: 'salaryMin must be <= salaryMax', path: ['salaryMin'] }
);

// API route handler
export async function GET(req: Request) {
  const params = JobSearchSchema.safeParse(
    Object.fromEntries(new URL(req.url).searchParams)
  );
  if (!params.success) {
    return Response.json({ error: params.error.flatten() }, { status: 400 });
  }
  // params.data is now type-safe
}
```

### 2.2 File Upload Validation

```typescript
export const ResumeUploadSchema = z.object({
  file: z.instanceof(File)
    .refine(f => f.size <= 10 * 1024 * 1024, 'File must be under 10MB')
    .refine(
      f => ['application/pdf', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'].includes(f.type),
      'Only PDF and DOCX files are accepted'
    ),
});
```

File type is validated by MIME type AND by reading the file magic bytes (first 4 bytes), not just the `Content-Type` header.

### 2.3 API Input Size Limits

All Next.js API routes enforce request body size limits:
```typescript
// next.config.ts
module.exports = {
  experimental: {
    serverActions: {
      bodySizeLimit: '10mb',  // Only resume upload routes need this; default is 1mb
    },
  },
};
```

---

## 3. SQL Injection Prevention

### 3.1 Prisma Parameterised Queries

Prisma's query builder automatically parameterises all values. Raw SQL is never constructed with string interpolation.

**Allowed:**
```typescript
// Safe — Prisma parameterises automatically
const jobs = await prisma.job.findMany({
  where: { title: { contains: searchQuery } },
});
```

**Prohibited:**
```typescript
// NEVER do this
const jobs = await prisma.$queryRawUnsafe(
  `SELECT * FROM jobs WHERE title LIKE '%${searchQuery}%'`
);
```

The only permitted use of `$queryRaw` is with tagged template literals (which are parameterised):
```typescript
// Safe — tagged template literal
const results = await prisma.$queryRaw`
  SELECT * FROM jobs WHERE title ILIKE ${`%${searchQuery}%`}
`;
```

### 3.2 Full-Text Search (Safe Pattern)

```typescript
// Using PostgreSQL full-text search safely via Prisma raw
const jobs = await prisma.$queryRaw<Job[]>`
  SELECT * FROM jobs
  WHERE to_tsvector('english', title || ' ' || description)
    @@ plainto_tsquery('english', ${userQuery})
  AND status = 'active'
  ORDER BY ts_rank(
    to_tsvector('english', title || ' ' || description),
    plainto_tsquery('english', ${userQuery})
  ) DESC
  LIMIT ${limit} OFFSET ${offset}
`;
```

`plainto_tsquery` sanitises user input — special PostgreSQL FTS characters are treated as literal text.

### 3.3 Code Review Rule

ESLint rule `no-sql-injection` (custom rule) flags any string interpolation adjacent to database query calls. All `$queryRaw` usage requires a comment explaining why it is safe and why the Prisma query builder could not be used.

---

## 4. XSS Prevention

### 4.1 React's Default Escaping

React escapes all values rendered in JSX by default. Explicit use of `dangerouslySetInnerHTML` is prohibited except for the following approved use cases with mandatory sanitisation:

| Approved Use | Sanitisation |
|---|---|
| AI-generated cover letter preview | `DOMPurify.sanitize()` with strict allowlist |
| Job description HTML (from scraper) | `DOMPurify.sanitize()` with `ALLOWED_TAGS` limited to `['p','br','ul','ol','li','strong','em']` |

```typescript
import DOMPurify from 'isomorphic-dompurify';

const ALLOWED_TAGS = ['p', 'br', 'ul', 'ol', 'li', 'strong', 'em', 'h3', 'h4'];
const ALLOWED_ATTR: string[] = [];  // No attributes allowed (no href, onclick, etc.)

export function SafeHTML({ html }: { html: string }) {
  const clean = DOMPurify.sanitize(html, { ALLOWED_TAGS, ALLOWED_ATTR });
  return <div dangerouslySetInnerHTML={{ __html: clean }} />;
}
```

### 4.2 Content Security Policy (CSP)

```typescript
// next.config.ts — Security headers
const securityHeaders = [
  {
    key: 'Content-Security-Policy',
    value: [
      "default-src 'self'",
      "script-src 'self' 'nonce-{nonce}'",      // Nonce-based inline scripts
      "style-src 'self' 'unsafe-inline'",        // Tailwind requires inline styles
      "img-src 'self' data: https://supabase.co https://lh3.googleusercontent.com",
      "connect-src 'self' https://*.supabase.co wss://*.supabase.co",
      "font-src 'self'",
      "frame-src 'none'",
      "object-src 'none'",
      "base-uri 'self'",
    ].join('; '),
  },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'X-XSS-Protection', value: '1; mode=block' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
  {
    key: 'Strict-Transport-Security',
    value: 'max-age=63072000; includeSubDomains; preload',
  },
];
```

### 4.3 Output Encoding Rules

- User-supplied content displayed in job descriptions, cover letters, or profile pages always passes through `SafeHTML` or is rendered as plain text.
- Email templates use a dedicated library (React Email) with no raw HTML interpolation.
- API responses with job descriptions are HTML-encoded at the database layer and decoded only at render time.

---

## 5. CSRF Protection

### 5.1 SameSite Cookie Policy

`SameSite=Lax` on all session cookies prevents CSRF in the vast majority of cases — cross-origin POST requests do not include Lax cookies.

### 5.2 Double Submit Cookie Pattern (for API routes)

For state-mutating API routes called from client-side JavaScript:

```typescript
// CSRF token validation middleware
export function withCSRFProtection(handler: NextApiHandler): NextApiHandler {
  return async (req, res) => {
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method ?? '')) {
      const cookieToken = req.cookies['csrf-token'];
      const headerToken = req.headers['x-csrf-token'];
      if (!cookieToken || cookieToken !== headerToken) {
        return res.status(403).json({ error: 'CSRF validation failed' });
      }
    }
    return handler(req, res);
  };
}
```

Next.js App Router Server Actions include built-in CSRF protection via the origin check. Explicitly validated for custom API routes.

---

## 6. Rate Limiting

See SCALABILITY_PLAN.md Section 6 for full rate limiting implementation details.

### Security-Specific Rate Limiting

| Target | Limit | Action on Exceed |
|---|---|---|
| Login attempts per IP | 5 / 15 min | Block IP for 15 min, alert on 20+/hour |
| Login attempts per account | 10 / 1 hour | Lock account, send email alert |
| Password reset requests | 3 / hour per email | Silently ignore excess (prevent user enumeration) |
| Account registration | 10 / hour per IP | Block IP |
| Resume upload | 20 / day per user | 429 with message |
| API key generation | 5 / day per user | 429 |

All rate limit events are logged to `audit_logs` table for security review.

---

## 7. Secret Management

### 7.1 Secret Categories

| Secret | Storage | Access |
|---|---|---|
| Database connection strings | Vercel env (encrypted) / Railway env | Server-side only |
| Supabase service key | Vercel env / Railway env | Server-side only |
| Supabase anon key | Vercel env (`NEXT_PUBLIC_`) | Client-safe (restricted by RLS) |
| Claude API key | Vercel env / Railway env | Server-side only |
| OpenAI API key | Vercel env / Railway env | Server-side only |
| JWT secret | Supabase managed | Never exposed |
| Resend API key | Vercel env / Railway env | Server-side only |
| BrightData credentials | Railway env | Worker only |
| Redis URLs | Vercel env / Railway env | Server-side only |

### 7.2 Rules

1. **No secrets in code.** All secrets are environment variables. Enforced by `trufflehog` pre-commit hook and `gitleaks` in CI.
2. **No `NEXT_PUBLIC_` prefix on sensitive keys.** Only Supabase anon key (which is safe by design due to RLS) uses a public prefix.
3. **No secrets in logs.** `packages/logger/logger.ts` scrubs known secret patterns from log output.
4. **Secret rotation runbook** documented in `scripts/rotate-secrets.sh`.
5. **`.env.local` is gitignored.** `.env.example` contains only placeholder values.
6. **Audit on every dependency update** — `pnpm audit --audit-level=high` run in CI. Any high/critical vulnerability blocks merge.

### 7.3 Pre-Commit Hooks (Husky)

```json
// .husky/pre-commit
#!/bin/sh
npx trufflehog filesystem --only-verified .
```

This scan runs before every commit and rejects commits containing API keys, passwords, or connection strings.

---

## 8. Scraping Legal Compliance

### 8.1 robots.txt Compliance

`packages/scraper/robots-checker.ts` fetches and parses `robots.txt` before the first scrape of any domain. Disallowed paths are respected.

```typescript
export class RobotsChecker {
  private cache: Map<string, RobotsParser> = new Map();

  async canFetch(url: string, userAgent: string): Promise<boolean> {
    const { origin } = new URL(url);
    if (!this.cache.has(origin)) {
      const robotsText = await fetch(`${origin}/robots.txt`).then(r => r.text());
      this.cache.set(origin, new RobotsParser(origin, robotsText));
    }
    return this.cache.get(origin)!.isAllowed(url, userAgent);
  }
}
```

If `robots.txt` disallows a path, the scraper skips it and logs the decision. The robots.txt cache is refreshed every 24 hours.

### 8.2 Terms of Service Review

Before adding any new job board to the scraper, a ToS review is required:

| Platform | ToS Scraping Clause | Our Approach |
|---|---|---|
| SEEK | Restricted but public listings acceptable for non-commercial indexing | Use official Job Ad Search API where available; limit scrape frequency |
| Indeed | Restricted; official API preferred | Use Indeed Publisher API; scraping as fallback for data the API doesn't provide |
| LinkedIn | Strictly prohibited | Use LinkedIn Jobs API (OAuth); do not scrape linkedin.com |
| Glassdoor | Restricted | Use Glassdoor API; limited scraping for supplemental data |

**LinkedIn policy:** The platform does NOT scrape linkedin.com job pages due to strict ToS and active legal enforcement (hiQ v. LinkedIn). LinkedIn Jobs API is used exclusively.

### 8.3 Scraping Behaviour Policies

- User-agent strings identify the scraper: `JobPulse-Crawler/1.0 (+https://jobpulse.app/crawler)`
- Contact email in user-agent for abuse reports
- Rate limits (see SCALABILITY_PLAN.md) respected strictly
- No bypassing of login walls or paywalls
- No scraping of authenticated/private job listings

---

## 9. Data Privacy (PII Handling)

### 9.1 PII Inventory

| Data | Classification | Storage | Retention |
|---|---|---|---|
| Email address | PII | Supabase Auth (encrypted) | Until account deletion |
| Full name | PII | `users` table | Until account deletion |
| Resume content | Sensitive PII | Supabase Storage (AES-256) | Until deleted by user |
| Parsed resume fields (skills, education, experience) | Sensitive PII | PostgreSQL (encrypted column) | Until resume deleted |
| Application history | PII | PostgreSQL | 2 years post-application |
| Cover letters | PII | PostgreSQL | Until deleted by user |
| IP addresses (rate limiting) | PII | Redis (TTL 24h) | Auto-deleted after TTL |
| Audit logs | Metadata | PostgreSQL | 1 year |
| AI generation logs | Metadata (PII-scrubbed) | PostgreSQL | 90 days |

### 9.2 Data Access Principles

- **Minimum necessary access** — API routes fetch only the columns required for the operation, never `SELECT *` on user-related tables.
- **No PII in logs** — log sanitiser strips email addresses, names, and resume content from all log messages.
- **No PII in error messages** — error messages returned to clients contain error codes, not PII.
- **No PII sent to AI providers in prompts unless necessary** — resume content sent to Claude is stripped of contact information (name, email, phone, address) before analysis. Only skills and experience are required for matching.

```typescript
// packages/ai/pii-scrubber.ts
export function scrubPIIFromResume(resumeText: string): string {
  return resumeText
    .replace(/\b[A-Z][a-z]+ [A-Z][a-z]+\b/g, '[NAME]')           // Names
    .replace(/\b[\w.]+@[\w.]+\.\w{2,}\b/g, '[EMAIL]')              // Emails
    .replace(/\b(\+61|0)[0-9 ]{8,12}\b/g, '[PHONE]')               // AU phone numbers
    .replace(/\b\d+\s+\w+\s+(St|Rd|Ave|Dr|Ln|Blvd)\b/gi, '[ADDRESS]'); // Addresses
}
```

### 9.3 Data Subject Rights (GDPR-Adjacent)

Even without operating in the EU, implementing GDPR-adjacent rights protects users and reduces future compliance debt:

| Right | Implementation |
|---|---|
| Right to access | `GET /api/user/data-export` — returns all user data as JSON |
| Right to deletion | `DELETE /api/user/account` — cascades to all user data, removes from Supabase Auth, deletes storage files |
| Right to rectification | Profile settings allow editing all stored personal data |
| Right to portability | Data export in JSON and CSV format |
| Data breach notification | Documented runbook: notify affected users within 72 hours |

### 9.4 Data Retention Policy

```typescript
// Scheduled job: runs daily
// apps/workers/retention-worker.ts
async function enforceRetention() {
  // Delete IP-based rate limit data (Redis TTL handles this automatically)

  // Archive completed applications older than 2 years
  await prisma.application.updateMany({
    where: { created_at: { lt: twoYearsAgo }, status: { in: ['rejected', 'withdrawn'] } },
    data: { archived: true },
  });

  // Delete AI generation logs older than 90 days (keep aggregate stats)
  await prisma.aiGeneration.deleteMany({
    where: { created_at: { lt: ninetyDaysAgo } },
  });

  // Alert if any table has unexpected PII growth
}
```

---

## 10. Dependency Audit Strategy

### 10.1 Automated Dependency Scanning

| Tool | Trigger | Blocking |
|---|---|---|
| `pnpm audit --audit-level=high` | Every PR, every push to main | Yes — high/critical |
| Dependabot | Weekly PRs for security updates | No — requires human review |
| `trivy` (container scan) | On Docker image build | Yes — high/critical |
| `socket.dev` | On dependency install | Yes — malicious packages |
| Snyk | Weekly full report | No — informational |

### 10.2 Dependency Addition Policy

Before adding any new npm package:
1. Check `socket.dev` score (must be > 70)
2. Verify last publish date (no unmaintained packages)
3. Check weekly download count (popular packages have more scrutiny)
4. Review package for suspicious install scripts (`postinstall`, `preinstall`)
5. Prefer packages with TypeScript types included (reduces attack surface of `@types/*`)

### 10.3 Lock File Policy

- `pnpm-lock.yaml` is committed and never manually edited
- Lock file updates are reviewed in PR diffs
- `pnpm install --frozen-lockfile` used in CI (fails if lock file is inconsistent)

### 10.4 Security Response SLA

| Severity | Response Time | Action |
|---|---|---|
| Critical (CVSS 9+) | 24 hours | Immediate patch + deploy |
| High (CVSS 7–9) | 72 hours | Patch in next release |
| Medium (CVSS 4–7) | 2 weeks | Scheduled update |
| Low (CVSS < 4) | Next monthly update | Batch with other updates |

---

## 11. Security Checklist (Pre-Launch)

### Authentication & Session
- [ ] `httpOnly` + `Secure` + `SameSite=Lax` on all session cookies
- [ ] JWT expiry set to 1 hour
- [ ] Refresh token rotation enabled
- [ ] MFA enforced for org admin accounts
- [ ] Account lockout after 10 failed logins

### Input & Output
- [ ] Zod validation on every API route (request body, query params, path params)
- [ ] File upload type validation by magic bytes
- [ ] `DOMPurify` on all HTML rendered with `dangerouslySetInnerHTML`
- [ ] Content Security Policy headers in `next.config.ts`
- [ ] No `eval()` usage anywhere in codebase

### Database
- [ ] RLS enabled on all tenant-scoped tables
- [ ] No raw SQL string interpolation (ESLint rule enforced)
- [ ] All `prisma.$queryRaw` usage reviewed and approved
- [ ] Database connection via SSL enforced (`sslmode=require`)

### Secrets
- [ ] `trufflehog` pre-commit hook active
- [ ] `gitleaks` in CI pipeline
- [ ] `.env.local` in `.gitignore`
- [ ] No `NEXT_PUBLIC_` prefix on sensitive keys

### Infrastructure
- [ ] HTTPS enforced (Vercel enforces by default)
- [ ] HSTS header set (`max-age=63072000; includeSubDomains; preload`)
- [ ] All external API calls over HTTPS
- [ ] Dependency audit passing (`pnpm audit --audit-level=high`)

### Privacy
- [ ] PII scrubber applied before AI prompts
- [ ] Data export endpoint functional
- [ ] Account deletion cascade tested
- [ ] No PII in application logs (log sanitiser active)

### Scraping
- [ ] `robots.txt` checker active before every new domain
- [ ] LinkedIn scraping blocked in code (policy enforcement)
- [ ] Scraper user-agent identifies as JobPulse crawler
- [ ] Rate limits enforced per domain
