"use client"

import * as React from "react"
import { getClient } from "./client"

/** One line of a step's live log: a tool call (or a message) its agent made. */
export type LogLine = { id: string; at: string; tool: string; status: "ok" | "error" | "pending"; ms: number | null; what: string }

export type LogHealth = { kind: "idle" | "active" | "quiet" | "stuck" | "done"; label: string }

/** Minutes of silence before a running step looks quiet, then stuck (an orphaned step is restarted within minutes). */
export const QUIET_MIN = 3
export const STUCK_MIN = 10

const ago = (ms: number) => {
  const min = Math.floor(ms / 60_000)
  return min < 1 ? "just now" : min < 60 ? `${min} min ago` : `${Math.floor(min / 60)} h ${min % 60} min ago`
}

/** Is the step still moving? From its state and its latest log line (or when it last changed). */
export function logHealth(state: string, lastAt: string | null, now: number): LogHealth {
  if (state === "completed") return { kind: "done", label: "Finished" }
  if (state === "failed") return { kind: "done", label: "Failed: see the Inbox to try again" }
  if (state === "submitted") return { kind: "idle", label: "Not started: waits for the steps before it" }
  if (state === "input-required") return { kind: "idle", label: "Waiting for you in the Inbox" }
  if (!lastAt) return { kind: "active", label: "Starting…" }
  const silent = now - Date.parse(lastAt)
  if (silent >= STUCK_MIN * 60_000) return { kind: "stuck", label: `No action for ${Math.floor(silent / 60_000)} min: it may be stuck. Run it again or stop it.` }
  if (silent >= QUIET_MIN * 60_000) return { kind: "quiet", label: `Thinking · last action ${ago(silent)}` }
  return { kind: "active", label: `Working · last action ${ago(silent)}` }
}

type ActivityRow = { id: string; created_at: string; actor: string; kind: string; text: string | null; artifact: Record<string, unknown> | null }

function summary(input: unknown): string {
  if (typeof input !== "string") return ""
  try {
    const parsed = JSON.parse(input) as Record<string, unknown>
    const first = parsed.query ?? parsed.url ?? parsed.title ?? parsed.name ?? Object.values(parsed).find((v) => typeof v === "string")
    return typeof first === "string" ? first : ""
  } catch {
    return input
  }
}

/** Activity rows of one step: its own tool calls (by task id), or its agent's calls since the step started. */
export function toLogLines(rows: ActivityRow[], taskId: string): LogLine[] {
  return rows
    .filter((r) => {
      const owner = r.artifact?.task_id
      return owner === undefined || owner === null || owner === taskId
    })
    .map((r) => {
      const a = r.artifact ?? {}
      const status = a.status === "ok" ? "ok" : a.status === "error" || a.status === "failed" ? "error" : r.kind === "tool" ? "pending" : "ok"
      return {
        id: r.id,
        at: r.created_at,
        tool: typeof a.tool === "string" ? a.tool : r.kind === "message" ? "message" : r.kind,
        status,
        ms: typeof a.duration_ms === "number" ? a.duration_ms : null,
        what: (summary(a.input_summary) || (r.kind === "tool" ? "" : r.text ?? "")).replace(/\s+/g, " ").slice(0, 160),
      } satisfies LogLine
    })
}

/** The step's live log, refreshed every 10 s while the drawer is open. */
export function useTaskLog(taskId: string | null): { lines: LogLine[]; state: string; lastAt: string | null; startedAt: string | null } {
  const client = getClient()
  const [out, setOut] = React.useState<{ lines: LogLine[]; state: string; lastAt: string | null; startedAt: string | null }>({ lines: [], state: "", lastAt: null, startedAt: null })
  React.useEffect(() => {
    if (!client || !taskId) return
    let active = true
    const load = async () => {
      const { data: task } = await client.from("tasks").select("campaign_id, agent_id, state, updated_at, created_at, meta").eq("id", taskId).maybeSingle()
      if (!task || !active) return
      const { data: runs } = await client.from("task_runs").select("started_at").eq("task_id", taskId).order("started_at", { ascending: false }).limit(1)
      const meta = (task.meta ?? {}) as Record<string, unknown>
      const startedAt = (runs?.[0]?.started_at as string | undefined) ?? (typeof meta.started_at === "string" ? meta.started_at : null)
      const since = startedAt ?? new Date(Date.now() - 24 * 3_600_000).toISOString()
      const { data: rows } = await client
        .from("activity_events")
        .select("id, created_at, actor, kind, text, artifact")
        .eq("campaign_id", task.campaign_id as string)
        .eq("actor", task.agent_id as string)
        .in("kind", ["tool", "message"])
        .gte("created_at", since)
        .order("created_at", { ascending: false })
        .limit(40)
      if (!active) return
      const lines = toLogLines((rows ?? []) as unknown as ActivityRow[], taskId)
      setOut({ lines, state: String(task.state), lastAt: lines[0]?.at ?? (task.updated_at as string), startedAt })
    }
    void load()
    const timer = window.setInterval(() => void load(), 10_000)
    return () => {
      active = false
      window.clearInterval(timer)
    }
  }, [client, taskId])
  return out
}

type TaskRpc = (fn: "task_restart" | "task_stop", args: { p_task_id: string }) => Promise<{ data: { status?: string } | null; error: { message: string } | null }>

/** Run a stuck (or failed) step again, or stop it. Returns an error line, or null when it worked. */
export async function controlTask(taskId: string, action: "restart" | "stop"): Promise<string | null> {
  const client = getClient()
  if (!client) return null
  const rpc = client.rpc.bind(client) as unknown as TaskRpc
  const { data, error } = await rpc(action === "restart" ? "task_restart" : "task_stop", { p_task_id: taskId })
  if (error) return error.message
  const status = data?.status ?? ""
  if (status === "queued" || status === "stopped") return null
  if (status === "already_done") return "This step has already finished."
  if (status === "not_running") return "This step is not running."
  return status === "forbidden" ? "You cannot change this step." : `Could not ${action === "restart" ? "run it again" : "stop it"}.`
}
