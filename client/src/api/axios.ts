import axios, { type AxiosResponse, type InternalAxiosRequestConfig } from "axios";

export const API_BASE_URL = import.meta.env.VITE_API_URL || "http://localhost:5000/api";

// In-memory only — an access token is NEVER put in localStorage, because
// anything readable by JS is readable by an XSS payload. The refresh token
// lives in an httpOnly cookie the JS layer never touches directly.
let accessToken: string | null = null;
export const setAccessToken = (token: string | null): void => {
  accessToken = token;
};
export const getAccessToken = (): string | null => accessToken;

export const api = axios.create({
  baseURL: API_BASE_URL,
  withCredentials: true, // sends the httpOnly refresh cookie
});

api.interceptors.request.use((config) => {
  if (accessToken) {
    config.headers.Authorization = `Bearer ${accessToken}`;
  }
  return config;
});

// Retried requests are flagged so a second 401 never loops.
type RetriableConfig = InternalAxiosRequestConfig & { _retry?: boolean };

let refreshPromise: Promise<AxiosResponse> | null = null;

/**
 * Every refresh in the app goes through here. Refreshing rotates the cookie, so two refreshes started together (a 401
 * retry and a reconnect, say) would make the loser look signed out. Callers share the one request in flight.
 */
export function refreshAccess<T = { data: { accessToken: string } }>(): Promise<AxiosResponse<T>> {
  refreshPromise ??= api.post("/auth/refresh").finally(() => { refreshPromise = null; });
  return refreshPromise as Promise<AxiosResponse<T>>;
}

api.interceptors.response.use(
  (res) => res,
  async (error) => {
    const original = error.config as RetriableConfig | undefined;
    const status = error.response?.status;

    // Don't try to "refresh" a failed refresh/login call itself (avoids loops).
    const isAuthEndpoint = original?.url?.includes("/auth/refresh") || original?.url?.includes("/auth/login");

    if (original && status === 401 && !original._retry && !isAuthEndpoint) {
      original._retry = true;
      try {
        // Multiple simultaneous 401s should trigger exactly one refresh call.
        const { data } = await refreshAccess();
        setAccessToken(data.data.accessToken);
        original.headers.Authorization = `Bearer ${data.data.accessToken}`;
        return api(original);
      } catch (refreshErr) {
        setAccessToken(null);
        return Promise.reject(refreshErr);
      }
    }

    return Promise.reject(error);
  }
);
