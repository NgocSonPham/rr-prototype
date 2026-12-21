// Provider OAuth logic for the connect routes: authorize URLs, PKCE, code
// exchange, identity, revoke. Pure apart from the injected `fetch`, so it is
// tested without network. Server only: it handles client secrets and tokens.
// Nothing here logs a token, a secret or a code.

import { createHash, randomBytes } from "node:crypto"
import { PROVIDERS_INFO, type ConnectProvider } from "./catalog"

export const FACEBOOK_GRAPH_VERSION = "v23.0"
const GRAPH = `https://graph.facebook.com/${FACEBOOK_GRAPH_VERSION}`

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>

export type AppCredentials = { clientId: string; clientSecret: string; source: "workspace" | "env" }

/** A failure with a code the UI turns into text (see CONNECT_ERRORS). Never carries a secret. */
export class ConnectError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message)
    this.name = "ConnectError"
  }
}

/** Env names of each provider's app keys, first set name wins (LinkedIn also reads the LINKEDIN_APP_* names). */
export const ENV_KEYS: Record<ConnectProvider, { id: string[]; secret: string[] }> = {
  linkedin: { id: ["LINKEDIN_CLIENT_ID", "LINKEDIN_APP_CLIENT_ID"], secret: ["LINKEDIN_CLIENT_SECRET", "LINKEDIN_APP_PRIMARY_SECRET"] },
  facebook: { id: ["FACEBOOK_APP_ID"], secret: ["FACEBOOK_APP_SECRET"] },
  google: { id: ["GOOGLE_CLIENT_ID"], secret: ["GOOGLE_CLIENT_SECRET"] },
}

function firstSet(env: Record<string, string | undefined>, names: string[]): string {
  for (const name of names) {
    const value = (env[name] ?? "").trim()
    if (value) return value
  }
  return ""
}

/** The app keys from env, or null when either is missing. */
export function envCredentials(provider: ConnectProvider, env: Record<string, string | undefined>): AppCredentials | null {
  const names = ENV_KEYS[provider]
  const clientId = firstSet(env, names.id)
  const clientSecret = firstSet(env, names.secret)
  return clientId && clientSecret ? { clientId, clientSecret, source: "env" } : null
}

/** The redirect URI registered at the provider: `<APP_URL>/connect/<provider>/callback`. */
export function redirectUri(provider: ConnectProvider, appUrl: string): string {
  return `${appUrl.replace(/\/+$/, "")}/connect/${provider}/callback`
}

/** LinkedIn's web flow takes no PKCE; Google and Facebook do. */
export function usesPkce(provider: ConnectProvider): boolean {
  return provider !== "linkedin"
}

const b64url = (buf: Buffer) => buf.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")

export function randomState(): string {
  return b64url(randomBytes(32))
}

/** A PKCE verifier (43+ chars) and its S256 challenge. */
export function pkcePair(): { verifier: string; challenge: string } {
  const verifier = b64url(randomBytes(48))
  return { verifier, challenge: pkceChallenge(verifier) }
}

export function pkceChallenge(verifier: string): string {
  return b64url(createHash("sha256").update(verifier).digest())
}

export type AuthorizeInput = {
  provider: ConnectProvider
  clientId: string
  redirectUri: string
  scopes: string[]
  state: string
  codeChallenge?: string
}

export function buildAuthorizeUrl(input: AuthorizeInput): string {
  const info = PROVIDERS_INFO[input.provider]
  const scope = input.scopes.join(info.scopeSeparator)
  const params = new URLSearchParams({
    response_type: "code",
    client_id: input.clientId,
    redirect_uri: input.redirectUri,
    state: input.state,
    scope,
  })
  if (input.codeChallenge && usesPkce(input.provider)) {
    params.set("code_challenge", input.codeChallenge)
    params.set("code_challenge_method", "S256")
  }
  switch (input.provider) {
    case "linkedin":
      return `https://www.linkedin.com/oauth/v2/authorization?${params}`
    case "facebook":
      // rerequest: a reconnect asks again for permissions the user declined before.
      params.set("auth_type", "rerequest")
      return `https://www.facebook.com/${FACEBOOK_GRAPH_VERSION}/dialog/oauth?${params}`
    case "google":
      params.set("access_type", "offline")
      params.set("prompt", "consent")
      params.set("include_granted_scopes", "true")
      return `https://accounts.google.com/o/oauth2/v2/auth?${params}`
  }
}

export type TokenSet = {
  accessToken: string
  refreshToken: string | null
  /** Seconds, when the provider says. */
  expiresIn: number | null
  /** Granted scopes when the provider returns them; null when unknown. */
  scopes: string[] | null
}

/** Reads a token endpoint's JSON. Throws `exchange_failed` on an error body or a missing token. */
export function parseTokenResponse(provider: ConnectProvider, body: unknown): TokenSet {
  const b = (body && typeof body === "object" ? body : {}) as Record<string, unknown>
  if (b.error || typeof b.access_token !== "string" || b.access_token === "") {
    const err = b.error as unknown
    const reason =
      typeof err === "string" ? err : err && typeof err === "object" && typeof (err as { type?: unknown }).type === "string" ? (err as { type: string }).type : "no access_token"
    throw new ConnectError("exchange_failed", `${provider} token exchange failed (${reason})`)
  }
  const scopeRaw = typeof b.scope === "string" ? b.scope : null
  return {
    accessToken: b.access_token,
    refreshToken: typeof b.refresh_token === "string" && b.refresh_token !== "" ? b.refresh_token : null,
    expiresIn: typeof b.expires_in === "number" ? b.expires_in : typeof b.expires_in === "string" && /^\d+$/.test(b.expires_in) ? Number(b.expires_in) : null,
    // LinkedIn separates scopes with commas, Google with spaces.
    scopes: scopeRaw === null ? null : scopeRaw.split(/[\s,]+/).filter(Boolean),
  }
}

async function readJson(res: Response): Promise<unknown> {
  return res.json().catch(() => ({}))
}

export type ExchangeInput = {
  provider: ConnectProvider
  code: string
  app: AppCredentials
  redirectUri: string
  codeVerifier?: string | null
  fetch: FetchLike
}

/** Trades the authorization code for tokens, server side. Facebook's short token becomes a long-lived one. */
export async function exchangeCode(input: ExchangeInput): Promise<TokenSet> {
  const { provider, app, fetch: f } = input
  if (provider === "facebook") {
    const q = new URLSearchParams({
      client_id: app.clientId,
      client_secret: app.clientSecret,
      redirect_uri: input.redirectUri,
      code: input.code,
    })
    if (input.codeVerifier) q.set("code_verifier", input.codeVerifier)
    const short = parseTokenResponse(provider, await readJson(await f(`${GRAPH}/oauth/access_token?${q}`)))
    const long = new URLSearchParams({
      grant_type: "fb_exchange_token",
      client_id: app.clientId,
      client_secret: app.clientSecret,
      fb_exchange_token: short.accessToken,
    })
    return parseTokenResponse(provider, await readJson(await f(`${GRAPH}/oauth/access_token?${long}`)))
  }
  const body = new URLSearchParams({
    grant_type: "authorization_code",
    code: input.code,
    redirect_uri: input.redirectUri,
    client_id: app.clientId,
    client_secret: app.clientSecret,
  })
  if (provider === "google" && input.codeVerifier) body.set("code_verifier", input.codeVerifier)
  const url = provider === "linkedin" ? "https://www.linkedin.com/oauth/v2/accessToken" : "https://oauth2.googleapis.com/token"
  const res = await f(url, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
    body,
  })
  return parseTokenResponse(provider, await readJson(res))
}

export type Identity = { id: string; name: string | null; email: string | null; avatarUrl: string | null }

/** The signed-in account (OpenID userinfo for LinkedIn and Google, /me for Facebook). */
export async function fetchIdentity(provider: ConnectProvider, accessToken: string, f: FetchLike): Promise<Identity> {
  if (provider === "facebook") {
    const res = await f(`${GRAPH}/me?fields=id,name`, { headers: { authorization: `Bearer ${accessToken}` } })
    const b = (await readJson(res)) as Record<string, unknown>
    if (!res.ok || typeof b.id !== "string") throw new ConnectError("exchange_failed", "facebook /me failed")
    return { id: b.id, name: typeof b.name === "string" ? b.name : null, email: null, avatarUrl: null }
  }
  const url = provider === "linkedin" ? "https://api.linkedin.com/v2/userinfo" : "https://openidconnect.googleapis.com/v1/userinfo"
  const res = await f(url, { headers: { authorization: `Bearer ${accessToken}` } })
  const b = (await readJson(res)) as Record<string, unknown>
  if (!res.ok || typeof b.sub !== "string") throw new ConnectError("exchange_failed", `${provider} userinfo failed`)
  return {
    id: b.sub,
    name: typeof b.name === "string" ? b.name : null,
    email: typeof b.email === "string" ? b.email : null,
    avatarUrl: typeof b.picture === "string" ? b.picture : null,
  }
}

export type FacebookPage = { id: string; name: string; accessToken: string; avatarUrl: string | null; tasks: string[] }

/** The Pages the user granted, each with its own Page access token. */
export async function fetchFacebookPages(userToken: string, f: FetchLike): Promise<FacebookPage[]> {
  const pages: FacebookPage[] = []
  let url: string | null = `${GRAPH}/me/accounts?fields=id,name,access_token,tasks,picture{url}&limit=100`
  for (let i = 0; url && i < 10; i++) {
    const res: Response = await f(url, { headers: { authorization: `Bearer ${userToken}` } })
    const b = (await readJson(res)) as { data?: unknown[]; paging?: { next?: string } }
    if (!res.ok || !Array.isArray(b.data)) throw new ConnectError("exchange_failed", "facebook /me/accounts failed")
    for (const raw of b.data) {
      const p = raw as Record<string, unknown>
      if (typeof p.id !== "string" || typeof p.access_token !== "string") continue
      const pic = (p.picture as { data?: { url?: unknown } } | undefined)?.data?.url
      pages.push({
        id: p.id,
        name: typeof p.name === "string" ? p.name : p.id,
        accessToken: p.access_token,
        avatarUrl: typeof pic === "string" ? pic : null,
        tasks: Array.isArray(p.tasks) ? p.tasks.filter((t): t is string => typeof t === "string") : [],
      })
    }
    // Paging links embed the token; only follow Graph's own host.
    url = typeof b.paging?.next === "string" && b.paging.next.startsWith("https://graph.facebook.com/") ? b.paging.next : null
  }
  return pages
}

/** The permissions the user actually granted (they can untick some in the dialog). */
export async function fetchFacebookGrantedScopes(userToken: string, f: FetchLike): Promise<string[] | null> {
  const res = await f(`${GRAPH}/me/permissions`, { headers: { authorization: `Bearer ${userToken}` } })
  const b = (await readJson(res)) as { data?: { permission?: unknown; status?: unknown }[] }
  if (!res.ok || !Array.isArray(b.data)) return null
  return b.data.filter((p) => p.status === "granted" && typeof p.permission === "string").map((p) => p.permission as string)
}

export type RevokeInput = {
  provider: ConnectProvider
  app: AppCredentials | null
  /** The connection's access token (LinkedIn, Google). */
  accessToken: string | null
  /** Facebook: the user who granted the Pages; revoked with the app token. */
  facebookUserId?: string | null
  fetch: FetchLike
}

/** Revokes the grant at the provider. Best effort: returns false instead of throwing. */
export async function revokeAtProvider(input: RevokeInput): Promise<boolean> {
  const { provider, app, accessToken, fetch: f } = input
  try {
    if (provider === "google" && accessToken) {
      const res = await f("https://oauth2.googleapis.com/revoke", {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ token: accessToken }),
      })
      return res.ok
    }
    if (provider === "linkedin" && accessToken && app) {
      const res = await f("https://www.linkedin.com/oauth/v2/revoke", {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ token: accessToken, client_id: app.clientId, client_secret: app.clientSecret }),
      })
      return res.ok
    }
    if (provider === "facebook" && app && input.facebookUserId) {
      const q = new URLSearchParams({ access_token: `${app.clientId}|${app.clientSecret}` })
      const res = await f(`${GRAPH}/${encodeURIComponent(input.facebookUserId)}/permissions?${q}`, { method: "DELETE" })
      return res.ok
    }
  } catch {
    return false
  }
  return false
}

/**
 * A new Google access token from the stored refresh token (server side only).
 * Throws `ConnectError("needs_reconnect")` when Google says the grant is gone,
 * `exchange_failed` otherwise. The message never carries a token.
 */
export async function refreshGoogleAccessToken(refreshToken: string, app: AppCredentials, f: FetchLike): Promise<TokenSet> {
  const res = await f("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
    body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: refreshToken, client_id: app.clientId, client_secret: app.clientSecret }),
  })
  const body = await readJson(res)
  const error = (body && typeof body === "object" ? (body as Record<string, unknown>).error : null) as unknown
  if (error === "invalid_grant" || res.status === 401) throw new ConnectError("needs_reconnect", "google refused the refresh token")
  return parseTokenResponse("google", body)
}
