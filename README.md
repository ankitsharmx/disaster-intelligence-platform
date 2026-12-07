# Unified Disaster & Hazard Management Core System

A robust, enterprise-grade disaster management and hazard response platform redesigned around a **Python 3.12 + FastAPI** core, integrating real-time geospatial processing (**PostgreSQL + PostGIS**), machine learning intelligence (**scikit-learn**), asynchronous live data ingestion (**USGS Earthquake & Open-Meteo feeds**), and scenario replay.

---

## 1. System Architecture Diagram

```mermaid
flowchart TD
    subgraph UI["Layer 1: User Interfaces (Next.js 14 + Leaflet)"]
        CitizenApp["Citizen Web Portal<br/>(/, /alerts, /map, /report, /awareness)"]
        GovDashboard["Government Command Dashboard<br/>(/officer, /queue, /alerts/new, /map, /intelligence)"]
    end

    subgraph API["Layer 2: FastAPI Central Application (Port 8000)"]
        Router["Versioned Router (/api/v1)"]
        AuthRBAC["Auth & 4-Role RBAC<br/>(Citizen, District Officer, State Admin, System Admin)"]
        SpatialAPI["Geospatial & Overview Services<br/>(point-in-polygon district resolution, Facilities)"]
        AlertService["Targeted Alert Management<br/>(Isolation, Expiry, Geo-targeting)"]
        ReportService["Incident Verification Pipeline<br/>(Submit -> Review -> Verify/Reject/Resolve)"]
        IntegrationsAPI["Data Sources & Freshness API<br/>(/integrations/sources, /integrations/sync)"]
        AuditService["Tamper-Evident Governance<br/>(AuditEvent Ledger)"]
    end

    subgraph Intelligence["Layer 3: Python Intelligence & ML Engine"]
        FloodRules["Deterministic Flood Risk<br/>(IMD Rainfall & CWC River Stage)"]
        LandslideRules["Deterministic Landslide Risk<br/>(GSI Slope Gradient & 72h Antecedent Precip)"]
        TFIDF["Semantic Duplicate Grouping<br/>(TF-IDF Cosine Similarity + Haversine Radius)"]
        ConfidenceScorer["Explainable Credibility Scoring<br/>(5-Factor Multi-Signal Assessment)"]
        MLBaseline["scikit-learn ML Risk Classifier<br/>(Flood v2: balanced logistic regression + IMD rule override; see ML section)"]
    end

    subgraph Workers["Layer 4: Background Workers & Ingestion Daemon"]
        IngestionDaemon["Live Ingestion Worker<br/>(USGS Earthquake & Open-Meteo Pollers)"]
        ReplayWorker["Timeline Replay Engine<br/>(CLI / API-driven scenario simulator)"]
    end

    subgraph Storage["Layer 5: PostgreSQL 16 + PostGIS & Redis 7"]
        PostGIS[("PostgreSQL 16 + PostGIS<br/>SRID 4326 Administrative Polygons")]
        RedisCache[("Redis 7<br/>Provisioned; login throttling is currently in-process (Redis-backed limiter planned)")]
    end

    subgraph ExternalSources["Layer 6: Live Data Feeds & External Providers"]
        USGS["USGS Public GeoJSON Feed<br/>(Live Global Seismicity)"]
        OpenMeteo["Open-Meteo Weather API<br/>(Live Hourly Precipitation & Temp)"]
        DemoFeeds["Historical IMD, CWC & FIRMS Datasets"]
    end

    CitizenApp --> Router
    GovDashboard --> Router
    Router --> AuthRBAC
    Router --> SpatialAPI
    Router --> AlertService
    Router --> ReportService
    Router --> IntegrationsAPI
    Router --> AuditService

    ReportService --> TFIDF
    ReportService --> ConfidenceScorer
    SpatialAPI --> FloodRules
    SpatialAPI --> LandslideRules

    IntegrationsAPI --> IngestionDaemon
    IngestionDaemon --> USGS
    IngestionDaemon --> OpenMeteo
    IngestionDaemon --> PostGIS
    ReplayWorker --> PostGIS

    SpatialAPI --> PostGIS
    AlertService --> PostGIS
    ReportService --> PostGIS
    AuthRBAC --> RedisCache
    SpatialAPI --> RedisCache
```

---

## 2. Entity-Relationship (ER) Diagram

```mermaid
erDiagram
    STATE ||--o{ DISTRICT : contains
    DISTRICT ||--o{ FACILITY : has
    DISTRICT ||--o{ CITIZEN_REPORT : locates
    DISTRICT ||--o{ HAZARD_OBSERVATION : covers
    DISTRICT ||--o{ ALERT_AREA : includes

    USER ||--o{ CITIZEN_REPORT : submits
    USER ||--o{ REPORT_REVIEW : reviews
    USER ||--o{ ALERT : drafts_or_issues
    USER ||--o{ AUDIT_EVENT : triggers
    DISTRICT ||--o{ USER : assigns_officer

    CITIZEN_REPORT ||--o{ REPORT_MEDIA : contains
    CITIZEN_REPORT ||--o{ REPORT_REVIEW : undergoes
    ALERT ||--o{ ALERT_AREA : targets
    DATA_SOURCE_RUN ||--o{ HAZARD_OBSERVATION : produces

    USER {
        int id PK
        string email UK
        string hashed_password
        string role "citizen | district_officer | state_admin | system_admin"
        int district_id FK "Jurisdiction filter"
        datetime created_at
    }

    STATE {
        int id PK
        string name
        string code UK
    }

    DISTRICT {
        int id PK
        int state_id FK
        string name
        string code UK
        float center_lat
        float center_lon
        geometry boundary_geom "Polygon / MultiPolygon SRID 4326"
    }

    FACILITY {
        int id PK
        int district_id FK
        string name
        string category "hospital | shelter | police | fire_station"
        float latitude
        float longitude
        int capacity
    }

    CITIZEN_REPORT {
        int id PK
        int user_id FK
        int district_id FK
        string type "flood | fire | landslide | earthquake"
        string description
        string severity "low | medium | high | critical"
        string status "submitted | under_review | verified | rejected | resolved"
        float latitude
        float longitude
        geometry location "Point SRID 4326"
        float confidence_score "0.0 to 1.0 explainable"
        string confidence_level "LOW | MEDIUM | HIGH"
        datetime created_at
    }

    REPORT_MEDIA {
        int id PK
        int report_id FK
        string file_path
        string content_type
        int file_size_bytes
    }

    REPORT_REVIEW {
        int id PK
        int report_id FK
        int officer_id FK
        string action "take_under_review | verify | reject | resolve | reopen"
        string notes
        datetime created_at
    }

    ALERT {
        int id PK
        int issuer_id FK
        string title
        string description
        string hazard_type
        string severity "watch | warning | evacuation"
        string status "draft | active | expired | cancelled"
        boolean is_official
        datetime valid_from
        datetime valid_to
        datetime created_at
    }

    ALERT_AREA {
        int id PK
        int alert_id FK
        int district_id FK
        json boundary_geojson
    }

    HAZARD_OBSERVATION {
        int id PK
        string hazard_type "rainfall | river_level | earthquake | thermal"
        json values
        geometry location "Point SRID 4326"
        float latitude
        float longitude
        int district_id FK
        string source "usgs_earthquake_live | open_meteo_weather_live | ..."
        datetime observed_time
    }

    DATA_SOURCE_RUN {
        int id PK
        string source
        string mode "live | demo"
        string status "running | success | failed"
        datetime retrieval_time
        int records_count
        string error
        json metadata_json
    }

    AUDIT_EVENT {
        int id PK
        int user_id FK
        string user_email
        string role
        string action
        string target_entity
        int target_id
        json details
        datetime created_at
    }
```

---

## 3. Measured Acceptance Results & Target Verification

All 8 success criteria were formally evaluated against the running multi-container stack using `backend/benchmark_success_criteria.py`:

| Success Metric | Target Threshold | Measured Result (Achieved) | Status | Test Conditions & Methodology |
| :--- | :--- | :--- | :--- | :--- |
| **Correct location resolution** | $\ge 95\%$ | **100.0%** (39/39 correct) | **PASS [OK]** | 39 ground-truth coordinates evaluated across all 4 administrative districts (Mumbai City, Mumbai Suburban, Thane, Pune). |
| **Location overview response time** | $< 3\,\text{s}$ (3000 ms) | **avg: 25.6 ms**, p95: 74.5 ms, max: 180.5 ms | **PASS [OK]** | 50 consecutive requests to `/api/v1/overview?district_id=2` measuring full DB query, alert joins, and risk synthesis. |
| **Alert targeting precision & recall** | All inside, none outside | **100% inside, 0% leakage** (Precision: 100%, Recall: 100%) | **PASS [OK]** | Alert issued specifically for Mumbai Suburban. Verified received by District 2 overview; strictly absent from non-targeted districts. |
| **Report submission to officer queue** | $< 5\,\text{s}$ (5000 ms) | **avg: 114.4 ms**, max: 240.0 ms | **PASS [OK]** | 5 live submissions via citizen API, measuring latency from HTTP POST to instant appearance in officer verification queue. |
| **Duplicate grouping on synthetic examples** | $\ge 90\%$ | **100.0%** (10/10 correct) | **PASS [OK]** | Evaluated on 10 synthetic incident pairs (5 true duplicates within spatial/temporal/semantic thresholds, 5 non-duplicates). |
| **False/inconsistent reports marked Low confidence** | $\ge 80\%$ | **100.0%** (10/10 marked LOW) | **PASS [OK]** | 10 anomalous/inconsistent reports (sensor contradictions, spam, out-of-boundary coords) scored by multi-signal engine. |
| **Unverified public reports** | **0** (Zero tolerance) | **0 unverified reports** on public map | **PASS [OK]** | Verified that newly submitted and rejected citizen reports never appear on `GET /api/v1/map/layers`. Only verified reports are served. |
| **Unauthorized operations rejected** | **100%** rejected | **100.0%** (10/10 rejected) | **PASS [OK]** | Tested citizen and unauthenticated calls against officer review, alert composer, metrics, audit, and sync routes (HTTP 401/403). |

---

## 4. Live Data Ingestion & Integration Layer

The platform integrates live public sensor feeds behind a unified `HazardSource` adapter interface without requiring paid API keys:

### 4.1. Supported Data Adapters
1. **USGS Live Earthquake GeoJSON Feed (`usgs_earthquake_live`)**
   - **Endpoint**: `https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_hour.geojson`
   - **Mode**: Live public stream (real-time global seismic events)
   - **Data Normalization**: Transforms USGS GeoJSON feature properties (magnitude `mag`, depth, event timestamp) into standardized `HazardObservation` records with PostGIS Point geometries.
2. **Open-Meteo Live Weather API (`open_meteo_weather_live`)**
   - **Endpoint**: `https://api.open-meteo.com/v1/forecast`
   - **Mode**: Live public API (hourly precipitation, temperature, relative humidity, wind speed)
   - **Data Normalization**: Validates rainfall mm and temperatures, mapping them directly into localized meteorological observations.
3. **Demonstration & Replay Sources (`imd_weather_demo`, `usgs_earthquake_demo`, `firms_thermal_demo`, `cap_alert_feed_demo`)**
   - Realistic historical datasets for monsoon flood simulations, forest fire anomalies, and CAP disaster warning broadcasts.

### 4.2. Ingestion Workflow
```
[External Public API / Replay]
              │
              ▼
    [HazardSource.fetch()]
              │
              ▼
   [HazardSource.normalize()]
              │
              ▼
   [HazardSource.validate()]
              │
              ▼
[geography_service.resolve_district()]  --> PostGIS Point-in-Polygon
              │
              ▼
  [PostgreSQL HazardObservation]        --> Stored with spatial index
              │
              ▼
    [DataSourceRun Telemetry]           --> Records status, duration, records count
              │
              ▼
  [FastAPI /api/v1/overview & /map]     --> Serves freshest telemetry to Citizen & Officer UIs
```

### 4.3. Ingestion API Endpoints
- `GET /api/v1/integrations/sources` — Returns status, mode (`live` vs `demo`), last retrieval timestamp, records count, and error state for all registered sources.
- `POST /api/v1/integrations/sync` — Authenticated officer/admin endpoint that executes an immediate on-demand synchronization run.

---

## 5. Data Provenance & Scientific Basis

All risk thresholds and geographic datasets are rooted in documented public standards rather than arbitrary values:

| Data Type | Primary Source / Provenance | Scientific Criteria / Application |
| :--- | :--- | :--- |
| **Heavy Rainfall Thresholds** | India Meteorological Department (IMD) | Heavy rain ($>20\,\text{mm/hr}$), Very Heavy ($>45\,\text{mm/hr}$), Extremely Heavy ($>70\,\text{mm/hr}$). |
| **River Flooding Stages** | Central Water Commission (CWC) | Warning Stage, Danger Stage, High Flood Level (HFL) thresholds. |
| **Landslide Susceptibility** | Geological Survey of India (GSI) | Slope gradient $>30^\circ$, high relief terrain, and 72-hour antecedent precipitation index ($>150\,\text{mm}, >250\,\text{mm}$). |
| **Seismic Activity** | United States Geological Survey (USGS) | Public earthquake feed parsed for magnitude $\ge 3.0$ events within regional bounding coordinates. |
| **Meteorological Telemetry** | Open-Meteo & IMD | Ground-level rain gauge telemetry, hourly forecast precipitation, and relative humidity. |
| **Administrative Boundaries** | OpenStreetMap & Survey of India | Precise administrative polygon GeoJSON coordinates for SRID 4326 PostGIS containment queries. |

---

## 6. Live vs Simulated Features & Limitations

### 6.1. Live Capabilities
- **Live Ingestion**: USGS and Open-Meteo feeds fetch real-world data asynchronously and persist normalized records to PostgreSQL.
- **Geographic Containment**: PostGIS dynamically resolves any GPS coordinate to its administrative district using exact polygon boundary containment.
- **Incident Lifecycle**: Full database-backed state machine (`submitted` $\rightarrow$ `under_review` $\rightarrow$ `verified` / `rejected` $\rightarrow$ `resolved` $\rightarrow$ `reopened`).
- **Role-Based Security**: 4 distinct roles enforced server-side; district officers are restricted strictly to their assigned district.
- **Audit Logging**: Every state change (alert creation, report review, sync trigger) generates an immutable `AuditEvent`.

### 6.2. Simulated Features & Platforms Limits
- **Demo Platform Alerts**: Alerts generated within the demo/exercise environment are visibly flagged with `is_simulated: true` and labeled "Simulated Platform Exercise" in UI cards to prevent confusion with official government broadcasts.
- **SMS / CAP Gateway**: In local development, emergency notifications are dispatched to internal WebSocket and notification feed tables; integration with telecom SMS gateways (e.g. CDAC CAP gateway) requires national agency credentials.
- **Geographic Coverage**: High-precision boundary polygons and facility points are currently preloaded for Maharashtra districts (Mumbai City, Mumbai Suburban, Thane, Pune). Unsupported coordinates are gracefully handled and flagged.

---

## 6.3. Capstone Upgrades (v1.1) - what changed and why

| Area | Change | Where |
| :--- | :--- | :--- |
| Security | Startup refuses weak/default `SECRET_KEY` outside development; seed passwords come from env or are random outside dev; login lockout after 5 failed attempts (HTTP 429); uploads validated by magic bytes with server-chosen extension | `core/config.py`, `core/rate_limit.py`, `db/init_db.py`, `services/report_service.py` |
| Flood ML | v2 model: imbalance-aware, no calendar leakage features, leave-one-year-out validation, isotonic calibration, per-prediction top drivers + feature provenance, served level = max(ML, IMD rule) | `ml/training/train_flood_v2.py`, `intelligence/flood_ml_v2.py` |
| Routing | Flood-aware A* (closed / penalised road segments) compared with naive shortest path | `response/routing.py`, `POST /api/v1/response/route` |
| Impact | Facilities / shelters inside flood zones, usable shelter capacity | `response/impact.py`, `POST /api/v1/response/impact` |
| Allocation | Hungarian-algorithm assignment of ambulances / boats / teams to risk-weighted zones | `response/allocation.py`, `POST /api/v1/response/allocate` |
| What-if | Rainfall multiplier + flood footprint growth, baseline vs projected | `response/simulation.py`, `POST /api/v1/response/what-if` |

### Flood model v2 - honest results
Validation: leave-one-year-out over the 6 years that contain recorded flood onsets (2015, 2018, 2019, 2020, 2022, 2023). Years 2016, 2017, 2021 and 2024 have zero recorded onsets, which indicates gaps in the flood inventory, so they are excluded rather than treated as "no flood".

| Model | Mean ROC-AUC | Mean PR-AUC | Recall when top 10% of days flagged |
| :--- | :--- | :--- | :--- |
| Baseline: rank by 7-day rain | 0.60 | 0.008 | 0.05 |
| Monotonic physical-feature boosting | 0.64 | 0.010 | 0.09 (random = 0.10) |
| Random forest (balanced) | 0.75 | 0.016 | 0.19 |
| HistGradientBoosting (balanced) | 0.77 | 0.018 | 0.22 |
| **Logistic regression (balanced) - champion** | **0.82** | **0.023** | **0.33** |

Interpretation: positives are rare (~0.6% of district-days after exclusion), so absolute PR-AUC is low. Rainfall alone has little skill on this label set; the champion's lift comes mostly from climatology proxies (monsoon flag, temperature, humidity). It is therefore used as a **seasonal susceptibility ranking**, and rainfall-driven escalation comes from the IMD rule engine (served level = max of the two). The old v1 model predicted "no flood" for every 2023 day (recall 0). Treat all outputs as indicative, not official warnings. Better labels (event-level inventory, gauge-based flood stages) are the main route to a stronger model.

---

## 7. Modern UI/UX Design System

The Apat-Rakshak frontend features a comprehensive design system built with:

### Design Tokens (`frontend/src/styles/`)
- **`design-system.ts`** - TypeScript design tokens with color scales, spacing, typography, shadows, and animations
- **`tokens.css`** - CSS custom properties with semantic color mappings and utility classes
- **`design-tokens.ts`** - CSS-in-JS compatible design tokens for styled components

### Tailwind CSS Configuration (`frontend/tailwind.config.ts`)
Extended color palette with:
- **Emergency colors**: Red (`red-900` to `red-950`) for critical alerts
- **Flood colors**: Amber (`amber-900` to `amber-950`) for warnings
- **Success colors**: Emerald (`emerald-900` to `emerald-950`) for verified items
- **Info colors**: Blue, indigo, slate scales for general UI elements

Extended theme configuration including:
- Custom fonts and typography scales
- Spacing and sizing tokens
- Shadow and animation keyframes
- Dark theme optimizations

### Reusable Components (`frontend/src/components/`)

#### Dashboard Components
- **`MetricCard.tsx`** - Reusable metric display card with status-based coloring and optional animation
- **`WorkflowCard.tsx`** - Workflow link card with icons, counts, hover effects, and badge variants
- **`StatusBadge.tsx`** - Status indicator badge with multiple states (critical, high, moderate, low, verified, pending, rejected, resolved, info, unknown)

#### Navigation
- **`Navbar.tsx`** - Enhanced navigation with:
  - Gradient emergency hotline banner
  - Slide-in mobile menu animation
  - Improved accessibility attributes
  - Active state highlighting

### Global Styles (`frontend/src/app/globals.css`)
- Modern card system with subtle shadows and hover effects
- Breadcrumb and alert styling
- Button variants (primary, secondary, danger, warning)
- Modal and overlay transitions
- Animation utilities (pulse-slow, bounce-in, fade-in)
- Leaflet.js dark theme adjustments for maps

### Real-time Features
- WebSocket integration for live incident updates
- Auto-refreshing dashboard metrics
- Real-time operational event feed in officer dashboard

### Bilingual Support (i18n)
- Hindi/English locale support built on `next-intl`
- Direction-aware layouts (LTR/RTL)
- Translated labels for all UI elements

---

## 8. Setup & Reproducibility Guide

### 8.1. Prerequisites
- Docker & Docker Compose
- Python 3.12+ (for local CLI utilities)
- Git

### 8.2. Launching the Multi-Container Platform
```bash
# 1. Clone repository and navigate to root
git clone <repository_url>
cd Cap

# 2. Copy environment configuration
cp .env.example .env

# 3. Build and launch all 5 services in detached mode
docker compose up --build -d
```

### 8.3. Service Ports, Dual-Portal Architecture & Health Checks
| Service | Container Name | Port / Proxy | Purpose & Verification |
| :--- | :--- | :--- | :--- |
| **Citizen Web Portal** | `cap_frontend` | `http://localhost:3000` (Nginx `:80`) | Public Citizen Safety UI (blocks `/officer*` and `/backend-api/officer*`) |
| **Government Admin Portal** | `cap_admin_portal` | `http://localhost:3001` (Nginx `:3081`) | Restricted Officer/Admin Command Center (`PORTAL_MODE=admin`) |
| **Backend API** | `cap_api` | `http://127.0.0.1:8000` | FastAPI core; `/health` runs live `SELECT 1` DB connectivity probe |
| **Nginx Reverse Proxy** | `cap_nginx` | `:80` (Citizen), `:3081` (Admin) | Security headers (CSP, `X-Frame-Options`, `nosniff`), API rate limits, TLS termination hook |
| **Background Worker** | `cap_worker` | Daemon | Persistent telemetry & replay polling loop |
| **PostgreSQL + PostGIS** | `cap_db` | `127.0.0.1:5433` (`5432` internal) | `pg_isready`, Alembic migrations (`alembic upgrade head`) |
| **Redis Cache** | `cap_redis` | `127.0.0.1:6379` | Login throttle + per-endpoint rate limiting (`--requirepass` / internal net) |

> **Security & Operations Notes:**
> - **Media Privacy:** Public `/uploads` static exposure has been removed. Attachments upload with authenticated user or report-scoped `X-Upload-Token` and download solely via `/api/v1/reports/{report_id}/media/{media_id}`.
> - **Authentication & Audit Ledger:** Enforces 8+ character complex passwords, token `jti` revocation (`/api/v1/auth/logout`, `/change-password`), admin deactivation (`/users/{id}/status`), and records login successes/failures/lockouts into `audit_events`.
> - **Pilot & ML Scope:** Seed geography targets Maharashtra districts (`1–4`); `FloodModelV2` uses Punjab training weights with deterministic IMD rule fallback elsewhere (`indicative triage aid`), and `Landslide v1` is marked `DEMO_ONLY`.
> - **Local Python Setup:** Backend tests use `.venv` (`backend/requirements.txt`). Root dataset scripts require `pyarrow` (`ml/requirements.txt`).

### 8.4. Default User Credentials (development only)
> Outside `ENVIRONMENT=development` these accounts get random passwords (printed once in the API log) unless `SEED_*_PASSWORD` variables are set. Docker Compose defaults to `ENVIRONMENT=production` with `AUTO_CREATE_TABLES=false` (run `alembic upgrade head` on initial deploy).

| Role | Email | Password | Assigned District |
| :--- | :--- | :--- | :--- |
| **System Administrator** | `admin@disastermgmt.gov` | `Admin@123456` | All Districts |
| **State Administrator** | `state_admin_mh@disastermgmt.gov` | `StateAdmin@123456` | Maharashtra (All) |
| **District Officer** | `officer_mumbai@disastermgmt.gov` | `Officer@123456` | Mumbai Suburban (ID: 2) |
| **District Officer** | `officer_pune@disastermgmt.gov` | `Officer@123456` | Pune (ID: 4) |
| **Citizen** | `citizen@example.com` | `Citizen@123456` | Public User |

### 8.5. Running Automated Tests
```bash
# Backend security + API suite (SQLite in-memory via FastAPI TestClient)
.\.venv\Scripts\python.exe -m pytest backend/tests -v

# Frontend lint, typecheck & automated security/i18n verification
cd frontend
npx tsc --noEmit
npm run lint
npm test
```
