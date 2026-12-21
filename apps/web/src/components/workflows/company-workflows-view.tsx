"use client"

import * as React from "react"
import {
  AlertTriangleIcon,
  ArrowRightIcon,
  ArrowUpRightIcon,
  CalendarClockIcon,
  ClockIcon,
  CopyIcon,
  CpuIcon,
  GlobeIcon,
  PauseIcon,
  PlayIcon,
  PlusIcon,
  UsersIcon,
  WorkflowIcon,
  XIcon,
} from "lucide-react"
import type { Company } from "../../lib/entry-path"
import { clearPinScreenContext, publishPinScreenContext } from "../../lib/pin-widget"
import {
  getProjectCampaignsState,
  subscribeProjectCampaigns,
} from "../../lib/project-os/index"
import {
  createWorkflow,
  duplicateWorkflow,
  getWorkflowConnectorHealth,
  toggleWorkflowStatus,
  useWorkflowsStore,
  WORKFLOW_CATEGORIES,
  type WorkflowCategory,
  type WorkflowDefinition,
  type WorkflowStatus,
} from "../../lib/workflows/index"
import { cn } from "../../lib/utils"
import { AgentArt } from "../agent-art"
import { ConnectorBrandIcon } from "../connectors/connector-brand-icon"
import { useOrgConnectors } from "../connectors/connectors-helpers"
import {
  ListFilterPopover,
  ListPaginationBar,
  ListSearchInput,
  ListSortPopover,
  type ListFilterGroup,
} from "../shell/list-controls"
import { loadCompanySchedules, type RecurringSchedule } from "../schedule/schedule-data"
import { WorkflowStudio } from "./workflow-studio"
import {
  computeExpiredWorkflowConnectorIds,
  connectorDisplayName,
  formatShortTimestamp,
  getEffectiveWorkflowSteps,
  getParticipatingAgents,
  normalizeConnectorIconKey,
  WORKFLOW_CATEGORY_META,
  WORKFLOWS_PAGE_SIZE,
  workflowStatusMeta,
} from "./workflows-helpers"

const SORT_OPTIONS = [
  { value: "updated", label: "Recently updated" },
  { value: "name_asc", label: "Name A–Z" },
  { value: "steps_desc", label: "Most steps" },
] as const

export type WorkflowsDirectoryTab = "workflows" | "recurring"

const RECURRING_TARGET_LABELS: Record<RecurringSchedule["targetType"], string> = {
  agent: "Agent",
  workflow: "Workflow",
  system: "System",
}

/** Resolve the initial Workflows directory tab from an explicit prop or the ?tab=recurring URL query. */
export function resolveWorkflowsDirectoryTab(
  initialTab?: WorkflowsDirectoryTab | null,
  search?: string,
): WorkflowsDirectoryTab {
  if (initialTab) return initialTab
  if (search) {
    const tabParam = new URLSearchParams(search).get("tab")
    if (tabParam === "recurring") return "recurring"
  }
  return "workflows"
}

/** Filter workflows by multi-select category and status groups, search query, then sort. */
export function filterAndSortWorkflows(
  workflows: readonly WorkflowDefinition[],
  filters: {
    categories?: readonly WorkflowCategory[]
    statuses?: readonly WorkflowStatus[]
    query?: string
    sortBy?: "updated" | "name_asc" | "steps_desc"
  },
): WorkflowDefinition[] {
  const categories = filters.categories ?? []
  const statuses = filters.statuses ?? []
  const q = (filters.query ?? "").trim().toLowerCase()
  const sortBy = filters.sortBy ?? "updated"
  const list = workflows.filter((wf) => {
    if (categories.length > 0 && !categories.includes(wf.category)) return false
    if (statuses.length > 0 && !statuses.includes(wf.status)) return false
    if (q) {
      const agents = getParticipatingAgents(wf).map((a) => a.name).join(" ")
      const hay = `${wf.name} ${wf.description} ${WORKFLOW_CATEGORY_META[wf.category].label} ${agents}`.toLowerCase()
      if (!hay.includes(q)) return false
    }
    return true
  })
  return [...list].sort((a, b) => {
    if (sortBy === "name_asc") return a.name.localeCompare(b.name)
    if (sortBy === "steps_desc") {
      return getEffectiveWorkflowSteps(b).length - getEffectiveWorkflowSteps(a).length
    }
    return b.updatedAt.localeCompare(a.updatedAt)
  })
}

export function CompanyWorkflowsView({
  org,
  initialProjectId = null,
  initialWorkflowId = null,
  initialWorkflows,
  initialTab = null,
  onSelectWorkflowId,
  onNavigateCompany,
}: {
  org: Company
  initialProjectId?: string | null
  initialWorkflowId?: string | null
  initialWorkflows?: WorkflowDefinition[]
  /** Optional initial directory tab; defaults to the ?tab=recurring URL query when present. */
  initialTab?: WorkflowsDirectoryTab | null
  onSelectWorkflowId?: (workflowId: string | null) => void
  onNavigateCompany?: (href: string) => void
}) {
  const canAdmin = org.canCreate
  const storedState = useWorkflowsStore(org.slug)
  const workflows =
    initialWorkflows && storedState.workflows.length === 0
      ? initialWorkflows
      : storedState.workflows
  const connectors = useOrgConnectors(org.slug)
  const expiredConnectorIds = React.useMemo(
    () => computeExpiredWorkflowConnectorIds(connectors),
    [connectors],
  )

  const resolvedInitialProjectFilter = React.useMemo(() => {
    if (initialProjectId && org.projects.some((p) => p.id === initialProjectId)) {
      return initialProjectId
    }
    return "all"
  }, [initialProjectId, org.projects])

  const [projectFilterOverride, setProjectFilterOverride] = React.useState<{
    base: string
    value: string
  } | null>(null)
  const setProjectFilter = React.useCallback(
    (value: string) => setProjectFilterOverride({ base: resolvedInitialProjectFilter, value }),
    [resolvedInitialProjectFilter],
  )
  const projectFilter =
    projectFilterOverride?.base === resolvedInitialProjectFilter
      ? projectFilterOverride.value
      : resolvedInitialProjectFilter

  const activeProject = React.useMemo(
    () =>
      projectFilter === "all"
        ? null
        : org.projects.find((p) => p.id === projectFilter) ?? null,
    [projectFilter, org.projects],
  )

  const scopeProjectForToggle = React.useMemo(
    () =>
      activeProject ??
      (initialProjectId ? org.projects.find((p) => p.id === initialProjectId) ?? null : null) ??
      org.projects[0] ??
      null,
    [activeProject, initialProjectId, org.projects],
  )

  const scopedCampaignsState = React.useSyncExternalStore(
    React.useCallback(
      (listener) =>
        scopeProjectForToggle
          ? subscribeProjectCampaigns(org.slug, scopeProjectForToggle.id, listener)
          : () => {},
      [org.slug, scopeProjectForToggle],
    ),
    () =>
      scopeProjectForToggle
        ? getProjectCampaignsState(org.slug, scopeProjectForToggle.id)
        : null,
    () =>
      scopeProjectForToggle
        ? getProjectCampaignsState(org.slug, scopeProjectForToggle.id)
        : null,
  )

  const projectAttachedWorkflowIds = React.useMemo(() => {
    const ids = new Set<string>()
    if (!scopedCampaignsState) return ids
    for (const camp of scopedCampaignsState.campaigns) {
      for (const wfId of camp.attachedWorkflowIds) {
        ids.add(wfId)
      }
    }
    return ids
  }, [scopedCampaignsState])

  const projectWorkflowCount = React.useMemo(
    () => workflows.filter((wf) => projectAttachedWorkflowIds.has(wf.id)).length,
    [workflows, projectAttachedWorkflowIds],
  )

  const scopedWorkflows = React.useMemo(() => {
    if (!activeProject) return workflows
    return workflows.filter((wf) => projectAttachedWorkflowIds.has(wf.id))
  }, [activeProject, workflows, projectAttachedWorkflowIds])

  const [localWorkflowId, setLocalWorkflowId] = React.useState<string | null>(initialWorkflowId)
  const [autoRunOnOpen, setAutoRunOnOpen] = React.useState(false)
  const selectedWorkflowId = onSelectWorkflowId ? (initialWorkflowId ?? null) : localWorkflowId

  // Directory tab + multi-select filters
  const [directoryTab, setDirectoryTab] = React.useState<WorkflowsDirectoryTab>(() =>
    resolveWorkflowsDirectoryTab(initialTab, typeof window !== "undefined" ? window.location.search : ""),
  )
  const [categoryFilters, setCategoryFilters] = React.useState<WorkflowCategory[]>([])
  const [statusFilters, setStatusFilters] = React.useState<WorkflowStatus[]>([])
  const [sortBy, setSortBy] = React.useState<"updated" | "name_asc" | "steps_desc">("updated")
  const [query, setQuery] = React.useState("")
  const [visibleLimit, setVisibleLimit] = React.useState(WORKFLOWS_PAGE_SIZE)

  const toggleCategoryFilter = React.useCallback((category: WorkflowCategory) => {
    setCategoryFilters((prev) =>
      prev.includes(category) ? prev.filter((item) => item !== category) : [...prev, category],
    )
    setVisibleLimit(WORKFLOWS_PAGE_SIZE)
  }, [])

  const toggleStatusFilter = React.useCallback((status: WorkflowStatus) => {
    setStatusFilters((prev) =>
      prev.includes(status) ? prev.filter((item) => item !== status) : [...prev, status],
    )
    setVisibleLimit(WORKFLOWS_PAGE_SIZE)
  }, [])

  // + New workflow modal
  const [createOpen, setCreateOpen] = React.useState(false)
  const [newName, setNewName] = React.useState("")
  const [newCategory, setNewCategory] = React.useState<WorkflowCategory>("strategy_audit")
  const [newDescription, setNewDescription] = React.useState("")
  const [cloneTemplateId, setCloneTemplateId] = React.useState<string>("blank")
  const [createError, setCreateError] = React.useState<string | null>(null)

  const openWorkflow = (id: string, opts?: { autoRun?: boolean }) => {
    setAutoRunOnOpen(Boolean(opts?.autoRun))
    if (!onSelectWorkflowId) setLocalWorkflowId(id)
    onSelectWorkflowId?.(id)
  }

  const closeWorkflow = () => {
    setAutoRunOnOpen(false)
    if (!onSelectWorkflowId) setLocalWorkflowId(null)
    onSelectWorkflowId?.(null)
  }

  const selectedWorkflow: WorkflowDefinition | null = React.useMemo(() => {
    if (!selectedWorkflowId) return null
    return (
      workflows.find((w) => w.id === selectedWorkflowId || w.slug === selectedWorkflowId) ??
      null
    )
  }, [workflows, selectedWorkflowId])

  // Publish live Floating Pin context when in Directory mode
  React.useEffect(() => {
    if (selectedWorkflow) return
    const activeCount = workflows.filter((w) => w.status === "active").length
    publishPinScreenContext({
      section: "Workflows",
      tab:
        directoryTab === "recurring"
          ? "Recurring Jobs"
          : categoryFilters.length === 0
            ? "Workflows"
            : categoryFilters.map((category) => WORKFLOW_CATEGORY_META[category].label).join(", "),
      summary: `${workflows.length} company workflows (${activeCount} active) orchestrating 8 specialists, human GO gates, and connected channels.`,
      highlights: [
        `${workflows.length} workflows`,
        `${activeCount} active`,
        ...(expiredConnectorIds.length > 0 ? ["Connector attention needed"] : ["All connectors healthy"]),
      ],
    })
    return () => clearPinScreenContext()
  }, [selectedWorkflow, workflows, directoryTab, categoryFilters, expiredConnectorIds.length])

  React.useEffect(() => {
    if (!createOpen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setCreateOpen(false)
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [createOpen])

  const categoryCounts = React.useMemo(() => {
    const counts: Record<"all" | WorkflowCategory, number> = {
      all: scopedWorkflows.length,
      strategy_audit: 0,
      content_video: 0,
      channel_ops: 0,
      lead_sales: 0,
    }
    for (const wf of scopedWorkflows) {
      counts[wf.category] += 1
    }
    return counts
  }, [scopedWorkflows])

  const statusCounts = React.useMemo(() => {
    const counts: Record<WorkflowStatus, number> = { active: 0, draft: 0, paused: 0 }
    for (const wf of scopedWorkflows) {
      counts[wf.status] += 1
    }
    return counts
  }, [scopedWorkflows])

  const filteredWorkflows = React.useMemo(
    () =>
      filterAndSortWorkflows(scopedWorkflows, {
        categories: categoryFilters,
        statuses: statusFilters,
        query,
        sortBy,
      }),
    [scopedWorkflows, categoryFilters, statusFilters, query, sortBy],
  )

  const recurringSchedules = React.useMemo(
    () => loadCompanySchedules(org),
    [org],
  )

  const filterGroups = React.useMemo<ListFilterGroup[]>(() => {
    return [
      {
        id: "category",
        label: "Category",
        value: "all",
        multi: true,
        selectedValues: categoryFilters,
        onToggleValue: (value) => toggleCategoryFilter(value as WorkflowCategory),
        onClearGroup: () => {
          setCategoryFilters([])
          setVisibleLimit(WORKFLOWS_PAGE_SIZE)
        },
        options: WORKFLOW_CATEGORIES.map((category) => ({
          value: category,
          label: WORKFLOW_CATEGORY_META[category].label,
          count: categoryCounts[category],
        })),
      },
      {
        id: "status",
        label: "Status",
        value: "all",
        multi: true,
        selectedValues: statusFilters,
        onToggleValue: (value) => toggleStatusFilter(value as WorkflowStatus),
        onClearGroup: () => {
          setStatusFilters([])
          setVisibleLimit(WORKFLOWS_PAGE_SIZE)
        },
        options: (["active", "draft", "paused"] as const).map((status) => ({
          value: status,
          label: workflowStatusMeta(status).label,
          count: statusCounts[status],
        })),
      },
    ]
  }, [categoryFilters, statusFilters, categoryCounts, statusCounts, toggleCategoryFilter, toggleStatusFilter])

  const activeFilterCount = categoryFilters.length + statusFilters.length

  const resetAllDirectoryFilters = React.useCallback(() => {
    setProjectFilter("all")
    setCategoryFilters([])
    setStatusFilters([])
    setQuery("")
    setVisibleLimit(WORKFLOWS_PAGE_SIZE)
  }, [setProjectFilter])

  const visibleWorkflows = React.useMemo(
    () => filteredWorkflows.slice(0, visibleLimit),
    [filteredWorkflows, visibleLimit],
  )

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!canAdmin) return
    const trimmed = newName.trim()
    if (!trimmed) {
      setCreateError("Enter a workflow name.")
      return
    }
    const template =
      cloneTemplateId !== "blank"
        ? workflows.find((w) => w.id === cloneTemplateId)
        : undefined

    const created = createWorkflow(org.slug, {
      name: trimmed,
      category: newCategory,
      description:
        newDescription.trim() ||
        template?.description ||
        "Custom multi-specialist workflow with human GO guardrails.",
      status: "draft",
      steps: template ? template.publishedSteps : undefined,
      triggers: template ? template.triggers : undefined,
      requiredConnectorIds: template ? template.requiredConnectorIds : undefined,
      showcaseArtifact: template ? template.showcaseArtifact : undefined,
      ownerName: "Sonny",
    })

    setCreateOpen(false)
    setNewName("")
    setNewDescription("")
    setCloneTemplateId("blank")
    setCreateError(null)
    openWorkflow(created.id)
  }

  // View 2: Workflow Studio
  if (selectedWorkflow) {
    return (
      <section data-testid="company-workflows" className="flex h-full min-h-0 flex-col overflow-hidden">
        <WorkflowStudio
          key={selectedWorkflow.id}
          org={org}
          workflow={selectedWorkflow}
          canAdmin={canAdmin}
          expiredConnectorIds={expiredConnectorIds}
          autoRunShowcase={autoRunOnOpen}
          onBack={closeWorkflow}
          onSelectWorkflow={(id) => openWorkflow(id)}
          onNavigateCompany={onNavigateCompany}
        />
      </section>
    )
  }

  // View 1: Workflows Directory
  return (
    <section
      data-testid="company-workflows"
      className="flex h-full min-h-0 flex-col overflow-hidden bg-muted/30"
    >
      {/* Fixed Buffer-clean 2-row header */}
      <header className="shrink-0 border-b border-border/85 bg-card px-5 pt-3 pb-2 lg:px-6">
        {/* Row 1: identity, project scope and primary create action */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <span className="grid size-7 shrink-0 place-items-center rounded-lg border border-border/80 bg-muted/45 text-foreground/75">
              <WorkflowIcon className="size-4" strokeWidth={1.75} aria-hidden="true" />
            </span>
            <h1 className="text-[18px] font-semibold tracking-tight text-foreground">Workflows</h1>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {scopeProjectForToggle && (
              <div
                role="group"
                aria-label="Workflow project scope"
                data-testid="workflows-project-scope-toggle"
                className="inline-flex h-8.5 items-center rounded-lg border border-border-strong/80 bg-muted/45 p-0.5 text-[12px]"
              >
                <button
                  type="button"
                  data-testid="workflows-scope-project"
                  aria-pressed={activeProject !== null}
                  onClick={() => {
                    setProjectFilter(scopeProjectForToggle.id)
                    setVisibleLimit(WORKFLOWS_PAGE_SIZE)
                  }}
                  className={cn(
                    "inline-flex h-7 max-w-[210px] cursor-pointer items-center gap-1 rounded-md px-2.5 font-medium transition-colors",
                    activeProject !== null
                      ? "bg-card text-foreground shadow-2xs"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  <span className="truncate">Project: {scopeProjectForToggle.name}</span>
                  <span className="shrink-0 font-mono text-[11px] opacity-75 tabular-nums">
                    ({projectWorkflowCount})
                  </span>
                </button>
                <button
                  type="button"
                  data-testid="workflows-scope-all"
                  aria-pressed={activeProject === null}
                  onClick={() => {
                    setProjectFilter("all")
                    setVisibleLimit(WORKFLOWS_PAGE_SIZE)
                  }}
                  className={cn(
                    "inline-flex h-7 cursor-pointer items-center gap-1 rounded-md px-2.5 font-medium whitespace-nowrap transition-colors",
                    activeProject === null
                      ? "bg-card text-foreground shadow-2xs"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  <span>All org workflows</span>
                  <span className="font-mono text-[11px] opacity-75 tabular-nums">
                    ({workflows.length})
                  </span>
                </button>
              </div>
            )}

            {canAdmin && (
              <button
                type="button"
                data-testid="new-workflow-btn"
                onClick={() => {
                  setCreateError(null)
                  setCreateOpen(true)
                }}
                className="inline-flex h-8.5 cursor-pointer items-center gap-1.5 rounded-lg bg-primary px-3.5 text-[12.5px] font-semibold text-primary-foreground shadow-2xs transition-colors hover:bg-primary-hover"
              >
                <PlusIcon className="size-3.5" strokeWidth={2} aria-hidden="true" />
                New workflow
              </button>
            )}
          </div>
        </div>

        {/* Row 2: underline tabs + compact Search | Filter | Sort controls */}
        <div className="mt-2 flex flex-col gap-2 lg:flex-row lg:items-end lg:justify-between">
          <div role="tablist" aria-label="Workflows views" className="flex shrink-0 items-center gap-4">
            <button
              type="button"
              role="tab"
              data-testid="workflows-tab-workflows"
              aria-selected={directoryTab === "workflows"}
              onClick={() => setDirectoryTab("workflows")}
              className={cn(
                "h-10 cursor-pointer border-b-2 bg-transparent px-0.5 text-[13px] font-semibold transition-colors outline-none focus-visible:border-primary",
                directoryTab === "workflows"
                  ? "border-primary text-foreground"
                  : "border-transparent text-muted-foreground hover:text-foreground",
              )}
            >
              Workflows
            </button>
            <button
              type="button"
              role="tab"
              data-testid="workflows-tab-recurring"
              aria-selected={directoryTab === "recurring"}
              onClick={() => setDirectoryTab("recurring")}
              className={cn(
                "h-10 cursor-pointer border-b-2 bg-transparent px-0.5 text-[13px] font-semibold transition-colors outline-none focus-visible:border-primary",
                directoryTab === "recurring"
                  ? "border-primary text-foreground"
                  : "border-transparent text-muted-foreground hover:text-foreground",
              )}
            >
              Recurring Jobs
            </button>
          </div>

          {directoryTab === "workflows" ? (
            <div className="flex flex-wrap items-center gap-2 pb-2 lg:justify-end">
              <ListSearchInput
                ariaLabel="Search workflows or agents"
                testId="workflows-search-input"
                value={query}
                onChange={(v) => {
                  setQuery(v)
                  setVisibleLimit(WORKFLOWS_PAGE_SIZE)
                }}
                placeholder="Search workflows or agents…"
                className="min-w-[190px] flex-1 sm:w-52 sm:flex-none"
              />
              <ListFilterPopover
                groups={filterGroups}
                onChange={() => {}}
                onReset={resetAllDirectoryFilters}
                onClearAll={resetAllDirectoryFilters}
                activeCount={activeFilterCount}
                align="right"
                testId="workflows-filter-popover"
              />
              <ListSortPopover
                value={sortBy}
                options={SORT_OPTIONS}
                onChange={(v) => setSortBy(v as "updated" | "name_asc" | "steps_desc")}
                align="right"
                testId="workflows-sort-popover"
              />
            </div>
          ) : (
            <span className="pb-1.5 text-[11.5px] text-muted-foreground tabular-nums">
              {recurringSchedules.filter((job) => job.enabled).length} active / {recurringSchedules.length} recurring jobs
            </span>
          )}
        </div>
      </header>

      {/* Scrollable body: Workflows grid or Recurring Jobs list */}
      {directoryTab === "recurring" ? (
        <div
          data-testid="workflows-recurring-jobs"
          className="flex-1 overflow-y-auto overscroll-contain p-5 lg:p-6"
        >
          <div className="mx-auto max-w-5xl space-y-4">
            <div className="flex flex-wrap items-end justify-between gap-2">
              <div>
                <h2 className="text-[14px] font-semibold tracking-tight text-foreground">Recurring Jobs</h2>
                <p className="mt-0.5 text-[12px] text-muted-foreground">
                  Scheduled cron jobs for {org.name} agents, workflows, and system maintenance.
                </p>
              </div>
              <span className="rounded-full border border-border-strong/75 bg-card px-2.5 py-0.5 font-mono text-[11px] font-medium text-muted-foreground tabular-nums">
                {recurringSchedules.length} total
              </span>
            </div>

            {recurringSchedules.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-border-strong bg-card px-6 py-12 text-center shadow-xs">
                <p className="text-[14px] font-semibold text-foreground">No recurring jobs scheduled yet</p>
                <p className="mt-1 text-[12.5px] text-muted-foreground">
                  Recurring agent and workflow schedules show up here.
                </p>
              </div>
            ) : (
              <ul className="divide-y divide-border/80 overflow-hidden rounded-xl border border-border-strong/75 bg-card shadow-xs">
                {recurringSchedules.map((job) => (
                  <li
                    key={job.id}
                    data-testid={`recurring-job-row-${job.id}`}
                    className="flex flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="flex min-w-0 items-start gap-3">
                      <span className="mt-0.5 grid size-8 shrink-0 place-items-center overflow-hidden rounded-full border border-border/80 bg-muted/40 text-foreground/75">
                        {job.targetAgentId ? (
                          <AgentArt id={job.targetAgentId} size={32} />
                        ) : job.targetType === "workflow" ? (
                          <WorkflowIcon className="size-3.5" strokeWidth={1.75} aria-hidden="true" />
                        ) : (
                          <CpuIcon className="size-3.5" strokeWidth={1.75} aria-hidden="true" />
                        )}
                      </span>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-[13.5px] font-semibold text-foreground">{job.name}</span>
                          <span className="rounded bg-muted px-1.5 py-0.5 text-[10.5px] font-medium text-foreground/80">
                            {RECURRING_TARGET_LABELS[job.targetType]}
                          </span>
                          <span
                            className={cn(
                              "inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10.5px] font-medium",
                              job.enabled
                                ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                                : "bg-muted text-muted-foreground",
                            )}
                          >
                            <span
                              className={cn(
                                "size-1.5 rounded-full",
                                job.enabled ? "bg-emerald-500" : "bg-muted-foreground/70",
                              )}
                              aria-hidden="true"
                            />
                            {job.enabled ? "Active" : "Paused"}
                          </span>
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-muted-foreground">
                          <span className="font-medium text-foreground/80">{job.targetName}</span>
                          <span aria-hidden="true">·</span>
                          <span>{job.scope}</span>
                        </div>
                        <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[12px] text-muted-foreground">
                          <span className="inline-flex items-center gap-1 rounded border border-border/80 bg-muted/40 px-1.5 py-0.5 font-mono text-[11px] text-foreground/90">
                            <ClockIcon className="size-3 text-foreground/60" strokeWidth={1.75} aria-hidden="true" />
                            {job.cronExpr}
                          </span>
                          <span>{job.cadenceLabel}</span>
                          <span aria-hidden="true">·</span>
                          <span>{job.timezone}</span>
                        </div>
                      </div>
                    </div>
                    <div className="shrink-0 text-left sm:text-right">
                      <div className="text-[10.5px] font-semibold tracking-wide text-muted-foreground uppercase">
                        Next run
                      </div>
                      <div className="mt-0.5 text-[12.5px] font-medium text-foreground tabular-nums">
                        {job.enabled ? job.nextRunDisplay : "Paused"}
                      </div>
                      {job.lastRunId && (
                        <div className="mt-0.5 font-mono text-[11px] text-muted-foreground">
                          Last: {job.lastRunId}
                        </div>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      ) : (
      <div className="flex-1 overflow-y-auto overscroll-contain p-5 lg:p-6">
        <div className="mx-auto max-w-6xl space-y-5">
          {visibleWorkflows.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-border-strong bg-card px-6 py-12 text-center shadow-xs">
              <p className="text-[14px] font-semibold text-foreground">
                {activeProject && projectWorkflowCount === 0
                  ? `No workflows attached to ${activeProject.name} yet`
                  : "No workflows match this filter"}
              </p>
              <p className="mt-1 text-[12.5px] text-muted-foreground">
                {activeProject && projectWorkflowCount === 0
                  ? "Attach a workflow to a campaign or browse all organization workflows."
                  : "Try another category or status filter or clear your search query."}
              </p>
              {activeProject && (
                <button
                  type="button"
                  data-testid="workflows-show-all-btn"
                  onClick={resetAllDirectoryFilters}
                  className="mt-3 inline-flex h-8 cursor-pointer items-center rounded-lg border border-border-strong/80 bg-background px-3 text-[12px] font-semibold text-foreground transition-colors hover:bg-muted"
                >
                  Show all org workflows ({workflows.length})
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {visibleWorkflows.map((wf) => {
                const sMeta = workflowStatusMeta(wf.status)
                const agents = getParticipatingAgents(wf)
                const steps = getEffectiveWorkflowSteps(wf)
                const health = getWorkflowConnectorHealth(wf, expiredConnectorIds)
                const primaryTrigger = wf.triggers[0]

                return (
                  <article
                    key={wf.id}
                    data-testid={`workflow-card-${wf.id}`}
                    className="flex flex-col justify-between rounded-xl border border-border-strong/75 bg-card p-5 shadow-xs transition-shadow hover:shadow-sm"
                  >
                    <div>
                      {/* Card Top Meta */}
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="rounded-md bg-muted px-2 py-0.5 text-[11px] font-medium text-foreground/85">
                            {WORKFLOW_CATEGORY_META[wf.category].label}
                          </span>
                          <span
                            className={cn(
                              "inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-[11px] font-medium",
                              sMeta.badge,
                            )}
                          >
                            <span className={cn("size-1.5 rounded-full", sMeta.dot)} aria-hidden="true" />
                            {sMeta.label}
                          </span>
                          {activeProject && projectAttachedWorkflowIds.has(wf.id) && (
                            <span
                              data-testid={`workflow-active-in-project-${wf.id}`}
                              className="inline-flex items-center rounded-md border border-emerald-500/25 bg-emerald-500/10 px-2 py-0.5 text-[10.5px] font-medium text-emerald-700 dark:text-emerald-400"
                            >
                              Active in project
                            </span>
                          )}
                        </div>
                        <span className="font-mono text-[11px] text-muted-foreground">
                          v{wf.currentVersion} · {steps.length} {steps.length === 1 ? "step" : "steps"}
                        </span>
                      </div>

                      {/* Title & Description */}
                      <h2 className="mt-3 text-[15px] font-semibold tracking-tight text-foreground">
                        {wf.name}
                      </h2>
                      <p className="mt-1 line-clamp-2 text-[12.5px] leading-relaxed text-muted-foreground">
                        {wf.description}
                      </p>

                      {/* Trigger Pill + Agent Mascot Stack */}
                      <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2.5">
                        {primaryTrigger && (
                          <span className="inline-flex max-w-full items-center gap-1.5 rounded-lg border border-border/85 bg-muted/35 px-2 py-1 text-[11.5px] text-foreground/85">
                            {primaryTrigger.kind === "connector_event" && primaryTrigger.connectorId ? (
                              primaryTrigger.connectorId === "coco-website" ? (
                                <GlobeIcon className="size-3.5 shrink-0 text-foreground/70" aria-hidden="true" />
                              ) : (
                                <ConnectorBrandIcon
                                  provider={normalizeConnectorIconKey(primaryTrigger.connectorId)}
                                  size={18}
                                  className="rounded border-0 shadow-none"
                                />
                              )
                            ) : primaryTrigger.kind === "schedule" ? (
                              <CalendarClockIcon className="size-3.5 shrink-0 text-foreground/70" aria-hidden="true" />
                            ) : (
                              <PlayIcon className="size-3 shrink-0 text-foreground/70" aria-hidden="true" />
                            )}
                            <span className="truncate">{primaryTrigger.label}</span>
                          </span>
                        )}

                        <div
                          className="flex items-center -space-x-1.5"
                          title={agents.map((a) => a.name).join(" -> ")}
                        >
                          {agents.map((a) => (
                            <span
                              key={a.artId}
                              className="inline-block overflow-hidden rounded-full bg-card ring-2 ring-card"
                            >
                              <AgentArt id={a.artId} size={24} />
                            </span>
                          ))}
                        </div>
                      </div>

                      {/* Live Connector Health Warning */}
                      {!health.healthy && (
                        <div
                          data-testid={`workflow-connector-alert-${wf.id}`}
                          className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-destructive/30 bg-danger-soft/65 px-3 py-2 text-[11.5px] text-destructive"
                        >
                          <span className="flex items-center gap-1.5 font-medium">
                            <AlertTriangleIcon className="size-3.5 shrink-0" aria-hidden="true" />
                            {connectorDisplayName(health.impactedConnectorIds[0]!)} token expired
                          </span>
                          <a
                            href={
                              activeProject
                                ? `/${org.slug}/${activeProject.slug}?section=connectors`
                                : `/${org.slug}?section=connectors`
                            }
                            onClick={(e) => {
                              if (!onNavigateCompany) return
                              e.preventDefault()
                              onNavigateCompany(
                                activeProject
                                  ? `/${org.slug}/${activeProject.slug}?section=connectors`
                                  : `/${org.slug}?section=connectors`,
                              )
                            }}
                            className="inline-flex items-center gap-0.5 font-semibold underline-offset-2 hover:underline"
                          >
                            Reconnect
                            <ArrowUpRightIcon className="size-3" aria-hidden="true" />
                          </a>
                        </div>
                      )}
                    </div>

                    {/* Footer: Owner/Followers + Actions */}
                    <div className="mt-4 space-y-3 border-t border-border/75 pt-3.5">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11.5px] text-muted-foreground">
                        <span className="inline-flex items-center gap-1.5">
                          <UsersIcon className="size-3.5 text-foreground/55" aria-hidden="true" />
                          Owner: {wf.ownerName} · {wf.followers.length}{" "}
                          {wf.followers.length === 1 ? "follower" : "followers"}
                        </span>
                        <span>Last run: {formatShortTimestamp(wf.lastRunAt)}</span>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            data-testid={`open-studio-btn-${wf.id}`}
                            onClick={() => openWorkflow(wf.id)}
                            className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg bg-foreground px-3 text-[12px] font-semibold text-background transition-opacity hover:opacity-90"
                          >
                            Open Studio
                            <ArrowRightIcon className="size-3.5" aria-hidden="true" />
                          </button>

                          <button
                            type="button"
                            data-testid={`run-showcase-card-btn-${wf.id}`}
                            onClick={() => openWorkflow(wf.id, { autoRun: true })}
                            className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg border border-border-strong/80 bg-card px-2.5 text-[12px] font-medium text-foreground transition-colors hover:bg-muted"
                          >
                            <PlayIcon className="size-3 text-primary" aria-hidden="true" />
                            Run now
                          </button>
                        </div>

                        {canAdmin && (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              aria-label={`Duplicate ${wf.name}`}
                              title="Duplicate workflow"
                              onClick={() => {
                                const copy = duplicateWorkflow(org.slug, wf.id)
                                if (copy) openWorkflow(copy.id)
                              }}
                              className="grid size-7.5 cursor-pointer place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
                            >
                              <CopyIcon className="size-3.5" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              aria-label={wf.status === "active" ? `Pause ${wf.name}` : `Resume ${wf.name}`}
                              title={wf.status === "active" ? "Pause workflow" : "Resume workflow"}
                              onClick={() => toggleWorkflowStatus(org.slug, wf.id)}
                              className="grid size-7.5 cursor-pointer place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
                            >
                              {wf.status === "active" ? (
                                <PauseIcon className="size-3.5" aria-hidden="true" />
                              ) : (
                                <PlayIcon className="size-3.5" aria-hidden="true" />
                              )}
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  </article>
                )
              })}
            </div>
          )}

          <div className="overflow-hidden rounded-xl border border-border-strong/75 bg-card">
            <ListPaginationBar
              total={filteredWorkflows.length}
              shown={visibleWorkflows.length}
              pageSize={WORKFLOWS_PAGE_SIZE}
              itemLabel="workflows"
              testId="workflows-pagination"
              onLoadMore={() => setVisibleLimit((n) => n + WORKFLOWS_PAGE_SIZE)}
            />
          </div>
        </div>
      </div>
      )}

      {/* + New Workflow Modal */}
      {createOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Create new workflow"
          data-testid="new-workflow-modal"
          className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4 backdrop-blur-[1px]"
        >
          <div className="w-full max-w-md rounded-2xl border border-border-strong bg-card p-5 shadow-xl">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-[15px] font-semibold text-foreground">New workflow</h2>
              <button
                type="button"
                aria-label="Close modal"
                onClick={() => setCreateOpen(false)}
                className="grid size-7 cursor-pointer place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <XIcon className="size-4" aria-hidden="true" />
              </button>
            </div>
            <p className="mt-1 text-[12px] text-muted-foreground">
              Start from a blank canvas or clone one of the flagship WorkOptional templates.
            </p>

            <form onSubmit={handleCreateSubmit} className="mt-4 space-y-3.5">
              {createError && (
                <p role="alert" className="rounded-lg border border-destructive/30 bg-danger-soft/60 px-3 py-2 text-[12px] text-destructive">
                  {createError}
                </p>
              )}

              <div className="space-y-1">
                <label htmlFor="new-wf-name" className="block text-[12px] font-semibold text-foreground">
                  Workflow name
                </label>
                <input
                  id="new-wf-name"
                  data-testid="new-wf-name-input"
                  type="text"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="e.g. Weekly Book 2 Newsletter Digest"
                  className="h-8.5 w-full rounded-lg border border-border-strong/80 bg-background/60 px-3 text-[13px] text-foreground outline-none focus:border-primary/60"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="new-wf-cat" className="block text-[12px] font-semibold text-foreground">
                  Pillar category
                </label>
                <select
                  id="new-wf-cat"
                  value={newCategory}
                  onChange={(e) => setNewCategory(e.target.value as WorkflowCategory)}
                  className="h-8.5 w-full rounded-lg border border-border-strong/80 bg-background/60 px-2.5 text-[12.5px] text-foreground outline-none"
                >
                  {WORKFLOW_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {WORKFLOW_CATEGORY_META[c].label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label htmlFor="new-wf-template" className="block text-[12px] font-semibold text-foreground">
                  Start from
                </label>
                <select
                  id="new-wf-template"
                  value={cloneTemplateId}
                  onChange={(e) => setCloneTemplateId(e.target.value)}
                  className="h-8.5 w-full rounded-lg border border-border-strong/80 bg-background/60 px-2.5 text-[12.5px] text-foreground outline-none"
                >
                  <option value="blank">Blank workflow (1 Agent Step)</option>
                  {workflows.map((wf) => (
                    <option key={wf.id} value={wf.id}>
                      Clone: {wf.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label htmlFor="new-wf-desc" className="block text-[12px] font-semibold text-foreground">
                  Description
                </label>
                <textarea
                  id="new-wf-desc"
                  rows={2}
                  value={newDescription}
                  onChange={(e) => setNewDescription(e.target.value)}
                  placeholder="Describe what this workflow automates and who reviews outputs."
                  className="w-full rounded-lg border border-border-strong/80 bg-background/60 p-2.5 text-[12.5px] text-foreground outline-none focus:border-primary/60"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="h-8.5 cursor-pointer rounded-lg border border-border-strong/80 bg-card px-3 text-[12.5px] font-medium text-foreground hover:bg-muted"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  data-testid="new-wf-submit-btn"
                  className="h-8.5 cursor-pointer rounded-lg bg-primary px-4 text-[12.5px] font-semibold text-primary-foreground hover:bg-primary-hover"
                >
                  Create &amp; open Studio
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  )
}
