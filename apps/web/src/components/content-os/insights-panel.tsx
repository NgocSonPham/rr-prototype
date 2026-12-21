"use client"

import * as React from "react"
import { DownloadIcon, TrendingUpIcon } from "lucide-react"
import { cn } from "../../lib/utils"
import {
  ALL_SCHEDULE_PLATFORMS,
  PlatformIcon,
  PLATFORM_META,
} from "../schedule/platform-badge"
import {
  ActiveFilterChips,
  ListSearchInput,
  ListSortPopover,
  type ActiveFilterChip,
} from "../shell/list-controls"
import { FloatingStatusToast } from "../ui/floating-status-toast"
import { MultiFilterPopover, type MultiFilterGroup } from "./multi-filter-popover"
import {
  AssetImg,
  GridBackdrop,
  PlatformChip,
  formatNumber,
} from "./shared"
import { ContentItemDetailModal } from "./content-item-detail-modal"
import { PostComposerModal } from "./post-composer-modal"
import {
  computeInsightsReport,
  filterContentItems,
  getServerContentItems,
  loadContentItems,
  subscribeContentItems,
  type ContentItem,
  type ContentPlatform,
  type ContentScopeContext,
  type InsightsRange,
} from "../../lib/content-os"

const RANGE_TABS: ReadonlyArray<{ id: InsightsRange; label: string }> = [
  { id: "7d", label: "7 Days" },
  { id: "30d", label: "30 Days" },
  { id: "mtd", label: "Month to Date" },
  { id: "last", label: "Last Month" },
]

const INSIGHT_SORT_OPTIONS = [
  { value: "impressions", label: "Impressions" },
  { value: "likes", label: "Likes" },
  { value: "engagement", label: "Engagement rate" },
] as const

const EMPTY_KPIS = [
  { id: "impressions", label: "Impressions" },
  { id: "likes", label: "Likes" },
  { id: "comments", label: "Comments" },
  { id: "engagement", label: "Engagement Rate · Clicks" },
] as const

export function InsightsPanel({
  orgSlug,
  scope,
  projects,
  defaultProjectId,
  defaultProjectName,
  onNavigateChannels,
  initialEmpty = false,
}: {
  orgSlug: string
  scope: ContentScopeContext
  projects: Array<{ id: string; name: string }>
  defaultProjectId?: string
  defaultProjectName?: string
  onOpenContentItem?: (itemId: string) => void
  onNavigateChannels?: () => void
  initialEmpty?: boolean
}) {
  const subscribe = React.useCallback(
    (listener: () => void) => subscribeContentItems(orgSlug, listener),
    [orgSlug],
  )
  const getSnapshot = React.useCallback(
    () => loadContentItems(orgSlug, defaultProjectId, defaultProjectName),
    [orgSlug, defaultProjectId, defaultProjectName],
  )
  const getServerSnapshot = React.useCallback(
    () => getServerContentItems(orgSlug, defaultProjectId, defaultProjectName),
    [orgSlug, defaultProjectId, defaultProjectName],
  )
  const storeItems = React.useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot)
  const items = React.useMemo(
    () => (initialEmpty ? [] : storeItems),
    [initialEmpty, storeItems],
  )

  const [range, setRange] = React.useState<InsightsRange>("30d")
  const [selectedChannels, setSelectedChannels] = React.useState<ContentPlatform[]>([])
  const [search, setSearch] = React.useState("")
  const [sortBy, setSortBy] = React.useState<"impressions" | "likes" | "engagement">(
    "impressions",
  )
  const [detailItemId, setDetailItemId] = React.useState<string | null>(null)
  const [composer, setComposer] = React.useState<{
    editItem?: ContentItem | null
    platform?: ContentPlatform
    title?: string
    copy?: string
    media?: string | null
    originLabel?: string
    originHref?: string | null
  } | null>(null)
  const [toast, setToast] = React.useState<string | null>(null)

  const scopedItems = React.useMemo(
    () => filterContentItems(items, scope, {}),
    [items, scope],
  )
  const insightItems = React.useMemo(
    () =>
      selectedChannels.length === 0
        ? scopedItems
        : scopedItems.filter((item) => selectedChannels.includes(item.platform)),
    [scopedItems, selectedChannels],
  )
  const report = React.useMemo(
    () => computeInsightsReport(insightItems, { range, channel: "all" }),
    [insightItems, range],
  )
  const detailItem = React.useMemo(
    () => (detailItemId ? (scopedItems.find((item) => item.id === detailItemId) ?? null) : null),
    [scopedItems, detailItemId],
  )

  const filterGroups = React.useMemo<MultiFilterGroup[]>(
    () => [
      {
        id: "channel",
        label: "Channels",
        values: selectedChannels,
        options: ALL_SCHEDULE_PLATFORMS.map((platform) => ({
          value: platform,
          label: PLATFORM_META[platform].shortLabel,
          count: scopedItems.filter((item) => item.platform === platform).length,
        })),
      },
    ],
    [scopedItems, selectedChannels],
  )

  const activeFilterChips = React.useMemo<ActiveFilterChip[]>(
    () =>
      selectedChannels.map((platform) => ({
        id: `channel-${platform}`,
        label: `Channel: ${PLATFORM_META[platform].shortLabel}`,
        onRemove: () =>
          setSelectedChannels((prev) => prev.filter((entry) => entry !== platform)),
      })),
    [selectedChannels],
  )

  const clearAllFilters = React.useCallback(() => setSelectedChannels([]), [])

  const displayedTopPosts = React.useMemo(() => {
    let list = [...report.topPosts]
    const q = search.trim().toLowerCase()
    if (q) list = list.filter((post) => post.title.toLowerCase().includes(q))
    return list.sort((a, b) => {
      if (sortBy === "likes") {
        return b.likes - a.likes || b.impressions - a.impressions
      }
      if (sortBy === "engagement") {
        return b.engagementRate - a.engagementRate || b.impressions - a.impressions
      }
      return b.impressions - a.impressions
    })
  }, [report.topPosts, search, sortBy])

  const handleExport = () => {
    setToast("Insights CSV exported.")
    if (
      typeof document === "undefined" ||
      typeof URL === "undefined" ||
      typeof Blob === "undefined"
    ) {
      return
    }
    const blob = new Blob([report.csv], { type: "text/csv;charset=utf-8" })
    const url = URL.createObjectURL(blob)
    const link = document.createElement("a")
    link.href = url
    link.download = `content-insights-${range}.csv`
    document.body.appendChild(link)
    link.click()
    link.remove()
    URL.revokeObjectURL(url)
  }

  const openFollowUp = (opportunity: {
    title: string
    detail: string
    channel: ContentPlatform | "all"
  }) => {
    setComposer({
      platform: opportunity.channel === "all" ? "linkedin" : opportunity.channel,
      title: opportunity.title,
      copy: opportunity.detail,
      media: null,
      originLabel: "Scout Insights",
      originHref: "/insights",
    })
  }

  const maxChannelImpressions = Math.max(
    1,
    ...report.byChannel.map((row) => row.impressions),
  )

  const controlBar = (
    <div data-testid="insights-control-bar" className="space-y-1.5 border-b border-border/70 pb-1">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div
          role="tablist"
          aria-label="Insights date range"
          className="flex h-9 items-center gap-4"
        >
          {RANGE_TABS.map((tab) => {
            const active = range === tab.id
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                data-testid={`insights-range-${tab.id}`}
                onClick={() => setRange(tab.id)}
                className={cn(
                  "inline-flex h-full cursor-pointer items-center border-b-2 text-[12.5px] font-medium transition-colors",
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

        <div className="flex flex-wrap items-center gap-1.5">
          <ListSearchInput
            ariaLabel="Search insights posts"
            testId="insights-search-input"
            value={search}
            onChange={setSearch}
            placeholder="Search posts"
            className="w-28 min-w-0 sm:w-40"
          />
          <MultiFilterPopover
            testId="insights-filter-popover"
            groups={filterGroups}
            activeCount={activeFilterChips.length}
            align="left"
            onChange={(groupId, nextValues) => {
              if (groupId === "channel") setSelectedChannels(nextValues as ContentPlatform[])
            }}
            onReset={clearAllFilters}
          />
          <ListSortPopover
            testId="insights-sort-popover"
            value={sortBy}
            options={INSIGHT_SORT_OPTIONS}
            align="right"
            onChange={(value) =>
              setSortBy(value as "impressions" | "likes" | "engagement")
            }
          />
          <button
            type="button"
            data-testid="insights-export-csv"
            onClick={handleExport}
            className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-border-strong/75 bg-card px-2.5 text-[11.5px] font-medium text-foreground hover:bg-muted"
          >
            <DownloadIcon className="size-3.5" strokeWidth={1.8} aria-hidden="true" />
            Export CSV
          </button>
        </div>
      </div>
      <ActiveFilterChips
        testId="insights-active-filter-chips"
        chips={activeFilterChips}
        onClearAll={clearAllFilters}
      />
    </div>
  )

  if (report.isEmpty) {
    return (
      <section data-testid="insights-panel" className="w-full space-y-4">
        {controlBar}
        <div
          data-testid="insights-empty"
          className="relative overflow-hidden rounded-2xl border border-border/75 bg-card p-5 shadow-xs sm:p-6"
        >
          <GridBackdrop />
          <div className="relative flex flex-col items-center text-center">
            <span className="grid size-10 place-items-center rounded-xl bg-primary/10 text-primary">
              <TrendingUpIcon className="size-5" strokeWidth={1.8} aria-hidden="true" />
            </span>
            <h2 className="mt-3 text-[16px] font-semibold text-foreground">
              Turn your posts into insights
            </h2>
            <p className="mt-1 text-[12.5px] text-muted-foreground">
              Understand your performance without the guesswork.
            </p>
            <button
              type="button"
              data-testid="insights-connect-channel"
              onClick={() => onNavigateChannels?.()}
              className="mt-4 inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg bg-primary px-3 text-[12px] font-semibold text-primary-foreground hover:bg-primary/90"
            >
              + Connect a Channel
            </button>
          </div>

          <div className="relative mt-6">
            <h3 className="mb-2 text-[11.5px] font-semibold text-muted-foreground">Summary</h3>
            <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
              {EMPTY_KPIS.map((kpi) => (
                <div
                  key={kpi.id}
                  data-testid={`insight-kpi-${kpi.id}`}
                  className="rounded-xl border border-border/70 bg-background/70 px-3.5 py-3"
                >
                  <div className="text-[11px] font-medium text-muted-foreground">{kpi.label}</div>
                  <div className="mt-1 text-[20px] font-semibold text-foreground/50">—</div>
                </div>
              ))}
            </div>
          </div>

          <div className="relative mt-5">
            <h3 className="mb-2 text-[11.5px] font-semibold text-muted-foreground">Top 5 Posts</h3>
            <div
              data-testid="insights-top-posts-ghost"
              className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-5"
            >
              {[0, 1, 2, 3, 4].map((index) => (
                <div
                  key={index}
                  data-testid="insights-ghost-card"
                  className="h-20 rounded-xl border border-dashed border-border-strong/55 bg-muted/20"
                />
              ))}
            </div>
          </div>
        </div>
        <FloatingStatusToast
          message={toast}
          onDismiss={() => setToast(null)}
          testId="insights-toast"
        />
      </section>
    )
  }

  return (
    <section data-testid="insights-panel" className="w-full space-y-4">
      {controlBar}

      <div data-testid="insights-summary" className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
        <div
          data-testid="insight-kpi-impressions"
          className="rounded-xl border border-border/75 bg-card px-3.5 py-3 shadow-2xs"
        >
          <div className="text-[11px] font-medium text-muted-foreground">Impressions</div>
          <div className="mt-1 text-[20px] font-semibold tracking-tight text-foreground tabular-nums">
            {formatNumber(report.summary.impressions)}
          </div>
          <div className="mt-0.5 text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
            {report.summary.impressionsDeltaPct >= 0 ? "+" : ""}
            {report.summary.impressionsDeltaPct}%
          </div>
        </div>
        <div
          data-testid="insight-kpi-likes"
          className="rounded-xl border border-border/75 bg-card px-3.5 py-3 shadow-2xs"
        >
          <div className="text-[11px] font-medium text-muted-foreground">Likes</div>
          <div className="mt-1 text-[20px] font-semibold tracking-tight text-foreground tabular-nums">
            {formatNumber(report.summary.likes)}
          </div>
          <div className="mt-0.5 text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
            {report.summary.likesDeltaPct >= 0 ? "+" : ""}
            {report.summary.likesDeltaPct}%
          </div>
        </div>
        <div
          data-testid="insight-kpi-comments"
          className="rounded-xl border border-border/75 bg-card px-3.5 py-3 shadow-2xs"
        >
          <div className="text-[11px] font-medium text-muted-foreground">Comments</div>
          <div className="mt-1 text-[20px] font-semibold tracking-tight text-foreground tabular-nums">
            {formatNumber(report.summary.comments)}
          </div>
        </div>
        <div
          data-testid="insight-kpi-engagement"
          className="rounded-xl border border-border/75 bg-card px-3.5 py-3 shadow-2xs"
        >
          <div className="text-[11px] font-medium text-muted-foreground">
            Engagement Rate · Clicks
          </div>
          <div className="mt-1 text-[20px] font-semibold tracking-tight text-foreground tabular-nums">
            {report.summary.engagementRate}%
          </div>
          <div className="mt-0.5 text-[11px] text-muted-foreground tabular-nums">
            {formatNumber(report.summary.clicks)} clicks
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        <div
          data-testid="insights-by-channel"
          className="rounded-xl border border-border/75 bg-card p-4 shadow-2xs"
        >
          <h3 className="text-[12.5px] font-semibold text-foreground">By Channel</h3>
          <div className="mt-3 space-y-3">
            {report.byChannel.map((row) => {
              const pct = Math.max(4, Math.round((row.impressions / maxChannelImpressions) * 100))
              return (
                <div key={row.channel} data-testid={`insight-channel-row-${row.channel}`}>
                  <div className="mb-1.5 flex items-center justify-between gap-2 text-[11.5px]">
                    <span className="inline-flex min-w-0 items-center gap-1.5 font-medium text-foreground">
                      <PlatformIcon platform={row.channel} size={13} />
                      <span className="truncate">{PLATFORM_META[row.channel].label}</span>
                      <span className="text-muted-foreground">
                        · {row.posts} post{row.posts === 1 ? "" : "s"}
                      </span>
                    </span>
                    <span className="shrink-0 font-medium text-foreground tabular-nums">
                      {formatNumber(row.impressions)}
                    </span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-muted">
                    <div
                      className="h-full rounded-full bg-primary"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              )
            })}
          </div>
        </div>

        <div
          data-testid="insights-opportunities"
          className="rounded-xl border border-border/75 bg-card p-4 shadow-2xs"
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-[12.5px] font-semibold text-foreground">Opportunities</h3>
            <span className="rounded-md bg-primary/10 px-1.5 py-0.5 text-[10.5px] font-medium text-primary">
              Scout AI
            </span>
          </div>
          <div className="mt-3 space-y-2.5">
            {report.opportunities.map((opportunity) => (
              <div
                key={opportunity.id}
                data-testid={`insight-opportunity-${opportunity.id}`}
                className="rounded-lg border border-border/70 bg-muted/15 p-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[12px] font-semibold text-foreground">
                      {opportunity.title}
                    </div>
                    <div className="mt-0.5 text-[11.5px] leading-relaxed text-muted-foreground">
                      {opportunity.detail}
                    </div>
                  </div>
                  <button
                    type="button"
                    data-testid={`insight-draft-followup-${opportunity.id}`}
                    onClick={() => openFollowUp(opportunity)}
                    className="inline-flex h-7 shrink-0 cursor-pointer items-center rounded-md bg-foreground px-2 text-[11px] font-semibold text-background hover:opacity-90"
                  >
                    Draft follow-up
                  </button>
                </div>
                <div className="mt-1.5 text-[10.5px] font-medium text-primary">
                  {opportunity.metricLabel}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div data-testid="insights-top-posts">
        <h3 className="mb-2 text-[12.5px] font-semibold text-foreground">Top Posts</h3>
        {displayedTopPosts.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border-strong/55 bg-card px-4 py-6 text-center text-[12px] text-muted-foreground">
            No posts match this search.
          </div>
        ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {displayedTopPosts.map((post) => {
            const sourceItem = scopedItems.find((item) => item.id === post.id)
            return (
              <button
                key={post.id}
                type="button"
                data-testid={`top-post-card-${post.id}`}
                onClick={() => setDetailItemId(post.id)}
                className="flex cursor-pointer flex-col overflow-hidden rounded-xl border border-border/75 bg-card text-left shadow-2xs transition-colors hover:border-border-strong"
              >
                <div className="h-28 w-full overflow-hidden bg-muted/50">
                  {sourceItem?.mediaUrl ? (
                    <AssetImg
                      src={sourceItem.mediaUrl}
                      alt={post.title}
                      className="size-full object-cover"
                    />
                  ) : (
                    <div className="grid size-full place-items-center">
                      <PlatformIcon platform={post.platform} size={22} />
                    </div>
                  )}
                </div>
                <div className="flex flex-1 flex-col p-3">
                  <div className="flex items-center justify-between gap-2">
                    <PlatformChip platform={post.platform} />
                    <span className="text-[10.5px] text-muted-foreground tabular-nums">
                      {post.engagementRate}%
                    </span>
                  </div>
                  <div className="mt-2 line-clamp-2 text-[12.5px] font-semibold leading-snug text-foreground">
                    {post.title}
                  </div>
                  <div className="mt-2 text-[11px] text-muted-foreground tabular-nums">
                    {formatNumber(post.impressions)} impressions · {formatNumber(post.likes)} likes
                  </div>
                </div>
              </button>
            )
          })}
        </div>
        )}
      </div>

      {detailItem ? (
        <ContentItemDetailModal
          item={detailItem}
          onClose={() => setDetailItemId(null)}
          onEdit={(item) => {
            setDetailItemId(null)
            setComposer({ editItem: item })
          }}
          onMutated={(_updated, message) => setToast(message)}
        />
      ) : null}

      {composer ? (
        <PostComposerModal
          orgSlug={orgSlug}
          scope={scope}
          projects={projects}
          defaultProjectId={defaultProjectId}
          defaultProjectName={defaultProjectName}
          editItem={composer.editItem ?? null}
          prefillPlatform={composer.platform}
          prefillTitle={composer.title}
          prefillCopy={composer.copy}
          prefillMedia={composer.media}
          originType="idea"
          originLabel={composer.originLabel ?? "Scout Insights"}
          originHref={composer.originHref ?? "/insights"}
          onSaved={(_saved, message) => {
            setToast(message)
            setComposer(null)
          }}
          onClose={() => setComposer(null)}
        />
      ) : null}

      <FloatingStatusToast
        message={toast}
        onDismiss={() => setToast(null)}
        testId="insights-toast"
      />
    </section>
  )
}
