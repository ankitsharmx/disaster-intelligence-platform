"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  FileText,
  Clock,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Send,
  Map,
  History,
  Activity,
  RefreshCw,
  AlertCircle,
  UserCheck,
  Cpu,
  ShieldAlert,
  Route as RouteIcon,
} from "lucide-react";
import { api } from "@/lib/api";
import MetricCard from "@/components/dashboard/MetricCard";
import WorkflowCard from "@/components/dashboard/WorkflowCard";

export default function OfficerDashboardPage() {
  const [metricsData, setMetricsData] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchMetrics = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.getOfficerMetrics();
      setMetricsData(data);
    } catch (err: any) {
      setError(err.message || "Failed to retrieve command metrics.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchMetrics();

    // Listen for live WebSocket broadcasts from officer layout
    const handleWsEvent = (_e: any) => {
      fetchMetrics();
    };

    window.addEventListener("officer_ws_message", handleWsEvent);
    return () => window.removeEventListener("officer_ws_message", handleWsEvent);
  }, []);

  const metrics = metricsData?.metrics || {
    submitted: 0,
    under_review: 0,
    verified: 0,
    rejected: 0,
    resolved: 0,
    unresolved: 0,
    total_reports: 0,
    active_alerts: 0,
  };

  const workflowCount = metrics.submitted + metrics.under_review;

  return (
    <div className="space-y-6">
      {/* Top Controls & Refresh */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-white flex items-center gap-2">
            <Activity className="w-5 h-5 text-indigo-400" />
            <span>Incident Response Operations Summary</span>
          </h2>
          <p className="text-xs text-slate-400 max-w-2xl">
            Real-time status of field reports and active disaster advisories within assigned boundary
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={fetchMetrics}
            className="h-9 text-xs bg-[#12151a] hover:bg-[#1a1e25] text-slate-200 border border-[#2a3039] px-3 rounded-lg inline-flex items-center gap-1.5 font-semibold whitespace-nowrap transition"
          >
            <RefreshCw className={`w-3.5 h-3.5 shrink-0 ${loading ? "animate-spin" : ""}`} />
            <span>Refresh Counts</span>
          </button>
          <Link
            href="/officer/alerts/new"
            className="h-9 text-xs bg-orange-700 hover:bg-orange-600 text-white font-bold px-3.5 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap transition shadow-sm"
          >
            <Send className="w-3.5 h-3.5 shrink-0" />
            <span>Compose Alert</span>
          </Link>
        </div>
      </div>

      {error && (
        <div className="bg-red-950/60 border border-red-800 p-3 rounded-xl flex items-center gap-2 text-xs text-red-300">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Primary Operational Metric Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <MetricCard
          title="Submitted"
          value={metrics.submitted}
          icon={FileText}
          status="info"
          description="Awaiting officer triage"
        />
        <MetricCard
          title="Under Review"
          value={metrics.under_review}
          icon={Clock}
          status="moderate"
          description="Assigned to ground officer"
        />
        <MetricCard
          title="Verified"
          value={metrics.verified}
          icon={CheckCircle2}
          status="verified"
          description="Published to public map"
        />
        <MetricCard
          title="Rejected"
          value={metrics.rejected}
          icon={XCircle}
          status="rejected"
          description="Unsubstantiated or duplicates"
        />
        <MetricCard
          title="Unresolved"
          value={metrics.unresolved}
          icon={AlertTriangle}
          status="critical"
          description="Active field incidents"
          animation
        />
        <MetricCard
          title="Active Alerts"
          value={metrics.active_alerts}
          icon={ShieldAlert}
          status="high"
          description="Broadcasted bulletins"
        />
      </div>

      {/* Main Grid: Operational Quick Links & Recent Activity Feed */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
        {/* Quick Operational Workflows */}
        <div className="space-y-2.5">
          <h3 className="text-xs font-bold text-slate-300 uppercase tracking-wider flex items-center gap-2 pb-1">
            <UserCheck className="w-4 h-4 text-indigo-400 shrink-0" />
            <span>Operational Workflows</span>
          </h3>

          <WorkflowCard
            href="/officer/queue"
            title="Verification Queue"
            description="Review and validate citizen reports"
            icon={CheckCircle2}
            statusColor="blue"
            count={workflowCount}
            badge="Action"
            badgeVariant="warning"
          />

          <WorkflowCard
            href="/officer/alerts/new"
            title="Compose Disaster Alert"
            description="Draft or issue geo-targeted warnings"
            icon={Send}
            statusColor="orange"
          />

          <WorkflowCard
            href="/officer/map"
            title="Officer Operational Map"
            description="Inspect reports by verification status"
            icon={Map}
            statusColor="purple"
          />

          <WorkflowCard
            href="/officer/intelligence"
            title="Risk & ML Engine"
            description="Inspect v2 model & duplicate clusters"
            icon={Cpu}
            statusColor="indigo"
          />

          <WorkflowCard
            href="/officer/response"
            title="Response Planner"
            description="Flood-aware routing & allocation"
            icon={RouteIcon}
            statusColor="emerald"
          />

          <WorkflowCard
            href="/officer/audit"
            title="Audit Trail & History"
            description="Verify officer actions and compliance"
            icon={History}
            statusColor="rose"
          />
        </div>

        {/* Recent Activity / Audit Feed */}
        <div className="lg:col-span-2 bg-[#12151a] border border-[#2a3039] rounded-lg p-5 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#2a3039] pb-3">
            <h3 className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-2">
              <History className="w-4 h-4 text-indigo-400 shrink-0" />
              <span>Live Operational Event Feed</span>
            </h3>
            <span className="text-[11px] text-[#8590a0]">
              Auto-updating via WebSockets
            </span>
          </div>

          <div className="space-y-2 max-h-[430px] overflow-y-auto pr-1">
            {metricsData?.recent_activity?.length > 0 ? (
              metricsData.recent_activity.map((event: any) => (
                <div
                  key={event.id}
                  className="bg-[#0b0d11] p-3 rounded-lg border border-[#232831] flex items-center justify-between gap-4 text-xs hover:border-[#2a3039] transition"
                >
                  <div className="space-y-0.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-slate-200">
                        {event.action.replace(/_/g, " ").toUpperCase()}
                      </span>
                      <span className="text-[11px] bg-[#1a1e25] border border-[#2a3039] text-slate-300 px-1.5 py-0.5 rounded font-mono tabular-nums">
                        {event.affected_record}
                      </span>
                    </div>
                    <span className="text-[11px] text-[#8590a0] block truncate">
                      Actor: <span className="text-slate-300">{event.actor}</span> &middot;{" "}
                      {event.jurisdiction || "District Command"}
                    </span>
                  </div>

                  <span className="text-[11px] text-[#8590a0] tabular-nums whitespace-nowrap shrink-0">
                    {new Date(event.timestamp).toLocaleString()}
                  </span>
                </div>
              ))
            ) : (
              <div className="text-center py-10">
                <History className="w-8 h-8 text-slate-600 mx-auto mb-2" />
                <p className="text-xs text-slate-400">No recent activity logged yet.</p>
                <p className="text-[11px] text-[#8590a0] mt-1">
                  Events will appear here in real-time.
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}