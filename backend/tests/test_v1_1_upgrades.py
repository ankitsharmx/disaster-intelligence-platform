"""Tests for v1.1 upgrades: evacuation routing, draft alert isolation, district-scoped metrics, DFSI provenance."""
from datetime import datetime, timedelta, timezone
import pytest
from fastapi.testclient import TestClient

from app.core.rate_limit import LoginThrottle
from app.intelligence.flood_ml_v2 import flood_model_v2
from app.response.routing import FloodZone, find_evacuation_route


def _auth(client: TestClient, email: str, pwd: str) -> dict:
    r = client.post("/api/v1/auth/login", json={"email": email, "password": pwd})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


def test_evacuation_routing_avoids_flooded_shelter():
    facs = [
        {"name": "Flooded Shelter", "category": "shelter", "latitude": 19.03, "longitude": 72.83, "capacity": 500},
        {"name": "Safe Shelter", "category": "shelter", "latitude": 19.05, "longitude": 72.85, "capacity": 400},
    ]
    zones = [FloodZone(19.03, 72.83, 500, closed=True)]
    res = find_evacuation_route((19.01, 72.81), facs, zones, category="shelter")
    assert res["found"] is True
    assert res["target_facility"]["name"] == "Safe Shelter"
    assert res["flooded_segments_on_route"] == 0


def test_evacuation_api_respects_jurisdiction(client: TestClient):
    h = _auth(client, "officer_mumbai@disastermgmt.gov", "Officer@123456")
    # District 4 is Pune -> Mumbai officer must be rejected
    denied = client.post(
        "/api/v1/response/evacuate",
        headers=h,
        json={"district_id": 4, "origin": {"lat": 18.52, "lon": 73.85}},
    )
    assert denied.status_code in (403, 404)


def test_draft_alert_not_exposed_to_public(client: TestClient):
    h_off = _auth(client, "officer_mumbai@disastermgmt.gov", "Officer@123456")
    h_cit = _auth(client, "citizen@example.com", "Citizen@123456")
    now = datetime.now(timezone.utc)
    draft_res = client.post(
        "/api/v1/alerts/draft",
        headers=h_off,
        json={
            "type": "flood",
            "title": "Internal Draft Flood Alert",
            "description": "Draft advisory for officer review",
            "severity": "high",
            "issuer": "Mumbai EOC",
            "valid_from": now.isoformat(),
            "valid_to": (now + timedelta(hours=6)).isoformat(),
            "district_ids": [2],
        },
    )
    assert draft_res.status_code == 201, draft_res.text
    alert_id = draft_res.json()["id"]

    # Unauthenticated and citizen callers must be denied draft alerts
    assert client.get(f"/api/v1/alerts/{alert_id}").status_code == 403
    assert client.get(f"/api/v1/alerts/{alert_id}", headers=h_cit).status_code == 403
    # Officer can read draft
    assert client.get(f"/api/v1/alerts/{alert_id}", headers=h_off).status_code == 200


def test_officer_metrics_scopes_active_alerts_to_district(client: TestClient):
    h_pune = _auth(client, "officer_pune@disastermgmt.gov", "Officer@123456")
    h_mumbai = _auth(client, "officer_mumbai@disastermgmt.gov", "Officer@123456")
    before_mumbai = client.get("/api/v1/officer/metrics", headers=h_mumbai).json()["metrics"]["active_alerts"]

    now = datetime.now(timezone.utc)
    r = client.post(
        "/api/v1/alerts",
        headers=h_pune,
        json={
            "type": "flood",
            "title": "Pune Scoped Alert",
            "description": "Only affects Pune",
            "severity": "medium",
            "issuer": "Pune EOC",
            "valid_from": now.isoformat(),
            "valid_to": (now + timedelta(hours=6)).isoformat(),
            "district_ids": [4],
        },
    )
    assert r.status_code == 201, r.text
    after_mumbai = client.get("/api/v1/officer/metrics", headers=h_mumbai).json()["metrics"]["active_alerts"]
    assert after_mumbai == before_mumbai


def test_flood_v2_district_dfsi_provenance():
    mapped = flood_model_v2.predict(district_id=2, observations={"rainfall": {"values": {"rainfall_1h_mm": 10}}})
    assert mapped["feature_provenance"]["dfsi_score"] == "district_profile_dfsi"
    assert mapped["contributing_factors"]["dfsi_score"] == 18.0

    unmapped = flood_model_v2.predict(district_id=999, observations={"rainfall": {"values": {"rainfall_1h_mm": 10}}})
    assert unmapped["feature_provenance"]["dfsi_score"].startswith("training_median")


def test_login_throttle_fallback_without_redis():
    t = LoginThrottle(use_redis=False)
    for _ in range(5):
        assert t.retry_after("1.2.3.4", "u@example.com") == 0
        t.record_failure("1.2.3.4", "u@example.com")
    assert t.retry_after("1.2.3.4", "u@example.com") > 0
    t.reset("1.2.3.4", "u@example.com")
    assert t.retry_after("1.2.3.4", "u@example.com") == 0


def test_overview_includes_composite_risk_summary(client: TestClient):
    res = client.get("/api/v1/overview?district_id=2")
    assert res.status_code == 200
    re = res.json()["risk_estimates"]
    assert "composite_risk_level" in re
    assert "calculated_score" in re


def test_websocket_district_alerts_ping_and_broadcast(client: TestClient):
    status_res = client.get("/ws/status?district_id=2")
    assert status_res.status_code == 200
    assert status_res.json()["district_id"] == 2

    from app.api.v1.websocket import broadcast_alert_update, manager

    with client.websocket_connect("/ws/alerts/2") as ws:
        ws.send_json({"type": "ping"})
        pong = ws.receive_json()
        assert pong["type"] == "pong"

        ws.send_json({"type": "subscribe", "district_id": 3})
        ws.send_json({"type": "ping"})
        assert ws.receive_json()["type"] == "pong"

        assert hasattr(ws, "portal")
        ws.portal.call(broadcast_alert_update, 2, {"alert_id": 99, "title": "Flood Watch"})
        msg = ws.receive_json()
        assert msg["type"] == "alert_update"
        assert msg["data"]["alert"]["alert_id"] == 99

    assert manager.get_connection_count(2) >= 0  # closed cleanly on portal thread
    import time
    for _ in range(20):
        if manager.get_connection_count(2) == 0 and manager.get_connection_count(3) == 0:
            break
        time.sleep(0.02)
    assert manager.get_connection_count(2) == 0
    assert manager.get_connection_count(3) == 0
    assert client.get("/ws/status?district_id=2").json()["active_connections"] == 0


def test_officer_ws_blocks_anonymous_and_citizen_allows_officer(client: TestClient):
    from starlette.websockets import WebSocketDisconnect

    # 1. Anonymous rejected
    with pytest.raises(WebSocketDisconnect):
        with client.websocket_connect("/api/v1/officer/ws") as ws:
            ws.receive_text()

    # 2. Citizen token rejected
    cit_tok = _auth(client, "citizen@example.com", "Citizen@123456")["Authorization"].split(" ", 1)[1]
    with pytest.raises(WebSocketDisconnect):
        with client.websocket_connect(f"/api/v1/officer/ws?token={cit_tok}") as ws:
            ws.receive_text()

    # 3. Officer token accepted
    off_tok = _auth(client, "officer_mumbai@disastermgmt.gov", "Officer@123456")["Authorization"].split(" ", 1)[1]
    with client.websocket_connect(f"/api/v1/officer/ws?token={off_tok}") as ws:
        ws.send_text("ping")
        assert ws.receive_text() == "pong"


def test_citizen_blocked_from_all_admin_and_officer_apis(client: TestClient):
    cit_headers = _auth(client, "citizen@example.com", "Citizen@123456")

    protected_calls = [
        ("GET", "/api/v1/officer/metrics", None),
        ("GET", "/api/v1/officer/reports", None),
        ("GET", "/api/v1/audit/events", None),
        ("POST", "/api/v1/integrations/sync", None),
        ("POST", "/api/v1/intelligence/duplicates/cluster", {"district_id": 2}),
        ("POST", "/api/v1/replay/start", {"scenario": "monsoon_flood_scenario.json", "speed": 10.0}),
        ("POST", "/api/v1/replay/reset", None),
        ("POST", "/api/v1/response/route", {
            "origin": {"lat": 19.07, "lon": 72.87},
            "destination": {"lat": 19.10, "lon": 72.90},
            "flood_zones": [],
        }),
    ]

    for method, url, payload in protected_calls:
        anon_res = client.request(method, url, json=payload)
        assert anon_res.status_code in {401, 403}, f"Expected 401/403 for anon {method} {url}, got {anon_res.status_code}"

        cit_res = client.request(method, url, json=payload, headers=cit_headers)
        assert cit_res.status_code == 403, f"Expected 403 for citizen {method} {url}, got {cit_res.status_code}"


def test_citizen_map_forecast_and_safe_route(client: TestClient):
    f0 = client.get("/api/v1/map/forecast?district_id=2&horizon_hours=0")
    assert f0.status_code == 200, f0.text
    d0 = f0.json()
    assert d0["horizon_hours"] == 0
    assert d0["is_indicative"] is True
    assert len(d0["timeline"]) == 4

    f12 = client.get("/api/v1/map/forecast?district_id=2&horizon_hours=12")
    assert f12.status_code == 200, f12.text
    d12 = f12.json()
    assert d12["horizon_hours"] == 12
    assert d12["roads_at_risk_count"] >= d0["roads_at_risk_count"]
    assert d12["flood_zones"][0]["radius_m"] > d0["flood_zones"][0]["radius_m"]

    r_walk = client.post(
        "/api/v1/map/safe-route",
        json={"district_id": 2, "travel_mode": "walk", "preference": "safest", "horizon_hours": 12},
    )
    assert r_walk.status_code == 200, r_walk.text
    rw = r_walk.json()
    assert rw["travel_mode"] == "walk"
    assert "flood_zones" in rw
    assert rw["is_indicative"] is True
    if rw.get("found"):
        assert rw["estimated_minutes"] > 0
        assert len(rw["path"]) >= 2

    r_car = client.post(
        "/api/v1/map/safe-route",
        json={"district_id": 2, "travel_mode": "car", "preference": "fastest", "horizon_hours": 12},
    )
    assert r_car.status_code == 200, r_car.text
    rc = r_car.json()
    assert rc["travel_mode"] == "car"
    if rw.get("found") and rc.get("found"):
        assert rc["estimated_minutes"] < rw["estimated_minutes"]


def test_map_config_never_leaks_api_key_and_mitra_endpoint(client: TestClient, monkeypatch):
    from app.core.config import settings

    monkeypatch.setattr(settings, "MAP_PROVIDER", "maptiler")
    monkeypatch.setattr(settings, "MAP_API_KEY", "SUPER_SECRET_MAP_KEY_12345")
    res = client.get("/api/v1/map/config")
    assert res.status_code == 200, res.text
    cfg = res.json()
    assert cfg["has_api_key"] is True
    assert cfg["proxied"] is True
    assert cfg["tile_url"] == "/api/v1/map/tiles/{z}/{x}/{y}.png"
    assert "SUPER_SECRET_MAP_KEY_12345" not in res.text

    mitra_res = client.post(
        "/api/v1/overview/mitra",
        json={"district_id": 2, "query": "nearest shelter camp", "locale": "en"},
    )
    assert mitra_res.status_code == 200, mitra_res.text
    m = mitra_res.json()
    assert m["district_name"]
    assert m["is_indicative"] is True
    assert len(m["answer"]) > 10
