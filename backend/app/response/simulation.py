"""What-if simulation: change rainfall / flood extent and compare projected outcomes with the baseline."""
from copy import deepcopy
from typing import Dict, Optional, Sequence

from app.intelligence.flood_ml_service import flood_ml_service
from app.response.impact import estimate_impact
from app.response.routing import FloodZone

_ORDER = {"LOW": 0, "MODERATE": 1, "HIGH": 2}


def _scale_rain(obs: Dict, factor: float) -> Dict:
    o = deepcopy(obs)
    vals = o.setdefault("rainfall", {}).setdefault("values", {})
    for k in ("rainfall_1h_mm", "rainfall_24h_mm", "rainfall_72h_mm"):
        if k in vals and vals[k] is not None:
            vals[k] = float(vals[k]) * factor
    return o


def run_what_if(observations: Dict, rainfall_multiplier: float, facilities: Sequence[Dict],
                base_zones: Sequence[FloodZone], shelter_capacity_factor: float = 1.0,
                district_id: Optional[int] = None) -> Dict:
    base_risk = flood_ml_service.predict(district_id=district_id, observations=observations)
    scen_obs = _scale_rain(observations, rainfall_multiplier)
    scen_risk = flood_ml_service.predict(district_id=district_id, observations=scen_obs)

    # flood footprint grows with the square root of the rainfall multiplier (area ~ volume)
    grow = max(rainfall_multiplier, 0.0) ** 0.5
    scen_zones = [FloodZone(z.lat, z.lon, z.radius_m * grow, z.severity, z.closed) for z in base_zones]

    base_imp = estimate_impact(facilities, base_zones)
    scen_imp = estimate_impact(facilities, scen_zones)
    scen_cap = int(scen_imp["usable_shelter_capacity"] * shelter_capacity_factor)

    return {
        "scenario": {"rainfall_multiplier": rainfall_multiplier, "shelter_capacity_factor": shelter_capacity_factor},
        "baseline": {"risk_level": base_risk["risk_level"], "risk_probability": base_risk["risk_probability"],
                     "facilities_exposed": base_imp["facilities_exposed"],
                     "usable_shelter_capacity": base_imp["usable_shelter_capacity"]},
        "projected": {"risk_level": scen_risk["risk_level"], "risk_probability": scen_risk["risk_probability"],
                      "risk_basis": scen_risk.get("risk_basis"),
                      "facilities_exposed": scen_imp["facilities_exposed"],
                      "exposed_by_category": scen_imp["exposed_by_category"],
                      "usable_shelter_capacity": scen_cap},
        "delta": {
            "risk_level_change": _ORDER[scen_risk["risk_level"]] - _ORDER[base_risk["risk_level"]],
            "additional_facilities_exposed": scen_imp["facilities_exposed"] - base_imp["facilities_exposed"],
            "shelter_capacity_change": scen_cap - base_imp["usable_shelter_capacity"],
        },
        "disclaimer": "Illustrative scenario analysis for decision support; not an official forecast.",
    }
