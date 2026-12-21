// What a platform card on the Connections page shows, from the `connections`
// rows (read through RLS), the server's setup status and the workspace's saved
// own keys. Pure, so it is tested without React.

import { PROVIDERS_INFO, daysLeft, effectiveStatus, googleCalendarUrl, type ConnectProvider, type ConnectionStatus } from "./catalog"

export type ConnectionRow = {
  id: string
  provider: string
  kind: string
  auth_method?: string
  external_account_id: string
  display_name: string | null
  handle: string | null
  avatar_url: string | null
  capabilities: string[]
  status: string
  status_reason: string | null
  expires_at: string | null
  updated_at: string
  /** Non-secret settings (Google: calendar_id, calendar_sync, calendar_synced_at, calendar_error). */
  meta?: unknown
}

export type SavedCredential = { provider: string; kind: string; saved_at: string; saved_by_name: string | null }

export type CardState = "not_connected" | "setup_needed" | ConnectionStatus

export type CardAccount = {
  id: string
  name: string
  sub: string | null
  avatarUrl: string | null
  status: ConnectionStatus
  capabilities: string[]
  daysLeft: number | null
  /** Facebook: the Page the crew posts to (meta.primary). */
  primary: boolean
}

export type ProviderCard = {
  provider: ConnectProvider
  state: CardState
  accounts: CardAccount[]
  /** Union of what the connected accounts may do. */
  capabilities: string[]
  /** Facebook: a pasted Page token is in use (no OAuth Page). */
  pastedPageToken: boolean
  /** Connect can start: app keys + encryption key on the server. */
  ready: boolean
  /** Smallest days-left over the accounts that expire. */
  daysLeft: number | null
  /** Google: the posting calendar, or null on other providers / without a Google account. */
  calendar: CalendarSync | null
}

/** The Google posting calendar of a workspace, as the Connections card and the Calendar page show it. */
export type CalendarSync = {
  connectionId: string
  /** The account was connected with "Posting calendar" (else: Reconnect to turn on). */
  granted: boolean
  /** A member has not turned it off. */
  enabled: boolean
  /** The "Revenues Rocket" calendar the worker created; null until the first sync. */
  calendarId: string | null
  /** Opens that calendar in Google Calendar. */
  url: string | null
  syncedAt: string | null
  error: string | null
}

function metaOf(row: ConnectionRow): Record<string, unknown> {
  return row.meta && typeof row.meta === "object" && !Array.isArray(row.meta) ? (row.meta as Record<string, unknown>) : {}
}

/** The posting calendar from the workspace's Google rows (the newest live one); null without one. */
export function calendarSync(rows: readonly ConnectionRow[]): CalendarSync | null {
  const row = rows
    .filter((r) => r.provider === "google" && r.status !== "revoked" && r.status !== "expired")
    .sort((a, b) => b.updated_at.localeCompare(a.updated_at))[0]
  if (!row) return null
  const meta = metaOf(row)
  const calendarId = typeof meta.calendar_id === "string" && meta.calendar_id !== "" ? meta.calendar_id : null
  return {
    connectionId: row.id,
    granted: row.capabilities.includes("calendar"),
    enabled: meta.calendar_sync !== false,
    calendarId,
    url: calendarId ? googleCalendarUrl(calendarId) : null,
    syncedAt: typeof meta.calendar_synced_at === "string" ? meta.calendar_synced_at : null,
    error: typeof meta.calendar_error === "string" && meta.calendar_error !== "" ? meta.calendar_error : null,
  }
}

const RANK: Record<CardState, number> = {
  expired: 5,
  needs_attention: 4,
  limited: 3,
  connected: 2,
  setup_needed: 1,
  not_connected: 0,
  revoked: 0,
}

export function providerCard(
  provider: ConnectProvider,
  rows: readonly ConnectionRow[],
  ready: boolean,
  credentials: readonly SavedCredential[],
  now: Date = new Date(),
): ProviderCard {
  const info = PROVIDERS_INFO[provider]
  const accounts: CardAccount[] = rows
    .filter((r) => r.provider === provider && r.status !== "revoked")
    .sort((a, b) => (a.display_name ?? "").localeCompare(b.display_name ?? ""))
    .map((r) => ({
      id: r.id,
      name: r.display_name ?? r.external_account_id,
      sub: r.kind === "page" ? "Facebook Page" : r.handle,
      avatarUrl: r.avatar_url,
      status: effectiveStatus(r, info.warnDays, now),
      capabilities: r.capabilities,
      daysLeft: daysLeft(r.expires_at, now),
      primary: metaOf(r).primary === true,
    }))
  const pastedPageToken = provider === "facebook" && credentials.some((c) => c.provider === "facebook" && c.kind === "page_token")
  const capabilities = [...new Set(accounts.filter((a) => a.status !== "expired").flatMap((a) => a.capabilities))]
  let state: CardState
  if (accounts.length > 0) {
    // The card shows the most urgent account state.
    state = accounts.map((a) => a.status as CardState).reduce((a, b) => (RANK[b] > RANK[a] ? b : a))
  } else if (pastedPageToken) {
    state = "connected"
  } else {
    state = ready ? "not_connected" : "setup_needed"
  }
  if (pastedPageToken && accounts.length === 0) capabilities.push("publish")
  const expiring = accounts.map((a) => a.daysLeft).filter((d): d is number => d !== null)
  return {
    provider,
    state,
    accounts,
    capabilities,
    pastedPageToken,
    ready,
    daysLeft: expiring.length ? Math.min(...expiring) : null,
    calendar: provider === "google" ? calendarSync(rows) : null,
  }
}

export const STATE_LABEL: Record<CardState, string> = {
  not_connected: "Not connected",
  setup_needed: "Setup needed",
  connected: "Connected",
  limited: "Limited",
  needs_attention: "Needs attention",
  expired: "Expired",
  revoked: "Not connected",
}

/** "saved 10 Dec by Sonny" for a saved own key. */
export function savedLabel(c: SavedCredential): string {
  const d = new Date(c.saved_at)
  const date = Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })
  return `saved ${date}${c.saved_by_name ? ` by ${c.saved_by_name}` : ""}`.trim()
}
