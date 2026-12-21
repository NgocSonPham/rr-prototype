"use client"

import * as React from "react"
import {
  AlertTriangleIcon,
  ArrowLeftIcon,
  BellIcon,
  CheckCircle2Icon,
  CopyIcon,
  MoreHorizontalIcon,
  PauseIcon,
  PlayIcon,
  RotateCcwIcon,
  SaveIcon,
  SparklesIcon,
  UploadCloudIcon,
  XIcon,
} from "lucide-react"
import type { Company } from "../../lib/entry-path"
import { clearPinScreenContext, publishPinScreenContext } from "../../lib/pin-widget"
import {
  addWorkflowStep,
  DEFAULT_PUBLISHED_AGENT_IDS,
  discardWorkflowDraft,
  duplicateWorkflow,
  moveWorkflowStep,
  publishWorkflowVersion,
  removeWorkflowStep,
  rollbackWorkflowVersion,
  runWorkflowDryRun,
  saveWorkflowDraft,
  toggleWorkflowStatus,
  updateTriggerBinding,
  updateWorkflowFollowers,
  updateWorkflowOutputScope,
  updateWorkflowStep,
  type WorkflowDefinition,
  type WorkflowDryRunResult,
  type WorkflowStepKind,
} from "../../lib/workflows/index"
import { cn } from "../../lib/utils"
import { ListPaginationBar, ListSearchInput, ListSelect } from "../shell/list-controls"
import { ResizableSplitPane } from "../shell/resizable-split-pane"
import { WorkflowFlowCanvas, type CanvasSelection } from "./workflow-flow-canvas"
import { WorkflowNodeInspector } from "./workflow-node-inspector"
import { WorkflowRunReport } from "./workflow-run-report"
import { WorkflowTriggersFollowers } from "./workflow-triggers-followers"
import { WorkflowCheckpoint } from "./workflow-checkpoint"
import { TrendContentPackView } from "./trend-content-pack-view"
import {
  createDefaultStep,
  dryRunOverallMeta,
  emitWorkflowDryRunSignal,
  formatDurationMs,
  formatShortTimestamp,
  getEffectiveWorkflowSteps,
  RUNS_HISTORY_PAGE_SIZE,
  WORKFLOW_CATEGORY_META,
  workflowStatusMeta,
} from "./workflows-helpers"

export type WorkflowStudioTab = "canvas" | "pack" | "reports" | "triggers"

const RUN_STATUS_FILTER_OPTIONS = [
  { value: "all", label: "Status: All" },
  { value: "completed", label: "Status: Completed" },
  { value: "waiting_go", label: "Status: Waiting GO" },
  { value: "blocked_connector", label: "Status: Blocked" },
] as const

const RUN_SORT_OPTIONS = [
  { value: "newest", label: "Sort: Newest first" },
  { value: "oldest", label: "Sort: Oldest first" },
] as const

export function WorkflowStudio({
  org,
  workflow,
  canAdmin,
  expiredConnectorIds,
  initialTab = "canvas",
  autoRunShowcase = false,
  onBack,
  onSelectWorkflow,
  onNavigateCompany,
}: {
  org: Company
  workflow: WorkflowDefinition
  canAdmin: boolean
  expiredConnectorIds: readonly string[]
  initialTab?: WorkflowStudioTab
  autoRunShowcase?: boolean
  onBack: () => void
  onSelectWorkflow: (id: string) => void
  onNavigateCompany?: (href: string) => void
}) {
  const [tab, setTab] = React.useState<WorkflowStudioTab>(initialTab)
  const [selection, setSelection] = React.useState<CanvasSelection>(() => {
    const firstStep = getEffectiveWorkflowSteps(workflow)[0]
    if (firstStep) return { kind: "step", stepId: firstStep.id }
    if (workflow.triggers[0]) return { kind: "trigger", triggerId: workflow.triggers[0].id }
    return { kind: "trigger", triggerId: "" }
  })
  const [inspectorOpen, setInspectorOpen] = React.useState(false)
  const [simulateQualityRework, setSimulateQualityRework] = React.useState(false)
  const [latestDryRun, setLatestDryRun] = React.useState<WorkflowDryRunResult | null>(
    workflow.runHistory[0] ?? null,
  )
  const [selectedRunId, setSelectedRunId] = React.useState<string | null>(
    workflow.runHistory[0]?.runId ?? null,
  )
  const [editingName, setEditingName] = React.useState(false)
  const [nameDraft, setNameDraft] = React.useState(workflow.name)
  const [menuOpen, setMenuOpen] = React.useState(false)
  const [runningStepId, setRunningStepId] = React.useState<string | null>(null)
  const [notice, setNotice] = React.useState<{ tone: "info" | "error"; text: string } | null>(null)

  const isTrendFactory = workflow.id === "wf-daily-trend-20-posts"

  // Runs & Reports list controls
  const [runQuery, setRunQuery] = React.useState("")
  const [runStatusFilter, setRunStatusFilter] = React.useState<string>("all")
  const [runSort, setRunSort] = React.useState<"newest" | "oldest">("newest")
  const [runLimit, setRunLimit] = React.useState(RUNS_HISTORY_PAGE_SIZE)

  const autoRanRef = React.useRef(false)
  const runTimersRef = React.useRef<number[]>([])
  const menuRef = React.useRef<HTMLDivElement>(null)

  React.useEffect(() => {
    return () => {
      for (const t of runTimersRef.current) window.clearTimeout(t)
      runTimersRef.current = []
    }
  }, [])

  React.useEffect(() => {
    if (!menuOpen) return
    const onDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuOpen(false)
    }
    document.addEventListener("mousedown", onDown)
    document.addEventListener("keydown", onKey)
    return () => {
      document.removeEventListener("mousedown", onDown)
      document.removeEventListener("keydown", onKey)
    }
  }, [menuOpen])

  const [checking,check]=React.useState(false)
  const handleRunShowcase = React.useCallback(() => {
    for (const t of runTimersRef.current) window.clearTimeout(t)
    runTimersRef.current = []
    setInspectorOpen(false)
    setTab("canvas")

    const effective = getEffectiveWorkflowSteps(workflow)
    const finishRun = () => {
      setRunningStepId(null)
      const result = runWorkflowDryRun(org.slug, workflow.id, {
        expiredConnectorIds: [...expiredConnectorIds],
        useDraft: workflow.hasDraft,
        simulateQualityRework,
        projectId: org.projects[0]?.id ?? null,
      })
      if (!result) return
      setLatestDryRun(result)
      setSelectedRunId(result.runId)
      emitWorkflowDryRunSignal(org, workflow, result)
      setNotice({
        tone: result.overallStatus === "blocked_connector" ? "error" : "info",
        text:
          result.overallStatus === "blocked_connector"
            ? `Test run paused — reconnect ${result.blockedConnectorIds.join(", ")} first. Nothing was sent externally.`
            : `Test run complete (${effective.length} steps passed safely — nothing published externally).`,
      })
    }

    if (effective.length === 0 || process.env.NODE_ENV === "test") {
      finishRun()
      return
    }

    // Smooth, lightweight step-by-step execution highlight across the canvas.
    effective.forEach((step, idx) => {
      const id = window.setTimeout(() => {
        setRunningStepId(step.id)
      }, idx * 220)
      runTimersRef.current.push(id)
    })
    const doneTimer = window.setTimeout(finishRun, effective.length * 220 + 160)
    runTimersRef.current.push(doneTimer)
  }, [org, workflow, expiredConnectorIds, simulateQualityRework])

  React.useEffect(() => {
    if (!autoRunShowcase || autoRanRef.current) return
    autoRanRef.current = true
    const raf = window.requestAnimationFrame(() => check(true))
    return () => window.cancelAnimationFrame(raf)
  }, [autoRunShowcase, handleRunShowcase])

  const steps = getEffectiveWorkflowSteps(workflow)
  const activeSkillIds = React.useMemo(() => {
    const ids = new Set<string>()
    for (const s of steps) {
      if (s.attachedSkillIds) {
        for (const id of s.attachedSkillIds) ids.add(id)
      }
    }
    return [...ids]
  }, [steps])
  const selectedStep =
    selection.kind === "step" ? steps.find((s) => s.id === selection.stepId) ?? null : null
  const activeRun =
    workflow.runHistory.find((r) => r.runId === selectedRunId) ??
    workflow.runHistory[0] ??
    latestDryRun

  // Publish live Floating Pin context
  React.useEffect(() => {
    const tabLabel =
      tab === "canvas"
        ? "Flow Canvas"
        : tab === "pack"
          ? "20-Post Creator Pack"
          : tab === "reports"
            ? "Runs & Reports"
            : "Triggers & Followers"
    publishPinScreenContext({
      section: "Workflows",
      tab: tabLabel,
      entityId: workflow.id,
      entityTitle: workflow.name,
      summary:
        tab === "reports" && activeRun
          ? `Executive Report ${activeRun.runId} (${activeRun.overallStatus}) — ${activeRun.producedArtifact?.title ?? workflow.description}`
          : selectedStep
            ? `Editing step "${selectedStep.name}" (${selectedStep.kind}) in ${workflow.name} (${steps.length} steps).`
            : workflow.description,
      highlights: [
        WORKFLOW_CATEGORY_META[workflow.category].label,
        `v${workflow.currentVersion}`,
        `${steps.length} steps`,
      ],
    })
    return () => clearPinScreenContext()
  }, [tab, workflow, selectedStep, activeRun, steps.length])

  const filteredRuns = React.useMemo(() => {
    const q = runQuery.trim().toLowerCase()
    const matched = workflow.runHistory.filter((r) => {
      if (runStatusFilter !== "all" && r.overallStatus !== runStatusFilter) return false
      if (q) {
        const hay = `${r.runId} ${r.overallStatus} ${r.producedArtifact?.title ?? ""} ${r.notifiedFollowers.join(" ")}`.toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })
    return [...matched].sort((a, b) =>
      runSort === "newest"
        ? b.finishedAt.localeCompare(a.finishedAt)
        : a.finishedAt.localeCompare(b.finishedAt),
    )
  }, [workflow.runHistory, runQuery, runStatusFilter, runSort])

  const visibleRuns = React.useMemo(
    () => filteredRuns.slice(0, runLimit),
    [filteredRuns, runLimit],
  )

  const sMeta = workflowStatusMeta(workflow.status)

  const handleSaveName = () => {
    setEditingName(false)
    const trimmed = nameDraft.trim()
    if (!canAdmin || !trimmed || trimmed === workflow.name) {
      setNameDraft(workflow.name)
      return
    }
    saveWorkflowDraft(org.slug, workflow.id, { name: trimmed })
  }

  React.useEffect(() => {
    if (!inspectorOpen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setInspectorOpen(false)
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [inspectorOpen])

  const handleAddStep = (kind: WorkflowStepKind, afterStepId?: string) => {
    if (!canAdmin) return
    const nextStep = createDefaultStep(kind, steps)
    addWorkflowStep(org.slug, workflow.id, nextStep, afterStepId)
    setSelection({ kind: "step", stepId: nextStep.id })
    setInspectorOpen(true)
    setNotice({ tone: "info", text: `Added ${nextStep.name} to draft.` })
  }

  const handleCloseInspector = React.useCallback(() => setInspectorOpen(false), [])
  const handleUpdateStepCb = React.useCallback(
    (stepId: string, patch: Parameters<typeof updateWorkflowStep>[3]) => {
      updateWorkflowStep(org.slug, workflow.id, stepId, patch)
    },
    [org.slug, workflow.id],
  )
  const handleUpdateTriggerCb = React.useCallback(
    (triggerId: string, patch: Parameters<typeof updateTriggerBinding>[3]) => {
      updateTriggerBinding(org.slug, workflow.id, triggerId, patch)
    },
    [org.slug, workflow.id],
  )
  const handleOpenConnectorsCb = React.useCallback(
    () => onNavigateCompany?.(`/${org.slug}?section=connectors`),
    [onNavigateCompany, org.slug],
  )

  const handleDuplicateStep = React.useCallback(
    (stepId: string) => {
      if (!canAdmin) return
      const currentSteps = getEffectiveWorkflowSteps(workflow)
      const target = currentSteps.find((s) => s.id === stepId)
      if (!target) return
      const cloned = {
        ...target,
        id: `step-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        name: `${target.name} (Copy)`,
        position: undefined,
      }
      addWorkflowStep(org.slug, workflow.id, cloned, stepId)
      setSelection({ kind: "step", stepId: cloned.id })
      setInspectorOpen(true)
      setNotice({ tone: "info", text: `Duplicated "${target.name}" into draft.` })
    },
    [canAdmin, org.slug, workflow],
  )

  const handleDeleteStep = React.useCallback(
    (stepId: string) => {
      if (!canAdmin) return
      const currentSteps = getEffectiveWorkflowSteps(workflow)
      removeWorkflowStep(org.slug, workflow.id, stepId)
      setSelection((prev) => {
        if (prev.kind === "step" && prev.stepId === stepId) {
          const remaining = currentSteps.filter((s) => s.id !== stepId)
          if (remaining[0]) return { kind: "step", stepId: remaining[0].id }
          setInspectorOpen(false)
        }
        return prev
      })
      setNotice({ tone: "info", text: "Removed step from draft." })
    },
    [canAdmin, org.slug, workflow],
  )

  const handlePublish = () => {
    if (!canAdmin) return
    const res = publishWorkflowVersion(
      org.slug,
      workflow.id,
      `Published v${workflow.currentVersion + 1} from Workflow Studio`,
      DEFAULT_PUBLISHED_AGENT_IDS,
    )
    if (!res.ok) {
      setNotice({ tone: "error", text: res.error })
      return
    }
    setNotice({ tone: "info", text: `Published v${res.version} of ${workflow.name}.` })
  }

  const handleDiscard = () => {
    if (!canAdmin) return
    discardWorkflowDraft(org.slug, workflow.id)
    setNotice({ tone: "info", text: "Discarded unpublished draft changes." })
  }

  return (
    <div
      data-testid="workflow-studio"
      className="flex h-full min-h-0 flex-col overflow-hidden bg-muted/30"
    >
      {checking && <WorkflowCheckpoint workflow={workflow} close={()=>check(false)} run={handleRunShowcase}/>}
      {/* Compact Single-Row Studio Header (n8n / Beehiiv Canvas-First) */}
      <header className="shrink-0 border-b border-border/85 bg-card px-4 py-2 lg:px-5">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          {/* Left: Back + Title + Compact Status/Version */}
          <div className="flex min-w-0 items-center gap-2">
            <button
              type="button"
              data-testid="workflow-back-btn"
              aria-label="Back to Workflows"
              title="Back to Workflows"
              onClick={onBack}
              className="grid size-8 shrink-0 cursor-pointer place-items-center rounded-lg border border-border-strong/75 bg-background/70 text-foreground/80 transition-colors hover:bg-muted hover:text-foreground"
            >
              <ArrowLeftIcon className="size-4" strokeWidth={1.85} aria-hidden="true" />
            </button>

            <div className="flex min-w-0 items-center gap-2">
              {canAdmin && editingName ? (
                <input
                  type="text"
                  aria-label="Workflow name"
                  value={nameDraft}
                  autoFocus
                  onChange={(e) => setNameDraft(e.target.value)}
                  onBlur={handleSaveName}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") handleSaveName()
                    if (e.key === "Escape") {
                      setNameDraft(workflow.name)
                      setEditingName(false)
                    }
                  }}
                  className="h-7 rounded-md border border-primary/60 bg-background px-2 text-[14px] font-semibold text-foreground outline-none"
                />
              ) : (
                <button
                  type="button"
                  disabled={!canAdmin}
                  onClick={() => {
                    if (!canAdmin) return
                    setNameDraft(workflow.name)
                    setEditingName(true)
                  }}
                  className={cn(
                    "max-w-[260px] truncate text-left text-[14.5px] font-semibold tracking-tight text-foreground xl:max-w-[340px]",
                    canAdmin && "cursor-pointer hover:underline decoration-border-strong underline-offset-4",
                  )}
                >
                  {workflow.name}
                </button>
              )}

              <span
                className={cn(
                  "inline-flex shrink-0 items-center gap-1 rounded-md px-1.5 py-0.5 text-[10.5px] font-medium",
                  sMeta.badge,
                )}
              >
                <span className={cn("size-1.5 rounded-full", sMeta.dot)} aria-hidden="true" />
                {sMeta.label}
              </span>

              <span className="hidden shrink-0 rounded-md bg-muted px-1.5 py-0.5 font-mono text-[10.5px] font-medium text-foreground/80 sm:inline-block">
                {workflow.hasDraft ? `v${workflow.currentVersion} · Draft` : `v${workflow.currentVersion}`}
              </span>
            </div>
          </div>

          {/* Center: Compact Segmented Tabs */}
          <div
            role="tablist"
            aria-label="Workflow Studio sections"
            className="flex items-center gap-0.5 rounded-lg border border-border/80 bg-muted/45 p-0.5"
          >
            {(
              [
                { id: "canvas" as const, label: "Flow Canvas" },
                ...(isTrendFactory ? [{ id: "pack" as const, label: "20-Post Creator Pack" }] : []),
                { id: "reports" as const, label: `Runs (${workflow.runHistory.length})` },
                { id: "triggers" as const, label: "Triggers" },
              ]
            ).map((item) => {
              const active = tab === item.id
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  data-testid={`studio-tab-${item.id}`}
                  aria-selected={active}
                  onClick={() => setTab(item.id)}
                  className={cn(
                    "cursor-pointer whitespace-nowrap rounded-md px-2.5 py-1 text-[12px] font-medium transition-colors outline-none",
                    active
                      ? "bg-card text-foreground shadow-2xs"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {item.label}
                </button>
              )
            })}
          </div>

          {/* Right Actions */}
          <div className="flex items-center gap-1.5">
            {isTrendFactory && tab !== "pack" && (
              <button
                type="button"
                data-testid="open-trend-pack-btn"
                onClick={() => setTab("pack")}
                className="hidden h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-border-strong/80 bg-card px-2.5 text-[11.5px] font-semibold text-foreground transition-colors hover:bg-muted 2xl:inline-flex"
              >
                <SparklesIcon className="size-3.5 text-primary" aria-hidden="true" />
                Creator Pack
              </button>
            )}

            <button
              type="button"
              data-testid="run-showcase-btn"
              onClick={()=>check(true)}
              className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg bg-primary px-3 text-[12px] font-semibold text-primary-foreground shadow-2xs transition-colors hover:bg-primary-hover"
            >
              <PlayIcon className="size-3 fill-current" aria-hidden="true" />
              Run now
            </button>

            {canAdmin && workflow.hasDraft && (
              <>
                <button
                  type="button"
                  data-testid="workflow-discard-btn"
                  onClick={handleDiscard}
                  className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg border border-border-strong/80 bg-card px-2 text-[11.5px] font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                  <RotateCcwIcon className="size-3" aria-hidden="true" />
                  <span className="hidden sm:inline">Discard</span>
                </button>
                <button
                  type="button"
                  data-testid="workflow-save-draft-btn"
                  onClick={() => {
                    saveWorkflowDraft(org.slug, workflow.id, { steps })
                    setNotice({ tone: "info", text: "Draft saved locally." })
                  }}
                  className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg border border-border-strong/80 bg-card px-2.5 text-[11.5px] font-medium text-foreground hover:bg-muted"
                >
                  <SaveIcon className="size-3" aria-hidden="true" />
                  <span className="hidden sm:inline">Save</span>
                </button>
                <button
                  type="button"
                  data-testid="workflow-publish-btn"
                  onClick={handlePublish}
                  className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg bg-foreground px-2.5 text-[11.5px] font-semibold text-background hover:opacity-90"
                >
                  <UploadCloudIcon className="size-3" aria-hidden="true" />
                  Publish
                </button>
              </>
            )}

            {canAdmin && (
              <div ref={menuRef} className="relative">
                <button
                  type="button"
                  aria-label="More workflow actions"
                  onClick={() => setMenuOpen((o) => !o)}
                  className="grid size-8 cursor-pointer place-items-center rounded-lg border border-border-strong/80 bg-card text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                  <MoreHorizontalIcon className="size-4" aria-hidden="true" />
                </button>
                {menuOpen && (
                  <div
                    role="menu"
                    className="absolute right-0 z-50 mt-1.5 w-44 rounded-xl border border-border-strong bg-card p-1 shadow-lg"
                  >
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false)
                        const copy = duplicateWorkflow(org.slug, workflow.id)
                        if (copy) onSelectWorkflow(copy.id)
                      }}
                      className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-[12.5px] text-foreground hover:bg-muted"
                    >
                      <CopyIcon className="size-3.5 text-muted-foreground" aria-hidden="true" />
                      Duplicate
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false)
                        toggleWorkflowStatus(org.slug, workflow.id)
                      }}
                      className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-[12.5px] text-foreground hover:bg-muted"
                    >
                      {workflow.status === "active" ? (
                        <>
                          <PauseIcon className="size-3.5 text-muted-foreground" aria-hidden="true" />
                          Pause workflow
                        </>
                      ) : (
                        <>
                          <PlayIcon className="size-3.5 text-muted-foreground" aria-hidden="true" />
                          Resume workflow
                        </>
                      )}
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {notice && (
          <div
            role={notice.tone === "error" ? "alert" : "status"}
            data-testid="studio-notice"
            className={cn(
              "mt-2 flex items-center justify-between gap-2 rounded-lg border px-3 py-1.5 text-[12px]",
              notice.tone === "error"
                ? "border-destructive/30 bg-danger-soft/65 text-destructive"
                : "border-border-strong/75 bg-muted/40 text-foreground",
            )}
          >
            <span className="flex items-center gap-1.5">
              {notice.tone === "error" ? (
                <AlertTriangleIcon className="size-3.5 shrink-0" aria-hidden="true" />
              ) : (
                <CheckCircle2Icon className="size-3.5 shrink-0 text-emerald-600" aria-hidden="true" />
              )}
              {notice.text}
            </span>
            <button
              type="button"
              aria-label="Dismiss notice"
              onClick={() => setNotice(null)}
              className="cursor-pointer rounded p-0.5 text-muted-foreground hover:text-foreground"
            >
              <XIcon className="size-3.5" aria-hidden="true" />
            </button>
          </div>
        )}
      </header>

      {/* Studio Active Tab Body */}
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
        {tab === "canvas" && (
          <div className="relative flex min-h-0 flex-1 overflow-hidden">
            <div className="min-h-0 min-w-0 flex-1">
              <WorkflowFlowCanvas
                workflow={workflow}
                canEdit={canAdmin}
                selection={selection}
                inspectorOpen={inspectorOpen}
                onToggleInspector={() => setInspectorOpen((open) => !open)}
                onBackgroundClick={() => setInspectorOpen(false)}
                onSelect={(next) => {
                  setSelection(next)
                  setInspectorOpen(true)
                }}
                expiredConnectorIds={expiredConnectorIds}
                latestDryRun={latestDryRun}
                runningStepId={runningStepId}
                simulateQualityRework={simulateQualityRework}
                onToggleSimulateRework={setSimulateQualityRework}
                onViewExecutiveReport={() => {
                  if (latestDryRun) setSelectedRunId(latestDryRun.runId)
                  setTab("reports")
                }}
                onAddStep={handleAddStep}
                onMoveStep={(stepId, dir) => moveWorkflowStep(org.slug, workflow.id, stepId, dir)}
                onRemoveStep={handleDeleteStep}
                onUpdateStepPosition={(stepId, position) =>
                  updateWorkflowStep(org.slug, workflow.id, stepId, { position })
                }
              />
            </div>

            {/* n8n / Beehiiv Slide-Over Step Inspector Drawer (keeps Canvas 100% full-width!) */}
            <aside
              data-testid="workflow-inspector-drawer"
              aria-hidden={!inspectorOpen}
              className={cn(
                "absolute top-3 right-3 bottom-3 z-40 flex w-[min(420px,calc(100%-24px))] flex-col overflow-hidden rounded-2xl border border-border-strong/85 bg-card shadow-2xl transition-all duration-200",
                inspectorOpen
                  ? "pointer-events-auto translate-x-0 opacity-100"
                  : "pointer-events-none translate-x-[calc(100%+24px)] opacity-0",
              )}
            >
              <WorkflowNodeInspector
                orgSlug={org.slug}
                workflow={workflow}
                canEdit={canAdmin}
                selection={selection}
                expiredConnectorIds={expiredConnectorIds}
                latestDryRun={latestDryRun}
                onClose={handleCloseInspector}
                onDuplicateStep={handleDuplicateStep}
                onDeleteStep={handleDeleteStep}
                onUpdateStep={handleUpdateStepCb}
                onUpdateTrigger={handleUpdateTriggerCb}
                onOpenConnectors={handleOpenConnectorsCb}
              />
            </aside>
          </div>
        )}

        {tab === "pack" && isTrendFactory && (
          <TrendContentPackView
            org={org}
            canAdmin={canAdmin}
            activeSkillIds={activeSkillIds}
            onNavigateCompany={onNavigateCompany}
            onRunningStepChange={setRunningStepId}
          />
        )}

        {tab === "reports" && (
          <ResizableSplitPane
            storageKey="workflow-reports"
            defaultLeftPercent={34}
            minLeftPx={280}
            minRightPx={420}
            disableLeftInnerScroll
            disableRightInnerScroll
            left={
              <div
                data-testid="workflow-runs-list"
                className="flex h-full min-h-0 flex-col bg-card"
              >
                <div className="shrink-0 space-y-2 border-b border-border/80 p-3.5">
                  <ListSearchInput
                    ariaLabel="Search workflow runs"
                    testId="workflow-runs-search"
                    value={runQuery}
                    onChange={(v) => {
                      setRunQuery(v)
                      setRunLimit(RUNS_HISTORY_PAGE_SIZE)
                    }}
                    placeholder="Search run ID or artifact…"
                    className="w-full"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <ListSelect
                      ariaLabel="Filter runs by status"
                      testId="workflow-runs-status-filter"
                      value={runStatusFilter}
                      onChange={(v) => {
                        setRunStatusFilter(v)
                        setRunLimit(RUNS_HISTORY_PAGE_SIZE)
                      }}
                      options={RUN_STATUS_FILTER_OPTIONS}
                      className="w-full"
                    />
                    <ListSelect
                      ariaLabel="Sort workflow runs"
                      testId="workflow-runs-sort"
                      value={runSort}
                      onChange={(v) => setRunSort(v as "newest" | "oldest")}
                      options={RUN_SORT_OPTIONS}
                      className="w-full"
                    />
                  </div>
                </div>

                <div className="flex-1 overflow-y-auto overscroll-contain divide-y divide-border/75">
                  {visibleRuns.length === 0 ? (
                    <div className="px-4 py-12 text-center">
                      <p className="text-[13px] font-medium text-foreground">No runs recorded yet</p>
                      <p className="mt-1 text-[12px] text-muted-foreground">
                        Click Run now above to generate a live executive report.
                      </p>
                    </div>
                  ) : (
                    visibleRuns.map((run) => {
                      const active = activeRun?.runId === run.runId
                      const rMeta = dryRunOverallMeta(run.overallStatus)
                      const dur = run.steps.reduce((acc, s) => acc + s.durationMs, 0)
                      return (
                        <button
                          key={run.runId}
                          type="button"
                          data-testid={`workflow-run-item-${run.runId}`}
                          onClick={() => setSelectedRunId(run.runId)}
                          className={cn(
                            "flex w-full cursor-pointer flex-col gap-1.5 px-4 py-3 text-left transition-colors",
                            active
                              ? "bg-primary-soft/35 shadow-[inset_2px_0_0_0_var(--primary)]"
                              : "hover:bg-muted/45",
                          )}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="truncate font-mono text-[11.5px] font-semibold text-foreground">
                              {run.runId}
                            </span>
                            <span
                              className={cn(
                                "inline-flex shrink-0 items-center gap-1 rounded px-1.5 py-0.5 text-[10.5px] font-semibold",
                                rMeta.badge,
                              )}
                            >
                              <span className={cn("size-1.5 rounded-full", rMeta.dot)} aria-hidden="true" />
                              {rMeta.label}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                            <span className="rounded bg-muted px-1.5 py-0.5 font-medium text-foreground/80">
                              Dry-run
                            </span>
                            <span>{formatShortTimestamp(run.finishedAt)}</span>
                            <span aria-hidden="true">·</span>
                            <span>{formatDurationMs(dur)}</span>
                          </div>
                          {run.notifiedFollowers.length > 0 && (
                            <div className="flex items-center gap-1 text-[11px] text-muted-foreground">
                              <BellIcon className="size-3 shrink-0" aria-hidden="true" />
                              <span className="truncate">
                                {run.notifiedFollowers.length} notified ({run.notifiedFollowers.join(", ")})
                              </span>
                            </div>
                          )}
                        </button>
                      )
                    })
                  )}
                </div>

                <ListPaginationBar
                  total={filteredRuns.length}
                  shown={visibleRuns.length}
                  pageSize={RUNS_HISTORY_PAGE_SIZE}
                  itemLabel="runs"
                  testId="workflow-runs-pagination"
                  onLoadMore={() => setRunLimit((n) => n + RUNS_HISTORY_PAGE_SIZE)}
                />
              </div>
            }
            right={
              <div className="h-full overflow-y-auto overscroll-contain bg-muted/20">
                {activeRun ? (
                  <WorkflowRunReport
                    orgSlug={org.slug}
                    workflow={workflow}
                    run={activeRun}
                    onNavigateCompany={onNavigateCompany}
                  />
                ) : (
                  <div className="grid h-full place-items-center p-8 text-center">
                    <div className="max-w-sm space-y-2">
                      <p className="text-[14px] font-semibold text-foreground">No report selected</p>
                      <p className="text-[12.5px] text-muted-foreground">
                        Run now to generate an executive deliverable, KPI summary, and recommended adjustments.
                      </p>
                      <button
                        type="button"
                        onClick={()=>check(true)}
                        className="mt-2 inline-flex h-8.5 cursor-pointer items-center gap-1.5 rounded-lg bg-primary px-3.5 text-[12.5px] font-semibold text-primary-foreground hover:bg-primary-hover"
                      >
                        <PlayIcon className="size-3.5 fill-current" aria-hidden="true" />
                        Run now
                      </button>
                    </div>
                  </div>
                )}
              </div>
            }
          />
        )}

        {tab === "triggers" && (
          <WorkflowTriggersFollowers
            workflow={workflow}
            canEdit={canAdmin}
            onUpdateTrigger={(triggerId, patch) =>
              updateTriggerBinding(org.slug, workflow.id, triggerId, patch)
            }
            onUpdateFollowers={(followers, notifyOn) => {
              updateWorkflowFollowers(org.slug, workflow.id, followers, notifyOn)
              setNotice({ tone: "info", text: "Updated followers and notification settings." })
            }}
            onUpdateOutputScope={(scope) => {
              updateWorkflowOutputScope(org.slug, workflow.id, scope)
              setNotice({
                tone: "info",
                text: `Output Asset Scope set to ${scope === "company" ? "Company Assets (Shared)" : "Project Assets (Isolated)"}.`,
              })
            }}
            onRollbackVersion={(version) => {
              rollbackWorkflowVersion(org.slug, workflow.id, version)
              setNotice({ tone: "info", text: `Rolled back draft to published v${version}.` })
            }}
          />
        )}
      </div>
    </div>
  )
}
