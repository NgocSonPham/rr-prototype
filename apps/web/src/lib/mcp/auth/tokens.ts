import { hashToken, OAUTH_ACCESS_TOKEN_PREFIX } from "../auth"
import { authenticateClient } from "./client"
import { oauthDatabase } from "./database"
import {
  ACCESS_TTL, OAuthProblem, PKCE_VERIFIER, SCOPE, checkScope, issuer, json,
  parameter, randomCredential, readForm, requestResource, required, resource, verifierChallenge,
} from "./protocol"

export async function exchangeToken(request: Request): Promise<Response> {
  const params = await readForm(request)
  const grant = required(params, "grant_type", 40)
  if (grant !== "authorization_code" && grant !== "refresh_token") {
    throw new OAuthProblem("unsupported_grant_type", "Use authorization_code or refresh_token.")
  }

  const issuerUrl = issuer()
  const audience = requestResource(params, issuerUrl)
  const db = oauthDatabase()
  const client = await authenticateClient(request, params, db, issuerUrl)
  checkScope(parameter(params, "scope", 100))

  const access = randomCredential(OAUTH_ACCESS_TOKEN_PREFIX)
  const refresh = randomCredential()
  const accessHash = hashToken(access)
  const refreshHash = hashToken(refresh)
  let exchanged: boolean
  if (grant === "authorization_code") {
    const verifier = parameter(params, "code_verifier", 128)
    if (!verifier || !PKCE_VERIFIER.test(verifier)) {
      throw new OAuthProblem("invalid_grant", "A valid PKCE verifier is required.")
    }
    const result = await db.rpc("mcp_oauth_exchange_code", {
      p_code_hash: hashToken(required(params, "code", 128)),
      p_client_id: client.id,
      p_redirect_uri: required(params, "redirect_uri"),
      p_resource: audience,
      p_code_challenge: verifierChallenge(verifier),
      p_access_hash: accessHash,
      p_refresh_hash: refreshHash,
    })
    if (result.error) throw result.error
    exchanged = result.data
  } else {
    if (!client.refresh_allowed) {
      throw new OAuthProblem("unauthorized_client", "This client did not register for refresh tokens.")
    }
    const result = await db.rpc("mcp_oauth_refresh", {
      p_refresh_hash: hashToken(required(params, "refresh_token", 128)),
      p_client_id: client.id,
      p_resource: audience,
      p_access_hash: accessHash,
      p_new_refresh_hash: refreshHash,
    })
    if (result.error) throw result.error
    exchanged = result.data
  }
  if (!exchanged) throw new OAuthProblem("invalid_grant", "The grant is invalid, expired, or already used.")

  return json({
    access_token: access,
    token_type: "Bearer",
    expires_in: ACCESS_TTL,
    scope: SCOPE,
    ...(client.refresh_allowed ? { refresh_token: refresh } : {}),
  })
}

export async function revokeToken(request: Request): Promise<Response> {
  const params = await readForm(request)
  const token = required(params, "token", 2048)
  const issuerUrl = issuer()
  const db = oauthDatabase()
  const client = await authenticateClient(request, params, db, issuerUrl)
  const { error } = await db.rpc("mcp_oauth_revoke", {
    p_token_hash: hashToken(token),
    p_client_id: client.id,
    p_resource: resource(issuerUrl),
  })
  if (error) throw error
  return new Response(null, { headers: { "Cache-Control": "no-store" } })
}
