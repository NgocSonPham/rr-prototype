"use client"

// Live data for the chat's canvas (#135): Brief, Personas and Plan read the
// chat's campaign (its plan, its tasks) and the crew's blackboard documents in
// the `campaign-files` bucket. No mock in live mode: a tab with nothing yet
// says who writes it.

import * as React from "react"
import type { Json, Row } from "@rr/db"
import type { AgentId } from "../mock"
import { getClient } from "./client"
import { useChatCampaign } from "./campaigns"
import { useLiveRows } from "./realtime"

export const BLACKBOARD_BUCKET = "campaign-files"

export type PlanKpi = { k: string; v: string; by: string }
export type PlanStep = { id: string; title: string; owner: string; brief: string; dependsOn: string[] }

export type CampaignPlan = {
  title: string
  goal: string
  kpis: PlanKpi[]
  steps: PlanStep[]
  channels: string[]
  budget: string
}

export type CanvasTask = {
  code: string
  title: string
  agent: AgentId
  dependsOn: string[]
  state: string
}

export type CanvasCampaign = {
  id: string
  workspaceId: string
  name: string
  status: string
  plan: CampaignPlan
  tasks: CanvasTask[]
}

function record(v: Json | null | undefined): Record<string, Json | undefined> {
  return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, Json | undefined>) : {}
}

function text(v: Json | undefined): string {
  if (typeof v === "string") return v
  if (typeof v === "number") return String(v)
  return ""
}

function list(v: Json | undefined): Json[] {
  return Array.isArray(v) ? v : []
}

/** `campaigns.plan` as the canvas reads it; missing parts are empty, never invented. */
export function parsePlan(plan: Json | null, fallbackGoal = ""): CampaignPlan {
  const p = record(plan)
  const budget = p.budget
  return {
    title: text(p.title) || text(p.campaign_name),
    goal: text(p.goal) || fallbackGoal,
    kpis: list(p.kpis)
      .map((kpi) => record(kpi))
      .map((kpi) => ({ k: text(kpi.k), v: text(kpi.v), by: text(kpi.by) }))
      .filter((kpi) => kpi.k !== ""),
    steps: list(p.steps)
      .map((step) => record(step))
      .map((step) => ({
        id: text(step.id),
        title: text(step.title),
        owner: text(step.owner),
        brief: text(step.brief),
        dependsOn: list(step.dependsOn).map((d) => text(d)).filter(Boolean),
      }))
      .filter((step) => step.id !== ""),
    channels: list(p.channels).map((c) => (typeof c === "string" ? c : text(record(c).kind) || text(record(c).name))).filter(Boolean),
    budget: budgetLabel(budget),
  }
}

/** "AI $40 · ads $0" from `{ ai, ads }`, or the plan's own text. */
function budgetLabel(budget: Json | undefined): string {
  if (typeof budget === "string" || typeof budget === "number") return String(budget)
  const b = record(budget)
  const parts = [typeof b.ai === "number" ? `AI $${b.ai}` : "", typeof b.ads === "number" ? `ads $${b.ads}` : ""].filter(Boolean)
  return parts.join(" · ") || text(b.note)
}

/** The campaign's tasks in code order; `depends_on` holds task codes or ids. */
export function canvasTasks(rows: readonly Row<"tasks">[], campaignId: string): CanvasTask[] {
  const mine = rows.filter((row) => row.campaign_id === campaignId)
  const codeOf = new Map(mine.map((row) => [row.id, row.code]))
  return mine
    .map((row) => ({
      code: row.code,
      title: row.title,
      agent: (row.agent_id ?? "chief") as AgentId,
      dependsOn: list(row.depends_on)
        .map((d) => text(d))
        .filter(Boolean)
        .map((d) => codeOf.get(d) ?? d),
      state: row.state,
    }))
    .sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true }))
}

/** The bucket object of a blackboard `files.path`, as the worker writes it (`storageObjectName`). */
export function blackboardObjectName(workspaceId: string, path: string): string {
  const parts = path.split("/").filter((part) => part !== "" && part !== ".")
  const relative = parts[0] === "blackboard" ? parts.slice(1) : parts
  return [workspaceId, ...relative].join("/")
}

/** A blackboard document the canvas shows, by its `files.name`. */
export type CanvasDoc = { name: string; path: string; author: string; updatedAt: string }

/**
 * The blackboard documents of this campaign, plus the workspace-wide ones
 * (brand profile, book highlights: written once per workspace).
 */
export function canvasDocs(rows: readonly Row<"files">[], campaignId: string): Map<string, CanvasDoc> {
  const docs = new Map<string, CanvasDoc>()
  const sorted = [...rows].sort((a, b) => a.created_at.localeCompare(b.created_at))
  for (const row of sorted) {
    if (row.kind !== "blackboard") continue
    if (row.campaign_id !== campaignId && row.campaign_id !== null) continue
    docs.set(row.name, { name: row.name, path: row.path, author: row.created_by ?? "", updatedAt: row.created_at })
  }
  return docs
}

/** The chat's campaign with its plan and live tasks; `campaign` null when the chat has none yet. */
export function useCanvasCampaign(
  chatId: string | null,
  /** Without a chat (the campaign page's canvas): the open campaign. */
  openCampaignId: string | null = null,
): { loading: boolean; campaign: CanvasCampaign | null; docs: Map<string, CanvasDoc> } {
  const client = getClient()
  const link = useChatCampaign(chatId)
  const tasks = useLiveRows("tasks")
  const files = useLiveRows("files")
  const campaigns = useLiveRows("campaigns")
  const campaignId = chatId ? link.campaignId : openCampaignId
  return React.useMemo(() => {
    const loading = !client || (chatId !== null && link.loading) || tasks.loading || files.loading || campaigns.loading
    const row = campaignId ? campaigns.rows.find((c) => c.id === campaignId) : undefined
    if (loading || !row) return { loading, campaign: null, docs: new Map() }
    return {
      loading: false,
      campaign: {
        id: row.id,
        workspaceId: row.workspace_id,
        name: row.name,
        status: row.status,
        plan: parsePlan(row.plan, row.goal ?? ""),
        tasks: canvasTasks(tasks.rows, row.id),
      },
      docs: canvasDocs(files.rows, row.id),
    }
  }, [client, chatId, link.loading, campaignId, tasks, files, campaigns])
}

/** The text of a blackboard document; undefined while loading, null when it cannot be read. */
export function useBlackboardText(workspaceId: string | null, doc: CanvasDoc | undefined): string | null | undefined {
  const client = getClient()
  const key = workspaceId && doc ? `${blackboardObjectName(workspaceId, doc.path)}@${doc.updatedAt}` : null
  const [state, setState] = React.useState<{ key: string; text: string | null } | null>(null)
  React.useEffect(() => {
    if (!client || !key || !workspaceId || !doc) return
    let active = true
    void client.storage
      .from(BLACKBOARD_BUCKET)
      .download(blackboardObjectName(workspaceId, doc.path))
      .then(async ({ data }) => {
        const body = data ? await data.text() : null
        if (active) setState({ key, text: body })
      })
    return () => {
      active = false
    }
  }, [client, key, workspaceId, doc])
  if (!doc) return null
  return state && state.key === key ? state.text : undefined
}

/** The task states the side panel knows (`TASK_STATE`). */
export type CanvasTaskState = "blocked" | "submitted" | "working" | "input-required" | "completed"

/** A ready task whose dependencies are not all done waits on them ("blocked"). */
export function taskStateOf(task: CanvasTask, tasks: readonly CanvasTask[]): CanvasTaskState {
  const states: CanvasTaskState[] = ["blocked", "submitted", "working", "input-required", "completed"]
  const known = states.find((s) => s === task.state) ?? "submitted"
  if (known !== "submitted") return known
  const open = task.dependsOn.some((code) => tasks.find((t) => t.code === code)?.state !== "completed")
  return open ? "blocked" : "submitted"
}
