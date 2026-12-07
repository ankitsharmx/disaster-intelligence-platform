"""
Disaster-aware routing.

Normal shortest-path routing ignores floods. Here every road segment (edge) is checked against
flood zones: segments inside a "closed" zone are removed, segments inside a "penalised" zone cost
more. A* (haversine heuristic, admissible because penalties are >= 1) then finds the safest feasible
route, and it is compared with the naive shortest route so the benefit is measurable.

Road data:
  * `build_grid_graph` makes a synthetic street grid over a bounding box (demo / tests).
  * 'RoadGraph.from_geojson_lines` loads real roads (LineString features, e.g. exported from OSM
    with osmnx / Overpass) so the same code runs on real networks.
"""
import heapq
import math
from dataclasses import dataclass, field
from typing import Dict, List, Optional, Sequence, Tuple

from app.response.geo_utils import haversine_m, midpoint

LatLon = Tuple[float, float]


@dataclass
class FloodZone:
    lat: float
    lon: float
    radius_m: float
    severity: float = 1.0      # 0..1 ; >= closed_threshold means the road is closed
    closed: bool = False       # explicit closure overrides severity


@dataclass
class RoadGraph:
    nodes: Dict[int, LatLon] = field(default_factory=dict)
    adj: Dict[int, List[Tuple[int, float]]] = field(default_factory=dict)  # node -> [(neighbour, length_m)]
    source: str = "synthetic grid (demo) - supply real roads via roads_geojson"

    def add_edge(self, a: int, b: int) -> None:
        d = haversine_m(*self.nodes[a], *self.nodes[b])
        self.adj.setdefault(a, []).append((b, d))
        self.adj.setdefault(b, []).append((a, d))

    def nearest_node(self, lat: float, lon: float) -> int:
        return min(self.nodes, key=lambda n: haversine_m(lat, lon, *self.nodes[n]))

    @classmethod
    def from_geojson_lines(cls, geojson: dict, precision: int = 5) -> "RoadGraph":
        g = cls(source="geojson road network")
        index: Dict[LatLon, int] = {}

        def nid(lon: float, lat: float) -> int:
            key = (round(lat, precision), round(lon, precision))
            if key not in index:
                index[key] = len(index)
                g.nodes[index[key]] = key
            return index[key]

        for feat in geojson.get("features", []):
            geom = feat.get("geometry", {})
            lines = [geom["coordinates"]] if geom.get("type") == "LineString" else (
                geom["coordinates"] if geom.get("type") == "MultiLineString" else [])
            for line in lines:
                for (lon1, lat1), (lon2, lat2) in zip(line, line[1:]):
                    a, b = nid(lon1, lat1), nid(lon2, lat2)
                    if a != b:
                        g.add_edge(a, b)
        return g


def build_grid_graph(min_lat: float, min_lon: float, max_lat: float, max_lon: float,
                     step_deg: float = 0.005) -> RoadGraph:
    """Synthetic 8-neighbour street grid (demo data - replace with real OSM roads)."""
    g = RoadGraph()
    rows = int(round((max_lat - min_lat) / step_deg)) + 1
    cols = int(round((max_lon - min_lon) / step_deg)) + 1
    for r in range(rows):
        for c in range(cols):
            g.nodes[r * cols + c] = (min_lat + r * step_deg, min_lon + c * step_deg)
    for r in range(rows):
        for c in range(cols):
            a = r * cols + c
            for dr, dc in ((0, 1), (1, 0), (1, 1), (1, -1)):
                rr, cc = r + dr, c + dc
                if 0 <= rr < rows and 0 <= cc < cols:
                    g.add_edge(a, rr * cols + cc)
    return g


def _edge_multiplier(a: LatLon, b: LatLon, zones: Sequence[FloodZone],
                     closed_threshold: float, max_penalty: float) -> float:
    """Return cost multiplier for an edge (math.inf = closed)."""
    mult = 1.0
    pts = (a, midpoint(a, b), b)
    for z in zones:
        if any(haversine_m(p[0], p[1], z.lat, z.lon) <= z.radius_m for p in pts):
            if z.closed or z.severity >= closed_threshold:
                return math.inf
            mult = max(mult, 1.0 + z.severity * (max_penalty - 1.0))
    return mult


def astar(graph: RoadGraph, start: int, goal: int, zones: Sequence[FloodZone] = (),
          closed_threshold: float = 0.8, max_penalty: float = 5.0):
    """A* over the graph; returns (path node ids, cost_m, real_length_m) or None if unreachable."""
    goal_ll = graph.nodes[goal]
    open_heap = [(0.0, start)]
    g_cost = {start: 0.0}
    came: Dict[int, int] = {}
    mult_cache: Dict[Tuple[int, int], float] = {}
    while open_heap:
        _, cur = heapq.heappop(open_heap)
        if cur == goal:
            path = [cur]
            while cur in came:
                cur = came[cur]
                path.append(cur)
            path.reverse()
            real = sum(haversine_m(*graph.nodes[a], *graph.nodes[b]) for a, b in zip(path, path[1:]))
            return path, g_cost[goal], real
        for nxt, length in graph.adj.get(cur, []):
            key = (min(cur, nxt), max(cur, nxt))
            if key not in mult_cache:
                mult_cache[key] = _edge_multiplier(graph.nodes[cur], graph.nodes[nxt], zones,
                                                   closed_threshold, max_penalty)
            m = mult_cache[key]
            if math.isinf(m):
                continue
            ng = g_cost[cur] + length * m
            if ng < g_cost.get(nxt, math.inf):
                g_cost[nxt] = ng
                came[nxt] = cur
                heapq.heappush(open_heap, (ng + haversine_m(*graph.nodes[nxt], *goal_ll), nxt))
    return None


def _route_touches_flood(graph: RoadGraph, path: List[int], zones: Sequence[FloodZone]) -> int:
    n = 0
    for a, b in zip(path, path[1:]):
        if _edge_multiplier(graph.nodes[a], graph.nodes[b], zones, 2.0, 2.0) > 1.0:
            n += 1
    return n


def safest_route(graph: RoadGraph, origin: LatLon, destination: LatLon,
                 zones: Sequence[FloodZone] = (), speed_kmh: float = 30.0,
                 closed_threshold: float = 0.8, max_penalty: float = 5.0) -> Dict:
    s, t = graph.nearest_node(*origin), graph.nearest_node(*destination)
    naive = astar(graph, s, t, zones=())
    safe = astar(graph, s, t, zones=zones, closed_threshold=closed_threshold, max_penalty=max_penalty)
    if safe is None:
        return {"found": False, "reason": "No feasible route avoiding closed flood zones.",
                "naive_route_enters_flood": bool(naive and zones and _route_touches_flood(graph, naive[0], zones))}
    path, cost, length = safe
    naive_hits = _route_touches_flood(graph, naive[0], zones) if naive and zones else 0
    return {
        "found": True,
        "distance_m": round(length, 1),
        "estimated_minutes": round(length / 1000.0 / speed_kmh * 60.0, 1),
        "path": [{"lat": graph.nodes[n][0], "lon": graph.nodes[n][1]} for n in path],
        "flooded_segments_on_route": _route_touches_flood(graph, path, zones),
        "naive_path": [{"lat": graph.nodes[n][0], "lon": graph.nodes[n][1]} for n in naive[0]] if naive else [],
        "naive_route_distance_m": round(naive[2], 1) if naive else None,
        "naive_route_flooded_segments": naive_hits,
        "naive_route_enters_flood": naive_hits > 0,
        "detour_m": round(length - naive[2], 1) if naive else None,
        "method": "A* with flood-penalised / closed edges (haversine heuristic)",
        "road_data": graph.source,
    }


def _is_point_flooded(lat: float, lon: float, zones: Sequence[FloodZone]) -> bool:
    return any(haversine_m(lat, lon, z.lat, z.lon) <= z.radius_m for z in zones)


def find_evacuation_route(
    origin: LatLon,
    facilities: Sequence[Dict],
    zones: Sequence[FloodZone] = (),
    category: Optional[str] = "shelter",
    roads_geojson: Optional[dict] = None,
    max_grid_span_deg: float = 0.5,
    speed_kmh: float = 30.0,
    closed_threshold: float = 0.8,
    max_penalty: float = 5.0,
) -> Dict:
    """
    Find the safest reachable emergency facility (shelter or hospital) avoiding flood zones.
    Excludes facilities that sit inside active flood zones and evaluates flood-aware A* routes.
    """
    candidates = [
        f for f in facilities
        if (not category or f.get("category") == category)
        and not _is_point_flooded(f["latitude"], f["longitude"], zones)
    ]
    if not candidates:
        return {
            "found": False,
            "reason": f"No unflooded '{category or 'emergency'}' facilities available in this district.",
            "candidates_evaluated": 0,
        }

    candidates.sort(key=lambda f: haversine_m(origin[0], origin[1], f["latitude"], f["longitude"]))

    best_route: Optional[Dict] = None
    best_fac: Optional[Dict] = None
    evaluated = 0

    for fac in candidates[:5]:
        dest = (fac["latitude"], fac["longitude"])
        if roads_geojson:
            graph = RoadGraph.from_geojson_lines(roads_geojson)
            if not graph.nodes:
                continue
        else:
            lats = [origin[0], dest[0]]
            lons = [origin[1], dest[1]]
            if max(lats) - min(lats) > max_grid_span_deg or max(lons) - min(lons) > max_grid_span_deg:
                continue
            margin = 0.03
            graph = build_grid_graph(min(lats) - margin, min(lons) - margin, max(lats) + margin, max(lons) + margin)

        evaluated += 1
        route = safest_route(
            graph,
            origin,
            dest,
            zones=zones,
            speed_kmh=speed_kmh,
            closed_threshold=closed_threshold,
            max_penalty=max_penalty,
        )
        if route.get("found"):
            if best_route is None or route["distance_m"] < best_route["distance_m"]:
                best_route = route
                best_fac = fac

    if not best_route or not best_fac:
        return {
            "found": False,
            "reason": "All safe facilities are unreachable or outside routing bounds.",
            "candidates_evaluated": evaluated,
        }

    return {
        **best_route,
        "target_facility": {
            "id": best_fac.get("id"),
            "name": best_fac["name"],
            "category": best_fac["category"],
            "latitude": best_fac["latitude"],
            "longitude": best_fac["longitude"],
            "capacity": best_fac.get("capacity"),
            "contact_number": best_fac.get("contact_number"),
        },
        "candidates_evaluated": evaluated,
    }

