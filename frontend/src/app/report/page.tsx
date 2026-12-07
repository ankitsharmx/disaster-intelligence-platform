"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  CheckCircle2,
  Compass,
  FilePlus2,
  MessageSquare,
  Mic,
  PhoneCall,
  RefreshCw,
  ShieldCheck,
  Upload,
  WifiOff,
} from "lucide-react";
import { useApp } from "@/context/AppContext";
import { api } from "@/lib/api";
import { getCitizenText, getLanguageMeta, getPageText } from "@/lib/i18n";

const OFFLINE_QUEUE_KEY = "cap_offline_report_queue";
const GUEST_REPORTS_KEY = "cap_guest_submitted_reports";

interface QueuedReport {
  id: string;
  type: string;
  description: string;
  latitude: number;
  longitude: number;
  queuedAt: string;
}

const HELP_TILES = [
  {
    id: "medical_emergency",
    emoji: "🚑",
    en: "Injury / Medical",
    hi: "चोट / बीमारी",
    presetEn: "Urgent medical help or ambulance required at this location.",
    presetHi: "इस स्थान पर तुरंत चिकित्सा सहायता या एम्बुलेंस की आवश्यकता है।",
  },
  {
    id: "flood",
    emoji: "🌊",
    en: "Trapped in Flood",
    hi: "फँसे हुए हैं",
    presetEn: "People trapped by rising floodwater and need boat/rescue evacuation.",
    presetHi: "बाढ़ के पानी में लोग फँसे हुए हैं, तुरंत बचाव दल या नाव भेजें।",
  },
  {
    id: "fire",
    emoji: "🔥",
    en: "Fire Outbreak",
    hi: "आग लगी है",
    presetEn: "Active fire/smoke hazard reported near residential area.",
    presetHi: "यहाँ आग लगने की घटना हुई है, तुरंत फायर ब्रिगेड भेजें।",
  },
  {
    id: "supply_shortage",
    emoji: "🍞",
    en: "Need Food & Water",
    hi: "खाना-पानी चाहिए",
    presetEn: "Stranded families need drinking water and food packets.",
    presetHi: "फँसे हुए परिवारों को पीने का पानी और भोजन की आवश्यकता है।",
  },
  {
    id: "shelter_needed",
    emoji: "🏠",
    en: "Need Safe Shelter",
    hi: "रहने की जगह",
    presetEn: "Home damaged or flooded; immediate safe shelter space needed.",
    presetHi: "घर सुरक्षित नहीं है, परिवार के लिए राहत शिविर में जगह चाहिए।",
  },
  {
    id: "missing_person",
    emoji: "🔍",
    en: "Missing Person",
    hi: "कोई लापता है",
    presetEn: "Family member separated during emergency; assistance needed to locate.",
    presetHi: "आपात स्थिति में परिवार का सदस्य बिछड़ गया है, खोजने में मदद करें।",
  },
  {
    id: "blocked_road",
    emoji: "⚡",
    en: "Power / Road Down",
    hi: "बिजली / सड़क खराब",
    presetEn: "Downed electric wire, fallen tree, or blocked access road.",
    presetHi: "बिजली का तार टूटा है या मुख्य रास्ता अवरुद्ध हो गया है।",
  },
  {
    id: "other",
    emoji: "📢",
    en: "Something Else",
    hi: "कुछ और",
    presetEn: "Emergency situation requiring district control room attention.",
    presetHi: "यहाँ आपातकालीन सहायता की आवश्यकता है।",
  },
];

export default function ReportPage() {
  const { selectedDistrict, locale, userLocation, isLiveGps, toggleLiveGps, setManualLocation } = useApp();
  const isEn = locale === "en";
  const ct = getCitizenText(locale);
  const pt = getPageText(locale);

  const helpLabelById: Record<string, string> = {
    medical_emergency: pt.helpMedical,
    flood: pt.helpFlood,
    fire: pt.helpFire,
    supply_shortage: pt.helpFood,
    shelter_needed: pt.helpShelter,
    missing_person: pt.helpMissing,
    blocked_road: pt.helpPower,
    other: pt.helpOther,
  };

  const [type, setType] = useState<string>("flood");
  const [description, setDescription] = useState<string>(
    isEn ? HELP_TILES[1].presetEn : HELP_TILES[1].presetHi
  );
  const [latitude, setLatitude] = useState<number>(userLocation?.lat ?? selectedDistrict?.center_lat ?? 18.96);
  const [longitude, setLongitude] = useState<number>(userLocation?.lon ?? selectedDistrict?.center_lon ?? 72.83);
  const [locationMethod, setLocationMethod] = useState<"gps" | "manual">(userLocation ? "gps" : "manual");
  const [file, setFile] = useState<File | null>(null);
  const [filePreview, setFilePreview] = useState<string | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [listeningNote, setListeningNote] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [submissionSuccess, setSubmissionSuccess] = useState(false);
  const [createdReport, setCreatedReport] = useState<{ id: number; status: string } | null>(null);
  const [offlineQueue, setOfflineQueue] = useState<QueuedReport[]>([]);
  const [queuedNotice, setQueuedNotice] = useState<string | null>(null);
  const [syncingQueue, setSyncingQueue] = useState(false);

  useEffect(() => {
    if (userLocation) {
      setLatitude(Number(userLocation.lat.toFixed(5)));
      setLongitude(Number(userLocation.lon.toFixed(5)));
      setLocationMethod("gps");
      return;
    }
    if (selectedDistrict && locationMethod === "manual") {
      setLatitude(Number(selectedDistrict.center_lat.toFixed(5)));
      setLongitude(Number(selectedDistrict.center_lon.toFixed(5)));
    }
  }, [userLocation, selectedDistrict, locationMethod]);

  const loadQueue = () => {
    try {
      const raw = localStorage.getItem(OFFLINE_QUEUE_KEY);
      setOfflineQueue(raw ? JSON.parse(raw) : []);
    } catch {
      setOfflineQueue([]);
    }
  };

  const saveQueue = (q: QueuedReport[]) => {
    setOfflineQueue(q);
    try {
      localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(q));
    } catch {
      /* ignore */
    }
  };

  const syncOfflineReports = async () => {
    let q: QueuedReport[] = [];
    try {
      q = JSON.parse(localStorage.getItem(OFFLINE_QUEUE_KEY) || "[]");
    } catch {
      return;
    }
    if (!q.length || (typeof navigator !== "undefined" && !navigator.onLine)) return;
    setSyncingQueue(true);
    const remaining: QueuedReport[] = [];
    let syncedCount = 0;
    for (const item of q) {
      try {
        await api.submitReport({
          type: item.type,
          description: item.description,
          latitude: item.latitude,
          longitude: item.longitude,
        });
        syncedCount += 1;
      } catch {
        remaining.push(item);
      }
    }
    saveQueue(remaining);
    setSyncingQueue(false);
    if (syncedCount > 0) {
      setQueuedNotice(
        isEn
          ? `Synced ${syncedCount} offline request(s) to district control room.`
          : `${syncedCount} ऑफ़लाइन मदद अनुरोध नियंत्रण कक्ष को भेज दिए गए हैं।`
      );
    }
  };

  useEffect(() => {
    loadQueue();
    const onOnline = () => {
      syncOfflineReports();
    };
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSelectTile = (tile: (typeof HELP_TILES)[number]) => {
    setType(tile.id);
    setDescription(isEn ? tile.presetEn : tile.presetHi);
    setSubmissionSuccess(false);
    setFormError(null);
  };

  const handleCaptureGPS = () => {
    if (!navigator.geolocation) {
      setFormError(
        isEn
          ? "GPS not supported in this browser; please enter coordinates."
          : "इस ब्राउज़र में GPS उपलब्ध नहीं है; कृपया निर्देशांक दर्ज करें।"
      );
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = parseFloat(pos.coords.latitude.toFixed(5));
        const lon = parseFloat(pos.coords.longitude.toFixed(5));
        setLatitude(lat);
        setLongitude(lon);
        setManualLocation(lat, lon);
        setLocationMethod("gps");
        setFormError(null);
      },
      () => {
        setFormError(
          isEn
            ? "Location access denied — using district center coordinates."
            : "लोकेशन अनुमति नहीं मिली — जिला केंद्र के निर्देशांक उपयोग हो रहे हैं।"
        );
        setLocationMethod("manual");
      },
      { timeout: 8000 }
    );
  };

  const handleVoiceNote = () => {
    const win = window as any;
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SpeechRec) {
      setFormError(
        isEn
          ? "Voice input not supported in this browser; please type below."
          : "इस ब्राउज़र में आवाज़ टाइपिंग उपलब्ध नहीं है; कृपया नीचे लिखें।"
      );
      return;
    }
    const rec = new SpeechRec();
    rec.lang = getLanguageMeta(locale).speechLang;
    rec.interimResults = false;
    setListeningNote(true);
    rec.onresult = (evt: any) => {
      const text = evt?.results?.[0]?.[0]?.transcript || "";
      if (text) setDescription((prev) => `${prev ? prev + " " : ""}${text}`.trim());
      setListeningNote(false);
    };
    rec.onerror = () => setListeningNote(false);
    rec.onend = () => setListeningNote(false);
    rec.start();
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = e.target.files?.[0];
    if (!selected) return;
    if (selected.size > 10 * 1024 * 1024) {
      setFormError(isEn ? "File exceeds 10MB limit." : "फ़ाइल का आकार 10MB से कम रखें।");
      return;
    }
    const validMimes = ["image/jpeg", "image/png", "image/webp", "video/mp4", "application/pdf"];
    if (!validMimes.includes(selected.type)) {
      setFormError(isEn ? "Upload JPG, PNG, WEBP, MP4, or PDF only." : "केवल फोटो (JPG/PNG), MP4 या PDF चुनें।");
      return;
    }
    setFile(selected);
    setFormError(null);
    if (selected.type.startsWith("image/")) {
      const reader = new FileReader();
      reader.onload = () => setFilePreview(reader.result as string);
      reader.readAsDataURL(selected);
    } else {
      setFilePreview(null);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!description.trim() || description.trim().length < 5) {
      setFormError(
        isEn
          ? "Please select a category or describe your emergency (min 5 characters)."
          : "कृपया मदद का प्रकार चुनें या कम से कम 5 अक्षरों में जानकारी लिखें।"
      );
      return;
    }

    setSubmitting(true);
    setFormError(null);
    setQueuedNotice(null);

    const payload = { type, description: description.trim(), latitude, longitude };
    const isOffline = typeof navigator !== "undefined" && !navigator.onLine;

    if (isOffline) {
      const next: QueuedReport[] = [
        ...offlineQueue,
        { ...payload, id: `offline-${Date.now()}`, queuedAt: new Date().toISOString() },
      ];
      saveQueue(next);
      setQueuedNotice(
        isEn
          ? "You are offline. Saved safely and will auto-send when network returns — or tap SMS SOS below."
          : "आप ऑफ़लाइन हैं। अनुरोध सुरक्षित सेव हो गया है; नेटवर्क आते ही भेजा जाएगा या नीचे SMS SOS दबाएँ।"
      );
      setSubmitting(false);
      return;
    }

    try {
      const report = await api.submitReport(payload);
      setCreatedReport({ id: report.id, status: report.status || "submitted" });

      // Store local copy so both logged-in & guest users see their recent SOS history on /reports/my
      try {
        const existing = JSON.parse(localStorage.getItem(GUEST_REPORTS_KEY) || "[]");
        const updated = [
          {
            id: report.id,
            type: report.type,
            description: report.description,
            latitude: report.latitude,
            longitude: report.longitude,
            status: report.status || "submitted",
            created_at: report.created_at || new Date().toISOString(),
          },
          ...existing,
        ].slice(0, 15);
        localStorage.setItem(GUEST_REPORTS_KEY, JSON.stringify(updated));
      } catch {
        /* ignore */
      }

      if (file) {
        try {
          await api.uploadReportMedia(report.id, file, report.upload_token);
        } catch (mediaErr: any) {
          console.warn("Media attachment warning:", mediaErr?.message);
        }
      }
      setSubmissionSuccess(true);
    } catch (err: any) {
      const msg = err?.message || "";
      if (msg.includes("Failed to fetch") || msg.includes("NetworkError")) {
        const next: QueuedReport[] = [
          ...offlineQueue,
          { ...payload, id: `offline-${Date.now()}`, queuedAt: new Date().toISOString() },
        ];
        saveQueue(next);
        setQueuedNotice(
          isEn
            ? "Network unreachable. Request queued offline and will sync automatically."
            : "नेटवर्क नहीं मिला। अनुरोध ऑफ़लाइन कतार में सहेजा गया है।"
        );
      } else {
        setFormError(msg || (isEn ? "Failed to send request." : "अनुरोध भेजने में समस्या हुई।"));
      }
    } finally {
      setSubmitting(false);
    }
  };

  const smsSosHref = `sms:112?body=${encodeURIComponent(
    `SOS [${type.toUpperCase()}] @ ${latitude},${longitude} (${selectedDistrict?.name || "District"}): ${description.slice(0, 80)}`
  )}`;

  const trackerStep = !createdReport
    ? 0
    : createdReport.status === "resolved" || createdReport.status === "verified"
    ? 3
    : createdReport.status === "under_review"
    ? 2
    : 1;

  return (
    <div className="min-h-screen bg-[#F2F6FC] text-[#0F1F3D] pb-24 lg:pb-10">
      <div className="max-w-3xl mx-auto px-3 sm:px-6 pt-3 sm:pt-6 space-y-4">
        {/* Screen 10 Crimson Emergency Header + One-Tap 112 CTA */}
        <div className="rounded-[24px] bg-gradient-to-br from-[#C81E2E] to-[#9E1622] text-white p-5 sm:p-6 shadow-lg space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/20 text-[11px] font-extrabold uppercase tracking-wider">
                🆘 {ct.sosCta}
              </span>
              <h1 className="text-xl sm:text-2xl font-black mt-1.5">
                {pt.reportPageTitle}
              </h1>
              <p className="text-xs sm:text-sm text-white/90 mt-0.5">
                {pt.footerDisclaimer}
              </p>
            </div>
            <a
              href="tel:112"
              className="shrink-0 inline-flex items-center justify-center gap-2 px-5 py-3.5 rounded-2xl bg-white text-[#C81E2E] font-black text-sm sm:text-base shadow-md hover:bg-[#FFF5F5] active:scale-95 transition-all"
            >
              <PhoneCall className="w-5 h-5" />
              <span>{ct.call112}</span>
            </a>
          </div>
        </div>

        {/* Offline Sync Notice / Queue */}
        {queuedNotice && (
          <div className="rounded-2xl bg-[#FFF4E5] border border-[#F2A20C] p-3.5 flex items-center gap-2.5 text-xs font-bold text-[#7A4400]">
            <WifiOff className="w-4 h-4 shrink-0" />
            <span>{queuedNotice}</span>
          </div>
        )}

        {offlineQueue.length > 0 && (
          <div className="civic-card p-3.5 flex items-center justify-between gap-3 text-xs">
            <span className="font-bold text-[#7A4400] flex items-center gap-2">
              <WifiOff className="w-4 h-4 text-[#E07B00]" />
              {offlineQueue.length}{" "}
              {isEn ? "offline help request(s) queued" : "ऑफ़लाइन अनुरोध भेजने के लिए तैयार"}
            </span>
            <button
              type="button"
              onClick={syncOfflineReports}
              disabled={syncingQueue}
              className="px-3 py-1.5 rounded-xl bg-[#0A3D91] text-white font-extrabold inline-flex items-center gap-1"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncingQueue ? "animate-spin" : ""}`} />
              {isEn ? "Sync Now" : "अभी भेजें"}
            </button>
          </div>
        )}

        {/* Screen 10 8 One-Tap Help Tiles */}
        <div className="civic-card p-4 sm:p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm sm:text-base font-black text-[#0F1F3D]">
              1. {ct.navReport}
            </h2>
            <span className="text-[11px] font-bold text-[#5A6B86]">
              {selectedDistrict?.name || pt.selectDistrictLabel}
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            {HELP_TILES.map((tile) => {
              const selected = type === tile.id;
              return (
                <button
                  key={tile.id}
                  type="button"
                  onClick={() => handleSelectTile(tile)}
                  className={`p-3 rounded-2xl border text-left transition-all flex flex-col gap-1.5 ${
                    selected
                      ? "bg-[#FDECEE] border-[#C81E2E] ring-2 ring-[#C81E2E]/20 shadow-xs"
                      : "bg-[#F8FAFD] border-[#D9E2EF] hover:bg-[#EBF2FB]"
                  }`}
                >
                  <span className="text-2xl leading-none">{tile.emoji}</span>
                  <span className={`text-xs font-extrabold ${selected ? "text-[#9E1622]" : "text-[#0F1F3D]"}`}>
                    {helpLabelById[tile.id] || tile.en}
                  </span>
                </button>
              );
            })}
          </div>

          <form onSubmit={handleSubmit} className="space-y-4 pt-2 border-t border-[#E6EEF9]">
            {/* Location Bar */}
            <div className="rounded-2xl bg-[#F4F7FC] border border-[#D9E2EF] p-3.5 flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-xs font-extrabold text-[#0F1F3D]">
                  2. {pt.gpsAttachedLabel}
                </p>
                <p className="text-xs text-[#5A6B86] font-mono mt-0.5 tabular-nums">
                  Lat {latitude.toFixed(5)}, Lon {longitude.toFixed(5)}{" "}
                  {userLocation?.accuracyM ? `· ±${userLocation.accuracyM}m ` : ""}
                  <span className="text-[#0A3D91] font-sans font-bold">
                    ({locationMethod === "gps" ? (isLiveGps ? pt.liveGpsActive : pt.coordsLabel) : selectedDistrict?.name || "Default"})
                  </span>
                </p>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={toggleLiveGps}
                  className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-extrabold shadow-xs transition ${
                    isLiveGps
                      ? "bg-[#17703D] border-[#17703D] text-white"
                      : "bg-white border-[#D9E2EF] text-[#17703D] hover:bg-[#E8F6EE]"
                  }`}
                >
                  <span className={`w-2 h-2 rounded-full ${isLiveGps ? "bg-white animate-pulse" : "bg-[#17703D]"}`} />
                  {isLiveGps ? pt.stopLiveGps : pt.startLiveGps}
                </button>
                <button
                  type="button"
                  onClick={handleCaptureGPS}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-[#D9E2EF] text-xs font-extrabold text-[#0A3D91] hover:bg-[#EBF2FB] shadow-xs"
                >
                  <Compass className="w-4 h-4" />
                  {pt.allowGpsBtn}
                </button>
              </div>
            </div>

            {/* Situation Note + Voice Input */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-extrabold text-[#0F1F3D]">
                  3. {pt.descLabel}
                </label>
                <button
                  type="button"
                  onClick={handleVoiceNote}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold border ${
                    listeningNote
                      ? "bg-[#C81E2E] text-white border-[#C81E2E] animate-pulse"
                      : "bg-[#EBF2FB] text-[#0A3D91] border-[#D9E2EF]"
                  }`}
                >
                  <Mic className="w-3.5 h-3.5" />
                  {listeningNote ? "..." : ct.speakLanguageBtn}
                </button>
              </div>
              <textarea
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full rounded-2xl bg-[#F8FAFD] border border-[#D9E2EF] p-3 text-sm text-[#0F1F3D] focus:outline-none focus:border-[#0A3D91]"
                placeholder={pt.descLabel}
              />
            </div>

            {/* Optional Photo Attachment */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-dashed border-[#B6C7E0] bg-[#F8FAFD] p-3">
              <div className="flex items-center gap-2.5">
                <Upload className="w-4 h-4 text-[#0A3D91]" />
                <div>
                  <p className="text-xs font-bold text-[#0F1F3D]">
                    {file ? file.name : pt.photoAttachLabel}
                  </p>
                  <p className="text-[11px] text-[#5A6B86]">JPG, PNG, MP4 (Max 10MB)</p>
                </div>
              </div>
              <label className="cursor-pointer px-3 py-1.5 rounded-xl bg-white border border-[#D9E2EF] text-xs font-extrabold text-[#0A3D91] hover:bg-[#EBF2FB]">
                {pt.photoAttachLabel}
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp,video/mp4,application/pdf"
                  onChange={handleFileChange}
                  className="hidden"
                />
              </label>
            </div>
            {filePreview && (
              <img
                src={filePreview}
                alt="Attachment preview"
                className="max-h-44 rounded-2xl border border-[#D9E2EF] object-cover"
              />
            )}

            {formError && (
              <div className="rounded-xl bg-[#FDECEE] border border-[#F5C2C7] p-3 flex items-center gap-2 text-xs font-bold text-[#9E1622]">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{formError}</span>
              </div>
            )}

            {/* Submit & Offline SMS Fallback */}
            <div className="flex flex-col sm:flex-row gap-2.5">
              <button
                type="submit"
                disabled={submitting}
                className="flex-1 civic-sos py-3.5 px-5 flex items-center justify-center gap-2 text-sm sm:text-base disabled:opacity-60"
              >
                <FilePlus2 className="w-5 h-5" />
                {submitting ? pt.submittingText : pt.submitSosBtn}
              </button>
              <a
                href={smsSosHref}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-3.5 rounded-2xl bg-[#FFF4E5] border border-[#F2A20C]/60 text-[#7A4400] text-xs sm:text-sm font-extrabold hover:bg-[#ffe9c7]"
              >
                <MessageSquare className="w-4 h-4" />
                {pt.tabOfflineSms}
              </a>
            </div>
          </form>
        </div>

        {/* Screen 10 3-Step Request Progress Tracker Card */}
        <div className="civic-card p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-black text-[#0F1F3D] flex items-center gap-2">
              {submissionSuccess ? (
                <CheckCircle2 className="w-5 h-5 text-[#17703D]" />
              ) : (
                <ShieldCheck className="w-5 h-5 text-[#0A3D91]" />
              )}
              <span>
                {submissionSuccess && createdReport
                  ? `${pt.requestSuccessTitle} (#${createdReport.id})`
                  : pt.trackMyRequestsBtn}
              </span>
            </h3>
            <Link
              href="/reports/my"
              className="text-xs font-extrabold text-[#0A3D91] hover:underline shrink-0"
            >
              {pt.navMyRequests} →
            </Link>
          </div>

          <div className="grid grid-cols-3 gap-2 pt-1">
            {[
              { step: 1, label: `1 · ${pt.statusSubmitted}` },
              { step: 2, label: `2 · ${pt.statusReview}` },
              { step: 3, label: `3 · ${pt.statusVerified}` },
            ].map((s) => {
              const active = trackerStep >= s.step;
              return (
                <div
                  key={s.step}
                  className={`rounded-xl p-2.5 text-center border text-xs font-extrabold transition-colors ${
                    active
                      ? "bg-[#E8F6EE] border-[#17703D] text-[#17703D]"
                      : "bg-[#F4F7FC] border-[#D9E2EF] text-[#64748B]"
                  }`}
                >
                  {active ? "✓ " : ""}
                  {s.label}
                </div>
              );
            })}
          </div>
          <p className="text-[11px] text-[#5A6B86]">
            {isEn
              ? "District officers review incoming SOS reports before public map display. Offline? Tap SMS SOS above to prefill an emergency text message."
              : "कंट्रोल रूम द्वारा सत्यापन के बाद टीम तुरंत भेजी जाती है। कम नेटवर्क होने पर ऊपर दिया SMS बटन दबाकर सीधे संदेश भेजें।"}
          </p>
        </div>
      </div>
    </div>
  );
}
