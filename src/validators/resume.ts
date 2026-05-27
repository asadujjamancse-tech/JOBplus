/**
 * Zod validators for resume-related API endpoints.
 *
 * - createResumeSchema     — validates POST /api/resume body
 * - updateResumeSchema     — validates PATCH /api/resume/:id body
 * - analyzeResumeSchema    — validates POST /api/resume/:id/analyze body
 * - coverLetterSchema      — validates POST /api/agents/cover-letter body
 */

import { z } from 'zod';

// ---------------------------------------------------------------------------
// Resume CRUD
// ---------------------------------------------------------------------------

export const createResumeSchema = z.object({
  name: z.string().min(1, 'Resume name is required').max(100, 'Name must be 100 characters or fewer'),
  content: z.string().min(10, 'Resume content must be at least 10 characters'),
  fileType: z.enum(['pdf', 'docx']).optional(),
  isActive: z.boolean().optional().default(false),
});

export const updateResumeSchema = z.object({
  name: z.string().min(1).max(100).optional(),
  content: z.string().min(10).optional(),
  fileType: z.enum(['pdf', 'docx']).optional(),
  isActive: z.boolean().optional(),
}).refine(
  (data) => Object.keys(data).length > 0,
  { error: 'At least one field must be provided for update' },
);

// ---------------------------------------------------------------------------
// ATS Analysis
// ---------------------------------------------------------------------------

export const analyzeResumeSchema = z.object({
  jobId: z.string().cuid('jobId must be a valid CUID'),
});

// ---------------------------------------------------------------------------
// Cover Letter Generation
// ---------------------------------------------------------------------------

export const coverLetterSchema = z.object({
  jobId: z.string().cuid('jobId must be a valid CUID'),
  resumeId: z.string().cuid('resumeId must be a valid CUID'),
  tone: z.enum(['professional', 'friendly', 'confident']).refine(v => v !== undefined, { error: "tone must be 'professional', 'friendly', or 'confident'" }),
});

// ---------------------------------------------------------------------------
// Inferred types
// ---------------------------------------------------------------------------

export type CreateResumeInput = z.infer<typeof createResumeSchema>;
export type UpdateResumeInput = z.infer<typeof updateResumeSchema>;
export type AnalyzeResumeInput = z.infer<typeof analyzeResumeSchema>;
export type CoverLetterInput = z.infer<typeof coverLetterSchema>;
