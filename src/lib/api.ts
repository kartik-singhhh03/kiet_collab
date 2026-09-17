export const API_BASE =
  (import.meta.env.VITE_API_URL as string | undefined) ||
  "http://localhost:3000";

export const TOKEN_KEY = "kiet_token";
export const USER_KEY = "user";
export const AUTH_EXPIRED_EVENT = "kiet-auth-expired";

export function getToken(): string {
  return localStorage.getItem(TOKEN_KEY) || "";
}

export function setToken(token: string): void {
  localStorage.setItem(TOKEN_KEY, token);
}

export function clearSession(): void {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
}

export function apiErrorMessage(data: unknown, fallback: string): string {
  if (data && typeof data === "object") {
    const d = data as Record<string, unknown>;
    if (typeof d.message === "string" && d.message) return d.message;
    if (typeof d.error === "string" && d.error) return d.error;
  }
  return fallback;
}

export function resolveAssetUrl(url?: string | null): string {
  if (!url) return "";
  if (
    url.startsWith("http://") ||
    url.startsWith("https://") ||
    url.startsWith("blob:") ||
    url.startsWith("data:")
  ) {
    return url;
  }
  const path = url.startsWith("/") ? url : `/${url}`;
  return `${API_BASE}${path}`;
}

export class ApiError extends Error {
  status: number;
  expired: boolean;
  constructor(message: string, status: number, expired = false) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.expired = expired;
  }
}

export async function apiFetch<T = Record<string, unknown>>(
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const token = getToken();
  const headers = new Headers(init.headers);
  if (token) headers.set("Authorization", `Bearer ${token}`);
  if (
    init.body &&
    !(init.body instanceof FormData) &&
    !headers.has("Content-Type")
  ) {
    headers.set("Content-Type", "application/json");
  }

  const res = await fetch(`${API_BASE}${path}`, { ...init, headers });
  let data: unknown = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }

  if (!res.ok) {
    const message = apiErrorMessage(data, res.statusText || "Request failed");
    const isAuthRoute = path.startsWith("/api/auth/login") || path.startsWith("/api/auth/signup") || path.startsWith("/api/auth/register");
    const expired =
      res.status === 401 &&
      Boolean(token) &&
      !isAuthRoute;
    if (expired && typeof window !== "undefined") {
      window.dispatchEvent(new Event(AUTH_EXPIRED_EVENT));
    }
    throw new ApiError(message, res.status, expired);
  }

  return data as T;
}
