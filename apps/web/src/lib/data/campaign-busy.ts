"use client"

// Is Chief changing this campaign right now? (Sonny 12/2026)
//
// Chief can edit a campaign from a chat. While a chat turn runs, the campaign
// page locks so the owner's edits and Chief's do not collide. One signal for
// every place the chat is open (Chats page, the campaign's chat panel, another
// tab): the worker's `chat_progress` events, which carry the campaign id of a
// chat linked to it. A step is open from its `running` event until the
// `done` / `failed` event with the same `step_id`; the worker closes the last
// step before the reply lands, so the lock lifts as the answer appears.

import * as React from "react"
import type { Json, Row } from "@rr/db"
import type { AgentId } from "../mock"
import { getClient, IS_MOCK } from "./client"
import { CHAT_PROGRESS_KIND } from "./chat-progress"
import { subscribeToTable } from "./realtime"
import { useTypingInChats } from "./chats"

/** A step left `running` this long is a crashed turn: stop locking. */
export const BUSY_STALE_MS = 10 * 60_000

export type CampaignBusy = {
  chatId: string
  agentId: AgentId
  /** The running step, e.g. "Writing the reply…"; empty before the first step. */
  label: string
  since: string
}

type Artifact = { [key: string]: Json | undefined }

function artifactOf(row: Row<"activity_events">): Artifact {
  const a = row.artifact
  return a && typeof a === "object" && !Array.isArray(a) ? (a as Artifact) : {}
}

/** The open step of the newest running turn among these events, or null. */
export function busyFrom(rows: Row<"activity_events">[], now: number): CampaignBusy | null {
  const latest = new Map<string, Row<"activity_events">>()
  for (const row of rows) {
    if (row.kind !== CHAT_PROGRESS_KIND) continue
    const stepId = artifactOf(row).step_id
    if (typeof stepId !== "string") continue
    const seen = latest.get(stepId)
    if (!seen || Date.parse(row.created_at) >= Date.parse(seen.created_at)) latest.set(stepId, row)
  }
  let best: Row<"activity_events"> | null = null
  for (const row of latest.values()) {
    if (artifactOf(row).status !== "running") continue
    if (now - Date.parse(row.created_at) > BUSY_STALE_MS) continue
    if (!best || Date.parse(row.created_at) > Date.parse(best.created_at)) best = row
  }
  if (!best) return null
  const a = artifactOf(best)
  return {
    chatId: typeof a.chat_id === "string" ? a.chat_id : "",
    agentId: (typeof a.agent_id === "string" ? a.agent_id : "chief") as AgentId,
    label: best.text ?? "",
    since: best.created_at,
  }
}

/**
 * Chief is working on this campaign: a running step of a chat linked to it
 * (any tab, any page), or a message just sent from one of `chatIds` in this
 * tab that the worker has not picked up yet.
 */
export function useCampaignBusy(campaignId: string | null, chatIds: string[]): CampaignBusy | null {
  const client = getClient()
  const [rows, setRows] = React.useState<Row<"activity_events">[]>([])
  const [now, setNow] = React.useState(() => Date.now())
  React.useEffect(() => {
    if (!client || !campaignId || IS_MOCK) return
    let active = true
    let unsubscribe: (() => void) | undefined
    void (async () => {
      const since = new Date(Date.now() - BUSY_STALE_MS).toISOString()
      const { data } = await client.from("activity_events").select("*").eq("campaign_id", campaignId).eq("kind", CHAT_PROGRESS_KIND).gte("created_at", since)
      if (!active) return
      if (data) setRows((prev) => [...(data as Row<"activity_events">[]), ...prev])
      unsubscribe = subscribeToTable(client, "activity_events", (event, row) => {
        if (event === "INSERT" && row.kind === CHAT_PROGRESS_KIND) setRows((prev) => [...prev.slice(-200), row])
      }, undefined, `campaign_id=eq.${campaignId}`)
    })()
    return () => {
      active = false
      unsubscribe?.()
      setRows([])
    }
  }, [client, campaignId])
  React.useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 15_000)
    return () => window.clearInterval(timer)
  }, [])
  const server = React.useMemo(() => busyFrom(rows, now), [rows, now])
  const typing = useTypingInChats(chatIds)
  if (server) return server
  return typing ? { chatId: typing, agentId: "chief", label: "", since: "" } : null
}
