"use client";

import React, { useState } from "react";
import {
  Plus,
  Calendar,
  Briefcase,
  TrendingUp,
  Search,
  Clock,
  MapPin,
  ExternalLink,
  MoreHorizontal,
} from "lucide-react";
import { motion } from "framer-motion";
import type { Application, ApplicationStatus } from "@/types/applications";
import type { Job } from "@/types/jobs";
import { cn, timeAgo } from "@/lib/utils";

// ─── Types ────────────────────────────────────────────────────────────────────

interface ApplicationWithJob extends Application {
  job: Job;
}

// ─── Mock data ─────────────────────────────────────────────────────────────────
// TODO: replace with API call — GET /api/applications

function makeJob(overrides: Partial<Job> & { title: string; companyName: string }): Job {
  return {
    id: crypto.randomUUID(),
    description: "",
    country: "AU",
    currency: "AUD",
    skills: [],
    technologies: [],
    keywords: [],
    isRemote: false,
    visaSponsorship: false,
    source: "SEEK",
    sourceUrl: "",
    applyUrl: "https://seek.com.au",
    status: "ACTIVE",
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    ...overrides,
  };
}

function makeApp(
  id: string,
  status: ApplicationStatus,
  job: Job,
  appliedDaysAgo: number,
  notes?: string
): ApplicationWithJob {
  return {
    id,
    userId: "u1",
    jobId: job.id,
    status,
    appliedAt: new Date(Date.now() - appliedDaysAgo * 86400000).toISOString(),
    createdAt: new Date(Date.now() - appliedDaysAgo * 86400000).toISOString(),
    updatedAt: new Date().toISOString(),
    notes,
    job,
  };
}

const MOCK_APPLICATIONS: ApplicationWithJob[] = [
  makeApp("a1", "APPLIED",    makeJob({ title: "Frontend Engineer",      companyName: "Canva",         location: "Sydney, NSW",       isRemote: true  }), 1),
  makeApp("a2", "APPLIED",    makeJob({ title: "React Developer",         companyName: "Atlassian",     location: "Sydney, NSW",       isRemote: true  }), 2),
  makeApp("a3", "APPLIED",    makeJob({ title: "UI Engineer",             companyName: "SafetyCulture", location: "Sydney, NSW"                        }), 3),
  makeApp("a4", "SCREENING",  makeJob({ title: "Software Engineer",       companyName: "Afterpay",      location: "Melbourne, VIC",    isRemote: true  }), 5),
  makeApp("a5", "SCREENING",  makeApp("a5", "SCREENING", makeJob({ title: "Full Stack Dev", companyName: "Xero", location: "Wellington, NZ", isRemote: false }), 7).job, 7),
  makeApp("a6", "INTERVIEW",  makeJob({ title: "Senior Dev",              companyName: "REA Group",     location: "Melbourne, VIC"                     }), 8),
  makeApp("a7", "INTERVIEW",  makeJob({ title: "Product Engineer",        companyName: "Seek",          location: "Melbourne, VIC"                     }), 10),
  makeApp("a8", "OFFER",      makeJob({ title: "Principal Engineer",      companyName: "Nubank",        location: "Remote",            isRemote: true  }), 12),
  makeApp("a9", "REJECTED",   makeJob({ title: "Staff Engineer",          companyName: "Shopify",       location: "Remote",            isRemote: true  }), 14),
  makeApp("a10","REJECTED",   makeJob({ title: "Engineering Manager",     companyName: "Airwallex",     location: "Melbourne, VIC"                     }), 20),
];

// ─── Kanban config ─────────────────────────────────────────────────────────────

const KANBAN_COLUMNS: {
  status: ApplicationStatus;
  label: string;
  color: string;
  headerBg: string;
  dot: string;
}[] = [
  { status: "APPLIED",   label: "Applied",   color: "text-blue-700 dark:text-blue-400",   headerBg: "bg-blue-50 dark:bg-blue-900/20",   dot: "bg-blue-500"    },
  { status: "SCREENING", label: "Screening", color: "text-amber-700 dark:text-amber-400", headerBg: "bg-amber-50 dark:bg-amber-900/20", dot: "bg-amber-500"   },
  { status: "INTERVIEW", label: "Interview", color: "text-purple-700 dark:text-purple-400",headerBg: "bg-purple-50 dark:bg-purple-900/20",dot: "bg-purple-500"  },
  { status: "OFFER",     label: "Offer",     color: "text-emerald-700 dark:text-emerald-400",headerBg: "bg-emerald-50 dark:bg-emerald-900/20",dot: "bg-emerald-500"},
  { status: "REJECTED",  label: "Rejected",  color: "text-red-700 dark:text-red-400",     headerBg: "bg-red-50 dark:bg-red-900/20",     dot: "bg-red-500"     },
];

// ─── Application Card ─────────────────────────────────────────────────────────

function AppCard({ app }: { app: ApplicationWithJob }) {
  const job = app.job;
  return (
    <motion.div
      layout
      whileHover={{ y: -2, boxShadow: "0 8px 24px -4px rgba(0,0,0,0.12)" }}
      transition={{ duration: 0.18 }}
      className="rounded-xl border border-gray-200 bg-white p-3.5 shadow-sm dark:border-gray-800 dark:bg-gray-900"
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-2">
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-indigo-100 text-xs font-bold text-indigo-700 dark:bg-indigo-900/30 dark:text-indigo-400">
          {job.companyName.charAt(0)}
        </div>
        <button className="flex h-6 w-6 items-center justify-center rounded-md text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800">
          <MoreHorizontal size={14} />
        </button>
      </div>

      {/* Title */}
      <p className="mt-2 text-sm font-semibold text-gray-900 dark:text-white line-clamp-2">
        {job.title}
      </p>
      <p className="text-xs text-gray-500 dark:text-gray-400">{job.companyName}</p>

      {/* Meta */}
      <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[10px] text-gray-400">
        {job.location && (
          <span className="flex items-center gap-0.5">
            <MapPin size={9} />
            {job.location}
          </span>
        )}
        {job.isRemote && (
          <span className="rounded bg-teal-50 px-1.5 py-0.5 text-teal-600 dark:bg-teal-900/20 dark:text-teal-400">
            Remote
          </span>
        )}
      </div>

      {/* Footer */}
      <div className="mt-3 flex items-center justify-between gap-2 border-t border-gray-100 pt-2.5 dark:border-gray-800">
        <span className="flex items-center gap-0.5 text-[10px] text-gray-400">
          <Clock size={9} />
          {app.appliedAt ? timeAgo(app.appliedAt) : "—"}
        </span>
        <a
          href={job.applyUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center gap-0.5 text-[10px] font-medium text-indigo-600 hover:text-indigo-700 dark:text-indigo-400"
        >
          View <ExternalLink size={9} />
        </a>
      </div>
    </motion.div>
  );
}

// ─── Kanban Column ─────────────────────────────────────────────────────────────

function KanbanColumn({
  col,
  apps,
}: {
  col: (typeof KANBAN_COLUMNS)[number];
  apps: ApplicationWithJob[];
}) {
  return (
    <div className="flex w-64 shrink-0 flex-col gap-3 xl:w-72">
      {/* Column header */}
      <div
        className={cn(
          "flex items-center justify-between rounded-xl px-3 py-2.5",
          col.headerBg
        )}
      >
        <div className="flex items-center gap-2">
          <span className={cn("h-2 w-2 rounded-full", col.dot)} />
          <span className={cn("text-sm font-semibold", col.color)}>
            {col.label}
          </span>
        </div>
        <span
          className={cn(
            "flex h-5 w-5 items-center justify-center rounded-full text-xs font-bold",
            col.color,
            col.headerBg
          )}
        >
          {apps.length}
        </span>
      </div>

      {/* Cards */}
      <div className="flex flex-col gap-2 pb-4">
        {apps.length === 0 && (
          <div className="flex items-center justify-center rounded-xl border-2 border-dashed border-gray-200 py-8 text-xs text-gray-400 dark:border-gray-800">
            No applications
          </div>
        )}
        {apps.map((app) => (
          <AppCard key={app.id} app={app} />
        ))}
      </div>
    </div>
  );
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function ApplicationsPage() {
  const [companyFilter, setCompanyFilter] = useState("");
  const [dateFilter, setDateFilter] = useState("all");

  // Summary stats
  const thisWeek = MOCK_APPLICATIONS.filter((a) => {
    const appliedAt = a.appliedAt ? new Date(a.appliedAt) : null;
    if (!appliedAt) return false;
    return Date.now() - appliedAt.getTime() < 7 * 86400000;
  }).length;
  const interviews = MOCK_APPLICATIONS.filter((a) => a.status === "INTERVIEW").length;
  const offers = MOCK_APPLICATIONS.filter((a) => a.status === "OFFER").length;

  // Filters
  const filtered = MOCK_APPLICATIONS.filter((a) => {
    const matchesCompany =
      !companyFilter ||
      a.job.companyName.toLowerCase().includes(companyFilter.toLowerCase()) ||
      a.job.title.toLowerCase().includes(companyFilter.toLowerCase());

    const appliedAt = a.appliedAt ? new Date(a.appliedAt) : null;
    const matchesDate =
      dateFilter === "all" ||
      (dateFilter === "week" && appliedAt && Date.now() - appliedAt.getTime() < 7 * 86400000) ||
      (dateFilter === "month" && appliedAt && Date.now() - appliedAt.getTime() < 30 * 86400000);

    return matchesCompany && matchesDate;
  });

  const byStatus = (status: ApplicationStatus) =>
    filtered.filter((a) => a.status === status);

  return (
    <div className="flex flex-col gap-6 p-4 sm:p-6">
      {/* ── Page header ─────────────────────────────────────────────────────── */}
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white">
            My Applications
          </h1>
          <p className="mt-0.5 text-sm text-gray-500 dark:text-gray-400">
            Tracking{" "}
            <span className="font-semibold text-gray-900 dark:text-white">
              {MOCK_APPLICATIONS.length}
            </span>{" "}
            applications
          </p>
        </div>
        <button className="flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-indigo-700 active:scale-95">
          <Plus size={15} />
          Add Application
        </button>
      </div>

      {/* ── Summary stats bar ───────────────────────────────────────────────── */}
      <div className="grid grid-cols-3 gap-4">
        <div className="flex items-center gap-3 rounded-xl border border-gray-200 bg-white px-4 py-3 dark:border-gray-800 dark:bg-gray-900">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-100 dark:bg-blue-900/30">
            <Briefcase size={15} className="text-blue-600 dark:text-blue-400" />
          </div>
          <div>
            <p className="text-lg font-bold text-gray-900 dark:text-white">{thisWeek}</p>
            <p className="text-xs text-gray-400">Applied this week</p>
          </div>
        </div>
        <div className="flex items-center gap-3 rounded-xl border border-gray-200 bg-white px-4 py-3 dark:border-gray-800 dark:bg-gray-900">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-purple-100 dark:bg-purple-900/30">
            <Calendar size={15} className="text-purple-600 dark:text-purple-400" />
          </div>
          <div>
            <p className="text-lg font-bold text-gray-900 dark:text-white">{interviews}</p>
            <p className="text-xs text-gray-400">Active interviews</p>
          </div>
        </div>
        <div className="flex items-center gap-3 rounded-xl border border-gray-200 bg-white px-4 py-3 dark:border-gray-800 dark:bg-gray-900">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-100 dark:bg-emerald-900/30">
            <TrendingUp size={15} className="text-emerald-600 dark:text-emerald-400" />
          </div>
          <div>
            <p className="text-lg font-bold text-gray-900 dark:text-white">{offers}</p>
            <p className="text-xs text-gray-400">Offers received</p>
          </div>
        </div>
      </div>

      {/* ── Filter bar ──────────────────────────────────────────────────────── */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative">
          <Search
            size={14}
            className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400"
          />
          <input
            type="text"
            value={companyFilter}
            onChange={(e) => setCompanyFilter(e.target.value)}
            placeholder="Search company or role…"
            className="rounded-xl border border-gray-200 bg-white py-2 pl-8 pr-3 text-sm text-gray-700 placeholder-gray-400 focus:border-indigo-300 focus:outline-none focus:ring-2 focus:ring-indigo-100 dark:border-gray-700 dark:bg-gray-900 dark:text-white"
          />
        </div>

        <select
          value={dateFilter}
          onChange={(e) => setDateFilter(e.target.value)}
          className="rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm font-medium text-gray-700 focus:border-indigo-300 focus:outline-none dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300"
        >
          <option value="all">All time</option>
          <option value="week">This week</option>
          <option value="month">This month</option>
        </select>
      </div>

      {/* ── Kanban board ────────────────────────────────────────────────────── */}
      <div className="overflow-x-auto pb-4">
        <div className="flex gap-4" style={{ minWidth: "max-content" }}>
          {KANBAN_COLUMNS.map((col) => (
            <KanbanColumn
              key={col.status}
              col={col}
              apps={byStatus(col.status)}
            />
          ))}
        </div>
      </div>
    </div>
  );
}
