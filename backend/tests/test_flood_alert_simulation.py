from fastapi.testclient import TestClient


def _login(client: TestClient, email: str, password: str) -> dict:
    r = client.post("/api/v1/auth/login", json={"email": email, "password": password})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


def test_predict_flood_simulated_and_draft_creation(client: TestClient):
    headers = _login(client, "officer_mumbai@disastermgmt.gov", "Officer@123456")

    # 1. Calm simulation should return LOW and not create an alert when force_create=False
    calm = client.post(
        "/api/v1/alerts/predict-flood",
        headers=headers,
        json={
            "district_id": 2,
            "mode": "simulated",
            "rainfall_1h_mm": 0.0,
            "rainfall_24h_mm": 0.0,
            "rainfall_72h_mm": 0.0,
            "humidity_pct": 49.0,
            "temperature_c": 30.0,
            "auto_create_alert": True,
            "as_draft": True,
        },
    )
    assert calm.status_code == 200, calm.text
    c_body = calm.json()
    assert c_body["ml_prediction"]["risk_level"] == "LOW"
    assert c_body["recommended_alert"]["should_alert"] is False
    assert c_body["created_alert"] is None

    # 2. Cloudburst simulation should return HIGH, critical severity, and create a draft alert
    storm = client.post(
        "/api/v1/alerts/predict-flood",
        headers=headers,
        json={
            "district_id": 2,
            "mode": "simulated",
            "rainfall_1h_mm": 92.0,
            "rainfall_24h_mm": 220.0,
            "rainfall_72h_mm": 410.0,
            "humidity_pct": 96.0,
            "temperature_c": 25.0,
            "river_discharge_m3s": 850.0,
            "discharge_change_24h": 320.0,
            "auto_create_alert": True,
            "as_draft": True,
            "is_official": False,
        },
    )
    assert storm.status_code == 200, storm.text
    s_body = storm.json()
    assert s_body["ml_prediction"]["risk_level"] == "HIGH"
    assert s_body["recommended_alert"]["should_alert"] is True
    assert s_body["created_alert"] is not None
    assert s_body["created_alert"]["status"] == "draft"
    assert s_body["created_alert"]["severity"] == "critical"


def test_predict_flood_blocks_citizen(client: TestClient):
    headers = _login(client, "citizen@example.com", "Citizen@123456")
    res = client.post(
        "/api/v1/alerts/predict-flood",
        headers=headers,
        json={"district_id": 2, "mode": "simulated", "rainfall_1h_mm": 50.0},
    )
    assert res.status_code == 403


def test_mitra_skips_flooded_shelter(client: TestClient):
    import asyncio
    import app.db.session as session_module
    from app.models.geography import Facility

    async def _seed_second_hub():
        async with session_module.AsyncSessionLocal() as db:
            db.add(
                Facility(
                    name="Bandra Kurla Dry Shelter",
                    category="shelter",
                    district_id=2,
                    latitude=19.0650,
                    longitude=72.8680,
                    capacity=1200,
                )
            )
            await db.commit()

    asyncio.run(_seed_second_hub())

    citizen_h = _login(client, "citizen@example.com", "Citizen@123456")
    officer_h = _login(client, "officer_mumbai@disastermgmt.gov", "Officer@123456")

    facs = client.get("/api/v1/locations/facilities?district_id=2").json()
    safe_facs = [f for f in facs if f["category"] in ("shelter", "hospital")]
    assert len(safe_facs) >= 2

    target = safe_facs[0]

    # Submit & verify a flood report right next to `target`
    rep = client.post(
        "/api/v1/reports",
        headers=citizen_h,
        json={
            "type": "flood",
            "description": "Severe waist-deep flooding blocking access road to shelter.",
            "latitude": target["latitude"],
            "longitude": target["longitude"],
        },
    )
    assert rep.status_code == 201, rep.text
    rep_id = rep.json()["id"]

    rev = client.post(
        f"/api/v1/officer/reports/{rep_id}/review",
        headers=officer_h,
        json={"decision": "verified", "notes": "Confirmed flooding around hub"},
    )
    assert rev.status_code == 200, rev.text

    # Query Mitra right next to `target` — should skip `target` and route to a dry hub
    mitra = client.post(
        "/api/v1/overview/mitra",
        json={
            "district_id": 2,
            "query": "Where is the nearest safe shelter?",
            "locale": "en",
            "user_lat": target["latitude"],
            "user_lon": target["longitude"],
        },
    )
    assert mitra.status_code == 200, mitra.text
    body = mitra.json()
    assert body["flood_safe_filtering"] is True
    assert body["nearest_facility"]["id"] != target["id"]
    assert any(s["id"] == target["id"] for s in body["skipped_flooded_facilities"])
