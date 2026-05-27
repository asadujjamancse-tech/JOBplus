/**
 * SourceFilter — multi-select job board source filter pills.
 *
 * Renders a row of clickable pill buttons for each job board source
 * (SEEK, Indeed, Jora, LinkedIn, Glassdoor, CareerOne) plus an "All
 * Sources" option. Supports multi-select; selecting "All" clears the
 * individual selections.
 */

"use client";

import React from "react";

// ─── Types ────────────────────────────────────────────────────────────────────

interface SourceFilterProps {
  /** Currently selected source names. Empty array means "all". */
  selected: string[];
  /** Called with the new selection when a pill is toggled. */
  onChange: (sources: string[]) => void;
}

// ─── Constants ────────────────────────────────────────────────────────────────

/** Ordered list of job boards with their display colour classes. */
const SOURCES: { name: string; activeClass: string }[] = [
  { name: "SEEK", activeClass: "bg-blue-600 text-white border-blue-600" },
  { name: "Indeed", activeClass: "bg-violet-600 text-white border-violet-600" },
  { name: "Jora", activeClass: "bg-orange-500 text-white border-orange-500" },
  { name: "LinkedIn", activeClass: "bg-sky-600 text-white border-sky-600" },
  { name: "Glassdoor", activeClass: "bg-green-600 text-white border-green-600" },
  { name: "CareerOne", activeClass: "bg-rose-600 text-white border-rose-600" },
];

// ─── Component ────────────────────────────────────────────────────────────────

export default function SourceFilter({ selected, onChange }: SourceFilterProps) {
  const allSelected = selected.length === 0;

  /** Toggles a single source; selecting it again deselects it. */
  function toggleSource(name: string) {
    if (selected.includes(name)) {
      // Deselect: if only one was selected, revert to "all"
      const next = selected.filter((s) => s !== name);
      onChange(next);
    } else {
      onChange([...selected, name]);
    }
  }

  /** Pressing "All Sources" clears individual selections. */
  function selectAll() {
    onChange([]);
  }

  return (
    <div
      className="flex flex-wrap items-center gap-2"
      role="group"
      aria-label="Filter by job board source"
    >
      {/* All Sources pill */}
      <button
        type="button"
        onClick={selectAll}
        aria-pressed={allSelected}
        className={`rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 ${
          allSelected
            ? "border-indigo-600 bg-indigo-600 text-white"
            : "border-gray-200 bg-white text-gray-600 hover:border-gray-400 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-300 dark:hover:border-gray-500"
        }`}
      >
        All Sources
      </button>

      {/* Per-source pills */}
      {SOURCES.map(({ name, activeClass }) => {
        const isActive = selected.includes(name);
        return (
          <button
            key={name}
            type="button"
            onClick={() => toggleSource(name)}
            aria-pressed={isActive}
            className={`rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 ${
              isActive
                ? activeClass
                : "border-gray-200 bg-white text-gray-600 hover:border-gray-400 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-300 dark:hover:border-gray-500"
            }`}
          >
            {name}
          </button>
        );
      })}
    </div>
  );
}
