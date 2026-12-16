import { getLocale } from "@/paraglide/runtime.js"

// Small fetch wrapper for SkyLearn's own auth endpoints (/api/auth/account/*) and /api/config.
// Errors come back as { code, status, retryAfter } instead of exceptions.

export interface ApiError {
  status: number
  code: string
  message?: string
  retryAfter?: number
}

export type ApiResult<T> = { data: T; error: null } | { data: null; error: ApiError }

export async function apiFetch<T>(
  path: string,
  init: { method?: "GET" | "POST"; body?: unknown; captcha?: string | null } = {},
): Promise<ApiResult<T>> {
  const headers: Record<string, string> = { "x-skylearn-locale": getLocale() }
  if (init.body !== undefined) headers["Content-Type"] = "application/json"
  if (init.captcha) headers["x-captcha-response"] = init.captcha
  let response: Response
  try {
    response = await fetch(path, {
      method: init.method ?? (init.body === undefined ? "GET" : "POST"),
      headers,
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      credentials: "same-origin",
    })
  } catch {
    return { data: null, error: { status: 0, code: "NETWORK_ERROR" } }
  }
  const payload = (await response.json().catch(() => null)) as Record<string, unknown> | null
  if (!response.ok) {
    const retryHeader = Number(response.headers.get("retry-after") ?? response.headers.get("x-retry-after"))
    return {
      data: null,
      error: {
        status: response.status,
        code: typeof payload?.code === "string" ? payload.code : response.status === 429 ? "TOO_MANY_REQUESTS" : "UNKNOWN",
        message: typeof payload?.message === "string" ? payload.message : undefined,
        retryAfter: typeof payload?.retryAfter === "number" ? payload.retryAfter : Number.isFinite(retryHeader) && retryHeader > 0 ? retryHeader : undefined,
      },
    }
  }
  return { data: payload as T, error: null }
}

/** Normalizes Better Auth client errors to the same shape. */
export function toApiError(error: { status?: number; code?: string; message?: string } | null | undefined): ApiError | null {
  if (!error) return null
  return { status: error.status ?? 0, code: error.code ?? (error.status === 429 ? "TOO_MANY_REQUESTS" : "UNKNOWN"), message: error.message }
}

/** Only same-site paths, so ?redirect= cannot send people to another site. */
export function safeRedirect(target: unknown, fallback = "/dashboard"): string {
  if (typeof target !== "string" || !target.startsWith("/") || target.startsWith("//") || target.startsWith("/\\")) return fallback
  return target
}
