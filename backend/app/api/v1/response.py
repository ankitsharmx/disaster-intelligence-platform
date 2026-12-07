"""
Response-planning endpoints for officers:
  POST /response/route      disaster-aware (flood-avoiding) route
  POST /response/impact     facilities/shelters affected by flood zones
  POST /response/allocate   optimal assignment of ambulances / boats / teams to zones
  POST /response/what-if    compare baseline vs scenario (rainfall multiplier, bigger flood footprint)
"""
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import require_officer_or_above, verify_district_jurisdiction
from app.db.session import get_db
from app.models.geography import District, Facility
from app.models.user import User
from app.response.allocation import allocate_resources
from app.response.impact import estimate_impact
from app.response.routing import FloodZone, RoadGraph, build_grid_graph, safest_route, find_evacuation_route
from app.response.simulation import run_what_if

router = APIRouter(prefix="/response", tags=["Response Planning"])

MAX_GRID_SPAN_DEG = 0.5


class ZoneIn(BaseModel):
    lat: float = Field(..., ge=-90, le=90)
    lon: float = Field(..., ge=-180, le=180)
    radius_m: float = Field(..., gt=0, le=50_000)
    severity: float = Field(1.0, ge=0, le=1)
    closed: bool = False

    def to_zone(self) -> FloodZone:
        return FloodZone(self.lat, self.lon, self.radius_m, self.severity, self.closed)


class Point(BaseModel):
    lat: float = Field(..., ge=-90, le=90)
    lon: float = Field(..., ge=-180, le=180)


class RouteRequest(BaseModel):
    origin: Point
    destination: Point
    flood_zones: List[ZoneIn] = []
    roads_geojson: Optional[Dict[str, Any]] = Field(None, description="Optional real road network (LineStrings)")


class ImpactRequest(BaseModel):
    district_id: int
    flood_zones: List[ZoneIn]
    population_per_zone: Optional[List[int]] = None


class ResourceIn(BaseModel):
    id: str
    type: str = "ambulance"
    lat: float
    lon: float


class AllocZoneIn(BaseModel):
    id: str
    name: Optional[str] = None
    lat: float
    lon: float
    risk: float = Field(0.5, ge=0, le=1)
    demand: int = Field(1, ge=1, le=50)


class AllocateRequest(BaseModel):
    resources: List[ResourceIn]
    zones: List[AllocZoneIn]
    risk_weight_km: float = Field(50.0, ge=0, le=500)


class WhatIfRequest(BaseModel):
    district_id: int
    rainfall_1h_mm: float = Field(0.0, ge=0)
    rainfall_24h_mm: float = Field(0.0, ge=0)
    rainfall_72h_mm: Optional[float] = Field(None, ge=0)
    rainfall_multiplier: float = Field(1.3, ge=0, le=5)
    shelter_capacity_factor: float = Field(1.0, ge=0, le=2)
    flood_zones: List[ZoneIn] = []


class EvacuateRequest(BaseModel):
    district_id: int
    origin: Point
    category: Optional[str] = Field("shelter", description="Target facility category: shelter or hospital")
    flood_zones: List[ZoneIn] = []
    roads_geojson: Optional[Dict[str, Any]] = None


async def _facilities(db: AsyncSession, district_id: int) -> List[Dict[str, Any]]:
    res = await db.execute(select(Facility).filter(Facility.district_id == district_id))
    return [{"name": f.name, "category": f.category, "latitude": f.latitude,
             "longitude": f.longitude, "capacity": f.capacity} for f in res.scalars().all()]


@router.post("/route")
async def disaster_aware_route(req: RouteRequest, user: User = Depends(require_officer_or_above)):
    if req.roads_geojson:
        graph = RoadGraph.from_geojson_lines(req.roads_geojson)
        if not graph.nodes:
            raise HTTPException(400, "roads_geojson contains no LineString geometries.")
    else:
        lats = [req.origin.lat, req.destination.lat]
        lons = [req.origin.lon, req.destination.lon]
        margin = 0.03
        if max(lats) - min(lats) > MAX_GRID_SPAN_DEG or max(lons) - min(lons) > MAX_GRID_SPAN_DEG:
            raise HTTPException(400, f"Origin/destination too far apart for the demo grid (max {MAX_GRID_SPAN_DEG} deg).")
        graph = build_grid_graph(min(lats) - margin, min(lons) - margin, max(lats) + margin, max(lons) + margin)
    return safest_route(graph, (req.origin.lat, req.origin.lon), (req.destination.lat, req.destination.lon),
                        [z.to_zone() for z in req.flood_zones])


@router.post("/impact")
async def impact(req: ImpactRequest, user: User = Depends(require_officer_or_above),
                 db: AsyncSession = Depends(get_db)):
    await verify_district_jurisdiction(user, req.district_id, db)
    facilities = await _facilities(db, req.district_id)
    return estimate_impact(facilities, [z.to_zone() for z in req.flood_zones], req.population_per_zone)


@router.post("/allocate")
async def allocate(req: AllocateRequest, user: User = Depends(require_officer_or_above)):
    return allocate_resources([r.model_dump() for r in req.resources], [z.model_dump() for z in req.zones],
                              risk_weight_km=req.risk_weight_km)


@router.post("/what-if")
async def what_if(req: WhatIfRequest, user: User = Depends(require_officer_or_above),
                  db: AsyncSession = Depends(get_db)):
    await verify_district_jurisdiction(user, req.district_id, db)
    facilities = await _facilities(db, req.district_id)
    vals: Dict[str, float] = {"rainfall_1h_mm": req.rainfall_1h_mm, "rainfall_24h_mm": req.rainfall_24h_mm}
    if req.rainfall_72h_mm is not None:
        vals["rainfall_72h_mm"] = req.rainfall_72h_mm
    return run_what_if({"rainfall": {"values": vals}}, req.rainfall_multiplier, facilities,
                       [z.to_zone() for z in req.flood_zones], req.shelter_capacity_factor, req.district_id)


@router.post("/evacuate")
async def evacuate_to_safe_facility(req: EvacuateRequest, user: User = Depends(require_officer_or_above),
                                    db: AsyncSession = Depends(get_db)):
    """Find the safest flood-avoiding route from origin to the nearest unflooded shelter or hospital."""
    await verify_district_jurisdiction(user, req.district_id, db)
    facilities = await _facilities(db, req.district_id)
    return find_evacuation_route(
        origin=(req.origin.lat, req.origin.lon),
        facilities=facilities,
        zones=[z.to_zone() for z in req.flood_zones],
        category=req.category,
        roads_geojson=req.roads_geojson,
        max_grid_span_deg=MAX_GRID_SPAN_DEG,
    )
