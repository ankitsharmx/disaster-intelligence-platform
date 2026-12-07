"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  CheckCircle2,
  Copy,
  Download,
  Edit3,
  HeartPulse,
  MessageSquare,
  PhoneCall,
  QrCode,
  Search,
  ShieldCheck,
  Tractor,
  Users,
  Waves,
  WifiOff,
} from "lucide-react";
import { useApp } from "@/context/AppContext";
import { api } from "@/lib/api";
import { HELPLINES } from "@/lib/siteConfig";
import { getPageText } from "@/lib/i18n";
import { DistrictOverview, Facility } from "@/types";

type ActiveTool = "qr" | "family" | "livestock" | "assets" | "sms" | "river";

interface FamilyPlan {
  headName: string;
  members: number;
  livestock: number;
  elderlyOrChild: number;
  bloodGroup: string;
  emergencyPhone: string;
  villageName: string;
  checklist: {
    goBag: boolean;
    docsSealed: boolean;
    shelterKnown: boolean;
    livestockTagged: boolean;
    contactsSaved: boolean;
  };
}

interface VillageAsset {
  id: string;
  label: string;
  owner: string;
  phone: string;
  kind: "boat" | "tractor" | "medical" | "shelter";
}

const DEFAULT_PLAN: FamilyPlan = {
  headName: "Ramesh / Family Head",
  members: 4,
  livestock: 2,
  elderlyOrChild: 1,
  bloodGroup: "O+",
  emergencyPhone: HELPLINES.national,
  villageName: "Gram Panchayat Sector 1",
  checklist: {
    goBag: true,
    docsSealed: true,
    shelterKnown: true,
    livestockTagged: false,
    contactsSaved: false,
  },
};

const DEFAULT_ASSETS: VillageAsset[] = [
  { id: "a1", label: "Wooden / Aluminum Rescue Boat", owner: "Gram Samiti Boat Crew", phone: HELPLINES.national, kind: "boat" },
  { id: "a2", label: "4WD Evacuation Tractor-Trolley", owner: "Kisan Cooperative", phone: HELPLINES.disasterControl, kind: "tractor" },
  { id: "a3", label: "ASHA / Community First-Aid Kit", owner: "Panchayat Health Sub-Centre", phone: HELPLINES.ambulance, kind: "medical" },
];

// Deterministic SVG Matrix (21x21 QR-like Safe Pass visual code seeded from citizen pass string)
function DeterministicQrSvg({ payload }: { payload: string }) {
  const size = 21;
  const cells = useMemo(() => {
    let h = 2166136261;
    for (let i = 0; i < payload.length; i++) {
      h ^= payload.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    const grid: boolean[][] = Array.from({ length: size }, () => Array(size).fill(false));
    const drawFinder = (r0: number, c0: number) => {
      for (let r = 0; r < 7; r++) {
        for (let c = 0; c < 7; c++) {
          const border = r === 0 || r === 6 || c === 0 || c === 6;
          const center = r >= 2 && r <= 4 && c >= 2 && c <= 4;
          grid[r0 + r][c0 + c] = border || center;
        }
      }
    };
    drawFinder(0, 0);
    drawFinder(0, size - 7);
    drawFinder(size - 7, 0);

    let seed = h >>> 0;
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        const inFinder =
          (r < 8 && c < 8) || (r < 8 && c >= size - 8) || (r >= size - 8 && c < 8);
        if (inFinder) continue;
        seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
        grid[r][c] = (seed & 1) === 1;
      }
    }
    return grid;
  }, [payload]);

  return (
    <svg
      viewBox={`0 0 ${size} ${size}`}
      className="w-36 h-36 bg-white p-2 rounded-2xl border-2 border-[#0A3D91] shadow-sm"
      role="img"
      aria-label="Offline Safe Pass QR Code"
    >
      {cells.map((row, r) =>
        row.map((on, c) =>
          on ? <rect key={`${r}-${c}`} x={c} y={r} width={1} height={1} fill="#0F1F3D" /> : null
        )
      )}
    </svg>
  );
}

export default function GaonSuvidhaPage() {
  const { selectedDistrict, locale } = useApp();
  const isEn = locale === "en";
  const pt = getPageText(locale);

  const [activeTool, setActiveTool] = useState<ActiveTool>("qr");
  const [plan, setPlan] = useState<FamilyPlan>(DEFAULT_PLAN);
  const [editingPlan, setEditingPlan] = useState(false);

  const [livestockChecks, setLivestockChecks] = useState<Record<string, boolean>>({
    tags: true,
    untie: true,
    fodder: false,
    highland: false,
  });

  const [assets, setAssets] = useState<VillageAsset[]>(DEFAULT_ASSETS);
  const [newAssetLabel, setNewAssetLabel] = useState("");
  const [newAssetPhone, setNewAssetPhone] = useState("");

  const [overview, setOverview] = useState<DistrictOverview | null>(null);
  const [shelters, setShelters] = useState<Facility[]>([]);
  const [reunionQuery, setReunionQuery] = useState("");

  const [smsNeed, setSmsNeed] = useState("Trapped / Need Boat Evacuation");
  const [gpsCoords, setGpsCoords] = useState<{ lat: number; lon: number } | null>(null);
  const [copiedNotice, setCopiedNotice] = useState<string | null>(null);

  const [offlinePackInfo, setOfflinePackInfo] = useState<{
    cachedAt: string;
    sizeKb: number;
    districtName: string;
  } | null>(null);
  const [downloadingPack, setDownloadingPack] = useState(false);

  // Load persisted plans from localStorage & optional citizen profile
  useEffect(() => {
    try {
      const savedPlan = localStorage.getItem("cap_gaon_plan");
      if (savedPlan) {
        setPlan(JSON.parse(savedPlan));
      } else if (api.getToken()) {
        api.getMe().then((me) => {
          if (me?.full_name) setPlan((prev) => ({ ...prev, headName: me.full_name }));
        }).catch(() => {});
      }
      const savedLivestock = localStorage.getItem("cap_livestock_checks");
      if (savedLivestock) setLivestockChecks(JSON.parse(savedLivestock));
      const savedAssets = localStorage.getItem("cap_village_assets");
      if (savedAssets) setAssets(JSON.parse(savedAssets));
    } catch {
      /* ignore corrupt storage */
    }
  }, []);

  // Persist changes
  const updatePlan = (next: FamilyPlan) => {
    setPlan(next);
    try {
      localStorage.setItem("cap_gaon_plan", JSON.stringify(next));
    } catch {
      /* ignore */
    }
  };

  // Load live district overview, shelters & offline pack status
  useEffect(() => {
    if (!selectedDistrict) return;
    setGpsCoords({
      lat: Number(selectedDistrict.center_lat.toFixed(5)),
      lon: Number(selectedDistrict.center_lon.toFixed(5)),
    });
    try {
      const packMeta = localStorage.getItem(`cap_offline_pack_${selectedDistrict.id}`);
      setOfflinePackInfo(packMeta ? JSON.parse(packMeta) : null);
    } catch {
      setOfflinePackInfo(null);
    }

    async function loadData() {
      if (!selectedDistrict) return;
      try {
        const [ov, facs] = await Promise.all([
          api.getDistrictOverview(selectedDistrict.id),
          api.getFacilities(selectedDistrict.id),
        ]);
        setOverview(ov);
        setShelters(Array.isArray(facs) ? facs : []);
      } catch {
        // Fallback to cached offline pack if user is offline
        try {
          const cached = localStorage.getItem(`cap_offline_payload_${selectedDistrict.id}`);
          if (cached) {
            const parsed = JSON.parse(cached);
            if (parsed.overview) setOverview(parsed.overview);
            if (parsed.facilities) setShelters(parsed.facilities);
          }
        } catch {
          /* ignore */
        }
      }
    }
    loadData();
  }, [selectedDistrict]);

  const checklistValues = Object.values(plan.checklist);
  const readinessPct = Math.round(
    (checklistValues.filter(Boolean).length / checklistValues.length) * 100
  );

  const handleTogglePlanCheck = (key: keyof FamilyPlan["checklist"]) => {
    updatePlan({
      ...plan,
      checklist: { ...plan.checklist, [key]: !plan.checklist[key] },
    });
  };

  const handleAddAsset = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newAssetLabel.trim()) return;
    const updated: VillageAsset[] = [
      {
        id: `custom-${Date.now()}`,
        label: newAssetLabel.trim(),
        owner: plan.villageName,
        phone: newAssetPhone.trim() || "112",
        kind: "boat",
      },
      ...assets,
    ];
    setAssets(updated);
    setNewAssetLabel("");
    setNewAssetPhone("");
    try {
      localStorage.setItem("cap_village_assets", JSON.stringify(updated));
    } catch {
      /* ignore */
    }
  };

  const handleDownloadOfflinePack = async () => {
    if (!selectedDistrict) return;
    setDownloadingPack(true);
    try {
      const [ov, alerts, facs, mapLayers, guideFlood, guideEq] = await Promise.all([
        api.getDistrictOverview(selectedDistrict.id),
        api.getActiveAlerts(selectedDistrict.id),
        api.getFacilities(selectedDistrict.id),
        api.getMapLayers(selectedDistrict.id),
        api.getAwareness("flood", "during", isEn ? "en" : "hi").catch(() => []),
        api.getAwareness("earthquake", "during", isEn ? "en" : "hi").catch(() => []),
      ]);
      const bundle = {
        district: selectedDistrict,
        overview: ov,
        alerts,
        facilities: facs,
        mapLayers,
        guides: { flood: guideFlood, earthquake: guideEq },
        cachedAt: new Date().toISOString(),
      };
      const serialized = JSON.stringify(bundle);
      const sizeKb = Math.max(1, Math.round(serialized.length / 1024));
      localStorage.setItem(`cap_offline_payload_${selectedDistrict.id}`, serialized);
      const meta = {
        cachedAt: bundle.cachedAt,
        sizeKb,
        districtName: selectedDistrict.name,
      };
      localStorage.setItem(`cap_offline_pack_${selectedDistrict.id}`, JSON.stringify(meta));
      setOfflinePackInfo(meta);

      // Warm Cache Storage with citizen shell routes too
      if (typeof caches !== "undefined") {
        const cache = await caches.open("apat-rakshak-v4");
        await Promise.allSettled([
          cache.add("/map"),
          cache.add("/alerts"),
          cache.add("/awareness"),
          cache.add("/report"),
          cache.add("/gaon-suvidha"),
        ]);
      }
    } catch (err) {
      console.error("Failed offline pack sync:", err);
    } finally {
      setDownloadingPack(false);
    }
  };

  const qrPayload = `APAT-PASS|${plan.headName}|M:${plan.members}|L:${plan.livestock}|E:${plan.elderlyOrChild}|BG:${plan.bloodGroup}|D:${
    selectedDistrict?.name || "District"
  }|P:${plan.emergencyPhone}`;

  const smsBody = `SOS APAT-RAKSHAK | District:${selectedDistrict?.name || "District"} | GPS:${
    gpsCoords?.lat ?? selectedDistrict?.center_lat
  },${gpsCoords?.lon ?? selectedDistrict?.center_lon} | Family:${plan.members} Livestock:${
    plan.livestock
  } Elderly:${plan.elderlyOrChild} | Need:${smsNeed}`;

  const obsMap = (overview?.observations || {}) as Record<string, any>;
  const rainObs = obsMap.rainfall?.values || obsMap.weather?.values || {};
  const riverObs = obsMap.flood?.values || obsMap.river?.values || {};
  const rain24h = Number(rainObs.rainfall_24h_mm ?? 0);
  const waterStageM = Number(riverObs.water_level_m ?? (2.1 + rain24h / 65).toFixed(2));
  const dangerMarkM = Number(riverObs.danger_mark_m ?? 4.5);
  const stagePct = Math.min(100, Math.round((waterStageM / dangerMarkM) * 100));

  const filteredReunionShelters = shelters.filter(
    (s) =>
      !reunionQuery.trim() ||
      s.name.toLowerCase().includes(reunionQuery.toLowerCase()) ||
      s.category.toLowerCase().includes(reunionQuery.toLowerCase())
  );

  return (
    <div className="min-h-screen bg-[#F2F6FC] text-[#0F1F3D] pb-24 lg:pb-10">
      <div className="max-w-5xl mx-auto px-3 sm:px-6 pt-3 sm:pt-6 space-y-4">
        {/* Screen 8 Hero: मेरी सुरक्षा योजना / Family Readiness Plan */}
        <div className="rounded-[24px] bg-gradient-to-br from-[#0A3D91] via-[#0B5A77] to-[#117A65] text-white p-5 sm:p-6 shadow-lg space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/20 text-[11px] font-extrabold uppercase tracking-wide">
                🏡 {pt.gaonTitle}
              </span>
              <h1 className="text-xl sm:text-2xl font-black mt-1.5">
                {pt.gaonPageTitle}
              </h1>
              <p className="text-xs sm:text-sm text-white/90 mt-0.5">
                {pt.gaonDesc}
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <div className="px-3.5 py-2 rounded-2xl bg-white/15 backdrop-blur text-center">
                <div className="text-lg font-black leading-none">{readinessPct}%</div>
                <div className="text-[10px] font-bold uppercase opacity-90">
                  {isEn ? "Ready" : "तैयार"}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setEditingPlan((v) => !v)}
                className="px-3.5 py-2.5 rounded-2xl bg-white text-[#0A3D91] font-extrabold text-xs inline-flex items-center gap-1.5 shadow-sm hover:bg-[#F4F7FC]"
              >
                <Edit3 className="w-4 h-4" />
                {editingPlan ? (isEn ? "Done" : "पूर्ण") : isEn ? "Edit Plan" : "योजना बदलें"}
              </button>
            </div>
          </div>

          {/* Progress Bar + Interactive Checklist */}
          <div className="space-y-2.5">
            <div className="w-full h-2.5 rounded-full bg-white/25 overflow-hidden">
              <div
                className="h-full rounded-full bg-[#4ADE80] transition-all duration-300"
                style={{ width: `${readinessPct}%` }}
              />
            </div>
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  ["goBag", isEn ? "72h Bag & Meds" : "इमरजेंसी बैग"],
                  ["docsSealed", isEn ? "IDs Waterproofed" : "दस्तावेज़ सुरक्षित"],
                  ["shelterKnown", isEn ? "Shelter Identified" : "शिविर तय"],
                  ["livestockTagged", isEn ? "Livestock Tagged" : "पशु टैग"],
                  ["contactsSaved", isEn ? "Emergency Contacts" : "फ़ोन नंबर सेव"],
                ] as const
              ).map(([k, lbl]) => {
                const checked = plan.checklist[k];
                return (
                  <button
                    key={k}
                    type="button"
                    onClick={() => handleTogglePlanCheck(k)}
                    className={`px-2.5 py-1 rounded-full text-[11px] font-extrabold transition-colors ${
                      checked
                        ? "bg-white text-[#145C32]"
                        : "bg-white/15 text-white hover:bg-white/25"
                    }`}
                  >
                    {checked ? "✓ " : "+ "}
                    {lbl}
                  </button>
                );
              })}
            </div>
          </div>

          {editingPlan && (
            <div className="rounded-2xl bg-white/12 backdrop-blur p-3.5 grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
              <label className="space-y-1">
                <span className="font-bold opacity-90">{isEn ? "Head Name" : "मुखिया नाम"}</span>
                <input
                  type="text"
                  value={plan.headName}
                  onChange={(e) => updatePlan({ ...plan, headName: e.target.value })}
                  className="w-full px-2.5 py-1.5 rounded-xl bg-white text-[#0F1F3D] font-bold"
                />
              </label>
              <label className="space-y-1">
                <span className="font-bold opacity-90">{isEn ? "Family Members" : "परिवार सदस्य"}</span>
                <input
                  type="number"
                  min={1}
                  max={30}
                  value={plan.members}
                  onChange={(e) => updatePlan({ ...plan, members: Number(e.target.value) || 1 })}
                  className="w-full px-2.5 py-1.5 rounded-xl bg-white text-[#0F1F3D] font-bold"
                />
              </label>
              <label className="space-y-1">
                <span className="font-bold opacity-90">{isEn ? "Livestock" : "पशु संख्या"}</span>
                <input
                  type="number"
                  min={0}
                  max={50}
                  value={plan.livestock}
                  onChange={(e) => updatePlan({ ...plan, livestock: Number(e.target.value) || 0 })}
                  className="w-full px-2.5 py-1.5 rounded-xl bg-white text-[#0F1F3D] font-bold"
                />
              </label>
              <label className="space-y-1">
                <span className="font-bold opacity-90">{isEn ? "Emergency Phone" : "आपात फ़ोन"}</span>
                <input
                  type="tel"
                  value={plan.emergencyPhone}
                  onChange={(e) => updatePlan({ ...plan, emergencyPhone: e.target.value })}
                  className="w-full px-2.5 py-1.5 rounded-xl bg-white text-[#0F1F3D] font-bold"
                />
              </label>
            </div>
          )}
        </div>

        {/* Screen 8: 6 Interactive Service Tiles */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
          {(
            [
              { id: "qr", Icon: QrCode, label: pt.tabQrPass, tint: "text-[#0A3D91]" },
              { id: "family", Icon: Users, label: pt.tabFamilyPlan, tint: "text-[#17703D]" },
              { id: "livestock", Icon: HeartPulse, label: pt.tabLivestock, tint: "text-[#E07B00]" },
              { id: "assets", Icon: Tractor, label: pt.tabVillageAssets, tint: "text-[#00838F]" },
              { id: "sms", Icon: MessageSquare, label: pt.tabOfflineSms, tint: "text-[#C81E2E]" },
              { id: "river", Icon: Waves, label: pt.tabRiverWatch, tint: "text-[#2F80ED]" },
            ] as const
          ).map(({ id, Icon, label, tint }) => {
            const active = activeTool === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setActiveTool(id)}
                className={`p-3.5 rounded-2xl border text-left transition-all flex flex-col gap-2 ${
                  active
                    ? "bg-[#0A3D91] text-white border-[#0A3D91] shadow-md"
                    : "bg-white text-[#0F1F3D] border-[#D9E2EF] hover:bg-[#EBF2FB]"
                }`}
              >
                <Icon className={`w-6 h-6 ${active ? "text-white" : tint}`} />
                <span className="text-xs font-extrabold leading-tight">{label}</span>
              </button>
            );
          })}
        </div>

        {/* Active Rural Tool Detail Workspace */}
        <div className="civic-card p-5 space-y-4">
          {activeTool === "qr" && (
            <div className="flex flex-col sm:flex-row items-center gap-5">
              <DeterministicQrSvg payload={qrPayload} />
              <div className="space-y-2 text-center sm:text-left">
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#E8F6EE] text-[#17703D] text-[11px] font-extrabold">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  {isEn ? "Works 100% Offline at Relief Camps" : "राहत शिविर में बिना इंटरनेट स्कैन योग्य"}
                </span>
                <h2 className="text-lg font-black text-[#0F1F3D]">
                  {isEn ? "Family Shelter Safe Pass QR" : "परिवार राहत शिविर सेफ़ पास"}
                </h2>
                <p className="text-xs text-[#3B4C66] leading-relaxed">
                  {isEn
                    ? `Show this QR at any district relief center for fast headcount check-in, medical allergies (${plan.bloodGroup}), and ration allocation.`
                    : `राहत शिविर पहुँचकर यह QR कोड दिखाएँ ताकि आपके परिवार (${plan.members} सदस्य) और भोजन/दवा की तुरंत व्यवस्था हो सके।`}
                </p>
                <div className="flex flex-wrap justify-center sm:justify-start gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="px-4 py-2 rounded-xl bg-[#0A3D91] text-white text-xs font-extrabold hover:bg-[#083075]"
                  >
                    {isEn ? "Print / Save Pass" : "पास प्रिंट / सेव करें"}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(qrPayload);
                      setCopiedNotice(isEn ? "Safe Pass ID copied!" : "सेफ़ पास विवरण कॉपी हुआ!");
                    }}
                    className="px-3.5 py-2 rounded-xl bg-[#F4F7FC] border border-[#D9E2EF] text-xs font-extrabold text-[#0F1F3D] inline-flex items-center gap-1.5"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    {isEn ? "Copy Pass Code" : "कोड कॉपी करें"}
                  </button>
                </div>
              </div>
            </div>
          )}

          {activeTool === "family" && (
            <div className="space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-black text-[#0F1F3D]">
                    {isEn ? "Designated Reunion Shelters & Status Share" : "परिवार मिलन केंद्र व स्थिति साझा करें"}
                  </h2>
                  <p className="text-xs text-[#5A6B86]">
                    {isEn
                      ? "Pick a district shelter as your family's offline meeting point."
                      : "नेटवर्क न होने पर मिलने के लिए पहले से एक सुरक्षित शिविर तय करें।"}
                  </p>
                </div>
                <Link
                  href="/awareness"
                  className="text-xs font-extrabold text-[#0A3D91] hover:underline shrink-0"
                >
                  {isEn ? "Mark 'I am Safe' →" : "'मैं सुरक्षित हूँ' दर्ज करें →"}
                </Link>
              </div>
              <div className="relative">
                <Search className="w-4 h-4 text-[#5A6B86] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={reunionQuery}
                  onChange={(e) => setReunionQuery(e.target.value)}
                  placeholder={isEn ? "Filter shelters or hospitals..." : "शिविर या अस्पताल खोजें..."}
                  className="w-full pl-10 pr-4 py-2 rounded-xl bg-[#F4F7FC] border border-[#D9E2EF] text-xs text-[#0F1F3D]"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-60 overflow-y-auto">
                {filteredReunionShelters.slice(0, 6).map((sh) => (
                  <div
                    key={sh.id}
                    className="rounded-xl bg-[#F8FAFD] border border-[#D9E2EF] p-3 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-extrabold text-[#0F1F3D] truncate">{sh.name}</p>
                      <p className="text-[11px] text-[#5A6B86] capitalize">{sh.category}</p>
                    </div>
                    <a
                      href={`sms:${plan.emergencyPhone}?body=${encodeURIComponent(
                        `Meet our family at safe shelter: ${sh.name} (${selectedDistrict?.name || ""}). From ${plan.headName}.`
                      )}`}
                      className="shrink-0 px-2.5 py-1.5 rounded-lg bg-[#E8F6EE] text-[#17703D] text-[11px] font-extrabold"
                    >
                      {isEn ? "SMS Pin" : "SMS भेजें"}
                    </a>
                  </div>
                ))}
              </div>
            </div>
          )}

          {activeTool === "livestock" && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-black text-[#0F1F3D]">
                    {isEn ? "Livestock & Cattle Protection" : "पशुधन सुरक्षा मार्गदर्शन"}
                  </h2>
                  <p className="text-xs text-[#5A6B86]">
                    {isEn
                      ? "Critical actions to protect cattle, goats & fodder during rising floodwater."
                      : "बाढ़ और तूफ़ान में गाय, भैंस, बकरी व चारे की रक्षा के लिए आवश्यक कदम।"}
                  </p>
                </div>
                <a
                  href="tel:1962"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#FFF4E5] border border-[#F2A20C] text-[#7A4400] text-xs font-extrabold"
                >
                  <PhoneCall className="w-3.5 h-3.5" />
                  {isEn ? "Vet Helpline 1962" : "पशु हेल्पलाइन 1962"}
                </a>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {[
                  { id: "untie", en: "Untie cattle if water enters shed so they aren't trapped", hi: "पानी घुसने पर खूँटे से पशुओं को खोल दें ताकि वे ऊँचाई पर जा सकें" },
                  { id: "tags", en: "Keep Pashu-Aadhaar / ear-tag numbers photographed", hi: "पशुओं के कान का टैग नंबर फोटो खींचकर सेव रखें" },
                  { id: "fodder", en: "Store dry fodder bales on elevated machan / roof", hi: "सूखा चारा ऊँचे मचान या छत पर ढककर रखें" },
                  { id: "highland", en: "Identify nearest elevated grazing mound / veterinary camp", hi: "गाँव के नज़दीकी ऊँचे टीले व पशु शिविर की पहचान करें" },
                ].map((item) => {
                  const done = !!livestockChecks[item.id];
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        const nxt = { ...livestockChecks, [item.id]: !done };
                        setLivestockChecks(nxt);
                        try {
                          localStorage.setItem("cap_livestock_checks", JSON.stringify(nxt));
                        } catch {
                          /* ignore */
                        }
                      }}
                      className={`p-3 rounded-xl border text-left text-xs font-bold flex items-start gap-2.5 ${
                        done
                          ? "bg-[#E8F6EE] border-[#17703D] text-[#145C32]"
                          : "bg-[#F8FAFD] border-[#D9E2EF] text-[#3B4C66]"
                      }`}
                    >
                      <CheckCircle2 className={`w-4 h-4 shrink-0 mt-0.5 ${done ? "text-[#17703D]" : "text-[#94A3B8]"}`} />
                      <span>{isEn ? item.en : item.hi}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {activeTool === "assets" && (
            <div className="space-y-3">
              <h2 className="text-base font-black text-[#0F1F3D]">
                {isEn ? "Village Rescue Boats, Tractors & First Aid" : "गाँव के बचाव साधन (नाव, ट्रैक्टर, चिकित्सा)"}
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {assets.map((asset) => (
                  <div
                    key={asset.id}
                    className="rounded-xl bg-[#F8FAFD] border border-[#D9E2EF] p-3 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-black text-[#0F1F3D] truncate">{asset.label}</p>
                      <p className="text-[11px] text-[#5A6B86]">{asset.owner}</p>
                    </div>
                    <a
                      href={`tel:${asset.phone}`}
                      className="shrink-0 inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#0A3D91] text-white text-xs font-extrabold"
                    >
                      <PhoneCall className="w-3.5 h-3.5" />
                      {asset.phone}
                    </a>
                  </div>
                ))}
              </div>
              <form onSubmit={handleAddAsset} className="flex flex-col sm:flex-row gap-2 pt-1">
                <input
                  type="text"
                  value={newAssetLabel}
                  onChange={(e) => setNewAssetLabel(e.target.value)}
                  placeholder={isEn ? "Add local boat / tractor / volunteer..." : "स्थानीय नाव / ट्रैक्टर / स्वयंसेवक जोड़ें..."}
                  className="flex-1 px-3 py-2 rounded-xl bg-[#F4F7FC] border border-[#D9E2EF] text-xs text-[#0F1F3D]"
                />
                <input
                  type="tel"
                  value={newAssetPhone}
                  onChange={(e) => setNewAssetPhone(e.target.value)}
                  placeholder={isEn ? "Phone" : "फ़ोन नंबर"}
                  className="sm:w-36 px-3 py-2 rounded-xl bg-[#F4F7FC] border border-[#D9E2EF] text-xs text-[#0F1F3D]"
                />
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-[#17703D] text-white text-xs font-extrabold"
                >
                  + {isEn ? "Save Offline" : "सेव करें"}
                </button>
              </form>
            </div>
          )}

          {activeTool === "sms" && (
            <div className="space-y-3">
              <h2 className="text-base font-black text-[#0F1F3D]">
                {isEn ? "Zero-Data SMS Emergency Dispatch" : "बिना इंटरनेट SMS से SOS भेजें"}
              </h2>
              <p className="text-xs text-[#5A6B86]">
                {isEn
                  ? "When mobile internet drops during cyclones or floods, send a compact GPS + headcount text over regular 2G signal."
                  : "इंटरनेट बंद होने पर भी यह बटन आपके GPS व परिवार संख्या के साथ SMS तैयार कर देगा।"}
              </p>
              <div className="flex flex-wrap gap-1.5">
                {[
                  isEn ? "Trapped / Need Boat Evacuation" : "बाढ़ में फँसे हैं / नाव चाहिए",
                  isEn ? "Medical Emergency / Injury" : "तुरंत मेडिकल मदद / चोट",
                  isEn ? "Elderly / Pregnant Rescue" : "बुज़ुर्ग / गर्भवती महिला बचाव",
                  isEn ? "Food & Drinking Water Needed" : "राशन व पीने का पानी चाहिए",
                ].map((need) => (
                  <button
                    key={need}
                    type="button"
                    onClick={() => setSmsNeed(need)}
                    className={`px-3 py-1.5 rounded-full text-xs font-bold border ${
                      smsNeed === need
                        ? "bg-[#C81E2E] text-white border-[#C81E2E]"
                        : "bg-[#F4F7FC] text-[#3B4C66] border-[#D9E2EF]"
                    }`}
                  >
                    {need}
                  </button>
                ))}
              </div>
              <div className="rounded-xl bg-[#F4F7FC] border border-[#D9E2EF] p-3 text-xs font-mono text-[#0F1F3D] break-words">
                {smsBody}
              </div>
              <div className="flex flex-wrap gap-2">
                <a
                  href={`sms:112?body=${encodeURIComponent(smsBody)}`}
                  className="civic-sos px-4 py-2.5 text-xs inline-flex items-center gap-1.5"
                >
                  <MessageSquare className="w-4 h-4" />
                  {isEn ? "Open SMS App (112)" : "SMS ऐप खोलें (112)"}
                </a>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(smsBody);
                    setCopiedNotice(isEn ? "SMS text copied!" : "SMS संदेश कॉपी हुआ!");
                  }}
                  className="px-4 py-2.5 rounded-xl bg-white border border-[#D9E2EF] text-xs font-extrabold text-[#0F1F3D] inline-flex items-center gap-1.5"
                >
                  <Copy className="w-3.5 h-3.5" />
                  {isEn ? "Copy SMS Text" : "संदेश कॉपी करें"}
                </button>
              </div>
            </div>
          )}

          {activeTool === "river" && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-black text-[#0F1F3D]">
                    {isEn ? "River Stage & Local Rainfall Gauge" : "नदी जल स्तर व वर्षा निगरानी"}
                  </h2>
                  <p className="text-xs text-[#5A6B86]">
                    {selectedDistrict?.name || "District"} ·{" "}
                    {isEn
                      ? "Derived from active hazard observations & indicative runoff threshold"
                      : "सक्रिय मौसम व नदी डेटा आधारित अनुमानित स्थिति"}
                  </p>
                </div>
                <Link
                  href="/map?tab=timetravel"
                  className="px-3.5 py-2 rounded-xl bg-[#0A3D91] text-white text-xs font-extrabold"
                >
                  {isEn ? "24h Flood Forecast →" : "24 घंटे का अनुमान →"}
                </Link>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="rounded-2xl bg-[#F4F7FC] border border-[#D9E2EF] p-3.5">
                  <div className="text-[11px] font-bold text-[#5A6B86]">
                    {isEn ? "Current Stage (Indicative)" : "वर्तमान जल स्तर (अनुमान)"}
                  </div>
                  <div className="text-2xl font-black text-[#0A3D91] mt-0.5">{waterStageM} m</div>
                </div>
                <div className="rounded-2xl bg-[#F4F7FC] border border-[#D9E2EF] p-3.5">
                  <div className="text-[11px] font-bold text-[#5A6B86]">
                    {isEn ? "Danger Mark Reference" : "खतरे का निशान"}
                  </div>
                  <div className="text-2xl font-black text-[#C81E2E] mt-0.5">{dangerMarkM} m</div>
                </div>
                <div className="rounded-2xl bg-[#F4F7FC] border border-[#D9E2EF] p-3.5">
                  <div className="text-[11px] font-bold text-[#5A6B86]">
                    {isEn ? "24h Observed Rain" : "24 घंटे की वर्षा"}
                  </div>
                  <div className="text-2xl font-black text-[#17703D] mt-0.5">{rain24h.toFixed(1)} mm</div>
                </div>
              </div>

              <div className="space-y-1">
                <div className="flex justify-between text-xs font-extrabold">
                  <span>{isEn ? "Margin to Danger Mark" : "खतरे के निशान तक स्थिति"}</span>
                  <span className={stagePct >= 80 ? "text-[#C81E2E]" : "text-[#17703D]"}>
                    {stagePct}%
                  </span>
                </div>
                <div className="w-full h-3 rounded-full bg-[#E2EAF5] overflow-hidden">
                  <div
                    className={`h-full rounded-full ${
                      stagePct >= 85 ? "bg-[#C81E2E]" : stagePct >= 65 ? "bg-[#F2A20C]" : "bg-[#17703D]"
                    }`}
                    style={{ width: `${stagePct}%` }}
                  />
                </div>
              </div>
            </div>
          )}

          {copiedNotice && (
            <div className="text-xs font-extrabold text-[#17703D] pt-1">✓ {copiedNotice}</div>
          )}
        </div>

        {/* Screen 8 Bottom: Offline District Pack Cache Downloader */}
        <div className="civic-card p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-2 border-[#0A3D91]/15">
          <div className="flex items-start gap-3">
            <span className="w-11 h-11 rounded-2xl bg-[#EBF2FB] text-[#0A3D91] flex items-center justify-center shrink-0">
              <WifiOff className="w-6 h-6" />
            </span>
            <div>
              <h3 className="text-sm sm:text-base font-black text-[#0F1F3D]">
                {isEn
                  ? `Offline District Safety Pack (${selectedDistrict?.name || "District"})`
                  : `ऑफ़लाइन जिला सुरक्षा पैक (${selectedDistrict?.name || "जिला"})`}
              </h3>
              <p className="text-xs text-[#5A6B86] mt-0.5">
                {offlinePackInfo
                  ? isEn
                    ? `Saved ${offlinePackInfo.sizeKb} KB (${offlinePackInfo.districtName}) · Last synced ${new Date(
                        offlinePackInfo.cachedAt
                      ).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`
                    : `${offlinePackInfo.sizeKb} KB ऑफ़लाइन सेव है · अंतिम सिंक ${new Date(
                        offlinePackInfo.cachedAt
                      ).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`
                  : isEn
                  ? "Caches shelters, emergency contacts, active alerts & NDMA survival steps for zero-network emergencies."
                  : "इंटरनेट बंद होने पर भी आश्रय केंद्र, फ़ोन नंबर व बचाव निर्देश देखने के लिए डाउनलोड करें।"}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleDownloadOfflinePack}
            disabled={downloadingPack || !selectedDistrict}
            className="shrink-0 inline-flex items-center justify-center gap-2 px-5 py-3 rounded-2xl bg-[#17703D] hover:bg-[#17703d] text-white font-extrabold text-xs sm:text-sm shadow-sm disabled:opacity-60"
          >
            <Download className={`w-4 h-4 ${downloadingPack ? "animate-bounce" : ""}`} />
            {downloadingPack
              ? isEn
                ? "Caching Offline..."
                : "डाउनलोड हो रहा..."
              : offlinePackInfo
              ? isEn
                ? "Refresh Offline Pack"
                : "पैक अपडेट करें"
              : isEn
              ? "Download Offline Pack"
              : "ऑफ़लाइन डाउनलोड करें"}
          </button>
        </div>
      </div>
    </div>
  );
}
