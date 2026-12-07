"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Contrast } from "lucide-react";
import { useApp } from "@/context/AppContext";
import { PORTAL_MODE } from "@/lib/api";
import { getPageText } from "@/lib/i18n";

const KEY = "ar_a11y";
type Prefs = { scale: 0 | 1 | 2; contrast: boolean };

/**
 * GIGW 3.0 utility bar: skip links, text-size controls, high contrast toggle.
 * Adapts smoothly to both the Govt dark command surface and Citizen light surface.
 */
export default function AccessibilityBar() {
  const { locale } = useApp();
  const isAdmin = PORTAL_MODE === "admin";
  const pt = getPageText(locale);
  const [prefs, setPrefs] = useState<Prefs>({ scale: 0, contrast: false });

  useEffect(() => {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) setPrefs({ scale: 0, contrast: false, ...JSON.parse(raw) });
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    const el = document.documentElement;
    el.style.fontSize = ["100%", "112.5%", "125%"][prefs.scale];
    if (prefs.contrast) el.setAttribute("data-contrast", "high");
    else el.removeAttribute("data-contrast");
    try {
      localStorage.setItem(KEY, JSON.stringify(prefs));
    } catch {
      /* ignore */
    }
  }, [prefs]);

  const sizeBtn = isAdmin
    ? "h-6 min-w-6 px-1.5 rounded border border-[#2a3039] text-[11px] font-semibold text-slate-300 hover:bg-[#1a1e25] aria-pressed:bg-[#2a3039] aria-pressed:text-white transition"
    : "h-6 min-w-6 px-1.5 rounded border border-white/25 text-[11px] font-semibold text-white/90 hover:bg-white/15 aria-pressed:bg-white aria-pressed:text-[#0A3D91] transition";

  return (
    <div
      className={
        isAdmin
          ? "bg-[#12151a] border-b border-[#2a3039] text-[11px] text-[#aeb4be]"
          : "bg-[#072D6B] border-b border-white/10 text-[11px] text-white/90"
      }
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-8 flex items-center justify-between gap-3">
        <nav aria-label={pt.skipLinks} className="flex items-center gap-3">
          <a href="#main-content" className="underline underline-offset-2 hover:text-white">
            {pt.skipToMain}
          </a>
          <Link href="/accessibility" className="hidden sm:inline underline underline-offset-2 hover:text-white">
            {pt.screenReader}
          </Link>
        </nav>
        <div
          className="flex items-center gap-1"
          role="group"
          aria-label={pt.displaySettings}
        >
          <button
            type="button"
            className={sizeBtn}
            aria-pressed={prefs.scale === 0}
            aria-label="A"
            onClick={() => setPrefs({ ...prefs, scale: 0 })}
          >
            A
          </button>
          <button
            type="button"
            className={sizeBtn}
            aria-pressed={prefs.scale === 1}
            aria-label="A+"
            onClick={() => setPrefs({ ...prefs, scale: 1 })}
          >
            A+
          </button>
          <button
            type="button"
            className={sizeBtn}
            aria-pressed={prefs.scale === 2}
            aria-label="A++"
            onClick={() => setPrefs({ ...prefs, scale: 2 })}
          >
            A++
          </button>
          <button
            type="button"
            className={`${sizeBtn} inline-flex items-center gap-1 ml-1`}
            aria-pressed={prefs.contrast}
            aria-label={pt.highContrast}
            onClick={() => setPrefs({ ...prefs, contrast: !prefs.contrast })}
          >
            <Contrast className="w-3 h-3" aria-hidden="true" />
            <span className="hidden sm:inline">{pt.highContrast}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
