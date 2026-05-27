/**
 * GET /api/health
 *
 * Health check endpoint for Docker, Kubernetes, and uptime monitoring.
 * Checks database and Redis connectivity and reports queue depths.
 *
 * Returns:
 *   200 OK      — all systems healthy
 *   503 Service Unavailable — one or more systems degraded/unreachable
 *
 * Response body:
 * {
 *   status:    'healthy' | 'degraded',
 *   timestamp: string,           // ISO 8601
 *   version:   string,           // package version
 *   uptime:    number,           // process uptime in seconds
 *   checks: {
 *     database: { ok, latencyMs, error? },
 *     redis:    { ok, latencyMs, error? },
 *     queues:   QueueStats | null
 *   }
 * }
 *
 * Used by:
 *   - Docker HEALTHCHECK: wget -qO- http://localhost:3000/api/health
 *   - Vercel / uptime services
 *   - Internal load-balancer probes
 */

import { NextResponse } from 'next/server';

import { prisma } from '@/infrastructure/database/prisma';
import { redis } from '@/infrastructure/redis/redis';
import { createLogger } from '@/infrastructure/logger/logger';

const log = createLogger('GET /api/health');

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface CheckResult {
  ok: boolean;
  latencyMs: number;
  error?: string;
}

interface HealthResponse {
  status: 'healthy' | 'degraded';
  timestamp: string;
  version: string;
  uptime: number;
  checks: {
    database: CheckResult;
    redis: CheckResult;
    queues: Record<string, unknown> | null;
  };
}

// ---------------------------------------------------------------------------
// Individual checks
// ---------------------------------------------------------------------------

async function checkDatabase(): Promise<CheckResult> {
  const start = Date.now();
  try {
    await prisma.$queryRaw`SELECT 1`;
    return { ok: true, latencyMs: Date.now() - start };
  } catch (err) {
    const error = err instanceof Error ? err.message : String(err);
    log.warn('Database health check failed', { error });
    return { ok: false, latencyMs: Date.now() - start, error };
  }
}

async function checkRedis(): Promise<CheckResult> {
  const start = Date.now();
  try {
    const pong = await redis.ping();
    if (pong !== 'PONG') throw new Error(`Unexpected PING response: ${pong}`);
    return { ok: true, latencyMs: Date.now() - start };
  } catch (err) {
    const error = err instanceof Error ? err.message : String(err);
    log.warn('Redis health check failed', { error });
    return { ok: false, latencyMs: Date.now() - start, error };
  }
}

async function checkQueues(): Promise<Record<string, unknown> | null> {
  try {
    // Dynamic import so this route still works in edge/minimal deployments
    // where BullMQ is not bundled.
    const { getQueueStats } = await import('@/infrastructure/queue/bullmq');
    return await getQueueStats() as Record<string, unknown>;
  } catch {
    return null; // Queue stats are informational — don't degrade overall status
  }
}

// ---------------------------------------------------------------------------
// Route handler
// ---------------------------------------------------------------------------

/**
 * GET /api/health
 *
 * Probes database (SELECT 1), Redis (PING), and BullMQ queue depths
 * in parallel and returns aggregate health status.
 *
 * @returns 200 with status "healthy"  if all critical systems are healthy
 * @returns 503 with status "degraded" if database or Redis is unreachable
 */
export async function GET(): Promise<NextResponse<HealthResponse>> {
  const [dbResult, redisResult, queueStats] = await Promise.all([
    checkDatabase(),
    checkRedis(),
    checkQueues(),
  ]);

  const allHealthy = dbResult.ok && redisResult.ok;
  const status: 'healthy' | 'degraded' = allHealthy ? 'healthy' : 'degraded';

  const body: HealthResponse = {
    status,
    timestamp: new Date().toISOString(),
    version: process.env.npm_package_version ?? process.env.APP_VERSION ?? '0.1.0',
    uptime: Math.floor(process.uptime()),
    checks: {
      database: dbResult,
      redis: redisResult,
      queues: queueStats,
    },
  };

  log.info('Health check complete', {
    status,
    dbLatencyMs: dbResult.latencyMs,
    redisLatencyMs: redisResult.latencyMs,
  });

  return NextResponse.json(body, {
    status: allHealthy ? 200 : 503,
    headers: {
      'Cache-Control': 'no-store, no-cache, must-revalidate',
    },
  });
}
