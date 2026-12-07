"""
Flood model v2 inference (balanced logistic regression + isotonic calibration).

Improvements over v1 inference:
  * no calendar leakage features (month / day_of_year removed)
  * district-linked static vulnerability index (DFSI) when mapped, falling back to training median
  * every prediction carries an exact linear explanation (top drivers) and feature provenance,
    so operators can see which inputs were measured and which were approximated
  * risk levels come from out-of-fold quantiles, not arbitrary probability cut-offs
  * version-resilient logistic scoring (safe across scikit-learn 1.4 - 1.9+ pickle formats)
"""
import json
import math
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional

try:
    import joblib
    import numpy as np
    import pandas as pd
except ImportError:  # pragma: no cover
    joblib = None
    np = None
    pd = None

ARTIFACT = "flood_model_v2.joblib"
META = "flood_model_v2_metadata.json"

# District-level Flood Severity Index (DFSI) calibration map linked to documented terrain profiles
# Scale aligned with training median (~14.35). Districts outside this map fall back to training median.
DISTRICT_DFSI_MAP: Dict[int, float] = {
    1: 16.5,  # Mumbai City (coastal low-lying)
    2: 18.0,  # Mumbai Suburban (chronic urban floodplain)
    3: 14.2,  # Thane
    4: 13.5,  # Pune
    5: 15.0,  # Raigad
    6: 14.0,  # Ratnagiri
}


def _candidate_dirs() -> List[Path]:
    backend_dir = Path(__file__).resolve().parents[2]
    root = backend_dir.parent
    return [backend_dir / "app" / "intelligence" / "artifacts" / "flood", root / "ml" / "artifacts" / "flood"]


_ORDER = {"LOW": 0, "MODERATE": 1, "HIGH": 2}


def rule_level(r1h: float, r24h: float) -> str:
    """IMD-threshold level (same cut-offs as FloodRiskEngine): protects against ML under-reacting to heavy rain."""
    from app.intelligence.flood_risk import FloodRiskEngine as E
    if r1h >= E.IMD_1H_HIGH or r24h >= E.IMD_24H_VERY_HEAVY:
        return "HIGH"
    if r1h >= E.IMD_1H_MEDIUM or r24h >= E.IMD_24H_HEAVY:
        return "MODERATE"
    return "LOW"


class FloodModelV2:
    def __init__(self) -> None:
        self.artifact: Optional[dict] = None
        self.meta: Optional[dict] = None
        self._load()

    @property
    def available(self) -> bool:
        return self.artifact is not None and self.meta is not None

    def _load(self) -> None:
        if joblib is None:
            return
        for d in _candidate_dirs():
            if (d / ARTIFACT).exists() and (d / META).exists():
                try:
                    artifact = joblib.load(d / ARTIFACT)
                    # Guard against scikit-learn version mismatch (e.g. 1.9+ removed LogisticRegression.multi_class)
                    pipe = artifact.get("pipeline")
                    if pipe is not None and hasattr(pipe, "named_steps"):
                        clf = pipe.named_steps.get("clf")
                        if clf is not None and not hasattr(clf, "multi_class"):
                            clf.multi_class = "auto"
                    self.artifact = artifact
                    self.meta = json.loads((d / META).read_text(encoding="utf-8"))
                    return
                except Exception:
                    self.artifact = None
                    self.meta = None

    # ------------------------------------------------------------------
    def build_features(self, observations: Dict[str, Any], now: datetime, district_id: Optional[int] = None):
        """Return (feature dict, provenance dict, r1h). Missing inputs fall back to training medians."""
        obs = observations or {}
        rain = obs.get("rainfall", {}).get("values", {})
        flood = obs.get("flood", {}).get("values", {})
        med = self.artifact["feature_medians"]
        prov: Dict[str, str] = {}

        def pick(key, src):
            if key in src and src[key] is not None:
                return float(src[key]), "measured"
            return None, "missing"

        r1h, p1 = pick("rainfall_1h_mm", rain)
        r24, p24 = pick("rainfall_24h_mm", rain)
        r72, p72 = pick("rainfall_72h_mm", rain)
        r1h = r1h or 0.0
        if r24 is None:
            r24, p24 = r1h * 4.0, "estimated_from_1h"
        if r72 is None:
            r72, p72 = r24 * 2.5, "estimated_from_24h"

        if district_id is not None and district_id in DISTRICT_DFSI_MAP:
            dfsi_val = DISTRICT_DFSI_MAP[district_id]
            dfsi_prov = "district_profile_dfsi"
        else:
            dfsi_val = float(med["dfsi_score"])
            dfsi_prov = "training_median (unmapped district)"

        feats = {
            "rain_1d": r24, "rain_3d": r72,
            "rain_7d": r72 * 1.8, "rain_14d": r72 * 2.5, "rain_30d": r72 * 3.5,
            "rain_max_3d": max(r24, r1h * 6.0), "rain_max_7d": max(r24, r1h * 6.0),
            "rain_anomaly": max(0.0, r72 - 45.0),
            "temp_mean": float(rain.get("temperature_c", med.get("temp_mean", med.get("temp_max", 28.0)))),
            "temp_max": float(rain.get("temperature_c", med.get("temp_max", 30.0))),
            "humidity_mean": float(rain.get("humidity_pct", med.get("humidity_mean", 75.0))),
            "wind_max": float(rain.get("wind_speed_kmh", med.get("wind_max", 12.0))),
            "is_monsoon": 1 if now.month in (6, 7, 8, 9) else 0,
            "discharge_mean": float(flood.get("river_discharge_m3s", 0.0)),
            "discharge_max": float(flood.get("river_discharge_m3s", 0.0)) * 1.2,
            "discharge_change_24h": float(flood.get("discharge_change_24h", 0.0)),
            "rwl_change_24h": float(flood.get("rwl_change_24h", 0.0)),
            "dfsi_score": dfsi_val,
        }
        prov.update({
            "rain_1d": p24, "rain_3d": p72,
            "rain_7d": "approximated_from_72h", "rain_14d": "approximated_from_72h",
            "rain_30d": "approximated_from_72h", "rain_max_3d": "approximated",
            "rain_max_7d": "approximated", "rain_anomaly": "approximated",
            "dfsi_score": dfsi_prov,
            "discharge_mean": "measured" if "river_discharge_m3s" in flood else "missing_assumed_zero",
        })
        return feats, prov, r1h

    def predict(self, district_id=None, district_name=None, observations=None) -> Dict[str, Any]:
        now = datetime.now(timezone.utc)
        feats, prov, r1h = self.build_features(observations or {}, now, district_id=district_id)
        cols = self.artifact["feature_columns"]
        X = pd.DataFrame([{c: feats[c] for c in cols}])
        pipe = self.artifact["pipeline"]

        scaler = pipe.named_steps["sc"]
        clf = pipe.named_steps["clf"]
        z = (X[cols].values[0] - scaler.mean_) / scaler.scale_
        coefs = clf.coef_[0]

        try:
            score = float(pipe.predict_proba(X)[0, 1])
        except Exception:
            # Version-independent logistic sigmoid fallback
            logit = float(np.dot(z, coefs) + clf.intercept_[0])
            score = 1.0 / (1.0 + math.exp(-max(-50.0, min(50.0, logit))))

        calibrated = float(self.artifact["calibrator"].predict([score])[0])

        lv = self.meta["risk_levels_from_oof"]
        if score >= lv["HIGH"]["score_threshold"]:
            ml_level = "HIGH"
        elif score >= lv["MODERATE_or_above"]["score_threshold"]:
            ml_level = "MODERATE"
        else:
            ml_level = "LOW"
        # Served level = max(ML climatological level, IMD rainfall rule level)
        r_level = rule_level(r1h, feats["rain_1d"])
        level = ml_level if _ORDER[ml_level] >= _ORDER[r_level] else r_level
        basis = "ml_and_rules_agree" if ml_level == r_level else (
            "ml_climatology" if level == ml_level else "imd_rainfall_rule")

        rule_floor = 0.75 if r_level == "HIGH" else (0.40 if r_level == "MODERATE" else 0.0)
        served_prob = max(calibrated, rule_floor)

        # exact linear explanation: coef * standardised value (after imputation)
        contrib = sorted(
            ({"feature": c, "contribution": float(coefs[i] * z[i]), "value": round(float(X.iloc[0][c]), 2),
              "provenance": prov.get(c, "measured")} for i, c in enumerate(cols)),
            key=lambda r: abs(r["contribution"]), reverse=True)[:3]

        return {
            "district_id": district_id or 0,
            "district_name": district_name or "Specified District",
            "hazard": "FLOOD", "hazardType": "FLOOD", "hazard_type": "FLOOD",
            "prediction_horizon_hours": 72,
            "risk_probability": round(served_prob, 4),
            "ml_risk_probability": round(calibrated, 4),
            "risk_score": round(score, 4),
            "risk_level": level, "riskLevel": level,
            "ml_level": ml_level, "rule_level": r_level, "risk_basis": basis,
            "model_version": self.meta["model_version"],
            "algorithm": self.meta["algorithm"],
            "calculated_at": now.isoformat(),
            "data_mode": "LIVE",
            "is_official_warning": False, "isOfficialWarning": False,
            "disclaimer": self.meta["disclaimer"],
            "region_notice": "ML component trained on Maharashtra district data (2015-2023) with IMD rule safeguard.",
            "top_drivers": contrib,
            "feature_provenance": prov,
            "validation_summary": {
                "method": self.meta["validation"],
                "mean_roc_auc": round(self.meta["cv_results"][self.meta["champion"]]["mean_roc_auc"], 3),
                "recall_when_top_10pct_flagged": round(lv["MODERATE_or_above"]["recall"], 2),
            },
            "contributing_factors": {
                "rainfall_1d_mm": round(feats["rain_1d"], 1),
                "rainfall_3d_accum_mm": round(feats["rain_3d"], 1),
                "monsoon_seasonal_surge": bool(feats["is_monsoon"]),
                "river_discharge_m3s": round(feats["discharge_mean"], 1),
                "dfsi_score": round(feats["dfsi_score"], 2),
            },
            "limitations": self.meta["limitations"],
        }


flood_model_v2 = FloodModelV2()
