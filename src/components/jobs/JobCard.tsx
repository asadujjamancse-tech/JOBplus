"use client";

/**
 * JobCard — displays a single job listing in a rich card format.
 *
 * Shows job title, company, location, salary, skills, source badge,
 * status indicator, and action buttons (Apply, Save, ATS Score).
 * Apply button is disabled with tooltip when job status is not ACTIVE.
 */

import React, { useState } from "react";
import {
  MapPin,
  Briefcase,
  DollarSign,
  Clock,
  Wifi,
  Bookmark,
  BookmarkCheck,
  ExternalLink,
  BarChart2,
  AlertCircle,
} from "lucide-react";
import { motion } from "framer-motion";
import { formatDistanceToNow } from "date-fns";
import type { Job } from "@/types/jobs";
import { cn } from "@/lib/utils";

// ─── Types ────────────────────────────────────────────────────────────────────

interface JobCardProps {
  job: Job;
  onSave?: (id: string) => void;
  onAnalyze?: (id: string) => void;
  isSaved?: boolean;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

const SOURCE_STYLES: Record<string, { bg: string; text: string; dot: string }> = {
  SEEK:       { bg: "bg-green-100 dark:bg-green-900/30",  text: "text-green-700 dark:text-green-400",  dot: "bg-green-500"  },
  Indeed:     { bg: "bg-blue-100 dark:bg-blue-900/30",   text: "text-blue-700 dark:text-blue-400",   dot: "bg-blue-500"   },
  Jora:       { bg: "bg-orange-100 dark:bg-orange-900/30", text: "text-orange-700 dark:text-orange-400", dot: "bg-orange-500" },
  LinkedIn:   { bg: "bg-sky-100 dark:bg-sky-900/30",     text: "text-sky-700 dark:text-sky-400",     dot: "bg-sky-500"    },
  Glassdoor:  { bg: "bg-teal-100 dark:bg-teal-900/30",   text: "text-teal-700 dark:text-teal-400",   dot: "bg-teal-500"   },
  CareerOne:  { bg: "bg-rose-100 dark:bg-rose-900/30",   text: "text-rose-700 dark:text-rose-400",   dot: "bg-rose-500"   },
};

const JOB_TYPE_LABELS: Record<string, string> = {
  FULL_TIME: "Full Time",
  PART_TIME: "Part Time",
  CONTRACT: "Contract",
  CASUAL: "Casual",
  INTERNSHIP: "Internship",
  FREELANCE: "Freelance",
};

const EXP_LABELS: Record<string, string> = {
  ENTRY: "Entry",
  MID: "Mid",
  SENIOR: "Senior",
  LEAD: "Lead",
  EXECUTIVE: "Executive",
};

function formatSalary(min?: number, max?: number, currency = "AUD"): string | undefined {
  if (!min && !max) return undefined;
  const fmt = (n: number) =>
    new Intl.NumberFormat("en-AU", {
      style: "currency",
      currency,
      maximumFractionDigits: 0,
    }).format(n);
  if (min && max) return `${fmt(min)} – ${fmt(max)}`;
  if (min) return `From ${fmt(min)}`;
  if (max) return `Up to ${fmt(max)}`;
  return undefined;
}

function relativeDate(iso?: string): string {
  if (!iso) return "Unknown date";
  try {
    return formatDistanceToNow(new Date(iso), { addSuffix: true });
  } catch {
    return "Unknown date";
  }
}

// ─── Component ────────────────────────────────────────────────────────────────

export default function JobCard({
  job,
  onSave,
  onAnalyze,
  isSaved = false,
}: JobCardProps) {
  const [showExpiredTip, setShowExpiredTip] = useState(false);

  const salary = formatSalary(job.salaryMin, job.salaryMax, job.currency);
  const isActive = job.status === "ACTIVE";
  const sourceStyle = SOURCE_STYLES[job.source] ?? {
    bg: "bg-gray-100 dark:bg-gray-800",
    text: "text-gray-600 dark:text-gray-400",
    dot: "bg-gray-400",
  };

  const MAX_SKILLS = 5;
  const visibleSkills = job.skills.slice(0, MAX_SKILLS);
  const extraSkillCount = job.skills.length - visibleSkills.length;

  return (
    <motion.article
      whileHover={{ y: -3, boxShadow: "0 10px 30px -6px rgba(0,0,0,0.12)" }}
      transition={{ duration: 0.2 }}
      className="group relative flex flex-col gap-3.5 rounded-2xl border border-gray-200 bg-white p-5 shadow-sm dark:border-gray-800 dark:bg-gray-900"
    >
      {/* ── Top Row: source badge + status + actions ─────────────────────── */}
      <div className="flex items-center justify-between gap-2">
        {/* Source badge */}
        <span
          className={cn(
            "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold",
            sourceStyle.bg,
            sourceStyle.text
          )}
        >
          <span className={cn("h-1.5 w-1.5 rounded-full", sourceStyle.dot)} />
          {job.source}
        </span>

        {/* Status pill */}
        <div className="flex items-center gap-1.5">
          <span
            className={cn(
              "flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium",
              isActive
                ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-900/20 dark:text-emerald-400"
                : "bg-red-50 text-red-600 dark:bg-red-900/20 dark:text-red-400"
            )}
          >
            <span
              className={cn(
                "h-1.5 w-1.5 rounded-full",
                isActive ? "bg-emerald-500" : "bg-red-500"
              )}
            />
            {isActive ? "Active" : job.status.charAt(0) + job.status.slice(1).toLowerCase()}
          </span>

          {/* Save button */}
          {onSave && (
            <button
              type="button"
              onClick={() => onSave(job.id)}
              aria-label={isSaved ? "Unsave this job" : "Save this job"}
              aria-pressed={isSaved}
              className={cn(
                "flex h-7 w-7 items-center justify-center rounded-lg border transition-colors",
                isSaved
                  ? "border-amber-300 bg-amber-50 text-amber-600 dark:border-amber-700 dark:bg-amber-900/20 dark:text-amber-400"
                  : "border-gray-200 text-gray-400 hover:border-amber-300 hover:text-amber-500 dark:border-gray-700 dark:hover:border-amber-600"
              )}
            >
              {isSaved ? <BookmarkCheck size={13} /> : <Bookmark size={13} />}
            </button>
          )}

          {/* ATS button */}
          {onAnalyze && (
            <button
              type="button"
              onClick={() => onAnalyze(job.id)}
              aria-label="Check ATS score"
              className="flex h-7 items-center gap-1 rounded-lg border border-gray-200 px-2 text-xs font-medium text-gray-500 transition-colors hover:border-indigo-300 hover:text-indigo-600 dark:border-gray-700 dark:text-gray-400 dark:hover:text-indigo-400"
            >
              <BarChart2 size={12} />
              ATS
            </button>
          )}
        </div>
      </div>

      {/* ── Job title + company ──────────────────────────────────────────── */}
      <div>
        <h3 className="line-clamp-2 text-base font-semibold text-gray-900 dark:text-white">
          {job.title}
        </h3>
        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm text-gray-500 dark:text-gray-400">
          <span className="font-medium text-gray-700 dark:text-gray-300">{job.companyName}</span>
          {(job.city || job.location) && (
            <>
              <span className="text-gray-300 dark:text-gray-700">•</span>
              <span className="flex items-center gap-0.5">
                <MapPin size={12} />
                {job.city ?? job.location}
                {job.state && `, ${job.state}`}
              </span>
            </>
          )}
          {job.isRemote && (
            <>
              <span className="text-gray-300 dark:text-gray-700">•</span>
              <span className="flex items-center gap-0.5 text-teal-600 dark:text-teal-400">
                <Wifi size={12} />
                Remote OK
              </span>
            </>
          )}
        </div>
      </div>

      {/* ── Salary + type + level ────────────────────────────────────────── */}
      <div className="flex flex-wrap items-center gap-2 text-xs text-gray-500 dark:text-gray-400">
        {salary && (
          <span className="flex items-center gap-1 font-medium text-gray-700 dark:text-gray-300">
            <DollarSign size={12} className="text-gray-400" />
            {salary} {job.currency}
          </span>
        )}
        {job.jobType && (
          <span className="flex items-center gap-1 rounded-full bg-indigo-50 px-2 py-0.5 font-medium text-indigo-700 dark:bg-indigo-900/20 dark:text-indigo-400">
            <Briefcase size={10} />
            {JOB_TYPE_LABELS[job.jobType] ?? job.jobType}
          </span>
        )}
        {job.experienceLevel && (
          <span className="rounded-full bg-gray-100 px-2 py-0.5 font-medium dark:bg-gray-800">
            {EXP_LABELS[job.experienceLevel] ?? job.experienceLevel}
          </span>
        )}
      </div>

      {/* ── Skills ──────────────────────────────────────────────────────── */}
      {visibleSkills.length > 0 && (
        <ul className="flex flex-wrap gap-1.5" aria-label="Required skills">
          {visibleSkills.map((skill) => (
            <li
              key={skill}
              className="rounded-md bg-gray-100 px-2 py-0.5 text-xs text-gray-700 dark:bg-gray-800 dark:text-gray-300"
            >
              {skill}
            </li>
          ))}
          {extraSkillCount > 0 && (
            <li className="rounded-md bg-gray-100 px-2 py-0.5 text-xs text-gray-500 dark:bg-gray-800 dark:text-gray-400">
              +{extraSkillCount} more
            </li>
          )}
        </ul>
      )}

      {/* ── Footer ──────────────────────────────────────────────────────── */}
      <div className="flex items-center justify-between gap-2 border-t border-gray-100 pt-3 dark:border-gray-800">
        <span className="flex items-center gap-1 text-xs text-gray-400 dark:text-gray-500">
          <Clock size={11} />
          {relativeDate(job.postedAt)}
        </span>

        {/* Apply button */}
        <div className="relative">
          {isActive ? (
            <a
              href={job.applyUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-sm transition-all hover:bg-indigo-700 active:scale-95"
              aria-label={`Apply for ${job.title} at ${job.companyName}`}
            >
              Apply
              <ExternalLink size={11} />
            </a>
          ) : (
            <div
              className="relative"
              onMouseEnter={() => setShowExpiredTip(true)}
              onMouseLeave={() => setShowExpiredTip(false)}
            >
              <button
                disabled
                className="flex cursor-not-allowed items-center gap-1.5 rounded-xl bg-gray-200 px-4 py-2 text-xs font-semibold text-gray-400 dark:bg-gray-800 dark:text-gray-600"
                aria-label="Job expired — cannot apply"
              >
                <AlertCircle size={11} />
                Expired
              </button>
              {showExpiredTip && (
                <div className="absolute bottom-full right-0 mb-2 whitespace-nowrap rounded-lg bg-gray-900 px-2.5 py-1.5 text-xs text-white shadow-lg dark:bg-gray-700">
                  Job expired — applications closed
                  <span className="absolute -bottom-1 right-4 h-2 w-2 rotate-45 bg-gray-900 dark:bg-gray-700" />
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </motion.article>
  );
}
