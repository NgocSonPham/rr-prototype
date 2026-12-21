"use client"

import * as React from "react"
import {
  BarChart2,
  Bookmark,
  Globe,
  Heart,
  Lock,
  Mail,
  MessageCircle,
  MoreHorizontal,
  Repeat2,
  Send,
  Share2,
  ThumbsUp,
} from "lucide-react"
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
    className="absolute right-2 top-2 z-10 grid size-8 cursor-pointer place-items-center rounded-full bg-zinc-950/70 text-lg text-white shadow-sm backdrop-blur-sm transition-opacity [@media(hover:hover)_and_(pointer:fine)]:opacity-0 group-hover/media:opacity-100! focus-visible:opacity-100!"
    onClick={()=>edit.onRemove(index)}>×</button>
  const images = mediaUrls ?? (mediaUrl ? [mediaUrl] : [])
  const displayName = orgName.includes(".") ? orgName : `${orgName}.ai`
  const handle = displayName.toLowerCase().replace(/[^a-z0-9._]/g, "")
  const cleanTitle = title.trim().replace(/^#+\s+/, "")

  const copyBlock = edit ? (
    <textarea
      aria-label="Post copy"
      rows={1}
      value={copy}
      onChange={(e) => edit.onCopy(e.target.value)}
      placeholder="Write your post copy here…"
      className="block w-full resize-none rounded-lg !border-0 !shadow-none bg-transparent px-2.5 py-2 -mx-2.5 text-[13.5px] leading-relaxed text-foreground/90 outline-none! [field-sizing:content] transition-colors hover:bg-zinc-50/90 focus:bg-zinc-50/90 focus:ring-1! focus:ring-zinc-300/80!"
    />
  ) : (
    <div
      data-testid="preview-copy"
      className="text-[13.5px] leading-relaxed whitespace-pre-line text-foreground/90"
    >
      {(copy.trim() || "Share one clear idea with your audience.")
        .split(/(^#{1,6}\s+[^\n]+)/gm)
        .map((part, i) =>
          i % 2 ? <strong key={i}>{part.replace(/^#+\s+/, "")}</strong> : part,
        )}
    </div>
  )

  const mediaBlock = (bleed = false) =>
    images.length > 1 ? (
      <div
        data-testid="post-collage"
        className={cn(
          "grid aspect-[5/4] grid-cols-2 gap-1 overflow-hidden",
          bleed ? "border-y border-border/50" : "rounded-xl",
        )}
      >
        {images.slice(0, 4).map((src, index) => (
          <div
            key={src}
            className={cn(
              "group/media relative min-h-0 overflow-hidden bg-muted/30",
              images.length === 3 && index === 0 && "col-span-2",
            )}
          >
            <AssetImg
              src={src}
              alt={"Post image " + (index + 1)}
              className="absolute inset-0 size-full object-cover"
            />
            {remove(index)}
            {index === 3 && images.length > 4 && (
              <span className="absolute inset-0 grid place-items-center bg-black/40 text-2xl font-semibold text-white">
                +{images.length - 4}
              </span>
            )}
          </div>
        ))}
      </div>
    ) : images.length ? (
      <div
        className={cn(
          "group/media relative overflow-hidden bg-muted/30",
          bleed ? "border-y border-border/50" : "rounded-xl border border-border/60",
        )}
      >
        {remove(0)}
        <AssetImg
          src={images[0]}
          alt={cleanTitle || "Post media"}
          className="h-auto w-full object-cover"
        />
      </div>
    ) : null

  const brandAvatar = (sizeClass = "size-10", imgClass = "size-8") => (
    <span
      className={cn(
        "grid shrink-0 place-items-center overflow-hidden rounded-full border border-border/70 bg-white",
        sizeClass,
      )}
    >
      <AssetImg src="/demo/workoptional/logo-wave.png" alt="WorkOptional.ai" className={cn("object-contain", imgClass)} />
    </span>
  )

  // 1. Instagram: handle header -> full-bleed media FIRST -> heart/comment/send/bookmark -> caption
  if (platform === "instagram") {
    return (
      <article
        data-testid={testId}
        data-platform="instagram"
        className={cn("overflow-hidden rounded-xl border border-border/80 bg-white shadow-2xs", className)}
      >
        <div className="flex items-center justify-between gap-2.5 px-3.5 py-2.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="grid size-9 shrink-0 place-items-center rounded-full bg-gradient-to-tr from-amber-400 via-rose-500 to-purple-600 p-[2px]">
              <span className="grid size-full place-items-center overflow-hidden rounded-full bg-white p-0.5">
                <AssetImg src="/demo/workoptional/logo-wave.png" alt="WorkOptional.ai" className="size-6 object-contain" />
              </span>
            </span>
            <div className="min-w-0">
              <div className="truncate text-[13px] font-semibold text-foreground">{handle}</div>
              <div className="text-[11px] text-muted-foreground">Original · Singapore</div>
            </div>
          </div>
          <MoreHorizontal className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        </div>

        {mediaBlock(true)}

        <div className="space-y-2 px-3.5 py-3">
          <div className="flex items-center justify-between text-foreground">
            <div className="flex items-center gap-4">
              <Heart className="size-5" strokeWidth={1.75} aria-hidden="true" />
              <MessageCircle className="size-5" strokeWidth={1.75} aria-hidden="true" />
              <Send className="size-5" strokeWidth={1.75} aria-hidden="true" />
            </div>
            <Bookmark className="size-5" strokeWidth={1.75} aria-hidden="true" />
          </div>
          <div className="text-[12.5px] font-semibold text-foreground">128 likes</div>
          {cleanTitle ? <div className="text-[13px] font-semibold text-foreground">{cleanTitle}</div> : null}
          <div>
            <span className="mr-1.5 text-[13px] font-semibold text-foreground">{handle}</span>
            {copyBlock}
          </div>
          {edit?.addImage}
          {footer}
        </div>
      </article>
    )
  }

  // 2. X / Twitter: two-column tweet layout
  if (platform === "x") {
    return (
      <article
        data-testid={testId}
        data-platform="x"
        className={cn("overflow-hidden rounded-xl border border-border/80 bg-white px-4 py-3.5 shadow-2xs", className)}
      >
        <div className="flex items-start gap-3">
          {brandAvatar("size-10", "size-7")}
          <div className="min-w-0 flex-1 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 flex-wrap items-center gap-1.5 text-[13px]">
                <span className="truncate font-bold text-foreground">{displayName}</span>
                <span className="truncate text-muted-foreground">@{handle.replace(/\./g, "_")} · 1m</span>
              </div>
              <MoreHorizontal className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            </div>
            {cleanTitle ? <div className="text-[13.5px] font-semibold text-foreground">{cleanTitle}</div> : null}
            {copyBlock}
            {mediaBlock(false)}
            {edit?.addImage}
            <div className="flex items-center justify-between pt-1.5 text-[12px] text-muted-foreground">
              <span className="inline-flex items-center gap-1.5"><MessageCircle className="size-4" strokeWidth={1.6} aria-hidden="true" />4</span>
              <span className="inline-flex items-center gap-1.5"><Repeat2 className="size-4" strokeWidth={1.6} aria-hidden="true" />11</span>
              <span className="inline-flex items-center gap-1.5"><Heart className="size-4" strokeWidth={1.6} aria-hidden="true" />49</span>
              <span className="inline-flex items-center gap-1.5"><BarChart2 className="size-4" strokeWidth={1.6} aria-hidden="true" />1.2K</span>
              <Share2 className="size-4" strokeWidth={1.6} aria-hidden="true" />
            </div>
            {footer}
          </div>
        </div>
      </article>
    )
  }

  // 3. Email Newsletter: authentic inbox header + editorial letter
  if (platform === "email") {
    return (
      <article
        data-testid={testId}
        data-platform="email"
        className={cn("overflow-hidden rounded-xl border border-border/80 bg-white shadow-2xs", className)}
      >
        <div className="space-y-1.5 border-b border-border/70 bg-zinc-50/75 px-4 py-3 text-[12px]">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 font-semibold text-foreground">
              <Mail className="size-3.5 text-primary" aria-hidden="true" />
              {displayName} Newsletter
            </span>
            <span className="text-[11px] text-muted-foreground">Just now</span>
          </div>
          <div className="truncate text-muted-foreground">
            From: <strong className="font-medium text-foreground">San Eng · {displayName}</strong> &lt;san@workoptional.ai&gt;
          </div>
          {cleanTitle ? (
            <div className="truncate text-[13px] font-semibold text-foreground">Subject: {cleanTitle}</div>
          ) : null}
        </div>
        <div className="space-y-3 px-4 py-4">
          {mediaBlock(false)}
          {copyBlock}
          {edit?.addImage}
          {footer}
        </div>
      </article>
    )
  }

  // 4. Website Blog: browser bar + editorial article
  if (platform === "website") {
    return (
      <article
        data-testid={testId}
        data-platform="website"
        className={cn("overflow-hidden rounded-xl border border-border/80 bg-white shadow-2xs", className)}
      >
        <div className="flex items-center gap-2 border-b border-border/70 bg-zinc-50 px-3.5 py-2 text-[11.5px] text-muted-foreground">
          <span className="flex items-center gap-1" aria-hidden="true">
            <span className="size-2 rounded-full bg-zinc-300" />
            <span className="size-2 rounded-full bg-zinc-300" />
            <span className="size-2 rounded-full bg-zinc-300" />
          </span>
          <span className="inline-flex flex-1 items-center gap-1.5 rounded-md border border-border/60 bg-white px-2.5 py-0.5 text-[11px] text-muted-foreground">
            <Lock className="size-3 shrink-0" aria-hidden="true" />
            <span className="truncate">workoptional.ai/blog</span>
          </span>
        </div>
        <div className="space-y-3 px-4 py-4">
          {cleanTitle ? <h3 className="text-[17px] font-bold tracking-tight text-foreground">{cleanTitle}</h3> : null}
          {mediaBlock(false)}
          {copyBlock}
          {edit?.addImage}
          {footer}
        </div>
      </article>
    )
  }

  // 5. LinkedIn & Facebook (plus YouTube/TikTok fallback): authentic native feed card
  const isLinkedIn = platform === "linkedin"
  const isFacebook = platform === "facebook"
  return (
    <article
      data-testid={testId}
      data-platform={platform}
      className={cn(
        "overflow-hidden rounded-xl border border-border/80 bg-white shadow-2xs",
        className,
      )}
    >
      {/* Native Feed Header */}
      <div className="flex items-start justify-between gap-2.5 px-4 pt-3.5 pb-2">
        <div className="flex min-w-0 items-center gap-2.5">
          {brandAvatar("size-10", "size-7")}
          <div className="min-w-0">
            <div className="truncate text-[13.5px] font-semibold leading-tight text-foreground">
              {displayName}
            </div>
            <div className="mt-0.5 flex items-center gap-1 text-[11.5px] text-muted-foreground">
              <span className="truncate">
                {isLinkedIn ? "AI Leadership & Work Design · 1h" : isFacebook ? "Just now" : PLATFORM_META[platform].label}
              </span>
              <span aria-hidden="true">·</span>
              <Globe className="size-3 shrink-0" aria-hidden="true" />
            </div>
          </div>
        </div>
        {isLinkedIn ? (
          <span className="shrink-0 text-[12.5px] font-semibold text-[#0A66C2]">+ Follow</span>
        ) : isFacebook ? (
          <MoreHorizontal className="size-4.5 shrink-0 text-muted-foreground" aria-hidden="true" />
        ) : (
          <PlatformChip platform={platform} />
        )}
      </div>

      {/* Copy */}
      <div className="space-y-2 px-4 pt-1 pb-3">
        {cleanTitle ? (
          <div className="text-[14px] font-semibold text-foreground">{cleanTitle}</div>
        ) : null}
        {copyBlock}
      </div>

      {/* Full-bleed Native Media */}
      {mediaBlock(true)}

      {edit?.addImage && <div className="px-4 pt-3">{edit.addImage}</div>}

      {/* Native Social Reaction + Action Bar */}
      <div className="px-4 pt-2.5 pb-2">
        <div className="flex items-center justify-between pb-2 text-[11.5px] text-muted-foreground">
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-flex -space-x-1" aria-hidden="true">
              <span className="grid size-4 place-items-center rounded-full bg-[#0A66C2] text-white ring-1 ring-white">
                <ThumbsUp className="size-2.5" strokeWidth={2.5} />
              </span>
              <span className="grid size-4 place-items-center rounded-full bg-rose-500 text-white ring-1 ring-white">
                <Heart className="size-2.5 fill-current" />
              </span>
            </span>
            <span>{isLinkedIn ? "42" : "64"}</span>
          </span>
          <span>{isLinkedIn ? "8 comments · 3 reposts" : "12 comments · 5 shares"}</span>
        </div>
        <div className="grid grid-cols-4 border-t border-border/70 pt-1.5 text-[12px] font-medium text-muted-foreground">
          <span className="inline-flex items-center justify-center gap-1.5 py-1.5">
            <ThumbsUp className="size-3.5" strokeWidth={1.75} aria-hidden="true" />
            <span>Like</span>
          </span>
          <span className="inline-flex items-center justify-center gap-1.5 py-1.5">
            <MessageCircle className="size-3.5" strokeWidth={1.75} aria-hidden="true" />
            <span>Comment</span>
          </span>
          <span className="inline-flex items-center justify-center gap-1.5 py-1.5">
            {isLinkedIn ? (
              <>
                <Repeat2 className="size-3.5" strokeWidth={1.75} aria-hidden="true" />
                <span>Repost</span>
              </>
            ) : (
              <>
                <Share2 className="size-3.5" strokeWidth={1.75} aria-hidden="true" />
                <span>Share</span>
              </>
            )}
          </span>
          <span className="inline-flex items-center justify-center gap-1.5 py-1.5">
            <Send className="size-3.5" strokeWidth={1.75} aria-hidden="true" />
            <span>Send</span>
          </span>
        </div>
        {footer}
      </div>
    </article>
  )
}
