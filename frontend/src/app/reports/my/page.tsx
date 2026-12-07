"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  CheckCircle2,
  ClipboardList,
  FileText,
  Globe2,
  Home,
  Info,
  MapPin,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import { useApp } from "@/context/AppContext";
import { api } from "@/lib/api";
import { CitizenReport } from "@/types";
import { getCitizenText, getLanguageMeta, getPageText } from "@/lib/i18n";

const GUEST_REPORTS_KEY = "cap_guest_submitted_reports";

export default function MyReportsPage() {
  const { locale, selectedDistrict, setLanguageModalOpen } = useApp();
  const isEn = locale === "en";
  const ct = getCitizenText(locale);
  const pt = getPageText(locale);

  const [profile, setProfile] = useState<{ full_name?: string; email?: string } | null>(null);
  const [reports, setReports] = useState<CitizenReport[]>([]);
  const [guestReports, setGuestReports] = useState<CitizenReport[]>([]);
  const [loading, setLoading] = useState(true);
  const [safetyCheckin, setSafetyCheckin] = useState<string | null>(null);

  const loadLocalExtras = () => {
    try {
      const g = JSON.parse(localStorage.getItem(GUEST_REPORTS_KEY) || "[]");
      setGuestReports(Array.isArray(g) ? g : []);
      const sc = localStorage.getItem("cap_safety_checkin");
      setSafetyCheckin(sc);
    } catch {
      setGuestReports([]);
    }
  };

  const fetchReports = async () => {
    setLoading(true);
    loadLocalExtras();
    try {
      if (api.getToken()) {
        const [me, data] = await Promise.all([
          api.getMe().catch(() => null),
          api.getMyReports().catch(() => []),
        ]);
        setProfile(me);
        setReports(Array.isArray(data) ? data : []);
      } else {
        setProfile(null);
        setReports([]);
      }
    } catch {
      setReports([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchReports();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Combine server reports with any device-local submissions avoiding ID duplicates
  const combinedReports: CitizenReport[] = [
    ...reports,
    ...guestReports.filter((gr) => !reports.some((sr) => sr.id === gr.id)),
  ];

  const getStepInfo = (status: string) => {
    switch (status.toLowerCase()) {
      case "resolved":
        return {
          step: 3,
          badge: "bg-[#E8F6EE] text-[#17703D] border-[#BBE4CB]",
          label: pt.statusResolved,
          desc: pt.statusResolved,
        };
      case "verified":
        return {
          step: 3,
          badge: "bg-[#E8F6EE] text-[#17703D] border-[#BBE4CB]",
          label: pt.statusVerified,
          desc: pt.statusVerified,
        };
      case "under_review":
        return {
          step: 2,
          badge: "bg-[#FFF4E5] text-[#7A4400] border-[#F2A20C]",
          label: pt.statusReview,
          desc: pt.statusReview,
        };
      case "rejected":
        return {
          step: 0,
          badge: "bg-[#FDECEE] text-[#C81E2E] border-[#F5C2C7]",
          label: pt.statusRejected,
          desc: pt.statusRejected,
        };
      default:
        return {
          step: 1,
          badge: "bg-[#EBF2FB] text-[#0A3D91] border-[#B6C7E0]",
          label: pt.statusSubmitted,
          desc: pt.statusSubmitted,
        };
    }
  };

  const langMeta = getLanguageMeta(locale);

  return (
    <div className="min-h-screen bg-[#F2F6FC] text-[#0F1F3D] pb-24 lg:pb-10">
      <div className="max-w-4xl mx-auto px-3 sm:px-6 pt-3 sm:pt-6 space-y-4">
        {/* Citizen "Me" Profile & Quick Controls Card */}
        <div className="civic-card p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h1 className="text-xl font-black text-[#0F1F3D] flex items-center gap-2">
                <ClipboardList className="w-6 h-6 text-[#0A3D91]" />
                <span>{pt.myReportsTitle}</span>
              </h1>
              <p className="text-xs text-[#5A6B86] mt-0.5">
                {profile?.full_name
                  ? `${profile.full_name} (${profile.email})`
                  : pt.footerTagline}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={fetchReports}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#F4F7FC] border border-[#D9E2EF] text-xs font-extrabold text-[#0A3D91] hover:bg-[#E6EEF9]"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
                {ct.navMe}
              </button>
              <Link
                href="/report"
                className="civic-sos px-3.5 py-2 text-xs inline-flex items-center gap-1.5"
              >
                + {ct.navReport}
              </Link>
            </div>
          </div>

          {/* Citizen Quick Actions Row */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-2 border-t border-[#E6EEF9]">
            <Link
              href="/gaon-suvidha"
              className="rounded-2xl bg-[#EBF2FB] border border-[#B6C7E0]/60 p-3 flex items-center gap-2.5 hover:bg-[#dce8f9] transition-colors"
            >
              <Home className="w-5 h-5 text-[#0A3D91] shrink-0" />
              <div>
                <div className="text-xs font-black text-[#0F1F3D]">
                  {ct.navGaon}
                </div>
                <div className="text-[11px] text-[#5A6B86] line-clamp-1">
                  {pt.gaonTitle}
                </div>
              </div>
            </Link>

            <button
              type="button"
              onClick={() => setLanguageModalOpen(true)}
              className="rounded-2xl bg-[#F4F7FC] border border-[#D9E2EF] p-3 flex items-center gap-2.5 text-left hover:bg-[#E6EEF9] transition-colors"
            >
              <Globe2 className="w-5 h-5 text-[#0A3D91] shrink-0" />
              <div>
                <div className="text-xs font-black text-[#0F1F3D]">
                  {ct.languageLabel}: {langMeta.nativeName}
                </div>
                <div className="text-[11px] text-[#5A6B86]">
                  {langMeta.englishName}
                </div>
              </div>
            </button>

            <div className="rounded-2xl bg-[#E8F6EE] border border-[#BBE4CB] p-3 flex items-center gap-2.5">
              <ShieldCheck className="w-5 h-5 text-[#17703D] shrink-0" />
              <div>
                <div className="text-xs font-black text-[#17703D]">
                  {safetyCheckin
                    ? `${pt.markedSafeLabel} ✓`
                    : `${pt.selectDistrictLabel}: ${selectedDistrict?.name || ""}`}
                </div>
                <div className="text-[11px] text-[#2E6F4E]">
                  {safetyCheckin
                    ? new Date(safetyCheckin).toLocaleString()
                    : ct.navGuides}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Explanatory Notice */}
        <div className="rounded-2xl bg-white border border-[#D9E2EF] p-4 flex items-start gap-3 text-xs text-[#3B4C66]">
          <Info className="w-5 h-5 text-[#0A3D91] shrink-0 mt-0.5" />
          <p className="leading-relaxed">
            {isEn
              ? "To prevent rumors during emergencies, incoming requests start as SENT, move to TEAM REVIEWING while district officers verify ground details, and then HELP DISPATCHED."
              : "आपातकाल में अफवाह रोकने के लिए आपकी रिपोर्ट पहले नियंत्रण कक्ष जाती है, फिर अधिकारी जाँच करते हैं और राहत टीम भेजी जाती है।"}
          </p>
        </div>

        {/* Reports List */}
        {loading ? (
          <div className="civic-card p-12 text-center space-y-2">
            <div className="w-8 h-8 border-2 border-[#0A3D91] border-t-transparent rounded-full animate-spin mx-auto" />
            <p className="text-xs font-semibold text-[#5A6B86]">
              {isEn ? "Loading your submitted requests..." : "आपकी रिपोर्ट लोड हो रही हैं..."}
            </p>
          </div>
        ) : combinedReports.length > 0 ? (
          <div className="space-y-3">
            {combinedReports.map((report) => {
              const info = getStepInfo(report.status);
              return (
                <div key={report.id} className="civic-card p-4 sm:p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E6EEF9] pb-3">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-black text-[#0A3D91]">#{report.id}</span>
                      <span className="text-xs font-extrabold uppercase bg-[#F4F7FC] text-[#0F1F3D] px-2.5 py-0.5 rounded-lg border border-[#D9E2EF]">
                        {report.type.replace(/_/g, " ")}
                      </span>
                      <span className="text-xs text-[#5A6B86]">
                        {new Date(report.created_at).toLocaleString()}
                      </span>
                    </div>
                    <span className={`text-xs font-extrabold px-3 py-1 rounded-full border ${info.badge}`}>
                      {info.label}
                    </span>
                  </div>

                  <p className="text-sm font-medium text-[#0F1F3D] leading-relaxed">
                    {report.description}
                  </p>

                  {/* 3-Step Visual Progress Bar */}
                  <div className="grid grid-cols-3 gap-2">
                    {[
                      { s: 1, label: `1 · ${pt.statusSubmitted}` },
                      { s: 2, label: `2 · ${pt.statusReview}` },
                      { s: 3, label: `3 · ${pt.statusVerified}` },
                    ].map((st) => {
                      const done = info.step >= st.s;
                      return (
                        <div
                          key={st.s}
                          className={`py-1.5 px-2 rounded-xl text-center text-[11px] font-extrabold border ${
                            done
                              ? "bg-[#E8F6EE] text-[#17703D] border-[#17703D]"
                              : "bg-[#F4F7FC] text-[#64748B] border-[#D9E2EF]"
                          }`}
                        >
                          {done ? "✓ " : ""}
                          {st.label}
                        </div>
                      );
                    })}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#5A6B86] bg-[#F8FAFD] p-3 rounded-xl border border-[#E6EEF9]">
                    <span className="flex items-center gap-1">
                      <MapPin className="w-3.5 h-3.5 text-[#0A3D91]" />
                      {report.latitude.toFixed(4)}, {report.longitude.toFixed(4)}
                    </span>
                    <span>{info.desc}</span>
                  </div>

                  {report.reviews && report.reviews.length > 0 && (
                    <div className="rounded-xl bg-[#EBF2FB] border border-[#B6C7E0]/60 p-3 text-xs space-y-1">
                      <span className="font-extrabold text-[#0A3D91] block">
                        {isEn ? "Officer Remarks:" : "अधिकारी टिप्पणी:"}
                      </span>
                      {report.reviews.map((rev) => (
                        <div key={rev.id} className="text-[#0F1F3D]">
                          <strong>[{rev.decision}]</strong> {rev.notes || "Reviewed"}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          <div className="civic-card p-10 text-center space-y-3">
            <FileText className="w-10 h-10 text-[#94A3B8] mx-auto" />
            <h3 className="font-black text-base text-[#0F1F3D]">
              {pt.noReportsYet}
            </h3>
            <Link
              href="/report"
              className="inline-flex items-center gap-1.5 civic-sos px-5 py-2.5 text-xs"
            >
              <CheckCircle2 className="w-4 h-4" />
              {ct.sosCta}
            </Link>
          </div>
        )}
      </div>
    </div>
  );
}
