/**
 * JobSearchBar — search form for filtering job listings.
 *
 * Provides keyword input, AU city location suggestions, remote toggle,
 * job-type selector, and a search button with loading state.
 * Supports keyboard shortcut Cmd+K (Mac) / Ctrl+K (Win) to focus.
 */

"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { Search, MapPin, Wifi, ChevronDown, Loader2 } from "lucide-react";
import type { JobFilters, JobType } from "@/types/jobs";

// ─── Types ────────────────────────────────────────────────────────────────────

interface JobSearchBarProps {
  /** Called when the user submits the search form. */
  onSearch: (filters: JobFilters) => void;
  /** Disables the search button and shows a spinner when true. */
  isLoading?: boolean;
  /** Pre-populate fields with existing filter values. */
  defaultValues?: Partial<JobFilters>;
}

// ─── Constants ────────────────────────────────────────────────────────────────

/** Major Australian cities for the location suggestion dropdown. */
const AU_CITIES = [
  "Sydney, NSW",
  "Melbourne, VIC",
  "Brisbane, QLD",
  "Perth, WA",
  "Adelaide, SA",
  "Canberra, ACT",
  "Hobart, TAS",
  "Darwin, NT",
  "Gold Coast, QLD",
  "Newcastle, NSW",
  "Wollongong, NSW",
  "Geelong, VIC",
];

const JOB_TYPES: { value: JobType; label: string }[] = [
  { value: "FULL_TIME", label: "Full-time" },
  { value: "PART_TIME", label: "Part-time" },
  { value: "CONTRACT", label: "Contract" },
  { value: "CASUAL", label: "Casual" },
  { value: "INTERNSHIP", label: "Internship" },
  { value: "FREELANCE", label: "Freelance" },
];

// ─── Component ────────────────────────────────────────────────────────────────

export default function JobSearchBar({
  onSearch,
  isLoading = false,
  defaultValues = {},
}: JobSearchBarProps) {
  const [query, setQuery] = useState(defaultValues.query ?? "");
  const [location, setLocation] = useState(defaultValues.location ?? "");
  const [remote, setRemote] = useState(defaultValues.remote ?? false);
  const [jobType, setJobType] = useState<JobType | "">(defaultValues.jobType ?? "");
  const [locationSuggestions, setLocationSuggestions] = useState<string[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);

  const keywordRef = useRef<HTMLInputElement>(null);
  const locationRef = useRef<HTMLInputElement>(null);
  const suggestionsRef = useRef<HTMLUListElement>(null);

  // ── Keyboard shortcut: Cmd+K / Ctrl+K focuses the keyword input ───────────
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key === "k") {
        e.preventDefault();
        keywordRef.current?.focus();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  // ── Filter city suggestions as the user types ──────────────────────────────
  const handleLocationChange = useCallback((value: string) => {
    setLocation(value);
    if (value.trim().length < 2) {
      setLocationSuggestions([]);
      setShowSuggestions(false);
      return;
    }
    const matches = AU_CITIES.filter((city) =>
      city.toLowerCase().includes(value.toLowerCase())
    );
    setLocationSuggestions(matches);
    setShowSuggestions(matches.length > 0);
  }, []);

  function selectSuggestion(city: string) {
    setLocation(city);
    setShowSuggestions(false);
    locationRef.current?.blur();
  }

  // ── Submit ─────────────────────────────────────────────────────────────────
  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const filters: JobFilters = {
      ...(query.trim() && { query: query.trim() }),
      ...(location.trim() && { location: location.trim() }),
      ...(remote && { remote: true }),
      ...(jobType && { jobType }),
    };
    onSearch(filters);
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="flex flex-col gap-3 rounded-2xl border border-gray-200 bg-white p-4 shadow-sm dark:border-gray-700 dark:bg-gray-900 md:flex-row md:items-end"
      role="search"
      aria-label="Job search form"
    >
      {/* ── Keyword input ────────────────────────────────────────────────── */}
      <div className="flex flex-1 flex-col gap-1">
        <label
          htmlFor="job-keyword"
          className="text-xs font-medium text-gray-500 dark:text-gray-400"
        >
          Job title, skills or keywords
        </label>
        <div className="relative flex items-center">
          <Search
            size={15}
            className="pointer-events-none absolute left-3 text-gray-400"
          />
          <input
            ref={keywordRef}
            id="job-keyword"
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="e.g. Software Engineer, React…"
            className="w-full rounded-lg border border-gray-200 bg-gray-50 py-2.5 pl-9 pr-3 text-sm text-gray-800 placeholder-gray-400 outline-none transition focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-100"
          />
          {/* Keyboard hint badge */}
          <kbd className="pointer-events-none absolute right-2.5 hidden rounded border border-gray-200 bg-white px-1.5 py-0.5 text-[10px] text-gray-400 md:block dark:border-gray-700 dark:bg-gray-800">
            ⌘K
          </kbd>
        </div>
      </div>

      {/* ── Location input ───────────────────────────────────────────────── */}
      <div className="relative flex flex-1 flex-col gap-1">
        <label
          htmlFor="job-location"
          className="text-xs font-medium text-gray-500 dark:text-gray-400"
        >
          Location
        </label>
        <div className="relative flex items-center">
          <MapPin
            size={15}
            className="pointer-events-none absolute left-3 text-gray-400"
          />
          <input
            ref={locationRef}
            id="job-location"
            type="text"
            value={location}
            onChange={(e) => handleLocationChange(e.target.value)}
            onFocus={() => locationSuggestions.length > 0 && setShowSuggestions(true)}
            onBlur={() => setTimeout(() => setShowSuggestions(false), 150)}
            placeholder="e.g. Sydney, NSW"
            autoComplete="off"
            className="w-full rounded-lg border border-gray-200 bg-gray-50 py-2.5 pl-9 pr-3 text-sm text-gray-800 placeholder-gray-400 outline-none transition focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-100"
          />
        </div>

        {/* City suggestions dropdown */}
        {showSuggestions && (
          <ul
            ref={suggestionsRef}
            className="absolute left-0 top-full z-30 mt-1 w-full rounded-lg border border-gray-200 bg-white shadow-lg dark:border-gray-700 dark:bg-gray-800"
            role="listbox"
            aria-label="Location suggestions"
          >
            {locationSuggestions.map((city) => (
              <li
                key={city}
                role="option"
                aria-selected={location === city}
                onMouseDown={() => selectSuggestion(city)}
                className="cursor-pointer px-4 py-2 text-sm text-gray-700 hover:bg-indigo-50 hover:text-indigo-700 dark:text-gray-300 dark:hover:bg-indigo-900/30"
              >
                {city}
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* ── Job type select ──────────────────────────────────────────────── */}
      <div className="flex flex-col gap-1">
        <label
          htmlFor="job-type"
          className="text-xs font-medium text-gray-500 dark:text-gray-400"
        >
          Job type
        </label>
        <div className="relative flex items-center">
          <select
            id="job-type"
            value={jobType}
            onChange={(e) => setJobType(e.target.value as JobType | "")}
            className="w-full appearance-none rounded-lg border border-gray-200 bg-gray-50 py-2.5 pl-3 pr-8 text-sm text-gray-800 outline-none transition focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-100"
          >
            <option value="">Any type</option>
            {JOB_TYPES.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </select>
          <ChevronDown
            size={14}
            className="pointer-events-none absolute right-2 text-gray-400"
          />
        </div>
      </div>

      {/* ── Remote toggle ────────────────────────────────────────────────── */}
      <div className="flex flex-col gap-1">
        <span className="text-xs font-medium text-gray-500 dark:text-gray-400">
          Remote only
        </span>
        <button
          type="button"
          role="switch"
          aria-checked={remote}
          onClick={() => setRemote((v) => !v)}
          className={`flex h-[42px] items-center gap-2 rounded-lg border px-3 text-sm font-medium transition-colors ${
            remote
              ? "border-teal-300 bg-teal-50 text-teal-700 dark:bg-teal-900/30 dark:text-teal-400"
              : "border-gray-200 bg-gray-50 text-gray-600 hover:border-gray-300 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-400"
          }`}
        >
          <Wifi size={14} />
          Remote
        </button>
      </div>

      {/* ── Search button ────────────────────────────────────────────────── */}
      <button
        type="submit"
        disabled={isLoading}
        className="flex h-[42px] items-center gap-2 rounded-lg bg-indigo-600 px-6 font-semibold text-sm text-white transition-colors hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60 active:scale-95"
        aria-label="Search jobs"
      >
        {isLoading ? (
          <>
            <Loader2 size={15} className="animate-spin" />
            Searching…
          </>
        ) : (
          <>
            <Search size={15} />
            Search
          </>
        )}
      </button>
    </form>
  );
}
