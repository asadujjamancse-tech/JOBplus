/**
 * POST /api/resume/[id]/analyze
 *
 * Runs ATS analysis for a resume against a job description.
 * Results are cached in the ATSScore table (24-hour TTL).
 *
 * Body:   { jobId: string }
 * Returns: ATSAnalysisResult with score, keywords, and suggestions.
 *
 * Auth: userId is read from the x-user-id request header.
 * TODO: Replace with real session auth.
 */

import { NextRequest, NextResponse } from 'next/server';
import { ZodError } from 'zod';

import { prisma } from '@/infrastructure/database/prisma';
import { createLogger } from '@/infrastructure/logger/logger';
import { resumeService } from '@/modules/resume/service';
import { analyzeResumeSchema } from '@/validators/resume';
import { NotFoundError, DatabaseError } from '@/lib/errors';
import type { ATSAnalysisResult } from '@/services/ai/agents/ATSOptimizationAgent';
import type { ApiResponse } from '@/types';

const log = createLogger('POST /api/resume/[id]/analyze');

const CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

// ---------------------------------------------------------------------------
// Route handler
// ---------------------------------------------------------------------------

export async function POST(
  req: NextRequest,
  { params }: { params: { id: string } },
): Promise<NextResponse> {
  const requestId = crypto.randomUUID();
  const resumeId = params.id;
  const reqLog = log.child({ requestId, resumeId });

  // Auth
  const userId = req.headers.get('x-user-id');
  if (!userId) {
    return NextResponse.json<ApiResponse<null>>(
      { success: false, data: null, error: 'Unauthorized: x-user-id header is required' },
      { status: 401 },
    );
  }

  // Parse body
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json<ApiResponse<null>>(
      { success: false, data: null, error: 'Request body must be valid JSON' },
      { status: 400 },
    );
  }

  // Validate
  let jobId: string;
  try {
    ({ jobId } = analyzeResumeSchema.parse(body));
  } catch (err) {
    if (err instanceof ZodError) {
      return NextResponse.json<ApiResponse<null>>(
        {
          success: false,
          data: null,
          error: 'Validation failed',
          message: err.issues.map((e: import("zod").ZodIssue) => `${e.path.join('.')}: ${e.message}`).join('; '),
        },
        { status: 400 },
      );
    }
    throw err;
  }

  try {
    // Verify resume belongs to this user
    const resume = await resumeService.getResumeById(resumeId);
    if (!resume) {
      return NextResponse.json<ApiResponse<null>>(
        { success: false, data: null, error: 'Resume not found' },
        { status: 404 },
      );
    }
    if (resume.userId !== userId) {
      return NextResponse.json<ApiResponse<null>>(
        { success: false, data: null, error: 'Resume not found' },
        { status: 404 },
      );
    }

    // Check cache: ATSScore within 24 hours
    const since = new Date(Date.now() - CACHE_TTL_MS);
    const cached = await prisma.aTSScore.findFirst({
      where: {
        resumeId,
        jobId,
        analyzedAt: { gte: since },
      },
      orderBy: { analyzedAt: 'desc' },
    });

    if (cached) {
      reqLog.debug('Returning cached ATS score', { scoreId: cached.id });

      const result: ATSAnalysisResult = {
        score: cached.score,
        missingKeywords: cached.missingKeywords,
        matchedKeywords: cached.matchedKeywords,
        suggestions: cached.suggestions,
        optimizedSections: {},
        keywordDensity: 0,
        readabilityScore: 0,
      };

      return NextResponse.json<ApiResponse<ATSAnalysisResult & { cached: boolean }>>(
        {
          success: true,
          data: { ...result, cached: true },
          message: 'ATS analysis retrieved from cache',
        },
        { status: 200 },
      );
    }

    // Run fresh analysis
    reqLog.info('Running fresh ATS analysis', { resumeId, jobId });
    const result = await resumeService.analyzeResumeWithATS(resumeId, jobId);

    return NextResponse.json<ApiResponse<ATSAnalysisResult & { cached: boolean }>>(
      {
        success: true,
        data: { ...result, cached: false },
        message: 'ATS analysis completed',
      },
      { status: 200 },
    );
  } catch (err) {
    if (err instanceof NotFoundError) {
      return NextResponse.json<ApiResponse<null>>(
        { success: false, data: null, error: err.message },
        { status: 404 },
      );
    }

    if (err instanceof DatabaseError) {
      return NextResponse.json<ApiResponse<null>>(
        { success: false, data: null, error: err.message },
        { status: 503 },
      );
    }

    reqLog.error('ATS analysis failed', { resumeId, jobId, err });
    return NextResponse.json<ApiResponse<null>>(
      { success: false, data: null, error: 'Internal server error' },
      { status: 500 },
    );
  }
}
