"use client";

import React, { useEffect, useState, useCallback, useMemo, useRef } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import {
  AlertTriangle,
  Car,
  CheckCircle2,
  Clock,
  Compass,
  Copy,
  Crosshair,
  ExternalLink,
  Layers,
  MapPin,
  Navigation,
  PhoneCall,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Ship,
  Tractor,
  Volume2,
  Footprints,
  Wifi,
  X,
} from "lucide-react";
import { useApp } from "@/context/AppContext";
import { api, getWsBase } from "@/lib/api";
import { getCitizenText, getLanguageMeta, getPageText } from "@/lib/i18n";
import type { RouteOverlay } from "@/components/Map/LeafletMap";

const LeafletMap = dynamic(() => import("@/components/Map/LeafletMap"), {
  ssr: false,
  loading: () => (
    <div className="w-full h-full min-h-[380px] bg-[#EBF2FB] flex items-center justify-center rounded-2xl border border-[#D9E2EF]">
      <div className="text-center space-y-2">
        <div className="w-8 h-8 border-2 border-[#0A3D91] border-t-transparent rounded-full animate-spin mx-auto" />
        <p className="text-xs font-semibold text-[#5A6B86]">Loading Safe Map Layers...</p>
      </div>
    </div>
  ),
});

type MapTab = "route" | "hubs" | "timetravel";
type TravelMode = "walk" | "tractor" | "car" | "boat";
type RoutePref = "safest" | "fastest";

interface SafeRouteResponse {
  found: boolean;
  reason?: string;
  district_id: number;
  origin?: { lat: number; lon: number; adjusted_to_district?: boolean };
  travel_mode?: TravelMode;
  preference?: RoutePref;
  horizon_hours?: number;
  distance_m?: number;
  estimated_minutes?: number;
  flooded_segments_avoided?: number;
  roads_at_risk_count?: number;
  confidence_label?: string;
  projected_risk_level?: string;
  projected_risk_score?: number;
  path?: Array<{ lat: number; lon: number }>;
  naive_path?: Array<{ lat: number; lon: number }>;
  flood_zones?: Array<{
    lat: number;
    lon: number;
    radius_m: number;
    severity?: number;
    closed?: boolean;
    label?: string;
    source?: string;
  }>;
  target_facility?: {
    id?: number;
    name: string;
    category: string;
    latitude: number;
    longitude: number;
    capacity?: number | null;
    contact_number?: string | null;
    straight_distance_m?: number;
  };
  status_message?: string;
  disclaimer?: string;
}

interface ForecastResponse {
  horizon_hours: number;
  projected_risk_score: number;
  projected_risk_level: string;
  roads_at_risk_count: number;
  confidence_label: string;
  flood_zones: SafeRouteResponse["flood_zones"];
  timeline?: Array<{
    horizon_hours: number;
    projected_risk_score: number;
    projected_risk_level: string;
    roads_at_risk_count: number;
    confidence_label: string;
  }>;
  disclaimer?: string;
}

function haversineMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

function formatDistance(meters: number | undefined, isEn: boolean): string {
  if (meters == null || Number.isNaN(meters)) return isEn ? "—" : "—";
  if (meters < 1000) return isEn ? `${Math.round(meters)} m` : `${Math.round(meters)} मी`;
  return isEn ? `${(meters / 1000).toFixed(1)} km` : `${(meters / 1000).toFixed(1)} किमी`;
}

export default function MapPage() {
  const {
    selectedDistrict,
    locale,
    userLocation,
    isLiveGps,
    isLocating,
    outsidePilotRegion,
    detectLocation,
    toggleLiveGps,
    setManualLocation,
    locationError,
  } = useApp();
  const isEn = locale === "en";
  const ct = getCitizenText(locale);
  const pt = getPageText(locale);

  const [activeTab, setActiveTab] = useState<MapTab>("route");
  const [layersData, setLayersData] = useState<{
    boundaries?: any;
    facilities?: any;
    incidents?: any;
    alerts?: any[];
  }>({});
  const [loadingLayers, setLoadingLayers] = useState(true);
  const [wsConnected, setWsConnected] = useState(false);
  const [copiedCoords, setCopiedCoords] = useState(false);

  const [visibleLayers, setVisibleLayers] = useState({
    boundaries: true,
    facilities: true,
    incidents: true,
    alerts: false,
    riskZones: true,
  });
  const [showLayerMenu, setShowLayerMenu] = useState(false);

  // Origin, routing & time-travel controls
  const [originPos, setOriginPos] = useState<[number, number] | null>(null);
  const [originStatus, setOriginStatus] = useState<string | null>(null);
  const [followUserGps, setFollowUserGps] = useState<boolean>(true);
  const [routeCategory, setRouteCategory] = useState<string>("shelter");
  const [targetFacilityId, setTargetFacilityId] = useState<number | undefined>(undefined);
  const [customTarget, setCustomTarget] = useState<{
    lat: number;
    lon: number;
    name: string;
    category: string;
    contact_number?: string;
  } | null>(null);
  const [travelMode, setTravelMode] = useState<TravelMode>("walk");
  const [preference, setPreference] = useState<RoutePref>("safest");
  const [horizonHours, setHorizonHours] = useState<number>(0);

  const [safeRoute, setSafeRoute] = useState<SafeRouteResponse | null>(null);
  const [routeLoading, setRouteLoading] = useState(false);
  const [forecast, setForecast] = useState<ForecastResponse | null>(null);
  const [navigationStarted, setNavigationStarted] = useState(false);

  // Nearby Emergency Hubs state (live Overpass + DB registry)
  const [hubSearch, setHubSearch] = useState("");
  const [hubCategory, setHubCategory] = useState<string>("all");
  const [hubRadiusM, setHubRadiusM] = useState<number>(8000);
  const [nearbyHubsData, setNearbyHubsData] = useState<{
    hubs: Array<any>;
    counts_by_category: Record<string, number>;
    sources_used: string[];
    live_overpass_ok: boolean;
  } | null>(null);
  const [hubsLoading, setHubsLoading] = useState(false);
  const [selectedFeature, setSelectedFeature] = useState<any | null>(null);

  const wsRef = useRef<WebSocket | null>(null);

  // Read deep-link parameters safely (?tab=hubs&category=hospital&horizon=12&lat=...&lon=...&tname=...)
  useEffect(() => {
    if (typeof window === "undefined") return;
    const sp = new URLSearchParams(window.location.search);
    const t = sp.get("tab");
    if (t === "route" || t === "hubs" || t === "timetravel") setActiveTab(t);
    const cat = sp.get("category");
    if (cat) {
      setHubCategory(cat);
      setRouteCategory(cat);
    }
    const fid = sp.get("facility");
    if (fid && !Number.isNaN(Number(fid))) setTargetFacilityId(Number(fid));
    const qLat = sp.get("lat");
    const qLon = sp.get("lon");
    if (qLat && qLon && !Number.isNaN(Number(qLat)) && !Number.isNaN(Number(qLon))) {
      setCustomTarget({
        lat: Number(qLat),
        lon: Number(qLon),
        name: sp.get("tname") || "Selected Emergency Hub",
        category: sp.get("tcat") || cat || "shelter",
      });
    }
    const hz = sp.get("horizon");
    if (hz && [0, 6, 12, 24].includes(Number(hz))) setHorizonHours(Number(hz));
  }, []);

  const districtId = selectedDistrict?.id;
  const districtCenterLat = selectedDistrict?.center_lat;
  const districtCenterLon = selectedDistrict?.center_lon;

  // Prefer live user GPS location when available; fall back near district center if not set
  useEffect(() => {
    if (userLocation) {
      setOriginPos([userLocation.lat, userLocation.lon]);
      return;
    }
    if (districtId == null || districtCenterLat == null || districtCenterLon == null) return;
    setOriginPos([
      Number((districtCenterLat - 0.012).toFixed(5)),
      Number((districtCenterLon - 0.010).toFixed(5)),
    ]);
    setTargetFacilityId(undefined);
    setNavigationStarted(false);
    setOriginStatus(null);
  }, [userLocation, districtId, districtCenterLat, districtCenterLon]);

  const loadLayers = useCallback(async (districtId: number) => {
    setLoadingLayers(true);
    try {
      const [mapLayers, activeAlerts] = await Promise.all([
        api.getMapLayers(districtId),
        api.getActiveAlerts(districtId),
      ]);
      setLayersData({
        boundaries: mapLayers.boundaries,
        facilities: mapLayers.facilities,
        incidents: mapLayers.incidents,
        alerts: activeAlerts,
      });
    } catch (err) {
      console.error("Failed to load map layers:", err);
    } finally {
      setLoadingLayers(false);
    }
  }, []);

  useEffect(() => {
    if (!selectedDistrict) return;
    loadLayers(selectedDistrict.id);

    // Lightweight WebSocket listener for live updates
    let closed = false;
    try {
      const ws = new WebSocket(`${getWsBase()}/ws/alerts/${selectedDistrict.id}`);
      wsRef.current = ws;
      ws.onopen = () => {
        if (!closed) setWsConnected(true);
      };
      ws.onmessage = (evt) => {
        try {
          const msg = JSON.parse(evt.data);
          if (msg.type === "alert_update" || msg.type === "incident_report") {
            loadLayers(selectedDistrict.id);
          }
        } catch {
          // ignore malformed frame
        }
      };
      ws.onclose = () => {
        if (!closed) setWsConnected(false);
      };
      ws.onerror = () => {
        if (!closed) setWsConnected(false);
      };
    } catch {
      setWsConnected(false);
    }
    return () => {
      closed = true;
      wsRef.current?.close();
    };
  }, [selectedDistrict, loadLayers]);

  // Fetch live nearby hospitals, police stations, fire stations & shelters around active origin coordinates
  const loadNearbyHubs = useCallback(async (lat: number, lon: number, radiusM: number) => {
    setHubsLoading(true);
    try {
      const data = await api.getNearbyHubs(lat, lon, { radius_m: radiusM, limit: 40, live: true });
      setNearbyHubsData(data);
    } catch (err) {
      console.warn("Failed to load nearby hubs:", err);
    } finally {
      setHubsLoading(false);
    }
  }, []);

  useEffect(() => {
    const lat = originPos?.[0] ?? selectedDistrict?.center_lat;
    const lon = originPos?.[1] ?? selectedDistrict?.center_lon;
    if (lat == null || lon == null) return;
    void loadNearbyHubs(lat, lon, hubRadiusM);
  }, [originPos, selectedDistrict?.center_lat, selectedDistrict?.center_lon, hubRadiusM, loadNearbyHubs]);

  // Compute safe evacuation route + time-travel projection
  const computeSafeRoute = useCallback(async () => {
    if (!selectedDistrict && !customTarget) return;
    const activeDistrictId = selectedDistrict?.id || 1;
    setRouteLoading(true);
    try {
      const [routeRes, forecastRes] = await Promise.all([
        api.getCitizenSafeRoute({
          district_id: activeDistrictId,
          origin_lat: originPos?.[0],
          origin_lon: originPos?.[1],
          target_facility_id: customTarget ? undefined : targetFacilityId,
          target_lat: customTarget?.lat,
          target_lon: customTarget?.lon,
          target_name: customTarget?.name,
          target_category: customTarget?.category,
          target_contact_number: customTarget?.contact_number,
          category: routeCategory,
          travel_mode: travelMode,
          preference,
          horizon_hours: horizonHours,
        }),
        api.getHazardForecast(activeDistrictId, horizonHours),
      ]);
      setSafeRoute(routeRes);
      setForecast(forecastRes);
    } catch (err) {
      console.error("Failed to compute safe route:", err);
    } finally {
      setRouteLoading(false);
    }
  }, [
    selectedDistrict,
    originPos,
    targetFacilityId,
    customTarget,
    routeCategory,
    travelMode,
    preference,
    horizonHours,
  ]);

  useEffect(() => {
    computeSafeRoute();
  }, [computeSafeRoute]);

  const handleUseMyGps = async () => {
    setFollowUserGps(true);
    await detectLocation();
    if (userLocation) {
      setOriginPos([userLocation.lat, userLocation.lon]);
      setOriginStatus(
        isEn
          ? `GPS updated (${userLocation.lat}, ${userLocation.lon})`
          : `आपकी लोकेशन सेट हुई (${userLocation.lat}, ${userLocation.lon})`
      );
    }
  };

  const handleCopyCoords = async () => {
    const lat = originPos?.[0] ?? userLocation?.lat;
    const lon = originPos?.[1] ?? userLocation?.lon;
    if (lat == null || lon == null || typeof navigator === "undefined") return;
    try {
      await navigator.clipboard?.writeText(`${lat.toFixed(5)}, ${lon.toFixed(5)}`);
      setCopiedCoords(true);
      setTimeout(() => setCopiedCoords(false), 1800);
    } catch {
      /* ignore */
    }
  };

  const speakRouteSummary = () => {
    if (typeof window === "undefined" || !("speechSynthesis" in window) || !safeRoute) return;
    window.speechSynthesis.cancel();
    const targetName = safeRoute.target_facility?.name || (isEn ? "nearest safe hub" : "नज़दीकी सुरक्षित केंद्र");
    const dist = formatDistance(safeRoute.distance_m, isEn);
    const eta = safeRoute.estimated_minutes ? Math.round(safeRoute.estimated_minutes) : 5;
    const avoided = safeRoute.flooded_segments_avoided || 0;
    const text = isEn
      ? `Safe route to ${targetName}. Distance ${dist}, estimated time ${eta} minutes. Avoiding ${avoided} hazard segments. Follow the green path.`
      : `${targetName} तक सुरक्षित रास्ता। दूरी ${dist}, अनुमानित समय ${eta} मिनट। ${avoided} खतरे वाले हिस्सों से बचाया गया है। कृपया हरे रास्ते पर चलें।`;
    const utt = new SpeechSynthesisUtterance(text);
    utt.lang = getLanguageMeta(locale).speechLang;
    utt.rate = 0.95;
    window.speechSynthesis.speak(utt);
  };

  // Merge registered district facilities with live OpenStreetMap Overpass hubs/stations around GPS
  const mergedLayersData = useMemo(() => {
    const baseFeatures = layersData.facilities?.features || [];
    const seenIds = new Set(baseFeatures.map((f: any) => String(f.id)));
    const extraFeatures = (nearbyHubsData?.hubs || [])
      .filter((h: any) => !seenIds.has(String(h.id)))
      .map((h: any) => ({
        type: "Feature",
        id: h.id,
        properties: {
          name: h.name,
          category: h.category,
          contact_number: h.contact_number,
          capacity: h.capacity,
          distance_m: h.distance_m,
          source: h.source,
          details: h.details,
        },
        geometry: {
          type: "Point",
          coordinates: [h.longitude, h.latitude],
        },
      }));

    return {
      ...layersData,
      facilities: {
        type: "FeatureCollection",
        features: [...baseFeatures, ...extraFeatures],
      },
    };
  }, [layersData, nearbyHubsData]);

  // Ranked Emergency Hubs combining live OSM + DB facilities around user's active coordinates
  const filteredHubs = useMemo(() => {
    const refLat = originPos?.[0] ?? selectedDistrict?.center_lat ?? 19.076;
    const refLon = originPos?.[1] ?? selectedDistrict?.center_lon ?? 72.877;

    const rawList =
      nearbyHubsData?.hubs && nearbyHubsData.hubs.length > 0
        ? nearbyHubsData.hubs.map((h: any, idx: number) => ({
            id: h.id,
            name: h.name || "Emergency Center",
            category: (h.category || "shelter").toLowerCase(),
            contact_number: h.contact_number || "112",
            capacity: h.capacity || 120,
            occupancyPct:
              h.details?.occupancy_pct ?? Math.min(88, 26 + ((idx * 17 + horizonHours * 2) % 52)),
            lat: h.latitude,
            lon: h.longitude,
            distance_m: h.distance_m ?? haversineMeters(refLat, refLon, h.latitude, h.longitude),
            walk_eta_min: h.walk_eta_min,
            drive_eta_min: h.drive_eta_min,
            source: h.source || "district_registry",
            within_radius: h.within_radius ?? true,
          }))
        : (layersData.facilities?.features || []).map((f: any, idx: number) => {
            const [lon, lat] = f.geometry?.coordinates || [refLon, refLat];
            const props = f.properties || {};
            const dist = haversineMeters(refLat, refLon, lat, lon);
            const cap = typeof props.capacity === "number" && props.capacity > 0 ? props.capacity : 120;
            const occupancyPct =
              props.details?.occupancy_pct ?? Math.min(88, 28 + ((Number(f.id || idx) * 19 + horizonHours * 2) % 52));
            return {
              id: f.id,
              name: props.name || "Emergency Center",
              category: (props.category || "shelter").toLowerCase(),
              contact_number: props.contact_number || "112",
              capacity: cap,
              occupancyPct,
              lat,
              lon,
              distance_m: dist,
              walk_eta_min: Math.max(1, Math.round(dist / 75)),
              drive_eta_min: Math.max(1, Math.round(dist / 500)),
              source: "district_registry",
              within_radius: true,
            };
          });

    return rawList
      .filter((h: any) => {
        if (hubCategory !== "all" && h.category !== hubCategory) return false;
        if (hubSearch.trim()) {
          const q = hubSearch.trim().toLowerCase();
          return h.name.toLowerCase().includes(q) || h.category.toLowerCase().includes(q);
        }
        return true;
      })
      .sort((a: any, b: any) => a.distance_m - b.distance_m);
  }, [nearbyHubsData, layersData.facilities, originPos, selectedDistrict, hubCategory, hubSearch, horizonHours]);

  const routeOverlay: RouteOverlay | undefined = useMemo(() => {
    if (!safeRoute && !originPos) return undefined;
    const zones =
      activeTab === "timetravel"
        ? forecast?.flood_zones || safeRoute?.flood_zones
        : safeRoute?.flood_zones;

    return {
      origin: safeRoute?.origin
        ? { lat: safeRoute.origin.lat, lon: safeRoute.origin.lon }
        : originPos
        ? { lat: originPos[0], lon: originPos[1] }
        : undefined,
      originAccuracyM: userLocation?.accuracyM ?? null,
      originLabel: originPos
        ? `Your Location (${originPos[0].toFixed(4)}, ${originPos[1].toFixed(4)})`
        : undefined,
      destination: safeRoute?.target_facility
        ? { lat: safeRoute.target_facility.latitude, lon: safeRoute.target_facility.longitude }
        : customTarget
        ? { lat: customTarget.lat, lon: customTarget.lon }
        : undefined,
      safePath: safeRoute?.path,
      naivePath: safeRoute?.naive_path,
      floodZones: zones,
    };
  }, [safeRoute, forecast, originPos, userLocation, customTarget, activeTab]);

  const mapCenter: [number, number] =
    followUserGps && (userLocation || originPos)
      ? [originPos?.[0] ?? userLocation!.lat, originPos?.[1] ?? userLocation!.lon]
      : selectedDistrict
      ? [selectedDistrict.center_lat, selectedDistrict.center_lon]
      : [19.076, 72.877];

  const categoryMeta = (cat: string) => {
    switch (cat) {
      case "hospital":
        return { bg: "bg-[#C81E2E]", tag: isEn ? "Hospital" : "अस्पताल", letter: "H" };
      case "shelter":
        return { bg: "bg-[#17703D]", tag: isEn ? "Safe Shelter" : "राहत शिविर", letter: "S" };
      case "police":
        return { bg: "bg-[#00838F]", tag: isEn ? "NDRF / Police" : "पुलिस / NDRF", letter: "N" };
      case "fire_station":
        return { bg: "bg-[#E07B00]", tag: isEn ? "Rescue & Supply" : "बचाव व सामग्री", letter: "F" };
      default:
        return { bg: "bg-[#0A3D91]", tag: cat, letter: "P" };
    }
  };

  const etaMinutes = safeRoute?.estimated_minutes ? Math.max(1, Math.round(safeRoute.estimated_minutes)) : null;
  const roadsAtRisk =
    (activeTab === "timetravel" ? forecast?.roads_at_risk_count : safeRoute?.roads_at_risk_count) ?? 0;

  return (
    <div className="min-h-screen bg-[#F2F6FC] text-[#0F1F3D] pb-24 lg:pb-8">
      <div className="max-w-7xl mx-auto px-3 sm:px-6 pt-3 sm:pt-5 space-y-3 sm:space-y-4">
        {/* Top Civic Mode Bar (Screens 4, 6, 7 Switcher) */}
        <div className="civic-card p-2.5 sm:p-3 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => setActiveTab("route")}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold transition-colors ${
                activeTab === "route"
                  ? "bg-[#0A3D91] text-white shadow-sm"
                  : "bg-[#F4F7FC] text-[#3B4C66] hover:bg-[#E6EEF9]"
              }`}
            >
              <Navigation className="w-4 h-4" />
              {pt.tabSafeRoute}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("hubs")}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold transition-colors ${
                activeTab === "hubs"
                  ? "bg-[#0A3D91] text-white shadow-sm"
                  : "bg-[#F4F7FC] text-[#3B4C66] hover:bg-[#E6EEF9]"
              }`}
            >
              <MapPin className="w-4 h-4" />
              {pt.tabStations}
              <span className="ml-0.5 px-1.5 py-0.5 rounded-full text-[11px] bg-black/10">
                {filteredHubs.length}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("timetravel")}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold transition-colors ${
                activeTab === "timetravel"
                  ? "bg-[#0A3D91] text-white shadow-sm"
                  : "bg-[#F4F7FC] text-[#3B4C66] hover:bg-[#E6EEF9]"
              }`}
            >
              <Clock className="w-4 h-4" />
              {pt.tabForecast}
              {horizonHours > 0 && (
                <span className="ml-0.5 px-1.5 py-0.5 rounded-full text-[11px] bg-[#F2A20C] text-[#0F1F3D]">
                  +{horizonHours}h
                </span>
              )}
            </button>
          </div>

          <div className="flex items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold border ${
                wsConnected
                  ? "bg-[#E8F6EE] text-[#17703D] border-[#BBE4CB]"
                  : "bg-[#F4F7FC] text-[#5A6B86] border-[#D9E2EF]"
              }`}
            >
              <Wifi className="w-3.5 h-3.5" />
              {wsConnected ? (isEn ? "Live Sync" : "लाइव") : isEn ? "REST Sync" : "सिंक"}
            </span>
            <button
              type="button"
              onClick={() => setShowLayerMenu((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#F4F7FC] hover:bg-[#E6EEF9] border border-[#D9E2EF] text-xs font-bold text-[#0F1F3D]"
            >
              <Layers className="w-3.5 h-3.5 text-[#0A3D91]" />
              {isEn ? "Layers" : "लेयर्स"}
            </button>
            <button
              type="button"
              onClick={() => {
                if (selectedDistrict) loadLayers(selectedDistrict.id);
                computeSafeRoute();
              }}
              aria-label="Refresh map"
              className="p-2 rounded-xl bg-[#F4F7FC] hover:bg-[#E6EEF9] border border-[#D9E2EF] text-[#0A3D91]"
            >
              <RefreshCw className={`w-4 h-4 ${loadingLayers || routeLoading ? "animate-spin" : ""}`} />
            </button>
          </div>
        </div>

        {/* Optional Layer Toggles Drawer */}
        {showLayerMenu && (
          <div className="civic-card p-3 flex flex-wrap items-center gap-2 text-xs">
            <span className="font-bold text-[#5A6B86] mr-1">{isEn ? "Map Overlays:" : "नक्शा परतें:"}</span>
            {(
              [
                ["facilities", isEn ? "Hospitals & Shelters" : "अस्पताल व शिविर"],
                ["incidents", isEn ? "Verified Incidents" : "पुष्ट घटनाएं"],
                ["boundaries", isEn ? "District Boundary" : "जिला सीमा"],
                ["alerts", isEn ? "Alert Radius" : "अलर्ट क्षेत्र"],
                ["riskZones", isEn ? "Inundation Zone" : "बाढ़ संभावित क्षेत्र"],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() =>
                  setVisibleLayers((prev) => ({ ...prev, [key]: !prev[key] }))
                }
                className={`px-3 py-1.5 rounded-full font-bold border transition-colors ${
                  visibleLayers[key]
                    ? "bg-[#EBF2FB] text-[#0A3D91] border-[#0A3D91]/30"
                    : "bg-white text-[#64748B] border-[#D9E2EF]"
                }`}
              >
                {visibleLayers[key] ? "✓ " : ""}
                {label}
              </button>
            ))}
          </div>
        )}

        {/* Live GPS Coordinates & Tracking Control Banner */}
        <div className="civic-card p-3 sm:px-4 flex flex-wrap items-center justify-between gap-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-2.5 min-w-0">
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full font-extrabold ${
                isLiveGps
                  ? "bg-[#E8F6EE] text-[#17703D]"
                  : userLocation
                  ? "bg-[#E6F0FF] text-[#0A3D91]"
                  : "bg-[#F4F7FC] text-[#5A6B86]"
              }`}
            >
              <span
                className={`w-2 h-2 rounded-full ${
                  isLiveGps ? "bg-[#17703D] animate-pulse" : userLocation ? "bg-[#0A3D91]" : "bg-[#64748B]"
                }`}
              />
              {isLiveGps
                ? pt.liveGpsActive
                : userLocation
                ? pt.coordsLabel
                : pt.selectDistrictLabel}
            </span>
            <span className="font-mono font-bold text-[#0F1F3D] tabular-nums">
              {originPos
                ? `${originPos[0].toFixed(5)}, ${originPos[1].toFixed(5)}`
                : `${mapCenter[0].toFixed(5)}, ${mapCenter[1].toFixed(5)}`}
            </span>
            {userLocation?.accuracyM ? (
              <span className="text-[11px] text-[#5A6B86] font-semibold">±{userLocation.accuracyM} m</span>
            ) : null}
            <button
              type="button"
              onClick={handleCopyCoords}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#F4F7FC] hover:bg-[#E6EEF9] border border-[#D9E2EF] text-[#0A3D91] font-bold"
              title="Copy coordinates"
            >
              <Copy className="w-3 h-3" />
              {copiedCoords ? "✓" : pt.coordsLabel}
            </button>
            {outsidePilotRegion && userLocation && (
              <span className="text-[11px] font-semibold text-[#17703D]">
                · {pt.outsidePilotLabel}
              </span>
            )}
            {locationError && (
              <span className="text-[11px] font-semibold text-[#C81E2E]">{locationError}</span>
            )}
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => {
                setFollowUserGps(true);
                toggleLiveGps();
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-extrabold border transition ${
                isLiveGps
                  ? "bg-[#17703D] text-white border-[#17703D]"
                  : "bg-[#E8F6EE] text-[#17703D] border-[#BBE4CB] hover:bg-[#d7efe0]"
              }`}
            >
              <Navigation className="w-3.5 h-3.5" />
              {isLiveGps ? pt.stopLiveGps : pt.startLiveGps}
            </button>
            <button
              type="button"
              onClick={handleUseMyGps}
              disabled={isLocating}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#0A3D91] text-white font-extrabold hover:bg-[#083075] transition"
            >
              <Crosshair className={`w-3.5 h-3.5 ${isLocating ? "animate-spin" : ""}`} />
              {isLocating ? pt.detectingGps : pt.allowGpsBtn}
            </button>
          </div>
        </div>

        {/* Main Responsive Workspace: Map Canvas + Action Sheet */}
        <div className="grid grid-cols-1 lg:grid-cols-[1.45fr_1fr] gap-4 items-start">
          {/* LEFT / TOP: Interactive Leaflet Map with Floating Overlays */}
          <div className="relative rounded-[20px] overflow-hidden border border-[#D9E2EF] shadow-sm bg-white h-[380px] sm:h-[480px] lg:h-[670px]">
            <LeafletMap
              center={mapCenter}
              zoom={userLocation ? 14 : 13}
              layersData={mergedLayersData}
              visibleLayers={visibleLayers}
              showUnverified={false}
              routeOverlay={routeOverlay}
              citizenTheme
              heightClass="min-h-[380px] lg:min-h-[670px]"
              onMapClick={(lat, lon) => {
                setFollowUserGps(false);
                setManualLocation(lat, lon);
                setOriginPos([lat, lon]);
                setOriginStatus(
                  isEn
                    ? `Starting point moved to (${lat}, ${lon})`
                    : `शुरुआती स्थान बदला गया (${lat}, ${lon})`
                );
              }}
              onSelectFeature={(feat) => setSelectedFeature(feat)}
            />

            {/* Screen 4 / Screen 7 Floating Top Banner */}
            <div className="absolute top-3 left-3 right-14 z-[400] pointer-events-none flex flex-col gap-2">
              {activeTab === "timetravel" ? (
                <div className="pointer-events-auto inline-flex items-center gap-2 self-start px-3.5 py-2 rounded-2xl bg-[#FFF4E5]/95 backdrop-blur border border-[#F2A20C] shadow-md text-xs sm:text-sm font-extrabold text-[#7A4400]">
                  <AlertTriangle className="w-4 h-4 text-[#E07B00] shrink-0" />
                  <span>
                    {horizonHours === 0
                      ? isEn
                        ? `Current snapshot: ${roadsAtRisk} hazard corridor(s) monitored`
                        : `वर्तमान स्थिति: ${roadsAtRisk} संभावित खतरे वाले हिस्से`
                      : isEn
                      ? `+${horizonHours}h forecast: ${roadsAtRisk} road segment(s) may be closed`
                      : `${horizonHours} घंटे बाद: ${roadsAtRisk} सड़कें बंद हो सकती हैं`}
                  </span>
                </div>
              ) : (
                <div className="pointer-events-auto inline-flex items-center gap-2 self-start px-3.5 py-2 rounded-2xl bg-white/95 backdrop-blur border border-[#F5C2C7] shadow-md text-xs sm:text-sm font-extrabold text-[#9E1622]">
                  <ShieldAlert className="w-4 h-4 text-[#C81E2E] shrink-0" />
                  <span>
                    {safeRoute?.flooded_segments_avoided && safeRoute.flooded_segments_avoided > 0
                      ? isEn
                        ? "Blocked/flooded road ahead — take the green safe path."
                        : "खतरे वाला रास्ता बंद है। हरा रास्ता लें।"
                      : isEn
                      ? "Green path avoids reported flood zones."
                      : "हरा रास्ता सबसे सुरक्षित और खुला है।"}
                  </span>
                </div>
              )}

              {originStatus && (
                <div className="pointer-events-auto inline-flex items-center gap-2 self-start px-3 py-1 rounded-full bg-[#0F1F3D]/85 text-white text-[11px] font-semibold">
                  <span>{originStatus}</span>
                </div>
              )}
            </div>

            {/* Map Bottom-Right Floating Controls: GPS + Circular SOS (Screen 4) */}
            <div className="absolute bottom-4 right-3 z-[400] flex flex-col items-end gap-2.5">
              <button
                type="button"
                onClick={handleUseMyGps}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-full bg-white text-[#0A3D91] border border-[#D9E2EF] shadow-md text-xs font-extrabold hover:bg-[#EBF2FB]"
              >
                <Crosshair className="w-4 h-4" />
                {isEn ? "Use My GPS" : "मेरी लोकेशन"}
              </button>
              <Link
                href="/report"
                className="w-14 h-14 rounded-full bg-[#C81E2E] text-white border-[3px] border-white shadow-lg flex flex-col items-center justify-center font-black hover:bg-[#a71724] transition-transform active:scale-95"
                title={isEn ? "Emergency SOS Report" : "आपातकालीन SOS"}
              >
                <span className="text-xs leading-none tracking-wider">SOS</span>
                <span className="text-[9px] font-semibold opacity-90 mt-0.5">
                  {isEn ? "Help" : "मदद"}
                </span>
              </Link>
            </div>

            {/* Legend strip top-left bottom */}
            <div className="hidden sm:flex absolute bottom-3 left-3 z-[400] bg-white/95 backdrop-blur px-3 py-1.5 rounded-full border border-[#D9E2EF] shadow-sm items-center gap-3 text-[11px] font-bold text-[#3B4C66]">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-1.5 rounded-full bg-[#17703D]" />
                {isEn ? "Safe Path" : "सुरक्षित रास्ता"}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-0.5 border-b-2 border-dashed border-[#C81E2E]" />
                {isEn ? "Blocked Road" : "बंद रास्ता"}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#2F80ED]/50 border border-[#2F80ED]" />
                {isEn ? "Flood Zone" : "बाढ़ क्षेत्र"}
              </span>
            </div>
          </div>

          {/* RIGHT / BOTTOM SHEET CONTENT */}
          <div className="space-y-3 sm:space-y-4">
            {/* ==================== TAB 1: SAFE ROUTE (SCREEN 4) ==================== */}
            {activeTab === "route" && (
              <div className="civic-card p-4 sm:p-5 space-y-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#E8F6EE] text-[#17703D] text-xs font-extrabold">
                      <ShieldCheck className="w-3.5 h-3.5" />
                      {pt.tabSafeRoute}
                    </span>
                    <h1 className="text-lg sm:text-xl font-black text-[#0F1F3D] mt-1.5">
                      {safeRoute?.target_facility?.name || ct.tileShelters}
                    </h1>
                    <p className="text-xs text-[#5A6B86]">
                      {selectedDistrict?.name} · {pt.safeMapSub}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={speakRouteSummary}
                    className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-[#EBF2FB] text-[#0A3D91] text-xs font-bold hover:bg-[#dce8f9]"
                  >
                    <Volume2 className="w-4 h-4" />
                    {pt.listenBtn}
                  </button>
                </div>

                {/* Target Category Selector Chips */}
                <div className="flex flex-wrap gap-1.5">
                  {(
                    [
                      ["shelter", pt.catShelter],
                      ["hospital", pt.catHospital],
                      ["police", pt.catPolice],
                      ["all", pt.catAll],
                    ] as const
                  ).map(([cat, label]) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => {
                        setCustomTarget(null);
                        setTargetFacilityId(undefined);
                        setRouteCategory(cat);
                      }}
                      className={`px-3 py-1.5 rounded-full text-xs font-bold border transition-colors ${
                        routeCategory === cat && !targetFacilityId
                          ? "bg-[#0A3D91] text-white border-[#0A3D91]"
                          : "bg-[#F4F7FC] text-[#3B4C66] border-[#D9E2EF] hover:bg-[#E6EEF9]"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                {/* Big Distance & ETA Summary Card (matching Screen 4) */}
                {safeRoute?.found ? (
                  <div className="rounded-2xl bg-[#F4F7FC] border border-[#D9E2EF] p-4 space-y-3">
                    <div className="flex items-end justify-between gap-4">
                      <div>
                        <p className="text-xs font-bold text-[#5A6B86] uppercase tracking-wide">
                          {isEn ? "Safe Evacuation Distance & ETA" : "दूरी और अनुमानित समय"}
                        </p>
                        <div className="flex items-baseline gap-2.5 mt-1">
                          <span className="text-3xl font-black text-[#0F1F3D]">
                            {formatDistance(safeRoute.distance_m, isEn)}
                          </span>
                          <span className="text-base font-extrabold text-[#17703D]">
                            · {etaMinutes} {isEn ? "min" : "मिनट"}
                          </span>
                        </div>
                      </div>
                      <span className="px-2.5 py-1 rounded-xl bg-white border border-[#D9E2EF] text-xs font-bold text-[#0A3D91] capitalize">
                        {travelMode === "walk"
                          ? isEn
                            ? "Walk"
                            : "पैदल"
                          : travelMode === "tractor"
                          ? isEn
                            ? "Tractor"
                            : "ट्रैक्टर"
                          : travelMode === "boat"
                          ? isEn
                            ? "Boat"
                            : "नाव"
                          : isEn
                          ? "Car"
                          : "गाड़ी"}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#E8F6EE] text-[#17703D]">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        {isEn
                          ? `${safeRoute.flooded_segments_avoided || 0} hazard road(s) avoided`
                          : `${safeRoute.flooded_segments_avoided || 0} खतरे वाली सड़कों से बचाया गया`}
                      </span>
                      {safeRoute.target_facility?.capacity ? (
                        <span className="px-2.5 py-1 rounded-full bg-white text-[#3B4C66] border border-[#D9E2EF]">
                          {isEn ? "Capacity:" : "क्षमता:"} {safeRoute.target_facility.capacity}
                        </span>
                      ) : null}
                    </div>
                  </div>
                ) : (
                  <div className="rounded-2xl bg-[#FFF4E5] border border-[#F2A20C]/50 p-4 text-sm text-[#7A4400]">
                    {safeRoute?.reason ||
                      (isEn
                        ? "Evaluating safe evacuation paths for your district..."
                        : "आपके जिले के लिए सुरक्षित रास्ता खोजा जा रहा है...")}
                  </div>
                )}

                {/* Primary CTAs */}
                <div className="flex flex-col sm:flex-row gap-2.5">
                  <button
                    type="button"
                    disabled={!safeRoute?.found}
                    onClick={() => {
                      setNavigationStarted((v) => !v);
                      speakRouteSummary();
                    }}
                    className="flex-1 civic-safe-btn px-4 py-3.5 flex items-center justify-center gap-2 disabled:opacity-50"
                  >
                    <Compass className="w-5 h-5" />
                    {navigationStarted
                      ? pt.stopAudioBtn
                      : pt.findSafeRouteBtn}
                  </button>
                  {safeRoute?.target_facility?.contact_number && (
                    <a
                      href={`tel:${safeRoute.target_facility.contact_number}`}
                      className="inline-flex items-center justify-center gap-2 px-4 py-3.5 rounded-2xl bg-[#EBF2FB] text-[#0A3D91] font-extrabold text-sm hover:bg-[#dce8f9] border border-[#D9E2EF]"
                    >
                      <PhoneCall className="w-4 h-4" />
                      {isEn ? "Call Hub" : "फ़ोन"}
                    </a>
                  )}
                </div>

                {/* Live Turn Guidance Panel when started */}
                {navigationStarted && safeRoute?.target_facility && (
                  <div className="rounded-2xl bg-[#E8F6EE] border border-[#17703D]/30 p-3.5 space-y-2 text-xs text-[#0F1F3D]">
                    <p className="font-extrabold text-[#17703D] flex items-center gap-1.5">
                      <Navigation className="w-4 h-4" />
                      {isEn ? "Live Safe Route Checklist" : "सुरक्षित जाने के निर्देश"}
                    </p>
                    <ol className="list-decimal list-inside space-y-1 text-[#2E4237] font-medium">
                      <li>
                        {isEn
                          ? "Avoid red dashed roads and standing floodwater deeper than ankle height."
                          : "लाल डैश वाली सड़कों और घुटने तक भरे पानी से दूर रहें।"}
                      </li>
                      <li>
                        {isEn
                          ? `Follow the solid green route toward ${safeRoute.target_facility.name} (${formatDistance(safeRoute.distance_m, isEn)}).`
                          : `हरे रास्ते पर चलते हुए ${safeRoute.target_facility.name} (${formatDistance(safeRoute.distance_m, isEn)}) पहुँचें।`}
                      </li>
                    </ol>
                    <a
                      href={`https://www.openstreetmap.org/directions?engine=fossgis_osrm_foot&route=${
                        safeRoute.origin?.lat ?? originPos?.[0]
                      }%2C${safeRoute.origin?.lon ?? originPos?.[1]}%3B${
                        safeRoute.target_facility.latitude
                      }%2C${safeRoute.target_facility.longitude}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-[#0A3D91] font-extrabold hover:underline pt-1"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      {isEn ? "Open in External Map App" : "बाहरी मैप ऐप में खोलें"}
                    </a>
                  </div>
                )}

                <p className="text-[11px] text-[#64748B]">
                  {safeRoute?.disclaimer ||
                    (isEn
                      ? "Indicative route model for support; obey local police/NDRF barricades."
                      : "यह रास्ता अनुमानित मार्गदर्शन है; स्थानीय पुलिस/NDRF के निर्देश मानें।")}
                </p>
              </div>
            )}

            {/* ==================== TAB 2: EMERGENCY HUBS (SCREEN 6) ==================== */}
            {activeTab === "hubs" && (
              <div className="civic-card p-4 sm:p-5 space-y-3.5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h1 className="text-lg font-black text-[#0F1F3D]">
                      {pt.emergencyStationsTitle}
                    </h1>
                    <p className="text-xs text-[#5A6B86]">
                      {pt.emergencyStationsSub}
                    </p>
                  </div>
                  <div className="flex items-center gap-1 bg-[#F4F7FC] p-1 rounded-xl border border-[#D9E2EF]">
                    {[5000, 10000, 25000].map((r) => (
                      <button
                        key={r}
                        type="button"
                        onClick={() => setHubRadiusM(r)}
                        className={`px-2 py-1 rounded-lg text-[11px] font-bold transition ${
                          hubRadiusM === r ? "bg-[#0A3D91] text-white" : "text-[#3B4C66] hover:bg-white"
                        }`}
                      >
                        {r / 1000}km
                      </button>
                    ))}
                  </div>
                </div>

                {/* Search Input Pill (Screen 6) */}
                <div className="relative">
                  <Search className="w-4 h-4 text-[#5A6B86] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={hubSearch}
                    onChange={(e) => setHubSearch(e.target.value)}
                    placeholder={pt.emergencyStationsSub}
                    className="w-full pl-10 pr-4 py-2.5 rounded-full bg-[#F4F7FC] border border-[#D9E2EF] text-sm text-[#0F1F3D] placeholder:text-[#64748B] focus:outline-none focus:border-[#0A3D91]"
                  />
                </div>

                {/* Hub Category Chips with Live Counts */}
                <div className="flex flex-wrap gap-1.5">
                  {(
                    [
                      ["all", pt.catAll],
                      ["hospital", pt.catHospital],
                      ["shelter", pt.catShelter],
                      ["police", pt.catPolice],
                      ["fire_station", pt.catFire],
                    ] as const
                  ).map(([cat, label]) => {
                    const cnt =
                      cat === "all"
                        ? nearbyHubsData?.hubs?.length ?? filteredHubs.length
                        : nearbyHubsData?.counts_by_category?.[cat] ?? 0;
                    return (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setHubCategory(cat)}
                        className={`px-3 py-1.5 rounded-full text-xs font-bold border transition-colors ${
                          hubCategory === cat
                            ? "bg-[#0A3D91] text-white border-[#0A3D91]"
                            : "bg-white text-[#3B4C66] border-[#D9E2EF] hover:bg-[#F4F7FC]"
                        }`}
                      >
                        {label} ({cnt})
                      </button>
                    );
                  })}
                </div>

                {hubsLoading && (
                  <p className="text-xs font-semibold text-[#0A3D91]">
                    {isEn ? "Scanning nearby stations & shelters..." : "नज़दीकी केंद्र खोजे जा रहे हैं..."}
                  </p>
                )}

                {/* Scrollable Facility List with Distance, ETA + Call/Route Actions */}
                <div className="space-y-2.5 max-h-[450px] overflow-y-auto pr-1">
                  {filteredHubs.length === 0 ? (
                    <div className="rounded-2xl bg-[#F4F7FC] p-6 text-center text-sm text-[#5A6B86]">
                      {pt.noHubsFoundText}
                    </div>
                  ) : (
                    filteredHubs.map((hub: any) => {
                      const meta = categoryMeta(hub.category);
                      const highOcc = hub.occupancyPct >= 65;
                      return (
                        <div
                          key={hub.id}
                          className="rounded-2xl bg-[#F8FAFD] border border-[#D9E2EF] p-3.5 space-y-2.5 hover:border-[#0A3D91]/40 transition-colors"
                        >
                          <div className="flex items-start justify-between gap-2.5">
                            <div className="flex items-start gap-2.5 min-w-0">
                              <span
                                className={`w-9 h-9 rounded-xl ${meta.bg} text-white font-black text-sm flex items-center justify-center shrink-0 shadow-xs`}
                              >
                                {meta.letter}
                              </span>
                              <div className="min-w-0">
                                <h3 className="font-extrabold text-sm text-[#0F1F3D] truncate">
                                  {hub.name}
                                </h3>
                                <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold text-[#5A6B86] mt-0.5">
                                  <span className="text-[#0A3D91] font-bold">{meta.tag}</span>
                                  <span>·</span>
                                  <span>{formatDistance(hub.distance_m, isEn)}</span>
                                  {hub.walk_eta_min ? (
                                    <>
                                      <span>·</span>
                                      <span>~{hub.walk_eta_min}m {isEn ? "walk" : "पैदल"}</span>
                                    </>
                                  ) : null}
                                  <span>·</span>
                                  <span className="text-[#17703D] font-bold">
                                    {hub.source === "openstreetmap_live"
                                      ? isEn
                                        ? "Live Map POI"
                                        : "लाइव केंद्र"
                                      : isEn
                                      ? "Verified Registry"
                                      : "सरकारी सूची"}
                                  </span>
                                </div>
                              </div>
                            </div>
                          </div>

                          {/* Capacity Progress Bar */}
                          <div className="space-y-1">
                            <div className="flex justify-between text-[11px] font-bold">
                              <span className="text-[#5A6B86]">
                                {isEn ? `Est. Cap: ${hub.capacity}` : `क्षमता: ${hub.capacity}`}
                              </span>
                              <span className={highOcc ? "text-[#C87A00]" : "text-[#17703D]"}>
                                {hub.occupancyPct}% {isEn ? "occupied (est.)" : "भरा (अनुमान)"}
                              </span>
                            </div>
                            <div className="w-full h-2 rounded-full bg-[#E2EAF5] overflow-hidden">
                              <div
                                className={`h-full rounded-full ${highOcc ? "bg-[#F2A20C]" : "bg-[#17703D]"}`}
                                style={{ width: `${hub.occupancyPct}%` }}
                              />
                            </div>
                          </div>

                          <div className="grid grid-cols-2 gap-2 pt-0.5">
                            <button
                              type="button"
                              onClick={() => {
                                if (typeof hub.id === "number" && hub.source === "district_registry" && !outsidePilotRegion) {
                                  setCustomTarget(null);
                                  setTargetFacilityId(hub.id);
                                } else {
                                  setTargetFacilityId(undefined);
                                  setCustomTarget({
                                    lat: hub.lat,
                                    lon: hub.lon,
                                    name: hub.name,
                                    category: hub.category,
                                    contact_number: hub.contact_number,
                                  });
                                }
                                setActiveTab("route");
                              }}
                              className="inline-flex items-center justify-center gap-1.5 py-2 rounded-xl bg-[#0A3D91] text-white text-xs font-extrabold hover:bg-[#083075]"
                            >
                              <Navigation className="w-3.5 h-3.5" />
                              {pt.routeToHubBtn}
                            </button>
                            <a
                              href={`tel:${hub.contact_number}`}
                              className="inline-flex items-center justify-center gap-1.5 py-2 rounded-xl bg-white border border-[#D9E2EF] text-[#0F1F3D] text-xs font-extrabold hover:bg-[#EBF2FB]"
                            >
                              <PhoneCall className="w-3.5 h-3.5 text-[#17703D]" />
                              {hub.contact_number || "112"}
                            </a>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            )}

            {/* ==================== TAB 3: HAZARD TIME-TRAVEL (SCREEN 7) ==================== */}
            {activeTab === "timetravel" && (
              <div className="civic-card p-4 sm:p-5 space-y-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h1 className="text-lg font-black text-[#0F1F3D]">
                      {pt.tabForecast}
                    </h1>
                    <p className="text-xs text-[#5A6B86]">
                      {isEn
                        ? "See how flood footprint & safe routes change over the next 24 hours."
                        : "अगले 24 घंटों में पानी और रास्तों की संभावित स्थिति देखें।"}
                    </p>
                  </div>
                  <span className="px-2.5 py-1 rounded-full bg-[#FFF4E5] border border-[#F2A20C]/50 text-[11px] font-extrabold text-[#7A4400] shrink-0">
                    {isEn ? "Indicative" : "अनुमान"}
                  </span>
                </div>

                {/* Horizon Timeline Slider Pills (Now / +6h / +12h / +24h) */}
                <div className="space-y-2">
                  <div className="h-2 rounded-full bg-gradient-to-r from-[#17703D] via-[#F2A20C] to-[#C81E2E]" />
                  <div className="grid grid-cols-4 gap-2">
                    {[
                      { h: 0, labelEn: "Now", labelHi: "अभी" },
                      { h: 6, labelEn: "+6 hrs", labelHi: "+6 घं" },
                      { h: 12, labelEn: "+12 hrs", labelHi: "+12 घं" },
                      { h: 24, labelEn: "+24 hrs", labelHi: "+24 घं" },
                    ].map((step) => (
                      <button
                        key={step.h}
                        type="button"
                        onClick={() => setHorizonHours(step.h)}
                        className={`py-2 px-2 rounded-xl text-xs font-extrabold border transition-all ${
                          horizonHours === step.h
                            ? "bg-[#0A3D91] text-white border-[#0A3D91] shadow-sm"
                            : "bg-[#F4F7FC] text-[#3B4C66] border-[#D9E2EF] hover:bg-[#E6EEF9]"
                        }`}
                      >
                        {isEn ? step.labelEn : step.labelHi}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Projected Risk & Confidence Strip */}
                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-xl bg-[#F4F7FC] p-2.5 border border-[#D9E2EF]">
                    <div className="text-[11px] font-bold text-[#5A6B86]">
                      {isEn ? "Risk Level" : "जोखिम स्तर"}
                    </div>
                    <div className="text-sm font-black uppercase text-[#C81E2E] mt-0.5">
                      {forecast?.projected_risk_level || "moderate"}
                    </div>
                  </div>
                  <div className="rounded-xl bg-[#F4F7FC] p-2.5 border border-[#D9E2EF]">
                    <div className="text-[11px] font-bold text-[#5A6B86]">
                      {isEn ? "Roads Closed" : "बंद सड़कें"}
                    </div>
                    <div className="text-sm font-black text-[#0F1F3D] mt-0.5">{roadsAtRisk}</div>
                  </div>
                  <div className="rounded-xl bg-[#F4F7FC] p-2.5 border border-[#D9E2EF]">
                    <div className="text-[11px] font-bold text-[#5A6B86]">
                      {isEn ? "Confidence" : "सटीकता"}
                    </div>
                    <div className="text-sm font-black text-[#0A3D91] mt-0.5">
                      {forecast?.confidence_label || "Moderate"}
                    </div>
                  </div>
                </div>

                {/* Travel Mode Cards (Walk / Tractor / Car / Boat) */}
                <div className="space-y-1.5">
                  <p className="text-xs font-extrabold text-[#3B4C66]">
                    {isEn ? "Select Travel Mode" : "यात्रा का साधन चुनें"}
                  </p>
                  <div className="grid grid-cols-4 gap-2">
                    {(
                      [
                        { id: "walk", en: "Walk", hi: "पैदल", Icon: Footprints },
                        { id: "tractor", en: "Tractor", hi: "ट्रैक्टर", Icon: Tractor },
                        { id: "car", en: "Car", hi: "गाड़ी", Icon: Car },
                        { id: "boat", en: "Boat", hi: "नाव", Icon: Ship },
                      ] as const
                    ).map(({ id, en, hi, Icon }) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setTravelMode(id)}
                        className={`p-2.5 rounded-2xl border flex flex-col items-center gap-1 text-xs font-extrabold transition-all ${
                          travelMode === id
                            ? "bg-[#EBF2FB] border-[#0A3D91] text-[#0A3D91] shadow-xs"
                            : "bg-white border-[#D9E2EF] text-[#3B4C66] hover:bg-[#F4F7FC]"
                        }`}
                      >
                        <Icon className="w-5 h-5" />
                        <span>{isEn ? en : hi}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Safest vs Fastest Route Preference */}
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setPreference("safest")}
                    className={`py-2.5 px-3 rounded-xl text-xs font-extrabold border ${
                      preference === "safest"
                        ? "bg-[#E8F6EE] text-[#17703D] border-[#17703D]"
                        : "bg-white text-[#3B4C66] border-[#D9E2EF]"
                    }`}
                  >
                    ✓ {isEn ? "Safest Route" : "सबसे सुरक्षित"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreference("fastest")}
                    className={`py-2.5 px-3 rounded-xl text-xs font-extrabold border ${
                      preference === "fastest"
                        ? "bg-[#EBF2FB] text-[#0A3D91] border-[#0A3D91]"
                        : "bg-white text-[#3B4C66] border-[#D9E2EF]"
                    }`}
                  >
                    ⚡ {isEn ? "Fastest Open" : "सबसे तेज़"}
                  </button>
                </div>

                {/* Resulting Route Comparison for selected horizon */}
                <div className="rounded-2xl bg-[#F4F7FC] border border-[#D9E2EF] p-3.5 flex items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-bold text-[#5A6B86]">
                      {safeRoute?.target_facility?.name || (isEn ? "Safe Destination" : "सुरक्षित केंद्र")}
                    </div>
                    <div className="text-lg font-black text-[#0F1F3D]">
                      {formatDistance(safeRoute?.distance_m, isEn)} · {etaMinutes ?? "—"}{" "}
                      {isEn ? "min" : "मिनट"}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTab("route")}
                    className="civic-safe-btn px-4 py-2.5 text-xs shrink-0"
                  >
                    {isEn ? "Open Route" : "रास्ता देखें"}
                  </button>
                </div>

                <p className="text-[11px] text-[#64748B]">
                  {forecast?.disclaimer ||
                    (isEn
                      ? "Indicative projection for preparedness — follow official authority warnings."
                      : "यह समय-यात्रा अनुमान केवल तैयारी के लिए है; सरकारी चेतावनी को प्राथमिकता दें।")}
                </p>
              </div>
            )}

            {/* Selected Map Feature Quick Modal Card */}
            {selectedFeature && (
              <div className="civic-card p-4 border-2 border-[#0A3D91]/30 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="text-[11px] font-extrabold uppercase text-[#0A3D91]">
                      {selectedFeature.type}
                    </span>
                    <h4 className="font-black text-sm text-[#0F1F3D]">
                      {selectedFeature.properties?.name ||
                        selectedFeature.properties?.title ||
                        selectedFeature.properties?.type ||
                        "Map Feature"}
                    </h4>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedFeature(null)}
                    className="p-1 rounded-lg hover:bg-[#F4F7FC]"
                  >
                    <X className="w-4 h-4 text-[#5A6B86]" />
                  </button>
                </div>
                {selectedFeature.properties?.description && (
                  <p className="text-xs text-[#3B4C66]">{selectedFeature.properties.description}</p>
                )}
                {selectedFeature.type === "facility" && (
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    {selectedFeature.coordinates && (
                      <button
                        type="button"
                        onClick={() => {
                          const [fLat, fLon] = selectedFeature.coordinates;
                          setTargetFacilityId(undefined);
                          setCustomTarget({
                            lat: fLat,
                            lon: fLon,
                            name: selectedFeature.properties?.name || "Selected Emergency Hub",
                            category: (selectedFeature.properties?.category || "shelter").toLowerCase(),
                            contact_number: selectedFeature.properties?.contact_number,
                          });
                          setActiveTab("route");
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#0A3D91] text-white text-xs font-extrabold"
                      >
                        <Navigation className="w-3.5 h-3.5" />
                        {isEn ? "Safe Route Here" : "सुरक्षित रास्ता"}
                      </button>
                    )}
                    {selectedFeature.properties?.contact_number && (
                      <a
                        href={`tel:${selectedFeature.properties.contact_number}`}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#E8F6EE] text-[#17703D] text-xs font-extrabold"
                      >
                        <PhoneCall className="w-3.5 h-3.5" />
                        {selectedFeature.properties.contact_number}
                      </a>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
