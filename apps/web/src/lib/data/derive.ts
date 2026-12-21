// Pure derivation of the campaign bundle from DB rows. No React and no browser
// imports, so it can be unit-tested directly.

import { PLAN } from "../mock"
import type { CrewTask } from "../mock"
import type { InboxItem } from "../campaign"
import type { Json, Row } from "@rr/db"
import { mapInboxItem, mapTask } from "./mappers"

/** The first week is set-up: a campaign is not judged on sign-up pace before it ends. */
export const GRACE_DAYS = 7

/** The shape the views consume today (return of lib/campaign.ts `useCampaign`). */
export type CampaignData = {
  running: boolean
  day: number
  signups: number
  planned: number
  items: InboxItem[]
  stuck: CrewTask[]
  spend: number
  health: "On track" | "At risk" | "Off track"
  phaseIdx: number
  plan: typeof PLAN
  /** Reader personas Scout wrote into `plan.personas`; empty until it has. */
  personas: Persona[]
}

export type Persona = { id: string; name: string; age: string; where: string; job: string; pain: string; hook: string; channel: string; time: string; cta: string }

/** The plan of a workspace with no campaign yet: no title, no phases, no sample numbers. */
export const EMPTY_PLAN: typeof PLAN = { title: "", phases: [], steps: [], kpis: [], budget: { ai: 0, ads: 0 } }

function isRecord(v: Json | null | undefined): v is Record<string, Json> {
  return typeof v === "object" && v !== null && !Array.isArray(v)
}

function parseSignups(metrics: Json): number {
  if (!isRecord(metrics) || !Array.isArray(metrics.kpis)) return 0
  for (const k of metrics.kpis) {
    if (isRecord(k) && k.k === "Sign-ups" && typeof k.v === "string") {
      const n = parseInt(k.v.replace(/[^\d]/g, ""), 10)
      if (!Number.isNaN(n)) return n
    }
  }
  return 0
}

function parseSpend(metrics: Json): number {
  if (!isRecord(metrics) || !Array.isArray(metrics.kpis)) return 0
  for (const k of metrics.kpis) {
    if (isRecord(k) && typeof k.d === "string") {
      const m = k.d.match(/\$([\d.]+)/)
      if (m) {
        const n = parseFloat(m[1])
        if (!Number.isNaN(n)) return n
      }
    }
  }
  return 0
}

function planDays(plan: Json): number {
  if (isRecord(plan) && typeof plan.days === "number") return plan.days
  return 69
}

/** `plan.personas` as persona cards; entries without a name are dropped, missing fields are empty. */
export function parsePersonas(v: Json | null | undefined): Persona[] {
  if (!isRecord(v) || !Array.isArray(v.personas)) return []
  const str = (x: Json | undefined): string => (typeof x === "string" ? x : "")
  return v.personas.filter(isRecord).flatMap((p, i) => {
    const name = str(p.name).trim()
    if (!name) return []
    return [{ id: str(p.id) || `p${i + 1}`, name, age: str(p.age), where: str(p.where), job: str(p.job), pain: str(p.pain), hook: str(p.hook), channel: str(p.channel), time: str(p.time), cta: str(p.cta) }]
  })
}

/** The PLAN shape (title/phases/steps/kpis/budget); missing parts are empty, never sample data. */
export function parsePlan(v: Json): typeof PLAN | null {
  if (!isRecord(v)) return null
  const title = typeof v.title === "string" ? v.title : ""
  const phases: typeof PLAN.phases = Array.isArray(v.phases)
    ? v.phases.filter(isRecord).map((p) => ({
        name: typeof p.name === "string" ? p.name : "",
        when: typeof p.when === "string" ? p.when : "",
        goal: typeof p.goal === "string" ? p.goal : "",
        items: Array.isArray(p.items) ? p.items.filter((x): x is string => typeof x === "string") : [],
      }))
    : []
  const steps: typeof PLAN.steps = Array.isArray(v.steps)
    ? v.steps.filter(isRecord).map((s) => ({
        agent: (typeof s.agent === "string" ? s.agent : "chief") as CrewTask["agent"],
        what: typeof s.what === "string" ? s.what : "",
        out: typeof s.out === "string" ? s.out : "",
      }))
    : []
  const kpis: typeof PLAN.kpis = Array.isArray(v.kpis)
    ? v.kpis.filter(isRecord).map((k) => ({
        k: typeof k.k === "string" ? k.k : "",
        v: typeof k.v === "string" ? k.v : "",
        by: typeof k.by === "string" ? k.by : "",
      }))
    : []
  const budget: typeof PLAN.budget = isRecord(v.budget)
    ? {
        ai: typeof v.budget.ai === "number" ? v.budget.ai : 0,
        ads: typeof v.budget.ads === "number" ? v.budget.ads : 0,
      }
    : { ai: 0, ads: 0 }
  return { title, phases, steps, kpis, budget }
}

function clampDay(startDate: string | null, days: number, nowMs: number): number {
  if (!startDate) return 1
  const start = new Date(startDate).getTime()
  if (Number.isNaN(start)) return 1
  const elapsed = Math.floor((nowMs - start) / 86_400_000) + 1
  return Math.min(days, Math.max(1, elapsed))
}

/**
 * Build the campaign bundle the views use from one campaign row plus its tasks
 * and inbox items. `nowMs` is injectable so the day counter is deterministic in
 * tests.
 */
export function deriveCampaign(
  campaign: Row<"campaigns"> | null,
  taskRows: Row<"tasks">[],
  inboxRows: Row<"inbox_items">[],
  nowMs: number = Date.now(),
): CampaignData {
  const empty: CampaignData = {
    running: false,
    day: 0,
    signups: 0,
    planned: 0,
    items: [],
    stuck: [],
    spend: 0,
    health: "On track",
    phaseIdx: 0,
    plan: EMPTY_PLAN,
    personas: [],
  }
  if (!campaign) return empty

  const running = campaign.status === "running"
  const plan = parsePlan(campaign.plan) ?? EMPTY_PLAN
  const days = planDays(campaign.plan)
  const signups = parseSignups(campaign.metrics)
  const spend = parseSpend(campaign.metrics)

  const day = running ? clampDay(campaign.start_date, days, nowMs) : 0
  // Sign-up pace only for a plan with a sign-up goal; a content page is judged on its own KPIs.
  const signupGoal = plan.kpis.some((k) => /sign-?ups?/i.test(k.k))
  const planned = running && signupGoal ? day * 75 : 0

  const codeById = new Map(taskRows.map((t) => [t.id, t.code]))
  // "Needs you" is what is still open: answered and approved items are history.
  const items: InboxItem[] = inboxRows.filter((row) => row.status === "open").map((row) =>
    mapInboxItem(row, row.task_id ? codeById.get(row.task_id) : undefined),
  )
  const stuck: CrewTask[] = taskRows.filter((t) => t.state === "input-required").map(mapTask)

  const phaseIdx = day <= 7 ? 0 : day <= 28 ? 1 : day <= 39 ? 2 : 3
  const health: CampaignData["health"] = !running
    ? "On track"
    : planned > 0 && day > GRACE_DAYS && signups < planned * 0.7
      ? "Off track"
      : items.length > 2 || stuck.length
        ? "At risk"
        : "On track"

  return { running, day, signups, planned, items, stuck, spend, health, phaseIdx, plan, personas: parsePersonas(campaign.plan) }
}
