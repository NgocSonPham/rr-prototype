"use client"

import type { Company } from "../../lib/entry-path"
import { useCompanyPreview } from "../../lib/data/company-preview"
import * as React from "react"
import { createPortal } from "react-dom"
import {
  ArrowUpRightIcon,
  BookOpenIcon,
  CheckCircle2Icon,
  ClockIcon,
  CpuIcon,
  ExternalLinkIcon,
  MailIcon,
  Maximize2Icon,
  PauseIcon,
  PlayIcon,
  XIcon,
} from "lucide-react"
import type { AgentId } from "../../lib/mock"
import type { TrendFactoryPost, TrendPostPlatform } from "../../lib/workflows/index"
import { cn } from "../../lib/utils"
import { AgentArt } from "../agent-art"
import { PostPreview } from "../post-preview"
import { PlatformPostPreview } from "../workflows/platform-post-preview"
import { PLATFORM_META, PlatformIcon, type SchedulePlatform } from "./platform-badge"
import type { CalendarEvent, RecurringSchedule, ScheduleTargetType } from "./schedule-data"

function targetBadgeLabel(type: ScheduleTargetType | "content"): string {
  if (type === "workflow") return "Workflow"
  if (type === "system") return "System"
  if (type === "content") return "Scheduled post"
  return "Agent"
}

function toTrendPostPlatform(platform: SchedulePlatform): TrendPostPlatform {
  if (platform === "linkedin") return "linkedin"
  if (platform === "facebook") return "facebook"
  if (platform === "x") return "x_threads"
  if (platform === "youtube") return "reels_9x16"
  return "website"
}

function buildTrendPostFromEvent(ev: CalendarEvent): TrendFactoryPost {
  const platform = ev.platform ?? "linkedin"
  const meta = PLATFORM_META[platform]
  const body = ev.bodyCopy ?? ev.title
  const firstPara = body.split(/\n{2,}/)[0] ?? body
  const restPara = body.slice(firstPara.length).trim()
  return {
    id: ev.sourceId,
    index: 1,
    platform: toTrendPostPlatform(platform),
    platformLabel: meta.label,
    format:
      platform === "youtube"
        ? "video_9x16"
        : platform === "x"
          ? "thread"
          : (ev.format ?? "").toLowerCase().includes("carousel")
            ? "carousel"
            : platform === "website"
              ? "article_snippet"
              : "post",
    trendId: ev.sourceId,
    trendTopic: ev.campaignName ?? "Book 2 Pre-Order Launch",
    title: ev.headline ?? ev.title,
    hook: firstPara,
    body: restPara,
    cta: ev.ctaLabel ?? "Learn more at workoptional.ai",
    hashtags: ev.hashtags ?? [],
    visualPrompt: ev.headline ?? ev.title,
    visualStyle: "WorkOptional Studio",
    aspectRatio: platform === "youtube" ? "9:16" : "4:5",
    skillsUsed: [],
    qaScore: 95,
    qaNotes: "Book 2 V5.1 verbatim quote verified.",
    generatedImageUrl: ev.imageUrl,
    imageEngine: ev.imageUrl ? "demo-library" : "code-render-remotion",
    approvalStatus: ev.goStatus === "pending_go" ? "waiting_go" : "approved",
  }
}

function ScheduleFullPreviewModal({
  event,
  org,
  isAdmin,
  onApprove,
  onClose,
}: {
  event: CalendarEvent
  org: Company
  isAdmin: boolean
  onApprove?: (contentId: string) => void
  onClose: () => void
}) {
  const brand = useCompanyPreview(org)
  React.useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose()
    }
    document.addEventListener("keydown", onKeyDown)
    return () => document.removeEventListener("keydown", onKeyDown)
  }, [onClose])

  const platform = event.platform ?? "linkedin"
  const meta = PLATFORM_META[platform]
  const fullText = [
    event.bodyCopy ?? event.title,
    event.hashtags?.length ? event.hashtags.join(" ") : "",
  ]
    .filter(Boolean)
    .join("\n\n")

  const trendPost = React.useMemo(() => buildTrendPostFromEvent(event), [event])

  const modalNode = (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Full post preview: ${event.title}`}
      data-testid="schedule-full-preview-modal"
      onClick={onClose}
      className="fixed inset-0 z-[80] flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs sm:p-6"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-border-strong bg-card shadow-2xl"
      >
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-border bg-card px-5 py-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <PlatformIcon platform={platform} size={18} />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5 text-[11.5px] text-muted-foreground">
                <span className="font-semibold text-foreground">{meta.label}</span>
                <span>·</span>
                <span>{event.accountHandle ?? meta.handle}</span>
                <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
                  <span className="size-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
                  Connected
                </span>
              </div>
              <h3 className="truncate text-[14.5px] font-semibold text-foreground">
                {event.headline ?? event.title}
              </h3>
            </div>
          </div>

          <button
            type="button"
            data-testid="schedule-full-preview-close"
            aria-label="Close full post preview"
            onClick={onClose}
            className="grid size-8 shrink-0 cursor-pointer place-items-center rounded-lg border border-border-strong/75 bg-background text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            <XIcon className="size-4" aria-hidden="true" />
          </button>
        </div>

        {/* Body */}
        <div className="min-h-0 flex-1 overflow-y-auto bg-muted/25 p-5 sm:p-6">
          {platform === "instagram" ? (
            <div className="mx-auto max-w-[460px]">
              <PostPreview
                post={{
                  platform: "instagram",
                  name: brand.name || org.name,
                  avatarUrl: brand.logoUrl,
                  handle: (event.accountHandle ?? meta.handle).replace(/^@/, ""),
                  text: fullText,
                  imageUrl: event.imageUrl,
                  presigned: true,
                  visual: event.headline ?? event.title,
                }}
              />
            </div>
          ) : platform === "email" ? (
            <article
              data-testid="schedule-email-preview"
              className="mx-auto max-w-[580px] overflow-hidden rounded-xl border border-border-strong/80 bg-card shadow-sm"
            >
              <div className="border-b border-border/80 bg-muted/35 px-5 py-3">
                <div className="flex items-center gap-2 text-[11.5px] text-muted-foreground">
                  <MailIcon className="size-3.5 text-[#0F766E]" aria-hidden="true" />
                  <span className="font-semibold text-foreground">{event.accountHandle ?? meta.handle}</span>
                  <span>·</span>
                  <span>newsletter@workoptional.ai</span>
                </div>
                <div className="mt-1 text-[15px] font-semibold text-foreground">
                  Subject: {event.headline ?? event.title}
                </div>
              </div>
              {event.imageUrl && (
                <div className="overflow-hidden border-b border-border/80 bg-slate-950">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={event.imageUrl}
                    alt={event.headline ?? event.title}
                    className="aspect-video w-full object-cover"
                  />
                </div>
              )}
              <div className="space-y-3 p-5">
                {event.bookQuote && (
                  <blockquote className="rounded-lg border-l-2 border-primary bg-muted/40 px-3.5 py-2.5 text-[13px] italic text-foreground">
                    &ldquo;{event.bookQuote}&rdquo;
                  </blockquote>
                )}
                <p className="whitespace-pre-line text-[13.5px] leading-relaxed text-foreground/90">
                  {event.bodyCopy}
                </p>
                {event.ctaLabel && (
                  <div className="pt-1">
                    <span className="inline-flex rounded-lg bg-primary px-4 py-2 text-[12.5px] font-semibold text-primary-foreground">
                      {event.ctaLabel}
                    </span>
                  </div>
                )}
              </div>
            </article>
          ) : (
            <PlatformPostPreview
              post={trendPost}
              visualMode="code_render"
              orgName={brand.name || org.name}
              avatarUrl={brand.logoUrl}
              tagline={brand.tagline}
              hideQaStrip
              hideFullPreview
            />
          )}
        </div>

        {/* Footer */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-border bg-card px-5 py-3">
          <span className="text-[12px] text-muted-foreground">
            Scheduled {event.timeLabel}
            {event.timezone ? ` · ${event.timezone}` : ""} · {event.format ?? "Scheduled post"}
          </span>
          <div className="flex items-center gap-2">
            {isAdmin && event.goStatus === "pending_go" && onApprove && (
              <button
                type="button"
                data-testid="schedule-modal-approve-go-btn"
                onClick={() => {
                  onApprove(event.sourceId)
                  onClose()
                }}
                className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg bg-primary px-3.5 text-[12px] font-semibold text-primary-foreground shadow-2xs transition-colors hover:bg-primary-hover"
              >
                <CheckCircle2Icon className="size-3.5" aria-hidden="true" />
                Approve (GO)
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="inline-flex h-8 cursor-pointer items-center rounded-lg border border-border-strong/80 bg-card px-3 text-[12px] font-medium text-foreground hover:bg-muted"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  )

  return typeof document !== "undefined" ? createPortal(modalNode, document.body) : modalNode
}

export function ScheduleEventDetailCard({
  event,
  org,
  isAdmin,
  schedule,
  onRunNow,
  onToggleSchedule,
  onApproveContent,
  onNavigateCompany,
  runHref,
}: {
  event: CalendarEvent
  org: Company
  isAdmin: boolean
  schedule: RecurringSchedule | null
  onRunNow?: (schedule: RecurringSchedule) => void
  onToggleSchedule?: (schedule: RecurringSchedule) => void
  onApproveContent?: (contentId: string) => void
  onNavigateCompany?: (href: string) => void
  runHref?: (agentId?: AgentId) => string
}) {
  const [fullPreviewOpen, setFullPreviewOpen] = React.useState(false)

  if (event.kind === "content" && event.platform) {
    const meta = PLATFORM_META[event.platform]
    const isPendingGo = event.goStatus === "pending_go"

    return (
      <div
        data-testid="calendar-event-detail"
        className="space-y-3.5 rounded-xl border border-border-strong/75 bg-card p-3.5 shadow-2xs"
      >
        {/* Top Platform + Channel Connected + Status Header */}
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <PlatformIcon platform={event.platform} size={18} />
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5 text-[12px] font-semibold text-foreground">
                  <span>{meta.label}</span>
                  <span className="font-normal text-muted-foreground">·</span>
                  <span className="truncate font-medium text-foreground/85">
                    {event.accountHandle ?? meta.handle}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                  <span className="inline-flex items-center gap-1 font-medium text-emerald-700 dark:text-emerald-400">
                    <span className="size-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
                    Connected
                  </span>
                  <span>·</span>
                  <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                    <ClockIcon className="size-3" aria-hidden="true" />
                    {event.timeLabel}
                    {event.timezone ? ` (${event.timezone})` : ""}
                  </span>
                </div>
              </div>
            </div>

            <span
              data-testid="calendar-event-go-status"
              className={cn(
                "inline-flex shrink-0 items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold",
                isPendingGo
                  ? "border-amber-500/35 bg-amber-500/10 text-amber-800 dark:text-amber-300"
                  : "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400",
              )}
            >
              <span
                className={cn(
                  "size-1.5 rounded-full",
                  isPendingGo ? "bg-amber-500" : "bg-emerald-500",
                )}
                aria-hidden="true"
              />
              {isPendingGo ? "Waiting GO" : "GO Approved · Scheduled"}
            </span>
          </div>

          <h4 className="text-[14px] leading-snug font-semibold text-foreground">
            {event.headline ?? event.title}
          </h4>
        </div>

        {/* Book 2 Verbatim Quote Callout */}
        {event.bookQuote && (
          <div
            data-testid="calendar-event-book-quote"
            className="rounded-lg border border-border/80 border-l-2 border-l-primary bg-muted/30 px-3 py-2"
          >
            <div className="flex items-center gap-1.5 text-[10px] font-semibold tracking-wider text-muted-foreground uppercase">
              <BookOpenIcon className="size-3 text-primary" aria-hidden="true" />
              <span>Book Quote · The Ten Commandments for the AI Age</span>
            </div>
            <p className="mt-1 text-[12px] leading-relaxed font-medium italic text-foreground">
              &ldquo;{event.bookQuote}&rdquo;
            </p>
          </div>
        )}

        {/* Embedded LIVE Platform Post Preview Card */}
        <div
          data-testid="calendar-event-live-preview"
          className="overflow-hidden rounded-xl border border-border-strong/75 bg-background shadow-2xs"
        >
          {/* Preview Chrome Bar */}
          <div className="flex items-center justify-between gap-2 border-b border-border/75 bg-muted/30 px-3 py-2">
            <div className="flex min-w-0 items-center gap-1.5">
              <PlatformIcon platform={event.platform} size={13} />
              <span className="truncate text-[11.5px] font-semibold text-foreground">
                {org.name}
              </span>
              <span className="truncate text-[11px] text-muted-foreground">
                · {event.format ?? "Scheduled post"}
              </span>
            </div>
            <button
              type="button"
              data-testid="schedule-full-preview-btn"
              onClick={() => setFullPreviewOpen(true)}
              className="inline-flex h-6.5 shrink-0 cursor-pointer items-center gap-1 rounded-md border border-border-strong/80 bg-card px-2 text-[11px] font-medium text-foreground transition-colors hover:bg-muted"
            >
              <Maximize2Icon className="size-3 text-muted-foreground" aria-hidden="true" />
              <span>Full Preview</span>
            </button>
          </div>

          {/* Real Studio Artwork */}
          {event.imageUrl && (
            <div className="relative overflow-hidden border-b border-border/75 bg-slate-950">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={event.imageUrl}
                alt={event.headline ?? event.title}
                data-testid="calendar-event-preview-img"
                className="aspect-[4/3] w-full object-cover object-top"
              />
            </div>
          )}

          {/* Post Copy, Hashtags & CTA */}
          <div className="space-y-2 p-3">
            <p className="line-clamp-4 whitespace-pre-line text-[12px] leading-relaxed text-foreground/90">
              {event.bodyCopy}
            </p>
            {event.hashtags && event.hashtags.length > 0 && (
              <div className="flex flex-wrap gap-1.5 text-[11px] font-medium text-primary">
                {event.hashtags.map((tag) => (
                  <span key={tag}>{tag}</span>
                ))}
              </div>
            )}
            {event.ctaLabel && (
              <div className="flex items-center justify-between gap-2 rounded-lg border border-border/80 bg-muted/35 px-2.5 py-1.5 text-[11px]">
                <span className="truncate font-semibold text-foreground">{event.ctaLabel}</span>
                <span className="shrink-0 font-mono text-[10px] text-muted-foreground">workoptional.ai</span>
              </div>
            )}
          </div>
        </div>

        {/* Structured Metadata Grid */}
        <dl
          data-testid="calendar-event-metadata"
          className="grid grid-cols-1 gap-2 rounded-lg border border-border/75 bg-muted/20 p-3 text-[11.5px]"
        >
          <div className="flex items-start justify-between gap-3">
            <dt className="shrink-0 text-muted-foreground">Channel &amp; Account</dt>
            <dd className="min-w-0 text-right font-medium text-foreground">
              {meta.label} · {event.accountHandle ?? meta.handle}
            </dd>
          </div>
          {event.format && (
            <div className="flex items-start justify-between gap-3">
              <dt className="shrink-0 text-muted-foreground">Format</dt>
              <dd className="min-w-0 text-right font-medium text-foreground">{event.format}</dd>
            </div>
          )}
          {event.campaignName && (
            <div className="flex items-start justify-between gap-3">
              <dt className="shrink-0 text-muted-foreground">Campaign</dt>
              <dd className="min-w-0 text-right font-medium text-foreground">{event.campaignName}</dd>
            </div>
          )}
          <div className="flex items-center justify-between gap-3">
            <dt className="shrink-0 text-muted-foreground">Prepared by</dt>
            <dd className="flex min-w-0 items-center justify-end gap-1.5 font-medium text-foreground">
              {event.agentId && (
                <span className="block size-5 shrink-0 overflow-hidden rounded-full ring-1 ring-border">
                  <AgentArt id={event.agentId} size={20} />
                </span>
              )}
              <span className="truncate">{event.agentName ?? event.targetName}</span>
            </dd>
          </div>
          {event.workflowName && (
            <div className="flex items-start justify-between gap-3">
              <dt className="shrink-0 text-muted-foreground">Workflow</dt>
              <dd className="min-w-0 text-right text-foreground/90">{event.workflowName}</dd>
            </div>
          )}
          {event.ctaUrl && (
            <div className="flex items-start justify-between gap-3">
              <dt className="shrink-0 text-muted-foreground">Destination</dt>
              <dd className="min-w-0 text-right">
                <a
                  href={event.ctaUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex max-w-full items-center gap-1 font-mono text-[11px] text-primary hover:underline"
                >
                  <span className="truncate">{event.ctaUrl.replace(/^https?:\/\//, "")}</span>
                  <ExternalLinkIcon className="size-3 shrink-0" aria-hidden="true" />
                </a>
              </dd>
            </div>
          )}
          {event.targetOutcome && (
            <div className="flex items-start justify-between gap-3">
              <dt className="shrink-0 text-muted-foreground">Target outcome</dt>
              <dd className="min-w-0 text-right font-medium text-foreground">{event.targetOutcome}</dd>
            </div>
          )}
        </dl>

        {/* Action Row: Approve (GO) + Open Project */}
        <div className="flex flex-wrap items-center gap-2 pt-0.5">
          {isAdmin && isPendingGo && onApproveContent && (
            <button
              type="button"
              data-testid="schedule-approve-go-btn"
              onClick={() => onApproveContent(event.sourceId)}
              className="inline-flex h-8 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-primary px-3 text-[12px] font-semibold text-primary-foreground shadow-2xs transition-colors hover:bg-primary-hover"
            >
              <CheckCircle2Icon className="size-3.5" aria-hidden="true" />
              Approve (GO)
            </button>
          )}

          {event.projectHref && (
            <a
              href={event.projectHref}
              onClick={(e) => {
                if (!onNavigateCompany) return
                e.preventDefault()
                onNavigateCompany(event.projectHref!)
              }}
              className="inline-flex h-8 flex-1 items-center justify-center gap-1.5 rounded-lg border border-border-strong/80 bg-card px-3 text-[12px] font-medium text-foreground transition-colors hover:bg-muted"
            >
              <span>Open Project</span>
              <ArrowUpRightIcon className="size-3.5 text-muted-foreground" aria-hidden="true" />
            </a>
          )}
        </div>

        {fullPreviewOpen && (
          <ScheduleFullPreviewModal
            event={event}
            org={org}
            isAdmin={isAdmin}
            onApprove={onApproveContent}
            onClose={() => setFullPreviewOpen(false)}
          />
        )}
      </div>
    )
  }

  // Recurring Job Detail Card
  return (
    <div
      data-testid="calendar-event-detail"
      className="space-y-3 rounded-xl border border-border-strong/75 bg-muted/25 p-3.5"
    >
      <div className="flex items-start gap-2.5">
        {event.agentId ? (
          <span className="mt-0.5 block size-8 shrink-0 overflow-hidden rounded-full ring-1 ring-border">
            <AgentArt id={event.agentId} size={32} />
          </span>
        ) : (
          <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-full border border-border bg-muted text-foreground/70">
            <CpuIcon className="size-4" strokeWidth={1.75} aria-hidden="true" />
          </span>
        )}
        <div className="min-w-0 flex-1">
          <span className="rounded bg-card px-1.5 py-0.5 text-[10.5px] font-medium text-foreground/80 ring-1 ring-border">
            {targetBadgeLabel(event.targetType)}
          </span>
          <h4 className="mt-1 text-[13.5px] leading-snug font-semibold text-foreground">
            {event.title}
          </h4>
        </div>
      </div>

      <dl className="space-y-1.5 text-[12px]">
        <div className="flex justify-between gap-2">
          <dt className="text-muted-foreground">Time</dt>
          <dd className="font-mono font-medium text-foreground tabular-nums">
            {event.timeLabel}
            {event.timezone ? ` · ${event.timezone}` : ""}
          </dd>
        </div>
        <div className="flex justify-between gap-2">
          <dt className="text-muted-foreground">Target</dt>
          <dd className="truncate font-medium text-foreground">{event.targetName}</dd>
        </div>
        <div className="flex justify-between gap-2">
          <dt className="text-muted-foreground">Scope</dt>
          <dd className="truncate text-foreground/90">{event.scope}</dd>
        </div>
        <div className="flex justify-between gap-2">
          <dt className="text-muted-foreground">Cadence</dt>
          <dd className="truncate text-foreground/90">{event.cadenceLabel}</dd>
        </div>
        {schedule?.lastRunId && runHref && (
          <div className="flex justify-between gap-2">
            <dt className="text-muted-foreground">Last run</dt>
            <dd>
              <a
                href={runHref(schedule.targetAgentId)}
                onClick={(e) => {
                  if (!onNavigateCompany) return
                  e.preventDefault()
                  onNavigateCompany(runHref(schedule.targetAgentId))
                }}
                className="inline-flex items-center gap-0.5 font-mono text-[11px] text-primary hover:underline"
              >
                {schedule.lastRunId}
                <ArrowUpRightIcon className="size-3" aria-hidden="true" />
              </a>
            </dd>
          </div>
        )}
      </dl>

      {isAdmin && schedule && onRunNow && onToggleSchedule && (
        <div className="flex items-center gap-2 border-t border-border/70 pt-2.5">
          <button
            type="button"
            onClick={() => onRunNow(schedule)}
            className="inline-flex h-7.5 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-md border border-border-strong/80 bg-card px-2.5 text-[12px] font-medium text-foreground hover:bg-muted"
          >
            <PlayIcon className="size-3 text-foreground/70" strokeWidth={2} aria-hidden="true" />
            Run now
          </button>
          <button
            type="button"
            onClick={() => onToggleSchedule(schedule)}
            className="inline-flex h-7.5 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-md border border-border-strong/80 bg-card px-2.5 text-[12px] font-medium text-foreground hover:bg-muted"
          >
            <PauseIcon className="size-3 text-foreground/70" strokeWidth={2} aria-hidden="true" />
            {schedule.enabled ? "Pause" : "Resume"}
          </button>
        </div>
      )}
    </div>
  )
}
