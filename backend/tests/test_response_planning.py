"""Tests: disaster-aware routing, allocation, impact, what-if, and the response API."""
import math

import pytest
from fastapi.testclient import TestClient

from app.response.allocation import allocate_resources
from app.response.impact import estimate_impact
from app.response.routing import FloodZone, RoadGraph, astar, build_grid_graph, safest_route


def token(client: TestClient, email: str, pwd: str) -> dict:
    r = client.post("/api/v1/auth/login", json={"email": email, "password": pwd})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


# ---------------- routing ----------------
def test_route_avoids_flood_zone_on_direct_path():
    g = build_grid_graph(19.00, 72.80, 19.06, 72.86, 0.005)
    origin, dest = (19.03, 72.80), (19.03, 72.86)
    zone = FloodZone(19.03, 72.83, 700, closed=True)          # blocks the straight east-west road
    res = safest_route(g, origin, dest, [zone])
    assert res["found"] is True
    assert res["naive_route_enters_flood"] is True              # naive routing drives into the flood
    assert res["flooded_segments_on_route"] == 0               # safe route stays out of it
    assert res["detour_m"] > 0


def test_route_without_flood_equals_naive():
    g = build_grid_graph(19.00, 72.80, 19.05, 72.85, 0.005)
    res = safest_route(g, (19.0, 72.80), (19.05, 72.85), [])
    assert res["found"] and res["detour_m"] == pytest.approx(0, abs=1e-6)


def test_route_unreachable_when_destination_fully_enclosed():
    g = build_grid_graph(19.00, 72.80, 19.04, 72.84, 0.005)
    ring = FloodZone(19.02, 72.82, 300, closed=True)
    res = safest_route(g, (19.0, 72.80), (19.02, 72.82), [ring])
    assert res["found"] is False


def test_penalised_zone_is_avoided_when_cheap_detour_exists():
    g = build_grid_graph(19.00, 72.80, 19.06, 72.86, 0.005)
    zone = FloodZone(19.03, 72.83, 400, severity=0.5)           # penalised, not closed
    res = safest_route(g, (19.03, 72.80), (19.03, 72.86), [zone])
    assert res["found"] and res["flooded_segments_on_route"] <= res["naive_route_flooded_segments"]


def test_graph_from_geojson_lines():
    gj = {"features": [{"geometry": {"type": "LineString",
                                     "coordinates": [[72.80, 19.0], [72.81, 19.0], [72.82, 19.0]]}}]}
    g = RoadGraph.from_geojson_lines(gj)
    assert len(g.nodes) == 3 and g.source == "geojson road network"
    path, cost, length = astar(g, 0, 2)
    assert len(path) == 3 and cost == pytest.approx(length)


# ---------------- allocation ----------------
def test_allocation_prefers_high_risk_zone_when_scarce():
    zones = [{"id": "low", "lat": 19.0, "lon": 72.8, "risk": 0.1, "demand": 1},
             {"id": "high", "lat": 19.1, "lon": 72.9, "risk": 0.95, "demand": 1}]
    resources = [{"id": "A1", "type": "ambulance", "lat": 19.0, "lon": 72.8}]   # sits at the LOW zone
    out = allocate_resources(resources, zones)
    assert out["assignments"][0]["zone_id"] == "high"
    assert out["unmet_demand"] == {"low": 1, "high": 0}
    assert out["coverage"] == 0.5


def test_allocation_assigns_nearest_when_plentiful():
    zones = [{"id": "z1", "lat": 19.0, "lon": 72.8, "risk": 0.5, "demand": 1},
             {"id": "z2", "lat": 19.2, "lon": 73.0, "risk": 0.5, "demand": 1}]
    resources = [{"id": "near_z2", "lat": 19.2, "lon": 73.0}, {"id": "near_z1", "lat": 19.0, "lon": 72.8}]
    out = allocate_resources(resources, zones)
    pairs = {a["resource_id"]: a["zone_id"] for a in out["assignments"]}
    assert pairs == {"near_z1": "z1", "near_z2": "z2"} and out["coverage"] == 1.0


def test_allocation_empty_inputs():
    assert allocate_resources([], [{"id": "z", "lat": 0, "lon": 0}])["coverage"] == 0.0


# ---------------- impact ----------------
FACS = [{"name": "H1", "category": "hospital", "latitude": 19.03, "longitude": 72.83, "capacity": 100},
        {"name": "S1", "category": "shelter", "latitude": 19.03, "longitude": 72.84, "capacity": 500},
        {"name": "S2", "category": "shelter", "latitude": 19.20, "longitude": 72.95, "capacity": 300}]


def test_impact_overlay():
    out = estimate_impact(FACS, [FloodZone(19.03, 72.83, 2000)])
    assert out["facilities_exposed"] == 2
    assert out["usable_shelter_capacity"] == 300
    assert out["population_exposed"] is None           # honest: no population data bundled
    out2 = estimate_impact(FACS, [FloodZone(19.03, 72.83, 2000)], population_per_zone=[1200])
    assert out2["population_exposed"] == 1200


# ---------------- API ----------------
def test_api_requires_officer(client: TestClient):
    body = {"origin": {"lat": 19.0, "lon": 72.8}, "destination": {"lat": 19.02, "lon": 72.82}}
    assert client.post("/api/v1/response/route", json=body).status_code == 401
    h = token(client, "citizen@example.com", "Citizen@123456")
    assert client.post("/api/v1/response/route", json=body, headers=h).status_code == 403


def test_api_route_and_allocate(client: TestClient):
    h = token(client, "officer_mumbai@disastermgmt.gov", "Officer@123456")
    body = {"origin": {"lat": 19.03, "lon": 72.80}, "destination": {"lat": 19.03, "lon": 72.86},
            "flood_zones": [{"lat": 19.03, "lon": 72.83, "radius_m": 700, "closed": True}]}
    r = client.post("/api/v1/response/route", json=body, headers=h)
    assert r.status_code == 200 and r.json()["found"] and r.json()["naive_route_enters_flood"]
    far = {"origin": {"lat": 10, "lon": 70}, "destination": {"lat": 19, "lon": 80}}
    assert client.post("/api/v1/response/route", json=far, headers=h).status_code == 400
    a = client.post("/api/v1/response/allocate", headers=h, json={
        "resources": [{"id": "B1", "type": "boat", "lat": 19.1, "lon": 72.85}],
        "zones": [{"id": "z", "lat": 19.12, "lon": 72.86, "risk": 0.9, "demand": 2}]})
    assert a.status_code == 200 and a.json()["coverage"] == 0.5


def test_api_impact_and_what_if_respect_jurisdiction(client: TestClient):
    h = token(client, "officer_mumbai@disastermgmt.gov", "Officer@123456")   # district 2
    zones = [{"lat": 19.1085, "lon": 72.836, "radius_m": 1500}]
    ok = client.post("/api/v1/response/impact", headers=h, json={"district_id": 2, "flood_zones": zones})
    assert ok.status_code == 200 and ok.json()["facilities_exposed"] >= 1
    denied = client.post("/api/v1/response/impact", headers=h, json={"district_id": 4, "flood_zones": zones})
    assert denied.status_code in (403, 404)
    w = client.post("/api/v1/response/what-if", headers=h, json={
        "district_id": 2, "rainfall_1h_mm": 18, "rainfall_24h_mm": 60, "rainfall_multiplier": 2.0,
        "flood_zones": zones})
    assert w.status_code == 200
    j = w.json()
    assert j["delta"]["risk_level_change"] >= 0
    assert j["projected"]["facilities_exposed"] >= j["baseline"]["facilities_exposed"]


# ---------------- flood model v2 ----------------
def test_flood_v2_heavy_rain_never_low_and_explained():
    from app.intelligence.flood_ml_service import flood_ml_service
    heavy = flood_ml_service.predict(district_id=2, observations={
        "rainfall": {"values": {"rainfall_1h_mm": 60, "rainfall_24h_mm": 150}}})
    assert heavy["risk_level"] == "HIGH"
    assert heavy["model_version"].startswith("v2")
    assert len(heavy["top_drivers"]) == 3 and "feature_provenance" in heavy
    quiet = flood_ml_service.predict(district_id=2, observations={})
    assert quiet["risk_level"] in ("LOW", "MODERATE")


# ---------------- security ----------------
def test_login_lockout_after_repeated_failures(client: TestClient):
    from app.core.rate_limit import login_throttle
    login_throttle.clear_all()
    bad = {"email": "citizen@example.com", "password": "wrong"}
    codes = [client.post("/api/v1/auth/login", json=bad).status_code for _ in range(6)]
    assert codes[:5] == [400] * 5 and codes[5] == 429
    good = client.post("/api/v1/auth/login", json={"email": "citizen@example.com", "password": "Citizen@123456"})
    assert good.status_code == 429                      # locked even with the right password
    login_throttle.clear_all()


def test_secret_key_validation():
    from app.core.config import Settings
    with pytest.raises(ValueError):
        Settings(ENVIRONMENT="production", SECRET_KEY="dev_secret_key_change_in_production_1234567890abcdef")
    Settings(ENVIRONMENT="production", SECRET_KEY="x" * 48)       # strong key accepted


def test_upload_type_sniffing():
    from app.services.report_service import sniff_file_type
    assert sniff_file_type(b"\xff\xd8\xff\xe0abc")[0] == "image/jpeg"
    assert sniff_file_type(b"<html><script>alert(1)</script>") is None
    assert sniff_file_type(b"%PDF-1.7 ...")[1] == ".pdf"


# ---------------- landslide v2 data design ----------------
def test_landslide_v2_negatives_are_hilly_and_far_from_events():
    import importlib.util, pathlib
    import numpy as np
    spec = importlib.util.spec_from_file_location(
        "ls2", pathlib.Path(__file__).resolve().parents[2] / "ml" / "preprocessing" / "process_landslide_data_v2.py")
    mod = importlib.util.module_from_spec(spec); spec.loader.exec_module(mod)
    y, x = np.mgrid[0:80, 0:80]
    dem = 50.0 * y + 20.0 * np.sin(x / 5.0) * 10       # steady slope + undulation (hilly everywhere)
    slope = mod.slope_degrees(dem, cell_size_m=100.0)
    events = np.array([[10, 10], [60, 60]])
    neg = mod.matched_negative_cells(slope, events, cell_km=0.1, n=30)
    assert len(neg) == 30
    assert (slope[neg[:, 0], neg[:, 1]] >= mod.MIN_SLOPE_DEG).all()          # same terrain class as positives
    assert all(np.min(np.hypot(*(events - rc).T)) >= mod.MIN_DIST_KM / 0.1 for rc in neg)
