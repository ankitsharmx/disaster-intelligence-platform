from typing import List, Optional, Dict, Any
from datetime import datetime, timezone, timedelta
from fastapi import APIRouter, Depends, Query, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from sqlalchemy.orm import selectinload

from app.db.session import get_db
from app.models.alert import Alert, AlertArea
from app.models.geography import District, Facility
from app.models.hazard import HazardObservation
from app.response.impact import get_active_flood_zones, select_flood_safe_hubs
from app.models.user import User
from app.schemas.alert import (
    AlertOut,
    AlertCreate,
    AlertDraftCreate,
    AlertCancelRequest,
    FloodRainPredictRequest,
    FloodRainPredictResponse,
)
from app.api.deps import require_officer_or_above, get_current_user
from app.services.alert_service import alert_service
from app.intelligence.flood_ml_service import flood_ml_service
from app.intelligence.flood_risk import FloodRiskEngine
from app.integrations.weather import fetch_live_district_telemetry
from app.core.roles import Role

router = APIRouter(prefix="/alerts", tags=["Emergency Alerts"])


@router.get("", response_model=List[AlertOut])
async def list_alerts(
    district_id: Optional[int] = Query(None),
    severity: Optional[str] = Query(None),
    status: Optional[str] = Query(None),
    current_user: Optional[User] = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """
    List alerts. Citizens and unauthenticated users ONLY receive active alerts.
    Officers and Admins can query all statuses including drafts.
    """
    query = select(Alert).options(selectinload(Alert.areas))

    is_privileged = current_user and current_user.normalized_role in {
        Role.DISTRICT_OFFICER,
        Role.STATE_ADMIN,
        Role.SYSTEM_ADMIN,
    }

    if not is_privileged:
        query = query.filter(Alert.status == "active")
    elif status:
        query = query.filter(Alert.status == status)

    if severity:
        query = query.filter(Alert.severity == severity.lower())
    if district_id:
        query = query.join(Alert.areas).filter(AlertArea.district_id == district_id)

    result = await db.execute(query.order_by(Alert.created_at.desc()))
    return result.scalars().all()


@router.post("/predict-flood", response_model=FloodRainPredictResponse)
async def predict_flood_and_recommend_alert(
    req: FloodRainPredictRequest,
    current_user: User = Depends(require_officer_or_above),
    db: AsyncSession = Depends(get_db),
):
    """
    Runs the Maharashtra-trained Flood & Rain ML model + IMD/CWC rule engine on either:
    - mode='simulated': synthetic rainfall & river telemetry for exercises/testing
    - mode='live': real-time keyless Open-Meteo weather (72h history) + GloFAS river discharge
    Optionally creates a draft/active alert from the prediction.
    """
    d_res = await db.execute(select(District).filter(District.id == req.district_id))
    district = d_res.scalar_one_or_none()
    if not district:
        raise HTTPException(status_code=404, detail="District not found")

    observations: Dict[str, Any] = {}
    telemetry_source = "Simulated Telemetry"

    if req.mode == "live":
        lat = district.center_lat if district.center_lat is not None else 19.0760
        lon = district.center_lon if district.center_lon is not None else 72.8777
        try:
            observations = await fetch_live_district_telemetry(lat=lat, lon=lon, location_name=district.name)
            telemetry_source = "Live Open-Meteo + GloFAS (Keyless API)"
        except Exception:
            # Graceful fallback to latest stored DB observations
            q = (
                select(HazardObservation)
                .filter((HazardObservation.district_id == district.id) | (HazardObservation.district_id.is_(None)))
                .order_by(HazardObservation.observed_time.desc())
                .limit(10)
            )
            obs_res = await db.execute(q)
            for obs in obs_res.scalars().all():
                if obs.hazard_type not in observations:
                    observations[obs.hazard_type] = {"values": obs.values}
            telemetry_source = "Cached Database Observations (Live API Offline)"
    else:
        r24 = req.rainfall_24h_mm if req.rainfall_24h_mm > 0 else round(req.rainfall_1h_mm * 4.0, 2)
        r72 = req.rainfall_72h_mm if req.rainfall_72h_mm > 0 else round(r24 * 2.0, 2)
        observations["rainfall"] = {
            "values": {
                "rainfall_1h_mm": req.rainfall_1h_mm,
                "rainfall_24h_mm": r24,
                "rainfall_72h_mm": r72,
                "temperature_c": req.temperature_c,
                "humidity_pct": req.humidity_pct,
                "wind_speed_kmh": req.wind_speed_kmh,
                "source_api": "Simulated Telemetry",
            }
        }
        flood_vals: Dict[str, Any] = {
            "river_discharge_m3s": req.river_discharge_m3s,
            "discharge_change_24h": req.discharge_change_24h,
        }
        if req.water_level_meters is not None:
            flood_vals["water_level_meters"] = req.water_level_meters
            flood_vals["danger_mark_meters"] = req.danger_mark_meters
        observations["flood"] = {"values": flood_vals}

    ml_pred = flood_ml_service.predict(
        district_id=district.id,
        district_name=district.name,
        observations=observations,
    )
    rule_eval = FloodRiskEngine.calculate_risk(observations=observations, district_id=district.id)

    # Map combined ML + IMD/CWC risk to recommended alert severity
    rain_vals = observations.get("rainfall", {}).get("values", {})
    flood_vals = observations.get("flood", {}).get("values", {})
    r1h = float(rain_vals.get("rainfall_1h_mm", 0.0))
    r24h = float(rain_vals.get("rainfall_24h_mm", r1h * 4.0))
    r72h = float(rain_vals.get("rainfall_72h_mm", r24h * 2.0))
    q_m3s = float(flood_vals.get("river_discharge_m3s", 0.0))

    risk_lvl = (ml_pred.get("risk_level") or rule_eval.get("riskLevel") or "LOW").upper()
    rule_lvl = (rule_eval.get("riskLevel") or "LOW").upper()

    if rule_lvl == "CRITICAL" or r1h >= 70.0 or r24h >= 204.4:
        rec_severity = "critical"
        sev_label = "Red Alert: Extreme Flash Flood & Cloudburst Warning"
    elif risk_lvl == "HIGH" or rule_lvl == "HIGH":
        rec_severity = "high"
        sev_label = "Orange Alert: Heavy Rainfall & Flood Watch"
    elif risk_lvl == "MODERATE" or rule_lvl in ("MEDIUM", "MODERATE"):
        rec_severity = "medium"
        sev_label = "Yellow Advisory: Elevated Rain & Waterlogging Risk"
    else:
        rec_severity = "low"
        sev_label = "Normal Monsoon Status: Routine Monitoring"

    should_alert = risk_lvl in ("MODERATE", "HIGH") or rule_lvl in ("MEDIUM", "MODERATE", "HIGH", "CRITICAL")
    top_drivers = ", ".join(
        f"{d['feature']} ({d['value']})" for d in (ml_pred.get("top_drivers") or [])[:3]
    ) or "rainfall accumulation & district vulnerability"

    now = datetime.now(timezone.utc)

    # Flood-safe shelter filtering: never direct citizens to a shelter inside an active flood zone
    f_res = await db.execute(select(Facility).filter(Facility.district_id == district.id))
    district_facilities = f_res.scalars().all()
    active_zones = await get_active_flood_zones(db=db, district_id=district.id)
    ref_lat = district.center_lat if district.center_lat is not None else 19.0760
    ref_lon = district.center_lon if district.center_lon is not None else 72.8777
    hub_sel = select_flood_safe_hubs(
        facilities=district_facilities,
        ref_lat=ref_lat,
        ref_lon=ref_lon,
        active_zones=active_zones,
    )
    safe_hub = hub_sel["nearest_safe_hub"]
    skipped_hubs = hub_sel["skipped_flooded_hubs"]
    shelter_guidance = ""
    if safe_hub:
        shelter_guidance = f" Nearest flood-safe shelter/hub: {safe_hub.name} ({round((hub_sel['nearest_safe_dist_m'] or 0) / 1000, 1)} km)."
    if skipped_hubs:
        skipped_names = ", ".join(s["name"] for s in skipped_hubs[:2])
        shelter_guidance += f" Avoid flood-affected facility: {skipped_names}."

    rec_title = f"{sev_label} — {district.name}"
    rec_description = (
        f"[{telemetry_source}] Flood/Rain assessment for {district.name}: "
        f"Risk {risk_lvl} ({round(float(ml_pred.get('risk_probability', 0.0)) * 100, 1)}% calibrated probability; "
        f"ML={ml_pred.get('ml_level')}, IMD Rule={ml_pred.get('rule_level')}). "
        f"Observed/Input Rainfall: {r1h:.1f} mm/1h, {r24h:.1f} mm/24h, {r72h:.1f} mm/72h; "
        f"River Discharge: {q_m3s:.1f} m3/s. Key model drivers: {top_drivers}.{shelter_guidance} "
        f"Avoid low-lying underpasses, stay clear of swollen drains/rivers, and follow DDMA guidance."
    )
    recommended_alert = {
        "should_alert": should_alert,
        "type": "flood",
        "title": rec_title,
        "description": rec_description,
        "severity": rec_severity,
        "issuer": f"{district.name} Flood & Rain Intelligence Cell",
        "district_ids": [district.id],
        "valid_from": now.isoformat(),
        "valid_to": (now + timedelta(hours=12)).isoformat(),
        "is_official": req.is_official,
    }

    created_alert = None
    if req.auto_create_alert and (should_alert or req.force_create):
        created_alert = await alert_service.create_alert(
            db=db,
            user=current_user,
            type="flood",
            title=rec_title,
            description=rec_description,
            severity=rec_severity,
            issuer=recommended_alert["issuer"],
            valid_from=now,
            valid_to=now + timedelta(hours=12),
            district_ids=[district.id],
            is_official=req.is_official,
            as_draft=req.as_draft,
        )

    return FloodRainPredictResponse(
        district_id=district.id,
        district_name=district.name,
        mode=req.mode,
        telemetry={
            "source": telemetry_source,
            "rainfall_1h_mm": r1h,
            "rainfall_24h_mm": r24h,
            "rainfall_72h_mm": r72h,
            "humidity_pct": float(rain_vals.get("humidity_pct", req.humidity_pct)),
            "temperature_c": float(rain_vals.get("temperature_c", req.temperature_c)),
            "wind_speed_kmh": float(rain_vals.get("wind_speed_kmh", req.wind_speed_kmh)),
            "river_discharge_m3s": q_m3s,
            "observed_time": observations.get("observed_time", now.isoformat()),
        },
        ml_prediction=ml_pred,
        rule_assessment=rule_eval,
        recommended_alert=recommended_alert,
        flood_safe_shelters={
            "nearest_safe_hub": {
                "id": safe_hub.id,
                "name": safe_hub.name,
                "category": safe_hub.category,
                "distance_m": hub_sel["nearest_safe_dist_m"],
            } if safe_hub else None,
            "skipped_flooded_hubs": skipped_hubs,
            "active_flood_zones_count": hub_sel["active_flood_zones_count"],
        },
        created_alert=created_alert,
    )


@router.get("/{alert_id}", response_model=AlertOut)
async def get_alert(
    alert_id: int,
    current_user: Optional[User] = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(select(Alert).options(selectinload(Alert.areas)).filter(Alert.id == alert_id))
    alert = result.scalar_one_or_none()
    if not alert:
        raise HTTPException(status_code=404, detail="Alert not found")

    is_privileged = current_user and current_user.normalized_role in {
        Role.DISTRICT_OFFICER,
        Role.STATE_ADMIN,
        Role.SYSTEM_ADMIN,
    }
    if alert.status == "draft" and not is_privileged:
        raise HTTPException(status_code=403, detail="Draft alerts are restricted to authorized officers.")
    return alert


@router.post("", response_model=AlertOut, status_code=status.HTTP_201_CREATED)
async def issue_alert(
    alert_in: AlertCreate,
    current_user: User = Depends(require_officer_or_above),
    db: AsyncSession = Depends(get_db),
):
    """Issues an active alert. Strictly validates user district jurisdiction."""
    return await alert_service.create_alert(
        db=db,
        user=current_user,
        type=alert_in.type,
        title=alert_in.title,
        description=alert_in.description,
        severity=alert_in.severity,
        issuer=alert_in.issuer,
        valid_from=alert_in.valid_from,
        valid_to=alert_in.valid_to,
        district_ids=alert_in.district_ids or [],
        is_official=alert_in.is_official,
        as_draft=False,
    )


@router.post("/draft", response_model=AlertOut, status_code=status.HTTP_201_CREATED)
async def draft_alert(
    alert_in: AlertDraftCreate,
    current_user: User = Depends(require_officer_or_above),
    db: AsyncSession = Depends(get_db),
):
    """Creates an alert in DRAFT status. Not published to public feeds."""
    return await alert_service.create_alert(
        db=db,
        user=current_user,
        type=alert_in.type,
        title=alert_in.title,
        description=alert_in.description,
        severity=alert_in.severity,
        issuer=alert_in.issuer,
        valid_from=alert_in.valid_from,
        valid_to=alert_in.valid_to,
        district_ids=alert_in.district_ids or [],
        is_official=alert_in.is_official,
        as_draft=True,
    )


@router.post("/{alert_id}/issue", response_model=AlertOut)
async def issue_draft_alert(
    alert_id: int,
    current_user: User = Depends(require_officer_or_above),
    db: AsyncSession = Depends(get_db),
):
    """Transitions a draft alert to active status."""
    return await alert_service.issue_draft(db=db, user=current_user, alert_id=alert_id)


@router.post("/{alert_id}/cancel", response_model=AlertOut)
async def cancel_alert(
    alert_id: int,
    req: AlertCancelRequest = AlertCancelRequest(),
    current_user: User = Depends(require_officer_or_above),
    db: AsyncSession = Depends(get_db),
):
    """Cancels an alert with an audit log reason."""
    return await alert_service.cancel_alert(db=db, user=current_user, alert_id=alert_id, reason=req.reason or "")


@router.post("/{alert_id}/expire", response_model=AlertOut)
async def expire_alert(
    alert_id: int,
    current_user: User = Depends(require_officer_or_above),
    db: AsyncSession = Depends(get_db),
):
    """Manually expires an alert."""
    return await alert_service.expire_alert(db=db, user=current_user, alert_id=alert_id)
