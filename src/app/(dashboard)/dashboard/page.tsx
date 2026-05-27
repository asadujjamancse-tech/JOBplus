"use client";

import React from "react";
import {
  Send,
  Calendar,
  Bookmark,
  Zap,
  Briefcase,
  MapPin,
  Clock,
  ChevronRight,
} from "lucide-react";
import StatsCard from "@/components/dashboard/StatsCard";
import QuickActions from "@/components/dashboard/QuickActions";
import ActivityFeed, { type Activity } from "@/components/dashboard/ActivityFeed";
import type { Job } from "@/types/jobs";
import type { Application } from "@/types/applications";
import { cn, timeAgo } from "@/lib/utils";
import Link from "next/link";

// ─── Mock Data ─────────────────────────────────────────────────────────────────
// TODO: replace with API call — GET /api/user/stats

const MOCK_STATS = {
  totalApplications: 24,
  applicationsChange: 12,
  interviews: 5,
  interviewsChange: 40,
  jobsSaved: 18,
  savedChange: -5,
  profileStrength: 78,
  profileChange: 8,
};

// TODO: replace with API call — GET /api/activity?limit=8
const MOCK_ACTIVITIES: Activity[] = [
  {
    id: "1",
    type: "JOB_APPLIED",
    description: "Applied to",
    entityName: "Senior React Developer at Atlassian",
    timestamp: new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString(),
  },
  {
    id: "2",
    type: "INTERVIEW_SCHEDULED",
    description: "Interview scheduled with",
    entityName: "Canva — Product Engineer",
    timestamp: new Date(Date.now() - 5 * 60 * 60 * 1000).toISOString(),
  },
  {
    id: "3",
    type: "AI_GENERATED",
    description: "Cover letter generated for",
    entityName: "Xero — Full Stack Developer",
    timestamp: new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString(),
  },
  {
    id: "4",
    type: "STATUS_CHANGED",
    description: "Application moved to Screening —",
    entityName: "Afterpay — Frontend Engineer",
    timestamp: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString(),
  },
  {
    id: "5",
    type: "JOB_SAVED",
    description: "Saved job",
    entityName: "Atlassian — Principal Engineer",
    timestamp: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString(),
  },
];

// TODO: replace with API call — GET /api/applications?limit=5&status=recent
const MOCK_APPLICATIONS: (Application & { job: Job })[] = [
  {
    id: "app1",
    userId: "u1",
    jobId: "j1",
    status: "INTERVIEW",
    appliedAt: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString(),
    createdAt: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString(),
    updatedAt: new Date().toISOString(),
    job: {
      id: "j1",
      title: "Senior React Developer",
      companyName: "Atlassian",
      country: "AU",
      currency: "AUD",
      skills: ["React", "TypeScript"],
      technologies: [],
      keywords: [],
      isRemote: true,
      visaSponsorship: false,
      source: "SEEK",
      sourceUrl: "https://seek.com.au",
      applyUrl: "https://seek.com.au",
      status: "ACTIVE",
      location: "Sydney, NSW",
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      description: "",
      postedAt: new Date(Date.now() - 5 * 24 * 60 * 60 * 1000).toISOString(),
    },
  },
  {
    id: "app2",
    userId: "u1",
    jobId: "j2",
    status: "SCREENING",
    appliedAt: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString(),
    createdAt: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString(),
    updatedAt: new Date().toISOString(),
    job: {
      id: "j2",
      title: "Product Engineer",
      companyName: "Canva",
      country: "AU",
      currency: "AUD",
      skills: ["React", "Node.js"],
      technologies: [],
      keywords: [],
      isRemote: false,
      visaSponsorship: false,
      source: "LinkedIn",
      sourceUrl: "https://linkedin.com",
      applyUrl: "https://linkedin.com",
      status: "ACTIVE",
      location: "Sydney, NSW",
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      description: "",
      postedAt: new Date(Date.now() - 10 * 24 * 60 * 60 * 1000).toISOString(),
    },
  },
  {
    id: "app3",
    userId: "u1",
    jobId: "j3",
    status: "APPLIED",
    appliedAt: new Date(Date.now() - 10 * 24 * 60 * 60 * 1000).toISOString(),
    createdAt: new Date(Date.now() - 10 * 24 * 60 * 60 * 1000).toISOString(),
    updatedAt: new Date().toISOString(),
    job: {
      id: "j3",
      title: "Full Stack Developer",
      companyName: "Xero",
      country: "AU",
      currency: "AUD",
      skills: ["React", "Python"],
      technologies: [],
      keywords: [],
      isRemote: true,
      visaSponsorship: false,
      source: "Indeed",
      sourceUrl: "https://indeed.com",
      applyUrl: "https://indeed.com",
      status: "ACTIVE",
      location: "Melbourne, VIC",
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      description: "",
      postedAt: new Date(Date.now() - 12 * 24 * 60 * 60 * 1000).toISOString(),
    },
  },
];

// TODO: replace with API call — GET /api/jobs/recommendations?limit=3
const MOCK_RECOMMENDATIONS: Job[] = [
  {
    id: "r1",
    title: "Principal Frontend Engineer",
    companyName: "Afterpay",
    country: "AU",
    currency: "AUD",
    skills: ["React", "TypeScript", "GraphQL"],
    technologies: [],
    keywords: [],
    isRemote: true,
    visaSponsorship: true,
    source: "SEEK",
    sourceUrl: "https://seek.com.au",
    applyUrl: "https://seek.com.au",
    status: "ACTIVE",
    location: "Melbourne, VIC",
    salaryMin: 150000,
    salaryMax: 180000,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    description: "",
    postedAt: new Date(Date.now() - 1 * 24 * 60 * 60 * 1000).toISOString(),
  },
  {
    id: "r2",
    title: "Staff Software Engineer",
    companyName: "Canva",
    country: "AU",
    currency: "AUD",
    skills: ["TypeScript", "Rust", "Distributed Systems"],
    technologies: [],
    keywords: [],
    isRemote: false,
    visaSponsorship: false,
    source: "LinkedIn",
    sourceUrl: "https://linkedin.com",
    applyUrl: "https://linkedin.com",
    status: "ACTIVE",
    location: "Sydney, NSW",
    salaryMin: 200000,
    salaryMax: 240000,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    description: "",
    postedAt: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString(),
  },
  {
    id: "r3",
    title: "Engineering Manager — Frontend",
    companyName: "Atlassian",
    country: "AU",
    currency: "AUD",
    skills: ["React", "Leadership", "TypeScript"],
    technologies: [],
    keywords: [],
    isRemote: true,
    visaSponsorship: false,
    source: "SEEK",
    sourceUrl: "https://seek.com.au",
    applyUrl: "https://seek.com.au",
    status: "ACTIVE",
    location: "Sydney, NSW",
    salaryMin: 180000,
    salaryMax: 220000,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    description: "",
    postedAt: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString(),
  },
];

// ─── Status Badge ──────────────────────────────────────────────────────────────

const STATUS_COLORS: Record<string, string> = {
  APPLIED:   "bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400",
  SCREENING: "bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400",
  INTERVIEW: "bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-400",
  OFFER:     "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400",
  REJECTED:  "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400",
  WITHDRAWN: "bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-400",
};

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function DashboardPage() {
  return (
    <div className="space-y-6 p-4 sm:p-6">
      {/* Page heading */}
      <div>
        <h1 className="text-2xl font-bold text-gray-900 dark:text-white">Dashboard</h1>
        <p className="mt-0.5 text-sm text-gray-500 dark:text-gray-400">
          Welcome back — here's what's happening with your job search.
        </p>
      </div>

      {/* ── Stats row ──────────────────────────────────────────────────────── */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatsCard
          title="Total Applications"
          value={MOCK_STATS.totalApplications}
          change={MOCK_STATS.applicationsChange}
          changeLabel="vs last week"
          icon={Send}
          color="blue"
        />
        <StatsCard
          title="Interviews Scheduled"
          value={MOCK_STATS.interviews}
          change={MOCK_STATS.interviewsChange}
          changeLabel="vs last week"
          icon={Calendar}
          color="purple"
        />
        <StatsCard
          title="Jobs Saved"
          value={MOCK_STATS.jobsSaved}
          change={MOCK_STATS.savedChange}
          changeLabel="vs last week"
          icon={Bookmark}
          color="green"
        />
        <StatsCard
          title="Profile Strength"
          value={`${MOCK_STATS.profileStrength}%`}
          change={MOCK_STATS.profileChange}
          changeLabel="improvement"
          icon={Zap}
          color="orange"
        />
      </div>

      {/* ── Quick Actions ───────────────────────────────────────────────────── */}
      <div>
        <h2 className="mb-3 text-sm font-semibold uppercase tracking-wider text-gray-400 dark:text-gray-500">
          Quick Actions
        </h2>
        <QuickActions />
      </div>

      {/* ── Two-column content ──────────────────────────────────────────────── */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-5">
        {/* Recent Applications — 3/5 width */}
        <div className="lg:col-span-3">
          <div className="rounded-2xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900">
            <div className="flex items-center justify-between border-b border-gray-100 px-5 py-4 dark:border-gray-800">
              <h2 className="text-sm font-semibold text-gray-900 dark:text-white">
                Recent Applications
              </h2>
              <Link
                href="/applications"
                className="flex items-center gap-0.5 text-xs font-medium text-indigo-600 hover:text-indigo-700 dark:text-indigo-400"
              >
                View all <ChevronRight size={12} />
              </Link>
            </div>

            <div className="divide-y divide-gray-50 dark:divide-gray-800">
              {MOCK_APPLICATIONS.map((app) => (
                <div
                  key={app.id}
                  className="flex items-center gap-4 px-5 py-3 hover:bg-gray-50 dark:hover:bg-gray-800/50"
                >
                  {/* Company initial */}
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-100 text-sm font-bold text-indigo-700 dark:bg-indigo-900/30 dark:text-indigo-400">
                    {app.job!.companyName.charAt(0)}
                  </div>

                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-gray-900 dark:text-white">
                      {app.job!.title}
                    </p>
                    <div className="flex items-center gap-2 text-xs text-gray-400">
                      <span className="flex items-center gap-0.5">
                        <Briefcase size={10} />
                        {app.job!.companyName}
                      </span>
                      {app.job!.location && (
                        <span className="flex items-center gap-0.5">
                          <MapPin size={10} />
                          {app.job!.location}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-col items-end gap-1">
                    <span
                      className={cn(
                        "rounded-full px-2 py-0.5 text-xs font-semibold",
                        STATUS_COLORS[app.status] ?? "bg-gray-100 text-gray-600"
                      )}
                    >
                      {app.status.charAt(0) + app.status.slice(1).toLowerCase()}
                    </span>
                    <span className="flex items-center gap-0.5 text-[10px] text-gray-400">
                      <Clock size={9} />
                      {app.appliedAt ? timeAgo(app.appliedAt) : "—"}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Activity Feed — 2/5 width */}
        <div className="lg:col-span-2">
          <div className="rounded-2xl border border-gray-200 bg-white p-5 dark:border-gray-800 dark:bg-gray-900">
            <h2 className="mb-4 text-sm font-semibold text-gray-900 dark:text-white">
              Recent Activity
            </h2>
            <ActivityFeed activities={MOCK_ACTIVITIES} />
          </div>
        </div>
      </div>

      {/* ── AI Recommendations ──────────────────────────────────────────────── */}
      <div>
        <div className="mb-3 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-gray-900 dark:text-white">
              AI Job Recommendations
            </h2>
            <p className="text-xs text-gray-400 dark:text-gray-500">
              Tailored to your profile and skills
            </p>
          </div>
          <Link
            href="/jobs"
            className="flex items-center gap-0.5 text-xs font-medium text-indigo-600 hover:text-indigo-700 dark:text-indigo-400"
          >
            View all <ChevronRight size={12} />
          </Link>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {MOCK_RECOMMENDATIONS.map((job) => (
            <div
              key={job.id}
              className="flex flex-col gap-3 rounded-2xl border border-gray-200 bg-white p-4 transition-shadow hover:shadow-md dark:border-gray-800 dark:bg-gray-900"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-sm font-semibold text-gray-900 dark:text-white line-clamp-2">
                    {job.title}
                  </p>
                  <p className="text-xs text-gray-500 dark:text-gray-400">{job.companyName}</p>
                </div>
                <span className="shrink-0 rounded-full bg-indigo-50 px-2 py-0.5 text-xs font-semibold text-indigo-600 dark:bg-indigo-900/20 dark:text-indigo-400">
                  {job.source}
                </span>
              </div>

              {job.location && (
                <p className="flex items-center gap-1 text-xs text-gray-400">
                  <MapPin size={11} />
                  {job.location}
                  {job.isRemote && " · Remote OK"}
                </p>
              )}

              {(job.salaryMin || job.salaryMax) && (
                <p className="text-xs font-medium text-gray-700 dark:text-gray-300">
                  {job.salaryMin && job.salaryMax
                    ? `$${(job.salaryMin / 1000).toFixed(0)}k – $${(job.salaryMax / 1000).toFixed(0)}k ${job.currency}`
                    : job.salaryMin
                    ? `From $${(job.salaryMin / 1000).toFixed(0)}k`
                    : `Up to $${(job.salaryMax! / 1000).toFixed(0)}k`}
                </p>
              )}

              <div className="flex flex-wrap gap-1">
                {job.skills.slice(0, 3).map((skill) => (
                  <span
                    key={skill}
                    className="rounded-md bg-gray-100 px-1.5 py-0.5 text-xs text-gray-600 dark:bg-gray-800 dark:text-gray-300"
                  >
                    {skill}
                  </span>
                ))}
              </div>

              <a
                href={job.applyUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-auto flex items-center justify-center gap-1.5 rounded-xl bg-indigo-600 py-2 text-xs font-semibold text-white transition-colors hover:bg-indigo-700"
              >
                Apply Now <ChevronRight size={12} />
              </a>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
