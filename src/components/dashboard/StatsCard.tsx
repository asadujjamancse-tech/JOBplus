"use client";

import React from "react";
import { TrendingUp, TrendingDown, type LucideIcon } from "lucide-react";
import { motion } from "framer-motion";
import { cn } from "@/lib/utils";

// ─── Types ────────────────────────────────────────────────────────────────────

type ColorVariant = "blue" | "green" | "purple" | "orange" | "red";

interface StatsCardProps {
  title: string;
  value: string | number;
  change?: number;
  changeLabel?: string;
  icon: LucideIcon;
  color: ColorVariant;
}

// ─── Color Maps ───────────────────────────────────────────────────────────────

const colorConfig: Record<
  ColorVariant,
  { bg: string; iconBg: string; iconColor: string; gradient: string }
> = {
  blue: {
    bg: "bg-white dark:bg-gray-900",
    iconBg: "bg-blue-100 dark:bg-blue-900/30",
    iconColor: "text-blue-600 dark:text-blue-400",
    gradient: "from-blue-50/60 to-white dark:from-blue-900/10 dark:to-gray-900",
  },
  green: {
    bg: "bg-white dark:bg-gray-900",
    iconBg: "bg-emerald-100 dark:bg-emerald-900/30",
    iconColor: "text-emerald-600 dark:text-emerald-400",
    gradient: "from-emerald-50/60 to-white dark:from-emerald-900/10 dark:to-gray-900",
  },
  purple: {
    bg: "bg-white dark:bg-gray-900",
    iconBg: "bg-purple-100 dark:bg-purple-900/30",
    iconColor: "text-purple-600 dark:text-purple-400",
    gradient: "from-purple-50/60 to-white dark:from-purple-900/10 dark:to-gray-900",
  },
  orange: {
    bg: "bg-white dark:bg-gray-900",
    iconBg: "bg-orange-100 dark:bg-orange-900/30",
    iconColor: "text-orange-600 dark:text-orange-400",
    gradient: "from-orange-50/60 to-white dark:from-orange-900/10 dark:to-gray-900",
  },
  red: {
    bg: "bg-white dark:bg-gray-900",
    iconBg: "bg-red-100 dark:bg-red-900/30",
    iconColor: "text-red-600 dark:text-red-400",
    gradient: "from-red-50/60 to-white dark:from-red-900/10 dark:to-gray-900",
  },
};

// ─── Component ────────────────────────────────────────────────────────────────

export default function StatsCard({
  title,
  value,
  change,
  changeLabel,
  icon: Icon,
  color,
}: StatsCardProps) {
  const cfg = colorConfig[color];
  const isPositive = typeof change === "number" && change >= 0;
  const isNegative = typeof change === "number" && change < 0;

  return (
    <motion.div
      whileHover={{ y: -4, boxShadow: "0 12px 28px -4px rgba(0,0,0,0.12)" }}
      transition={{ duration: 0.2 }}
      className={cn(
        "relative overflow-hidden rounded-2xl border border-gray-200 bg-gradient-to-br p-5 dark:border-gray-800",
        cfg.gradient
      )}
    >
      {/* Subtle decorative circle */}
      <div className="pointer-events-none absolute -right-6 -top-6 h-24 w-24 rounded-full opacity-10 blur-2xl" />

      <div className="flex items-start justify-between gap-4">
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium text-gray-500 dark:text-gray-400">{title}</p>
          <p className="mt-1 text-3xl font-bold tracking-tight text-gray-900 dark:text-white">
            {value}
          </p>

          {typeof change === "number" && (
            <div className="mt-2 flex items-center gap-1.5">
              <span
                className={cn(
                  "inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-xs font-semibold",
                  isPositive && "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400",
                  isNegative && "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400",
                  change === 0 && "bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-400"
                )}
              >
                {isPositive && <TrendingUp size={10} />}
                {isNegative && <TrendingDown size={10} />}
                {change > 0 ? "+" : ""}
                {change}%
              </span>
              {changeLabel && (
                <span className="text-xs text-gray-400 dark:text-gray-500">{changeLabel}</span>
              )}
            </div>
          )}
        </div>

        {/* Icon */}
        <div
          className={cn(
            "flex h-12 w-12 shrink-0 items-center justify-center rounded-xl",
            cfg.iconBg
          )}
        >
          <Icon size={22} className={cfg.iconColor} />
        </div>
      </div>
    </motion.div>
  );
}
