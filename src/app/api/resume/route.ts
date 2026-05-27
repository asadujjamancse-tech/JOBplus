/**
 * GET  /api/resume  — list all resumes for the authenticated user
 * POST /api/resume  — create a new resume (JSON content, no file upload)
 *
 * Auth: userId is read from the x-user-id request header.
 * TODO: Replace header-based auth with a real session (NextAuth / Clerk).
 */

import { NextRequest, NextResponse } from 'next/server';
import { ZodError } from 'zod';

import { createLogger } from '@/infrastructure/logger/logger';
import { resumeService } from '@/modules/resume/service';
import { createResumeSchema } from '@/validators/resume';
import { NotFoundError, DatabaseError } from '@/lib/errors';
import type { ApiResponse } from '@/types';
import type { Resume } from '@prisma/client';

const log = createLogger('GET|POST /api/resume');

// ---------------------------------------------------------------------------
// Helper: extract userId from header
// ---------------------------------------------------------------------------

function getUserId(req: NextRequest): string | null {
  return req.headers.get('x-user-id');
}

// ---------------------------------------------------------------------------
// GET /api/resume
// ---------------------------------------------------------------------------

export async function GET(req: NextRequest): Promise<NextResponse> {
  const requestId = crypto.randomUUID();
  const reqLog = log.child({ requestId, method: 'GET' });

  const userId = getUserId(req);
  if (!userId) {
    return NextResponse.json<ApiResponse<null>>(
      { success: false, data: null, error: 'Unauthorized: x-user-id header is required' },
      { status: 401 },
    );
  }

  try {
    reqLog.debug('Fetching resumes', { userId });
    const resumes = await resumeService.getUserResumes(userId);

    return NextResponse.json<ApiResponse<Resume[]>>(
      { success: true, data: resumes, message: `Found ${resumes.length} resume(s)` },
      { status: 200 },
    );
  } catch (err) {
    reqLog.error('GET /api/resume failed', { userId, err });

    if (err instanceof DatabaseError) {
      return NextResponse.json<ApiResponse<null>>(
        { success: false, data: null, error: err.message },
        { status: 503 },
      );
    }

    return NextResponse.json<ApiResponse<null>>(
      { success: false, data: null, error: 'Internal server error' },
      { status: 500 },
    );
  }
}

// ---------------------------------------------------------------------------
// POST /api/resume
// ---------------------------------------------------------------------------

export async function POST(req: NextRequest): Promise<NextResponse> {
  const requestId = crypto.randomUUID();
  const reqLog = log.child({ requestId, method: 'POST' });

  const userId = getUserId(req);
  if (!userId) {
    return NextResponse.json<ApiResponse<null>>(
      { success: false, data: null, error: 'Unauthorized: x-user-id header is required' },
      { status: 401 },
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json<ApiResponse<null>>(
      { success: false, data: null, error: 'Request body must be valid JSON' },
      { status: 400 },
    );
  }

  try {
    const validated = createResumeSchema.parse(body);
    reqLog.debug('Creating resume', { userId, name: validated.name });

    const resume = await resumeService.createResume(userId, validated);

    return NextResponse.json<ApiResponse<Resume>>(
      { success: true, data: resume, message: 'Resume created successfully' },
      { status: 201 },
    );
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

    reqLog.error('POST /api/resume failed', { userId, err });
    return NextResponse.json<ApiResponse<null>>(
      { success: false, data: null, error: 'Internal server error' },
      { status: 500 },
    );
  }
}
