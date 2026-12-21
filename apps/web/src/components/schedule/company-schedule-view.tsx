"use client"

import { IS_MOCK } from "@/lib/data/client"
import * as React from "react"
import {
  ArrowUpRightIcon,
  CalendarDaysIcon,
  CalendarIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  ListIcon,
  PlusIcon,
} from "lucide-react"
import type { Company } from "../../lib/entry-path"
import { clearPinScreenContext, publishPinScreenContext } from "../../lib/pin-widget"
import { cn } from "../../lib/utils"
import { ListSearchInput } from "../shell/list-controls"
import { FloatingStatusToast } from "../ui/floating-status-toast"
import {
  ContentItemDetailModal,
  PostComposerModal,
} from "../content-os"
import { APPROVAL_LABELS, StatusPills, AssetImg, GridBackdrop } from "../content-os/shared"
import {
  ALL_SCHEDULE_PLATFORMS,
  PLATFORM_META,
  PlatformIcon,
} from "./platform-badge"
import {
  NoDateDrawer,
  ScheduleCalendarGrid,
  ScheduleFilterPopover,
  WEEKDAY_LABELS,
  buildScheduleMonthCells,
  formatDateKey,
  formatMonthTitle,
  monthDateBounds,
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

export type ScheduleTab = "calendar" | "timeline" | "recurring"

type ScheduleLifecycleTab = "all" | "scheduled" | "published"

const LIFECYCLE_TABS: ReadonlyArray<{ id: ScheduleLifecycleTab; label: string }> = [
  { id: "all", label: "All" },
  { id: "scheduled", label: "Scheduled" },
  { id: "published", label: "Published" },
]

const APPROVAL_STATUSES: readonly ContentApprovalStatus[] = [
  "draft",
  "waiting_go",
  "approved",
  "changes_requested",
]

type ScheduleFacets = {
  search: string
  channels: readonly ContentPlatform[]
  statuses: readonly ContentApprovalStatus[]
  projects: readonly string[]
}

function matchesScheduleFacets(item: ContentItem, facets: ScheduleFacets): boolean {
  if (facets.channels.length > 0 && !facets.channels.includes(item.platform)) return false
  if (facets.statuses.length > 0 && !facets.statuses.includes(item.approvalStatus)) return false
  if (facets.projects.length > 0) {
    const key = item.projectId ?? "__company"
    if (!facets.projects.includes(key)) return false
  }
  const q = facets.search.trim().toLowerCase()
  if (q) {
    const haystack = `${item.title} ${item.copy} ${item.projectName} ${item.campaignName ?? ""} ${item.author}`.toLowerCase()
    if (!haystack.includes(q)) return false
  }
  return true
}

export function CompanyScheduleView({
  org,
  onNavigateCompany,
  campaignId,
  embedded = false,
  initialTab = "calendar",
  referenceDate,
  projects,
  initialProjectId,
  initialEmpty = false,
  initialNoDateOpen = false,
  initialDetailItemId = null,
}: {
  org: Company
  onNavigateCompany?: (href: string) => void
  campaignId?: string
  embedded?: boolean
  initialTab?: ScheduleTab
  referenceDate?: Date
  /** Optional list of projects for the scope filter (defaults to org.projects). */
  projects?: Company["projects"]
  /** Optional initial project ID from URL (?project=<id>) — user can still switch back to All projects. */
  initialProjectId?: string | null
  initialEmpty?: boolean
  initialNoDateOpen?: boolean
  initialDetailItemId?: string | null
}) {
  const isAdmin = org.canCreate
  const projectsList = React.useMemo(() => projects ?? org.projects, [projects, org.projects])
  const defaultProjectId = projectsList[0]?.id
  const defaultProjectName = projectsList[0]?.name
  const todayRef = React.useMemo(() => referenceDate ?? (IS_MOCK ? new Date(2026, 11, 21) : new Date()), [referenceDate])
  const todayKey = React.useMemo(
    () => formatDateKey(new Date(Date.UTC(todayRef.getFullYear(), todayRef.getMonth(), todayRef.getDate()))),
    [todayRef],
  )

  const scope = React.useMemo<ContentScopeContext>(
    () => ({
      activeProjectId: null,
      showAllCompany: true,
      canSeeAllProjects: isAdmin,
      allowedProjectIds: projectsList.map((project) => project.id),
    }),
    [isAdmin, projectsList],
  )

  const subscribe = React.useCallback(
    (listener: () => void) => subscribeContentItems(org.slug, listener),
    [org.slug],
  )
  const getSnapshot = React.useCallback(
    () => loadContentItems(org.slug, defaultProjectId, defaultProjectName),
    [defaultProjectId, defaultProjectName, org.slug],
  )
  const getServerSnapshot = React.useCallback(
    () => getServerContentItems(org.slug, defaultProjectId, defaultProjectName),
    [defaultProjectId, defaultProjectName, org.slug],
  )
  const storeItems = React.useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot)
  const items = React.useMemo(
    () => (initialEmpty ? [] : campaignId ? storeItems.filter(post => post.campaignId === campaignId) : storeItems),
    [initialEmpty, storeItems, campaignId],
  )

  const [view, setView] = React.useState<"calendar" | "list">(
    initialTab === "timeline" ? "list" : "calendar",
  )
  const [tab, setTab] = React.useState<ScheduleLifecycleTab>("all")
  const [search, setSearch] = React.useState("")
  const [channelFilters, setChannelFilters] = React.useState<ContentPlatform[]>([])
  const [statusFilters, setStatusFilters] = React.useState<ContentApprovalStatus[]>([])
  const [projectFilters, setProjectFilters] = React.useState<string[]>(() =>
    initialProjectId && projectsList.some((project) => project.id === initialProjectId)
      ? [initialProjectId]
      : [],
  )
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
    () => filterContentItems(items, scope, { sort: "updated" }),
    [items, scope],
  )

  const facets = React.useMemo<ScheduleFacets>(
    () => ({
      search,
      channels: channelFilters,
      statuses: statusFilters,
      projects: projectFilters,
    }),
    [channelFilters, projectFilters, search, statusFilters],
  )

  const filteredScoped = React.useMemo(
    () => scopedItems.filter((item) => matchesScheduleFacets(item, facets)),
    [facets, scopedItems],
  )

  const tabItems = React.useMemo(() => {
    if (tab === "scheduled") {
      return filteredScoped.filter((item) => item.releaseStatus === "scheduled")
    }
    if (tab === "published") {
      return filteredScoped.filter((item) => item.releaseStatus === "published")
    }
    return filteredScoped
  }, [filteredScoped, tab])

  const calendarItems = React.useMemo(
    () => tabItems.filter((item) => Boolean(item.scheduledDate)),
    [tabItems],
  )

  const queueItems = React.useMemo(
    () =>
      [...calendarItems].sort((a, b) => {
        const dateDiff = (a.scheduledDate ?? "9999-12-31").localeCompare(
          b.scheduledDate ?? "9999-12-31",
        )
        if (dateDiff !== 0) return dateDiff
        return (a.scheduledTime ?? "99:99").localeCompare(b.scheduledTime ?? "99:99")
      }),
    [calendarItems],
  )

  const unscheduledItems = React.useMemo(
    () =>
      scopedItems.filter(
        (item) => item.releaseStatus === "unscheduled" && matchesScheduleFacets(item, facets),
      ),
    [facets, scopedItems],
  )

  const calendarCells = React.useMemo(
    () => buildScheduleMonthCells(calMonth.year, calMonth.month, todayKey),
    [calMonth.month, calMonth.year, todayKey],
  )

  const monthBounds = React.useMemo(
    () => monthDateBounds(calMonth.year, calMonth.month),
    [calMonth.month, calMonth.year],
  )

  const monthScheduledCount = React.useMemo(
    () =>
      calendarItems.filter(
        (item) =>
          item.scheduledDate !== null &&
          item.scheduledDate >= monthBounds.start &&
          item.scheduledDate <= monthBounds.end,
      ).length,
    [calendarItems, monthBounds],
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
    if (!campaignId && projectsList.length > 0) {
      groups.push({
        id: "project",
        label: "Project",
        values: projectFilters,
        options: [
          ...projectsList.map((project) => ({
            value: project.id,
            label: project.name,
            count: scopedItems.filter((item) => item.projectId === project.id).length,
          })),
          {
            value: "__company",
            label: "Company",
            count: scopedItems.filter((item) => item.projectId === null).length,
          },
        ],
      })
    }
    return groups
  }, [campaignId, channelFilters, projectFilters, projectsList, scopedItems, statusFilters])

  const activeFilterCount = channelFilters.length + statusFilters.length + projectFilters.length

  const clearAllFilters = React.useCallback(() => {
    setChannelFilters([])
    setStatusFilters([])
    setProjectFilters([])
  }, [])

  const detailItem = React.useMemo(
    () => (detailItemId ? (items.find((item) => item.id === detailItemId) ?? null) : null),
    [detailItemId, items],
  )

  React.useEffect(() => {
    publishPinScreenContext({
      section: "Schedule",
      tab: view === "calendar" ? "Calendar" : "Queue",
      entityId: detailItem?.id,
      entityTitle: detailItem?.title,
      summary: `${calendarItems.length} dated posts, ${unscheduledItems.length} without a date.`,
      highlights: [`${calendarItems.length} dated posts`, `${unscheduledItems.length} no date`],
    })
    return () => clearPinScreenContext()
  }, [calendarItems.length, detailItem?.id, detailItem?.title, unscheduledItems.length, view])

  const openComposer = (dateKey?: string, item?: ContentItem | null) => {
    setComposerDate(dateKey ?? null)
    setComposerEditItem(item ?? null)
    setComposerOpen(true)
  }

  const shiftMonth = (delta: number) => {
    setCalMonth((prev) => {
      const next = new Date(Date.UTC(prev.year, prev.month + delta, 1))
      return { year: next.getUTCFullYear(), month: next.getUTCMonth() }
    })
  }

  const goToday = () => {
    setCalMonth({ year: todayRef.getFullYear(), month: todayRef.getMonth() })
  }

  const recurringHref = `/${org.slug}?section=workflows&tab=recurring`

  return (
    <section
      aria-labelledby="company-schedule-heading"
      data-testid="company-schedule"
      className="flex min-h-full w-full flex-col bg-muted/25 lg:h-full lg:min-h-0 lg:overflow-hidden"
    >
      {/* Fixed 2-Row Buffer Header */}
      <div
        data-testid="schedule-fixed-header"
        className="w-full shrink-0 border-b border-border bg-card px-4 sm:px-6"
      >
        <div className="w-full">
          <div className="flex min-h-[52px] flex-wrap items-center justify-between gap-2 py-2">
            <div className={embedded ? "sr-only" : "flex min-w-0 items-center gap-2.5"}>
              <span className="grid size-[30px] shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
                <CalendarDaysIcon className="size-4" strokeWidth={1.8} aria-hidden="true" />
              </span>
              <h1
                id="company-schedule-heading"
                className="truncate text-[18px] font-semibold tracking-tight text-foreground"
              >
                Schedule
              </h1>
            </div>
            <div className={cn("flex max-w-full flex-wrap items-center gap-1.5",embedded && "w-full [&>div:first-child]:mr-auto")}>
              <div
                role="group"
                aria-label="Schedule view"
                className="inline-flex h-8 items-center rounded-lg border border-border-strong/70 bg-muted/40 p-0.5 max-sm:[&_svg]:hidden"
              >
                <button
                  type="button"
                  data-testid="schedule-view-list"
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
                <button
                  type="button"
                  data-testid="schedule-view-calendar"
                  aria-pressed={view === "calendar"}
                  onClick={() => setView("calendar")}
                  className={cn(
                    "inline-flex h-7 cursor-pointer items-center gap-1 rounded-md px-2 text-[11.5px] font-medium transition-colors",
                    view === "calendar"
                      ? "bg-card text-foreground shadow-2xs"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  <CalendarIcon className="size-3.5" strokeWidth={1.8} aria-hidden="true" />
                  Calendar
                </button>
              </div>
              <button
                type="button"
                data-testid="schedule-no-date-btn"
                onClick={() => setNoDateOpen(true)}
                className="inline-flex h-8 cursor-pointer items-center rounded-lg border border-border-strong/75 bg-card px-2.5 text-[12px] font-medium text-foreground hover:bg-muted"
              >
                Unscheduled ({unscheduledItems.length})
              </button>
              <button
                type="button"
                data-testid="schedule-new-post-btn"
                onClick={() => openComposer()}
                className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg bg-primary px-3 text-[12px] font-semibold text-primary-foreground shadow-2xs hover:bg-primary/90"
              >
                <PlusIcon className="size-3.5" strokeWidth={2} aria-hidden="true" />
                New Post
              </button>
            </div>
          </div>

          <div className="flex h-[40px] items-center justify-between gap-3 border-t border-border/60">
            <div
              role="tablist"
              aria-label="Schedule lifecycle"
              className="flex h-full items-center gap-4"
            >
              {LIFECYCLE_TABS.map((item) => {
                const active = tab === item.id
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    data-testid={`schedule-tab-${item.id}`}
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
                ariaLabel="Search schedule"
                testId="schedule-search-input"
                value={search}
                onChange={setSearch}
                placeholder="Search"
                className="w-28 min-w-0 sm:w-40"
              />
              <ScheduleFilterPopover
                testId="schedule-filter-popover"
                groups={filterGroups}
                activeCount={activeFilterCount}
                activeSummaryTestId="schedule-active-filter-chips"
                align="right"
                onChange={(groupId, nextValues) => {
                  if (groupId === "channel") setChannelFilters(nextValues as ContentPlatform[])
                  else if (groupId === "status") {
                    setStatusFilters(nextValues as ContentApprovalStatus[])
                  } else if (groupId === "project") setProjectFilters(nextValues)
                }}
                onReset={clearAllFilters}
              />
              <a
                href={recurringHref}
                data-testid="schedule-recurring-link"
                onClick={(event) => {
                  if (!onNavigateCompany) return
                  event.preventDefault()
                  onNavigateCompany(recurringHref)
                }}
                className="hidden items-center gap-1 text-[11.5px] font-medium text-muted-foreground hover:text-foreground sm:inline-flex"
              >
                Recurring Jobs
                <ArrowUpRightIcon className="size-3" strokeWidth={1.8} aria-hidden="true" />
              </a>
              <span
                data-testid="schedule-timezone-label"
                className="hidden text-[11px] font-medium text-muted-foreground lg:inline"
              >
                Ho Chi Minh (ICT)
              </span>
            </div>
          </div>

        </div>
      </div>

      <div className="flex-1 lg:min-h-0 lg:overflow-hidden">
        <div className={cn("mx-auto flex w-full flex-col px-4 py-4 sm:px-6 lg:h-full lg:min-h-0", !embedded && "max-w-[1280px] lg:px-8")}>
          {view === "calendar" ? (
            <div
              data-testid="schedule-calendar-view"
              className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-border-strong/70 bg-card shadow-xs"
            >
              <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-border/80 px-4 py-2.5">
                <div className="flex items-center gap-2">
                  <h2
                    data-testid="calendar-month-title"
                    className="text-[14px] font-semibold text-foreground"
                  >
                    {formatMonthTitle(calMonth.year, calMonth.month)}
                  </h2>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      aria-label="Previous month"
                      onClick={() => shiftMonth(-1)}
                      className="grid size-7 cursor-pointer place-items-center rounded-md border border-border-strong/75 bg-card text-foreground/75 hover:bg-muted hover:text-foreground"
                    >
                      <ChevronLeftIcon className="size-3.5" strokeWidth={1.75} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      data-testid="calendar-today-btn"
                      onClick={goToday}
                      className="h-7 cursor-pointer rounded-md border border-border-strong/75 bg-card px-2.5 text-[11.5px] font-medium text-foreground hover:bg-muted"
                    >
                      Today
                    </button>
                    <button
                      type="button"
                      aria-label="Next month"
                      onClick={() => shiftMonth(1)}
                      className="grid size-7 cursor-pointer place-items-center rounded-md border border-border-strong/75 bg-card text-foreground/75 hover:bg-muted hover:text-foreground"
                    >
                      <ChevronRightIcon className="size-3.5" strokeWidth={1.75} aria-hidden="true" />
                    </button>
                  </div>
                </div>
                <span className="text-[11.5px] text-muted-foreground tabular-nums">
                  {monthScheduledCount} post{monthScheduledCount === 1 ? "" : "s"} this month
                </span>
              </div>

              {monthScheduledCount === 0 ? (
                <div
                  data-testid="schedule-empty-banner"
                  className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-border/70 bg-muted/20 px-4 py-2 text-[12px] text-muted-foreground"
                >
                  <span>No posts scheduled yet. Hover any day to add one.</span>
                  <button
                    type="button"
                    data-testid="schedule-empty-new-post"
                    onClick={() => openComposer()}
                    className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-md bg-primary px-2.5 text-[11.5px] font-semibold text-primary-foreground hover:bg-primary/90"
                  >
                    <PlusIcon className="size-3" strokeWidth={2} aria-hidden="true" />
                    New Post
                  </button>
                </div>
              ) : null}

              <div className="grid shrink-0 grid-cols-7 border-b border-border/80 bg-muted/30">
                {WEEKDAY_LABELS.map((day) => (
                  <div
                    key={day}
                    className="px-2 py-2 text-center text-[11px] font-semibold tracking-wide text-muted-foreground uppercase md:px-2.5 md:text-left"
                  >
                    {day}
                  </div>
                ))}
              </div>

              <ScheduleCalendarGrid
                cells={calendarCells}
                items={calendarItems}
                onOpenItem={setDetailItemId}
                onAddDate={(dateKey) => openComposer(dateKey)}
                testId="schedule-calendar-grid"
              />
            </div>
          ) : (
            <div
              data-testid="schedule-list-view"
              className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-border-strong/70 bg-card shadow-xs"
            >
              {queueItems.length === 0 ? (
                <div className="flex flex-1 items-center justify-center p-6">
                  <div
                    data-testid="schedule-queue-empty"
                    className="relative w-full max-w-md overflow-hidden rounded-2xl border border-border/75 bg-card px-6 py-10 text-center shadow-xs"
                  >
                    <GridBackdrop />
                    <div className="relative flex flex-col items-center">
                      <span className="grid size-10 place-items-center rounded-xl bg-primary/10 text-primary">
                        <CalendarDaysIcon className="size-5" strokeWidth={1.8} aria-hidden="true" />
                      </span>
                      <h2 className="mt-3 text-[15px] font-semibold text-foreground">
                        No posts in queue
                      </h2>
                      <p className="mt-1 text-[12.5px] text-muted-foreground">
                        Schedule a post to see it here.
                      </p>
                      <button
                        type="button"
                        data-testid="schedule-queue-empty-new-post"
                        onClick={() => openComposer()}
                        className="mt-4 inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg bg-primary px-3 text-[12px] font-semibold text-primary-foreground hover:bg-primary/90"
                      >
                        <PlusIcon className="size-3.5" strokeWidth={2} aria-hidden="true" />
                        New Post
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <ul className="min-h-0 flex-1 divide-y divide-border/65 overflow-y-auto overscroll-contain">
                  {queueItems.map((item) => (
                    <li key={item.id}>
                      <button
                        type="button"
                        data-testid={`queue-row-${item.id}`}
                        onClick={() => setDetailItemId(item.id)}
                        className="flex w-full cursor-pointer items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-muted/35"
                      >
                        <div className="relative size-11 shrink-0 overflow-hidden rounded-lg border border-border/60 bg-muted">
                          {item.mediaUrl ? (
                            <AssetImg src={item.mediaUrl} alt={item.title} className="size-full object-cover" />
                          ) : null}
                          <span className="absolute right-0.5 bottom-0.5 grid size-4 place-items-center rounded bg-card">
                            <PlatformIcon platform={item.platform} size={10} />
                          </span>
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-[13px] font-medium text-foreground">
                            {item.title}
                          </div>
                          <div className="mt-0.5 text-[11.5px] text-muted-foreground">
                            {item.scheduledDate ?? "No date"}
                            {item.scheduledTime ? ` · ${item.scheduledTime}` : ""} · {item.projectName}
                          </div>
                        </div>
                        <StatusPills approvalStatus={item.approvalStatus} releaseStatus={item.releaseStatus}/>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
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
      />

      {composerOpen ? (
        <PostComposerModal
          orgSlug={org.slug}
          orgName={org.name}
          scope={scope}
          projects={projectsList.map((project) => ({ id: project.id, name: project.name }))}
          initialCampaignId={campaignId}
          defaultProjectId={defaultProjectId}
          defaultProjectName={defaultProjectName}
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
          onOpenSource={(href) => onNavigateCompany?.(href)}
        />
      ) : null}

      <FloatingStatusToast
        message={toast}
        onDismiss={() => setToast(null)}
        testId="schedule-toast"
      />
    </section>
  )
}
