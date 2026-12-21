"use client"

// The special bodies of an Inbox card (#160): the share kit list, a post
// preview and the before/after diff. Presentational; the card owns the actions.

import * as React from "react"
import { CheckIcon, CopyIcon, MinusIcon, PlusIcon, ShieldCheckIcon } from "lucide-react"
import { changeVerb } from "@/lib/data/inbox-groups"
import { LinkedInPreview as SharedLinkedInPreview } from "@/components/linkedin-preview"
import type { InboxDiff, InboxPostPreview } from "@/lib/campaign"
import { cn } from "@/lib/utils"

/** A set of strings kept in this browser under `key` (share kit ticks, checklists). Key the component when `key` changes. */
export function useLocalSet(key: string): [Set<string>, (name: string, on: boolean) => void] {
  // The Inbox renders on the client only (static export, view chosen after hydration), so reading storage here is safe.
  const [set, setSet] = React.useState<Set<string>>(() => {
    if (typeof window === "undefined") return new Set()
    try {
      const raw = window.localStorage.getItem(key)
      return raw ? new Set(JSON.parse(raw) as string[]) : new Set()
    } catch {
      return new Set()
    }
  })
  const toggle = (name: string, on: boolean) => {
    setSet((prev) => {
      const next = new Set(prev)
      if (on) next.add(name)
      else next.delete(name)
      try {
        window.localStorage.setItem(key, JSON.stringify([...next]))
      } catch {
        /* ignore */
      }
      return next
    })
  }
  return [set, toggle]
}

export function CopyButton({ text, label = "Copy", className }: { text: string; label?: string; className?: string }) {
  const [done, setDone] = React.useState(false)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text)
    } catch {
      const ta = document.createElement("textarea")
      ta.value = text
      document.body.appendChild(ta)
      ta.select()
      document.execCommand("copy")
      ta.remove()
    }
    setDone(true)
    window.setTimeout(() => setDone(false), 1600)
  }
  return (
    <button
      onClick={() => void copy()}
      className={cn("inline-flex h-7 shrink-0 items-center gap-1.5 rounded-md border bg-card px-2.5 text-[12px] font-medium hover:border-border-strong", className)}
    >
      {done ? <CheckIcon className="size-3.5 text-success" /> : <CopyIcon className="size-3.5" />}
      {done ? "Copied" : label}
    </button>
  )
}

/** The image URL once it has loaded; undefined while loading, when missing or when it failed. */
export function useImageOk(url: string | undefined): string | undefined {
  const [state, setState] = React.useState<{ url?: string; ok: boolean }>({ ok: false })
  React.useEffect(() => {
    if (!url) return
    let alive = true
    const img = new window.Image()
    img.onload = () => alive && setState({ url, ok: true })
    img.onerror = () => alive && setState({ url, ok: false })
    img.src = url
    return () => {
      alive = false
    }
  }, [url])
  return url && state.url === url && state.ok ? url : undefined
}

/** A LinkedIn feed post as LinkedIn draws it (the shared preview in components/linkedin-preview). */
export function LinkedInPreview({ name, initials, text, imageUrl, link }: { name: string; initials: string; text: string; imageUrl?: string; link?: string }) {
  return <SharedLinkedInPreview post={{ authorName: name, authorInitials: initials, text, ...(imageUrl ? { imageUrl } : {}), ...(link ? { link } : {}) }} />
}

/** The text and image of a post, and the brand score Ollie gave it. */
export function PostPreview({ post }: { post: InboxPostPreview }) {
  const score = post.brandScore
  const image = useImageOk(post.imageUrl)
  return (
    <div className="overflow-hidden rounded-lg border bg-background">
      {image && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={image} alt="Post image" className="max-h-56 w-full border-b object-cover" />
      )}
      <div className="px-3 py-2.5">
        <p className="whitespace-pre-line text-[13px] leading-6">{post.text}</p>
        {score !== undefined && (
          <span
            className={cn(
              "mt-2 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[12px] font-medium",
              score >= 85 ? "bg-success-soft text-success" : score >= 70 ? "bg-warning-soft text-warning" : "bg-danger-soft text-destructive",
            )}
          >
            <ShieldCheckIcon className="size-3.5" />Brand score {score}
          </span>
        )}
      </div>
    </div>
  )
}

/** A before/after view of brand or knowledge changes (#152, #153). */
export function DiffView({ diff }: { diff: InboxDiff }) {
  return (
    <div className="flex flex-col gap-2">
      {diff.changes.map((c, i) => {
        const verb = changeVerb(c)
        return (
          <div key={`${c.label}-${i}`} className="overflow-hidden rounded-lg border text-[12.5px]">
            <div className="flex items-center gap-2 border-b bg-muted/50 px-3 py-1.5 font-medium">
              <span className={cn("rounded px-1.5 text-[11px] uppercase tracking-wide", verb === "Added" ? "bg-success-soft text-success" : verb === "Removed" ? "bg-danger-soft text-destructive" : "bg-primary-soft text-primary")}>{verb}</span>
              <span className="min-w-0 truncate">{c.label}</span>
            </div>
            {c.before !== undefined && (
              <div className="flex gap-2 bg-danger-soft/40 px-3 py-1.5">
                <MinusIcon className="mt-0.5 size-3.5 shrink-0 text-destructive" aria-label="Before" />
                <span className="min-w-0 break-words">{c.before}</span>
              </div>
            )}
            {c.after !== undefined && (
              <div className="flex gap-2 bg-success-soft/40 px-3 py-1.5">
                <PlusIcon className="mt-0.5 size-3.5 shrink-0 text-success" aria-label="After" />
                <span className="min-w-0 break-words">{c.after}</span>
              </div>
            )}
          </div>
        )
      })}
      {diff.reason && <p className="text-[12.5px] text-muted-foreground"><span className="font-medium text-foreground">Why: </span>{diff.reason}</p>}
    </div>
  )
}
