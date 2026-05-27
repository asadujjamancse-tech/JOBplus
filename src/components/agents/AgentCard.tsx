"use client";

import React from "react";
import { Loader2, Zap, type LucideIcon } from "lucide-react";
import { motion } from "framer-motion";
import { cn } from "@/lib/utils";

// ─── Types ────────────────────────────────────────────────────────────────────

interface AgentCardProps {
  type: string;
  name: string;
  description: string;
  icon: LucideIcon;
  color: string;
  onLaunch: () => void;
  isRunning?: boolean;
}

// ─── Component ────────────────────────────────────────────────────────────────

export default function AgentCard({
  type: _type,
  name,
  description,
  icon: Icon,
  color,
  onLaunch,
  isRunning = false,
}: AgentCardProps) {
  return (
    <motion.div
      whileHover={{ y: -4, boxShadow: "0 16px 32px -8px rgba(0,0,0,0.14)" }}
      whileTap={{ scale: 0.98 }}
      transition={{ duration: 0.2 }}
      className="flex flex-col gap-4 rounded-2xl border border-gray-200 bg-white p-5 shadow-sm dark:border-gray-800 dark:bg-gray-900"
    >
      {/* Icon */}
      <div
        className={cn(
          "flex h-12 w-12 items-center justify-center rounded-xl",
          color
        )}
      >
        <Icon size={22} className="text-white" />
      </div>

      {/* Text */}
      <div className="flex-1">
        <h3 className="text-sm font-semibold text-gray-900 dark:text-white">{name}</h3>
        <p className="mt-1 text-xs leading-relaxed text-gray-500 dark:text-gray-400">
          {description}
        </p>
      </div>

      {/* Launch button */}
      <button
        type="button"
        onClick={onLaunch}
        disabled={isRunning}
        className={cn(
          "flex w-full items-center justify-center gap-2 rounded-xl py-2.5 text-sm font-semibold transition-all",
          isRunning
            ? "cursor-not-allowed bg-gray-100 text-gray-400 dark:bg-gray-800 dark:text-gray-500"
            : `${color} text-white hover:opacity-90 shadow-sm active:scale-95`
        )}
        aria-label={isRunning ? `${name} is running` : `Launch ${name}`}
      >
        {isRunning ? (
          <>
            <Loader2 size={14} className="animate-spin" />
            Running…
          </>
        ) : (
          <>
            <Zap size={14} />
            Launch
          </>
        )}
      </button>
    </motion.div>
  );
}
