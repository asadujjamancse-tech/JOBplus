"use client";

import React, { useState, useEffect, useCallback, useTransition } from "react";
import {
  Search,
  SlidersHorizontal,
  ChevronLeft,
  ChevronRight,
  AlertCircle,
} from "lucide-react";
import JobCard from "@/components/jobs/JobCard";
import { JobCardSkeleton } from "@/components/ui/LoadingSkeleton";
import EmptyState from "@/components/ui/EmptyState";
import type { Job, JobSearchResult } from "@/types/jobs";
import { cn } from "@/lib/utils";

// ─── Constants ────────────────────────────────────────────────────────────────

const SOURCES = ["All", "SEEK", "Indeed", "Jora", "LinkedIn", "Glassdoor"];
const SORT_OPTIONS = [
  { value: "newest", label: "Newest First" },
  { value: "relevant", label: "Most Relevant" },
  { value: "salary", label: "Highest Salary" },
] as const;
type SortOption = (typeof SORT_OPTIONS)[number]["value"];

const PAGE_SIZE = 12;

// ─── Helpers ──────────────────────────────────────────────────────────────────

function buildQueryString(params: Record<string, string | number | undefined>) {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== "") sp.set(k, String(v));
  }
  return sp.toString();
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function JobsPage() {
  const [query, setQuery] = useState("");
  const [inputValue, setInputValue] = useState("");
  const [source, setSource] = useState("All");
  const [sort, setSort] = useState<SortOption>("newest");
  const [page, setPage] = useState(1);
  const [savedJobs, setSavedJobs] = useState<Set<string>>(new Set());

  const [result, setResult] = useState<JobSearchResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const fetchJobs = useCallback(async () => {
    setLoading(true);
    setError(null);

    const qs = buildQueryString({
      query: query || undefined,
      source: source !== "All" ? source : undefined,
      sort,
      page,
      pageSize: PAGE_SIZE,
    });

    try {
      const res = await fetch(`/api/jobs?${qs}`);
      if (!res.ok) throw new Error(`Request failed: ${res.status}`);
      const data: JobSearchResult = await res.json();
      setResult(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load jobs");
    } finally {
      setLoading(false);
    }
  }, [query, source, sort, page]);

  useEffect(() => {
    fetchJobs();
  }, [fetchJobs]);

  function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    startTransition(() => {
      setQuery(inputValue);
      setPage(1);
    });
  }

  function handleSourceChange(s: string) {
    startTransition(() => {
      setSource(s);
      setPage(1);
    });
  }

  function handleSortChange(s: SortOption) {
    startTransition(() => {
      setSort(s);
      setPage(1);
    });
  }

  function handleSave(id: string) {
    setSavedJobs((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  const jobs: Job[] = result?.jobs ?? [];
  const total = result?.total ?? 0;
  const totalPages = Math.ceil(total / PAGE_SIZE);
  const showSkeleton = loading || isPending;

  // Visible page numbers
  function pageNumbers() {
    const delta = 2;
    const range: number[] = [];
    const rangeWithDots: (number | "…")[] = [];
    for (
      let i = Math.max(2, page - delta);
      i <= Math.min(totalPages - 1, page + delta);
      i++
    ) {
      range.push(i);
    }
    if (totalPages <= 1) return [1];
    rangeWithDots.push(1);
    if (range[0] > 2) rangeWithDots.push("…");
    rangeWithDots.push(...range);
    if (range[range.length - 1] < totalPages - 1) rangeWithDots.push("…");
    if (totalPages > 1) rangeWithDots.push(totalPages);
    return rangeWithDots;
  }

  return (
    <div className="flex flex-col gap-6 p-4 sm:p-6">
      {/* ── Page header ─────────────────────────────────────────────────────── */}
      <div>
        <h1 className="text-2xl font-bold text-gray-900 dark:text-white">Find Jobs</h1>
        <p className="mt-0.5 text-sm text-gray-500 dark:text-gray-400">
          Discover opportunities across Australia's top job boards
        </p>
      </div>

      {/* ── Search bar ──────────────────────────────────────────────────────── */}
      <form onSubmit={handleSearch} className="flex gap-3">
        <div className="relative flex-1">
          <Search
            size={16}
            className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400"
          />
          <input
            type="text"
            value={inputValue}
            onChange={(e) => setInputValue(e.target.value)}
            placeholder="Job title, company, or keyword…"
            className="w-full rounded-xl border border-gray-200 bg-white py-2.5 pl-10 pr-4 text-sm text-gray-900 placeholder-gray-400 shadow-sm transition-colors focus:border-indigo-300 focus:outline-none focus:ring-2 focus:ring-indigo-100 dark:border-gray-700 dark:bg-gray-900 dark:text-white dark:placeholder-gray-500"
          />
        </div>
        <button
          type="submit"
          className="flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-indigo-700 active:scale-95"
        >
          <Search size={15} />
          Search
        </button>
        <button
          type="button"
          className="flex items-center gap-2 rounded-xl border border-gray-200 bg-white px-4 py-2.5 text-sm font-medium text-gray-600 shadow-sm transition-colors hover:bg-gray-50 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300"
        >
          <SlidersHorizontal size={15} />
          Filters
        </button>
      </form>

      {/* ── Source filter pills ─────────────────────────────────────────────── */}
      <div className="flex flex-wrap gap-2">
        {SOURCES.map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => handleSourceChange(s)}
            className={cn(
              "rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors",
              source === s
                ? "bg-indigo-600 text-white shadow-sm"
                : "border border-gray-200 bg-white text-gray-600 hover:border-indigo-300 hover:text-indigo-600 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300"
            )}
          >
            {s}
          </button>
        ))}
      </div>

      {/* ── Results header ──────────────────────────────────────────────────── */}
      <div className="flex items-center justify-between gap-4">
        <p className="text-sm text-gray-500 dark:text-gray-400">
          {showSkeleton ? (
            <span className="animate-pulse">Loading…</span>
          ) : (
            <>
              <span className="font-semibold text-gray-900 dark:text-white">
                {total.toLocaleString()}
              </span>{" "}
              jobs found
              {query && (
                <>
                  {" "}for <span className="font-medium">"{query}"</span>
                </>
              )}
            </>
          )}
        </p>

        <div className="flex items-center gap-2">
          <span className="text-xs text-gray-400">Sort:</span>
          <select
            value={sort}
            onChange={(e) => handleSortChange(e.target.value as SortOption)}
            className="rounded-lg border border-gray-200 bg-white px-2.5 py-1.5 text-xs font-medium text-gray-700 shadow-sm focus:border-indigo-300 focus:outline-none dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300"
          >
            {SORT_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* ── Error state ─────────────────────────────────────────────────────── */}
      {error && (
        <div className="flex items-center gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-800 dark:bg-red-900/20 dark:text-red-400">
          <AlertCircle size={16} className="shrink-0" />
          <span>{error}</span>
          <button
            onClick={fetchJobs}
            className="ml-auto text-xs font-semibold underline hover:no-underline"
          >
            Retry
          </button>
        </div>
      )}

      {/* ── Job grid ────────────────────────────────────────────────────────── */}
      {showSkeleton ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {Array.from({ length: 6 }).map((_, i) => (
            <JobCardSkeleton key={i} />
          ))}
        </div>
      ) : !error && jobs.length === 0 ? (
        <EmptyState
          icon={Search}
          title="No jobs found"
          description={
            query
              ? `No results for "${query}". Try adjusting your search terms or filters.`
              : "No jobs available right now. Check back soon or try a different source."
          }
          action={{ label: "Clear search", href: "/jobs" }}
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {jobs.map((job) => (
            <JobCard
              key={job.id}
              job={job}
              isSaved={savedJobs.has(job.id)}
              onSave={handleSave}
              onAnalyze={(id) => {
                // TODO: open ATS analyzer panel
                console.log("Analyze", id);
              }}
            />
          ))}
        </div>
      )}

      {/* ── Pagination ──────────────────────────────────────────────────────── */}
      {!showSkeleton && totalPages > 1 && (
        <nav
          aria-label="Pagination"
          className="flex items-center justify-center gap-1"
        >
          <button
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            disabled={page === 1}
            className="flex items-center gap-1 rounded-lg border border-gray-200 px-3 py-2 text-sm font-medium text-gray-600 transition-colors hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-gray-700 dark:text-gray-400 dark:hover:bg-gray-800"
          >
            <ChevronLeft size={14} />
            Previous
          </button>

          {pageNumbers().map((p, i) =>
            p === "…" ? (
              <span key={`dots-${i}`} className="px-2 text-gray-400">
                …
              </span>
            ) : (
              <button
                key={p}
                onClick={() => setPage(p as number)}
                className={cn(
                  "flex h-9 w-9 items-center justify-center rounded-lg text-sm font-medium transition-colors",
                  page === p
                    ? "bg-indigo-600 text-white shadow-sm"
                    : "border border-gray-200 text-gray-600 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-400 dark:hover:bg-gray-800"
                )}
              >
                {p}
              </button>
            )
          )}

          <button
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            disabled={page === totalPages}
            className="flex items-center gap-1 rounded-lg border border-gray-200 px-3 py-2 text-sm font-medium text-gray-600 transition-colors hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-gray-700 dark:text-gray-400 dark:hover:bg-gray-800"
          >
            Next
            <ChevronRight size={14} />
          </button>
        </nav>
      )}
    </div>
  );
}
