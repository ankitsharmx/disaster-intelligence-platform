"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Home, Map as MapIcon, Plus, Bell, User } from "lucide-react";
import { useApp } from "@/context/AppContext";
import { PORTAL_MODE } from "@/lib/api";
import { getCitizenText } from "@/lib/i18n";

export default function MobileBottomNav() {
  const pathname = usePathname();
  const { locale } = useApp();

  if (PORTAL_MODE === "admin") return null;

  const t = getCitizenText(locale);
  const isHome = pathname === "/";
  const isMap = pathname.startsWith("/map");
  const isReport = pathname.startsWith("/report") && !pathname.startsWith("/reports");
  const isAlerts = pathname.startsWith("/alerts");
  const isProfile = pathname.startsWith("/reports/my") || pathname.startsWith("/gaon-suvidha");

  return (
    <nav
      aria-label="Mobile navigation"
      className="lg:hidden fixed bottom-0 left-0 right-0 z-50 h-[76px] bg-white border-t border-[#DCE4F0] shadow-[0_-4px_16px_rgba(15,31,61,0.08)] flex items-center justify-around px-2"
    >
      <Link
        href="/"
        className={`flex flex-col items-center justify-center gap-0.5 min-w-[54px] min-h-[44px] text-xs ${
          isHome ? "text-[#0A3D91] font-bold" : "text-[#51607A] font-medium"
        }`}
      >
        <Home className="w-5 h-5" />
        <span>{t.navHome}</span>
      </Link>

      <Link
        href="/map"
        className={`flex flex-col items-center justify-center gap-0.5 min-w-[54px] min-h-[44px] text-xs ${
          isMap ? "text-[#0A3D91] font-bold" : "text-[#51607A] font-medium"
        }`}
      >
        <MapIcon className="w-5 h-5" />
        <span>{t.navMap}</span>
      </Link>

      <Link
        href="/report"
        className="flex flex-col items-center justify-center -mt-6 min-w-[64px] text-xs font-bold text-[#0A3D91]"
      >
        <span
          className={`w-14 h-14 rounded-full flex items-center justify-center text-white shadow-[0_6px_14px_rgba(10,61,145,0.35)] transition-transform active:scale-95 ${
            isReport ? "bg-[#C81E2E]" : "bg-[#0A3D91]"
          }`}
        >
          <Plus className="w-7 h-7 stroke-[2.5]" />
        </span>
        <span className="mt-1">{t.navReport}</span>
      </Link>

      <Link
        href="/alerts"
        className={`flex flex-col items-center justify-center gap-0.5 min-w-[54px] min-h-[44px] text-xs ${
          isAlerts ? "text-[#0A3D91] font-bold" : "text-[#51607A] font-medium"
        }`}
      >
        <Bell className="w-5 h-5" />
        <span>{t.navAlerts}</span>
      </Link>

      <Link
        href="/reports/my"
        className={`flex flex-col items-center justify-center gap-0.5 min-w-[54px] min-h-[44px] text-xs ${
          isProfile ? "text-[#0A3D91] font-bold" : "text-[#51607A] font-medium"
        }`}
      >
        <User className="w-5 h-5" />
        <span>{t.navMe}</span>
      </Link>
    </nav>
  );
}
