import { describe, expect, it } from "vitest"
import { cleanCapabilities, daysLeft, effectiveStatus, GOOGLE_CALENDAR_SCOPE, googleCalendarUrl, grantedCapabilities, PROVIDERS_INFO, scopesFor } from "./catalog"
import { validateKeys } from "./keys"
import {
  buildAuthorizeUrl,
  ConnectError,
  envCredentials,
  exchangeCode,
  fetchFacebookPages,
  fetchIdentity,
  parseTokenResponse,
  pkceChallenge,
  pkcePair,
  redirectUri,
  revokeAtProvider,
  type FetchLike,
} from "./oauth"
import { calendarSync, providerCard, type ConnectionRow } from "./view"

const APP = { clientId: "cid", clientSecret: "csecret", source: "env" as const }

/** A fake fetch that records calls and answers from a list, in order. */
function fakeFetch(...responses: { status?: number; body: unknown }[]) {
  const calls: { url: string; init?: RequestInit }[] = []
  const f: FetchLike = async (url, init) => {
    calls.push({ url, ...(init ? { init } : {}) })
    const r = responses.shift() ?? { status: 500, body: {} }
    return new Response(JSON.stringify(r.body), { status: r.status ?? 200, headers: { "content-type": "application/json" } })
  }
  return { f, calls }
}

describe("capabilities and scopes", () => {
  it("LinkedIn asks only for OpenID + w_member_social for posting", () => {
    expect(scopesFor("linkedin", ["profile", "publish"])).toEqual(["openid", "profile", "email", "w_member_social"])
    expect(scopesFor("linkedin", ["profile"])).toEqual(["openid", "profile", "email"])
  })

  it("never requests capabilities that are not available (LinkedIn comments, analytics)", () => {
    expect(cleanCapabilities("linkedin", ["comments", "analytics", "company_page", "publish", "nope"])).toEqual(["publish"])
  })

  it("Facebook maps each capability to its Page permissions, without duplicates", () => {
    expect(scopesFor("facebook", ["publish"])).toEqual(["pages_show_list", "pages_manage_posts", "pages_read_engagement"])
    const all = scopesFor("facebook", ["analyze", "publish", "comments", "messages"])
    expect(all).toEqual([
      "pages_show_list",
      "pages_read_engagement",
      "read_insights",
      "pages_manage_posts",
      "pages_read_user_content",
      "pages_manage_engagement",
      "pages_messaging",
    ])
    expect(new Set(all).size).toBe(all.length)
  })

  it("Facebook Groups is manual: no group scope is ever requested", () => {
    const all = scopesFor("facebook", PROVIDERS_INFO.facebook.capabilities.map((c) => c.id))
    expect(all.some((s) => s.includes("group"))).toBe(false)
    expect(PROVIDERS_INFO.facebook.manual[0]?.label).toBe("Facebook Groups")
  })

  it("Google uses drive.file only (never full Drive)", () => {
    const scopes = scopesFor("google", ["drive_read", "drive_write"])
    expect(scopes).toEqual(["openid", "email", "profile", "https://www.googleapis.com/auth/drive.file"])
    expect(scopes.some((s) => s.endsWith("/auth/drive") || s.includes("drive.readonly"))).toBe(false)
  })

  it("keeps only the capabilities whose scopes were granted", () => {
    expect(grantedCapabilities("facebook", ["analyze", "publish"], ["pages_show_list", "pages_read_engagement", "read_insights"])).toEqual(["analyze"])
    expect(grantedCapabilities("linkedin", ["profile", "publish"], null)).toEqual(["profile", "publish"])
  })
})

describe("authorize URL", () => {
  it("LinkedIn: code flow, state, space-separated scopes, no PKCE", () => {
    const url = new URL(
      buildAuthorizeUrl({ provider: "linkedin", clientId: "cid", redirectUri: "https://app.test/connect/linkedin/callback", scopes: ["openid", "w_member_social"], state: "st", codeChallenge: "ch" }),
    )
    expect(url.origin + url.pathname).toBe("https://www.linkedin.com/oauth/v2/authorization")
    expect(url.searchParams.get("response_type")).toBe("code")
    expect(url.searchParams.get("scope")).toBe("openid w_member_social")
    expect(url.searchParams.get("state")).toBe("st")
    expect(url.searchParams.get("code_challenge")).toBeNull()
  })

  it("Facebook: comma-separated scopes, PKCE S256, rerequest", () => {
    const url = new URL(buildAuthorizeUrl({ provider: "facebook", clientId: "123", redirectUri: "r", scopes: ["pages_show_list", "pages_manage_posts"], state: "st", codeChallenge: "ch" }))
    expect(url.hostname).toBe("www.facebook.com")
    expect(url.searchParams.get("scope")).toBe("pages_show_list,pages_manage_posts")
    expect(url.searchParams.get("code_challenge")).toBe("ch")
    expect(url.searchParams.get("code_challenge_method")).toBe("S256")
    expect(url.searchParams.get("auth_type")).toBe("rerequest")
  })

  it("Google: offline access, consent, incremental scopes", () => {
    const url = new URL(buildAuthorizeUrl({ provider: "google", clientId: "x.apps.googleusercontent.com", redirectUri: "r", scopes: ["openid"], state: "st", codeChallenge: "ch" }))
    expect(url.hostname).toBe("accounts.google.com")
    expect(url.searchParams.get("access_type")).toBe("offline")
    expect(url.searchParams.get("prompt")).toBe("consent")
    expect(url.searchParams.get("include_granted_scopes")).toBe("true")
  })

  it("redirect URI is <APP_URL>/connect/<provider>/callback", () => {
    expect(redirectUri("google", "https://rr.example.com/")).toBe("https://rr.example.com/connect/google/callback")
  })

  it("PKCE: RFC 7636 test vector and a fresh pair", () => {
    expect(pkceChallenge("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk")).toBe("E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM")
    const { verifier, challenge } = pkcePair()
    expect(verifier.length).toBeGreaterThanOrEqual(43)
    expect(challenge).toBe(pkceChallenge(verifier))
  })
})

describe("env app keys", () => {
  it("LinkedIn reads LINKEDIN_CLIENT_* first, then LINKEDIN_APP_* names", () => {
    expect(envCredentials("linkedin", { LINKEDIN_APP_CLIENT_ID: "a", LINKEDIN_APP_PRIMARY_SECRET: "b" })).toEqual({ clientId: "a", clientSecret: "b", source: "env" })
    expect(envCredentials("linkedin", { LINKEDIN_CLIENT_ID: "c", LINKEDIN_APP_CLIENT_ID: "a", LINKEDIN_APP_PRIMARY_SECRET: "b" })?.clientId).toBe("c")
  })

  it("is null when either key is missing", () => {
    expect(envCredentials("facebook", { FACEBOOK_APP_ID: "1" })).toBeNull()
    expect(envCredentials("google", {})).toBeNull()
  })
})

describe("token responses", () => {
  it("parses LinkedIn's comma-separated scope and expiry", () => {
    expect(parseTokenResponse("linkedin", { access_token: "t", expires_in: 5184000, scope: "email,openid,profile,w_member_social" })).toEqual({
      accessToken: "t",
      refreshToken: null,
      expiresIn: 5184000,
      scopes: ["email", "openid", "profile", "w_member_social"],
    })
  })

  it("parses Google's space-separated scope and refresh token", () => {
    const t = parseTokenResponse("google", { access_token: "t", refresh_token: "r", expires_in: 3599, scope: "openid https://www.googleapis.com/auth/drive.file" })
    expect(t.refreshToken).toBe("r")
    expect(t.scopes).toContain("https://www.googleapis.com/auth/drive.file")
  })

  it("throws exchange_failed on an error body, without echoing it", () => {
    try {
      parseTokenResponse("facebook", { error: { type: "OAuthException", message: "secret stuff" } })
      expect.unreachable()
    } catch (e) {
      expect(e).toBeInstanceOf(ConnectError)
      expect((e as ConnectError).code).toBe("exchange_failed")
      expect((e as Error).message).not.toContain("secret stuff")
    }
  })
})

describe("code exchange (mocked fetch)", () => {
  it("LinkedIn posts the code with the client secret in the form body", async () => {
    const { f, calls } = fakeFetch({ body: { access_token: "at", expires_in: 60 } })
    const t = await exchangeCode({ provider: "linkedin", code: "c0de", app: APP, redirectUri: "https://app.test/connect/linkedin/callback", fetch: f })
    expect(t.accessToken).toBe("at")
    expect(calls[0]!.url).toBe("https://www.linkedin.com/oauth/v2/accessToken")
    const body = new URLSearchParams(String(calls[0]!.init!.body))
    expect(body.get("grant_type")).toBe("authorization_code")
    expect(body.get("code")).toBe("c0de")
    expect(body.get("client_secret")).toBe("csecret")
    expect(body.get("code_verifier")).toBeNull()
  })

  it("Google sends the PKCE verifier", async () => {
    const { f, calls } = fakeFetch({ body: { access_token: "at", refresh_token: "rt" } })
    await exchangeCode({ provider: "google", code: "c", app: APP, redirectUri: "r", codeVerifier: "ver", fetch: f })
    expect(calls[0]!.url).toBe("https://oauth2.googleapis.com/token")
    expect(new URLSearchParams(String(calls[0]!.init!.body)).get("code_verifier")).toBe("ver")
  })

  it("Facebook trades the short token for a long-lived one", async () => {
    const { f, calls } = fakeFetch({ body: { access_token: "short" } }, { body: { access_token: "long", expires_in: 5183944 } })
    const t = await exchangeCode({ provider: "facebook", code: "c", app: APP, redirectUri: "r", codeVerifier: "ver", fetch: f })
    expect(t.accessToken).toBe("long")
    expect(calls).toHaveLength(2)
    expect(new URL(calls[0]!.url).searchParams.get("code_verifier")).toBe("ver")
    expect(new URL(calls[1]!.url).searchParams.get("grant_type")).toBe("fb_exchange_token")
    expect(new URL(calls[1]!.url).searchParams.get("fb_exchange_token")).toBe("short")
  })

  it("reads the OpenID identity with a bearer header", async () => {
    const { f, calls } = fakeFetch({ body: { sub: "abc", name: "Sonny", email: "s@x.test", picture: "https://img" } })
    await expect(fetchIdentity("linkedin", "at", f)).resolves.toEqual({ id: "abc", name: "Sonny", email: "s@x.test", avatarUrl: "https://img" })
    expect(calls[0]!.url).toBe("https://api.linkedin.com/v2/userinfo")
    expect(new Headers(calls[0]!.init!.headers).get("authorization")).toBe("Bearer at")
  })

  it("lists Facebook Pages with their own tokens and follows only Graph paging", async () => {
    const { f, calls } = fakeFetch(
      { body: { data: [{ id: "p1", name: "Page 1", access_token: "pt1", tasks: ["CREATE_CONTENT"], picture: { data: { url: "https://pic" } } }], paging: { next: "https://graph.facebook.com/v23.0/next" } } },
      { body: { data: [{ id: "p2", name: "Page 2", access_token: "pt2" }, { id: "bad" }], paging: { next: "https://evil.example/next" } } },
    )
    const pages = await fetchFacebookPages("ut", f)
    expect(pages.map((p) => [p.id, p.accessToken])).toEqual([["p1", "pt1"], ["p2", "pt2"]])
    expect(pages[0]!.avatarUrl).toBe("https://pic")
    expect(calls).toHaveLength(2)
  })

  it("revokes Google by token and Facebook with the app token; never throws", async () => {
    const g = fakeFetch({ body: {} })
    await expect(revokeAtProvider({ provider: "google", app: APP, accessToken: "at", fetch: g.f })).resolves.toBe(true)
    expect(g.calls[0]!.url).toBe("https://oauth2.googleapis.com/revoke")
    const fb = fakeFetch({ body: { success: true } })
    await expect(revokeAtProvider({ provider: "facebook", app: APP, accessToken: null, facebookUserId: "u1", fetch: fb.f })).resolves.toBe(true)
    expect(fb.calls[0]!.init!.method).toBe("DELETE")
    expect(fb.calls[0]!.url).toContain("/u1/permissions")
    const boom: FetchLike = async () => {
      throw new Error("offline")
    }
    await expect(revokeAtProvider({ provider: "google", app: APP, accessToken: "at", fetch: boom })).resolves.toBe(false)
  })
})

describe("own keys validation", () => {
  it("accepts a well-formed LinkedIn app and returns only the known fields", () => {
    const r = validateKeys("linkedin", "oauth_app", { client_id: " 86abcd1234efgh ", client_secret: "WPL_AP1.secret.value", extra: "x" })
    expect(r).toEqual({ ok: true, kind: "oauth_app", payload: { client_id: "86abcd1234efgh", client_secret: "WPL_AP1.secret.value" } })
  })

  it("rejects a bad Google client id without echoing the value", () => {
    const r = validateKeys("google", "oauth_app", { client_id: "not-a-google-id", client_secret: "abcdefghij" })
    expect(r.ok).toBe(false)
    if (!r.ok) {
      expect(r.field).toBe("client_id")
      expect(r.message).not.toContain("not-a-google-id")
    }
  })

  it("Facebook takes a Page token + Page ID; other providers do not", () => {
    expect(validateKeys("facebook", "page_token", { page_id: "1234567890", page_token: `EAA${"x".repeat(40)}` }).ok).toBe(true)
    expect(validateKeys("facebook", "page_token", { page_id: "abc", page_token: `EAA${"x".repeat(40)}` })).toMatchObject({ ok: false, field: "page_id" })
    expect(validateKeys("facebook", "page_token", { page_id: "1234567890", page_token: "nope" })).toMatchObject({ ok: false, field: "page_token" })
    expect(validateKeys("linkedin", "page_token", {})).toMatchObject({ ok: false, field: "kind" })
  })
})

describe("card state", () => {
  const now = new Date("2026-12-10T00:00:00Z")
  const row = (over: Partial<ConnectionRow>): ConnectionRow => ({
    id: "c1",
    provider: "linkedin",
    kind: "personal",
    external_account_id: "abc",
    display_name: "Sonny",
    handle: "s@x.test",
    avatar_url: null,
    capabilities: ["profile", "publish"],
    status: "connected",
    status_reason: null,
    expires_at: null,
    updated_at: now.toISOString(),
    ...over,
  })

  it("not connected vs setup needed depends on the server keys", () => {
    expect(providerCard("linkedin", [], true, [], now).state).toBe("not_connected")
    expect(providerCard("linkedin", [], false, [], now).state).toBe("setup_needed")
  })

  it("LinkedIn warns 7 days before the 60-day token expires, then shows expired", () => {
    expect(providerCard("linkedin", [row({ expires_at: "2026-12-30T00:00:00Z" })], true, [], now).state).toBe("connected")
    const soon = providerCard("linkedin", [row({ expires_at: "2026-12-15T00:00:00Z" })], true, [], now)
    expect(soon.state).toBe("needs_attention")
    expect(soon.daysLeft).toBe(5)
    expect(providerCard("linkedin", [row({ expires_at: "2026-12-01T00:00:00Z" })], true, [], now).state).toBe("expired")
  })

  it("ignores revoked rows and shows the most urgent account", () => {
    const rows = [row({ id: "a", provider: "facebook", kind: "page", status: "revoked" }), row({ id: "b", provider: "facebook", kind: "page", status: "limited" })]
    const card = providerCard("facebook", rows, true, [], now)
    expect(card.accounts.map((a) => a.id)).toEqual(["b"])
    expect(card.state).toBe("limited")
  })

  it("a pasted Facebook Page token counts as connected for publishing", () => {
    const card = providerCard("facebook", [], false, [{ provider: "facebook", kind: "page_token", saved_at: now.toISOString(), saved_by_name: "Sonny" }], now)
    expect(card.state).toBe("connected")
    expect(card.pastedPageToken).toBe(true)
    expect(card.capabilities).toEqual(["publish"])
  })

  it("effectiveStatus and daysLeft", () => {
    expect(effectiveStatus({ status: "revoked", expires_at: null }, 7, now)).toBe("revoked")
    expect(daysLeft(null, now)).toBeNull()
  })
})

describe("Google posting calendar", () => {
  const google = (over: Partial<ConnectionRow> = {}): ConnectionRow => ({
    id: "g1",
    provider: "google",
    kind: "personal",
    external_account_id: "123",
    display_name: "Sonny",
    handle: "sonny@example.com",
    avatar_url: null,
    capabilities: ["drive_read", "drive_write"],
    status: "connected",
    status_reason: null,
    expires_at: null,
    updated_at: "2026-12-10T00:00:00Z",
    ...over,
  })

  it("asks only for calendar.app.created, never freebusy or the full calendar", () => {
    const scopes = scopesFor("google", ["drive_read", "calendar"])
    expect(scopes).toContain(GOOGLE_CALENDAR_SCOPE)
    expect(GOOGLE_CALENDAR_SCOPE).toBe("https://www.googleapis.com/auth/calendar.app.created")
    expect(scopes.some((s) => /calendar\.freebusy|auth\/calendar$|calendar\.readonly|calendar\.events/.test(s))).toBe(false)
    const cap = PROVIDERS_INFO.google.capabilities.find((c) => c.id === "calendar")!
    expect(cap).toMatchObject({ label: "Posting calendar", group: "manage", agents: ["Zip"], available: true })
    expect(cap.note).toContain("separate 'Revenues Rocket' calendar")
  })

  it("an account connected before the capability needs a reconnect", () => {
    const card = providerCard("google", [google()], true, [])
    expect(card.calendar).toMatchObject({ connectionId: "g1", granted: false, calendarId: null, url: null })
    // The granted scopes decide: a reconnect that did not grant the calendar scope keeps it off.
    expect(grantedCapabilities("google", ["drive_read", "calendar"], ["openid", "https://www.googleapis.com/auth/drive.file"])).toEqual(["drive_read"])
  })

  it("shows the synced calendar with a link that opens it, and the off switch", () => {
    const on = calendarSync([google({ capabilities: ["drive_read", "calendar"], meta: { calendar_id: "abc@group.calendar.google.com", calendar_synced_at: "2026-12-10T01:00:00Z" } })])
    expect(on).toMatchObject({ granted: true, enabled: true, calendarId: "abc@group.calendar.google.com", error: null })
    expect(on!.url).toBe("https://calendar.google.com/calendar/r?cid=abc%40group.calendar.google.com")
    expect(googleCalendarUrl("x y")).toBe("https://calendar.google.com/calendar/r?cid=x%20y")
    expect(calendarSync([google({ capabilities: ["calendar"], meta: { calendar_sync: false } })])!.enabled).toBe(false)
    expect(calendarSync([google({ status: "revoked" })])).toBeNull()
    expect(providerCard("linkedin", [], true, []).calendar).toBeNull()
  })
})
