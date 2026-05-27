/**
 * AI Agents page — /agents
 *
 * Displays a grid of available AI agent cards.  Clicking "Launch" on any
 * agent opens a full-width slide-over panel that renders the corresponding
 * agent UI component.  Currently wired up agents:
 *   - Cover Letter Generator
 *   - ATS Analyzer
 *   - Resume Optimizer  (placeholder — UI coming soon)
 *   - Interview Coach   (placeholder — UI coming soon)
 *   - Recruiter Outreach (placeholder — UI coming soon)
 */

"use client";

import React, { useState } from "react";
import {
  FileText,
  ScanSearch,
  Sparkles,
  MessageSquare,
  Mail,
  X,
  ChevronRight,
  type LucideIcon,
} from "lucide-react";
import AgentCard from "@/components/agents/AgentCard";
import CoverLetterGenerator from "@/components/agents/CoverLetterGenerator";
import ATSAnalyzer from "@/components/resume/ATSAnalyzer";

// ─── Types ────────────────────────────────────────────────────────────────────

type AgentId =
  | "cover-letter"
  | "ats-analyzer"
  | "resume-optimizer"
  | "interview-coach"
  | "recruiter-outreach";

interface AgentDefinition {
  id: AgentId;
  name: string;
  description: string;
  icon: LucideIcon;
  colour: string;
  available: boolean;
}

// ─── Agent registry ───────────────────────────────────────────────────────────

const AGENTS: AgentDefinition[] = [
  {
    id: "cover-letter",
    name: "Cover Letter Generator",
    description:
      "Generate a tailored, professional cover letter for any job in under 30 seconds using AI.",
    icon: FileText,
    colour: "bg-indigo-500",
    available: true,
  },
  {
    id: "ats-analyzer",
    name: "ATS Score Analyzer",
    description:
      "Check how well your resume matches a job description and get a keyword gap report.",
    icon: ScanSearch,
    colour: "bg-violet-500",
    available: true,
  },
  {
    id: "resume-optimizer",
    name: "Resume Optimizer",
    description:
      "Rewrite bullet points with stronger action verbs and measurable impact statements.",
    icon: Sparkles,
    colour: "bg-amber-500",
    available: false,
  },
  {
    id: "interview-coach",
    name: "Interview Coach",
    description:
      "Practise answering behavioural and technical interview questions with instant AI feedback.",
    icon: MessageSquare,
    colour: "bg-teal-500",
    available: false,
  },
  {
    id: "recruiter-outreach",
    name: "Recruiter Outreach",
    description:
      "Draft a compelling cold-outreach email to a recruiter or hiring manager at your target company.",
    icon: Mail,
    colour: "bg-rose-500",
    available: false,
  },
];

// ─── Slide-over panel ────────────────────────────────────────────────────────

interface SlideOverProps {
  agent: AgentDefinition | null;
  onClose: () => void;
}

function SlideOver({ agent, onClose }: SlideOverProps) {
  if (!agent) return null;
  // agent is non-null from here — TypeScript needs this explicit const
  const safeAgent = agent;
  const Icon = safeAgent.icon;

  /** Renders the active agent's UI, or a "coming soon" placeholder. */
  function renderAgentUI() {
    switch (safeAgent.id) {
      case "cover-letter":
        return <CoverLetterGenerator />;
      case "ats-analyzer":
        return <ATSAnalyzer />;
      default:
        return (
          <div className="flex flex-col items-center justify-center gap-4 py-24 text-center">
            <div className={`flex h-16 w-16 items-center justify-center rounded-2xl ${safeAgent.colour}`}>
              <Icon size={28} className="text-white" />
            </div>
            <h3 className="text-lg font-semibold text-gray-900 dark:text-white">
              {safeAgent.name}
            </h3>
            <p className="max-w-sm text-sm text-gray-500 dark:text-gray-400">
              This agent is currently in development. Check back soon — it will
              be available in the next release.
            </p>
          </div>
        );
    }
  }

  return (
    <>
      {/* Backdrop */}
      <div
        className="fixed inset-0 z-40 bg-black/40 backdrop-blur-sm"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Panel */}
      <aside
        className="fixed inset-y-0 right-0 z-50 flex w-full max-w-4xl flex-col border-l border-gray-200 bg-white shadow-2xl dark:border-gray-700 dark:bg-gray-900"
        role="dialog"
        aria-modal="true"
        aria-label={`${agent.name} agent panel`}
      >
        {/* Panel header */}
        <header className="flex h-16 flex-shrink-0 items-center gap-3 border-b border-gray-200 px-6 dark:border-gray-700">
          <div className={`flex h-9 w-9 items-center justify-center rounded-xl ${agent.colour}`}>
            <Icon size={18} className="text-white" />
          </div>
          <div className="flex-1 min-w-0">
            <h2 className="font-semibold text-gray-900 dark:text-white">{agent.name}</h2>
            <p className="truncate text-xs text-gray-500 dark:text-gray-400">{agent.description}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-9 w-9 items-center justify-center rounded-xl text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-600 dark:hover:bg-gray-800"
            aria-label="Close agent panel"
          >
            <X size={18} />
          </button>
        </header>

        {/* Panel body */}
        <div className="flex-1 overflow-y-auto p-6">{renderAgentUI()}</div>
      </aside>
    </>
  );
}

// ─── Page ────────────────────────────────────────────────────────────────────

export default function AgentsPage() {
  const [activeAgent, setActiveAgent] = useState<AgentDefinition | null>(null);

  const availableAgents = AGENTS.filter((a) => a.available);
  const comingSoonAgents = AGENTS.filter((a) => !a.available);

  return (
    <div className="space-y-8 px-1">
      {/* Page header */}
      <header>
        <div className="flex items-center gap-2">
          <Sparkles size={20} className="text-indigo-500" />
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white">AI Agents</h1>
        </div>
        <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
          Supercharge your job search with AI-powered tools built for the
          Australian market.
        </p>
      </header>

      {/* Available agents */}
      <section aria-label="Available agents">
        <h2 className="mb-4 text-sm font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">
          Available Now
        </h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {availableAgents.map((agent) => (
            <AgentCard
              key={agent.id}
              type={agent.id}
              name={agent.name}
              description={agent.description}
              icon={agent.icon}
              color={agent.colour}
              onLaunch={() => setActiveAgent(agent)}
            />
          ))}
        </div>
      </section>

      {/* Coming soon agents */}
      <section aria-label="Coming soon agents">
        <h2 className="mb-4 text-sm font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">
          Coming Soon
        </h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {comingSoonAgents.map((agent) => {
            const Icon = agent.icon;
            return (
              <div
                key={agent.id}
                className="flex items-center gap-4 rounded-2xl border border-dashed border-gray-200 bg-gray-50 p-5 dark:border-gray-700 dark:bg-gray-900/50"
              >
                <div className={`flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-xl opacity-60 ${agent.colour}`}>
                  <Icon size={20} className="text-white" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="font-semibold text-gray-700 dark:text-gray-300">{agent.name}</p>
                  <p className="mt-0.5 truncate text-xs text-gray-400">{agent.description}</p>
                </div>
                <span className="flex-shrink-0 rounded-full bg-gray-200 px-2 py-0.5 text-[10px] font-medium text-gray-500 dark:bg-gray-700 dark:text-gray-400">
                  Soon
                </span>
              </div>
            );
          })}
        </div>
      </section>

      {/* Recent activity hint */}
      <section className="rounded-2xl border border-gray-200 bg-white p-5 dark:border-gray-700 dark:bg-gray-900">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-gray-900 dark:text-white">
              AI Usage This Week
            </h2>
            <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">
              3 cover letters · 5 ATS analyses · 0 resume optimisations
            </p>
          </div>
          <button
            type="button"
            className="flex items-center gap-1 text-xs font-medium text-indigo-600 hover:text-indigo-700 dark:text-indigo-400"
          >
            View history
            <ChevronRight size={12} />
          </button>
        </div>
      </section>

      {/* Slide-over */}
      <SlideOver agent={activeAgent} onClose={() => setActiveAgent(null)} />
    </div>
  );
}
