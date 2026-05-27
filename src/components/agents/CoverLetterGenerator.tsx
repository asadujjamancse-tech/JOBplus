/**
 * CoverLetterGenerator — AI-powered cover letter generation UI.
 *
 * Self-contained component that collects job context (title, company,
 * description, tone) and an optional resume, then calls
 * POST /api/agents/cover-letter to stream a cover letter.
 * Shows a loading skeleton during generation, the rendered result with
 * copy and regenerate buttons, and a live word count.
 */

"use client";

import React, { useRef, useState } from "react";
import {
  Sparkles,
  Copy,
  CheckCheck,
  RefreshCw,
  Loader2,
  FileText,
  ChevronDown,
} from "lucide-react";

// ─── Types ────────────────────────────────────────────────────────────────────

type Tone = "Professional" | "Friendly" | "Confident";

interface FormValues {
  jobTitle: string;
  company: string;
  jobDescription: string;
  tone: Tone;
  resumeId: string;
}

// ─── Constants ────────────────────────────────────────────────────────────────

const TONES: Tone[] = ["Professional", "Friendly", "Confident"];

/** Placeholder resumes — replace with a real API call in production. */
const MOCK_RESUMES = [
  { id: "resume-1", name: "Software Engineer Resume (2025)" },
  { id: "resume-2", name: "Full-Stack Developer Resume" },
  { id: "resume-3", name: "General Purpose Resume" },
];

// ─── Skeleton ─────────────────────────────────────────────────────────────────

function GeneratingSkeleton() {
  return (
    <div className="space-y-3 animate-pulse">
      {[100, 90, 100, 80, 100, 60].map((w, i) => (
        <div
          key={i}
          className="h-3 rounded-full bg-gray-200 dark:bg-gray-700"
          style={{ width: `${w}%` }}
        />
      ))}
      <div className="pt-2 space-y-3">
        {[100, 95, 100, 85, 70].map((w, i) => (
          <div
            key={i}
            className="h-3 rounded-full bg-gray-200 dark:bg-gray-700"
            style={{ width: `${w}%` }}
          />
        ))}
      </div>
    </div>
  );
}

// ─── Component ────────────────────────────────────────────────────────────────

export default function CoverLetterGenerator() {
  const [form, setForm] = useState<FormValues>({
    jobTitle: "",
    company: "",
    jobDescription: "",
    tone: "Professional",
    resumeId: MOCK_RESUMES[0].id,
  });
  const [output, setOutput] = useState<string>("");
  const [isGenerating, setIsGenerating] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const wordCount = output.trim() ? output.trim().split(/\s+/).length : 0;

  function updateField<K extends keyof FormValues>(key: K, value: FormValues[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  /** Streams the cover letter from the API and appends chunks to state. */
  async function generate() {
    if (!form.jobTitle || !form.company || !form.jobDescription) {
      setError("Please fill in Job Title, Company, and Job Description.");
      return;
    }
    setError(null);
    setOutput("");
    setIsGenerating(true);

    abortRef.current?.abort();
    abortRef.current = new AbortController();

    try {
      const res = await fetch("/api/agents/cover-letter", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
        signal: abortRef.current.signal,
      });

      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error ?? `Server error ${res.status}`);
      }

      // Stream the response body as text chunks
      const reader = res.body?.getReader();
      const decoder = new TextDecoder();
      if (reader) {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          setOutput((prev) => prev + decoder.decode(value, { stream: true }));
        }
      }
    } catch (err: unknown) {
      if (err instanceof Error && err.name === "AbortError") return;
      setError(err instanceof Error ? err.message : "Generation failed. Please try again.");
    } finally {
      setIsGenerating(false);
    }
  }

  async function copyToClipboard() {
    await navigator.clipboard.writeText(output);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      {/* ── Left panel: form ──────────────────────────────────────────────── */}
      <section className="flex flex-col gap-5 rounded-2xl border border-gray-200 bg-white p-6 dark:border-gray-700 dark:bg-gray-900">
        <header className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-indigo-100 dark:bg-indigo-900/40">
            <FileText size={16} className="text-indigo-600 dark:text-indigo-400" />
          </div>
          <h2 className="text-base font-semibold text-gray-900 dark:text-white">
            Cover Letter Details
          </h2>
        </header>

        {/* Job Title */}
        <div className="flex flex-col gap-1.5">
          <label htmlFor="cl-job-title" className="text-xs font-medium text-gray-500 dark:text-gray-400">
            Job Title <span className="text-red-500">*</span>
          </label>
          <input
            id="cl-job-title"
            type="text"
            value={form.jobTitle}
            onChange={(e) => updateField("jobTitle", e.target.value)}
            placeholder="e.g. Senior Frontend Engineer"
            className="rounded-lg border border-gray-200 bg-gray-50 px-3 py-2.5 text-sm text-gray-800 placeholder-gray-400 outline-none transition focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-100"
          />
        </div>

        {/* Company */}
        <div className="flex flex-col gap-1.5">
          <label htmlFor="cl-company" className="text-xs font-medium text-gray-500 dark:text-gray-400">
            Company <span className="text-red-500">*</span>
          </label>
          <input
            id="cl-company"
            type="text"
            value={form.company}
            onChange={(e) => updateField("company", e.target.value)}
            placeholder="e.g. Atlassian"
            className="rounded-lg border border-gray-200 bg-gray-50 px-3 py-2.5 text-sm text-gray-800 placeholder-gray-400 outline-none transition focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-100"
          />
        </div>

        {/* Job Description */}
        <div className="flex flex-col gap-1.5">
          <label htmlFor="cl-description" className="text-xs font-medium text-gray-500 dark:text-gray-400">
            Job Description <span className="text-red-500">*</span>
          </label>
          <textarea
            id="cl-description"
            rows={6}
            value={form.jobDescription}
            onChange={(e) => updateField("jobDescription", e.target.value)}
            placeholder="Paste the full job description here…"
            className="resize-none rounded-lg border border-gray-200 bg-gray-50 px-3 py-2.5 text-sm text-gray-800 placeholder-gray-400 outline-none transition focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-100"
          />
        </div>

        {/* Tone selector */}
        <div className="flex flex-col gap-1.5">
          <span className="text-xs font-medium text-gray-500 dark:text-gray-400">Tone</span>
          <div className="flex gap-2">
            {TONES.map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => updateField("tone", t)}
                className={`flex-1 rounded-lg border py-2 text-xs font-semibold transition-colors ${
                  form.tone === t
                    ? "border-indigo-500 bg-indigo-600 text-white"
                    : "border-gray-200 bg-white text-gray-600 hover:border-indigo-300 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-400"
                }`}
              >
                {t}
              </button>
            ))}
          </div>
        </div>

        {/* Resume selector */}
        <div className="flex flex-col gap-1.5">
          <label htmlFor="cl-resume" className="text-xs font-medium text-gray-500 dark:text-gray-400">
            Resume (optional)
          </label>
          <div className="relative">
            <select
              id="cl-resume"
              value={form.resumeId}
              onChange={(e) => updateField("resumeId", e.target.value)}
              className="w-full appearance-none rounded-lg border border-gray-200 bg-gray-50 py-2.5 pl-3 pr-8 text-sm text-gray-800 outline-none transition focus:border-indigo-400 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-100"
            >
              <option value="">No resume</option>
              {MOCK_RESUMES.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
            <ChevronDown size={14} className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400" />
          </div>
        </div>

        {error && (
          <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-600 dark:bg-red-900/20 dark:text-red-400">
            {error}
          </p>
        )}

        {/* Generate button */}
        <button
          type="button"
          onClick={generate}
          disabled={isGenerating}
          className="flex items-center justify-center gap-2 rounded-xl bg-indigo-600 py-3 text-sm font-semibold text-white transition-colors hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {isGenerating ? (
            <>
              <Loader2 size={15} className="animate-spin" />
              Generating…
            </>
          ) : (
            <>
              <Sparkles size={15} />
              Generate Cover Letter
            </>
          )}
        </button>
      </section>

      {/* ── Right panel: output ───────────────────────────────────────────── */}
      <section className="flex flex-col gap-4 rounded-2xl border border-gray-200 bg-white p-6 dark:border-gray-700 dark:bg-gray-900">
        <header className="flex items-center justify-between">
          <h2 className="text-base font-semibold text-gray-900 dark:text-white">
            Generated Cover Letter
          </h2>
          {output && (
            <div className="flex items-center gap-2">
              <span className="text-xs text-gray-400">{wordCount} words</span>
              <button
                type="button"
                onClick={copyToClipboard}
                className="flex items-center gap-1.5 rounded-lg border border-gray-200 px-2.5 py-1.5 text-xs font-medium text-gray-600 transition-colors hover:border-indigo-300 hover:text-indigo-600 dark:border-gray-700 dark:text-gray-400"
                aria-label="Copy cover letter to clipboard"
              >
                {copied ? <CheckCheck size={12} className="text-green-500" /> : <Copy size={12} />}
                {copied ? "Copied!" : "Copy"}
              </button>
              <button
                type="button"
                onClick={generate}
                disabled={isGenerating}
                className="flex items-center gap-1.5 rounded-lg border border-gray-200 px-2.5 py-1.5 text-xs font-medium text-gray-600 transition-colors hover:border-gray-400 dark:border-gray-700 dark:text-gray-400 disabled:opacity-50"
                aria-label="Regenerate cover letter"
              >
                <RefreshCw size={12} className={isGenerating ? "animate-spin" : ""} />
                Regenerate
              </button>
            </div>
          )}
        </header>

        <div className="flex-1 overflow-y-auto">
          {isGenerating && !output ? (
            <GeneratingSkeleton />
          ) : output ? (
            <div className="whitespace-pre-wrap text-sm leading-relaxed text-gray-800 dark:text-gray-200">
              {output}
            </div>
          ) : (
            <div className="flex h-full min-h-[300px] flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed border-gray-200 dark:border-gray-700">
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-gray-100 dark:bg-gray-800">
                <Sparkles size={22} className="text-gray-300 dark:text-gray-600" />
              </div>
              <p className="text-sm font-medium text-gray-400 dark:text-gray-500">
                Your cover letter will appear here
              </p>
              <p className="text-xs text-gray-300 dark:text-gray-600">
                Fill in the form and click Generate
              </p>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
