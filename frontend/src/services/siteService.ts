import { apiRequest } from "./apiClient";
import { CarrierSite, SiteCircuit } from "@/data/sitesData";

export interface FetchSitesParams {
  search?: string;
  state?: string;
  status?: string;
}

export interface ApiSiteUnderlayNode {
  id?: string;
  underlayId?: string;
  nodeName?: string;
  name?: string;
  ipAddress?: string;
  ip?: string;
  rttMs?: number;
  latencyMs?: number;
  status?: string;
  hopOrder?: number;
  type?: string;
  role?: string;
  nodeType?: string;
}

export interface ApiSiteUnderlay {
  id?: string;
  siteId?: string;
  name?: string;
  wanIp?: string;
  status?: string;
  latencyMs?: number; 
  jitterMs?: number;
  lossPercent?: number;
  nodes?: ApiSiteUnderlayNode[];
  accessPoints?: ApiSiteUnderlayNode[];
  aps?: ApiSiteUnderlayNode[];
}

export interface ApiSiteRecord {
  id?: string;
  organizationId?: string;
  deviceId?: string;
  serviceId?: string;
  siteName?: string;
  name?: string;
  state?: string;
  location?: string;
  cpeRouter?: string;
  routerModel?: string;
  totalUnderlays?: number;
  onlineUnderlays?: number;
  status?: string;
  underlays?: ApiSiteUnderlay[];
  createdAt?: string;
  updatedAt?: string;
  [key: string]: unknown;
}

function normalizeSiteStatus(rawStatus: unknown): "online" | "warning" | "offline" {
  const s = String(rawStatus || "online").trim().toLowerCase();
  if (s === "warning" || s === "degraded") return "warning";
  if (s === "offline" || s === "down") return "offline";
  return "online";
}

function normalizeUnderlayState(rawStatus: unknown): "up" | "degraded" | "down" {
  const s = String(rawStatus || "up").trim().toLowerCase();
  if (s === "warning" || s === "degraded") return "degraded";
  if (s === "offline" || s === "down") return "down";
  return "up";
}

export interface MappedSiteUnderlays {
  circuits: SiteCircuit[];
  underlays: NonNullable<CarrierSite["underlays"]>;
  latency?: string;
  packetLoss?: string;
  onlineUnderlays: number;
  primaryWanIp?: string;
}

export function mapUnderlaysToSiteData(
  rawUnderlays: ApiSiteUnderlay[]
): MappedSiteUnderlays {
  const circuits: SiteCircuit[] = rawUnderlays.map((u, idx) => {
    const uName = String(u.name || `UNDERLAY-${idx + 1}`);
    const isMpls = uName.toUpperCase().includes("MPLS");
    const rawNodesList = Array.isArray(u.nodes) ? [...u.nodes] : [];
    const extraAps = Array.isArray(u.accessPoints)
      ? u.accessPoints
      : Array.isArray(u.aps)
      ? u.aps
      : [];
    const combinedRaw = [...rawNodesList, ...extraAps];
    const sortedHops = combinedRaw
      .sort((a, b) => (a.hopOrder ?? 0) - (b.hopOrder ?? 0))
      .map((n, hIdx) => ({
        id: n.id ? String(n.id) : undefined,
        nodeName: String(n.nodeName || n.name || `Node ${hIdx + 1}`),
        ipAddress: String(n.ipAddress || n.ip || "—"),
        rttMs:
          typeof n.rttMs === "number"
            ? n.rttMs
            : typeof n.latencyMs === "number"
            ? n.latencyMs
            : undefined,
        status: String(n.status || "Online"),
        hopOrder: typeof n.hopOrder === "number" ? n.hopOrder : hIdx + 1,
        nodeType: n.nodeType || n.type || n.role ? String(n.nodeType || n.type || n.role) : undefined,
      }));

    return {
      id: u.id ? String(u.id) : undefined,
      name: uName,
      type: isMpls ? "MPLS L3VPN" : "Internet DIA",
      dotColor: idx % 2 === 0 ? "blue" : "purple",
      status: normalizeSiteStatus(u.status),
      ipAddress: String(u.wanIp || "—"),
      interface: idx === 0 ? "wan1" : `wan${idx + 1}`,
      configuredCIR:
        typeof u.latencyMs === "number"
          ? `${u.latencyMs} ms RTT`
          : "—",
      connectedNodes: `${sortedHops.length} Hop(s)`,
      latencyMs: typeof u.latencyMs === "number" ? u.latencyMs : undefined,
      jitterMs: typeof u.jitterMs === "number" ? u.jitterMs : undefined,
      lossPercent: typeof u.lossPercent === "number" ? u.lossPercent : undefined,
      nodes: sortedHops,
    };
  });

  const latencies = rawUnderlays
    .map((u) => u.latencyMs)
    .filter((v): v is number => typeof v === "number");
  const latency =
    latencies.length > 0
      ? `${(latencies.reduce((a, b) => a + b, 0) / latencies.length).toFixed(1)} ms`
      : undefined;

  const losses = rawUnderlays
    .map((u) => u.lossPercent)
    .filter((v): v is number => typeof v === "number");
  const packetLoss =
    losses.length > 0
      ? `${(losses.reduce((a, b) => a + b, 0) / losses.length).toFixed(2)}%`
      : undefined;

  const underlays: NonNullable<CarrierSite["underlays"]> = rawUnderlays.map((u, idx) => {
    const uName = String(u.name || `UNDERLAY-${idx + 1}`);
    const isMpls = uName.toUpperCase().includes("MPLS");
    return {
      id: u.id ? String(u.id) : undefined,
      name: uName,
      type: isMpls ? "MPLS" : "Broadband",
      bandwidth:
        typeof u.latencyMs === "number" ? `${u.latencyMs} ms` : "Active",
      status: normalizeUnderlayState(u.status),
    };
  });

  const onlineUnderlays = circuits.filter((c) => c.status === "online").length;

  return {
    circuits,
    underlays,
    latency,
    packetLoss,
    onlineUnderlays,
    primaryWanIp: rawUnderlays[0]?.wanIp ? String(rawUnderlays[0].wanIp) : undefined,
  };
}

export function normalizeSiteRecord(raw: ApiSiteRecord): CarrierSite {
  const id = String(raw.id || raw.serviceId || raw.siteName || `site-${Date.now()}`);
  const name = String(raw.siteName || raw.name || "Unnamed Site");
  const serviceId = String(raw.serviceId || "—");
  const status = normalizeSiteStatus(raw.status);
  const state = String(raw.state || "Unknown");
  const fullLocation = String(raw.location || state || "Unknown");
  const cityFromLoc = fullLocation.includes(",")
    ? fullLocation.split(",")[0].trim()
    : name.split("-").pop() || fullLocation;

  const primaryRouter = String(raw.cpeRouter || "—");
  const hardwareModel = String(raw.routerModel || "—");

  const rawUnderlays = Array.isArray(raw.underlays) ? raw.underlays : [];
  const mapped = mapUnderlaysToSiteData(rawUnderlays);
  const underlayCount =
    typeof raw.totalUnderlays === "number"
      ? raw.totalUnderlays
      : rawUnderlays.length;
  const onlineUnderlays =
    typeof raw.onlineUnderlays === "number"
      ? raw.onlineUnderlays
      : mapped.onlineUnderlays;
  const deviceCpeCount = raw.deviceId ? 1 : 1;

  const correlationLogic =
    onlineUnderlays !== undefined && underlayCount > 0
      ? `Site health is derived automatically from child underlays (${onlineUnderlays}/${underlayCount} underlays online).`
      : `Site health is derived automatically from ${underlayCount} configured underlay link(s).`;

  return {
    id,
    name,
    serviceId,
    status,
    location: state,
    fullLocation,
    state,
    city: cityFromLoc,
    primaryRouter,
    hardwareModel,
    deviceCpeCount,
    underlayCount,
    devicesCount: deviceCpeCount,
    underlaysCount: underlayCount,
    devicesAndUnderlaysText: `${deviceCpeCount} Device(s) • ${underlayCount} Underlay`,
    correlationLogic,
    circuits: mapped.circuits,
    latency: mapped.latency,
    packetLoss: mapped.packetLoss,
    underlays: mapped.underlays,
    devices: primaryRouter !== "—"
      ? [
          {
            hostname: primaryRouter,
            model: hardwareModel,
            ip: mapped.primaryWanIp || "—",
            status,
            role: "Primary CPE Router",
          },
        ]
      : [],
  };
}

function extractSitesArray(res: unknown): ApiSiteRecord[] {
  if (Array.isArray(res)) return res as ApiSiteRecord[];
  if (res && typeof res === "object") {
    const obj = res as Record<string, unknown>;
    const candidate = obj.data || obj.sites || obj.content || obj.items;
    if (Array.isArray(candidate)) return candidate as ApiSiteRecord[];
  }
  return [];
}

function extractStatesArray(res: unknown): string[] {
  if (Array.isArray(res)) return res.map((s) => String(s)).filter(Boolean);
  if (res && typeof res === "object") {
    const obj = res as Record<string, unknown>;
    const candidate = obj.data || obj.states || obj.items;
    if (Array.isArray(candidate)) {
      return candidate.map((s) => String(s)).filter(Boolean);
    }
  }
  return [];
}

export interface SiteSummaryCounts {
  total: number;
  online: number;
  warning: number;
  offline: number;
}

export interface CreateSitePayload {
  organizationId: string;
  deviceId?: string;
  serviceId: string;
  siteName: string;
  state: string;
  location: string;
  cpeRouter: string;
  routerModel?: string;
}

export interface UpdateUnderlayHealthPayload {
  underlayId: string;
  status: "Online" | "Warning" | "Offline";
  latencyMs: number;
  jitterMs: number;
  lossPercent: number;
}

export interface UnderlayHealthResponse {
  success?: boolean;
  message?: string;
  data?: unknown;
  timestamp?: string;
}

function extractSummaryCounts(res: unknown): SiteSummaryCounts {
  if (res && typeof res === "object") {
    const obj = res as Record<string, unknown>;
    const target = (
      obj.data && typeof obj.data === "object" && !Array.isArray(obj.data)
        ? obj.data
        : obj
    ) as Record<string, unknown>;
    return {
      total: Number(target.total) || 0,
      online: Number(target.online) || 0,
      warning: Number(target.warning) || 0,
      offline: Number(target.offline) || 0,
    };
  }
  return { total: 0, online: 0, warning: 0, offline: 0 };
}

export const siteService = {
  /**
   * Create a new branch site and provision default Dual Underlays
   * POST /api/v1/sites
   */
  async createSite(payload: CreateSitePayload): Promise<CarrierSite> {
    const cleanBody: CreateSitePayload = {
      organizationId: payload.organizationId,
      serviceId: payload.serviceId.trim(),
      siteName: payload.siteName.trim(),
      state: payload.state.trim(),
      location: payload.location.trim(),
      cpeRouter: payload.cpeRouter.trim(),
      ...(payload.deviceId?.trim() ? { deviceId: payload.deviceId.trim() } : {}),
      ...(payload.routerModel?.trim() ? { routerModel: payload.routerModel.trim() } : {}),
    };

    const res = await apiRequest<unknown>("/api/v1/sites", {
      method: "POST",
      body: JSON.stringify(cleanBody),
    });

    const obj = res && typeof res === "object" ? (res as Record<string, unknown>) : {};
    if (obj.success === false) {
      throw new Error(String(obj.message || "Failed to create site."));
    }
    const record = (
      obj.data && typeof obj.data === "object" && !Array.isArray(obj.data)
        ? obj.data
        : obj
    ) as ApiSiteRecord;
    return normalizeSiteRecord(record);
  },

  /**
   * Fetch all sites with optional filters
   * GET /api/v1/sites?search=&state=&status=
   */
  async getAllSites(params: FetchSitesParams = {}): Promise<CarrierSite[]> {
    const query = new URLSearchParams();
    if (params.search?.trim()) query.set("search", params.search.trim());
    if (params.state && params.state !== "All States") {
      query.set("state", params.state);
    }
    if (params.status && params.status !== "All Statuses") {
      query.set("status", params.status);
    }

    const qs = query.toString();
    const endpoint = `/api/v1/sites${qs ? `?${qs}` : ""}`;
    const res = await apiRequest<unknown>(endpoint, { method: "GET" });
    return extractSitesArray(res).map(normalizeSiteRecord);
  },

  /**
   * Fetch distinct states for dropdown filter (cached 5 mins; invalidated on site creation)
   * GET /api/v1/sites/states
   */
  async getDistinctStates(): Promise<string[]> {
    const res = await apiRequest<unknown>("/api/v1/sites/states", {
      method: "GET",
      cacheTtlMs: 5 * 60 * 1000,
    });
    return extractStatesArray(res);
  },

  /**
   * Fetch full site details including nested underlays and topology nodes
   * GET /api/v1/sites/{id}
   */
  async getSiteById(id: string): Promise<CarrierSite> {
    const res = await apiRequest<unknown>(
      `/api/v1/sites/${encodeURIComponent(id)}`,
      { method: "GET" }
    );
    const obj = res && typeof res === "object" ? (res as Record<string, unknown>) : {};
    const record = (
      obj.data && typeof obj.data === "object" && !Array.isArray(obj.data)
        ? obj.data
        : obj
    ) as ApiSiteRecord;
    return normalizeSiteRecord(record);
  },

  /**
   * Fetch underlays and hop-by-hop topology nodes for a specific site
   * GET /api/v1/sites/{id}/underlays
   */
  async getSiteUnderlays(id: string): Promise<MappedSiteUnderlays> {
    const res = await apiRequest<unknown>(
      `/api/v1/sites/${encodeURIComponent(id)}/underlays`,
      { method: "GET" }
    );
    let rawUnderlays: ApiSiteUnderlay[] = [];
    if (Array.isArray(res)) {
      rawUnderlays = res as ApiSiteUnderlay[];
    } else if (res && typeof res === "object") {
      const obj = res as Record<string, unknown>;
      const candidate = obj.data || obj.underlays || obj.items;
      if (Array.isArray(candidate)) {
        rawUnderlays = candidate as ApiSiteUnderlay[];
      }
    }
    return mapUnderlaysToSiteData(rawUnderlays);
  },

  /**
   * Fetch summary counts for dashboard badges
   * GET /api/v1/sites/summary-counts
   */
  async getSummaryCounts(): Promise<SiteSummaryCounts> {
    const res = await apiRequest<unknown>("/api/v1/sites/summary-counts", {
      method: "GET",
    });
    return extractSummaryCounts(res);
  },

  /**
   * Update underlay telemetry health & recalculate parent site status
   * PATCH /api/v1/sites/telemetry/underlay-health
   */
  async updateUnderlayHealth(
    payload: UpdateUnderlayHealthPayload
  ): Promise<UnderlayHealthResponse> {
    const res = await apiRequest<UnderlayHealthResponse>(
      "/api/v1/sites/telemetry/underlay-health",
      {
        method: "PATCH",
        body: JSON.stringify(payload),
      }
    );
    if (res?.success === false) {
      throw new Error(res.message || "Failed to update underlay health.");
    }
    return res;
  },
};

export default siteService;
