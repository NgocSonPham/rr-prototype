"use client"

import type { Company } from "../../lib/entry-path"
import { useCompanyPreview } from "../../lib/data/company-preview"
import * as React from "react"
import {
  ArrowUpRightIcon,
  CalendarClockIcon,
  CheckCircle2Icon,
  CheckIcon,
  CopyIcon,
  ExternalLinkIcon,
  FolderOpenIcon,
  MessageSquareWarningIcon,
  SendIcon,
  XIcon,
} from "lucide-react"
import {
  approveCampaignDeliverable,
  publishCampaignDeliverableNow,
  requestChangesCampaignDeliverable,
  rescheduleCampaignDeliverable,
  type CampaignDeliverable,
  type CampaignDeliverableKind,
  type CampaignDeliverableStatus,
  type CampaignDetailRecord,
  type ProjectCampaignChannel,
} from "../../lib/project-os"
import {
  evaluatePlatformPresentationQA,
  type TrendFactoryPost,
  type TrendPostPlatform,
} from "../../lib/workflows/index"
import { cn } from "../../lib/utils"
import { ArtifactPreviewCard } from "../approvals/artifact-preview"
import { PlatformPostPreview, PresentationQaStrip } from "../workflows/platform-post-preview"
import {
  ActiveFilterChips,
  ListFilterPopover,
  ListPaginationBar,
  ListSearchInput,
  ListSortPopover,
  type ActiveFilterChip,
  type ListFilterGroup,
} from "../shell/list-controls"
import { ResizableSplitPane } from "../shell/resizable-split-pane"
import { DateTimePicker } from "../ui/date-time-picker"
import {
  ALL_PROJECT_CHANNELS,
  CAMPAIGN_AGENT_META,
  CampaignAgentAvatar,
  CampaignChannelIcon,
  CHANNEL_LABEL,
  deliverableStatusMeta,
  emitCampaignSignal,
  formatCompactNumber,
  formatShortDateTime,
  toApprovalArtifact,
} from "./campaign-detail-shared"

export type DeliverableStatusFilter = "all" | CampaignDeliverableStatus
export type DeliverableChannelFilter = "all" | ProjectCampaignChannel

const PAGE_SIZE = 6

const KIND_OPTIONS = [
  { value: "all", label: "All types" },
  { value: "post", label: "Post" },
  { value: "image", label: "Image" },
  { value: "video", label: "Video" },
  { value: "carousel", label: "Carousel" },
  { value: "email", label: "Email" },
  { value: "doc", label: "Doc" },
] as const

const SORT_OPTIONS = [
  { value: "waiting_first", label: "Waiting GO first" },
  { value: "recent", label: "Most recent" },
  { value: "title", label: "Title A-Z" },
] as const

const STATUS_PRIORITY: Record<CampaignDeliverableStatus, number> = {
  waiting_go: 0,
  changes_requested: 1,
  draft: 2,
  scheduled: 3,
  published: 4,
}

const KIND_LABEL: Record<CampaignDeliverableKind, string> = {
  post: "Post",
  image: "Image",
  video: "Video",
  carousel: "Carousel",
  email: "Email",
  doc: "Doc",
}

export function CampaignDeliverablesPanel({
  org,
  orgSlug,
  projectId,
  campaignId,
  detail,
  actorName,
  statusFilter,
  onStatusFilterChange,
  channelFilter,
  onChannelFilterChange,
  selectedId,
  onSelectId,
  onOpenAssets,
  onOpenSchedule,
  onNotice,
}: {
  org?: Company
  orgSlug: string
  projectId: string
  campaignId: string
  detail: CampaignDetailRecord
  actorName: string
  statusFilter: DeliverableStatusFilter
  onStatusFilterChange: (next: DeliverableStatusFilter) => void
  channelFilter: DeliverableChannelFilter
  onChannelFilterChange: (next: DeliverableChannelFilter) => void
  selectedId: string | null
  onSelectId: (id: string) => void
  onOpenAssets?: () => void
  onOpenSchedule?: () => void
  onNotice: (text: string) => void
}) {
  const brand = useCompanyPreview(org)
  const [query, setQuery] = React.useState("")
  const [kindFilter, setKindFilter] = React.useState("all")
  const [sortBy, setSortBy] = React.useState("waiting_first")
  const [visibleLimit, setVisibleLimit] = React.useState(PAGE_SIZE)

  const [changeOpen, setChangeOpen] = React.useState(false)
  const [changeFeedback, setChangeFeedback] = React.useState("")
  const [rescheduleOpen, setRescheduleOpen] = React.useState(false)
  const [rescheduleValue, setRescheduleValue] = React.useState("2027-02-05T09:00")
  const [copiedKey, setCopiedKey] = React.useState<string | null>(null)
  const [previewStyle, setPreviewStyle] = React.useState<"feed" | "artifact">("feed")

  const statusCounts = React.useMemo(() => {
    const counts: Record<DeliverableStatusFilter, number> = {
      all: detail.deliverables.length,
      waiting_go: 0,
      scheduled: 0,
      published: 0,
      changes_requested: 0,
      draft: 0,
    }
    for (const d of detail.deliverables) {
      counts[d.status] = (counts[d.status] ?? 0) + 1
    }
    return counts
  }, [detail.deliverables])

  const channelCounts = React.useMemo(() => {
    const counts: Record<ProjectCampaignChannel, number> = {
      linkedin: 0,
      facebook: 0,
      website: 0,
      email: 0,
      telegram: 0,
    }
    for (const d of detail.deliverables) {
      const seen = new Set<ProjectCampaignChannel>()
      for (const pub of d.publications) {
        if (!seen.has(pub.channel)) {
          seen.add(pub.channel)
          counts[pub.channel] += 1
        }
      }
    }
    return counts
  }, [detail.deliverables])

  const filtered = React.useMemo(() => {
    const q = query.trim().toLowerCase()
    const list = detail.deliverables.filter((d) => {
      if (statusFilter !== "all" && d.status !== statusFilter) return false
      if (channelFilter !== "all" && !d.publications.some((p) => p.channel === channelFilter)) {
        return false
      }
      if (kindFilter !== "all" && d.kind !== kindFilter) return false
      if (!q) return true
      const hay = `${d.code} ${d.title} ${d.workflowName} ${d.agentId} ${d.publications.map((p) => p.accountHandle).join(" ")}`.toLowerCase()
      return hay.includes(q)
    })

    list.sort((a, b) => {
      if (sortBy === "title") return a.title.localeCompare(b.title)
      if (sortBy === "recent") return Date.parse(b.updatedAt) - Date.parse(a.updatedAt)
      return (
        STATUS_PRIORITY[a.status] - STATUS_PRIORITY[b.status] ||
        Date.parse(b.updatedAt) - Date.parse(a.updatedAt)
      )
    })
    return list
  }, [channelFilter, detail.deliverables, kindFilter, query, sortBy, statusFilter])

  const visible = filtered.slice(0, visibleLimit)

  const selected: CampaignDeliverable | null = React.useMemo(() => {
    if (selectedId) {
      const inFiltered = filtered.find((d) => d.id === selectedId)
      if (inFiltered) return inFiltered
    }
    return filtered[0] ?? null
  }, [filtered, selectedId])

  const copyText = (key: string, value: string, noticeMsg?: string) => {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      void navigator.clipboard.writeText(value).catch(() => undefined)
    }
    setCopiedKey(key)
    if (noticeMsg) onNotice(noticeMsg)
    window.setTimeout(() => setCopiedKey((cur) => (cur === key ? null : cur)), 1800)
  }

  const handleApproveGo = (d: CampaignDeliverable) => {
    const updated = approveCampaignDeliverable(orgSlug, projectId, campaignId, d.id, actorName)
    if (!updated) return
    emitCampaignSignal(orgSlug, {
      topic: "approvals",
      level: "info",
      projectId,
      title: `Approved GO: ${d.code} · ${d.title}`,
      body: `${actorName} approved ${d.code} and moved ${d.publications.length} channel target(s) to Scheduled.`,
      href: `/${orgSlug}?section=tasks`,
      dedupeKey: `camp-go-approved-${d.id}`,
    })
    setChangeOpen(false)
    onNotice(`Approved ${d.code} and scheduled across ${d.publications.length} channel(s).`)
  }

  const handleRequestChanges = (d: CampaignDeliverable) => {
    const note = changeFeedback.trim() || "Please revise copy and resubmit for GO review."
    const updated = requestChangesCampaignDeliverable(
      orgSlug,
      projectId,
      campaignId,
      d.id,
      note,
      actorName,
    )
    if (!updated) return
    setChangeOpen(false)
    setChangeFeedback("")
    onNotice(`Requested changes on ${d.code}.`)
  }

  const handlePublishNow = (d: CampaignDeliverable) => {
    const updated = publishCampaignDeliverableNow(orgSlug, projectId, campaignId, d.id, actorName)
    if (!updated) return
    const liveUrls = updated.publications.filter((p) => p.publishedUrl).length
    emitCampaignSignal(orgSlug, {
      topic: "runs",
      level: "info",
      projectId,
      title: `Published ${d.code} across ${liveUrls} channel(s)`,
      body: `${d.title} is now live with clickable channel links.`,
      href: `/${orgSlug}?section=runs`,
      dedupeKey: `camp-published-${d.id}`,
    })
    setRescheduleOpen(false)
    onNotice(`Published ${d.code} now — ${liveUrls} live link(s) generated.`)
  }

  const handleReschedule = (d: CampaignDeliverable) => {
    const iso = rescheduleValue.includes("T")
      ? `${rescheduleValue}:00.000Z`
      : `${rescheduleValue}T09:00:00.000Z`
    const updated = rescheduleCampaignDeliverable(orgSlug, projectId, campaignId, d.id, iso)
    if (!updated) return
    setRescheduleOpen(false)
    onNotice(`Rescheduled ${d.code} for ${formatShortDateTime(iso)}.`)
  }

  const handleCopyAllLiveLinks = (d: CampaignDeliverable) => {
    const links = d.publications
      .filter((p) => p.publishedUrl)
      .map((p) => `${CHANNEL_LABEL[p.channel]} (${p.accountHandle}): ${p.publishedUrl}`)
      .join("\n")
    if (!links) return
    copyText(`all-${d.id}`, links, `Copied ${d.publications.filter((p) => p.publishedUrl).length} live link(s) for ${d.code}.`)
  }

  const kindCounts = React.useMemo(() => {
    const counts: Record<string, number> = { all: detail.deliverables.length }
    for (const d of detail.deliverables) {
      counts[d.kind] = (counts[d.kind] ?? 0) + 1
    }
    return counts
  }, [detail.deliverables])

  const outputsFilterGroups = React.useMemo<ListFilterGroup[]>(
    () => [
      {
        id: "channel",
        label: "Channel",
        value: channelFilter,
        options: [
          { value: "all", label: "All channels", count: detail.deliverables.length },
          ...ALL_PROJECT_CHANNELS.map((ch) => ({
            value: ch,
            label: CHANNEL_LABEL[ch],
            count: channelCounts[ch] ?? 0,
          })),
        ],
      },
      {
        id: "kind",
        label: "Content Type",
        value: kindFilter,
        options: KIND_OPTIONS.map((opt) => ({
          value: opt.value,
          label: opt.label,
          count: kindCounts[opt.value] ?? 0,
        })),
      },
    ],
    [channelFilter, channelCounts, detail.deliverables.length, kindFilter, kindCounts],
  )

  const activeOutputChips = React.useMemo<ActiveFilterChip[]>(() => {
    const chips: ActiveFilterChip[] = []
    if (channelFilter !== "all") {
      chips.push({
        id: "channel",
        label: `Channel: ${CHANNEL_LABEL[channelFilter]}`,
        onRemove: () => {
          onChannelFilterChange("all")
          setVisibleLimit(PAGE_SIZE)
        },
      })
    }
    if (kindFilter !== "all") {
      const opt = KIND_OPTIONS.find((k) => k.value === kindFilter)
      chips.push({
        id: "kind",
        label: `Type: ${opt?.label ?? kindFilter}`,
        onRemove: () => {
          setKindFilter("all")
          setVisibleLimit(PAGE_SIZE)
        },
      })
    }
    return chips
  }, [channelFilter, kindFilter, onChannelFilterChange])

  const resetOutputFilters = React.useCallback(() => {
    onChannelFilterChange("all")
    setKindFilter("all")
    setVisibleLimit(PAGE_SIZE)
  }, [onChannelFilterChange])

  return (
    <div
      data-testid="campaign-deliverables-panel"
      className="flex h-full min-h-0 flex-1 flex-col overflow-hidden"
    >
      {/* Top Sticky Status Summary Bar */}
      <div className="shrink-0 border-b border-border/80 bg-card/90 px-4 py-2 sm:px-6 lg:px-8">
        <div className="mx-auto flex w-full max-w-[1280px] flex-col gap-2">
          {/* Status Pills */}
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter outputs by status">
            {(
              [
                { id: "all", label: "All" },
                { id: "waiting_go", label: "Waiting GO" },
                { id: "scheduled", label: "Scheduled" },
                { id: "published", label: "Published" },
                { id: "changes_requested", label: "Changes requested" },
                { id: "draft", label: "Draft" },
              ] as const
            ).map((item) => {
              const active = statusFilter === item.id
              const count = statusCounts[item.id]
              return (
                <button
                  key={item.id}
                  type="button"
                  data-testid={`outputs-status-pill-${item.id}`}
                  aria-pressed={active}
                  onClick={() => {
                    onStatusFilterChange(item.id)
                    setVisibleLimit(PAGE_SIZE)
                  }}
                  className={cn(
                    "inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-full border px-2.5 text-[12px] font-medium transition-colors",
                    active
                      ? "border-foreground bg-foreground text-background"
                      : "border-border/80 bg-background text-foreground/80 hover:border-border-strong hover:text-foreground",
                  )}
                >
                  {item.id === "waiting_go" && count > 0 && !active && (
                    <span className="size-1.5 rounded-full bg-amber-500" aria-hidden="true" />
                  )}
                  <span>{item.label}</span>
                  <span
                    className={cn(
                      "rounded-full px-1.5 text-[10.5px] tabular-nums",
                      active ? "bg-background/20 text-background" : "bg-muted text-muted-foreground",
                    )}
                  >
                    {count}
                  </span>
                </button>
              )
            })}
          </div>
        </div>
      </div>

      {/* Dual Independent Scroll Master-Detail */}
      <div className="min-h-0 flex-1 overflow-y-auto lg:overflow-hidden">
        <div className="mx-auto flex w-full max-w-[1280px] flex-col px-4 py-3.5 sm:px-6 lg:h-full lg:min-h-0 lg:px-8">
          <ResizableSplitPane
            storageKey="campaignOutputs"
            defaultLeftPercent={42}
            minLeftPx={280}
            minRightPx={420}
            disableInnerScroll
            className="min-h-0 flex-1"
            left={
              <div className="flex h-full min-h-0 flex-col gap-2.5 overflow-y-auto pr-1">
                {/* Never-wrapping Search + Filter Popover + Sort Popover */}
                <div className="space-y-1.5">
                  <div className="flex items-center gap-2">
                    <ListSearchInput
                      ariaLabel="Search outputs"
                      testId="outputs-search-input"
                      value={query}
                      onChange={(v) => {
                        setQuery(v)
                        setVisibleLimit(PAGE_SIZE)
                      }}
                      placeholder="Search outputs…"
                      className="min-w-[120px] flex-1"
                    />
                    <ListFilterPopover
                      testId="outputs-filter-popover"
                      groups={outputsFilterGroups}
                      activeCount={activeOutputChips.length}
                      align="left"
                      onChange={(groupId, val) => {
                        if (groupId === "channel") {
                          onChannelFilterChange(val as DeliverableChannelFilter)
                        } else if (groupId === "kind") {
                          setKindFilter(val)
                        }
                        setVisibleLimit(PAGE_SIZE)
                      }}
                      onReset={resetOutputFilters}
                    />
                    <ListSortPopover
                      testId="outputs-sort-popover"
                      value={sortBy}
                      options={SORT_OPTIONS}
                      align="right"
                      onChange={setSortBy}
                    />
                  </div>
                  <ActiveFilterChips
                    testId="outputs-active-filter-chips"
                    chips={activeOutputChips}
                    onClearAll={resetOutputFilters}
                  />
                </div>

                {visible.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-border bg-card p-6 text-center text-[13px] text-muted-foreground">
                    No deliverables match the active status and channel filters.
                  </div>
                ) : (
                  <div className="space-y-2" data-testid="outputs-list">
                    {visible.map((d) => {
                      const active = selected?.id === d.id
                      const st = deliverableStatusMeta(d.status)
                      return (
                        <button
                          key={d.id}
                          type="button"
                          data-testid={`deliverable-card-${d.id}`}
                          onClick={() => {
                            onSelectId(d.id)
                            setChangeOpen(false)
                            setRescheduleOpen(false)
                          }}
                          className={cn(
                            "w-full cursor-pointer rounded-xl border p-3.5 text-left transition-colors",
                            active
                              ? "border-foreground/35 bg-card shadow-2xs ring-1 ring-foreground/10"
                              : "border-border/80 bg-card/90 hover:border-border-strong hover:bg-card",
                          )}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-1.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[10.5px] font-semibold text-foreground/85">
                                {d.code}
                              </span>
                              <span className="rounded-full border border-border px-2 py-0.5 text-[10.5px] font-medium text-muted-foreground">
                                {KIND_LABEL[d.kind]}
                              </span>
                              <span
                                className={cn(
                                  "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] font-semibold",
                                  st.cls,
                                )}
                              >
                                <span className={cn("size-1.5 rounded-full", st.dot)} aria-hidden="true" />
                                {st.label}
                              </span>
                            </div>
                            <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
                              <CampaignAgentAvatar id={d.agentId} size={18} />
                              <span>{CAMPAIGN_AGENT_META[d.agentId]?.name ?? d.agentId}</span>
                            </span>
                          </div>

                          <p className="mt-1.5 text-[13.5px] font-semibold text-foreground">
                            {d.title}
                          </p>
                          <p className="mt-0.5 truncate text-[11.5px] text-muted-foreground">
                            {d.workflowName}
                          </p>

                          {/* Per-Channel Publication Matrix Pills */}
                          <div
                            className="mt-2.5 flex flex-wrap items-center gap-1.5"
                            data-testid={`deliverable-pub-matrix-${d.id}`}
                          >
                            {d.publications.map((pub) => {
                              const pubSt = deliverableStatusMeta(pub.status)
                              return (
                                <span
                                  key={`${d.id}-${pub.channel}-${pub.accountHandle}`}
                                  className="inline-flex items-center gap-1 rounded-lg border border-border/75 bg-muted/35 px-2 py-0.5 text-[11px] text-foreground/85"
                                >
                                  <CampaignChannelIcon channel={pub.channel} size={14} />
                                  <span className="font-medium">{CHANNEL_LABEL[pub.channel]}</span>
                                  <span className="text-muted-foreground">·</span>
                                  <span
                                    className={cn(
                                      "font-medium",
                                      pub.status === "published"
                                        ? "text-emerald-700 dark:text-emerald-400"
                                        : pub.status === "waiting_go"
                                          ? "text-amber-800 dark:text-amber-300"
                                          : "text-foreground/75",
                                    )}
                                  >
                                    {pub.status === "scheduled" && pub.scheduledFor
                                      ? `Scheduled · ${formatShortDateTime(pub.scheduledFor)}`
                                      : pubSt.label}
                                  </span>
                                  {pub.status === "published" && pub.publishedUrl && (
                                    <ExternalLinkIcon
                                      className="size-2.5 text-emerald-600"
                                      aria-hidden="true"
                                    />
                                  )}
                                  {pub.status === "published" && pub.metrics?.views !== undefined && (
                                    <span className="text-[10px] text-muted-foreground tabular-nums">
                                      ({formatCompactNumber(pub.metrics.views)})
                                    </span>
                                  )}
                                </span>
                              )
                            })}
                          </div>
                        </button>
                      )
                    })}
                  </div>
                )}

                <ListPaginationBar
                  shown={visible.length}
                  total={filtered.length}
                  pageSize={PAGE_SIZE}
                  itemLabel="outputs"
                  onLoadMore={() => setVisibleLimit((n) => n + PAGE_SIZE)}
                />
              </div>
            }
            right={
              <div
                data-testid="deliverable-inspector"
                className="flex h-full min-h-0 flex-col overflow-hidden rounded-2xl border border-border/85 bg-card shadow-2xs"
              >
                {!selected ? (
                  <div className="flex flex-1 items-center justify-center p-8 text-center text-[13px] text-muted-foreground">
                    Select an output to inspect its artifact, channel distribution, and live links.
                  </div>
                ) : (
                  <>
                    {/* Scrollable Inspector Body */}
                    <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5">
                      {/* Inspector Header */}
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="rounded bg-muted px-2 py-0.5 font-mono text-[11px] font-semibold text-foreground">
                              {selected.code}
                            </span>
                            <span className="rounded-full border border-border px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                              {KIND_LABEL[selected.kind]}
                            </span>
                            <span
                              data-testid="inspector-deliverable-status"
                              className={cn(
                                "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold",
                                deliverableStatusMeta(selected.status).cls,
                              )}
                            >
                              {deliverableStatusMeta(selected.status).label}
                            </span>
                          </div>
                          <h2 className="mt-2 text-[17px] font-semibold tracking-[-0.015em] text-foreground">
                            {selected.title}
                          </h2>
                          <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[12px] text-muted-foreground">
                            <span className="inline-flex items-center gap-1.5 text-foreground/85">
                              <CampaignAgentAvatar id={selected.agentId} size={18} />
                              {CAMPAIGN_AGENT_META[selected.agentId]?.name ?? selected.agentId}
                            </span>
                            <span>·</span>
                            <a
                              href={`/${orgSlug}?section=workflows&workflow=${selected.workflowId}`}
                              className="hover:text-foreground hover:underline"
                            >
                              {selected.workflowName}
                            </a>
                            {selected.runId && <>
                            <span>·</span>
                            <a
                              href={`/${orgSlug}?section=runs&run=${selected.runId}`}
                              className="font-mono text-[11px] hover:text-foreground hover:underline"
                            >
                              {selected.runId}
                            </a>
                            </>}
                          </div>
                        </div>

                        {selected.savedAsset.scope === "chat" ? (
                          <a className="inline-flex shrink-0 items-center gap-1 text-sm font-medium hover:underline"
                            href={`?thread=${encodeURIComponent(selected.savedAsset.threadId ?? "")}`}>
                            Open chat brief <ArrowUpRightIcon className="size-3.5" />
                          </a>
                        ) : <button
                          type="button"
                          data-testid="saved-in-project-assets-btn"
                          onClick={onOpenAssets}
                          className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-border-strong/80 bg-background px-2.5 text-[12px] font-medium text-foreground hover:bg-muted"
                        >
                          <FolderOpenIcon className="size-3.5 text-muted-foreground" aria-hidden="true" />
                          Saved in Project Assets
                          <ArrowUpRightIcon className="size-3.5" aria-hidden="true" />
                        </button>}
                      </div>

                      {selected.approvalMeta?.revisionNote && (
                        <div className="rounded-xl border border-border/80 bg-muted/40 px-3.5 py-2.5 text-[12px] text-foreground/85">
                          <span className="font-semibold text-foreground">Review note: </span>
                          {selected.approvalMeta.revisionNote}
                          {selected.approvalMeta.decidedBy && (
                            <span className="text-muted-foreground">
                              {" "}
                              — {selected.approvalMeta.decidedBy}
                            </span>
                          )}
                        </div>
                      )}

                      {/* Real Platform Feed Preview + Presentation QA for Social Posts & Carousels */}
                      {(() => {
                        const primaryChannel = selected.publications[0]?.channel
                        const art = selected.artifact
                        if (
                          (selected.kind !== "post" && selected.kind !== "carousel" && selected.kind !== "image") ||
                          (primaryChannel !== "linkedin" && primaryChannel !== "facebook") ||
                          (art.kind !== "post" && art.kind !== "image")
                        ) {
                          return <ArtifactPreviewCard artifact={toApprovalArtifact(art)} />
                        }
                        const bodyText =
                          art.kind === "post"
                            ? art.body
                            : art.caption ?? selected.title
                        const hookLine = bodyText.split(/\n{2,}/)[0] ?? selected.title
                        const previewImageUrl = art.previewUrl
                        const qaPlatform: TrendPostPlatform =
                          primaryChannel === "linkedin" ? "linkedin" : "facebook"
                        const presentationQa = evaluatePlatformPresentationQA(
                          {
                            platform: qaPlatform,
                            format: selected.kind === "carousel" ? "carousel" : "post",
                            hook: hookLine,
                            body: bodyText,
                            hashtags: art.kind === "post" ? art.hashtags ?? [] : [],
                            aspectRatio: "4:5",
                            generatedImageUrl: previewImageUrl,
                          },
                          { hasVisual: Boolean(previewImageUrl), visualMode: "code_render" },
                        )

                        const previewPost: TrendFactoryPost = {
                          id: selected.id,
                          index: 1,
                          platform: qaPlatform,
                          platformLabel: primaryChannel === "linkedin" ? "LinkedIn" : "Facebook",
                          format: selected.kind === "carousel" ? "carousel" : "post",
                          trendId: campaignId,
                          trendTopic: detail.briefOverride.angle,
                          title: selected.title,
                          hook: hookLine,
                          body: bodyText === hookLine ? "" : bodyText.slice(hookLine.length).trim(),
                          cta: "",
                          hashtags: art.kind === "post" ? art.hashtags ?? [] : [],
                          visualPrompt: art.kind === "post" ? art.mediaNote ?? selected.title : art.alt,
                          visualStyle: "WorkOptional Studio",
                          aspectRatio: "4:5",
                          skillsUsed: [],
                          qaScore: 94,
                          qaNotes: "Campaign deliverable preview.",
                          generatedImageUrl: previewImageUrl,
                          imageEngine: previewImageUrl ? "demo-library" : "code-render-remotion",
                          approvalStatus: selected.status === "waiting_go" ? "waiting_go" : "approved",
                        }

                        const modalActions =
                          selected.status === "waiting_go" ? (
                            <>
                              <button
                                type="button"
                                onClick={() => setChangeOpen(true)}
                                className="inline-flex h-8.5 cursor-pointer items-center gap-1.5 rounded-lg border border-border-strong bg-background px-3 text-[12px] font-medium text-foreground hover:bg-muted"
                              >
                                <MessageSquareWarningIcon className="size-3.5" aria-hidden="true" />
                                Request Changes
                              </button>
                              <button
                                type="button"
                                onClick={() => handleApproveGo(selected)}
                                className="inline-flex h-8.5 cursor-pointer items-center gap-1.5 rounded-lg bg-primary px-3.5 text-[12px] font-semibold text-primary-foreground hover:bg-primary-hover"
                              >
                                <CheckCircle2Icon className="size-3.5" aria-hidden="true" />
                                Approve (GO)
                              </button>
                            </>
                          ) : undefined

                        return (
                          <div data-testid="campaign-social-preview-block" className="space-y-3">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="text-[12px] font-semibold text-foreground">
                                Deliverable Preview
                              </span>
                              <div className="inline-flex items-center rounded-lg border border-border-strong/75 bg-muted/40 p-0.5 text-[11px] font-medium">
                                <button
                                  type="button"
                                  onClick={() => setPreviewStyle("feed")}
                                  className={cn(
                                    "h-6.5 cursor-pointer rounded-md px-2.5 transition-colors",
                                    previewStyle === "feed"
                                      ? "bg-card text-foreground shadow-2xs"
                                      : "text-muted-foreground hover:text-foreground",
                                  )}
                                >
                                  Platform Preview
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setPreviewStyle("artifact")}
                                  className={cn(
                                    "h-6.5 cursor-pointer rounded-md px-2.5 transition-colors",
                                    previewStyle === "artifact"
                                      ? "bg-card text-foreground shadow-2xs"
                                      : "text-muted-foreground hover:text-foreground",
                                  )}
                                >
                                  Raw Artifact
                                </button>
                              </div>
                            </div>

                            {previewStyle === "feed" ? (
                              <div className="space-y-3">
                                <PlatformPostPreview
                                  post={previewPost}
                                  visualMode={previewImageUrl ? "ai_reference" : "code_render"}
                                  orgName={brand.name || (art.kind === "post" ? art.accountName : orgSlug)}
                                  avatarUrl={brand.logoUrl}
                                  tagline={brand.tagline}
                                  backgroundImageUrl={previewImageUrl}
                                  hideQaStrip
                                  modalFooter={modalActions}
                                />
                                <PresentationQaStrip
                                  presentationQa={presentationQa}
                                  testId="campaign-presentation-qa-strip"
                                />
                              </div>
                            ) : (
                              <ArtifactPreviewCard artifact={toApprovalArtifact(art)} />
                            )}
                          </div>
                        )
                      })()}

                      {/* Dedicated Channel Distribution & Live Links Card */}
                      <section
                        aria-label="Channel distribution and live links"
                        data-testid="channel-distribution-card"
                        className="rounded-xl border border-border/85 bg-muted/20 p-4"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h3 className="text-[13px] font-semibold text-foreground">
                            Channel Distribution &amp; Live Links ({selected.publications.length})
                          </h3>
                          {onOpenSchedule && (
                            <button
                              type="button"
                              onClick={onOpenSchedule}
                              className="inline-flex cursor-pointer items-center gap-1 text-[12px] font-medium text-muted-foreground hover:text-foreground"
                            >
                              Open in Schedule
                              <ArrowUpRightIcon className="size-3" aria-hidden="true" />
                            </button>
                          )}
                        </div>

                        <div className="mt-3 space-y-2.5">
                          {selected.publications.map((pub) => {
                            const pubMeta = deliverableStatusMeta(pub.status)
                            const copyId = `${selected.id}-${pub.channel}`
                            return (
                              <div
                                key={`${selected.id}-${pub.channel}-${pub.accountHandle}`}
                                data-testid={`pub-row-${pub.channel}`}
                                className="rounded-xl border border-border/80 bg-card p-3"
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <div className="flex min-w-0 items-center gap-2">
                                    <CampaignChannelIcon channel={pub.channel} size={22} />
                                    <div className="min-w-0">
                                      <div className="flex flex-wrap items-center gap-1.5">
                                        <span className="text-[13px] font-semibold text-foreground">
                                          {CHANNEL_LABEL[pub.channel]}
                                        </span>
                                        <span className="truncate text-[12px] text-muted-foreground">
                                          {pub.accountHandle}
                                        </span>
                                      </div>
                                    </div>
                                  </div>
                                  <span
                                    className={cn(
                                      "rounded-full px-2 py-0.5 text-[11px] font-semibold",
                                      pubMeta.cls,
                                    )}
                                  >
                                    {pubMeta.label}
                                  </span>
                                </div>

                                {pub.status === "published" && pub.publishedUrl && (
                                  <div className="mt-2.5 space-y-2 border-t border-border/60 pt-2.5">
                                    <div className="flex flex-wrap items-center justify-between gap-2 text-[12px]">
                                      <span className="text-muted-foreground">
                                        Published {formatShortDateTime(pub.publishedAt)}
                                      </span>
                                      <div className="flex items-center gap-1.5">
                                        <a
                                          href={pub.publishedUrl}
                                          target="_blank"
                                          rel="noreferrer"
                                          data-testid={`live-url-${pub.channel}`}
                                          className="inline-flex h-7 items-center gap-1 rounded-md border border-emerald-500/35 bg-emerald-500/10 px-2.5 text-[11.5px] font-semibold text-emerald-700 hover:bg-emerald-500/20 dark:text-emerald-300"
                                        >
                                          Open live post
                                          <ExternalLinkIcon className="size-3" aria-hidden="true" />
                                        </a>
                                        <button
                                          type="button"
                                          onClick={() =>
                                            copyText(
                                              copyId,
                                              pub.publishedUrl!,
                                              `Copied ${CHANNEL_LABEL[pub.channel]} link.`,
                                            )
                                          }
                                          className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-md border border-border-strong bg-background px-2 text-[11.5px] font-medium text-foreground hover:bg-muted"
                                        >
                                          {copiedKey === copyId ? (
                                            <>
                                              <CheckIcon className="size-3 text-emerald-600" aria-hidden="true" />
                                              Copied
                                            </>
                                          ) : (
                                            <>
                                              <CopyIcon className="size-3" aria-hidden="true" />
                                              Copy link
                                            </>
                                          )}
                                        </button>
                                      </div>
                                    </div>

                                    {pub.metrics && (
                                      <div className="flex flex-wrap items-center gap-3 text-[11.5px] text-muted-foreground tabular-nums">
                                        <span>
                                          <strong className="font-semibold text-foreground">
                                            {formatCompactNumber(pub.metrics.views ?? 0)}
                                          </strong>{" "}
                                          views
                                        </span>
                                        <span>
                                          <strong className="font-semibold text-foreground">
                                            {formatCompactNumber(pub.metrics.engagements ?? 0)}
                                          </strong>{" "}
                                          engagements
                                        </span>
                                        <span>
                                          <strong className="font-semibold text-foreground">
                                            {formatCompactNumber(pub.metrics.clicks ?? 0)}
                                          </strong>{" "}
                                          clicks
                                        </span>
                                        <span>
                                          <strong className="font-semibold text-foreground">
                                            {formatCompactNumber(pub.metrics.leads ?? 0)}
                                          </strong>{" "}
                                          leads
                                        </span>
                                      </div>
                                    )}
                                  </div>
                                )}

                                {pub.status === "scheduled" && (
                                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-2 text-[12px] text-muted-foreground">
                                    <span>Scheduled for {formatShortDateTime(pub.scheduledFor)}</span>
                                    <button
                                      type="button"
                                      onClick={() => setRescheduleOpen(true)}
                                      className="cursor-pointer font-medium text-foreground hover:underline"
                                    >
                                      Reschedule
                                    </button>
                                  </div>
                                )}

                                {pub.status === "waiting_go" && (
                                  <p className="mt-2 border-t border-border/60 pt-2 text-[12px] text-amber-800 dark:text-amber-300">
                                    Awaiting human GO approval before scheduling.
                                  </p>
                                )}
                              </div>
                            )
                          })}
                        </div>
                      </section>
                    </div>

                    {/* Pinned Bottom Action Footer */}
                    <div
                      data-testid="deliverable-action-footer"
                      className="shrink-0 border-t border-border/80 bg-card px-5 py-3.5"
                    >
                      {changeOpen && (
                        <div className="mb-3 rounded-xl border border-border bg-muted/35 p-3">
                          <label
                            htmlFor="deliverable-change-note"
                            className="block text-[12px] font-medium text-foreground"
                          >
                            Revision feedback for {CAMPAIGN_AGENT_META[selected.agentId]?.name ?? selected.agentId}
                          </label>
                          <textarea
                            id="deliverable-change-note"
                            data-testid="deliverable-change-textarea"
                            rows={2}
                            value={changeFeedback}
                            onChange={(e) => setChangeFeedback(e.target.value)}
                            placeholder="Describe what to tighten before resubmitting for GO approval…"
                            className="mt-1.5 w-full rounded-lg border border-border-strong bg-background px-3 py-2 text-[12.5px] text-foreground focus:border-foreground/50 focus:outline-none"
                          />
                          <div className="mt-2 flex items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => setChangeOpen(false)}
                              className="inline-flex h-8 cursor-pointer items-center rounded-lg border border-border-strong bg-background px-3 text-[12px] font-medium text-foreground hover:bg-muted"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              data-testid="deliverable-confirm-changes-btn"
                              onClick={() => handleRequestChanges(selected)}
                              className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg bg-destructive px-3 text-[12px] font-medium text-white hover:bg-destructive/90"
                            >
                              Confirm Request Changes
                            </button>
                          </div>
                        </div>
                      )}

                      {rescheduleOpen && selected.status === "scheduled" && (
                        <div className="mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-border bg-muted/35 p-3">
                          <span className="text-[12px] font-medium text-foreground">
                            New publish slot (UTC)
                          </span>
                          <DateTimePicker
                            value={rescheduleValue}
                            onChange={setRescheduleValue}
                            ariaLabel="New publish slot (UTC)"
                            testId="deliverable-reschedule-input"
                            id="deliverable-reschedule-input"
                            size="sm"
                            className="w-[240px] max-w-full"
                          />
                          <div className="ml-auto flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setRescheduleOpen(false)}
                              className="inline-flex h-8 cursor-pointer items-center rounded-lg border border-border-strong bg-background px-2.5 text-[12px]"
                            >
                              <XIcon className="size-3.5" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              data-testid="deliverable-confirm-reschedule-btn"
                              onClick={() => handleReschedule(selected)}
                              className="inline-flex h-8 cursor-pointer items-center rounded-lg bg-foreground px-3 text-[12px] font-medium text-background hover:bg-foreground/90"
                            >
                              Save slot
                            </button>
                          </div>
                        </div>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-2">
                        {(selected.status === "waiting_go" ||
                          selected.status === "draft" ||
                          selected.status === "changes_requested") && (
                          <>
                            <button
                              type="button"
                              data-testid="deliverable-approve-go-btn"
                              onClick={() => handleApproveGo(selected)}
                              className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg bg-emerald-600 px-4 text-[13px] font-semibold text-white shadow-2xs hover:bg-emerald-700"
                            >
                              <CheckCircle2Icon className="size-4" aria-hidden="true" />
                              Approve (GO) &amp; Schedule
                            </button>
                            <button
                              type="button"
                              data-testid="deliverable-request-changes-btn"
                              onClick={() => setChangeOpen((v) => !v)}
                              className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-border-strong bg-background px-3.5 text-[13px] font-medium text-foreground hover:bg-muted"
                            >
                              <MessageSquareWarningIcon className="size-3.5" aria-hidden="true" />
                              Request Changes
                            </button>
                          </>
                        )}

                        {selected.status === "scheduled" && (
                          <>
                            <button
                              type="button"
                              data-testid="deliverable-publish-now-btn"
                              onClick={() => handlePublishNow(selected)}
                              className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg bg-primary px-4 text-[13px] font-semibold text-primary-foreground shadow-2xs hover:bg-primary/90"
                            >
                              <SendIcon className="size-3.5" aria-hidden="true" />
                              Publish Now (Dry-run)
                            </button>
                            <button
                              type="button"
                              data-testid="deliverable-reschedule-btn"
                              onClick={() => setRescheduleOpen((v) => !v)}
                              className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-border-strong bg-background px-3.5 text-[13px] font-medium text-foreground hover:bg-muted"
                            >
                              <CalendarClockIcon className="size-3.5" aria-hidden="true" />
                              Reschedule
                            </button>
                          </>
                        )}

                        {selected.status === "published" && (
                          <button
                            type="button"
                            data-testid="deliverable-copy-all-links-btn"
                            onClick={() => handleCopyAllLiveLinks(selected)}
                            className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg bg-foreground px-4 text-[13px] font-medium text-background hover:bg-foreground/90"
                          >
                            {copiedKey === `all-${selected.id}` ? (
                              <>
                                <CheckIcon className="size-4 text-emerald-400" aria-hidden="true" />
                                Copied Live Links
                              </>
                            ) : (
                              <>
                                <CopyIcon className="size-3.5" aria-hidden="true" />
                                Copy All Live Links
                              </>
                            )}
                          </button>
                        )}
                      </div>
                    </div>
                  </>
                )}
              </div>
            }
          />
        </div>
      </div>
    </div>
  )
}
