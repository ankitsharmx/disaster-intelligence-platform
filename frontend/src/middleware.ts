import { NextRequest, NextResponse } from "next/server";

const STATIC_PREFIXES = ["/_next", "/favicon.ico", "/manifest.json", "/sw.js", "/icons"];
const CITIZEN_ONLY_ROUTES = ["/map", "/alerts", "/report", "/reports", "/awareness", "/gaon-suvidha", "/mitra"];
const ADMIN_ONLY_API_PREFIXES = [
  "/backend-api/officer",
  "/backend-api/audit",
  "/backend-api/intelligence",
  "/backend-api/replay",
  "/backend-api/integrations/sync",
  "/backend-api/response",
];

function isStaticAsset(pathname: string): boolean {
  return (
    STATIC_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)) ||
    /\.[a-z0-9]+$/i.test(pathname)
  );
}

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const portalMode = process.env.PORTAL_MODE || process.env.NEXT_PUBLIC_PORTAL_MODE || "citizen";

  // Strictly block Government/Officer backend proxy paths from the Citizen portal origin
  if (pathname === "/backend-api" || pathname.startsWith("/backend-api/")) {
    if (portalMode !== "admin") {
      const isRestrictedApi = ADMIN_ONLY_API_PREFIXES.some(
        (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
      );
      if (isRestrictedApi) {
        return NextResponse.json(
          { detail: "Forbidden: Officer and command endpoints are disabled on the Citizen portal origin." },
          {
            status: 403,
            headers: { "x-portal-mode": portalMode },
          }
        );
      }
    }
    return NextResponse.next();
  }

  if (isStaticAsset(pathname)) {
    return NextResponse.next();
  }

  if (portalMode === "admin") {
    if (pathname === "/") {
      const target = request.nextUrl.clone();
      target.pathname = "/officer";
      return NextResponse.redirect(target);
    }

    const isCitizenRoute = CITIZEN_ONLY_ROUTES.some(
      (route) => pathname === route || pathname.startsWith(`${route}/`)
    );
    if (isCitizenRoute) {
      const target = request.nextUrl.clone();
      target.pathname = "/officer";
      return NextResponse.redirect(target);
    }

    return NextResponse.next();
  }

  // Citizen portal (default, port 3000): strictly deny all access to /officer admin routes
  if (pathname === "/officer" || pathname.startsWith("/officer/")) {
    return new NextResponse(
      `<!doctype html><html><body style="font-family:system-ui;background:#020617;color:#f8fafc;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0"><div style="max-width:480px;padding:32px;border:1px solid #7f1d1d;background:#0f172a;border-radius:12px"><h1 style="margin:0 0 12px;color:#f87171;font-size:20px">403 — Access Forbidden</h1><p style="margin:0;color:#cbd5e1;font-size:14px;line-height:1.5">The Government / Officer Admin Portal is disabled on the Citizen Portal. Authorized government officials must use the dedicated restricted Admin Portal.</p></div></body></html>`,
      {
        status: 403,
        headers: {
          "content-type": "text/html; charset=utf-8",
          "x-portal-mode": portalMode,
        },
      }
    );
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
