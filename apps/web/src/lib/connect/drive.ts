// POST /api/connect/drive-token: a short-lived Google access token for the
// Google Picker (the documented Picker pattern: the Picker runs in the browser
// and needs an OAuth token). It returns ONLY the access token of the signed-in
// member's workspace Google connection, which was granted with the
// non-sensitive `drive.file` scope (plus openid/email/profile) and lives at
// most one hour. The refresh token, client secret and every other token stay
// on the server. An access token older than 45 minutes is refreshed first.
// Nothing here logs a token.

import { ConnectError, refreshGoogleAccessToken, type FetchLike } from "./oauth"
import { KEY_VERSION, adminClient, appCredentials, bearer, callerFromToken, encryptionKey, errorCode, json, resolveWorkspace, type Db } from "./server"

/** Google access tokens last 3600 s; refresh one older than this before handing it out. */
export const DRIVE_TOKEN_REFRESH_AFTER_S = 45 * 60
const GOOGLE_TOKEN_LIFETIME_S = 3600
const DRIVE_FILE_SCOPE = "https://www.googleapis.com/auth/drive.file"

export type DriveTokenRow = {
  connection_id: string
  access_token: string
  refresh_token: string | null
  token_updated_at: string
}

export type DriveTokenResult = { accessToken: string; expiresIn: number; refreshed: boolean }

/**
 * The token to hand the Picker: the stored one while young, else a refreshed
 * one (stored back through `store`). Pure apart from the injected calls.
 */
export async function pickerToken(options: {
  row: DriveTokenRow
  refresh: (refreshToken: string) => Promise<{ accessToken: string; refreshToken: string | null; expiresIn: number | null }>
  store: (accessToken: string, refreshToken: string | null) => Promise<void>
  now?: number
}): Promise<DriveTokenResult> {
  const now = options.now ?? Date.now()
  const age = Math.max(0, Math.floor((now - Date.parse(options.row.token_updated_at)) / 1000))
  if (age < DRIVE_TOKEN_REFRESH_AFTER_S || !options.row.refresh_token) {
    if (age >= GOOGLE_TOKEN_LIFETIME_S) throw new ConnectError("needs_reconnect", "the stored token is too old and cannot be refreshed")
    return { accessToken: options.row.access_token, expiresIn: GOOGLE_TOKEN_LIFETIME_S - age, refreshed: false }
  }
  const next = await options.refresh(options.row.refresh_token)
  await options.store(next.accessToken, next.refreshToken)
  return { accessToken: next.accessToken, expiresIn: next.expiresIn ?? GOOGLE_TOKEN_LIFETIME_S, refreshed: true }
}

const doFetch: FetchLike = (input, init) => fetch(input, init)

async function readBody(request: Request): Promise<Record<string, unknown>> {
  const body = (await request.json().catch(() => ({}))) as unknown
  return body && typeof body === "object" && !Array.isArray(body) ? (body as Record<string, unknown>) : {}
}

async function markNeedsReconnect(admin: Db, connectionId: string): Promise<void> {
  await admin
    .from("connections")
    .update({ status: "needs_attention", status_reason: "Google stopped accepting the connection: reconnect Google Drive.", updated_at: new Date().toISOString() })
    .eq("id", connectionId)
    .neq("status", "revoked")
}

/** POST /api/connect/drive-token {workspace?} → {ok, accessToken, expiresIn, appId}. */
export async function driveToken(request: Request, f: FetchLike = doFetch): Promise<Response> {
  try {
    const caller = await callerFromToken(bearer(request))
    const body = await readBody(request)
    const workspaceId = await resolveWorkspace(caller, typeof body.workspace === "string" ? body.workspace : null)
    const admin = adminClient()
    if (!admin) throw new ConnectError("server", "SUPABASE_SERVICE_ROLE_KEY is not set")
    const key = encryptionKey()
    if (!key) throw new ConnectError("no_encryption_key", "CONNECTIONS_ENCRYPTION_KEY is not set")

    const { data } = await admin.rpc("google_drive_token", { ws: workspaceId, p_key: key })
    const row = (data?.[0] ?? null) as DriveTokenRow | null
    if (!row?.access_token) throw new ConnectError("not_connected", "no Google connection that may read picked files")
    // The connection must hold drive.file, the only Drive scope the Picker needs.
    const { data: conn } = await admin.from("connections").select("scopes").eq("id", row.connection_id).maybeSingle()
    if (!conn || !(conn.scopes ?? []).includes(DRIVE_FILE_SCOPE)) throw new ConnectError("not_connected", "the connection has no drive.file scope")

    const app = await appCredentials(admin, workspaceId, "google", key)
    let result: DriveTokenResult
    try {
      result = await pickerToken({
        row,
        refresh: async (refreshToken) => {
          if (!app) throw new ConnectError("not_configured", "google has no app keys")
          return refreshGoogleAccessToken(refreshToken, app, f)
        },
        store: async (accessToken, refreshToken) => {
          const { error } = await admin.rpc("connection_secret_put", {
            p_connection_id: row.connection_id,
            p_access_token: accessToken,
            p_refresh_token: refreshToken,
            p_key: key,
            p_key_version: KEY_VERSION,
          })
          if (error) throw new ConnectError("server", "could not store the refreshed token")
        },
      })
    } catch (error) {
      if (error instanceof ConnectError && error.code === "needs_reconnect") await markNeedsReconnect(admin, row.connection_id)
      throw error
    }
    const appId = (process.env.NEXT_PUBLIC_GOOGLE_APP_ID ?? "").trim() || null
    return json({ ok: true, accessToken: result.accessToken, expiresIn: result.expiresIn, appId })
  } catch (error) {
    return json({ ok: false, error: errorCode(error) }, 400)
  }
}
