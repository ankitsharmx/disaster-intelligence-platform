"use client";

import React from "react";
import Link from "next/link";
import { useApp } from "@/context/AppContext";
import { PORTAL_MODE } from "@/lib/api";
import { getCitizenText, getPageText } from "@/lib/i18n";

export default function CitizenFooter() {
  const { locale } = useApp();
  const isAdminPortal = PORTAL_MODE === "admin";
  const t = getCitizenText(locale);
  const pt = getPageText(locale);

  return (
    <footer
      className={`py-6 px-4 text-xs space-y-2 border-t ${
        isAdminPortal
          ? "bg-[#12151a] border-[#2a3039] text-[#8590a0]"
          : "bg-white border-[#DCE4F0] text-[#51607A] pb-24 lg:pb-6"
      }`}
    >
      <div className="max-w-7xl mx-auto px-0 sm:px-2 lg:px-4 space-y-2">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2">
          <p>
            <strong className={isAdminPortal ? "text-[#e9ebef] tracking-wider" : "text-[#0F1F3D]"}>
              {isAdminPortal ? "APAT-RAKSHAK GOVT COMMAND" : t.brandName}
            </strong>{" "}
            — {isAdminPortal ? "Unified Hazard & Emergency Response Platform." : pt.footerTagline}
          </p>
          <p>
            Map Data: &copy;{" "}
            <a
              href="https://www.openstreetmap.org/copyright"
              target="_blank"
              rel="noreferrer"
              className={`underline underline-offset-2 ${isAdminPortal ? "hover:text-white" : "hover:text-[#0A3D91]"}`}
            >
              OpenStreetMap
            </a>{" "}
            contributors under ODbL.
          </p>
        </div>
        <nav aria-label="Policies" className="flex flex-wrap gap-x-4 gap-y-1">
          <Link href="/accessibility" className="underline underline-offset-2 hover:text-[#0A3D91]">
            {isAdminPortal ? "Accessibility" : pt.accessibilityLink}
          </Link>
          <Link href="/privacy" className="underline underline-offset-2 hover:text-[#0A3D91]">
            {isAdminPortal ? "Privacy Policy" : pt.privacyLink}
          </Link>
          <Link href="/terms" className="underline underline-offset-2 hover:text-[#0A3D91]">
            {isAdminPortal ? "Terms & Disclaimer" : pt.termsLink}
          </Link>
          <Link href="/help" className="underline underline-offset-2 hover:text-[#0A3D91]">
            {isAdminPortal ? "Help & Contact" : pt.helpLink}
          </Link>
        </nav>
        <p className={isAdminPortal ? "text-[#8590a0] text-[11px]" : "text-[#51607A] text-[11px]"}>
          {isAdminPortal
            ? "Submitting a citizen incident report does not replace dialing emergency services (112). Indicative forecasts are advisory and subject to official authority verification."
            : pt.footerDisclaimer}
        </p>
      </div>
    </footer>
  );
}
