"use client"

import { FinalReview, requestingAgent, sourceName } from "./review-decision"
import { PLATFORM_META as channelMeta } from "../schedule/platform-badge"
import { discovery, weekly, requestingWorkflow, pendingRequests, submitReview, useCampaignRuns, type Decision } from "@/lib/content-os/campaign-requests"
import { RequestDialog } from "../project-os/campaign-approvals"
import { GuidedReview } from "../project-os/guided-review"
import { ScriptReview } from "../project-os/approval-gates"
import { BrandPostPreviewCard } from "../content-os/shared"
import { useProjectCampaignsStore } from "@/lib/project-os/project-campaigns-store"
import { ContentPostEditorView } from "../content-os/content-post-editor-view"
import { groupFor, typeOfPost } from "@/lib/content-os"
import { IS_MOCK } from "@/lib/data/client"
import { FIXED_AGENT_TEAM } from "../shell/agent-team"

import { EmptyState } from "../ui/empty-state"

import * as React from "react"
import {
  ArrowLeftIcon,
  ArrowUpRightIcon,
  CheckCircle2Icon,
  CheckIcon,
  ClockIcon,
  ExternalLinkIcon,
  ListChecksIcon,
  ListIcon,
  Loader2Icon,
  Maximize2Icon,
  PencilIcon,
  PlusIcon,
  RotateCcwIcon,
  ShieldAlertIcon,
  SparklesIcon,
  SquareKanbanIcon,
  UserIcon,
  XCircleIcon,
  XIcon,
} from "lucide-react"
import type { Company } from "../../lib/entry-path"
import { cn } from "../../lib/utils"
import { AgentArt } from "../agent-art"
import { useAssistant } from "../assistant/state"
import {
  ListPaginationBar,
  ListSearchInput,
  ListSelect,
  ListSortPopover,
} from "../shell/list-controls"
import { ResizableSplitPane } from "../shell/resizable-split-pane"
import { FloatingStatusToast } from "../ui/floating-status-toast"
import { DatePicker, parseIsoDate } from "../ui/date-time-picker"
import { KanbanBoard, type KanbanColumnDef } from "../ui/kanban-board"
import { RichSelect } from "../ui/rich-select"
import {
  ALL_SCHEDULE_PLATFORMS,
  PLATFORM_META,
  PlatformIcon,
} from "../schedule/platform-badge"
import {
  ContentItemDetailModal,
  PostComposerModal,
} from "../content-os"
import {
  ScheduleFilterPopover,
  type ScheduleFilterGroup,
} from "../schedule/schedule-content-parts"
import { AssetImg, GridBackdrop } from "../content-os/shared"
import {
  addOperationalTask,
  buildApprovalKanbanCards,
  deleteOperationalTask,
  getServerContentItems,
  getServerOperationalTasks,
  loadContentItems,
  loadOperationalTasks,
  moveApprovalKanbanCard,
  subscribeContentItems,
  subscribeOperationalTasks,
  updateOperationalTask,
  type ApprovalKanbanCard,
  type ApprovalKanbanColumn,
  type ContentItem,
  type ContentPlatform,
  type ContentScopeContext,
  type OperationalTask,
} from "../../lib/content-os"
import {
  APPROVALS_PAGE_SIZE,
  evaluateTicketAuthority,
  filterApprovalTickets,
  isResolvedStatus,
  mapLiveInboxTaskToTicket,
  setOrgLiveTaskResolved,
  sortApprovalTickets,
  TEAM_ASSIGNEE_DIRECTORY,
  updateOrgApprovalTickets,
  useApprovalsStore,
  type ApprovalsSortKey,
} from "./approvals-data"
import type {
  ApprovalTicket,
  ApprovalsTab,
  LiveInboxTaskRow,
  TicketKind,
  TicketStatus,
} from "./approvals-types"
import { ArtifactPreviewCard } from "./artifact-preview"

function formatTicketTime(iso: string): string {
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

function nowIso(): string {
  return new Date().toISOString()
}

function kindMeta(kind: TicketKind): { label: string; shortLabel: string } {
  switch (kind) {
    case "go_approval":
      return { label: "GO Approval", shortLabel: "GO" }
    case "brain_digest":
      return { label: "Brain Digest", shortLabel: "Digest" }
    case "project_task":
      return { label: "Task", shortLabel: "Task" }
  }
}

function statusMeta(status: TicketStatus, kind: TicketKind): { label: string; dot: string; badge: string } {
  switch (status) {
    case "pending":
      return {
        label: kind === "go_approval" ? "Pending GO" : kind === "brain_digest" ? "Awaiting review" : "Open",
        dot: "bg-amber-500",
        badge: "bg-amber-500/10 text-amber-700 dark:text-amber-400",
      }
    case "approved_executing":
      return {
        label: "Approved · Executing",
        dot: "bg-primary",
        badge: "bg-primary/10 text-primary",
      }
    case "executed":
      return {
        label: "Executed",
        dot: "bg-emerald-600",
        badge: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400",
      }
    case "completed":
      return {
        label: "Completed",
        dot: "bg-emerald-600",
        badge: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400",
      }
    case "changes_requested":
      return {
        label: "Changes requested",
        dot: "bg-amber-600",
        badge: "bg-muted text-foreground/80",
      }
    case "rejected":
      return {
        label: "Rejected",
        dot: "bg-destructive",
        badge: "bg-danger-soft text-destructive",
      }
    case "expired":
      return {
        label: "Expired",
        dot: "bg-muted-foreground",
        badge: "bg-muted text-muted-foreground",
      }
  }
}

const APPROVALS_SORT_OPTIONS = [
  { value: "urgent", label: "Priority" },
  { value: "newest", label: "Newest" },
  { value: "oldest", label: "Oldest" },
] as const

const KANBAN_COLUMNS: Array<KanbanColumnDef & { id: ApprovalKanbanColumn }> = [
  { id: "waiting_go", label: "Waiting GO", dotClassName: "bg-amber-500" },
  { id: "in_progress", label: "In Progress", dotClassName: "bg-slate-400" },
  { id: "approved", label: "Approved", dotClassName: "bg-emerald-500" },
  { id: "done", label: "Done", dotClassName: "bg-sky-500" },
]

function cardPriority(card: ApprovalKanbanCard): "high" | "normal" {
  if (card.entityType === "task") return card.task.priority
  return card.content.approvalStatus === "waiting_go" ||
    card.content.approvalStatus === "changes_requested"
    ? "high"
    : "normal"
}

function cardColumnDate(card: ApprovalKanbanCard): string {
  if (card.entityType === "task") return card.task.dueLabel
  const item = card.content
  return item.scheduledDate ?? formatTicketTime(item.updatedAt)
}

function cardPrimaryAction(column: ApprovalKanbanColumn): {
  label: string
  target: ApprovalKanbanColumn | null
} {
  if (column === "waiting_go") return { label: "Approve", target: "approved" }
  if (column === "in_progress") return { label: "Submit", target: "waiting_go" }
  if (column === "approved") return { label: "Publish", target: "done" }
  return { label: "Done", target: null }
}

const KANBAN_COLUMN_LABELS: Record<ApprovalKanbanColumn, string> = {
  waiting_go: "Waiting GO",
  in_progress: "In Progress",
  approved: "Approved",
  done: "Done",
}

function TaskDetailModal({
  task,
  isAdmin,
  projects,
  onSave,
  onDelete,
  onClose,
}: {
  task: OperationalTask
  isAdmin: boolean
  projects: Company["projects"]
  onSave: (patch: {
    title: string
    subtitle: string
    assignee: string
    priority: "high" | "normal"
    status: ApprovalKanbanColumn
    projectId: string | null
    dueLabel: string
  }, message?: string) => void
  onDelete: () => void
  onClose: () => void
}) {
  const [title, setTitle] = React.useState(task.title)
  const [subtitle, setSubtitle] = React.useState(task.subtitle)
  const [assignee, setAssignee] = React.useState(task.assignee)
  const [priority, setPriority] = React.useState<"high" | "normal">(task.priority)
  const [status, setStatus] = React.useState<ApprovalKanbanColumn>(task.status)
  const [projectId, setProjectId] = React.useState<string | null>(task.projectId)
  const [dueLabel, setDueLabel] = React.useState(task.dueLabel)
  const openedAtRef = React.useRef(0)

  React.useEffect(() => {
    openedAtRef.current = Date.now()
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented) onClose()
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [onClose])

  const quickAction = cardPrimaryAction(status)
  const parsedDueIso = parseIsoDate(dueLabel)?.iso ?? ""

  const submitWith = (nextStatus: ApprovalKanbanColumn, message?: string) => {
    const cleanTitle = title.trim()
    if (!cleanTitle) return
    onSave(
      {
        title: cleanTitle,
        subtitle: subtitle.trim() || "Operational follow-up",
        assignee: assignee.trim() || "Sonny",
        priority,
        status: nextStatus,
        projectId,
        dueLabel: dueLabel.trim() || "This week",
      },
      message,
    )
  }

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
        aria-label="Task details"
        data-testid="task-detail-modal"
        className="w-full max-w-lg overflow-hidden rounded-2xl border border-border-strong/75 bg-card shadow-2xl"
      >
        <div className="flex h-12 items-center justify-between gap-2 border-b border-border/75 px-4">
          <div className="flex min-w-0 items-center gap-2">
            <span
              className={cn(
                "size-2 shrink-0 rounded-full",
                priority === "high" ? "bg-rose-500" : "bg-slate-400",
              )}
              aria-hidden="true"
            />
            <h2 className="truncate text-[14px] font-semibold text-foreground">Task Details</h2>
            <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
              {KANBAN_COLUMN_LABELS[status]}
            </span>
          </div>
          <button
            type="button"
            aria-label="Close task details"
            data-testid="task-detail-close-btn"
            onClick={onClose}
            className="grid size-7 cursor-pointer place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <XIcon className="size-4" strokeWidth={1.8} aria-hidden="true" />
          </button>
        </div>

        <form
          onSubmit={(event) => {
            event.preventDefault()
            submitWith(status, "Task updated.")
          }}
          className="space-y-3 p-4"
        >
          <label className="block">
            <span className="mb-1 block text-[11.5px] font-semibold text-foreground">Title</span>
            <input
              type="text"
              data-testid="task-detail-title-input"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="Task title"
              className="h-9 w-full rounded-lg border border-border-strong/75 bg-card px-3 text-[13px] font-medium text-foreground outline-none placeholder:text-muted-foreground focus:border-primary/60"
            />
          </label>

          <label className="block">
            <span className="mb-1 block text-[11.5px] font-semibold text-foreground">Details</span>
            <textarea
              data-testid="task-detail-subtitle-input"
              value={subtitle}
              onChange={(event) => setSubtitle(event.target.value)}
              rows={3}
              placeholder="Add context, acceptance criteria, or follow-up notes"
              className="w-full resize-none rounded-lg border border-border-strong/75 bg-card px-3 py-2 text-[12.5px] leading-relaxed text-foreground outline-none placeholder:text-muted-foreground focus:border-primary/60"
            />
          </label>

          <div className="grid grid-cols-2 gap-2.5">
            <div className="block">
              <span className="mb-1 block text-[11.5px] font-semibold text-foreground">Status</span>
              <RichSelect
                ariaLabel="Task status"
                testId="task-detail-status-select"
                size="md"
                value={status}
                onChange={(val) => setStatus(val as ApprovalKanbanColumn)}
                options={KANBAN_COLUMNS.map((column) => ({
                  value: column.id,
                  label: column.label,
                  dotClassName:
                    column.id === "done"
                      ? "bg-emerald-500"
                      : column.id === "in_progress"
                        ? "bg-amber-500"
                        : column.id === "waiting_go"
                          ? "bg-rose-500"
                          : "bg-sky-500",
                }))}
              />
            </div>
            <div className="block">
              <span className="mb-1 block text-[11.5px] font-semibold text-foreground">
                Priority
              </span>
              <RichSelect
                ariaLabel="Task priority"
                testId="task-detail-priority-select"
                size="md"
                align="right"
                value={priority}
                onChange={(val) => setPriority(val as "high" | "normal")}
                options={[
                  { value: "normal", label: "Normal", dotClassName: "bg-sky-500" },
                  { value: "high", label: "High", dotClassName: "bg-rose-500" },
                ]}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div className="block">
              <span className="mb-1 block text-[11.5px] font-semibold text-foreground">
                Project
              </span>
              <RichSelect
                ariaLabel="Task project"
                testId="task-detail-project-select"
                size="md"
                value={projectId ?? "__company__"}
                onChange={(val) =>
                  setProjectId(val === "__company__" ? null : val)
                }
                options={[
                  ...(isAdmin
                    ? [{ value: "__company__", label: "Company", description: "Org-wide scope" }]
                    : []),
                  ...projects.map((project) => ({
                    value: project.id,
                    label: project.name,
                    description: "Project scope",
                  })),
                ]}
              />
            </div>
            <label className="block">
              <span className="mb-1 block text-[11.5px] font-semibold text-foreground">
                Assignee
              </span>
              <input
                type="text"
                data-testid="task-detail-assignee-input"
                value={assignee}
                onChange={(event) => setAssignee(event.target.value)}
                placeholder="Assignee"
                className="h-9 w-full rounded-lg border border-border-strong/75 bg-card px-3 text-[12px] text-foreground outline-none placeholder:text-muted-foreground focus:border-primary/60"
              />
            </label>
          </div>

          <div>
            <span className="mb-1 block text-[11.5px] font-semibold text-foreground">Due date</span>
            <DatePicker
              testId="task-detail-due-picker"
              ariaLabel="Task due date"
              value={parsedDueIso}
              placeholder={dueLabel || "Select due date"}
              onChange={(iso) => setDueLabel(iso || "This week")}
              size="md"
              className="w-full"
            />
          </div>

          <div className="flex items-center justify-between gap-2 border-t border-border/75 pt-3">
            <button
              type="button"
              data-testid="task-detail-delete-btn"
              onClick={onDelete}
              className="inline-flex h-8 cursor-pointer items-center rounded-lg px-2.5 text-[12px] font-medium text-destructive hover:bg-danger-soft/60"
            >
              Delete
            </button>
            <div className="flex items-center gap-2">
              {quickAction.target ? (
                <button
                  type="button"
                  data-testid="task-detail-quick-action-btn"
                  onClick={() =>
                    submitWith(
                      quickAction.target!,
                      quickAction.target === "done"
                        ? "Task completed."
                        : quickAction.target === "approved"
                          ? "Task approved."
                          : "Moved to Waiting GO.",
                    )
                  }
                  className="inline-flex h-8 cursor-pointer items-center rounded-lg border border-border-strong/75 bg-card px-3 text-[12px] font-semibold text-foreground hover:bg-muted"
                >
                  {quickAction.target === "done" ? "Mark Done" : quickAction.label}
                </button>
              ) : null}
              <button
                type="submit"
                data-testid="task-detail-save-btn"
                disabled={!title.trim()}
                className="inline-flex h-8 cursor-pointer items-center rounded-lg bg-primary px-3 text-[12px] font-semibold text-primary-foreground hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-45"
              >
                Save changes
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  )
}

export function ApprovalsHub({
  org,
  onNavigateCompany,
  initialSelectedTicketId,
  initialTab = "all",
  initialView = "board",
  initialDetailItemId = null,
  initialDetailTaskId = null,
  projects,
  initialProjectId,
  projectFilter: lockedProjectFilter,
  projectName: scopedProjectName,
  rootTestId = "company-tasks",
}: {
  org: Company
  onNavigateCompany?: (href: string) => void
  initialSelectedTicketId?: string
  initialTab?: ApprovalsTab
  initialView?: "board" | "list"
  initialDetailItemId?: string | null
  initialDetailTaskId?: string | null
  /** Optional list of projects for the scope dropdown (defaults to org.projects). */
  projects?: Company["projects"]
  /** Optional initial project ID from URL (?project=<id>) — user can still switch back to All projects. */
  initialProjectId?: string | null
  /** When provided, pre-scopes Approvals & Tasks to this single project ID. */
  projectFilter?: string
  /** Optional display label for the project scope pill. */
  projectName?: string
  /** Optional root data-testid override (defaults to "company-tasks"). */
  rootTestId?: string
}) {
  const assistant = useAssistant()
  const request = assistant?.request
  const isAdmin = org.canCreate
  const projectsList = React.useMemo(() => projects ?? org.projects, [projects, org.projects])
  const defaultProjectId = projectsList[0]?.id
  const defaultProjectName = projectsList[0]?.name

  const baseTickets = useApprovalsStore(org)
  const [liveRows, setLiveRows] = React.useState<LiveInboxTaskRow[] | null>(null)
  const [liveOverrides, setLiveOverrides] = React.useState<Record<string, ApprovalTicket>>({})
  const [liveError, setLiveError] = React.useState(false)
  const [liveAttempt, setLiveAttempt] = React.useState(0)
  const seqRef = React.useRef(0)

  const [view, setView] = React.useState<"board" | "list">(initialView)
  const [tab, setTab] = React.useState<ApprovalsTab>(() =>
    initialTab === "go_approval" ? "go_approval" : initialTab === "project_task" ? "project_task" : "all",
  )
  const resolvedProjectName =
    scopedProjectName ??
    (lockedProjectFilter ? projectsList.find((p) => p.id === lockedProjectFilter)?.name : undefined)
  const [sortBy, setSortBy] = React.useState<ApprovalsSortKey>("urgent")
  const [query, setQuery] = React.useState("")
  const [visibleLimit, setVisibleLimit] = React.useState(APPROVALS_PAGE_SIZE)
  const [selectedId, setSelectedId] = React.useState<string | null>(initialSelectedTicketId ?? null)
  const [mobilePane, setMobilePane] = React.useState<"list" | "detail">("list")
  const [changeFormTicketId, setChangeFormTicketId] = React.useState<string | null>(null)
  const [changeReason, setChangeReason] = React.useState("")
  const [notice, setNotice] = React.useState<string | null>(null)
  const [toast, setToast] = React.useState<string | null>(null)
  const [channelFilters, setChannelFilters] = React.useState<ContentPlatform[]>([])
  const [priorityFilters, setPriorityFilters] = React.useState<Array<"high" | "normal">>([])
  const [projectFilters, setProjectFilters] = React.useState<string[]>(() =>
    initialProjectId && projectsList.some((project) => project.id === initialProjectId)
      ? [initialProjectId]
      : [],
  )
  const [detailItemId, setDetailItemId] = React.useState<string | null>(initialDetailItemId)
  const [detailTaskId, setDetailTaskId] = React.useState<string | null>(initialDetailTaskId)
  const [composerOpen, setComposerOpen] = React.useState(false)
  const [composerEditItem, setComposerEditItem] = React.useState<ContentItem | null>(null)
  const [taskModalOpen, setTaskModalOpen] = React.useState(false)
  const [taskTitle, setTaskTitle] = React.useState("")
  const [taskSubtitle, setTaskSubtitle] = React.useState("")
  const [taskProjectId, setTaskProjectId] = React.useState<string | null>(defaultProjectId ?? null)
  const [taskPriority, setTaskPriority] = React.useState<"high" | "normal">("normal")
  const [taskDueLabel, setTaskDueLabel] = React.useState("This week")

  const contentScope = React.useMemo<ContentScopeContext>(
    () => ({
      activeProjectId: null,
      showAllCompany: true,
      canSeeAllProjects: isAdmin,
      allowedProjectIds: projectsList.map((project) => project.id),
    }),
    [isAdmin, projectsList],
  )

  const subscribeItems = React.useCallback(
    (listener: () => void) => subscribeContentItems(org.slug, listener),
    [org.slug],
  )
  const getItemsSnapshot = React.useCallback(
    () => loadContentItems(org.slug, defaultProjectId, defaultProjectName),
    [defaultProjectId, defaultProjectName, org.slug],
  )
  const getItemsServerSnapshot = React.useCallback(
    () => getServerContentItems(org.slug, defaultProjectId, defaultProjectName),
    [defaultProjectId, defaultProjectName, org.slug],
  )
  const contentItems = React.useSyncExternalStore(
    subscribeItems,
    getItemsSnapshot,
    getItemsServerSnapshot,
  )

  const subscribeTasks = React.useCallback(
    (listener: () => void) => subscribeOperationalTasks(org.slug, listener),
    [org.slug],
  )
  const getTasksSnapshot = React.useCallback(
    () => loadOperationalTasks(org.slug, defaultProjectId),
    [defaultProjectId, org.slug],
  )
  const getTasksServerSnapshot = React.useCallback(
    () => getServerOperationalTasks(org.slug, defaultProjectId),
    [defaultProjectId, org.slug],
  )
  const tasks = React.useSyncExternalStore(
    subscribeTasks,
    getTasksSnapshot,
    getTasksServerSnapshot,
  )

  const timersRef = React.useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map())

  React.useEffect(() => {
    const timers = timersRef.current
    return () => {
      for (const timer of timers.values()) clearTimeout(timer)
      timers.clear()
    }
  }, [])

  React.useEffect(() => {
    // /api/assistant op:"tasks" is company-only (returns 400 when project context is attached).
    if (!request || lockedProjectFilter || assistant?.project) return
    let active = true
    const load = async () => {
      const id = ++seqRef.current
      try {
        const data = await request<LiveInboxTaskRow[]>({ op: "tasks" })
        if (!active || seqRef.current !== id) return
        if (!Array.isArray(data)) throw new Error("Invalid tasks response")
        setLiveError(false)
        setLiveRows(data)
      } catch {
        if (!active || seqRef.current !== id) return
        setLiveRows(null)
        setLiveError(true)
      }
    }
    void load()
    const refresh = () => void load()
    window.addEventListener("focus", refresh)
    return () => {
      active = false
      window.removeEventListener("focus", refresh)
    }
  }, [request, liveAttempt, lockedProjectFilter, assistant?.project])

  const allTickets = React.useMemo(() => {
    const liveTickets: ApprovalTicket[] = []
    if (liveRows) {
      for (const row of liveRows) {
        const mapped = mapLiveInboxTaskToTicket(row, org)
        if (!mapped) continue
        liveTickets.push(liveOverrides[mapped.id] ?? mapped)
      }
    }
    return [...baseTickets, ...liveTickets]
  }, [baseTickets, liveRows, liveOverrides, org])

  const filteredTickets = React.useMemo(() => {
    const matched = filterApprovalTickets(allTickets, {
      tab,
      projectFilter: lockedProjectFilter ?? "all",
      query,
    })
    const faceted = matched.filter((ticket) => {
      if (projectFilters.length > 0) {
        const key = ticket.projectId ?? "__company"
        if (!projectFilters.includes(key)) return false
      }
      if (priorityFilters.length > 0) {
        const priority = ticket.assignee.status !== "active" ? "high" : "normal"
        if (!priorityFilters.includes(priority)) return false
      }
      return true
    })
    return sortApprovalTickets(faceted, sortBy)
  }, [
    allTickets,
    tab,
    lockedProjectFilter,
    query,
    projectFilters,
    priorityFilters,
    sortBy,
  ])

  const visibleTickets = React.useMemo(
    () => filteredTickets.slice(0, visibleLimit),
    [filteredTickets, visibleLimit],
  )

  const selectedTicket = React.useMemo(() => {
    if (selectedId) {
      const inFiltered = filteredTickets.find((t) => t.id === selectedId)
      if (inFiltered) return inFiltered
      const inAll = allTickets.find((t) => t.id === selectedId)
      if (inAll && filteredTickets.length === 0) return null
    }
    return filteredTickets[0] ?? null
  }, [allTickets, filteredTickets, selectedId])

  const allUnifiedCards = React.useMemo(
    () =>
      buildApprovalKanbanCards(contentItems, tasks, contentScope, "all").filter(
        (card) =>
          card.entityType === "task" ||
          (card.entityType === "content" && card.content.approvalStatus === "waiting_go"),
      ),
    [contentItems, tasks, contentScope],
  )

  const boardTabCards = React.useMemo(() => {
    if (tab === "go_approval") {
      return allUnifiedCards.filter((card) => card.entityType === "content")
    }
    if (tab === "project_task") {
      return allUnifiedCards.filter((card) => card.entityType === "task")
    }
    return allUnifiedCards
  }, [allUnifiedCards, tab])

  const boardCards = React.useMemo(() => {
    const q = query.trim().toLowerCase()
    return boardTabCards
      .filter((card) => {
        if (channelFilters.length > 0) {
          if (card.entityType !== "content" || !channelFilters.includes(card.content.platform)) {
            return false
          }
        }
        if (priorityFilters.length > 0 && !priorityFilters.includes(cardPriority(card))) {
          return false
        }
        if (projectFilters.length > 0) {
          const key = card.projectId ?? "__company"
          if (!projectFilters.includes(key)) return false
        }
        if (q) {
          const hay = `${card.title} ${card.subtitle} ${card.projectName}`.toLowerCase()
          if (!hay.includes(q)) return false
        }
        return true
      })
      .sort((a, b) => {
        if (sortBy === "newest" || sortBy === "oldest") {
          const aTime = a.entityType === "content" ? Date.parse(a.content.updatedAt) : 0
          const bTime = b.entityType === "content" ? Date.parse(b.content.updatedAt) : 0
          return sortBy === "newest" ? bTime - aTime : aTime - bTime
        }
        const priorityDiff =
          (cardPriority(a) === "high" ? 0 : 1) - (cardPriority(b) === "high" ? 0 : 1)
        return priorityDiff !== 0 ? priorityDiff : a.title.localeCompare(b.title)
      })
  }, [boardTabCards, channelFilters, priorityFilters, projectFilters, query, sortBy])

  const detailItem = React.useMemo(
    () => (detailItemId ? (contentItems.find((item) => item.id === detailItemId) ?? null) : null),
    [contentItems, detailItemId],
  )

  const detailTask = React.useMemo(
    () => (detailTaskId ? (tasks.find((task) => task.id === detailTaskId) ?? null) : null),
    [tasks, detailTaskId],
  )

  const handleOpenBoardCard = React.useCallback(
    (cardId: string) => {
      const card = allUnifiedCards.find((entry) => entry.id === cardId)
      if (!card) return
      if (card.entityType === "content") {
        setDetailTaskId(null)
        setDetailItemId(card.id)
      } else {
        setDetailItemId(null)
        setDetailTaskId(card.id)
      }
    },
    [allUnifiedCards],
  )

  const filterGroups = React.useMemo<ScheduleFilterGroup[]>(() => {
    const projectOptions = [
      ...projectsList.map((project) => ({ value: project.id, label: project.name })),
      { value: "__company", label: "Company" },
    ]
    return [
      {
        id: "channel",
        label: "Channel",
        values: channelFilters,
        options: ALL_SCHEDULE_PLATFORMS.map((platform) => ({
          value: platform,
          label: PLATFORM_META[platform].shortLabel,
          count: contentItems.filter((item) => item.platform === platform).length,
          icon: <PlatformIcon platform={platform} size={14} />,
        })),
      },
      {
        id: "priority",
        label: "Priority",
        values: priorityFilters,
        options: [
          {
            value: "high",
            label: "High",
            count: allUnifiedCards.filter((card) => cardPriority(card) === "high").length,
          },
          {
            value: "normal",
            label: "Normal",
            count: allUnifiedCards.filter((card) => cardPriority(card) === "normal").length,
          },
        ],
      },
      {
        id: "project",
        label: "Project",
        values: projectFilters,
        options: projectOptions.map((option) => ({
          ...option,
          count: allUnifiedCards.filter(
            (card) => (card.projectId ?? "__company") === option.value,
          ).length,
        })),
      },
    ]
  }, [
    allUnifiedCards,
    channelFilters,
    contentItems,
    priorityFilters,
    projectFilters,
    projectsList,
  ])

  const activeFilterCount =
    channelFilters.length + priorityFilters.length + projectFilters.length

  const resetAllFilters = React.useCallback(() => {
    setChannelFilters([])
    setPriorityFilters([])
    setProjectFilters([])
    setVisibleLimit(APPROVALS_PAGE_SIZE)
  }, [])

  const boardToast = (message: string) => {
    setToast(message)
  }

  const reassignOptions = React.useMemo(
    () => [
      { value: "", label: "Reassign…" },
      ...TEAM_ASSIGNEE_DIRECTORY.map((m) => ({ value: m.id, label: `Assign: ${m.name}` })),
    ],
    [],
  )

  const mutateTicket = React.useCallback(
    (ticketId: string, updater: (ticket: ApprovalTicket) => ApprovalTicket) => {
      const targetIsLive = liveRows?.some((r) => `TASK-${r.id.slice(0, 8)}` === ticketId) ?? false
      if (targetIsLive) {
        setLiveOverrides((prev) => {
          const current =
            prev[ticketId] ??
            allTickets.find((t) => t.id === ticketId)
          if (!current) return prev
          const updated = updater(current)
          setOrgLiveTaskResolved(org, ticketId, isResolvedStatus(updated.status))
          return { ...prev, [ticketId]: updated }
        })
      } else {
        updateOrgApprovalTickets(org, (prev) => prev.map((t) => (t.id === ticketId ? updater(t) : t)))
      }
    },
    [allTickets, liveRows, org],
  )

  const handleSelectTicket = (id: string) => {
    setSelectedId(id)
    setMobilePane("detail")
    setChangeFormTicketId(null)
    setChangeReason("")
  }

  const handleReassign = (ticket: ApprovalTicket, assigneeId: string) => {
    if (!isAdmin) return
    const next = TEAM_ASSIGNEE_DIRECTORY.find((m) => m.id === assigneeId)
    if (!next) return
    const prevName = ticket.assignee.name
    mutateTicket(ticket.id, (t) => ({
      ...t,
      assignee: next,
      auditTrail: [
        ...t.auditTrail,
        {
          id: `aud-${Date.now()}`,
          at: nowIso(),
          actor: "Sonny (Org Admin)",
          action: `Reassigned to ${next.name}`,
          note:
            t.assignee.status !== "active"
              ? `Replaced revoked approver ${prevName}.`
              : `Reassigned from ${prevName} to ${next.name} (${next.role}).`,
        },
      ],
    }))
    setNotice(`Reassigned ${ticket.id} to ${next.name}.`)
  }

  const handleApproveGo = (ticket: ApprovalTicket) => {
    const authority = evaluateTicketAuthority(ticket, isAdmin)
    if (!authority.canApprove || ticket.status !== "pending") return

    const actor = isAdmin ? "Sonny (Org Admin)" : ticket.assignee.name
    const overrideNote = authority.revokedAssignee
      ? `Org Admin override — original assignee ${ticket.assignee.name} access revoked.`
      : authority.isAdminOverride
        ? `Org Admin override — originally assigned to ${ticket.assignee.name}.`
        : "Approved under immutable content hash lock."

    mutateTicket(ticket.id, (t) => ({
      ...t,
      status: "approved_executing",
      auditTrail: [
        ...t.auditTrail,
        {
          id: `aud-exec-${Date.now()}`,
          at: nowIso(),
          actor,
          action: authority.revokedAssignee
            ? "Approved on behalf (Org Admin override)"
            : authority.isAdminOverride
              ? "Approved (Org Admin override)"
              : "Approved & GO",
          note: overrideNote,
        },
      ],
    }))
    setNotice(`Approved ${ticket.id}. Executing action under idempotency lock…`)

    const existing = timersRef.current.get(ticket.id)
    if (existing) clearTimeout(existing)
    const timer = setTimeout(() => {
      timersRef.current.delete(ticket.id)
      mutateTicket(ticket.id, (t) => {
        if (t.status !== "approved_executing") return t
        return {
          ...t,
          status: "executed",
          auditTrail: [
            ...t.auditTrail,
            {
              id: `aud-done-${Date.now()}`,
              at: nowIso(),
              actor: "System · Execution engine",
              action: "Action executed",
              note: t.go
                ? `Completed ${t.go.tool} on ${t.go.targetChannel} (key ${t.go.idempotencyKey}).`
                : "Action completed.",
            },
          ],
        }
      })
      setNotice(`${ticket.id} executed cleanly.`)
    }, 350)
    timersRef.current.set(ticket.id, timer)
  }

  const handleSubmitChangeRequest = (ticket: ApprovalTicket) => {
    const authority = evaluateTicketAuthority(ticket, isAdmin)
    if (!authority.canApprove || ticket.status !== "pending") return
    const trimmed = changeReason.trim()
    if (!trimmed) return

    const revisionId = `REV-${ticket.id.replace(/[^0-9]/g, "") || Math.floor(Math.random() * 900 + 100)}`
    const actor = isAdmin ? "Sonny (Org Admin)" : ticket.assignee.name
    const timestamp = nowIso()

    const revisionTask: ApprovalTicket = {
      id: revisionId,
      title: `Revision: ${ticket.title}`,
      kind: "project_task",
      status: "pending",
      projectId: ticket.projectId,
      projectName: ticket.projectName,
      projectHref: ticket.projectHref,
      requestedBy: ticket.requestedBy,
      assignee:
        ticket.assignee.status === "active"
          ? ticket.assignee
          : TEAM_ASSIGNEE_DIRECTORY[0],
      createdAt: timestamp,
      reason: `Changes requested on ${ticket.id}: ${trimmed}`,
      linkedRunId: ticket.linkedRunId,
      auditTrail: [
        {
          id: `aud-rev-${Date.now()}`,
          at: timestamp,
          actor,
          action: `Created linked revision task from ${ticket.id}`,
          note: trimmed,
        },
      ],
    }

    updateOrgApprovalTickets(org, (prev) => [
      revisionTask,
      ...prev.map((t) =>
        t.id === ticket.id
          ? {
              ...t,
              status: "changes_requested" as const,
              auditTrail: [
                ...t.auditTrail,
                {
                  id: `aud-chg-${Date.now()}`,
                  at: timestamp,
                  actor,
                  action: "Requested changes (GO invalidated)",
                  note: `${trimmed} · Created ${revisionId}.`,
                },
              ],
            }
          : t,
      ),
    ])

    setChangeFormTicketId(null)
    setChangeReason("")
    setSelectedId(revisionId)
    setNotice(`Invalidated ${ticket.id} and opened linked revision task ${revisionId}.`)
  }

  const handleRejectGo = (ticket: ApprovalTicket) => {
    const authority = evaluateTicketAuthority(ticket, isAdmin)
    if (!authority.canApprove || ticket.status !== "pending") return
    const actor = isAdmin ? "Sonny (Org Admin)" : ticket.assignee.name
    mutateTicket(ticket.id, (t) => ({
      ...t,
      status: "rejected",
      auditTrail: [
        ...t.auditTrail,
        {
          id: `aud-rej-${Date.now()}`,
          at: nowIso(),
          actor,
          action: "Rejected",
          note: "Action cancelled; no external publish executed.",
        },
      ],
    }))
    setNotice(`Rejected ${ticket.id}.`)
  }

  const handleDigestDecision = (
    ticket: ApprovalTicket,
    lessonId: string,
    decision: "approved" | "dismissed",
  ) => {
    const authority = evaluateTicketAuthority(ticket, isAdmin)
    if (!authority.canApprove) return
    const actor = isAdmin ? "Sonny (Org Admin)" : ticket.assignee.name
    mutateTicket(ticket.id, (t) => {
      const nextLessons = (t.digestLessons ?? []).map((lesson) =>
        lesson.id === lessonId ? { ...lesson, status: decision } : lesson,
      )
      const target = t.digestLessons?.find((l) => l.id === lessonId)
      const allDecided = nextLessons.length > 0 && nextLessons.every((l) => l.status !== "pending")
      return {
        ...t,
        status: allDecided ? "completed" : t.status,
        digestLessons: nextLessons,
        auditTrail: [
          ...t.auditTrail,
          {
            id: `aud-dig-${Date.now()}-${lessonId}`,
            at: nowIso(),
            actor,
            action: decision === "approved" ? "Approved lesson into Agent Brain" : "Dismissed candidate lesson",
            note: target ? `${target.agentName}: ${target.title}` : undefined,
          },
        ],
      }
    })
  }

  const handleApproveAllDigest = (ticket: ApprovalTicket) => {
    const authority = evaluateTicketAuthority(ticket, isAdmin)
    if (!authority.canApprove) return
    const actor = isAdmin ? "Sonny (Org Admin)" : ticket.assignee.name
    mutateTicket(ticket.id, (t) => {
      const pendingCount = (t.digestLessons ?? []).filter((l) => l.status === "pending").length
      if (pendingCount === 0) return t
      return {
        ...t,
        status: "completed",
        digestLessons: (t.digestLessons ?? []).map((l) =>
          l.status === "pending" ? { ...l, status: "approved" } : l,
        ),
        auditTrail: [
          ...t.auditTrail,
          {
            id: `aud-dig-all-${Date.now()}`,
            at: nowIso(),
            actor,
            action: `Approved ${pendingCount} lesson${pendingCount === 1 ? "" : "s"} into Agent Brain`,
          },
        ],
      }
    })
    setNotice(`Approved all pending digest lessons in ${ticket.id}.`)
  }

  const handleCompleteTask = (ticket: ApprovalTicket) => {
    const authority = evaluateTicketAuthority(ticket, isAdmin)
    if (!authority.canApprove || ticket.status !== "pending") return
    const actor = isAdmin ? "Sonny (Org Admin)" : ticket.assignee.name
    mutateTicket(ticket.id, (t) => ({
      ...t,
      status: "completed",
      auditTrail: [
        ...t.auditTrail,
        {
          id: `aud-task-${Date.now()}`,
          at: nowIso(),
          actor,
          action: "Marked task complete",
        },
      ],
    }))
    setNotice(`Completed ${ticket.id}.`)
  }

  const openRunHref = (ticket: ApprovalTicket): string => {
    const agentParam = ticket.requestedBy.kind === "agent" ? `&agent=${ticket.requestedBy.id}` : ""
    return `/${org.slug}?section=runs${agentParam}`
  }

  const authority = selectedTicket ? evaluateTicketAuthority(selectedTicket, isAdmin) : null
  const pendingDigestCount =
    selectedTicket?.digestLessons?.filter((l) => l.status === "pending").length ?? 0

  const boardEntityType = React.useCallback(
    (cardId: string): "content" | "task" =>
      allUnifiedCards.find((card) => card.id === cardId)?.entityType ?? "content",
    [allUnifiedCards],
  )

  const handleMoveCard = (cardId: string, toColumnId: string) => {
    const target = toColumnId as ApprovalKanbanColumn
    moveApprovalKanbanCard(org.slug, cardId, boardEntityType(cardId), target)
    boardToast(
      target === "done"
        ? "Published and marked done."
        : target === "approved"
          ? "Moved to Approved."
          : target === "waiting_go"
            ? "Moved to Waiting GO."
            : "Moved to In Progress.",
    )
  }

  const handleSubmitTask = (event: React.FormEvent) => {
    event.preventDefault()
    const title = taskTitle.trim()
    if (!title) return
    addOperationalTask(org.slug, {
      projectId: taskProjectId,
      title,
      subtitle: taskSubtitle.trim() || "Operational follow-up",
      assignee: isAdmin ? "Sonny" : "Assigned reviewer",
      priority: taskPriority,
      status: "waiting_go",
      dueLabel: taskDueLabel.trim() || "This week",
    })
    setTaskModalOpen(false)
    setTaskTitle("")
    setTaskSubtitle("")
    setTaskPriority("normal")
    setTaskDueLabel("This week")
    boardToast("Task created.")
  }

  const renderBoardCard = (card: ApprovalKanbanCard) => {
    const priority = cardPriority(card)
    const post = card.entityType === "content" ? card.content : null
    const author = card.entityType === "content" ? requestingAgent(card.content).name : card.task.assignee
    const agent = FIXED_AGENT_TEAM.find(m=>m.name===author)
    return (
      <article data-testid={`approval-card-${card.id}`} className="min-w-0 space-y-3 rounded-2xl border bg-card p-4 shadow-sm transition hover:border-rose-200">
        <div className="flex items-center gap-2 text-[11px] font-medium">
          <span className="flex shrink-0 items-center gap-1.5">{post && <PlatformIcon platform={post.platform} size={14}/>}{post ? typeOfPost(post) : "Task"}</span>
          <span className="rounded-md bg-muted px-2 py-1 text-muted-foreground">{post?"Final Post":card.projectName}</span>
          <span aria-label={priority+" priority"} className={cn("ml-auto size-2 shrink-0 rounded-full",priority==="high"?"bg-rose-500":"bg-teal-500")}/>
        </div>
        {post && <div className="space-y-1 text-xs [overflow-wrap:anywhere]">
          <p className="font-semibold">{groupFor(post).groupTitle}</p>
          <p className="text-muted-foreground">{sourceName(post)} · {channelMeta[post.platform].label}</p>
          {post.approvalStatus==="changes_requested"?<p className="animate-pulse text-amber-800">Inky is revising</p>:
            post.versions?.at(-1)?.feedback && post.approvalStatus==="waiting_go"?<p className="text-emerald-800">Revised · v{post.versions.length}</p>:null}
        </div>}
        <button disabled={post?.approvalStatus==="changes_requested"} onClick={()=>post ? setDetailItemId(card.id) : setDetailTaskId(card.id)} className="flex w-full items-start gap-3 text-left">
          <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
            <strong className="line-clamp-2 text-[13px] leading-snug">{card.title}</strong>
            <span className="mt-1 line-clamp-2 text-xs leading-relaxed text-muted-foreground">{post?.copy ?? card.subtitle}</span>
          </span>
          {post?.mediaUrl && <AssetImg src={post.mediaUrl} alt="" className="size-12 shrink-0 rounded-lg object-cover"/>}
        </button>
        <footer className="flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-[11px]">
          <div className="flex min-w-0 items-center gap-2"><AgentArt id={agent?.id ?? "chief"} size={25}/><span className="[overflow-wrap:anywhere]">{author} · {post ? requestingWorkflow(post).name : cardColumnDate(card)}</span></div>
          <button disabled={post?.approvalStatus==="changes_requested"} data-testid={`kanban-view-${card.id}`} onClick={()=>post ? setDetailItemId(post.id) : setDetailTaskId(card.id)}
            className="ml-auto rounded-lg border px-3 py-1.5 font-semibold hover:bg-muted">
            {post ? post.releaseStatus === "published" ? "View post" : "Review" : "View task"}
          </button>
        </footer>
      </article>
    )
  }

  const {campaigns}=useProjectCampaignsStore(org.slug,lockedProjectFilter || defaultProjectId || "workoptional-book-2")
  const runs = useCampaignRuns(org.slug)
  const requests=IS_MOCK ? campaigns.flatMap(c=>pendingRequests(c,contentItems,runs)) : []
  const [activeRequest,showRequest]=React.useState<typeof requests[number] | null>(null)
  const [needTab, setNeedTab] = React.useState<"now" | "upcoming">("now")
  const [selectedNowKey, setSelectedNowKey] = React.useState("")
  const [selectedUpcomingKey, setSelectedUpcomingKey] = React.useState("")
  const [editorId, setEditorId] = React.useState("")
  const editing = contentItems.find(p=>p.id===editorId)
  if (editing) return <ContentPostEditorView item={editing} backLabel="Need you" onBack={()=>setEditorId("")}/>

  if (IS_MOCK && !initialSelectedTicketId) {
    const q = query.trim().toLowerCase()
    const pendingWorkflows = requests.filter((r) =>
      `${r.name} ${r.campaign.name}`.toLowerCase().includes(q),
    )
    const pendingPosts = contentItems
      .filter(
        (p) =>
          p.approvalStatus === "waiting_go" &&
          (!lockedProjectFilter || p.projectId === lockedProjectFilter) &&
          `${p.title} ${p.copy} ${groupFor(p).groupTitle}`.toLowerCase().includes(q),
      )
      .sort(
        (a, b) =>
          Number(b.id.startsWith("social-camp-")) - Number(a.id.startsWith("social-camp-")),
      )

    type NowRow =
      | { key: string; kind: "post"; post: ContentItem }
      | { key: string; kind: "workflow"; req: (typeof pendingWorkflows)[number] }

    // Surface rich social/content outputs alongside workflow gates so priority is immediately scannable.
    const nowRows: NowRow[] = [
      ...pendingPosts.slice(0, 3).map((post) => ({ key: `post:${post.id}`, kind: "post" as const, post })),
      ...pendingWorkflows.slice(0, 2).map((req) => ({ key: `wf:${req.campaign.id}:${req.id}`, kind: "workflow" as const, req })),
      ...pendingPosts.slice(3).map((post) => ({ key: `post:${post.id}`, kind: "post" as const, post })),
      ...pendingWorkflows.slice(2).map((req) => ({ key: `wf:${req.campaign.id}:${req.id}`, kind: "workflow" as const, req })),
    ]
    const nowTotal = nowRows.length
    const activeNow = nowRows.find((r) => r.key === selectedNowKey) ?? nowRows[0] ?? null
    const nextNowKey = (excludeKey: string) => nowRows.find((r) => r.key !== excludeKey)?.key ?? ""

    const scheduledPosts = contentItems
      .filter(
        (p) =>
          p.approvalStatus === "approved" &&
          p.releaseStatus === "scheduled" &&
          (!lockedProjectFilter || p.projectId === lockedProjectFilter) &&
          `${p.title} ${p.copy} ${groupFor(p).groupTitle}`.toLowerCase().includes(q),
      )
      .sort((a, b) =>
        `${a.scheduledDate ?? "9999"} ${a.scheduledTime ?? "99:99"}`.localeCompare(
          `${b.scheduledDate ?? "9999"} ${b.scheduledTime ?? "99:99"}`,
        ),
      )

    type UpcomingAction = {
      id: string
      kind: "Scheduled reply" | "Scheduled run" | "Follow-up"
      title: string
      subtitle: string
      preview: string
      when: string
      agentId: "scout" | "coco" | "closer" | "bea"
      agentName: string
      href: string
    }
    const allScheduledActions: UpcomingAction[] = [
      {
        id: "up-reply-maya",
        kind: "Scheduled reply",
        title: "Send bulk-order shipping & quote reply to Maya Chen (250 copies)",
        subtitle: "Customer Inbox · Website chat · Coco & Cleo",
        preview:
          "Hi Maya — thank you for your inquiry for 250 copies of The Ten Commandments for the AI Age for your Singapore leadership summit. We have reserved the charity-tier bulk rate and attached the shipping timeline for delivery ahead of 23 Feb 2027.",
        when: "Tomorrow · 09:00",
        agentId: "coco",
        agentName: "Coco & Cleo",
        href: `/${org.slug}?section=conversations`,
      },
      {
        id: "up-run-daily-trend",
        kind: "Scheduled run",
        title: "Daily 20-Trend Research & Idea Shortlist",
        subtitle: "Book 2 Pre-Order Launch · Scout",
        preview:
          "Scout will scan AI leadership discussions, book-club threads, and founder newsletters, score the top 20 emerging angles against WorkOptional's Brand Kit, and send a 10-idea shortlist into Need you → Now for your sign-off.",
        when: "Tomorrow · 07:00",
        agentId: "scout",
        agentName: "Scout",
        href: `/${org.slug}?section=campaigns#campaigns/camp-preorder-launch`,
      },
      {
        id: "up-followup-julian",
        kind: "Follow-up",
        title: "Follow up on San Eng Asia keynote availability with Julian Park",
        subtitle: "San Eng Asia Keynote & Bulk-Order Drive · Cleo",
        preview:
          "Hi Julian — checking back in on the March Singapore fireside dates we shared for San Eng. Happy to lock the Q&A outline and coordinate the 150-copy attendee book bundle whenever your team is ready.",
        when: "Dec 23 · 10:00",
        agentId: "closer",
        agentName: "Cleo",
        href: `/${org.slug}?section=conversations`,
      },
    ]
    const scheduledActions = allScheduledActions.filter((a) =>
      `${a.title} ${a.subtitle} ${a.kind}`.toLowerCase().includes(q),
    )

    type UpcomingRow =
      | { key: string; kind: "action"; action: UpcomingAction }
      | { key: string; kind: "post"; post: ContentItem }

    const upcomingRows: UpcomingRow[] = [
      ...scheduledActions.map((action) => ({ key: `act:${action.id}`, kind: "action" as const, action })),
      ...scheduledPosts.map((post) => ({ key: `post:${post.id}`, kind: "post" as const, post })),
    ]
    const upcomingTotal = upcomingRows.length
    const activeUpcoming = upcomingRows.find((r) => r.key === selectedUpcomingKey) ?? upcomingRows[0] ?? null

    return (
      <section
        aria-labelledby="company-tasks-heading"
        data-testid={rootTestId}
        className="flex min-h-full w-full flex-col bg-muted/35 lg:h-full lg:min-h-0 lg:overflow-hidden"
      >
        {activeRequest && (
          <RequestDialog
            orgSlug={org.slug}
            requestId={activeRequest.id}
            close={() => showRequest(null)}
            campaign={activeRequest.campaign}
            posts={contentItems.filter((p) => p.campaignId === activeRequest.campaign.id)}
          />
        )}

        <div
          data-testid="approvals-fixed-header"
          className="w-full shrink-0 border-b border-border bg-card px-4 sm:px-6"
        >
          <div className="flex min-h-[56px] w-full flex-wrap items-center justify-between gap-3 py-2">
            <div className="flex items-center gap-5">
              <div className="flex items-center gap-2.5">
                <span className="grid size-[30px] shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
                  <ListChecksIcon className="size-4" strokeWidth={1.8} aria-hidden="true" />
                </span>
                <h1
                  id="company-tasks-heading"
                  className="text-[18px] font-semibold tracking-tight text-foreground"
                >
                  Need you
                </h1>
              </div>

              <div role="tablist" aria-label="Need you filter" className="flex h-10 items-center gap-4">
                {(
                  [
                    { id: "now", label: "Now", count: nowTotal },
                    { id: "upcoming", label: "Upcoming", count: upcomingTotal },
                  ] as const
                ).map((t) => {
                  const active = needTab === t.id
                  return (
                    <button
                      key={t.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setNeedTab(t.id)}
                      className={cn(
                        "inline-flex h-full cursor-pointer items-center gap-1.5 border-b-2 text-[13px] font-medium transition-colors",
                        active
                          ? "border-primary text-foreground"
                          : "border-transparent text-muted-foreground hover:text-foreground",
                      )}
                    >
                      <span>{t.label}</span>
                      <span className="rounded-full bg-muted px-1.5 py-0.5 text-[10.5px] text-muted-foreground tabular-nums">
                        {t.count}
                      </span>
                    </button>
                  )
                })}
              </div>
            </div>

            <ListSearchInput
              ariaLabel="Search items needing review"
              testId="approvals-search-input"
              value={query}
              onChange={(val) => setQuery(val)}
              placeholder="Search"
              className="w-44 min-w-0 sm:w-56"
            />
          </div>
        </div>

        <div className="flex min-h-0 flex-1 flex-col overflow-hidden px-4 py-3 pb-16 sm:px-6 lg:pb-4">
          {needTab === "now" ? (
            nowTotal === 0 ? (
              <div
                data-testid="approvals-empty"
                className="m-auto max-w-md rounded-2xl border border-border/75 bg-card px-8 py-14 text-center shadow-2xs"
              >
                <span className="mx-auto grid size-10 place-items-center rounded-xl bg-emerald-500/12 text-emerald-600">
                  <ListChecksIcon className="size-5" strokeWidth={1.8} aria-hidden="true" />
                </span>
                <h2 className="mt-3 text-[16px] font-semibold text-foreground">All caught up</h2>
                <p className="mt-1 text-[13px] text-muted-foreground">
                  Nothing needs your approval or feedback right now.
                </p>
              </div>
            ) : (
              <div className="flex min-h-0 flex-1 flex-col gap-3 lg:flex-row">
                <nav
                  aria-label="Items needing your review"
                  className="flex shrink-0 flex-col gap-1.5 overflow-y-auto pr-0.5 max-lg:max-h-56 lg:w-[260px] xl:w-[275px]"
                >
                  {nowRows.map((row) => {
                    const selected = activeNow?.key === row.key
                    if (row.kind === "workflow") {
                      const r = row.req
                      return (
                        <button
                          key={row.key}
                          type="button"
                          aria-pressed={selected}
                          onClick={() => setSelectedNowKey(row.key)}
                          className={cn(
                            "flex w-full cursor-pointer items-start gap-2.5 rounded-xl border px-3 py-2.5 text-left transition",
                            selected
                              ? "border-zinc-300 bg-white shadow-2xs"
                              : "border-transparent bg-card/60 hover:border-border/70 hover:bg-card",
                          )}
                        >
                          <AgentArt size={30} id={r.id === 1 ? "ollie" : "scout"} />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              <span className="inline-flex items-center rounded bg-amber-50 px-1.5 py-0.5 text-[10.5px] font-medium text-amber-800">
                                {r.id === 1 ? "Script Review" : "Trend Shortlist · 10"}
                              </span>
                            </div>
                            <p className="mt-1 truncate text-[13px] font-semibold text-foreground">
                              {r.campaign.name}
                            </p>
                            <p className="mt-0.5 truncate text-[11.5px] text-muted-foreground">
                              {r.id === 1 ? `Ollie · ${weekly.name}` : `Scout · ${discovery.name}`}
                            </p>
                          </div>
                        </button>
                      )
                    }
                    const post = row.post
                    const author = requestingAgent(post).name
                    const agent = FIXED_AGENT_TEAM.find((m) => m.name === author)
                    const group = groupFor(post)
                    const wf = requestingWorkflow(post)
                    return (
                      <button
                        key={row.key}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => setSelectedNowKey(row.key)}
                        className={cn(
                          "flex w-full cursor-pointer items-start gap-2.5 rounded-xl border px-3 py-2.5 text-left transition",
                          selected
                            ? "border-zinc-300 bg-white shadow-2xs"
                            : "border-transparent bg-card/60 hover:border-border/70 hover:bg-card",
                        )}
                      >
                        {post.mediaUrl ? (
                          <AssetImg
                            src={post.mediaUrl}
                            alt=""
                            className="size-10 shrink-0 rounded-lg object-cover"
                          />
                        ) : (
                          <AgentArt size={30} id={agent?.id ?? "inky"} />
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="inline-flex items-center rounded bg-zinc-100 px-1.5 py-0.5 text-[10.5px] font-medium text-zinc-700">
                              {channelMeta[post.platform].label}
                            </span>
                            {post.versions?.at(-1)?.feedback && (
                              <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[10.5px] font-medium text-emerald-700">
                                Revised · v{post.versions.length}
                              </span>
                            )}
                          </div>
                          <p className="mt-1 truncate text-[13px] font-semibold text-foreground">
                            {post.title}
                          </p>
                          <p className="mt-0.5 truncate text-[11.5px] text-muted-foreground">
                            {author} · {group.groupTitle} · {wf.name}
                          </p>
                        </div>
                      </button>
                    )
                  })}
                </nav>

                <div className="min-h-0 min-w-0 flex-1 overflow-y-auto">
                  {activeNow?.kind === "post" ? (
                    <FinalReview
                      inline
                      key={activeNow.post.id}
                      item={activeNow.post}
                      edit={() => setEditorId(activeNow.post.id)}
                      close={() => {
                        setToast("Decision saved — item cleared from Need you.")
                        setSelectedNowKey(nextNowKey(activeNow.key))
                      }}
                    />
                  ) : activeNow?.kind === "workflow" ? (
                    <div className="flex h-full min-h-0 flex-col overflow-hidden rounded-xl border border-border bg-white">
                      <header className="flex shrink-0 items-center justify-between gap-3 border-b border-border px-4 py-2.5">
                        <div className="min-w-0">
                          <p className="truncate text-[13.5px] font-semibold text-foreground">
                            {activeNow.req.name} · {activeNow.req.campaign.name}
                          </p>
                          <p className="truncate text-[11.5px] text-muted-foreground">
                            {activeNow.req.id === 1
                              ? `Requested by Ollie · ${weekly.name}`
                              : `Requested by Scout · ${discovery.name}`}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => showRequest(activeNow.req)}
                          className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-background px-2.5 py-1.5 text-[12px] font-medium text-foreground hover:bg-muted"
                        >
                          <Maximize2Icon className="size-3.5" aria-hidden="true" />
                          <span>Expand</span>
                        </button>
                      </header>
                      <div className="min-h-0 flex-1 overflow-y-auto p-3">
                        {activeNow.req.id === 1 ? (
                          <ScriptReview
                            key={activeNow.key}
                            orgSlug={org.slug}
                            campaign={activeNow.req.campaign}
                            onFeedback={() => {
                              setToast("Feedback sent to Ollie — revised script will return shortly.")
                              setSelectedNowKey(nextNowKey(activeNow.key))
                            }}
                            submit={(script) => {
                              submitReview(org.slug, activeNow.req.campaign, activeNow.req.id, { script })
                              setToast("Script approved — workflow moved to production.")
                              setSelectedNowKey(nextNowKey(activeNow.key))
                            }}
                          />
                        ) : (
                          <GuidedReview
                            key={activeNow.key}
                            campaignId={activeNow.req.campaign.id}
                            submit={(decisions: Decision[]) => {
                              submitReview(org.slug, activeNow.req.campaign, activeNow.req.id, { decisions })
                              setToast("Shortlist submitted — workflow continuing with approved ideas.")
                              setSelectedNowKey(nextNowKey(activeNow.key))
                            }}
                          />
                        )}
                      </div>
                    </div>
                  ) : null}
                </div>
              </div>
            )
          ) : upcomingTotal === 0 ? (
            <div className="m-auto max-w-md rounded-2xl border border-border/75 bg-card px-8 py-14 text-center shadow-2xs">
              <p className="text-[13px] text-muted-foreground">No upcoming scheduled items.</p>
            </div>
          ) : (
            <div className="flex min-h-0 flex-1 flex-col gap-3 lg:flex-row">
              <nav
                aria-label="Upcoming scheduled items"
                className="flex shrink-0 flex-col gap-1.5 overflow-y-auto pr-0.5 max-lg:max-h-56 lg:w-[260px] xl:w-[275px]"
              >
                {upcomingRows.map((row) => {
                  const selected = activeUpcoming?.key === row.key
                  if (row.kind === "action") {
                    const act = row.action
                    return (
                      <button
                        key={row.key}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => setSelectedUpcomingKey(row.key)}
                        className={cn(
                          "flex w-full cursor-pointer items-start gap-2.5 rounded-xl border px-3 py-2.5 text-left transition",
                          selected
                            ? "border-zinc-300 bg-white shadow-2xs"
                            : "border-transparent bg-card/60 hover:border-border/70 hover:bg-card",
                        )}
                      >
                        <AgentArt size={30} id={act.agentId} />
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="inline-flex items-center rounded bg-sky-50 px-1.5 py-0.5 text-[10.5px] font-medium text-sky-800">
                              {act.kind}
                            </span>
                            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground">
                              <ClockIcon className="size-3" aria-hidden="true" />
                              {act.when}
                            </span>
                          </div>
                          <p className="mt-1 truncate text-[13px] font-semibold text-foreground">
                            {act.title}
                          </p>
                          <p className="mt-0.5 truncate text-[11.5px] text-muted-foreground">
                            {act.subtitle}
                          </p>
                        </div>
                      </button>
                    )
                  }
                  const post = row.post
                  const group = groupFor(post)
                  const when = post.scheduledDate
                    ? `${post.scheduledDate}${post.scheduledTime ? ` · ${post.scheduledTime}` : ""}`
                    : "Scheduled"
                  return (
                    <button
                      key={row.key}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => setSelectedUpcomingKey(row.key)}
                      className={cn(
                        "flex w-full cursor-pointer items-start gap-2.5 rounded-xl border px-3 py-2.5 text-left transition",
                        selected
                          ? "border-zinc-300 bg-white shadow-2xs"
                          : "border-transparent bg-card/60 hover:border-border/70 hover:bg-card",
                      )}
                    >
                      {post.mediaUrl ? (
                        <AssetImg
                          src={post.mediaUrl}
                          alt=""
                          className="size-10 shrink-0 rounded-lg object-cover"
                        />
                      ) : (
                        <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-sky-50 text-sky-700">
                          <ClockIcon className="size-4" aria-hidden="true" />
                        </span>
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="inline-flex items-center rounded bg-sky-50 px-1.5 py-0.5 text-[10.5px] font-medium text-sky-800">
                            {channelMeta[post.platform].label}
                          </span>
                          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground">
                            <ClockIcon className="size-3" aria-hidden="true" />
                            {when}
                          </span>
                        </div>
                        <p className="mt-1 truncate text-[13px] font-semibold text-foreground">
                          {post.title}
                        </p>
                        <p className="mt-0.5 truncate text-[11.5px] text-muted-foreground">
                          {group.groupTitle}
                        </p>
                      </div>
                    </button>
                  )
                })}
              </nav>

              <div className="min-h-0 min-w-0 flex-1 overflow-y-auto">
                {activeUpcoming?.kind === "post" ? (
                  <div className="flex h-full min-h-0 flex-col overflow-hidden rounded-xl border border-border bg-white">
                    <header className="flex shrink-0 items-center justify-between gap-2 border-b border-border px-4 py-2.5">
                      <div className="min-w-0">
                        <p className="truncate text-[13.5px] font-semibold text-foreground">
                          {activeUpcoming.post.title}
                        </p>
                        <p className="truncate text-[11.5px] text-muted-foreground">
                          Scheduled · {channelMeta[activeUpcoming.post.platform].label}
                          {activeUpcoming.post.scheduledDate
                            ? ` · ${activeUpcoming.post.scheduledDate}${activeUpcoming.post.scheduledTime ? ` at ${activeUpcoming.post.scheduledTime}` : ""}`
                            : ""}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setDetailItemId(activeUpcoming.post.id)}
                          className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-background px-2.5 py-1.5 text-[12px] font-medium text-foreground hover:bg-muted"
                        >
                          <Maximize2Icon className="size-3.5" aria-hidden="true" />
                          <span>Expand</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditorId(activeUpcoming.post.id)}
                          className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-background px-2.5 py-1.5 text-[12px] font-medium text-foreground hover:bg-muted"
                        >
                          <PencilIcon className="size-3.5" aria-hidden="true" />
                          <span>Edit with Ikigai</span>
                        </button>
                      </div>
                    </header>
                    <div className="min-h-0 flex-1 overflow-y-auto bg-zinc-100/75 p-4">
                      <div className="mx-auto max-w-xl">
                        <BrandPostPreviewCard
                          platform={activeUpcoming.post.platform}
                          title=""
                          copy={activeUpcoming.post.copy}
                          mediaUrl={activeUpcoming.post.mediaUrl}
                          mediaUrls={activeUpcoming.post.mediaUrls}
                          className="border border-zinc-200/80 bg-white shadow-xs"
                        />
                      </div>
                    </div>
                  </div>
                ) : activeUpcoming?.kind === "action" ? (
                  <div className="flex h-full min-h-0 flex-col overflow-hidden rounded-xl border border-border bg-white">
                    <header className="flex shrink-0 items-center justify-between gap-3 border-b border-border px-4 py-3">
                      <div className="flex min-w-0 items-center gap-3">
                        <AgentArt size={34} id={activeUpcoming.action.agentId} />
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="inline-flex items-center rounded bg-sky-50 px-2 py-0.5 text-[11px] font-medium text-sky-800">
                              {activeUpcoming.action.kind}
                            </span>
                            <span className="inline-flex items-center gap-1 text-[12px] font-medium text-muted-foreground">
                              <ClockIcon className="size-3.5" aria-hidden="true" />
                              {activeUpcoming.action.when}
                            </span>
                          </div>
                          <p className="mt-0.5 truncate text-[14px] font-semibold text-foreground">
                            {activeUpcoming.action.title}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onNavigateCompany?.(activeUpcoming.action.href)}
                        className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-[12px] font-semibold text-primary-foreground hover:bg-primary/90"
                      >
                        <span>Open in workspace →</span>
                      </button>
                    </header>
                    <div className="min-h-0 flex-1 overflow-y-auto bg-zinc-100/60 p-5">
                      <div className="mx-auto max-w-2xl rounded-xl border border-border/80 bg-white p-5 shadow-2xs">
                        <p className="text-[11.5px] font-semibold uppercase tracking-wide text-muted-foreground">
                          Scheduled payload preview
                        </p>
                        <p className="mt-2.5 text-[14px] leading-relaxed text-foreground">
                          {activeUpcoming.action.preview}
                        </p>
                        <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-border/70 pt-3 text-[12px] text-muted-foreground">
                          <span>Assigned: <strong className="font-medium text-foreground">{activeUpcoming.action.agentName}</strong></span>
                          <span>•</span>
                          <span>{activeUpcoming.action.subtitle}</span>
                        </div>
                      </div>
                    </div>
                  </div>
                ) : null}
              </div>
            </div>
          )}
        </div>

        {detailItem ? (
          <ContentItemDetailModal
            decision={detailItem.approvalStatus === "waiting_go"}
            item={detailItem}
            orgName={org.name}
            onClose={() => setDetailItemId(null)}
            onEdit={(item) => {
              setDetailItemId(null)
              setEditorId(item.id)
            }}
            onMutated={(_item, message) => {
              setToast(message)
              setDetailItemId(null)
            }}
            onOpenSource={(href) => onNavigateCompany?.(href)}
          />
        ) : null}

        <FloatingStatusToast
          message={toast ?? notice}
          onDismiss={() => {
            setToast(null)
            setNotice(null)
          }}
          testId="approvals-toast"
        />
      </section>
    )
  }

  const boardContent =
    boardCards.length === 0 ? (
      <div className="flex flex-1 items-center justify-center py-8">
        <div
          data-testid="approvals-empty"
          className="relative w-full max-w-lg overflow-hidden rounded-2xl border border-border/75 bg-card px-6 py-12 text-center shadow-xs"
        >
          <GridBackdrop />
          <div className="relative flex flex-col items-center">
            <span className="grid size-10 place-items-center rounded-xl bg-emerald-500/12 text-emerald-600 dark:text-emerald-400">
              <ListChecksIcon className="size-5" strokeWidth={1.8} aria-hidden="true" />
            </span>
            <h2 className="mt-3 text-[16px] font-semibold text-foreground">All caught up</h2>
            <p className="mt-1 text-[12.5px] text-muted-foreground">
              Nothing waiting for review right now.
            </p>
            <div className="mt-4 flex items-center gap-2">
              <button
                type="button"
                data-testid="approvals-empty-new-task"
                onClick={() => setTaskModalOpen(true)}
                className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg bg-primary px-3 text-[12px] font-semibold text-primary-foreground hover:bg-primary/90"
              >
                <PlusIcon className="size-3.5" strokeWidth={2} aria-hidden="true" />
                New Task
              </button>
              <button
                type="button"
                data-testid="approvals-empty-new-post"
                onClick={() => {
                  setComposerEditItem(null)
                  setComposerOpen(true)
                }}
                className="inline-flex h-8 cursor-pointer items-center rounded-lg border border-border-strong/75 bg-card px-3 text-[12px] font-medium text-foreground hover:bg-muted"
              >
                New Post
              </button>
            </div>
          </div>
        </div>
      </div>
    ) : (
      <KanbanBoard
        testId="approvals-kanban"
        columns={KANBAN_COLUMNS}
        cards={[
          ...(tab !== "project_task"
            ? requests
                .filter((r) => (r.name + " " + r.campaign.name).toLowerCase().includes(query.trim().toLowerCase()))
                .map((r) => ({
                  id: `workflow-req-${r.campaign.id}-${r.id}`,
                  columnId: "waiting_go" as ApprovalKanbanColumn,
                  content: (
                    <div
                      role="button"
                      tabIndex={0}
                      onClick={() => showRequest(r)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault()
                          showRequest(r)
                        }
                      }}
                      className="flex cursor-pointer flex-col gap-2 text-left text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center rounded-md bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800">
                          {r.id === 1 ? "Script Review" : "Trend Shortlist"}
                        </span>
                        <span className="size-2 shrink-0 rounded-full bg-rose-500" aria-hidden="true" />
                      </div>
                      <p className="text-[12.5px] font-semibold leading-snug text-foreground">{r.campaign.name}</p>
                      <p className="text-[12px] font-medium text-foreground/90">{r.name}</p>
                      <div className="mt-1 flex items-center justify-between gap-2 pt-1">
                        <span className="flex min-w-0 items-center gap-1.5 truncate text-[11px] text-muted-foreground">
                          <AgentArt size={18} id={r.id === 1 ? "ollie" : "scout"} />
                          <span className="truncate">{r.id === 1 ? "Ollie · " + weekly.name : "Scout · " + discovery.name}</span>
                        </span>
                        <span className="shrink-0 rounded-md border border-border bg-card px-2 py-1 text-[11px] font-medium text-foreground hover:bg-muted">
                          Review
                        </span>
                      </div>
                    </div>
                  ),
                }))
            : []),
          ...boardCards.map((card) => ({
            id: card.id,
            columnId: card.column,
            content: renderBoardCard(card),
          })),
        ]}
        onMoveCard={handleMoveCard}
        onCardDoubleClick={handleOpenBoardCard}
        cardTitleHint="Double-click to open details"
        className="min-h-0 flex-1 pb-24 [&>section]:w-[278px] max-md:flex-col max-md:[&>section]:w-full"
      />
    )

  const tabDefs: Array<{ id: ApprovalsTab; label: string; count: number }> = [
    { id: "all", label: "All", count: allUnifiedCards.length + requests.length },
    {
      id: "go_approval",
      label: "Approvals",
      count: requests.length + allUnifiedCards.filter((card) => card.entityType === "content").length,
    },
    {
      id: "project_task",
      label: "Tasks",
      count: allUnifiedCards.filter((card) => card.entityType === "task").length,
    },
  ]

  return (
    <section
      aria-labelledby="company-tasks-heading"
      data-testid={rootTestId}
      className="flex min-h-full w-full flex-col bg-muted/35 lg:h-full lg:min-h-0 lg:overflow-hidden"
    >
      {activeRequest && <RequestDialog orgSlug={org.slug} requestId={activeRequest.id} close={()=>showRequest(null)}
        campaign={activeRequest.campaign} posts={contentItems.filter(p=>p.campaignId===activeRequest.campaign.id)}/>}
      {/* Fixed 2-Row Buffer Header */}
      <div
        data-testid="approvals-fixed-header"
        className="w-full shrink-0 border-b border-border bg-card px-4 sm:px-6"
      >
        <div className="w-full">
          <div className="flex min-h-[52px] flex-wrap items-center justify-between gap-2 py-2">
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="grid size-[30px] shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
                <ListChecksIcon className="size-4" strokeWidth={1.8} aria-hidden="true" />
              </span>
              <h1
                id="company-tasks-heading"
                className="truncate text-[18px] font-semibold tracking-tight text-foreground"
              >
                Approvals &amp; Tasks
              </h1>
              {resolvedProjectName ? (
                <span
                  data-testid="approvals-project-scope-pill"
                  className="hidden shrink-0 rounded-full border border-border-strong/80 bg-muted/60 px-2 py-0.5 text-[11px] font-medium text-foreground/85 sm:inline-flex"
                >
                  Scope: {resolvedProjectName}
                </span>
              ) : null}
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <div
                role="group"
                aria-label="Approvals view"
                className="inline-flex h-8 items-center rounded-lg border border-border-strong/70 bg-muted/40 p-0.5"
              >
                <button
                  type="button"
                  data-testid="approvals-view-board"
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
                  data-testid="approvals-view-list"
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
                data-testid="approvals-new-task-btn"
                onClick={() => setTaskModalOpen(true)}
                className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg bg-primary px-3 text-[12px] font-semibold text-primary-foreground shadow-2xs hover:bg-primary/90"
              >
                <PlusIcon className="size-3.5" strokeWidth={2} aria-hidden="true" />
                New Task
              </button>
            </div>
          </div>

          <div className="flex min-h-[40px] flex-wrap items-center justify-between gap-2 max-sm:pb-2 border-t border-border/60">
            <div
              role="tablist"
              aria-label="Approval categories"
              className="flex h-10 items-center gap-4"
            >
              {tabDefs.map((item) => {
                const active = tab === item.id
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    data-testid={`approvals-tab-${item.id}`}
                    onClick={() => {
                      setTab(item.id)
                      setVisibleLimit(APPROVALS_PAGE_SIZE)
                      setMobilePane("list")
                    }}
                    className={cn(
                      "inline-flex h-full cursor-pointer items-center gap-1.5 border-b-2 text-[12.5px] font-medium transition-colors",
                      active
                        ? "border-primary text-foreground"
                        : "border-transparent text-muted-foreground hover:text-foreground",
                    )}
                  >
                    <span>{item.label}</span>
                    <span className="text-[10.5px] text-muted-foreground tabular-nums">
                      {item.count}
                    </span>
                  </button>
                )
              })}
            </div>

            <div className="flex items-center gap-1.5">
              <ListSearchInput
                ariaLabel="Search approvals and tasks"
                testId="approvals-search-input"
                value={query}
                onChange={(val) => {
                  setQuery(val)
                  setVisibleLimit(APPROVALS_PAGE_SIZE)
                }}
                placeholder="Search"
                className="w-32 min-w-0 sm:w-44"
              />
              <ScheduleFilterPopover
                testId="approvals-filter-popover"
                groups={filterGroups}
                activeCount={activeFilterCount}
                activeSummaryTestId="approvals-active-filter-chips"
                align="left"
                onChange={(groupId, nextValues) => {
                  if (groupId === "channel") setChannelFilters(nextValues as ContentPlatform[])
                  else if (groupId === "priority") {
                    setPriorityFilters(nextValues as Array<"high" | "normal">)
                  } else if (groupId === "project") {
                    setProjectFilters(nextValues)
                  }
                  setVisibleLimit(APPROVALS_PAGE_SIZE)
                }}
                onReset={resetAllFilters}
              />
              <ListSortPopover
                testId="approvals-sort-popover"
                value={sortBy}
                options={APPROVALS_SORT_OPTIONS}
                align="right"
                onChange={(val) => {
                  setSortBy(val as ApprovalsSortKey)
                  setVisibleLimit(APPROVALS_PAGE_SIZE)
                }}
              />
            </div>
          </div>

          {liveError ? (
            <div
              role="alert"
              className="mb-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-destructive/30 bg-danger-soft/50 px-3 py-1.5 text-[11.5px] text-destructive"
            >
              <span>Could not sync live inbox tasks.</span>
              <button
                type="button"
                onClick={() => {
                  setLiveRows(null)
                  setLiveError(false)
                  setLiveAttempt((n) => n + 1)
                }}
                className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-md border border-destructive/30 bg-card px-2 text-[11.5px] font-medium text-foreground hover:bg-muted"
              >
                <RotateCcwIcon className="size-3.5" strokeWidth={1.75} aria-hidden="true" />
                Retry
              </button>
            </div>
          ) : null}
        </div>
      </div>

      {/* Body: Board (default) or List */}
      <div className="flex-1 lg:min-h-0 lg:overflow-hidden">
        <div className="mx-auto flex w-full max-w-[1280px] flex-col px-4 py-4 sm:px-6 lg:h-full lg:min-h-0 lg:px-8">
          {view === "board" ? (
            <div className="flex min-h-0 flex-1 flex-col lg:overflow-y-auto lg:overscroll-contain">
              {boardContent}
            </div>
          ) : IS_MOCK && !initialSelectedTicketId ? (
            <div data-testid="approvals-queue" className="min-h-0 space-y-3 overflow-y-auto px-1 pb-24">
              {tab !== "project_task" &&
                requests
                  .filter((r) => (r.name + " " + r.campaign.name).toLowerCase().includes(query.trim().toLowerCase()))
                  .map((r) => (
                    <button
                      key={r.campaign.id + r.id}
                      type="button"
                      onClick={() => showRequest(r)}
                      className="flex w-full items-center justify-between gap-3 rounded-xl border bg-card p-3.5 text-left text-xs shadow-xs hover:border-zinc-400"
                    >
                      <div className="min-w-0">
                        <span className="inline-flex items-center rounded-md bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800">
                          {r.id === 1 ? "Script Review" : "Trend Shortlist"}
                        </span>
                        <strong className="mt-1 block text-sm text-foreground">{r.name}</strong>
                        <span className="text-muted-foreground">{r.campaign.name}</span>
                      </div>
                      <span className="shrink-0 font-semibold text-primary">Review →</span>
                    </button>
                  ))}
              {boardCards.length ? boardCards.map(card=><div key={card.id}>{renderBoardCard(card)}</div>) : boardContent}
            </div>
          ) : (
          <ResizableSplitPane
            storageKey="approvals"
            defaultLeftPercent={34}
            minLeftPx={280}
            minRightPx={420}
            disableInnerScroll
            className="min-h-0 flex-1"
            leftClassName={cn("min-h-0", mobilePane === "detail" && "hidden lg:flex")}
            rightClassName={cn("min-h-0", mobilePane === "list" && "hidden lg:flex")}
            left={
            <div
              data-testid="approvals-queue"
              className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-border-strong/75 bg-card shadow-xs"
            >
              {filteredTickets.length === 0 ? (
                <EmptyState
                  className="flex-1"
                  tone="muted"
                  icon={<CheckCircle2Icon strokeWidth={1.75} />}
                  title="No tickets match this view"
                  description="Try switching categories or clearing your search filter."
                />
              ) : (
                <>
                  <ul
                    data-testid="approvals-list-scroll"
                    className="min-h-0 flex-1 divide-y divide-border/80 lg:overflow-y-auto lg:overscroll-contain"
                  >
                    {visibleTickets.map((ticket) => {
                      const selected = selectedTicket?.id === ticket.id
                      const kMeta = kindMeta(ticket.kind)
                      const sMeta = statusMeta(ticket.status, ticket.kind)
                      const revoked = ticket.assignee.status !== "active"
                      return (
                        <li key={ticket.id}>
                          <button
                            type="button"
                            data-testid={`ticket-row-${ticket.id}`}
                            aria-current={selected ? "true" : undefined}
                            onClick={() => handleSelectTicket(ticket.id)}
                            className={cn(
                              "flex w-full cursor-pointer items-start gap-3 px-4 py-3.5 text-left transition-colors outline-none focus-visible:bg-muted/70",
                              selected ? "bg-muted/60" : "hover:bg-muted/35",
                            )}
                          >
                            <div className="mt-0.5 shrink-0">
                              {ticket.requestedBy.kind === "agent" ? (
                                <span className="block size-8 overflow-hidden rounded-full ring-1 ring-border">
                                  <AgentArt id={ticket.requestedBy.id} size={32} />
                                </span>
                              ) : (
                                <span className="grid size-8 place-items-center rounded-full border border-border bg-muted text-foreground/70">
                                  <UserIcon className="size-4" strokeWidth={1.75} aria-hidden="true" />
                                </span>
                              )}
                            </div>

                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex min-w-0 items-center gap-1.5">
                                  <span className="font-mono text-[11px] font-medium text-muted-foreground">
                                    {ticket.id}
                                  </span>
                                  <span className="rounded bg-muted px-1.5 py-0.5 text-[10.5px] font-medium text-foreground/80">
                                    {kMeta.shortLabel}
                                  </span>
                                </div>
                                <span className="shrink-0 text-[11px] text-muted-foreground tabular-nums">
                                  {formatTicketTime(ticket.createdAt)}
                                </span>
                              </div>

                              <p className="mt-1 line-clamp-2 text-[13.5px] leading-snug font-semibold text-foreground">
                                {ticket.title}
                              </p>

                              <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-muted-foreground">
                                <span className="truncate">{ticket.projectName}</span>
                                <span aria-hidden="true">·</span>
                                <span className={cn("truncate", revoked && "font-medium text-destructive")}>
                                  {ticket.assignee.name}
                                  {revoked ? " · Access revoked" : ""}
                                </span>
                              </div>

                              {(ticket.status !== "pending" || revoked) && (
                                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                                  {ticket.status !== "pending" && (
                                    <span
                                      className={cn(
                                        "inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-[11px] font-medium",
                                        sMeta.badge,
                                      )}
                                    >
                                      <span className={cn("size-1.5 rounded-full", sMeta.dot)} aria-hidden="true" />
                                      {sMeta.label}
                                    </span>
                                  )}
                                  {revoked && ticket.status === "pending" && (
                                    <span className="inline-flex items-center gap-1 rounded-md bg-danger-soft px-2 py-0.5 text-[11px] font-medium text-destructive">
                                      <ShieldAlertIcon className="size-3" strokeWidth={1.75} aria-hidden="true" />
                                      Approver revoked
                                    </span>
                                  )}
                                </div>
                              )}
                            </div>
                          </button>
                        </li>
                      )
                    })}
                  </ul>

                  <ListPaginationBar
                    total={filteredTickets.length}
                    shown={visibleTickets.length}
                    pageSize={APPROVALS_PAGE_SIZE}
                    itemLabel="tickets"
                    testId="approvals-pagination"
                    onLoadMore={() => setVisibleLimit((n) => n + APPROVALS_PAGE_SIZE)}
                  />
                </>
              )}
            </div>
            }
            right={
            <div
              data-testid="ticket-detail"
              className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-xl border border-border-strong/75 bg-card shadow-xs"
            >
              {!selectedTicket || !authority ? (
                <div className="flex min-h-[360px] flex-1 flex-col items-center justify-center p-8 text-center">
                  <p className="text-[14px] font-medium text-foreground">Select a ticket to review</p>
                  <p className="mt-1 text-[12.5px] text-muted-foreground">
                    Full metadata, attached artifacts, and approval controls appear here.
                  </p>
                </div>
              ) : (
                <article className="flex min-h-0 flex-1 flex-col overflow-hidden">
                  {/* Fixed Detail Header */}
                  <div
                    data-testid="approval-detail-header"
                    className="flex shrink-0 flex-col gap-2.5 border-b border-border/80 bg-card px-5 py-4"
                  >
                    <button
                      type="button"
                      onClick={() => setMobilePane("list")}
                      className="inline-flex w-fit cursor-pointer items-center gap-1.5 text-[12.5px] font-medium text-muted-foreground hover:text-foreground lg:hidden"
                    >
                      <ArrowLeftIcon className="size-3.5" strokeWidth={1.75} aria-hidden="true" />
                      Back to queue
                    </button>

                    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-[12px] font-semibold text-muted-foreground">
                            {selectedTicket.id}
                          </span>
                          <span className="rounded-md bg-muted px-2 py-0.5 text-[11.5px] font-medium text-foreground/80">
                            {kindMeta(selectedTicket.kind).label}
                          </span>
                          {(() => {
                            const sMeta = statusMeta(selectedTicket.status, selectedTicket.kind)
                            return (
                              <span
                                data-testid="ticket-status-badge"
                                className={cn(
                                  "inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-[11.5px] font-medium",
                                  sMeta.badge,
                                )}
                              >
                                <span className={cn("size-1.5 rounded-full", sMeta.dot)} aria-hidden="true" />
                                {sMeta.label}
                              </span>
                            )
                          })()}
                        </div>
                        <h2 className="mt-1.5 text-[17px] leading-snug font-semibold tracking-[-0.015em] text-foreground">
                          {selectedTicket.title}
                        </h2>
                      </div>

                      {/* Header Right Controls */}
                      <div className="flex flex-wrap items-center gap-2">
                        {isAdmin && selectedTicket.status === "pending" && (
                          <ListSelect
                            ariaLabel="Reassign ticket"
                            testId="reassign-ticket-select"
                            value={
                              TEAM_ASSIGNEE_DIRECTORY.some((m) => m.id === selectedTicket.assignee.id)
                                ? selectedTicket.assignee.id
                                : ""
                            }
                            onChange={(val) => {
                              if (val) handleReassign(selectedTicket, val)
                            }}
                            options={reassignOptions}
                            className="w-40"
                          />
                        )}

                        {selectedTicket.linkedRunId && (
                          <a
                            href={openRunHref(selectedTicket)}
                            onClick={(e) => {
                              if (!onNavigateCompany) return
                              e.preventDefault()
                              onNavigateCompany(openRunHref(selectedTicket))
                            }}
                            className="inline-flex h-8 items-center gap-1 rounded-lg border border-border-strong/80 bg-background/70 px-2.5 text-[12px] font-medium text-foreground transition-colors hover:bg-muted"
                          >
                            <span className="font-mono text-[11.5px]">{selectedTicket.linkedRunId}</span>
                            <ArrowUpRightIcon className="size-3.5 text-foreground/60" strokeWidth={1.75} aria-hidden="true" />
                          </a>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Scrollable Detail Body */}
                  <div
                    data-testid="approval-detail-scroll"
                    className="min-h-0 flex-1 space-y-4 px-5 py-4 lg:overflow-y-auto lg:overscroll-contain"
                  >
                    {/* Revoked Approver Alert */}
                    {authority.revokedAssignee && (
                      <div
                        role="alert"
                        data-testid="revoked-approver-alert"
                        className="flex items-start gap-2.5 rounded-lg border border-destructive/30 bg-danger-soft/60 px-3.5 py-3 text-[13px] text-destructive"
                      >
                        <ShieldAlertIcon className="mt-0.5 size-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                        <p className="leading-snug font-medium">
                          {isAdmin
                            ? `Original approver (${selectedTicket.assignee.name}) access revoked — Org Admin can approve directly or reassign.`
                            : authority.blockedReason}
                        </p>
                      </div>
                    )}

                    {/* Structured Ticket Metadata Grid */}
                    <dl
                      data-testid="ticket-metadata-grid"
                      className="grid grid-cols-1 gap-x-5 gap-y-3 rounded-lg border border-border/80 bg-muted/25 p-4 text-[12.5px] sm:grid-cols-2 lg:grid-cols-3"
                    >
                      <div>
                        <dt className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
                          Project
                        </dt>
                        <dd className="mt-1 font-medium text-foreground">
                          {selectedTicket.projectHref ? (
                            <a
                              href={selectedTicket.projectHref}
                              className="inline-flex items-center gap-1 hover:underline"
                            >
                              {selectedTicket.projectName}
                              <ExternalLinkIcon className="size-3 text-muted-foreground" strokeWidth={1.75} aria-hidden="true" />
                            </a>
                          ) : (
                            selectedTicket.projectName
                          )}
                        </dd>
                      </div>

                      <div>
                        <dt className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
                          Requested by
                        </dt>
                        <dd className="mt-1 flex items-center gap-1.5 font-medium text-foreground">
                          {selectedTicket.requestedBy.kind === "agent" ? (
                            <>
                              <span className="block size-4.5 overflow-hidden rounded-full ring-1 ring-border">
                                <AgentArt id={selectedTicket.requestedBy.id} size={18} />
                              </span>
                              <span>
                                {selectedTicket.requestedBy.name}
                                {selectedTicket.requestedBy.versionLabel
                                  ? ` ${selectedTicket.requestedBy.versionLabel}`
                                  : ""}
                              </span>
                            </>
                          ) : (
                            <span>{selectedTicket.requestedBy.name}</span>
                          )}
                        </dd>
                      </div>

                      <div>
                        <dt className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
                          Assigned to
                        </dt>
                        <dd className="mt-1 font-medium text-foreground">
                          <span>{selectedTicket.assignee.name}</span>
                          <span className="ml-1.5 text-[11.5px] font-normal text-muted-foreground">
                            {selectedTicket.assignee.role}
                          </span>
                          {selectedTicket.assignee.status !== "active" && (
                            <span className="ml-1.5 font-semibold text-destructive">· Access revoked</span>
                          )}
                        </dd>
                      </div>

                      <div>
                        <dt className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
                          Created
                        </dt>
                        <dd className="mt-1 text-foreground/85 tabular-nums">
                          {formatTicketTime(selectedTicket.createdAt)} UTC
                        </dd>
                      </div>

                      <div>
                        <dt className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
                          {selectedTicket.expiresAt ? "Expires" : "Due"}
                        </dt>
                        <dd className="mt-1 text-foreground/85 tabular-nums">
                          {selectedTicket.expiresAt
                            ? `${formatTicketTime(selectedTicket.expiresAt)} UTC`
                            : selectedTicket.dueAt
                              ? `${formatTicketTime(selectedTicket.dueAt)} UTC`
                              : "No expiry"}
                        </dd>
                      </div>

                      {selectedTicket.go && (
                        <div>
                          <dt className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
                            Tool &amp; Target
                          </dt>
                          <dd className="mt-1 text-foreground/90">
                            <span className="font-mono text-[12px] font-medium">{selectedTicket.go.tool}</span>
                            <span className="block truncate text-[11.5px] text-muted-foreground">
                              {selectedTicket.go.targetChannel}
                            </span>
                          </dd>
                        </div>
                      )}

                      {selectedTicket.go && (
                        <div>
                          <dt className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
                            Content hash
                          </dt>
                          <dd className="mt-1 font-mono text-[11.5px] text-foreground/85">
                            {selectedTicket.go.contentHash} · rev {selectedTicket.go.revision}
                          </dd>
                        </div>
                      )}

                      {selectedTicket.go && (
                        <div className="sm:col-span-2">
                          <dt className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
                            Idempotency lock
                          </dt>
                          <dd className="mt-1 font-mono text-[11.5px] text-foreground/85">
                            {selectedTicket.go.idempotencyKey} ({selectedTicket.go.checkpointRef})
                          </dd>
                        </div>
                      )}

                      <div className="border-t border-border/70 pt-2.5 sm:col-span-2 lg:col-span-3">
                        <dt className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
                          Reason
                        </dt>
                        <dd className="mt-1 text-[13px] leading-relaxed text-foreground/90">
                          {selectedTicket.reason}
                        </dd>
                      </div>
                    </dl>

                    {/* Artifact Viewer */}
                    {selectedTicket.artifact && (
                      <ArtifactPreviewCard key={selectedTicket.id} artifact={selectedTicket.artifact} />
                    )}

                    {/* Daily Brain Digest Lessons */}
                    {selectedTicket.kind === "brain_digest" && selectedTicket.digestLessons && (
                      <section
                        data-testid="digest-lessons-panel"
                        className="rounded-xl border border-border-strong/75 bg-card"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/80 px-4 py-3">
                          <div className="flex items-center gap-2">
                            <SparklesIcon className="size-4 text-foreground/65" strokeWidth={1.75} aria-hidden="true" />
                            <h3 className="text-[13.5px] font-semibold text-foreground">
                              Flagged lessons ({pendingDigestCount} pending of {selectedTicket.digestLessons.length})
                            </h3>
                          </div>
                        </div>

                        <ul className="divide-y divide-border/80">
                          {selectedTicket.digestLessons.map((lesson) => (
                            <li
                              key={lesson.id}
                              data-testid={`digest-lesson-${lesson.id}`}
                              className="flex flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-start sm:justify-between"
                            >
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-2">
                                  <span className="block size-5 overflow-hidden rounded-full ring-1 ring-border">
                                    <AgentArt id={lesson.agentId} size={20} />
                                  </span>
                                  <span className="text-[12px] font-semibold text-foreground">
                                    {lesson.agentName}
                                  </span>
                                  <span className="text-[12px] text-muted-foreground">· {lesson.title}</span>
                                </div>
                                <p className="mt-1.5 text-[13px] leading-relaxed text-foreground/90">
                                  {lesson.proposedRule}
                                </p>
                                <p className="mt-1 text-[12px] text-muted-foreground">{lesson.evidence}</p>
                              </div>

                              <div className="flex shrink-0 items-center gap-2">
                                {lesson.status === "pending" ? (
                                  <>
                                    <button
                                      type="button"
                                      disabled={!authority.canApprove}
                                      onClick={() => handleDigestDecision(selectedTicket, lesson.id, "approved")}
                                      className="inline-flex h-7.5 cursor-pointer items-center gap-1 rounded-md border border-border-strong bg-foreground px-2.5 text-[12px] font-medium text-background transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45"
                                    >
                                      <CheckIcon className="size-3.5" strokeWidth={2} aria-hidden="true" />
                                      Approve
                                    </button>
                                    <button
                                      type="button"
                                      disabled={!authority.canApprove}
                                      onClick={() => handleDigestDecision(selectedTicket, lesson.id, "dismissed")}
                                      className="inline-flex h-7.5 cursor-pointer items-center rounded-md border border-border-strong/80 bg-background px-2.5 text-[12px] font-medium text-muted-foreground hover:bg-muted hover:text-foreground disabled:cursor-not-allowed disabled:opacity-45"
                                    >
                                      Dismiss
                                    </button>
                                  </>
                                ) : (
                                  <span
                                    className={cn(
                                      "rounded-md px-2 py-0.5 text-[11.5px] font-medium",
                                      lesson.status === "approved"
                                        ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                                        : "bg-muted text-muted-foreground",
                                    )}
                                  >
                                    {lesson.status === "approved" ? "Approved · Saved to Brain" : "Dismissed"}
                                  </span>
                                )}
                              </div>
                            </li>
                          ))}
                        </ul>
                      </section>
                    )}

                    {/* Audit Trail */}
                    <section aria-label="Audit trail" className="border-t border-border/80 pt-4">
                      <h3 className="flex items-center gap-1.5 text-[12px] font-semibold tracking-wide text-muted-foreground uppercase">
                        <ClockIcon className="size-3.5" strokeWidth={1.75} aria-hidden="true" />
                        Audit trail
                      </h3>
                      <ol className="mt-2.5 space-y-2.5">
                        {selectedTicket.auditTrail.map((entry) => (
                          <li key={entry.id} className="flex items-start justify-between gap-3 text-[12.5px]">
                            <div className="min-w-0">
                              <span className="font-medium text-foreground">{entry.actor}</span>
                              <span className="text-muted-foreground"> · {entry.action}</span>
                              {entry.note && (
                                <p className="mt-0.5 text-[12px] text-muted-foreground">{entry.note}</p>
                              )}
                            </div>
                            <span className="shrink-0 text-[11.5px] text-muted-foreground tabular-nums">
                              {formatTicketTime(entry.at)}
                            </span>
                          </li>
                        ))}
                      </ol>
                    </section>
                  </div>

                  {/* Fixed Sticky Bottom Action Footer */}
                  <div
                    data-testid="approval-action-footer"
                    className="shrink-0 border-t border-border/80 bg-card px-5 py-3.5"
                  >
                    {selectedTicket.kind === "go_approval" && selectedTicket.status === "pending" && (
                      <div className="space-y-3">
                        {changeFormTicketId === selectedTicket.id && (
                          <div
                            data-testid="change-request-form"
                            className="rounded-lg border border-border-strong/80 bg-muted/30 p-3.5"
                          >
                            <label
                              htmlFor="change-request-reason"
                              className="block text-[12.5px] font-semibold text-foreground"
                            >
                              What should change before re-submitting?
                            </label>
                            <textarea
                              id="change-request-reason"
                              aria-label="Change request reason"
                              rows={2}
                              value={changeReason}
                              onChange={(e) => setChangeReason(e.target.value)}
                              placeholder="Invalidates this GO snapshot and creates a linked Revision Task…"
                              className="mt-2 w-full rounded-lg border border-border-strong/80 bg-card px-3 py-2 text-[13px] text-foreground placeholder:text-muted-foreground outline-none focus:border-primary/60"
                            />
                            <div className="mt-2.5 flex items-center gap-2">
                              <button
                                type="button"
                                data-testid="submit-change-request-btn"
                                disabled={!changeReason.trim()}
                                onClick={() => handleSubmitChangeRequest(selectedTicket)}
                                className="inline-flex h-8 cursor-pointer items-center rounded-md bg-foreground px-3 text-[12.5px] font-medium text-background transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45"
                              >
                                Submit change request
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setChangeFormTicketId(null)
                                  setChangeReason("")
                                }}
                                className="inline-flex h-8 cursor-pointer items-center rounded-md px-2.5 text-[12.5px] font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
                              >
                                Cancel
                              </button>
                            </div>
                          </div>
                        )}

                        <div className="flex flex-wrap items-center gap-2.5">
                          <button
                            type="button"
                            data-testid="approve-go-btn"
                            disabled={!authority.canApprove}
                            onClick={() => handleApproveGo(selectedTicket)}
                            className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg bg-primary px-4 text-[13px] font-semibold text-primary-foreground shadow-2xs transition-colors hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-45"
                          >
                            <CheckIcon className="size-4" strokeWidth={2} aria-hidden="true" />
                            {isAdmin && authority.revokedAssignee
                              ? "Approve on behalf (Admin)"
                              : isAdmin && authority.isAdminOverride
                                ? "Approve (Admin override)"
                                : "Approve & GO"}
                          </button>

                          <button
                            type="button"
                            data-testid="request-changes-btn"
                            disabled={!authority.canApprove}
                            onClick={() =>
                              setChangeFormTicketId((prev) =>
                                prev === selectedTicket.id ? null : selectedTicket.id,
                              )
                            }
                            className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-border-strong/80 bg-card px-3.5 text-[13px] font-medium text-foreground transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-45"
                          >
                            Request changes
                          </button>

                          <button
                            type="button"
                            data-testid="reject-go-btn"
                            disabled={!authority.canApprove}
                            onClick={() => handleRejectGo(selectedTicket)}
                            className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-border-strong/70 bg-card px-3 text-[13px] font-medium text-muted-foreground transition-colors hover:border-destructive/40 hover:text-destructive disabled:cursor-not-allowed disabled:opacity-45"
                          >
                            <XCircleIcon className="size-3.5" strokeWidth={1.75} aria-hidden="true" />
                            Reject
                          </button>
                        </div>
                      </div>
                    )}

                    {selectedTicket.kind === "go_approval" && selectedTicket.status === "approved_executing" && (
                      <div className="inline-flex items-center gap-2 text-[13px] font-medium text-primary">
                        <Loader2Icon className="size-4 animate-spin" strokeWidth={2} aria-hidden="true" />
                        Approved · Executing action under idempotency lock…
                      </div>
                    )}

                    {selectedTicket.kind === "brain_digest" && selectedTicket.status === "pending" && (
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[12.5px] text-muted-foreground">
                        <span>
                          {pendingDigestCount} pending lesson{pendingDigestCount === 1 ? "" : "s"} in this digest.
                        </span>
                        {pendingDigestCount > 0 && authority.canApprove && (
                          <button
                            type="button"
                            data-testid="digest-approve-all-btn"
                            onClick={() => handleApproveAllDigest(selectedTicket)}
                            className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg bg-primary px-3.5 text-[12.5px] font-semibold text-primary-foreground transition-colors hover:bg-primary-hover"
                          >
                            <CheckIcon className="size-3.5" strokeWidth={2} aria-hidden="true" />
                            Approve all lessons
                          </button>
                        )}
                      </div>
                    )}

                    {selectedTicket.kind === "project_task" && (
                      <div className="flex flex-wrap items-center gap-2.5">
                        {selectedTicket.status === "pending" && (
                          <button
                            type="button"
                            data-testid="complete-task-btn"
                            disabled={!authority.canApprove}
                            onClick={() => handleCompleteTask(selectedTicket)}
                            className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg bg-foreground px-4 text-[13px] font-semibold text-background transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45"
                          >
                            <CheckIcon className="size-4" strokeWidth={2} aria-hidden="true" />
                            Mark complete
                          </button>
                        )}
                        {selectedTicket.projectHref && (
                          <a
                            href={selectedTicket.projectHref}
                            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border-strong/80 bg-card px-3.5 text-[13px] font-medium text-foreground transition-colors hover:bg-muted"
                          >
                            Open in Project
                            <ExternalLinkIcon className="size-3.5 text-foreground/60" strokeWidth={1.75} aria-hidden="true" />
                          </a>
                        )}
                      </div>
                    )}

                    {isResolvedStatus(selectedTicket.status) && (
                      <p className="text-[12.5px] text-muted-foreground">
                        This ticket is resolved ({statusMeta(selectedTicket.status, selectedTicket.kind).label}). Audit history is preserved above.
                      </p>
                    )}
                  </div>
                </article>
              )}
            </div>
            }
          />
          )}
        </div>
      </div>

      {taskModalOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setTaskModalOpen(false)
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="New task"
            data-testid="new-task-modal"
            className="w-full max-w-md overflow-hidden rounded-2xl border border-border-strong/75 bg-card shadow-2xl"
          >
            <div className="flex h-11 items-center justify-between border-b border-border/75 px-4">
              <h2 className="text-[14px] font-semibold text-foreground">New Task</h2>
              <button
                type="button"
                aria-label="Close task creator"
                onClick={() => setTaskModalOpen(false)}
                className="grid size-7 cursor-pointer place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <XIcon className="size-4" strokeWidth={1.8} aria-hidden="true" />
              </button>
            </div>
            <form onSubmit={handleSubmitTask} className="space-y-3 p-4">
              <label className="block">
                <span className="mb-1 block text-[11.5px] font-semibold text-foreground">Title</span>
                <input
                  type="text"
                  data-testid="new-task-title-input"
                  value={taskTitle}
                  onChange={(event) => setTaskTitle(event.target.value)}
                  placeholder="Review launch checklist"
                  className="h-9 w-full rounded-lg border border-border-strong/75 bg-card px-3 text-[12.5px] text-foreground outline-none placeholder:text-muted-foreground focus:border-primary/60"
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-[11.5px] font-semibold text-foreground">
                  Note
                </span>
                <input
                  type="text"
                  data-testid="new-task-subtitle-input"
                  value={taskSubtitle}
                  onChange={(event) => setTaskSubtitle(event.target.value)}
                  placeholder="Short detail"
                  className="h-9 w-full rounded-lg border border-border-strong/75 bg-card px-3 text-[12.5px] text-foreground outline-none placeholder:text-muted-foreground focus:border-primary/60"
                />
              </label>
              <div className="grid grid-cols-2 gap-2.5">
                <div className="block">
                  <span className="mb-1 block text-[11.5px] font-semibold text-foreground">
                    Project
                  </span>
                  <RichSelect
                    ariaLabel="New task project"
                    testId="new-task-project-select"
                    size="md"
                    value={taskProjectId ?? "__company__"}
                    onChange={(val) =>
                      setTaskProjectId(val === "__company__" ? null : val)
                    }
                    options={[
                      ...(isAdmin
                        ? [{ value: "__company__", label: "Company", description: "Org-wide scope" }]
                        : []),
                      ...projectsList.map((project) => ({
                        value: project.id,
                        label: project.name,
                        description: "Project scope",
                      })),
                    ]}
                  />
                </div>
                <div className="block">
                  <span className="mb-1 block text-[11.5px] font-semibold text-foreground">
                    Priority
                  </span>
                  <RichSelect
                    ariaLabel="New task priority"
                    testId="new-task-priority-select"
                    size="md"
                    align="right"
                    value={taskPriority}
                    onChange={(val) =>
                      setTaskPriority(val as "high" | "normal")
                    }
                    options={[
                      { value: "normal", label: "Normal", dotClassName: "bg-sky-500" },
                      { value: "high", label: "High", dotClassName: "bg-rose-500" },
                    ]}
                  />
                </div>
              </div>
              <div>
                <span className="mb-1 block text-[11.5px] font-semibold text-foreground">
                  Due date
                </span>
                <DatePicker
                  testId="new-task-due-input"
                  ariaLabel="New task due date"
                  value={parseIsoDate(taskDueLabel)?.iso ?? ""}
                  placeholder={taskDueLabel || "Select due date"}
                  onChange={(iso) => setTaskDueLabel(iso || "This week")}
                  size="md"
                  className="w-full"
                />
              </div>
              <div className="flex items-center justify-end gap-2 border-t border-border/75 pt-3">
                <button
                  type="button"
                  onClick={() => setTaskModalOpen(false)}
                  className="inline-flex h-8 cursor-pointer items-center rounded-lg px-3 text-[12px] font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  data-testid="new-task-submit-btn"
                  disabled={!taskTitle.trim()}
                  className="inline-flex h-8 cursor-pointer items-center rounded-lg bg-primary px-3 text-[12px] font-semibold text-primary-foreground hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-45"
                >
                  Create Task
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {composerOpen ? (
        <PostComposerModal
          orgSlug={org.slug}
          orgName={org.name}
          scope={contentScope}
          projects={projectsList.map((project) => ({ id: project.id, name: project.name }))}
          defaultProjectId={defaultProjectId}
          defaultProjectName={defaultProjectName}
          editItem={composerEditItem}
          onSaved={(_saved, message) => {
            setToast(message)
            setComposerOpen(false)
            setComposerEditItem(null)
          }}
          onClose={() => {
            setComposerOpen(false)
            setComposerEditItem(null)
          }}
        />
      ) : null}

      {detailItem ? (
        <ContentItemDetailModal decision={IS_MOCK}
          item={detailItem}
          orgName={org.name}
          onClose={() => setDetailItemId(null)}
          onEdit={(item) => {
            setDetailItemId(null)
            setEditorId(item.id)
          }}
          onMutated={(_item, message) => setToast(message)}
          onOpenSource={(href) => onNavigateCompany?.(href)}
        />
      ) : null}

      {detailTask ? (
        <TaskDetailModal
          key={detailTask.id}
          task={detailTask}
          isAdmin={isAdmin}
          projects={projectsList}
          onSave={(patch, message) => {
            updateOperationalTask(org.slug, detailTask.id, patch)
            setDetailTaskId(null)
            setToast(message ?? "Task updated.")
          }}
          onDelete={() => {
            deleteOperationalTask(org.slug, detailTask.id)
            setDetailTaskId(null)
            setToast("Task deleted.")
          }}
          onClose={() => setDetailTaskId(null)}
        />
      ) : null}

      <FloatingStatusToast
        message={toast ?? notice}
        onDismiss={() => {
          setToast(null)
          setNotice(null)
        }}
        testId="approvals-toast"
      />
    </section>
  )
}
