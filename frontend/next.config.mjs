const isMobile = process.env.BUILD_TARGET === "mobile";
const portalMode = process.env.PORTAL_MODE || process.env.NEXT_PUBLIC_PORTAL_MODE || "citizen";
const distDir = process.env.NEXT_DIST_DIR || (portalMode === "admin" ? ".next-admin" : ".next");

/** @type {import('next').NextConfig} */
const nextConfig = isMobile
  ? {
      output: "export",
      images: { unoptimized: true },
      trailingSlash: true,
      env: {
        NEXT_PUBLIC_PORTAL_MODE: "citizen",
      },
    } // static bundle for Capacitor (citizen-only, no rewrites)
  : {
      // Production mode - no standalone output to avoid symlink issues on Windows
      // Separate distDir per portal so Citizen (3000) and Admin (3001) can build/run side-by-side
      distDir,
      images: { unoptimized: true },
      env: {
        NEXT_PUBLIC_PORTAL_MODE: portalMode,
      },
      async rewrites() {
        const backendOrigin = (process.env.BACKEND_INTERNAL_URL || "http://127.0.0.1:8000").replace(/\/+$/, "");
        return [
          {
            source: "/backend-api/:path*",
            destination: `${backendOrigin}/api/v1/:path*`,
          },
        ];
      },
      async headers() {
        return [
          {
            source: "/sw.js",
            headers: [
              { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
            ],
          },
          {
            source: "/(.*)",
            headers: [
              { key: "X-Frame-Options", value: "DENY" },
              { key: "X-Content-Type-Options", value: "nosniff" },
              { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
              { key: "Permissions-Policy", value: "geolocation=(self), microphone=(self), camera=()" },
            ],
          },
        ];
      },
    };

export default nextConfig;
