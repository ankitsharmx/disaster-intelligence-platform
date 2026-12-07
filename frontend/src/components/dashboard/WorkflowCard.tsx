"use client";

import React from "react";
import Link from "next/link";
import { LucideIcon, ArrowRight } from "lucide-react";

interface WorkflowCardProps {
  href: string;
  title: string;
  description: string;
  icon: LucideIcon;
  statusColor?: "blue" | "orange" | "purple" | "emerald" | "indigo" | "rose";
  count?: number;
  badge?: string;
  badgeVariant?: "critical" | "warning" | "success";
}

export default function WorkflowCard({
  href,
  title,
  description,
  icon: Icon,
  statusColor = "blue",
  count,
  badge,
  badgeVariant = "warning",
}: WorkflowCardProps) {
  const colorClasses = {
    blue: "bg-blue-500/10 border-blue-500/25 text-blue-400",
    orange: "bg-orange-500/10 border-orange-500/25 text-orange-400",
    purple: "bg-purple-500/10 border-purple-500/25 text-purple-400",
    emerald: "bg-emerald-500/10 border-emerald-500/25 text-emerald-400",
    indigo: "bg-indigo-500/10 border-indigo-500/25 text-indigo-400",
    rose: "bg-rose-500/10 border-rose-500/25 text-rose-400",
  };

  const badgeClasses = {
    critical: "bg-red-950 text-red-300 border-red-800",
    warning: "bg-amber-950 text-amber-300 border-amber-800",
    success: "bg-emerald-950 text-emerald-300 border-emerald-800",
  };

  return (
    <Link
      href={href}
      className="bg-[#12151a] hover:bg-[#1a1e25] border border-[#2a3039] hover:border-slate-600 p-3.5 rounded-lg flex items-center justify-between gap-3 transition group shadow-sm"
    >
      <div className="flex items-center gap-3 min-w-0">
        <div className={`${colorClasses[statusColor]} border p-2.5 rounded-lg shrink-0`}>
          <Icon className="w-4 h-4" />
        </div>
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="font-semibold text-sm text-white truncate">{title}</span>
            {count !== undefined && (
              <span
                className={`text-[11px] font-bold px-2 py-0.5 rounded border tabular-nums shrink-0 ${
                  badgeClasses[badgeVariant]
                }`}
              >
                {count}
              </span>
            )}
            {badge && (
              <span
                className={`text-[10px] font-bold px-2 py-0.5 rounded border uppercase shrink-0 ${
                  badgeClasses[badgeVariant]
                }`}
              >
                {badge}
              </span>
            )}
          </div>
          <span className="text-xs text-[#8590a0] block truncate mt-0.5">{description}</span>
        </div>
      </div>
      <ArrowRight className="w-4 h-4 text-[#8590a0] group-hover:text-white group-hover:translate-x-0.5 transition shrink-0" />
    </Link>
  );
}
