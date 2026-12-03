// API base: always same-origin in production (Laravel serves the SPA). A local
// .env.local VITE_API_URL must never leak into the deployable production bundle.
export const API_BASE = import.meta.env.DEV
  ? (import.meta.env.VITE_API_URL ?? "http://localhost:8000")
  : "";

export class ApiError extends Error {
  status: number;
  errors?: Record<string, string[]>;
  constructor(message: string, status: number, errors?: Record<string, string[]>) {
    super(message);
    this.status = status;
    this.errors = errors;
  }

  /** Validation problems as a flat list (the shape the old frontend used). */
  get issues(): { path: string; message: string }[] {
    return Object.entries(this.errors ?? {}).flatMap(([path, messages]) => messages.map((message) => ({ path, message })));
  }
}

function cookie(name: string): string | null {
  const match = document.cookie.match(new RegExp("(^|;\\s*)" + name + "=([^;]*)"));
  return match ? decodeURIComponent(match[2]) : null;
}

let csrfReady = false;
async function ensureCsrf(): Promise<void> {
  if (csrfReady && cookie("XSRF-TOKEN")) return;
  await fetch(`${API_BASE}/sanctum/csrf-cookie`, { credentials: "include" });
  csrfReady = true;
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const mutating = method !== "GET" && method !== "HEAD";
  if (mutating) await ensureCsrf();

  const headers: Record<string, string> = { Accept: "application/json" };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const token = cookie("XSRF-TOKEN");
  if (mutating && token) headers["X-XSRF-TOKEN"] = token;

  const res = await fetch(`${API_BASE}/api${path}`, {
    method,
    credentials: "include",
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  if (res.status === 204) return undefined as T;

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(data.message ?? `Request failed (${res.status})`, res.status, data.errors);
  }
  return data as T;
}

export const api = {
  get: <T>(path: string) => request<T>("GET", path),
  post: <T>(path: string, body?: unknown) => request<T>("POST", path, body),
  put: <T>(path: string, body?: unknown) => request<T>("PUT", path, body),
  patch: <T>(path: string, body?: unknown) => request<T>("PATCH", path, body),
  del: <T>(path: string) => request<T>("DELETE", path),
};

/**
 * Lower-level fetch matching the original frontend's signature:
 * `apiFetch<T>(path, { method, body })` where body is an already-stringified JSON payload.
 */
export async function apiFetch<T>(path: string, init: { method?: string; body?: string } = {}): Promise<T> {
  const method = init.method ?? "GET";
  const body = init.body !== undefined ? JSON.parse(init.body) : undefined;
  return request<T>(method, path, body);
}

/** Multipart upload (FormData) with the session cookie and CSRF token. `path` is under /api. */
export async function apiUpload<T>(path: string, body: FormData): Promise<T> {
  await ensureCsrf();
  const token = cookie("XSRF-TOKEN");
  const res = await fetch(`${API_BASE}/api${path}`, {
    method: "POST",
    credentials: "include",
    headers: { Accept: "application/json", ...(token ? { "X-XSRF-TOKEN": token } : {}) },
    body,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(data.message ?? `Upload failed (${res.status})`, res.status, data.errors);
  return data as T;
}

/** Absolute URL for an API path (images, downloads). */
export function apiUrl(path: string): string {
  return `${API_BASE}/api${path}`;
}

/** Begin the Google OAuth flow (full-page redirect to the API). */
export function googleSignInUrl(next = "/dashboard", accountType?: string): string {
  const params = new URLSearchParams({ next, ...(accountType ? { account_type: accountType } : {}) });
  return `${API_BASE}/api/auth/google/redirect?${params.toString()}`;
}

export function formatKsh(cents: number): string {
  return "KSh " + (cents / 100).toLocaleString("en-KE", { maximumFractionDigits: 0 });
}
