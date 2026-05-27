"use client";

/**
 * Resume Management Page
 *
 * Lets users view, manage, and analyse their resumes against job postings.
 *
 * Sections:
 * 1. Page header — "My Resumes" + "Upload Resume" button
 * 2. Resume cards — name, version, ATS score badge, active indicator, actions
 * 3. Empty state — shown when no resumes exist
 * 4. ATS Analysis panel — select resume + job → score, keywords, suggestions
 * 5. Resume content preview area
 */

import React, { useState, useEffect, useCallback } from "react";
import {
  FileText,
  Upload,
  Star,
  Trash2,
  Zap,
  ChevronDown,
  ChevronUp,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Eye,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";

// ---------------------------------------------------------------------------
// Types (mirrors Prisma Resume model)
// ---------------------------------------------------------------------------

interface Resume {
  id: string;
  name: string;
  content: string;
  version: number;
  isActive: boolean;
  atsScore: number | null;
  fileType: string | null;
  createdAt: string;
  updatedAt: string;
}

interface ATSResult {
  score: number;
  missingKeywords: string[];
  matchedKeywords: string[];
  suggestions: string[];
  optimizedSections: Record<string, string>;
  keywordDensity: number;
  readabilityScore: number;
  cached?: boolean;
}

interface JobOption {
  id: string;
  title: string;
  companyName: string;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function scoreColour(score: number): string {
  if (score >= 80) return "bg-emerald-100 text-emerald-800";
  if (score >= 60) return "bg-yellow-100 text-yellow-800";
  if (score >= 40) return "bg-orange-100 text-orange-800";
  return "bg-red-100 text-red-800";
}

function scoreLabel(score: number): string {
  if (score >= 80) return "Excellent";
  if (score >= 60) return "Good";
  if (score >= 40) return "Fair";
  return "Poor";
}

// ---------------------------------------------------------------------------
// Sub-components
// ---------------------------------------------------------------------------

function EmptyState({ onUpload }: { onUpload: () => void }) {
  return (
    <div className="flex flex-col items-center justify-center py-20 px-4 text-center">
      <div className="w-16 h-16 rounded-full bg-slate-100 flex items-center justify-center mb-4">
        <FileText className="w-8 h-8 text-slate-400" />
      </div>
      <h3 className="text-lg font-semibold text-slate-800 mb-2">No resumes yet</h3>
      <p className="text-slate-500 mb-6 max-w-sm">
        Upload your resume to start matching against jobs and get your ATS compatibility score.
      </p>
      <button
        onClick={onUpload}
        className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700 transition-colors"
      >
        <Upload className="w-4 h-4" />
        Upload Your First Resume
      </button>
    </div>
  );
}

function ResumeCard({
  resume,
  onAnalyze,
  onSetActive,
  onDelete,
  onPreview,
}: {
  resume: Resume;
  onAnalyze: (id: string) => void;
  onSetActive: (id: string) => void;
  onDelete: (id: string) => void;
  onPreview: (resume: Resume) => void;
}) {
  return (
    <div
      className={cn(
        "relative rounded-xl border bg-white p-5 shadow-sm transition-shadow hover:shadow-md",
        resume.isActive ? "border-indigo-300 ring-1 ring-indigo-200" : "border-slate-200",
      )}
    >
      {resume.isActive && (
        <span className="absolute top-3 right-3 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-700 text-xs font-medium">
          <CheckCircle2 className="w-3 h-3" />
          Active
        </span>
      )}

      <div className="flex items-start gap-3 mb-3">
        <div className="w-9 h-9 rounded-lg bg-indigo-50 flex items-center justify-center flex-shrink-0">
          <FileText className="w-5 h-5 text-indigo-600" />
        </div>
        <div className="min-w-0">
          <h3 className="font-semibold text-slate-800 truncate">{resume.name}</h3>
          <p className="text-xs text-slate-500 mt-0.5">
            v{resume.version}
            {resume.fileType && ` · ${resume.fileType.toUpperCase()}`}
            {" · "}Updated{" "}
            {new Date(resume.updatedAt).toLocaleDateString("en-AU", {
              day: "numeric",
              month: "short",
              year: "numeric",
            })}
          </p>
        </div>
      </div>

      {resume.atsScore !== null && (
        <div className="mb-3">
          <div className="flex items-center justify-between mb-1">
            <span className="text-xs text-slate-500">ATS Score</span>
            <span
              className={cn(
                "text-xs font-semibold px-2 py-0.5 rounded-full",
                scoreColour(resume.atsScore),
              )}
            >
              {resume.atsScore}% · {scoreLabel(resume.atsScore)}
            </span>
          </div>
          <div className="w-full h-1.5 rounded-full bg-slate-100">
            <div
              className={cn(
                "h-1.5 rounded-full transition-all",
                resume.atsScore >= 80
                  ? "bg-emerald-500"
                  : resume.atsScore >= 60
                  ? "bg-yellow-500"
                  : resume.atsScore >= 40
                  ? "bg-orange-500"
                  : "bg-red-500",
              )}
              style={{ width: `${resume.atsScore}%` }}
            />
          </div>
        </div>
      )}

      <div className="flex flex-wrap gap-2 pt-1">
        <button
          onClick={() => onAnalyze(resume.id)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-50 text-indigo-700 text-xs font-medium hover:bg-indigo-100 transition-colors"
        >
          <Zap className="w-3 h-3" />
          Analyse
        </button>
        <button
          onClick={() => onPreview(resume)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-50 text-slate-600 text-xs font-medium hover:bg-slate-100 transition-colors"
        >
          <Eye className="w-3 h-3" />
          Preview
        </button>
        {!resume.isActive && (
          <button
            onClick={() => onSetActive(resume.id)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-50 text-slate-600 text-xs font-medium hover:bg-slate-100 transition-colors"
          >
            <Star className="w-3 h-3" />
            Set Active
          </button>
        )}
        <button
          onClick={() => onDelete(resume.id)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-50 text-red-600 text-xs font-medium hover:bg-red-100 transition-colors ml-auto"
        >
          <Trash2 className="w-3 h-3" />
          Delete
        </button>
      </div>
    </div>
  );
}

function ATSPanel({
  resumes,
  jobs,
  onClose,
  selectedResumeId,
}: {
  resumes: Resume[];
  jobs: JobOption[];
  onClose: () => void;
  selectedResumeId?: string;
}) {
  const [resumeId, setResumeId] = useState(selectedResumeId ?? "");
  const [jobId, setJobId] = useState("");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<ATSResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showMissing, setShowMissing] = useState(true);
  const [showSuggestions, setShowSuggestions] = useState(true);

  const runAnalysis = async () => {
    if (!resumeId || !jobId) return;
    setLoading(true);
    setError(null);
    setResult(null);

    try {
      const res = await fetch(`/api/resume/${resumeId}/analyze`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jobId }),
      });
      const json = await res.json();
      if (!json.success) throw new Error(json.error ?? "Analysis failed");
      setResult(json.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Analysis failed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="rounded-xl border border-indigo-200 bg-indigo-50/40 p-6">
      <div className="flex items-center justify-between mb-5">
        <h2 className="text-base font-semibold text-slate-800 flex items-center gap-2">
          <Zap className="w-4 h-4 text-indigo-600" />
          ATS Analysis
        </h2>
        <button onClick={onClose} className="p-1 rounded hover:bg-slate-100 text-slate-400 hover:text-slate-600 transition-colors">
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-4">
        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">Resume</label>
          <select
            value={resumeId}
            onChange={(e) => setResumeId(e.target.value)}
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-400"
          >
            <option value="">Select a resume…</option>
            {resumes.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name} (v{r.version})
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">Job</label>
          <select
            value={jobId}
            onChange={(e) => setJobId(e.target.value)}
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-400"
          >
            <option value="">Select a job…</option>
            {jobs.map((j) => (
              <option key={j.id} value={j.id}>
                {j.title} — {j.companyName}
              </option>
            ))}
          </select>
        </div>
      </div>

      <button
        onClick={runAnalysis}
        disabled={!resumeId || !jobId || loading}
        className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2 rounded-lg bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
      >
        {loading ? (
          <>
            <Loader2 className="w-4 h-4 animate-spin" />
            Analysing…
          </>
        ) : (
          <>
            <Zap className="w-4 h-4" />
            Run Analysis
          </>
        )}
      </button>

      {error && (
        <div className="mt-4 flex items-center gap-2 rounded-lg bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">
          <AlertCircle className="w-4 h-4 flex-shrink-0" />
          {error}
        </div>
      )}

      {result && (
        <div className="mt-5 space-y-4">
          {/* Score */}
          <div className="flex items-center gap-4 p-4 rounded-xl bg-white border border-slate-200">
            <div className={cn("w-16 h-16 rounded-full flex items-center justify-center text-xl font-bold flex-shrink-0", scoreColour(result.score))}>
              {result.score}
            </div>
            <div>
              <p className="font-semibold text-slate-800">ATS Score: {scoreLabel(result.score)}</p>
              <p className="text-sm text-slate-500">
                {result.matchedKeywords.length} keywords matched ·{" "}
                {result.missingKeywords.length} missing
                {result.cached && " · Cached"}
              </p>
              <div className="flex gap-4 mt-1 text-xs text-slate-400">
                <span>Density: {result.keywordDensity}%</span>
                <span>Readability: {result.readabilityScore}/100</span>
              </div>
            </div>
          </div>

          {/* Matched keywords */}
          {result.matchedKeywords.length > 0 && (
            <div>
              <p className="text-xs font-semibold text-emerald-700 mb-2 uppercase tracking-wide">
                Matched Keywords ({result.matchedKeywords.length})
              </p>
              <div className="flex flex-wrap gap-1.5">
                {result.matchedKeywords.map((kw) => (
                  <span key={kw} className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-xs">
                    {kw}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Missing keywords */}
          {result.missingKeywords.length > 0 && (
            <div>
              <button
                onClick={() => setShowMissing((v) => !v)}
                className="flex items-center gap-1 text-xs font-semibold text-red-700 uppercase tracking-wide mb-2"
              >
                Missing Keywords ({result.missingKeywords.length})
                {showMissing ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
              </button>
              {showMissing && (
                <div className="flex flex-wrap gap-1.5">
                  {result.missingKeywords.map((kw) => (
                    <span key={kw} className="px-2 py-0.5 rounded-full bg-red-100 text-red-800 text-xs">
                      {kw}
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Suggestions */}
          {result.suggestions.length > 0 && (
            <div>
              <button
                onClick={() => setShowSuggestions((v) => !v)}
                className="flex items-center gap-1 text-xs font-semibold text-indigo-700 uppercase tracking-wide mb-2"
              >
                Suggestions ({result.suggestions.length})
                {showSuggestions ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
              </button>
              {showSuggestions && (
                <ul className="space-y-2">
                  {result.suggestions.map((s, i) => (
                    <li key={i} className="flex items-start gap-2 text-sm text-slate-700">
                      <span className="mt-0.5 w-5 h-5 rounded-full bg-indigo-100 text-indigo-700 text-xs flex items-center justify-center flex-shrink-0 font-medium">
                        {i + 1}
                      </span>
                      {s}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function ResumePreviewModal({
  resume,
  onClose,
}: {
  resume: Resume;
  onClose: () => void;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
      <div className="w-full max-w-3xl max-h-[90vh] bg-white rounded-2xl shadow-2xl flex flex-col">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <div>
            <h2 className="font-semibold text-slate-800">{resume.name}</h2>
            <p className="text-xs text-slate-500">Version {resume.version}</p>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-600 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="flex-1 overflow-auto p-6">
          <pre className="whitespace-pre-wrap text-sm text-slate-700 font-mono leading-relaxed">
            {resume.content}
          </pre>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

export default function ResumePage() {
  const [resumes, setResumes] = useState<Resume[]>([]);
  const [jobs, setJobs] = useState<JobOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [showATSPanel, setShowATSPanel] = useState(false);
  const [selectedResumeId, setSelectedResumeId] = useState<string | undefined>();
  const [previewResume, setPreviewResume] = useState<Resume | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  // Derive userId from a real session in production
  // TODO: replace with useSession() from NextAuth or equivalent
  const userId = "placeholder-user-id";

  const fetchResumes = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/resume", {
        headers: { "x-user-id": userId },
      });
      const json = await res.json();
      if (json.success) setResumes(json.data);
    } catch {
      // silently fail — UI shows empty state
    } finally {
      setLoading(false);
    }
  }, [userId]);

  const fetchJobs = useCallback(async () => {
    try {
      const res = await fetch("/api/jobs?pageSize=50");
      const json = await res.json();
      if (json.success) setJobs(json.data?.jobs ?? []);
    } catch {
      // silently fail
    }
  }, []);

  useEffect(() => {
    fetchResumes();
    fetchJobs();
  }, [fetchResumes, fetchJobs]);

  const handleAnalyze = (resumeId: string) => {
    setSelectedResumeId(resumeId);
    setShowATSPanel(true);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleSetActive = async (resumeId: string) => {
    try {
      await fetch(`/api/resume/${resumeId}/activate`, {
        method: "POST",
        headers: { "x-user-id": userId },
      });
      await fetchResumes();
    } catch {
      // TODO: toast error
    }
  };

  const handleDelete = async (resumeId: string) => {
    if (!confirm("Are you sure you want to delete this resume? This action cannot be undone.")) return;
    setDeletingId(resumeId);
    try {
      await fetch(`/api/resume/${resumeId}`, {
        method: "DELETE",
        headers: { "x-user-id": userId },
      });
      setResumes((prev) => prev.filter((r) => r.id !== resumeId));
    } catch {
      // TODO: toast error
    } finally {
      setDeletingId(null);
    }
  };

  const handleUpload = () => {
    // TODO: open upload modal / drawer
    alert("Upload modal coming soon.");
  };

  return (
    <div className="min-h-screen bg-slate-50">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8">

        {/* Page header */}
        <div className="flex items-center justify-between mb-8">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">My Resumes</h1>
            <p className="text-sm text-slate-500 mt-1">
              Manage your resumes and check ATS compatibility for specific jobs.
            </p>
          </div>
          <button
            onClick={handleUpload}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700 transition-colors shadow-sm"
          >
            <Upload className="w-4 h-4" />
            Upload Resume
          </button>
        </div>

        {/* ATS Analysis Panel */}
        {showATSPanel && (
          <div className="mb-8">
            <ATSPanel
              resumes={resumes}
              jobs={jobs}
              selectedResumeId={selectedResumeId}
              onClose={() => setShowATSPanel(false)}
            />
          </div>
        )}

        {/* Resume cards or empty state */}
        {loading ? (
          <div className="flex items-center justify-center py-20">
            <Loader2 className="w-8 h-8 animate-spin text-indigo-400" />
          </div>
        ) : resumes.length === 0 ? (
          <EmptyState onUpload={handleUpload} />
        ) : (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {resumes.map((resume) => (
                <div
                  key={resume.id}
                  className={cn(deletingId === resume.id && "opacity-50 pointer-events-none")}
                >
                  <ResumeCard
                    resume={resume}
                    onAnalyze={handleAnalyze}
                    onSetActive={handleSetActive}
                    onDelete={handleDelete}
                    onPreview={(r) => setPreviewResume(r)}
                  />
                </div>
              ))}
            </div>

            {!showATSPanel && (
              <div className="mt-8 text-center">
                <button
                  onClick={() => setShowATSPanel(true)}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg border border-indigo-200 text-indigo-700 text-sm font-medium hover:bg-indigo-50 transition-colors"
                >
                  <Zap className="w-4 h-4" />
                  Open ATS Analysis Panel
                </button>
              </div>
            )}
          </>
        )}
      </div>

      {/* Resume preview modal */}
      {previewResume && (
        <ResumePreviewModal
          resume={previewResume}
          onClose={() => setPreviewResume(null)}
        />
      )}
    </div>
  );
}
