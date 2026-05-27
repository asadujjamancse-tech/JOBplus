/**
 * POST /api/agents/cover-letter
 *
 * Generates a tailored cover letter using the CoverLetterAgent.
 *
 * Body:    { jobId: string, resumeId: string, tone: 'professional'|'friendly'|'confident' }
 * Returns: { coverLetterId, content, wordCount }
 *
 * Fetches job and resume from the database, runs the AI agent, and persists
 * the generated letter to the cover_letters table.
 *
 * Auth: userId is read from the x-user-id request header.
 * TODO: Replace with real session auth.
 */

import { NextRequest, NextResponse } from 'next/server';
import { ZodError } from 'zod';

import { prisma } from '@/infrastructure/database/prisma';
import { createLogger } from '@/infrastructure/logger/logger';
import { CoverLetterAgent } from '@/services/ai/agents/CoverLetterAgent';
import { coverLetterSchema } from '@/validators/resume';
import { NotFoundError, DatabaseError } from '@/lib/errors';
import type { ApiResponse } from '@/types';

const log = createLogger('POST /api/agents/cover-letter');

// ---------------------------------------------------------------------------
// Response type
// ---------------------------------------------------------------------------

interface CoverLetterResponse {
  coverLetterId: string;
  content: string;
  wordCount: number;
}

// ---------------------------------------------------------------------------
// Route handler
// ---------------------------------------------------------------------------

export async function POST(req: NextRequest): Promise<NextResponse> {
  const requestId = crypto.randomUUID();
  const reqLog = log.child({ requestId });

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
  let resumeId: string;
  let tone: 'professional' | 'friendly' | 'confident';

  try {
    ({ jobId, resumeId, tone } = coverLetterSchema.parse(body));
  } catch (err) {
    if (err instanceof ZodError) {
      return NextResponse.json<ApiResponse<null>>(
        {
          success: false,
          data: null,
          error: 'Validation failed',
          message: err.issues.map(e => `${e.path.join('.')}: ${e.message}`).join('; '),
        },
        { status: 400 },
      );
    }
    throw err;
  }

  try {
    // Fetch job and resume in parallel
    const [job, resume] = await Promise.all([
      prisma.job.findUnique({ where: { id: jobId } }),
      prisma.resume.findUnique({ where: { id: resumeId } }),
    ]);

    if (!job) {
      return NextResponse.json<ApiResponse<null>>(
        { success: false, data: null, error: `Job ${jobId} not found` },
        { status: 404 },
      );
    }

    if (!resume) {
      return NextResponse.json<ApiResponse<null>>(
        { success: false, data: null, error: `Resume ${resumeId} not found` },
        { status: 404 },
      );
    }

    if (resume.userId !== userId) {
      return NextResponse.json<ApiResponse<null>>(
        { success: false, data: null, error: `Resume ${resumeId} not found` },
        { status: 404 },
      );
    }

    reqLog.info('Generating cover letter', { userId, jobId, resumeId, tone });

    // Run AI agent
    const agent = new CoverLetterAgent();
    const agentResult = await agent.run({
      userId,
      input: JSON.stringify({
        jobTitle: job.title,
        company: job.companyName,
        jobDescription: job.description,
        resumeSummary: resume.content,
        tone,
      }),
    });

    const content = agentResult.output;
    const wordCount = content.trim().split(/\s+/).filter(Boolean).length;

    // Persist cover letter
    const coverLetter = await prisma.coverLetter.create({
      data: {
        userId,
        jobId,
        title: `Cover Letter — ${job.title} at ${job.companyName}`,
        content,
        aiGenerated: true,
        tone,
      },
    });

    reqLog.info('Cover letter generated and saved', {
      coverLetterId: coverLetter.id,
      wordCount,
      tokensUsed: agentResult.tokensUsed,
      latencyMs: agentResult.latencyMs,
    });

    return NextResponse.json<ApiResponse<CoverLetterResponse>>(
      {
        success: true,
        data: {
          coverLetterId: coverLetter.id,
          content,
          wordCount,
        },
        message: 'Cover letter generated successfully',
      },
      { status: 201 },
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

    reqLog.error('Cover letter generation failed', { userId, jobId, resumeId, err });
    return NextResponse.json<ApiResponse<null>>(
      { success: false, data: null, error: 'Internal server error' },
      { status: 500 },
    );
  }
}
