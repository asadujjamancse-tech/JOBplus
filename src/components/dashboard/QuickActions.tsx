"use client";

import React from "react";
import Link from "next/link";
import { Briefcase, FileSearch, PenLine, MessageSquare } from "lucide-react";
import { motion } from "framer-motion";

// ─── Types ────────────────────────────────────────────────────────────────────

interface QuickAction {
  label: string;
  href: string;
  icon: React.ElementType;
  gradient: string;
  shadow: string;
}

// ─── Data ─────────────────────────────────────────────────────────────────────

const QUICK_ACTIONS: QuickAction[] = [
  {
    label: "Find Jobs",
    href: "/jobs",
    icon: Briefcase,
    gradient: "from-indigo-500 to-blue-600",
    shadow: "shadow-indigo-200 dark:shadow-indigo-900",
  },
  {
    label: "Optimize Resume",
    href: "/resume",
    icon: FileSearch,
    gradient: "from-purple-500 to-violet-600",
    shadow: "shadow-purple-200 dark:shadow-purple-900",
  },
  {
    label: "Write Cover Letter",
    href: "/agents?tool=cover-letter",
    icon: PenLine,
    gradient: "from-emerald-500 to-teal-600",
    shadow: "shadow-emerald-200 dark:shadow-emerald-900",
  },
  {
    label: "Interview Prep",
    href: "/agents?tool=interview",
    icon: MessageSquare,
    gradient: "from-orange-500 to-amber-600",
    shadow: "shadow-orange-200 dark:shadow-orange-900",
  },
];

// ─── Component ────────────────────────────────────────────────────────────────

export default function QuickActions() {
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      {QUICK_ACTIONS.map((action, index) => {
        const Icon = action.icon;
        return (
          <motion.div
            key={action.href}
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: index * 0.08 }}
            whileHover={{ y: -3, scale: 1.02 }}
            whileTap={{ scale: 0.97 }}
          >
            <Link
              href={action.href}
              className={`flex flex-col items-center gap-3 rounded-2xl bg-gradient-to-br ${action.gradient} p-4 shadow-md ${action.shadow} transition-shadow hover:shadow-lg`}
            >
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/20 backdrop-blur-sm">
                <Icon size={20} className="text-white" />
              </div>
              <span className="text-sm font-semibold text-white">{action.label}</span>
            </Link>
          </motion.div>
        );
      })}
    </div>
  );
}
