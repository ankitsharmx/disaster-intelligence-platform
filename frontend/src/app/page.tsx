"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  PhoneCall,
  Route as RouteIcon,
  Shield,
  MessageSquare,
  AlertTriangle,
  CloudRain,
  Activity,
  Building2,
  MapPin,
  Tractor,
  ArrowRight,
  Clock,
  Radio,
  AlertCircle,
  Compass,
  Navigation,
  Globe2,
  Wind,
  X,
} from "lucide-react";
import { useApp } from "@/context/AppContext";
import { api } from "@/lib/api";
import { getCitizenText, getLanguageMeta, getPageText } from "@/lib/i18n";
import { DistrictOverview, Facility } from "@/types";
import RiskGauge from "@/components/citizen/RiskGauge";
import AiMitraPanel from "@/components/citizen/AiMitraPanel";
import PwaManager from "@/components/PwaManager";

export default function HomePage() {
  const {
    states,
    selectedStateId,
    selectedDistrict,
    userLocation,
    isLiveGps,
    isLocating,
    gpsPermissionState,
    gpsPromptDismissed,
    outsidePilotRegion,
    detectLocation,
    toggleLiveGps,
    requestGpsAccess,
    dismissGpsPrompt,
    locale,
    detectedStateLanguage,
    applyStateLanguage,
    lastUpdated,
    refreshTimestamp,
    locationError,
  } = useApp();

  const t = getCitizenText(locale);
  const pt = getPageText(locale);

  const [overview, setOverview] = useState<DistrictOverview | null>(null);
  const [facilities, setFacilities] = useState<Facility[]>([]);
  const [nearbyHubs, setNearbyHubs] = useState<Array<any>>([]);
  const [hubSources, setHubSources] = useState<string[]>([]);
  const [selectedAlertForModal, setSelectedAlertForModal] = useState<any | null>(null);
  const [langBannerDismissed, setLangBannerDismissed] = useState(false);

  const selectedState = states.find((s) => s.id === selectedStateId) || null;

  useEffect(() => {
    if (!selectedDistrict) return;
    const currentDistrict = selectedDistrict;

    let isMounted = true;
    async function fetchDistrictData() {
      try {
        const [overviewData, mapData] = await Promise.all([
          api.getDistrictOverview(currentDistrict.id),
          api.getMapLayers(currentDistrict.id),
        ]);
        if (!isMounted) return;
        setOverview(overviewData);

        const facList: Facility[] = (mapData.facilities?.features || []).map((f: any) => ({
          id: f.id,
          district_id: f.properties.district_id,
          name: f.properties.name,
          category: f.properties.category,
          latitude: f.geometry.coordinates[1],
          longitude: f.geometry.coordinates[0],
          contact_number: f.properties.contact_number,
          capacity: f.properties.capacity,
          details: f.properties.details,
        }));
        setFacilities(facList);
        refreshTimestamp();
      } catch (err) {
        console.error("Failed to fetch district overview:", err);
      }
    }

    fetchDistrictData();
    const interval = setInterval(fetchDistrictData, 30000);
    return () => {
      isMounted = false;
      clearInterval(interval);
    };
  }, [selectedDistrict, refreshTimestamp]);

  // Fetch nearby live + registry emergency hubs/stations around user's real GPS (or selected district center)
  useEffect(() => {
    const refLat = userLocation?.lat ?? selectedDistrict?.center_lat;
    const refLon = userLocation?.lon ?? selectedDistrict?.center_lon;
    if (refLat == null || refLon == null) return;

    let active = true;
    api
      .getNearbyHubs(refLat, refLon, { radius_m: 10000, limit: 12, live: true })
      .then((res) => {
        if (!active) return;
        setNearbyHubs(res?.hubs || []);
        setHubSources(res?.sources_used || []);
      })
      .catch(() => {
        /* fallback gracefully to district facilities */
      });

    return () => {
      active = false;
    };
  }, [userLocation?.lat, userLocation?.lon, selectedDistrict?.center_lat, selectedDistrict?.center_lon]);

  const obs: any = overview?.observations || {};
  const weatherVals = obs.weather || obs.rainfall?.values || {};
  const rainVals = obs.rainfall?.values || obs.weather || {};
  const floodVals = obs.flood?.values || obs.weather || {};
  const eqVals = obs.earthquake?.values || obs.earthquake || {};
  const riskEst: any = overview?.risk_estimates || {};
  const structFlood = riskEst.structured_flood;

  const tempRaw = weatherVals.temperature_c ?? weatherVals.temp_c;
  const hasTemp = tempRaw !== undefined && tempRaw !== null && Number.isFinite(Number(tempRaw));
  const tempDisplay = hasTemp ? `${Math.round(Number(tempRaw))}°C` : "--";
  const rain1h = rainVals.rainfall_1h_mm ?? rainVals.rainfall_mm;
  const windKmh = weatherVals.wind_speed_kmh ?? weatherVals.wind_kph;
  const waterLvl = floodVals.water_level_meters ?? floodVals.water_level_m;
  const eqMag = eqVals.magnitude;

  const compositeLevel = String(
    riskEst.composite_risk_level || structFlood?.riskLevel || "UNKNOWN"
  ).toUpperCase();
  const hasRisk = compositeLevel !== "UNKNOWN";

  const calcScore: number | null = !hasRisk
    ? null
    : riskEst.calculated_score ??
      (compositeLevel === "CRITICAL"
        ? 88
        : compositeLevel === "HIGH"
        ? 72
        : compositeLevel === "MEDIUM" || compositeLevel === "MODERATE"
        ? 48
        : 20);

  const riskBadgeStyle =
    compositeLevel === "CRITICAL" || compositeLevel === "HIGH"
      ? "bg-[#FDECEE] text-[#C81E2E]"
      : compositeLevel === "LOW"
      ? "bg-[#E8F6EE] text-[#17703D]"
      : compositeLevel === "UNKNOWN"
      ? "bg-[#EEF1F6] text-[#3B4A63]"
      : "bg-[#FFF1D6] text-[#8A4B00]";

  const riskLabelLocalized =
    compositeLevel === "CRITICAL"
      ? pt.riskCritical
      : compositeLevel === "HIGH"
      ? pt.riskAdvisory
      : compositeLevel === "LOW"
      ? pt.riskNormal
      : compositeLevel === "UNKNOWN"
      ? "--"
      : pt.riskWatch;

  const activeAlerts = overview?.applicable_alerts || [];
  const primaryAlert = activeAlerts[0] || null;

  const showGpsPermissionCard =
    !userLocation && !gpsPromptDismissed && (gpsPermissionState === "prompt" || gpsPermissionState === "unknown");

  const showStateLanguageHint =
    !langBannerDismissed &&
    detectedStateLanguage &&
    detectedStateLanguage.defaultLocale !== locale;

  return (
    <div className="px-3 sm:px-0 py-3 sm:py-0 space-y-4">
      {/* 1. CLEAN LOCATION PERMISSION PROMPT (When GPS permission not yet granted) */}
      {showGpsPermissionCard && (
        <section
          aria-label={pt.gpsPermissionTitle}
          className="civic-card p-4 sm:p-5 border-2 border-[#0A3D91]/25 bg-gradient-to-r from-[#E6F0FF] to-white flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3"
        >
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#0A3D91] text-white flex items-center justify-center shrink-0 mt-0.5">
              <Navigation className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h1 className="text-sm sm:text-base font-bold text-[#0F1F3D]">
                {pt.gpsPermissionTitle}
              </h1>
              <p className="text-xs text-[#51607A] mt-0.5 leading-relaxed">
                {pt.gpsPermissionDesc}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0 w-full sm:w-auto">
            <button
              type="button"
              onClick={() => void requestGpsAccess()}
              disabled={isLocating}
              className="flex-1 sm:flex-initial min-h-[42px] px-4 py-2 rounded-xl bg-[#0A3D91] hover:bg-[#083075] text-white text-xs font-bold transition whitespace-nowrap"
            >
              {isLocating ? pt.detectingGps : pt.allowGpsBtn}
            </button>
            <button
              type="button"
              onClick={dismissGpsPrompt}
              className="min-h-[42px] px-3 py-2 rounded-xl bg-white border border-[#DCE4F0] text-[#51607A] hover:text-[#0F1F3D] text-xs font-semibold whitespace-nowrap"
            >
              {pt.skipGpsBtn}
            </button>
          </div>
        </section>
      )}

      {gpsPermissionState === "denied" && !gpsPromptDismissed && (
        <div className="bg-[#FFF4E5] border border-[#F2A20C] text-[#7A4400] px-4 py-3 rounded-2xl flex items-center justify-between gap-3 text-xs font-semibold">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{pt.gpsDeniedNote}</span>
          </div>
          <button
            type="button"
            onClick={dismissGpsPrompt}
            aria-label={pt.closeBtn}
            className="p-1 rounded-lg hover:bg-black/5 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {locationError && gpsPermissionState !== "denied" && (
        <div className="bg-[#FFF4E5] border border-[#F2A20C] text-[#7A4400] px-4 py-3 rounded-2xl flex items-center gap-2 text-xs font-semibold">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{locationError}</span>
        </div>
      )}

      {/* 2. COMPACT AREA, GPS COORDINATES & STATE-LANGUAGE BAR */}
      <div className="civic-card px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div
            className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
              isLiveGps ? "bg-[#E8F6EE] text-[#17703D]" : "bg-[#E6F0FF] text-[#0A3D91]"
            }`}
          >
            <MapPin className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-bold text-[#0F1F3D] truncate">
                {selectedDistrict?.name || pt.selectDistrictLabel}
                {selectedState ? `, ${selectedState.name}` : ""}
              </span>
              {userLocation && (
                <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-[#E8F6EE] text-[#17703D]">
                  {isLiveGps ? pt.liveGpsActive : pt.coordsLabel}
                  {userLocation.accuracyM ? ` · ±${userLocation.accuracyM}m` : ""}
                </span>
              )}
            </div>
            <p className="text-xs font-mono text-[#0A3D91] font-semibold mt-0.5 tabular-nums truncate">
              {userLocation
                ? `Lat ${userLocation.lat.toFixed(5)} · Lon ${userLocation.lon.toFixed(5)}`
                : `${pt.coordsLabel}: ${(selectedDistrict?.center_lat ?? 18.52).toFixed(4)}, ${(selectedDistrict?.center_lon ?? 73.86).toFixed(4)}`}
            </p>
            {outsidePilotRegion && userLocation && (
              <p className="text-[11px] text-[#51607A] mt-0.5">{pt.outsidePilotLabel}</p>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {showStateLanguageHint && (
            <div className="flex items-center gap-1.5 bg-[#E6F0FF] border border-[#0A3D91]/25 rounded-full px-3 py-1.5 text-xs font-semibold text-[#0F1F3D]">
              <Globe2 className="w-3.5 h-3.5 text-[#0A3D91] shrink-0" />
              <span className="truncate max-w-[190px]">
                {detectedStateLanguage.name} · {getLanguageMeta(detectedStateLanguage.defaultLocale).nativeName}
              </span>
              <button
                type="button"
                onClick={() => applyStateLanguage(detectedStateLanguage)}
                className="text-[#0A3D91] font-extrabold underline underline-offset-2 ml-1"
              >
                {pt.switchLanguageNow}
              </button>
              <button
                type="button"
                aria-label={pt.closeBtn}
                onClick={() => setLangBannerDismissed(true)}
                className="text-[#51607A] hover:text-[#0F1F3D] ml-0.5"
              >
                ×
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={toggleLiveGps}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold border min-h-[40px] transition ${
              isLiveGps
                ? "bg-[#17703D] text-white border-[#17703D]"
                : "bg-[#E8F6EE] text-[#17703D] border-[#BBE4CB] hover:bg-[#d7efe0]"
            }`}
          >
            <span className={`w-2 h-2 rounded-full ${isLiveGps ? "bg-white animate-pulse" : "bg-[#17703D]"}`} />
            {isLiveGps ? pt.stopLiveGps : pt.startLiveGps}
          </button>

          <button
            type="button"
            onClick={detectLocation}
            disabled={isLocating}
            aria-label={pt.allowGpsBtn}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#0A3D91] hover:bg-[#083075] text-white text-xs font-bold min-h-[40px] transition"
          >
            <Compass className={`w-4 h-4 ${isLocating ? "animate-spin" : ""}`} />
            <span className="hidden sm:inline">{isLocating ? pt.detectingGps : pt.allowGpsBtn}</span>
          </button>
        </div>
      </div>

      {/* 3. PRIMARY 2-COLUMN HERO: AREA SAFETY OVERVIEW + QUICK ACTIONS */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        {/* LEFT: Area Safety Overview */}
        <section className="lg:col-span-7 civic-card p-5 flex flex-col justify-between gap-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-bold text-[#0F1F3D]">{pt.areaOverviewTitle}</h2>
              <p className="text-xs text-[#51607A]">{t.safetyTagline}</p>
            </div>
            <div className="flex items-center gap-2">
              <span className={`rounded-full px-3 py-1 text-xs font-bold ${riskBadgeStyle}`}>
                {riskLabelLocalized}
                {calcScore != null ? ` (${calcScore}/100)` : ""}
              </span>
              {overview && (
                <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#17703D] bg-[#E8F6EE] px-2.5 py-1 rounded-full">
                  <Radio className="w-3 h-3" aria-hidden="true" />
                  LIVE
                </span>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 bg-[#F2F6FC] rounded-2xl p-4 border border-[#DCE4F0]">
            <div className="flex items-center gap-4">
              <div className="text-4xl sm:text-5xl font-bold leading-none text-[#0F1F3D] tabular-nums">
                {tempDisplay}
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-5 gap-y-1 text-xs">
                <div className="flex items-center gap-1.5 text-[#51607A]">
                  <CloudRain className="w-3.5 h-3.5 text-[#0A3D91]" />
                  <span>{pt.rainfallLabel}:</span>
                  <strong className="text-[#0F1F3D]">
                    {rain1h != null ? `${Number(rain1h).toFixed(1)} mm` : "--"}
                  </strong>
                </div>
                <div className="flex items-center gap-1.5 text-[#51607A]">
                  <Wind className="w-3.5 h-3.5 text-[#0A3D91]" />
                  <span>{pt.windLabel}:</span>
                  <strong className="text-[#0F1F3D]">
                    {windKmh != null ? `${Math.round(Number(windKmh))} km/h` : "--"}
                  </strong>
                </div>
                <div className="flex items-center gap-1.5 text-[#51607A]">
                  <Activity className="w-3.5 h-3.5 text-[#7A4B9A]" />
                  <span>{pt.seismicLabel}:</span>
                  <strong className="text-[#0F1F3D]">
                    {eqMag != null ? `${Number(eqMag).toFixed(1)} M` : pt.riskNormal}
                  </strong>
                </div>
                <div className="flex items-center gap-1.5 text-[#51607A] col-span-2 sm:col-span-3">
                  <Clock className="w-3.5 h-3.5 text-[#17703D]" />
                  <span>
                    {waterLvl != null ? `River: ${Number(waterLvl).toFixed(2)} m · ` : ""}
                    {lastUpdated ? lastUpdated.toLocaleTimeString() : "--"}
                  </span>
                </div>
              </div>
            </div>
            <RiskGauge score={calcScore} level={compositeLevel} width={126} height={74} />
          </div>

          {primaryAlert ? (
            <button
              type="button"
              onClick={() => setSelectedAlertForModal(primaryAlert)}
              className="w-full text-left bg-[#FDECEE] border border-[#C81E2E]/30 rounded-2xl px-4 py-3 flex items-center justify-between gap-3 hover:bg-[#fbdde1] transition"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <AlertTriangle className="w-5 h-5 text-[#C81E2E] shrink-0" />
                <div className="min-w-0">
                  <div className="text-sm font-bold text-[#C81E2E] truncate">{primaryAlert.title}</div>
                  <div className="text-xs text-[#7A2029] truncate">{primaryAlert.description}</div>
                </div>
              </div>
              <span className="text-xs font-bold text-[#C81E2E] shrink-0 underline">
                {pt.viewAlertsBtn}
              </span>
            </button>
          ) : (
            <div className="bg-[#E8F6EE]/70 border border-[#BBE4CB] rounded-2xl px-4 py-2.5 flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#17703D]">{pt.noActiveAlerts}</span>
              <Link href="/alerts" className="text-xs font-bold text-[#0A3D91] hover:underline shrink-0">
                {pt.viewAlertsBtn} →
              </Link>
            </div>
          )}
        </section>

        {/* RIGHT: Immediate Emergency & Quick Actions */}
        <section className="lg:col-span-5 civic-card p-5 flex flex-col justify-between gap-3.5">
          <div>
            <h2 className="text-base font-bold text-[#0F1F3D] mb-2.5">{pt.quickActionsTitle}</h2>
            <div className="grid grid-cols-2 gap-2.5">
              <Link
                href="/report"
                className="min-h-[48px] rounded-xl bg-[#C81E2E] hover:bg-[#A61724] text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-2 px-3 py-2.5 shadow-sm transition"
              >
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span className="truncate">{t.sosCta}</span>
              </Link>
              <a
                href="tel:112"
                className="min-h-[48px] rounded-xl bg-[#0F1F3D] hover:bg-[#1a335f] text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-2 px-3 py-2.5 shadow-sm transition"
              >
                <PhoneCall className="w-4 h-4 shrink-0" />
                <span className="truncate">{t.call112}</span>
              </a>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <Link
              href="/map?tab=hubs"
              className="rounded-2xl bg-[#F2F6FC] hover:bg-[#E6F0FF] border border-[#DCE4F0] p-3.5 transition flex flex-col gap-1.5"
            >
              <Building2 className="w-5 h-5 text-[#17703D]" />
              <div className="font-bold text-sm text-[#0F1F3D] leading-tight">
                {pt.emergencyStationsTitle}
              </div>
              <div className="text-[11px] text-[#51607A] line-clamp-2">{pt.emergencyStationsSub}</div>
            </Link>

            <Link
              href="/map"
              className="rounded-2xl bg-[#F2F6FC] hover:bg-[#E6F0FF] border border-[#DCE4F0] p-3.5 transition flex flex-col gap-1.5"
            >
              <RouteIcon className="w-5 h-5 text-[#0A3D91]" />
              <div className="font-bold text-sm text-[#0F1F3D] leading-tight">{t.navMap}</div>
              <div className="text-[11px] text-[#51607A] line-clamp-2">{pt.safeMapSub}</div>
            </Link>

            <Link
              href="/awareness"
              className="rounded-2xl bg-[#F2F6FC] hover:bg-[#E6F0FF] border border-[#DCE4F0] p-3.5 transition flex flex-col gap-1.5"
            >
              <Shield className="w-5 h-5 text-[#E07B00]" />
              <div className="font-bold text-sm text-[#0F1F3D] leading-tight">{t.navGuides}</div>
              <div className="text-[11px] text-[#51607A] line-clamp-2">{pt.guidesSub}</div>
            </Link>

            <Link
              href="/mitra"
              className="rounded-2xl bg-[#F2F6FC] hover:bg-[#E6F0FF] border border-[#DCE4F0] p-3.5 transition flex flex-col gap-1.5"
            >
              <MessageSquare className="w-5 h-5 text-[#0A3D91]" />
              <div className="font-bold text-sm text-[#0F1F3D] leading-tight">{t.navMitra}</div>
              <div className="text-[11px] text-[#51607A] line-clamp-2">{pt.mitraSub}</div>
            </Link>
          </div>
        </section>
      </div>

      {/* 4. NEARBY STATIONS + AI MITRA / RURAL KIT */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        <section className="lg:col-span-7 civic-card p-5 space-y-3">
          <div className="flex items-center justify-between gap-2 border-b border-[#DCE4F0] pb-2.5">
            <div>
              <h2 className="text-base font-bold text-[#0F1F3D] flex items-center gap-2">
                <Building2 className="w-4 h-4 text-[#17703D]" />
                <span>{pt.emergencyStationsTitle}</span>
              </h2>
              <p className="text-xs text-[#51607A] mt-0.5">
                {hubSources.includes("openstreetmap_overpass")
                  ? `OpenStreetMap Live · ${pt.emergencyStationsSub}`
                  : pt.emergencyStationsSub}
              </p>
            </div>
            <Link
              href="/map?tab=hubs"
              className="text-xs font-bold text-[#0A3D91] hover:underline shrink-0"
            >
              {pt.viewAllStationsBtn} →
            </Link>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {(nearbyHubs.length > 0 ? nearbyHubs : facilities).slice(0, 4).map((fac: any) => (
              <div
                key={fac.id}
                className="bg-[#F2F6FC] border border-[#DCE4F0] rounded-xl p-3 flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="font-bold text-xs sm:text-sm text-[#0F1F3D] truncate">{fac.name}</div>
                  <div className="text-[11px] text-[#51607A] mt-0.5">
                    {(fac.category || "").replace("_", " ").toUpperCase()}
                    {fac.distance_km != null ? ` · ${fac.distance_km} km` : ""}
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {fac.contact_number && (
                    <a
                      href={`tel:${fac.contact_number}`}
                      className="bg-white border border-[#DCE4F0] text-[#0A3D91] text-xs font-bold px-2.5 py-1.5 rounded-lg"
                    >
                      {fac.contact_number}
                    </a>
                  )}
                  <Link
                    href={`/map?tab=route&lat=${fac.latitude}&lon=${fac.longitude}&tname=${encodeURIComponent(fac.name || "")}&tcat=${encodeURIComponent(fac.category || "shelter")}`}
                    className="bg-[#17703D] text-white text-xs font-bold px-2.5 py-1.5 rounded-lg flex items-center gap-1"
                  >
                    <MapPin className="w-3 h-3" />
                    <span>{pt.routeToHubBtn}</span>
                  </Link>
                </div>
              </div>
            ))}
          </div>

          {nearbyHubs.length === 0 && facilities.length === 0 && (
            <p className="text-xs text-[#51607A] py-2">{pt.noHubsFoundText}</p>
          )}

          {/* Clean Rural Kit Banner nested cleanly underneath */}
          <Link
            href="/gaon-suvidha"
            className="civic-card bg-[#FFFDF8] border-[#F2A20C]/40 p-3.5 flex items-center justify-between gap-3 hover:border-[#0A3D91]/40 transition"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-[#FFF1D6] text-[#B45309] flex items-center justify-center shrink-0">
                <Tractor className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="font-bold text-sm text-[#0F1F3D] truncate">{pt.gaonTitle}</div>
                <div className="text-xs text-[#51607A] truncate">{pt.gaonDesc}</div>
              </div>
            </div>
            <ArrowRight className="w-4 h-4 text-[#0A3D91] shrink-0" />
          </Link>
        </section>

        <div className="lg:col-span-5">
          <AiMitraPanel
            locale={locale}
            district={selectedDistrict}
            overview={overview}
            facilities={facilities}
            compact
          />
        </div>
      </div>

      <PwaManager />

      {/* Alert Details Modal */}
      {selectedAlertForModal && (
        <div className="fixed inset-0 z-[100] bg-[#0F1F3D]/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white border border-[#DCE4F0] rounded-[22px] max-w-lg w-full p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#DCE4F0] pb-3">
              <span className="px-3 py-1 rounded-full text-xs font-bold uppercase bg-[#C81E2E] text-white">
                {selectedAlertForModal.severity}
              </span>
              <button
                type="button"
                aria-label={pt.closeBtn}
                onClick={() => setSelectedAlertForModal(null)}
                className="min-w-[36px] min-h-[36px] rounded-full hover:bg-[#F2F6FC] text-[#51607A] font-bold"
              >
                ✕
              </button>
            </div>
            <h3 className="text-xl font-bold text-[#0F1F3D]">{selectedAlertForModal.title}</h3>
            <p className="text-sm text-[#0F1F3D] leading-relaxed">{selectedAlertForModal.description}</p>
            <div className="flex gap-2.5 pt-1">
              <Link
                href="/map"
                onClick={() => setSelectedAlertForModal(null)}
                className="flex-1 bg-[#17703D] hover:bg-[#146134] text-white font-bold py-3 rounded-xl text-sm text-center"
              >
                {pt.goToSafeShelters}
              </Link>
              <button
                type="button"
                onClick={() => setSelectedAlertForModal(null)}
                className="bg-[#E6F0FF] text-[#0A3D91] font-bold px-5 py-3 rounded-xl text-sm"
              >
                {pt.closeBtn}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
