/**
 * AgentOrchestrator
 *
 * Routes requests to the correct AI agent and manages the agent lifecycle.
 * Acts as the single entry point for all AI operations in the system.
 * Logs every generation to the database (stubbed here, Prisma in real impl).
 *
 * Usage:
 *   const result = await AgentOrchestrator.getInstance().runAgent('COVER_LETTER', options);
 */
import { BaseAgent, AgentRunOptions, AgentRunResult } from '../agents/BaseAgent';
import { CoverLetterAgent } from '../agents/CoverLetterAgent';
import { ATSOptimizationAgent } from '../agents/ATSOptimizationAgent';
import { ResumeOptimizationAgent } from '../agents/ResumeOptimizationAgent';
import { JobValidationAgent } from '../agents/JobValidationAgent';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface TokenUsageRecord {
  agentType: string;
  tokensUsed: number;
  timestamp: number;
}

interface AgentRunLog {
  runId: string;
  userId: string;
  agentType: string;
  model: string;
  tokensUsed: number;
  latencyMs: number;
  success: boolean;
  errorMessage?: string;
  timestamp: string;
}

// ---------------------------------------------------------------------------
// AgentOrchestrator
// ---------------------------------------------------------------------------

export class AgentOrchestrator {
  private static instance: AgentOrchestrator | null = null;

  /** Registry mapping agentType string → agent instance */
  private readonly registry = new Map<string, BaseAgent>();

  /** In-memory token usage window (last 60 seconds) for basic rate limiting */
  private tokenUsageWindow: TokenUsageRecord[] = [];

  /** Soft cap: max tokens consumable across all agents per 60-second window */
  private readonly tokenWindowLimit = 200_000;

  private constructor() {
    this.registerDefaultAgents();
  }

  // ---------------------------------------------------------------------------
  // Singleton access
  // ---------------------------------------------------------------------------

  /**
   * Returns the singleton instance of AgentOrchestrator, creating it on first call.
   */
  static getInstance(): AgentOrchestrator {
    if (!AgentOrchestrator.instance) {
      AgentOrchestrator.instance = new AgentOrchestrator();
    }
    return AgentOrchestrator.instance;
  }

  // ---------------------------------------------------------------------------
  // Public API
  // ---------------------------------------------------------------------------

  /**
   * Runs the named agent with the supplied options.
   *
   * @param agentType  One of the registered agent type strings.
   * @param options    Run options forwarded to the agent.
   * @returns The agent's {@link AgentRunResult}.
   * @throws {Error} If `agentType` is not registered or a rate-limit is exceeded.
   */
  async runAgent(
    agentType: string,
    options: AgentRunOptions,
  ): Promise<AgentRunResult> {
    const agent = this.registry.get(agentType.toUpperCase());
    if (!agent) {
      const available = Array.from(this.registry.keys()).join(', ');
      throw new Error(
        `AgentOrchestrator: unknown agentType "${agentType}". Available: ${available}`,
      );
    }

    this.enforceTokenRateLimit(agentType);

    const runId = this.generateRunId();
    let result: AgentRunResult;

    try {
      result = await agent.run(options);
    } catch (err: unknown) {
      const errorMessage = err instanceof Error ? err.message : String(err);
      this.writeLog({
        runId,
        userId: options.userId,
        agentType: agentType.toUpperCase(),
        model: 'unknown',
        tokensUsed: 0,
        latencyMs: 0,
        success: false,
        errorMessage,
        timestamp: new Date().toISOString(),
      });
      throw err;
    }

    // Track token usage for rate limiting
    this.recordTokenUsage(agentType, result.tokensUsed);

    // Persist the run log
    this.writeLog({
      runId,
      userId: options.userId,
      agentType: result.agentType,
      model: result.model,
      tokensUsed: result.tokensUsed,
      latencyMs: result.latencyMs,
      success: true,
      timestamp: new Date().toISOString(),
    });

    return result;
  }

  /**
   * Registers a custom agent implementation.
   * Allows third-party agents to be plugged into the orchestrator at runtime.
   *
   * @param agent  An instantiated {@link BaseAgent} subclass.
   */
  registerAgent(agent: BaseAgent): void {
    const key = agent.agentType.toUpperCase();
    if (this.registry.has(key)) {
      console.warn(
        `AgentOrchestrator: overwriting existing agent registration for "${key}"`,
      );
    }
    this.registry.set(key, agent);
  }

  /**
   * Returns the list of currently registered agent type strings.
   */
  listAgents(): string[] {
    return Array.from(this.registry.keys());
  }

  /**
   * Returns a snapshot of token usage across all agents in the current window.
   */
  getTokenUsageSnapshot(): { totalTokens: number; windowSeconds: number } {
    this.pruneTokenWindow();
    const total = this.tokenUsageWindow.reduce((sum, r) => sum + r.tokensUsed, 0);
    return { totalTokens: total, windowSeconds: 60 };
  }

  // ---------------------------------------------------------------------------
  // Private helpers
  // ---------------------------------------------------------------------------

  private registerDefaultAgents(): void {
    [
      new CoverLetterAgent(),
      new ATSOptimizationAgent(),
      new ResumeOptimizationAgent(),
      new JobValidationAgent(),
    ].forEach(agent => this.registry.set(agent.agentType.toUpperCase(), agent));
  }

  private enforceTokenRateLimit(agentType: string): void {
    this.pruneTokenWindow();
    const windowTotal = this.tokenUsageWindow.reduce((sum, r) => sum + r.tokensUsed, 0);
    if (windowTotal >= this.tokenWindowLimit) {
      throw new Error(
        `AgentOrchestrator: token rate limit reached (${windowTotal}/${this.tokenWindowLimit} in 60s window). ` +
          `Request for "${agentType}" rejected. Please retry after a moment.`,
      );
    }
  }

  private recordTokenUsage(agentType: string, tokensUsed: number): void {
    this.tokenUsageWindow.push({
      agentType: agentType.toUpperCase(),
      tokensUsed,
      timestamp: Date.now(),
    });
  }

  /** Removes records older than 60 seconds from the rolling window. */
  private pruneTokenWindow(): void {
    const cutoff = Date.now() - 60_000;
    this.tokenUsageWindow = this.tokenUsageWindow.filter(r => r.timestamp > cutoff);
  }

  /**
   * Writes a structured JSON log entry.
   * In production this would persist to the database via Prisma.
   * Here we emit to stdout so logs are captured by the process logger.
   */
  private writeLog(log: AgentRunLog): void {
    // TODO: replace console output with Prisma insert once DB schema is ready
    // e.g. await prisma.agentRunLog.create({ data: log });
    const entry = JSON.stringify({ level: 'info', service: 'AgentOrchestrator', ...log });
    console.log(entry);
  }

  private generateRunId(): string {
    // Lightweight unique ID without external deps
    return `run_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  }
}
