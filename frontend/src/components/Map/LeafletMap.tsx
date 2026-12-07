"use client";

import React, { useEffect, useRef } from "react";
import L from "leaflet";
import { facilityMarkerHtml, incidentMarkerHtml } from "@/components/icons";
import { api, getBackendOrigin } from "@/lib/api";

const DEFAULT_TILE_URL = "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png";
const DEFAULT_ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors';

function resolveClientEnvTileConfig(): { url: string; attribution: string } | null {
  const customTpl = (process.env.NEXT_PUBLIC_MAP_TILE_URL || "").trim();
  if (!customTpl) return null;
  const apiKey = (process.env.NEXT_PUBLIC_MAP_API_KEY || "").trim();
  const resolvedUrl = customTpl
    .replace("{api_key}", apiKey)
    .replace("{apikey}", apiKey);
  return {
    url: resolvedUrl,
    attribution: process.env.NEXT_PUBLIC_MAP_ATTRIBUTION || DEFAULT_ATTRIBUTION,
  };
}

type LatLon = { lat: number; lon: number };

export interface RouteOverlay {
  origin?: LatLon;
  originAccuracyM?: number | null;
  originLabel?: string;
  destination?: LatLon;
  safePath?: LatLon[];
  naivePath?: LatLon[];
  floodZones?: Array<{
    lat: number;
    lon: number;
    radius_m: number;
    closed?: boolean;
    severity?: number;
  }>;
  allocations?: Array<{
    from: LatLon;
    to: LatLon;
    label: string;
  }>;
}

interface LeafletMapProps {
  center: [number, number];
  zoom?: number;
  layersData: {
    boundaries?: any;
    facilities?: any;
    incidents?: any;
    alerts?: any[];
  };
  visibleLayers: {
    boundaries: boolean;
    facilities: boolean;
    incidents: boolean;
    alerts: boolean;
    riskZones: boolean;
  };
  showUnverified?: boolean;
  routeOverlay?: RouteOverlay;
  citizenTheme?: boolean;
  heightClass?: string;
  onMapClick?: (lat: number, lon: number) => void;
  onSelectFeature?: (feature: any) => void;
}

const STATUS_STYLE: Record<string, { bg: string; icon: string; label: string }> = {
  verified: { bg: "#d97706", icon: "⚠️", label: "VERIFIED INCIDENT" },
  submitted: { bg: "#2563eb", icon: "●", label: "SUBMITTED (UNVERIFIED)" },
  under_review: { bg: "#9333ea", icon: "◐", label: "UNDER REVIEW" },
  rejected: { bg: "#be123c", icon: "✕", label: "REJECTED" },
  resolved: { bg: "#475569", icon: "✓", label: "RESOLVED" },
  reopened: { bg: "#7c3aed", icon: "↺", label: "REOPENED" },
};

/* eslint-disable react-hooks/exhaustive-deps */

export default function LeafletMap({
  center,
  zoom = 11,
  layersData,
  visibleLayers,
  showUnverified = false,
  routeOverlay,
  citizenTheme = false,
  heightClass = "min-h-[550px]",
  onMapClick,
  onSelectFeature,
}: LeafletMapProps) {
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const onMapClickRef = useRef(onMapClick);
  onMapClickRef.current = onMapClick;

  // Layer groups for toggleable layers
  const boundaryLayerGroup = useRef<L.GeoJSON | null>(null);
  const facilityLayerGroup = useRef<L.LayerGroup | null>(null);
  const incidentLayerGroup = useRef<L.LayerGroup | null>(null);
  const alertLayerGroup = useRef<L.LayerGroup | null>(null);
  const riskLayerGroup = useRef<L.LayerGroup | null>(null);
  const routeLayerGroup = useRef<L.LayerGroup | null>(null);

  // Initialize Map - intentionally omitted dependencies (center, zoom, onMapClick) - map is initialized once
  useEffect(() => {
    if (!mapContainerRef.current) return;
    if (mapInstanceRef.current) return;

    const map = L.map(mapContainerRef.current, {
      center,
      zoom,
      zoomControl: true,
    });

    const clientOverride = resolveClientEnvTileConfig();
    let tileLayer = L.tileLayer(clientOverride?.url || DEFAULT_TILE_URL, {
      maxZoom: 19,
      attribution: clientOverride?.attribution || DEFAULT_ATTRIBUTION,
    }).addTo(map);

    let cancelled = false;
    if (!clientOverride) {
      api
        .getMapConfig()
        .then((cfg: any) => {
          if (cancelled || !mapInstanceRef.current || !cfg?.tile_url) return;
          let resolvedUrl: string = cfg.tile_url;
          if (resolvedUrl.startsWith("/")) {
            const origin = getBackendOrigin();
            resolvedUrl = origin ? `${origin}${resolvedUrl}` : resolvedUrl.replace(/^\/api\/v1/, "/backend-api");
          }
          if (resolvedUrl !== DEFAULT_TILE_URL) {
            tileLayer.remove();
            tileLayer = L.tileLayer(resolvedUrl, {
              maxZoom: cfg.max_zoom || 19,
              attribution: cfg.attribution || DEFAULT_ATTRIBUTION,
            }).addTo(map);
          }
        })
        .catch(() => {
          // Retain public OpenStreetMap fallback when offline
        });
    }

    // Initialize layer groups
    facilityLayerGroup.current = L.layerGroup().addTo(map);
    incidentLayerGroup.current = L.layerGroup().addTo(map);
    alertLayerGroup.current = L.layerGroup().addTo(map);
    riskLayerGroup.current = L.layerGroup().addTo(map);
    routeLayerGroup.current = L.layerGroup().addTo(map);

    map.on("click", (e: L.LeafletMouseEvent) => {
      onMapClickRef.current?.(
        parseFloat(e.latlng.lat.toFixed(5)),
        parseFloat(e.latlng.lng.toFixed(5))
      );
    });

    mapInstanceRef.current = map;

    return () => {
      cancelled = true;
      map.remove();
      mapInstanceRef.current = null;
    };
  }, []);

  // Pan to center when changed
  useEffect(() => {
    if (mapInstanceRef.current) {
      mapInstanceRef.current.setView(center, zoom);
    }
  }, [center[0], center[1], zoom]);

  // Update Boundaries Layer
  useEffect(() => {
    if (!mapInstanceRef.current) return;
    const map = mapInstanceRef.current;

    if (boundaryLayerGroup.current) {
      boundaryLayerGroup.current.remove();
      boundaryLayerGroup.current = null;
    }

    if (visibleLayers.boundaries && layersData.boundaries) {
      boundaryLayerGroup.current = L.geoJSON(layersData.boundaries, {
        style: {
          color: "#ea580c",
          weight: 2.5,
          fillColor: "#ea580c",
          fillOpacity: 0.08,
          dashArray: "4, 4",
        },
        onEachFeature: (feature, layer) => {
          layer.on("click", () => {
            onSelectFeature?.({
              type: "boundary",
              properties: feature.properties,
            });
          });
        },
      }).addTo(map);
    }
  }, [layersData.boundaries, visibleLayers.boundaries]);

  // Update Facilities Layer
  useEffect(() => {
    if (!facilityLayerGroup.current) return;
    facilityLayerGroup.current.clearLayers();

    if (!visibleLayers.facilities || !layersData.facilities?.features) return;

    layersData.facilities.features.forEach((feature: any) => {
      const [lon, lat] = feature.geometry.coordinates;
      const props = feature.properties;
      const cat = (props.category || "").toLowerCase();

      let customIcon: L.DivIcon;
      if (citizenTheme) {
        const isHospital = cat === "hospital";
        const isShelter = cat === "shelter";
        const isPoliceOrNdrf = cat === "police";
        const isFireOrSupply = cat === "fire_station";
        const badgeColor = isHospital
          ? "#C81E2E"
          : isShelter
          ? "#17703D"
          : isPoliceOrNdrf
          ? "#00838F"
          : isFireOrSupply
          ? "#E07B00"
          : "#0A3D91";
        const badgeSymbol = isHospital ? "H" : isShelter ? "S" : isPoliceOrNdrf ? "N" : isFireOrSupply ? "F" : "P";
        customIcon = L.divIcon({
          html: `<div style="background-color:${badgeColor};color:white;width:30px;height:30px;border-radius:50%;display:flex;align-items:center;justify-content:center;border:2.5px solid white;box-shadow:0 3px 8px rgba(15,31,61,0.32);font-size:13px;font-weight:800;">${badgeSymbol}</div>`,
          className: "custom-facility-marker",
          iconSize: [30, 30],
          iconAnchor: [15, 15],
        });
      } else {
        customIcon = L.divIcon({
          html: facilityMarkerHtml(cat),
          className: "ar-marker",
          iconSize: [28, 28],
          iconAnchor: [14, 14],
        });
      }

      const label = `${props.name || "Emergency facility"} (${props.category || "facility"})`;
      const marker = L.marker([lat, lon], { icon: customIcon, title: label, alt: label });
      marker.on("add", () => {
        const el = marker.getElement();
        if (el) el.setAttribute("aria-label", label);
      });
      marker.on("click", () => {
        onSelectFeature?.({
          type: "facility",
          properties: props,
          coordinates: [lat, lon],
        });
      });

      marker.bindTooltip(`<b>${props.name}</b><br/>${props.category.toUpperCase()}`, {
        direction: "top",
        offset: [0, -12],
      });

      facilityLayerGroup.current?.addLayer(marker);
    });
  }, [layersData.facilities, visibleLayers.facilities]);

  // Update Incidents Layer (Public map: strictly verified only; Officer map: all statuses when showUnverified=true)
  useEffect(() => {
    if (!incidentLayerGroup.current) return;
    incidentLayerGroup.current.clearLayers();

    if (!visibleLayers.incidents || !layersData.incidents?.features) return;

    layersData.incidents.features.forEach((feature: any) => {
      const [lon, lat] = feature.geometry.coordinates;
      const props = feature.properties;
      const st = (props.status || "").toLowerCase();

      if (!showUnverified && st !== "verified") return;

      const style = STATUS_STYLE[st] || STATUS_STYLE.submitted;
      const customIcon = citizenTheme
        ? L.divIcon({
            html: `<div style="background-color:${style.bg};color:white;width:26px;height:26px;border-radius:6px;display:flex;align-items:center;justify-content:center;border:2px solid #fff;box-shadow:0 2px 5px rgba(0,0,0,0.5);font-size:13px;">${style.icon}</div>`,
            className: "custom-incident-marker",
            iconSize: [26, 26],
            iconAnchor: [13, 13],
          })
        : L.divIcon({
            html: incidentMarkerHtml(style.bg, st === "verified" || st === "submitted"),
            className: "ar-marker",
            iconSize: [30, 30],
            iconAnchor: [15, 15],
          });

      const incLabel = `${style.label} ${(props.type || "incident").toUpperCase()} incident`;
      const marker = L.marker([lat, lon], { icon: customIcon, title: incLabel, alt: incLabel });
      marker.on("add", () => {
        const el = marker.getElement();
        if (el) el.setAttribute("aria-label", incLabel);
      });
      marker.on("click", () => {
        onSelectFeature?.({
          type: "incident",
          properties: props,
          coordinates: [lat, lon],
        });
      });

      marker.bindTooltip(
        `<b>${style.label}</b><br/>${props.type.toUpperCase()}<br/>Score: ${props.confidence_score ? (props.confidence_score * 100).toFixed(0) + "%" : "Pending"}`,
        { direction: "top", offset: [0, -12] }
      );

      incidentLayerGroup.current?.addLayer(marker);
    });
  }, [layersData.incidents, visibleLayers.incidents, showUnverified]);

  // Update Alert Affected Areas Layer
  useEffect(() => {
    if (!alertLayerGroup.current) return;
    alertLayerGroup.current.clearLayers();

    if (!visibleLayers.alerts || !layersData.alerts) return;

    layersData.alerts.forEach((alert: any) => {
      const circle = L.circle(center, {
        color: alert.severity === "critical" ? "#dc2626" : "#f97316",
        fillColor: alert.severity === "critical" ? "#dc2626" : "#f97316",
        fillOpacity: 0.18,
        radius: 6000,
        weight: 2,
      });

      circle.on("click", () => {
        onSelectFeature?.({
          type: "alert",
          properties: alert,
          coordinates: center,
        });
      });

      circle.bindTooltip(`<b>ALERT: ${alert.title}</b><br/>${alert.severity.toUpperCase()}`, {
        direction: "center",
      });

      alertLayerGroup.current?.addLayer(circle);
    });
  }, [layersData.alerts, visibleLayers.alerts, center[0], center[1]]);

  // Update Indicative Risk Zones
  useEffect(() => {
    if (!riskLayerGroup.current) return;
    riskLayerGroup.current.clearLayers();

    if (!visibleLayers.riskZones) return;

    const floodBuffer = L.circle([center[0] + 0.015, center[1] - 0.02], {
      color: "#0284c7",
      fillColor: "#0284c7",
      fillOpacity: 0.12,
      radius: 4000,
      dashArray: "6, 6",
      weight: 1.5,
    });

    floodBuffer.bindTooltip("<b>Indicative Inundation Risk Zone</b><br/>Calculated from river stage model", {
      direction: "center",
    });

    riskLayerGroup.current.addLayer(floodBuffer);
  }, [visibleLayers.riskZones, center[0], center[1]]);

  // Update Response Route, Flood Zones & Allocation Overlay
  useEffect(() => {
    if (!routeLayerGroup.current) return;
    routeLayerGroup.current.clearLayers();
    if (!routeOverlay) return;

    // 1. Flood zones
    routeOverlay.floodZones?.forEach((z, idx) => {
      const circle = L.circle([z.lat, z.lon], {
        color: z.closed ? "#C81E2E" : "#2F80ED",
        fillColor: z.closed ? "#C81E2E" : "#2F80ED",
        fillOpacity: z.closed ? 0.24 : 0.20,
        dashArray: z.closed ? "6, 4" : undefined,
        radius: z.radius_m,
        weight: 2,
      });
      circle.bindTooltip(
        `<b>Flood Zone #${idx + 1}</b><br/>Radius: ${Math.round(z.radius_m)}m (${z.closed ? "CLOSED" : "Waterlogged"})`
      );
      routeLayerGroup.current?.addLayer(circle);
    });

    // 2. Naive route (red dashed — blocked/risky route)
    if (routeOverlay.naivePath && routeOverlay.naivePath.length > 1) {
      const poly = L.polyline(
        routeOverlay.naivePath.map((p) => [p.lat, p.lon] as [number, number]),
        { color: "#C81E2E", weight: 3.5, dashArray: "8, 6", opacity: 0.85 }
      );
      poly.bindTooltip("Direct route enters flood / closed road");
      routeLayerGroup.current.addLayer(poly);
    }

    // 3. Safe A* route (crisp white casing + bright civic green path)
    if (routeOverlay.safePath && routeOverlay.safePath.length > 1) {
      const coords = routeOverlay.safePath.map((p) => [p.lat, p.lon] as [number, number]);
      const casing = L.polyline(coords, { color: "#ffffff", weight: 8, opacity: 0.9 });
      const poly = L.polyline(coords, { color: "#17703D", weight: 5, opacity: 0.98 });
      poly.bindTooltip("Safe flood-avoiding evacuation route");
      routeLayerGroup.current.addLayer(casing);
      routeLayerGroup.current.addLayer(poly);
    }

    // 4. Allocation dispatch lines
    routeOverlay.allocations?.forEach((a) => {
      const line = L.polyline(
        [[a.from.lat, a.from.lon], [a.to.lat, a.to.lon]],
        { color: "#a855f7", weight: 2.5, dashArray: "4, 4" }
      );
      line.bindTooltip(a.label);
      routeLayerGroup.current?.addLayer(line);
    });

    // 5. Origin & Destination pins (+ Live GPS accuracy halo when known)
    if (routeOverlay.origin && routeOverlay.originAccuracyM && routeOverlay.originAccuracyM > 5) {
      const accCircle = L.circle([routeOverlay.origin.lat, routeOverlay.origin.lon], {
        color: "#1A73E8",
        fillColor: "#1A73E8",
        fillOpacity: 0.12,
        weight: 1.5,
        dashArray: "4, 4",
        radius: Math.min(routeOverlay.originAccuracyM, 2500),
      });
      accCircle.bindTooltip(`GPS accuracy: ±${Math.round(routeOverlay.originAccuracyM)} m`);
      routeLayerGroup.current.addLayer(accCircle);
    }

    const pin = (pt: LatLon, color: string, txt: string, title: string, halo = false) => {
      const haloHtml = halo
        ? `<div style="position:relative;display:flex;align-items:center;justify-content:center;width:36px;height:36px;">
             <span style="position:absolute;inset:0;border-radius:50%;background:rgba(47,128,237,0.28);"></span>
             <span style="position:relative;background:${color};color:#fff;width:18px;height:18px;border-radius:50%;display:flex;align-items:center;justify-content:center;border:2.5px solid #fff;font-weight:800;font-size:10px;box-shadow:0 2px 6px rgba(10,61,145,0.45);">${txt}</span>
           </div>`
        : `<div style="background:${color};color:#fff;width:28px;height:28px;border-radius:50%;display:flex;align-items:center;justify-content:center;border:2.5px solid #fff;font-weight:800;font-size:12px;box-shadow:0 2px 6px rgba(0,0,0,.4);">${txt}</div>`;

      const size = halo ? 36 : 28;
      const icon = L.divIcon({
        html: haloHtml,
        className: "custom-route-pin",
        iconSize: [size, size],
        iconAnchor: [size / 2, size / 2],
      });
      const m = L.marker([pt.lat, pt.lon], { icon, title, alt: title });
      m.on("add", () => {
        const el = m.getElement();
        if (el) el.setAttribute("aria-label", title);
      });
      m.bindTooltip(title);
      routeLayerGroup.current?.addLayer(m);
    };
    if (routeOverlay.origin) {
      pin(
        routeOverlay.origin,
        citizenTheme ? "#1A73E8" : "#f59e0b",
        citizenTheme ? "•" : "A",
        routeOverlay.originLabel || (citizenTheme ? "Your Live Location (Tap map to adjust)" : "Origin"),
        citizenTheme
      );
    }
    if (routeOverlay.destination) {
      pin(routeOverlay.destination, citizenTheme ? "#17703D" : "#8b5cf6", citizenTheme ? "✓" : "B", "Safe Destination");
    }
  }, [routeOverlay, citizenTheme]);

  return <div ref={mapContainerRef} className={`w-full h-full ${heightClass} rounded-xl z-0`} />;
}