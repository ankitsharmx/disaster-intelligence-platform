# SECURITY & ARCHITECTURE AUDIT: Apat-Rakshak (India Disaster Intelligence & Emergency Response Platform)

**Updated:** 2026-12-05  
**Target Platform:** Python 3.12+ FastAPI Core + Next.js 14 Isolated Citizen (:3000) & Admin (:3001) Portals + PostGIS + Scikit-Learn ML.

---

## 1. Executive Summary
The repository implements a FastAPI backend with PostGIS/SQLite spatial fallback, an ML intelligence layer, and isolated Next.js frontends for Citizen safety (`:3000`) and Government Command (`:3001`).

## 2. Known Pilot Boundaries & Limitations (Verified)
1. **Indicative Models Only (`NOT Official Warnings`):**
   - `FloodModelV2` was trained on Punjab historical district data (`0.58%` extreme positive class rate) and acts strictly as a *triage aid* (paired with deterministic IMD rainfall rule overrides outside Punjab).
   - `Landslide v1` (`landslide_ml_service.py`) is explicitly marked **`DEMO_ONLY`** because synthetic terrain labels were correlated with elevation heuristics; rely on GSI rainfall triggers until `v2` DEM training is completed.
2. **Pilot Region Alignment:** Seeded operational boundaries & officer accounts target **Maharashtra** districts (`Mumbai City`, `Mumbai Suburban`, `Thane`, `Pune`). Before live rollout in Punjab or another state, replace `data/geo/*.json` and seeded district boundaries consistently.
3. **LLM / Web Push Configuration:** AI Mitra uses `GEMINI_MODEL` (`gemini-2.0-flash` by default) only when `GEMINI_API_KEY` is supplied, with deterministic 12-language fallback and prompt-injection fencing. Web Push requires configuring `NEXT_PUBLIC_VAPID_PUBLIC_KEY`.
4. **Helpline Directory:** Default emergency helplines (`112`, `108`, `101`, `1070`, `011-24363260`) are centralized in backend config & `frontend/src/lib/siteConfig.ts`; verify local DDMA numbers before production launch.

## 3. Hardening Implemented (2026-12-05)
- **Upload Ownership & Media Privacy:** Removed public `/uploads` mount & proxy rewrite; anonymous report media requires scoped `X-Upload-Token`, and downloads require authorized access via `/api/v1/reports/{report_id}/media/{media_id}`.
- **Portal Isolation:** Citizen origin Next.js middleware & Nginx block `/officer*`, `/backend-api/officer*`, `/backend-api/audit*`, `/backend-api/intelligence*`, `/backend-api/replay*`, `/backend-api/response*`, and `/uploads*`.
- **Auth & Ledger:** Enforced strong 8+ char mixed-character passwords, persisted `RevokedToken` table (Alembic `0004_security_revoked_tokens`), `/auth/logout`, `/auth/change-password`, admin account deactivation, and logged `login_success`, `login_failed`, and `login_locked_out` events to `AuditEvent`.
- **Rate Limits & Coordinate Integrity:** Added sliding-window rate limits for reports, media uploads, AI Mitra, and IP+account login throttling; rejected `(0,0)` & out-of-district coordinates.
- **Health & Deploy:** `/health` verifies active DB connectivity (`SELECT 1`); Compose defaults to non-dev `ENVIRONMENT=production`, internal loopback DB/Redis ports, wired `nginx` security headers, synced `package-lock.json`, and safe `sw.js` cache exclusions.
- **Frontend Accessibility:** Fixed React hydration `#425`, removed pinch-zoom restrictions, resolved horizontal scroll at 1280px/390px, enforced WCAG AA contrast (`#17703D` / orange-700), named Leaflet marker controls, and completed translations across all 12 supported locales.

---
*Status: Hardening applied; verify Docker/PostGIS, live Gemini keys, and Android Capacitor APK in target deployment environment.*
