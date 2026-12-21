import { createClient } from "@supabase/supabase-js"
import type { Database } from "@rr/db"
import { isUuid } from "../widget-core"
import { requestOrigin } from "./origins"

export { requestOrigin } from "./origins"

export type WidgetDb = ReturnType<typeof createClient<Database>>
export type WidgetBody = Record<string, unknown>

const SELECT_WIDGET = "id, workspace_id, name, greeting, accent, allowed_origins, allowed_patterns, enabled, daily_cost_cap_usd" as const
const MAX_BODY_BYTES = 16 * 1024
const SECURITY_HEADERS = {
  "Cache-Control": "no-store",
  "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'; sandbox",
  "Cross-Origin-Resource-Policy": "same-origin",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  Vary: "Origin, Access-Control-Request-Method, Access-Control-Request-Headers",
}

export function widgetService() {
  const url = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.SUPABASE_SERVICE_KEY
  if (!url || !serviceKey) return null
  const secret = process.env.WIDGET_VISITOR_SECRET
  const localDev = process.env.NODE_ENV === "development" && !process.env.VERCEL_ENV && !process.env.VERCEL
  if (secret) {
    if (Buffer.byteLength(secret, "utf8") < 32 || !secret.trim() || secret === serviceKey) return null
  } else if (!localDev) {
    return null
  }

  const client = createClient<Database>(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  })
  return { client, secret: secret || serviceKey }
}

export function requestWidgetKey(request: Request) {
  const key = new URL(request.url).searchParams.get("key")
  return isUuid(key) ? key.toLowerCase() : null
}

export async function lookupWidget(client: WidgetDb, key: string) {
  const { data, error } = await client.from("chat_widgets").select(SELECT_WIDGET).eq("id", key).maybeSingle()
  if (error) throw new Error("Widget lookup failed")
  return data?.enabled ? data : null
}

export function allowedWidgetOrigin(origin: URL, patterns: readonly string[], legacyOrigins: readonly string[]): boolean {
  if (!patterns.length) return legacyOrigins.some((value) => value.toLowerCase() === origin.origin)
  // Production hostname patterns never implicitly allow HTTP or arbitrary
  // ports. Development and existing embeds can use explicit legacy origins.
  if (origin.protocol !== "https:" || origin.port) return false
  const hostname = origin.hostname
  return patterns.some((pattern) => {
    if (!pattern.includes("*")) return pattern === hostname
    const preview = /^([a-z0-9][a-z0-9-]*-)\*(-[a-z0-9][a-z0-9-]*)\.vercel\.app$/.exec(pattern)
    if (!preview) return false
    const [, prefix, suffix] = preview
    const label = hostname.endsWith(".vercel.app") ? hostname.slice(0, -".vercel.app".length) : ""
    if (!label.startsWith(prefix) || !label.endsWith(suffix)) return false
    return /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(label.slice(prefix.length, -suffix.length))
  })
}

export function widgetHeaders(origin: string | null) {
  return {
    ...SECURITY_HEADERS,
    ...(origin ? { "Access-Control-Allow-Origin": origin } : {}),
  }
}

export function widgetJson(body: unknown, status: number, origin: string | null = null): Response {
  return Response.json(body, {
    status,
    headers: { ...widgetHeaders(origin), "Content-Type": "application/json; charset=utf-8" },
  })
}

export function widgetError(error: string, status: number, origin: string | null = null): Response {
  return widgetJson({ ok: false, error }, status, origin)
}

/** Bound the body before parsing, including requests with no Content-Length. */
export async function readWidgetBody(request: Request): Promise<WidgetBody | null> {
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") return null
  if (Number(request.headers.get("content-length")) > MAX_BODY_BYTES || !request.body) return null

  const reader = request.body.getReader()
  const decoder = new TextDecoder("utf-8", { fatal: true })
  let bytes = 0
  let text = ""
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      bytes += value.length
      if (bytes > MAX_BODY_BYTES) return null
      text += decoder.decode(value, { stream: true })
    }
    const parsed: unknown = JSON.parse(text + decoder.decode())
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as WidgetBody) : null
  } catch {
    return null
  } finally {
    await reader.cancel().catch(() => {})
    reader.releaseLock()
  }
}

export async function widgetPreflight(request: Request): Promise<Response> {
  const origin = requestOrigin(request.headers.get("origin"))
  if (!origin) return widgetError("origin_not_allowed", 403)
  const method = request.headers.get("access-control-request-method")
  const headers = request.headers.get("access-control-request-headers")?.toLowerCase().split(",").map((part) => part.trim())
  if (method !== "POST" || headers?.some((header) => header !== "content-type")) {
    return widgetError("preflight_not_allowed", 403)
  }

  const key = requestWidgetKey(request)
  if (!key) return widgetError("unknown_widget", 404)
  const service = widgetService()
  if (!service) return widgetError("chat_not_configured", 503)

  try {
    const widget = await lookupWidget(service.client, key)
    if (!widget) return widgetError("unknown_widget", 404)
    if (!allowedWidgetOrigin(origin, widget.allowed_patterns, widget.allowed_origins)) {
      return widgetError("origin_not_allowed", 403)
    }
    return new Response(null, {
      status: 204,
      headers: {
        ...widgetHeaders(origin.origin),
        "Access-Control-Allow-Methods": "POST",
        "Access-Control-Allow-Headers": "Content-Type",
        "Access-Control-Max-Age": "600",
      },
    })
  } catch {
    return widgetError("chat_unavailable", 503)
  }
}
