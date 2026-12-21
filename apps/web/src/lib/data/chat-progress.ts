"use client"

// Live step line for a chat turn that is still running (#133). The worker writes
// one `activity_events` row per step (kind `chat_progress`, `artifact.chat_id`)
// and one `failed` row when it gives up; this reads both over the existing
// realtime subscription, no new table.

import * as React from "react"
import type { Json, Row } from "@rr/db"
import type { AgentId } from "../mock"
import { getClient } from "./client"
import { addChatAgent, markChatAgentTyping, type ChatMessage } from "./chats"
import { subscribeToTable } from "./realtime"

export const CHAT_PROGRESS_KIND = "chat_progress"
/** The elapsed timer shows after this long. */
export const TIMER_AFTER_MS = 10_000
/** No progress for this long: say the model is slow instead of looking frozen. */
export const STALLED_AFTER_MS = 180_000

export type ChatProgressEvent = {
  type: "progress" | "failed"
  agentId: AgentId
  text: string
  /** The error text of a failed turn. */
  error: string
  createdAt: string
  /** #135: the step this event belongs to, its status and (when finished) duration. Absent on #133 rows. */
  stepId?: string
  status?: StepStatus
  ms?: number
}

export type StepStatus = "running" | "done" | "failed"


function chatIdOf(artifact: Json | null): string | null {
  if (artifact && typeof artifact === "object" && !Array.isArray(artifact)) {
    const id = artifact.chat_id
    return typeof id === "string" ? id : null
  }
  return null
}

/** The row as a progress or failure event of this chat, or null for any other row. */
export function chatProgressEvent(row: Row<"activity_events">, chatId: string): ChatProgressEvent | null {
  if (row.kind !== CHAT_PROGRESS_KIND && row.kind !== "failed") return null
  if (chatIdOf(row.artifact) !== chatId) return null
  const artifact = row.artifact as { [key: string]: Json | undefined }
  const agentId = (typeof artifact.agent_id === "string" ? artifact.agent_id : "chief") as AgentId
  const error = typeof artifact.error === "string" ? artifact.error : (row.text ?? "")
  const status = artifact.status === "running" || artifact.status === "done" || artifact.status === "failed" ? artifact.status : undefined
  return {
    type: row.kind === "failed" ? "failed" : "progress",
    agentId,
    text: row.text ?? "",
    error,
    createdAt: row.created_at,
    ...(typeof artifact.step_id === "string" ? { stepId: artifact.step_id } : {}),
    ...(status ? { status } : {}),
    ...(typeof artifact.ms === "number" ? { ms: artifact.ms } : {}),
  }
}

/** A finished step of a turn, shown under the message that started it (#135). */
export type ChatStep = {
  stepId: string
  agentId: AgentId
  /** "Reading sandbox.digiex.ai" (the trailing ellipsis of the live line dropped). */
  label: string
  status: StepStatus
  ms: number | null
  /** When the step started. */
  startedAt: string
}

/** Folds step events by `step_id` in start order; the latest status wins. #133 rows without an id are skipped. */
export function foldSteps(events: ChatProgressEvent[]): ChatStep[] {
  const byId = new Map<string, ChatStep>()
  for (const event of [...events].sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt))) {
    if (event.type !== "progress" || !event.stepId) continue
    const known = byId.get(event.stepId)
    const status = event.status ?? "running"
    if (!known) {
      byId.set(event.stepId, {
        stepId: event.stepId,
        agentId: event.agentId,
        label: event.text.replace(/…$/, ""),
        status,
        ms: event.ms ?? null,
        startedAt: event.createdAt,
      })
    } else if (status !== "running") {
      known.status = status
      known.ms = event.ms ?? known.ms
    }
  }
  return [...byId.values()]
}

/** The steps that started after `from` and before `to` (null = no later message): one turn's steps. */
export function stepsAfter(steps: ChatStep[], from: string, to: string | null): ChatStep[] {
  const start = Date.parse(from)
  const end = to === null ? Infinity : Date.parse(to)
  return steps.filter((step) => {
    const at = Date.parse(step.startedAt)
    return at >= start && at < end
  })
}

/** "1.2 s" under a minute, "1 min 05 s" above. */
export function durationLabel(ms: number): string {
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)} s`
  const total = Math.round(ms / 1000)
  return `${Math.floor(total / 60)} min ${String(total % 60).padStart(2, "0")} s`
}

/** The chat's finished steps, live (#135). Running steps stay in the typing line. */
export function useChatSteps(chatId: string): ChatStep[] {
  const client = getClient()
  // Tagged with the chat, so another chat's events never show after a switch.
  const [state, setState] = React.useState<{ chatId: string; events: ChatProgressEvent[] }>({ chatId, events: [] })
  React.useEffect(() => {
    if (!client || !chatId) return
    let active = true
    const add = (more: ChatProgressEvent[], first = false) =>
      setState((prev) => {
        const kept = prev.chatId === chatId ? prev.events : []
        return { chatId, events: first ? [...more, ...kept] : [...kept, ...more] }
      })
    void client
      .from("activity_events")
      .select("*")
      .eq("kind", CHAT_PROGRESS_KIND)
      .eq("artifact->>chat_id", chatId)
      .order("created_at", { ascending: true })
      .then(({ data }) => {
        if (!active || !data) return
        add(data.map((row) => chatProgressEvent(row, chatId)).filter((e): e is ChatProgressEvent => e !== null), true)
      })
    const unsubscribe = subscribeToTable(client, "activity_events", (event, row) => {
      if (!active || event !== "INSERT") return
      const parsed = chatProgressEvent(row, chatId)
      if (parsed && parsed.type === "progress") add([parsed])
    })
    return () => {
      active = false
      unsubscribe()
    }
  }, [client, chatId])
  const events = state.chatId === chatId ? state.events : null
  return React.useMemo(() => (events ? foldSteps(events).filter((step) => step.status !== "running") : []), [events])
}

/** "42 s" / "2 min 05 s" once the wait passed 10 s, else null. */
export function elapsedLabel(startedAt: number, now: number): string | null {
  const ms = now - startedAt
  if (ms < TIMER_AFTER_MS) return null
  const total = Math.floor(ms / 1000)
  if (total < 60) return `${total} s`
  return `${Math.floor(total / 60)} min ${String(total % 60).padStart(2, "0")} s`
}

export function isStalled(lastProgressAt: number, now: number): boolean {
  return now - lastProgressAt >= STALLED_AFTER_MS
}

export type ChatProgress = {
  /** The latest step ("Reading sandbox.digiex.ai…"), or null before the first one. */
  step: string | null
  /** When the latest step (or the start of the wait) arrived, in ms. */
  lastProgressAt: number | null
  /** The failed turn that no later message answered. */
  failure: { agentId: AgentId; error: string } | null
  /** Hide the failure line (Retry pressed). */
  dismissFailure: () => void
}

type State = {
  chatId: string
  /** The newest message when the step arrived: a later message ends the turn. */
  forMessageAt: string
  step: string | null
  lastProgressAt: number | null
  failure: { agentId: AgentId; error: string } | null
  failedAt: string | null
}

export function useChatProgress(chatId: string, messages: ChatMessage[]): ChatProgress {
  const client = getClient()
  const lastMessageAt = messages.length > 0 ? messages[messages.length - 1].createdAt : ""
  const [state, setState] = React.useState<State | null>(null)
  const latest = React.useRef(lastMessageAt)
  React.useEffect(() => {
    latest.current = lastMessageAt
  }, [lastMessageAt])

  const apply = React.useCallback(
    (event: ChatProgressEvent, live: boolean) => {
      if (event.type === "progress") {
        // A step's closing event (#135) is not a new step: the line keeps the running one.
        if (event.status === "done" || event.status === "failed") return
        if (live) markChatAgentTyping(chatId, event.agentId)
        setState({ chatId, forMessageAt: latest.current, step: event.text, lastProgressAt: Date.now(), failure: null, failedAt: null })
        return
      }
      setState({
        chatId,
        forMessageAt: latest.current,
        step: null,
        lastProgressAt: null,
        failure: { agentId: event.agentId, error: event.error },
        failedAt: event.createdAt,
      })
    },
    [chatId],
  )

  React.useEffect(() => {
    if (!client || !chatId) return
    let active = true
    // A reload after a failure still shows it (until a newer message answers).
    void client
      .from("activity_events")
      .select("*")
      .eq("kind", "failed")
      .eq("artifact->>chat_id", chatId)
      .order("created_at", { ascending: false })
      .limit(1)
      .then(({ data }) => {
        const event = data?.[0] ? chatProgressEvent(data[0], chatId) : null
        if (active && event) apply(event, false)
      })
    const unsubscribe = subscribeToTable(client, "activity_events", (event, row) => {
      if (!active || event !== "INSERT") return
      const parsed = chatProgressEvent(row, chatId)
      if (parsed) apply(parsed, true)
    })
    return () => {
      active = false
      unsubscribe()
    }
  }, [client, chatId, apply])

  const dismissFailure = React.useCallback(() => setState((prev) => (prev ? { ...prev, failure: null } : prev)), [])
  const mine = state && state.chatId === chatId ? state : null
  // A new message (the reply, or the user's next one) ends the last turn's step line.
  const stepLive = mine !== null && mine.forMessageAt === lastMessageAt
  const failure = mine?.failure && mine.failedAt && lastMessageAt < mine.failedAt ? mine.failure : null
  return {
    step: stepLive ? mine.step : null,
    lastProgressAt: stepLive ? mine.lastProgressAt : null,
    failure,
    dismissFailure,
  }
}

/**
 * Re-queue the reply that failed: the ledger row of that message blocks a second
 * job, so it is removed first (RLS lets a workspace member delete it).
 */
export async function retryChatReply(chatId: string, agentId: AgentId, messages: ChatMessage[]): Promise<string | null> {
  const client = getClient()
  if (!client) return null
  const last = [...messages].reverse().find((m) => m.sender === "you")
  if (last) {
    // The ledger table is not in the generated types yet.
    type Eq = { eq: (column: string, value: string) => Eq } & PromiseLike<{ error: { message: string } | null }>
    const ledger = (client as unknown as { from: (table: string) => { delete: () => Eq } }).from("chat_reply_requests")
    const { error } = await ledger
      .delete()
      .eq("chat_id", chatId)
      .eq("agent_id", agentId)
      .eq("message_id", last.id)
    if (error) return error.message
  }
  return addChatAgent(chatId, agentId, last?.id ?? null)
}
