"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Send,
  CheckCircle2,
  AlertCircle,
  Eye,
  CloudRain,
  Waves,
  Cpu,
  Play,
  RefreshCw,
  XCircle,
  Clock,
  Sparkles,
  Radio,
} from "lucide-react";
import { api } from "@/lib/api";
import { Alert, District } from "@/types";

const SIM_PRESETS = [
  {
    id: "calm",
    label: "Calm / Dry Day",
    r1h: 0,
    r24h: 0,
    r72h: 0,
    humidity: 49,
    temp: 30,
    discharge: 1.0,
    dischargeDelta: 0,
  },
  {
    id: "moderate",
    label: "Moderate Monsoon",
    r1h: 25,
    r24h: 75,
    r72h: 140,
    humidity: 88,
    temp: 27,
    discharge: 120,
    dischargeDelta: 45,
  },
  {
    id: "heavy",
    label: "Heavy Waterlogging",
    r1h: 48,
    r24h: 130,
    r72h: 240,
    humidity: 92,
    temp: 26,
    discharge: 420,
    dischargeDelta: 150,
  },
  {
    id: "cloudburst",
    label: "Cloudburst + River Surge",
    r1h: 92,
    r24h: 220,
    r72h: 410,
    humidity: 96,
    temp: 25,
    discharge: 850,
    dischargeDelta: 320,
  },
];

export default function AlertComposerPage() {
  const [districts, setDistricts] = useState<District[]>([]);

  // Composer Form State
  const [title, setTitle] = useState("");
  const [type, setType] = useState("flood");
  const [severity, setSeverity] = useState("high");
  const [issuer, setIssuer] = useState("District Disaster Operations Command");
  const [description, setDescription] = useState("");
  const [selectedDistrictId, setSelectedDistrictId] = useState<number>(2);
  const [validFrom, setValidFrom] = useState(new Date().toISOString().slice(0, 16));
  const [validTo, setValidTo] = useState(
    new Date(Date.now() + 12 * 3600 * 1000).toISOString().slice(0, 16)
  );
  const [isOfficial, setIsOfficial] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  // Flood & Rain Prediction Simulator State
  const [simMode, setSimMode] = useState<"simulated" | "live">("simulated");
  const [activePreset, setActivePreset] = useState<string>("heavy");
  const [rain1h, setRain1h] = useState<number>(48);
  const [rain24h, setRain24h] = useState<number>(130);
  const [rain72h, setRain72h] = useState<number>(240);
  const [humidityPct, setHumidityPct] = useState<number>(92);
  const [tempC, setTempC] = useState<number>(26);
  const [riverDischarge, setRiverDischarge] = useState<number>(420);
  const [dischargeDelta, setDischargeDelta] = useState<number>(150);
  const [predicting, setPredicting] = useState(false);
  const [prediction, setPrediction] = useState<any | null>(null);

  // Replay & Alert Lifecycle Queue State
  const [alertsList, setAlertsList] = useState<Alert[]>([]);
  const [loadingAlerts, setLoadingAlerts] = useState(false);
  const [replayStatus, setReplayStatus] = useState<string | null>(null);

  const loadAlerts = useCallback(async () => {
    setLoadingAlerts(true);
    try {
      const data = await api.getAlerts();
      setAlertsList(Array.isArray(data) ? data : []);
    } catch (err) {
      console.error("Failed to load alerts list:", err);
    } finally {
      setLoadingAlerts(false);
    }
  }, []);

  useEffect(() => {
    async function loadData() {
      try {
        const dists = await api.getDistricts();
        setDistricts(dists);
        if (dists.length > 0) {
          setSelectedDistrictId(dists[0].id);
        }
      } catch (err: any) {
        console.error("Failed to load initial data", err);
      }
    }
    loadData();
    loadAlerts();
  }, [loadAlerts]);

  const applyPreset = (presetId: string) => {
    const p = SIM_PRESETS.find((x) => x.id === presetId);
    if (!p) return;
    setActivePreset(p.id);
    setRain1h(p.r1h);
    setRain24h(p.r24h);
    setRain72h(p.r72h);
    setHumidityPct(p.humidity);
    setTempC(p.temp);
    setRiverDischarge(p.discharge);
    setDischargeDelta(p.dischargeDelta);
  };

  const handleRunPrediction = async (autoCreateDraft = false) => {
    setPredicting(true);
    setError(null);
    if (autoCreateDraft) setSuccessMessage(null);
    try {
      const res = await api.predictFloodAlert({
        district_id: selectedDistrictId,
        mode: simMode,
        rainfall_1h_mm: rain1h,
        rainfall_24h_mm: rain24h,
        rainfall_72h_mm: rain72h,
        humidity_pct: humidityPct,
        temperature_c: tempC,
        river_discharge_m3s: riverDischarge,
        discharge_change_24h: dischargeDelta,
        auto_create_alert: autoCreateDraft,
        as_draft: true,
        is_official: false,
        force_create: autoCreateDraft,
      });
      setPrediction(res);
      if (res?.created_alert) {
        setSuccessMessage(
          `Model created Draft Alert #${res.created_alert.id} (${res.created_alert.severity.toUpperCase()}) for ${res.district_name}. Review and Issue below.`
        );
        await loadAlerts();
      }
    } catch (err: any) {
      setError(err.message || "Flood & Rain prediction failed.");
    } finally {
      setPredicting(false);
    }
  };

  const handleFillComposerFromPrediction = () => {
    if (!prediction?.recommended_alert) return;
    const rec = prediction.recommended_alert;
    setTitle(rec.title || "");
    setType(rec.type || "flood");
    setSeverity(rec.severity || "high");
    setIssuer(rec.issuer || "Flood & Rain Intelligence Cell");
    setDescription(rec.description || "");
    setIsOfficial(Boolean(rec.is_official));
    setSuccessMessage("Alert Composer pre-filled from Flood & Rain prediction.");
  };

  const handleStartMonsoonReplay = async () => {
    setError(null);
    try {
      const res: any = await api.startReplay("monsoon_flood_scenario.json", 1.0);
      setReplayStatus(
        `Replay active: ${res.scenario_name || "Monsoon Flood"} (${res.events_total} timed events over ${res.total_duration_seconds}s)`
      );
      setTimeout(() => {
        loadAlerts();
      }, 17500);
    } catch (err: any) {
      setError(err.message || "Could not start scenario replay.");
    }
  };

  const handleSubmitAlert = async (asDraft: boolean) => {
    if (!title.trim() || !description.trim()) {
      setError("Please provide an alert title and emergency advisory instructions.");
      return;
    }

    setSubmitting(true);
    setError(null);
    setSuccessMessage(null);

    try {
      await api.createAlert({
        title,
        type,
        severity,
        issuer,
        description,
        valid_from: new Date(validFrom).toISOString(),
        valid_to: new Date(validTo).toISOString(),
        district_ids: [selectedDistrictId],
        is_official: isOfficial,
        as_draft: asDraft,
      });

      setSuccessMessage(
        asDraft
          ? "Alert drafted successfully. Saved to draft bulletins below."
          : "Disaster Alert issued & broadcasted live to citizen portal!"
      );

      setTitle("");
      setDescription("");
      await loadAlerts();
    } catch (err: any) {
      setError(err.message || "Failed to create alert.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleAlertAction = async (alertId: number, action: "issue" | "cancel" | "expire") => {
    setError(null);
    setSuccessMessage(null);
    try {
      if (action === "issue") {
        await api.issueDraftAlert(alertId);
        setSuccessMessage(`Alert #${alertId} issued & live on Citizen Portal.`);
      } else if (action === "cancel") {
        await api.cancelAlert(alertId, "Cancelled by Duty Officer");
        setSuccessMessage(`Alert #${alertId} cancelled.`);
      } else {
        await api.expireAlert(alertId);
        setSuccessMessage(`Alert #${alertId} marked expired.`);
      }
      await loadAlerts();
    } catch (err: any) {
      setError(err.message || `Failed to ${action} alert #${alertId}.`);
    }
  };

  const selectedDistObj = districts.find((d) => d.id === selectedDistrictId);
  const mlPred = prediction?.ml_prediction;
  const riskBadgeClass =
    mlPred?.risk_level === "HIGH"
      ? "bg-red-700 text-white border-red-500"
      : mlPred?.risk_level === "MODERATE"
      ? "bg-amber-600 text-slate-950 border-amber-400"
      : "bg-emerald-800 text-emerald-100 border-emerald-600";

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-[#12151a] border border-[#2a3039] rounded-lg p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 shadow-sm">
        <div>
          <h2 className="text-base sm:text-lg font-bold text-white flex items-center gap-2">
            <Send className="w-5 h-5 text-orange-500 shrink-0" />
            <span>Flood &amp; Rain Alert Center</span>
          </h2>
          <p className="text-xs text-[#8590a0] mt-0.5">
            Maharashtra Flood/Rain ML + IMD Prediction Simulator, Alert Composer, and Draft/Active Lifecycle
          </p>
        </div>

        {/* Official vs Exercise Simulation Tag */}
        <div className="h-9 flex items-center gap-2.5 bg-[#0b0d11] px-3 rounded-lg border border-[#2a3039] text-xs shrink-0">
          <input
            type="checkbox"
            id="official-check"
            checked={isOfficial}
            onChange={(e) => setIsOfficial(e.target.checked)}
            className="rounded border-[#2a3039] text-red-600 focus:ring-red-500"
          />
          <label htmlFor="official-check" className="cursor-pointer text-slate-200 font-semibold inline-flex items-center gap-2 whitespace-nowrap">
            <span className={`inline-block w-2 h-2 rounded-full ${isOfficial ? "bg-red-500" : "bg-amber-400"}`} />
            <span>{isOfficial ? "Official Govt Warning" : "Simulated Platform Exercise"}</span>
          </label>
        </div>
      </div>

      {error && (
        <div className="bg-red-950/60 border border-red-800 p-3 rounded-lg text-xs text-red-300 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {successMessage && (
        <div className="bg-emerald-950 border border-emerald-800 p-3 rounded-lg text-xs text-emerald-300 flex items-center gap-2 font-semibold">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{successMessage}</span>
        </div>
      )}

      {/* Flood & Rain Prediction Simulator (Fake Data vs Live Open-Meteo) */}
      <div className="bg-[#12151a] border border-[#2a3039] rounded-lg p-5 shadow-sm space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <CloudRain className="w-4 h-4 text-sky-400 shrink-0" />
              <span>Flood &amp; Rain Model Simulator (Maharashtra Model v2.1 + IMD Rules)</span>
            </h3>
            <p className="text-[11px] text-[#8590a0] mt-0.5">
              Test alerts using synthetic rainfall/river telemetry or live keyless Open-Meteo + GloFAS feeds.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setSimMode("simulated")}
              className={`h-8 px-3 rounded-lg text-xs font-semibold border transition inline-flex items-center gap-1.5 ${
                simMode === "simulated"
                  ? "bg-sky-600 border-sky-500 text-white"
                  : "bg-[#0b0d11] border-[#2a3039] text-slate-300 hover:bg-[#1a1e25]"
              }`}
            >
              <Cpu className="w-3.5 h-3.5" />
              Fake Data Simulator
            </button>
            <button
              type="button"
              onClick={() => setSimMode("live")}
              className={`h-8 px-3 rounded-lg text-xs font-semibold border transition inline-flex items-center gap-1.5 ${
                simMode === "live"
                  ? "bg-emerald-600 border-emerald-500 text-white"
                  : "bg-[#0b0d11] border-[#2a3039] text-slate-300 hover:bg-[#1a1e25]"
              }`}
            >
              <Radio className="w-3.5 h-3.5" />
              Live Open-Meteo API
            </button>
            <button
              type="button"
              onClick={handleStartMonsoonReplay}
              className="h-8 px-3 rounded-lg text-xs font-semibold border border-indigo-700 bg-indigo-950/60 hover:bg-indigo-900/70 text-indigo-200 transition inline-flex items-center gap-1.5"
            >
              <Play className="w-3.5 h-3.5" />
              Play 25s Monsoon Replay
            </button>
          </div>
        </div>

        {replayStatus && (
          <div className="bg-indigo-950/50 border border-indigo-800/80 px-3 py-2 rounded text-[11px] text-indigo-200">
            {replayStatus}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-start">
          {/* Controls */}
          <div className="lg:col-span-2 space-y-3 bg-[#0b0d11] border border-[#2a3039] rounded-lg p-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-[11px] font-bold text-slate-300 uppercase tracking-wider block mb-1">
                  Target District
                </label>
                <select
                  value={selectedDistrictId}
                  onChange={(e) => setSelectedDistrictId(parseInt(e.target.value))}
                  className="w-full h-9 bg-[#12151a] border border-[#2a3039] rounded-lg px-2.5 text-xs text-white font-semibold"
                >
                  {districts.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name} (#{d.id})
                    </option>
                  ))}
                </select>
              </div>

              {simMode === "simulated" && (
                <div>
                  <label className="text-[11px] font-bold text-slate-300 uppercase tracking-wider block mb-1">
                    Scenario Presets
                  </label>
                  <div className="grid grid-cols-2 gap-1.5">
                    {SIM_PRESETS.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => applyPreset(p.id)}
                        className={`h-8 px-2 rounded text-[11px] font-semibold border truncate transition ${
                          activePreset === p.id
                            ? "bg-orange-600/20 border-orange-500 text-orange-300"
                            : "bg-[#12151a] border-[#2a3039] text-slate-300 hover:bg-[#1a1e25]"
                        }`}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {simMode === "simulated" ? (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-1">
                <label className="block space-y-1">
                  <span className="text-[11px] text-slate-400">Rain 1h (mm): <strong className="text-white">{rain1h}</strong></span>
                  <input
                    type="range"
                    min={0}
                    max={150}
                    value={rain1h}
                    onChange={(e) => setRain1h(Number(e.target.value))}
                    className="w-full accent-sky-500"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[11px] text-slate-400">Rain 24h (mm): <strong className="text-white">{rain24h}</strong></span>
                  <input
                    type="range"
                    min={0}
                    max={350}
                    value={rain24h}
                    onChange={(e) => setRain24h(Number(e.target.value))}
                    className="w-full accent-sky-500"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[11px] text-slate-400">Rain 72h (mm): <strong className="text-white">{rain72h}</strong></span>
                  <input
                    type="range"
                    min={0}
                    max={600}
                    value={rain72h}
                    onChange={(e) => setRain72h(Number(e.target.value))}
                    className="w-full accent-sky-500"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[11px] text-slate-400">Humidity (%): <strong className="text-white">{humidityPct}</strong></span>
                  <input
                    type="range"
                    min={20}
                    max={100}
                    value={humidityPct}
                    onChange={(e) => setHumidityPct(Number(e.target.value))}
                    className="w-full accent-sky-500"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[11px] text-slate-400">Discharge (m3/s): <strong className="text-white">{riverDischarge}</strong></span>
                  <input
                    type="range"
                    min={0}
                    max={1500}
                    step={10}
                    value={riverDischarge}
                    onChange={(e) => setRiverDischarge(Number(e.target.value))}
                    className="w-full accent-cyan-400"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[11px] text-slate-400">24h Surge (m3/s): <strong className="text-white">{dischargeDelta}</strong></span>
                  <input
                    type="range"
                    min={0}
                    max={600}
                    step={10}
                    value={dischargeDelta}
                    onChange={(e) => setDischargeDelta(Number(e.target.value))}
                    className="w-full accent-cyan-400"
                  />
                </label>
              </div>
            ) : (
              <div className="bg-emerald-950/30 border border-emerald-800/50 rounded p-3 text-xs text-emerald-200">
                Live mode fetches current weather + past 72h precipitation from <strong>Open-Meteo</strong> and river discharge from <strong>Open-Meteo GloFAS</strong> for <strong>{selectedDistObj?.name || `District #${selectedDistrictId}`}</strong> (no API key required).
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                disabled={predicting}
                onClick={() => handleRunPrediction(false)}
                className="h-9 px-4 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5"
              >
                <Waves className="w-3.5 h-3.5" />
                <span>{predicting ? "Running Model..." : "Run Flood & Rain Prediction"}</span>
              </button>

              <button
                type="button"
                disabled={predicting}
                onClick={() => handleRunPrediction(true)}
                className="h-9 px-4 rounded-lg bg-orange-600 hover:bg-orange-500 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Predict &amp; Create Draft Alert</span>
              </button>
            </div>
          </div>

          {/* Prediction Result Card */}
          <div className="bg-[#0b0d11] border border-[#2a3039] rounded-lg p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Model Output</span>
              {mlPred && (
                <span className={`text-[10px] font-black px-2 py-0.5 rounded border uppercase ${riskBadgeClass}`}>
                  {mlPred.risk_level} RISK
                </span>
              )}
            </div>

            {!prediction ? (
              <p className="text-xs text-slate-500 py-6 text-center">
                Click <strong>Run Flood &amp; Rain Prediction</strong> to evaluate risk and generate an alert recommendation.
              </p>
            ) : (
              <div className="space-y-2.5 text-xs">
                <div className="grid grid-cols-2 gap-2">
                  <div className="bg-[#12151a] p-2 rounded border border-[#2a3039]">
                    <div className="text-[10px] text-slate-400">Calibrated Prob</div>
                    <div className="text-sm font-bold text-white">
                      {(Number(mlPred?.risk_probability || 0) * 100).toFixed(1)}%
                    </div>
                  </div>
                  <div className="bg-[#12151a] p-2 rounded border border-[#2a3039]">
                    <div className="text-[10px] text-slate-400">ML / IMD Rule</div>
                    <div className="text-xs font-bold text-sky-300">
                      {mlPred?.ml_level} / {mlPred?.rule_level}
                    </div>
                  </div>
                </div>

                <div className="text-[11px] text-slate-300 space-y-0.5">
                  <div>
                    <strong>Source:</strong> {prediction.telemetry?.source}
                  </div>
                  <div>
                    <strong>Rain:</strong> {prediction.telemetry?.rainfall_1h_mm} mm/1h · {prediction.telemetry?.rainfall_24h_mm} mm/24h · {prediction.telemetry?.rainfall_72h_mm} mm/72h
                  </div>
                  <div>
                    <strong>Model:</strong> {mlPred?.model_version} ({mlPred?.risk_basis})
                  </div>
                </div>

                {Array.isArray(mlPred?.top_drivers) && mlPred.top_drivers.length > 0 && (
                  <div className="bg-[#12151a] p-2 rounded border border-[#2a3039] space-y-1">
                    <div className="text-[10px] font-bold text-slate-400 uppercase">Top Drivers</div>
                    {mlPred.top_drivers.map((drv: any) => (
                      <div key={drv.feature} className="flex justify-between text-[11px] text-slate-300">
                        <span>{drv.feature}</span>
                        <span className="font-mono text-sky-300">{drv.value}</span>
                      </div>
                    ))}
                  </div>
                )}

                {prediction.flood_safe_shelters?.nearest_safe_hub && (
                  <div className="bg-[#12151a] p-2 rounded border border-[#2a3039] space-y-1 text-[11px]">
                    <div className="text-[10px] font-bold text-emerald-400 uppercase">Flood-Safe Shelter Filter</div>
                    <div className="text-slate-200">
                      Safe Hub: <strong>{prediction.flood_safe_shelters.nearest_safe_hub.name}</strong>
                    </div>
                    {Array.isArray(prediction.flood_safe_shelters.skipped_flooded_hubs) &&
                      prediction.flood_safe_shelters.skipped_flooded_hubs.length > 0 && (
                        <div className="text-amber-300">
                          Skipped flooded: {prediction.flood_safe_shelters.skipped_flooded_hubs.map((s: any) => s.name).join(", ")}
                        </div>
                      )}
                  </div>
                )}

                <button
                  type="button"
                  onClick={handleFillComposerFromPrediction}
                  className="w-full h-8 rounded bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold transition"
                >
                  Fill Alert Composer Below
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Existing Manual Composer + Live Citizen Preview */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
        <div className="lg:col-span-2 bg-[#12151a] border border-[#2a3039] rounded-lg p-5 shadow-sm space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="alert-title" className="text-[11px] font-bold text-slate-300 uppercase tracking-wider block">
              Alert Title *
            </label>
            <input
              id="alert-title"
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Flash Flood Warning: Rapid Inundation in Low-Lying Wards"
              className="w-full h-9 bg-[#0b0d11] border border-[#2a3039] rounded-lg px-3 text-xs text-white placeholder:text-slate-600 focus:outline-none focus:ring-1 focus:ring-orange-500 font-medium"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label htmlFor="alert-hazard" className="text-[11px] font-bold text-slate-300 uppercase tracking-wider block">
                Hazard Category *
              </label>
              <select
                id="alert-hazard"
                aria-label="Hazard Category"
                value={type}
                onChange={(e) => setType(e.target.value)}
                className="w-full h-9 bg-[#0b0d11] border border-[#2a3039] rounded-lg px-2.5 text-xs text-white"
              >
                <option value="flood">Flood / Heavy Rain</option>
                <option value="cyclone">Cyclone / Gale Wind</option>
                <option value="fire">Wildfire / Structural Fire</option>
                <option value="earthquake">Earthquake Tremor</option>
                <option value="landslide">Landslide / Rockfall</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="alert-severity" className="text-[11px] font-bold text-slate-300 uppercase tracking-wider block">
                Severity Level *
              </label>
              <select
                id="alert-severity"
                aria-label="Severity Level"
                value={severity}
                onChange={(e) => setSeverity(e.target.value)}
                className="w-full h-9 bg-[#0b0d11] border border-[#2a3039] rounded-lg px-2.5 text-xs text-white font-bold"
              >
                <option value="critical">CRITICAL (Red Alert - Immediate Danger)</option>
                <option value="high">HIGH (Orange Alert - Severe Threat)</option>
                <option value="medium">MEDIUM (Yellow Alert - Be Aware)</option>
                <option value="low">LOW (Green / Advisory)</option>
              </select>
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="alert-issuer" className="text-[11px] font-bold text-slate-300 uppercase tracking-wider block">
              Issuing Agency / Control Room *
            </label>
            <input
              id="alert-issuer"
              type="text"
              required
              value={issuer}
              onChange={(e) => setIssuer(e.target.value)}
              className="w-full h-9 bg-[#0b0d11] border border-[#2a3039] rounded-lg px-3 text-xs text-white font-medium"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="alert-district" className="text-[11px] font-bold text-slate-300 uppercase tracking-wider block">
              Targeted District Jurisdiction *
            </label>
            <select
              id="alert-district"
              aria-label="Targeted District Jurisdiction"
              value={selectedDistrictId}
              onChange={(e) => setSelectedDistrictId(parseInt(e.target.value))}
              className="w-full h-9 bg-[#0b0d11] border border-[#2a3039] rounded-lg px-2.5 text-xs text-white font-bold"
            >
              {districts.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name} (District ID #{d.id})
                </option>
              ))}
            </select>
            <span className="text-[11px] text-[#8590a0] block">
              Backend strictly enforces officer assignment (Attempting to alert outside jurisdiction returns HTTP 403).
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label htmlFor="alert-valid-from" className="text-[11px] font-bold text-slate-300 uppercase tracking-wider block">
                Valid From *
              </label>
              <input
                id="alert-valid-from"
                type="datetime-local"
                value={validFrom}
                onChange={(e) => setValidFrom(e.target.value)}
                className="w-full h-9 bg-[#0b0d11] border border-[#2a3039] rounded-lg px-2.5 text-xs text-white"
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="alert-valid-to" className="text-[11px] font-bold text-slate-300 uppercase tracking-wider block">
                Valid Until *
              </label>
              <input
                id="alert-valid-to"
                type="datetime-local"
                value={validTo}
                onChange={(e) => setValidTo(e.target.value)}
                className="w-full h-9 bg-[#0b0d11] border border-[#2a3039] rounded-lg px-2.5 text-xs text-white"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="alert-description" className="text-[11px] font-bold text-slate-300 uppercase tracking-wider block">
              Advisory Instructions &amp; Safety Protocol *
            </label>
            <textarea
              id="alert-description"
              rows={4}
              required
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="e.g. Evacuate ground floor basements. Move to designated high school shelters. Do not enter moving floodwaters."
              className="w-full bg-[#0b0d11] border border-[#2a3039] rounded-lg p-3 text-xs text-slate-200 placeholder:text-slate-600 focus:outline-none focus:ring-1 focus:ring-orange-500 leading-relaxed"
            />
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 pt-2">
            <button
              type="button"
              disabled={submitting}
              onClick={() => handleSubmitAlert(false)}
              className="flex-1 h-10 bg-red-600 hover:bg-red-500 disabled:opacity-50 text-white font-bold px-4 rounded-lg text-xs transition shadow-sm inline-flex items-center justify-center gap-1.5"
            >
              <Send className="w-3.5 h-3.5 shrink-0" />
              <span>{submitting ? "Publishing..." : "Publish Bulletin Immediately"}</span>
            </button>

            <button
              type="button"
              disabled={submitting}
              onClick={() => handleSubmitAlert(true)}
              className="h-10 bg-[#1a1e25] hover:bg-slate-700 border border-[#2a3039] text-slate-200 font-semibold px-4 rounded-lg text-xs transition whitespace-nowrap"
            >
              Save as Draft
            </button>
          </div>
        </div>

        {/* Live Citizen Preview Card */}
        <div className="space-y-3 lg:sticky lg:top-24">
          <h3 className="text-xs font-bold text-slate-300 uppercase tracking-wider flex items-center gap-1.5">
            <Eye className="w-4 h-4 text-indigo-400 shrink-0" />
            <span>Citizen Preview</span>
          </h3>

          <div className="bg-[#12151a] border border-[#2a3039] rounded-lg p-5 shadow-lg space-y-3">
            <div className="flex items-center justify-between">
              <span className={`text-[10px] font-black px-2 py-0.5 rounded uppercase border ${
                severity === "critical"
                  ? "bg-red-700 text-white border-red-800"
                  : severity === "high"
                  ? "bg-orange-700 text-white border-orange-800"
                  : "bg-yellow-500 text-slate-950 border-yellow-600 font-bold"
              }`}>
                {severity} ALERT
              </span>
              <span className="text-[10px] text-slate-400">
                {isOfficial ? "Govt Warning" : "Platform Exercise"}
              </span>
            </div>

            <h4 className="font-bold text-sm text-white">
              {title || "Untitled Warning Bulletin"}
            </h4>

            <p className="text-xs text-slate-300 leading-relaxed line-clamp-4">
              {description || "No advisory instructions entered yet. The instructions you compose will appear here on citizen mobile screens."}
            </p>

            <div className="bg-slate-950 p-2.5 rounded border border-slate-800 text-[11px] text-slate-400 space-y-1">
              <p>
                <strong>Issuer:</strong> {issuer}
              </p>
              <p>
                <strong>Target District:</strong> {selectedDistObj?.name || `District #${selectedDistrictId}`}
              </p>
              <p>
                <strong>Valid:</strong> {new Date(validFrom).toLocaleTimeString()} - {new Date(validTo).toLocaleTimeString()}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Draft & Active Alerts Lifecycle Table */}
      <div className="bg-[#12151a] border border-[#2a3039] rounded-lg p-5 shadow-sm space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold text-white">Draft &amp; Active Alerts Lifecycle</h3>
            <p className="text-[11px] text-[#8590a0]">
              Issue model-generated drafts to citizens or cancel/expire active bulletins.
            </p>
          </div>
          <button
            type="button"
            onClick={loadAlerts}
            className="h-8 px-3 rounded-lg bg-[#0b0d11] hover:bg-[#1a1e25] border border-[#2a3039] text-xs text-slate-200 inline-flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingAlerts ? "animate-spin" : ""}`} />
            Refresh
          </button>
        </div>

        {alertsList.length === 0 ? (
          <div className="text-xs text-slate-500 py-6 text-center border border-dashed border-[#2a3039] rounded-lg">
            No alerts yet. Run the Flood &amp; Rain Simulator above or publish a bulletin.
          </div>
        ) : (
          <div className="space-y-2">
            {alertsList.slice(0, 12).map((a) => (
              <div
                key={a.id}
                className="bg-[#0b0d11] border border-[#2a3039] rounded-lg p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[10px] font-mono text-slate-400">#{a.id}</span>
                    <span className={`text-[10px] font-bold uppercase px-1.5 py-0.5 rounded ${
                      a.status === "active"
                        ? "bg-emerald-900/70 text-emerald-200"
                        : a.status === "draft"
                        ? "bg-amber-900/70 text-amber-200"
                        : "bg-slate-800 text-slate-400"
                    }`}>
                      {a.status}
                    </span>
                    <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-slate-800 text-slate-200">
                      {a.severity}
                    </span>
                    <span className="text-[10px] text-slate-400">
                      {a.is_official ? "Official" : "Simulated Exercise"}
                    </span>
                  </div>
                  <div className="text-xs font-bold text-white truncate">{a.title}</div>
                  <div className="text-[11px] text-slate-400 line-clamp-2">{a.description}</div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {a.status === "draft" && (
                    <button
                      type="button"
                      onClick={() => handleAlertAction(a.id, "issue")}
                      className="h-8 px-3 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-1"
                    >
                      <Send className="w-3 h-3" />
                      Issue Live
                    </button>
                  )}
                  {a.status === "active" && (
                    <>
                      <button
                        type="button"
                        onClick={() => handleAlertAction(a.id, "expire")}
                        className="h-8 px-2.5 rounded bg-[#1a1e25] hover:bg-slate-700 border border-[#2a3039] text-slate-200 text-xs inline-flex items-center gap-1"
                      >
                        <Clock className="w-3 h-3" />
                        Expire
                      </button>
                      <button
                        type="button"
                        onClick={() => handleAlertAction(a.id, "cancel")}
                        className="h-8 px-2.5 rounded bg-red-950/70 hover:bg-red-900/70 border border-red-800 text-red-200 text-xs inline-flex items-center gap-1"
                      >
                        <XCircle className="w-3 h-3" />
                        Cancel
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
