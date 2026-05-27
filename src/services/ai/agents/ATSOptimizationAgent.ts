/**
 * ATSOptimizationAgent
 *
 * Analyses a resume against a job description and returns:
 * - ATS compatibility score (0–100)
 * - Missing keywords the ATS will scan for
 * - Matched keywords already in the resume
 * - Actionable suggestions to improve the score
 * - Rewritten sections optimised for ATS
 * - Keyword density and readability metrics
 *
 * Uses Claude claude-sonnet-4-6 with structured JSON output.
 * Falls back to regex extraction if JSON parse fails.
 * Retries once on rate limit (429) with exponential back-off.
 */
import { BaseAgent, AgentRunOptions, AgentRunResult } from './BaseAgent';

export interface ATSAnalysisResult {
  score: number;
  missingKeywords: string[];
  matchedKeywords: string[];
  suggestions: string[];
  optimizedSections: Record<string, string>;
  keywordDensity: number;
  readabilityScore: number;
}

interface ATSInput {
  resumeContent: string;
  jobDescription: string;
}

export class ATSOptimizationAgent extends BaseAgent {
  readonly agentType = 'ATS_OPTIMIZER';

  readonly systemPrompt = `You are an expert ATS (Applicant Tracking System) optimisation analyst with deep knowledge of:
- How ATS parsers extract and rank keywords across platforms (Workday, Taleo, Greenhouse, Lever, SEEK Talent Search)
- Industry-standard resume formatting requirements for Australian and international hiring
- Hard skills, soft skills, certification, and tool keyword matching
- Keyword density best practices (1–3 % without stuffing)
- Flesch-Kincaid readability as applied to professional resumes

Your task is to compare a resume against a job description and return a detailed, actionable ATS analysis.

RESPONSE FORMAT: Return a single, valid JSON object — NO markdown fences, NO commentary outside JSON.
{
  "score": <integer 0-100 — overall ATS keyword match percentage>,
  "missingKeywords": [<keywords/phrases from JD absent in resume>],
  "matchedKeywords": [<keywords/phrases present in both documents>],
  "suggestions": [<specific, actionable improvement suggestions — at least 5>],
  "optimizedSections": {
    "<section name>": "<rewritten content incorporating missing keywords naturally>"
  },
  "keywordDensity": <float — estimated keyword density as a percentage, e.g. 2.1>,
  "readabilityScore": <integer 0-100 — estimated readability score for resume>
}

Scoring guidance:
- 80–100: Excellent match, minor tweaks needed
- 60–79: Good match, some important keywords missing
- 40–59: Moderate match, significant gaps present
- 0–39: Poor match, major revision required

Focus on: technical skills, tools, certifications, years of experience, job titles, industry terms, Australian-specific qualifications.`;

  /**
   * Runs ATS analysis.
   *
   * @param options.input  JSON string with `resumeContent` and `jobDescription`.
   */
  async run(options: AgentRunOptions): Promise<AgentRunResult> {
    const start = Date.now();
    const parsed = this.parseInput(options.input);
    const prompt = this.buildPrompt(parsed);

    const { content, inputTokens, outputTokens } = await this.callClaude(
      prompt,
      undefined,
      options.maxTokens ?? 2048,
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
   * Convenience method — wraps `run` and returns a typed result object.
   *
   * @param resumeContent  Full plain-text content of the resume.
   * @param jobDescription Full plain-text job description.
   */
  async analyze(resumeContent: string, jobDescription: string): Promise<ATSAnalysisResult> {
    const result = await this.run({
      userId: 'system',
      input: JSON.stringify({ resumeContent, jobDescription }),
    });
    return JSON.parse(result.output) as ATSAnalysisResult;
  }

  // ---------------------------------------------------------------------------
  // Private helpers
  // ---------------------------------------------------------------------------

  private parseInput(raw: string): ATSInput {
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      throw new Error('ATSOptimizationAgent: input must be a valid JSON string');
    }

    const obj = parsed as Record<string, unknown>;
    if (!obj['resumeContent']) {
      throw new Error('ATSOptimizationAgent: missing required field "resumeContent"');
    }
    if (!obj['jobDescription']) {
      throw new Error('ATSOptimizationAgent: missing required field "jobDescription"');
    }

    return obj as unknown as ATSInput;
  }

  private buildPrompt(input: ATSInput): string {
    return `Analyse the following resume against the job description and return your ATS optimisation report as a JSON object.

=== JOB DESCRIPTION ===
${input.jobDescription}

=== RESUME ===
${input.resumeContent}

Instructions:
1. Extract ALL keywords from the JD — skills, tools, frameworks, certifications, qualifications, job titles, industry terms.
2. Check each keyword against the resume (case-insensitive, partial-match aware).
3. Calculate an ATS match score (0–100) based on the proportion of important JD keywords found.
4. Estimate keyword density in the resume as a percentage.
5. Estimate readability (0–100, higher = more readable).
6. Provide at least 5 actionable suggestions for improvement.
7. Rewrite the most impactful resume sections to naturally incorporate missing keywords.

Return ONLY the JSON object as specified in your system instructions. No additional text.`;
  }

  /**
   * Attempts to parse the model's response as JSON.
   * Extracts the first JSON object via regex if the raw text is not valid JSON.
   * Returns a minimal fallback if extraction also fails.
   */
  private ensureJsonOutput(raw: string): string {
    // Direct parse
    try {
      JSON.parse(raw);
      return raw;
    } catch {
      // try extraction
    }

    // Extract JSON object from markdown / prose wrapper
    const match = raw.match(/\{[\s\S]*\}/);
    if (match) {
      try {
        JSON.parse(match[0]);
        return match[0];
      } catch {
        // fall through to fallback
      }
    }

    // Attempt to extract score with regex as last resort
    const scoreMatch = raw.match(/score["\s:]+(\d+)/i);
    const score = scoreMatch ? parseInt(scoreMatch[1], 10) : 0;

    const fallback: ATSAnalysisResult = {
      score,
      missingKeywords: [],
      matchedKeywords: [],
      suggestions: [raw.trim()],
      optimizedSections: {},
      keywordDensity: 0,
      readabilityScore: 0,
    };
    return JSON.stringify(fallback);
  }
}
