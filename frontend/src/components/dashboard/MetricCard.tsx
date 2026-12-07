"use client";

import React from "react";
import { LucideIcon } from "lucide-react";

interface MetricCardProps {
  title: string;
  value: number | string;
  icon: LucideIcon;
  status?: "critical" | "high" | "moderate" | "low" | "verified" | "pending" | "rejected" | "resolved" | "info";
  description?: string;
  animation?: boolean;
}

const statusAccent: Record<NonNullable<MetricCardProps["status"]>, string> = {
  critical: "text-orange-400 border-[#2a3039] border-l-4 border-l-orange-500",
  high: "text-red-400 border-[#2a3039] border-l-4 border-l-red-500",
  moderate: "text-amber-400 border-[#2a3039] border-l-4 border-l-amber-500",
  low: "text-emerald-400 border-[#2a3039] border-l-4 border-l-emerald-500",
  verified: "text-emerald-400 border-[#2a3039] border-l-4 border-l-emerald-500",
  pending: "text-amber-400 border-[#2a3039] border-l-4 border-l-amber-500",
  rejected: "text-rose-400 border-[#2a3039] border-l-4 border-l-rose-500",
  resolved: "text-emerald-400 border-[#2a3039] border-l-4 border-l-emerald-500",
  info: "text-blue-400 border-[#2a3039] border-l-4 border-l-blue-500",
};

export default function MetricCard({
  title,
  value,
  icon: Icon,
  status = "info",
  description,
  animation = false,
}: MetricCardProps) {
  const accent = statusAccent[status];

  return (
    <div
      className={`bg-[#12151a] border rounded-lg p-4 h-full flex flex-col justify-between gap-2 shadow-sm hover:border-slate-600 transition-colors ${accent} ${
        animation ? "ring-1 ring-orange-500/20" : ""
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-bold uppercase tracking-wider truncate">{title}</span>
        <Icon className="w-4 h-4 shrink-0" />
      </div>
      <div>
        <span className="text-2xl font-black text-white block tabular-nums leading-tight">
          {typeof value === "number" ? value.toLocaleString() : value}
        </span>
        {description && (
          <span className="text-[11px] text-[#8590a0] block leading-snug mt-1">
            {description}
          </span>
        )}
      </div>
    </div>
  );
}
