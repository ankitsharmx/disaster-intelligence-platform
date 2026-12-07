const CACHE_NAME = "apat-rakshak-v4";
const API_CACHE_NAME = "apat-rakshak-public-api-v4";
const STATIC_ASSETS = [
  "/",
  "/manifest.json",
  "/favicon.ico",
  "/map",
  "/alerts",
  "/report",
  "/awareness",
  "/mitra",
  "/gaon-suvidha",
];

// Only public read-only catalog/advisory endpoints may be cached for offline disaster readiness.
const PUBLIC_CACHEABLE_API_PREFIXES = [
  "/api/v1/overview",
  "/api/v1/alerts",
  "/api/v1/awareness",
  "/api/v1/locations/",
  "/api/v1/map/config",
  "/backend-api/overview",
  "/backend-api/alerts",
  "/backend-api/awareness",
  "/backend-api/locations/",
  "/backend-api/map/config",
];

const NEVER_CACHE_PREFIXES = [
  "/api/v1/officer",
  "/api/v1/reports/my",
  "/api/v1/auth",
  "/api/v1/audit",
  "/api/v1/intelligence",
  "/api/v1/replay",
  "/api/v1/response",
  "/backend-api/officer",
  "/backend-api/reports/my",
  "/backend-api/auth",
  "/backend-api/audit",
  "/backend-api/intelligence",
  "/backend-api/replay",
  "/backend-api/response",
];

function isPublicCacheableApi(pathname, request) {
  if (request.method !== "GET") return false;
  if (request.headers && request.headers.has("authorization")) return false;
  if (NEVER_CACHE_PREFIXES.some((prefix) => pathname.startsWith(prefix))) return false;
  return PUBLIC_CACHEABLE_API_PREFIXES.some((prefix) => pathname.startsWith(prefix));
}

// Install: Cache Shell & Core Navigation Assets safely
self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return Promise.allSettled(STATIC_ASSETS.map((url) => cache.add(url)));
    })
  );
  self.skipWaiting();
});

// Activate: Prune stale caches
self.addEventListener("activate", (event) => {
  const validCaches = new Set([CACHE_NAME, API_CACHE_NAME]);
  event.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys.map((key) => {
          if (!validCaches.has(key)) {
            return caches.delete(key);
          }
        })
      );
    })
  );
  self.clients.claim();
});

// Explicit cache wipe upon logout or security reset
self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "CLEAR_API_CACHE") {
    event.waitUntil(caches.delete(API_CACHE_NAME));
  }
});

// Fetch handler: Never cache authenticated or private user/officer endpoints
self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin && !url.pathname.includes("/api/")) {
    return;
  }

  // Private / authenticated / mutating API requests bypass Service Worker caching completely
  if (url.pathname.includes("/api/") || url.pathname.includes("/backend-api/")) {
    if (!isPublicCacheableApi(url.pathname, event.request)) {
      return;
    }

    event.respondWith(
      fetch(event.request)
        .then((response) => {
          if (response && response.ok && response.status === 200) {
            const clone = response.clone();
            caches.open(API_CACHE_NAME).then((cache) => cache.put(event.request, clone));
          }
          return response;
        })
        .catch(() => {
          return caches.match(event.request).then((cached) => {
            if (cached) return cached;
            return new Response(
              JSON.stringify({ error: "offline", message: "Offline. Showing public baseline guidance." }),
              { headers: { "Content-Type": "application/json" } }
            );
          });
        })
    );
    return;
  }

  // App shell HTML pages: ALWAYS Network-First so browsers never serve stale UI when live
  const acceptsHtml = (event.request.headers.get("accept") || "").includes("text/html");
  if (event.request.mode === "navigate" || acceptsHtml) {
    if (event.request.method !== "GET" || url.pathname.startsWith("/officer")) {
      return;
    }
    event.respondWith(
      fetch(event.request)
        .then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200 && !networkResponse.redirected) {
            const clone = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
          }
          return networkResponse;
        })
        .catch(() => {
          return caches.match(event.request).then((cached) => cached || caches.match("/"));
        })
    );
    return;
  }

  // Stale-While-Revalidate for public static non-HTML assets only
  if (event.request.method !== "GET" || url.pathname.startsWith("/officer")) {
    return;
  }

  event.respondWith(
    caches.match(event.request).then((cached) => {
      const fetchPromise = fetch(event.request).then((networkResponse) => {
        if (networkResponse && networkResponse.status === 200 && !networkResponse.redirected) {
          const clone = networkResponse.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
        }
        return networkResponse;
      });
      return cached || fetchPromise;
    })
  );
});

// Web Push Notification Handling
self.addEventListener("push", (event) => {
  let data = { title: "Emergency Disaster Alert", body: "New bulletin issued for your district." };
  if (event.data) {
    try {
      data = event.data.json();
    } catch {
      data = { title: "Emergency Disaster Alert", body: event.data.text() };
    }
  }

  const options = {
    body: data.body || data.message,
    icon: "/favicon.ico",
    badge: "/favicon.ico",
    vibrate: [200, 100, 200, 100, 200],
    data: {
      url: data.url || "/alerts",
    },
  };

  event.waitUntil(self.registration.showNotification(data.title, options));
});

// Notification Click Handler
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetUrl = event.notification.data?.url || "/alerts";
  event.waitUntil(
    clients.matchAll({ type: "window" }).then((windowClients) => {
      for (const client of windowClients) {
        if (client.url === targetUrl && "focus" in client) {
          return client.focus();
        }
      }
      if (clients.openWindow) {
        return clients.openWindow(targetUrl);
      }
    })
  );
});
