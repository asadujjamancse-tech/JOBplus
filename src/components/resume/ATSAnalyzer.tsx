/**
 * ATSAnalyzer — ATS compatibility score analyzer UI.
 *
 * Self-contained component: the user selects a resume, pastes a job
 * description, and clicks Analyze.  Calls POST /api/resume/ats-analyze.
 * Displays a circular progress score with colour coding (red/amber/green),
 * lists matched and missing keywords, and surfaces AI improvement suggestions.
 */

"use client";

import React, { useState } from "react";
import {
  BarChart2,
  CheckCircle2,
  XCircle,
  Lightbulb,
  Loader2,
  PlusCircle,
  ChevronDown,
  ScanSearch,
} from "lucide-react";

// ─── Types ────────────────────────────────────────────────────────────────────

interface ATSResult {
  score: number; // 0-100
  matchedKeywords: string[];
  missingKeywords: string[];
  suggestions: string[];
}

// ─── Constants ────────────────────────────────────────────────────────────────

const MOCK_RESUMES = [
  { id: "resume-1", name: "Software Engineer Resume (2025)" },
  { id: "resume-2", name: "Full-Stack Developer Resume" },
  { id: "resume-3", name: "General Purpose Resume" },
];

// ─── Helpers ──────────────────────────────────────────────────────────────────

/** Returns Tailwind colour classes based on the ATS score value. */
function scoreColour(score: number): { ring: string; text: string; label: string } {
  if (score >= 75)
    return { ring: "stroke-emerald-500", text: "text-emerald-600", label: "Strong" };
  if (score >= 50)
    return { ring: "stroke-amber-500", text: "text-amber-600", label: "Moderate" };
  return { ring: "stroke-red-500", text: "text-red-600", label: "Weak" };
}

// ─── Sub-component: Circular Score ───────────────────────────────────────────

function CircularScore({ score }: { score: number }) {
  const colour = scoreColour(score);
  const radius = 52;
  const circumference = 2 * Math.PI * radius;
  const progress = ((100 - score) / 100) * circumference;

  return (
    <div className="flex flex-col items-center gap-2">
      <div className="relative flex h-36 w-36 items-center justify-center">
        <svg className="-rotate-90" width="144" height="144" aria-hidden="true">
          {/* Background track */}
          <circle
            cx="72"
            cy="72"
            r={radius}
            fill="none"
            stroke="currentColor"
            strokeWidth="10"
            className="text-gray-200 dark:text-gray-700"
          />
          {/* Score arc */}
          <circle
            cx="72"
            cy="72"
            r={radius}
            fill="none"
            strokeWidth="10"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={progress}
            className={`transition-all duration-700 ${colour.ring}`}
          />
        </svg>
        {/* Score number */}
        <div className="absolute flex flex-col items-center">
          <span className={`text-3xl font-bold tabular-nums ${colour.text}`}>{score}</span>
          <span className="text-xs text-gray-400">/100</span>
        </div>
      </div>
      <span className={`rounded-full px-3 py-1 text-xs font-semibold ${colour.text} bg-opacity-10 border border-current`}>
        {colour.label} Match
      </span>
    </div>
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────

export default function ATSAnalyzer() {
  const [resumeId, setResumeId] = useState(MOCK_RESUMES[0].id);
  const [jobDescription, setJobDescription] = useState("");
  const [result, setResult] = useState<ATSResult | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analyzeProgress, setAnalyzeProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);

  async function analyze() {
    if (!jobDescription.trim()) {
      setError("Please paste a job description to analyze against.");
      return;
    }
    setError(null);
    setResult(null);
    setIsAnalyzing(true);
    setAnalyzeProgress(0);

    // Animate a fake progress bar while waiting for the API
    const interval = setInterval(() => {
      setAnalyzeProgress((p) => (p < 85 ? p + Math.random() * 12 : p));
    }, 400);

    try {
      const res = await fetch("/api/resume/ats-analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ resumeId, jobDescription }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error ?? `Server error ${res.status}`);
      }
      const data: ATSResult = await res.json();
      setAnalyzeProgress(100);
      setResult(data);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Analysis failed. Please try again.");
    } finally {
      clearInterval(interval);
      setIsAnalyzing(false);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      {/* ── Input panel ──────────────────────────────────────────────────── */}
      <section className="rounded-2xl border border-gray-200 bg-white p-6 dark:border-gray-700 dark:bg-gray-900">
        <header className="mb-5 flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-violet-100 dark:bg-violet-900/40">
            <ScanSearch size={16} className="text-violet-600 dark:text-violet-400" />
          </div>
          <h2 className="text-base font-semibold text-gray-900 dark:text-white">ATS Score Analyzer</h2>
        </header>

        <div className="grid gap-5 md:grid-cols-2">
          {/* Resume selector */}
          <div className="flex flex-col gap-1.5">
            <label htmlFor="ats-resume" className="text-xs font-medium text-gray-500 dark:text-gray-400">
              Select Resume
            </label>
            <div className="relative">
              <select
                id="ats-resume"
                value={resumeId}
                onChange={(e) => setResumeId(e.target.value)}
                className="w-full appearance-none rounded-lg border border-gray-200 bg-gray-50 py-2.5 pl-3 pr-8 text-sm text-gray-800 outline-none transition focus:border-violet-400 focus:ring-2 focus:ring-violet-100 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-100"
              >
                {MOCK_RESUMES.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
              <ChevronDown size={14} className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400" />
            </div>
          </div>

          {/* Job description */}
          <div className="flex flex-col gap-1.5 md:row-span-2">
            <label htmlFor="ats-jd" className="text-xs font-medium text-gray-500 dark:text-gray-400">
              Job Description <span className="text-red-500">*</span>
            </label>
            <textarea
              id="ats-jd"
              rows={7}
              value={jobDescription}
              onChange={(e) => setJobDescription(e.target.value)}
              placeholder="Paste the full job description here…"
              className="flex-1 resize-none rounded-lg border border-gray-200 bg-gray-50 px-3 py-2.5 text-sm text-gray-800 placeholder-gray-400 outline-none transition focus:border-violet-400 focus:ring-2 focus:ring-violet-100 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-100"
            />
          </div>

          {/* Analyze button */}
          <div className="flex flex-col justify-end gap-2">
            {error && (
              <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-600 dark:bg-red-900/20 dark:text-red-400">
                {error}
              </p>
            )}
            <button
              type="button"
              onClick={analyze}
              disabled={isAnalyzing}
              className="flex items-center justify-center gap-2 rounded-xl bg-violet-600 py-3 text-sm font-semibold text-white transition-colors hover:bg-violet-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isAnalyzing ? (
                <>
                  <Loader2 size={15} className="animate-spin" />
                  Analyzing…
                </>
              ) : (
                <>
                  <BarChart2 size={15} />
                  Analyze Resume
                </>
              )}
            </button>
          </div>
        </div>

        {/* Progress bar */}
        {isAnalyzing && (
          <div className="mt-4">
            <div className="mb-1 flex justify-between text-xs text-gray-400">
              <span>Scanning keywords…</span>
              <span>{Math.round(analyzeProgress)}%</span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-gray-200 dark:bg-gray-700">
              <div
                className="h-full rounded-full bg-violet-500 transition-all duration-300"
                style={{ width: `${analyzeProgress}%` }}
              />
            </div>
          </div>
        )}
      </section>

      {/* ── Results panel ────────────────────────────────────────────────── */}
      {result && (
        <section className="grid gap-6 rounded-2xl border border-gray-200 bg-white p-6 dark:border-gray-700 dark:bg-gray-900 md:grid-cols-3">
          {/* Score */}
          <div className="flex flex-col items-center justify-center gap-4 border-r border-gray-100 pr-6 dark:border-gray-800">
            <CircularScore score={result.score} />
          </div>

          {/* Keywords */}
          <div className="flex flex-col gap-4 md:col-span-2">
            {/* Matched */}
            <div>
              <h3 className="mb-2 flex items-center gap-1.5 text-sm font-semibold text-gray-900 dark:text-white">
                <CheckCircle2 size={15} className="text-emerald-500" />
                Matched Keywords ({result.matchedKeywords.length})
              </h3>
              <div className="flex flex-wrap gap-1.5">
                {result.matchedKeywords.map((kw) => (
                  <span
                    key={kw}
                    className="rounded-md bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700 dark:bg-emerald-900/20 dark:text-emerald-400"
                  >
                    {kw}
                  </span>
                ))}
              </div>
            </div>

            {/* Missing */}
            <div>
              <h3 className="mb-2 flex items-center gap-1.5 text-sm font-semibold text-gray-900 dark:text-white">
                <XCircle size={15} className="text-red-500" />
                Missing Keywords ({result.missingKeywords.length})
              </h3>
              <div className="flex flex-wrap gap-2">
                {result.missingKeywords.map((kw) => (
                  <div key={kw} className="flex items-center gap-1 rounded-md bg-red-50 pl-2 pr-1 py-0.5 dark:bg-red-900/20">
                    <span className="text-xs font-medium text-red-700 dark:text-red-400">{kw}</span>
                    <button
                      type="button"
                      className="text-red-400 hover:text-red-600 transition-colors"
                      title={`Add "${kw}" to resume`}
                      aria-label={`Add ${kw} to resume`}
                    >
                      <PlusCircle size={12} />
                    </button>
                  </div>
                ))}
              </div>
            </div>

            {/* AI Suggestions */}
            <div>
              <h3 className="mb-2 flex items-center gap-1.5 text-sm font-semibold text-gray-900 dark:text-white">
                <Lightbulb size={15} className="text-amber-500" />
                AI Suggestions
              </h3>
              <ul className="space-y-2">
                {result.suggestions.map((s, i) => (
                  <li key={i} className="flex items-start gap-2 text-sm text-gray-700 dark:text-gray-300">
                    <span className="mt-1 flex h-4 w-4 flex-shrink-0 items-center justify-center rounded-full bg-amber-100 text-[10px] font-bold text-amber-700 dark:bg-amber-900/30 dark:text-amber-400">
                      {i + 1}
                    </span>
                    {s}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
