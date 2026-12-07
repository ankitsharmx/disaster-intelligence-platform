"use client";

import React from "react";
import { useApp } from "@/context/AppContext";
import { SITE, isTodo } from "@/lib/siteConfig";
import { PORTAL_MODE } from "@/lib/api";

export type Section = { h: [string, string]; p: [string, string][] };

export default function PolicyPage({
  title,
  sections,
}: {
  title: [string, string];
  sections: Section[];
}) {
  const { language } = useApp();
  const isAdmin = PORTAL_MODE === "admin";
  const i = language === "en" ? 0 : 1;

  const todo = (v: string) =>
    isTodo(v) ? <mark className="bg-amber-400/20 text-amber-300 px-1 rounded">{v}</mark> : v;

  return (
    <article
      className={
        isAdmin
          ? "max-w-3xl mx-auto space-y-6 bg-[#12151a] border border-[#2a3039] rounded-xl p-6 sm:p-8"
          : "max-w-3xl mx-auto space-y-6 civic-card p-6 sm:p-8 my-4"
      }
    >
      <header
        className={isAdmin ? "border-b border-[#2a3039] pb-4" : "border-b border-[#DCE4F0] pb-4"}
      >
        <h1 className={isAdmin ? "text-2xl font-semibold text-white" : "text-2xl font-bold text-[#0F1F3D]"}>
          {title[i]}
        </h1>
        <p className={isAdmin ? "text-xs text-[#8590a0] mt-1.5" : "text-xs text-[#51607A] mt-1.5"}>
          {language === "en" ? "Content owned by" : "सामग्री स्वामित्व"}: {todo(SITE.owner[language])} ·{" "}
          {language === "en" ? "Nodal officer" : "नोडल अधिकारी"}: {todo(SITE.nodalOfficer)} ·{" "}
          {language === "en" ? "Last reviewed" : "अंतिम समीक्षा"}: {todo(SITE.lastReviewed)}
        </p>
      </header>
      {sections.map((s) => (
        <section key={s.h[0]} className="space-y-2">
          <h2 className={isAdmin ? "text-base font-semibold text-[#e9ebef]" : "text-base font-bold text-[#0A3D91]"}>
            {s.h[i]}
          </h2>
          {s.p.map((p, k) => (
            <p
              key={k}
              className={
                isAdmin ? "text-sm leading-relaxed text-[#aeb4be]" : "text-sm leading-relaxed text-[#3B4C66]"
              }
            >
              {p[i]}
            </p>
          ))}
        </section>
      ))}
    </article>
  );
}
