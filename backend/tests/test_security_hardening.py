"""Security regression suite covering P0/P1 audit hardening."""
import io
from fastapi.testclient import TestClient

from app.core.rate_limit import (
    login_throttle,
    report_submit_limiter,
    media_upload_limiter,
    mitra_rate_limiter,
)


def _login(client: TestClient, email: str, pwd: str) -> dict:
    r = client.post("/api/v1/auth/login", json={"email": email, "password": pwd})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


def _png_file(name: str = "evidence.png"):
    return {"file": (name, io.BytesIO(b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR" + b"X" * 64), "image/png")}


def test_health_reports_connected_database(client: TestClient):
    res = client.get("/health")
    assert res.status_code == 200
    body = res.json()
    assert body["status"] == "healthy"
    assert body["database"] == "connected"


def test_weak_password_rejected_on_register_and_provision(client: TestClient):
    weak_register = client.post(
        "/api/v1/auth/register",
        json={"email": "weak@example.com", "full_name": "Weak", "password": "123456"},
    )
    assert weak_register.status_code == 422

    admin_headers = _login(client, "admin@disastermgmt.gov", "Admin@123456")
    weak_provision = client.post(
        "/api/v1/auth/provision",
        headers=admin_headers,
        json={
            "email": "weak_officer@disastermgmt.gov",
            "full_name": "Weak Officer",
            "role": "district_officer",
            "assigned_district_id": 2,
            "password": "simplepassword",
        },
    )
    assert weak_provision.status_code == 422


def test_null_island_and_out_of_district_coords_rejected(client: TestClient):
    report_submit_limiter.clear_all()
    for lat, lon in [(0.0, 0.0), (5.0, 70.0), (28.6139, 77.2090)]:
        res = client.post(
            "/api/v1/reports",
            json={
                "type": "flood",
                "description": "Coordinate validation security check report",
                "latitude": lat,
                "longitude": lon,
            },
        )
        assert res.status_code == 422, f"Expected 422 for ({lat}, {lon}), got {res.status_code}: {res.text}"


def test_anonymous_cannot_upload_to_user_report_and_protected_media_access(client: TestClient):
    report_submit_limiter.clear_all()
    media_upload_limiter.clear_all()
    cit_headers = _login(client, "citizen@example.com", "Citizen@123456")
    mumbai_off = _login(client, "officer_mumbai@disastermgmt.gov", "Officer@123456")
    pune_off = _login(client, "officer_pune@disastermgmt.gov", "Officer@123456")

    # 1. Authenticated citizen submits a report
    create_res = client.post(
        "/api/v1/reports",
        headers=cit_headers,
        json={
            "type": "flood",
            "description": "Owned report requiring protected photo privacy",
            "latitude": 19.12,
            "longitude": 72.88,
        },
    )
    assert create_res.status_code == 201, create_res.text
    report_id = create_res.json()["id"]

    # 2. Unauthenticated attacker tries to upload media to user-owned report -> 403
    anon_attack = client.post(f"/api/v1/reports/{report_id}/media", files=_png_file("attack.png"))
    assert anon_attack.status_code == 403

    # 3. Owner uploads valid media -> 201
    owner_up = client.post(f"/api/v1/reports/{report_id}/media", headers=cit_headers, files=_png_file("owner.png"))
    assert owner_up.status_code == 201, owner_up.text
    media_id = owner_up.json()["id"]

    # 4. Static /uploads route must no longer exist
    assert client.get("/uploads/nonexistent.png").status_code == 404

    # 5. Unverified report media: denied for public, denied for Pune officer, allowed for owner & Mumbai officer
    assert client.get(f"/api/v1/reports/{report_id}/media/{media_id}").status_code == 403
    assert client.get(f"/api/v1/reports/{report_id}/media/{media_id}", headers=pune_off).status_code == 403
    assert client.get(f"/api/v1/reports/{report_id}/media/{media_id}", headers=cit_headers).status_code == 200
    assert client.get(f"/api/v1/reports/{report_id}/media/{media_id}", headers=mumbai_off).status_code == 200

    # 6. Once officer verifies the report, public view of the photo works cleanly
    verify_res = client.post(
        f"/api/v1/officer/reports/{report_id}/review",
        headers=mumbai_off,
        json={"decision": "verified", "notes": "Verified photo report"},
    )
    assert verify_res.status_code == 200
    assert client.get(f"/api/v1/reports/{report_id}/media/{media_id}").status_code == 200


def test_anonymous_report_scoped_upload_token(client: TestClient):
    report_submit_limiter.clear_all()
    media_upload_limiter.clear_all()

    anon_rep = client.post(
        "/api/v1/reports",
        json={
            "type": "waterlogging",
            "description": "Anonymous roadside drainage overflow in Andheri",
            "latitude": 19.12,
            "longitude": 72.88,
        },
    )
    assert anon_rep.status_code == 201, anon_rep.text
    data = anon_rep.json()
    report_id = data["id"]
    upload_token = data.get("upload_token")
    assert upload_token

    # Upload token cannot act as user session JWT
    assert client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {upload_token}"}).status_code == 401

    # Without token, anonymous upload is rejected
    assert client.post(f"/api/v1/reports/{report_id}/media", files=_png_file()).status_code == 403

    # With valid X-Upload-Token, creator attaches photo cleanly
    up_ok = client.post(
        f"/api/v1/reports/{report_id}/media",
        headers={"X-Upload-Token": upload_token},
        files=_png_file("anon_proof.png"),
    )
    assert up_ok.status_code == 201, up_ok.text


def test_audit_logging_and_token_revocation_and_deactivation(client: TestClient):
    login_throttle.clear_all()
    admin_headers = _login(client, "admin@disastermgmt.gov", "Admin@123456")

    # Register disposable test user
    reg = client.post(
        "/api/v1/auth/register",
        json={"email": "lifecycle_user@example.com", "full_name": "Lifecycle", "password": "UserPass@2026"},
    )
    assert reg.status_code == 201
    user_id = reg.json()["id"]

    # Wrong password generates login_failed audit log
    bad_login = client.post(
        "/api/v1/auth/login",
        json={"email": "lifecycle_user@example.com", "password": "WrongPassword@99"},
    )
    assert bad_login.status_code == 400

    # Login succeeds & generates login_success audit log
    user_headers = _login(client, "lifecycle_user@example.com", "UserPass@2026")
    assert client.get("/api/v1/auth/me", headers=user_headers).status_code == 200

    # Logout revokes active JWT immediately
    logout_res = client.post("/api/v1/auth/logout", headers=user_headers)
    assert logout_res.status_code == 200
    assert client.get("/api/v1/auth/me", headers=user_headers).status_code == 401

    # Re-login and change password revokes old token and validates new password
    h2 = _login(client, "lifecycle_user@example.com", "UserPass@2026")
    cp = client.post(
        "/api/v1/auth/change-password",
        headers=h2,
        json={"current_password": "UserPass@2026", "new_password": "NewUserPass@2026"},
    )
    assert cp.status_code == 200
    assert client.get("/api/v1/auth/me", headers=h2).status_code == 401

    h3 = _login(client, "lifecycle_user@example.com", "NewUserPass@2026")
    # Admin deactivates account -> existing JWT immediately blocked
    deact = client.patch(
        f"/api/v1/auth/users/{user_id}/status",
        headers=admin_headers,
        json={"is_active": False},
    )
    assert deact.status_code == 200
    assert deact.json()["is_active"] is False
    assert client.get("/api/v1/auth/me", headers=h3).status_code == 401

    # Verify audit trail recorded auth events
    events = client.get("/api/v1/audit/events?limit=100", headers=admin_headers).json()
    actions = {e["action"] for e in events}
    assert {"login_failed", "login_success", "user_logout", "password_changed", "user_deactivated"}.issubset(actions)


def test_rate_limit_on_reports_and_mitra(client: TestClient):
    report_submit_limiter.clear_all()
    mitra_rate_limiter.clear_all()


def test_nearby_emergency_hubs_and_custom_live_safe_route(client: TestClient):
    hubs_res = client.get("/api/v1/locations/nearby-hubs?latitude=19.12&longitude=72.88&radius_m=15000&live=false")
    assert hubs_res.status_code == 200, hubs_res.text
    payload = hubs_res.json()
    assert payload["user_coordinates"] == {"latitude": 19.12, "longitude": 72.88}
    assert len(payload["hubs"]) >= 1
    assert "counts_by_category" in payload

    # Custom target safe-route preserves live GPS origin anywhere
    route_res = client.post(
        "/api/v1/map/safe-route",
        json={
            "district_id": 2,
            "origin_lat": 28.6139,
            "origin_lon": 77.2090,
            "target_lat": 28.6250,
            "target_lon": 77.2200,
            "target_name": "Delhi Live Hospital",
            "target_category": "hospital",
            "travel_mode": "walk",
            "preference": "safest",
        },
    )
    assert route_res.status_code == 200, route_res.text
    rdata = route_res.json()
    assert rdata["found"] is True
    assert abs(rdata["origin"]["lat"] - 28.6139) < 0.001
    assert rdata["target_facility"]["name"] == "Delhi Live Hospital"


    statuses_rep = []
    for i in range(18):
        r = client.post(
            "/api/v1/reports",
            json={
                "type": "flood",
                "description": f"Rate limit stress test report number {i}",
                "latitude": 19.12,
                "longitude": 72.88,
            },
        )
        statuses_rep.append(r.status_code)
    assert 429 in statuses_rep, f"Expected 429 from report submit limiter, got {statuses_rep}"

    statuses_mitra = []
    for _ in range(15):
        m = client.post(
            "/api/v1/overview/mitra",
            json={"district_id": 2, "query": "Where is shelter?", "locale": "te"},
        )
        statuses_mitra.append(m.status_code)
        if m.status_code == 200:
            assert m.json().get("locale") == "te"
    assert 429 in statuses_mitra, f"Expected 429 from mitra rate limiter, got {statuses_mitra}"

    report_submit_limiter.clear_all()
    mitra_rate_limiter.clear_all()


def test_nearby_emergency_hubs_and_custom_live_safe_route(client: TestClient):
    hubs_res = client.get("/api/v1/locations/nearby-hubs?latitude=19.12&longitude=72.88&radius_m=15000&live=false")
    assert hubs_res.status_code == 200, hubs_res.text
    payload = hubs_res.json()
    assert payload["user_coordinates"] == {"latitude": 19.12, "longitude": 72.88}
    assert len(payload["hubs"]) >= 1
    assert "counts_by_category" in payload

    # Custom target safe-route preserves live GPS origin anywhere
    route_res = client.post(
        "/api/v1/map/safe-route",
        json={
            "district_id": 2,
            "origin_lat": 28.6139,
            "origin_lon": 77.2090,
            "target_lat": 28.6250,
            "target_lon": 77.2200,
            "target_name": "Delhi Live Hospital",
            "target_category": "hospital",
            "travel_mode": "walk",
            "preference": "safest",
        },
    )
    assert route_res.status_code == 200, route_res.text
    rdata = route_res.json()
    assert rdata["found"] is True
    assert abs(rdata["origin"]["lat"] - 28.6139) < 0.001
    assert rdata["target_facility"]["name"] == "Delhi Live Hospital"

