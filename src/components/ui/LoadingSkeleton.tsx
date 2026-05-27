"use client";

import React from "react";
import { cn } from "@/lib/utils";

// ─── Base Shimmer ─────────────────────────────────────────────────────────────

function Shimmer({ className }: { className?: string }) {
  return (
    <div
      className={cn(
        "animate-pulse rounded-lg bg-gray-200 dark:bg-gray-800",
        className
      )}
    />
  );
}

// ─── JobCard Skeleton ─────────────────────────────────────────────────────────

export function JobCardSkeleton() {
  return (
    <div className="flex flex-col gap-4 rounded-2xl border border-gray-200 bg-white p-5 dark:border-gray-800 dark:bg-gray-900">
      {/* Header row */}
      <div className="flex items-start justify-between pr-4">
        <div className="flex-1 space-y-2">
          <Shimmer className="h-4 w-3/4" />
          <Shimmer className="h-3 w-1/2" />
        </div>
        <Shimmer className="h-5 w-14 rounded-full" />
      </div>

      {/* Meta row */}
      <div className="flex gap-2">
        <Shimmer className="h-5 w-24 rounded-full" />
        <Shimmer className="h-5 w-20 rounded-full" />
        <Shimmer className="h-5 w-16 rounded-full" />
      </div>

      {/* Skills */}
      <div className="flex gap-2">
        <Shimmer className="h-5 w-16 rounded-md" />
        <Shimmer className="h-5 w-20 rounded-md" />
        <Shimmer className="h-5 w-14 rounded-md" />
        <Shimmer className="h-5 w-12 rounded-md" />
      </div>

      {/* Footer */}
      <div className="flex items-center justify-between border-t border-gray-100 pt-3 dark:border-gray-800">
        <Shimmer className="h-5 w-16 rounded-full" />
        <div className="flex gap-2">
          <Shimmer className="h-7 w-20 rounded-lg" />
          <Shimmer className="h-7 w-20 rounded-lg" />
        </div>
      </div>
    </div>
  );
}

// ─── StatsCard Skeleton ────────────────────────────────────────────────────────

export function StatsCardSkeleton() {
  return (
    <div className="flex items-start justify-between rounded-2xl border border-gray-200 bg-white p-5 dark:border-gray-800 dark:bg-gray-900">
      <div className="flex-1 space-y-3">
        <Shimmer className="h-3 w-24" />
        <Shimmer className="h-8 w-20" />
        <Shimmer className="h-5 w-28 rounded-full" />
      </div>
      <Shimmer className="h-12 w-12 rounded-xl" />
    </div>
  );
}

// ─── Table Row Skeleton ────────────────────────────────────────────────────────

export function TableRowSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div className="divide-y divide-gray-100 dark:divide-gray-800">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="flex items-center gap-4 px-4 py-3">
          <Shimmer className="h-8 w-8 rounded-full" />
          <div className="flex-1 space-y-1.5">
            <Shimmer className="h-3 w-40" />
            <Shimmer className="h-2.5 w-24" />
          </div>
          <Shimmer className="h-5 w-20 rounded-full" />
          <Shimmer className="h-5 w-16 rounded-full" />
          <Shimmer className="h-7 w-16 rounded-lg" />
        </div>
      ))}
    </div>
  );
}
