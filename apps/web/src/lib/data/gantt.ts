// The campaign plan as a Gantt chart (Sonny 12/2026): how far the campaign has
// got against the plan and who is late. Tasks carry no planned dates yet, so
// they are derived here: a step starts when the steps it waits for are planned
// to end (never before the campaign starts) and takes 2 days, unless
// `meta.planned_start` / `meta.planned_end` say otherwise. Standing jobs (on a
// schedule, or waking on an event) run from their planned start to the end of
// the campaign. Pure: no React, no browser, so it is unit-tested directly.
//
// Time is measured in campaign days from the start date: 0 is the first moment
// of day 1, 1 the first moment of day 2, and so on (fractions are hours).

import type { AgentId } from "../mock"

export const DAY_MS = 86_400_000
/** How long a step is planned to take when nothing says otherwise. */
export const DEFAULT_TASK_DAYS = 2

export type GanttStatus = "done" | "running" | "waiting" | "late" | "failed" | "not-started"

export type GanttTask = {
  code: string
  title: string
  agent: AgentId
  /** The raw `tasks.state`: submitted | working | input-required | completed | failed | … */
  state: string
  deps: string[]
  meta: Record<string, unknown>
  createdAt: string
  updatedAt: string
  /** When the first run started (task_runs.started_at), if known. */
  runStartedAt?: string | null
  /** A standing job (on a schedule or woken by an event) rather than a one-time step. */
  standing?: boolean
}

export type GanttBar = {
  task: GanttTask
  standing: boolean
  /** Planned span in campaign days (end exclusive). */
  plannedStart: number
  plannedEnd: number
  /** Actual span, or null when it has not started. */
  actualStart: number | null
  actualEnd: number | null
  status: GanttStatus
  /** Whole days past the planned end (open tasks: until now; done ones: when they finished). 0 when on time. */
  daysLate: number
}

export type GanttPhase = { name: string; tasks?: string[] }

export type GanttGroup = { key: string; name: string; bars: GanttBar[] }

export type GanttPlan = {
  bars: GanttBar[]
  /** Length of the timeline in days. */
  totalDays: number
  /** Now, in campaign days (may be < 0 before the start or > totalDays after the end). */
  today: number
  /** 1-based campaign day of today, clamped to the timeline. */
  day: number
  done: number
  total: number
  /** Open one-time steps past their planned end, most late first. */
  late: GanttBar[]
}

function ms(iso: string | null | undefined): number | null {
  if (!iso) return null
  const t = Date.parse(iso)
  return Number.isNaN(t) ? null : t
}

/** Start of the campaign's first day (UTC midnight of `start_date`). */
export function campaignStartMs(startDate: string | null | undefined, fallbackIso?: string | null): number | null {
  const s = ms(startDate ?? null)
  if (s !== null) return Math.floor(s / DAY_MS) * DAY_MS
  const f = ms(fallbackIso ?? null)
  return f === null ? null : Math.floor(f / DAY_MS) * DAY_MS
}

/** A timestamp as campaign days from the start. */
export function toCampaignDay(iso: string | null | undefined, startMs: number): number | null {
  const t = ms(iso)
  return t === null ? null : (t - startMs) / DAY_MS
}

/**
 * A `meta.planned_*` value as a campaign-day boundary. A number is a 1-based
 * campaign day; an ISO date is that calendar day. `edge` picks the start or the
 * end (exclusive) of that day.
 */
export function plannedDay(v: unknown, startMs: number, edge: "start" | "end"): number | null {
  let start: number | null = null
  if (typeof v === "number" && Number.isFinite(v)) start = Math.max(0, Math.floor(v) - 1)
  else if (typeof v === "string" && v.trim() !== "") {
    if (/^\d+$/.test(v.trim())) start = Math.max(0, Number(v.trim()) - 1)
    else {
      const t = ms(v)
      if (t !== null) start = Math.floor((Math.floor(t / DAY_MS) * DAY_MS - startMs) / DAY_MS)
    }
  }
  if (start === null) return null
  return edge === "start" ? start : start + 1
}

/** Stage names when the plan gives none. */
export const DEFAULT_STAGES = ["Setup", "Warm-up", "Launch push", "Keep going"]
const REF_DAYS = 69

/**
 * Last day of each of the first three stages for a campaign of `totalDays`:
 * the first week is setup, then the 69-day launch plan's split (28 and 39 of 69) scaled to the length.
 */
export function stageBounds(totalDays = REF_DAYS): [number, number, number] {
  const t = Math.max(totalDays, 10)
  const a = Math.min(7, Math.floor(t / 4))
  const b = Math.max(a + 1, Math.round((t * 28) / REF_DAYS))
  const c = Math.max(b + 1, Math.round((t * 39) / REF_DAYS))
  return [a, b, Math.min(c, t - 1)]
}

/** 0-based stage for a 1-based campaign day. */
export function stageIdx(day: number, totalDays = REF_DAYS): number {
  const [a, b, c] = stageBounds(totalDays)
  return day <= a ? 0 : day <= b ? 1 : day <= c ? 2 : 3
}

function stageName(i: number, phases: GanttPhase[]): string {
  return phases[i]?.name || DEFAULT_STAGES[i] || `Stage ${i + 1}`
}

/** "Stage 2 · Warm-up". */
export function stageLabel(day: number, phases: GanttPhase[], totalDays = REF_DAYS): string {
  const i = stageIdx(day, totalDays)
  return `Stage ${i + 1} · ${stageName(i, phases)}`
}

/** The stages as segments of the timeline, in campaign days (from inclusive, to exclusive). */
export function stageSpans(totalDays: number, phases: GanttPhase[]): { i: number; name: string; from: number; to: number }[] {
  const [a, b, c] = stageBounds(totalDays)
  const edges = [0, a, b, c, totalDays]
  return [0, 1, 2, 3].map((i) => ({ i, name: stageName(i, phases), from: edges[i]!, to: edges[i + 1]! })).filter((s) => s.to > s.from)
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"]

/** A goal date written in words: "by 23 Feb 2027", "by Feb 23, 2027". Null when there is none. */
export function goalDateMs(text: string | null | undefined): number | null {
  const s = (text ?? "").toLowerCase()
  const dm = /(\d{1,2})\s+([a-z]{3})[a-z]*\.?\s+(\d{4})/.exec(s)
  const md = /([a-z]{3})[a-z]*\.?\s+(\d{1,2}),?\s+(\d{4})/.exec(s)
  const pick = dm ? { d: dm[1], m: dm[2], y: dm[3] } : md ? { d: md[2], m: md[1], y: md[3] } : null
  if (!pick) return null
  const month = MONTHS.indexOf(pick.m!)
  return month < 0 ? null : Date.UTC(Number(pick.y), month, Number(pick.d))
}

/** Days the whole campaign runs: to its goal date, its end date or the plan's length, whichever is last. */
export function campaignDays(input: { startMs: number; endDate?: string | null; planDays?: number; goal?: string | null }): number | undefined {
  const ends = [
    input.endDate ? Date.parse(`${input.endDate.slice(0, 10)}T00:00:00Z`) : NaN,
    goalDateMs(input.goal) ?? NaN,
  ].filter((v) => Number.isFinite(v) && v > input.startMs)
  const fromDates = ends.length ? Math.round((Math.max(...ends) - input.startMs) / DAY_MS) + 1 : 0
  const days = Math.max(fromDates, input.planDays ?? 0)
  return days > 0 ? days : undefined
}

function statusOf(t: GanttTask, standing: boolean, plannedEnd: number, today: number): GanttStatus {
  if (t.state === "completed") return "done"
  if (t.state === "failed" || t.state === "canceled") return "failed"
  if (!standing && today > plannedEnd) return "late"
  if (t.state === "input-required") return "waiting"
  if (t.state === "working") return "running"
  return "not-started"
}

/** Planned and actual bars for every task, the timeline length and who is late. */
export function planGantt(tasks: GanttTask[], opts: { startMs: number; days?: number; nowMs: number }): GanttPlan {
  const { startMs, nowMs } = opts
  const today = (nowMs - startMs) / DAY_MS
  const byCode = new Map(tasks.map((t) => [t.code, t]))
  const span = new Map<string, { start: number; end: number }>()

  // Planned span of a task, its dependencies first (cycles are cut).
  const plannedOf = (t: GanttTask, seen: Set<string>): { start: number; end: number } => {
    const known = span.get(t.code)
    if (known) return known
    if (seen.has(t.code)) return { start: 0, end: DEFAULT_TASK_DAYS }
    seen.add(t.code)
    const after = t.deps
      .map((d) => byCode.get(d))
      .filter((d): d is GanttTask => d !== undefined)
      .reduce((max, d) => {
        const s = plannedOf(d, seen)
        // A standing job never "ends": what waits for it may start once it has started.
        return Math.max(max, d.standing ? s.start : s.end)
      }, 0)
    const pStart = plannedDay(t.meta.planned_start, startMs, "start")
    const pEnd = plannedDay(t.meta.planned_end, startMs, "end")
    const start = pStart ?? (pEnd !== null ? Math.min(Math.max(0, after), pEnd - 1) : Math.max(0, after))
    const end = Math.max(start + 1, pEnd ?? start + DEFAULT_TASK_DAYS)
    const s = { start, end }
    span.set(t.code, s)
    return s
  }
  for (const t of tasks) plannedOf(t, new Set())

  const lastOnce = tasks.filter((t) => !t.standing).reduce((max, t) => Math.max(max, span.get(t.code)!.end), 0)
  const totalDays = opts.days && opts.days > 0 ? Math.max(opts.days, Math.ceil(lastOnce)) : Math.max(14, Math.ceil(lastOnce) + 3, Math.ceil(today) + 1)

  const bars: GanttBar[] = tasks.map((t) => {
    const standing = !!t.standing
    const p = span.get(t.code)!
    const plannedEnd = standing ? Math.max(p.start + 1, totalDays) : p.end
    const metaStart = typeof t.meta.started_at === "string" ? toCampaignDay(t.meta.started_at, startMs) : null
    const started = t.state !== "submitted" && t.state !== "blocked"
    const actualStart = metaStart ?? (started ? toCampaignDay(t.runStartedAt ?? t.createdAt, startMs) : null)
    let actualEnd: number | null = null
    if (actualStart !== null) {
      const finished = t.state === "completed" || t.state === "failed" || t.state === "canceled"
      actualEnd = Math.max(actualStart, finished ? toCampaignDay(t.updatedAt, startMs) ?? today : today)
    }
    const status = statusOf(t, standing, plannedEnd, today)
    const lateBy = standing ? 0 : status === "done" ? (actualEnd ?? 0) - plannedEnd : status === "failed" ? 0 : today - plannedEnd
    return { task: t, standing, plannedStart: p.start, plannedEnd, actualStart, actualEnd, status, daysLate: lateBy > 0 ? Math.ceil(lateBy) : 0 }
  })

  const once = bars.filter((b) => !b.standing)
  const late = bars.filter((b) => b.status === "late").sort((a, b) => b.daysLate - a.daysLate || a.task.code.localeCompare(b.task.code, undefined, { numeric: true }))
  return {
    bars,
    totalDays,
    today,
    day: Math.min(totalDays, Math.max(1, Math.floor(today) + 1)),
    done: once.filter((b) => b.status === "done").length,
    total: once.length,
    late,
  }
}

/**
 * Bars grouped under the plan's phases: a phase that lists the task's code
 * (`plan.task_phases[].tasks`) wins, else the stage its planned start falls in.
 * Standing jobs go last in their own group. Empty groups are dropped.
 */
export function groupGantt(bars: GanttBar[], phases: GanttPhase[], totalDays = REF_DAYS): GanttGroup[] {
  const listed = new Map<string, number>()
  phases.forEach((p, i) => p.tasks?.forEach((c) => { if (!listed.has(c)) listed.set(c, i) }))
  const count = Math.max(phases.length, 4)
  const groups: GanttGroup[] = Array.from({ length: count }, (_, i) => ({ key: `stage-${i}`, name: `Stage ${i + 1} · ${stageName(i, phases)}`, bars: [] }))
  const standing: GanttGroup = { key: "standing", name: "Ongoing · on a schedule or when something happens", bars: [] }
  for (const b of bars) {
    if (b.standing) { standing.bars.push(b); continue }
    const i = listed.get(b.task.code) ?? Math.min(count - 1, stageIdx(Math.floor(b.plannedStart) + 1, totalDays))
    groups[i]!.bars.push(b)
  }
  const byPlan = (a: GanttBar, b: GanttBar) => a.plannedStart - b.plannedStart || a.task.code.localeCompare(b.task.code, undefined, { numeric: true })
  return [...groups, standing].filter((g) => g.bars.length > 0).map((g) => ({ ...g, bars: [...g.bars].sort(byPlan) }))
}

/* ---------------- Platforms ---------------- */

export const PLATFORMS = ["Facebook Page", "LinkedIn", "Facebook groups", "Website", "All channels"] as const
export type Platform = (typeof PLATFORMS)[number]

/**
 * Which platform a step works for: `meta.platform`, else the "Platform: …"
 * prefix Chief writes on step titles, else words in the title. A step that
 * names two platforms (or none) serves all channels.
 */
export function platformOf(task: { title: string; meta?: Record<string, unknown> }): Platform {
  const fromMeta = typeof task.meta?.platform === "string" ? task.meta.platform.toLowerCase() : ""
  if (task.meta?.kind === "website_review") return "Website"
  const prefix = /^([^:]{3,24}):/.exec(task.title)?.[1]?.toLowerCase() ?? ""
  const pick = (s: string): Platform | null => {
    if (/all channels|every channel|tất cả/.test(s)) return "All channels"
    if (/group|nhóm/.test(s)) return "Facebook groups"
    const li = /linkedin/.test(s)
    const fb = /facebook|\bpage\b|fan ?page|trang/.test(s)
    if (li && fb) return "All channels"
    if (li) return "LinkedIn"
    if (fb) return "Facebook Page"
    if (/website|landing|\bsite\b|web review/.test(s)) return "Website"
    return null
  }
  return pick(fromMeta) ?? pick(prefix) ?? pick(task.title.toLowerCase()) ?? "All channels"
}

/** The title without its "Platform:" prefix (the group already says it). */
export function titleWithoutPlatform(title: string): string {
  const m = /^([^:]{3,24}):\s*(.+)$/.exec(title)
  return m && pick_(m[1]) ? m[2] : title
}
function pick_(prefix: string): boolean {
  return /facebook|linkedin|page|group|website|landing|site|all channels/i.test(prefix)
}

/** Bars grouped by platform, each group with its own done count; ongoing jobs stay in their platform. */
export function groupByPlatform(bars: GanttBar[]): (GanttGroup & { done: number; total: number })[] {
  const groups = new Map<Platform, GanttBar[]>(PLATFORMS.map((p) => [p, []]))
  for (const b of bars) groups.get(platformOf(b.task))!.push(b)
  const byPlan = (a: GanttBar, b: GanttBar) => Number(a.standing) - Number(b.standing) || a.plannedStart - b.plannedStart || a.task.code.localeCompare(b.task.code, undefined, { numeric: true })
  return PLATFORMS.flatMap((p) => {
    const list = groups.get(p)!
    if (list.length === 0) return []
    return [{ key: `platform-${p}`, name: p, bars: [...list].sort(byPlan), done: list.filter((b) => b.status === "done").length, total: list.length }]
  })
}
