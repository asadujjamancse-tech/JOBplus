/**
 * CoverLetterAgent
 *
 * Generates personalised, professional cover letters tailored to a specific
 * job listing and candidate profile for the Australian job market.
 *
 * Input (JSON string):
 *   {
 *     jobTitle: string;
 *     company: string;
 *     jobDescription: string;
 *     resumeSummary: string;
 *     tone: 'professional' | 'friendly' | 'confident';
 *     candidateName?: string;
 *   }
 *
 * Output: A complete cover letter (250–400 words) as plain text, written
 * exclusively from the information provided — no hallucinated facts.
 * Uses Australian English conventions throughout.
 *
 * Validates word count after generation; retries once if the letter is
 * outside the acceptable range (200–500 words with 10 % tolerance).
 */
import { BaseAgent, AgentRunOptions, AgentRunResult } from './BaseAgent';

interface CoverLetterInput {
  jobTitle: string;
  company: string;
  jobDescription: string;
  resumeSummary: string;
  tone: 'professional' | 'friendly' | 'confident';
  candidateName?: string;
}

const VALID_TONES = ['professional', 'friendly', 'confident'] as const;
const MIN_WORDS = 200;
const MAX_WORDS = 500;
const TARGET_MIN = 250;
const TARGET_MAX = 400;

export class CoverLetterAgent extends BaseAgent {
  readonly agentType = 'COVER_LETTER';

  readonly systemPrompt = `You are an expert cover letter writer specialising in the Australian job market with over 15 years of experience helping candidates secure roles at leading Australian organisations.

Your cover letters:
- Are written using Australian English spelling (organisation, colour, programme, utilise, centre, licence, favour)
- Follow Australian business letter conventions
- Are strictly 250–400 words in the body (excluding salutation and sign-off)
- Match the exact tone requested: professional (formal, authoritative), friendly (warm, approachable), or confident (direct, assertive)
- Open with an engaging hook specific to the role and company — NEVER start with "I am writing to apply…"
- Highlight only experience and achievements explicitly provided in the candidate summary
- Use strong action verbs and quantify achievements wherever the data is provided
- Include a clear call-to-action in the closing paragraph
- Avoid clichés: "hard worker", "team player", "passionate", "dynamic", "synergy"
- Close with a professional Australian sign-off (Kind regards / Yours sincerely)

IMPORTANT: Never fabricate companies, qualifications, technologies, achievements, or any detail not present in the provided summary.`;

  /**
   * Generates a cover letter.
   *
   * @param options.input  JSON-stringified CoverLetterInput.
   * @param options.maxTokens  Max tokens — defaults to 1200 to allow retries.
   */
  async run(options: AgentRunOptions): Promise<AgentRunResult> {
    const start = Date.now();
    const parsed = this.parseInput(options.input);

    let content = '';
    let inputTokensTotal = 0;
    let outputTokensTotal = 0;
    let attempts = 0;

    do {
      attempts++;
      const prompt = this.buildPrompt(parsed, attempts > 1);
      const { content: raw, inputTokens, outputTokens } = await this.callClaude(
        prompt,
        undefined,
        options.maxTokens ?? 1200,
      );
      inputTokensTotal += inputTokens;
      outputTokensTotal += outputTokens;
      content = raw;
    } while (attempts < 2 && !this.isWordCountAcceptable(content));

    if (!this.isWordCountAcceptable(content)) {
      const wordCount = this.countWords(content);
      console.warn(
        `CoverLetterAgent: final letter has ${wordCount} words after ${attempts} attempt(s) ` +
        `(target: ${TARGET_MIN}–${TARGET_MAX}).`,
      );
    }

    return {
      output: content.trim(),
      tokensUsed: inputTokensTotal + outputTokensTotal,
      latencyMs: Date.now() - start,
      model: this.model,
      agentType: this.agentType,
    };
  }

  // ---------------------------------------------------------------------------
  // Private helpers
  // ---------------------------------------------------------------------------

  private parseInput(raw: string): CoverLetterInput {
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      throw new Error('CoverLetterAgent: input must be a valid JSON string');
    }

    const obj = parsed as Record<string, unknown>;
    const required: Array<keyof CoverLetterInput> = [
      'jobTitle',
      'company',
      'jobDescription',
      'resumeSummary',
      'tone',
    ];
    for (const field of required) {
      if (!obj[field]) {
        throw new Error(`CoverLetterAgent: missing required field "${field}"`);
      }
    }

    const tone = obj['tone'] as string;
    if (!(VALID_TONES as readonly string[]).includes(tone)) {
      throw new Error(
        `CoverLetterAgent: tone must be one of: ${VALID_TONES.join(', ')}`,
      );
    }

    return obj as unknown as CoverLetterInput;
  }

  private buildPrompt(input: CoverLetterInput, isRetry = false): string {
    const retryNote = isRetry
      ? '\n\nNOTE: Your previous attempt did not meet the 250–400 word requirement. ' +
        'Please ensure the body is exactly within that range this time.\n'
      : '';

    const nameBlock = input.candidateName
      ? `CANDIDATE NAME: ${input.candidateName}\n`
      : '';

    return `Please write a cover letter with the following details:
${retryNote}
ROLE: ${input.jobTitle}
COMPANY: ${input.company}
DESIRED TONE: ${input.tone}
${nameBlock}
JOB DESCRIPTION:
${input.jobDescription}

CANDIDATE SUMMARY (use ONLY these facts — do not invent additional details):
${input.resumeSummary}

Requirements:
- Body: 250–400 words (count carefully)
- Australian English spelling throughout
- Start directly with the salutation (e.g. "Dear Hiring Manager,")
- End with a professional sign-off followed by the candidate's name${input.candidateName ? ` (${input.candidateName})` : ''}
- Do NOT include a subject line, date, or address block — just the letter`;
  }

  private countWords(text: string): number {
    return text.trim().split(/\s+/).filter(Boolean).length;
  }

  private isWordCountAcceptable(text: string): boolean {
    const words = this.countWords(text);
    return words >= MIN_WORDS && words <= MAX_WORDS;
  }
}
