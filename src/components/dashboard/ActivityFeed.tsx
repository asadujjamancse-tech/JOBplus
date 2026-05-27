"use client";

import React from "react";
import {
  Send,
  RefreshCw,
  Sparkles,
  Calendar,
  Bookmark,
  type LucideIcon,
} from "lucide-react";
import { motion } from "framer-motion";
import { timeAgo } from "@/lib/utils";

// ─── Types ────────────────────────────────────────────────────────────────────

export type ActivityType =
  | "JOB_APPLIED"
  | "STATUS_CHANGED"
  | "AI_GENERATED"
  | "INTERVIEW_SCHEDULED"
  | "JOB_SAVED";

export interface Activity {
  id: string;
  type: ActivityType;
  description: string;
  entityName: string;
  timestamp: string;
  icon?: LucideIcon;
}

interface ActivityFeedProps {
  activities: Activity[];
}

// ─── Activity Config ──────────────────────────────────────────────────────────

const ACTIVITY_CONFIG: Record<
  ActivityType,
  { icon: LucideIcon; dot: string; iconColor: string; bg: string }
> = {
  JOB_APPLIED: {
    icon: Send,
    dot: "bg-indigo-500",
    iconColor: "text-indigo-600 dark:text-indigo-400",
    bg: "bg-indigo-50 dark:bg-indigo-900/20",
  },
  STATUS_CHANGED: {
    icon: RefreshCw,
    dot: "bg-amber-500",
    iconColor: "text-amber-600 dark:text-amber-400",
    bg: "bg-amber-50 dark:bg-amber-900/20",
  },
  AI_GENERATED: {
    icon: Sparkles,
    dot: "bg-purple-500",
    iconColor: "text-purple-600 dark:text-purple-400",
    bg: "bg-purple-50 dark:bg-purple-900/20",
  },
  INTERVIEW_SCHEDULED: {
    icon: Calendar,
    dot: "bg-emerald-500",
    iconColor: "text-emerald-600 dark:text-emerald-400",
    bg: "bg-emerald-50 dark:bg-emerald-900/20",
  },
  JOB_SAVED: {
    icon: Bookmark,
    dot: "bg-sky-500",
    iconColor: "text-sky-600 dark:text-sky-400",
    bg: "bg-sky-50 dark:bg-sky-900/20",
  },
};

// ─── Component ────────────────────────────────────────────────────────────────

export default function ActivityFeed({ activities }: ActivityFeedProps) {
  if (activities.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-12 text-center">
        <p className="text-sm text-gray-400 dark:text-gray-500">No recent activity</p>
      </div>
    );
  }

  return (
    <div className="flow-root">
      <ul className="-mb-8">
        {activities.map((activity, index) => {
          const config = ACTIVITY_CONFIG[activity.type];
          const IconComponent = activity.icon ?? config.icon;
          const isLast = index === activities.length - 1;

          return (
            <motion.li
              key={activity.id}
              initial={{ opacity: 0, x: -8 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: index * 0.05 }}
            >
              <div className="relative pb-8">
                {/* Connecting line */}
                {!isLast && (
                  <span
                    className="absolute left-4 top-8 -ml-px h-full w-0.5 bg-gray-200 dark:bg-gray-800"
                    aria-hidden="true"
                  />
                )}

                <div className="relative flex items-start gap-3">
                  {/* Icon circle */}
                  <span
                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${config.bg} ring-4 ring-white dark:ring-gray-900`}
                  >
                    <IconComponent size={14} className={config.iconColor} />
                  </span>

                  {/* Content */}
                  <div className="min-w-0 flex-1 pt-0.5">
                    <p className="text-sm text-gray-700 dark:text-gray-300">
                      {activity.description}{" "}
                      <span className="font-semibold text-gray-900 dark:text-white">
                        {activity.entityName}
                      </span>
                    </p>
                    <p className="mt-0.5 text-xs text-gray-400 dark:text-gray-500">
                      {timeAgo(activity.timestamp)}
                    </p>
                  </div>

                  {/* Dot indicator */}
                  <span
                    className={`mt-1.5 flex h-2 w-2 shrink-0 rounded-full ${config.dot}`}
                    aria-hidden="true"
                  />
                </div>
              </div>
            </motion.li>
          );
        })}
      </ul>
    </div>
  );
}
