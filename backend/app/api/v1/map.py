from typing import Dict, Any, List, Optional, Tuple
from fastapi import APIRouter, Depends, HTTPException, Query, Response
import httpx
from pydantic import BaseModel, Field
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select

from app.core.config import settings
from app.db.session import get_db
from app.models.geography import District, Facility
from app.models.report import CitizenReport, ReportStatus
from app.response.geo_utils import haversine_m
from app.response.routing import FloodZone, build_grid_graph, find_evacuation_route, safest_route
from app.services.overview_service import overview_service

router = APIRouter(prefix="/map", tags=["Map Data & GeoJSON Layers"])

DEFAULT_OSM_URL = "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
MAP_PROVIDER_TEMPLATES: Dict[str, Tuple[str, str]] = {
    "osm": (
        DEFAULT_OSM_URL,
        '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors',
    ),
    "carto_light": (
        "https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}.png",
        '&copy; OpenStreetMap &copy; CARTO',
    ),
    "carto_dark": (
        "https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}.png",
        '&copy; OpenStreetMap &copy; CARTO',
    ),
    "maptiler": (
        "https://api.maptiler.com/maps/streets-v2/{z}/{x}/{y}.png?key={api_key}",
        '&copy; MapTiler &copy; OpenStreetMap contributors',
    ),
    "geoapify": (
        "https://maps.geoapify.com/v1/tile/osm-carto/{z}/{x}/{y}.png?apiKey={api_key}",
        '&copy; Geoapify &copy; OpenStreetMap contributors',
    ),
    "mapbox": (
        "https://api.mapbox.com/styles/v1/mapbox/streets-v12/tiles/{z}/{x}/{y}?access_token={api_key}",
        '&copy; Mapbox &copy; OpenStreetMap',
    ),
    "thunderforest": (
        "https://{s}.tile.thunderforest.com/transport/{z}/{x}/{y}.png?apikey={api_key}",
        '&copy; Thunderforest &copy; OpenStreetMap contributors',
    ),
}


def _resolve_tile_provider() -> Tuple[str, str, str, bool]:
    """Return (provider, upstream_template, attribution, requires_key)."""
    provider = (settings.MAP_PROVIDER or "osm").strip().lower()
    custom_url = (settings.MAP_TILE_URL or "").strip()

    if provider == "custom" and custom_url:
        template = custom_url
        attrib = settings.MAP_ATTRIBUTION
    elif custom_url and custom_url != DEFAULT_OSM_URL:
        template = custom_url
        attrib = settings.MAP_ATTRIBUTION
    else:
        template, attrib = MAP_PROVIDER_TEMPLATES.get(provider, MAP_PROVIDER_TEMPLATES["osm"])
        if settings.MAP_ATTRIBUTION and provider == "osm":
            attrib = settings.MAP_ATTRIBUTION

    requires_key = "{api_key}" in template
    if requires_key and not settings.MAP_API_KEY:
        template, attrib = MAP_PROVIDER_TEMPLATES["osm"]
        return "osm", template, attrib, False
    return provider, template, attrib, requires_key

TRAVEL_SPEEDS_KMH: Dict[str, float] = {
    "walk": 4.5,
    "tractor": 18.0,
    "car": 30.0,
    "boat": 12.0,
}

HORIZON_HOURS_STEPS: Tuple[int, ...] = (0, 6, 12, 24)


class CitizenSafeRouteRequest(BaseModel):
    district_id: int
    origin_lat: Optional[float] = Field(None, ge=-90, le=90)
    origin_lon: Optional[float] = Field(None, ge=-180, le=180)
    target_facility_id: Optional[int] = None
    target_lat: Optional[float] = Field(None, ge=-90, le=90)
    target_lon: Optional[float] = Field(None, ge=-180, le=180)
    target_name: Optional[str] = None
    target_category: Optional[str] = None
    target_contact_number: Optional[str] = None
    category: Optional[str] = Field("shelter", description="shelter, hospital, police, fire_station, or all")
    travel_mode: str = Field("walk", description="walk, tractor, car, or boat")
    preference: str = Field("safest", description="safest or fastest")
    horizon_hours: int = Field(0, ge=0, le=24)


async def _build_district_flood_context(
    db: AsyncSession,
    district_id: int,
    horizon_hours: int = 0,
) -> Tuple[Dict[str, Any], List[Dict[str, Any]], List[FloodZone], int, str, int, str]:
    """Build baseline + time-travel flood zones for a district from verified reports and overview risk."""
    overview = await overview_service.get_district_overview(db=db, district_id=district_id)
    district_info = overview["district"]
    c_lat, c_lon = district_info["center"]

    r_res = await db.execute(
        select(CitizenReport)
        .filter(
            CitizenReport.district_id == district_id,
            CitizenReport.status == ReportStatus.VERIFIED,
        )
        .order_by(CitizenReport.created_at.desc())
        .limit(20)
    )
    reports = r_res.scalars().all()

    base_zones: List[Dict[str, Any]] = []
    for rep in reports:
        rtype = (rep.type or "").lower()
        if any(k in rtype for k in ("flood", "water", "rain", "landslide", "road", "drain", "storm")):
            sev = 0.88 if any(k in rtype for k in ("flood", "landslide", "road")) else 0.72
            base_zones.append({
                "lat": float(rep.latitude),
                "lon": float(rep.longitude),
                "radius_m": 440.0,
                "severity": sev,
                "closed": sev >= 0.8,
                "label": f"Verified {rep.type.replace('_', ' ')}",
                "source": "verified_incident",
            })

    base_score = int(overview.get("risk_estimates", {}).get("calculated_score") or 25)

    # Provide an indicative low-lying flood zone along district drainage corridor when none reported yet
    if not base_zones:
        init_sev = min(0.92, max(0.62, base_score / 100.0))
        base_zones.append({
            "lat": round(c_lat + 0.006, 5),
            "lon": round(c_lon - 0.005, 5),
            "radius_m": 420.0,
            "severity": init_sev,
            "closed": init_sev >= 0.75 or horizon_hours >= 6,
            "label": "Low-lying drainage corridor",
            "source": "indicative_hazard_zone",
        })

    if horizon_hours >= 12:
        base_zones.append({
            "lat": round(c_lat + 0.012, 5),
            "lon": round(c_lon + 0.010, 5),
            "radius_m": 410.0,
            "severity": 0.80 if horizon_hours == 12 else 0.92,
            "closed": True,
            "label": "Secondary low-lying access road",
            "source": "projected_scenario",
        })

    horizon_factor = 1.0 + (horizon_hours / 24.0) * 0.65
    grow = horizon_factor ** 0.7

    zone_dicts: List[Dict[str, Any]] = []
    flood_zones: List[FloodZone] = []
    for z in base_zones:
        radius_m = round(z["radius_m"] * grow, 1)
        severity = round(min(1.0, z["severity"] + (horizon_hours / 24.0) * 0.16), 2)
        closed = bool(z["closed"] or severity >= 0.80)
        entry = {
            **z,
            "radius_m": radius_m,
            "severity": severity,
            "closed": closed,
        }
        zone_dicts.append(entry)
        flood_zones.append(FloodZone(entry["lat"], entry["lon"], radius_m, severity, closed))

    projected_score = min(100, int(round(base_score * horizon_factor)))
    if projected_score >= 85:
        projected_level = "critical"
    elif projected_score >= 65:
        projected_level = "high"
    elif projected_score >= 38:
        projected_level = "moderate"
    else:
        projected_level = "low"

    confidence_label = "High" if horizon_hours <= 6 else ("Moderate" if horizon_hours <= 12 else "Indicative")
    roads_at_risk_count = sum(1 for z in flood_zones if z.closed or z.severity >= 0.75)

    return overview, zone_dicts, flood_zones, projected_score, projected_level, roads_at_risk_count, confidence_label


@router.get("/layers")
async def get_map_layers(
    district_id: Optional[int] = Query(None, description="Optional district filter"),
    db: AsyncSession = Depends(get_db),
) -> Dict[str, Any]:
    """
    Returns unified GeoJSON FeatureCollections for Leaflet map views:
    - boundaries: Administrative district polygons
    - facilities: Critical infrastructure (hospitals, shelters, police, fire stations)
    - incidents: VERIFIED citizen reports only.
    
    CRITICAL SECURITY & PUBLICATION RULE:
    Public map endpoints strictly exclude unverified or rejected incident reports.
    """
    # 1. District boundaries
    d_q = select(District)
    if district_id:
        d_q = d_q.filter(District.id == district_id)
    d_res = await db.execute(d_q)
    districts = d_res.scalars().all()
    boundary_features = []
    for d in districts:
        if d.boundary_geojson:
            boundary_features.append({
                "type": "Feature",
                "id": d.id,
                "properties": {
                    "id": d.id,
                    "name": d.name,
                    "code": d.code,
                    "center": [d.center_lat, d.center_lon],
                },
                "geometry": d.boundary_geojson,
            })

    # 2. Facilities
    f_q = select(Facility)
    if district_id:
        f_q = f_q.filter(Facility.district_id == district_id)
    f_res = await db.execute(f_q)
    facilities = f_res.scalars().all()
    facility_features = []
    for f in facilities:
        facility_features.append({
            "type": "Feature",
            "id": f.id,
            "properties": {
                "name": f.name,
                "category": f.category,
                "district_id": f.district_id,
                "contact_number": f.contact_number,
                "capacity": f.capacity,
                "details": f.details,
            },
            "geometry": {
                "type": "Point",
                "coordinates": [f.longitude, f.latitude],
            },
        })

    # 3. Public Incidents (STRICTLY VERIFIED ONLY)
    r_q = select(CitizenReport).filter(CitizenReport.status == ReportStatus.VERIFIED).limit(200)
    if district_id:
        r_q = r_q.filter(CitizenReport.district_id == district_id)
    r_res = await db.execute(r_q)
    reports = r_res.scalars().all()
    report_features = []
    for r in reports:
        report_features.append({
            "type": "Feature",
            "id": r.id,
            "properties": {
                "id": r.id,
                "type": r.type,
                "description": r.description,
                "status": r.status,
                "confidence_score": r.confidence_score,
                "created_at": r.created_at.isoformat() if r.created_at else None,
            },
            "geometry": {
                "type": "Point",
                "coordinates": [r.longitude, r.latitude],
            },
        })

    return {
        "boundaries": {"type": "FeatureCollection", "features": boundary_features},
        "facilities": {"type": "FeatureCollection", "features": facility_features},
        "incidents": {"type": "FeatureCollection", "features": report_features},
    }


@router.get("/forecast")
async def get_hazard_time_travel(
    district_id: int = Query(..., description="Target district ID"),
    horizon_hours: int = Query(0, ge=0, le=24, description="Forecast horizon in hours (0, 6, 12, 24)"),
    db: AsyncSession = Depends(get_db),
) -> Dict[str, Any]:
    """
    Read-only Citizen Hazard Time-Travel view (+0h, +6h, +12h, +24h):
    Projects flood inundation footprint growth and likely road closures for preparedness.
    """
    overview, zone_dicts, _, projected_score, projected_level, roads_at_risk, confidence_label = (
        await _build_district_flood_context(db, district_id, horizon_hours)
    )

    timeline = []
    for hrs in HORIZON_HOURS_STEPS:
        _, hz_dicts, _, h_score, h_level, h_roads, h_conf = await _build_district_flood_context(
            db, district_id, hrs
        )
        timeline.append({
            "horizon_hours": hrs,
            "projected_risk_score": h_score,
            "projected_risk_level": h_level,
            "roads_at_risk_count": h_roads,
            "zones_count": len(hz_dicts),
            "confidence_label": h_conf,
        })

    return {
        "district": overview["district"],
        "horizon_hours": horizon_hours,
        "projected_risk_score": projected_score,
        "projected_risk_level": projected_level,
        "roads_at_risk_count": roads_at_risk,
        "confidence_label": confidence_label,
        "flood_zones": zone_dicts,
        "timeline": timeline,
        "is_indicative": True,
        "disclaimer": "Indicative hazard projection for route planning; follow local district authority orders.",
    }


@router.post("/safe-route")
async def get_citizen_safe_route(
    req: CitizenSafeRouteRequest,
    db: AsyncSession = Depends(get_db),
) -> Dict[str, Any]:
    """
    Public read-only flood-aware safe evacuation routing for Citizens.
    Evaluates walkable/drivable/boat paths using A* while avoiding active flood zones.
    """
    overview, zone_dicts, flood_zones, projected_score, projected_level, base_roads_at_risk, confidence_label = (
        await _build_district_flood_context(db, req.district_id, req.horizon_hours)
    )
    c_lat, c_lon = overview["district"]["center"]

    f_res = await db.execute(select(Facility).filter(Facility.district_id == req.district_id))
    all_facilities = [
        {
            "id": f.id,
            "name": f.name,
            "category": f.category,
            "latitude": f.latitude,
            "longitude": f.longitude,
            "capacity": f.capacity,
            "contact_number": f.contact_number,
        }
        for f in f_res.scalars().all()
    ]
    custom_target = (
        {
            "id": req.target_facility_id or 0,
            "name": req.target_name or "Selected Emergency Station",
            "category": req.target_category or req.category or "shelter",
            "latitude": float(req.target_lat),
            "longitude": float(req.target_lon),
            "capacity": None,
            "contact_number": req.target_contact_number or "112",
        }
        if req.target_lat is not None and req.target_lon is not None
        else None
    )

    if not all_facilities and custom_target is None:
        return {
            "found": False,
            "district_id": req.district_id,
            "reason": "No registered emergency facilities found in this district.",
            "flood_zones": zone_dicts,
            "is_indicative": True,
        }

    # Resolve origin (preserve exact GPS origin when routing directly to custom target or inside district envelope)
    origin_adjusted = False
    if req.origin_lat is not None and req.origin_lon is not None:
        if custom_target is not None or (abs(req.origin_lat - c_lat) <= 0.35 and abs(req.origin_lon - c_lon) <= 0.35):
            origin = (req.origin_lat, req.origin_lon)
        else:
            origin = (round(c_lat - 0.012, 5), round(c_lon - 0.010, 5))
            origin_adjusted = True
    else:
        origin = (round(c_lat - 0.012, 5), round(c_lon - 0.010, 5))
        origin_adjusted = True

    mode = req.travel_mode.lower()
    if mode not in TRAVEL_SPEEDS_KMH:
        raise HTTPException(status_code=400, detail="Invalid travel_mode. Choose walk, tractor, car, or boat.")
    speed_kmh = TRAVEL_SPEEDS_KMH[mode]

    pref = req.preference.lower()
    if mode == "boat":
        closed_threshold = 2.0
        max_penalty = 1.2
    elif mode == "tractor":
        closed_threshold = 0.92 if pref == "fastest" else 0.85
        max_penalty = 1.8 if pref == "fastest" else 3.2
    else:
        closed_threshold = 0.80
        max_penalty = 1.8 if pref == "fastest" else 5.0

    # Target either custom live coordinate, specific DB facility, or best unflooded category candidate
    if custom_target is not None:
        dest = (custom_target["latitude"], custom_target["longitude"])
        straight_m = haversine_m(origin[0], origin[1], dest[0], dest[1])
        if straight_m > 45000:
            est_mins = round((straight_m / 1000.0) / max(speed_kmh, 1.0) * 60.0, 1)
            route_res = {
                "found": True,
                "path": [{"lat": origin[0], "lon": origin[1]}, {"lat": dest[0], "lon": dest[1]}],
                "naive_path": [{"lat": origin[0], "lon": origin[1]}, {"lat": dest[0], "lon": dest[1]}],
                "distance_m": round(straight_m, 1),
                "estimated_minutes": est_mins,
                "flooded_segments_on_route": 0,
                "naive_route_flooded_segments": 0,
                "target_facility": custom_target,
            }
        else:
            lats = [origin[0], dest[0]]
            lons = [origin[1], dest[1]]
            margin = 0.015
            graph = build_grid_graph(min(lats) - margin, min(lons) - margin, max(lats) + margin, max(lons) + margin)
            fallback_route = safest_route(
                graph,
                origin,
                dest,
                zones=flood_zones,
                speed_kmh=speed_kmh,
                closed_threshold=closed_threshold,
                max_penalty=max_penalty,
            )
            route_res = {**fallback_route, "target_facility": custom_target}
    else:
        selected_candidates = all_facilities
        target_category: Optional[str] = None if not req.category or req.category == "all" else req.category
        if req.target_facility_id is not None:
            matched = [f for f in all_facilities if f["id"] == req.target_facility_id]
            if not matched:
                raise HTTPException(status_code=404, detail="Target facility not found in this district.")
            selected_candidates = matched
            target_category = None

        route_res = find_evacuation_route(
            origin=origin,
            facilities=selected_candidates,
            zones=flood_zones,
            category=target_category,
            speed_kmh=speed_kmh,
            closed_threshold=closed_threshold,
            max_penalty=max_penalty,
        )

        # Fallback to any unflooded facility if requested category had none available
        if not route_res.get("found") and req.target_facility_id is None and target_category is not None:
            route_res = find_evacuation_route(
                origin=origin,
                facilities=all_facilities,
                zones=flood_zones,
                category=None,
                speed_kmh=speed_kmh,
                closed_threshold=closed_threshold,
                max_penalty=max_penalty,
            )

        # Final fallback if targeting a facility right on the edge of a zone: show path via safest_route
        if not route_res.get("found") and req.target_facility_id is not None:
            target_fac = selected_candidates[0]
            dest = (target_fac["latitude"], target_fac["longitude"])
            lats = [origin[0], dest[0]]
            lons = [origin[1], dest[1]]
            margin = 0.03
            graph = build_grid_graph(min(lats) - margin, min(lons) - margin, max(lats) + margin, max(lons) + margin)
            fallback_route = safest_route(
                graph,
                origin,
                dest,
                zones=flood_zones,
                speed_kmh=speed_kmh,
                closed_threshold=closed_threshold,
                max_penalty=max_penalty,
            )
            if fallback_route.get("found"):
                route_res = {**fallback_route, "target_facility": target_fac}

    if not route_res.get("found"):
        return {
            **route_res,
            "district_id": req.district_id,
            "origin": {"lat": origin[0], "lon": origin[1], "adjusted_to_district": origin_adjusted},
            "travel_mode": mode,
            "preference": pref,
            "horizon_hours": req.horizon_hours,
            "projected_risk_level": projected_level,
            "projected_risk_score": projected_score,
            "roads_at_risk_count": base_roads_at_risk,
            "flood_zones": zone_dicts,
            "is_indicative": True,
            "disclaimer": "Indicative hazard & route estimate for decision support; follow local authority orders.",
        }

    naive_hits = int(route_res.get("naive_route_flooded_segments") or 0)
    safe_hits = int(route_res.get("flooded_segments_on_route") or 0)
    avoided = max(0, naive_hits - safe_hits)
    roads_at_risk_count = max(base_roads_at_risk, naive_hits)

    # Enrich target facility contact info with haversine straight distance
    tgt = route_res.get("target_facility") or {}
    if tgt and "latitude" in tgt and "longitude" in tgt:
        tgt["straight_distance_m"] = round(haversine_m(origin[0], origin[1], tgt["latitude"], tgt["longitude"]), 1)

    status_message = (
        f"Blocked road ahead ({avoided} hazard segments avoided) — take the green safe path"
        if avoided > 0
        else (
            "Projected waterlogging nearby — follow green safe path"
            if flood_zones
            else "Clear safe path to nearest emergency hub"
        )
    )

    return {
        **route_res,
        "district_id": req.district_id,
        "origin": {"lat": origin[0], "lon": origin[1], "adjusted_to_district": origin_adjusted},
        "travel_mode": mode,
        "preference": pref,
        "horizon_hours": req.horizon_hours,
        "confidence_label": confidence_label,
        "projected_risk_level": projected_level,
        "projected_risk_score": projected_score,
        "flooded_segments_avoided": avoided,
        "roads_at_risk_count": roads_at_risk_count,
        "flood_zones": zone_dicts,
        "status_message": status_message,
        "is_indicative": True,
        "disclaimer": "Indicative hazard & route estimate for decision support; follow local authority orders.",
    }


@router.get("/config")
async def get_map_config() -> Dict[str, Any]:
    """
    Returns public geospatial tile configuration for Leaflet views.
    When MAP_API_KEY or MAP_PROXY_ENABLED is configured on the server, tiles
    are proxied via /api/v1/map/tiles/{z}/{x}/{y}.png so API keys stay secret.
    """
    provider, template, attribution, requires_key = _resolve_tile_provider()
    use_proxy = bool(settings.MAP_PROXY_ENABLED or requires_key or settings.MAP_API_KEY)
    return {
        "provider": provider,
        "tile_url": "/api/v1/map/tiles/{z}/{x}/{y}.png" if use_proxy else template,
        "attribution": attribution,
        "max_zoom": settings.MAP_MAX_ZOOM,
        "has_api_key": bool(settings.MAP_API_KEY),
        "proxied": use_proxy,
    }


@router.get("/tiles/{z}/{x}/{y}.png")
async def proxy_map_tile(z: int, x: int, y: int):
    """
    Optional server-side map tile proxy allowing authenticated providers (MapTiler,
    Geoapify, Mapbox, Thunderforest, custom URL) without exposing MAP_API_KEY to clients.
    """
    if z < 0 or z > max(settings.MAP_MAX_ZOOM, 20) or x < 0 or y < 0:
        raise HTTPException(status_code=400, detail="Invalid tile coordinates.")

    _, template, _, _ = _resolve_tile_provider()
    upstream_url = (
        template.replace("{s}", "a")
        .replace("{z}", str(z))
        .replace("{x}", str(x))
        .replace("{y}", str(y))
        .replace("{api_key}", settings.MAP_API_KEY or "")
    )
    try:
        async with httpx.AsyncClient(timeout=8.0, follow_redirects=True) as client:
            resp = await client.get(
                upstream_url,
                headers={"User-Agent": "ApatRakshak-GIS/1.1"},
            )
            if resp.status_code != 200:
                raise HTTPException(status_code=502, detail="Upstream map tile provider returned an error.")
            return Response(
                content=resp.content,
                media_type=resp.headers.get("content-type", "image/png"),
                headers={"Cache-Control": "public, max-age=86400"},
            )
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(status_code=502, detail="Unable to reach map tile provider.")
