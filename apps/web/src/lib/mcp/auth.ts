// MCP bearer authentication for project keys and OAuth access tokens.
// The database stores token hashes. OAuth scope and lifetime come from a
// server-managed token row linked to a grant bound to this resource.

import { createHash } from "node:crypto"
import type { SupabaseClient } from "@supabase/supabase-js"
import type { Database } from "@rr/db"
import type { Principal } from "./types"

export const TOKEN_PREFIX = "rr_mcp_"
export const OAUTH_ACCESS_TOKEN_PREFIX = "rr_oauth_"

export type TokenRow = {
  id: string
  workspace_id: string
  agent_id: string | null
  name: string
}

export type AuthResult =
  | { ok: true; principal: Principal }
  | {
      ok: false
      reason: "missing_token" | "invalid_token" | "revoked" | "expired"
      /** Set when a matched token row is denied. */
      token?: TokenRow
    }

/** SHA-256 hex, the same value mcp_tokens.token_hash stores. */
export function hashToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex")
}

/** Extract the token from an Authorization header; null when it is not a Bearer. */
export function bearerToken(header: string | null | undefined): string | null {
  if (!header) return null
  const match = /^\s*Bearer\s+(\S+)\s*$/i.exec(header)
  return match ? match[1] : null
}

export function isProjectToken(token: string): boolean {
  return token.startsWith(TOKEN_PREFIX) && token.length >= TOKEN_PREFIX.length + 16 && token.length <= 200
}

/** A safe `mcp:<client>` label from the token's display name. */
export function clientName(name: string): string {
  const cleaned = name.replace(/[^\w .:@-]/g, " ").replace(/\s+/g, " ").trim().slice(0, 40)
  return cleaned || "mcp-client"
}

export async function authenticate(
  client: SupabaseClient<Database>,
  header: string | null | undefined,
  expectedResource: string,
  now: Date = new Date(),
): Promise<AuthResult> {
  const token = bearerToken(header)
  if (!token) return { ok: false, reason: "missing_token" }
  const isOAuth = token.startsWith(OAUTH_ACCESS_TOKEN_PREFIX) &&
    token.length >= OAUTH_ACCESS_TOKEN_PREFIX.length + 16 && token.length <= 200
  if (!isProjectToken(token) && !isOAuth) return { ok: false, reason: "invalid_token" }

  const { data, error } = await client
    .from("mcp_tokens")
    .select("id, workspace_id, agent_id, name, revoked_at, expires_at, mcp_oauth_grants(resource)")
    .eq("token_hash", hashToken(token))
    .eq("is_oauth", isOAuth)
    .maybeSingle()
  if (error || !data) return { ok: false, reason: "invalid_token" }

  const grant = data.mcp_oauth_grants
  if (isOAuth ? !grant || grant.resource !== expectedResource : grant !== null) {
    return { ok: false, reason: "invalid_token" }
  }

  const row: TokenRow = { id: data.id, workspace_id: data.workspace_id, agent_id: data.agent_id, name: data.name }
  if (data.revoked_at) return { ok: false, reason: "revoked", token: row }
  if (data.expires_at && new Date(data.expires_at).getTime() <= now.getTime()) {
    return { ok: false, reason: "expired", token: row }
  }

  // Best effort: a failed touch must not refuse a valid call.
  await client.from("mcp_tokens").update({ last_used_at: now.toISOString() }).eq("id", data.id)

  return {
    ok: true,
    principal: {
      tokenId: data.id,
      tokenName: clientName(data.name),
      workspaceId: data.workspace_id,
      agentId: data.agent_id,
    },
  }
}
