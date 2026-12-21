"use client"
import { useSignedImage } from "../lib/data/content-items"

import * as React from "react"
import { GlobeIcon, HeartIcon, MessageSquareTextIcon, Repeat2Icon, SendIcon, ThumbsUpIcon } from "lucide-react"
import { MediaPlaceholder } from "./post-media"
import { vnParts } from "../lib/time"
import { cn } from "../lib/utils"

/**
 * A LinkedIn feed post drawn the way LinkedIn's feed draws it, so the owner
 * reviews what readers will see: author with headline, "1h · 🌐", the text cut
 * with "…see more" (about 210 characters on a phone, three lines on desktop),
 * the post's own image and the Like · Comment · Repost · Send bar. Pure CSS;
 * the only external image is the post's.
 */

export type LinkedInPostInput = {
  authorName: string
  authorInitials?: string
  headline?: string
  avatarUrl?: string
  companyPage?: boolean
  text: string
  link?: string
  imageUrl?: string
  /** ISO time it goes out (Vietnam time), shown where LinkedIn shows the post's age. */
  publishAt?: string
  /** No image yet but the post will carry one: draw the empty frame, with this note. */
  placeholder?: string
  /** The image URL is already signed for this viewer. */
  presigned?: boolean
}

/** Characters LinkedIn shows on a phone before "…see more". */
export const LINKEDIN_MOBILE_CHARS = 210
/** Characters in one line of a desktop feed post (555 px card, 14 px text), approximately. */
export const LINKEDIN_DESKTOP_LINE_CHARS = 80
/** Lines LinkedIn shows before "…see more". */
export const LINKEDIN_LINES = 3

/** The text LinkedIn receives: the link is its own paragraph unless the text has it. */
export function linkedinBody(text: string, link?: string): string {
  const body = text.trim()
  return link && !body.includes(link) ? `${body}\n\n${link}` : body
}

function cutAtWord(text: string, limit: number): string {
  if (text.length <= limit) return text
  const space = text.lastIndexOf(" ", limit)
  return text.slice(0, space > limit * 0.6 ? space : limit)
}

/**
 * The visible part before "…see more": on a phone the first three lines and at
 * most 210 characters; on desktop three visual lines, where a long paragraph
 * wraps every ~80 characters.
 */
export function linkedinVisibleText(text: string, device: "mobile" | "desktop"): { shown: string; cut: boolean } {
  const body = text.trim()
  let shown: string
  if (device === "mobile") {
    shown = cutAtWord(body.split("\n").slice(0, LINKEDIN_LINES).join("\n"), LINKEDIN_MOBILE_CHARS)
  } else {
    const out: string[] = []
    let used = 0
    for (const line of body.split("\n")) {
      const need = Math.max(1, Math.ceil(line.length / LINKEDIN_DESKTOP_LINE_CHARS))
      if (used + need <= LINKEDIN_LINES) {
        out.push(line)
        used += need
        if (used === LINKEDIN_LINES) break
        continue
      }
      const left = LINKEDIN_LINES - used
      if (left > 0) out.push(cutAtWord(line, left * LINKEDIN_DESKTOP_LINE_CHARS))
      break
    }
    shown = out.join("\n")
  }
  shown = shown.trimEnd()
  return shown.length < body.length ? { shown, cut: true } : { shown: body, cut: false }
}

/** Links and hashtags in LinkedIn's link colour. */
function linkify(text: string): React.ReactNode[] {
  return text.split(/(https?:\/\/\S+|#[\p{L}\p{N}_]+)/gu).map((part, i) =>
    /^(https?:\/\/|#)/.test(part) ? (
      <span key={i} className="font-semibold text-[#0a66c2]">{part}</span>
    ) : (
      <React.Fragment key={i}>{part}</React.Fragment>
    ),
  )
}

const FONT = { fontFamily: '-apple-system, system-ui, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", sans-serif' }

function initialsOf(name: string): string {
  return name.split(/\s+/).filter(Boolean).map((w) => w[0]!.toUpperCase()).join("").slice(0, 2)
}

export function DeviceToggle({ device, onChange }: { device: "mobile" | "desktop"; onChange: (d: "mobile" | "desktop") => void }) {
  return (
    <div className="flex items-center gap-1 rounded-lg bg-muted p-0.5 text-[12px] font-medium" role="group" aria-label="Preview size">
      {(["mobile", "desktop"] as const).map((d) => (
        <button key={d} onClick={() => onChange(d)} aria-pressed={device === d} className={cn("rounded-md px-2.5 py-1", device === d ? "bg-card shadow-xs" : "text-muted-foreground")}>
          {d === "mobile" ? "Phone" : "Desktop"}
        </button>
      ))}
    </div>
  )
}

/** `compact` is the Content grid's card: the same post at the card's width, phone truncation, no toggle. */
export function LinkedInPreview({ post, defaultDevice = "mobile", hideToggle = false, compact = false }: { post: LinkedInPostInput; defaultDevice?: "mobile" | "desktop"; hideToggle?: boolean; compact?: boolean }) {
  const signed = useSignedImage(post.presigned ? undefined : post.imageUrl)
  const image = signed ?? post.imageUrl
  const [deviceState, setDevice] = React.useState<"mobile" | "desktop">(defaultDevice)
  const device = compact ? "mobile" : deviceState
  const [open, setOpen] = React.useState(false)
  const body = linkedinBody(post.text, post.link)
  const { shown, cut } = linkedinVisibleText(body, device)
  const width = device === "mobile" ? 390 : 555
  const initials = post.authorInitials || initialsOf(post.authorName) || "in"
  const p = post.publishAt ? vnParts(post.publishAt) : null
  const age = p ? `${p.day} ${p.mon} ${p.hm}` : "1h"
  const placeholder = !post.imageUrl && post.placeholder !== undefined
  const icon = compact ? "size-4" : "size-[18px]"

  return (
    <div className={cn("flex w-full flex-col items-center", !compact && "gap-2")}>
      {!hideToggle && !compact && <DeviceToggle device={device} onChange={setDevice} />}
      <div
        className={cn("w-full overflow-hidden bg-white text-[rgba(0,0,0,0.9)]", compact || device === "desktop" ? "rounded-lg border border-[#e0dfdc]" : "border-y border-[#e0dfdc]")}
        style={{ ...FONT, ...(compact ? {} : { maxWidth: width }) }}
        data-testid="linkedin-preview"
      >
        <div className={cn("flex items-start gap-2 pt-3", compact ? "px-3" : "px-4")}>
          {post.avatarUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={post.avatarUrl} alt="" className={cn("shrink-0", post.companyPage ? "rounded-md object-contain" : "rounded-full object-cover", compact ? "size-10" : "size-12")} />
          ) : (
            <span className={cn(post.companyPage ? "rounded-md" : "rounded-full", "grid shrink-0 place-items-center bg-[#dce6f1] font-semibold text-[#0a66c2]", compact ? "size-10 text-[13px]" : "size-12 text-[15px]")}>{initials}</span>
          )}
          <div className="min-w-0 flex-1 leading-tight">
            <div className="truncate text-[14px] font-semibold">
              {post.authorName || "You"} {!post.companyPage && <span className="font-normal text-[rgba(0,0,0,0.6)]">· 1st</span>}
            </div>
            {post.headline && <div className="truncate text-[12px] text-[rgba(0,0,0,0.6)]">{post.headline}</div>}
            <div className="inline-flex items-center gap-1 text-[12px] text-[rgba(0,0,0,0.6)]">
              <span>{age} ·</span>
              <GlobeIcon className="size-3" aria-hidden="true" />
            </div>
          </div>
          <span className="text-[18px] leading-none text-[rgba(0,0,0,0.6)]" aria-hidden>···</span>
        </div>
        {body !== "" && (
          <div className={cn("pt-2 pb-2 text-[14px] leading-5 whitespace-pre-wrap break-words", compact ? "px-3" : "px-4")}>
            {linkify(open ? body : shown)}
            {cut && !open && (
              <>
                {"…"}
                {compact ? (
                  <span className="text-[rgba(0,0,0,0.6)]">see more</span>
                ) : (
                  <button onClick={() => setOpen(true)} className="text-[rgba(0,0,0,0.6)] hover:text-[#0a66c2] hover:underline">see more</button>
                )}
              </>
            )}
          </div>
        )}
        {post.imageUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={image} alt="" loading="lazy" className="mt-1 block max-h-[560px] w-full object-cover" />
        )}
        {placeholder && <MediaPlaceholder ratio={1.91} className="mt-1" {...(post.placeholder ? { note: post.placeholder } : {})} />}
        <div className="flex items-center gap-1 px-4 py-2 text-[12px] text-[rgba(0,0,0,0.6)]">
          <span className="flex -space-x-1" aria-hidden>
            <span className="grid size-4 place-items-center rounded-full bg-[#378fe9] text-white ring-1 ring-white">
              <ThumbsUpIcon className="size-2.5" aria-hidden="true" />
            </span>
            <span className="grid size-4 place-items-center rounded-full bg-[#df704d] text-white ring-1 ring-white">
              <HeartIcon className="size-2.5 fill-current" aria-hidden="true" />
            </span>
          </span>
          <span>0</span>
        </div>
        <div className={cn("mx-3 flex justify-around border-t border-[#e0dfdc] py-1 font-semibold text-[rgba(0,0,0,0.6)]", compact ? "text-[12px]" : "text-[13px]")}>
          <span className="inline-flex items-center gap-1 py-2"><ThumbsUpIcon className={icon} aria-hidden />Like</span>
          <span className="inline-flex items-center gap-1 py-2"><MessageSquareTextIcon className={icon} aria-hidden />Comment</span>
          <span className="inline-flex items-center gap-1 py-2"><Repeat2Icon className={icon} aria-hidden />Repost</span>
          <span className="inline-flex items-center gap-1 py-2"><SendIcon className={icon} aria-hidden />Send</span>
        </div>
      </div>
    </div>
  )
}
