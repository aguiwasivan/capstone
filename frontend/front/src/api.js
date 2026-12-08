import axios from "axios";
import { notifyAnalyticsUpdated } from "./utils/analyticsRefresh";

const API_BASE_URL =
  process.env.REACT_APP_API_URL ||
  "http://127.0.0.1:8000/api/";

const api = axios.create({
  baseURL: API_BASE_URL,
});

let refreshPromise = null;
const pendingGets = new Map();
export const API_DIAGNOSTIC_EVENT = "cityfavor-api-diagnostic";

function publishDiagnostic(config, outcome = {}) {
  const started = config?._diagnosticStarted;
  if (!started || typeof performance === "undefined") return;
  const detail = {
    method: String(config.method || "get").toUpperCase(), url: String(config.url || ""),
    durationMs: Math.round((performance.now() - started) * 100) / 100,
    status: outcome.status || 0, failed: Boolean(outcome.failed),
    serverTiming: outcome.headers?.["server-timing"] || "",
    databaseQueries: Number(outcome.headers?.["x-database-query-count"] || 0),
  };
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent(API_DIAGNOSTIC_EVENT, { detail }));
  if (process.env.NODE_ENV !== "production" && detail.durationMs >= 1000) console.warn("Slow CityFavor API request", detail);
}

function clearSavedAuth() {
  localStorage.removeItem("access");
  localStorage.removeItem("refresh");
  localStorage.removeItem("user");
}

function parseJwt(token) {
  try {
    const payload = token.split(".")[1];
    return JSON.parse(atob(payload.replace(/-/g, "+").replace(/_/g, "/")));
  } catch {
    return null;
  }
}

function isTokenExpired(token) {
  const payload = parseJwt(token);
  if (!payload?.exp) return false;
  return Date.now() >= (payload.exp - 30) * 1000;
}

async function refreshAccessToken() {
  const refresh = localStorage.getItem("refresh");

  if (!refresh) {
    clearSavedAuth();
    window.location.assign("/login");
    throw new Error("Missing refresh token.");
  }

  if (refreshPromise) return refreshPromise;

  refreshPromise = axios
    .post(`${API_BASE_URL}token/refresh/`, { refresh })
    .then((response) => {
      const nextAccess = response.data?.access;

      if (!nextAccess) {
        throw new Error("Refresh response did not include an access token.");
      }

      localStorage.setItem("access", nextAccess);
      return nextAccess;
    })
    .catch((error) => {
      clearSavedAuth();
      window.location.assign("/login");
      throw error;
    })
    .finally(() => {
      refreshPromise = null;
    });

  return refreshPromise;
}

// Automatically attach JWT token to every request
api.interceptors.request.use(
  async (config) => {
    config._diagnosticStarted = typeof performance === "undefined" ? Date.now() : performance.now();
    const publicEndpoints = ["login/", "register/", "token/refresh/"];
    const requestUrl = String(config.url || "");
    const isPublicEndpoint = publicEndpoints.some((endpoint) =>
      requestUrl.endsWith(endpoint)
    );

    if (isPublicEndpoint) {
      delete config.headers.Authorization;
      return config;
    }

    const token = localStorage.getItem("access");

    if (token) {
      const usableToken = isTokenExpired(token) ? await refreshAccessToken() : token;
      config.headers.Authorization = `Bearer ${usableToken}`;
    }

    return config;
  },
  (error) => Promise.reject(error)
);

// Optional: logout user if token is invalid/expired
api.interceptors.response.use(
  (response) => {
    publishDiagnostic(response.config, { status: response.status, headers: response.headers });
    if (["post", "put", "patch", "delete"].includes(response.config?.method?.toLowerCase())) {
      notifyAnalyticsUpdated();
    }
    return response;
  },
  async (error) => {
    const originalRequest = error.config;
    const requestUrl = String(originalRequest?.url || "");
    const isRefreshRequest = requestUrl.endsWith("token/refresh/");

    publishDiagnostic(originalRequest || {}, { status: error.response?.status, headers: error.response?.headers, failed: true });

    if (error.response?.status === 401 && originalRequest && !originalRequest._retry && !isRefreshRequest) {
      originalRequest._retry = true;

      try {
        const nextAccess = await refreshAccessToken();
        originalRequest.headers = originalRequest.headers || {};
        originalRequest.headers.Authorization = `Bearer ${nextAccess}`;
        return api(originalRequest);
      } catch {
        return Promise.reject(error);
      }
    }

    return Promise.reject(error);
  }
);

// Share only simultaneous identical reads. Settled responses are never cached.
const axiosGet = api.get.bind(api);
api.get = (url, config = {}) => {
  if (config.signal) return axiosGet(url, config);
  const token = localStorage.getItem("access") || "";
  const key = JSON.stringify([token, url, config.params || null, config.headers || null, config.responseType || "json"]);
  if (pendingGets.has(key)) return pendingGets.get(key);
  const request = axiosGet(url, config).finally(() => pendingGets.delete(key));
  pendingGets.set(key, request);
  return request;
};

export default api;
