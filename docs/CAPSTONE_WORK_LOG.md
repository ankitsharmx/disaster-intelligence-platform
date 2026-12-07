# Capstone Work Log & Future Roadmap

Project: AI-Powered Disaster Intelligence & Response Command Centre (flood-first)
Version: 1.1 (capstone upgrade of the original prototype)

## 1. What was done in this iteration

| # | Item | Status | Evidence |
|---|------|--------|----------|
| 1 | Weak/default `SECRET_KEY` rejected outside development | Done | `test_secret_key_validation` |
| 2 | Seed passwords from env, random outside development | Done | `db/init_db.py` |
| 3 | Login lockout (5 failures -> 429, 5 min) | Done | `test_login_lockout_after_repeated_failures` |
| 4 | Upload validation by magic bytes, safe extension | Done | `test_upload_type_sniffing` |
| 5 | Flood model v2 (balanced, no calendar leakage, LOYO CV, calibration) | Done | `ml/training/train_flood_v2.py`, metadata JSON |
| 6 | Explainability: top-3 drivers + feature provenance per prediction | Done | `test_flood_v2_heavy_rain_never_low_and_explained` |
| 7 | Served risk = max(ML level, IMD rule level) | Done | same test |
| 8 | Disaster-aware routing (A*) | Done (demo grid + real GeoJSON roads supported) | `test_route_*` |
| 9 | Impact estimation (facility / shelter overlay) | Done (no population data bundled) | `test_impact_overlay` |
| 10 | Resource allocation (Hungarian) | Done | `test_allocation_*` |
| 11 | What-if simulation | Done | `test_api_impact_and_what_if_respect_jurisdiction` |
| 12 | README claims corrected, new honest ML results table | Done | `README.md` section 6.3 |
| 13 | Missing `frontend/src/lib/api.ts` recreated (the repo's `.gitignore` `lib/` rule had excluded it, so the frontend could not build); `.gitignore` fixed | Done | `npm run build` succeeds |
| 14 | Frontend Response Planner page (route map, impact, what-if, allocation) + menu link | Done | `/officer/response`, production build passes |
| 15 | Installable app: static export build + Capacitor config | Config done, APK not built here | `docs/MOBILE_APP.md`, `npm run build:mobile` |
| 16 | Landslide v1 found INVALID (synthetic terrain, label == mountainous); flagged DEMO_ONLY in API + metadata; DEM-based v2 pipeline written | Done (v2 needs a DEM file to run) | `ml/preprocessing/process_landslide_data_v2.py`, test on synthetic DEM |
| 17 | Project documentation corrected (FastAPI, FR-01..15, BR, risk register, status, results) | Done | `Capstone_Project_Documentation_v1.1_corrected.docx` |

Test suite: 44 original + 17 new = 61 tests passing (run `pytest -v`).

## 2. Known limitations (state these honestly in the viva / report)
* Flood labels are sparse (~0.6%) and the inventory has gaps (no onsets in 2016, 2017, 2021, 2024). Rainfall alone has little skill on this label set; the ML model is a seasonal susceptibility ranking, with rain-driven escalation from IMD rules.
* Live inference approximates 7/14/30-day rainfall from 24h/72h inputs (flagged in `feature_provenance`); the district vulnerability index uses the training median until districts are linked to DFSI values.
* Routing uses a synthetic street grid unless a real road GeoJSON is supplied. Plug in OSM roads (osmnx export) for real results.
* No population dataset is bundled; `population_exposed` is `null` unless supplied.
* Landslide v1 is INVALID: investigated - terrain values are synthetic (np.random.uniform ranges) and label == mountainous/plains, so the 1.0 scores mean nothing. Do not cite them. Train v2 on a real DEM.
* Geography seed data is Maharashtra (4 districts) while ML data is Punjab. Pick one pilot region.
* Login throttle is in-process (single worker). Use Redis for multi-worker deployments.
* The app was exercised through the automated test suite only (SQLite in-memory); the Docker/PostGIS stack was not run in this session.

## 3. Document corrections (DONE in Capstone_Project_Documentation_v1.1_corrected.docx; remaining: verify SIH PS numbers on sih.gov.in)
1. Replace Spring Boot with FastAPI (the backend is FastAPI).
2. Add the FR-01..FR-15 table, business requirements and the risk register that the text refers to.
3. Move CV (YOLO), AI assistant, DEM/HAND inundation and Bhuvan ingestion to "Future Work" or implement them.
4. State free GPU usage (Colab/Kaggle) if PyTorch/YOLO is used.
5. Verify SIH problem-statement numbers on sih.gov.in.

## 4. Roadmap

### Next (1 week)
- Pilot region decision (Punjab recommended) and load boundaries, facilities and OSM roads for it.
- Replace the Response Planner's SVG preview with the Leaflet map (draw zones by clicking); add offline report queue.
- Build the APK in Android Studio (see docs/MOBILE_APP.md).
- Link district -> DFSI vulnerability value in inference; replace approximated rolling rainfall with stored daily history.
- PostGIS-native queries (ST_DWithin / ST_Intersects) with GIST indexes for impact.

### Then (weeks 2-3)
- DEM slope + HAND inundation zones (rasterio / pysheds) feeding routing and impact automatically.
- Real data adapters (IMD / CWC where accessible) with retrieval-date versioning and cache fallback.
- Landslide label audit and rebuild (event catalogue, spatial block CV).
- Image classifier for citizen photos; evidence-backed assistant (retrieval over DB + audit log, citations).
- Redis-backed rate limiting, refresh tokens, prod compose profile (no `--reload`), Git LFS/DVC for data.
- Backtest on real flood events; load tests.

### Future
- More hazards (cyclone, fire, earthquake) on the same response layer; multilingual UI (Hindi / Punjabi); SMS / CAP gateway (needs government access).

## 4b. Demo script (officer flow)
```bash
TOKEN=$(curl -s -X POST localhost:8000/api/v1/auth/login -H 'Content-Type: application/json' \
  -d '{"email":"officer_mumbai@disastermgmt.gov","password":"Officer@123456"}' | python -c "import sys,json;print(json.load(sys.stdin)['access_token'])")

# flood-avoiding route
curl -s -X POST localhost:8000/api/v1/response/route -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"origin":{"lat":19.03,"lon":72.80},"destination":{"lat":19.03,"lon":72.86},
       "flood_zones":[{"lat":19.03,"lon":72.83,"radius_m":700,"closed":true}]}'

# what-if: rainfall +50%
curl -s -X POST localhost:8000/api/v1/response/what-if -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"district_id":2,"rainfall_1h_mm":18,"rainfall_24h_mm":60,"rainfall_multiplier":1.5,
       "flood_zones":[{"lat":19.1085,"lon":72.836,"radius_m":1500}]}'
```
(Interactive docs: http://localhost:8000/docs)

## 5. How to reproduce
```bash
pip install -r backend/requirements.txt -r ml/requirements.txt
pytest -v                                   # 61 tests
python ml/training/train_flood_v2.py        # retrain flood v2, prints CV table, writes artifacts
```
