"use client"

import * as React from "react"
import {
  ArrowUpRightIcon,
  CalendarDaysIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  PlusIcon,
} from "lucide-react"
import type { Company, EntryProject } from "../../lib/entry-path"
import { clearPinScreenContext, publishPinScreenContext } from "../../lib/pin-widget"
import { cn } from "../../lib/utils"
import { ListSearchInput } from "../shell/list-controls"
import { FloatingStatusToast } from "../ui/floating-status-toast"
import { ContentItemDetailModal, PostComposerModal } from "../content-os"
import { APPROVAL_LABELS, APPROVAL_PILL_CLASSES, AssetImg, GridBackdrop } from "../content-os/shared"
import { ALL_SCHEDULE_PLATFORMS, PLATFORM_META, PlatformIcon } from "./platform-badge"
import {
  NoDateDrawer,
  ScheduleCalendarGrid,
  ScheduleFilterPopover,
  WEEKDAY_LABELS,
  buildScheduleMonthCells,
  formatDateKey,
  formatMonthTitle,
  type ScheduleFilterGroup,
} from "./schedule-content-parts"
import {
  filterContentItems,
  getServerContentItems,
  loadContentItems,
  scheduleContentItem,
  subscribeContentItems,
  type ContentApprovalStatus,
  type ContentItem,
  type ContentPlatform,
  type ContentScopeContext,
} from "../../lib/content-os"

export type ProjectScheduleTab = "calendar" | "timeline" | "jobs"

const APPROVAL_STATUSES: readonly ContentApprovalStatus[] = [
  "draft",
  "waiting_go",
  "approved",
  "changes_requested",
]

type ProjectFacets = {
  search: string
  channels: readonly ContentPlatform[]
  statuses: readonly ContentApprovalStatus[]
}

function matchesFacets(item: ContentItem, facets: ProjectFacets): boolean {
  if (facets.channels.length > 0 && !facets.channels.includes(item.platform)) return false
  if (facets.statuses.length > 0 && !facets.statuses.includes(item.approvalStatus)) return false
  const q = facets.search.trim().toLowerCase()
  if (q) {
    const haystack = `${item.title} ${item.copy} ${item.campaignName ?? ""} ${item.author}`.toLowerCase()
    if (!haystack.includes(q)) return false
  }
  return true
}

export function ProjectScheduleView({
  org,
  project,
  initialTab = "calendar",
  referenceDate,
  initialNoDateOpen = false,
  initialDetailItemId = null,
}: {
  org: Company
  project: EntryProject
  initialTab?: ProjectScheduleTab
  referenceDate?: Date
  initialNoDateOpen?: boolean
  initialDetailItemId?: string | null
}) {
  const isAdmin = org.canCreate || ["owner", "admin"].includes(project.role)
  const todayRef = React.useMemo(() => referenceDate ?? new Date(), [referenceDate])
  const todayKey = React.useMemo(
    () => formatDateKey(new Date(Date.UTC(todayRef.getFullYear(), todayRef.getMonth(), todayRef.getDate()))),
    [todayRef],
  )

  const scope = React.useMemo<ContentScopeContext>(
    () => ({
      activeProjectId: project.id,
      showAllCompany: false,
      canSeeAllProjects: false,
      allowedProjectIds: [project.id],
    }),
    [project.id],
  )

  const subscribe = React.useCallback(
    (listener: () => void) => subscribeContentItems(org.slug, listener),
    [org.slug],
  )
  const getSnapshot = React.useCallback(
    () => loadContentItems(org.slug, project.id, project.name),
    [org.slug, project.id, project.name],
  )
  const getServerSnapshot = React.useCallback(
    () => getServerContentItems(org.slug, project.id, project.name),
    [org.slug, project.id, project.name],
  )
  const storeItems = React.useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot)

  const [tab, setTab] = React.useState<ProjectScheduleTab>(initialTab)
  const [search, setSearch] = React.useState("")
  const [channelFilters, setChannelFilters] = React.useState<ContentPlatform[]>([])
  const [statusFilters, setStatusFilters] = React.useState<ContentApprovalStatus[]>([])
  const [calMonth, setCalMonth] = React.useState<{ year: number; month: number }>(() => ({
    year: todayRef.getFullYear(),
    month: todayRef.getMonth(),
  }))
  const [noDateOpen, setNoDateOpen] = React.useState(initialNoDateOpen)
  const [composerOpen, setComposerOpen] = React.useState(false)
  const [composerDate, setComposerDate] = React.useState<string | null>(null)
  const [composerEditItem, setComposerEditItem] = React.useState<ContentItem | null>(null)
  const [detailItemId, setDetailItemId] = React.useState<string | null>(initialDetailItemId)
  const [toast, setToast] = React.useState<string | null>(null)

  const scopedItems = React.useMemo(
    () => filterContentItems(storeItems, scope, { sort: "updated" }),
    [scope, storeItems],
  )

  const facets = React.useMemo<ProjectFacets>(
    () => ({ search, channels: channelFilters, statuses: statusFilters }),
    [channelFilters, search, statusFilters],
  )

  const filteredItems = React.useMemo(
    () => scopedItems.filter((item) => matchesFacets(item, facets)),
    [facets, scopedItems],
  )

  const scheduledItems = React.useMemo(
    () =>
      filteredItems
        .filter((item) => Boolean(item.scheduledDate))
        .sort((a, b) => {
          const dateDiff = (a.scheduledDate ?? "9999-12-31").localeCompare(
            b.scheduledDate ?? "9999-12-31",
          )
          if (dateDiff !== 0) return dateDiff
          return (a.scheduledTime ?? "99:99").localeCompare(b.scheduledTime ?? "99:99")
        }),
    [filteredItems],
  )

  const unscheduledItems = React.useMemo(
    () =>
      scopedItems.filter(
        (item) => item.releaseStatus === "unscheduled" && matchesFacets(item, facets),
      ),
    [facets, scopedItems],
  )

  const calendarCells = React.useMemo(
    () => buildScheduleMonthCells(calMonth.year, calMonth.month, todayKey),
    [calMonth.month, calMonth.year, todayKey],
  )

  const filterGroups = React.useMemo<ScheduleFilterGroup[]>(() => {
    const groups: ScheduleFilterGroup[] = [
      {
        id: "channel",
        label: "Channels",
        values: channelFilters,
        options: ALL_SCHEDULE_PLATFORMS.map((platform) => ({
          value: platform,
          label: PLATFORM_META[platform].label,
          count: scopedItems.filter((item) => item.platform === platform).length,
          icon: <PlatformIcon platform={platform} size={14} />,
        })),
      },
      {
        id: "status",
        label: "Approval Status",
        values: statusFilters,
        options: APPROVAL_STATUSES.map((status) => ({
          value: status,
          label: APPROVAL_LABELS[status],
          count: scopedItems.filter((item) => item.approvalStatus === status).length,
        })),
      },
    ]
    return groups
  }, [channelFilters, scopedItems, statusFilters])

  const activeFilterCount = channelFilters.length + statusFilters.length

  const clearAllFilters = React.useCallback(() => {
    setChannelFilters([])
    setStatusFilters([])
  }, [])

  const detailItem = React.useMemo(
    () => (detailItemId ? (scopedItems.find((item) => item.id === detailItemId) ?? null) : null),
    [detailItemId, scopedItems],
  )

  React.useEffect(() => {
    publishPinScreenContext({
      section: "Project Schedule",
      tab: tab === "calendar" ? "Publishing Calendar" : tab === "timeline" ? "Upcoming Timeline" : "Project Jobs",
      entityId: detailItem?.id ?? project.id,
      entityTitle: detailItem?.title ?? project.name,
      summary: `${scheduledItems.length} dated posts and ${unscheduledItems.length} without a date scoped to ${project.name}.`,
      highlights: [`Scope: ${project.name}`, `${scheduledItems.length} dated posts`],
    })
    return () => clearPinScreenContext()
  }, [detailItem?.id, detailItem?.title, project.id, project.name, scheduledItems.length, tab, unscheduledItems.length])

  const shiftMonth = (delta: number) => {
    setCalMonth((prev) => {
      const next = new Date(Date.UTC(prev.year, prev.month + delta, 1))
      return { year: next.getUTCFullYear(), month: next.getUTCMonth() }
    })
  }

  const openComposer = (dateKey?: string, item?: ContentItem | null) => {
    setComposerDate(dateKey ?? null)
    setComposerEditItem(item ?? null)
    setComposerOpen(true)
  }

  return (
    <section
      data-testid="project-schedule"
      className="flex h-full min-h-0 flex-col overflow-hidden bg-muted/25"
    >
      <div
        data-testid="project-schedule-header"
        className="w-full shrink-0 border-b border-border bg-card px-4 sm:px-6"
      >
        <div className="w-full">
          <div className="flex min-h-[52px] flex-wrap items-center justify-between gap-2 py-2">
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="grid size-[30px] shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
                <CalendarDaysIcon className="size-4" strokeWidth={1.8} aria-hidden="true" />
              </span>
              <h1 className="truncate text-[18px] font-semibold tracking-tight text-foreground">
                Schedule
              </h1>
              <span
                data-testid="project-schedule-scope-pill"
                className="hidden shrink-0 rounded-full border border-border-strong/80 bg-muted/60 px-2 py-0.5 text-[11px] font-medium text-foreground/85 sm:inline-flex"
              >
                Scope: {project.name}
              </span>
            </div>
            <div className="flex max-w-full flex-wrap items-center gap-1.5">
              <a
                href={`/${org.slug}?section=schedule`}
                data-testid="view-company-schedules-link"
                className="hidden h-8 items-center gap-1 rounded-lg border border-border-strong/75 bg-card px-2.5 text-[11.5px] font-medium text-foreground hover:bg-muted md:inline-flex"
              >
                View all Company schedules
                <ArrowUpRightIcon className="size-3" strokeWidth={1.8} aria-hidden="true" />
              </a>
              <button
                type="button"
                data-testid="project-schedule-no-date-btn"
                onClick={() => setNoDateOpen(true)}
                className="inline-flex h-8 cursor-pointer items-center rounded-lg border border-border-strong/75 bg-card px-2.5 text-[12px] font-medium text-foreground hover:bg-muted"
              >
                Unscheduled ({unscheduledItems.length})
              </button>
              {isAdmin ? (
                <button
                  type="button"
                  data-testid="project-schedule-new-post-btn"
                  onClick={() => openComposer()}
                  className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg bg-primary px-3 text-[12px] font-semibold text-primary-foreground hover:bg-primary/90"
                >
                  <PlusIcon className="size-3.5" strokeWidth={2} aria-hidden="true" />
                  New Post
                </button>
              ) : null}
            </div>
          </div>

          <div className="flex h-[40px] items-center justify-between gap-3 border-t border-border/60">
            <div
              role="tablist"
              aria-label="Project schedule views"
              className="flex h-full items-center gap-4"
            >
              {(
                [
                  { id: "calendar" as const, label: "Calendar" },
                  { id: "timeline" as const, label: "Timeline" },
                  { id: "jobs" as const, label: "Project Jobs" },
                ]
              ).map((item) => {
                const active = tab === item.id
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    data-testid={`project-schedule-tab-${item.id}`}
                    onClick={() => setTab(item.id)}
                    className={cn(
                      "inline-flex h-full cursor-pointer items-center border-b-2 text-[12.5px] font-medium transition-colors",
                      active
                        ? "border-primary text-foreground"
                        : "border-transparent text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {item.label}
                  </button>
                )
              })}
            </div>
            <div className="flex items-center gap-1.5">
              <ListSearchInput
                ariaLabel="Search project schedule"
                testId="project-schedule-search"
                value={search}
                onChange={setSearch}
                placeholder="Search"
                className="w-28 min-w-0 sm:w-40"
              />
              <ScheduleFilterPopover
                testId="project-schedule-filter-popover"
                groups={filterGroups}
                activeCount={activeFilterCount}
                activeSummaryTestId="project-schedule-active-chips"
                align="right"
                onChange={(groupId, nextValues) => {
                  if (groupId === "channel") setChannelFilters(nextValues as ContentPlatform[])
                  else if (groupId === "status") {
                    setStatusFilters(nextValues as ContentApprovalStatus[])
                  }
                }}
                onReset={clearAllFilters}
              />
            </div>
          </div>

        </div>
      </div>

      <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
        {tab === "calendar" ? (
          <div className="mx-auto flex h-full min-h-0 w-full max-w-[1280px] flex-col px-4 py-4 sm:px-6 lg:px-8">
            <div
              data-testid="project-schedule-calendar"
              className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-border-strong/70 bg-card shadow-xs"
            >
              <div className="flex shrink-0 items-center justify-between gap-2 border-b border-border/80 px-4 py-2.5">
                <h2 className="text-[14px] font-semibold text-foreground">
                  {formatMonthTitle(calMonth.year, calMonth.month)}
                </h2>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    aria-label="Previous month"
                    onClick={() => shiftMonth(-1)}
                    className="grid size-7 cursor-pointer place-items-center rounded-md border border-border-strong/75 bg-card text-foreground/80 hover:bg-muted"
                  >
                    <ChevronLeftIcon className="size-3.5" strokeWidth={1.75} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setCalMonth({ year: todayRef.getFullYear(), month: todayRef.getMonth() })
                    }
                    className="h-7 cursor-pointer rounded-md border border-border-strong/75 bg-card px-2.5 text-[11.5px] font-medium text-foreground hover:bg-muted"
                  >
                    Today
                  </button>
                  <button
                    type="button"
                    aria-label="Next month"
                    onClick={() => shiftMonth(1)}
                    className="grid size-7 cursor-pointer place-items-center rounded-md border border-border-strong/75 bg-card text-foreground/80 hover:bg-muted"
                  >
                    <ChevronRightIcon className="size-3.5" strokeWidth={1.75} aria-hidden="true" />
                  </button>
                </div>
              </div>
              <div className="grid shrink-0 grid-cols-7 border-b border-border/80 bg-muted/30">
                {WEEKDAY_LABELS.map((day) => (
                  <div
                    key={day}
                    className="px-2 py-2 text-center text-[11px] font-semibold tracking-wide text-muted-foreground uppercase md:text-left"
                  >
                    {day}
                  </div>
                ))}
              </div>
              <ScheduleCalendarGrid
                cells={calendarCells}
                items={scheduledItems}
                onOpenItem={setDetailItemId}
                onAddDate={(dateKey) => openComposer(dateKey)}
                testId="project-schedule-calendar-grid"
              />
            </div>
          </div>
        ) : null}

        {tab === "timeline" ? (
          <div
            data-testid="project-schedule-timeline"
            className="mx-auto flex h-full min-h-0 w-full max-w-[1280px] flex-col px-4 py-4 sm:px-6 lg:px-8"
          >
            <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-border-strong/70 bg-card shadow-xs">
              {scheduledItems.length === 0 ? (
                <div className="flex flex-1 items-center justify-center p-6">
                  <div className="relative w-full max-w-md overflow-hidden rounded-2xl border border-border/75 bg-card px-6 py-10 text-center shadow-xs">
                    <GridBackdrop />
                    <div className="relative flex flex-col items-center">
                      <h2 className="text-[15px] font-semibold text-foreground">
                        Nothing scheduled yet
                      </h2>
                      <p className="mt-1 text-[12.5px] text-muted-foreground">
                        Add a dated post to see the timeline.
                      </p>
                    </div>
                  </div>
                </div>
              ) : (
                <ul className="min-h-0 flex-1 divide-y divide-border/65 overflow-y-auto overscroll-contain">
                  {scheduledItems.map((item) => (
                    <li key={item.id}>
                      <button
                        type="button"
                        data-testid={`project-timeline-row-${item.id}`}
                        onClick={() => setDetailItemId(item.id)}
                        className="flex w-full cursor-pointer items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-muted/35"
                      >
                        <div className="size-11 shrink-0 overflow-hidden rounded-lg border border-border/60 bg-muted">
                          {item.mediaUrl ? (
                            <AssetImg src={item.mediaUrl} alt={item.title} className="size-full object-cover" />
                          ) : null}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-[13px] font-medium text-foreground">
                            {item.title}
                          </div>
                          <div className="mt-0.5 text-[11.5px] text-muted-foreground">
                            {item.scheduledDate ?? "No date"}
                            {item.scheduledTime ? ` · ${item.scheduledTime}` : ""}
                          </div>
                        </div>
                        <span
                          className={cn(
                            "shrink-0 rounded-md px-1.5 py-0.5 text-[10.5px] font-medium",
                            APPROVAL_PILL_CLASSES[item.approvalStatus],
                          )}
                        >
                          {APPROVAL_LABELS[item.approvalStatus]}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        ) : null}

        {tab === "jobs" ? (
          <div
            data-testid="project-schedule-jobs"
            className="mx-auto flex h-full min-h-0 w-full max-w-[1280px] flex-col px-4 py-4 sm:px-6 lg:px-8"
          >
            <div className="relative overflow-hidden rounded-xl border border-border/75 bg-card p-6 text-center shadow-xs">
              <GridBackdrop />
              <div className="relative flex flex-col items-center">
                <h2 className="text-[15px] font-semibold text-foreground">
                  Recurring jobs live in Workflows
                </h2>
                <p className="mt-1 text-[12.5px] text-muted-foreground">
                  Manage scheduled automations for {project.name}.
                </p>
                <a
                  href={`/${org.slug}?section=workflows&tab=recurring`}
                  className="mt-4 inline-flex h-8 items-center gap-1.5 rounded-lg border border-border-strong/75 bg-card px-3 text-[12px] font-medium text-foreground hover:bg-muted"
                >
                  Open Recurring Jobs
                  <ArrowUpRightIcon className="size-3.5" strokeWidth={1.8} aria-hidden="true" />
                </a>
              </div>
            </div>
          </div>
        ) : null}
      </div>

      <NoDateDrawer
        open={noDateOpen}
        items={unscheduledItems}
        onClose={() => setNoDateOpen(false)}
        onAssign={(itemId, date) => {
          scheduleContentItem(org.slug, itemId, date, "09:30")
          setToast("Post scheduled.")
        }}
        onOpenItem={(itemId) => {
          setNoDateOpen(false)
          setDetailItemId(itemId)
        }}
        testId="project-schedule-no-date-drawer"
      />

      {composerOpen ? (
        <PostComposerModal
          orgSlug={org.slug}
          orgName={org.name}
          scope={scope}
          projects={[{ id: project.id, name: project.name }]}
          defaultProjectId={project.id}
          defaultProjectName={project.name}
          editItem={composerEditItem}
          prefillDate={composerDate}
          onSaved={(_saved, message) => {
            setToast(message)
            setComposerOpen(false)
            setComposerEditItem(null)
            setComposerDate(null)
          }}
          onClose={() => {
            setComposerOpen(false)
            setComposerEditItem(null)
            setComposerDate(null)
          }}
        />
      ) : null}

      {detailItem ? (
        <ContentItemDetailModal
          item={detailItem}
          orgName={org.name}
          onClose={() => setDetailItemId(null)}
          onEdit={(item) => {
            setDetailItemId(null)
            setComposerEditItem(item)
            setComposerOpen(true)
          }}
          onMutated={(_item, message) => setToast(message)}
        />
      ) : null}

      <FloatingStatusToast
        message={toast}
        onDismiss={() => setToast(null)}
        testId="project-schedule-toast"
      />
    </section>
  )
}
