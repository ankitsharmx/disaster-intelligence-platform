import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");

test("i18n covers all 12 languages natively without English fallback blocks", () => {
  const src = fs.readFileSync(path.join(ROOT, "src", "lib", "i18n.ts"), "utf-8");
  const pagesSrc = fs.readFileSync(path.join(ROOT, "src", "lib", "i18nPages.ts"), "utf-8");
  const expectedKeys = ["en", "hi", "pa", "mr", "bn", "ta", "te", "gu", "kn", "ml", "or", "ur"];
  for (const code of expectedKeys) {
    assert.match(src, new RegExp(`code:\\s*"${code}"`), `Missing language metadata for ${code}`);
    const mapEntry = new RegExp(`const TRANSLATIONS: Record<SupportedLocale, CitizenUIText>[\\s\\S]*\\b${code}:\\s*[A-Z]{2}_TEXT`);
    assert.match(src, mapEntry, `Missing TRANSLATIONS entry for ${code}`);
  }
  assert.match(src, /INDIAN_STATE_LANGUAGES/);
  assert.match(src, /inferIndianStateFromCoords/);
  assert.match(pagesSrc, /export function getPageText/);
  assert.match(pagesSrc, /gpsPermissionTitle/);
  assert.match(pagesSrc, /stateLanguageTitle/);
  assert.doesNotMatch(src, /if \(locale === "ur" \|\| locale === "te"/);
});

test("middleware isolates Citizen portal from /officer and /backend-api/officer paths", () => {
  const mw = fs.readFileSync(path.join(ROOT, "src", "middleware.ts"), "utf-8");
  assert.match(mw, /ADMIN_ONLY_API_PREFIXES/);
  assert.match(mw, /\/backend-api\/officer/);
  assert.match(mw, /portalMode !== "admin"/);
  assert.doesNotMatch(mw, /const STATIC_PREFIXES = \[[^\]]*"\/backend-api"/);
});

test("service worker never caches officer, auth, or private report endpoints", () => {
  const sw = fs.readFileSync(path.join(ROOT, "public", "sw.js"), "utf-8");
  assert.match(sw, /NEVER_CACHE_PREFIXES/);
  assert.match(sw, /\/api\/v1\/officer/);
  assert.match(sw, /\/api\/v1\/reports\/my/);
  assert.match(sw, /CLEAR_API_CACHE/);
  assert.match(sw, /headers\.has\("authorization"\)/);
});

test("viewport does not block pinch-zoom and PwaManager has no fake FCM endpoints", () => {
  const layout = fs.readFileSync(path.join(ROOT, "src", "app", "layout.tsx"), "utf-8");
  assert.doesNotMatch(layout, /maximumScale\s*:/);

  const pwa = fs.readFileSync(path.join(ROOT, "src", "components", "PwaManager.tsx"), "utf-8");
  assert.doesNotMatch(pwa, /fcm\.googleapis\.com\/fcm\/send\/device_/);
  assert.match(pwa, /NEXT_PUBLIC_VAPID_PUBLIC_KEY/);
});

test("siteConfig centralizes verified helpline constants", () => {
  const siteCfg = fs.readFileSync(path.join(ROOT, "src", "lib", "siteConfig.ts"), "utf-8");
  assert.match(siteCfg, /export const HELPLINES/);
  assert.match(siteCfg, /national:\s*"112"/);
});
