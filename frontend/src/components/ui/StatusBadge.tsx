"use client";

import React from "react";
import { LucideIcon } from "lucide-react";

interface StatusBadgeProps {
  status: "critical" | "high" | "moderate" | "low" | "verified" | "pending" | "rejected" | "resolved" | "info" | "unknown";
  text?: string;
  icon?: LucideIcon;
  animated?: boolean;
  badge?: boolean;
}

const statusConfigs = {
  critical: {
    bg: "bg-red-900",
    text: "text-red-300",
    border: "border-red-800",
    label: "CRITICAL",
  },
  high: {
    bg: "bg-orange-900",
    text: "text-orange-300",
    border: "border-orange-800",
    label: "HIGH",
  },
  moderate: {
    bg: "bg-amber-900",
    text: "text-amber-300",
    border: "border-amber-800",
    label: "MODERATE",
  },
  low: {
    bg: "bg-emerald-900",
    text: "text-emerald-300",
    border: "border-emerald-800",
    label: "LOW",
  },
  verified: {
    bg: "bg-emerald-900",
    text: "text-emerald-300",
    border: "border-emerald-800",
    label: "VERIFIED",
  },
  pending: {
    bg: "bg-amber-900",
    text: "text-amber-300",
    border: "border-amber-800",
    label: "PENDING",
  },
  rejected: {
    bg: "bg-rose-900",
    text: "text-rose-300",
    border: "border-rose-800",
    label: "REJECTED",
  },
  resolved: {
    bg: "bg-emerald-900",
    text: "text-emerald-300",
    border: "border-emerald-800",
    label: "RESOLVED",
  },
  info: {
    bg: "bg-blue-900",
    text: "text-blue-300",
    border: "border-blue-800",
    label: "INFO",
  },
  unknown: {
    bg: "bg-slate-900",
    text: "text-slate-300",
    border: "border-slate-800",
    label: "UNKNOWN",
  },
};

export default function StatusBadge({
  status,
  text,
  icon: Icon,
  animated = false,
  badge = true
}: StatusBadgeProps) {
  const config = statusConfigs[status];
  const animationClass = animated ? "animate-pulse-slow" : "";

  if (badge) {
    return (
      <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-lg border ${config.bg} ${config.text} ${config.border} ${animationClass}`}>
        {Icon && <Icon className="w-3 h-3" />}
        <span>{text || config.label}</span>
      </span>
    );
  }

  // Non-badge version for larger displays
  return (
    <span className={`inline-flex items-center gap-2 px-3 py-1.5 text-sm font-semibold rounded-lg border ${config.bg} ${config.text} ${config.border} ${animationClass}`}>
      {Icon && <Icon className="w-4 h-4" />}
      <span>{text || config.label}</span>
    </span>
  );
}