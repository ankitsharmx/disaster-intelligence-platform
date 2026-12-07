"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { useApp } from "@/context/AppContext";
import { api } from "@/lib/api";
import { DistrictOverview, Facility } from "@/types";
import { getPageText } from "@/lib/i18n";
import AiMitraPanel from "@/components/citizen/AiMitraPanel";

export default function AiMitraPage() {
  const { selectedDistrict, locale } = useApp();
  const pt = getPageText(locale);
  const [overview, setOverview] = useState<DistrictOverview | null>(null);
  const [facilities, setFacilities] = useState<Facility[]>([]);

  useEffect(() => {
    if (!selectedDistrict) return;
    let active = true;
    Promise.all([
      api.getDistrictOverview(selectedDistrict.id).catch(() => null),
      api.getFacilities(selectedDistrict.id).catch(() => []),
    ]).then(([ov, facs]) => {
      if (!active) return;
      if (ov) setOverview(ov);
      if (Array.isArray(facs)) setFacilities(facs);
    });
    return () => {
      active = false;
    };
  }, [selectedDistrict]);

  return (
    <div className="max-w-2xl mx-auto px-3 sm:px-0 py-3 space-y-3">
      <div className="flex items-center justify-between">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-sm font-bold text-[#0A3D91] bg-white border border-[#DCE4F0] px-3.5 py-2 rounded-full min-h-[44px]"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>{pt.backHomeBtn}</span>
        </Link>
        {selectedDistrict && (
          <span className="text-xs font-bold text-[#51607A] bg-white border border-[#DCE4F0] px-3 py-1.5 rounded-full">
            {selectedDistrict.name}
          </span>
        )}
      </div>

      <AiMitraPanel
        locale={locale}
        district={selectedDistrict}
        overview={overview}
        facilities={facilities}
      />
    </div>
  );
}
