import { createHmac } from "node:crypto"
import { isIP } from "node:net"
import type { WidgetDb } from "./http"

type Action = "config" | "send" | "poll" | "contact" | "conversation" | "reply"
type LimitResult = "allowed" | "rate_limited" | "challenge_required"

/** Only trust Vercel's client address, never a visitor's own forwarded header. */
export function widgetClientIp(request: Request): string | null {
  if (process.env.VERCEL !== "1") return null
  const ip = request.headers.get("x-vercel-forwarded-for")?.trim()
  return ip && isIP(ip) ? ip : null
}

export async function checkLimits(client: WidgetDb, input: {
  widgetId: string
  action: Action
  ip: string | null
  visitorId: string | null
  secret: string
  challenge?: { suspectedBot: boolean; passed: boolean }
}): Promise<LimitResult> {
  const { data, error } = await client.rpc("consume_widget_limit", {
    p_widget_id: input.widgetId,
    p_action: input.action,
    p_ip_key: createHmac("sha256", input.secret).update("rr:widget:ip:v1\0").update(input.ip ?? "unknown").digest("hex"),
    p_visitor_id: input.visitorId,
    p_challenge_enabled: input.challenge !== undefined,
    p_suspected_bot: input.challenge?.suspectedBot ?? false,
    p_challenge_passed: input.challenge?.passed ?? false,
  })
  if (error || (data !== "allowed" && data !== "rate_limited" && data !== "challenge_required")) {
    throw new Error("Widget rate-limit check failed")
  }
  return data
}

/** Check immediately before each model call. Use the returned UTC day when recording its usage. A null cap is Unlimited. */
export async function checkDailyCost(client: WidgetDb, widget: { id: string; daily_cost_cap_usd: number | null }, now = new Date()) {
  const day = now.toISOString().slice(0, 10)
  const cap = widget.daily_cost_cap_usd
  if (cap === null) return { allowed: true, day }
  if (!Number.isFinite(cap) || cap <= 0) return { allowed: false, day }
  const { data, error } = await client
    .from("widget_usage_daily")
    .select("cost_usd")
    .eq("widget_id", widget.id)
    .eq("day", day)
    .maybeSingle()
  if (error) throw new Error("Widget cost check failed")
  return { allowed: (data?.cost_usd ?? 0) < cap, day }
}

export async function recordCost(client: WidgetDb, widgetId: string, day: string, usage: {
  tokensIn: number
  tokensOut: number
  costUsd: number
}) {
  if (
    !Number.isSafeInteger(usage.tokensIn) || usage.tokensIn < 0 ||
    !Number.isSafeInteger(usage.tokensOut) || usage.tokensOut < 0 ||
    !Number.isFinite(usage.costUsd) || usage.costUsd < 0
  ) throw new Error("Invalid widget model usage")

  const { error } = await client.rpc("record_widget_cost", {
    p_widget_id: widgetId,
    p_day: day,
    p_tokens_in: usage.tokensIn,
    p_tokens_out: usage.tokensOut,
    p_cost_usd: usage.costUsd,
  })
  if (error) throw new Error("Widget usage recording failed")
}
