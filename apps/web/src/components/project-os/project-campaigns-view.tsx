"use client"

import { pendingRequests, useCampaignRuns, waitingForReview } from "@/lib/content-os/campaign-requests"
import { useContentItems } from "@/lib/content-os"
import { getCampaignDetail, getCampaignCrewContributions } from "@/lib/project-os"
import { CampaignAgentAvatar, CAMPAIGN_AGENT_META, CHANNEL_LABEL as channelLabel } from "./campaign-detail-shared"
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuItem, DropdownMenuContent } from "../ui/dropdown-menu"
import * as React from "react"
import {
  ArrowUpRightIcon,
  GlobeIcon,
  ListIcon,
  MegaphoneIcon,
  MessageSquareIcon,
  PlusIcon,
  SquareKanbanIcon,
  WorkflowIcon,
  XIcon,
} from "lucide-react"
import type { Company, EntryProject } from "../../lib/entry-path"
import { clearPinScreenContext, publishPinScreenContext } from "../../lib/pin-widget"
import {
  createProjectCampaign,
  getProjectCampaignsState,
  updateProjectCampaignStatus,
  useProjectCampaignsStore,
  type ProjectCampaign,
  type ProjectCampaignChannel,
  type ProjectCampaignHealth,
  type ProjectCampaignStatus,
} from "../../lib/project-os"
import { cn } from "../../lib/utils"
import { getWorkflowsState, useWorkflowsStore, type WorkflowDefinition } from "../../lib/workflows/index"
import { ConnectorBrandIcon } from "../connectors/connector-brand-icon"
import {
  ListFilterPopover,
  ListPaginationBar,
  ListSearchInput,
  ListSortPopover,
  type ListFilterGroup,
} from "../shell/list-controls"
import { ResizableSplitPane } from "../shell/resizable-split-pane"
import { FloatingStatusToast } from "../ui/floating-status-toast"
import { KanbanBoard, type KanbanColumnDef } from "../ui/kanban-board"
import { CampaignDetailView } from "./campaign-detail-view"

const PAGE_SIZE = 6

const CAMPAIGN_KANBAN_META: ReadonlyArray<{
  id: ProjectCampaignStatus
  label: string
  dotClassName: string
}> = [
  { id: "active", label: "Active", dotClassName: "bg-emerald-500" },
  { id: "draft", label: "Planning", dotClassName: "bg-slate-400" },
  { id: "paused", label: "Paused", dotClassName: "bg-amber-500" },
  { id: "completed", label: "Completed", dotClassName: "bg-sky-500" },
  { id: "archived", label: "Archived", dotClassName: "bg-zinc-400" },
]

const CAMPAIGN_TABS = [{ id: "all" as const, label: "All" }, ...CAMPAIGN_KANBAN_META]
const CAMPAIGN_STATUSES = CAMPAIGN_KANBAN_META.map(column => column.id)

const SORT_OPTIONS = [
  { value: "most_active", label: "Most content" },
  { value: "waiting_go", label: "Pending approvals" },
  { value: "updated", label: "Recent" },
  { value: "name", label: "Name A-Z" },
] as const

const CHANNEL_OPTIONS: ReadonlyArray<{ id: ProjectCampaignChannel; label: string }> = [
  { id: "website", label: "Website" },
  { id: "facebook", label: "Facebook" },
  { id: "linkedin", label: "LinkedIn" },
  { id: "email", label: "Email" },
  { id: "telegram", label: "Telegram" },
]

function ChannelIcon({ channel, size = 20 }: { channel: ProjectCampaignChannel; size?: number }) {
  if (channel === "website") {
    return (
      <span
        className="inline-flex items-center justify-center rounded-md border border-border/80 bg-muted/60 text-foreground/80"
        style={{ width: size, height: size }}
        title="Website"
      >
        <GlobeIcon className="size-3" aria-hidden="true" />
      </span>
    )
  }
  return <ConnectorBrandIcon provider={channel} size={size} className="rounded-md" />
}

function healthBadge(health: ProjectCampaignHealth): { label: string; cls: string } {
  if (health === "on_track") {
    return { label: "On track", cls: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400" }
  }
  if (health === "needs_attention") {
    return { label: "Needs attention", cls: "bg-amber-500/10 text-amber-700 dark:text-amber-400" }
  }
  return { label: "At risk", cls: "bg-danger-soft text-destructive" }
}

function statusBadge(status: ProjectCampaignStatus): { label: string; cls: string } {
  switch (status) {
    case "active":
      return { label: "Active", cls: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400" }
    case "paused":
      return { label: "Paused", cls: "bg-amber-500/10 text-amber-700 dark:text-amber-400" }
    case "archived":
      return { label: "Archived", cls: "bg-muted text-muted-foreground" }
    case "completed":
      return { label: "Completed", cls: "bg-sky-500/10 text-sky-700 dark:text-sky-400" }
    default:
      return { label: "Planning", cls: "bg-muted text-muted-foreground" }
  }
}

function healthDotClass(health: ProjectCampaignHealth): string {
  if (health === "on_track") return "bg-emerald-500"
  if (health === "needs_attention") return "bg-amber-500"
  return "bg-destructive"
}

function processStatusMeta(
  campaignStatus: ProjectCampaignStatus,
  workflowStatus: WorkflowDefinition["status"],
): { label: string; dot: string; badge: string; pulse?: boolean } {
  if (campaignStatus === "archived") return { ...statusBadge("archived"), dot: "bg-zinc-400", badge: "bg-muted text-muted-foreground" }
  if (campaignStatus === "completed") {
    return {
      label: "Completed",
      dot: "bg-sky-500",
      badge: "bg-sky-500/10 text-sky-700 dark:text-sky-400",
    }
  }
  if (campaignStatus === "paused" || workflowStatus === "paused") {
    return {
      label: "Paused",
      dot: "bg-amber-500",
      badge: "bg-amber-500/10 text-amber-700 dark:text-amber-400",
    }
  }
  if (campaignStatus === "active" && workflowStatus === "active") {
    return {
      label: "Running",
      dot: "bg-emerald-500",
      badge: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400",
      pulse: true,
    }
  }
  return {
    label: "Planned",
    dot: "bg-slate-400",
    badge: "bg-muted text-muted-foreground",
  }
}

function ChangeStatus({status,choose}:{status:ProjectCampaignStatus;choose:(value:ProjectCampaignStatus)=>void}){
  const badge=statusBadge(status)
  return <DropdownMenu>
    <DropdownMenuTrigger asChild>
      <button aria-label="Change status" className={cn("inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold",badge.cls)}>● {badge.label} ▾</button>
    </DropdownMenuTrigger>
    <DropdownMenuContent align="end">
      {CAMPAIGN_KANBAN_META.map(col=><DropdownMenuItem key={col.id} disabled={status===col.id}
        data-testid={"campaign-preview-status-"+col.id} onSelect={()=>choose(col.id)}>{col.label}</DropdownMenuItem>)}
    </DropdownMenuContent>
  </DropdownMenu>
}

function CampaignSummary({orgSlug,campaign,workflows}: {
  orgSlug:string
  campaign:ProjectCampaign
  workflows:readonly WorkflowDefinition[]
}) {
  const detail=getCampaignDetail(orgSlug,campaign.projectId,campaign.id)
  const posts=useContentItems(orgSlug,campaign.projectId).filter(p=>p.campaignId===campaign.id)
  const progress=[
    ["Pending approvals",pendingRequests(campaign,posts,useCampaignRuns(orgSlug)).length + posts.filter(waitingForReview).length],
    ["Scheduled",posts.filter(post=>post.releaseStatus==="scheduled").length],
    ["Published",posts.filter(post=>post.releaseStatus==="published").length],
  ] as const
  const attachedWorkflows = workflows.filter((wf) =>
    campaign.attachedWorkflowIds.includes(wf.id),
  )

  return (
        <div className="@container flex min-h-0 flex-1 overflow-y-auto text-[13px] @min-[650px]:overflow-hidden">
          <div className="grid min-h-0 w-full flex-1 @min-[650px]:grid-cols-2">
          <section className="min-h-0 space-y-4 p-5 @min-[650px]:overflow-y-auto @min-[650px]:overscroll-contain">
            <h3 className="text-base font-semibold">Campaign Overview</h3>
            <div><p className="mb-1 font-medium text-muted-foreground">{campaign.timeframe}</p>{campaign.goal}</div>
            <dl className="space-y-3">
              <div><dt className="mb-1 font-semibold">Target audience</dt><dd>{detail?.briefOverride.targetAudience || "Founders, executives and mid-career professionals"}</dd></div>
              <div><dt className="mb-1 font-semibold">Primary offer</dt><dd>{detail?.briefOverride.primaryOffer || "Chapter 1 at workoptional.ai/book"}</dd></div>
              <div><dt className="mb-1 font-semibold">Content sources</dt><dd>Daily 20-Trend Workflow · Scout at 07:00<br/>Book 2 manuscript · Author Desk · Brand Assets</dd></div>
              <div><dt className="mb-2 font-semibold">Target channels</dt><dd className="flex flex-wrap gap-2">{campaign.channels.map(ch=>
                <span key={ch} className="inline-flex items-center gap-1 text-xs"><ChannelIcon channel={ch} size={16}/>{channelLabel[ch]}</span>)}</dd></div>
              <div><dt className="mb-2 font-semibold">Assigned AI crew</dt><dd className="flex flex-wrap gap-1.5">
                {detail && getCampaignCrewContributions(detail).map(({agentId})=>
                  <span key={agentId} className="inline-flex items-center gap-1 rounded-full border py-1 pr-2 pl-1 text-xs"><CampaignAgentAvatar id={agentId} size={21}/>{CAMPAIGN_AGENT_META[agentId].name}</span>)}
              </dd></div>
            </dl>
          </section>
          <section className="min-h-0 space-y-4 bg-muted/35 p-5 @min-[650px]:overflow-y-auto @min-[650px]:overscroll-contain @min-[650px]:border-l">
            <h3 className="text-base font-semibold">Goals &amp; Progress</h3>
            {detail?.goals.map(goal=><div key={goal.id}>
              <div className="mb-1.5 flex items-start justify-between gap-2 text-xs">
                <span className="font-medium">{goal.title}</span>
                <span className="shrink-0 tabular-nums">{goal.current} / {goal.target} {goal.unit}</span>
              </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-zinc-200">
                <div className="h-full rounded-full bg-primary" style={{width:Math.min(100,goal.current*100/Math.max(1,goal.target))+"%"}}/>
              </div>
            </div>)}
            <div className="space-y-1.5">{progress.map(([label,count])=>
              <div className="flex items-center justify-between rounded-lg border bg-card p-2 text-xs" key={label}>{label}<strong>{count}</strong></div>)}</div>
            <div data-testid="campaign-quick-preview-processes" className="space-y-2">
              <h4 className="font-semibold">Active workflows ({attachedWorkflows.length})</h4>
              {attachedWorkflows.map(wf=>{
                const proc=processStatusMeta(campaign.status,wf.status)
                return <div key={wf.id} className="flex items-center justify-between gap-2 text-xs">
                  <a href={`/${orgSlug}?section=workflows&workflow=${wf.id}`} className="hover:underline">{wf.name} ↗</a><span className={cn("inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-1 text-[11px]",proc.badge)}>
                    <span className={cn("size-1.5 rounded-full",proc.dot)}/>{proc.label}
                  </span>
                </div>
              })}
            </div>
          </section>
        </div></div>
  )
}

function CampaignQuickPreviewModal({
  orgSlug,
  campaign,
  workflows,
  onStatusChange,
  onOpenDetail,
  onClose,
}: {
  orgSlug:string
  campaign: ProjectCampaign
  workflows: readonly WorkflowDefinition[]
  onStatusChange: (nextStatus: ProjectCampaignStatus) => void
  onOpenDetail: () => void
  onClose: () => void
}) {
  const openedAtRef = React.useRef(0)

  React.useEffect(() => {
    openedAtRef.current = Date.now()
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented) onClose()
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [onClose])

  const health = healthBadge(campaign.health)
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && Date.now() - openedAtRef.current > 250) {
          onClose()
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={campaign.name}
        data-testid="campaign-quick-preview-modal"
        className="flex h-[min(86dvh,760px)] w-full max-w-[840px] flex-col overflow-hidden rounded-2xl border border-border-strong/75 bg-card shadow-2xl"
      >
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-border/75 px-5 py-3.5">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <ChangeStatus status={campaign.status} choose={onStatusChange}/>
              <span className={cn("rounded-full px-2 py-0.5 text-[10.5px] font-semibold", health.cls)}>
                {health.label}
              </span>
            </div>
            <h2 className="mt-1.5 text-lg leading-snug font-semibold tracking-tight text-foreground">
              {campaign.name}
            </h2>
          </div>
          <button
            type="button"
            aria-label="Close campaign preview"
            data-testid="campaign-quick-preview-close"
            onClick={onClose}
            className="grid size-7 shrink-0 cursor-pointer place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <XIcon className="size-4" strokeWidth={1.8} aria-hidden="true" />
          </button>
        </div>

        <CampaignSummary orgSlug={orgSlug} campaign={campaign} workflows={workflows}/>
        <div className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t bg-muted/25 px-5 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-8 cursor-pointer items-center rounded-lg px-3 text-[12px] font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            Close
          </button>
          <button
            type="button"
            data-testid="campaign-quick-preview-open-detail"
            onClick={onOpenDetail}
            className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg bg-primary px-3.5 text-[12px] font-semibold text-primary-foreground shadow-2xs hover:bg-primary/90"
          >
            Open Campaign Detail
            <ArrowUpRightIcon className="size-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  )
}

export function CreateProjectCampaignModal({
  orgSlug,
  projectId,
  projectName,
  workflows,
  initialStatus = "active",
  onClose,
  onCreated,
}: {
  orgSlug: string
  projectId: string
  projectName: string
  workflows: readonly WorkflowDefinition[]
  initialStatus?: ProjectCampaignStatus
  onClose: () => void
  onCreated: (campaign: ProjectCampaign) => void
}) {
  const [name, setName] = React.useState("")
  const [goal, setGoal] = React.useState("")
  const [timeframe, setTimeframe] = React.useState("Q1 2027")
  const [channels, setChannels] = React.useState<ProjectCampaignChannel[]>(["website", "facebook"])
  const [workflowIds, setWorkflowIds] = React.useState<string[]>(() =>
    workflows.slice(0, 2).map((w) => w.id),
  )
  const [error, setError] = React.useState<string | null>(null)

  const toggleChannel = (ch: ProjectCampaignChannel) => {
    setChannels((prev) => (prev.includes(ch) ? prev.filter((c) => c !== ch) : [...prev, ch]))
  }

  const toggleWf = (id: string) => {
    setWorkflowIds((prev) => (prev.includes(id) ? prev.filter((w) => w !== id) : [...prev, id]))
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!name.trim() || !goal.trim()) {
      setError("Enter both a campaign name and goal.")
      return
    }
    const created = createProjectCampaign(orgSlug, projectId, {
      name: name.trim(),
      goal: goal.trim(),
      timeframe: timeframe.trim() || "Q1 2027",
      status: initialStatus,
      health: "on_track",
      deliverablesReady: 0,
      deliverablesTotal: Math.max(4, workflowIds.length * 4),
      waitingGoCount: 0,
      channels,
      attachedWorkflowIds: workflowIds,
    })
    onCreated(created)
    onClose()
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="New Campaign"
      data-testid="new-campaign-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <form
        onSubmit={handleSubmit}
        className="flex max-h-[88vh] w-full max-w-[620px] flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-2xl"
      >
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-border/80 px-5 py-4">
          <div className="min-w-0">
            <h2 className="text-[16px] font-semibold tracking-[-0.01em] text-foreground">
              New Campaign
            </h2>
            <p className="mt-0.5 text-[12.5px] text-muted-foreground">
              Launch a workflow-powered campaign inside {projectName}.
            </p>
          </div>
          <button
            type="button"
            aria-label="Close New Campaign"
            onClick={onClose}
            className="grid size-8 shrink-0 cursor-pointer place-items-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <XIcon className="size-4" />
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {error && (
            <div role="alert" className="rounded-lg border border-destructive/30 bg-danger-soft/60 px-3 py-2 text-[12.5px] text-destructive">
              {error}
            </div>
          )}

          <div>
            <label htmlFor="camp-name" className="block text-[12px] font-medium text-foreground">
              Campaign name
            </label>
            <input
              id="camp-name"
              data-testid="new-campaign-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Chapter 1 Reader Launch Wave"
              className="mt-1 h-9 w-full rounded-lg border border-border-strong bg-background px-3 text-[13px] text-foreground placeholder:text-muted-foreground focus:border-foreground/50 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label htmlFor="camp-goal" className="block text-[12px] font-medium text-foreground">
                Campaign goal
              </label>
              <input
                id="camp-goal"
                data-testid="new-campaign-goal"
                type="text"
                value={goal}
                onChange={(e) => setGoal(e.target.value)}
                placeholder="Drive Chapter 1 signups and Book 2 pre-orders"
                className="mt-1 h-9 w-full rounded-lg border border-border-strong bg-background px-3 text-[13px] text-foreground placeholder:text-muted-foreground focus:border-foreground/50 focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="camp-timeframe" className="block text-[12px] font-medium text-foreground">
                Timeframe
              </label>
              <input
                id="camp-timeframe"
                type="text"
                value={timeframe}
                onChange={(e) => setTimeframe(e.target.value)}
                className="mt-1 h-9 w-full rounded-lg border border-border-strong bg-background px-3 text-[13px] text-foreground focus:border-foreground/50 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <div className="text-[12px] font-medium text-foreground">Channels</div>
            <div className="mt-1.5 flex flex-wrap gap-2">
              {CHANNEL_OPTIONS.map((ch) => {
                const selected = channels.includes(ch.id)
                return (
                  <button
                    key={ch.id}
                    type="button"
                    onClick={() => toggleChannel(ch.id)}
                    className={cn(
                      "inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[12px] font-medium transition-colors",
                      selected
                        ? "border-foreground/40 bg-foreground/5 text-foreground"
                        : "border-border bg-background text-muted-foreground hover:text-foreground",
                    )}
                  >
                    <ChannelIcon channel={ch.id} size={18} />
                    <span>{ch.label}</span>
                  </button>
                )
              })}
            </div>
          </div>

          <div className="space-y-2">
            <h3 className="text-sm font-medium">Campaign workflows</h3>
            {workflows.filter(wf=>workflowIds.includes(wf.id)).map(wf=>
              <div className="flex items-center gap-2 rounded-lg border px-3 py-2 text-xs" key={wf.id}>
                <span className="flex-1">{wf.name}</span>
                <button type="button" aria-label={"Remove "+wf.name} onClick={()=>toggleWf(wf.id)}><XIcon size={14}/></button>
              </div>)}
            <DropdownMenu>
              <DropdownMenuTrigger asChild><button type="button" disabled={workflowIds.length===workflows.length} className="rounded-lg border px-3 py-2 text-xs font-medium">+ Attach workflow</button></DropdownMenuTrigger>
              <DropdownMenuContent className="max-h-64 max-w-[85vw] overflow-y-auto">
                {workflows.filter(wf=>!workflowIds.includes(wf.id)).map(wf=>
                  <DropdownMenuItem key={wf.id} onSelect={()=>toggleWf(wf.id)}>{wf.name}</DropdownMenuItem>)}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>

        <div className="flex shrink-0 items-center justify-end gap-2 border-t border-border/80 bg-muted/30 px-5 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-9 cursor-pointer items-center rounded-lg border border-border-strong bg-background px-3.5 text-[13px] font-medium text-foreground hover:bg-muted"
          >
            Cancel
          </button>
          <button
            type="submit"
            data-testid="new-campaign-submit-btn"
            className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg bg-primary px-4 text-[13px] font-medium text-primary-foreground hover:bg-primary/90"
          >
            <PlusIcon className="size-3.5" aria-hidden="true" />
            Create Campaign
          </button>
        </div>
      </form>
    </div>
  )
}

export function ProjectCampaignsView({
  org,
  project,
  onOpenSchedule,
  onOpenAssets,
  onOpenHome,
  initialSelectedId,
  initialOpenCampaignId,
  initialView = "board",
  initialPreviewCampaignId = null,
  initialModalOpen = false,
}: {
  org: Company
  project: EntryProject
  onOpenApprovals?: () => void
  onOpenSchedule?: () => void
  onOpenAssets?: () => void
  onOpenHome?: () => void
  initialSelectedId?: string
  initialOpenCampaignId?: string | null
  initialView?: "board" | "list"
  initialPreviewCampaignId?: string | null
  initialModalOpen?: boolean
}) {
  const rawCampaigns = useProjectCampaignsStore(org.slug, project.id)
  const sourceCampaigns =
    rawCampaigns.campaigns.length > 0
      ? rawCampaigns
      : getProjectCampaignsState(org.slug, project.id)

  const posts = useContentItems(org.slug,project.id,project.name)
  const runs = useCampaignRuns(org.slug)
  const campaignsState = React.useMemo(()=>org.slug!=="workoptional-ai"?sourceCampaigns:{
    ...sourceCampaigns,
    campaigns:sourceCampaigns.campaigns.map(c=>{
      const outputs=posts.filter(p=>p.campaignId===c.id)
      return {...c,deliverablesReady:outputs.length,deliverablesTotal:Math.max(c.deliverablesTotal,outputs.length),
        waitingGoCount:pendingRequests(c,outputs,runs).length + outputs.filter(waitingForReview).length}
    })
  },[org.slug,sourceCampaigns,posts,runs])
  const rawWorkflows = useWorkflowsStore(org.slug)
  const workflows =
    rawWorkflows.workflows.length > 0
      ? rawWorkflows.workflows
      : getWorkflowsState(org.slug).workflows

  const [query, setQuery] = React.useState("")
  const [channelFilters, setChannelFilters] = React.useState<ProjectCampaignChannel[]>([])
  const [statusFilters, setStatusFilters] = React.useState<ProjectCampaignStatus[]>([])
  const [sortBy, setSortBy] = React.useState("most_active")
  const [visibleLimit, setVisibleLimit] = React.useState(PAGE_SIZE)
  const [selectedId, setSelectedId] = React.useState<string | null>(initialSelectedId ?? null)
  const [openCampaignId, setOpenCampaignId] = React.useState<string | null>(() => {
    if (initialOpenCampaignId) return initialOpenCampaignId
    if (typeof window !== "undefined") {
      const m = /^#campaigns\/([^/?#]+)/.exec(window.location.hash)
      if (m?.[1]) return decodeURIComponent(m[1])
    }
    return null
  })
  const [view, setView] = React.useState<"board" | "list">(initialView)
  const [previewCampaignId, setPreviewCampaignId] = React.useState<string | null>(
    initialPreviewCampaignId,
  )
  const [createInitialStatus, setCreateInitialStatus] =
    React.useState<ProjectCampaignStatus>("active")
  const [createOpen, setCreateOpen] = React.useState(initialModalOpen)
  const [notice, setNotice] = React.useState<string | null>(null)

  React.useEffect(() => {
    const onHash = () => {
      const m = /^#campaigns\/([^/?#]+)/.exec(window.location.hash)
      setOpenCampaignId(m?.[1] ? decodeURIComponent(m[1]) : null)
    }
    window.addEventListener("hashchange", onHash)
    return () => window.removeEventListener("hashchange", onHash)
  }, [])

  const [startTab,startAt]=React.useState<"overview"|"schedule"|"approvals">("overview")
  const openCampaign = React.useCallback((id: string, tab:"overview"|"schedule"|"approvals"="overview") => {
    startAt(tab)
    setSelectedId(id)
    setOpenCampaignId(id)
    if (typeof window !== "undefined") {
      const nextHash = `#campaigns/${encodeURIComponent(id)}`
      if (window.location.hash !== nextHash) {
        window.history.pushState(null, "", nextHash)
      }
    }
  }, [])

  const closeCampaign = React.useCallback(() => {
    setOpenCampaignId(null)
    if (typeof window !== "undefined" && window.location.hash.startsWith("#campaigns/")) {
      window.history.pushState(null, "", "#campaigns")
    }
  }, [])

  const toggleChannelFilter = React.useCallback((channel: ProjectCampaignChannel) => {
    setChannelFilters((prev) =>
      prev.includes(channel) ? prev.filter((item) => item !== channel) : [...prev, channel],
    )
    setVisibleLimit(PAGE_SIZE)
  }, [])

  const toggleStatusFilter = React.useCallback((status: ProjectCampaignStatus) => {
    setStatusFilters((prev) =>
      prev.includes(status) ? prev.filter((item) => item !== status) : [...prev, status],
    )
    setVisibleLimit(PAGE_SIZE)
  }, [])

  const resetCampaignFilters = React.useCallback(() => {
    setChannelFilters([])
    setStatusFilters([])
    setQuery("")
    setVisibleLimit(PAGE_SIZE)
  }, [])

  const channelCounts = React.useMemo(() => {
    const counts: Record<ProjectCampaignChannel, number> = {
      website: 0,
      facebook: 0,
      linkedin: 0,
      email: 0,
      telegram: 0,
    }
    for (const campaign of campaignsState.campaigns) {
      for (const channel of campaign.channels) counts[channel] += 1
    }
    return counts
  }, [campaignsState.campaigns])

  const statusCounts = React.useMemo(() => {
    const counts: Record<ProjectCampaignStatus, number> = {
      active: 0,
      draft: 0,
      paused: 0,
      completed: 0,
      archived: 0,
    }
    for (const campaign of campaignsState.campaigns) counts[campaign.status] += 1
    return counts
  }, [campaignsState.campaigns])

  const campaignFilterGroups = React.useMemo<ListFilterGroup[]>(
    () => [
      {
        id: "channel",
        label: "Channel",
        value: "all",
        multi: true,
        selectedValues: channelFilters,
        onToggleValue: (value) => toggleChannelFilter(value as ProjectCampaignChannel),
        onClearGroup: () => {
          setChannelFilters([])
          setVisibleLimit(PAGE_SIZE)
        },
        options: CHANNEL_OPTIONS.map((channel) => ({
          value: channel.id,
          label: channel.label,
          count: channelCounts[channel.id],
          icon: <ChannelIcon channel={channel.id} size={16} />,
        })),
      },
      {
        id: "status",
        label: "Status",
        value: "all",
        multi: true,
        selectedValues: statusFilters,
        onToggleValue: (value) => toggleStatusFilter(value as ProjectCampaignStatus),
        onClearGroup: () => {
          setStatusFilters([])
          setVisibleLimit(PAGE_SIZE)
        },
        options: CAMPAIGN_STATUSES.map((status) => ({
          value: status,
          label: statusBadge(status).label,
          count: statusCounts[status],
        })),
      },
    ],
    [channelFilters, statusFilters, channelCounts, statusCounts, toggleChannelFilter, toggleStatusFilter],
  )

  const activeCampaignFilterCount = channelFilters.length + statusFilters.length

  const filtered = React.useMemo(() => {
    const q = query.trim().toLowerCase()
    const list = campaignsState.campaigns.filter((c) => {
      if (statusFilters.length > 0 && !statusFilters.includes(c.status)) return false
      if (channelFilters.length > 0 && !c.channels.some((ch) => channelFilters.includes(ch))) return false
      if (!q) return true
      return `${c.name} ${c.goal} ${c.timeframe} ${c.ownerName}`.toLowerCase().includes(q)
    })
    list.sort((a, b) => {
      if (sortBy === "most_active") {
        const scoreA = a.deliverablesReady + a.waitingGoCount
        const scoreB = b.deliverablesReady + b.waitingGoCount
        if (scoreB !== scoreA) return scoreB - scoreA
        return Date.parse(b.updatedAt) - Date.parse(a.updatedAt)
      }
      if (sortBy === "waiting_go") return b.waitingGoCount - a.waitingGoCount || a.name.localeCompare(b.name)
      if (sortBy === "name") return a.name.localeCompare(b.name)
      return Date.parse(b.updatedAt) - Date.parse(a.updatedAt)
    })
    return list
  }, [campaignsState.campaigns, query, statusFilters, channelFilters, sortBy])

  const visible = filtered.slice(0, visibleLimit)
  const selected = React.useMemo(() => {
    if (selectedId) {
      const found = filtered.find((c) => c.id === selectedId)
      if (found) return found
    }
    return filtered[0] ?? null
  }, [filtered, selectedId])

  const activeCount = campaignsState.campaigns.filter((c) => c.status === "active").length
  const totalWaitingGo = campaignsState.campaigns.reduce((acc, c) => acc + c.waitingGoCount, 0)

  React.useEffect(() => {
    if (openCampaignId) return
    publishPinScreenContext({
      section: `Project Campaigns · ${project.name}`,
      entityId: selected?.id,
      entityTitle: selected?.name,
      summary: selected
        ? `${selected.name} (${selected.deliverablesReady}/${selected.deliverablesTotal} deliverables ready · ${selected.attachedWorkflowIds.length} workflows · ${selected.waitingGoCount} pending).`
        : `${activeCount} active campaigns · ${totalWaitingGo} pending approvals.`,
      highlights: selected
        ? [
            `${selected.deliverablesReady}/${selected.deliverablesTotal} deliverables`,
            `${selected.attachedWorkflowIds.length} attached workflows`,
            `${selected.waitingGoCount} pending`,
          ]
        : [`${activeCount} active campaigns`],
    })
    return () => clearPinScreenContext()
  }, [activeCount, openCampaignId, project.name, selected, totalWaitingGo])

  const handleStatusChange = (campaign: ProjectCampaign, status: ProjectCampaignStatus) => {
    updateProjectCampaignStatus(org.slug, project.id, campaign.id, status)
    setNotice(`Updated "${campaign.name}" status to ${statusBadge(status).label}.`)
  }

  const handleMoveCampaignCard = (campaignId: string, toColumnId: string) => {
    const nextStatus = toColumnId as ProjectCampaignStatus
    const camp = campaignsState.campaigns.find((entry) => entry.id === campaignId)
    if (!camp || camp.status === nextStatus) return
    const updated = updateProjectCampaignStatus(org.slug, project.id, campaignId, nextStatus)
    if (updated) {
      setNotice(`Moved "${camp.name}" to ${statusBadge(nextStatus).label}.`)
    }
  }

  const previewCampaign = React.useMemo(
    () =>
      previewCampaignId
        ? (campaignsState.campaigns.find((entry) => entry.id === previewCampaignId) ?? null)
        : null,
    [campaignsState.campaigns, previewCampaignId],
  )

  const kanbanColumns = React.useMemo<KanbanColumnDef[]>(
    () =>
      CAMPAIGN_KANBAN_META.filter(col => !statusFilters.length || statusFilters.includes(col.id)).map((col) => ({
        id: col.id,
        label: col.label,
        dotClassName: col.dotClassName,
        onAdd:
          col.id === "draft"
            ? () => {
                setCreateInitialStatus("draft")
                setCreateOpen(true)
              }
            : undefined,
        addLabel: col.id === "draft" ? "Add campaign to Planning" : undefined,
      })),
    [statusFilters],
  )

  const renderKanbanCard = (camp: ProjectCampaign) => {
    const pct =
      camp.deliverablesTotal > 0
        ? Math.min(100, Math.round((camp.deliverablesReady / camp.deliverablesTotal) * 100))
        : 0
    const attachedCount = camp.attachedWorkflowIds.length
    const runningCount =
      camp.status === "active"
        ? workflows.filter(
            (wf) => camp.attachedWorkflowIds.includes(wf.id) && wf.status === "active",
          ).length
        : 0

    return (
      <div
        data-testid={`campaign-card-${camp.id}`}
        className="rounded-2xl border border-border/75 bg-card p-4 shadow-sm transition hover:border-rose-200 hover:shadow-md"
      >
        <div className="flex items-center justify-between gap-2 text-[10.5px] text-muted-foreground">
          <span className="inline-flex min-w-0 items-center gap-1.5 font-medium">
            <span
              className={cn("size-1.5 shrink-0 rounded-full", healthDotClass(camp.health))}
              aria-hidden="true"
            />
            <span className="truncate">{camp.timeframe}</span>
          </span>
          {camp.waitingGoCount > 0 ? (
            <span className="shrink-0 rounded-full bg-amber-500/12 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700 tabular-nums dark:text-amber-400">
              {camp.waitingGoCount} GO
            </span>
          ) : null}
        </div>

        <div className="mt-3 line-clamp-3 text-[14px] leading-snug font-semibold text-foreground">
          {camp.name}
        </div>
        <div className="mt-2 flex flex-wrap gap-1 text-[10px] font-semibold">
          <span className={cn("rounded-full px-2 py-0.5",statusBadge(camp.status).cls)}>{statusBadge(camp.status).label}</span>
          <span className={cn("rounded-full px-2 py-0.5",healthBadge(camp.health).cls)}>{healthBadge(camp.health).label}</span>
        </div>

        <div className="mt-2.5 flex items-center gap-2">
          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
            <div className="h-full rounded-full bg-primary" style={{ width: `${pct}%` }} />
          </div>
          <span className="shrink-0 text-[10.5px] font-medium text-muted-foreground tabular-nums">
            {camp.deliverablesReady}/{camp.deliverablesTotal}
          </span>
        </div>

        <div className="mt-2.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1">
            {camp.channels.slice(0, 4).map((ch) => (
              <ChannelIcon key={ch} channel={ch} size={18} />
            ))}
          </div>
          <span className="truncate text-[10.5px] text-muted-foreground tabular-nums">
            {runningCount > 0
              ? `${runningCount} running`
              : `${attachedCount} ${attachedCount === 1 ? "process" : "processes"}`}
          </span>
        </div>

        <div className="mt-2.5 flex items-center justify-between gap-1.5 border-t border-border/60 pt-2">
          <button
            type="button"
            data-testid={`preview-campaign-card-${camp.id}`}
            onClick={() => setPreviewCampaignId(camp.id)}
            className="inline-flex h-6 cursor-pointer items-center rounded-md px-1.5 text-[11px] font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            Preview
          </button>
          <button
            type="button"
            data-testid={`open-campaign-card-${camp.id}`}
            onClick={() => openCampaign(camp.id)}
            className="inline-flex h-6 cursor-pointer items-center gap-1 rounded-md border border-border-strong/75 bg-card px-2 text-[11px] font-semibold text-foreground hover:bg-muted"
          >
            Open
            <ArrowUpRightIcon className="size-3" aria-hidden="true" />
          </button>
        </div>
      </div>
    )
  }

  if (openCampaignId) {
    return (
      <CampaignDetailView
        org={org}
        project={project}
        campaignId={openCampaignId}
        initialTab={startTab}
        onBack={closeCampaign}
        onOpenAssets={onOpenAssets}
        onOpenSchedule={onOpenSchedule}
        onOpenHome={onOpenHome}
      />
    )
  }

  return (
    <section
      aria-labelledby="project-campaigns-heading"
      data-testid="project-campaigns"
      className="flex h-full min-h-0 w-full flex-col overflow-hidden bg-muted/35"
    >
      {/* Full-width flush white Buffer header */}
      <header className="w-full shrink-0 border-b border-border bg-card px-4 sm:px-6 pt-3 pb-0">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <span className="grid size-7 shrink-0 place-items-center rounded-lg border border-border/80 bg-muted/45 text-foreground/75">
              <MegaphoneIcon className="size-4" strokeWidth={1.75} aria-hidden="true" />
            </span>
            <h1
              id="project-campaigns-heading"
              className="text-[18px] font-semibold tracking-tight text-foreground"
            >
              Campaigns
            </h1>
            <span
              data-testid="campaigns-count-pill"
              aria-label={`${campaignsState.campaigns.length} campaigns`}
              className="rounded-full bg-muted px-2 py-0.5 text-[11.5px] font-medium text-muted-foreground tabular-nums"
            >
              {campaignsState.campaigns.length}
            </span>
            <span className="inline-flex items-center rounded-full border border-border-strong/80 bg-muted/60 px-2.5 py-0.5 text-[11.5px] font-medium text-foreground/85">
              Scope: {project.name}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div
              role="group"
              aria-label="Campaigns view"
              className="inline-flex h-8 items-center rounded-lg border border-border-strong/70 bg-muted/40 p-0.5"
            >
              <button
                type="button"
                data-testid="campaigns-view-board"
                aria-pressed={view === "board"}
                onClick={() => setView("board")}
                className={cn(
                  "inline-flex h-7 cursor-pointer items-center gap-1 rounded-md px-2 text-[11.5px] font-medium transition-colors",
                  view === "board"
                    ? "bg-card text-foreground shadow-2xs"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <SquareKanbanIcon className="size-3.5" strokeWidth={1.8} aria-hidden="true" />
                Board
              </button>
              <button
                type="button"
                data-testid="campaigns-view-list"
                aria-pressed={view === "list"}
                onClick={() => setView("list")}
                className={cn(
                  "inline-flex h-7 cursor-pointer items-center gap-1 rounded-md px-2 text-[11.5px] font-medium transition-colors",
                  view === "list"
                    ? "bg-card text-foreground shadow-2xs"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <ListIcon className="size-3.5" strokeWidth={1.8} aria-hidden="true" />
                List
              </button>
            </div>
            <button
              type="button"
              data-testid="campaigns-new-from-chat-btn"
              onClick={onOpenHome}
              className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-border-strong/80 bg-background px-3 text-[12.5px] font-medium text-foreground shadow-2xs hover:bg-muted"
            >
              <MessageSquareIcon className="size-3.5 text-muted-foreground" aria-hidden="true" />
              New from Chat
            </button>
            <button
              type="button"
              data-testid="campaigns-new-btn"
              onClick={() => {
                setCreateInitialStatus("active")
                setCreateOpen(true)
              }}
              className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg bg-primary px-3 text-[12.5px] font-medium text-primary-foreground shadow-2xs hover:bg-primary/90"
            >
              <PlusIcon className="size-3.5" aria-hidden="true" />
              New campaign
            </button>
          </div>
        </div>

        {/* Row 2: underline status tabs + compact Search | Filter | Sort controls */}
        <div className="mt-2 flex flex-col flex-wrap gap-2 lg:flex-row lg:items-end lg:justify-between">
          <div role="tablist" aria-label="Campaign status" className="flex min-w-0 max-w-full items-center gap-4 overflow-x-auto">
            {CAMPAIGN_TABS.map((tab) => {
              const active =
                tab.id === "all"
                  ? statusFilters.length === 0
                  : statusFilters.length === 1 && statusFilters[0] === tab.id
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  data-testid={`campaigns-tab-${tab.id}`}
                  aria-selected={active}
                  onClick={() => {
                    setStatusFilters(tab.id === "all" ? [] : [tab.id as ProjectCampaignStatus])
                    setVisibleLimit(PAGE_SIZE)
                  }}
                  className={cn(
                    "h-10 cursor-pointer border-b-2 bg-transparent px-0.5 text-[13px] font-semibold transition-colors outline-none focus-visible:border-primary",
                    active
                      ? "border-primary text-foreground"
                      : "border-transparent text-muted-foreground hover:text-foreground",
                  )}
                >
                  {tab.label}
                </button>
              )
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2 pb-2 lg:justify-end">
            <ListSearchInput
              ariaLabel="Search project campaigns"
              testId="project-campaigns-search"
              value={query}
              onChange={(v) => {
                setQuery(v)
                setVisibleLimit(PAGE_SIZE)
              }}
              placeholder="Search campaigns…"
              className="min-w-[180px] flex-1 sm:w-52 sm:flex-none"
            />
            <div data-testid="project-campaigns-status-filter" className="inline-flex shrink-0">
              <ListFilterPopover
                groups={campaignFilterGroups}
                onChange={() => {}}
                onReset={resetCampaignFilters}
                onClearAll={resetCampaignFilters}
                activeCount={activeCampaignFilterCount}
                align="right"
                testId="project-campaigns-filter-popover"
              />
            </div>
            <div data-testid="project-campaigns-sort" className="inline-flex shrink-0">
              <ListSortPopover
                value={sortBy}
                options={SORT_OPTIONS}
                onChange={(v) => setSortBy(v)}
                align="right"
                testId="project-campaigns-sort-popover"
              />
            </div>
          </div>
        </div>

        <FloatingStatusToast
          message={notice}
          onDismiss={() => setNotice(null)}
          testId="project-campaigns-notice"
        />
      </header>

      {/* Board (Kanban) or List (Master-Detail ResizableSplitPane) */}
      <div
        className={cn(
          "min-h-0 flex-1 px-4 py-4 sm:px-6",
          view === "board" ? "overflow-y-auto" : "overflow-hidden",
        )}
      >
        {view === "board" ? (
          filtered.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border bg-card p-8 text-center text-[13px] text-muted-foreground">
              No campaigns match your current filter.
            </div>
          ) : (
            <KanbanBoard
              testId="campaigns-kanban"
              columns={kanbanColumns}
              cards={filtered.map((camp) => ({
                id: camp.id,
                columnId: camp.status,
                content: renderKanbanCard(camp),
              }))}
              onMoveCard={handleMoveCampaignCard}
              onCardDoubleClick={(cardId) => setPreviewCampaignId(cardId)}
              cardTitleHint="Double-click for quick preview"
              className="min-h-0 flex-1"
            />
          )
        ) : (
        <ResizableSplitPane
          storageKey="rr.projectCampaigns.split.v1"
          defaultLeftPercent={44}
          minLeftPx={320}
          minRightPx={420}
          left={
            <div className="flex w-full flex-col gap-2.5 pb-6">
              {visible.length === 0 ? (
                <div className="rounded-xl border border-dashed border-border bg-card p-6 text-center text-[13px] text-muted-foreground">
                  No campaigns match your current filter.
                </div>
              ) : (
                <div className="space-y-2.5" data-testid="project-campaigns-list">
                  {visible.map((camp) => {
                    const active = selected?.id === camp.id
                    const health = healthBadge(camp.health)
                    const status = statusBadge(camp.status)
                    const pct =
                      camp.deliverablesTotal > 0
                        ? Math.min(100, Math.round((camp.deliverablesReady / camp.deliverablesTotal) * 100))
                        : 0

                    return (
                      <div
                        key={camp.id}
                        role="button"
                        tabIndex={0}
                        data-testid={`campaign-card-${camp.id}`}
                        onClick={() => setSelectedId(camp.id)}
                        onDoubleClick={() => openCampaign(camp.id)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault()
                            setSelectedId(camp.id)
                          }
                        }}
                        className={cn(
                          "cursor-pointer rounded-2xl border p-5 shadow-sm transition hover:shadow-md outline-none focus-visible:ring-2 focus-visible:ring-primary/40",
                          active
                            ? "border-foreground/35 bg-card shadow-2xs ring-1 ring-foreground/10"
                            : "border-border/80 bg-card/90 hover:border-border-strong hover:bg-card",
                        )}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className={cn("rounded-full px-2 py-0.5 text-[10.5px] font-semibold", health.cls)}>
                              {health.label}
                            </span>
                            <span className={cn("rounded-full px-2 py-0.5 text-[10.5px] font-medium", status.cls)}>
                              {status.label}
                            </span>
                            <span className="text-[11.5px] text-muted-foreground">{camp.timeframe}</span>
                          </div>
                          {camp.waitingGoCount > 0 && (
                            <button
                              type="button"
                              data-testid={`campaign-waiting-go-${camp.id}`}
                              onClick={(e) => {
                                e.stopPropagation()
                                openCampaign(camp.id,"approvals")
                              }}
                              className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-semibold text-amber-800 hover:bg-amber-500/25 dark:text-amber-300"
                            >
                              {camp.waitingGoCount} pending
                            </button>
                          )}
                        </div>

                        <h2 className="mt-2 text-[14px] font-semibold text-foreground">{camp.name}</h2>
                        <p className="mt-1 line-clamp-2 text-[12px] leading-relaxed text-muted-foreground">
                          {camp.goal}
                        </p>

                        {/* Deliverables progress */}
                        <div className="mt-3">
                          <div className="flex items-center justify-between text-[11.5px]">
                            <span className="font-medium text-foreground/85 tabular-nums">
                              {camp.deliverablesReady}/{camp.deliverablesTotal} deliverables ready
                            </span>
                            <span className="text-muted-foreground tabular-nums">{pct}%</span>
                          </div>
                          <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-muted">
                            <div
                              className="h-full rounded-full bg-foreground transition-all"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>

                        {/* Channels + Workflows footer */}
                        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-2.5">
                          <div className="flex items-center gap-1.5">
                            {camp.channels.map((ch) => (
                              <ChannelIcon key={ch} channel={ch} size={20} />
                            ))}
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="inline-flex items-center gap-1 text-[11.5px] font-medium text-muted-foreground tabular-nums">
                              <WorkflowIcon className="size-3.5" aria-hidden="true" />
                              {camp.attachedWorkflowIds.length}{" "}
                              {camp.attachedWorkflowIds.length === 1 ? "workflow" : "workflows"}
                            </span>
                            <button className="rounded-lg border px-2 py-1 text-xs" data-testid={`preview-campaign-card-${camp.id}`} onClick={e=>{e.stopPropagation();setPreviewCampaignId(camp.id)}}>Preview</button>
                            <button
                              type="button"
                              data-testid={`open-campaign-card-${camp.id}`}
                              onClick={(e) => {
                                e.stopPropagation()
                                openCampaign(camp.id)
                              }}
                              className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-md border border-border-strong bg-background px-2 text-[11.5px] font-medium text-foreground hover:bg-muted"
                            >
                              Open Campaign
                              <ArrowUpRightIcon className="size-3" aria-hidden="true" />
                            </button>
                          </div>
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}

              <ListPaginationBar
                shown={visible.length}
                total={filtered.length}
                pageSize={PAGE_SIZE}
                itemLabel="campaigns"
                onLoadMore={() => setVisibleLimit((n) => n + PAGE_SIZE)}
              />
            </div>
          }
          right={
            <div className="w-full pb-6" data-testid="project-campaign-inspector">
              {!selected ? (
                <div className="rounded-2xl border border-dashed border-border bg-card p-8 text-center text-[13px] text-muted-foreground">
                  Select a campaign to inspect deliverables and attached workflows.
                </div>
              ) : (
                <article className="overflow-hidden rounded-2xl border bg-card shadow-sm">
                  <header className="space-y-3 border-b p-5">
                    <div className="flex flex-wrap items-center gap-2">
                      <ChangeStatus status={selected.status} choose={status=>handleStatusChange(selected,status)}/>
                      <span className={cn("rounded-full px-2 py-1 text-xs font-medium",healthBadge(selected.health).cls)}>
                        {healthBadge(selected.health).label}
                      </span>
                      <button type="button" data-testid="open-campaign-inspector-btn" onClick={()=>openCampaign(selected.id)}
                        className="ml-auto inline-flex h-8 items-center gap-1 rounded-lg bg-primary px-3 text-xs font-semibold text-white hover:bg-primary/90">
                        Open Campaign <ArrowUpRightIcon size={14}/>
                      </button>
                    </div>
                    <h2 className="text-lg font-semibold leading-snug">{selected.name}</h2>
                  </header>
                  <CampaignSummary orgSlug={org.slug} campaign={selected} workflows={workflows}/>
                </article>
              )}
            </div>
          }
        />
        )}
      </div>

      {previewCampaign && (
        <CampaignQuickPreviewModal
          key={previewCampaign.id}
          orgSlug={org.slug}
          campaign={previewCampaign}
          workflows={workflows}
          onStatusChange={(nextStatus) => {
            if (previewCampaign.status === nextStatus) return
            const updated = updateProjectCampaignStatus(
              org.slug,
              project.id,
              previewCampaign.id,
              nextStatus,
            )
            if (updated) {
              setNotice(`Moved "${previewCampaign.name}" to ${statusBadge(nextStatus).label}.`)
            }
          }}
          onOpenDetail={() => {
            const id = previewCampaign.id
            setPreviewCampaignId(null)
            openCampaign(id)
          }}
          onClose={() => setPreviewCampaignId(null)}
        />
      )}

      {createOpen && (
        <CreateProjectCampaignModal
          orgSlug={org.slug}
          projectId={project.id}
          projectName={project.name}
          workflows={workflows}
          initialStatus={createInitialStatus}
          onClose={() => setCreateOpen(false)}
          onCreated={(camp) => {
            setSelectedId(camp.id)
            setNotice(`Created campaign "${camp.name}" with ${camp.attachedWorkflowIds.length} workflows.`)
          }}
        />
      )}
    </section>
  )
}
