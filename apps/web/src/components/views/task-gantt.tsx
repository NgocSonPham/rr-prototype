"use client"

// The Plan tab as a Gantt chart (Sonny 12/2026): one row per task under its
// stage, campaign days across, a light bar for the plan and a solid bar for what
// really happened, so the owner sees at a glance how far the campaign has got and
// who is late. Planned dates are derived in lib/data/gantt.ts. Read-only: a click
// opens the same task drawer as the list.
import { LoadingState } from "../ui/loading-state"
import * as React from "react"
import { AlertTriangleIcon, InfoIcon } from "lucide-react"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { AgentAvatar } from "@/components/agent"
import { agent, type CrewTask } from "@/lib/mock"
import type { Json } from "@rr/db"
import { useLiveRows } from "@/lib/data/realtime"
import { taskKind } from "@/lib/data/task-kinds"
import { campaignDays, campaignStartMs, DAY_MS, groupByPlatform, groupGantt, planGantt, titleWithoutPlatform, stageLabel, stageSpans, type GanttBar, type GanttPhase, type GanttStatus, type GanttTask } from "@/lib/data/gantt"
import { useElementWidth } from "@/lib/use-size"
import { cn } from "@/lib/utils"

const DAY_PX = 22
const STAGE_H = 20
const HEAD_H = 54 + STAGE_H
const GROUP_H = 30
const ROW_H = 38

const STATUS: Record<GanttStatus, { label: string; bar: string; dot: string; text: string }> = {
  done: { label: "Done", bar: "bg-success", dot: "bg-success", text: "text-success" },
  running: { label: "Running", bar: "bg-primary", dot: "bg-primary", text: "text-primary" },
  waiting: { label: "Waiting for you", bar: "bg-warning", dot: "bg-warning", text: "text-warning" },
  late: { label: "Late", bar: "bg-destructive", dot: "bg-destructive", text: "text-destructive" },
  failed: { label: "Failed", bar: "bg-destructive", dot: "bg-destructive", text: "text-destructive" },
  "not-started": { label: "Not started", bar: "bg-faint", dot: "bg-border-strong", text: "text-muted-foreground" },
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v)
}

/** `plan.task_phases` (names and the codes they list), else `plan.phases` names. */
function phasesOf(plan: Json | null | undefined): GanttPhase[] {
  if (!isRecord(plan)) return []
  const list: unknown[] = Array.isArray(plan.task_phases) && plan.task_phases.length > 0 ? plan.task_phases : Array.isArray(plan.phases) ? plan.phases : []
  return list.filter(isRecord).map((p) => ({
    name: typeof p.name === "string" ? p.name : "",
    tasks: Array.isArray(p.tasks) ? p.tasks.filter((c: unknown): c is string => typeof c === "string") : undefined,
  }))
}

function dateOf(startMs: number, d: number): string {
  return new Date(startMs + d * DAY_MS).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" })
}

function useNow(everyMs = 60_000): number {
  const [now, setNow] = React.useState(() => Date.now())
  React.useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), everyMs)
    return () => window.clearInterval(id)
  }, [everyMs])
  return now
}

function barTitle(b: GanttBar, startMs: number): string {
  const t = b.task
  const plan = b.standing ? `Planned from day ${Math.floor(b.plannedStart) + 1}, stands by to the end` : `Planned day ${Math.floor(b.plannedStart) + 1}–${Math.ceil(b.plannedEnd)} (${dateOf(startMs, b.plannedStart)} – ${dateOf(startMs, b.plannedEnd - 1)})`
  const actual = b.actualStart === null ? "Not started" : `Started ${dateOf(startMs, b.actualStart)}${b.status === "done" ? `, done ${dateOf(startMs, b.actualEnd ?? b.actualStart)}` : ""}`
  const late = b.daysLate > 0 ? ` · ${b.daysLate} day${b.daysLate > 1 ? "s" : ""} late` : ""
  return `${t.code} · ${t.title}\n${agent(t.agent).name} · ${STATUS[b.status].label}${late}\n${plan}\n${actual}`
}

export function TaskGantt({ tasks, campaignId, onOpenTask }: { tasks: CrewTask[]; campaignId: string | null; onOpenTask: (code: string) => void }) {
  const { rows: taskRows, loading } = useLiveRows("tasks")
  const { rows: runRows } = useLiveRows("task_runs")
  const { rows: campaigns } = useLiveRows("campaigns")
  const now = useNow()
  const [ref, width] = useElementWidth<HTMLDivElement>()
  const narrow = width < 640
  const labelW = narrow ? 128 : 300

  const campaign = campaigns.find((c) => c.id === campaignId) ?? null
  const model = React.useMemo(() => {
    const wanted = new Map(tasks.map((t) => [t.id, t]))
    const rows = taskRows.filter((r) => (!campaignId || r.campaign_id === campaignId) && wanted.has(r.code))
    const firstRun = new Map<string, string>()
    for (const run of runRows) {
      if (!run.started_at) continue
      const prev = firstRun.get(run.task_id)
      if (!prev || Date.parse(run.started_at) < Date.parse(prev)) firstRun.set(run.task_id, run.started_at)
    }
    const earliest = rows.reduce<string | null>((min, r) => (!min || Date.parse(r.created_at) < Date.parse(min) ? r.created_at : min), null)
    const startMs = campaignStartMs(campaign?.start_date, campaign?.created_at ?? earliest)
    if (startMs === null) return null
    const input: GanttTask[] = rows.map((r) => {
      const crew = wanted.get(r.code)!
      return {
        code: r.code,
        title: r.title,
        agent: crew.agent,
        state: r.state,
        deps: crew.deps,
        meta: isRecord(r.meta) ? r.meta : {},
        createdAt: r.created_at,
        updatedAt: r.updated_at,
        runStartedAt: firstRun.get(r.id) ?? null,
        standing: taskKind(crew).kind !== "once",
      }
    })
    const plan = campaign?.plan
    const planDays = isRecord(plan) && typeof plan.days === "number" ? plan.days : undefined
    // The whole campaign, to its goal date: every stage is a segment of the same axis.
    const days = campaignDays({ startMs, endDate: campaign?.end_date ?? null, planDays, goal: `${campaign?.goal ?? ""} ${campaign?.name ?? ""}` })
    const phases = phasesOf(plan)
    const g = planGantt(input, { startMs, days, nowMs: now })
    return { startMs, phases, g, groups: groupGantt(g.bars, phases, g.totalDays) }
  }, [tasks, taskRows, runRows, campaign, campaignId, now])

  // The ref sits on a wrapper that is always rendered, so the width is measured from the first paint.
  return (
    <div ref={ref} data-testid="task-gantt">
      {loading && taskRows.length === 0 ? (
        <LoadingState label="Loading the plan" size="compact" />
      ) : !model || model.g.bars.length === 0 ? (
        <p className="rounded-xl border bg-card px-3 py-3 text-[13px] text-muted-foreground">No tasks yet. Chief creates them when the campaign starts.</p>
      ) : (
        <GanttChart model={model} narrow={narrow} labelW={labelW} onOpenTask={onOpenTask} />
      )}
    </div>
  )
}

type Model = { startMs: number; phases: GanttPhase[]; g: ReturnType<typeof planGantt>; groups: ReturnType<typeof groupGantt> }

function GanttChart({ model, narrow, labelW, onOpenTask }: { model: Model; narrow: boolean; labelW: number; onOpenTask: (code: string) => void }) {
  const { startMs, phases, g } = model
  // #owner: each platform's steps together, to see how far each one is; stages stay one click away.
  const [by, setBy] = React.useState<"platform" | "stage">("platform")
  const groups: (Model["groups"][number] & { done?: number; total?: number })[] = by === "platform" ? groupByPlatform(g.bars) : model.groups
  const W = g.totalDays * DAY_PX
  const x = (d: number) => Math.max(0, Math.min(W, d * DAY_PX))
  const todayX = g.today >= 0 && g.today <= g.totalDays ? x(g.today) : null

  // Row positions, for the dependency connectors.
  const yOf = new Map<string, number>()
  let y = HEAD_H
  for (const grp of groups) {
    y += GROUP_H
    for (const b of grp.bars) { yOf.set(b.task.code, y + ROW_H / 2); y += ROW_H }
  }
  const height = y
  const barBy = new Map(g.bars.map((b) => [b.task.code, b]))

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2 text-[13px]">
        <div className="flex rounded-md border bg-card p-0.5 text-[12px]" role="group" aria-label="Group the steps" data-testid="gantt-group-by">
          {(["platform", "stage"] as const).map((k) => (
            <button key={k} onClick={() => setBy(k)} aria-pressed={by === k} className={cn("rounded px-2 py-0.5 font-medium", by === k ? "bg-accent text-foreground" : "text-muted-foreground hover:text-foreground")}>
              By {k}
            </button>
          ))}
        </div>
        <p data-testid="gantt-summary">
          <b className="tabular-nums">{g.done}/{g.total}</b> done · {stageLabel(g.day, phases, g.totalDays)} · Day {g.day} of {g.totalDays} ·{" "}
          <span className={cn(g.late.length > 0 ? "font-medium text-destructive" : "text-success")}>{g.late.length} late</span>
        </p>
        <Popover>
          <PopoverTrigger className="grid size-6 place-items-center rounded-full text-faint hover:bg-accent hover:text-foreground" aria-label="What the colours mean"><InfoIcon className="size-3.5" /></PopoverTrigger>
          <PopoverContent align="start" className="w-64 p-3 text-[12px]">
            <p className="mb-2 font-semibold">Reading the chart</p>
            <ul className="flex flex-col gap-1.5 text-muted-foreground">
              <li className="flex items-center gap-2"><span className="h-2.5 w-5 rounded-sm border border-border-strong bg-muted" />Planned dates</li>
              {(["done", "running", "waiting", "late"] as const).map((st) => <li key={st} className="flex items-center gap-2"><span className={cn("h-1.5 w-5 rounded-full", STATUS[st].bar)} />{STATUS[st].label}</li>)}
              <li className="flex items-center gap-2"><span className="w-5 border-t-2 border-dashed border-border-strong" />Ongoing: on a schedule or when something happens</li>
              <li className="flex items-center gap-2"><span className="h-3 w-0.5 bg-destructive" />Today</li>
            </ul>
          </PopoverContent>
        </Popover>
      </div>

      {g.late.length > 0 && (
        <div className="rounded-xl border border-destructive/30 bg-danger-soft/40 px-3 py-2" data-testid="gantt-late">
          <p className="mb-1 flex items-center gap-1.5 text-[12.5px] font-semibold text-destructive"><AlertTriangleIcon className="size-3.5" />Late</p>
          <ul className="flex flex-col">
            {g.late.map((b) => (
              <li key={b.task.code}>
                <button onClick={() => onOpenTask(b.task.code)} className="flex w-full items-center gap-2 rounded-md px-1 py-1 text-left text-[13px] hover:bg-card">
                  <AgentAvatar id={b.task.agent} size={20} />
                  <span className="font-mono text-[11.5px] text-faint">{b.task.code}</span>
                  <span className="min-w-0 flex-1 truncate">{b.task.title}</span>
                  <span className="shrink-0 text-[12px] font-medium text-destructive tabular-nums">{b.daysLate} day{b.daysLate > 1 ? "s" : ""} late</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="overflow-x-auto rounded-xl border bg-card" data-testid="gantt-scroll">
        <div className="relative" style={{ width: labelW + W, height }}>
          {/* Header: stages, weeks and days */}
          <div className="relative z-30 flex border-b bg-card" style={{ height: HEAD_H }}>
            <div className="sticky left-0 z-50 flex shrink-0 items-end border-r bg-card px-3 pb-1.5 text-[11.5px] font-semibold text-muted-foreground" style={{ width: labelW }}>Task</div>
            <div className="relative shrink-0" style={{ width: W }}>
              {stageSpans(g.totalDays, phases).map((st) => (
                <span key={st.i} title={`Stage ${st.i + 1} · ${st.name}: day ${st.from + 1} to ${st.to}`} className={cn("absolute top-0 flex items-center truncate border-r px-1.5 text-[10.5px] font-semibold", st.i % 2 === 0 ? "bg-primary-soft/60 text-primary" : "bg-muted text-muted-foreground")} style={{ left: st.from * DAY_PX, width: (st.to - st.from) * DAY_PX, height: STAGE_H }}>
                  {st.i + 1} · {st.name}
                </span>
              ))}
              {Array.from({ length: g.totalDays }, (_, d) => (
                <React.Fragment key={d}>
                  {d % 7 === 0 && <span className="absolute pl-1 text-[11px] font-medium whitespace-nowrap text-muted-foreground" style={{ left: d * DAY_PX, top: STAGE_H + 3 }}>Wk {d / 7 + 1} · {dateOf(startMs, d)}</span>}
                  <span className={cn("absolute bottom-1 text-center text-[10px] tabular-nums", d + 1 === g.day && todayX !== null ? "font-semibold text-destructive" : "text-faint")} style={{ left: d * DAY_PX, width: DAY_PX }}>{d + 1}</span>
                </React.Fragment>
              ))}
            </div>
          </div>

          {/* Week grid */}
          <div className="pointer-events-none absolute bottom-0" style={{ left: labelW, top: HEAD_H, width: W }}>
            {Array.from({ length: Math.ceil(g.totalDays / 7) }, (_, w) => <span key={w} className={cn("absolute top-0 bottom-0 border-l", w % 2 === 1 && "bg-muted/30")} style={{ left: w * 7 * DAY_PX, width: 7 * DAY_PX }} />)}
          </div>

          {groups.map((grp) => (
            <div key={grp.key}>
              <div className="relative flex border-b bg-muted/50" style={{ height: GROUP_H }}>
                <div className="sticky left-0 z-40 flex items-center bg-muted px-3 text-[12px] font-semibold whitespace-nowrap" style={{ width: narrow ? labelW : undefined }}>
                  <span className="truncate">{grp.name}</span>
                  {grp.total !== undefined && (
                    <span className="ml-2 inline-flex items-center gap-1.5 font-normal text-muted-foreground" data-testid="gantt-platform-progress">
                      <span className="h-1.5 w-12 overflow-hidden rounded-full bg-border"><span className="block h-full rounded-full bg-success" style={{ width: `${((grp.done ?? 0) / Math.max(1, grp.total)) * 100}%` }} /></span>
                      <span className="tabular-nums">{grp.done}/{grp.total} done</span>
                    </span>
                  )}
                </div>
              </div>
              {grp.bars.map((b) => {
                const S = STATUS[b.status]
                return (
                  <div key={b.task.code} className="group relative flex border-b last:border-b-0" style={{ height: ROW_H }}>
                    <button onClick={() => onOpenTask(b.task.code)} title={barTitle(b, startMs)} className="sticky left-0 z-40 flex shrink-0 items-center gap-2 border-r bg-card px-2.5 text-left group-hover:bg-accent" style={{ width: labelW }} data-gantt-row={b.task.code}>
                      <AgentAvatar id={b.task.agent} size={narrow ? 18 : 22} />
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-1.5 text-[11px] text-faint">
                          <span className={cn("size-1.5 shrink-0 rounded-full", S.dot)} />
                          <span className="font-mono">{b.task.code}</span>
                          {!narrow && <span className="truncate">· {agent(b.task.agent).name}</span>}
                        </span>
                        <span className="block truncate text-[12.5px] leading-tight font-medium">{by === "platform" ? titleWithoutPlatform(b.task.title) : b.task.title}</span>
                      </span>
                      {!narrow && b.daysLate > 0 && b.status === "late" && <span className="shrink-0 text-[11px] font-medium text-destructive tabular-nums">+{b.daysLate}d</span>}
                    </button>
                    <div className="relative shrink-0" style={{ width: W }}>
                      <button onClick={() => onOpenTask(b.task.code)} title={barTitle(b, startMs)} aria-label={`${b.task.code} ${b.task.title}: ${S.label}`} className="absolute inset-y-1 cursor-pointer" style={{ left: x(b.plannedStart), width: Math.max(DAY_PX / 2, x(b.plannedEnd) - x(b.plannedStart)) }} data-gantt-bar={b.task.code}>
                        {b.standing ? (
                          <span className="absolute inset-x-0 top-1/2 -translate-y-1/2 border-t-2 border-dashed border-border-strong" />
                        ) : (
                          <span className={cn("absolute inset-x-0 top-1/2 h-4 -translate-y-1/2 rounded-md border bg-muted", b.status === "late" ? "border-destructive/50 bg-danger-soft" : "border-border-strong")} />
                        )}
                      </button>
                      {b.actualStart !== null && (
                        <button onClick={() => onOpenTask(b.task.code)} title={barTitle(b, startMs)} tabIndex={-1} className={cn("absolute top-1/2 h-2 -translate-y-1/2 rounded-full", S.bar, b.status === "running" && "animate-pulse")} style={{ left: x(b.actualStart), width: Math.max(4, x(b.actualEnd ?? b.actualStart) - x(b.actualStart)) }} />
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          ))}

          {/* Dependency connectors and the Today line */}
          <svg className="pointer-events-none absolute top-0 z-[35] overflow-visible" style={{ left: labelW }} width={W} height={height}>
            <defs><marker id="rr-gantt-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M 0 0 L 10 5 L 0 10 z" fill="var(--faint)" /></marker></defs>
            {g.bars.flatMap((b) => b.task.deps.map((d) => {
              const a = barBy.get(d)
              const y1 = yOf.get(d), y2 = yOf.get(b.task.code)
              if (!a || y1 === undefined || y2 === undefined) return null
              const x1 = x(a.standing ? a.plannedStart : a.plannedEnd), x2 = x(b.plannedStart)
              const mid = Math.max(x1 + 6, Math.min(x2 - 6, x1 + 10))
              return <path key={`${d}-${b.task.code}`} d={`M ${x1} ${y1} H ${mid} V ${y2} H ${Math.max(mid, x2)}`} fill="none" stroke="var(--faint)" strokeOpacity={0.55} strokeWidth={1.2} markerEnd="url(#rr-gantt-arrow)" />
            }))}
            {todayX !== null && (
              <g>
                <line x1={todayX} x2={todayX} y1={HEAD_H - 20} y2={height} stroke="var(--destructive)" strokeWidth={1.5} />
                <rect x={todayX - 20} y={HEAD_H - 34} width={40} height={14} rx={7} fill="var(--destructive)" />
                <text x={todayX} y={HEAD_H - 23.5} textAnchor="middle" fontSize={10} fontWeight={600} fill="white">Today</text>
              </g>
            )}
          </svg>
        </div>
      </div>
      {narrow && <p className="text-[11.5px] text-faint">Swipe the chart sideways to see the whole campaign.</p>}
    </div>
  )
}
