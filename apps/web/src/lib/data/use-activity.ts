"use client"

import { useOpenCampaignId } from "./open-campaign"
import * as React from "react"
import type { Row } from "@rr/db"
import { getClient, IS_MOCK } from "./client"
import { subscribeToTable } from "./realtime"
import { mapActivityEvent } from "./mappers"
import { LANE, TASKS } from "../mock"
import type { ActivityEvent } from "./types"

/** The mock crew lane mapped into the activity-event shape (mock fallback). */
export function mockActivityEvents(): ActivityEvent[] {
  return LANE.map((l) => ({
    id: `lane-${l.t}`,
    actor: l.from,
    kind: l.kind ?? "message",
    recipients: (l.to ?? []).map(String),
    text: l.text,
    artifact: l.artifact ? { title: l.artifact.title, type: l.artifact.type } : null,
    createdAt: "",
    // The prototype's lane has no task ids: the task its agent was running at that tick.
    ...(() => {
      const task = TASKS.find((t) => t.agent === l.from && l.t >= t.start && l.t <= t.end)
      return task ? { task: task.id } : {}
    })(),
  }))
}

export type ActivityFeed = {
  /** Newest first, scoped to the campaign that is running now. */
  events: ActivityEvent[]
  /** True while the first real fetch is in flight (never in mock mode). */
  loading: boolean
}

const PAGE = 1000 // PostgREST returns at most 1,000 rows per request
const MAX_ROWS = 5000 // a long demo still stays windowed in the views

/** Read the feed newest-first, page by page (Supabase caps one select at 1,000). */
async function fetchActivityRows(client: NonNullable<ReturnType<typeof getClient>>): Promise<Row<"activity_events">[]> {
  const rows: Row<"activity_events">[] = []
  const seen = new Set<string>()
  for (let from = 0; from < MAX_ROWS; from += PAGE) {
    const { data, error } = await client
      .from("activity_events")
      .select("*")
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .range(from, from + PAGE - 1)
    if (error || !data) break
    for (const row of data) {
      if (seen.has(row.id)) continue
      seen.add(row.id)
      rows.push(row)
    }
    if (data.length < PAGE) break
  }
  return rows
}

/**
 * The campaign activity feed (activity_events), newest first, live via realtime.
 * New rows arrive through the subscription with no reload; 2,000+ rows load in
 * pages and the views only draw a window of them.
 */
export function useActivity(): ActivityFeed {
  const client = getClient()
  const openId = useOpenCampaignId()
  const [rows, setRows] = React.useState<Row<"activity_events">[]>([])
  const [rowsLoading, setRowsLoading] = React.useState(!IS_MOCK)
  const [campaignId, setCampaignId] = React.useState<string | null>(null)
  const [campaignLoaded, setCampaignLoaded] = React.useState(IS_MOCK)

  React.useEffect(() => {
    if (!client) return
    let active = true
    let unsubscribe: (() => void) | undefined

    void (async () => {
      const [{ data: campaigns }, feed] = await Promise.all([
        openId ? client.from("campaigns").select("id").eq("id", openId) : client.from("campaigns").select("id").order("created_at", { ascending: false }).limit(1),
        fetchActivityRows(client),
      ])
      if (!active) return
      setCampaignId(campaigns?.[0]?.id ?? null)
      setCampaignLoaded(true)
      setRows(feed)
      setRowsLoading(false)
      unsubscribe = subscribeToTable(client, "activity_events", (event, row) => {
        setRows((prev) => {
          if (event === "INSERT") return prev.some((r) => r.id === row.id) ? prev : [row, ...prev]
          if (event === "DELETE") return prev.filter((r) => r.id !== row.id)
          return prev.map((r) => (r.id === row.id ? row : r))
        })
      })
    })()

    return () => {
      active = false
      unsubscribe?.()
    }
  }, [client, openId])

  const events = React.useMemo(
    () =>
      rows
        .filter((row) => row.kind !== "chat_progress") // live chat steps (#133), not feed items
        .filter((row) => campaignId === null || row.campaign_id === campaignId)
        .map((row, i) => ({ row, i }))
        .sort((a, b) => b.row.created_at.localeCompare(a.row.created_at) || a.i - b.i)
        .map(({ row }) => mapActivityEvent(row)),
    [rows, campaignId],
  )

  if (IS_MOCK) return { events: mockActivityEvents(), loading: false }
  return { events, loading: rowsLoading || !campaignLoaded }
}
