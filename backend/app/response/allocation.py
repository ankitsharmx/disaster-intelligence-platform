"""
Resource allocation (ambulances, boats, rescue teams) to flood zones.

Formulated as a rectangular assignment problem solved optimally with the Hungarian algorithm
(scipy.optimize.linear_sum_assignment):
  * each zone exposes `demand` slots (units needed)
  * cost(resource, slot) = distance_km - risk_weight_km * zone_risk
    -> nearer resources preferred, and when resources are scarce the highest-risk zones are served first
"""
from typing import Dict, List

import numpy as np
from scipy.optimize import linear_sum_assignment

from app.response.geo_utils import haversine_m


def allocate_resources(resources: List[Dict], zones: List[Dict], risk_weight_km: float = 50.0) -> Dict:
    """
    resources: [{id, type, lat, lon}]   zones: [{id, name, lat, lon, risk (0..1), demand (int >=1)}]
    """
    if not resources or not zones:
        return {"assignments": [], "unmet_demand": {z["id"]: int(z.get("demand", 1)) for z in zones},
                "coverage": 0.0, "total_distance_km": 0.0}

    slots = []  # (zone, slot_index)
    for z in zones:
        for k in range(int(z.get("demand", 1))):
            slots.append(z)

    cost = np.zeros((len(resources), len(slots)))
    for i, r in enumerate(resources):
        for j, z in enumerate(slots):
            d_km = haversine_m(r["lat"], r["lon"], z["lat"], z["lon"]) / 1000.0
            cost[i, j] = d_km - risk_weight_km * float(z.get("risk", 0.5))

    rows, cols = linear_sum_assignment(cost)
    assignments, served = [], {z["id"]: 0 for z in zones}
    total_km = 0.0
    for i, j in zip(rows, cols):
        r, z = resources[i], slots[j]
        d_km = haversine_m(r["lat"], r["lon"], z["lat"], z["lon"]) / 1000.0
        total_km += d_km
        served[z["id"]] += 1
        assignments.append({"resource_id": r["id"], "resource_type": r.get("type", "unit"),
                            "zone_id": z["id"], "zone_name": z.get("name", z["id"]),
                            "zone_risk": float(z.get("risk", 0.5)), "distance_km": round(d_km, 2)})
    unmet = {z["id"]: int(z.get("demand", 1)) - served[z["id"]] for z in zones}
    total_demand = sum(int(z.get("demand", 1)) for z in zones)
    return {
        "assignments": sorted(assignments, key=lambda a: -a["zone_risk"]),
        "unmet_demand": unmet,
        "coverage": round(sum(served.values()) / total_demand, 3),
        "total_distance_km": round(total_km, 2),
        "method": "Hungarian algorithm (scipy linear_sum_assignment), risk-weighted distance cost",
    }
