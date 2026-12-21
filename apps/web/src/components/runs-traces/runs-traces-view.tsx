"use client"

import * as React from "react"
import {
  ActivityIcon,
  AlertTriangleIcon,
  ArrowLeftIcon,
  ChevronRightIcon,
  ClockIcon,
  EyeIcon,
  RotateCcwIcon,
  ShieldCheckIcon,
  SquareIcon,
} from "lucide-react"
import type { Company } from "../../lib/entry-path"
import { clearPinScreenContext, publishPinScreenContext } from "../../lib/pin-widget"
import { cn } from "../../lib/utils"
import { AgentArt } from "../agent-art"
import { FloatingStatusToast } from "../ui/floating-status-toast"
import { FIXED_AGENT_TEAM } from "../shell/agent-team"
import { MultiFilterPopover, type MultiFilterGroup } from "../content-os/multi-filter-popover"
import { ListPaginationBar, ListSearchInput, ListSortPopover } from "../shell/list-controls"
import { PageHeader, type PageHeaderTabItem } from "../shell/page-header"
import { ResizableSplitPane } from "../shell/resizable-split-pane"
import {
  createInitialRuns,
  filterRuns,
  formatDurationMs,
  matchesRunProjectScope,
  RUNS_PAGE_SIZE,
  sortRuns,
  type RunCategory,
  type RunRecord,
  type RunSortKey,
  type RunStatus,
  type TraceSpan,
} from "./runs-traces-data"

function formatRunTime(iso: string): string {
  const parsed = Date.parse(iso)
  if (Number.isNaN(parsed)) return iso
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "UTC",
  }).format(new Date(parsed))
}

function statusMeta(status: RunStatus): { label: string; dot: string; badge: string } {
  switch (status) {
    case "running":
      return {
        label: "Running",
        dot: "bg-emerald-500",
        badge: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400",
      }
    case "loop_detected":
      return {
        label: "Loop detected",
        dot: "bg-primary",
        badge: "bg-danger-soft text-destructive",
      }
    case "failed":
      return {
        label: "Failed",
        dot: "bg-destructive",
        badge: "bg-danger-soft text-destructive",
      }
    case "waiting_go":
      return {
        label: "Waiting GO",
        dot: "bg-amber-500",
        badge: "bg-amber-500/10 text-amber-700 dark:text-amber-400",
      }
    case "stopped":
      return {
        label: "Stopped",
        dot: "bg-muted-foreground",
        badge: "bg-muted text-foreground/75",
      }
    case "completed":
    default:
      return {
        label: "Completed",
        dot: "bg-emerald-600",
        badge: "bg-muted text-foreground/80",
      }
  }
}

function categoryLabel(category: RunCategory): string {
  if (category === "workflow") return "Workflow"
  if (category === "brain") return "Brain & System"
  return "Agent run"
}

function spanBarColor(status: TraceSpan["status"]): string {
  switch (status) {
    case "warning":
      return "bg-primary/75"
    case "error":
      return "bg-destructive"
    case "waiting":
      return "bg-amber-500"
    case "running":
      return "bg-emerald-500"
    default:
      return "bg-foreground/65"
  }
}

const RUN_SORT_OPTIONS = [
  { value: "priority", label: "Priority (alerts first)" },
  { value: "newest", label: "Newest first" },
  { value: "duration_desc", label: "Longest duration" },
  { value: "status", label: "Status" },
] as const

const RUN_STATUS_OPTIONS: ReadonlyArray<{ value: RunStatus; label: string; dot: string }> = [
  { value: "running", label: "Running", dot: "bg-emerald-500" },
  { value: "loop_detected", label: "Loop detected", dot: "bg-primary" },
  { value: "failed", label: "Failed", dot: "bg-destructive" },
  { value: "waiting_go", label: "Waiting GO", dot: "bg-amber-500" },
  { value: "stopped", label: "Stopped", dot: "bg-muted-foreground" },
  { value: "completed", label: "Completed", dot: "bg-emerald-600" },
]

const RUN_CATEGORY_TABS: ReadonlyArray<{ id: "all" | RunCategory; label: string }> = [
  { id: "all", label: "All" },
  { id: "agent", label: "Agent runs" },
  { id: "workflow", label: "Workflows" },
  { id: "brain", label: "Brain & System" },
]

const RUN_SOURCE_OPTIONS: ReadonlyArray<{ value: RunCategory; label: string }> = [
  { value: "agent", label: "Agent runs" },
  { value: "workflow", label: "Workflows" },
  { value: "brain", label: "Brain & System" },
]

const KPI_STATUS_PRESETS: Record<"all" | "running" | "alerts" | "waiting_go", RunStatus[]> = {
  all: [],
  running: ["running"],
  alerts: ["loop_detected", "failed"],
  waiting_go: ["waiting_go"],
}

function filterKeysMatch(left: readonly RunStatus[], right: readonly RunStatus[]): boolean {
  if (left.length !== right.length) return false
  const sortedLeft = [...left].sort()
  const sortedRight = [...right].sort()
  return sortedLeft.every((value, index) => value === sortedRight[index])
}

export function RunsTracesView({
  org,
  initialProjectId,
  initialProjectFilters,
  initialAgentFilter,
  initialAgentFilters,
  initialStatusFilters,
  initialCategoryFilters,
  initialFilterOpen = false,
  initialRuns,
  initialExpandedSpanId,
}: {
  org: Company
  initialProjectId?: string | null
  initialProjectFilters?: string[]
  initialAgentFilter?: string | null
  initialAgentFilters?: string[]
  initialStatusFilters?: RunStatus[]
  initialCategoryFilters?: RunCategory[]
  initialFilterOpen?: boolean
  initialRuns?: RunRecord[]
  initialExpandedSpanId?: string | null
}) {
  const canIntervene = Boolean(org.canCreate)
  const [runs, setRuns] = React.useState<RunRecord[]>(() => initialRuns ?? createInitialRuns(org))

  const resolvedInitialProjectFilters = React.useMemo<string[]>(() => {
    if (initialProjectFilters && initialProjectFilters.length > 0) return [...initialProjectFilters]
    if (initialProjectId && org.projects.some((p) => p.id === initialProjectId)) {
      return [initialProjectId]
    }
    return []
  }, [initialProjectFilters, initialProjectId, org.projects])
  const initialProjectKey = resolvedInitialProjectFilters.join("|")

  const [projectFilterOverride, setProjectFilterOverride] = React.useState<{
    base: string
    values: string[]
  } | null>(null)
  const setProjectFilters = React.useCallback(
    (values: string[]) => setProjectFilterOverride({ base: initialProjectKey, values }),
    [initialProjectKey],
  )
  const projectFilters =
    projectFilterOverride?.base === initialProjectKey
      ? projectFilterOverride.values
      : resolvedInitialProjectFilters

  const [statusFilters, setStatusFilters] = React.useState<RunStatus[]>(() => [
    ...(initialStatusFilters ?? []),
  ])
  const [categoryFilters, setCategoryFilters] = React.useState<RunCategory[]>(() => [
    ...(initialCategoryFilters ?? []),
  ])
  const [agentFilters, setAgentFilters] = React.useState<string[]>(() => {
    if (initialAgentFilters && initialAgentFilters.length > 0) return [...initialAgentFilters]
    if (initialAgentFilter && FIXED_AGENT_TEAM.some((a) => a.id === initialAgentFilter)) {
      return [initialAgentFilter]
    }
    return []
  })
  const [sortBy, setSortBy] = React.useState<RunSortKey>("priority")
  const [search, setSearch] = React.useState("")
  const [visibleLimit, setVisibleLimit] = React.useState(RUNS_PAGE_SIZE)
  const [mobilePane, setMobilePane] = React.useState<"list" | "detail">("list")
  const [selectedRunId, setSelectedRunId] = React.useState<string | null>(() => {
    const seed = initialRuns ?? createInitialRuns(org)
    const initialAgents =
      initialAgentFilters && initialAgentFilters.length > 0
        ? initialAgentFilters
        : initialAgentFilter
          ? [initialAgentFilter]
          : []
    if (initialAgents.length > 0) {
      const match = seed.find((r) => initialAgents.includes(r.agentId))
      if (match) return match.id
    }
    return seed[0]?.id ?? null
  })
  const [expandedSpans, setExpandedSpans] = React.useState<Record<string, boolean>>(() =>
    initialExpandedSpanId ? { [initialExpandedSpanId]: true } : {},
  )
  const [notice, setNotice] = React.useState<string | null>(null)

  const scopedRuns = React.useMemo(
    () =>
      runs.filter(
        (run) =>
          projectFilters.length === 0 ||
          projectFilters.some((projectFilter) =>
            matchesRunProjectScope(run, projectFilter, org.projects),
          ),
      ),
    [runs, projectFilters, org.projects],
  )

  const filtered = React.useMemo(() => {
    const matched = filterRuns(runs, {
      query: search,
      projectFilters,
      statuses: statusFilters,
      categories: categoryFilters,
      agentIds: agentFilters,
      projects: org.projects,
    })
    return sortRuns(matched, sortBy)
  }, [runs, search, projectFilters, statusFilters, categoryFilters, agentFilters, org.projects, sortBy])

  const visibleRuns = React.useMemo(
    () => filtered.slice(0, visibleLimit),
    [filtered, visibleLimit],
  )

  const selectedRun =
    filtered.find((r) => r.id === selectedRunId) ?? filtered[0] ?? null

  const runningCount = scopedRuns.filter((r) => r.status === "running").length
  const alertCount = scopedRuns.filter((r) => r.status === "loop_detected" || r.status === "failed").length
  const waitingCount = scopedRuns.filter((r) => r.status === "waiting_go").length

  const categoryTabLabel = React.useMemo(() => {
    if (categoryFilters.length === 0) return "All Runs"
    return categoryFilters.map((category) => categoryLabel(category)).join(", ")
  }, [categoryFilters])

  React.useEffect(() => {
    publishPinScreenContext({
      section: "Activity Log",
      tab: categoryTabLabel,
      entityId: selectedRun?.id,
      entityTitle: selectedRun ? `${selectedRun.agentName} · ${selectedRun.title}` : undefined,
      summary: selectedRun
        ? `${selectedRun.title}${selectedRun.loopWarning ? ` Warning: ${selectedRun.loopWarning}` : selectedRun.optimizationInsight ? ` Insight: ${selectedRun.optimizationInsight}` : ""}`
        : `${runningCount} running, ${alertCount} alerts, ${waitingCount} waiting GO.`,
      highlights: selectedRun
        ? [selectedRun.agentName, statusMeta(selectedRun.status).label, formatDurationMs(selectedRun.durationMs)]
        : [`${runs.length} runs`],
    })
    return () => clearPinScreenContext()
  }, [categoryTabLabel, selectedRun, runningCount, alertCount, waitingCount, runs.length])

  const agentOptions = React.useMemo(
    () => FIXED_AGENT_TEAM.map((m) => ({ value: m.id, label: m.name })),
    [],
  )

  const filterGroups = React.useMemo<MultiFilterGroup[]>(() => {
    const groups: MultiFilterGroup[] = []
    if (org.projects.length > 0) {
      groups.push({
        id: "project",
        label: "Projects",
        values: projectFilters,
        options: [
          {
            value: "company",
            label: "Company",
            count: runs.filter((run) => matchesRunProjectScope(run, "company", org.projects)).length,
          },
          ...org.projects.map((p) => ({
            value: p.id,
            label: p.name,
            count: runs.filter((run) => matchesRunProjectScope(run, p.id, org.projects)).length,
          })),
        ],
      })
    }
    groups.push(
      {
        id: "status",
        label: "Status",
        values: statusFilters,
        options: RUN_STATUS_OPTIONS.map((option) => ({
          value: option.value,
          label: option.label,
          count: scopedRuns.filter((run) => run.status === option.value).length,
        })),
      },
      {
        id: "source",
        label: "Sources",
        values: categoryFilters,
        options: RUN_SOURCE_OPTIONS.map((option) => ({
          value: option.value,
          label: option.label,
          count: scopedRuns.filter((run) => run.category === option.value).length,
        })),
      },
      {
        id: "agent",
        label: "Agents",
        values: agentFilters,
        options: agentOptions.map((option) => ({
          value: option.value,
          label: option.label,
          count: scopedRuns.filter((run) => run.agentId === option.value).length,
        })),
      },
    )
    return groups
  }, [agentFilters, agentOptions, categoryFilters, org.projects, projectFilters, runs, scopedRuns, statusFilters])

  const activeFilterSummary = React.useMemo<string[]>(() => {
    const summary: string[] = []
    for (const projectFilter of projectFilters) {
      const matchedProject = org.projects.find((p) => p.id === projectFilter)
      summary.push(
        projectFilter === "company"
          ? "Scope: Company"
          : `Project: ${matchedProject?.name ?? projectFilter}`,
      )
    }
    for (const status of statusFilters) {
      const option = RUN_STATUS_OPTIONS.find((item) => item.value === status)
      summary.push(`Status: ${option?.label ?? status}`)
    }
    for (const category of categoryFilters) {
      const option = RUN_SOURCE_OPTIONS.find((item) => item.value === category)
      summary.push(`Source: ${option?.label ?? categoryLabel(category)}`)
    }
    for (const agentId of agentFilters) {
      const option = agentOptions.find((item) => item.value === agentId)
      summary.push(`Agent: ${option?.label ?? agentId}`)
    }
    return summary
  }, [agentFilters, agentOptions, categoryFilters, org.projects, projectFilters, statusFilters])

  const activeFilterCount = activeFilterSummary.length

  const activeStatusPreset = React.useMemo(() => {
    for (const id of ["running", "alerts", "waiting_go", "all"] as const) {
      if (filterKeysMatch(statusFilters, KPI_STATUS_PRESETS[id])) return id
    }
    return null
  }, [statusFilters])

  const resetLimit = () => setVisibleLimit(RUNS_PAGE_SIZE)

  const resetAllFilters = React.useCallback(() => {
    setProjectFilters([])
    setStatusFilters([])
    setCategoryFilters([])
    setAgentFilters([])
    setVisibleLimit(RUNS_PAGE_SIZE)
  }, [setProjectFilters])

  const categoryTabs = React.useMemo<PageHeaderTabItem[]>(
    () =>
      RUN_CATEGORY_TABS.map((tab) => ({
        id: tab.id,
        label: tab.label,
        testId: `runs-tab-${tab.id}`,
      })),
    [],
  )
  const activeCategoryTab =
    categoryFilters.length === 0
      ? "all"
      : categoryFilters.length === 1
        ? categoryFilters[0]!
        : ""

  const toggleSpan = (spanId: string) => {
    setExpandedSpans((prev) => ({ ...prev, [spanId]: !prev[spanId] }))
  }

  const handleStopRun = (run: RunRecord) => {
    if (!canIntervene) return
    setRuns((prev) =>
      prev.map((r) =>
        r.id === run.id
          ? {
              ...r,
              status: "stopped",
              spans: [
                ...r.spans,
                {
                  id: `sp-stop-${Date.now()}`,
                  name: "Stopped by Org Admin",
                  kind: "system",
                  offsetMs: r.durationMs,
                  durationMs: 120,
                  status: "error",
                  detail: "Run terminated cleanly via Runs & Traces kill switch.",
                },
              ],
            }
          : r,
      ),
    )
    setNotice(`Stopped ${run.id} (${run.agentName} v${run.agentVersion}).`)
  }

  const handleRetryRun = (run: RunRecord) => {
    if (!canIntervene) return
    setRuns((prev) =>
      prev.map((r) =>
        r.id === run.id
          ? {
              ...r,
              status: "running",
              loopWarning: undefined,
              spans: [
                ...r.spans,
                {
                  id: `sp-retry-${Date.now()}`,
                  name: "Retry started by Org Admin",
                  kind: "system",
                  offsetMs: r.durationMs,
                  durationMs: 240,
                  status: "running",
                  detail: `Started fresh execution pinned to ${r.agentName} v${r.agentVersion}.`,
                },
              ],
            }
          : r,
      ),
    )
    setNotice(`Retried ${run.id} on ${run.agentName} v${run.agentVersion}.`)
  }

  return (
    <section
      data-testid="company-runs-traces"
      className="flex min-h-full w-full flex-col bg-muted/35 lg:h-full lg:min-h-0 lg:overflow-hidden"
    >
      <PageHeader
        testId="runs-fixed-header"
        title="Activity Log"
        icon={<ActivityIcon className="size-4" strokeWidth={1.8} aria-hidden="true" />}
        actions={
          !canIntervene ? (
            <span
              data-testid="runs-view-only-badge"
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border-strong/75 bg-background px-2.5 text-[12px] font-medium text-muted-foreground shadow-2xs"
            >
              <EyeIcon className="size-3.5 text-foreground/60" strokeWidth={1.75} aria-hidden="true" />
              View only
            </span>
          ) : undefined
        }
        tabs={categoryTabs}
        activeTab={activeCategoryTab}
        onTabChange={(id) => {
          setCategoryFilters(id === "all" ? [] : [id as RunCategory])
          resetLimit()
        }}
        tablistLabel="Run category filter"
        controls={
          <div
            data-testid="runs-list-controls"
            className="flex flex-wrap items-center gap-1.5"
          >
            <ListSearchInput
              ariaLabel="Search runs"
              testId="runs-search-input"
              value={search}
              onChange={(val) => {
                setSearch(val)
                resetLimit()
              }}
              placeholder="Search run ID or title…"
              className="w-40 min-w-0 sm:w-56"
            />
            <MultiFilterPopover
              testId="runs-filter-popover"
              groups={filterGroups}
              activeCount={activeFilterCount}
              activeSummary={activeFilterSummary}
              align="left"
              defaultOpen={initialFilterOpen}
              onChange={(groupId, nextValues) => {
                if (groupId === "project") {
                  setProjectFilters(nextValues)
                } else if (groupId === "status") {
                  setStatusFilters(nextValues as RunStatus[])
                } else if (groupId === "source") {
                  setCategoryFilters(nextValues as RunCategory[])
                } else if (groupId === "agent") {
                  setAgentFilters(nextValues)
                }
                resetLimit()
              }}
              onReset={resetAllFilters}
            />
            <ListSortPopover
              testId="runs-sort-popover"
              value={sortBy}
              options={RUN_SORT_OPTIONS}
              align="right"
              onChange={(val) => {
                setSortBy(val as RunSortKey)
                resetLimit()
              }}
            />
          </div>
        }
      />

      {/* Split Master-Detail Body */}
      <div className="flex-1 lg:min-h-0 lg:overflow-hidden">
        <div className="mx-auto flex w-full max-w-[1280px] flex-col gap-3 px-4 py-4 sm:px-6 lg:h-full lg:min-h-0 lg:px-8">
          {/* Compact 4-Card KPI Strip (Zero cost metrics) */}
          <div className="grid shrink-0 grid-cols-2 gap-2.5 lg:grid-cols-4">
            {(
              [
                {
                  id: "running" as const,
                  label: "Running now",
                  value: runningCount,
                  dot: "bg-emerald-500",
                },
                {
                  id: "alerts" as const,
                  label: "Loop / Failed",
                  value: alertCount,
                  dot: "bg-primary",
                },
                {
                  id: "waiting_go" as const,
                  label: "Waiting GO",
                  value: waitingCount,
                  dot: "bg-amber-500",
                },
                {
                  id: "all" as const,
                  label: "Total traced (24h)",
                  value: scopedRuns.length,
                  dot: "bg-foreground/60",
                },
              ] as const
            ).map((kpi) => {
              const active = activeStatusPreset === kpi.id
              return (
                <button
                  key={kpi.id}
                  type="button"
                  data-testid={`kpi-filter-${kpi.id}`}
                  aria-pressed={active}
                  onClick={() => {
                    const preset = KPI_STATUS_PRESETS[kpi.id]
                    setStatusFilters(active && kpi.id !== "all" ? [] : [...preset])
                    resetLimit()
                  }}
                  className={cn(
                    "flex cursor-pointer items-center justify-between gap-2 rounded-lg border bg-background/70 px-3.5 py-2.5 text-left transition-all",
                    "outline-none focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/35",
                    active
                      ? "border-foreground/55 bg-card shadow-2xs"
                      : "border-border-strong/70 hover:border-border-strong hover:bg-card",
                  )}
                >
                  <div className="flex min-w-0 items-center gap-2 text-[12px] font-medium text-muted-foreground">
                    <span className={cn("size-1.5 shrink-0 rounded-full", kpi.dot)} aria-hidden="true" />
                    <span className="truncate">{kpi.label}</span>
                  </div>
                  <div className="text-[18px] font-semibold tracking-tight tabular-nums text-foreground">
                    {kpi.value}
                  </div>
                </button>
              )
            })}
          </div>

          <FloatingStatusToast
            message={notice}
            onDismiss={() => setNotice(null)}
            testId="runs-status-banner"
            dismissLabel="Dismiss run notice"
          />

          {filtered.length === 0 ? (
            <div
              data-testid="runs-empty-state"
              className="rounded-xl border border-dashed border-border-strong bg-card px-6 py-12 text-center shadow-xs"
            >
              <ActivityIcon className="mx-auto size-5 text-foreground/60" strokeWidth={1.75} aria-hidden="true" />
              <p className="mt-2.5 text-[13.5px] font-medium text-foreground">No matching runs found.</p>
              <button
                type="button"
                onClick={() => {
                  resetAllFilters()
                  setSearch("")
                }}
                className="mt-2.5 cursor-pointer text-[12.5px] font-semibold text-foreground underline underline-offset-4 hover:text-primary"
              >
                Reset filters
              </button>
            </div>
          ) : (
            <ResizableSplitPane
              storageKey="runs-traces"
              defaultLeftPercent={33}
              minLeftPx={280}
              minRightPx={420}
              disableInnerScroll
              className="min-h-0 flex-1"
              leftClassName={cn("min-h-0", mobilePane === "detail" && "hidden lg:flex")}
              rightClassName={cn("min-h-0", mobilePane === "list" && "hidden lg:flex")}
              left={
              <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-border-strong/75 bg-card shadow-xs">
                <div
                  data-testid="runs-list-scroll"
                  className="min-h-0 flex-1 divide-y divide-border/70 lg:overflow-y-auto lg:overscroll-contain"
                >
                  {visibleRuns.map((run) => {
                    const meta = statusMeta(run.status)
                    const isSelected = selectedRun?.id === run.id
                    return (
                      <button
                        key={run.id}
                        type="button"
                        data-testid={`run-item-${run.id}`}
                        aria-current={isSelected ? "true" : undefined}
                        onClick={() => {
                          setSelectedRunId(run.id)
                          setMobilePane("detail")
                        }}
                        className={cn(
                          "flex w-full cursor-pointer flex-col gap-2 px-4 py-3.5 text-left transition-colors",
                          "outline-none focus:outline-none focus-visible:bg-muted/70",
                          isSelected ? "bg-muted/55" : "hover:bg-muted/30",
                        )}
                      >
                        <div className="flex items-start gap-2.5">
                          <div className="mt-0.5 shrink-0 overflow-hidden rounded-full ring-1 ring-border">
                            <AgentArt id={run.agentId} size={28} />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-[13px] font-semibold text-foreground">{run.title}</div>
                            <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[11.5px] text-muted-foreground">
                              <span className="font-mono text-foreground/75">{run.id}</span>
                              <span aria-hidden="true">·</span>
                              <span>
                                {run.agentName} v{run.agentVersion}
                              </span>
                            </div>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11.5px]">
                          <div className="flex items-center gap-1.5">
                            <span
                              className={cn(
                                "inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 font-medium",
                                meta.badge,
                              )}
                            >
                              <span className={cn("size-1.5 rounded-full", meta.dot)} aria-hidden="true" />
                              {meta.label}
                            </span>
                            <span className="text-muted-foreground">{categoryLabel(run.category)}</span>
                          </div>
                          <span className="inline-flex items-center gap-1 font-mono text-muted-foreground tabular-nums">
                            <ClockIcon className="size-3 text-foreground/55" strokeWidth={1.75} aria-hidden="true" />
                            {formatDurationMs(run.durationMs)}
                          </span>
                        </div>

                        {run.loopWarning && (
                          <div className="flex items-start gap-1.5 text-[11.5px] font-medium text-destructive">
                            <AlertTriangleIcon className="mt-0.5 size-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                            <span>{run.loopWarning}</span>
                          </div>
                        )}
                      </button>
                    )
                  })}
                </div>

                <ListPaginationBar
                  total={filtered.length}
                  shown={visibleRuns.length}
                  pageSize={RUNS_PAGE_SIZE}
                  itemLabel="runs"
                  testId="runs-pagination"
                  onLoadMore={() => setVisibleLimit((n) => n + RUNS_PAGE_SIZE)}
                />
              </div>
              }
              right={
              selectedRun ? (
                <section
                  data-testid="run-trace-inspector"
                  className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-border-strong/75 bg-card shadow-xs"
                >
                  {/* Fixed Detail Header */}
                  <div
                    data-testid="run-detail-header"
                    className="flex shrink-0 flex-col gap-2.5 border-b border-border/80 bg-card px-5 py-4"
                  >
                    <button
                      type="button"
                      onClick={() => setMobilePane("list")}
                      className="inline-flex w-fit cursor-pointer items-center gap-1.5 text-[12.5px] font-medium text-muted-foreground hover:text-foreground lg:hidden"
                    >
                      <ArrowLeftIcon className="size-3.5" strokeWidth={1.75} aria-hidden="true" />
                      Back to runs
                    </button>

                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="flex min-w-0 items-start gap-3">
                        <div className="shrink-0 overflow-hidden rounded-full ring-2 ring-background shadow-2xs">
                          <AgentArt id={selectedRun.agentId} size={36} />
                        </div>
                        <div className="min-w-0">
                          <h2 className="text-[15px] font-semibold text-foreground">{selectedRun.title}</h2>
                          <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12px] text-muted-foreground">
                            <span className="font-mono text-foreground/80">{selectedRun.id}</span>
                            <span aria-hidden="true">·</span>
                            <span>
                              Pinned {selectedRun.agentName} v{selectedRun.agentVersion}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>{formatRunTime(selectedRun.startedAt)}</span>
                          </p>
                        </div>
                      </div>

                      {canIntervene && (
                        <div className="flex shrink-0 items-center gap-2">
                          {(selectedRun.status === "running" || selectedRun.status === "loop_detected") && (
                            <button
                              type="button"
                              onClick={() => handleStopRun(selectedRun)}
                              className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg bg-primary px-3 text-[12.5px] font-semibold text-primary-foreground shadow-xs transition-colors hover:bg-primary-hover"
                            >
                              <SquareIcon className="size-3 fill-current" aria-hidden="true" />
                              Stop run
                            </button>
                          )}
                          {(selectedRun.status === "stopped" || selectedRun.status === "failed") && (
                            <button
                              type="button"
                              onClick={() => handleRetryRun(selectedRun)}
                              className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg bg-foreground px-3 text-[12.5px] font-semibold text-background shadow-xs transition-colors hover:bg-foreground/90"
                            >
                              <RotateCcwIcon className="size-3.5" strokeWidth={1.75} aria-hidden="true" />
                              Retry
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Independently Scrollable Detail Body */}
                  <div
                    data-testid="run-detail-scroll"
                    className="min-h-0 flex-1 lg:overflow-y-auto lg:overscroll-contain"
                  >
                    {/* Metadata strip — no cost metrics */}
                    <div className="grid grid-cols-2 gap-3 border-b border-border/70 bg-muted/25 px-5 py-3 text-[12px] sm:grid-cols-4">
                      <div>
                        <div className="text-muted-foreground">Status</div>
                        <div className="mt-0.5 font-medium text-foreground">{statusMeta(selectedRun.status).label}</div>
                      </div>
                      <div>
                        <div className="text-muted-foreground">Duration</div>
                        <div className="mt-0.5 font-mono font-medium tabular-nums text-foreground">
                          {formatDurationMs(selectedRun.durationMs)}
                        </div>
                      </div>
                      <div>
                        <div className="text-muted-foreground">Category</div>
                        <div className="mt-0.5 font-medium text-foreground">{categoryLabel(selectedRun.category)}</div>
                      </div>
                      <div>
                        <div className="text-muted-foreground">Tokens</div>
                        <div className="mt-0.5 font-mono font-medium tabular-nums text-foreground">
                          {selectedRun.totalTokens ? selectedRun.totalTokens.toLocaleString() : "—"}
                        </div>
                      </div>
                    </div>

                    {selectedRun.optimizationInsight && (
                      <div className="flex items-start gap-2.5 border-b border-border/70 bg-background/60 px-5 py-3 text-[12.5px] text-foreground/85">
                        <ShieldCheckIcon
                          className="mt-0.5 size-4 shrink-0 text-foreground/65"
                          strokeWidth={1.75}
                          aria-hidden="true"
                        />
                        <span>{selectedRun.optimizationInsight}</span>
                      </div>
                    )}

                    {/* Execution Waterfall Spans */}
                    <div className="divide-y divide-border/70">
                      <div className="flex items-center justify-between px-5 py-2.5 text-[11.5px] font-semibold uppercase tracking-wider text-muted-foreground">
                        <span>Execution trace ({selectedRun.spans.length} spans)</span>
                        <span>Timeline</span>
                      </div>

                      {selectedRun.spans.map((span) => {
                        const isExpanded = Boolean(expandedSpans[span.id])
                        const total = Math.max(selectedRun.durationMs, 1)
                        const leftPct = Math.min(95, Math.round((span.offsetMs / total) * 100))
                        const widthPct = Math.max(6, Math.min(100 - leftPct, Math.round((span.durationMs / total) * 100)))

                        return (
                          <div key={span.id} data-testid={`trace-span-${span.id}`}>
                            <button
                              type="button"
                              aria-expanded={isExpanded}
                              onClick={() => toggleSpan(span.id)}
                              className="flex w-full cursor-pointer items-center justify-between gap-4 px-5 py-3 text-left transition-colors hover:bg-muted/30"
                            >
                              <div className="flex min-w-0 flex-1 items-center gap-2">
                                <ChevronRightIcon
                                  className={cn(
                                    "size-3.5 shrink-0 text-foreground/60 transition-transform",
                                    isExpanded && "rotate-90",
                                  )}
                                  strokeWidth={1.75}
                                  aria-hidden="true"
                                />
                                <span className="truncate text-[13px] font-medium text-foreground">{span.name}</span>
                                {span.toolVerdict && (
                                  <span
                                    className={cn(
                                      "shrink-0 rounded-md px-1.5 py-0.5 text-[11px] font-medium",
                                      span.toolVerdict === "Ask (GO)"
                                        ? "bg-amber-500/10 text-amber-700 dark:text-amber-400"
                                        : span.toolVerdict === "Deny" || span.toolVerdict === "Blocked"
                                          ? "bg-danger-soft text-destructive"
                                          : "bg-muted text-foreground/80",
                                    )}
                                  >
                                    {span.toolVerdict}
                                  </span>
                                )}
                              </div>

                              <div className="flex shrink-0 items-center gap-3">
                                <div className="hidden h-2 w-28 overflow-hidden rounded-full bg-muted sm:block">
                                  <div
                                    className={cn("h-full rounded-full", spanBarColor(span.status))}
                                    style={{ marginLeft: `${leftPct}%`, width: `${widthPct}%` }}
                                  />
                                </div>
                                <span className="w-12 text-right font-mono text-[12px] tabular-nums text-muted-foreground">
                                  {formatDurationMs(span.durationMs)}
                                </span>
                              </div>
                            </button>

                            {isExpanded && (
                              <div
                                data-testid={`trace-span-detail-${span.id}`}
                                className="space-y-2 border-t border-border/50 bg-muted/20 px-10 py-3 text-[12.5px]"
                              >
                                <p className="leading-relaxed text-foreground/85">{span.detail}</p>
                                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11.5px] text-muted-foreground">
                                  {span.brainSnapshot && <span>{span.brainSnapshot}</span>}
                                  {span.tokens !== undefined && (
                                    <span className="font-mono tabular-nums">{span.tokens.toLocaleString()} tokens</span>
                                  )}
                                  <span className="font-mono tabular-nums">
                                    offset +{formatDurationMs(span.offsetMs)}
                                  </span>
                                </div>
                              </div>
                            )}
                          </div>
                        )
                      })}
                    </div>
                  </div>
                </section>
              ) : null
              }
            />
          )}
        </div>
      </div>
    </section>
  )
}
