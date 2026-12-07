"use client";

import React, { useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import {
  Route as RouteIcon,
  Users,
  Building2,
  CloudRain,
  Loader2,
  AlertTriangle,
  ShieldCheck,
  Crosshair,
  RefreshCw,
} from "lucide-react";
import { api } from "@/lib/api";
import type { District } from "@/types";
import type { RouteOverlay } from "@/components/Map/LeafletMap";

type LatLon = { lat: number; lon: number };
type ClickMode = "zone" | "origin" | "dest";

const LeafletMap = dynamic(() => import("@/components/Map/LeafletMap"), {
  ssr: false,
  loading: () => (
    <div className="w-full h-[460px] bg-slate-900 flex items-center justify-center rounded-xl border border-slate-800">
      <RefreshCw className="w-6 h-6 animate-spin text-indigo-400" />
    </div>
  ),
});

const DEMO = {
  origin: { lat: 19.03, lon: 72.8 },
  destination: { lat: 19.03, lon: 72.86 },
  zone: { lat: 19.03, lon: 72.83, radius_m: 700 },
};

const ALLOC_DEMO = {
  resources: [
    { id: "AMB-1", type: "ambulance", lat: 19.10, lon: 72.84 },
    { id: "AMB-2", type: "ambulance", lat: 19.15, lon: 72.90 },
    { id: "BOAT-1", type: "boat", lat: 19.05, lon: 72.82 },
  ],
  zones: [
    { id: "Z-A", name: "Andheri subway", lat: 19.12, lon: 72.85, risk: 0.9, demand: 2 },
    { id: "Z-B", name: "Kurla low-lying", lat: 19.07, lon: 72.88, risk: 0.6, demand: 1 },
    { id: "Z-C", name: "Borivali", lat: 19.23, lon: 72.86, risk: 0.2, demand: 1 },
  ],
};

const card = "rounded-lg border border-[#2a3039] bg-[#12151a] p-5 shadow-sm";
const input = "w-full h-9 rounded-lg border border-[#2a3039] bg-[#0b0d11] px-2.5 text-xs text-slate-100 font-mono tabular-nums focus:outline-none focus:ring-1 focus:ring-orange-500";
const btn = "h-9 inline-flex items-center justify-center gap-2 rounded-lg bg-indigo-600 px-3.5 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-50 transition whitespace-nowrap";

export default function ResponsePlannerPage() {
  const [districts, setDistricts] = useState<District[]>([]);
  const [districtId, setDistrictId] = useState(2);
  const [mapLayers, setMapLayers] = useState<any>({});
  const [clickMode, setClickMode] = useState<ClickMode>("zone");

  const [zone, setZone] = useState(DEMO.zone);
  const [closed, setClosed] = useState(true);
  const [origin, setOrigin] = useState<LatLon>(DEMO.origin);
  const [dest, setDest] = useState<LatLon>(DEMO.destination);

  const [route, setRoute] = useState<any>(null);
  const [evacResult, setEvacResult] = useState<any>(null);
  const [impact, setImpact] = useState<any>(null);
  const [whatIf, setWhatIf] = useState<any>(null);
  const [alloc, setAlloc] = useState<any>(null);

  const [mult, setMult] = useState(1.5);
  const [rain1h, setRain1h] = useState(18);
  const [rain24h, setRain24h] = useState(60);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.getDistricts().then(setDistricts).catch(() => {});
  }, []);

  useEffect(() => {
    api.getMapLayers(districtId).then((layers) => {
      setMapLayers({
        boundaries: layers.boundaries,
        facilities: layers.facilities,
        incidents: layers.incidents,
      });
    }).catch(() => {});
  }, [districtId]);

  const run = async (name: string, fn: () => Promise<void>) => {
    setBusy(name); setError(null);
    try { await fn(); } catch (e: any) { setError(e.message || "Request failed"); } finally { setBusy(null); }
  };

  const zones = useMemo(() => [{ ...zone, closed }], [zone, closed]);

  const num = (v: string) => (v === "" || Number.isNaN(Number(v)) ? 0 : Number(v));

  const selectedDistrict = districts.find((d) => d.id === districtId);
  const mapCenter: [number, number] = selectedDistrict
    ? [selectedDistrict.center_lat, selectedDistrict.center_lon]
    : [zone.lat, zone.lon];

  const handleMapClick = (lat: number, lon: number) => {
    if (clickMode === "origin") setOrigin({ lat, lon });
    else if (clickMode === "dest") setDest({ lat, lon });
    else setZone((prev) => ({ ...prev, lat, lon }));
  };

  const activeRoute = evacResult?.found ? evacResult : route;
  const routeOverlay: RouteOverlay = useMemo(() => {
    const allocLines = (alloc?.assignments || []).map((a: any) => {
      const r = ALLOC_DEMO.resources.find((x) => x.id === a.resource_id);
      const z = ALLOC_DEMO.zones.find((x) => x.id === a.zone_id);
      if (!r || !z) return null;
      return { from: { lat: r.lat, lon: r.lon }, to: { lat: z.lat, lon: z.lon }, label: `${a.resource_id} → ${a.zone_name}` };
    }).filter(Boolean);

    return {
      origin,
      destination: evacResult?.target_facility
        ? { lat: evacResult.target_facility.latitude, lon: evacResult.target_facility.longitude }
        : dest,
      safePath: activeRoute?.found ? activeRoute.path : undefined,
      naivePath: activeRoute?.found ? activeRoute.naive_path : undefined,
      floodZones: zones,
      allocations: allocLines,
    };
  }, [origin, dest, activeRoute, evacResult, zones, alloc]);

  return (
    <div className="space-y-5 text-slate-100">
      <header className="bg-[#12151a] border border-[#2a3039] rounded-lg p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 shadow-sm">
        <div>
          <h2 className="text-base sm:text-lg font-bold text-white flex items-center gap-2">
            <RouteIcon className="w-5 h-5 text-orange-400 shrink-0" />
            <span>Tactical Evacuation &amp; Resource Response Planner</span>
          </h2>
          <p className="text-xs text-[#8590a0] mt-0.5">
            Flood-aware A* routing, nearest unflooded shelter evacuation, facility impact, Hungarian resource allocation, and what-if simulation (indicative support).
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {districts.length > 0 ? (
            <select
              aria-label="Response Planner District"
              className="h-9 rounded-lg border border-[#2a3039] bg-[#0b0d11] px-3 text-xs font-semibold text-slate-100 focus:outline-none focus:ring-1 focus:ring-orange-500"
              value={districtId}
              onChange={(e) => {
                const id = Number(e.target.value);
                setDistrictId(id);
                const d = districts.find((x) => x.id === id);
                if (d) {
                  setOrigin({ lat: Number((d.center_lat - 0.02).toFixed(4)), lon: Number((d.center_lon - 0.03).toFixed(4)) });
                  setDest({ lat: Number((d.center_lat + 0.02).toFixed(4)), lon: Number((d.center_lon + 0.03).toFixed(4)) });
                  setZone((z) => ({ ...z, lat: Number(d.center_lat.toFixed(4)), lon: Number(d.center_lon.toFixed(4)) }));
                }
              }}
            >
              {districts.map((d) => <option key={d.id} value={d.id}>{d.name} (#{d.id})</option>)}
            </select>
          ) : (
            <input aria-label="District ID" className="h-9 w-28 rounded-lg border border-[#2a3039] bg-[#0b0d11] px-2.5 text-xs text-slate-100" type="number" value={districtId} onChange={(e) => setDistrictId(num(e.target.value))} />
          )}
        </div>
      </header>

      {error && (
        <div className="flex items-center gap-2 rounded-lg border border-red-800 bg-red-950/60 p-3 text-xs text-red-200">
          <AlertTriangle className="h-4 w-4 shrink-0" /> {error}
        </div>
      )}

      {/* Interactive Leaflet GIS Canvas + Shared Flood Zone Parameter Bar */}
      <section className={card}>
        <div className="mb-3 flex flex-col gap-3 md:flex-row md:items-center md:justify-between border-b border-[#2a3039] pb-3">
          <h3 className="flex items-center gap-2 text-sm font-bold text-white">
            <Crosshair className="h-4 w-4 text-emerald-400 shrink-0" /> Interactive Tactical Map (click map to place)
          </h3>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            {(["zone", "origin", "dest"] as ClickMode[]).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setClickMode(m)}
                className={`h-8 rounded-lg border px-3 font-semibold transition whitespace-nowrap ${
                  clickMode === m
                    ? "border-emerald-500 bg-emerald-950 text-emerald-300"
                    : "border-[#2a3039] bg-[#0b0d11] text-slate-300 hover:bg-[#1a1e25]"
                }`}
              >
                {m === "zone" ? "Click: Flood Zone" : m === "origin" ? "Click: Origin (A)" : "Click: Destination (B)"}
              </button>
            ))}
          </div>
        </div>
        <div className="h-[460px] overflow-hidden rounded-lg border border-[#2a3039]">
          <LeafletMap
            center={mapCenter}
            zoom={12}
            layersData={mapLayers}
            visibleLayers={{ boundaries: true, facilities: true, incidents: false, alerts: false, riskZones: false }}
            routeOverlay={routeOverlay}
            heightClass="min-h-[460px]"
            onMapClick={handleMapClick}
          />
        </div>
        <div className="mt-3 pt-3 border-t border-[#232831] flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <p className="text-[11px] text-[#8590a0]">
            Green line = flood-avoiding A* route &middot; Red dashed = naive shortest &middot; Circles = flood zones &middot; Purple dashed = dispatch
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 items-end">
            <label className="text-[11px] font-semibold text-slate-300 space-y-1">
              <span className="block">Zone Lat</span>
              <input className={input} type="number" step="0.001" value={zone.lat} onChange={(e) => setZone({ ...zone, lat: num(e.target.value) })} />
            </label>
            <label className="text-[11px] font-semibold text-slate-300 space-y-1">
              <span className="block">Zone Lon</span>
              <input className={input} type="number" step="0.001" value={zone.lon} onChange={(e) => setZone({ ...zone, lon: num(e.target.value) })} />
            </label>
            <label className="text-[11px] font-semibold text-slate-300 space-y-1">
              <span className="block">Radius (m)</span>
              <input className={input} type="number" value={zone.radius_m} onChange={(e) => setZone({ ...zone, radius_m: Math.max(1, num(e.target.value)) })} />
            </label>
            <label className="h-9 flex items-center gap-2 px-3 rounded-lg border border-[#2a3039] bg-[#0b0d11] text-xs font-semibold text-slate-200 cursor-pointer whitespace-nowrap">
              <input type="checkbox" checked={closed} onChange={(e) => setClosed(e.target.checked)} className="rounded" />
              <span>Roads closed</span>
            </label>
          </div>
        </div>
      </section>

      {/* Aligned 2-Column Command Analytical Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-stretch">
        <section className={`${card} flex flex-col justify-between gap-4`}>
          <div className="space-y-3">
            <h3 className="flex items-center gap-2 text-sm font-bold text-white border-b border-[#2a3039] pb-2.5">
              <RouteIcon className="h-4 w-4 text-emerald-400 shrink-0" /> Flood-Aware Route &amp; Evacuation
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <label className="text-[11px] font-semibold text-slate-300 space-y-1">
                <span className="block">Origin Lat</span>
                <input className={input} type="number" step="0.001" value={origin.lat} onChange={(e) => setOrigin({ ...origin, lat: num(e.target.value) })} />
              </label>
              <label className="text-[11px] font-semibold text-slate-300 space-y-1">
                <span className="block">Origin Lon</span>
                <input className={input} type="number" step="0.001" value={origin.lon} onChange={(e) => setOrigin({ ...origin, lon: num(e.target.value) })} />
              </label>
              <label className="text-[11px] font-semibold text-slate-300 space-y-1">
                <span className="block">Dest Lat</span>
                <input className={input} type="number" step="0.001" value={dest.lat} onChange={(e) => setDest({ ...dest, lat: num(e.target.value) })} />
              </label>
              <label className="text-[11px] font-semibold text-slate-300 space-y-1">
                <span className="block">Dest Lon</span>
                <input className={input} type="number" step="0.001" value={dest.lon} onChange={(e) => setDest({ ...dest, lon: num(e.target.value) })} />
              </label>
            </div>
            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="button"
                className={btn}
                disabled={busy === "route"}
                onClick={() => run("route", async () => {
                  setEvacResult(null);
                  setRoute(await api.planRoute({ origin, destination: dest, flood_zones: zones }));
                })}
              >
                {busy === "route" && <Loader2 className="h-3.5 w-3.5 animate-spin" />} Plan Route (A to B)
              </button>

              <button
                type="button"
                className="h-9 inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-600 px-3.5 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50 transition whitespace-nowrap"
                disabled={busy === "evac"}
                onClick={() => run("evac", async () => {
                  setRoute(null);
                  setEvacResult(await api.evacuateToShelter({ district_id: districtId, origin, category: "shelter", flood_zones: zones }));
                })}
              >
                {busy === "evac" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ShieldCheck className="h-3.5 w-3.5" />}
                Evacuate to Safest Shelter
              </button>
            </div>
          </div>

          {activeRoute && (
            <div className="space-y-1.5 text-xs bg-[#0b0d11] p-3.5 rounded-lg border border-[#232831] tabular-nums">
              {activeRoute.found ? (
                <>
                  {activeRoute.target_facility && (
                    <p className="text-emerald-400 font-bold">
                      Target Safe Facility: {activeRoute.target_facility.name} ({activeRoute.target_facility.category}, cap {activeRoute.target_facility.capacity ?? "N/A"})
                    </p>
                  )}
                  <p><span className="text-emerald-400 font-semibold">Safe route:</span> {(activeRoute.distance_m / 1000).toFixed(2)} km, ~{activeRoute.estimated_minutes} min</p>
                  <p>Flooded segments on safe route: <b>{activeRoute.flooded_segments_on_route}</b></p>
                  <p className={activeRoute.naive_route_enters_flood ? "text-rose-400" : "text-slate-300"}>
                    Naive shortest route {activeRoute.naive_route_enters_flood ? "ENTERS flood zone" : "avoids flood"} ({activeRoute.naive_route_flooded_segments} flooded segments)
                  </p>
                  <p className="text-[#8590a0]">Detour vs shortest: {activeRoute.detour_m} m</p>
                </>
              ) : (
                <p className="text-rose-400">{activeRoute.reason}</p>
              )}
            </div>
          )}
        </section>

        <section className={`${card} flex flex-col justify-between gap-4`}>
          <div className="space-y-3">
            <h3 className="flex items-center gap-2 text-sm font-bold text-white border-b border-[#2a3039] pb-2.5">
              <Building2 className="h-4 w-4 text-blue-400 shrink-0" /> Critical Infrastructure Impact
            </h3>
            <p className="text-xs text-[#8590a0]">
              Evaluate how many registered district hospitals and relief shelters overlap the current flood polygon envelope.
            </p>
            <div>
              <button
                type="button"
                className={btn}
                disabled={busy === "impact"}
                onClick={() => run("impact", async () => {
                  setImpact(await api.estimateImpact({ district_id: districtId, flood_zones: zones }));
                })}
              >
                {busy === "impact" && <Loader2 className="h-3.5 w-3.5 animate-spin" />} Estimate Facility Impact
              </button>
            </div>
          </div>

          {impact ? (
            <div className="bg-[#0b0d11] p-3.5 rounded-lg border border-[#232831] text-xs space-y-2 tabular-nums">
              <p className="text-slate-200">
                <strong className="text-orange-400">{impact.facilities_exposed}</strong> of <strong>{impact.facilities_total}</strong> facilities exposed &middot; Usable shelter capacity: <strong className="text-emerald-400">{impact.usable_shelter_capacity}</strong>
              </p>
              {impact.exposed.length > 0 && (
                <ul className="list-disc pl-5 text-slate-300 space-y-0.5 max-h-28 overflow-y-auto">
                  {impact.exposed.map((f: any) => (
                    <li key={f.name}>{f.name} <span className="text-[#8590a0]">({f.category})</span></li>
                  ))}
                </ul>
              )}
              <p className="text-[11px] text-[#8590a0]">{impact.population_note}</p>
            </div>
          ) : (
            <div className="bg-[#0b0d11] p-4 rounded-lg border border-[#232831] text-xs text-[#8590a0] text-center">
              Run facility impact assessment to inspect exposed hospitals &amp; remaining shelter capacity.
            </div>
          )}
        </section>

        <section className={`${card} flex flex-col justify-between gap-4`}>
          <div className="space-y-3">
            <h3 className="flex items-center gap-2 text-sm font-bold text-white border-b border-[#2a3039] pb-2.5">
              <CloudRain className="h-4 w-4 text-cyan-400 shrink-0" /> Rainfall Escalation What-If Scenario
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 items-end">
              <label className="text-[11px] font-semibold text-slate-300 space-y-1">
                <span className="block">Rain 1h (mm)</span>
                <input className={input} type="number" value={rain1h} onChange={(e) => setRain1h(num(e.target.value))} />
              </label>
              <label className="text-[11px] font-semibold text-slate-300 space-y-1">
                <span className="block">Rain 24h (mm)</span>
                <input className={input} type="number" value={rain24h} onChange={(e) => setRain24h(num(e.target.value))} />
              </label>
              <label className="col-span-2 text-[11px] font-semibold text-slate-300 space-y-1.5">
                <span className="block">Rainfall Multiplier: <b className="text-cyan-400 tabular-nums">x{mult.toFixed(1)}</b></span>
                <input className="w-full h-7 accent-orange-500" type="range" min={0.5} max={3} step={0.1} value={mult} onChange={(e) => setMult(Number(e.target.value))} />
              </label>
            </div>
            <div>
              <button
                type="button"
                className={btn}
                disabled={busy === "whatif"}
                onClick={() => run("whatif", async () => {
                  setWhatIf(await api.runWhatIf({
                    district_id: districtId,
                    rainfall_1h_mm: rain1h,
                    rainfall_24h_mm: rain24h,
                    rainfall_multiplier: mult,
                    flood_zones: zones,
                  }));
                })}
              >
                {busy === "whatif" && <Loader2 className="h-3.5 w-3.5 animate-spin" />} Run Scenario
              </button>
            </div>
          </div>

          {whatIf && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs tabular-nums">
              <div className="rounded-lg bg-[#0b0d11] border border-[#232831] p-3 space-y-1">
                <p className="text-[11px] font-bold uppercase text-[#8590a0]">Baseline</p>
                <p>Risk: <strong className="text-white">{whatIf.baseline.risk_level}</strong></p>
                <p>Facilities exposed: <strong>{whatIf.baseline.facilities_exposed}</strong></p>
                <p>Shelter capacity: <strong>{whatIf.baseline.usable_shelter_capacity}</strong></p>
              </div>
              <div className="rounded-lg bg-[#0b0d11] border border-[#232831] p-3 space-y-1">
                <p className="text-[11px] font-bold uppercase text-orange-400">Projected (x{mult.toFixed(1)} rain)</p>
                <p>Risk: <strong className="text-white">{whatIf.projected.risk_level}</strong></p>
                <p>Facilities exposed: <strong>{whatIf.projected.facilities_exposed}</strong> (+{whatIf.delta.additional_facilities_exposed})</p>
                <p>Shelter capacity: <strong>{whatIf.projected.usable_shelter_capacity}</strong></p>
              </div>
            </div>
          )}
        </section>

        <section className={`${card} flex flex-col justify-between gap-4`}>
          <div className="space-y-3">
            <h3 className="flex items-center gap-2 text-sm font-bold text-white border-b border-[#2a3039] pb-2.5">
              <Users className="h-4 w-4 text-purple-400 shrink-0" /> Hungarian Resource Dispatch (Demo Units)
            </h3>
            <p className="text-xs text-[#8590a0]">
              Optimal ambulance and rescue boat assignment across high-risk district demand zones weighted by proximity.
            </p>
            <div>
              <button
                type="button"
                className={btn}
                disabled={busy === "alloc"}
                onClick={() => run("alloc", async () => {
                  setAlloc(await api.allocateResources(ALLOC_DEMO));
                })}
              >
                {busy === "alloc" && <Loader2 className="h-3.5 w-3.5 animate-spin" />} Allocate 3 Units to 3 Zones
              </button>
            </div>
          </div>

          {alloc && (
            <div className="space-y-2 text-xs">
              <div className="flex items-center justify-between text-slate-200 tabular-nums">
                <span>Coverage: <strong className="text-emerald-400">{Math.round(alloc.coverage * 100)}%</strong></span>
                <span className="text-[#8590a0]">Total Distance: {alloc.total_distance_km} km</span>
              </div>
              <div className="overflow-x-auto rounded-lg border border-[#232831]" tabIndex={0} role="region" aria-label="Resource allocation assignments">
                <table className="w-full text-left text-xs border-collapse">
                  <thead className="bg-[#0b0d11] text-[#8590a0] text-[11px] uppercase border-b border-[#232831]">
                    <tr>
                      <th className="py-2 px-3">Unit</th>
                      <th className="py-2 px-3">Zone</th>
                      <th className="py-2 px-3 text-right">Risk</th>
                      <th className="py-2 px-3 text-right">Distance</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#232831] bg-[#0b0d11]/60 tabular-nums">
                    {alloc.assignments.map((a: any) => (
                      <tr key={a.resource_id}>
                        <td className="py-2 px-3 font-mono font-semibold text-white">{a.resource_id}</td>
                        <td className="py-2 px-3 text-slate-300">{a.zone_name}</td>
                        <td className="py-2 px-3 text-right font-mono text-orange-400">{a.zone_risk}</td>
                        <td className="py-2 px-3 text-right font-mono text-slate-300">{a.distance_km} km</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
