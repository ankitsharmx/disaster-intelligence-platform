"""
Landslide dataset v2 - terrain from a REAL DEM, matched negatives.

Problem with v1 (process_landslide_data.py):
  * positive terrain values were drawn with np.random.uniform from hand-picked ranges per region
  * negatives were generated from "plains" ranges, and is_mountainous == label
  => the classifier only learned "hills vs plains" from synthetic numbers (all metrics = 1.0).

v2 fixes the data design:
  * elevation / slope / relief are SAMPLED from a real DEM (SRTM / Copernicus GLO-30 GeoTIFF you supply)
  * negatives are drawn from the SAME hilly region (slope >= MIN_SLOPE) at least MIN_DIST_KM from any event,
    so the model must learn which hillsides fail, not just "mountain vs plain"
  * is_mountainous / zone name are NOT features

Usage:
  python ml/preprocessing/process_landslide_data_v2.py --dem path/to/dem.tif
Requires: rasterio (pip install rasterio). Not run in CI because the DEM is not bundled.
"""
import argparse
from pathlib import Path

import numpy as np
import pandas as pd

MIN_SLOPE_DEG = 8.0
MIN_DIST_KM = 5.0


def slope_degrees(dem: np.ndarray, cell_size_m: float) -> np.ndarray:
    gy, gx = np.gradient(dem.astype(float), cell_size_m)
    return np.degrees(np.arctan(np.hypot(gx, gy)))


def local_relief(dem: np.ndarray, win: int = 5) -> np.ndarray:
    pad = win // 2
    padded = np.pad(dem.astype(float), pad, mode="edge")
    out = np.zeros_like(dem, dtype=float)
    for r in range(dem.shape[0]):
        for c in range(dem.shape[1]):
            w = padded[r:r + win, c:c + win]
            out[r, c] = w.max() - w.min()
    return out


def sample_terrain(dem, slope, relief, rows, cols):
    return pd.DataFrame({"elevation_m": dem[rows, cols], "slope_deg": slope[rows, cols],
                         "terrain_relief_m": relief[rows, cols]})


def matched_negative_cells(slope: np.ndarray, event_rc: np.ndarray, cell_km: float, n: int, seed: int = 42):
    """Random hilly cells (slope >= MIN_SLOPE_DEG) that are >= MIN_DIST_KM from every event cell."""
    rng = np.random.RandomState(seed)
    cand = np.argwhere(slope >= MIN_SLOPE_DEG)
    rng.shuffle(cand)
    min_cells = MIN_DIST_KM / cell_km
    chosen = []
    for rc in cand:
        if len(event_rc) and np.min(np.hypot(*(event_rc - rc).T)) < min_cells:
            continue
        chosen.append(rc)
        if len(chosen) == n:
            break
    return np.array(chosen)


def build(dem_path: Path, events_csv: Path, out_path: Path):
    import rasterio  # lazy import: only needed when real data is processed
    with rasterio.open(dem_path) as src:
        dem = src.read(1).astype(float)
        cell_deg = abs(src.transform.a)
        lat0 = (src.bounds.top + src.bounds.bottom) / 2
        cell_m = cell_deg * 111320 * np.cos(np.radians(lat0))
        ev = pd.read_csv(events_csv)
        ev = ev[(ev["country_name"] == "India")].dropna(subset=["latitude", "longitude"])
        rc = np.array([src.index(lon, lat) for lat, lon in zip(ev["latitude"], ev["longitude"])])
    inside = (rc[:, 0] >= 0) & (rc[:, 0] < dem.shape[0]) & (rc[:, 1] >= 0) & (rc[:, 1] < dem.shape[1])
    rc = rc[inside]
    slope, relief = slope_degrees(dem, cell_m), local_relief(dem)
    pos = sample_terrain(dem, slope, relief, rc[:, 0], rc[:, 1]).assign(landslide_occurred=1)
    neg_rc = matched_negative_cells(slope, rc, cell_m / 1000.0, len(pos))
    neg = sample_terrain(dem, slope, relief, neg_rc[:, 0], neg_rc[:, 1]).assign(landslide_occurred=0)
    df = pd.concat([pos, neg], ignore_index=True)
    df.to_parquet(out_path, index=False)
    print(f"Saved {len(df)} rows ({int(df.landslide_occurred.sum())} positive) to {out_path}")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--dem", required=True, type=Path)
    ap.add_argument("--events", type=Path, default=Path("data/raw/landslide/nasa/Global_Landslide_Catalog_Export.csv"))
    ap.add_argument("--out", type=Path, default=Path("data/processed/landslide/landslide_dataset_v2.parquet"))
    a = ap.parse_args()
    build(a.dem, a.events, a.out)
