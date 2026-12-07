"""Impact estimation: which facilities / people fall inside flood zones, and which shelters stay usable."""
from typing import Any, Dict, List, Optional, Sequence
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.response.geo_utils import haversine_m
from app.response.routing import FloodZone


FLOOD_REPORT_TYPES = {"flood", "waterlogging", "trapped_people", "inundation"}


async def get_active_flood_zones(
    db: AsyncSession,
    district_id: int,
    report_radius_m: float = 1000.0,
) -> List[Dict[str, Any]]:
    """Build active flood zones from verified unresolved flood reports and overflowing river sensors."""
    from app.models.report import CitizenReport, ReportStatus
    from app.models.hazard import HazardObservation

    zones: List[Dict[str, Any]] = []
    rep_q = await db.execute(
        select(CitizenReport)
        .filter(
            CitizenReport.district_id == district_id,
            CitizenReport.status == ReportStatus.VERIFIED,
        )
        .order_by(CitizenReport.created_at.desc())
        .limit(50)
    )
    for rep in rep_q.scalars().all():
        if (rep.type or "").lower() in FLOOD_REPORT_TYPES and rep.latitude is not None and rep.longitude is not None:
            zones.append({
                "zone": FloodZone(lat=rep.latitude, lon=rep.longitude, radius_m=report_radius_m, severity=1.0, closed=True),
                "source": f"Verified Report #{rep.id}",
                "description": (rep.description or "")[:120],
            })

    obs_q = await db.execute(
        select(HazardObservation)
        .filter(
            HazardObservation.district_id == district_id,
            HazardObservation.hazard_type == "flood",
        )
        .order_by(HazardObservation.observed_time.desc())
        .limit(5)
    )
    for obs in obs_q.scalars().all():
        vals = obs.values or {}
        wl = vals.get("water_level_meters")
        dm = vals.get("danger_mark_meters")
        if wl is not None and dm is not None and float(wl) >= float(dm) and obs.latitude is not None and obs.longitude is not None:
            zones.append({
                "zone": FloodZone(lat=obs.latitude, lon=obs.longitude, radius_m=report_radius_m, severity=1.0, closed=True),
                "source": f"River Gauge ({obs.source})",
                "description": f"Water level {wl}m >= danger mark {dm}m",
            })

    return zones


def select_flood_safe_hubs(
    facilities: Sequence[Any],
    ref_lat: float,
    ref_lon: float,
    active_zones: Sequence[Dict[str, Any]],
) -> Dict[str, Any]:
    """
    Rank shelter/hospital hubs by distance while skipping hubs inside active flood zones.
    Reuses estimate_impact() so routing/alerts/AI Mitra share one consistent flood-impact rule.
    """
    safe_candidates = [f for f in facilities if (getattr(f, "category", "") or "").lower() in ("shelter", "hospital")]
    pool = safe_candidates or list(facilities)
    if not pool:
        return {
            "nearest_safe_hub": None,
            "nearest_safe_dist_m": None,
            "dry_hubs": [],
            "skipped_flooded_hubs": [],
            "active_flood_zones_count": len(active_zones),
        }

    fac_dicts = [
        {
            "id": f.id,
            "name": f.name,
            "category": f.category,
            "latitude": f.latitude,
            "longitude": f.longitude,
            "capacity": f.capacity,
            "contact_number": getattr(f, "contact_number", None),
            "obj": f,
            "distance_m": round(haversine_m(ref_lat, ref_lon, f.latitude, f.longitude)),
        }
        for f in pool
    ]
    zone_objs = [z["zone"] for z in active_zones]
    impact = estimate_impact(fac_dicts, zone_objs) if zone_objs else {"exposed": []}

    exposed_by_name: Dict[str, Dict[str, Any]] = {}
    for exp in impact.get("exposed", []):
        z_idx = exp["zone_index"]
        exposed_by_name[exp["name"]] = {
            "distance_to_flood_m": exp["distance_to_zone_centre_m"],
            "flood_source": active_zones[z_idx]["source"] if z_idx < len(active_zones) else "Active Flood Zone",
        }

    dry_hubs = sorted([fd for fd in fac_dicts if fd["name"] not in exposed_by_name], key=lambda x: x["distance_m"])
    exposed_hubs = sorted([fd for fd in fac_dicts if fd["name"] in exposed_by_name], key=lambda x: x["distance_m"])

    chosen = dry_hubs[0] if dry_hubs else exposed_hubs[0]
    skipped = [
        {
            "id": eh["id"],
            "name": eh["name"],
            "category": eh["category"],
            "distance_m": eh["distance_m"],
            **exposed_by_name[eh["name"]],
        }
        for eh in exposed_hubs
        if eh["id"] != chosen["id"]
    ]

    return {
        "nearest_safe_hub": chosen["obj"],
        "nearest_safe_dist_m": chosen["distance_m"],
        "dry_hubs": dry_hubs,
        "skipped_flooded_hubs": skipped,
        "all_hubs_exposed": len(dry_hubs) == 0,
        "active_flood_zones_count": len(active_zones),
    }


def estimate_impact(facilities: Sequence[Dict], zones: Sequence[FloodZone],
                    population_per_zone: Optional[Sequence[int]] = None) -> Dict:
    """
    facilities: [{name, category, latitude, longitude, capacity?}]
    population_per_zone: optional user/dataset-supplied population per zone (same order as zones).
    No population dataset is bundled, so people-exposed is only reported when it is supplied.
    """
    exposed, safe_shelters = [], []
    by_cat: Dict[str, int] = {}
    for f in facilities:
        hit = None
        for idx, z in enumerate(zones):
            d = haversine_m(f["latitude"], f["longitude"], z.lat, z.lon)
            if d <= z.radius_m:
                hit = {"zone_index": idx, "distance_to_zone_centre_m": round(d, 1)}
                break
        if hit:
            exposed.append({"name": f["name"], "category": f["category"], **hit})
            by_cat[f["category"]] = by_cat.get(f["category"], 0) + 1
        elif f["category"] == "shelter":
            safe_shelters.append({"name": f["name"], "capacity": f.get("capacity")})
    total_by_cat: Dict[str, int] = {}
    for f in facilities:
        total_by_cat[f["category"]] = total_by_cat.get(f["category"], 0) + 1
    out = {
        "facilities_total": len(facilities),
        "facilities_exposed": len(exposed),
        "exposed": exposed,
        "exposed_by_category": by_cat,
        "share_exposed_by_category": {c: round(by_cat.get(c, 0) / n, 3) for c, n in total_by_cat.items()},
        "usable_shelters": safe_shelters,
        "usable_shelter_capacity": sum((s["capacity"] or 0) for s in safe_shelters),
        "method": "Point-in-radius overlay on flood zones (PostGIS ST_DWithin equivalent)",
    }
    if population_per_zone is not None:
        out["population_exposed"] = int(sum(population_per_zone))
        out["population_note"] = "Supplied by caller; no population dataset is bundled."
    else:
        out["population_exposed"] = None
        out["population_note"] = "Not available: load a population layer (e.g. data.gov.in / WorldPop) to enable."
    return out
