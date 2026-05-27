/**
 * ResumeService
 *
 * Handles all resume operations: storage, versioning, analysis.
 * Coordinates between the database (Prisma), AI agents, and file storage.
 *
 * All methods throw typed errors from @/lib/errors so API route handlers
 * can map them to the correct HTTP status codes.
 */

import { Resume } from '@prisma/client';

import { prisma } from '@/infrastructure/database/prisma';
import { createLogger } from '@/infrastructure/logger/logger';
import { NotFoundError, DatabaseError } from '@/lib/errors';
import { ATSOptimizationAgent, ATSAnalysisResult } from '@/services/ai/agents/ATSOptimizationAgent';
import { ResumeOptimizationAgent, ResumeOptimizationResult } from '@/services/ai/agents/ResumeOptimizationAgent';
import type { CreateResumeInput, UpdateResumeInput } from '@/validators/resume';

const log = createLogger('ResumeService');

// ---------------------------------------------------------------------------
// Public types
// ---------------------------------------------------------------------------

export type { Resume };

export interface OptimizedResumeResult extends ResumeOptimizationResult {
  resumeId: string;
}

// ---------------------------------------------------------------------------
// Service
// ---------------------------------------------------------------------------

export class ResumeService {
  private atsAgent: ATSOptimizationAgent;
  private optimizationAgent: ResumeOptimizationAgent;

  constructor() {
    this.atsAgent = new ATSOptimizationAgent();
    this.optimizationAgent = new ResumeOptimizationAgent();
  }

  /**
   * Returns all resumes for a user, ordered by most recently updated.
   */
  async getUserResumes(userId: string): Promise<Resume[]> {
    try {
      return await prisma.resume.findMany({
        where: { userId },
        orderBy: { updatedAt: 'desc' },
      });
    } catch (err) {
      log.error('getUserResumes failed', { userId, err });
      throw new DatabaseError('Failed to fetch resumes');
    }
  }

  /**
   * Returns a single resume by ID, or null if not found.
   */
  async getResumeById(id: string): Promise<Resume | null> {
    try {
      return await prisma.resume.findUnique({ where: { id } });
    } catch (err) {
      log.error('getResumeById failed', { id, err });
      throw new DatabaseError('Failed to fetch resume');
    }
  }

  /**
   * Creates a new resume for the given user.
   * If `isActive` is true, deactivates all other resumes for that user first.
   */
  async createResume(userId: string, data: CreateResumeInput): Promise<Resume> {
    try {
      return await prisma.$transaction(async (tx) => {
        if (data.isActive) {
          await tx.resume.updateMany({
            where: { userId },
            data: { isActive: false },
          });
        }

        const existing = await tx.resume.findMany({
          where: { userId },
          select: { version: true },
          orderBy: { version: 'desc' },
          take: 1,
        });

        const nextVersion = existing.length > 0 ? existing[0].version + 1 : 1;

        return tx.resume.create({
          data: {
            userId,
            name: data.name,
            content: data.content,
            fileType: data.fileType,
            version: nextVersion,
            isActive: data.isActive ?? false,
          },
        });
      });
    } catch (err) {
      log.error('createResume failed', { userId, err });
      throw new DatabaseError('Failed to create resume');
    }
  }

  /**
   * Updates an existing resume. Saves a version snapshot before updating.
   */
  async updateResume(id: string, data: UpdateResumeInput): Promise<Resume> {
    const existing = await this.getResumeById(id);
    if (!existing) throw new NotFoundError(`Resume ${id} not found`);

    try {
      return await prisma.$transaction(async (tx) => {
        // Snapshot current version before overwrite
        if (data.content) {
          await tx.resumeVersion.create({
            data: {
              resumeId: id,
              version: existing.version,
              content: existing.content,
            },
          });
        }

        return tx.resume.update({
          where: { id },
          data: {
            ...(data.name !== undefined && { name: data.name }),
            ...(data.content !== undefined && {
              content: data.content,
              version: { increment: 1 },
            }),
            ...(data.fileType !== undefined && { fileType: data.fileType }),
            ...(data.isActive !== undefined && { isActive: data.isActive }),
          },
        });
      });
    } catch (err) {
      log.error('updateResume failed', { id, err });
      throw new DatabaseError('Failed to update resume');
    }
  }

  /**
   * Deletes a resume and all associated records (cascade via Prisma schema).
   */
  async deleteResume(id: string): Promise<void> {
    const existing = await this.getResumeById(id);
    if (!existing) throw new NotFoundError(`Resume ${id} not found`);

    try {
      await prisma.resume.delete({ where: { id } });
    } catch (err) {
      log.error('deleteResume failed', { id, err });
      throw new DatabaseError('Failed to delete resume');
    }
  }

  /**
   * Sets the active resume for a user, deactivating all others.
   */
  async setActiveResume(userId: string, resumeId: string): Promise<void> {
    const resume = await this.getResumeById(resumeId);
    if (!resume) throw new NotFoundError(`Resume ${resumeId} not found`);
    if (resume.userId !== userId) throw new NotFoundError(`Resume ${resumeId} not found`);

    try {
      await prisma.$transaction([
        prisma.resume.updateMany({
          where: { userId },
          data: { isActive: false },
        }),
        prisma.resume.update({
          where: { id: resumeId },
          data: { isActive: true },
        }),
      ]);
    } catch (err) {
      log.error('setActiveResume failed', { userId, resumeId, err });
      throw new DatabaseError('Failed to update active resume');
    }
  }

  /**
   * Runs ATS analysis for a resume against a specific job posting.
   * Saves results to the ATSScore table and updates `resume.atsScore`.
   */
  async analyzeResumeWithATS(resumeId: string, jobId: string): Promise<ATSAnalysisResult> {
    const [resume, job] = await Promise.all([
      this.getResumeById(resumeId),
      prisma.job.findUnique({ where: { id: jobId } }).catch(() => null),
    ]);

    if (!resume) throw new NotFoundError(`Resume ${resumeId} not found`);
    if (!job) throw new NotFoundError(`Job ${jobId} not found`);

    log.info('Running ATS analysis', { resumeId, jobId });

    const result = await this.atsAgent.analyze(resume.content, job.description);

    try {
      await prisma.$transaction([
        prisma.aTSScore.create({
          data: {
            resumeId,
            jobId,
            score: result.score,
            missingKeywords: result.missingKeywords,
            matchedKeywords: result.matchedKeywords,
            suggestions: result.suggestions,
          },
        }),
        prisma.resume.update({
          where: { id: resumeId },
          data: { atsScore: result.score },
        }),
      ]);
    } catch (err) {
      // Non-fatal: log but return the result anyway
      log.warn('Failed to persist ATS score', { resumeId, jobId, err });
    }

    return result;
  }

  /**
   * Optimises a resume for a specific job posting.
   * Returns the improved content and a change log.
   */
  async optimizeResume(resumeId: string, jobId: string): Promise<OptimizedResumeResult> {
    const [resume, job] = await Promise.all([
      this.getResumeById(resumeId),
      prisma.job.findUnique({ where: { id: jobId } }).catch(() => null),
    ]);

    if (!resume) throw new NotFoundError(`Resume ${resumeId} not found`);
    if (!job) throw new NotFoundError(`Job ${jobId} not found`);

    log.info('Running resume optimisation', { resumeId, jobId });

    const result = await this.optimizationAgent.optimize(
      resume.content,
      job.description,
      job.title,
    );

    return { ...result, resumeId };
  }
}

// Singleton export for use in route handlers
export const resumeService = new ResumeService();
