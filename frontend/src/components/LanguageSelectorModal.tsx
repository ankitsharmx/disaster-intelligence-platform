"use client";

import React, { useState } from "react";
import { Mic, X, Check, MapPin } from "lucide-react";
import { useApp } from "@/context/AppContext";
import {
  SUPPORTED_LANGUAGES,
  INDIAN_STATE_LANGUAGES,
  matchSpokenLanguage,
  getCitizenText,
  getLanguageMeta,
  getPageText,
} from "@/lib/i18n";

export default function LanguageSelectorModal() {
  const {
    locale,
    setLocale,
    languageModalOpen,
    setLanguageModalOpen,
    autoLanguageByState,
    setAutoLanguageByState,
    detectedStateLanguage,
    applyStateLanguage,
  } = useApp();
  const t = getCitizenText(locale);
  const pt = getPageText(locale);

  const [listening, setListening] = useState(false);
  const [voiceMessage, setVoiceMessage] = useState<string | null>(null);
  const [pickedStateCode, setPickedStateCode] = useState<string>("");

  if (!languageModalOpen) return null;

  const handleVoicePick = () => {
    setVoiceMessage(null);
    if (typeof window === "undefined") return;
    const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec) {
      setVoiceMessage(
        locale === "en"
          ? "Voice recognition is not supported in this browser. Please tap a language below."
          : "इस ब्राउज़र में वॉइस पहचान उपलब्ध नहीं है। कृपया नीचे भाषा चुनें।"
      );
      return;
    }

    try {
      const recognition = new SpeechRec();
      recognition.lang = "en-IN";
      recognition.interimResults = false;
      recognition.maxAlternatives = 3;

      setListening(true);
      setVoiceMessage(t.listeningPrompt);

      recognition.onresult = (event: any) => {
        const transcript = event?.results?.[0]?.[0]?.transcript || "";
        const matched = matchSpokenLanguage(transcript);
        if (matched) {
          setLocale(matched.code);
          setVoiceMessage(`${matched.nativeName} (${matched.englishName})`);
        } else {
          setVoiceMessage(
            locale === "en"
              ? `Heard "${transcript}". Please tap your language below.`
              : `"${transcript}" सुना गया। कृपया नीचे से भाषा चुनें।`
          );
        }
        setListening(false);
      };

      recognition.onerror = () => {
        setListening(false);
        setVoiceMessage(
          locale === "en"
            ? "Could not hear clearly. Please tap a language card."
            : "आवाज़ साफ़ नहीं मिली। कृपया नीचे भाषा कार्ड चुनें।"
        );
      };

      recognition.onend = () => {
        setListening(false);
      };

      recognition.start();
    } catch {
      setListening(false);
      setVoiceMessage("Microphone unavailable. Please tap a language.");
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t.chooseLanguageTitle}
      className="fixed inset-0 z-[100] bg-[#0F1F3D]/60 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4"
    >
      <div className="bg-[#F2F6FC] text-[#0F1F3D] w-full max-w-lg rounded-t-[26px] sm:rounded-[26px] p-5 sm:p-6 shadow-2xl border border-[#DCE4F0] max-h-[92vh] overflow-y-auto">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-2xl font-bold text-[#0F1F3D] leading-tight">
              {t.chooseLanguageTitle}
            </h2>
            <p className="text-xs text-[#51607A] mt-1 font-medium">
              {t.chooseLanguageSubtitle}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setLanguageModalOpen(false)}
            aria-label={pt.closeBtn}
            className="min-w-[44px] min-h-[44px] rounded-full bg-white border border-[#DCE4F0] flex items-center justify-center text-[#51607A] hover:text-[#0F1F3D]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Select by State / Auto-match State Language */}
        <div className="mt-4 bg-white border border-[#DCE4F0] rounded-2xl p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="state-language-select"
              className="text-xs font-bold text-[#0F1F3D] flex items-center gap-1.5"
            >
              <MapPin className="w-4 h-4 text-[#0A3D91]" />
              <span>{pt.stateLanguageTitle}</span>
            </label>
            {detectedStateLanguage && detectedStateLanguage.defaultLocale !== locale && (
              <button
                type="button"
                onClick={() => applyStateLanguage(detectedStateLanguage)}
                className="text-[11px] font-bold bg-[#E6F0FF] text-[#0A3D91] px-2.5 py-1 rounded-full hover:bg-[#D5E6FF] transition"
              >
                {detectedStateLanguage.name} ({getLanguageMeta(detectedStateLanguage.defaultLocale).nativeName})
              </button>
            )}
          </div>

          <select
            id="state-language-select"
            value={pickedStateCode || detectedStateLanguage?.code || ""}
            onChange={(e) => {
              const code = e.target.value;
              setPickedStateCode(code);
              const found = INDIAN_STATE_LANGUAGES.find((s) => s.code === code);
              if (found) applyStateLanguage(found);
            }}
            className="w-full min-h-[44px] rounded-xl bg-[#F2F6FC] border border-[#DCE4F0] px-3 text-sm font-semibold text-[#0F1F3D]"
          >
            <option value="">{pt.stateLanguageTitle}...</option>
            {INDIAN_STATE_LANGUAGES.map((st) => {
              const lm = getLanguageMeta(st.defaultLocale);
              return (
                <option key={st.code} value={st.code}>
                  {st.name} — {lm.nativeName} ({lm.englishName})
                </option>
              );
            })}
          </select>

          <label className="flex items-center gap-2 text-xs font-medium text-[#3B4C66] cursor-pointer pt-0.5">
            <input
              type="checkbox"
              checked={autoLanguageByState}
              onChange={(e) => setAutoLanguageByState(e.target.checked)}
              className="rounded border-[#DCE4F0] text-[#0A3D91] focus:ring-[#0A3D91]"
            />
            <span>{pt.autoLanguageByStateLabel}</span>
          </label>
        </div>

        {/* Voice Language Selector (Screen 2 CTA) */}
        <button
          type="button"
          onClick={handleVoicePick}
          className={`mt-4 w-full min-h-[54px] rounded-2xl border-2 border-dashed border-[#0A3D91] bg-white text-[#0A3D91] font-bold text-base flex items-center justify-center gap-2.5 px-4 transition hover:bg-[#E6F0FF] ${
            listening ? "animate-pulse bg-[#E6F0FF]" : ""
          }`}
        >
          <Mic className={`w-5 h-5 ${listening ? "text-[#C81E2E]" : "text-[#0A3D91]"}`} />
          <span>{listening ? t.listeningPrompt : t.speakLanguageBtn}</span>
        </button>

        {voiceMessage && (
          <div className="mt-2.5 bg-white border border-[#DCE4F0] rounded-xl px-3.5 py-2 text-xs font-semibold text-[#0A3D91]">
            {voiceMessage}
          </div>
        )}

        {/* 12-Language 2-Column Grid */}
        <div className="grid grid-cols-2 gap-2.5 mt-4">
          {SUPPORTED_LANGUAGES.map((lang) => {
            const active = locale === lang.code;
            return (
              <button
                key={lang.code}
                type="button"
                onClick={() => setLocale(lang.code)}
                className={`min-h-[64px] rounded-2xl px-3.5 py-2 text-left flex items-center justify-between border-2 transition ${
                  active
                    ? "bg-[#E6F0FF] border-[#0A3D91] shadow-sm"
                    : "bg-white border-[#DCE4F0] hover:border-[#0A3D91]/40"
                }`}
              >
                <div className="min-w-0">
                  <div className="text-xl font-bold text-[#0F1F3D] leading-tight truncate">
                    {lang.nativeName}
                  </div>
                  <div className="text-xs text-[#51607A] font-medium">
                    {lang.englishName}
                  </div>
                </div>
                {active && (
                  <span className="w-6 h-6 rounded-full bg-[#0A3D91] text-white flex items-center justify-center shrink-0">
                    <Check className="w-3.5 h-3.5" />
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <p className="text-xs text-[#51607A] mt-3 leading-relaxed">
          {t.languageFootnote}
        </p>

        <button
          type="button"
          onClick={() => setLanguageModalOpen(false)}
          className="mt-4 w-full min-h-[56px] rounded-2xl bg-[#0A3D91] hover:bg-[#083075] text-white font-bold text-lg shadow-lg transition"
        >
          {t.continueBtn}
        </button>
      </div>
    </div>
  );
}
