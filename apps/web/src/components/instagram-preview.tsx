"use client"

import * as React from "react"
import { BookmarkIcon, ChevronLeftIcon, ChevronRightIcon, ClapperboardIcon, CopyIcon, HeartIcon, MessageCircleIcon, PlayIcon, SendIcon } from "lucide-react"
import { useSignedImage, type PostFormat } from "../lib/data/content-items"
import { MediaPlaceholder } from "./post-media"
import { vnParts } from "../lib/time"
import { cn } from "../lib/utils"

/**
 * An Instagram feed post drawn the way Instagram draws it: the account on top,
 * the media in its shape (a photo between 1.91:1 and 4:5, a carousel with its
 * dots and "1/5", a Reel in a 9:16 frame), the heart / comment / send / save
 * row, then the caption after the username, cut with "… more". `compact` is the
 * Content grid's card.
 */

export type InstagramPostInput = {
  handle: string
  initials: string
  avatarUrl?: string
  text: string
  imageUrl?: string
  /** A carousel's images in order. */
  images?: string[]
  format?: PostFormat
  slides?: number
  publishAt?: string
  /** The planned visual, shown in the empty frame when there is no image yet. */
  placeholder?: string
  presigned?: boolean
}

/** Characters Instagram shows before "… more" (about two lines in the feed). */
export const INSTAGRAM_CAPTION_CHARS = 125

/** The caption's visible part: the first line(s) up to ~125 characters, cut at a word. */
export function instagramVisibleText(text: string, handleLength = 0): { shown: string; cut: boolean } {
  const body = text.trim()
  const limit = Math.max(40, INSTAGRAM_CAPTION_CHARS - handleLength)
  let shown = body.split("\n").slice(0, 2).join("\n")
  if (shown.length > limit) {
    const space = shown.lastIndexOf(" ", limit)
    shown = shown.slice(0, space > limit * 0.6 ? space : limit)
  }
  shown = shown.trimEnd()
  return shown.length < body.length ? { shown, cut: true } : { shown: body, cut: false }
}

/** The media frame's width / height: Reels 9:16, a carousel and a photo default to 4:5 until the image says otherwise. */
export function instagramRatio(format: PostFormat | undefined, natural: number | null): number {
  if (format === "reel" || format === "story") return 9 / 16
  if (natural === null) return 4 / 5
  return Math.min(1.91, Math.max(0.8, natural))
}

const FONT = { fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif' }

function Slide({ url, presigned, onRatio }: { url: string; presigned?: boolean; onRatio?: (r: number) => void }) {
  const signed = useSignedImage(presigned ? undefined : url)
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={signed ?? url}
      alt=""
      loading="lazy"
      onLoad={(e) => onRatio?.(e.currentTarget.naturalWidth / Math.max(1, e.currentTarget.naturalHeight))}
      className="block h-full w-full object-cover"
    />
  )
}

export function InstagramPreview({ post, compact = false }: { post: InstagramPostInput; compact?: boolean }) {
  const [open, setOpen] = React.useState(false)
  const [natural, setNatural] = React.useState<number | null>(null)
  const [index, setIndex] = React.useState(0)
  const images = post.images && post.images.length > 0 ? post.images : post.imageUrl ? [post.imageUrl] : []
  const format = post.format ?? (images.length > 1 ? "carousel" : "single")
  const count = format === "carousel" ? Math.max(images.length, post.slides ?? 0, 2) : 1
  const reel = format === "reel" || format === "story"
  const ratio = instagramRatio(format, natural)
  const handle = post.handle.replace(/^@/, "") || "your.account"
  const { shown, cut } = instagramVisibleText(post.text, handle.length)
  const p = post.publishAt ? vnParts(post.publishAt) : null
  const date = p ? `${p.day} ${p.month}` : "Just now"
  // A carousel slide with no image yet shows the empty frame, in the first slide's shape.
  const current = images[index]
  const icon = compact ? "size-[22px]" : "size-6"

  const media = current ? (
    <Slide key={current} url={current} {...(post.presigned ? { presigned: true } : {})} {...(index === 0 ? { onRatio: setNatural } : {})} />
  ) : null

  return (
    <div className={cn("w-full overflow-hidden bg-white text-[#000]", compact ? "rounded-lg border border-[#dbdbdb]" : "mx-auto max-w-[470px] rounded-lg border border-[#dbdbdb]")} style={FONT} data-testid="instagram-preview">
      {/* Account */}
      <div className={cn("flex items-center gap-2.5", compact ? "px-3 py-2" : "px-3.5 py-2.5")}>
        <span className="rounded-full bg-[conic-gradient(from_200deg,#feda75,#fa7e1e,#d62976,#962fbf,#4f5bd5,#feda75)] p-[2px]">
          {post.avatarUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={post.avatarUrl} alt="" className="size-8 rounded-full border-2 border-white object-cover" />
          ) : (
            <span className="grid size-8 place-items-center rounded-full border-2 border-white bg-[#efefef] text-[11px] font-bold">{post.initials}</span>
          )}
        </span>
        <div className="min-w-0 leading-tight">
          <div className="truncate text-[13.5px] font-semibold">{handle}</div>
          {reel && <div className="text-[11.5px] text-[#737373]">Original audio</div>}
        </div>
        <span className="ml-auto text-[18px] leading-none font-bold text-[#262626]" aria-hidden>···</span>
      </div>

      {/* Media */}
      <div className={cn("relative w-full", reel ? "bg-black" : "bg-[#efefef]")}>
        {reel ? (
          <div className={cn("relative mx-auto overflow-hidden", compact ? "h-[420px]" : "h-[min(70vh,760px)]")} style={{ aspectRatio: String(9 / 16) }}>
            {media ?? <MediaPlaceholder ratio={9 / 16} dark label="No video yet" className="h-full" {...(post.placeholder ? { note: post.placeholder } : {})} />}
            {media && <span className="pointer-events-none absolute inset-0 grid place-items-center"><span className="grid size-12 place-items-center rounded-full bg-black/40 text-white"><PlayIcon className="size-6" fill="currentColor" aria-hidden /></span></span>}
          </div>
        ) : media ? (
          <div style={{ aspectRatio: String(ratio) }}>{media}</div>
        ) : (
          <MediaPlaceholder ratio={ratio} {...(post.placeholder ? { note: post.placeholder } : {})} />
        )}
        {reel && <span className="absolute top-2.5 right-2.5 text-white" title="Reel"><ClapperboardIcon className="size-5 drop-shadow" aria-hidden /></span>}
        {count > 1 && (
          <>
            <span className="absolute top-2.5 right-2.5 inline-flex items-center gap-1 rounded-full bg-black/70 px-2 py-0.5 text-[12px] font-medium text-white">
              {compact ? <CopyIcon className="size-3" aria-hidden /> : null}
              {Math.min(index, count - 1) + 1}/{count}
            </span>
            {!compact && index > 0 && (
              <button onClick={() => setIndex((i) => Math.max(0, i - 1))} aria-label="Previous slide" className="absolute top-1/2 left-2 grid size-7 -translate-y-1/2 place-items-center rounded-full bg-white/85 text-[#262626] shadow"><ChevronLeftIcon className="size-4" /></button>
            )}
            {!compact && index < count - 1 && (
              <button onClick={() => setIndex((i) => Math.min(count - 1, i + 1))} aria-label="Next slide" className="absolute top-1/2 right-2 grid size-7 -translate-y-1/2 place-items-center rounded-full bg-white/85 text-[#262626] shadow"><ChevronRightIcon className="size-4" /></button>
            )}
          </>
        )}
      </div>

      {/* Actions */}
      <div className={cn("relative flex items-center gap-3.5 text-[#262626]", compact ? "px-3 pt-2.5" : "px-3.5 pt-3")}>
        <HeartIcon className={icon} aria-hidden />
        <MessageCircleIcon className={cn(icon, "-scale-x-100")} aria-hidden />
        <SendIcon className={icon} aria-hidden />
        {count > 1 && (
          <span className="absolute left-1/2 flex -translate-x-1/2 gap-1" aria-label={`Slide ${index + 1} of ${count}`}>
            {Array.from({ length: Math.min(count, 10) }, (_, i) => (
              <span key={i} className={cn("size-1.5 rounded-full", i === index ? "bg-[#0095f6]" : "bg-[#c7c7c7]")} />
            ))}
          </span>
        )}
        <BookmarkIcon className={cn(icon, "ml-auto")} aria-hidden />
      </div>
      <div className={cn("pt-2 text-[13.5px] font-semibold", compact ? "px-3" : "px-3.5")}>0 likes</div>

      {/* Caption */}
      {post.text.trim() !== "" && (
        <div className={cn("pt-1 text-[13.5px] leading-[18px] whitespace-pre-wrap break-words", compact ? "px-3" : "px-3.5")}>
          <span className="font-semibold">{handle}</span>{" "}
          {open ? post.text.trim() : shown}
          {cut && !open && (
            <>
              {"… "}
              {compact ? <span className="text-[#737373]">more</span> : <button onClick={() => setOpen(true)} className="text-[#737373]">more</button>}
            </>
          )}
        </div>
      )}
      <div className={cn("pt-1.5 pb-3 text-[11px] tracking-wide text-[#737373] uppercase", compact ? "px-3" : "px-3.5")}>{date}</div>
    </div>
  )
}
