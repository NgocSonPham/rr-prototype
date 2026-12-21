// The connect route handlers (start, callback, disconnect, keys, status).
// The files under app/api/connect only route to these.
//
// Every route is a POST: the local demo is a static export, where only GET
// handlers that need no request can exist, and a POST also keeps the OAuth
// start out of reach of a plain link from another site. The provider redirects
// to the static page /connect/<provider>/callback, which posts code + state
// here with the member's session.

import { isPrimaryPage, pageMatchingBrand } from "./page-match"
import {
  CONNECT_PROVIDERS,
  PROVIDERS_INFO,
  cleanCapabilities,
  grantedCapabilities,
  isConnectProvider,
  scopesFor,
  type ConnectProvider,
} from "./catalog"
import { isCredentialKind, validateKeys } from "./keys"
import {
  ConnectError,
  buildAuthorizeUrl,
  envCredentials,
  exchangeCode,
  fetchFacebookGrantedScopes,
  fetchFacebookPages,
  fetchIdentity,
  pkcePair,
  randomState,
  redirectUri,
  revokeAtProvider,
  usesPkce,
  type FetchLike,
} from "./oauth"
import {
  KEY_VERSION,
  adminClient,
  appCredentials,
  appUrl,
  backToConnections,
  bearer,
  callerFromToken,
  encryptionKey,
  errorCode,
  json,
  resolveWorkspace,
  returnToOf,
  type Db,
  type ReturnTo,
} from "./server"

export type ProviderParams = { params: Promise<{ provider: string }> }

/** Prerender list for the static export: one entry per provider. */
export function providerParams() {
  return CONNECT_PROVIDERS.map((provider) => ({ provider }))
}

const doFetch: FetchLike = (input, init) => fetch(input, init)

function str(v: unknown): string | null {
  return typeof v === "string" && v.trim() !== "" ? v.trim() : null
}

async function readBody(request: Request): Promise<Record<string, unknown>> {
  const body = (await request.json().catch(() => ({}))) as unknown
  return body && typeof body === "object" && !Array.isArray(body) ? (body as Record<string, unknown>) : {}
}

function requireAdmin(): Db {
  const admin = adminClient()
  if (!admin) throw new ConnectError("server", "SUPABASE_SERVICE_ROLE_KEY is not set")
  return admin
}

function requireKey(): string {
  const key = encryptionKey()
  if (!key) throw new ConnectError("no_encryption_key", "CONNECTIONS_ENCRYPTION_KEY is not set")
  return key
}

/** POST /api/connect/<provider>/start (form post): to the provider's sign-in page. */
export async function startConnect(request: Request, ctx: ProviderParams): Promise<Response> {
  const { provider } = await ctx.params
  const base = appUrl(request)
  if (!isConnectProvider(provider)) return backToConnections(base, { connect_error: "server" })
  let returnTo: ReturnTo = "connections"
  try {
    const form = await request.formData()
    returnTo = returnToOf(str(form.get("return_to")))
    const caller = await callerFromToken(str(form.get("access_token")) ?? bearer(request))
    const workspaceId = await resolveWorkspace(caller, str(form.get("workspace")))
    const capabilities = cleanCapabilities(
      provider,
      form.getAll("capabilities").flatMap((v) => String(v).split(",")).map((v) => v.trim()),
    )
    if (capabilities.length === 0) throw new ConnectError("no_capabilities", "nothing picked")
    const admin = requireAdmin()
    const key = requireKey()
    const app = await appCredentials(admin, workspaceId, provider, key)
    if (!app) throw new ConnectError("not_configured", `${provider} has no app keys`)

    const state = randomState()
    const pkce = usesPkce(provider) ? pkcePair() : null
    await admin.from("oauth_states").delete().lt("expires_at", new Date().toISOString())
    const { error } = await admin.from("oauth_states").insert({
      state,
      workspace_id: workspaceId,
      provider,
      user_id: caller.user.id,
      code_verifier: pkce?.verifier ?? null,
      capabilities,
      return_to: returnTo,
    })
    if (error) throw new ConnectError("server", "could not save the OAuth state")

    const url = buildAuthorizeUrl({
      provider,
      clientId: app.clientId,
      redirectUri: redirectUri(provider, base),
      scopes: scopesFor(provider, capabilities),
      state,
      ...(pkce ? { codeChallenge: pkce.challenge } : {}),
    })
    return Response.redirect(url, 303)
  } catch (error) {
    return backToConnections(base, { connect_error: errorCode(error), provider }, returnTo)
  }
}

type StateRow = {
  workspace_id: string
  user_id: string
  code_verifier: string | null
  capabilities: string[]
  expires_at: string
  return_to: string | null
}

/** POST /api/connect/<provider>/callback {code, state} or {error, state}: finish the connection. */
export async function finishConnect(request: Request, ctx: ProviderParams, f: FetchLike = doFetch): Promise<Response> {
  const { provider } = await ctx.params
  if (!isConnectProvider(provider)) return json({ ok: false, error: "server" }, 404)
  // Known once the state row was read; sent back so the page returns where the flow started.
  let returnTo: ReturnTo | null = null
  try {
    const body = await readBody(request)
    const caller = await callerFromToken(bearer(request))
    const admin = requireAdmin()
    const stateValue = str(body.state)
    if (!stateValue) throw new ConnectError("bad_state", "no state")
    // Single use: read and delete in one statement.
    const { data: rows } = await admin.from("oauth_states").delete().eq("state", stateValue).eq("provider", provider).select()
    const state = (rows?.[0] ?? null) as StateRow | null
    if (!state || state.user_id !== caller.user.id || Date.parse(state.expires_at) < Date.now()) {
      throw new ConnectError("bad_state", "unknown, expired or foreign state")
    }
    returnTo = returnToOf(state.return_to)
    if (str(body.error)) throw new ConnectError("denied", "the user cancelled")
    const code = str(body.code)
    if (!code) throw new ConnectError("bad_state", "no code")

    const key = requireKey()
    const app = await appCredentials(admin, state.workspace_id, provider, key)
    if (!app) throw new ConnectError("not_configured", `${provider} has no app keys`)
    const tokens = await exchangeCode({
      provider,
      code,
      app,
      redirectUri: redirectUri(provider, appUrl(request)),
      codeVerifier: state.code_verifier,
      fetch: f,
    })

    const now = new Date()
    const saved = await (provider === "facebook"
      ? saveFacebookPages(admin, key, state, caller.user.id, tokens.accessToken, f)
      : savePersonal(admin, key, provider, state, caller.user.id, tokens, f, now))
    return json({ ok: true, provider, accounts: saved, return_to: returnTo })
  } catch (error) {
    // The reason only (provider status / our step), never a code or token.
    console.warn(`[connect] ${provider} callback failed: ${errorCode(error)}: ${String((error as Error)?.message ?? error).slice(0, 200)}`)
    return json({ ok: false, error: errorCode(error), ...(returnTo ? { return_to: returnTo } : {}) }, 400)
  }
}

async function savePersonal(
  admin: Db,
  key: string,
  provider: ConnectProvider,
  state: StateRow,
  userId: string,
  tokens: Awaited<ReturnType<typeof exchangeCode>>,
  f: FetchLike,
  now: Date,
): Promise<number> {
  const identity = await fetchIdentity(provider, tokens.accessToken, f)
  const capabilities = grantedCapabilities(provider, state.capabilities, tokens.scopes)
  const missing = cleanCapabilities(provider, state.capabilities).length > capabilities.length
  // A refresh token keeps Google alive; LinkedIn's 60-day token cannot be refreshed.
  const expiresAt = tokens.expiresIn && !tokens.refreshToken ? new Date(now.getTime() + tokens.expiresIn * 1000).toISOString() : null
  const { data, error } = await admin
    .from("connections")
    .upsert(
      {
        workspace_id: state.workspace_id,
        provider,
        kind: PROVIDERS_INFO[provider].kind,
        auth_method: "oauth",
        external_account_id: identity.id,
        display_name: identity.name,
        handle: identity.email,
        avatar_url: identity.avatarUrl,
        scopes: tokens.scopes ?? scopesFor(provider, state.capabilities),
        capabilities,
        status: missing ? "limited" : "connected",
        status_reason: missing ? "Some permissions were not granted." : null,
        expires_at: expiresAt,
        connected_by: userId,
        revoked_at: null,
        last_checked_at: now.toISOString(),
        updated_at: now.toISOString(),
      },
      { onConflict: "workspace_id,provider,external_account_id" },
    )
    .select("id")
    .single()
  if (error || !data) throw new ConnectError("server", `could not save the connection: ${error?.message ?? "no row"}`)
  await putSecret(admin, data.id, tokens.accessToken, tokens.refreshToken, key)
  return 1
}

async function saveFacebookPages(admin: Db, key: string, state: StateRow, userId: string, userToken: string, f: FetchLike): Promise<number> {
  const me = await fetchIdentity("facebook", userToken, f)
  const granted = await fetchFacebookGrantedScopes(userToken, f)
  const pages = await fetchFacebookPages(userToken, f)
  if (pages.length === 0) throw new ConnectError("no_pages", "no pages granted")
  const capabilities = grantedCapabilities("facebook", state.capabilities, granted)
  const missing = cleanCapabilities("facebook", state.capabilities).length > capabilities.length
  const now = new Date().toISOString()
  for (const page of pages) {
    const { data, error } = await admin
      .from("connections")
      .upsert(
        {
          workspace_id: state.workspace_id,
          provider: "facebook",
          kind: "page",
          auth_method: "oauth",
          external_account_id: page.id,
          granted_by_account_id: me.id,
          display_name: page.name,
          handle: me.name,
          avatar_url: page.avatarUrl,
          scopes: granted ?? scopesFor("facebook", state.capabilities),
          capabilities,
          status: missing ? "limited" : "connected",
          status_reason: missing ? "Some permissions were not granted." : null,
          // A Page token from a long-lived user token does not expire.
          expires_at: null,
          connected_by: userId,
          revoked_at: null,
          last_checked_at: now,
          updated_at: now,
        },
        { onConflict: "workspace_id,provider,external_account_id" },
      )
      .select("id")
      .single()
    if (error || !data) throw new ConnectError("server", "could not save the Page")
    await putSecret(admin, data.id, page.accessToken, null, key)
  }
  await pickPageByBrand(admin, state.workspace_id)
  return pages.length
}

/**
 * With no Page picked yet, the Page named like the project becomes the one the
 * crew posts to ("Moozie" for the Moozie project). No match: nothing is picked
 * and the app asks the owner; never the first Page in the list.
 */
async function pickPageByBrand(admin: Db, workspaceId: string): Promise<void> {
  const [{ data: ws }, { data: rows }] = await Promise.all([
    admin.from("workspaces").select("name").eq("id", workspaceId).maybeSingle(),
    admin.from("connections").select("id, display_name, meta").eq("workspace_id", workspaceId).eq("provider", "facebook").eq("kind", "page").is("revoked_at", null),
  ])
  const pages = (rows ?? []) as { id: string; display_name: string | null; meta: unknown }[]
  if (pages.length < 2 || pages.some((p) => isPrimaryPage(p.meta))) return
  const match = pageMatchingBrand(pages, (ws as { name?: string } | null)?.name)
  if (match) await admin.rpc("set_primary_facebook_page", { p_connection_id: match.id })
}

async function putSecret(admin: Db, connectionId: string, access: string, refresh: string | null, key: string) {
  const { error } = await admin.rpc("connection_secret_put", {
    p_connection_id: connectionId,
    p_access_token: access,
    p_refresh_token: refresh,
    p_key: key,
    p_key_version: KEY_VERSION,
  })
  if (error) throw new ConnectError("server", `could not store the token: ${error?.message ?? ""}`)
}

/** POST /api/connect/<provider>/disconnect {connectionId}: revoke, mark revoked, delete the secret. */
export async function disconnect(request: Request, ctx: ProviderParams, f: FetchLike = doFetch): Promise<Response> {
  const { provider } = await ctx.params
  if (!isConnectProvider(provider)) return json({ ok: false, error: "server" }, 404)
  try {
    const caller = await callerFromToken(bearer(request))
    const body = await readBody(request)
    const id = str(body.connectionId)
    if (!id) throw new ConnectError("server", "no connection id")
    // Read through RLS as the caller: a row they cannot see is not theirs to disconnect.
    const { data: row } = await caller.client
      .from("connections")
      .select("id, workspace_id, provider, granted_by_account_id")
      .eq("id", id)
      .eq("provider", provider)
      .maybeSingle()
    if (!row) throw new ConnectError("not_member", "connection not visible")
    const admin = requireAdmin()
    const key = encryptionKey()

    let accessToken: string | null = null
    if (key) {
      const { data } = await admin.rpc("connection_secret_get", { p_connection_id: row.id, p_key: key })
      accessToken = data?.[0]?.access_token ?? null
    }
    const app = await appCredentials(admin, row.workspace_id, provider, key)

    let others = 0
    if (provider === "facebook" && row.granted_by_account_id) {
      const { count } = await admin
        .from("connections")
        .select("id", { count: "exact", head: true })
        .eq("workspace_id", row.workspace_id)
        .eq("provider", "facebook")
        .eq("granted_by_account_id", row.granted_by_account_id)
        .neq("id", row.id)
        .neq("status", "revoked")
      others = count ?? 0
    }
    // Facebook's grant covers every Page of that user: revoke it only with the last Page.
    const revoked =
      provider === "facebook" && others > 0
        ? false
        : await revokeAtProvider({ provider, app, accessToken, facebookUserId: row.granted_by_account_id, fetch: f })

    const now = new Date().toISOString()
    await admin.from("connection_secrets").delete().eq("connection_id", row.id)
    const { error } = await admin
      .from("connections")
      .update({ status: "revoked", revoked_at: now, capabilities: [], updated_at: now, status_reason: "Disconnected in the app." })
      .eq("id", row.id)
    if (error) throw new ConnectError("server", "could not update the connection")
    return json({ ok: true, revokedAtProvider: revoked })
  } catch (error) {
    return json({ ok: false, error: errorCode(error) }, 400)
  }
}

/** POST /api/connect/<provider>/keys {kind, values, workspace?}: save the workspace's own keys. */
export async function saveKeys(request: Request, ctx: ProviderParams): Promise<Response> {
  const { provider } = await ctx.params
  if (!isConnectProvider(provider)) return json({ ok: false, error: "server" }, 404)
  try {
    const caller = await callerFromToken(bearer(request))
    const body = await readBody(request)
    const workspaceId = await resolveWorkspace(caller, str(body.workspace))
    const checked = validateKeys(provider, body.kind, body.values)
    if (!checked.ok) return json({ ok: false, error: "invalid", field: checked.field, message: checked.message }, 400)
    const admin = requireAdmin()
    const key = requireKey()
    const { error } = await admin.rpc("connection_credential_put", {
      p_workspace_id: workspaceId,
      p_provider: provider,
      p_kind: checked.kind,
      p_payload: checked.payload,
      p_saved_by: caller.user.id,
      p_saved_by_name: caller.name,
      p_key: key,
      p_key_version: KEY_VERSION,
    })
    if (error) throw new ConnectError("server", "could not save the keys")
    return json({ ok: true })
  } catch (error) {
    return json({ ok: false, error: errorCode(error) }, 400)
  }
}

/** DELETE /api/connect/<provider>/keys {kind, workspace?}: remove the workspace's own keys. */
export async function removeKeys(request: Request, ctx: ProviderParams): Promise<Response> {
  const { provider } = await ctx.params
  if (!isConnectProvider(provider)) return json({ ok: false, error: "server" }, 404)
  try {
    const caller = await callerFromToken(bearer(request))
    const body = await readBody(request)
    if (!isCredentialKind(body.kind)) return json({ ok: false, error: "invalid", field: "kind" }, 400)
    const workspaceId = await resolveWorkspace(caller, str(body.workspace))
    const admin = requireAdmin()
    const { error } = await admin
      .from("connection_credentials")
      .delete()
      .eq("workspace_id", workspaceId)
      .eq("provider", provider)
      .eq("kind", body.kind)
    if (error) throw new ConnectError("server", "could not remove the keys")
    return json({ ok: true })
  } catch (error) {
    return json({ ok: false, error: errorCode(error) }, 400)
  }
}

export type ProviderSetup = {
  /** True when Connect can work: app keys (workspace or env) and the encryption key are there. */
  ready: boolean
  appKeys: "workspace" | "env" | null
  redirectUri: string
}

export type ConnectStatus = {
  ok: true
  workspaceId: string
  encryption: boolean
  server: boolean
  providers: Record<ConnectProvider, ProviderSetup>
  credentials: { provider: string; kind: string; saved_at: string; saved_by_name: string | null }[]
}

/** POST /api/connect/status {workspace?}: what is set up. Never returns a key or token. */
export async function connectStatus(request: Request): Promise<Response> {
  try {
    const caller = await callerFromToken(bearer(request))
    const body = await readBody(request)
    const workspaceId = await resolveWorkspace(caller, str(body.workspace))
    const { data: creds } = await caller.client.rpc("connection_credentials_status", { ws: workspaceId })
    const credentials = creds ?? []
    const encryption = encryptionKey() !== null
    const server = adminClient() !== null
    const base = appUrl(request)
    const providers = Object.fromEntries(
      CONNECT_PROVIDERS.map((p) => {
        const own = credentials.some((c) => c.provider === p && c.kind === "oauth_app")
        const appKeys = own ? "workspace" : envCredentials(p, process.env) ? "env" : null
        return [p, { ready: appKeys !== null && encryption && server, appKeys, redirectUri: redirectUri(p, base) }]
      }),
    ) as Record<ConnectProvider, ProviderSetup>
    const status: ConnectStatus = { ok: true, workspaceId, encryption, server, providers, credentials }
    return json(status)
  } catch (error) {
    return json({ ok: false, error: errorCode(error) }, 400)
  }
}
