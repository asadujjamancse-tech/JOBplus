/**
 * BaseAgent — abstract foundation for all JobPulse AI agents.
 *
 * Design: Each agent has a type, system prompt, memory context, and
 * can stream responses. Agents report their runs to ActivityLog.
 * All agents share retry logic and token tracking via this base.
 */
import Anthropic from '@anthropic-ai/sdk';

export interface AgentRunOptions {
  userId: string;
  input: string;
  context?: Record<string, unknown>;
  stream?: boolean;
  maxTokens?: number;
}

export interface AgentRunResult {
  output: string;
  tokensUsed: number;
  latencyMs: number;
  model: string;
  agentType: string;
}

export abstract class BaseAgent {
  protected client: Anthropic;
  protected model: string;
  abstract readonly agentType: string;
  abstract readonly systemPrompt: string;

  constructor() {
    this.client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
    this.model = 'claude-sonnet-4-6'; // latest model
  }

  abstract run(options: AgentRunOptions): Promise<AgentRunResult>;

  /**
   * Shared helper: call Claude with automatic retry on rate limit (up to 3 attempts,
   * exponential back-off of 2 s / 4 s between retries).
   *
   * @param userMessage   The user-turn message to send.
   * @param systemOverride  Optional override for the system prompt.
   * @param maxTokens     Maximum tokens to generate (default 2048).
   * @returns Resolved text content plus token counts.
   */
  protected async callClaude(
    userMessage: string,
    systemOverride?: string,
    maxTokens = 2048,
  ): Promise<{ content: string; inputTokens: number; outputTokens: number }> {
    let lastError: Error | null = null;

    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        const response = await this.client.messages.create({
          model: this.model,
          max_tokens: maxTokens,
          system: systemOverride ?? this.systemPrompt,
          messages: [{ role: 'user', content: userMessage }],
        });

        const content = response.content
          .filter(b => b.type === 'text')
          .map(b => (b as { type: 'text'; text: string }).text)
          .join('');

        return {
          content,
          inputTokens: response.usage.input_tokens,
          outputTokens: response.usage.output_tokens,
        };
      } catch (err: unknown) {
        lastError = err as Error;
        const isRateLimit = (err as { status?: number }).status === 429;
        if (!isRateLimit || attempt === 3) throw err;
        // Exponential back-off: 2 s, 4 s
        await new Promise(r => setTimeout(r, attempt * 2000));
      }
    }

    throw lastError;
  }
}
