// The activity feed's pure helpers: the URL-hash filters, the filter itself,
// the per-agent lane grouping and the window maths that keeps the lane and the
// log fast with thousands of events. The views only draw what this returns.

import { AGENTS, type AgentId } from "../mock"
import type { ActivityEvent } from "./types"
import { formatClock } from "../time"

/** The activity drawer's hash (it opens over the campaign Overview); filters ride
 *  in a third hash segment (`#campaign:activity:mode=log&agent=inky&task=T3`) so
 *  the router's `view:tab` parse still opens the drawer. */
export const ACTIVITY_HASH = "campaign:activity"

export type ActivityMode = "lane" | "log"

export type ActivityFilters = {
  mode: ActivityMode
  /** The agent whose lane/log is shown, or "all". */
  agent: AgentId | "all"
  /** An activity_events kind, or "all". */
  kind: string
  /** A task code (T3), or "all". */
  task: string
}

export const DEFAULT_ACTIVITY_FILTERS: ActivityFilters = { mode: "lane", agent: "all", kind: "all", task: "all" }

const AGENT_IDS = new Set<string>(AGENTS.map((a) => a.id))

export function isAgentId(v: string): v is AgentId {
  return AGENT_IDS.has(v)
}

/** Read the filters out of `window.location.hash` (anything else → defaults). */
export function parseActivityFilters(hash: string): ActivityFilters {
  const parts = hash.replace(/^#/, "").split(":")
  if (parts[0] !== "campaign" || parts[1] !== "activity") return DEFAULT_ACTIVITY_FILTERS
  const q = new URLSearchParams(parts[2] ?? "")
  const agent = q.get("agent") ?? "all"
  return {
    mode: q.get("mode") === "log" ? "log" : "lane",
    agent: isAgentId(agent) ? agent : "all",
    kind: q.get("kind") || "all",
    task: q.get("task") || "all",
  }
}

/** The hash that round-trips through `parseActivityFilters`; defaults omitted. */
export function activityHash(f: ActivityFilters): string {
  const q = new URLSearchParams()
  if (f.mode === "log") q.set("mode", "log")
  if (f.agent !== "all") q.set("agent", f.agent)
  if (f.kind !== "all") q.set("kind", f.kind)
  if (f.task !== "all") q.set("task", f.task)
  const s = q.toString()
  return s ? `${ACTIVITY_HASH}:${s}` : ACTIVITY_HASH
}

/** Events matching the agent (by actor), type and task filters, keeping input order. */
export function filterActivity(events: ActivityEvent[], f: Pick<ActivityFilters, "agent" | "kind"> & { task?: string }): ActivityEvent[] {
  const task = f.task ?? "all"
  return events.filter((e) => (f.agent === "all" || e.actor === f.agent) && (f.kind === "all" || e.kind === f.kind) && (task === "all" || e.task === task))
}

/** The task codes the feed mentions, in task order (T2 before T10). */
export function activityTasks(events: ActivityEvent[]): string[] {
  const seen = new Set<string>()
  for (const e of events) if (e.task) seen.add(e.task)
  return [...seen].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
}

export type ActivityLane = { actor: string; events: ActivityEvent[] }

/**
 * One lane per agent: every event grouped by the agent that wrote it, in crew
 * order (Chief first…). Actors that are not crew agents come last, by name.
 */
export function groupActivity(events: ActivityEvent[]): ActivityLane[] {
  const byActor = new Map<string, ActivityEvent[]>()
  for (const e of events) {
    const list = byActor.get(e.actor)
    if (list) list.push(e)
    else byActor.set(e.actor, [e])
  }
  const order = new Map<string, number>(AGENTS.map((a, i) => [a.id, i]))
  return [...byActor.entries()]
    .map(([actor, list]) => ({ actor, events: list }))
    .sort((a, b) => (order.get(a.actor) ?? 99) - (order.get(b.actor) ?? 99) || a.actor.localeCompare(b.actor))
}

/** The event kinds present in the feed, known ones first, then the rest. */
const KIND_ORDER = ["message", "artifact", "ask", "done", "status_update", "tool", "approval", "escalate", "failed", "retry"]

export function activityKinds(events: ActivityEvent[]): string[] {
  const seen = new Set(events.map((e) => e.kind))
  const known = KIND_ORDER.filter((k) => seen.has(k))
  const rest = [...seen].filter((k) => !KIND_ORDER.includes(k)).sort()
  return [...known, ...rest]
}

const KIND_LABEL: Record<string, string> = {
  message: "Message",
  artifact: "Artifact",
  ask: "Needs you",
  done: "Done",
  status_update: "Update",
  tool: "Tool",
  approval: "Approval",
  escalate: "Escalated",
  failed: "Failed",
  retry: "Retry",
}

export function kindLabel(kind: string): string {
  return KIND_LABEL[kind] ?? kind
}

/** Agent ids/i.e. recipients → names; "you" stays "you"; unknown stays raw. */
export function recipientLabel(id: string): string {
  if (id === "you") return "you"
  const a = AGENTS.find((x) => x.id === id)
  return a ? a.name : id
}

/** A short local clock for an event (`14:05`), or "" when there is no date. */
export function eventTime(iso: string): string {
  return formatClock(iso)
}

/** A one-line description of an event for the log's detail column. */
export function eventDetail(e: ActivityEvent): string {
  if (e.artifact?.title) return `${e.artifact.title}${e.artifact.type ? ` · ${e.artifact.type}` : ""}`
  return e.text.replace(/\s+/g, " ").trim()
}

export type Window = { start: number; end: number; top: number; bottom: number }

/**
 * The rows a fixed-height list should draw for a scroll position: the visible
 * window plus `overscan` rows on each side, and the spacer heights above and
 * below. Keeps a 2,000-event feed at a few dozen DOM rows.
 */
export function visibleRange(
  scrollTop: number,
  viewportHeight: number,
  count: number,
  rowHeight: number,
  overscan = 6,
): Window {
  if (count <= 0 || rowHeight <= 0) return { start: 0, end: 0, top: 0, bottom: 0 }
  const top = Math.max(0, scrollTop)
  const viewport = Math.max(0, viewportHeight)
  const start = Math.max(0, Math.min(count, Math.floor(top / rowHeight) - overscan))
  const end = Math.max(start, Math.min(count, Math.ceil((top + viewport) / rowHeight) + overscan))
  return { start, end, top: start * rowHeight, bottom: (count - end) * rowHeight }
}
