"use client";

import React from "react";
import Link from "next/link";
import { type LucideIcon } from "lucide-react";

// ─── Types ────────────────────────────────────────────────────────────────────

interface EmptyStateProps {
  icon: LucideIcon;
  title: string;
  description: string;
  action?: {
    label: string;
    href: string;
  };
}

// ─── Component ────────────────────────────────────────────────────────────────

export default function EmptyState({
  icon: Icon,
  title,
  description,
  action,
}: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center justify-center px-4 py-16 text-center">
      {/* Icon container */}
      <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-gray-100 dark:bg-gray-800">
        <Icon size={28} className="text-gray-400 dark:text-gray-500" />
      </div>

      {/* Text */}
      <h3 className="mb-2 text-base font-semibold text-gray-900 dark:text-white">{title}</h3>
      <p className="max-w-sm text-sm text-gray-500 dark:text-gray-400">{description}</p>

      {/* Optional CTA */}
      {action && (
        <Link
          href={action.href}
          className="mt-6 inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-300"
        >
          {action.label}
        </Link>
      )}
    </div>
  );
}
