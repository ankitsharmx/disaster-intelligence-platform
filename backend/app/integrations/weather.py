import json
from pathlib import Path
from datetime import datetime, timezone
from typing import Any, List, Dict
import httpx

from app.core.config import settings
from app.integrations.base import HazardSource

DATA_DIR = Path(__file__).resolve().parent / "data"


class WeatherDemoSource(HazardSource):
    name = "imd_weather_demo"
    hazard_type = "rainfall"
    mode = "demo"

    def __init__(self, file_path: str = "weather_demo.json"):
        self.file_path = DATA_DIR / file_path

    async def fetch(self) -> Any:
        if not self.file_path.exists():
            raise FileNotFoundError(f"Weather demo dataset not found: {self.file_path}")
        with open(self.file_path, "r", encoding="utf-8") as f:
            return json.load(f)

    def normalize(self, raw_data: Any) -> List[Dict[str, Any]]:
        normalized = []
        for item in raw_data:
            dt_str = item.get("observed_at")
            if dt_str:
                obs_dt = datetime.fromisoformat(dt_str.replace("Z", "+00:00"))
            else:
                obs_dt = datetime.now(timezone.utc)

            normalized.append({
                "hazard_type": "rainfall",
                "station_id": item.get("station_id"),
                "location_name": item.get("location_name"),
                "latitude": float(item["latitude"]),
                "longitude": float(item["longitude"]),
                "observed_time": obs_dt,
                "values": {
                    "rainfall_1h_mm": float(item.get("rainfall_1h_mm", 0.0)),
                    "rainfall_24h_mm": float(item.get("rainfall_24h_mm", 0.0)),
                    "temperature_c": float(item.get("temperature_c", 0.0)),
                    "humidity_pct": float(item.get("humidity_pct", 0.0)),
                    "wind_speed_kmh": float(item.get("wind_speed_kmh", 0.0)),
                    "condition": item.get("condition", "Heavy Rain"),
                },
            })
        return normalized

    def validate(self, records: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
        valid = []
        for r in records:
            vals = r.get("values", {})
            r1h = vals.get("rainfall_1h_mm", 0.0)
            lat = r.get("latitude")
            lon = r.get("longitude")

            # Basic physical bounds checks
            if -90 <= lat <= 90 and -180 <= lon <= 180 and 0 <= r1h <= 600:
                valid.append(r)
        return valid


class WeatherLiveSource(HazardSource):
    name = "open_meteo_weather_live"
    hazard_type = "rainfall"
    mode = "live"

    def __init__(self, lat: float = 19.0760, lon: float = 72.8777, location_name: str = "Mumbai Regional Hub"):
        self.lat = lat
        self.lon = lon
        self.location_name = location_name

    async def fetch(self) -> Any:
        if settings.OPENWEATHER_API_KEY:
            ow_url = (
                f"https://api.openweathermap.org/data/2.5/weather?"
                f"lat={self.lat}&lon={self.lon}&units=metric&appid={settings.OPENWEATHER_API_KEY}"
            )
            async with httpx.AsyncClient(timeout=10.0) as client:
                resp = await client.get(ow_url)
                if resp.status_code == 200:
                    data = resp.json()
                    data["_provider"] = "openweather"
                    return data

        url = (
            f"https://api.open-meteo.com/v1/forecast?"
            f"latitude={self.lat}&longitude={self.lon}&"
            f"current=temperature_2m,relative_humidity_2m,precipitation,rain,wind_speed_10m&"
            f"daily=precipitation_sum&past_days=3&forecast_days=1&timezone=auto"
        )
        async with httpx.AsyncClient(timeout=10.0) as client:
            resp = await client.get(url)
            resp.raise_for_status()
            return resp.json()

    def normalize(self, raw_data: Any) -> List[Dict[str, Any]]:
        if raw_data.get("_provider") == "openweather":
            main = raw_data.get("main", {})
            wind = raw_data.get("wind", {})
            rain = raw_data.get("rain", {})
            dt_epoch = raw_data.get("dt")
            obs_dt = datetime.fromtimestamp(dt_epoch, tz=timezone.utc) if dt_epoch else datetime.now(timezone.utc)
            precip = float(rain.get("1h") or 0.0)
            temp = float(main.get("temp", 0.0))
            humidity = float(main.get("humidity", 0.0))
            wind_kmh = round(float(wind.get("speed", 0.0)) * 3.6, 2)
            coord = raw_data.get("coord", {})
            return [{
                "hazard_type": "rainfall",
                "station_id": "OPENWEATHER_LIVE",
                "location_name": raw_data.get("name") or self.location_name,
                "latitude": float(coord.get("lat", self.lat)),
                "longitude": float(coord.get("lon", self.lon)),
                "observed_time": obs_dt,
                "values": {
                    "rainfall_1h_mm": precip,
                    "temperature_c": temp,
                    "humidity_pct": humidity,
                    "wind_speed_kmh": wind_kmh,
                    "source_api": "OpenWeatherMap",
                },
            }]

        current = raw_data.get("current", {})
        time_str = current.get("time")
        if time_str:
            obs_dt = datetime.fromisoformat(time_str)
            if obs_dt.tzinfo is None:
                obs_dt = obs_dt.replace(tzinfo=timezone.utc)
        else:
            obs_dt = datetime.now(timezone.utc)

        precip = float(current.get("precipitation", 0.0))
        temp = float(current.get("temperature_2m", 0.0))
        humidity = float(current.get("relative_humidity_2m", 0.0))
        wind = float(current.get("wind_speed_10m", 0.0))

        # Extract real 24h & 72h antecedent precipitation when past_days=3 daily sums are returned
        daily_sums = [
            float(v) for v in (raw_data.get("daily", {}).get("precipitation_sum") or [])
            if v is not None
        ]
        values_dict: Dict[str, Any] = {
            "rainfall_1h_mm": precip,
            "temperature_c": temp,
            "humidity_pct": humidity,
            "wind_speed_kmh": wind,
            "source_api": "Open-Meteo",
        }
        if daily_sums:
            r24 = round(max(precip, daily_sums[-1]), 2)
            r72 = round(max(r24, sum(daily_sums[-3:])), 2)
            values_dict["rainfall_24h_mm"] = r24
            values_dict["rainfall_72h_mm"] = r72

        record = {
            "hazard_type": "rainfall",
            "station_id": "OPEN_METEO_LIVE",
            "location_name": self.location_name,
            "latitude": float(raw_data.get("latitude", self.lat)),
            "longitude": float(raw_data.get("longitude", self.lon)),
            "observed_time": obs_dt,
            "values": values_dict,
        }
        return [record]

    def validate(self, records: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
        valid = []
        for r in records:
            lat = r.get("latitude")
            lon = r.get("longitude")
            if -90 <= lat <= 90 and -180 <= lon <= 180:
                valid.append(r)
        return valid


async def fetch_live_district_telemetry(
    lat: float,
    lon: float,
    location_name: str,
) -> Dict[str, Any]:
    """Fetch keyless Open-Meteo weather (with 72h history) + GloFAS river discharge for a district."""
    source = WeatherLiveSource(lat=lat, lon=lon, location_name=location_name)
    raw_weather = await source.fetch()
    normalized = source.normalize(raw_weather)
    rain_values = normalized[0]["values"] if normalized else {}

    flood_values: Dict[str, Any] = {}
    try:
        flood_url = (
            f"https://flood-api.open-meteo.com/v1/flood?"
            f"latitude={lat}&longitude={lon}&"
            f"daily=river_discharge,river_discharge_mean&past_days=2&forecast_days=1"
        )
        async with httpx.AsyncClient(timeout=8.0) as client:
            f_resp = await client.get(flood_url)
            if f_resp.status_code == 200:
                daily = f_resp.json().get("daily", {})
                series = [float(x) for x in (daily.get("river_discharge_mean") or daily.get("river_discharge") or []) if x is not None]
                if series:
                    cur_q = series[-1]
                    prev_q = series[-2] if len(series) >= 2 else cur_q
                    flood_values = {
                        "river_discharge_m3s": round(cur_q, 2),
                        "discharge_change_24h": round(cur_q - prev_q, 2),
                        "source_api": "Open-Meteo GloFAS",
                    }
    except Exception:
        pass

    return {
        "rainfall": {"values": rain_values},
        "flood": {"values": flood_values},
        "observed_time": normalized[0]["observed_time"].isoformat() if normalized else datetime.now(timezone.utc).isoformat(),
    }
