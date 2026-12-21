// "Bring your own keys": the format checks for what a workspace member may
// paste. Errors name the field, never echo the value.

import type { ConnectProvider } from "./catalog"

export type CredentialKind = "oauth_app" | "page_token"

export type KeysResult =
  | { ok: true; kind: CredentialKind; payload: Record<string, string> }
  | { ok: false; field: string; message: string }

const CLIENT_ID: Record<ConnectProvider, { re: RegExp; message: string }> = {
  linkedin: { re: /^[A-Za-z0-9]{8,40}$/, message: "A LinkedIn Client ID is 8 to 40 letters and digits." },
  facebook: { re: /^\d{6,25}$/, message: "A Facebook App ID is digits only." },
  google: { re: /^[A-Za-z0-9-]{6,100}\.apps\.googleusercontent\.com$/, message: "A Google Client ID ends with .apps.googleusercontent.com." },
}

const str = (v: unknown) => (typeof v === "string" ? v.trim() : "")

export function isCredentialKind(v: unknown): v is CredentialKind {
  return v === "oauth_app" || v === "page_token"
}

/** Validates pasted keys. Facebook also takes a Page token + Page ID instead of an app. */
export function validateKeys(provider: ConnectProvider, kind: unknown, values: unknown): KeysResult {
  const v = (values && typeof values === "object" ? values : {}) as Record<string, unknown>
  if (kind === "oauth_app") {
    const clientId = str(v.client_id)
    const clientSecret = str(v.client_secret)
    const rule = CLIENT_ID[provider]
    if (!rule.re.test(clientId)) return { ok: false, field: "client_id", message: rule.message }
    if (!/^[\x21-\x7e]{8,256}$/.test(clientSecret)) return { ok: false, field: "client_secret", message: "The secret should be 8 to 256 characters with no spaces." }
    return { ok: true, kind, payload: { client_id: clientId, client_secret: clientSecret } }
  }
  if (kind === "page_token") {
    if (provider !== "facebook") return { ok: false, field: "kind", message: "Only Facebook takes a Page token." }
    const pageId = str(v.page_id)
    const pageToken = str(v.page_token)
    if (!/^\d{5,25}$/.test(pageId)) return { ok: false, field: "page_id", message: "A Page ID is digits only (Page > About > Page transparency, or the Page's URL)." }
    if (!/^EA[A-Za-z0-9]{30,1024}$/.test(pageToken)) return { ok: false, field: "page_token", message: "A Page access token starts with EA and has only letters and digits." }
    return { ok: true, kind, payload: { page_id: pageId, page_token: pageToken } }
  }
  return { ok: false, field: "kind", message: "Unknown key type." }
}
