import { createHash, randomBytes, timingSafeEqual } from "node:crypto"
import { hashToken } from "../auth"

export const SCOPE = "workoptional:mcp"
export const ACCESS_TTL = 3600
export const MCP_PATH = "/api/mcp"
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export const PKCE_CHALLENGE = /^[a-zA-Z0-9_-]{43}$/
export const PKCE_VERIFIER = /^[a-zA-Z0-9._~-]{43,128}$/
export const AUTH_METHODS = ["none", "client_secret_basic", "client_secret_post"] as const

export class OAuthProblem extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly status = 400,
    readonly challenge?: string,
  ) {
    super(message)
  }
}

// Metadata is prerendered for the mock export and is shared by all clients.
// APP_URL is the canonical issuer when the app uses a custom domain.
export function issuer(): string {
  const deployment = process.env.VERCEL_ENV === "production"
    ? process.env.VERCEL_PROJECT_PRODUCTION_URL
    : process.env.VERCEL_URL
  const fallback = deployment ? "https://" + deployment : "http://localhost:" + (process.env.PORT ?? "3000")
  return new URL(process.env.APP_URL || fallback).origin
}

export function resource(issuerUrl: string): string {
  return issuerUrl + MCP_PATH
}

/** RFC 9728 metadata for the MCP resource, named in every 401 so clients find the sign-in. */
export function resourceMetadataUrl(issuerUrl: string): string {
  return issuerUrl + "/.well-known/oauth-protected-resource"
}

export function json(body: unknown, status = 200, headers: HeadersInit = {}): Response {
  const response = Response.json(body, { status, headers })
  response.headers.set("Cache-Control", "no-store")
  response.headers.set("Pragma", "no-cache")
  return response
}

export async function respond(handler: () => Promise<Response>): Promise<Response> {
  try {
    return await handler()
  } catch (error) {
    if (error instanceof OAuthProblem) {
      const headers = error.challenge ? { "WWW-Authenticate": error.challenge } : undefined
      return json({ error: error.code, error_description: error.message }, error.status, headers)
    }
    console.error("[mcp oauth] Request failed")
    return json({ error: "server_error", error_description: "Could not complete the OAuth request." }, 500)
  }
}

async function readBody(request: Request, contentType: string): Promise<string> {
  if (request.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() !== contentType) {
    throw new OAuthProblem("invalid_request", "Use " + contentType + ".")
  }
  const reader = request.body?.getReader()
  if (!reader) throw new OAuthProblem("invalid_request", "Missing request body.")
  const decoder = new TextDecoder()
  let body = ""
  let length = 0
  for (;;) {
    const chunk = await reader.read()
    if (chunk.done) break
    length += chunk.value.byteLength
    if (length > 16384) {
      await reader.cancel()
      throw new OAuthProblem("invalid_request", "Request body is too large.", 413)
    }
    body += decoder.decode(chunk.value, { stream: true })
  }
  return body + decoder.decode()
}

export async function readJson(request: Request): Promise<unknown> {
  const body = await readBody(request, "application/json")
  try {
    return JSON.parse(body) as unknown
  } catch {
    throw new OAuthProblem("invalid_request", "Invalid JSON.")
  }
}

export async function readForm(request: Request): Promise<URLSearchParams> {
  return new URLSearchParams(await readBody(request, "application/x-www-form-urlencoded"))
}

export function parameter(params: URLSearchParams, key: string, max = 2048): string | null {
  const values = params.getAll(key)
  if (values.length > 1 || (values[0]?.length ?? 0) > max) {
    throw new OAuthProblem("invalid_request", "Invalid " + key + ".")
  }
  return values[0] || null
}

export function required(params: URLSearchParams, key: string, max?: number): string {
  const value = parameter(params, key, max)
  if (!value) throw new OAuthProblem("invalid_request", "Missing " + key + ".")
  return value
}

export function requestResource(params: URLSearchParams, issuerUrl: string): string {
  const expected = resource(issuerUrl)
  const supplied = parameter(params, "resource")
  if (supplied && supplied !== expected) {
    throw new OAuthProblem("invalid_target", "The resource must be this MCP endpoint.")
  }
  return expected
}

export function checkScope(scope: string | null): void {
  if (scope && scope.split(" ").some(value => value !== SCOPE)) {
    throw new OAuthProblem("invalid_scope", "The requested scope is unavailable.")
  }
}

function redirectUrl(value: string): URL | null {
  if (!/^https?:\/\//i.test(value) || value.includes("#") || /[\s\\]/.test(value)) return null
  try {
    const url = new URL(value)
    if (url.username || url.password) return null
    if (url.protocol === "https:") return url
    const loopback = ["127.0.0.1", "[::1]", "localhost"].includes(url.hostname)
    return url.protocol === "http:" && loopback ? url : null
  } catch {
    return null
  }
}

export function validRedirect(uri: string): boolean {
  return !!redirectUrl(uri)
}

export function matchesRedirect(uri: string, registered: string[]): boolean {
  const callback = redirectUrl(uri)
  if (!callback) return false
  if (registered.includes(uri)) return true
  if (callback.protocol !== "http:" || !["127.0.0.1", "[::1]"].includes(callback.hostname)) return false

  // RFC 8252 permits native clients to choose an ephemeral port at runtime.
  callback.port = ""
  return registered.some(value => {
    const candidate = new URL(value)
    candidate.port = ""
    return candidate.href === callback.href
  })
}

export function randomCredential(prefix = ""): string {
  return prefix + randomBytes(32).toString("base64url")
}

export function verifierChallenge(verifier: string): string {
  return createHash("sha256").update(verifier, "ascii").digest("base64url")
}

export function matchesSecret(secret: string, hash: string | null): boolean {
  if (!hash) return false
  const saved = Buffer.from(hash, "hex")
  const presented = Buffer.from(hashToken(secret), "hex")
  return saved.length === presented.length && timingSafeEqual(saved, presented)
}

export function callbackUrl(
  redirectUri: string,
  issuerUrl: string,
  state: string | null,
  result: { code: string } | { error: string; error_description: string },
): string {
  const url = new URL(redirectUri)
  for (const key of ["code", "error", "error_description", "state", "iss"]) url.searchParams.delete(key)
  url.searchParams.set("iss", issuerUrl)
  if (state !== null) url.searchParams.set("state", state)
  for (const [key, value] of Object.entries(result)) url.searchParams.set(key, value)
  return url.href
}

export function cors(response: Response): Response {
  response.headers.set("Access-Control-Allow-Origin", "*")
  return response
}

export function oauthOptions(): Response {
  return cors(new Response(null, {
    status: 204,
    headers: {
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Authorization, Content-Type",
    },
  }))
}
