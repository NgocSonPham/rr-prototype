"use client"
import { useSignedImage } from "../lib/data/content-items"

import * as React from "react"
import { GlobeIcon, MessageCircleIcon, Share2Icon, ThumbsUpIcon } from "lucide-react"
import { MediaPlaceholder } from "./post-media"
import { formatDateTime, vnParts } from "../lib/time"
import { cn } from "../lib/utils"

/**
 * A Facebook Page post drawn the way Facebook's feed draws it, so the owner
 * reviews what readers will see: the Page, the post's time, the exact caption
 * sent (text, then the link on its own paragraph), no markdown, "See more"
 * truncation, the large font Facebook uses for short text-only posts, the photo
 * UNDER the text in its own shape (between 1.91:1 and 4:5) and the Like /
 * Comment / Share bar, on a phone or a desktop feed width. `compact` is the
 * Content grid's card: the same post at the card's width.
 */

export type FacebookPostInput = {
  pageName: string
  pageInitials: string
  avatarUrl?: string
  text: string
  link?: string
  imageUrl?: string
  /** ISO time it will go out; shown above the card and as the post's time. */
  publishAt?: string
  /** No image yet but the post will carry one: draw the empty frame, with this note (the planned visual). */
  placeholder?: string
  /** The image URL is already signed for this viewer. */
  presigned?: boolean
}

/** The caption Facebook receives: the publish tool adds the link as its own paragraph when the text does not have it. */
export function facebookCaption(text: string, link?: string): string {
  const body = text.trim()
  return link && !body.includes(link) ? `${body}\n\n${link}` : body
}

/** Facebook shows short text-only posts (under 85 characters, a few lines) in a large font. */
export function isLargeText(text: string, hasMedia: boolean): boolean {
  return !hasMedia && text.trim().length > 0 && text.trim().length < 85 && text.trim().split("\n").length <= 3
}

const VI = /[ăâđêôơưàảãáạằẳẵắặầẩẫấậèẻẽéẹềểễếệìỉĩíịòỏõóọồổỗốộờởỡớợùủũúụừửữứựỳỷỹýỵ]/i

const LABELS = {
  vi: { now: "Vừa xong", more: "Xem thêm", less: "Ẩn bớt", like: "Thích", comment: "Bình luận", share: "Chia sẻ", comments: "bình luận" },
  en: { now: "Just now", more: "See more", less: "See less", like: "Like", comment: "Comment", share: "Share", comments: "comments" },
}

/** How many characters Facebook shows before "See more" (feed, approximately). */
export function truncateAt(device: "mobile" | "desktop", hasMedia: boolean): number {
  if (device === "mobile") return hasMedia ? 180 : 360
  return hasMedia ? 260 : 480
}

/** The visible part of the caption: cut at a word near the limit, or at the 5th (mobile: 3rd) line break. */
export function visibleText(text: string, device: "mobile" | "desktop", hasMedia: boolean): { shown: string; cut: boolean } {
  const limit = truncateAt(device, hasMedia)
  const maxLines = device === "mobile" ? (hasMedia ? 3 : 6) : hasMedia ? 5 : 8
  const lines = text.split("\n")
  let shown = text
  if (lines.length > maxLines) shown = lines.slice(0, maxLines).join("\n")
  if (shown.length > limit) {
    const space = shown.lastIndexOf(" ", limit)
    shown = shown.slice(0, space > limit * 0.6 ? space : limit)
  }
  return shown.length < text.length ? { shown: shown.trimEnd(), cut: true } : { shown: text, cut: false }
}

/** The post's time as Facebook prints it, in Vietnam time: "15 December at 20:30" ("15 tháng 12 lúc 20:30"). */
export function facebookTime(iso: string | undefined, vi: boolean): string | null {
  const p = iso ? vnParts(iso) : null
  if (!p) return null
  if (!vi) return `${p.day} ${p.month} at ${p.hm}`
  const m = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Ho_Chi_Minh", month: "numeric" }).format(new Date(iso!))
  return `${p.day} tháng ${m} lúc ${p.hm}`
}

/** Links and hashtags in Facebook's link colour. */
function linkify(text: string): React.ReactNode[] {
  return text.split(/(https?:\/\/\S+|#[\p{L}\p{N}_]+)/gu).map((part, i) =>
    /^(https?:\/\/|#)/.test(part) ? (
      <span key={i} className="text-[#0064d1]">{part}</span>
    ) : (
      <React.Fragment key={i}>{part}</React.Fragment>
    ),
  )
}

const FONT = { fontFamily: '"Segoe UI Historic", "Segoe UI", Helvetica, Arial, sans-serif' }

export function FacebookPreview({ post, defaultDevice = "mobile", compact = false }: { post: FacebookPostInput; defaultDevice?: "mobile" | "desktop"; compact?: boolean }) {
  const signed = useSignedImage(post.presigned ? undefined : post.imageUrl)
  const image = signed ?? post.imageUrl
  const [deviceState, setDevice] = React.useState<"mobile" | "desktop">(defaultDevice)
  const device = compact ? "mobile" : deviceState
  const [open, setOpen] = React.useState(false)
  const [ratio, setRatio] = React.useState<number | null>(null)
  const caption = facebookCaption(post.text, post.link)
  const L = !process.env.NEXT_PUBLIC_BOOK2_REHEARSAL && VI.test(caption) ? LABELS.vi : LABELS.en
  const placeholder = !post.imageUrl && post.placeholder !== undefined
  const hasMedia = Boolean(post.imageUrl) || placeholder
  const large = isLargeText(caption, hasMedia)
  const { shown, cut } = visibleText(caption, device, hasMedia)
  // Facebook keeps a single photo's shape but crops it to between 1.91:1 (wide) and 4:5 (tall).
  const shape = ratio === null ? 1 : Math.min(1.91, Math.max(0.8, ratio))
  const width = device === "mobile" ? 390 : 500
  const time = facebookTime(post.publishAt, L === LABELS.vi) ?? L.now
  const icon = compact ? "size-4" : "size-[18px]"

  return (
    <div className={cn("flex w-full flex-col items-center", !compact && "gap-2")}>
      {!compact && (
        <div className="flex items-center gap-1 rounded-lg bg-muted p-0.5 text-[12px] font-medium">
          {(["mobile", "desktop"] as const).map((d) => (
            <button key={d} onClick={() => setDevice(d)} className={cn("rounded-md px-2.5 py-1", device === d ? "bg-card shadow-xs" : "text-muted-foreground")}>
              {d === "mobile" ? "Phone" : "Desktop"}
            </button>
          ))}
        </div>
      )}
      {!compact && post.publishAt && <div className="text-[12px] text-faint">Goes out {formatDateTime(post.publishAt)} (Vietnam time)</div>}
      <div
        className={cn(
          "w-full overflow-hidden bg-white text-[#080809]",
          compact ? "rounded-lg border border-[#dadde1]" : device === "desktop" ? "rounded-lg shadow-[0_1px_2px_rgba(0,0,0,0.2)]" : "border-y border-[#ced0d4]",
        )}
        style={{ ...FONT, ...(compact ? {} : { maxWidth: width }) }}
        data-testid="facebook-preview"
      >
        <div className={cn("flex items-center gap-2 pb-1", compact ? "px-3 pt-2.5" : "px-4 pt-3")}>
          {post.avatarUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={post.avatarUrl} alt="" className={cn("shrink-0 rounded-full object-contain", compact ? "size-9" : "size-10")} />
          ) : (
            <span className={cn("grid shrink-0 place-items-center rounded-full bg-[#e4e6eb] font-bold text-[#050505]", compact ? "size-9 text-[12px]" : "size-10 text-[13px]")}>{post.pageInitials}</span>
          )}
          <div className="min-w-0 leading-tight">
            <div className={cn("truncate font-semibold", compact ? "text-[14px]" : "text-[15px]")}>{post.pageName || "Your Page"}</div>
            <div className={cn("inline-flex items-center gap-1 truncate text-[#65686c]", compact ? "text-[12px]" : "text-[13px]")}>
              <span>{time} ·</span>
              <GlobeIcon className="size-3 shrink-0" aria-hidden="true" />
            </div>
          </div>
          <span className="ml-auto text-[20px] leading-none text-[#65686c]" aria-hidden>···</span>
        </div>
        {caption !== "" && (
          <div
            className={cn(
              "pt-1 pb-3 whitespace-pre-wrap break-words",
              compact ? "px-3" : "px-4",
              large ? (compact ? "text-[20px] leading-[24px]" : "text-[24px] leading-[28px]") : compact ? "text-[14px] leading-[19px]" : "text-[15px] leading-[20px]",
            )}
          >
            {linkify(open ? caption : shown)}
            {cut && !open && (
              <>
                {"… "}
                {compact ? (
                  <span className="font-semibold text-[#080809]">{L.more}</span>
                ) : (
                  <button onClick={() => setOpen(true)} className="font-semibold text-[#080809] hover:underline">{L.more}</button>
                )}
              </>
            )}
          </div>
        )}
        {post.imageUrl && (
          <div className="w-full bg-[#f0f2f5]" style={{ aspectRatio: String(shape) }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={image}
              alt=""
              loading="lazy"
              onLoad={(e) => setRatio(e.currentTarget.naturalWidth / Math.max(1, e.currentTarget.naturalHeight))}
              className="block h-full w-full object-cover"
            />
          </div>
        )}
        {placeholder && <MediaPlaceholder ratio={1} {...(post.placeholder ? { note: post.placeholder } : {})} />}
        <div className={cn("flex items-center justify-between py-2 text-[#65686c]", compact ? "mx-3 text-[12px]" : "mx-4 text-[13px]")}>
          <span className="inline-flex items-center gap-1">
            <span className="grid size-[18px] place-items-center rounded-full bg-[#0866ff] text-white"><ThumbsUpIcon className="size-2.5" fill="currentColor" aria-hidden /></span>0
          </span>
          <span>0 {L.comments}</span>
        </div>
        <div className={cn("flex justify-around border-t border-[#ced0d4] py-1 font-semibold text-[#65686c]", compact ? "mx-3 text-[13px]" : "mx-4 text-[15px]")}>
          <span className="inline-flex items-center gap-1.5 py-1.5"><ThumbsUpIcon className={icon} aria-hidden />{L.like}</span>
          <span className="inline-flex items-center gap-1.5 py-1.5"><MessageCircleIcon className={icon} aria-hidden />{L.comment}</span>
          <span className="inline-flex items-center gap-1.5 py-1.5"><Share2Icon className={icon} aria-hidden />{L.share}</span>
        </div>
      </div>
    </div>
  )
}
