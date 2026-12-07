from contextlib import asynccontextmanager
import logging
from pathlib import Path
from fastapi import FastAPI, Request, status
from fastapi.responses import JSONResponse
from fastapi.middleware.cors import CORSMiddleware
from fastapi.exceptions import RequestValidationError
from sqlalchemy import text

from app.core.config import settings
from app.core.exceptions import AppException
from app.api.v1.api import api_router
from app.db.session import engine, get_db
from app.db.base import Base

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger("cap_api")

# Ensure upload directory exists (served strictly via authenticated /reports/{id}/media/{media_id})
UPLOAD_DIR = Path(__file__).resolve().parents[1] / "data" / "uploads"
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)


@asynccontextmanager
async def lifespan(app: FastAPI):
    logger.info("Initializing Disaster Management Backend (FastAPI)...")
    if settings.should_auto_create_tables:
        try:
            async with engine.begin() as conn:
                await conn.run_sync(Base.metadata.create_all)
            logger.info("Development database schemas verified.")
        except Exception as e:
            logger.warning(f"Could not connect to database on startup ({e}).")
    else:
        logger.info("Production mode: expecting schema managed via Alembic migrations.")
    yield
    logger.info("Shutting down Disaster Management Backend.")


app = FastAPI(
    title=settings.PROJECT_NAME,
    version=settings.VERSION,
    description="Unified Python + FastAPI Disaster & Hazard Management Core Backend with PostGIS, RBAC, and Scenario Replay.",
    lifespan=lifespan,
    docs_url="/docs",
    redoc_url="/redoc",
    openapi_url=f"{settings.API_V1_STR}/openapi.json",
)

# CORS configuration
_dev_origin_regex = (
    r"^https?://(localhost|127\.0\.0\.1|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+)(:\d+)?$|^capacitor://localhost$"
    if settings.ENVIRONMENT.lower() in ("development", "dev", "local")
    else None
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.BACKEND_CORS_ORIGINS,
    allow_origin_regex=_dev_origin_regex,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# Centralized error handling
@app.exception_handler(AppException)
async def app_exception_handler(request: Request, exc: AppException):
    logger.warning(f"AppException: [{exc.error_code}] {exc.message} on {request.method} {request.url.path}")
    return JSONResponse(
        status_code=exc.status_code,
        content={
            "error": {
                "code": exc.error_code,
                "message": exc.message,
                "details": exc.details,
            }
        },
    )


def sanitize_error_for_json(obj):
    """Recursively sanitize objects for JSON serialization."""
    if isinstance(obj, bytes):
        return f"<bytes: {len(obj)} bytes>"
    elif isinstance(obj, BaseException):
        return str(obj)
    elif isinstance(obj, dict):
        return {k: sanitize_error_for_json(v) for k, v in obj.items()}
    elif isinstance(obj, (list, tuple)):
        return [sanitize_error_for_json(item) for item in obj]
    else:
        return obj


@app.exception_handler(RequestValidationError)
async def validation_exception_handler(request: Request, exc: RequestValidationError):
    logger.warning(f"Validation error on {request.method} {request.url.path}: {exc.errors()}")
    return JSONResponse(
        status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
        content={
            "error": {
                "code": "VALIDATION_ERROR",
                "message": "Invalid request parameters or payload",
                "details": sanitize_error_for_json(exc.errors()),
            }
        },
    )


# Authenticated media delivery lives under /api/v1/reports/{report_id}/media/{media_id}

# Mount API routes
app.include_router(api_router, prefix=settings.API_V1_STR)

# Also mount WebSocket routes at root level for direct access
# This allows ws://localhost:8000/ws/alerts/{district_id} to work
from app.api.v1.websocket import router as ws_router
app.include_router(ws_router)


@app.get("/", tags=["Root"])
def root():
    return {
        "project": settings.PROJECT_NAME,
        "version": settings.VERSION,
        "docs_url": "/docs",
        "openapi_url": f"{settings.API_V1_STR}/openapi.json",
        "status": "operational",
    }


@app.get("/health", tags=["Root"])
async def health_check():
    provider = app.dependency_overrides.get(get_db, get_db)
    try:
        gen = provider()
        db = await gen.__anext__()
        try:
            await db.execute(text("SELECT 1"))
        finally:
            await gen.aclose()
        return {
            "status": "healthy",
            "database": "connected",
            "environment": settings.ENVIRONMENT,
            "version": settings.VERSION,
        }
    except Exception as exc:
        logger.error("Health check database probe failed: %s", exc)
        return JSONResponse(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            content={
                "status": "unhealthy",
                "database": "unreachable",
                "environment": settings.ENVIRONMENT,
                "version": settings.VERSION,
            },
        )
