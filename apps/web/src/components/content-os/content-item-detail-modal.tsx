"use client"

import { FinalReview } from "../approvals/review-decision"
import { Insights } from "./post-insights"
import { PreviewFrame, PreviewSwitcher, type PreviewDevice } from "./preview-viewport"
import { IS_MOCK } from "@/lib/data/client"
import * as React from "react"
import { createPortal } from "react-dom"
import {
  CalendarClockIcon,
  ExternalLinkIcon,
  PencilIcon,
  XIcon,
} from "lucide-react"
import {
  publishContentItemNow,
  scheduleContentItem,
  type ContentItem,
} from "../../lib/content-os"
import { FloatingStatusToast } from "../ui/floating-status-toast"
import { DatePicker, TimePicker } from "../ui/date-time-picker"
import {
  BrandPostPreviewCard,
  PlatformChip,
  StatusPills,
  formatLongDate,
} from "./shared"

export type ContentItemDetailModalProps = {
  decision?:boolean
  open?: boolean
  item: ContentItem | null
  orgName?: string
  onClose?: () => void
  onEdit?: (item: ContentItem) => void
  onMutated?: (item: ContentItem, message: string) => void
  onOpenSource?: (href: string) => void
}

export function ContentItemDetailModal({
  decision,
  open = true,
  item,
  orgName = "WorkOptional.ai",
  onClose,
  onEdit,
  onMutated,
  onOpenSource,
}: ContentItemDetailModalProps) {
  const [device,setDevice] = React.useState<PreviewDevice>("Desktop")
  const [scheduleDate, setScheduleDate] = React.useState("")
  const [scheduleTime, setScheduleTime] = React.useState("")
  const [toast, setToast] = React.useState<string | null>(null)
  const openedAtRef = React.useRef(0)

  React.useEffect(() => {
    if (!open || !item || !onClose) return
    openedAtRef.current = Date.now()
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented) onClose()
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [open, item, onClose])

  if (!open || !item) return null

  const editHref = "/"+encodeURIComponent(item.orgSlug)+"?section=content-library&post="+encodeURIComponent(item.id)+"&edit=1"
  if (item.approvalStatus !== "approved" && item.releaseStatus !== "published") return <FinalReview item={item}
    close={()=>onClose?.()} edit={onEdit && (decision || !IS_MOCK) ? ()=>onEdit?.(item) : editHref} notify={(updated,message)=>onMutated?.(updated,message)}/>

  const dateValue = scheduleDate || item.scheduledDate || "2026-12-22"
  const timeValue = scheduleTime || item.scheduledTime || "09:30"

  const runMutation = (updater: () => ContentItem | null, message: string) => {
    const updated = updater()
    if (!updated) return
    setToast(message)
    onMutated?.(updated, message)
  }

  const handleSchedule = () => {
    runMutation(
      () => scheduleContentItem(item.orgSlug, item.id, dateValue, timeValue),
      "Post scheduled.",
    )
  }

  const modal = (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 sm:p-5"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && Date.now() - openedAtRef.current > 250) {
          onClose?.()
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={item.title}
        data-testid="content-item-detail-modal"
        className="relative flex max-h-[88dvh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-border-strong/75 bg-card shadow-2xl"
      >
        <div className="flex shrink-0 items-center gap-2 border-b border-border/80 px-3 py-3 sm:px-4">
          <div className="min-w-0 flex-1">
            <div className="hidden flex-wrap items-center gap-2 sm:flex">
              <span className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
                Preview
              </span>
              <StatusPills
                approvalStatus={item.approvalStatus}
                releaseStatus={item.releaseStatus}
              />
            </div>
            <h2 className="mt-1 truncate text-[15px] font-semibold text-foreground">{item.title}</h2>
          </div>
          <PreviewSwitcher device={device} onChange={setDevice}/>
          <button
            type="button"
            aria-label="Close preview"
            data-testid="detail-close-btn"
            onClick={() => onClose?.()}
            className="grid size-7 shrink-0 cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-zinc-300 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <XIcon className="size-4" strokeWidth={1.8} aria-hidden="true" />
          </button>
        </div>

        <div className="grid min-h-0 overflow-y-auto lg:grid-cols-[minmax(0,1.45fr)_minmax(300px,1fr)]">
          <div className="min-w-0 bg-zinc-100/75 lg:[&>div]:p-3">
            <PreviewFrame device={device}>
            <BrandPostPreviewCard
              platform={item.platform}
              orgName={orgName}
              title=""
              className="border-0 bg-white shadow-none [overflow-wrap:anywhere] [&_img]:max-h-[clamp(140px,calc(88dvh-420px),50dvh)] [&_[data-testid=post-collage]]:max-h-[clamp(140px,calc(88dvh-420px),50dvh)]"
              copy={item.copy}
              mediaUrl={item.mediaUrl} mediaUrls={item.mediaUrls}
              testId="detail-preview"
              footer={
                item.scheduledDate ? (
                  <div className="flex items-center gap-1.5 border-t border-border/60 pt-2 text-[11px] text-muted-foreground">
                    <CalendarClockIcon className="size-3.5" strokeWidth={1.8} aria-hidden="true" />
                    <span>
                      {formatLongDate(item.scheduledDate)}
                      {item.scheduledTime ? ` · ${item.scheduledTime}` : ""}
                    </span>
                  </div>
                ) : null
              }
            />

            </PreviewFrame>
          </div>
          <div className="flex min-w-0 flex-col gap-3 border-l p-4 lg:gap-2">
              <div
                data-testid="detail-origin-lineage"
                className="rounded-xl border border-border/75 bg-muted/20 p-3"
              >
                <div className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
                  Origin &amp; Info
                </div>
                <div className="mt-2 space-y-1.5 text-[12px]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted-foreground">Source</span>
                    {item.originHref ? (
                      <a
                        href={item.originHref}
                        onClick={(event) => {
                          if (!onOpenSource) return
                          event.preventDefault()
                          onOpenSource(item.originHref!)
                        }}
                        className="inline-flex max-w-[220px] items-center gap-1 truncate font-medium text-primary hover:underline"
                      >
                        <span className="truncate">{item.originLabel}</span>
                        <ExternalLinkIcon className="size-3 shrink-0" aria-hidden="true" />
                      </a>
                    ) : (
                      <span className="max-w-[220px] truncate font-medium text-foreground">
                        {item.originLabel}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted-foreground">Prepared by</span>
                    <span className="font-medium text-foreground">{item.author}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted-foreground">Channel</span>
                    <PlatformChip platform={item.platform}/>
                  </div>
                  {item.campaignId && <div className="flex justify-between gap-2">
                    <span className="text-muted-foreground">Campaign</span>
                    <a className="text-right font-medium text-primary hover:underline" href={`/${item.orgSlug}?section=campaigns#campaigns/${encodeURIComponent(item.campaignId)}`}>{item.campaignName} →</a>
                  </div>}
                </div>
              </div>

              {item.reviewerNote ? (
                <div className="rounded-xl border border-amber-500/30 bg-amber-500/8 p-3 text-[12px] text-foreground">
                  <span className="font-semibold">Reviewer note: </span>
                  {item.reviewerNote}
                </div>
              ) : null}

              <Insights item={item}/>
              {!decision && item.releaseStatus !== "published" && (
              <div className="rounded-xl border border-border/75 bg-muted/20 p-3">
                <div className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
                  Schedule
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <DatePicker
                    value={dateValue}
                    onChange={setScheduleDate}
                    ariaLabel="Schedule date"
                    allowClear
                    testId="detail-date-input"
                    size="sm"
                    className="w-[136px]"
                  />
                  <TimePicker
                    value={timeValue}
                    onChange={setScheduleTime}
                    ariaLabel="Schedule time"
                    testId="detail-time-input"
                    size="sm"
                    className="w-[100px]"
                  />
                  <button
                    type="button"
                    data-testid="detail-schedule-btn"
                    onClick={handleSchedule}
                    className="inline-flex h-8 cursor-pointer items-center rounded-lg bg-foreground px-2.5 text-[12px] font-semibold text-background hover:opacity-90"
                  >
                    Save Schedule
                  </button>
                </div>
              </div>)}
              <div className="mt-auto flex items-center whitespace-nowrap gap-2 border-t pt-3">
                {IS_MOCK ? <a
                  data-testid="detail-edit-btn"
                  href={editHref}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border bg-card px-2.5 text-xs font-medium hover:bg-muted"
                >
                  <PencilIcon className="size-3.5" aria-hidden="true"/><span >Edit with Ikigai</span>
                </a> : <button
                  type="button"
                  data-testid="detail-edit-btn"
                  onClick={() => {
                    onEdit?.(item)
                    onClose?.()
                  }}
                  className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-border-strong/80 bg-card px-2.5 text-[12px] font-medium text-foreground hover:bg-muted"
                >
                  <PencilIcon className="size-3.5" strokeWidth={1.8} aria-hidden="true" />
                  Edit
                </button>}
                {!decision && item.releaseStatus !== "published" && (
                <button
                  type="button"
                  data-testid="detail-publish-btn"
                  onClick={() =>
                    runMutation(
                      () => publishContentItemNow(item.orgSlug, item.id),
                      "Post published.",
                    )
                  }
                  className="inline-flex h-8 cursor-pointer items-center rounded-lg bg-primary px-2.5 text-[12px] font-semibold text-primary-foreground hover:bg-primary/90"
                >
                  Publish
                </button>
                )}
              </div>
          </div>
        </div>

        <FloatingStatusToast message={toast} onDismiss={() => setToast(null)} />
      </div>
    </div>
  )

  return typeof document !== "undefined" ? createPortal(modal, document.body) : modal
}
