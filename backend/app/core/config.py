from typing import List, Optional
from pydantic_settings import BaseSettings, SettingsConfigDict
import logging
from pydantic import AnyHttpUrl, model_validator


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=(".env", "../.env"),
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    PROJECT_NAME: str = "Disaster Management System"
    VERSION: str = "1.0.0"
    API_V1_STR: str = "/api/v1"
    ENVIRONMENT: str = "development"

    # Security
    SECRET_KEY: str = "dev_secret_key_change_in_production_1234567890abcdef"
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60 * 24  # 1 day

    # Database
    DATABASE_URL: str = "postgresql+asyncpg://postgres:postgres@localhost:5433/disaster_mgmt"
    SYNC_DATABASE_URL: str = "postgresql+psycopg2://postgres:postgres@localhost:5433/disaster_mgmt"
    
    # Redis
    REDIS_URL: str = "redis://localhost:6379/0"

    # Login brute-force & endpoint rate protection
    LOGIN_MAX_FAILURES: int = 5
    LOGIN_IP_MAX_FAILURES: int = 25
    LOGIN_LOCKOUT_SECONDS: int = 300
    TRUST_PROXY_HEADERS: bool = False
    REPORT_RATE_LIMIT_PER_MINUTE: int = 15
    MEDIA_UPLOAD_RATE_LIMIT_PER_MINUTE: int = 20
    MITRA_RATE_LIMIT_PER_MINUTE: int = 12
    AUTO_CREATE_TABLES: Optional[bool] = None

    # Centralized verified emergency helplines (configurable per deployment region)
    HELPLINE_NATIONAL: str = "112"
    HELPLINE_AMBULANCE: str = "108"
    HELPLINE_FIRE: str = "101"
    HELPLINE_DISASTER: str = "1070"
    HELPLINE_NDRF: str = "011-24363260"

    # Spatial configuration (WGS84)
    DEFAULT_SRID: int = 4326

    # Replay configuration
    REPLAY_SPEED_MULTIPLIER: float = 1.0

    # Portal URLs (separated citizen & government/admin origins)
    CITIZEN_PORTAL_URL: str = "http://localhost:3000"
    ADMIN_PORTAL_URL: str = "http://localhost:3001"

    # Geospatial Map Tile Provider & API Key (kept server-side when MAP_PROXY_ENABLED or MAP_API_KEY is set)
    MAP_PROVIDER: str = "osm"
    MAP_API_KEY: Optional[str] = None
    MAP_TILE_URL: str = "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
    MAP_DARK_TILE_URL: Optional[str] = None
    MAP_ATTRIBUTION: str = '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors'
    MAP_MAX_ZOOM: int = 19
    MAP_PROXY_ENABLED: bool = False

    # External Weather & AI Assistant Optional API Keys (free Open-Meteo/USGS & rule-based AI work without keys)
    OPENWEATHER_API_KEY: Optional[str] = None
    GEMINI_API_KEY: Optional[str] = None
    GEMINI_MODEL: str = "gemini-3.5-flash-lite"

    # CORS
    BACKEND_CORS_ORIGINS: List[str] = [
        "http://localhost:3000",
        "http://127.0.0.1:3000",
        "http://localhost:3001",
        "http://127.0.0.1:3001",
        "http://localhost:8000",
        "http://127.0.0.1:8000",
        "https://localhost",
        "capacitor://localhost",
    ]


    @model_validator(mode="after")
    def _check_secret_key(self):
        """Refuse to start outside development with a weak/default JWT secret."""
        weak = self.SECRET_KEY.startswith("dev_secret_key") or len(self.SECRET_KEY) < 32
        if weak:
            if self.ENVIRONMENT.lower() in ("development", "dev", "test", "testing"):
                logging.getLogger("config").warning(
                    "Using the default development SECRET_KEY. Set a strong SECRET_KEY before any deployment."
                )
            else:
                raise ValueError(
                    "SECRET_KEY is weak or still the default. Set a random value of at least 32 characters "
                    "(e.g. `python -c \"import secrets; print(secrets.token_urlsafe(48))\"`)."
                )
        return self

    @property
    def should_auto_create_tables(self) -> bool:
        if self.AUTO_CREATE_TABLES is not None:
            return self.AUTO_CREATE_TABLES
        return self.ENVIRONMENT.lower() in ("development", "dev", "local", "test", "testing")


settings = Settings()
