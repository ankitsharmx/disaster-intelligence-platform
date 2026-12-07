import time
import logging
from typing import List, Optional, Dict, Any, Tuple
import httpx
from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from sqlalchemy.orm import selectinload

from app.core.config import settings
from app.db.session import get_db
from app.models.geography import State, District, Facility
from app.schemas.geography import (
    DistrictResolveRequest,
    DistrictResolveResponse,
    DistrictOut,
    FacilityOut,
)
from app.services.geography_service import geography_service, GeographyService

logger = logging.getLogger("locations_api")
router = APIRouter(prefix="/locations", tags=["Locations & Geography"])

# Short TTL in-memory cache for live OpenStreetMap Overpass queries:
# key -> (expires_at, list_of_hubs)
_OVERPASS_CACHE: Dict[Tuple[float, float, int], Tuple[float, List[Dict[str, Any]]]] = {}
_OVERPASS_TTL_SECONDS = 180.0


def _map_osm_category(tags: Dict[str, Any]) -> str:
    amenity = str(tags.get("amenity") or "").lower()
    emergency = str(tags.get("emergency") or "").lower()
    if amenity in ("hospital", "clinic", "doctors"):
        return "hospital"
    if amenity == "police":
        return "police"
    if amenity == "fire_station":
        return "fire_station"
    if amenity in ("shelter", "community_centre", "social_facility") or emergency in (
        "assembly_point",
        "disaster_help_point",
        "shelter",
    ):
        return "shelter"
    return "shelter"


def _default_helpline_for_category(cat: str) -> str:
    if cat == "hospital":
        return settings.HELPLINE_AMBULANCE
    if cat == "fire_station":
        return settings.HELPLINE_FIRE
    if cat == "police":
        return settings.HELPLINE_NATIONAL
    return settings.HELPLINE_DISASTER


async def _fetch_osm_overpass_hubs(lat: float, lon: float, radius_m: int) -> Tuple[List[Dict[str, Any]], bool]:
    """Fetch live hospitals, police stations, fire stations, and shelters via public OpenStreetMap Overpass API."""
    cache_key = (round(lat, 2), round(lon, 2), radius_m)
    now = time.monotonic()
    cached = _OVERPASS_CACHE.get(cache_key)
    if cached and cached[0] > now:
        return cached[1], True

    query = f"""[out:json][timeout:4];
(
  nwr["amenity"~"^(hospital|clinic|police|fire_station|shelter|community_centre)$"](around:{radius_m},{lat},{lon});
  nwr["emergency"~"^(assembly_point|disaster_help_point)$"](around:{radius_m},{lat},{lon});
);
out center 50;"""

    endpoints = [
        "https://overpass-api.de/api/interpreter",
        "https://overpass.kumi.systems/api/interpreter",
    ]
    elements: List[Dict[str, Any]] = []
    fetched = False

    async with httpx.AsyncClient(timeout=4.5) as client:
        for url in endpoints:
            try:
                resp = await client.post(url, data={"data": query})
                if resp.status_code == 200:
                    payload = resp.json()
                    elements = payload.get("elements") or []
                    fetched = True
                    break
            except Exception as exc:
                logger.debug("Overpass query failed on %s: %s", url, exc)

    results: List[Dict[str, Any]] = []
    for el in elements:
        tags = el.get("tags") or {}
        e_lat = el.get("lat") if el.get("lat") is not None else (el.get("center") or {}).get("lat")
        e_lon = el.get("lon") if el.get("lon") is not None else (el.get("center") or {}).get("lon")
        if e_lat is None or e_lon is None:
            continue
        cat = _map_osm_category(tags)
        raw_name = (
            tags.get("name")
            or tags.get("name:en")
            or tags.get("official_name")
            or tags.get("operator")
        )
        fallback_titles = {
            "hospital": "Medical Center / Hospital",
            "police": "Police Station",
            "fire_station": "Fire & Rescue Station",
            "shelter": "Community Relief Shelter",
        }
        name = str(raw_name).strip() if raw_name else fallback_titles.get(cat, "Emergency Center")
        phone = tags.get("phone") or tags.get("contact:phone") or tags.get("emergency:phone") or _default_helpline_for_category(cat)
        addr_parts = [tags.get("addr:street"), tags.get("addr:suburb"), tags.get("addr:city")]
        address = ", ".join([str(p) for p in addr_parts if p])

        results.append({
            "id": f"osm-{el.get('type', 'n')}-{el.get('id')}",
            "name": name,
            "category": cat,
            "latitude": float(e_lat),
            "longitude": float(e_lon),
            "contact_number": str(phone),
            "capacity": None,
            "address": address or None,
            "source": "openstreetmap_live",
            "details": {"osm_amenity": tags.get("amenity") or tags.get("emergency"), "address": address or None},
        })

    if fetched:
        _OVERPASS_CACHE[cache_key] = (now + _OVERPASS_TTL_SECONDS, results)
    return results, fetched


@router.get("/states")
async def list_states(db: AsyncSession = Depends(get_db)):
    """Retrieves all registered states and count of districts."""
    query = select(State).options(selectinload(State.districts))
    res = await db.execute(query)
    states = res.scalars().all()
    return [
        {
            "id": s.id,
            "name": s.name,
            "code": s.code,
            "districts_count": len(s.districts),
            "created_at": s.created_at.isoformat() if s.created_at else None,
        }
        for s in states
    ]


@router.get("/districts", response_model=List[DistrictOut])
async def list_districts(
    state_id: Optional[int] = Query(None, description="Filter districts by state ID"),
    db: AsyncSession = Depends(get_db),
):
    """Retrieves administrative districts with center coordinates and boundary polygons."""
    query = select(District)
    if state_id:
        query = query.filter(District.state_id == state_id)
    result = await db.execute(query)
    return result.scalars().all()


@router.get("/resolve", response_model=DistrictResolveResponse)
async def resolve_district_get(
    latitude: float = Query(..., ge=-90.0, le=90.0, description="Latitude coordinate between -90 and 90"),
    longitude: float = Query(..., ge=-180.0, le=180.0, description="Longitude coordinate between -180 and 180"),
):
    """
    GET coordinate-to-district resolution endpoint.
    Determines administrative district containment using fast point-in-polygon evaluation.
    """
    res = geography_service.resolve_district(latitude, longitude)
    if res:
        return {"found": True, "district": res, "message": f"Resolved to {res.get('name')}"}
    return {
        "found": False,
        "district": None,
        "message": "Coordinates are outside the supported geographic boundary.",
    }


@router.post("/resolve", response_model=DistrictResolveResponse)
async def resolve_district_post(coords: DistrictResolveRequest):
    """POST coordinate-to-district resolution endpoint."""
    return await resolve_district_get(coords.latitude, coords.longitude)


@router.post("/resolve-district", response_model=DistrictResolveResponse, deprecated=True)
async def resolve_district_legacy(coords: DistrictResolveRequest):
    """Legacy compatibility endpoint."""
    return await resolve_district_get(coords.latitude, coords.longitude)


@router.get("/facilities", response_model=List[FacilityOut])
async def list_facilities(
    district_id: Optional[int] = Query(None, description="Filter by district ID"),
    category: Optional[str] = Query(None, description="hospital, shelter, police, fire_station"),
    db: AsyncSession = Depends(get_db),
):
    query = select(Facility)
    if district_id:
        query = query.filter(Facility.district_id == district_id)
    if category:
        query = query.filter(Facility.category == category)
    result = await db.execute(query)
    return result.scalars().all()


@router.get("/nearest-facilities")
async def get_nearest_facilities(
    latitude: float = Query(..., ge=-90.0, le=90.0, description="User latitude"),
    longitude: float = Query(..., ge=-180.0, le=180.0, description="User longitude"),
    category: Optional[str] = Query(None, description="hospital, shelter, police, fire_station"),
    limit: int = Query(5, ge=1, le=20),
    db: AsyncSession = Depends(get_db),
):
    query = select(Facility)
    if category:
        query = query.filter(Facility.category == category)
    result = await db.execute(query)
    facilities = result.scalars().all()

    sorted_facs = []
    for f in facilities:
        dist_km = GeographyService.calculate_haversine_distance_km(latitude, longitude, f.latitude, f.longitude)
        sorted_facs.append({
            "id": f.id,
            "name": f.name,
            "category": f.category,
            "distance_km": round(dist_km, 2),
            "distance_m": round(dist_km * 1000.0),
            "latitude": f.latitude,
            "longitude": f.longitude,
            "contact_number": f.contact_number,
            "capacity": f.capacity,
            "details": f.details,
        })

    sorted_facs.sort(key=lambda x: x["distance_km"])
    return sorted_facs[:limit]


@router.get("/nearby-hubs")
async def get_nearby_emergency_hubs(
    latitude: float = Query(..., ge=-90.0, le=90.0, description="Live user latitude"),
    longitude: float = Query(..., ge=-180.0, le=180.0, description="Live user longitude"),
    radius_m: int = Query(8000, ge=500, le=50000, description="Search radius in meters"),
    category: Optional[str] = Query(None, description="all, hospital, shelter, police, fire_station"),
    limit: int = Query(30, ge=1, le=60),
    live: bool = Query(True, description="Include live OpenStreetMap Overpass hospitals/police/fire/shelters"),
    db: AsyncSession = Depends(get_db),
) -> Dict[str, Any]:
    """
    Returns nearby emergency hubs & stations (hospitals, police stations, fire stations, relief shelters)
    around the citizen's exact GPS coordinates by combining local DB facilities with live OpenStreetMap Overpass POIs.
    """
    cat_filter = category.strip().lower() if category and category.strip().lower() != "all" else None

    db_res = await db.execute(select(Facility))
    db_facilities = db_res.scalars().all()

    combined: List[Dict[str, Any]] = []
    radius_km = radius_m / 1000.0
    registry_outside_radius: List[Dict[str, Any]] = []

    for f in db_facilities:
        dkm = GeographyService.calculate_haversine_distance_km(latitude, longitude, f.latitude, f.longitude)
        item = {
            "id": f.id,
            "name": f.name,
            "category": (f.category or "shelter").lower(),
            "latitude": float(f.latitude),
            "longitude": float(f.longitude),
            "contact_number": f.contact_number or _default_helpline_for_category((f.category or "").lower()),
            "capacity": f.capacity,
            "district_id": f.district_id,
            "distance_km": round(dkm, 2),
            "distance_m": round(dkm * 1000.0),
            "walk_eta_min": max(1, round((dkm / 4.5) * 60)),
            "drive_eta_min": max(1, round((dkm / 30.0) * 60)),
            "source": "district_registry",
            "within_radius": dkm <= radius_km,
            "details": f.details,
        }
        if dkm <= max(radius_km, 20.0):
            combined.append(item)
        else:
            registry_outside_radius.append(item)

    sources_used = ["district_registry"]
    osm_ok = False
    if live:
        osm_items, osm_ok = await _fetch_osm_overpass_hubs(latitude, longitude, radius_m)
        if osm_ok:
            sources_used.append("openstreetmap_overpass")
        for o in osm_items:
            dkm = GeographyService.calculate_haversine_distance_km(latitude, longitude, o["latitude"], o["longitude"])
            # Skip duplicate POIs within 120m of a registered facility with similar name
            is_dup = any(
                abs(existing["latitude"] - o["latitude"]) < 0.0012
                and abs(existing["longitude"] - o["longitude"]) < 0.0012
                for existing in combined
            )
            if is_dup:
                continue
            combined.append({
                **o,
                "distance_km": round(dkm, 2),
                "distance_m": round(dkm * 1000.0),
                "walk_eta_min": max(1, round((dkm / 4.5) * 60)),
                "drive_eta_min": max(1, round((dkm / 30.0) * 60)),
                "within_radius": dkm <= radius_km,
            })

    # If user is far from seeded districts and Overpass returned nothing/offline, include nearest registered hubs as fallback
    if not combined and registry_outside_radius:
        registry_outside_radius.sort(key=lambda x: x["distance_m"])
        combined.extend(registry_outside_radius[:8])

    combined.sort(key=lambda x: x["distance_m"])

    counts = {"hospital": 0, "shelter": 0, "police": 0, "fire_station": 0}
    for item in combined:
        c = item.get("category")
        if c in counts:
            counts[c] += 1

    filtered = [h for h in combined if not cat_filter or h["category"] == cat_filter]

    resolved_dist = geography_service.resolve_district(latitude, longitude)
    return {
        "user_coordinates": {"latitude": latitude, "longitude": longitude},
        "radius_m": radius_m,
        "resolved_district": resolved_dist,
        "live_overpass_ok": osm_ok,
        "sources_used": sources_used,
        "total_matching": len(filtered),
        "counts_by_category": counts,
        "hubs": filtered[:limit],
    }
