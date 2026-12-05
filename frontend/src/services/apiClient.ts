// Centralized API Client that strictly consumes the external API backend
// Reads the base URL from .env (NEXT_PUBLIC_API_URL)

import { sanitizeApiError } from "../utils/errorHandler";

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number = 500) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

export interface ApiRequestOptions extends RequestInit {
  /** Override cache TTL in ms for GET requests (default: 120000ms). Pass 0 to disable caching. */
  cacheTtlMs?: number;
  /** Bypass cache and force a fresh network request for this call. */
  forceRefresh?: boolean;
}

interface CacheEntry {
  data: unknown;
  expiresAt: number;
}

const DEFAULT_GET_CACHE_TTL_MS = 2 * 60 * 1000; // 2 minutes per-tab in-memory cache
const responseCache = new Map<string, CacheEntry>();
const inFlightGetRequests = new Map<string, Promise<unknown>>();

// Read base URL directly from environment (.env / .env.local)
export const getApiBaseUrl = (): string => {
  const apiUrl = process.env.NEXT_PUBLIC_API_URL?.trim() || "";
  return apiUrl.replace(/\/$/, "");
};

export const getAuthToken = (): string | null => {
  if (typeof window === "undefined") return null;
  return sessionStorage.getItem("garuda_auth_token");
};

function getDomainCachePrefix(cleanEndpoint: string): string {
  const pathOnly = cleanEndpoint.split("?")[0].split("#")[0];
  const match = /^(\/api)?\/v\d+\/[^/]+/.exec(pathOnly);
  return match ? match[0] : pathOnly;
}

/**
 * Invalidate cached GET responses matching a path/prefix (e.g. "/api/v1/sites").
 * If no prefix is provided, clears the entire API cache.
 */
export function invalidateApiCache(prefix?: string): void {
  if (!prefix) {
    responseCache.clear();
    return;
  }
  const normalized = prefix.toLowerCase();
  for (const key of responseCache.keys()) {
    const [, urlPart = ""] = key.split("::");
    if (urlPart.toLowerCase().includes(normalized)) {
      responseCache.delete(key);
    }
  }
}

/** Clear all cached API responses and pending deduplication entries. */
export function clearApiCache(): void {
  responseCache.clear();
  inFlightGetRequests.clear();
}

export async function apiRequest<T>(
  endpoint: string,
  options: ApiRequestOptions = {}
): Promise<T> {
  const baseUrl = getApiBaseUrl();
  let cleanEndpoint = endpoint.startsWith("/") ? endpoint : `/${endpoint}`;

  // Ensure endpoint path has /api prefix without duplicating
  if (baseUrl.endsWith("/api") && cleanEndpoint.startsWith("/api/")) {
    cleanEndpoint = cleanEndpoint.replace(/^\/api/, "");
  } else if (!baseUrl.endsWith("/api") && !cleanEndpoint.startsWith("/api/")) {
    cleanEndpoint = `/api${cleanEndpoint}`;
  }

  const url = `${baseUrl}${cleanEndpoint}`;
  const method = (options.method || "GET").toUpperCase();
  const {
    cacheTtlMs = DEFAULT_GET_CACHE_TTL_MS,
    forceRefresh = false,
    ...fetchOptions
  } = options;

  const token = getAuthToken();
  const tokenScope = token || "anon";
  const cacheKey = `${tokenScope}::${url}`;

  // Serve cached GET response when valid, or join identical in-flight GET request
  if (method === "GET" && cacheTtlMs > 0 && !forceRefresh) {
    const cached = responseCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.data as T;
    }
    if (cached) {
      responseCache.delete(cacheKey);
    }

    const existingPromise = inFlightGetRequests.get(cacheKey);
    if (existingPromise) {
      return existingPromise as Promise<T>;
    }
  }

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Accept: "*/*",
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...((fetchOptions.headers as Record<string, string>) || {}),
  };

  const executeFetch = async (): Promise<T> => {
    try {
      const res = await fetch(url, {
        ...fetchOptions,
        headers,
      });

      const data = await res.json().catch(() => null);

      if (!res.ok) {
        const sanitized = sanitizeApiError(
          data?.message,
          `API request to ${cleanEndpoint} returned status ${res.status}`
        );
        throw new ApiError(sanitized, res.status);
      }

      const result = (data ?? { success: true }) as T;

      if (method === "GET" && cacheTtlMs > 0) {
        responseCache.set(cacheKey, {
          data: result,
          expiresAt: Date.now() + cacheTtlMs,
        });
      } else if (method !== "GET") {
        // Automatically invalidate cached GET entries for the mutated resource domain
        invalidateApiCache(getDomainCachePrefix(cleanEndpoint));
      }

      return result;
    } catch (error: unknown) {
      if (error instanceof ApiError) throw error;
      const msg =
        error instanceof Error
          ? error.message
          : `Failed to connect to backend at ${baseUrl}`;
      throw new ApiError(
        sanitizeApiError(
          msg,
          "Unable to connect to the Garuda NMS backend server. Please try again later."
        ),
        500
      );
    }
  };

  if (method === "GET" && cacheTtlMs > 0) {
    const requestPromise = executeFetch().finally(() => {
      inFlightGetRequests.delete(cacheKey);
    });
    inFlightGetRequests.set(cacheKey, requestPromise);
    return requestPromise;
  }

  return executeFetch();
}
