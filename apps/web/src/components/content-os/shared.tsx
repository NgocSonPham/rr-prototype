"use client"

import * as React from "react"
import { cn } from "../../lib/utils"
import { PlatformIcon, PLATFORM_META } from "../schedule/platform-badge"
import type {
  ContentApprovalStatus,
  ContentPlatform,
  ContentReleaseStatus,
} from "../../lib/content-os"

export const APPROVAL_LABELS: Record<ContentApprovalStatus, string> = {
  draft: "Draft",
  waiting_go: "Waiting GO",
  approved: "Approved",
  changes_requested: "Changes requested",
}

export const APPROVAL_PILL_CLASSES: Record<ContentApprovalStatus, string> = {
  draft: "bg-muted text-muted-foreground",
  waiting_go: "bg-amber-500/12 text-amber-700 dark:text-amber-300",
  approved: "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300",
  changes_requested: "bg-rose-500/12 text-rose-700 dark:text-rose-300",
}

export const RELEASE_LABELS: Record<ContentReleaseStatus, string> = {
  unscheduled: "Unscheduled",
  scheduled: "Scheduled",
  published: "Published",
  failed: "Failed",
}

export const RELEASE_PILL_CLASSES: Record<ContentReleaseStatus, string> = {
  unscheduled: "bg-muted/70 text-muted-foreground",
  scheduled: "bg-sky-500/12 text-sky-700 dark:text-sky-300",
  published: "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300",
  failed: "bg-rose-500/12 text-rose-700 dark:text-rose-300",
}

export const ORIGIN_LABELS: Record<string, string> = {
  workflow: "Workflow",
  idea: "Idea",
  chat: "Chat",
  campaign: "Campaign",
  manual: "Manual",
}

export function formatShortDate(iso: string | null | undefined): string {
  if (!iso) return ""
  const parsed = Date.parse(iso)
  if (Number.isNaN(parsed)) return iso
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(new Date(parsed))
}

export function formatLongDate(date: string | null | undefined): string {
  if (!date) return ""
  const parsed = Date.parse(`${date}T00:00:00Z`)
  if (Number.isNaN(parsed)) return date
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(parsed))
}

export function formatNumber(value: number): string {
  return value.toLocaleString("en-US")
}

export function polishCopy(copy: string, fallbackTitle: string): string {
  let text = (copy || fallbackTitle || "").trim().replace(/[ \t]+/g, " ")
  if (!text) return text
  const replacements: Array<[RegExp, string]> = [
    [/\bgame[- ]changer\b/gi, "practical shift"],
    [/\bdelv(?:e|es|ed|ing)\b/gi, "look"],
    [/\bunlock the power of\b/gi, "use"],
    [/\bseamless(?:ly)?\b/gi, "simple"],
    [/\bin today'?s fast[- ]paced world\b/gi, "right now"],
  ]
  for (const [pattern, replacement] of replacements) {
    text = text.replace(pattern, replacement)
  }
  text = text.charAt(0).toUpperCase() + text.slice(1)
  if (!/[.!?"']$/.test(text)) text = `${text}.`
  if (!/save|read|reply|write|book|download|try|share|join/i.test(text)) {
    text = `${text} One clear next step for this week.`
  }
  return text
}

export function GridBackdrop({ className }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cn("pointer-events-none absolute inset-0 opacity-70", className)}
      style={{
        backgroundImage:
          "linear-gradient(to right, rgba(148,163,184,0.16) 1px, transparent 1px), linear-gradient(to bottom, rgba(148,163,184,0.16) 1px, transparent 1px)",
        backgroundSize: "22px 22px",
      }}
    />
  )
}

export function AssetImg({
  src,
  alt,
  className,
}: {
  src: string
  alt: string
  className?: string
}) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt={alt} className={className} loading="lazy" />
  )
}

export function PlatformChip({
  platform,
  className,
}: {
  platform: ContentPlatform
  className?: string
}) {
  const meta = PLATFORM_META[platform]
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-md border px-1.5 py-0.5 text-[11px] font-medium text-foreground",
        meta.tintBg,
        meta.tintBorder,
        className,
      )}
    >
      <PlatformIcon platform={platform} size={12} />
      <span>{meta.shortLabel}</span>
    </span>
  )
}

export function StatusPills({
  approvalStatus,
  releaseStatus,
  className,
}: {
  approvalStatus: ContentApprovalStatus
  releaseStatus: ContentReleaseStatus
  className?: string
}) {
  const released = releaseStatus !== "unscheduled"
  const label = approvalStatus === "waiting_go" ? "Needs Approval" : APPROVAL_LABELS[approvalStatus]
  return (
    <span
      data-testid={released ? "pill-release-status" : "pill-approval-status"}
      className={cn(
        "inline-flex rounded-md px-1.5 py-0.5 text-[10.5px] font-medium",
        released ? RELEASE_PILL_CLASSES[releaseStatus] : APPROVAL_PILL_CLASSES[approvalStatus],
        className,
      )}
    >
      {released ? RELEASE_LABELS[releaseStatus] : label}
    </span>
  )
}

type InlinePostEdit = {
  onCopy: (value:string)=>void
  onRemove: (index:number)=>void
  addImage: React.ReactNode
}

export function BrandPostPreviewCard({
  edit,
  platform,
  copy,
  mediaUrl,
  mediaUrls,
  orgName = "WorkOptional.ai",
  title,
  testId,
  className,
  footer,
}: {
  platform: ContentPlatform
  copy: string
  mediaUrl: string | null
  edit?: InlinePostEdit
  mediaUrls?: string[]
  orgName?: string
  title: string
  testId?: string
  className?: string
  footer?: React.ReactNode
}) {
  const remove = (index:number) => edit && <button type="button" aria-label={"Remove image "+(index+1)}
    className="absolute right-2 top-2 z-10 grid size-8 place-items-center rounded-full bg-zinc-950/70 text-lg text-white shadow-sm backdrop-blur-sm transition-opacity [@media(hover:hover)_and_(pointer:fine)]:opacity-0 group-hover/media:opacity-100! focus-visible:opacity-100!"
    onClick={()=>edit.onRemove(index)}>×</button>
  const images = mediaUrls ?? (mediaUrl ? [mediaUrl] : [])
  const displayName = orgName.includes(".") ? orgName : `${orgName}.ai`
  return (
    <article
      data-testid={testId}
      className={cn(
        "overflow-hidden rounded-xl border border-border/80 bg-background shadow-2xs",
        className,
      )}
    >
      <div className="flex items-center gap-2.5 border-b border-border/70 px-3.5 py-2.5">
        <span className="grid size-8 shrink-0 place-items-center overflow-hidden rounded-full border border-border/70 bg-card">
          <AssetImg
            src="/demo/workoptional/logo-wave.png"
            alt="WorkOptional.ai"
            className="size-7 object-contain"
          />
        </span>
        <div className="min-w-0 flex-1">
          <div className="truncate text-[12.5px] font-semibold text-foreground">{displayName}</div>

        </div>
        <PlatformChip platform={platform} />
      </div>
      <div className="space-y-2.5 px-3.5 py-3">
        {title.trim() ? (
          <div className="text-[12.5px] font-semibold text-foreground">{title.trim().replace(/^#+\s+/, "")}</div>
        ) : null}
        {edit ? <textarea aria-label="Post copy" rows={1} value={copy} onChange={e=>edit.onCopy(e.target.value)}
          className="block w-full resize-none rounded-md border-0 bg-transparent p-0 text-[12.5px] leading-relaxed text-foreground/85 outline-none! [field-sizing:content] hover:bg-zinc-50 focus:ring-1! focus:ring-zinc-300!"/>
        : <div data-testid="preview-copy" className="text-[12.5px] leading-relaxed whitespace-pre-line text-foreground/85">
          {(copy.trim() || "Share one clear idea with your audience.").split(/(^#{1,6}\s+[^\n]+)/gm).map((part,i)=>
            i%2 ? <strong key={i}>{part.replace(/^#+\s+/, "")}</strong> : part)}
        </div>}
        {images.length > 1 ? (
          <div data-testid="post-collage" className="grid aspect-[5/4] grid-cols-2 gap-1.5 overflow-hidden rounded-xl">
            {images.slice(0,4).map((src,index)=>(
              <div key={src} className={cn("group/media relative min-h-0 overflow-hidden",images.length===3 && index===0 && "col-span-2")}>
                <AssetImg src={src} alt={"Post image "+(index+1)} className="absolute inset-0 size-full object-cover"/>
                {remove(index)}
                {index===3 && images.length>4 && <span className="absolute inset-0 grid place-items-center bg-black/40 text-2xl font-semibold text-white">+{images.length-4}</span>}
              </div>
            ))}
          </div>
        ) : images.length ? (
          <div className="group/media relative overflow-hidden rounded-lg border border-border/70 bg-muted/40">
            {remove(0)}
            <AssetImg
              src={images[0]}
              alt={title.trim() || "Post media"}
              className="h-auto w-full object-cover"
            />
          </div>
        ) : null}
        {edit?.addImage}
        {footer}
      </div>
    </article>
  )
}
