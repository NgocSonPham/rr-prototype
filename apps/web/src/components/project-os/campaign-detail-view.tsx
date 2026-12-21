"use client"

import { CampaignRunningPanel } from "./campaign-running-panel"
import { CampaignInsights } from "./campaign-insights"
import { pendingRequests, useCampaignRuns, waitingForReview } from "@/lib/content-os/campaign-requests"
import { CampaignApprovals } from "./campaign-approvals"
import { ContentLibraryView } from "../content-os/content-library-view"
import { CompanyScheduleView } from "../schedule/company-schedule-view"
import { IS_MOCK } from "@/lib/data/client"
import { PlatformIcon } from "../schedule/platform-badge"
import { useContentItems, type ContentItem } from "@/lib/content-os"
import { ContentPostEditorView } from "../content-os/content-post-editor-view"
import * as React from "react"
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  ArrowUpRightIcon,
  MessageSquareIcon,
  PauseIcon,
  PencilIcon,
  PlayIcon,
  PlusIcon,
  Trash2Icon,
  XIcon,
} from "lucide-react"
import type { Company, EntryProject } from "../../lib/entry-path"
import { clearPinScreenContext, publishPinScreenContext } from "../../lib/pin-widget"
import {
  addCampaignGoal,
  applyCampaignGoalPreset,
  deleteCampaignGoal,
  ensureCampaignDetail,
  evaluateCampaignHealth,
  getCampaignDetail,
  getProjectCampaignsState,
  triggerCampaignWorkflowRun,
  updateCampaignGoal,
  updateProjectCampaignStatus,
  useCampaignDetailStore,
  useProjectCampaignsStore,
  type CampaignGoal,
  type CampaignGoalCategory,
  type CampaignGoalPace,
  type CampaignGoalPresetId,
  type ProjectCampaign,
} from "../../lib/project-os"
import { cn } from "../../lib/utils"
import { getWorkflowsState, useWorkflowsStore } from "../../lib/workflows/index"
import { ListSelect } from "../shell/list-controls"
import { FloatingStatusToast } from "../ui/floating-status-toast"
import {
  CampaignDeliverablesPanel,
  type DeliverableChannelFilter,
  type DeliverableStatusFilter,
} from "./campaign-deliverables-panel"
import {
  CampaignChannelIcon,
  CHANNEL_LABEL,
  deliverableStatusMeta,
  emitCampaignSignal,
  formatCompactNumber,
  healthMeta,
} from "./campaign-detail-shared"
import { CampaignGanttPanel } from "./campaign-gantt-panel"
import { CampaignTeamSettingsPanel } from "./campaign-team-settings-panel"
import { CampaignWorkflowsAnalyticsPanel } from "./campaign-workflows-analytics-panel"

export type CampaignDetailTab = "overview" | "approvals" | "schedule" | "content" | "gantt" | "outputs" | "workflows" | "running" | "analytics"

const PRESET_OPTIONS = [
  { value: "", label: "Goal templates" },
  { value: "book_launch", label: "Book 2 Launch Sprint" },
  { value: "lead_gen", label: "Asia Keynote & Bulk Orders" },
  { value: "website_conversion", label: "Organic Reader Growth" },
] as const

const GOAL_CATEGORY_OPTIONS = [
  { value: "acquisition", label: "Acquisition" },
  { value: "output", label: "Output" },
  { value: "conversion", label: "Conversion" },
  { value: "engagement", label: "Engagement" },
] as const

const GOAL_PACE_OPTIONS = [
  { value: "ahead", label: "Ahead" },
  { value: "on_track", label: "On track" },
  { value: "behind", label: "Behind" },
] as const

function paceBadge(pace: CampaignGoalPace): { label: string; cls: string } {
  if (pace === "ahead") {
    return { label: "Ahead", cls: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400" }
  }
  if (pace === "behind") {
    return { label: "Behind", cls: "bg-amber-500/15 text-amber-800 dark:text-amber-300" }
  }
  return { label: "On track", cls: "bg-muted text-foreground/80" }
}

function GoalModal({
  initial,
  onClose,
  onSave,
}: {
  initial?: CampaignGoal | null
  onClose: () => void
  onSave: (data: Omit<CampaignGoal, "id">) => void
}) {
  const [title, setTitle] = React.useState(initial?.title ?? "")
  const [category, setCategory] = React.useState<CampaignGoalCategory>(
    initial?.category ?? "acquisition",
  )
  const [unit, setUnit] = React.useState(initial?.unit ?? "leads")
  const [current, setCurrent] = React.useState(String(initial?.current ?? 0))
  const [target, setTarget] = React.useState(String(initial?.target ?? 100))
  const [sourceLabel, setSourceLabel] = React.useState(initial?.sourceLabel ?? "Project CRM")
  const [trendDelta, setTrendDelta] = React.useState(initial?.trendDelta ?? "")
  const [paceStatus, setPaceStatus] = React.useState<CampaignGoalPace>(
    initial?.paceStatus ?? "on_track",
  )

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!title.trim()) return
    onSave({
      title: title.trim(),
      category,
      unit: unit.trim() || "items",
      current: Math.max(0, Number(current) || 0),
      target: Math.max(1, Number(target) || 1),
      sourceLabel: sourceLabel.trim() || "Manual",
      ...(trendDelta.trim() ? { trendDelta: trendDelta.trim() } : {}),
      paceStatus,
    })
    onClose()
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={initial ? "Edit Goal" : "Add SMART Goal"}
      data-testid="campaign-goal-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-[520px] overflow-hidden rounded-2xl border border-border bg-card shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-border/80 px-5 py-4">
          <h2 className="text-[15.5px] font-semibold text-foreground">
            {initial ? "Edit Goal" : "Add SMART Goal"}
          </h2>
          <button
            type="button"
            aria-label="Close goal modal"
            onClick={onClose}
            className="grid size-8 cursor-pointer place-items-center rounded-lg text-muted-foreground hover:bg-muted"
          >
            <XIcon className="size-4" aria-hidden="true" />
          </button>
        </div>

        <div className="space-y-3.5 px-5 py-4">
          <div>
            <label htmlFor="goal-title" className="block text-[12px] font-medium text-foreground">
              Goal title
            </label>
            <input
              id="goal-title"
              data-testid="goal-modal-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Consented Chapter 1 launch-list signups"
              className="mt-1 h-9 w-full rounded-lg border border-border-strong bg-background px-3 text-[13px] text-foreground"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <span className="block text-[12px] font-medium text-foreground">Category</span>
              <div className="mt-1">
                <ListSelect
                  ariaLabel="Goal category"
                  value={category}
                  onChange={(v) => setCategory(v as CampaignGoalCategory)}
                  options={GOAL_CATEGORY_OPTIONS}
                  className="w-full"
                />
              </div>
            </div>
            <div>
              <span className="block text-[12px] font-medium text-foreground">Pace</span>
              <div className="mt-1">
                <ListSelect
                  ariaLabel="Goal pace"
                  value={paceStatus}
                  onChange={(v) => setPaceStatus(v as CampaignGoalPace)}
                  options={GOAL_PACE_OPTIONS}
                  className="w-full"
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2.5">
            <div>
              <label htmlFor="goal-current" className="block text-[12px] font-medium text-foreground">
                Current
              </label>
              <input
                id="goal-current"
                type="number"
                value={current}
                onChange={(e) => setCurrent(e.target.value)}
                className="mt-1 h-9 w-full rounded-lg border border-border-strong bg-background px-2.5 text-[13px] text-foreground tabular-nums"
              />
            </div>
            <div>
              <label htmlFor="goal-target" className="block text-[12px] font-medium text-foreground">
                Target
              </label>
              <input
                id="goal-target"
                type="number"
                value={target}
                onChange={(e) => setTarget(e.target.value)}
                className="mt-1 h-9 w-full rounded-lg border border-border-strong bg-background px-2.5 text-[13px] text-foreground tabular-nums"
              />
            </div>
            <div>
              <label htmlFor="goal-unit" className="block text-[12px] font-medium text-foreground">
                Unit
              </label>
              <input
                id="goal-unit"
                type="text"
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                className="mt-1 h-9 w-full rounded-lg border border-border-strong bg-background px-2.5 text-[13px] text-foreground"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="goal-source" className="block text-[12px] font-medium text-foreground">
                Data source
              </label>
              <input
                id="goal-source"
                type="text"
                value={sourceLabel}
                onChange={(e) => setSourceLabel(e.target.value)}
                className="mt-1 h-9 w-full rounded-lg border border-border-strong bg-background px-3 text-[12.5px] text-foreground"
              />
            </div>
            <div>
              <label htmlFor="goal-delta" className="block text-[12px] font-medium text-foreground">
                Trend delta
              </label>
              <input
                id="goal-delta"
                type="text"
                value={trendDelta}
                onChange={(e) => setTrendDelta(e.target.value)}
                placeholder="e.g. +18% vs last week"
                className="mt-1 h-9 w-full rounded-lg border border-border-strong bg-background px-3 text-[12.5px] text-foreground"
              />
            </div>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-border/80 bg-muted/30 px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-8 cursor-pointer items-center rounded-lg border border-border-strong bg-background px-3.5 text-[12.5px] font-medium"
          >
            Cancel
          </button>
          <button
            type="submit"
            data-testid="goal-modal-submit"
            className="inline-flex h-8 cursor-pointer items-center rounded-lg bg-primary px-4 text-[12.5px] font-medium text-primary-foreground hover:bg-primary/90"
          >
            {initial ? "Save Goal" : "Add Goal"}
          </button>
        </div>
      </form>
    </div>
  )
}

export function CampaignDetailView({
  org,
  project,
  campaignId,
  initialTab = "overview",
  initialStatusFilter = "all",
  initialDeliverableId = null,
  onBack,
  onOpenAssets,
  onOpenSchedule,
  onOpenHome,
}: {
  org: Company
  project: EntryProject
  campaignId: string
  initialTab?: CampaignDetailTab
  initialStatusFilter?: DeliverableStatusFilter
  initialDeliverableId?: string | null
  onBack: () => void
  onOpenAssets?: () => void
  onOpenSchedule?: () => void
  onOpenHome?: () => void
}) {
  const rawCampaigns = useProjectCampaignsStore(org.slug, project.id)
  const campaignsState =
    rawCampaigns.campaigns.length > 0
      ? rawCampaigns
      : getProjectCampaignsState(org.slug, project.id)
  const campaign: ProjectCampaign =
    campaignsState.campaigns.find((c) => c.id === campaignId) ?? campaignsState.campaigns[0]!

  const rawDetailState = useCampaignDetailStore(org.slug, project.id)
  const detail = React.useMemo(() => {
    const fromHook = rawDetailState.byCampaignId[campaign.id]
    if (fromHook) return fromHook
    return (
      getCampaignDetail(org.slug, project.id, campaign.id) ??
      ensureCampaignDetail(org.slug, project.id, campaign)
    )
  }, [campaign, org.slug, project.id, rawDetailState])

  const rawWorkflows = useWorkflowsStore(org.slug)
  const workflows =
    rawWorkflows.workflows.length > 0
      ? rawWorkflows.workflows
      : getWorkflowsState(org.slug).workflows


  const [tab, setTab] = React.useState<CampaignDetailTab>(()=>IS_MOCK && (initialTab==="schedule" || (typeof window!=="undefined" && new URLSearchParams(location.search).get("tab")==="content")) ? "content" : initialTab)
  const [contentId,setContentId]=React.useState(()=>typeof window==="undefined"?null:new URLSearchParams(location.search).get("post"))
  const [outputsStatusFilter, setOutputsStatusFilter] =
    React.useState<DeliverableStatusFilter>(initialStatusFilter)
  const [outputsChannelFilter, setOutputsChannelFilter] =
    React.useState<DeliverableChannelFilter>("all")
  const [selectedDeliverableId, setSelectedDeliverableId] = React.useState<string | null>(
    initialDeliverableId,
  )
  const [goalModal, setGoalModal] = React.useState<{ open: boolean; editing?: CampaignGoal | null }>({
    open: false,
  })
  const [runModalOpen, setRunModalOpen] = React.useState(false)
  const [notice, setNotice] = React.useState<string | null>(null)

  const healthEval = React.useMemo(() => evaluateCampaignHealth(detail), [detail])
  const healthUi = healthMeta(healthEval.health)

  const activePhaseIndex = Math.max(
    0,
    detail.phases.findIndex((p) => p.status === "active"),
  )
  const activePhase = detail.phases[activePhaseIndex] ?? detail.phases[0]

  const posts = useContentItems(org.slug, org.projects[0]?.id, org.projects[0]?.name)
  const campaignPosts = posts.filter(post=>post.campaignId===campaign.id)
  const runs=useCampaignRuns(org.slug)
  const [selection,select]=React.useState("")
  const [destination,notify]=React.useState<"running"|null>(null)
  React.useEffect(()=>{
    function openContent(event:Event){
      const post=(event as CustomEvent<ContentItem>).detail
      if (post.campaignId===campaign.id) {
        event.preventDefault()
        setContentId(post.id)
        setTab("content")
      }
    }
    window.addEventListener("wo:open-content",openContent)
    return ()=>window.removeEventListener("wo:open-content",openContent)
  },[campaign.id])
  React.useEffect(()=>{
    if(!destination) return
    const timeout=setTimeout(()=>notify(null),4500)
    return ()=>clearTimeout(timeout)
  },[destination])
  const topicCount = pendingRequests(campaign,campaignPosts,runs).length
  const published = campaignPosts.filter(post=>post.releaseStatus==="published")
  const publishedCount = IS_MOCK ? published.length : healthEval.publishedCount
  const waitingGoCount = IS_MOCK ? campaignPosts.filter(waitingForReview).length : healthEval.waitingGoCount
  const actorName = org.canCreate ? "Sonny (Org Admin)" : "Team Member"

  const jumpToOutputs = React.useCallback(
    (opts: { status?: DeliverableStatusFilter; channel?: DeliverableChannelFilter; deliverableId?: string }) => {
      if (opts.status !== undefined) setOutputsStatusFilter(opts.status)
      if (opts.channel !== undefined) setOutputsChannelFilter(opts.channel)
      setSelectedDeliverableId(opts.deliverableId ?? null)
      if(IS_MOCK) {
        select(opts.deliverableId ?? "")
        setTab("approvals")
      } else setTab("outputs")
    },
    [],
  )

  React.useEffect(() => {
    publishPinScreenContext({
      section: `Campaign Detail · ${campaign.name}`,
      tab: {overview:"Overview",gantt:"Campaign timeline",approvals:"Approvals",outputs:"Outputs",content:"Content",schedule:"Schedule",workflows:"Analytics & Workflows",analytics:"Analytics",running:"Running"}[tab],
      entityId: campaign.id,
      entityTitle: campaign.name,
      summary: `${campaign.name} (${healthUi.label} · ${healthEval.score}/100 · ${publishedCount} published, ${waitingGoCount} waiting GO, ${healthEval.lateTasksCount} late tasks).`,
      highlights: [
        `${healthUi.label} (${healthEval.score}/100)`,
        `${waitingGoCount} waiting GO`,
        `${publishedCount} published`,
      ],
    })
    return () => clearPinScreenContext()
  }, [
    campaign.id,
    campaign.name,
    healthEval.lateTasksCount,
    publishedCount,
    healthEval.score,
    waitingGoCount,
    healthUi.label,
    tab,
  ])

  const handleTogglePause = () => {
    const next = campaign.status === "paused" ? "active" : "paused"
    updateProjectCampaignStatus(org.slug, project.id, campaign.id, next)
    setNotice(next === "paused" ? `Paused "${campaign.name}".` : `Resumed "${campaign.name}".`)
  }

  const handleQuickRunWorkflow = (workflowId: string) => {
    const wf = workflows.find((w) => w.id === workflowId) ?? workflows[0]
    if (!wf) return
    const result = triggerCampaignWorkflowRun(org.slug, project.id, campaign.id, {
      workflowId: wf.id,
      workflowName: wf.name,
      channels: campaign.channels.length > 0 ? campaign.channels.slice(0, 2) : ["linkedin"],
      actorName,
    })
    if (!result) return
    emitCampaignSignal(org.slug, {
      topic: "runs",
      level: "info",
      projectId: project.id,
      title: `Workflow run finished: ${wf.name}`,
      body: `Created ${result.deliverable.title} inside ${campaign.name}.`,
      href: `/${org.slug}?section=runs&run=${result.run.id}`,
      dedupeKey: `camp-quick-run-${result.run.id}`,
    })
    setRunModalOpen(false)
    setNotice(`Ran "${wf.name}" — created ${result.deliverable.title}.`)
    jumpToOutputs({ status: "all", deliverableId: result.deliverable.id })
  }

  const handleApplyPreset = (presetValue: string) => {
    if (!presetValue) return
    applyCampaignGoalPreset(org.slug, project.id, campaign.id, presetValue as CampaignGoalPresetId)
    setNotice(`Loaded ${PRESET_OPTIONS.find(p=>p.value===presetValue)?.label} goals.`)
  }

  const attachedWorkflows = workflows.filter((w) => campaign.attachedWorkflowIds.includes(w.id))
  const [editor, setEditor] = React.useState("")
  const editing = campaignPosts.find(post=>post.id===editor)
  if (editing) return <ContentPostEditorView item={editing} onBack={()=>setEditor("")}/>
  const recentOutputs = (IS_MOCK ? campaignPosts : [...detail.deliverables])
    .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))
    .slice(0, 5)

  return (
    <section
      aria-labelledby="campaign-detail-heading"
      data-testid="campaign-detail-view"
      className="flex h-full min-h-0 w-full flex-col overflow-hidden bg-muted/35"
    >
      {/* Fixed 2-Row Viewport Header */}
      <div
        data-testid="campaign-detail-header"
        className="shrink-0 border-b border-border/80 bg-card/95 backdrop-blur-xs"
      >
        <div className="mx-auto flex w-full flex-col gap-2.5 px-6 pt-3.5 pb-0">
          {/* Row 1: Back + Title + Status + Health + Phase + Actions */}
          <div className="relative flex flex-row items-start justify-between gap-2 sm:items-center">
            <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
              <button
                type="button"
                data-testid="campaign-back-btn"
                onClick={onBack}
                className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1 rounded-lg border border-border-strong/80 bg-background px-2.5 text-[12px] font-medium text-foreground hover:bg-muted"
              >
                <ArrowLeftIcon className="size-3.5" aria-hidden="true" />
                Campaigns
              </button>

              <h1
                id="campaign-detail-heading"
                className="order-last w-full truncate text-[16px] font-semibold tracking-[-0.02em] text-foreground sm:order-none sm:w-auto sm:text-[18px]"
              >
                {campaign.name}
              </h1>

              <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium capitalize text-foreground/85">
                {campaign.status === "draft" ? "Planning" : campaign.status}
              </span>

              {activePhase && (
                <span className="hidden shrink-0 rounded-full border border-border/80 bg-background px-2.5 py-0.5 text-[11px] font-medium text-muted-foreground md:inline-flex">
                  Phase {activePhaseIndex + 1}/{detail.phases.length} · {activePhase.name}
                </span>
              )}
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-1.5 max-sm:absolute max-sm:right-0">
              {!IS_MOCK && <button
                type="button"
                data-testid="campaign-header-run-workflow-btn"
                onClick={() => setRunModalOpen(true)}
                className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg bg-primary px-3 text-[12px] font-medium text-primary-foreground shadow-2xs hover:bg-primary/90"
              >
                <PlayIcon className="size-3" aria-hidden="true" />
                Run Workflow
              </button>}
              {(campaign.status === "active" || campaign.status === "paused") && <button
                type="button"
                data-testid="campaign-header-pause-btn"
                onClick={handleTogglePause}
                className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg border border-border-strong/80 bg-background px-2.5 text-[12px] font-medium text-foreground hover:bg-muted"
              >
                {campaign.status === "paused" ? (
                  <>
                    <PlayIcon className="size-3" aria-hidden="true" />
                    Resume
                  </>
                ) : (
                  <>
                    <PauseIcon className="size-3" aria-hidden="true" />
                    Pause
                  </>
                )}
              </button>}
              {!IS_MOCK && <button
                type="button"
                data-testid="campaign-header-ask-pin-btn"
                onClick={onOpenHome}
                className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg border border-border-strong/80 bg-background px-2.5 text-[12px] font-medium text-foreground hover:bg-muted"
              >
                <MessageSquareIcon className="size-3 text-muted-foreground" aria-hidden="true" />
                Ask Ikigai
              </button>}
            </div>
          </div>

          <FloatingStatusToast
            message={notice}
            onDismiss={() => setNotice(null)}
            testId="campaign-detail-notice"
          />

          {/* Campaign navigation */}
          <div
            role="tablist"
            aria-label="Campaign detail sections"
            className="flex items-center justify-between overflow-x-auto sm:justify-start sm:gap-x-6"
          >
            {(
              (IS_MOCK ? [
                { id: "overview", label: "Overview" },
                { id: "content", label: "Content" },
                { id: "approvals", label: "Approvals", count: topicCount + waitingGoCount },
                { id: "analytics", label: "Analytics" },
                { id: "running", label: "Running" },
              ] : [
                { id: "overview", label: "Overview" },
                { id: "approvals", label: "Approvals", count: topicCount + waitingGoCount },
                { id: "outputs", label: "Outputs" },
                { id: "schedule", label: "Schedule" },
                { id: "workflows", label: "Analytics & Workflows" },
              ]) as Array<{
                id: CampaignDetailTab
                label: string
                count?: number
                alert?: boolean
              }>
            ).map((item) => {
              const active = (tab==="gantt"?"overview":tab) === item.id
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  data-testid={`campaign-tab-${item.id}`}
                  aria-selected={active}
                  onClick={() => {notify(null); setTab(item.id)}}
                  className={cn(
                    "relative inline-flex shrink-0 cursor-pointer items-center gap-1 whitespace-nowrap rounded-t-md pt-1 pb-2.5 text-[11.5px] sm:px-1 sm:text-[13px] font-medium outline-none focus:outline-none focus-visible:bg-muted/70 focus-visible:text-foreground",
                    "after:pointer-events-none after:absolute after:inset-x-0 after:bottom-0 after:h-[2px] after:rounded-full",
                    active
                      ? "text-foreground after:bg-primary"
                      : "text-muted-foreground hover:text-foreground after:bg-transparent",
                  )}
                >
                  <span>{item.label}</span>
                  {item.count !== undefined && (
                    <span
                      className={cn(
                        "inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[11px] tabular-nums",
                        active ? "bg-foreground/10 text-foreground" : "bg-muted text-muted-foreground",
                      )}
                    >
                      {item.alert && (
                        <span className="size-1.5 rounded-full bg-amber-500" aria-hidden="true" />
                      )}
                      {item.count}
                    </span>
                  )}
                </button>
              )
            })}
          </div>
        </div>
      </div>

      {/* Tab 1: Overview & Goals */}
      {tab === "overview" && (
        <div
          data-testid="campaign-overview-tab"
          className="min-h-0 flex-1 overflow-y-auto px-6 pt-4 pb-24"
        >
          <div className="mx-auto flex w-full flex-col gap-4">
            <CampaignTeamSettingsPanel
              key={campaign.id}
              orgSlug={org.slug}
              projectId={project.id}
              campaign={campaign}
              detail={detail}
              onNotice={setNotice}
            />

            {/* SMART Goals & KPIs Grid */}
            <section className="rounded-2xl border border-border/85 bg-card p-5 shadow-2xs">
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div>
                  <h2 className="text-[15.5px] font-semibold text-foreground">
                    SMART Goals &amp; Operational KPIs
                  </h2>
                  <p className="mt-0.5 text-[12.5px] text-muted-foreground">
                    Track audience acquisition, deliverables pace, and Book 2 conversions.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <ListSelect
                    ariaLabel="Load SMART goal preset"
                    testId="goals-load-preset-select"
                    value=""
                    onChange={handleApplyPreset}
                    options={PRESET_OPTIONS}
                    className="w-40 text-muted-foreground"
                  />
                  <button
                    type="button"
                    data-testid="goals-add-btn"
                    onClick={() => setGoalModal({ open: true, editing: null })}
                    className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg bg-foreground px-3 text-[12px] font-medium text-background hover:bg-foreground/90"
                  >
                    <PlusIcon className="size-3.5" aria-hidden="true" />
                    Add Goal
                  </button>
                </div>
              </div>

              <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2" data-testid="campaign-goals-grid">
                {detail.goals.map((goal) => {
                  const pct = Math.min(100, Math.round((goal.current / Math.max(1, goal.target)) * 100))
                  const pace = paceBadge(goal.paceStatus)
                  return (
                    <div
                      key={goal.id}
                      data-testid={`goal-card-${goal.id}`}
                      className="flex flex-col justify-between rounded-xl border border-border/80 bg-background p-4"
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="rounded-full bg-muted px-2 py-0.5 text-[10.5px] font-medium capitalize text-muted-foreground">
                              {goal.category}
                            </span>
                            <span className={cn("rounded-full px-2 py-0.5 text-[10.5px] font-semibold", pace.cls)}>
                              {pace.label}
                            </span>
                          </div>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              aria-label={`Edit ${goal.title}`}
                              onClick={() => setGoalModal({ open: true, editing: goal })}
                              className="grid size-7 cursor-pointer place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
                            >
                              <PencilIcon className="size-3.5" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              aria-label={`Delete ${goal.title}`}
                              onClick={() => {
                                deleteCampaignGoal(org.slug, project.id, campaign.id, goal.id)
                                setNotice(`Removed goal "${goal.title}".`)
                              }}
                              className="grid size-7 cursor-pointer place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-destructive"
                            >
                              <Trash2Icon className="size-3.5" aria-hidden="true" />
                            </button>
                          </div>
                        </div>

                        <h3 className="mt-1.5 text-[14px] font-semibold text-foreground">
                          {goal.title}
                        </h3>

                        <div className="mt-2.5 flex items-baseline justify-between gap-2">
                          <span className="text-[20px] font-semibold tracking-tight text-foreground tabular-nums">
                            {formatCompactNumber(goal.current)}{" "}
                            <span className="text-[13px] font-normal text-muted-foreground">
                              / {formatCompactNumber(goal.target)} {goal.unit}
                            </span>
                          </span>
                          <span className="text-[12px] font-semibold text-foreground tabular-nums">
                            {pct}%
                          </span>
                        </div>
                        <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-muted">
                          <div
                            className={cn("h-full rounded-full transition-all",goal.paceStatus==="ahead"?"bg-emerald-600":goal.paceStatus==="behind"?"bg-amber-500":"bg-sky-600")}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>

                      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[11.5px] text-muted-foreground">
                        <span>Source: {goal.sourceLabel}</span>
                        {goal.trendDelta && (
                          <span className="font-medium text-emerald-700 dark:text-emerald-400">
                            {goal.trendDelta}
                          </span>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>
            </section>

            {/* 4-Phase Horizontal Progress Stepper */}
            <section className="rounded-2xl border border-border/85 bg-card p-5 shadow-2xs">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-[14.5px] font-semibold text-foreground">
                  Campaign Phases ({detail.phases.length})
                </h2>
                <button
                  type="button"
                  onClick={() => setTab("gantt")}
                  className="inline-flex cursor-pointer items-center gap-1 text-[12px] font-medium text-muted-foreground hover:text-foreground"
                >
                  Open Gantt Timeline
                  <ArrowRightIcon className="size-3.5" aria-hidden="true" />
                </button>
              </div>
              <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                {detail.phases.map((phase, idx) => (
                  <div
                    key={phase.id}
                    className={cn(
                      "rounded-xl border p-3",
                      phase.status === "active"
                        ? "border-primary/40 bg-primary/5"
                        : phase.status === "done"
                          ? "border-emerald-500/30 bg-emerald-500/5"
                          : "border-border/75 bg-muted/20",
                    )}
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="font-semibold text-muted-foreground">
                        Phase {idx + 1} · Day {phase.startDay}–{phase.endDay}
                      </span>
                      <span
                        className={cn(
                          "rounded-full px-2 py-0.5 font-semibold capitalize",
                          phase.status === "active"
                            ? "bg-primary/15 text-primary"
                            : phase.status === "done"
                              ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400"
                              : "bg-muted text-muted-foreground",
                        )}
                      >
                        {phase.status}
                      </span>
                    </div>
                    <p className="mt-1.5 text-[13px] font-semibold text-foreground">{phase.name}</p>
                  </div>
                ))}
              </div>
            </section>

            {!IS_MOCK && <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <section className="rounded-2xl border border-border/85 bg-card p-5 shadow-2xs">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-[14.5px] font-semibold text-foreground">Recent Outputs</h2>
                  <button
                    type="button"
                    onClick={() => jumpToOutputs({ status: "all", channel: "all" })}
                    className="cursor-pointer text-[12px] font-medium text-muted-foreground hover:text-foreground"
                  >
                    View all
                  </button>
                </div>
                <div className="mt-3 divide-y divide-border/70">
                  {recentOutputs.map((out) => {
                    const st = "status" in out ? deliverableStatusMeta(out.status) :
                      {label: out.releaseStatus !== "unscheduled" ? out.releaseStatus : out.approvalStatus === "waiting_go" ? "Needs approval" : out.approvalStatus.replace("_"," "), cls: "capitalize bg-muted text-muted-foreground"}
                    return (
                      <button
                        key={out.id}
                        type="button"
                        onClick={() => jumpToOutputs({ status: "all", deliverableId: out.id })}
                        className="flex w-full cursor-pointer items-center justify-between gap-3 py-2.5 text-left hover:bg-muted/35"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span className={cn("rounded-full px-2 py-0.5 text-[10px] font-semibold", st.cls)}>
                              {st.label}
                            </span>
                          </div>
                          <p className="mt-0.5 truncate text-[13px] font-medium text-foreground">
                            {out.title}
                          </p>
                        </div>
                        <div className="flex shrink-0 items-center gap-1">
                          {"platform" in out ? <PlatformIcon platform={out.platform} size={16}/> : out.publications.slice(0, 3).map((pub) => (
                            <CampaignChannelIcon key={pub.channel} channel={pub.channel} size={16} />
                          ))}
                        </div>
                      </button>
                    )
                  })}
                </div>
              </section>

              <section className="rounded-2xl border border-border/85 bg-card p-5 shadow-2xs">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-[14.5px] font-semibold text-foreground">
                    Active Workflows
                  </h2>
                  <button
                    type="button"
                    onClick={() => setTab("workflows")}
                    className="cursor-pointer text-[12px] font-medium text-muted-foreground hover:text-foreground"
                  >
                    Manage workflows
                  </button>
                </div>

                <div className="mt-3 space-y-2">
                  {attachedWorkflows.slice(0, 3).map((wf) => (
                    <div
                      key={wf.id}
                      className="flex items-center justify-between gap-2 rounded-xl border border-border/75 bg-background px-3 py-2 text-[12.5px]"
                    >
                      <span className="truncate font-medium text-foreground">{wf.name}</span>
                      <a
                        href={`/${org.slug}?section=workflows&workflow=${wf.id}`}
                        className="inline-flex shrink-0 items-center gap-1 text-[11.5px] font-medium text-muted-foreground hover:text-foreground"
                      >
                        Studio
                        <ArrowUpRightIcon className="size-3" aria-hidden="true" />
                      </a>
                    </div>
                  ))}
                </div>

              </section>
            </div>}
          </div>
        </div>
      )}

      {/* Tab 2: Plan & Gantt */}
      {tab === "gantt" && (
        <CampaignGanttPanel
          detail={detail}
          orgSlug={org.slug}
          onOpenDeliverable={(deliverableId) =>
            jumpToOutputs({ status: "all", channel: "all", deliverableId })
          }
        />
      )}

      {tab==="approvals" && <CampaignApprovals orgSlug={org.slug} campaign={campaign} posts={campaignPosts}
        selection={selection} select={select} go={setTab} notify={notify} edit={post=>setEditor(post.id)}/>}
      {tab==="running" && <CampaignRunningPanel orgSlug={org.slug} campaign={campaign} posts={campaignPosts}
        workflows={workflows} review={id=>{select(id);setTab("approvals");notify(null)}}/>}
      {tab==="analytics" && <div className="min-h-0 flex-1 space-y-4 overflow-auto px-6 pt-4 pb-24">
        <CampaignInsights orgSlug={org.slug} projectId={project.id} campaignId={campaign.id}/>
      </div>}
      {destination && tab==="approvals" && <div role="status" className="fixed bottom-5 left-1/2 z-40 w-max max-w-[90vw] -translate-x-1/2 rounded-xl bg-zinc-900 px-4 py-3 text-xs font-semibold text-white shadow-lg">
        <button onClick={()=>{setTab(destination);notify(null)}}>Review submitted — workflow continuing in Running →</button>
      </div>}
      {tab === "content" && IS_MOCK && (
        <ContentLibraryView key={contentId} orgSlug={org.slug} orgName={org.name}
          campaignGroup={campaign.id} initialSelection={contentId}
          projects={[project]} defaultProjectId={project.id} defaultProjectName={project.name}
          scope={{activeProjectId:null,showAllCompany:true,canSeeAllProjects:true,allowedProjectIds:[project.id]}}
          onEditPost={post=>setEditor(post.id)}/>
      )}
      {tab === "schedule" && !IS_MOCK && (
        <div className="min-h-0 flex-1 overflow-y-auto">
          <CompanyScheduleView org={org} embedded campaignId={campaign.id} projects={[project]} />
        </div>
      )}
      {tab === "outputs" && !IS_MOCK && (
        <CampaignDeliverablesPanel
          org={org}
          orgSlug={org.slug}
          projectId={project.id}
          campaignId={campaign.id}
          detail={detail}
          actorName={actorName}
          statusFilter={outputsStatusFilter}
          onStatusFilterChange={setOutputsStatusFilter}
          channelFilter={outputsChannelFilter}
          onChannelFilterChange={setOutputsChannelFilter}
          selectedId={selectedDeliverableId}
          onSelectId={setSelectedDeliverableId}
          onOpenAssets={onOpenAssets}
          onOpenSchedule={onOpenSchedule}
          onNotice={setNotice}
        />
      )}

      {/* Tab 4: Analytics & Workflows */}
      {tab === "workflows" && (
        <CampaignWorkflowsAnalyticsPanel
          orgSlug={org.slug}
          projectId={project.id}
          campaign={campaign}
          detail={detail}
          healthEval={healthEval}
          workflows={workflows}
          actorName={actorName}
          onOpenDeliverable={(deliverableId) =>
            jumpToOutputs({ status: "all", channel: "all", deliverableId })
          }
          onNotice={setNotice}
        />
      )}

      {/* Goal Add / Edit Modal */}
      {goalModal.open && (
        <GoalModal
          initial={goalModal.editing}
          onClose={() => setGoalModal({ open: false })}
          onSave={(data) => {
            if (goalModal.editing) {
              updateCampaignGoal(org.slug, project.id, campaign.id, goalModal.editing.id, data)
              setNotice(`Updated goal "${data.title}".`)
            } else {
              addCampaignGoal(org.slug, project.id, campaign.id, data)
              setNotice(`Added SMART goal "${data.title}".`)
            }
          }}
        />
      )}

      {/* Quick Run Workflow Modal */}
      {runModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Run Campaign Workflow"
          data-testid="quick-run-workflow-modal"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setRunModalOpen(false)
          }}
        >
          <div className="w-full max-w-[480px] overflow-hidden rounded-2xl border border-border bg-card shadow-2xl">
            <div className="flex items-center justify-between border-b border-border/80 px-5 py-4">
              <div>
                <h2 className="text-[15.5px] font-semibold text-foreground">Run Workflow</h2>
                <p className="mt-0.5 text-[12px] text-muted-foreground">
                  Trigger an attached workflow dry-run to generate a new campaign deliverable.
                </p>
              </div>
              <button
                type="button"
                aria-label="Close run workflow modal"
                onClick={() => setRunModalOpen(false)}
                className="grid size-8 cursor-pointer place-items-center rounded-lg text-muted-foreground hover:bg-muted"
              >
                <XIcon className="size-4" aria-hidden="true" />
              </button>
            </div>
            <div className="space-y-2 px-5 py-4">
              {(attachedWorkflows.length > 0 ? attachedWorkflows : workflows.slice(0, 3)).map((wf) => (
                <button
                  key={wf.id}
                  type="button"
                  data-testid={`quick-run-wf-${wf.id}`}
                  onClick={() => handleQuickRunWorkflow(wf.id)}
                  className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-xl border border-border/80 bg-background px-3.5 py-3 text-left hover:border-foreground/35 hover:bg-muted/35"
                >
                  <div className="min-w-0">
                    <p className="text-[13px] font-semibold text-foreground">{wf.name}</p>
                    <p className="mt-0.5 text-[11.5px] text-muted-foreground">
                      {wf.publishedSteps.length} steps · Channels:{" "}
                      {campaign.channels.slice(0, 2).map((c) => CHANNEL_LABEL[c]).join(", ") || "LinkedIn"}
                    </p>
                  </div>
                  <span className="inline-flex h-7 shrink-0 items-center gap-1 rounded-md bg-foreground px-2.5 text-[11.5px] font-medium text-background">
                    <PlayIcon className="size-3" aria-hidden="true" />
                    Run
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </section>
  )
}
