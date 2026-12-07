"""
Keyless Maharashtra Flood & Rainfall Data Acquisition (2015-2023).

Downloads:
1. Open-Meteo Historical Weather Archive (daily temperature, humidity, precipitation,
   rain, wind speed) for 10 flood-prone Maharashtra districts (no API key required).
2. Open-Meteo GloFAS Flood API (daily river discharge & max discharge) for the same
   10 Maharashtra districts (no API key required).
3. IIT Delhi India Flood Inventory DFSI.csv from Zenodo record 16994648 (if reachable).

Outputs saved under data/raw/maharashtra_flood_rain/.
"""

import json
import logging
import time
from pathlib import Path
from typing import Any, Dict, List

import requests

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")
logger = logging.getLogger("mh_flood_rain_downloader")

ROOT = Path(__file__).resolve().parents[2]
OUT_DIR = ROOT / "data" / "raw" / "maharashtra_flood_rain"

# 10 Maharashtra districts (4 core app districts + 6 additional flood-active districts)
MAHARASHTRA_DISTRICTS: List[Dict[str, Any]] = [
    {"name": "Mumbai City", "ifi_name": "Mumbai", "lat": 18.96, "lon": 72.83, "dfsi_fallback": 16.5},
    {"name": "Mumbai Suburban", "ifi_name": "Mumbai Suburban", "lat": 19.12, "lon": 72.88, "dfsi_fallback": 18.0},
    {"name": "Thane", "ifi_name": "Thane", "lat": 19.25, "lon": 73.10, "dfsi_fallback": 14.2},
    {"name": "Pune", "ifi_name": "Pune", "lat": 18.52, "lon": 73.85, "dfsi_fallback": 13.5},
    {"name": "Raigad", "ifi_name": "Raigad", "lat": 18.52, "lon": 73.18, "dfsi_fallback": 15.0},
    {"name": "Ratnagiri", "ifi_name": "Ratnagiri", "lat": 16.99, "lon": 73.31, "dfsi_fallback": 14.0},
    {"name": "Kolhapur", "ifi_name": "Kolhapur", "lat": 16.70, "lon": 74.24, "dfsi_fallback": 15.5},
    {"name": "Sangli", "ifi_name": "Sangli", "lat": 16.85, "lon": 74.58, "dfsi_fallback": 14.8},
    {"name": "Nashik", "ifi_name": "Nashik", "lat": 20.00, "lon": 73.79, "dfsi_fallback": 13.8},
    {"name": "Nagpur", "ifi_name": "Nagpur", "lat": 21.15, "lon": 79.09, "dfsi_fallback": 14.6},
]

ARCHIVE_URL = "https://archive-api.open-meteo.com/v1/archive"
FLOOD_URL = "https://flood-api.open-meteo.com/v1/flood"
ZENODO_API = "https://zenodo.org/api/records/16994648"


def fetch_json_with_retry(url: str, params: Dict[str, Any], retries: int = 3) -> Dict[str, Any]:
    for attempt in range(1, retries + 1):
        resp = requests.get(url, params=params, timeout=30)
        if resp.status_code == 200:
            return resp.json()
        if resp.status_code == 429:
            wait = 15 * attempt
            logger.warning("Rate limited (429) on %s; waiting %ss...", url, wait)
            time.sleep(wait)
            continue
        logger.warning("HTTP %s from %s (attempt %s/%s)", resp.status_code, url, attempt, retries)
        time.sleep(3)
    resp.raise_for_status()
    return {}


def download_dfsi() -> Path | None:
    dfsi_path = OUT_DIR / "DFSI.csv"
    if dfsi_path.exists() and dfsi_path.stat().st_size > 500:
        logger.info("DFSI.csv already present (%s bytes).", dfsi_path.stat().st_size)
        return dfsi_path
    try:
        r = requests.get(ZENODO_API, timeout=20)
        if r.status_code == 200:
            for f_meta in r.json().get("files", []):
                if f_meta.get("key") == "DFSI.csv":
                    dl_url = f_meta.get("links", {}).get("self")
                    if dl_url:
                        fr = requests.get(dl_url, timeout=60)
                        if fr.status_code == 200 and len(fr.content) > 500:
                            dfsi_path.write_bytes(fr.content)
                            logger.info("Downloaded DFSI.csv (%s bytes).", len(fr.content))
                            return dfsi_path
    except Exception as exc:
        logger.warning("Could not download DFSI.csv from Zenodo (%s); will use fallback map.", exc)
    return None


def download_all(start_date: str = "2015-01-01", end_date: str = "2023-12-31") -> Dict[str, Any]:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    weather_dir = OUT_DIR / "weather"
    river_dir = OUT_DIR / "river"
    weather_dir.mkdir(exist_ok=True)
    river_dir.mkdir(exist_ok=True)

    dfsi_path = download_dfsi()
    manifest: List[Dict[str, Any]] = []

    for d in MAHARASHTRA_DISTRICTS:
        slug = d["name"].lower().replace(" ", "_")
        w_file = weather_dir / f"{slug}_{start_date}_{end_date}.json"
        r_file = river_dir / f"{slug}_{start_date}_{end_date}.json"

        if not w_file.exists():
            logger.info("Downloading Open-Meteo daily weather for %s...", d["name"])
            w_data = fetch_json_with_retry(
                ARCHIVE_URL,
                {
                    "latitude": d["lat"],
                    "longitude": d["lon"],
                    "start_date": start_date,
                    "end_date": end_date,
                    "daily": (
                        "temperature_2m_mean,temperature_2m_max,"
                        "relative_humidity_2m_mean,precipitation_sum,"
                        "rain_sum,wind_speed_10m_max"
                    ),
                    "timezone": "Asia/Kolkata",
                },
            )
            w_file.write_text(json.dumps(w_data), encoding="utf-8")
            time.sleep(0.8)
        else:
            logger.info("Weather already cached for %s.", d["name"])

        if not r_file.exists():
            logger.info("Downloading Open-Meteo GloFAS river discharge for %s...", d["name"])
            r_data = fetch_json_with_retry(
                FLOOD_URL,
                {
                    "latitude": d["lat"],
                    "longitude": d["lon"],
                    "start_date": start_date,
                    "end_date": end_date,
                    "daily": "river_discharge,river_discharge_mean,river_discharge_max",
                },
            )
            r_file.write_text(json.dumps(r_data), encoding="utf-8")
            time.sleep(0.8)
        else:
            logger.info("River discharge already cached for %s.", d["name"])

        manifest.append({
            "district": d["name"],
            "ifi_name": d["ifi_name"],
            "lat": d["lat"],
            "lon": d["lon"],
            "dfsi_fallback": d["dfsi_fallback"],
            "weather_file": str(w_file.relative_to(ROOT)),
            "river_file": str(r_file.relative_to(ROOT)),
        })

    manifest_path = OUT_DIR / "manifest.json"
    manifest_path.write_text(json.dumps({"districts": manifest, "dfsi_csv": str(dfsi_path) if dfsi_path else None}, indent=2), encoding="utf-8")
    logger.info("Manifest written to %s (%d districts).", manifest_path, len(manifest))
    return {"districts": len(manifest), "manifest": str(manifest_path)}


if __name__ == "__main__":
    download_all()
