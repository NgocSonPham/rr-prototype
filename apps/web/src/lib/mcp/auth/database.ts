import { createClient } from "@supabase/supabase-js"
import type { Database } from "@rr/db"
import { AUTH_METHODS, OAuthProblem, UUID } from "./protocol"

type OAuthClient = {
  id: string
  issuer: string
  name: string
  redirect_uris: string[]
  auth_method: typeof AUTH_METHODS[number]
  secret_hash: string | null
  refresh_allowed: boolean
}

type AuthorizationCode = {
  code_hash: string
  client_id: string
  user_id: string
  workspace_id: string
  agent_id: string | null
  redirect_uri: string
  resource: string
  code_challenge: string
}

type OAuthTable<Row, Insert = Row> = {
  Row: Row
  Insert: Insert
  Update: Partial<Row>
  Relationships: []
}

type OAuthDatabase = {
  public: Database["public"] & {
    Tables: {
      mcp_oauth_clients: OAuthTable<OAuthClient, Omit<OAuthClient, "id">>
      mcp_oauth_codes: OAuthTable<AuthorizationCode>
      // The active project (20261210040000_projects), not in the generated types.
      member_settings: OAuthTable<{ user_id: string; active_workspace_id: string | null; updated_at: string }>
    }
    Functions: {
      mcp_oauth_can_authorize: {
        Args: { p_workspace_id: string; p_user_id: string }
        Returns: boolean
      }
      mcp_oauth_exchange_code: {
        Args: {
          p_code_hash: string
          p_client_id: string
          p_redirect_uri: string
          p_resource: string
          p_code_challenge: string
          p_access_hash: string
          p_refresh_hash: string
        }
        Returns: boolean
      }
      mcp_oauth_refresh: {
        Args: {
          p_refresh_hash: string
          p_client_id: string
          p_resource: string
          p_access_hash: string
          p_new_refresh_hash: string
        }
        Returns: boolean
      }
      mcp_oauth_revoke: {
        Args: { p_token_hash: string; p_client_id: string; p_resource: string }
        Returns: undefined
      }
    }
  }
}

export function oauthDatabase() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? process.env.SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.SUPABASE_SERVICE_KEY
  if (!url || !key) throw new OAuthProblem("temporarily_unavailable", "OAuth is unavailable.", 503)
  return createClient<OAuthDatabase>(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  })
}

export type OAuthDatabaseClient = ReturnType<typeof oauthDatabase>

export async function findClient(
  db: OAuthDatabaseClient,
  id: string | null,
  issuerUrl: string,
): Promise<OAuthClient | null> {
  if (!id || !UUID.test(id)) return null
  const { data, error } = await db.from("mcp_oauth_clients").select("*")
    .eq("id", id).eq("issuer", issuerUrl).maybeSingle()
  if (error) throw error
  return data
}
