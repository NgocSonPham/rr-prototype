// Server-side plumbing of the connect routes: who is calling, which workspace,
// the service-role client, the encryption key and the app keys to use.
//
// Auth: the caller's Supabase access token comes in the Authorization header
// (fetch) or an `access_token` form field (the Connect form post). Cookies are
// not used, so another site cannot start a connect flow on a member's behalf.
// Never log tokens, secrets or codes from here.

import { createClient, type SupabaseClient, type User } from "@supabase/supabase-js"
import type { Database } from "@rr/db"
import type { ConnectProvider } from "./catalog"
import { ConnectError, envCredentials, type AppCredentials } from "./oauth"

export type Db = SupabaseClient<Database>

/** Key version written next to every encrypted value (bump when rotating CONNECTIONS_ENCRYPTION_KEY). */
export const KEY_VERSION = 1

function supabaseUrl(): string | null {
  return (process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || "").trim() || null
}

/** The service-role client (bypasses RLS). Null when the server has no key. */
export function adminClient(): Db | null {
  const url = supabaseUrl()
  const key = (process.env.SUPABASE_SERVICE_ROLE_KEY ?? "").trim()
  if (!url || !key) return null
  return createClient<Database>(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
}

/** The key that encrypts tokens at rest; null when unset or shorter than 32 characters. */
export function encryptionKey(): string | null {
  const key = (process.env.CONNECTIONS_ENCRYPTION_KEY ?? "").trim()
  return key.length >= 32 ? key : null
}

/** Base URL for redirect URIs: APP_URL, else the request's own origin. */
export function appUrl(request: Request): string {
  const fromEnv = (process.env.APP_URL ?? "").trim().replace(/\/+$/, "")
  return fromEnv || new URL(request.url).origin
}

export type Caller = { user: User; client: Db; name: string }

/** The signed-in caller from a bearer token, with a client that reads through RLS as them. */
export async function callerFromToken(token: string | null | undefined): Promise<Caller> {
  const url = supabaseUrl()
  const anon = (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "").trim()
  if (!url || !anon) throw new ConnectError("server", "Supabase is not configured")
  if (!token) throw new ConnectError("not_signed_in", "no access token")
  const client = createClient<Database>(url, anon, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  })
  const { data, error } = await client.auth.getUser(token)
  if (error || !data.user) throw new ConnectError("not_signed_in", "invalid session")
  const meta = (data.user.user_metadata ?? {}) as Record<string, unknown>
  const name =
    (typeof meta.full_name === "string" && meta.full_name) || (typeof meta.name === "string" && meta.name) || data.user.email || "a member"
  return { user: data.user, client, name }
}

export function bearer(request: Request): string | null {
  const h = request.headers.get("authorization") ?? ""
  const m = /^Bearer\s+(.+)$/i.exec(h)
  return m ? m[1]!.trim() : null
}

/**
 * The workspace to act on: the one asked for if the caller is a member of it,
 * else the caller's active project. Throws `not_member` otherwise.
 */
export async function resolveWorkspace(caller: Caller, requested: string | null): Promise<string> {
  if (requested) {
    if (!/^[0-9a-f-]{36}$/i.test(requested)) throw new ConnectError("not_member", "bad workspace id")
    const { data } = await caller.client.rpc("is_workspace_member", { ws: requested })
    if (data === true) return requested
    throw new ConnectError("not_member", "not a member")
  }
  const { data } = await caller.client.rpc("list_projects" as never)
  const rows = (Array.isArray(data) ? data : []) as { id: string; active: boolean }[]
  const ws = rows.find((r) => r.active)?.id ?? rows[0]?.id
  if (!ws) throw new ConnectError("not_member", "no project")
  return ws
}

/**
 * The signed-in active project, enforced on a write. The browser may name the
 * project it rendered for, but only the signed active-project state decides
 * where a write lands: if the operator switched project since then, the write
 * is refused instead of landing in the project they left.
 */
export async function resolveActiveWorkspace(caller: Caller, requested: string | null): Promise<string> {
  const { data } = await caller.client.rpc("list_projects" as never)
  const rows = (Array.isArray(data) ? data : []) as { id: string; active: boolean }[]
  const active = rows.find((row) => row.active)?.id
  if (!active) throw new ConnectError("not_member", "no project")
  if (requested && requested !== active) throw new ConnectError("not_active_workspace", "the active project changed")
  return active
}

/** The workspace's own app keys if it saved some, else the env keys, else null. */
export async function appCredentials(admin: Db, workspaceId: string, provider: ConnectProvider, key: string | null): Promise<AppCredentials | null> {
  if (key) {
    const { data } = await admin.rpc("connection_credential_get", {
      p_workspace_id: workspaceId,
      p_provider: provider,
      p_kind: "oauth_app",
      p_key: key,
    })
    const p = (data && typeof data === "object" && !Array.isArray(data) ? data : null) as Record<string, unknown> | null
    if (p && typeof p.client_id === "string" && typeof p.client_secret === "string" && p.client_id && p.client_secret) {
      return { clientId: p.client_id, clientSecret: p.client_secret, source: "workspace" }
    }
  }
  return envCredentials(provider, process.env)
}

export type ReturnTo = "connections" | "onboarding"

/** Where a connect flow goes back to. Only the two known pages: never a raw URL. */
export const returnToOf = (v: unknown): ReturnTo => (v === "onboarding" ? "onboarding" : "connections")

/** Redirect back to Connections (or onboarding's connect step) with a result in the query. */
export function backToConnections(base: string, params: Record<string, string>, returnTo: ReturnTo = "connections"): Response {
  const q = new URLSearchParams(params)
  if (returnTo === "onboarding") return Response.redirect(`${base}/onboarding?${q}&step=connect`, 303)
  return Response.redirect(`${base}/?${q}#connections`, 303)
}

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  })
}

export function errorCode(error: unknown): string {
  return error instanceof ConnectError ? error.code : "server"
}
