"use client"

// Campaign progress in the chat: after "Create campaign", Chief's card follows
// the work live instead of a static line. Steps (tasks with their state and
// last output), the crew's latest activity, and the posts written so far with
// their image, segment, language and Ollie's score. Pure derivation (tested)
// plus a hook over the live rows.

import * as React from "react"
import type { Json, Row } from "@rr/db"
import { useLiveRows } from "./realtime"
import { getClient } from "./client"
import { mapContentItem, type ContentItemView } from "./content-items"

export type StepState = "waiting" | "working" | "needs-you" | "review" | "done" | "failed"

export type ProgressStep = { code: string; agent: string; title: string; state: StepState; note: string }

export type CampaignProgress = {
  steps: ProgressStep[]
  done: number
  /** Latest crew activity lines, newest first. */
  activity: { actor: string; text: string; at: string }[]
  posts: { total: number; waiting: number; approved: number; published: number; preview: ContentItemView[] }
  /** Recurring runs that keep the page going around the clock. */
  schedules: ProgressSchedule[]
}

export type ProgressSchedule = { id: string; name: string; cadence: string; next: string; enabled: boolean; runs: number; steps: string[] }

/** "every 6 hours", "every day", "every week" (same words as the worker). */
export function cadenceLabel(everyMinutes: number): string {
  const h = everyMinutes / 60
  if (h === 24) return "every day"
  if (h === 168) return "every week"
  if (h % 24 === 0) return `every ${h / 24} days`
  return h === 1 ? "every hour" : `every ${Math.round(h * 10) / 10} hours`
}

function scheduleView(row: Row<"schedules">): ProgressSchedule {
  const steps = Array.isArray(row.steps)
    ? row.steps.flatMap((s) => (typeof s === "object" && s !== null && !Array.isArray(s) && typeof s.title === "string" ? [s.title] : []))
    : []
  return { id: row.id, name: row.name, cadence: cadenceLabel(row.every_minutes), next: row.next_run_at, enabled: row.enabled, runs: row.runs, steps }
}

const STATE: Record<string, StepState> = {
  submitted: "waiting",
  working: "working",
  "input-required": "needs-you",
  blocked: "needs-you",
  "in-review": "review",
  completed: "done",
  failed: "failed",
  canceled: "failed",
}

function firstLine(text: string | null): string {
  const line = (text ?? "")
    .split("\n")
    .map((l) => l.replace(/^[#>*\-\s]+/, "").trim())
    .find((l) => l !== "")
  if (!line) return ""
  return line.length > 140 ? `${line.slice(0, 139)}…` : line
}

function channelOf(meta: Json | null): string {
  return typeof meta === "object" && meta !== null && !Array.isArray(meta) && typeof meta.channel === "string" ? meta.channel : ""
}

export function campaignProgress(
  campaignId: string,
  tasks: readonly Row<"tasks">[],
  events: readonly Row<"activity_events">[],
  content: readonly Row<"content_items">[],
  schedules: readonly Row<"schedules">[] = [],
): CampaignProgress {
  const steps = tasks
    .filter((t) => t.campaign_id === campaignId)
    .sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true }))
    .map((t) => ({ code: t.code, agent: t.agent_id, title: t.title, state: STATE[t.state] ?? "waiting", note: firstLine(t.output) }))
  const activity = events
    .filter((e) => e.campaign_id === campaignId && e.text)
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .slice(0, 4)
    .map((e) => ({ actor: e.actor ?? "", text: firstLine(e.text), at: e.created_at }))
  const posts = content.filter((c) => c.campaign_id === campaignId && c.kind === "post")
  const views = posts.map((row) => mapContentItem(row, channelOf(row.meta)))
  // Posts with a real image and a score first: they show what the crew made best.
  const preview = [...views]
    .filter((v) => v.status !== "skipped")
    .sort((a, b) => Number(!!b.imageUrl) - Number(!!a.imageUrl) || (b.quality?.average ?? 0) - (a.quality?.average ?? 0))
    .slice(0, 3)
  return {
    steps,
    done: steps.filter((s) => s.state === "done").length,
    activity,
    posts: {
      total: posts.length,
      waiting: posts.filter((p) => p.status === "pending" || p.status === "draft").length,
      approved: posts.filter((p) => p.status === "approved" || p.status === "scheduled").length,
      published: posts.filter((p) => p.status === "published").length,
      preview,
    },
    schedules: schedules.filter((s) => s.campaign_id === campaignId).sort((a, b) => a.every_minutes - b.every_minutes).map(scheduleView),
  }
}

/** Turn a recurring run on or off, or run it now. */
export async function setSchedule(id: string, enabled: boolean, runNow = false): Promise<boolean> {
  const client = getClient()
  if (!client) return false
  const { data, error } = await client.rpc("set_schedule", { p_id: id, p_enabled: enabled, p_run_now: runNow })
  return !error && (data as { status?: string } | null)?.status === "ok"
}

export function useCampaignProgress(campaignId: string | null): CampaignProgress | null {
  const tasks = useLiveRows("tasks")
  const events = useLiveRows("activity_events")
  const content = useLiveRows("content_items")
  const schedules = useLiveRows("schedules")
  return React.useMemo(
    () => (campaignId && !tasks.loading ? campaignProgress(campaignId, tasks.rows, events.rows, content.rows, schedules.rows) : null),
    [campaignId, tasks.loading, tasks.rows, events.rows, content.rows, schedules.rows],
  )
}
