"use client"

// The Google posting calendar of the workspace (Connections card, Calendar
// page): read live from `connections` (meta.calendar_id, meta.calendar_sync),
// turned on/off with the `set_google_calendar_sync` RPC (members only). The
// worker does the syncing; nothing here talks to Google.

import { calendarSync, type CalendarSync, type ConnectionRow } from "../connect/view"
import { getClient, IS_MOCK } from "./client"
import { useLiveRows } from "./realtime"

/** The posting calendar, or null when Google is not connected (or in mock mode). */
export function useCalendarSync(): CalendarSync | null {
  const { rows } = useLiveRows("connections")
  if (IS_MOCK) return null
  return calendarSync(rows as unknown as ConnectionRow[])
}

/** Turns the sync on or off for the workspace. Off removes the crew's events from the "Revenues Rocket" calendar. */
export async function setCalendarSync(connectionId: string, on: boolean): Promise<string | null> {
  const client = getClient()
  if (!client) return "This copy of the app has no database."
  const { data, error } = await client.rpc("set_google_calendar_sync", { p_connection_id: connectionId, p_on: on })
  if (error) return "Could not change the calendar sync. Please try again."
  const status = data && typeof data === "object" && !Array.isArray(data) ? (data as Record<string, unknown>).status : null
  return status === "ok" ? null : "Only members of this project can change the calendar sync."
}

/** Picks the Facebook Page the crew posts to (one per workspace). */
export async function setPrimaryFacebookPage(connectionId: string): Promise<string | null> {
  const client = getClient()
  if (!client) return "This copy of the app has no database."
  const { data, error } = await client.rpc("set_primary_facebook_page", { p_connection_id: connectionId })
  if (error) return "Could not change the Page. Please try again."
  const status = data && typeof data === "object" && !Array.isArray(data) ? (data as Record<string, unknown>).status : null
  return status === "ok" ? null : "Only members of this project can change the Page."
}
