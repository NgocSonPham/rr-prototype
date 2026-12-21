"use client"

import * as React from "react"
import { CheckIcon, HistoryIcon, UploadIcon } from "lucide-react"
import { cn } from "@/lib/utils"
import { AGENT_TABS, websiteHash, type WebsiteScreen } from "../routes"
import type { PublishSummary, StatusSummary } from "./agent-summary"
import { ScrollRow } from "./scroll-row"
import { Skeleton } from "./skeleton"

/** Every header control is this tall, so the two rows line up. */
const HEADER_BTN = "inline-flex h-8 shrink-0 items-center justify-center font-medium whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"

const STATUS_TONE: Record<StatusSummary["tone"], { chip: string; dot: string }> = {
  ok: { chip: "bg-success-soft text-success", dot: "bg-success" },
  warn: { chip: "bg-warning-soft text-warning", dot: "bg-warning" },
  bad: { chip: "bg-danger-soft text-destructive", dot: "bg-destructive" },
  info: { chip: "bg-primary-soft text-primary", dot: "bg-primary" },
  plain: { chip: "bg-muted text-muted-foreground", dot: "bg-faint" },
}

/**
 * "Live · v2", and the way to the version history: one chip. It says whether
 * visitors get answers and from which version; a click opens the history
 * (restore an earlier version), with or without a draft waiting. On a phone
 * header it keeps the dot and the icon; the words stay its accessible name.
 */
export function StatusVersionButton({ status, onOpen }: {
  status: StatusSummary
  onOpen?: (opener: HTMLButtonElement) => void
}) {
  const tone = STATUS_TONE[status.tone]
  return (
    <button
      type="button"
      disabled={!onOpen}
      onClick={(event) => onOpen?.(event.currentTarget)}
      title="Version history"
      aria-label={`${status.label} · Version history`}
      className={cn(HEADER_BTN, "gap-1.5 rounded-full pr-2 pl-2.5 text-[12.5px] hover:brightness-95 disabled:cursor-default disabled:hover:brightness-100", tone.chip)}
    >
      <span aria-hidden className={cn("size-1.5 shrink-0 rounded-full", tone.dot)} />
      <span aria-hidden className="@max-[36rem]:hidden">{status.label}</span>
      {onOpen && <HistoryIcon className="size-3.5 shrink-0 opacity-80" aria-hidden />}
    </button>
  )
}

/** "Publish 6 changes", "Publish draft", or the count alone on a narrow header. */
export function publishLabel(publish: PublishSummary, short = false) {
  if (publish.pending === 0) return "Publish draft"
  return short ? "Publish" : `Publish ${publish.pending} ${publish.pending === 1 ? "change" : "changes"}`
}

/**
 * The publish state as one button: draft changes waiting ("Publish 6
 * changes", opens review and publish) or a quiet "All published". Without
 * `onReviewPublish` (a viewer) the waiting changes are a quiet note instead.
 */
export function PublishButton({ publish, onReviewPublish }: {
  publish: PublishSummary
  onReviewPublish?: (opener: HTMLButtonElement) => void
}) {
  if (publish.canPublish && !onReviewPublish) {
    return (
      <span role="status" title={publish.label} className="inline-flex h-8 shrink-0 items-center gap-1.5 px-1 text-[13px] font-medium whitespace-nowrap text-muted-foreground">
        <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-warning" />
        <span className="@max-[36rem]:sr-only">{publish.label}</span>
      </span>
    )
  }
  if (!publish.canPublish) {
    return (
      <span role="status" title={publish.label} className="inline-flex h-8 shrink-0 items-center gap-1.5 px-1 text-[13px] font-medium whitespace-nowrap text-muted-foreground">
        <CheckIcon className="size-4 text-success" aria-hidden />
        <span className="@max-[36rem]:sr-only">All published</span>
      </span>
    )
  }
  return (
    <button
      type="button"
      onClick={(event) => onReviewPublish?.(event.currentTarget)}
      title={`${publish.label}. Review and publish them.`}
      aria-label={publishLabel(publish)}
      className={cn(HEADER_BTN, "gap-2 rounded-lg bg-primary px-3 text-[13px] text-white hover:bg-primary-hover")}
    >
      <UploadIcon className="size-4 shrink-0 @max-[36rem]:hidden" aria-hidden />
      <span aria-hidden className="@max-[40rem]:hidden">{publishLabel(publish)}</span>
      <span aria-hidden className="hidden @max-[40rem]:inline">{publishLabel(publish, true)}</span>
      {publish.pending > 0 && (
        <span aria-hidden className="hidden min-w-5 rounded-full bg-white/20 px-1.5 text-[11.5px] leading-[18px] font-semibold tabular-nums @max-[40rem]:inline-block">{publish.pending}</span>
      )}
    </button>
  )
}

/**
 * The assistant's tabs as links (the hash is the route). `active` is the tab
 * to underline; a screen that is not a tab (Versions) underlines none.
 * The row never wraps: when it is wider than the header it scrolls sideways.
 */
export function AgentTabs({ name, active, actions }: {
  name: string
  active: WebsiteScreen | null
  /** The open tab's buttons, at the right end of the row (they never scroll away). */
  actions?: React.ReactNode
}) {
  return (
    <div className="flex min-w-0 items-center gap-2">
    <nav aria-label={name ? `${name} sections` : "Assistant sections"} className="-mx-2 min-w-0 flex-1">
      {/* At phone width the row scrolls: the open tab stays in view and a fade shows there are more. */}
      <ScrollRow active={active} rowClassName="h-10 gap-0.5">
        {AGENT_TABS.map((tab) => {
          const on = tab.route === active
          return (
            <a
              key={tab.route}
              href={websiteHash(tab.route)}
              aria-current={on ? "page" : undefined}
              className={cn(
                "flex h-10 shrink-0 items-center gap-1.5 border-b-2 px-2.5 text-[13.5px] whitespace-nowrap focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary sm:px-3",
                on ? "border-primary font-semibold text-foreground" : "border-transparent font-medium text-muted-foreground hover:text-foreground",
              )}
            >
              {tab.label}
            </a>
          )
        })}
      </ScrollRow>
    </nav>
    {actions}
    </div>
  )
}

export type AgentHeaderProps = {
  /** The assistant's face (AgentAvatar). */
  avatar: React.ReactNode
  /** The name as an h1, with its rename control. */
  title: React.ReactNode
  status: StatusSummary
  publish?: PublishSummary
  /** Opens the review-and-publish flow. */
  onReviewPublish?: (opener: HTMLButtonElement) => void
  /** Opens the version history (restore an earlier version). */
  onVersionHistory?: (opener: HTMLButtonElement) => void
  /** The tab row. */
  children?: React.ReactNode
}

/**
 * The assistant header: two rows that never wrap. Row one is the avatar and
 * the name (it truncates, full name on hover) on the left, and on the right
 * the status chip (opens version history) and the publish button. Row two is
 * the tabs, with the open tab's buttons at its right end. Every control is
 * 32 px tall, so both rows line up at any width.
 */
export function AgentHeader({ avatar, title, status, publish, onReviewPublish, onVersionHistory, children }: AgentHeaderProps) {
  return (
    <header className="@container shrink-0 border-b bg-card px-4 pt-2 md:px-5">
      <div className="flex h-9 min-w-0 items-center gap-2">
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          {avatar}
          <div className="flex min-w-0 items-center gap-1">{title}</div>
        </div>
        <StatusVersionButton status={status} onOpen={onVersionHistory} />
        {publish && <PublishButton publish={publish} onReviewPublish={onReviewPublish} />}
      </div>
      {children}
    </header>
  )
}

/** The header's shape while the assistant loads, at the same height. */
export function AgentHeaderSkeleton() {
  return (
    <header aria-busy="true" className="shrink-0 border-b bg-card px-4 pt-2 md:px-5">
      <div className="flex h-9 items-center gap-2">
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          <Skeleton className="size-7 rounded-full" />
          <Skeleton height={18} width={140} />
        </div>
        <Skeleton height={32} width={84} className="rounded-full" />
        <Skeleton height={32} width={140} className="rounded-lg max-sm:w-[96px]!" />
      </div>
      <AgentTabs name="" active={null} />
    </header>
  )
}
