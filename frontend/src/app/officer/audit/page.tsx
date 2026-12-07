"use client";

import React, { useEffect, useState, useCallback } from "react";
import {
  History,
  RefreshCw,
  FileCode,
  X,
} from "lucide-react";
import { api } from "@/lib/api";

export default function AuditTrailPage() {
  const [events, setEvents] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [actionFilter, setActionFilter] = useState<string>("");
  const [actorFilter, setActorFilter] = useState<string>("");
  const [selectedEvent, setSelectedEvent] = useState<any | null>(null);

  const fetchAuditEvents = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.getAuditEvents(
        actionFilter || undefined,
        actorFilter || undefined
      );
      setEvents(data);
    } catch (err: any) {
      setError(err.message || "Failed to load audit records.");
    } finally {
      setLoading(false);
    }
  }, [actionFilter, actorFilter]);

  useEffect(() => {
    fetchAuditEvents();
  }, [fetchAuditEvents]);

  return (
    <div className="space-y-5">
      {/* Header and Filter Controls */}
      <div className="bg-[#12151a] border border-[#2a3039] rounded-lg p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 shadow-sm">
        <div>
          <h2 className="text-base sm:text-lg font-bold text-white flex items-center gap-2">
            <History className="w-5 h-5 text-indigo-400 shrink-0" />
            <span>Immutable Administrative Audit Trail</span>
          </h2>
          <p className="text-xs text-[#8590a0] mt-0.5">
            Compliance and accountability records for all incident reviews, alert broadcasts, and user actions
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <select
            aria-label="Filter Audit Logs by Action"
            value={actionFilter}
            onChange={(e) => setActionFilter(e.target.value)}
            className="h-9 bg-[#0b0d11] text-xs text-slate-200 border border-[#2a3039] rounded-lg px-3 focus:outline-none focus:ring-1 focus:ring-orange-500 font-medium"
          >
            <option value="">All Actions</option>
            <option value="report_decision_verified">Verified Reports</option>
            <option value="report_decision_rejected">Rejected Reports</option>
            <option value="report_reopened">Reopened Reports</option>
            <option value="report_assigned">Officer Assignments</option>
            <option value="alert_issued">Alerts Issued</option>
            <option value="alert_cancelled">Alerts Cancelled</option>
            <option value="report_submitted">Citizen Submissions</option>
          </select>

          <input
            aria-label="Filter by actor email"
            type="text"
            placeholder="Filter by actor email..."
            value={actorFilter}
            onChange={(e) => setActorFilter(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && fetchAuditEvents()}
            className="h-9 bg-[#0b0d11] text-xs text-slate-200 border border-[#2a3039] rounded-lg px-3 focus:outline-none focus:ring-1 focus:ring-orange-500"
          />

          <button
            type="button"
            onClick={fetchAuditEvents}
            className="h-9 text-xs bg-[#0b0d11] hover:bg-[#1a1e25] text-slate-200 border border-[#2a3039] px-3.5 rounded-lg inline-flex items-center gap-1.5 font-semibold whitespace-nowrap transition"
          >
            <RefreshCw className={`w-3.5 h-3.5 shrink-0 ${loading ? "animate-spin" : ""}`} />
            <span>Search</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="bg-red-950/60 border border-red-800 p-3 rounded-lg text-xs text-red-300">
          {error}
        </div>
      )}

      {/* Events Table */}
      <div className="bg-[#12151a] border border-[#2a3039] rounded-lg overflow-hidden shadow-sm">
        <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Scrollable audit trail table">
          <table className="w-full text-left text-xs text-slate-300 border-collapse">
            <thead className="bg-[#0b0d11] text-[#8590a0] text-[11px] font-bold uppercase tracking-wider border-b border-[#2a3039]">
              <tr>
                <th className="py-3 px-4 whitespace-nowrap">Log ID</th>
                <th className="py-3 px-4 whitespace-nowrap">Action</th>
                <th className="py-3 px-4 whitespace-nowrap">Actor</th>
                <th className="py-3 px-4 whitespace-nowrap">Affected Record</th>
                <th className="py-3 px-4 whitespace-nowrap">Timestamp</th>
                <th className="py-3 px-4 text-right whitespace-nowrap">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#232831]">
              {loading ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-slate-400">
                    <RefreshCw className="w-6 h-6 animate-spin mx-auto mb-2 text-indigo-400" />
                    <span>Loading audit records...</span>
                  </td>
                </tr>
              ) : events.length > 0 ? (
                events.map((evt) => (
                  <tr key={evt.id} className="hover:bg-[#1a1e25] transition align-middle">
                    <td className="py-3 px-4 font-mono font-bold text-[#8590a0] tabular-nums whitespace-nowrap">
                      #{evt.id}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span className="font-bold text-indigo-300 bg-indigo-950/60 border border-indigo-800/80 px-2 py-0.5 rounded text-[11px]">
                        {evt.action.replace(/_/g, " ").toUpperCase()}
                      </span>
                    </td>
                    <td className="py-3 px-4 font-medium text-slate-200 whitespace-nowrap">
                      {evt.actor}
                    </td>
                    <td className="py-3 px-4 font-mono text-[11px] text-[#8590a0] tabular-nums whitespace-nowrap">
                      {evt.affected_record}
                    </td>
                    <td className="py-3 px-4 text-[#8590a0] text-[11px] tabular-nums whitespace-nowrap">
                      {new Date(evt.timestamp).toLocaleString()}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => setSelectedEvent(evt)}
                        className="h-8 bg-[#1a1e25] hover:bg-slate-700 border border-[#2a3039] text-slate-200 px-3 rounded text-xs font-medium transition"
                      >
                        Inspect
                      </button>
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-[#8590a0]">
                    No audit records match the current filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Audit Detail Inspector Modal */}
      {selectedEvent && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-xl max-w-lg w-full p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                <FileCode className="w-5 h-5 text-indigo-400" />
                <span className="font-bold text-sm text-white">
                  Audit Record #{selectedEvent.id}
                </span>
              </div>
              <button
                type="button"
                aria-label="Close audit detail"
                onClick={() => setSelectedEvent(null)}
                className="text-slate-400 hover:text-white p-1.5 rounded-lg hover:bg-[#1a1e25] transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2 text-xs text-slate-300">
              <div className="bg-slate-950 p-3 rounded-lg border border-slate-800 space-y-1">
                <p><strong>Action:</strong> {selectedEvent.action}</p>
                <p><strong>Actor:</strong> {selectedEvent.actor}</p>
                <p><strong>Target Record:</strong> {selectedEvent.affected_record}</p>
                <p><strong>Recorded At:</strong> {new Date(selectedEvent.timestamp).toLocaleString()}</p>
              </div>

              <div>
                <span className="text-[11px] font-bold uppercase text-slate-400 block mb-1">
                  Metadata & Parameters:
                </span>
                <pre className="bg-slate-950 border border-slate-800 p-3 rounded-lg text-[11px] font-mono text-emerald-300 overflow-x-auto">
                  {JSON.stringify(selectedEvent.details, null, 2)}
                </pre>
              </div>
            </div>

            <button
              onClick={() => setSelectedEvent(null)}
              className="w-full bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold py-2 rounded text-xs transition"
            >
              Close
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
