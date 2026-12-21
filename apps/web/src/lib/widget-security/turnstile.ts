const ACTION = "rr_widget"

export function widgetTurnstile() {
  if (process.env.WIDGET_TURNSTILE_ENABLED !== "1") return null
  const siteKey = process.env.WIDGET_TURNSTILE_SITE_KEY
  const secret = process.env.WIDGET_TURNSTILE_SECRET
  if (!siteKey || !secret) throw new Error("Widget Turnstile is enabled without keys")
  return { siteKey, secret }
}

export function suspectedWidgetBot(request: Request) {
  const agent = request.headers.get("user-agent")
  const vercelAbuse = process.env.VERCEL === "1" && request.headers.get("x-vercel-waf-source")?.split(",").some((value) => value.trim() === "abuse")
  return !agent || /\b(bot|crawler|spider|headlesschrome)\b/i.test(agent) || vercelAbuse === true
}

export async function verifyWidgetTurnstile(response: unknown, config: { secret: string }, hostname: string, ip: string | null) {
  if (typeof response !== "string" || response.length === 0 || response.length > 2048) return false
  try {
    const result = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      body: new URLSearchParams({ secret: config.secret, response, ...(ip ? { remoteip: ip } : {}) }),
      cache: "no-store",
      signal: AbortSignal.timeout(4000),
    })
    if (!result.ok) return false
    const verification = await result.json()
    return verification?.success === true && verification.hostname === hostname && verification.action === ACTION
  } catch {
    return false
  }
}
