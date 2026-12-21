"use client"

import * as React from "react"
import { getClient } from "@/lib/data/client"
import { qaRequest } from "@/lib/data/website-agent-qa"
import { testsRequest } from "@/lib/data/website-agent-tests"
import type { TestCatalog } from "@/lib/website-agent/qa/owner-tests"
import type { QaCatalog } from "@/lib/website-agent/qa/types"
import { failingTestCount, WEEK_MS, weekNumbers, type WeekNumbers } from "./logic"

export type HomeStats = {
  week: WeekNumbers
  lastWeekConversations: number
  oldestWaitingSince: string | null
  unansweredExample: string | null
  /** Saved practice chats exist (null when it could not be read). */
  triedPractice: boolean | null
  /** Failed answers in the latest test run (null when none ran or it could not be read). */
  failingTests: number | null
}

type State = { key: string; scope: string; stats: HomeStats } | { key: string; scope: string; error: true }

const ROWS_PER_REQUEST = 1000 // PostgREST max_rows: one select returns at most this many
const MAX_ROWS = 20_000

/** Every row of a select, a request at a time, so a busy week isn't cut at 1,000 rows. */
async function allRows<T>(page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>) {
  const rows: T[] = []
  for (let from = 0; from < MAX_ROWS; from += ROWS_PER_REQUEST) {
    const { data, error } = await page(from, from + ROWS_PER_REQUEST - 1)
    if (error || !data) return { data: null, error: error ?? new Error("no rows") }
    rows.push(...data)
    if (data.length < ROWS_PER_REQUEST) break
  }
  return { data: rows, error: null }
}

/**
 * The last 7 days for one website, read with the signed-in session (row level
 * security scopes it to the workspace). Reloads when the inbox counts change.
 */
export function useHomeStats(scope: { workspaceId: string; agentId: string; widgetId: string } | undefined, refreshKey: string, wantPractice: boolean) {
  const { workspaceId, agentId, widgetId } = scope ?? {}
  const key = workspaceId && agentId && widgetId ? `${workspaceId}/${agentId}/${widgetId}/${refreshKey}/${wantPractice}` : ""
  const scopeKey = key ? `${workspaceId}/${agentId}/${widgetId}` : ""
  const [state, setState] = React.useState<State>()

  React.useEffect(() => {
    const client = getClient()
    if (!key || !client || !workspaceId || !agentId || !widgetId) return
    let live = true
    const since = new Date(Date.now() - WEEK_MS).toISOString()
    const before = new Date(Date.now() - 2 * WEEK_MS).toISOString()
    const base = () => client.from("widget_conversations").select("id", { count: "exact", head: true }).eq("workspace_id", workspaceId).eq("widget_id", widgetId)
    void (async () => {
      const [week, prior, handed, waiting, unanswered, practice, failingTests] = await Promise.all([
        allRows((from, to) => client.from("widget_conversations").select("id, status, created_at, unanswered_count, unanswered_at, needs_person_at")
          .eq("workspace_id", workspaceId).eq("widget_id", widgetId).gte("created_at", since).order("id").range(from, to)),
        base().gte("created_at", before).lt("created_at", since),
        allRows((from, to) => client.from("widget_messages").select("id, conversation_id, widget_conversations!widget_messages_conversation_id_fkey!inner(widget_id)")
          .eq("workspace_id", workspaceId).eq("handed_off", true).gte("created_at", since)
          .eq("widget_conversations.widget_id", widgetId).order("id").range(from, to)),
        client.from("widget_conversations").select("last_message_at").eq("workspace_id", workspaceId).eq("widget_id", widgetId)
          .neq("status", "closed").or("status.eq.needs_human,needs_person_at.not.is.null").order("last_message_at", { ascending: true }).limit(1),
        client.from("widget_conversations").select("id").eq("workspace_id", workspaceId).eq("widget_id", widgetId)
          .neq("status", "closed").not("unanswered_at", "is", null).order("unanswered_at", { ascending: false }).limit(1),
        wantPractice ? qaRequest<QaCatalog>({ workspaceId, agentId, widgetId }, "list").then((c) => c.runs.length > 0, () => null) : Promise.resolve(null),
        testsRequest<TestCatalog>({ workspaceId, agentId, widgetId }, "list").then((c) => failingTestCount(c.latest), () => null),
      ])
      if (week.error || prior.error || handed.error) throw new Error("home stats")
      let example: string | null = null
      const target = unanswered.data?.[0]?.id
      if (target) {
        const { data } = await client.from("widget_messages").select("body").eq("workspace_id", workspaceId).eq("conversation_id", target)
          .eq("sender", "visitor").order("created_at", { ascending: false }).limit(1)
        example = data?.[0]?.body?.trim().slice(0, 90) ?? null
      }
      return {
        week: weekNumbers(week.data ?? [], (handed.data ?? []).map((row) => row.conversation_id), since),
        lastWeekConversations: prior.count ?? 0,
        oldestWaitingSince: waiting.data?.[0]?.last_message_at ?? null,
        unansweredExample: example,
        triedPractice: practice,
        failingTests,
      } satisfies HomeStats
    })().then(
      (stats) => { if (live) setState({ key, scope: scopeKey, stats }) },
      () => { if (live) setState({ key, scope: scopeKey, error: true }) },
    )
    return () => { live = false }
  }, [key, scopeKey, workspaceId, agentId, widgetId, wantPractice])

  if (!key) return { status: "none" as const }
  // Keep showing the previous numbers while a refresh runs, so nothing jumps.
  if (!state || state.scope !== scopeKey) return { status: "loading" as const }
  return "error" in state ? { status: "error" as const } : { status: "ready" as const, stats: state.stats }
}
