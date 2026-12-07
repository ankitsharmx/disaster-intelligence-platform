"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { MessageSquare, Volume2, Mic, Send, MapPin, PhoneCall, FilePlus2, Sparkles, ShieldAlert } from "lucide-react";
import { District, DistrictOverview, Facility } from "@/types";
import { SupportedLocale, getLanguageMeta, getCitizenText, getPageText } from "@/lib/i18n";
import { api } from "@/lib/api";
import { HELPLINES } from "@/lib/siteConfig";

interface ChatMessage {
  id: string;
  sender: "user" | "bot";
  text: string;
  highlight?: string;
  actionHref?: string;
  actionLabel?: string;
  source?: string;
  skippedFlooded?: Array<{ name: string; distance_to_flood_m?: number; flood_source?: string }>;
  safeFacilityName?: string;
}

interface AiMitraPanelProps {
  locale: SupportedLocale;
  district: District | null;
  overview: DistrictOverview | null;
  facilities: Facility[];
  compact?: boolean;
}

function haversineMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export default function AiMitraPanel({
  locale,
  district,
  overview,
  facilities,
  compact = false,
}: AiMitraPanelProps) {
  const isEn = locale === "en";
  const langMeta = getLanguageMeta(locale);
  const ct = getCitizenText(locale);
  const pt = getPageText(locale);

  const shelters = facilities.filter((f) => f.category === "shelter" || f.category === "hospital");
  const nearestShelter = shelters.length
    ? shelters.reduce((best, cur) => {
        if (!district) return best;
        const dBest = haversineMeters(district.center_lat, district.center_lon, best.latitude, best.longitude);
        const dCur = haversineMeters(district.center_lat, district.center_lon, cur.latitude, cur.longitude);
        return dCur < dBest ? cur : best;
      }, shelters[0])
    : null;

  const nearestDistText =
    nearestShelter && district
      ? (() => {
          const m = Math.round(
            haversineMeters(district.center_lat, district.center_lon, nearestShelter.latitude, nearestShelter.longitude)
          );
          return m < 1000 ? `${m} ${isEn ? "m" : "मीटर"}` : `${(m / 1000).toFixed(1)} ${isEn ? "km" : "किमी"}`;
        })()
      : isEn
      ? "Check Live Map"
      : "नक्शा देखें";

  const initialMessages: ChatMessage[] = [
    {
      id: "init-u",
      sender: "user",
      text: isEn ? "What should I do during a flood?" : "बाढ़ आए तो क्या करूँ?",
    },
    {
      id: "init-b",
      sender: "bot",
      text: isEn
        ? "Stay calm. Follow 3 steps:\n1. Keep family, elders & documents together.\n2. Switch off main electricity & gas.\n3. Move to high ground or nearest relief shelter."
        : "घबराएँ नहीं। ये 3 काम करें:\n1. बच्चे, बुज़ुर्ग और ज़रूरी कागज़ साथ लें।\n2. बिजली का मेन स्विच बंद करें।\n3. ऊँची जगह या राहत शिविर जाएँ।",
      highlight: nearestShelter
        ? `${isEn ? "Nearest Shelter" : "सबसे पास का शिविर"}: ${nearestShelter.name} (${nearestDistText})`
        : `${isEn ? "Emergency Helpline" : "आपातकालीन हेल्पलाइन"}: 112`,
      actionHref: "/map",
      actionLabel: isEn ? "View Safe Route" : "सुरक्षित रास्ता देखें",
    },
  ];

  const [messages, setMessages] = useState<ChatMessage[]>(initialMessages);
  const [input, setInput] = useState("");
  const [listening, setListening] = useState(false);
  const [sending, setSending] = useState(false);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, sending]);

  const speakText = (text: string) => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = langMeta.speechLang || "hi-IN";
    u.rate = 0.95;
    window.speechSynthesis.speak(u);
  };

  const buildReply = (queryRaw: string): ChatMessage => {
    const q = queryRaw.toLowerCase();
    if (q.includes("shelter") || q.includes("camp") || q.includes("शिविर") || q.includes("राहत") || q.includes("ਕੈਂਪ")) {
      return {
        id: `b-${Date.now()}`,
        sender: "bot",
        text: nearestShelter
          ? isEn
            ? `Nearest safe hub in ${district?.name || "your district"} is ${nearestShelter.name}${nearestShelter.capacity ? ` (Capacity: ${nearestShelter.capacity})` : ""}. Avoid flooded roads along the green detour route.`
            : `${district?.name || "आपके जिले"} में सबसे नज़दीकी केंद्र: ${nearestShelter.name}${nearestShelter.capacity ? ` (क्षमता: ${nearestShelter.capacity})` : ""}। हरे सुरक्षित रास्ते का उपयोग करें।`
          : isEn
          ? "Open the Safe Map to locate nearby hospitals and relief shelters."
          : "नज़दीकी अस्पताल और राहत शिविर देखने के लिए सुरक्षित नक्शा खोलें।",
        highlight: nearestShelter ? `${isEn ? "Distance" : "दूरी"}: ${nearestDistText}` : undefined,
        actionHref: "/map",
        actionLabel: isEn ? "Open Safe Route" : "सुरक्षित रास्ता खोलें",
      };
    }

    if (q.includes("helpline") || q.includes("112") || q.includes("help") || q.includes("हेल्पलाइन") || q.includes("नंबर") || q.includes("मदद")) {
      return {
        id: `b-${Date.now()}`,
        sender: "bot",
        text: isEn
          ? `National Emergency: ${HELPLINES.national} · Ambulance: ${HELPLINES.ambulance} · Fire: ${HELPLINES.fire} · NDRF: ${HELPLINES.ndrfHq}. Call ${HELPLINES.national} immediately for life-threatening emergencies.`
          : `राष्ट्रीय आपातकाल: ${HELPLINES.national} · एम्बुलेंस: ${HELPLINES.ambulance} · फायर ब्रिगेड: ${HELPLINES.fire} · NDRF: ${HELPLINES.ndrfHq}। जान को खतरा हो तो तुरंत ${HELPLINES.national} दबाएँ।`,
        actionHref: "/report",
        actionLabel: isEn ? "Request Emergency Help" : "तत्काल मदद भेजें",
      };
    }

    if (q.includes("report") || q.includes("problem") || q.includes("समस्या") || q.includes("रिपोर्ट") || q.includes("दर्ज")) {
      return {
        id: `b-${Date.now()}`,
        sender: "bot",
        text: isEn
          ? "Tap 'Report Problem' to send your GPS location, hazard category, and optional photo. Even without internet, it saves offline."
          : "अपनी लोकेशन और समस्या का प्रकार भेजने के लिए 'समस्या बताएँ' दबाएँ। इंटरनेट न होने पर भी रिपोर्ट सेव हो जाती है।",
        actionHref: "/report",
        actionLabel: isEn ? "Open Report Form" : "समस्या दर्ज करें",
      };
    }

    if (q.includes("weather") || q.includes("rain") || q.includes("मौसम") || q.includes("बारिश") || q.includes("बाढ़")) {
      const obs: any = overview?.observations || {};
      const rainVals = obs.rainfall?.values || obs.weather || {};
      const r1h = rainVals.rainfall_1h_mm ?? rainVals.rainfall_mm ?? 0;
      const riskLevel = (overview?.risk_estimates?.composite_risk_level || "LOW").toUpperCase();
      return {
        id: `b-${Date.now()}`,
        sender: "bot",
        text: isEn
          ? `${district?.name || "District"} live telemetry: Rainfall ${Number(r1h).toFixed(1)} mm/h. Indicative Risk: ${riskLevel}. Follow official authority alerts for evacuation orders.`
          : `${district?.name || "जिला"} की ताज़ा स्थिति: बारिश ${Number(r1h).toFixed(1)} मिमी/घंटा। अनुमानित खतरा स्तर: ${riskLevel}। आधिकारिक प्रशासन के निर्देशों का पालन करें।`,
        highlight: isEn ? "Indicative advisory — verify official alerts" : "यह अनुमान है — आधिकारिक चेतावनी ज़रूर देखें",
        actionHref: "/alerts",
        actionLabel: isEn ? "View Alerts" : "चेतावनियाँ देखें",
      };
    }

    return {
      id: `b-${Date.now()}`,
      sender: "bot",
      text: isEn
        ? "I can help you find the nearest relief shelter, check flood/weather risk, call 112 helpline, or submit a field incident report."
        : "मैं आपको पास का राहत शिविर खोजने, मौसम व बाढ़ की स्थिति देखने, 112 हेल्पलाइन या समस्या दर्ज करने में मदद कर सकता हूँ।",
      actionHref: "/awareness",
      actionLabel: isEn ? "Open Safety Guides" : "सुरक्षा गाइड देखें",
    };
  };

  const handleSend = async (textToSend?: string) => {
    const query = (textToSend ?? input).trim();
    if (!query || sending) return;
    const userMsg: ChatMessage = { id: `u-${Date.now()}`, sender: "user", text: query };
    setMessages((prev) => [...prev, userMsg]);
    if (!textToSend) setInput("");

    setSending(true);
    try {
      const res = await api.askAiMitra({
        district_id: district?.id || 1,
        query,
        locale,
      });
      const botMsg: ChatMessage = {
        id: `b-${Date.now()}`,
        sender: "bot",
        text: res.answer,
        highlight: res.highlight || undefined,
        actionHref: res.action_href || "/map",
        actionLabel: res.action_label || (isEn ? "View Safe Route" : "सुरक्षित रास्ता देखें"),
        source: res.source || undefined,
        skippedFlooded: Array.isArray(res.skipped_flooded_facilities) ? res.skipped_flooded_facilities : undefined,
        safeFacilityName: res.nearest_facility?.name || undefined,
      };
      setMessages((prev) => [...prev, botMsg]);
    } catch {
      setMessages((prev) => [...prev, buildReply(query)]);
    } finally {
      setSending(false);
    }
  };

  const handleVoiceAsk = () => {
    if (typeof window === "undefined") return;
    const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec) return;
    try {
      const rec = new SpeechRec();
      rec.lang = langMeta.speechLang || "hi-IN";
      rec.interimResults = false;
      setListening(true);
      rec.onresult = (e: any) => {
        const transcript = e?.results?.[0]?.[0]?.transcript || "";
        if (transcript) handleSend(transcript);
        setListening(false);
      };
      rec.onerror = () => setListening(false);
      rec.onend = () => setListening(false);
      rec.start();
    } catch {
      setListening(false);
    }
  };

  const quickChips = [
    ct.tileShelters,
    ct.tileHelpline,
    ct.tileReport,
    ct.tileSafeRoute,
  ];

  return (
    <div className="civic-card overflow-hidden flex flex-col h-full">
      {/* Header */}
      <div className="bg-[#0A3D91] text-white px-5 py-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-full bg-white text-[#0A3D91] flex items-center justify-center shrink-0">
            <MessageSquare className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-lg font-bold leading-tight">
              {pt.mitraTitle}
            </h3>
            <p className="text-xs text-blue-100/90">
              {pt.mitraSub}
            </p>
          </div>
        </div>
        {compact && (
          <Link
            href="/mitra"
            className="text-xs font-bold bg-white/15 hover:bg-white/25 px-3 py-1.5 rounded-full text-white transition"
          >
            {ct.navMitra} →
          </Link>
        )}
      </div>

      {/* Chat Stream */}
      <div
        ref={scrollRef}
        className={`p-4 bg-[#F2F6FC] flex-1 overflow-y-auto space-y-3 ${compact ? "max-h-[340px]" : "min-h-[360px] max-h-[520px]"}`}
      >
        {messages.map((msg) => (
          <div
            key={msg.id}
            className={`flex flex-col ${msg.sender === "user" ? "items-end" : "items-start"}`}
          >
            <div
              className={`max-w-[88%] rounded-[18px] px-4 py-3 text-sm leading-relaxed whitespace-pre-line shadow-sm ${
                msg.sender === "user"
                  ? "bg-[#0A3D91] text-white font-medium"
                  : "bg-white text-[#0F1F3D] border border-[#DCE4F0]"
              }`}
            >
              <div>{msg.text}</div>
              {msg.highlight && (
                <div className="mt-2 font-bold text-[#17703D]">{msg.highlight}</div>
              )}
              {msg.skippedFlooded && msg.skippedFlooded.length > 0 && (
                <div className="mt-2 bg-amber-50 border border-amber-300 text-amber-900 rounded-xl px-2.5 py-2 text-[11px] font-semibold flex items-start gap-1.5">
                  <ShieldAlert className="w-3.5 h-3.5 text-amber-700 shrink-0 mt-0.5" />
                  <span>
                    {isEn
                      ? `Flood-Safe Filter: Skipped ${msg.skippedFlooded.map((s) => s.name).join(", ")} (flooded nearby)${msg.safeFacilityName ? ` → Safe hub: ${msg.safeFacilityName}` : ""}`
                      : `बाढ़-सुरक्षित फ़िल्टर: ${msg.skippedFlooded.map((s) => s.name).join(", ")} के पास बाढ़ के कारण इसे छोड़ा गया${msg.safeFacilityName ? ` → सुरक्षित केंद्र: ${msg.safeFacilityName}` : ""}`}
                  </span>
                </div>
              )}
              {msg.source && msg.source.includes("gemini") && (
                <div className="mt-2 inline-flex items-center gap-1 text-[10px] font-bold text-[#0A3D91]/80 bg-[#F2F6FC] px-2 py-0.5 rounded-full">
                  <Sparkles className="w-3 h-3" />
                  <span>Gemini AI · Live District Telemetry</span>
                </div>
              )}
              {msg.actionHref && msg.actionLabel && (
                <Link
                  href={msg.actionHref}
                  className="mt-2.5 inline-flex items-center gap-1.5 bg-[#E6F0FF] text-[#0A3D91] font-bold text-xs px-3 py-2 rounded-xl hover:bg-[#d5e5ff] transition"
                >
                  {msg.actionHref === "/map" ? (
                    <MapPin className="w-3.5 h-3.5" />
                  ) : msg.actionHref === "/report" ? (
                    <FilePlus2 className="w-3.5 h-3.5" />
                  ) : (
                    <PhoneCall className="w-3.5 h-3.5" />
                  )}
                  <span>{msg.actionLabel}</span>
                </Link>
              )}
            </div>

            {msg.sender === "bot" && (
              <button
                type="button"
                onClick={() => speakText(`${msg.text} ${msg.highlight || ""}`)}
                className="mt-1.5 inline-flex items-center gap-1.5 bg-[#E6F0FF] hover:bg-[#d5e5ff] text-[#0A3D91] rounded-xl px-3 py-1.5 min-h-[40px] text-xs font-bold transition"
              >
                <Volume2 className="w-4 h-4" />
                <span>{pt.listenBtn}</span>
              </button>
            )}
          </div>
        ))}

        {sending && (
          <div className="flex items-start">
            <div className="bg-white text-[#51607A] border border-[#DCE4F0] rounded-[18px] px-4 py-2.5 text-xs font-semibold shadow-sm animate-pulse">
              {isEn ? "AI Disaster Mitra is analyzing live district telemetry..." : "AI आपदा मित्र ताज़ा स्थिति देख रहा है..."}
            </div>
          </div>
        )}

        {/* Quick Question Prompt Chips */}
        <div className="flex flex-wrap gap-2 pt-2">
          {quickChips.map((chip) => (
            <button
              key={chip}
              type="button"
              onClick={() => handleSend(chip)}
              className="border-2 border-[#0A3D91] text-[#0A3D91] bg-white hover:bg-[#E6F0FF] rounded-[22px] px-3.5 py-2 min-h-[44px] text-xs font-bold transition"
            >
              {chip}
            </button>
          ))}
        </div>
        <p className="text-[11px] text-[#51607A] pt-1">{pt.advisoryNote}</p>
      </div>

      {/* Bottom Composer with Red Circular Voice Mic CTA */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          handleSend();
        }}
        className="bg-white border-t border-[#DCE4F0] p-3 flex items-center gap-2.5"
      >
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={pt.mitraPlaceholder}
          className="flex-1 h-[50px] bg-white border-2 border-[#DCE4F0] focus:border-[#0A3D91] rounded-full px-4 text-sm text-[#0F1F3D] placeholder:text-[#51607A] focus:outline-none"
        />
        <button
          type="submit"
          aria-label={pt.askBtn}
          className="w-11 h-11 rounded-full bg-[#0A3D91] hover:bg-[#083075] text-white flex items-center justify-center shrink-0 transition"
        >
          <Send className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={handleVoiceAsk}
          aria-label={ct.speakLanguageBtn}
          className={`w-[54px] h-[54px] rounded-full bg-[#C81E2E] hover:bg-[#a91825] text-white flex items-center justify-center shrink-0 shadow-md transition ${
            listening ? "animate-pulse ring-4 ring-red-300" : ""
          }`}
        >
          <Mic className="w-6 h-6" />
        </button>
      </form>
    </div>
  );
}
