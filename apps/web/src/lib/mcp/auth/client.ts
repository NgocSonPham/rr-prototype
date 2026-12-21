import { z } from "zod"
import { hashToken } from "../auth"
import { findClient, oauthDatabase, type OAuthDatabaseClient } from "./database"
import {
  AUTH_METHODS, OAuthProblem, SCOPE, checkScope, issuer, json, matchesSecret,
  parameter, randomCredential, readJson, validRedirect,
} from "./protocol"

const registrationSchema = z.object({
  client_name: z.string().trim().min(1).max(120).default("MCP client"),
  redirect_uris: z.array(z.string().max(2048).refine(validRedirect)).min(1).max(10),
  response_types: z.tuple([z.literal("code")]).default(["code"]),
  grant_types: z.array(z.enum(["authorization_code", "refresh_token"])).min(1).max(2)
    .refine(types => types.includes("authorization_code")).default(["authorization_code"]),
  token_endpoint_auth_method: z.enum(AUTH_METHODS).default("client_secret_basic"),
  scope: z.string().max(100).optional(),
})

export async function registerClient(request: Request): Promise<Response> {
  const registration = registrationSchema.safeParse(await readJson(request))
  if (!registration.success) {
    const redirectError = registration.error.issues.some(issue => issue.path[0] === "redirect_uris")
    throw new OAuthProblem(
      redirectError ? "invalid_redirect_uri" : "invalid_client_metadata",
      redirectError ? "Register an HTTPS callback or an HTTP loopback callback." : "Unsupported client metadata.",
    )
  }

  const metadata = registration.data
  checkScope(metadata.scope ?? null)
  const secret = metadata.token_endpoint_auth_method === "none" ? null : randomCredential()
  const db = oauthDatabase()
  const { data, error } = await db.from("mcp_oauth_clients").insert({
    issuer: issuer(),
    name: metadata.client_name,
    redirect_uris: [...new Set(metadata.redirect_uris)],
    auth_method: metadata.token_endpoint_auth_method,
    secret_hash: secret ? hashToken(secret) : null,
    refresh_allowed: metadata.grant_types.includes("refresh_token"),
  }).select("id").single()
  if (error) throw error
  return json({
    ...metadata,
    client_id: data.id,
    client_id_issued_at: Math.floor(Date.now() / 1000),
    scope: SCOPE,
    ...(secret ? { client_secret: secret, client_secret_expires_at: 0 } : {}),
  }, 201)
}

function invalidClient(): OAuthProblem {
  return new OAuthProblem("invalid_client", "Client authentication failed.", 401, 'Basic realm="mcp-oauth"')
}

function basicCredentials(header: string): [string, string] {
  const match = /^Basic ([a-zA-Z0-9+/]+={0,2})$/i.exec(header)
  if (!match) throw invalidClient()
  const text = Buffer.from(match[1], "base64").toString("utf8")
  const separator = text.indexOf(":")
  if (separator < 0) throw invalidClient()
  try {
    const decode = (value: string) => decodeURIComponent(value.replace(/\+/g, " "))
    return [decode(text.slice(0, separator)), decode(text.slice(separator + 1))]
  } catch {
    throw invalidClient()
  }
}

export async function authenticateClient(
  request: Request, params: URLSearchParams, db: OAuthDatabaseClient, issuerUrl: string,
) {
  let id = parameter(params, "client_id", 120)
  let secret = parameter(params, "client_secret", 256)
  let method: typeof AUTH_METHODS[number] = secret ? "client_secret_post" : "none"
  const header = request.headers.get("authorization")
  if (header) {
    if (id || secret) throw invalidClient()
    const [basicId, basicSecret] = basicCredentials(header)
    id = basicId
    secret = basicSecret
    method = "client_secret_basic"
  }
  const client = await findClient(db, id, issuerUrl)
  if (!client || client.auth_method !== method ||
      (method !== "none" && (!secret || !matchesSecret(secret, client.secret_hash)))) {
    throw invalidClient()
  }
  return client
}
