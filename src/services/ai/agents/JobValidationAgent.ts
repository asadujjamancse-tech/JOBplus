/**
 * JobValidationAgent
 *
 * Uses AI to analyse a job description and detect red flags that indicate
 * fraudulent, misleading, or exploitative listings. Helps protect candidates
 * from fake jobs, MLM schemes, visa scams, and unrealistic salary offers.
 *
 * Input (JSON string):
 *   {
 *     jobTitle: string;
 *     company: string;
 *     jobDescription: string;
 *     salary?: string;         // optional stated salary or range
 *     location?: string;       // optional — e.g. "Sydney, NSW" or "Remote"
 *   }
 *
 * Output (JSON):
 *   {
 *     isLegitimate: boolean;       // overall legitimacy verdict
 *     redFlags: string[];          // specific issues found
 *     trustScore: number;          // 0–100 (100 = fully trusted)
 *     recommendation: string;      // human-readable guidance for the candidate
 *   }
 */
import { BaseAgent, AgentRunOptions, AgentRunResult } from './BaseAgent';

export interface JobValidationResult {
  isLegitimate: boolean;
  redFlags: string[];
  trustScore: number;
  recommendation: string;
}

interface JobValidationInput {
  jobTitle: string;
  company: string;
  jobDescription: string;
  salary?: string;
  location?: string;
}

export class JobValidationAgent extends BaseAgent {
  readonly agentType = 'JOB_VALIDATOR';

  readonly systemPrompt = `You are an expert employment fraud analyst and job market specialist with deep knowledge of:
- Fraudulent job listing patterns in Australia and globally
- MLM (multi-level marketing) and pyramid scheme recruitment tactics
- Visa and work-permit scams targeting international job seekers
- Advance-fee fraud disguised as employment
- Unrealistic compensation claims designed to attract vulnerable candidates
- Legitimate vs. suspicious company vetting signals

Your role is to protect job seekers by objectively assessing whether a job listing is legitimate.

CATEGORIES TO CHECK:
1. MLM / Pyramid schemes — "unlimited earning potential", commission-only with recruitment focus, vague product descriptions
2. Visa scams — sponsorship promised upfront with no verifiable company, requests for personal documents early
3. Fake jobs / ghost listings — scraped/generic descriptions, no real company details, vague responsibilities
4. Unrealistic salaries — wildly above market rate for the role and location with no explanation
5. Advance-fee fraud — mentions of upfront payments, equipment deposits, training fees charged to candidate
6. Data harvesting — excessive personal information requested at application stage
7. Too-good-to-be-true perks — "work from anywhere, earn $5000/week, no experience needed"
8. Poor legitimacy signals — no ABN mentioned for Australian employers, no physical address, only generic email domains

Trust score guidance:
- 80–100: Appears legitimate — standard job listing with no concerning signals
- 60–79: Minor concerns — some ambiguity, recommend due diligence
- 40–59: Moderate concerns — multiple warning signs, proceed with caution
- 20–39: Serious concerns — likely misleading or exploitative
- 0–19: High probability of fraud — do not apply

RESPONSE FORMAT: Return a single, valid JSON object — no markdown fences, no text outside the JSON:
{
  "isLegitimate": <boolean — true if trustScore >= 60>,
  "redFlags": [<array of specific red flags found; empty array if none>],
  "trustScore": <integer 0-100>,
  "recommendation": "<2–3 sentence human-readable guidance for the job seeker>"
}`;

  /**
   * Validates a job listing for signs of fraud or exploitation.
   *
   * @param options.userId   ID of the requesting user.
   * @param options.input    JSON-stringified {@link JobValidationInput}.
   * @param options.maxTokens  Max tokens (defaults to 1024).
   * @returns {@link AgentRunResult} whose `output` is a JSON string conforming to
   *          {@link JobValidationResult}.
   * @throws {Error} If input JSON is malformed or required fields are missing.
   */
  async run(options: AgentRunOptions): Promise<AgentRunResult> {
    const start = Date.now();

    const parsed = this.parseInput(options.input);
    const prompt = this.buildPrompt(parsed);

    const { content, inputTokens, outputTokens } = await this.callClaude(
      prompt,
      undefined,
      options.maxTokens ?? 1024,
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

  // ---------------------------------------------------------------------------
  // Private helpers
  // ---------------------------------------------------------------------------

  private parseInput(raw: string): JobValidationInput {
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      throw new Error('JobValidationAgent: input must be a valid JSON string');
    }

    const obj = parsed as Record<string, unknown>;
    const required: Array<keyof JobValidationInput> = [
      'jobTitle',
      'company',
      'jobDescription',
    ];
    for (const field of required) {
      if (!obj[field]) {
        throw new Error(
          `JobValidationAgent: missing required field "${field}"`,
        );
      }
    }

    return obj as unknown as JobValidationInput;
  }

  private buildPrompt(input: JobValidationInput): string {
    const salaryLine = input.salary ? `\nSTATED SALARY: ${input.salary}` : '';
    const locationLine = input.location ? `\nLOCATION: ${input.location}` : '';

    return `Analyse the following job listing for signs of fraud, exploitation, or misleading content.${salaryLine}${locationLine}

JOB TITLE: ${input.jobTitle}
COMPANY: ${input.company}

=== JOB DESCRIPTION ===
${input.jobDescription}

Assess this listing against all fraud categories, assign a trust score, list any red flags,
and provide a recommendation for the job seeker.

Return ONLY the JSON object — no additional commentary.`;
  }

  /**
   * Extracts a valid JSON object from the model response.
   * Falls back to a conservative (suspicious) result if extraction fails.
   */
  private ensureJsonOutput(raw: string): string {
    try {
      JSON.parse(raw);
      return raw;
    } catch {
      // Intentionally ignored
    }

    const match = raw.match(/\{[\s\S]*\}/);
    if (match) {
      try {
        JSON.parse(match[0]);
        return match[0];
      } catch {
        // Intentionally ignored
      }
    }

    // Conservative fallback — flag as uncertain when parsing fails
    const fallback: JobValidationResult = {
      isLegitimate: false,
      redFlags: ['Unable to parse validation response — manual review recommended'],
      trustScore: 50,
      recommendation: raw.trim() || 'Analysis failed. Please review this listing manually.',
    };
    return JSON.stringify(fallback);
  }
}
