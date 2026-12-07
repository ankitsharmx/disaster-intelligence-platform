from typing import Optional, List, Dict, Any, Literal
from datetime import datetime
from pydantic import BaseModel, ConfigDict, Field


class AlertAreaOut(BaseModel):
    id: int
    alert_id: int
    district_id: Optional[int] = None
    boundary_geojson: Optional[Dict[str, Any]] = None

    model_config = ConfigDict(from_attributes=True)


class AlertCreate(BaseModel):
    type: str
    title: str
    description: str
    severity: str  # low, medium, high, critical
    issuer: str
    valid_from: datetime
    valid_to: datetime
    district_ids: Optional[List[int]] = []
    is_official: Optional[bool] = None


class AlertDraftCreate(AlertCreate):
    pass


class AlertCancelRequest(BaseModel):
    reason: Optional[str] = "Disaster condition neutralized or alert superseded"


class AlertOut(BaseModel):
    id: int
    type: str
    title: str
    description: str
    severity: str
    issuer: str
    is_official: bool
    valid_from: datetime
    valid_to: datetime
    status: str
    created_by_user_id: Optional[int] = None
    created_at: datetime
    updated_at: Optional[datetime] = None
    areas: List[AlertAreaOut] = []

    model_config = ConfigDict(from_attributes=True)


class FloodRainPredictRequest(BaseModel):
    district_id: int
    mode: Literal["simulated", "live"] = "simulated"
    rainfall_1h_mm: float = Field(0.0, ge=0, le=600)
    rainfall_24h_mm: float = Field(0.0, ge=0, le=2000)
    rainfall_72h_mm: float = Field(0.0, ge=0, le=3000)
    temperature_c: float = Field(27.0, ge=-10, le=60)
    humidity_pct: float = Field(75.0, ge=0, le=100)
    wind_speed_kmh: float = Field(15.0, ge=0, le=300)
    river_discharge_m3s: float = Field(0.0, ge=0, le=100000)
    discharge_change_24h: float = Field(0.0, ge=-50000, le=50000)
    water_level_meters: Optional[float] = Field(None, ge=0, le=100)
    danger_mark_meters: float = Field(4.5, ge=0.1, le=100)
    auto_create_alert: bool = False
    as_draft: bool = True
    is_official: bool = False
    force_create: bool = False


class FloodRainPredictResponse(BaseModel):
    district_id: int
    district_name: str
    mode: str
    telemetry: Dict[str, Any]
    ml_prediction: Dict[str, Any]
    rule_assessment: Dict[str, Any]
    recommended_alert: Dict[str, Any]
    flood_safe_shelters: Optional[Dict[str, Any]] = None
    created_alert: Optional[AlertOut] = None
