/**
 * KanbanColumn — a single status column in the application tracking board.
 *
 * Renders the column header (status label + count badge), a list of
 * application cards, and an empty-state illustration when there are no
 * applications in this status.  Colour-coded top border per status.
 */

"use client";

import React from "react";
import { formatDistanceToNow } from "date-fns";
import { Briefcase, User, Calendar, ChevronRight, InboxIcon } from "lucide-react";
import type { Application, ApplicationStatus } from "@/types/applications";

// ─── Types ────────────────────────────────────────────────────────────────────

interface KanbanColumnProps {
  /** The application status this column represents. */
  status: ApplicationStatus;
  /** Applications to render inside this column. */
  applications: Application[];
  /** Called when a user clicks on an application card. */
  onCardClick: (id: string) => void;
}

// ─── Constants ────────────────────────────────────────────────────────────────

/** Maps each ApplicationStatus to display metadata. */
const STATUS_META: Record<
  ApplicationStatus,
  { label: string; borderClass: string; badgeClass: string; headerClass: string }
> = {
  DRAFT: {
    label: "Draft",
    borderClass: "border-t-gray-400",
    badgeClass: "bg-gray-100 text-gray-600",
    headerClass: "text-gray-600",
  },
  APPLIED: {
    label: "Applied",
    borderClass: "border-t-blue-500",
    badgeClass: "bg-blue-100 text-blue-700",
    headerClass: "text-blue-700",
  },
  SCREENING: {
    label: "Screening",
    borderClass: "border-t-violet-500",
    badgeClass: "bg-violet-100 text-violet-700",
    headerClass: "text-violet-700",
  },
  INTERVIEW: {
    label: "Interview",
    borderClass: "border-t-amber-500",
    badgeClass: "bg-amber-100 text-amber-700",
    headerClass: "text-amber-700",
  },
  OFFER: {
    label: "Offer",
    borderClass: "border-t-emerald-500",
    badgeClass: "bg-emerald-100 text-emerald-700",
    headerClass: "text-emerald-700",
  },
  REJECTED: {
    label: "Rejected",
    borderClass: "border-t-red-500",
    badgeClass: "bg-red-100 text-red-600",
    headerClass: "text-red-600",
  },
  WITHDRAWN: {
    label: "Withdrawn",
    borderClass: "border-t-gray-400",
    badgeClass: "bg-gray-100 text-gray-500",
    headerClass: "text-gray-500",
  },
};

// ─── Sub-component: Application card ─────────────────────────────────────────

interface AppCardProps {
  application: Application;
  onClick: () => void;
}

function ApplicationCard({ application, onClick }: AppCardProps) {
  const jobTitle = application.job?.title ?? "Unknown Position";
  const company = application.job?.companyName ?? "Unknown Company";
  const recruiter = application.job?.recruiterName;
  const dateLabel = application.appliedAt
    ? formatDistanceToNow(new Date(application.appliedAt), { addSuffix: true })
    : formatDistanceToNow(new Date(application.createdAt), { addSuffix: true });

  return (
    <button
      type="button"
      onClick={onClick}
      className="group w-full rounded-xl border border-gray-200 bg-white p-4 text-left shadow-xs transition-shadow hover:shadow-sm dark:border-gray-700 dark:bg-gray-800"
      aria-label={`View application: ${jobTitle} at ${company}`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          {/* Job title */}
          <p className="truncate text-sm font-semibold text-gray-900 dark:text-white">
            {jobTitle}
          </p>

          {/* Company */}
          <p className="mt-0.5 flex items-center gap-1 truncate text-xs text-gray-500 dark:text-gray-400">
            <Briefcase size={11} />
            {company}
          </p>

          {/* Recruiter name (if available) */}
          {recruiter && (
            <p className="mt-0.5 flex items-center gap-1 truncate text-xs text-gray-400 dark:text-gray-500">
              <User size={11} />
              {recruiter}
            </p>
          )}

          {/* Date applied */}
          <p className="mt-1.5 flex items-center gap-1 text-xs text-gray-400 dark:text-gray-500">
            <Calendar size={11} />
            {dateLabel}
          </p>
        </div>

        <ChevronRight
          size={15}
          className="mt-0.5 flex-shrink-0 text-gray-300 transition-transform group-hover:translate-x-0.5 dark:text-gray-600"
        />
      </div>
    </button>
  );
}

// ─── Main component ───────────────────────────────────────────────────────────

export default function KanbanColumn({
  status,
  applications,
  onCardClick,
}: KanbanColumnProps) {
  const meta = STATUS_META[status];

  return (
    <section
      className={`flex min-h-[480px] w-72 flex-shrink-0 flex-col rounded-2xl border-t-4 bg-gray-50 dark:bg-gray-900 ${meta.borderClass}`}
      aria-label={`${meta.label} column — ${applications.length} application${applications.length !== 1 ? "s" : ""}`}
    >
      {/* Column header */}
      <header className="flex items-center justify-between px-4 py-3">
        <h2 className={`text-sm font-semibold ${meta.headerClass}`}>{meta.label}</h2>
        <span
          className={`rounded-full px-2.5 py-0.5 text-xs font-bold tabular-nums ${meta.badgeClass}`}
        >
          {applications.length}
        </span>
      </header>

      {/* Application cards or empty state */}
      <div className="flex flex-1 flex-col gap-2.5 overflow-y-auto px-3 pb-4">
        {applications.length === 0 ? (
          /* Empty state */
          <div className="flex flex-1 flex-col items-center justify-center gap-2 py-12 text-center">
            <div className="rounded-full bg-gray-100 p-4 dark:bg-gray-800">
              <InboxIcon size={24} className="text-gray-300 dark:text-gray-600" />
            </div>
            <p className="text-xs font-medium text-gray-400 dark:text-gray-500">
              No applications here yet
            </p>
          </div>
        ) : (
          applications.map((app) => (
            <ApplicationCard
              key={app.id}
              application={app}
              onClick={() => onCardClick(app.id)}
            />
          ))
        )}
      </div>
    </section>
  );
}
