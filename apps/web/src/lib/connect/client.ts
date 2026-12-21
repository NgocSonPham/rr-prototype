"use client"

// Browser side of the connect routes. Sends the member's Supabase access token
// as a bearer header (never a provider token: those never reach the browser).

import { getClient } from "../data/client"
import type { ConnectProvider } from "./catalog"
import type { ConnectStatus } from "./handlers"
import type { CredentialKind } from "./keys"

export type { ConnectStatus }

export async function accessToken(): Promise<string | null> {
  const client = getClient()
  if (!client) return null
  const { data } = await client.auth.getSession()
  return data.session?.access_token ?? null
}

/** `return_to` is set by the OAuth callback once it read the flow's state. */
type CallError = { ok: false; error: string; field?: string; message?: string; return_to?: string }

async function call<T>(path: string, method: "POST" | "DELETE", body: unknown): Promise<T | CallError> {
  const token = await accessToken()
  if (!token) return { ok: false, error: "not_signed_in" }
  try {
    const res = await fetch(path, {
      method,
      headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
    })
    if (res.status === 404 || res.status === 405) return { ok: false, error: "no_server" }
    return (await res.json()) as T
  } catch {
    return { ok: false, error: "no_server" }
  }
}

export function fetchConnectStatus(workspace?: string) {
  return call<ConnectStatus>("/api/connect/status", "POST", workspace ? { workspace } : {})
}

export function finishConnect(provider: ConnectProvider, params: { code?: string | null; state?: string | null; error?: string | null }) {
  return call<{ ok: true; provider: string; accounts: number; return_to?: string }>(
    `/api/connect/${provider}/callback`,
    "POST",
    params,
  )
}

export function disconnectConnection(provider: ConnectProvider, connectionId: string) {
  return call<{ ok: true; revokedAtProvider: boolean }>(`/api/connect/${provider}/disconnect`, "POST", { connectionId })
}

export function saveOwnKeys(provider: ConnectProvider, kind: CredentialKind, values: Record<string, string>, workspace?: string) {
  return call<{ ok: true }>(`/api/connect/${provider}/keys`, "POST", { kind, values, ...(workspace ? { workspace } : {}) })
}

export function removeOwnKeys(provider: ConnectProvider, kind: CredentialKind, workspace?: string) {
  return call<{ ok: true }>(`/api/connect/${provider}/keys`, "DELETE", { kind, ...(workspace ? { workspace } : {}) })
}

/**
 * Starts the OAuth flow: a real form post (a navigation), so the browser
 * follows the route's redirect to the provider. The session token goes in the
 * body, not the URL.
 */
export async function startConnect(
  provider: ConnectProvider,
  capabilities: string[],
  workspace?: string,
  returnTo?: "connections" | "onboarding",
): Promise<string | null> {
  const token = await accessToken()
  if (!token) return "not_signed_in"
  const form = document.createElement("form")
  form.method = "POST"
  form.action = `/api/connect/${provider}/start`
  form.style.display = "none"
  const add = (name: string, value: string) => {
    const input = document.createElement("input")
    input.type = "hidden"
    input.name = name
    input.value = value
    form.appendChild(input)
  }
  add("access_token", token)
  if (workspace) add("workspace", workspace)
  if (returnTo) add("return_to", returnTo)
  for (const c of capabilities) add("capabilities", c)
  document.body.appendChild(form)
  form.submit()
  return null
}

/**
 * A short-lived Google access token (drive.file) for the Google Picker. Kept in
 * memory only for the Picker; never stored or logged.
 */
export function fetchDriveToken(workspace?: string) {
  return call<{ ok: true; accessToken: string; expiresIn: number; appId: string | null }>("/api/connect/drive-token", "POST", workspace ? { workspace } : {})
}
