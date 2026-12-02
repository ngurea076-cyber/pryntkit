/** Error thrown for non-2xx API responses, carrying the server's message and validation issues. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly issues?: { path: string; message: string }[],
  ) {
    super(message);
    this.name = "ApiError";
  }
}

/**
 * Browser-side fetch for the NestJS API via the same-origin /api/v1 proxy.
 * Cookies are sent automatically and the browser supplies the Origin header the API checks.
 */
export async function apiFetch<T>(path: `/${string}`, init: RequestInit = {}): Promise<T> {
  const res = await fetch(`/api/v1${path}`, {
    ...init,
    credentials: "same-origin",
    headers: {
      Accept: "application/json",
      ...(init.body ? { "Content-Type": "application/json" } : {}),
      ...init.headers,
    },
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { message?: unknown; issues?: unknown } | null;
    const message = typeof body?.message === "string" ? body.message : `Request failed (${res.status})`;
    throw new ApiError(res.status, message, Array.isArray(body?.issues) ? body.issues : undefined);
  }
  return (res.status === 204 ? undefined : await res.json()) as T;
}
