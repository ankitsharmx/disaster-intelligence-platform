"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  CheckSquare,
  Send,
  Map,
  History,
  UserCheck,
  Cpu,
  LogOut,
  AlertOctagon,
} from "lucide-react";
import { api, getWsBase, PORTAL_MODE } from "@/lib/api";
import { BrandMark } from "@/components/icons";

const ALLOWED_OFFICER_ROLES = new Set(["district_officer", "state_admin", "system_admin"]);

interface AuthenticatedOfficer {
  email: string;
  role: string;
  assigned_district_id?: number | null;
  assigned_state_id?: number | null;
}

type AuthState = "checking" | "unauthenticated" | "forbidden_citizen" | "authenticated";

export default function OfficerLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isAdminPortal = PORTAL_MODE === "admin";

  const [authState, setAuthState] = useState<AuthState>("checking");
  const [currentUser, setCurrentUser] = useState<AuthenticatedOfficer | null>(null);
  const [wsConnected, setWsConnected] = useState<boolean>(false);
  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [authError, setAuthError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Verify existing token strictly against /auth/me + /officer/metrics (never auto-login)
  useEffect(() => {
    if (!isAdminPortal) return;

    let cancelled = false;
    async function verifySession() {
      const token = api.getToken();
      if (!token) {
        if (!cancelled) setAuthState("unauthenticated");
        return;
      }

      try {
        const me = await api.getMe();
        const role = String(me?.role || "").toLowerCase();
        if (!ALLOWED_OFFICER_ROLES.has(role)) {
          api.setToken(null);
          if (!cancelled) {
            setCurrentUser(null);
            setAuthError("Access Denied: Citizen accounts are prohibited from accessing the Government Admin Portal.");
            setAuthState("forbidden_citizen");
          }
          return;
        }

        const metrics = await api.getOfficerMetrics();
        if (!cancelled) {
          setCurrentUser({
            email: me?.email || "Authenticated Officer",
            role: metrics?.jurisdiction?.role || role,
            assigned_district_id: metrics?.jurisdiction?.assigned_district_id,
            assigned_state_id: metrics?.jurisdiction?.assigned_state_id,
          });
          setAuthError(null);
          setAuthState("authenticated");
        }
      } catch {
        api.setToken(null);
        if (!cancelled) {
          setCurrentUser(null);
          setAuthState("unauthenticated");
        }
      }
    }

    verifySession();
    return () => {
      cancelled = true;
    };
  }, [isAdminPortal]);

  // Connect authenticated Officer WebSocket ONLY after officer role is verified
  useEffect(() => {
    if (!isAdminPortal || authState !== "authenticated") {
      setWsConnected(false);
      return;
    }

    const token = api.getToken();
    if (!token) return;

    let ws: WebSocket | null = null;
    let pingInterval: ReturnType<typeof setInterval> | null = null;

    try {
      const wsUrl = `${getWsBase()}/api/v1/officer/ws?token=${encodeURIComponent(token)}`;
      ws = new WebSocket(wsUrl);

      ws.onopen = () => {
        setWsConnected(true);
        pingInterval = setInterval(() => {
          if (ws?.readyState === WebSocket.OPEN) {
            ws.send("ping");
          }
        }, 15000);
      };

      ws.onmessage = (event) => {
        if (event.data === "pong") return;
        try {
          const msg = JSON.parse(event.data);
          window.dispatchEvent(new CustomEvent("officer_ws_message", { detail: msg }));
        } catch {
          // ignore non-json
        }
      };

      ws.onclose = () => {
        setWsConnected(false);
        if (pingInterval) clearInterval(pingInterval);
      };

      ws.onerror = () => {
        setWsConnected(false);
      };
    } catch {
      setWsConnected(false);
    }

    return () => {
      if (pingInterval) clearInterval(pingInterval);
      if (ws) ws.close();
    };
  }, [isAdminPortal, authState]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setSubmitting(true);
    try {
      const res = await api.login(loginEmail.trim(), loginPassword);
      const role = String(res?.role || "").toLowerCase();
      if (!ALLOWED_OFFICER_ROLES.has(role)) {
        api.setToken(null);
        setCurrentUser(null);
        setAuthState("forbidden_citizen");
        setAuthError(
          "Access Denied: Citizen credentials cannot open the Government/Admin Portal. District Officer, State Admin, or System Admin credentials are required."
        );
        return;
      }

      const metrics = await api.getOfficerMetrics();
      setCurrentUser({
        email: res.email || loginEmail.trim(),
        role: metrics?.jurisdiction?.role || role,
        assigned_district_id: metrics?.jurisdiction?.assigned_district_id,
        assigned_state_id: metrics?.jurisdiction?.assigned_state_id,
      });
      setLoginPassword("");
      setAuthState("authenticated");
    } catch (err: unknown) {
      api.setToken(null);
      setAuthError(err instanceof Error ? err.message : "Authentication failed.");
      setAuthState("unauthenticated");
    } finally {
      setSubmitting(false);
    }
  };

  const handleLogout = () => {
    void api.logout();
    setCurrentUser(null);
    setWsConnected(false);
    setLoginPassword("");
    setAuthError(null);
    setAuthState("unauthenticated");
  };

  // Hard block if ever reached outside the dedicated Admin Portal port/mode
  if (!isAdminPortal) {
    return (
      <div className="max-w-lg mx-auto mt-12 bg-slate-900 border border-red-900/70 rounded-2xl p-8 text-center space-y-4 shadow-2xl">
        <div className="w-12 h-12 rounded-full bg-red-950 border border-red-800 flex items-center justify-center mx-auto text-red-400">
          <AlertOctagon className="w-6 h-6" />
        </div>
        <h1 className="text-xl font-bold text-white">403 — Access Forbidden</h1>
        <p className="text-xs text-slate-300 leading-relaxed">
          The Government &amp; Officer Admin Portal cannot be accessed from the Citizen Portal. Authorized emergency personnel must sign in on the dedicated Admin Portal.
        </p>
      </div>
    );
  }

  // Neutral loading screen while checking existing JWT before any child view renders
  if (authState === "checking") {
    return (
      <div className="min-h-[60vh] flex items-center justify-center">
        <div className="text-center space-y-3">
          <div className="w-9 h-9 border-2 border-indigo-500 border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-xs text-slate-400 font-medium">Verifying official credentials &amp; jurisdiction...</p>
        </div>
      </div>
    );
  }

  // Strict Officer / Admin Sign-In Gate (citizens & anonymous users blocked from all admin views)
  if (authState !== "authenticated" || !currentUser) {
    return (
      <div className="max-w-md mx-auto mt-10 bg-[#12151a] border border-[#2a3039] rounded-lg p-7 space-y-5 shadow-2xl">
        <div className="flex items-center gap-3 border-b border-[#2a3039] pb-4">
          <BrandMark size={36} />
          <div>
            <h1 className="text-base font-bold text-white tracking-wide">
              Government Command Sign In
            </h1>
            <p className="text-xs text-[#8590a0]">
              Restricted to District Officers, State Admins &amp; System Admins
            </p>
          </div>
        </div>

        {authError && (
          <div className="bg-red-950/60 border border-red-800 p-3 rounded-lg text-xs text-red-200 flex items-start gap-2">
            <AlertOctagon className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
            <span>{authError}</span>
          </div>
        )}

        <form onSubmit={handleLogin} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="officer-login-email" className="text-xs font-semibold text-slate-300 block">
              Official Email
            </label>
            <input
              id="officer-login-email"
              type="email"
              required
              autoComplete="username"
              placeholder="officer@disastermgmt.gov"
              value={loginEmail}
              onChange={(e) => setLoginEmail(e.target.value)}
              className="w-full h-10 bg-[#0b0d11] border border-[#2a3039] rounded-lg px-3 text-xs text-white focus:outline-none focus:ring-2 focus:ring-orange-500"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="officer-login-password" className="text-xs font-semibold text-slate-300 block">
              Password
            </label>
            <input
              id="officer-login-password"
              type="password"
              required
              autoComplete="current-password"
              placeholder="Enter official password"
              value={loginPassword}
              onChange={(e) => setLoginPassword(e.target.value)}
              className="w-full h-10 bg-[#0b0d11] border border-[#2a3039] rounded-lg px-3 text-xs text-white focus:outline-none focus:ring-2 focus:ring-orange-500"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full h-10 bg-orange-700 hover:bg-orange-600 disabled:opacity-50 text-white font-bold rounded-lg text-xs transition flex items-center justify-center gap-2"
          >
            <UserCheck className="w-4 h-4 shrink-0" />
            <span>{submitting ? "Authenticating..." : "Authenticate & Enter Command Center"}</span>
          </button>
        </form>

        <p className="text-[11px] text-[#8590a0] text-center leading-relaxed">
          Citizen accounts are strictly blocked at both API and portal layers. Unauthorized access attempts are logged in the security audit ledger.
        </p>
      </div>
    );
  }

  const tabs = [
    { href: "/officer", label: "Dashboard Overview", icon: LayoutDashboard },
    { href: "/officer/queue", label: "Verification Queue", icon: CheckSquare },
    { href: "/officer/alerts/new", label: "Alert Composer", icon: Send },
    { href: "/officer/map", label: "Operational Map", icon: Map },
    { href: "/officer/intelligence", label: "Risk & ML Engine", icon: Cpu },
    { href: "/officer/response", label: "Response Planner", icon: Map },
    { href: "/officer/audit", label: "Audit Trail", icon: History },
  ];

  return (
    <div className="space-y-5">
      {/* Officer Command Center Header Bar (Aligned Govt Tool Header) */}
      <div className="bg-[#12151a] border border-[#2a3039] rounded-lg p-4 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4 shadow-sm">
        <div className="flex items-center gap-3 min-w-0">
          <BrandMark size={34} className="shrink-0" />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-sm sm:text-base font-bold text-white tracking-[0.06em]">
                INCIDENT RESPONSE COMMAND CENTER
              </h1>
              <span className="text-[10px] bg-indigo-950 text-indigo-300 border border-indigo-800 px-2 py-0.5 rounded uppercase font-bold tracking-wider">
                {currentUser.role.replace(/_/g, " ")}
              </span>
            </div>
            <p className="text-xs text-[#8590a0] truncate mt-0.5">
              Signed in as <strong className="text-slate-200">{currentUser.email}</strong> &middot; Operational geo-targeting &amp; verification
            </p>
          </div>
        </div>

        {/* Aligned Status, Jurisdiction & Sign Out Controls */}
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <div className="h-9 flex items-center gap-2 bg-[#0b0d11] px-3 rounded-lg border border-[#2a3039] text-xs whitespace-nowrap">
            <span className={`live-dot ${wsConnected ? "" : "off"}`} />
            <span className={wsConnected ? "text-emerald-400 font-semibold" : "text-[#8590a0]"}>
              {wsConnected ? "Live Sync Active" : "Polling Sync"}
            </span>
          </div>

          <div className="h-9 flex items-center bg-[#0b0d11] px-3 rounded-lg border border-[#2a3039] text-xs text-slate-300 whitespace-nowrap tabular-nums">
            <span className="text-[#8590a0] mr-1.5">Jurisdiction:</span>
            <strong className="text-orange-400">
              {currentUser.assigned_district_id
                ? `District #${currentUser.assigned_district_id}`
                : currentUser.assigned_state_id
                ? `State #${currentUser.assigned_state_id}`
                : "Global Command"}
            </strong>
          </div>

          <button
            type="button"
            onClick={handleLogout}
            className="h-9 bg-[#1a1e25] hover:bg-red-950/70 text-slate-200 hover:text-red-200 border border-[#2a3039] hover:border-red-800 font-semibold px-3 rounded-lg text-xs inline-flex items-center gap-1.5 whitespace-nowrap transition"
          >
            <LogOut className="w-3.5 h-3.5 shrink-0" />
            <span>Sign Out</span>
          </button>
        </div>
      </div>

      {/* Sub-Navigation Tabs (Crisp Aligned Tool Bar) */}
      <nav aria-label="Officer Command Modules" className="border-b border-[#2a3039] flex overflow-x-auto gap-1 text-xs">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = pathname === tab.href;
          return (
            <Link
              key={tab.href}
              href={tab.href}
              className={`h-10 inline-flex items-center gap-2 px-3.5 font-semibold whitespace-nowrap border-b-2 transition ${
                isActive
                  ? "border-orange-500 text-orange-400 bg-[#12151a] rounded-t-md"
                  : "border-transparent text-[#8590a0] hover:text-slate-100 hover:border-[#2a3039]"
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span>{tab.label}</span>
            </Link>
          );
        })}
      </nav>

      {/* Page Content */}
      <div>{children}</div>
    </div>
  );
}
