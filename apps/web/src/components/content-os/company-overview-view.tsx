"use client"

import * as React from "react"
import {
  ArrowUpRightIcon,
  CalendarDaysIcon,
  CheckCircle2Icon,
  ClipboardListIcon,
  FolderKanbanIcon,
  PlusIcon,
} from "lucide-react"
import type { Company } from "../../lib/entry-path"
import { cn } from "../../lib/utils"
import { navigateWorkspaceClient } from "../loading-overlay"
import { FloatingStatusToast } from "../ui/floating-status-toast"
import { ContentItemDetailModal } from "./content-item-detail-modal"
import { InsightsPanel } from "./insights-panel"
import { PostComposerModal } from "./post-composer-modal"
import { buildContentScope } from "./scope-helpers"
import {
  AssetImg,
  PlatformChip,
  StatusPills,
  formatLongDate,
} from "./shared"
import {
  countContentItemsByTab,
  filterContentItems,
  getServerContentItems,
  loadContentItems,
  subscribeContentItems,
  type ContentItem,
} from "../../lib/content-os"

type OverviewTab = "summary" | "insights"

const WEEKLY_POSTING_GOAL = 7

function upcomingDateList(count = 5): Array<{ iso: string; dayLabel: string; dateLabel: string }> {
  const base = new Date("2026-12-18T12:00:00Z")
  const out: Array<{ iso: string; dayLabel: string; dateLabel: string }> = []
  for (let i = 0; i < count; i += 1) {
    const d = new Date(base.getTime() + i * 86_400_000)
    const iso = d.toISOString().slice(0, 10)
    const dayLabel =
      i === 0
        ? "Today"
        : i === 1
          ? "Tomorrow"
          : new Intl.DateTimeFormat("en-US", { weekday: "short", timeZone: "UTC" }).format(d)
    const dateLabel = new Intl.DateTimeFormat("en-US", {
      month: "short",
      day: "numeric",
      timeZone: "UTC",
    }).format(d)
    out.push({ iso, dayLabel, dateLabel })
  }
  return out
}

const ONBOARDING_STEPS: ReadonlyArray<{
  id: string
  label: string
  actionLabel: string
  target: "connectors" | "brand" | "ideas" | "composer" | "schedule"
}> = [
  { id: "channels", label: "Connect a publishing channel", actionLabel: "Connect", target: "connectors" },
  { id: "brand", label: "Confirm your Brand Kit voice", actionLabel: "Open Brand Kit", target: "brand" },
  { id: "idea", label: "Capture your first content note", actionLabel: "Open Notes", target: "ideas" },
  { id: "post", label: "Draft your first multi-channel post", actionLabel: "New Post", target: "composer" },
  { id: "schedule", label: "Schedule your weekly cadence", actionLabel: "Open Schedule", target: "schedule" },
]

export function CompanyOverviewView({
  org,
  initialTab = "summary",
  onNavigateCompany,
  initialEmpty = false,
}: {
  org: Company
  initialTab?: OverviewTab
  onNavigateCompany?: (href: string) => void
  initialEmpty?: boolean
}) {
  const [selectedTab, setSelectedTab] = React.useState<{
    base: OverviewTab
    tab: OverviewTab
  } | null>(null)
  const activeTab: OverviewTab =
    selectedTab && selectedTab.base === initialTab ? selectedTab.tab : initialTab
  const setActiveTab = (tab: OverviewTab) => setSelectedTab({ base: initialTab, tab })

  const { scope, projects, defaultProjectId, defaultProjectName } = React.useMemo(
    () => buildContentScope(org, null),
    [org],
  )

  const subscribe = React.useCallback(
    (listener: () => void) => subscribeContentItems(org.slug, listener),
    [org.slug],
  )
  const getSnapshot = React.useCallback(
    () => loadContentItems(org.slug, defaultProjectId, defaultProjectName),
    [org.slug, defaultProjectId, defaultProjectName],
  )
  const getServerSnapshot = React.useCallback(
    () => getServerContentItems(org.slug, defaultProjectId, defaultProjectName),
    [org.slug, defaultProjectId, defaultProjectName],
  )
  const storeItems = React.useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot)
  const items = React.useMemo(
    () => (initialEmpty ? [] : storeItems),
    [initialEmpty, storeItems],
  )

  const scopedItems = React.useMemo(
    () => filterContentItems(items, scope, {}),
    [items, scope],
  )
  const counts = React.useMemo(() => countContentItemsByTab(scopedItems), [scopedItems])

  const [detailItemId, setDetailItemId] = React.useState<string | null>(null)
  const [composer, setComposer] = React.useState<{
    editItem: ContentItem | null
    prefillDate?: string | null
  } | null>(null)
  const [toast, setToast] = React.useState<string | null>(null)

  const detailItem = React.useMemo(
    () => (detailItemId ? (items.find((item) => item.id === detailItemId) ?? null) : null),
    [items, detailItemId],
  )

  const base = `/${org.slug}`
  const goSection = (section: string) => {
    const href = `${base}?section=${section}`
    if (onNavigateCompany) onNavigateCompany(href)
    else navigateWorkspaceClient(href)
  }

  const upcomingDays = React.useMemo(() => upcomingDateList(5), [])
  const scheduledByDate = React.useMemo(() => {
    const map = new Map<string, ContentItem[]>()
    for (const item of scopedItems) {
      if (item.releaseStatus === "scheduled" && item.scheduledDate) {
        const list = map.get(item.scheduledDate) ?? []
        list.push(item)
        map.set(item.scheduledDate, list)
      }
    }
    return map
  }, [scopedItems])

  const weeklyProgressCount = Math.min(WEEKLY_POSTING_GOAL, counts.scheduled + counts.published)
  const weeklyProgressPct = Math.round((weeklyProgressCount / WEEKLY_POSTING_GOAL) * 100)

  return (
    <section
      data-testid={activeTab === "insights" ? "workspace-insights" : "workspace-overview"}
      className="flex h-full min-h-0 w-full flex-col overflow-hidden bg-muted/25"
    >
      {/* Crisp 2-Row Buffer Header */}
      <header
        data-testid="company-overview-header"
        className="w-full shrink-0 border-b border-border bg-card px-4 sm:px-6"
      >
        <div className="w-full">
          <div className="flex h-[52px] items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="grid size-[30px] shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
                <ClipboardListIcon className="size-4" strokeWidth={1.8} aria-hidden="true" />
              </span>
              <h1 className="truncate text-[18px] font-semibold tracking-tight text-foreground">
                Overview
              </h1>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                data-testid="overview-new-post-btn"
                onClick={() => setComposer({ editItem: null })}
                className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg bg-primary px-3 text-[12px] font-semibold text-primary-foreground shadow-2xs hover:bg-primary/90"
              >
                <PlusIcon className="size-3.5" strokeWidth={2} aria-hidden="true" />
                New Post
              </button>
            </div>
          </div>

          <div className="flex h-[40px] items-center justify-between gap-3">
            <div role="tablist" aria-label="Overview tabs" className="flex h-full items-center gap-5">
              {(
                [
                  { id: "summary", label: "Summary" },
                  { id: "insights", label: "Insights" },
                ] as const
              ).map((tab) => {
                const active = activeTab === tab.id
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    data-testid={`overview-tab-${tab.id}`}
                    onClick={() => setActiveTab(tab.id)}
                    className={cn(
                      "relative inline-flex h-full cursor-pointer items-center border-b-2 text-[12.5px] font-medium transition-colors",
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
          </div>
        </div>
      </header>

      {/* Body */}
      {activeTab === "insights" ? (
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
          <div className="mx-auto w-full max-w-[1280px] px-4 py-4 pb-20 sm:px-6 lg:px-8">
            <InsightsPanel
              orgSlug={org.slug}
              scope={scope}
              projects={projects}
              defaultProjectId={defaultProjectId}
              defaultProjectName={defaultProjectName}
              onNavigateChannels={() => goSection("connectors")}
              initialEmpty={initialEmpty}
            />
          </div>
        </div>
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
          <div className="mx-auto w-full max-w-[1280px] space-y-5 px-4 py-5 pb-20 sm:px-6 lg:px-8">
            {/* 4-Card Pulse KPI Strip */}
            <div
              data-testid="company-overview-kpis"
              className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4"
            >
              <div className="rounded-xl border border-border/80 bg-card p-4 shadow-2xs">
                <div className="flex items-center justify-between text-[12px] font-medium text-muted-foreground">
                  <span>Posting Goal</span>
                  <span className="tabular-nums text-foreground">
                    {weeklyProgressCount}/{WEEKLY_POSTING_GOAL}
                  </span>
                </div>
                <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-muted">
                  <div
                    className="h-full rounded-full bg-primary transition-all"
                    style={{ width: `${weeklyProgressPct}%` }}
                  />
                </div>
                <div className="mt-2 text-[11.5px] text-muted-foreground">
                  {weeklyProgressPct}% of weekly cadence
                </div>
              </div>

              <button
                type="button"
                onClick={() => goSection("tasks")}
                className="cursor-pointer rounded-xl border border-border/80 bg-card p-4 text-left shadow-2xs transition-colors hover:border-border-strong"
              >
                <div className="flex items-center justify-between text-[12px] font-medium text-muted-foreground">
                  <span>Waiting GO</span>
                  <ArrowUpRightIcon className="size-3.5" aria-hidden="true" />
                </div>
                <div className="mt-1.5 text-[24px] font-semibold tracking-tight text-foreground tabular-nums">
                  {counts.approval}
                </div>
                <div className="mt-0.5 text-[11.5px] text-muted-foreground">Open approvals</div>
              </button>

              <button
                type="button"
                onClick={() => goSection("schedule")}
                className="cursor-pointer rounded-xl border border-border/80 bg-card p-4 text-left shadow-2xs transition-colors hover:border-border-strong"
              >
                <div className="flex items-center justify-between text-[12px] font-medium text-muted-foreground">
                  <span>Scheduled</span>
                  <ArrowUpRightIcon className="size-3.5" aria-hidden="true" />
                </div>
                <div className="mt-1.5 text-[24px] font-semibold tracking-tight text-foreground tabular-nums">
                  {counts.scheduled}
                </div>
                <div className="mt-0.5 text-[11.5px] text-muted-foreground">Queued to publish</div>
              </button>

              <button
                type="button"
                onClick={() => goSection("content-library")}
                className="cursor-pointer rounded-xl border border-border/80 bg-card p-4 text-left shadow-2xs transition-colors hover:border-border-strong"
              >
                <div className="flex items-center justify-between text-[12px] font-medium text-muted-foreground">
                  <span>Published</span>
                  <ArrowUpRightIcon className="size-3.5" aria-hidden="true" />
                </div>
                <div className="mt-1.5 text-[24px] font-semibold tracking-tight text-foreground tabular-nums">
                  {counts.published}
                </div>
                <div className="mt-0.5 text-[11.5px] text-muted-foreground">Live across channels</div>
              </button>
            </div>

            {scopedItems.length === 0 ? (
              <section
                data-testid="overview-day0-onboarding"
                className="rounded-xl border border-border/80 bg-card p-5 shadow-2xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-[14px] font-semibold text-foreground">Get started</h2>
                  <span className="text-[11.5px] text-muted-foreground">5 steps</span>
                </div>
                <ol className="mt-3 divide-y divide-border/70">
                  {ONBOARDING_STEPS.map((step, idx) => (
                    <li key={step.id} className="flex items-center justify-between gap-3 py-2.5">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span className="grid size-6 shrink-0 place-items-center rounded-full bg-muted text-[11px] font-semibold text-muted-foreground tabular-nums">
                          {idx + 1}
                        </span>
                        <span className="truncate text-[13px] font-medium text-foreground">
                          {step.label}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          if (step.target === "composer") setComposer({ editItem: null })
                          else goSection(step.target)
                        }}
                        className="inline-flex h-7 shrink-0 cursor-pointer items-center rounded-lg border border-border-strong/80 bg-card px-2.5 text-[11.5px] font-medium text-foreground hover:bg-muted"
                      >
                        {step.actionLabel}
                      </button>
                    </li>
                  ))}
                </ol>
              </section>
            ) : (
              <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
                {/* Up Next 5-Day Queue */}
                <section
                  data-testid="overview-up-next"
                  className="rounded-xl border border-border/80 bg-card p-5 shadow-2xs lg:col-span-2"
                >
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <CalendarDaysIcon className="size-4 text-muted-foreground" aria-hidden="true" />
                      <h2 className="text-[14px] font-semibold text-foreground">Up Next</h2>
                    </div>
                    <button
                      type="button"
                      onClick={() => goSection("schedule")}
                      className="inline-flex cursor-pointer items-center gap-1 text-[12px] font-medium text-muted-foreground hover:text-foreground"
                    >
                      Open Schedule
                      <ArrowUpRightIcon className="size-3.5" aria-hidden="true" />
                    </button>
                  </div>

                  <div className="divide-y divide-border/70">
                    {upcomingDays.map((day) => {
                      const dayPosts = scheduledByDate.get(day.iso) ?? []
                      return (
                        <div key={day.iso} className="py-3 first:pt-1 last:pb-1">
                          <div className="mb-2 flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 text-[12px]">
                              <span className="font-semibold text-foreground">{day.dayLabel}</span>
                              <span className="text-muted-foreground">{day.dateLabel}</span>
                            </div>
                            <button
                              type="button"
                              data-testid={`overview-add-day-${day.iso}`}
                              onClick={() => setComposer({ editItem: null, prefillDate: day.iso })}
                              className="inline-flex h-6 cursor-pointer items-center gap-1 rounded-md border border-border/80 bg-muted/40 px-2 text-[11px] font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
                            >
                              <PlusIcon className="size-3" aria-hidden="true" />
                              Add
                            </button>
                          </div>

                          {dayPosts.length === 0 ? (
                            <div className="rounded-lg border border-dashed border-border/80 bg-muted/20 px-3 py-2 text-[12px] text-muted-foreground">
                              Open slot
                            </div>
                          ) : (
                            <div className="space-y-2">
                              {dayPosts.map((post) => (
                                <button
                                  key={post.id}
                                  type="button"
                                  data-testid={`overview-post-${post.id}`}
                                  onClick={() => setDetailItemId(post.id)}
                                  className="flex w-full cursor-pointer items-center gap-3 rounded-lg border border-border/80 bg-background px-3 py-2 text-left transition-colors hover:border-border-strong hover:bg-muted/30"
                                >
                                  {post.mediaUrl ? (
                                    <AssetImg
                                      src={post.mediaUrl}
                                      alt={post.title}
                                      className="size-10 shrink-0 rounded-md border border-border/70 object-cover"
                                    />
                                  ) : null}
                                  <div className="min-w-0 flex-1">
                                    <div className="truncate text-[12.5px] font-medium text-foreground">
                                      {post.title}
                                    </div>
                                    <div className="mt-1 flex flex-wrap items-center gap-1.5">
                                      <PlatformChip platform={post.platform} />
                                      <StatusPills
                                        approvalStatus={post.approvalStatus}
                                        releaseStatus={post.releaseStatus}
                                      />
                                      {post.scheduledTime ? (
                                        <span className="text-[11px] text-muted-foreground tabular-nums">
                                          {post.scheduledTime}
                                        </span>
                                      ) : null}
                                    </div>
                                  </div>
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      )
                    })}
                  </div>
                </section>

                {/* Active Projects Column */}
                <section
                  data-testid="overview-active-projects"
                  className="rounded-xl border border-border/80 bg-card p-5 shadow-2xs"
                >
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <FolderKanbanIcon className="size-4 text-muted-foreground" aria-hidden="true" />
                      <h2 className="text-[14px] font-semibold text-foreground">Active Projects</h2>
                    </div>
                    <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-semibold text-muted-foreground tabular-nums">
                      {org.projects.length}
                    </span>
                  </div>

                  {org.projects.length === 0 ? (
                    <div className="rounded-lg border border-dashed border-border/80 bg-muted/20 p-4 text-center text-[12.5px] text-muted-foreground">
                      No projects yet.
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {org.projects.map((proj) => {
                        const projectCount = scopedItems.filter(
                          (item) => item.projectId === proj.id,
                        ).length
                        return (
                          <button
                            key={proj.id}
                            type="button"
                            data-testid={`overview-project-card-${proj.slug}`}
                            onClick={() => navigateWorkspaceClient(`/${org.slug}/${proj.slug}`)}
                            className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-lg border border-border/80 bg-background px-3 py-2.5 text-left transition-colors hover:border-border-strong hover:bg-muted/30"
                          >
                            <div className="min-w-0">
                              <div className="truncate text-[13px] font-semibold text-foreground">
                                {proj.name}
                              </div>
                              <div className="mt-0.5 flex items-center gap-1.5 text-[11.5px] text-muted-foreground">
                                <CheckCircle2Icon className="size-3 text-emerald-600" aria-hidden="true" />
                                <span className="capitalize">{proj.role}</span>
                                <span>·</span>
                                <span className="tabular-nums">{projectCount} posts</span>
                              </div>
                            </div>
                            <ArrowUpRightIcon
                              className="size-4 shrink-0 text-muted-foreground"
                              aria-hidden="true"
                            />
                          </button>
                        )
                      })}
                    </div>
                  )}

                  {/* Quick Recent Outputs */}
                  {scopedItems.length > 0 && (
                    <div className="mt-5 border-t border-border/70 pt-4">
                      <div className="mb-2 flex items-center justify-between">
                        <span className="text-[12px] font-semibold text-foreground">Recent Activity</span>
                        <button
                          type="button"
                          onClick={() => goSection("content-library")}
                          className="cursor-pointer text-[11.5px] font-medium text-muted-foreground hover:text-foreground"
                        >
                          All posts
                        </button>
                      </div>
                      <div className="space-y-1.5">
                        {scopedItems.slice(0, 3).map((item) => (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => setDetailItemId(item.id)}
                            className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-[12px] transition-colors hover:bg-muted/50"
                          >
                            <span className="min-w-0 flex-1 truncate font-medium text-foreground">
                              {item.title}
                            </span>
                            <span className="shrink-0 text-[11px] text-muted-foreground">
                              {item.scheduledDate ? formatLongDate(item.scheduledDate) : item.approvalStatus.replace("_", " ")}
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </section>
              </div>
            )}
          </div>
        </div>
      )}

      {composer ? (
        <PostComposerModal
          open
          orgSlug={org.slug}
          orgName={org.name}
          scope={scope}
          projects={projects}
          defaultProjectId={defaultProjectId}
          defaultProjectName={defaultProjectName}
          editItem={composer.editItem}
          prefillDate={composer.prefillDate ?? undefined}
          onSaved={(_saved, message) => {
            setToast(message)
            setComposer(null)
          }}
          onClose={() => setComposer(null)}
        />
      ) : null}

      <ContentItemDetailModal
        open={Boolean(detailItem)}
        item={detailItem}
        orgName={org.name}
        onEdit={(item) => {
          setDetailItemId(null)
          setComposer({ editItem: item })
        }}
        onOpenSource={(href) => {
          setDetailItemId(null)
          if (onNavigateCompany) onNavigateCompany(href)
          else navigateWorkspaceClient(href)
        }}
        onMutated={(_item, message) => setToast(message)}
        onClose={() => setDetailItemId(null)}
      />

      <FloatingStatusToast message={toast} onDismiss={() => setToast(null)} />
    </section>
  )
}
