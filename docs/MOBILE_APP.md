# Building the Android app (Capacitor)

The web app is already a PWA (manifest + service worker). Capacitor wraps the static build as an installable Android app.

Verified here: the static export builds (`npm run build:mobile` produces `frontend/out/`). NOT verified here: the APK itself (needs the Android SDK / Android Studio).

```bash
cd frontend
# point the app at your backend (10.0.2.2 = host machine from the Android emulator; use your server URL on a real phone)
export NEXT_PUBLIC_API_URL=http://10.0.2.2:8000/api/v1
npm install
npm run cap:add:android      # first time only
npm run cap:sync             # builds static bundle and copies it into android/
npm run cap:open:android     # opens Android Studio -> Run / Build APK
```

Notes
* Production: serve the API over HTTPS and set `"cleartext": false` in `capacitor.config.json`.
* Static export has no Next.js server: the `/backend-api` rewrite is disabled in this mode; the app calls `NEXT_PUBLIC_API_URL` directly, so the backend must allow that origin in `BACKEND_CORS_ORIGINS` (add `https://localhost` and `capacitor://localhost`).
* The officer pages auto-login with the demo officer account in development. Outside development the seed passwords are random, so log in through the officer login dialog.
