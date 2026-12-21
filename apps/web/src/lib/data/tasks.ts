"use client"

// Live task data for the campaign Tasks tab and the task drawer.
//
// `tasks` is the row the worker updates (`tasks.state`), so a realtime update to
// that table moves a card without a reload. `task_runs` supplies the revision
// round and the workflow progress; `messages` (filtered by `task_id`) is the
// task thread.

import * as React from "react"
import type { Row } from "@rr/db"
import { getClient } from "./client"
import { subscribeToTable } from "./realtime"
import { mapTask } from "./mappers"
import type { CrewTask, TaskState } from "../mock"
import { WORKFLOWS } from "../workflows"
import { formatClock } from "../time"

/** A `tasks.state` value folded into the five states the board has columns for. */
export function taskStateOf(state: string): TaskState {
  switch (state) {
    case "working":
      return "working"
    case "input-required":
      return "input-required"
    case "completed":
      return "completed"
    case "in-review":
      // Waiting for a human review reads as "submitted" on the board.
      return "submitted"
    case "failed":
    case "blocked":
    case "canceled":
      return "blocked"
    default:
      return "submitted"
  }
}

/** 1-based revision round: the highest of `tasks.revision_count` and the runs. */
export function taskRound(revisionCount: number | null | undefined, runs: { revision: number }[]): number {
  const latest = runs.reduce((max, run) => Math.max(max, run.revision ?? 0), 0)
  return Math.max(1, Math.max(revisionCount ?? 0, latest) + 1)
}

/** Which workflow step is current. -1 means "not started". */
export function stepIndex(state: TaskState, stepCount: number): number {
  if (stepCount <= 0) return -1
  if (state === "completed") return stepCount - 1
  if (state === "working" || state === "input-required") return Math.min(1, stepCount - 1)
  return -1
}

/** The workflow named in `tasks.meta.workflow` (seed uses short names like "Brand"). */
export function workflowFor(name: string) {
  const key = name.trim().toLowerCase()
  if (!key) return undefined
  return (
    WORKFLOWS.find((w) => w.name.toLowerCase() === key) ??
    WORKFLOWS.find((w) => w.name.toLowerCase().includes(key) || key.includes(w.name.toLowerCase()))
  )
}

/** The workflow's steps in order, as the drawer shows them. */
export function workflowSteps(name: string): string[] {
  const wf = workflowFor(name)
  return wf ? wf.columns.flat().map((node) => node.title) : []
}

export type TaskBoard = {
  tasks: CrewTask[]
  states: Record<string, TaskState>
  rounds: Record<string, number>
  /** How each task is set up and how its runs went, for the flow canvas (Sonny 12/2026). */
  setup?: Record<string, TaskSetup>
}

export type TaskRun = { state: string; startedAt: string | null; finishedAt: string | null; error: string | null }

export type TaskSetup = {
  brief: string
  /** Tools the agent must call before the task counts as done (#129). */
  tools: string[]
  output: string
  runs: TaskRun[]
  /** The step ended badly (`tasks.state` failed or canceled); the board shows it as blocked. */
  end?: TaskEnd
}

export type TaskEnd = "failed" | "canceled"

/** `tasks.state` failed / canceled, else undefined. */
export function taskEndOf(state: string): TaskEnd | undefined {
  return state === "failed" || state === "canceled" ? state : undefined
}

function setupOf(row: Row<"tasks">, runs: Row<"task_runs">[]): TaskSetup {
  const meta = row.meta && typeof row.meta === "object" && !Array.isArray(row.meta) ? (row.meta as Record<string, unknown>) : {}
  return {
    brief: typeof meta.brief === "string" ? meta.brief : "",
    tools: Array.isArray(meta.requires) ? meta.requires.filter((t): t is string => typeof t === "string") : [],
    output: row.output ?? "",
    ...(taskEndOf(row.state) ? { end: taskEndOf(row.state) } : {}),
    runs: [...runs]
      .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
      .map((r) => ({ state: r.state, startedAt: r.started_at, finishedAt: r.finished_at, error: r.error })),
  }
}

/** How often the board re-reads its rows when realtime is not delivering. */
const TASK_REFRESH_MS = 10_000

/**
 * Every task of one campaign (or every task when no campaign is given) with its
 * live board state and revision round, keyed by task code. Realtime is the fast
 * path; the slow refresh covers a local socket that dropped (or a Supabase
 * instance whose WAL listener is off), so a worker update still moves the card
 * without a reload.
 */
export function useTaskBoard(campaignId?: string | null): TaskBoard {
  const client = getClient()
  const [rows, setRows] = React.useState<Row<"tasks">[]>([])
  const [runs, setRuns] = React.useState<Row<"task_runs">[]>([])

  const load = React.useCallback(async (): Promise<void> => {
    if (!client) return
    const taskQuery = client.from("tasks").select("*").order("code")
    const [{ data: tasks }, { data: taskRuns }] = await Promise.all([
      campaignId ? taskQuery.eq("campaign_id", campaignId) : taskQuery,
      client.from("task_runs").select("*"),
    ])
    if (tasks) setRows(tasks)
    if (taskRuns) setRuns(taskRuns)
  }, [client, campaignId])

  React.useEffect(() => {
    if (!client) return
    let active = true
    const kick = window.setTimeout(() => void load(), 0)
    const offTasks = subscribeToTable(client, "tasks", () => {
      if (active) void load()
    })
    const offRuns = subscribeToTable(client, "task_runs", () => {
      if (active) void load()
    })
    const timer = window.setInterval(() => {
      if (active) void load()
    }, TASK_REFRESH_MS)
    return () => {
      active = false
      window.clearTimeout(kick)
      offTasks()
      offRuns()
      window.clearInterval(timer)
    }
  }, [client, load])

  return React.useMemo(() => {
    const runsByTask = new Map<string, Row<"task_runs">[]>()
    for (const run of runs) {
      const list = runsByTask.get(run.task_id) ?? []
      list.push(run)
      runsByTask.set(run.task_id, list)
    }
    const states: Record<string, TaskState> = {}
    const rounds: Record<string, number> = {}
    const setup: Record<string, TaskSetup> = {}
    for (const row of rows) {
      states[row.code] = taskStateOf(row.state)
      rounds[row.code] = taskRound(row.revision_count, runsByTask.get(row.id) ?? [])
      setup[row.code] = setupOf(row, runsByTask.get(row.id) ?? [])
    }
    const tasks = rows.map(mapTask).sort((a, b) => a.id.localeCompare(b.id, undefined, { numeric: true }))
    return { tasks, states, rounds, setup }
  }, [rows, runs])
}

export type TaskThreadMessage = { id: string; sender: string; at: string; text: string }

export type TaskDetail = {
  /** The `tasks.id` uuid (for writes), or null when the code is unknown. */
  taskId: string | null
  task: CrewTask | null
  state: TaskState
  /** Failed or canceled: shown instead of the folded "Blocked". */
  end?: TaskEnd
  round: number
  brief: string
  workflow: string
  steps: string[]
  step: number
  thread: TaskThreadMessage[]
  /** Re-read the task, its runs and its thread (after sending a message). */
  refresh: () => void
}

const EMPTY_DETAIL: TaskDetail = {
  taskId: null,
  task: null,
  state: "submitted",
  round: 1,
  brief: "",
  workflow: "",
  steps: [],
  step: -1,
  thread: [],
  refresh: () => {},
}

function timeOf(iso: string): string {
  return formatClock(iso)
}

function buildDetail(
  task: Row<"tasks">,
  runs: Row<"task_runs">[],
  messages: Row<"messages">[],
  refresh: () => void,
): TaskDetail {
  const meta =
    task.meta && typeof task.meta === "object" && !Array.isArray(task.meta) ? (task.meta as Record<string, unknown>) : {}
  const workflow = typeof meta.workflow === "string" ? meta.workflow : ""
  const steps = workflowSteps(workflow)
  const state = taskStateOf(task.state)
  const thread = messages
    .filter((m) => !m.deleted_at)
    .sort((a, b) => a.created_at.localeCompare(b.created_at))
    .map((m) => ({ id: m.id, sender: m.sender, at: timeOf(m.created_at), text: m.body ?? "" }))
  return {
    taskId: task.id,
    task: mapTask(task),
    state,
    ...(taskEndOf(task.state) ? { end: taskEndOf(task.state) } : {}),
    round: taskRound(task.revision_count, runs),
    brief: typeof meta.brief === "string" ? meta.brief : "",
    workflow,
    steps,
    step: stepIndex(state, steps.length),
    thread,
    refresh,
  }
}

/** One task (by code) with its brief, workflow, output and thread, from Supabase. */
export function useTaskDetail(code: string | null): TaskDetail {
  const client = getClient()
  const [detail, setDetail] = React.useState<TaskDetail>(EMPTY_DETAIL)
  const [nonce, setNonce] = React.useState(0)
  const refresh = React.useCallback(() => setNonce((n) => n + 1), [])

  React.useEffect(() => {
    if (!client || !code) return
    let active = true
    let taskId: string | null = null
    const subscriptions: (() => void)[] = []

    // An open drawer follows its own task, its runs and its thread. The filters
    // keep it to this task; the board subscribes to the same tables unfiltered,
    // and subscribeToTable gives each hook its own channel.
    const subscribe = (id: string): void => {
      if (subscriptions.length > 0) return
      const reload = (): void => {
        if (active) void load()
      }
      subscriptions.push(
        subscribeToTable(client, "tasks", reload, undefined, `id=eq.${id}`),
        subscribeToTable(client, "task_runs", reload, undefined, `task_id=eq.${id}`),
        subscribeToTable(client, "messages", reload, undefined, `task_id=eq.${id}`),
      )
    }

    const load = async (): Promise<void> => {
      const { data: tasks } = await client.from("tasks").select("*").eq("code", code).limit(1)
      const task = tasks?.[0]
      if (!active) return
      if (!task) {
        setDetail({ ...EMPTY_DETAIL, refresh })
        return
      }
      if (taskId !== task.id) {
        taskId = task.id
        subscribe(task.id)
      }
      const [{ data: runs }, { data: messages }] = await Promise.all([
        client.from("task_runs").select("*").eq("task_id", task.id).order("revision", { ascending: true }),
        client.from("messages").select("*").eq("task_id", task.id).order("created_at", { ascending: true }),
      ])
      if (active) setDetail(buildDetail(task, runs ?? [], messages ?? [], refresh))
    }

    void load()
    // Safety net for a dropped socket: realtime is the fast path, this is at most
    // one reload every 10 s while the drawer is open.
    const timer = window.setInterval(() => {
      if (active) void load()
    }, TASK_REFRESH_MS)
    return () => {
      active = false
      window.clearInterval(timer)
      for (const unsubscribe of subscriptions) unsubscribe()
    }
  }, [client, code, nonce, refresh])

  return detail
}

/** Append a message to a task thread (the drawer composer). */
export async function sendTaskMessage(taskId: string, body: string): Promise<void> {
  const client = getClient()
  if (!client || !body.trim()) return
  const { data: workspaces } = await client.from("workspaces").select("id").order("created_at").limit(1)
  const workspaceId = workspaces?.[0]?.id
  if (!workspaceId) return
  await client.from("messages").insert({ workspace_id: workspaceId, task_id: taskId, sender: "you", kind: "message", body })
}

/** Task codes a message names with a mention: "#T3 make it shorter" -> ["T3"]. */
export function taskMentions(text: string): string[] {
  const codes: string[] = []
  for (const match of text.matchAll(/#(T\d+)\b/gi)) {
    const code = match[1].toUpperCase()
    if (!codes.includes(code)) codes.push(code)
  }
  return codes
}

export type RevisionRequest = {
  ok: boolean
  /** False when there is no database (mock mode), so the view keeps its mock path. */
  persisted: boolean
  /** The RPC's answer: queued, not_found, ... */
  status?: string
  error?: string
}

// `task_request_revision` is added by the #13 migration; the generated @rr/db
// types are refreshed separately, so the call is typed narrowly here.
type RevisionRpc = (
  fn: "task_request_revision",
  args: { p_task_id: string; p_note: string },
) => Promise<{ data: { status?: string } | null; error: { message: string } | null }>

/**
 * Ask the task's agent for one revision (#13). The note lands in the task
 * thread first, so the worker's prompt and the drawer read the same message;
 * then the queue gets one `task_revise` turn: the card shows Working while it
 * runs and comes back to review with its revision count one higher.
 */
export async function reviseTask(taskId: string, note: string): Promise<RevisionRequest> {
  const client = getClient()
  const body = note.trim()
  if (!client) return { ok: true, persisted: false }
  if (body === "") return { ok: false, persisted: false, error: "Write what should change." }

  await sendTaskMessage(taskId, body)

  const rpc = client.rpc.bind(client) as unknown as RevisionRpc
  const { data, error } = await rpc("task_request_revision", { p_task_id: taskId, p_note: body })
  if (error) return { ok: false, persisted: true, error: error.message }
  const status = data?.status ?? "unknown"
  if (status !== "queued") {
    return { ok: false, persisted: true, status, error: `The revision was not queued (${status}).` }
  }
  return { ok: true, persisted: true, status }
}

/**
 * A chat message that names tasks ("#T3 tighten the intro") revises each one:
 * the message is posted in the task thread as "you" and one revision turn is
 * queued per task. Returns the first failure, so the chat can show it.
 */
export async function reviseMentionedTasks(text: string): Promise<RevisionRequest> {
  const client = getClient()
  const codes = taskMentions(text)
  if (!client || codes.length === 0) return { ok: true, persisted: false }

  const { data, error } = await client.from("tasks").select("id, code").in("code", codes)
  if (error) return { ok: false, persisted: false, error: error.message }
  const rows = data ?? []

  let result: RevisionRequest = { ok: true, persisted: true }
  for (const code of codes) {
    const row = rows.find((task) => task.code.toUpperCase() === code)
    if (!row) {
      result = { ok: false, persisted: true, status: "not_found", error: `No task ${code} in this campaign.` }
      continue
    }
    const next = await reviseTask(row.id, text)
    if (!next.ok) result = next
  }
  return result
}
