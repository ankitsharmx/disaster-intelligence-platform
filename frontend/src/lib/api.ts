/**
 * API client for the Disaster Intelligence backend.
 */
import type { State, District } from "@/types";

export const PORTAL_MODE = process.env.NEXT_PUBLIC_PORTAL_MODE === "admin" ? "admin" : "citizen";
const RAW_API_BASE = (process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/api/v1").replace(/\/+$/, "");
const RAW_WS_BASE = (process.env.NEXT_PUBLIC_WS_URL || "ws://localhost:8000").replace(/\/+$/, "");

function adaptLocalhostUrl(rawUrl: string): string {
  if (typeof window === "undefined" || rawUrl.startsWith("/")) return rawUrl;
  const host = window.location.hostname;
  if (!host || host === "localhost" || host === "127.0.0.1") return rawUrl;
  // When opened via LAN IP from phone/other device, point localhost backend calls to same LAN host
  return rawUrl.replace("://localhost", `://${host}`).replace("://127.0.0.1", `://${host}`);
}

export function getApiBase(): string {
  return adaptLocalhostUrl(RAW_API_BASE);
}

export function getWsBase(): string {
  return adaptLocalhostUrl(RAW_WS_BASE);
}

export function getBackendOrigin(): string {
  const base = getApiBase();
  if (base.startsWith("/")) return "";
  return base.replace(/\/api\/v1$/i, "");
}

export function resolveMediaUrl(filePath?: string | null, reportId?: number, mediaId?: number): string {
  if (reportId && mediaId) {
    return `${getApiBase()}/reports/${reportId}/media/${mediaId}`;
  }
  if (!filePath) return "";
  if (/^https?:\/\//i.test(filePath)) return filePath;
  if (filePath.startsWith("/api/v1/")) {
    return `${getApiBase()}${filePath.slice("/api/v1".length)}`;
  }
  const clean = filePath.startsWith("/") ? filePath : `/${filePath.replace(/^data\//i, "")}`;
  const origin = getBackendOrigin();
  return origin ? `${origin}${clean}` : clean;
}

export const API_BASE = RAW_API_BASE;
export const API_WS_BASE = RAW_WS_BASE;
const TOKEN_KEY = PORTAL_MODE === "admin" ? "cap_admin_access_token" : "cap_citizen_access_token";

function qs(params: Record<string, string | number | boolean | undefined | null>): string {
  const u = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== "") u.append(k, String(v));
  });
  const s = u.toString();
  return s ? `?${s}` : "";
}

class ApiClient {
  getToken(): string | null {
    if (typeof window === "undefined") return null;
    try {
      return window.localStorage.getItem(TOKEN_KEY);
    } catch {
      return null;
    }
  }

  setToken(token: string | null): void {
    if (typeof window === "undefined") return;
    try {
      if (token) window.localStorage.setItem(TOKEN_KEY, token);
      else window.localStorage.removeItem(TOKEN_KEY);
    } catch {
      /* storage unavailable */
    }
  }

  private async request<T = any>(path: string, init: RequestInit = {}): Promise<T> {
    const headers: Record<string, string> = { ...(init.headers as Record<string, string> | undefined) };
    const isForm = typeof FormData !== "undefined" && init.body instanceof FormData;
    if (init.body && !isForm && !headers["Content-Type"]) headers["Content-Type"] = "application/json";
    const token = this.getToken();
    if (token) headers["Authorization"] = `Bearer ${token}`;

    const res = await fetch(`${getApiBase()}${path}`, { ...init, headers });
    if (!res.ok) {
      let detail = `Request failed (${res.status})`;
      try {
        const body = await res.json();
        if (typeof body.detail === "string") detail = body.detail;
        else if (Array.isArray(body.detail)) detail = body.detail.map((d: any) => d.msg).join("; ");
        else if (body.error && typeof body.error.message === "string") detail = body.error.message;
      } catch {
        /* non-JSON error body */
      }
      throw new Error(detail);
    }
    if (res.status === 204) return undefined as T;
    return (await res.json()) as T;
  }

  private post<T = any>(path: string, body?: unknown): Promise<T> {
    return this.request<T>(path, { method: "POST", body: body === undefined ? undefined : JSON.stringify(body) });
  }

  // ---- auth ----
  async login(email: string, password: string) {
    const res = await this.post("/auth/login", { email, password });
    this.setToken(res.access_token);
    return { ...res, email };
  }
  async logout() {
    try {
      if (this.getToken()) {
        await this.post("/auth/logout");
      }
    } catch {
      /* ignore network/already-expired logout error */
    } finally {
      this.setToken(null);
      if (typeof navigator !== "undefined" && navigator.serviceWorker?.controller) {
        navigator.serviceWorker.controller.postMessage({ type: "CLEAR_API_CACHE" });
      }
    }
  }
  changePassword(current_password: string, new_password: string) {
    return this.post("/auth/change-password", { current_password, new_password });
  }
  getMe() { return this.request("/auth/me"); }
  register(data: { email: string; full_name: string; password: string }) {
    return this.post("/auth/register", data);
  }
  async fetchMediaObjectUrl(url: string): Promise<string> {
    const headers: Record<string, string> = {};
    const token = this.getToken();
    if (token) headers["Authorization"] = `Bearer ${token}`;
    const res = await fetch(url, { headers });
    if (!res.ok) throw new Error(`Failed to fetch protected media (${res.status})`);
    const blob = await res.blob();
    return URL.createObjectURL(blob);
  }

  // ---- locations ----
  getStates(): Promise<State[]> { return this.request<State[]>("/locations/states"); }
  getDistricts(stateId?: number): Promise<District[]> { return this.request<District[]>(`/locations/districts${qs({ state_id: stateId })}`); }
  resolveDistrict(latitude: number, longitude: number) { return this.post("/locations/resolve", { latitude, longitude }); }

  // ---- public views ----
  getDistrictOverview(districtId: number) { return this.request(`/overview${qs({ district_id: districtId })}`); }
  askAiMitra(data: { district_id: number; query: string; locale?: string; user_lat?: number; user_lon?: number }) {
    return this.post("/overview/mitra", data);
  }
  getMapConfig() { return this.request("/map/config"); }
  getMapLayers(districtId?: number) { return this.request(`/map/layers${qs({ district_id: districtId })}`); }
  getActiveAlerts(districtId?: number) { return this.request(`/alerts${qs({ district_id: districtId, status: "active" })}`); }
  getAlerts(params?: { district_id?: number; status?: string; severity?: string }) {
    return this.request<any[]>(`/alerts${qs(params || {})}`);
  }
  getAwareness(hazard: string, stage: string, language: string) {
    return this.request(`/awareness${qs({ hazard, stage, language })}`);
  }

  // ---- reports ----
  submitReport(data: { type: string; description: string; latitude: number; longitude: number }) {
    return this.post("/reports", data);
  }
  uploadReportMedia(reportId: number, file: File, uploadToken?: string) {
    const form = new FormData();
    form.append("file", file);
    const headers: Record<string, string> = {};
    if (uploadToken) headers["X-Upload-Token"] = uploadToken;
    return this.request(`/reports/${reportId}/media`, { method: "POST", body: form, headers });
  }
  getMyReports() { return this.request("/reports/my"); }

  // ---- notifications ----
  subscribePush(data: { endpoint: string; district_id?: number; p256dh?: string; auth?: string }) {
    return this.post("/notifications/subscribe", data);
  }

  // ---- officer ----
  getOfficerMetrics() { return this.request("/officer/metrics"); }
  getOfficerQueue(status?: string, hazard?: string) {
    return this.request(`/officer/reports${qs({ status, hazard })}`);
  }
  getReportDetail(id: number) { return this.request(`/officer/reports/${id}/detail`); }
  assignReport(id: number) { return this.post(`/officer/reports/${id}/assign`); }
  reviewReport(id: number, decision: string, notes?: string) {
    return this.post(`/officer/reports/${id}/review`, { decision, notes });
  }
  reopenReport(id: number, notes: string) { return this.post(`/officer/reports/${id}/reopen`, { notes }); }
  getOperationalIncidents(status?: string) { return this.request(`/officer/operational-incidents${qs({ status })}`); }
  getAuditEvents(action?: string, actor?: string, limit?: number) {
    return this.request(`/audit/events${qs({ action, actor, limit })}`);
  }
  createAlert(data: Record<string, any>) {
    const { as_draft, ...body } = data;
    return this.post(as_draft ? "/alerts/draft" : "/alerts", body);
  }
  issueDraftAlert(alertId: number) { return this.post(`/alerts/${alertId}/issue`); }
  cancelAlert(alertId: number, reason?: string) { return this.post(`/alerts/${alertId}/cancel`, { reason }); }
  expireAlert(alertId: number) { return this.post(`/alerts/${alertId}/expire`); }
  predictFloodAlert(data: Record<string, any>) { return this.post("/alerts/predict-flood", data); }
  startReplay(scenario = "monsoon_flood_scenario.json", speed = 1.0) {
    return this.post("/replay/start", { scenario, speed });
  }
  getReplayStatus() { return this.request("/replay/status"); }

  // ---- intelligence ----
  getDistrictRisk(districtId: number) { return this.request(`/intelligence/risk/district/${districtId}`); }
  getMLBenchmark() { return this.request("/intelligence/ml/benchmark"); }
  getDuplicateClusters(districtId?: number) { return this.post("/intelligence/duplicates/cluster", { district_id: districtId }); }
  evaluateReportConfidence(data: Record<string, any>) { return this.post("/intelligence/confidence/evaluate", data); }

  // ---- integrations ----
  getIntegrationSources() { return this.request("/integrations/sources"); }
  syncIntegrations(sourceName?: string) { return this.post(`/integrations/sync${qs({ source_name: sourceName })}`); }

  // ---- response planning (v1.1) ----
  getFacilities(districtId: number) { return this.request(`/locations/facilities${qs({ district_id: districtId })}`); }
  getNearbyHubs(
    latitude: number,
    longitude: number,
    opts?: { radius_m?: number; category?: string; limit?: number; live?: boolean }
  ) {
    return this.request(
      `/locations/nearby-hubs${qs({
        latitude,
        longitude,
        radius_m: opts?.radius_m,
        category: opts?.category,
        limit: opts?.limit,
        live: opts?.live,
      })}`
    );
  }
  getHazardForecast(districtId: number, horizonHours = 0) {
    return this.request(`/map/forecast${qs({ district_id: districtId, horizon_hours: horizonHours })}`);
  }
  getCitizenSafeRoute(data: {
    district_id: number;
    origin_lat?: number;
    origin_lon?: number;
    target_facility_id?: number;
    target_lat?: number;
    target_lon?: number;
    target_name?: string;
    target_category?: string;
    target_contact_number?: string;
    category?: string;
    travel_mode?: "walk" | "tractor" | "car" | "boat";
    preference?: "safest" | "fastest";
    horizon_hours?: number;
  }) {
    return this.post("/map/safe-route", data);
  }
  planRoute(data: Record<string, any>) { return this.post("/response/route", data); }
  evacuateToShelter(data: Record<string, any>) { return this.post("/response/evacuate", data); }
  estimateImpact(data: Record<string, any>) { return this.post("/response/impact", data); }
  allocateResources(data: Record<string, any>) { return this.post("/response/allocate", data); }
  runWhatIf(data: Record<string, any>) { return this.post("/response/what-if", data); }

  // ---- WebSocket Real-time Updates ----
  /**
   * Create a WebSocket connection for real-time updates
   * @param districtId - District to subscribe to
   * @param clientId - Optional unique client identifier
   * @param onMessage - Callback for received messages
   * @param onConnect - Callback when connection is established
   * @param onDisconnect - Callback when connection is lost
   */
  createWebSocketConnection(
    districtId: number,
    clientId: string | undefined,
    onMessage: (message: any) => void,
    onConnect?: () => void,
    onDisconnect?: () => void
  ): WebSocket {
    const wsUrl = `${getWsBase()}/ws/alerts/${districtId}`;
    const ws = new WebSocket(wsUrl);

    ws.onopen = () => {
      console.log(`WebSocket connected to ${wsUrl}`);
      // Send ping to verify connection
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: "ping" }));
      }
      onConnect?.();
    };

    ws.onmessage = (event) => {
      try {
        const message = JSON.parse(event.data);
        onMessage(message);
      } catch (e) {
        console.error("Failed to parse WebSocket message:", e);
      }
    };

    ws.onclose = (event) => {
      console.log("WebSocket closed:", event.reason);
      onDisconnect?.();
    };

    ws.onerror = (error) => {
      console.error("WebSocket error:", error);
    };

    return ws;
  }

  /**
   * Check WebSocket connection status for a district
   */
  getWebSocketStatus(districtId: number) {
    return this.request(`/ws/status?district_id=${districtId}`);
  }
}

export const api = new ApiClient();
