/**
 * ResumeOptimizationAgent
 *
 * Improves a resume for a specific role by:
 * - Replacing weak verbs with strong action verbs
 * - Adding quantified achievements where context allows
 * - Aligning content relevance to the target job description
 * - Highlighting transferable skills matching the role
 *
 * Input (JSON string):
 *   {
 *     resumeContent: string;    // full text of the resume
 *     jobDescription: string;   // target job description
 *     targetRole: string;       // e.g. "Senior Software Engineer"
 *   }
 *
 * Output (JSON string):
 *   {
 *     improvedContent: string;
 *     changes: Array<{
 *       section: string;
 *       original: string;
 *       improved: string;
 *       reason: string;
 *     }>;
 *     score: { before: number; after: number };
 *   }
 */
import { BaseAgent, AgentRunOptions, AgentRunResult } from './BaseAgent';

export interface ResumeChange {
  section: string;
  original: string;
  improved: string;
  reason: string;
}

export interface ResumeOptimizationResult {
  improvedContent: string;
  changes: ResumeChange[];
  score: {
    before: number;
    after: number;
  };
}

interface ResumeOptimizationInput {
  resumeContent: string;
  jobDescription: string;
  targetRole: string;
}

export class ResumeOptimizationAgent extends BaseAgent {
  readonly agentType = 'RESUME_OPTIMIZER';

  readonly systemPrompt = `You are a world-class resume coach and career strategist specialising in Australian and international job markets.

Your optimisation approach:
1. STRONG ACTION VERBS: Replace passive/weak language (responsible for, helped, assisted, worked on) with strong past-tense action verbs (delivered, architected, spearheaded, engineered, negotiated, reduced, increased).
2. QUANTIFY ACHIEVEMENTS: Add specific metrics where context allows (e.g. "Improved system performance" → "Improved system response time by 40%, serving 50 k daily users"). Use [X%] or [N] placeholders when exact numbers are unavailable.
3. JD ALIGNMENT: Incorporate keywords and phrases from the job description naturally throughout the resume.
4. RELEVANCE: Emphasise content most relevant to the target role; condense or remove irrelevant content.
5. STRUCTURE: Ensure sections are in the optimal order for the role (Professional Summary → Experience → Skills → Education).

RESPONSE FORMAT: Return a single valid JSON object — NO markdown fences, NO text outside the JSON:
{
  "improvedContent": "<full improved resume as plain text>",
  "changes": [
    {
      "section": "<section name e.g. Professional Summary, Experience – Company Name>",
      "original": "<original text that was changed>",
      "improved": "<improved replacement text>",
      "reason": "<concise explanation of why this change improves the resume>"
    }
  ],
  "score": {
    "before": <integer 0-100 — estimated ATS/quality score before optimisation>,
    "after": <integer 0-100 — estimated ATS/quality score after optimisation>
  }
}

Rules:
- Never fabricate job titles, companies, qualifications, dates, or achievements
- Only rewrite using facts explicitly present in the provided resume
- Improved bullets must start with a strong past-tense action verb
- Quantify results only when the original bullet implies a measurable outcome`;

  /**
   * Runs resume optimisation.
   *
   * @param options.input  JSON string with `resumeContent`, `jobDescription`, `targetRole`.
   * @param options.maxTokens  Defaults to 4096 to accommodate full resume rewrites.
   */
  async run(options: AgentRunOptions): Promise<AgentRunResult> {
    const start = Date.now();
    const parsed = this.parseInput(options.input);
    const prompt = this.buildPrompt(parsed);

    const { content, inputTokens, outputTokens } = await this.callClaude(
      prompt,
      undefined,
      options.maxTokens ?? 4096,
    );

    const safeOutput = this.ensureJsonOutput(content);

    return {
      output: safeOutput,
      tokensUsed: inputTokens + outputTokens,
      latencyMs: Date.now() - start,
      model: this.model,
      agentType: this.agentType,
    };
  }

  /**
   * Convenience wrapper that returns a typed result object.
   */
  async optimize(
    resumeContent: string,
    jobDescription: string,
    targetRole: string,
  ): Promise<ResumeOptimizationResult> {
    const result = await this.run({
      userId: 'system',
      input: JSON.stringify({ resumeContent, jobDescription, targetRole }),
    });
    return JSON.parse(result.output) as ResumeOptimizationResult;
  }

  // ---------------------------------------------------------------------------
  // Private helpers
  // ---------------------------------------------------------------------------

  private parseInput(raw: string): ResumeOptimizationInput {
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      throw new Error('ResumeOptimizationAgent: input must be a valid JSON string');
    }

    const obj = parsed as Record<string, unknown>;
    for (const field of ['resumeContent', 'jobDescription', 'targetRole'] as const) {
      if (!obj[field]) {
        throw new Error(`ResumeOptimizationAgent: missing required field "${field}"`);
      }
    }

    return obj as unknown as ResumeOptimizationInput;
  }

  private buildPrompt(input: ResumeOptimizationInput): string {
    return `Optimise the following resume for the target role and job description. Return your analysis as a JSON object.

TARGET ROLE: ${input.targetRole}

=== JOB DESCRIPTION ===
${input.jobDescription}

=== CURRENT RESUME ===
${input.resumeContent}

Instructions:
1. Estimate the current ATS/quality score (before) based on keyword match and content impact.
2. Rewrite the full resume to maximise relevance and ATS match for the target role.
3. Document each significant change: section, original text, improved text, and reason.
4. Estimate the improved score (after).
5. Ensure the improved resume reads naturally and would pass human review.

Return ONLY the JSON object as specified in your system instructions. No additional text.`;
  }

  private ensureJsonOutput(raw: string): string {
    try {
      JSON.parse(raw);
      return raw;
    } catch {
      // try extraction
    }

    const match = raw.match(/\{[\s\S]*\}/);
    if (match) {
      try {
        JSON.parse(match[0]);
        return match[0];
      } catch {
        // fall through
      }
    }

    const fallback: ResumeOptimizationResult = {
      improvedContent: raw,
      changes: [],
      score: { before: 0, after: 0 },
    };
    return JSON.stringify(fallback);
  }
}
