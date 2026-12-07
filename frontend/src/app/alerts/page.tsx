"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  BookOpen,
  Building2,
  Calendar,
  CheckCircle2,
  Clock,
  Flame,
  Sun,
  Volume2,
  VolumeX,
  Waves,
  Wind,
  Zap,
  X,
} from "lucide-react";
import { useApp } from "@/context/AppContext";
import { api } from "@/lib/api";
import { Alert } from "@/types";
import { getLanguageMeta, getPageText } from "@/lib/i18n";

export default function AlertsPage() {
  const { selectedDistrict, locale } = useApp();
  const isEn = locale === "en";
  const pt = getPageText(locale);

  const hazardChips = [
    { id: "all", label: pt.allHazardsChip },
    { id: "flood", label: pt.floodChip },
    { id: "cyclone", label: pt.cycloneChip },
    { id: "heatwave", label: pt.heatChip },
    { id: "lightning", label: pt.lightningChip },
    { id: "earthquake", label: pt.quakeChip },
    { id: "fire", label: pt.fireChip },
  ];

  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedHazard, setSelectedHazard] = useState<string>("all");
  const [selectedSeverity, setSelectedSeverity] = useState<string>("all");
  const [activeAlertModal, setActiveAlertModal] = useState<Alert | null>(null);
  const [speakingId, setSpeakingId] = useState<number | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const hz = new URLSearchParams(window.location.search).get("hazard");
    if (hz) setSelectedHazard(hz.toLowerCase());
  }, []);

  useEffect(() => {
    async function fetchAlerts() {
      setLoading(true);
      try {
        const data = await api.getActiveAlerts(selectedDistrict?.id);
        setAlerts(Array.isArray(data) ? data : []);
      } catch (err) {
        console.error("Failed to load active alerts:", err);
      } finally {
        setLoading(false);
      }
    }
    fetchAlerts();
  }, [selectedDistrict]);

  useEffect(() => {
    return () => {
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const filteredAlerts = alerts.filter((alert) => {
    const t = (alert.type || "").toLowerCase();
    const matchHazard =
      selectedHazard === "all" ||
      t.includes(selectedHazard) ||
      (selectedHazard === "flood" && t.includes("rain"));
    const matchSeverity =
      selectedSeverity === "all" ||
      (alert.severity || "").toLowerCase() === selectedSeverity.toLowerCase();
    return matchHazard && matchSeverity;
  });

  const handleListenAlert = (alert: Alert) => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    if (speakingId === alert.id) {
      window.speechSynthesis.cancel();
      setSpeakingId(null);
      return;
    }
    window.speechSynthesis.cancel();
    const text = `${alert.title}. ${alert.description}`;
    const utt = new SpeechSynthesisUtterance(text);
    utt.lang = getLanguageMeta(locale).speechLang;
    utt.rate = 0.95;
    utt.onend = () => setSpeakingId(null);
    utt.onerror = () => setSpeakingId(null);
    setSpeakingId(alert.id);
    window.speechSynthesis.speak(utt);
  };

  const getSeverityBadge = (sev: string) => {
    switch (sev.toLowerCase()) {
      case "critical":
        return {
          cls: "bg-[#FDECEE] text-[#C81E2E] border-[#F5C2C7]",
          border: "border-l-4 border-l-[#C81E2E]",
          label: isEn ? "Red Alert" : "लाल चेतावनी",
        };
      case "high":
        return {
          cls: "bg-[#FFF4E5] text-[#C87A00] border-[#F2A20C]",
          border: "border-l-4 border-l-[#F2A20C]",
          label: isEn ? "Orange Alert" : "नारंगी चेतावनी",
        };
      case "medium":
        return {
          cls: "bg-[#FEF9C3] text-[#854D0E] border-[#FACC15]",
          border: "border-l-4 border-l-[#FACC15]",
          label: isEn ? "Yellow Alert" : "पीली चेतावनी",
        };
      default:
        return {
          cls: "bg-[#E8F6EE] text-[#17703D] border-[#BBE4CB]",
          border: "border-l-4 border-l-[#17703D]",
          label: isEn ? "Advisory" : "सूचना",
        };
    }
  };

  const getHazardIconMeta = (type: string) => {
    const t = type.toLowerCase();
    if (t.includes("flood") || t.includes("rain")) {
      return { bg: "bg-[#EBF2FB] text-[#2F80ED]", Icon: Waves, guide: "flood" };
    }
    if (t.includes("cyclone") || t.includes("storm") || t.includes("wind")) {
      return { bg: "bg-[#E0F2F1] text-[#00838F]", Icon: Wind, guide: "cyclone" };
    }
    if (t.includes("heat")) {
      return { bg: "bg-[#FFF4E5] text-[#E07B00]", Icon: Sun, guide: "cyclone" };
    }
    if (t.includes("light") || t.includes("thunder")) {
      return { bg: "bg-[#F3E8FF] text-[#7C3AED]", Icon: Zap, guide: "cyclone" };
    }
    if (t.includes("earth")) {
      return { bg: "bg-[#FFF4E5] text-[#E07B00]", Icon: Activity, guide: "earthquake" };
    }
    if (t.includes("fire")) {
      return { bg: "bg-[#FDECEE] text-[#C81E2E]", Icon: Flame, guide: "fire" };
    }
    return { bg: "bg-[#EBF2FB] text-[#0A3D91]", Icon: AlertTriangle, guide: "flood" };
  };

  const hasDemoOnly = alerts.some((a) => !a.is_official);

  return (
    <div className="min-h-screen bg-[#F2F6FC] text-[#0F1F3D] pb-24 lg:pb-10">
      <div className="max-w-5xl mx-auto px-3 sm:px-6 pt-3 sm:pt-6 space-y-4">
        {/* Screen 9 Header Card */}
        <div className="civic-card p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-lg sm:text-xl font-black text-[#0F1F3D] flex items-center gap-2">
                <AlertTriangle className="w-6 h-6 text-[#E07B00]" />
                <span>{pt.alertsPageTitle}</span>
              </h1>
              {hasDemoOnly && (
                <span className="px-2.5 py-0.5 rounded-full bg-[#FFF4E5] border border-[#F2A20C]/60 text-[11px] font-extrabold text-[#7A4400]">
                  {isEn ? "Includes Demo / Prototype" : "Demo / Exercise"}
                </span>
              )}
            </div>
            <p className="text-xs text-[#5A6B86] mt-1">
              {pt.alertsPageSub}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span className="px-3 py-1.5 rounded-xl bg-[#F4F7FC] border border-[#D9E2EF] text-xs font-extrabold text-[#0A3D91]">
              {selectedDistrict?.name || pt.allHazardsChip} ({filteredAlerts.length})
            </span>
          </div>
        </div>

        {/* Horizontal Hazard Filter Chips + Severity Filter */}
        <div className="civic-card p-3 sm:p-4 space-y-3">
          <div className="flex flex-wrap gap-1.5">
            {hazardChips.map((h) => (
              <button
                key={h.id}
                type="button"
                onClick={() => setSelectedHazard(h.id)}
                className={`px-3 py-1.5 rounded-full text-xs font-extrabold border transition-colors ${
                  selectedHazard === h.id
                    ? "bg-[#0A3D91] text-white border-[#0A3D91]"
                    : "bg-[#F4F7FC] text-[#3B4C66] border-[#D9E2EF] hover:bg-[#E6EEF9]"
                }`}
              >
                {h.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-[#E6EEF9]">
            <span className="text-[11px] font-extrabold text-[#5A6B86] mr-1">
              •
            </span>
            {(
              [
                ["all", pt.catAll],
                ["critical", pt.riskCritical],
                ["high", pt.riskAdvisory],
                ["medium", pt.riskWatch],
                ["low", pt.riskNormal],
              ] as const
            ).map(([sev, label]) => (
              <button
                key={sev}
                type="button"
                onClick={() => setSelectedSeverity(sev)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors ${
                  selectedSeverity === sev
                    ? "bg-[#EBF2FB] text-[#0A3D91] border-[#0A3D91]/40"
                    : "bg-white text-[#5A6B86] border-[#D9E2EF] hover:bg-[#F4F7FC]"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* Alert Feed Cards (Screen 9) */}
        {loading ? (
          <div className="civic-card p-12 text-center space-y-2">
            <div className="w-8 h-8 border-2 border-[#0A3D91] border-t-transparent rounded-full animate-spin mx-auto" />
            <p className="text-xs font-semibold text-[#5A6B86]">
              {isEn ? "Loading active hazard bulletins..." : "सक्रिय चेतावनियाँ लोड हो रही हैं..."}
            </p>
          </div>
        ) : filteredAlerts.length > 0 ? (
          <div className="space-y-3">
            {filteredAlerts.map((alert) => {
              const sev = getSeverityBadge(alert.severity);
              const haz = getHazardIconMeta(alert.type);
              const Icon = haz.Icon;
              const isSpeaking = speakingId === alert.id;

              return (
                <div
                  key={alert.id}
                  className={`civic-card p-4 sm:p-5 ${sev.border} transition-shadow hover:shadow-md`}
                >
                  <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
                    <div className="flex items-start gap-3.5 min-w-0">
                      <span
                        className={`w-11 h-11 rounded-2xl ${haz.bg} flex items-center justify-center shrink-0 mt-0.5`}
                      >
                        <Icon className="w-6 h-6" />
                      </span>
                      <div className="space-y-1.5 min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className={`text-[11px] font-extrabold px-2.5 py-0.5 rounded-full border ${sev.cls}`}>
                            {sev.label}
                          </span>
                          <span className="text-[11px] font-bold uppercase px-2 py-0.5 rounded-full bg-[#F4F7FC] text-[#3B4C66] border border-[#D9E2EF]">
                            {alert.type}
                          </span>
                          <span
                            className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${
                              alert.is_official
                                ? "bg-[#E8F6EE] text-[#17703D]"
                                : "bg-[#FFF4E5] text-[#7A4400]"
                            }`}
                          >
                            {alert.is_official
                              ? isEn
                                ? "Official Bulletin"
                                : "आधिकारिक"
                              : isEn
                              ? "Demo / Exercise"
                              : "डेमो"}
                          </span>
                        </div>

                        <h3 className="text-base sm:text-lg font-black text-[#0F1F3D] leading-snug">
                          {alert.title}
                        </h3>
                        <p className="text-xs sm:text-sm text-[#3B4C66] leading-relaxed">
                          {alert.description}
                        </p>

                        <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#5A6B86] pt-1">
                          <span className="flex items-center gap-1 font-semibold">
                            <Building2 className="w-3.5 h-3.5" />
                            {alert.issuer}
                          </span>
                          <span className="flex items-center gap-1">
                            <Calendar className="w-3.5 h-3.5" />
                            {new Date(alert.valid_from).toLocaleDateString()} &ndash;{" "}
                            {new Date(alert.valid_to).toLocaleDateString()}
                          </span>
                          <span className="flex items-center gap-1">
                            <Clock className="w-3.5 h-3.5" />
                            {new Date(alert.valid_to).toLocaleTimeString([], {
                              hour: "2-digit",
                              minute: "2-digit",
                            })}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Screen 9 Action Strip: "क्या करें" (What to do) + "सुनें" (Listen) + Map */}
                    <div className="flex flex-wrap sm:flex-nowrap md:flex-col gap-2 shrink-0">
                      <Link
                        href={`/awareness?hazard=${haz.guide}`}
                        className="flex-1 md:flex-none inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0A3D91] text-white text-xs font-extrabold hover:bg-[#083075]"
                      >
                        <BookOpen className="w-3.5 h-3.5" />
                        {pt.dosTitle}
                      </Link>
                      <button
                        type="button"
                        onClick={() => handleListenAlert(alert)}
                        className={`flex-1 md:flex-none inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-extrabold border ${
                          isSpeaking
                            ? "bg-[#C81E2E] text-white border-[#C81E2E]"
                            : "bg-[#EBF2FB] text-[#0A3D91] border-[#D9E2EF] hover:bg-[#dce8f9]"
                        }`}
                      >
                        {isSpeaking ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
                        {isSpeaking ? pt.stopAudioBtn : pt.listenBtn}
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveAlertModal(alert)}
                        className="flex-1 md:flex-none inline-flex items-center justify-center gap-1 px-3.5 py-2 rounded-xl bg-white border border-[#D9E2EF] text-xs font-bold text-[#3B4C66] hover:bg-[#F4F7FC]"
                      >
                        <span>+</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="civic-card p-10 text-center space-y-3">
            <CheckCircle2 className="w-10 h-10 text-[#17703D] mx-auto" />
            <h3 className="font-black text-base text-[#0F1F3D]">
              {pt.noActiveAlerts}
            </h3>
            <button
              type="button"
              onClick={() => {
                setSelectedHazard("all");
                setSelectedSeverity("all");
              }}
              className="px-4 py-2 rounded-xl bg-[#0A3D91] text-white text-xs font-extrabold"
            >
              {pt.allHazardsChip}
            </button>
          </div>
        )}

        {/* Indicative Disclaimer Footer */}
        <p className="text-center text-[11px] text-[#5A6B86] px-2">
          {isEn
            ? "Official bulletins (NDMA/IMD/EOC) and prototype/exercise alerts are explicitly labeled above."
            : "आधिकारिक (IMD/NDMA) और अभ्यास/डेमो चेतावनियाँ स्पष्ट रूप से ऊपर चिन्हित हैं।"}
        </p>
      </div>

      {/* Full Alert Detail Modal */}
      {activeAlertModal && (
        <div className="fixed inset-0 z-50 bg-[#0F1F3D]/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="civic-card max-w-lg w-full p-5 sm:p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#E6EEF9] pb-3">
              <span
                className={`text-xs font-extrabold px-2.5 py-0.5 rounded-full border ${
                  getSeverityBadge(activeAlertModal.severity).cls
                }`}
              >
                {getSeverityBadge(activeAlertModal.severity).label}
              </span>
              <button
                type="button"
                onClick={() => setActiveAlertModal(null)}
                className="p-1.5 rounded-lg hover:bg-[#F4F7FC] text-[#5A6B86]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <h3 className="text-lg font-black text-[#0F1F3D]">{activeAlertModal.title}</h3>
            <p className="text-sm text-[#3B4C66] leading-relaxed bg-[#F8FAFD] p-3.5 rounded-2xl border border-[#D9E2EF]">
              {activeAlertModal.description}
            </p>
            <div className="text-xs text-[#5A6B86] space-y-1">
              <p>
                <strong>{isEn ? "Issuer:" : "जारीकर्ता:"}</strong> {activeAlertModal.issuer}
              </p>
              <p>
                <strong>{isEn ? "Valid:" : "मान्य:"}</strong>{" "}
                {new Date(activeAlertModal.valid_from).toLocaleString()} —{" "}
                {new Date(activeAlertModal.valid_to).toLocaleString()}
              </p>
            </div>
            <div className="flex flex-col sm:flex-row gap-2 pt-1">
              <Link
                href="/map?tab=route"
                onClick={() => setActiveAlertModal(null)}
                className="flex-1 civic-safe-btn py-2.5 px-4 text-center text-xs"
              >
                {pt.goToSafeShelters}
              </Link>
              <Link
                href={`/awareness?hazard=${getHazardIconMeta(activeAlertModal.type).guide}`}
                onClick={() => setActiveAlertModal(null)}
                className="flex-1 py-2.5 px-4 rounded-2xl bg-[#0A3D91] text-white font-extrabold text-xs text-center"
              >
                {pt.guidesPageTitle}
              </Link>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
