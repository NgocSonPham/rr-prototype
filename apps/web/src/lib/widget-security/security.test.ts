import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { allowedWidgetOrigin, readWidgetBody, requestOrigin, widgetHeaders, widgetPreflight, widgetService } from "./http"
import { checkDailyCost } from "./limits"
import { exchangeVisitorToken, readVisitorToken } from "./visitor"
import { verifyWidgetTurnstile, widgetTurnstile } from "./turnstile"

const widgetId = "f829ae44-3fa8-4ad3-8e6b-db7cf301f208"
const anotherWidget = "e88ab7f2-2e5e-4b20-a0d4-290c31fb29cc"
const origin = "https://workoptional.ai"
const secret = "fixture-signing-material"
const now = Date.UTC(2026, 11, 11, 11)
const hours = (value: number) => value * 60 * 60 * 1000

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

describe("widget origins", () => {
  const patterns = ["workoptional.ai", "workoptional-*-team.vercel.app"]
  const allowed = (site: string) => allowedWidgetOrigin(new URL(site), patterns, [])

  it("allows exact production hosts and project-scoped Vercel deployments", () => {
    expect(allowed(origin)).toBe(true)
    expect(allowed("https://workoptional-rc-18-team.vercel.app")).toBe(true)
  })

  it.each([
    "https://unrelated.example",
    "https://workoptional.ai.example",
    "https://workoptional-rc-anotherteam.vercel.app",
    "https://workoptional-rc.com-team.vercel.app",
    "http://workoptional.ai",
    "https://workoptional.ai:8443",
    "http://localhost:3100",
  ])("denies %s", (site) => expect(allowed(site)).toBe(false))

  it("rejects a bare wildcard and uses explicit legacy origins only when patterns are empty", () => {
    const site = new URL("https://some-project.vercel.app")
    expect(allowedWidgetOrigin(site, ["*.vercel.app"], [site.origin])).toBe(false)
    const local = new URL("http://127.0.0.1:3100")
    expect(allowedWidgetOrigin(local, [], [local.origin])).toBe(true)
    expect(allowedWidgetOrigin(local, patterns, [local.origin])).toBe(false)
  })

  it("requires a serialized web origin and omits CORS for a denied origin", () => {
    expect(requestOrigin(origin)?.origin).toBe(origin)
    expect(requestOrigin(origin + "/book")).toBeNull()
    expect(requestOrigin(null)).toBeNull()
    expect(requestOrigin("null")).toBeNull()
    expect(widgetHeaders(null)).not.toHaveProperty("Access-Control-Allow-Origin")
    expect(widgetHeaders(origin)).toHaveProperty("Access-Control-Allow-Origin", origin)
  })
})

describe("widget signing configuration", () => {
  const serviceKey = "fixture-db-key".padEnd(32, "x")
  const signingKey = "a".repeat(32)

  beforeEach(() => {
    vi.stubEnv("SUPABASE_URL", "https://database.example")
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", serviceKey)
    vi.stubEnv("WIDGET_VISITOR_SECRET", undefined)
    vi.stubEnv("VERCEL_ENV", undefined)
    vi.stubEnv("VERCEL", undefined)
  })

  it.each([
    ["production", undefined],
    ["development", "production"],
    ["development", "preview"],
  ])("fails closed without a dedicated key for NODE_ENV=%s and VERCEL_ENV=%s", async (nodeEnv, vercelEnv) => {
    vi.stubEnv("NODE_ENV", nodeEnv)
    vi.stubEnv("VERCEL_ENV", vercelEnv)
    const fetch = vi.fn()
    vi.stubGlobal("fetch", fetch)
    for (const invalid of [undefined, "", "é".repeat(15) + "a", " ".repeat(32), serviceKey]) {
      vi.stubEnv("WIDGET_VISITOR_SECRET", invalid)
      expect(widgetService()).toBeNull()
      const response = await widgetPreflight(new Request(origin + "/api/widget?key=" + widgetId, {
        method: "OPTIONS",
        headers: { Origin: origin, "Access-Control-Request-Method": "POST" },
      }))
      expect(response.status).toBe(503)
      expect(await response.json()).toEqual({ ok: false, error: "chat_not_configured" })
    }
    expect(fetch).not.toHaveBeenCalled()
  })

  it.each([signingKey, "é".repeat(16)])("uses a dedicated key of exactly 32 UTF-8 bytes", (key) => {
    vi.stubEnv("NODE_ENV", "production")
    vi.stubEnv("WIDGET_VISITOR_SECRET", key)
    expect(widgetService()?.secret).toBe(key)
  })

  it("uses the DB key only when local development omits the signing key", () => {
    vi.stubEnv("NODE_ENV", "development")
    expect(widgetService()?.secret).toBe(serviceKey)
    vi.stubEnv("WIDGET_VISITOR_SECRET", "too-short")
    expect(widgetService()).toBeNull()
    vi.stubEnv("WIDGET_VISITOR_SECRET", signingKey)
    expect(widgetService()?.secret).toBe(signingKey)
    vi.stubEnv("WIDGET_VISITOR_SECRET", undefined)
    vi.stubEnv("VERCEL", "1")
    expect(widgetService()).toBeNull()
  })
})

describe("visitor sessions", () => {
  it("authenticates only the same widget and full origin", () => {
    const session = exchangeVisitorToken(null, widgetId, origin, secret, now)
    expect(session.sessionResumed).toBe(false)
    expect(readVisitorToken(session.visitorToken, widgetId, origin, secret, now)).toMatchObject({ widgetId, origin })
    expect(readVisitorToken(session.visitorToken, anotherWidget, origin, secret, now)).toBeNull()
    expect(readVisitorToken(session.visitorToken, widgetId, "https://workoptional-rc-team.vercel.app", secret, now)).toBeNull()
    expect(readVisitorToken(session.visitorToken, widgetId, origin, "other-fixture-secret", now)).toBeNull()
    expect(readVisitorToken(widgetId, widgetId, origin, secret, now)).toBeNull()
  })

  it("refreshes the same identity with a valid token and starts a new one at expiry", () => {
    const first = exchangeVisitorToken(null, widgetId, origin, secret, now)
    const identity = readVisitorToken(first.visitorToken, widgetId, origin, secret, now)?.id
    const kept = exchangeVisitorToken(first.visitorToken, widgetId, origin, secret, now + hours(2))
    expect(kept).toEqual({ visitorToken: first.visitorToken, sessionResumed: true })
    const refreshed = exchangeVisitorToken(first.visitorToken, widgetId, origin, secret, now + hours(23.5))
    expect(refreshed.sessionResumed).toBe(true)
    expect(refreshed.visitorToken).not.toBe(first.visitorToken)
    expect(readVisitorToken(refreshed.visitorToken, widgetId, origin, secret, now + hours(24))?.id).toBe(identity)
    expect(readVisitorToken(first.visitorToken, widgetId, origin, secret, now + hours(24))).toBeNull()
    const expired = exchangeVisitorToken(first.visitorToken, widgetId, origin, secret, now + hours(24))
    expect(expired.sessionResumed).toBe(false)
    expect(readVisitorToken(expired.visitorToken, widgetId, origin, secret, now + hours(24))?.id).not.toBe(identity)
  })
})

describe("public widget JSON", () => {
  const parse = (body: string, type = "application/json") =>
    readWidgetBody(new Request(origin, { method: "POST", headers: { "Content-Type": type }, body }))

  it("accepts JSON objects within the size limit", async () => {
    await expect(parse('{"text":"Chào anh/chị"}')).resolves.toEqual({ text: "Chào anh/chị" })
    await expect(parse("[]")).resolves.toBeNull()
    await expect(parse("{}", "text/plain")).resolves.toBeNull()
    await expect(parse(JSON.stringify({ text: "a".repeat(17_000) }))).resolves.toBeNull()
  })
})

describe("conditional Turnstile", () => {
  it("remains disabled until explicitly enabled", () => {
    vi.stubEnv("WIDGET_TURNSTILE_ENABLED", "0")
    expect(widgetTurnstile()).toBeNull()
    vi.stubEnv("WIDGET_TURNSTILE_ENABLED", "1")
    vi.stubEnv("WIDGET_TURNSTILE_SITE_KEY", "fixture-site-key")
    vi.stubEnv("WIDGET_TURNSTILE_SECRET", "fixture-private-key")
    expect(widgetTurnstile()).toEqual({ siteKey: "fixture-site-key", secret: "fixture-private-key" })
  })

  it("accepts only successful validation for the widget action and exact hostname", async () => {
    const hostname = "workoptional.ai"
    const config = { secret: "fixture-private-key" }
    const fetch = vi.fn()
      .mockResolvedValueOnce(Response.json({ success: true, hostname, action: "rr_widget" }))
      .mockResolvedValueOnce(Response.json({ success: true, hostname: "another.example", action: "rr_widget" }))
      .mockResolvedValueOnce(Response.json({ success: true, hostname, action: "other" }))
      .mockResolvedValueOnce(Response.json({ success: false }))
      .mockRejectedValueOnce(new Error("offline"))
    vi.stubGlobal("fetch", fetch)

    await expect(verifyWidgetTurnstile(null, config, hostname, null)).resolves.toBe(false)
    await expect(verifyWidgetTurnstile("fixture-token", config, hostname, null)).resolves.toBe(true)
    for (const token of ["wrong-host", "wrong-action", "failed-validation", "network-error"]) {
      await expect(verifyWidgetTurnstile(token, config, hostname, null)).resolves.toBe(false)
    }
    expect(fetch).toHaveBeenCalledTimes(5)
  })
})

describe("checkDailyCost", () => {
  const day = new Date(now)
  function usageClient(cost: number | null) {
    const from = vi.fn(() => {
      const query = { select: () => query, eq: () => query, maybeSingle: async () => ({ data: cost === null ? null : { cost_usd: cost }, error: null }) }
      return query
    })
    return { client: { from } as unknown as Parameters<typeof checkDailyCost>[0], from }
  }

  it("allows an Unlimited (null) cap without reading usage", async () => {
    const { client, from } = usageClient(1000)
    expect(await checkDailyCost(client, { id: widgetId, daily_cost_cap_usd: null }, day)).toEqual({ allowed: true, day: "2026-12-11" })
    expect(from).not.toHaveBeenCalled()
  })

  it("keeps a number cap: under it allowed, at it or at 0 blocked", async () => {
    expect((await checkDailyCost(usageClient(1).client, { id: widgetId, daily_cost_cap_usd: 5 }, day)).allowed).toBe(true)
    expect((await checkDailyCost(usageClient(null).client, { id: widgetId, daily_cost_cap_usd: 5 }, day)).allowed).toBe(true)
    expect((await checkDailyCost(usageClient(5).client, { id: widgetId, daily_cost_cap_usd: 5 }, day)).allowed).toBe(false)
    const zero = usageClient(0)
    expect((await checkDailyCost(zero.client, { id: widgetId, daily_cost_cap_usd: 0 }, day)).allowed).toBe(false)
    expect(zero.from).not.toHaveBeenCalled()
  })
})
