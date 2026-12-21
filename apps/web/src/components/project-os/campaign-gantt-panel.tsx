"use client"

import * as React from "react"
import {
  AlertTriangleIcon,
  ArrowUpRightIcon,
  CalendarIcon,
  CheckCircle2Icon,
  InfoIcon,
  LayersIcon,
  XIcon,
} from "lucide-react"
import {
  getCampaignGanttSummary,
  type CampaignDeliverable,
  type CampaignDetailRecord,
  type CampaignGanttChannel,
  type CampaignGanttStatus,
  type CampaignGanttTask,
} from "../../lib/project-os"
import { cn } from "../../lib/utils"
import {
  CAMPAIGN_AGENT_META,
  CampaignAgentAvatar,
  CampaignChannelIcon,
  CHANNEL_LABEL,
} from "./campaign-detail-shared"

const DAY_PX = 24
const STAGE_H = 22
const HEAD_H = 54 + STAGE_H
const GROUP_H = 32
const ROW_H = 40
const DAY_MS = 86_400_000

const GANTT_STATUS: Record<
  CampaignGanttStatus,
  { label: string; bar: string; dot: string; badge: string }
> = {
  done: {
    label: "Done",
    bar: "bg-emerald-500",
    dot: "bg-emerald-500",
    badge: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400",
  },
  running: {
    label: "Running",
    bar: "bg-primary",
    dot: "bg-primary",
    badge: "bg-primary/10 text-primary",
  },
  waiting_go: {
    label: "Waiting GO",
    bar: "bg-amber-500",
    dot: "bg-amber-500",
    badge: "bg-amber-500/15 text-amber-800 dark:text-amber-300",
  },
  late: {
    label: "Late",
    bar: "bg-destructive",
    dot: "bg-destructive",
    badge: "bg-danger-soft text-destructive",
  },
  not_started: {
    label: "Not started",
    bar: "bg-muted-foreground/45",
    dot: "bg-border-strong",
    badge: "bg-muted text-muted-foreground",
  },
}

const CHANNEL_ORDER: readonly CampaignGanttChannel[] = [
  "website",
  "linkedin",
  "facebook",
  "email",
  "video",
  "telegram",
  "strategy",
]

function dateOfDay(startMs: number, dayIndexZeroBased: number): string {
  return new Date(startMs + dayIndexZeroBased * DAY_MS).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  })
}

export function CampaignGanttPanel({
  detail,
  orgSlug,
  onOpenDeliverable,
}: {
  detail: CampaignDetailRecord
  orgSlug: string
  onOpenDeliverable: (deliverableId: string) => void
}) {
  const [groupBy, setGroupBy] = React.useState<"channel" | "phase">("channel")
  const [legendOpen, setLegendOpen] = React.useState(false)
  const [selectedCode, setSelectedCode] = React.useState<string | null>(null)
  const canvasRef = React.useRef<HTMLDivElement>(null)
  const [containerWidth, setContainerWidth] = React.useState(0)

  React.useEffect(() => {
    const el = canvasRef.current
    if (!el) return
    const update = () => {
      const next = Math.floor(el.clientWidth)
      setContainerWidth((prev) => (prev === next ? prev : next))
    }
    update()
    if (typeof ResizeObserver === "undefined") return
    const ro = new ResizeObserver(update)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const summary = React.useMemo(() => getCampaignGanttSummary(detail), [detail])
  const startMs = React.useMemo(() => {
    const parsed = Date.parse(detail.startDateIso)
    return Number.isFinite(parsed) ? parsed : Date.parse("2027-01-05T00:00:00.000Z")
  }, [detail.startDateIso])

  const deliverableById = React.useMemo(() => {
    const map = new Map<string, CampaignDeliverable>()
    for (const d of detail.deliverables) map.set(d.id, d)
    return map
  }, [detail.deliverables])

  const groups = React.useMemo(() => {
    if (groupBy === "phase") {
      return detail.phases
        .map((phase) => {
          const tasks = detail.ganttTasks.filter((t) => t.phaseId === phase.id)
          const done = tasks.filter((t) => t.status === "done").length
          return {
            key: phase.id,
            name: phase.name,
            subtitle: `Day ${phase.startDay}–${phase.endDay}`,
            channel: null as CampaignGanttChannel | null,
            tasks,
            done,
            total: tasks.length,
          }
        })
        .filter((g) => g.tasks.length > 0)
    }

    return CHANNEL_ORDER.map((ch) => {
      const tasks = detail.ganttTasks.filter((t) => t.channel === ch)
      const done = tasks.filter((t) => t.status === "done").length
      return {
        key: ch,
        name: CHANNEL_LABEL[ch],
        subtitle: null as string | null,
        channel: ch,
        tasks,
        done,
        total: tasks.length,
      }
    }).filter((g) => g.tasks.length > 0)
  }, [detail.ganttTasks, detail.phases, groupBy])

  const totalDays = Math.max(14, detail.totalDays)
  const labelWidth = 284
  const dayPx =
    containerWidth > labelWidth + 2
      ? Math.max(DAY_PX, Math.floor((containerWidth - labelWidth - 2) / Math.max(1, totalDays)))
      : DAY_PX
  const timelineWidth = totalDays * dayPx
  const xForDay = (dayOneBased: number) =>
    Math.max(0, Math.min(timelineWidth, (dayOneBased - 1) * dayPx))
  const todayX =
    detail.currentDay >= 1 && detail.currentDay <= totalDays
      ? (detail.currentDay - 0.5) * dayPx
      : null

  const rowGeometry = React.useMemo(() => {
    const yOf = new Map<string, number>()
    const taskByCode = new Map<string, CampaignGanttTask>()
    let y = HEAD_H
    for (const grp of groups) {
      y += GROUP_H
      for (const task of grp.tasks) {
        yOf.set(task.code, y + ROW_H / 2)
        taskByCode.set(task.code, task)
        y += ROW_H
      }
    }
    return { yOf, taskByCode, height: y }
  }, [groups])

  const selectedTask = selectedCode
    ? (detail.ganttTasks.find((t) => t.code === selectedCode) ?? null)
    : null
  const selectedDeliverable = selectedTask?.deliverableId
    ? (deliverableById.get(selectedTask.deliverableId) ?? null)
    : null

  const phaseById = React.useMemo(() => {
    const map = new Map(detail.phases.map((p) => [p.id, p]))
    return map
  }, [detail.phases])

  return (
    <div
      data-testid="campaign-gantt-panel"
      className="flex h-full min-h-0 flex-1 flex-col overflow-y-auto px-6 py-4"
    >
      <div className="mx-auto flex w-full flex-col gap-3.5">
        {/* Top Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-3 text-[13px]">
            <div
              role="group"
              aria-label="Group plan tasks"
              data-testid="campaign-gantt-group-toggle"
              className="inline-flex rounded-lg border border-border bg-card p-0.5 text-[12px]"
            >
              <button
                type="button"
                data-testid="gantt-group-channel"
                aria-pressed={groupBy === "channel"}
                onClick={() => setGroupBy("channel")}
                className={cn(
                  "cursor-pointer rounded-md px-2.5 py-1 font-medium transition-colors",
                  groupBy === "channel"
                    ? "bg-foreground text-background shadow-2xs"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                By Channel
              </button>
              <button
                type="button"
                data-testid="gantt-group-phase"
                aria-pressed={groupBy === "phase"}
                onClick={() => setGroupBy("phase")}
                className={cn(
                  "cursor-pointer rounded-md px-2.5 py-1 font-medium transition-colors",
                  groupBy === "phase"
                    ? "bg-foreground text-background shadow-2xs"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                By Phase
              </button>
            </div>

            <p data-testid="campaign-gantt-summary" className="text-muted-foreground">
              <strong className="font-semibold text-foreground tabular-nums">
                {summary.done}/{summary.total}
              </strong>{" "}
              done · <span className="text-foreground">{summary.activePhaseName}</span> · Day{" "}
              <span className="tabular-nums">{detail.currentDay}</span> of{" "}
              <span className="tabular-nums">{detail.totalDays}</span> ·{" "}
              <span
                className={cn(
                  "font-medium tabular-nums",
                  summary.late.length > 0 ? "text-destructive" : "text-emerald-700 dark:text-emerald-400",
                )}
              >
                {summary.late.length} late
              </span>
            </p>
          </div>

          <div className="relative">
            <button
              type="button"
              data-testid="gantt-legend-btn"
              aria-expanded={legendOpen}
              onClick={() => setLegendOpen((v) => !v)}
              className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-border-strong/80 bg-card px-2.5 text-[12px] font-medium text-foreground hover:bg-muted"
            >
              <InfoIcon className="size-3.5 text-muted-foreground" aria-hidden="true" />
              Legend
            </button>
            {legendOpen && (
              <div
                data-testid="gantt-legend-popover"
                className="absolute right-0 z-50 mt-1.5 w-64 rounded-xl border border-border bg-card p-3.5 text-[12px] shadow-xl"
              >
                <div className="mb-2 flex items-center justify-between">
                  <span className="font-semibold text-foreground">Reading the timeline</span>
                  <button
                    type="button"
                    aria-label="Close legend"
                    onClick={() => setLegendOpen(false)}
                    className="cursor-pointer rounded p-0.5 text-muted-foreground hover:bg-muted"
                  >
                    <XIcon className="size-3.5" aria-hidden="true" />
                  </button>
                </div>
                <ul className="space-y-1.5 text-muted-foreground">
                  <li className="flex items-center gap-2">
                    <span className="h-2.5 w-5 rounded-sm border border-border-strong bg-muted" />
                    Planned dates
                  </li>
                  {(["done", "running", "waiting_go", "late"] as const).map((st) => (
                    <li key={st} className="flex items-center gap-2">
                      <span className={cn("h-1.5 w-5 rounded-full", GANTT_STATUS[st].bar)} />
                      {GANTT_STATUS[st].label}
                    </li>
                  ))}
                  <li className="flex items-center gap-2">
                    <span className="w-5 border-t-2 border-dashed border-border-strong" />
                    Ongoing / standing cadence
                  </li>
                  <li className="flex items-center gap-2">
                    <span className="h-3.5 w-0.5 bg-destructive" />
                    Today (Day {detail.currentDay})
                  </li>
                </ul>
              </div>
            )}
          </div>
        </div>

        {/* Late Tasks Callout Banner */}
        {summary.late.length > 0 && (
          <div
            data-testid="campaign-gantt-late-banner"
            className="rounded-xl border border-destructive/30 bg-danger-soft/45 px-3.5 py-2.5"
          >
            <div className="mb-1.5 flex items-center gap-1.5 text-[12.5px] font-semibold text-destructive">
              <AlertTriangleIcon className="size-3.5 shrink-0" aria-hidden="true" />
              Late tasks ({summary.late.length})
            </div>
            <ul className="space-y-1">
              {summary.late.map((task) => (
                <li key={task.code}>
                  <button
                    type="button"
                    onClick={() => setSelectedCode(task.code)}
                    className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2 py-1 text-left text-[12.5px] hover:bg-card"
                  >
                    <CampaignAgentAvatar id={task.agentId} size={20} />
                    <span className="font-mono text-[11px] text-muted-foreground">{task.code}</span>
                    <span className="min-w-0 flex-1 truncate font-medium text-foreground">
                      {task.title}
                    </span>
                    <span className="shrink-0 rounded-full bg-destructive/15 px-2 py-0.5 text-[11px] font-semibold text-destructive tabular-nums">
                      +{task.daysLate}d late
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Main Canvas + Optional Selected Task Drawer */}
        <div className="flex flex-col gap-3.5 xl:flex-row xl:items-start">
          <div
            ref={canvasRef}
            data-testid="campaign-gantt-canvas"
            className="min-w-0 flex-1 overflow-x-auto rounded-xl border border-border/85 bg-card shadow-2xs"
          >
            <div className="relative" style={{ width: labelWidth + timelineWidth, height: rowGeometry.height }}>
              {/* 3-Tier Header */}
              <div className="relative z-30 flex border-b border-border bg-card" style={{ height: HEAD_H }}>
                <div
                  className="sticky left-0 z-40 flex shrink-0 items-end border-r border-border bg-card px-3 pb-2 text-[11.5px] font-semibold text-muted-foreground"
                  style={{ width: labelWidth }}
                >
                  Task
                </div>
                <div className="relative shrink-0" style={{ width: timelineWidth }}>
                  {/* Tier 1: Phase color bands (cleanly truncated, full tooltip) */}
                  {detail.phases.map((phase, idx) => {
                    const startZero = Math.max(0, phase.startDay > 0 ? phase.startDay - 1 : 0)
                    const endZero = Math.max(startZero + 1, phase.endDay)
                    const left = startZero * dayPx
                    const width = Math.max(dayPx, (endZero - startZero) * dayPx)
                    return (
                      <span
                        key={phase.id}
                        title={`${idx + 1} · ${phase.name}: Day ${phase.startDay}–${phase.endDay}`}
                        className={cn(
                          "absolute top-0 flex items-center overflow-hidden whitespace-nowrap border-r border-border/80 px-2 text-[10.5px] font-semibold",
                          idx % 2 === 0
                            ? "bg-primary/10 text-primary"
                            : "bg-muted/80 text-foreground/80",
                        )}
                        style={{ left, width, height: STAGE_H }}
                      >
                        <span className="min-w-0 truncate">
                          {idx + 1} · {phase.name}
                        </span>
                      </span>
                    )
                  })}

                  {/* Tier 2 & 3: Weeks + Days (Today highlighted cleanly on Day axis, never overlapping Phase/Week!) */}
                  {Array.from({ length: totalDays }, (_, d) => {
                    const isToday = d + 1 === detail.currentDay
                    return (
                      <React.Fragment key={d}>
                        {d % 7 === 0 && (
                          <span
                            className="absolute pl-1.5 text-[11px] font-medium whitespace-nowrap text-muted-foreground"
                            style={{ left: d * dayPx, top: STAGE_H + 4 }}
                          >
                            Wk {d / 7 + 1} · {dateOfDay(startMs, d)}
                          </span>
                        )}
                        <span
                          className="absolute bottom-1 flex items-center justify-center text-[10px] tabular-nums"
                          style={{ left: d * dayPx, width: dayPx }}
                        >
                          {isToday ? (
                            <span
                              data-testid="campaign-gantt-today-badge"
                              title={`Today (Day ${detail.currentDay})`}
                              className="inline-flex h-4.5 items-center gap-0.5 rounded-full bg-destructive px-1.5 text-[9.5px] font-bold text-white shadow-2xs"
                            >
                              <span>{d + 1}</span>
                              {dayPx >= 46 && <span className="text-[8.5px] font-semibold uppercase">Today</span>}
                            </span>
                          ) : (
                            <span className="text-muted-foreground/75">{d + 1}</span>
                          )}
                        </span>
                      </React.Fragment>
                    )
                  })}
                </div>
              </div>

              {/* Alternating week background shading */}
              <div
                className="pointer-events-none absolute bottom-0"
                style={{ left: labelWidth, top: HEAD_H, width: timelineWidth }}
              >
                {Array.from({ length: Math.ceil(totalDays / 7) }, (_, w) => (
                  <span
                    key={w}
                    className={cn(
                      "absolute top-0 bottom-0 border-l border-border/50",
                      w % 2 === 1 && "bg-muted/30",
                    )}
                    style={{ left: w * 7 * dayPx, width: Math.min(7, totalDays - w * 7) * dayPx }}
                  />
                ))}
              </div>

              {/* SVG Dependency Connectors */}
              <svg
                className="pointer-events-none absolute top-0 left-0 z-20"
                width={labelWidth + timelineWidth}
                height={rowGeometry.height}
                aria-hidden="true"
              >
                {detail.ganttTasks.flatMap((task) => {
                  const toY = rowGeometry.yOf.get(task.code)
                  if (toY === undefined) return []
                  const toX = labelWidth + xForDay(task.plannedStartDay)
                  return task.deps.map((depCode) => {
                    const dep = rowGeometry.taskByCode.get(depCode)
                    const fromY = rowGeometry.yOf.get(depCode)
                    if (!dep || fromY === undefined) return null
                    const fromX = labelWidth + xForDay(dep.plannedEndDay + 1)
                    const midX = Math.max(fromX + 8, Math.min(toX - 6, (fromX + toX) / 2))
                    const d = `M ${fromX} ${fromY} L ${midX} ${fromY} L ${midX} ${toY} L ${toX} ${toY}`
                    return (
                      <path
                        key={`${depCode}->${task.code}`}
                        d={d}
                        fill="none"
                        stroke="currentColor"
                        strokeWidth={1.25}
                        className="text-border-strong/80"
                      />
                    )
                  })
                })}
              </svg>

              {/* Red vertical Today Line (starts cleanly BELOW header so it never slices Phase/Week labels) */}
              {todayX !== null && (
                <div
                  data-testid="campaign-gantt-today-line"
                  className="pointer-events-none absolute z-30 w-0.5 bg-destructive/85"
                  style={{ left: labelWidth + todayX, top: HEAD_H, bottom: 0 }}
                />
              )}

              {/* Groups + Rows */}
              {groups.map((grp) => {
                const pct = grp.total > 0 ? Math.round((grp.done / grp.total) * 100) : 0
                return (
                  <div key={grp.key}>
                    <div
                      className="relative flex border-b border-border/80 bg-muted/45"
                      style={{ height: GROUP_H }}
                    >
                      <div
                        className="sticky left-0 z-30 flex items-center gap-2 border-r border-border bg-muted/90 px-3 text-[12px] font-semibold text-foreground"
                        style={{ width: labelWidth }}
                      >
                        {grp.channel ? (
                          <CampaignChannelIcon channel={grp.channel} size={18} />
                        ) : (
                          <LayersIcon className="size-3.5 text-muted-foreground" aria-hidden="true" />
                        )}
                        <span className="truncate">{grp.name}</span>
                        <span className="ml-auto inline-flex shrink-0 items-center gap-1.5 text-[11px] font-normal text-muted-foreground tabular-nums">
                          <span className="h-1.5 w-10 overflow-hidden rounded-full bg-border">
                            <span
                              className="block h-full rounded-full bg-emerald-500"
                              style={{ width: `${pct}%` }}
                            />
                          </span>
                          {grp.done}/{grp.total}
                        </span>
                      </div>
                    </div>

                    {grp.tasks.map((task) => {
                      const st = GANTT_STATUS[task.status]
                      const isSelected = selectedCode === task.code
                      const plannedLeft = xForDay(task.plannedStartDay)
                      const plannedWidth = Math.max(
                        dayPx,
                        (task.plannedEndDay - task.plannedStartDay + 1) * dayPx,
                      )
                      const actualLeft =
                        task.actualStartDay !== null ? xForDay(task.actualStartDay) : null
                      const actualEnd = task.actualEndDay ?? detail.currentDay
                      const actualWidth =
                        task.actualStartDay !== null
                          ? Math.max(dayPx * 0.75, (actualEnd - task.actualStartDay + 1) * dayPx)
                          : 0

                      return (
                        <div
                          key={task.code}
                          className={cn(
                            "group relative flex border-b border-border/70 last:border-b-0",
                            isSelected && "bg-primary/5",
                          )}
                          style={{ height: ROW_H }}
                        >
                          {/* Sticky Left Row Label */}
                          <button
                            type="button"
                            data-testid={`gantt-row-${task.code}`}
                            onClick={() => setSelectedCode(task.code)}
                            className={cn(
                              "sticky left-0 z-30 flex shrink-0 cursor-pointer items-center gap-2 border-r border-border px-2.5 text-left transition-colors",
                              isSelected ? "bg-primary/8" : "bg-card group-hover:bg-muted/55",
                            )}
                            style={{ width: labelWidth }}
                          >
                            <CampaignAgentAvatar id={task.agentId} size={22} />
                            <span className="min-w-0 flex-1">
                              <span className="flex items-center gap-1.5 text-[10.5px] text-muted-foreground">
                                <span className={cn("size-1.5 shrink-0 rounded-full", st.dot)} />
                                <span className="font-mono">{task.code}</span>
                                <span className="truncate">
                                  · {CAMPAIGN_AGENT_META[task.agentId]?.name ?? task.agentId}
                                </span>
                              </span>
                              <span className="block truncate text-[12px] leading-tight font-medium text-foreground">
                                {task.title}
                              </span>
                            </span>
                            {task.daysLate > 0 && task.status === "late" && (
                              <span className="shrink-0 rounded bg-destructive/12 px-1.5 py-0.5 text-[10.5px] font-semibold text-destructive tabular-nums">
                                +{task.daysLate}d
                              </span>
                            )}
                          </button>

                          {/* Timeline Bars */}
                          <div className="relative shrink-0" style={{ width: timelineWidth }}>
                            {/* Planned Bar (or dashed standing cadence) */}
                            <button
                              type="button"
                              data-testid={`gantt-bar-${task.code}`}
                              aria-label={`${task.code} ${task.title}: ${st.label}`}
                              onClick={() => setSelectedCode(task.code)}
                              className="absolute inset-y-1 cursor-pointer"
                              style={{ left: plannedLeft, width: plannedWidth }}
                            >
                              {task.standing ? (
                                <span className="absolute inset-x-0 top-1/2 -translate-y-1/2 border-t-2 border-dashed border-border-strong" />
                              ) : (
                                <span
                                  className={cn(
                                    "absolute inset-x-0 top-1/2 h-4 -translate-y-1/2 rounded-md border",
                                    task.status === "late"
                                      ? "border-destructive/50 bg-danger-soft/70"
                                      : "border-border-strong/75 bg-muted/75",
                                  )}
                                />
                              )}
                            </button>

                            {/* Actual Bar */}
                            {actualLeft !== null && actualWidth > 0 && (
                              <button
                                type="button"
                                tabIndex={-1}
                                aria-hidden="true"
                                onClick={() => setSelectedCode(task.code)}
                                className={cn(
                                  "absolute top-1/2 z-10 h-2 -translate-y-1/2 cursor-pointer rounded-full shadow-2xs",
                                  st.bar,
                                )}
                                style={{ left: actualLeft, width: actualWidth }}
                              />
                            )}
                          </div>
                        </div>
                      )
                    })}
                  </div>
                )
              })}
            </div>
          </div>

          {/* Interactive Task Detail Side Card */}
          {selectedTask && (
            <aside
              data-testid="gantt-task-detail-card"
              className="w-full shrink-0 rounded-2xl border border-border/85 bg-card p-4 shadow-sm xl:w-[320px]"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2">
                  <CampaignAgentAvatar id={selectedTask.agentId} size={28} />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono text-[11px] font-semibold text-muted-foreground">
                        {selectedTask.code}
                      </span>
                      <span
                        className={cn(
                          "rounded-full px-2 py-0.5 text-[10.5px] font-semibold",
                          GANTT_STATUS[selectedTask.status].badge,
                        )}
                      >
                        {GANTT_STATUS[selectedTask.status].label}
                      </span>
                    </div>
                    <p className="text-[11.5px] text-muted-foreground">
                      {CAMPAIGN_AGENT_META[selectedTask.agentId]?.name ?? selectedTask.agentId}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  aria-label="Close task detail"
                  onClick={() => setSelectedCode(null)}
                  className="cursor-pointer rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                  <XIcon className="size-4" aria-hidden="true" />
                </button>
              </div>

              <h3 className="mt-2.5 text-[14.5px] font-semibold text-foreground">
                {selectedTask.title}
              </h3>

              <dl className="mt-3 space-y-2 border-t border-border/70 pt-3 text-[12px]">
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-muted-foreground">Phase</dt>
                  <dd className="font-medium text-foreground">
                    {phaseById.get(selectedTask.phaseId)?.name ?? selectedTask.phaseId}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-muted-foreground">Channel</dt>
                  <dd className="inline-flex items-center gap-1.5 font-medium text-foreground">
                    <CampaignChannelIcon channel={selectedTask.channel} size={16} />
                    {CHANNEL_LABEL[selectedTask.channel]}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-muted-foreground">Planned</dt>
                  <dd className="inline-flex items-center gap-1 font-medium text-foreground tabular-nums">
                    <CalendarIcon className="size-3 text-muted-foreground" aria-hidden="true" />
                    Day {selectedTask.plannedStartDay}–{selectedTask.plannedEndDay} (
                    {dateOfDay(startMs, selectedTask.plannedStartDay - 1)} –{" "}
                    {dateOfDay(startMs, selectedTask.plannedEndDay - 1)})
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-muted-foreground">Actual</dt>
                  <dd className="font-medium text-foreground tabular-nums">
                    {selectedTask.actualStartDay !== null
                      ? `Day ${selectedTask.actualStartDay}${selectedTask.actualEndDay !== null ? `–${selectedTask.actualEndDay}` : " (in progress)"}`
                      : "Not started"}
                  </dd>
                </div>
                {selectedTask.deps.length > 0 && (
                  <div className="flex items-center justify-between gap-2">
                    <dt className="text-muted-foreground">Depends on</dt>
                    <dd className="font-mono text-[11px] font-medium text-foreground">
                      {selectedTask.deps.join(", ")}
                    </dd>
                  </div>
                )}
              </dl>

              <div className="mt-4 flex flex-col gap-2 border-t border-border/70 pt-3">
                {selectedDeliverable ? (
                  <button
                    type="button"
                    data-testid="gantt-preview-deliverable-btn"
                    onClick={() => onOpenDeliverable(selectedDeliverable.id)}
                    className="inline-flex h-8 w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-foreground px-3 text-[12.5px] font-medium text-background hover:bg-foreground/90"
                  >
                    <CheckCircle2Icon className="size-3.5" aria-hidden="true" />
                    Preview &amp; Approve Output ({selectedDeliverable.code})
                  </button>
                ) : null}

                {selectedTask.workflowId && (
                  <a
                    href={`/${orgSlug}?section=workflows&workflow=${selectedTask.workflowId}`}
                    className="inline-flex h-8 w-full items-center justify-center gap-1 rounded-lg border border-border-strong bg-background px-3 text-[12px] font-medium text-foreground hover:bg-muted"
                  >
                    Open Linked Workflow
                    <ArrowUpRightIcon className="size-3.5" aria-hidden="true" />
                  </a>
                )}
              </div>
            </aside>
          )}
        </div>
      </div>
    </div>
  )
}
