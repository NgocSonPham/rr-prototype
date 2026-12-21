"use client"

// What the owner is looking at (Sonny 12/2026). The campaign page publishes
// its tab, and a view publishes the item in focus (the task picked on the
// flow, the website issue being read). The chat panel sends it with each
// message as `messages.context`, so Chief knows what "this" means.

import * as React from "react"

export type ViewFocus = { kind: string; id: string; title: string; detail?: string }

export type ViewContext = {
  page: string
  campaign_id?: string
  campaign?: string
  tab?: string
  focus?: ViewFocus
}

let base: ViewContext | null = null
let focus: ViewFocus | null = null
let version = 0
const listeners = new Set<() => void>()
const emit = () => {
  version += 1
  for (const l of listeners) l()
}

export function setViewBase(next: ViewContext | null): void {
  if (JSON.stringify(next) === JSON.stringify(base)) return
  base = next
  emit()
}

export function setViewFocus(next: ViewFocus | null): void {
  if (JSON.stringify(next) === JSON.stringify(focus)) return
  focus = next
  emit()
}

/** The context to send now, trimmed to stay small; null off the campaign page. */
export function currentViewContext(): ViewContext | null {
  if (!base) return null
  return focus ? { ...base, focus: { ...focus, title: focus.title.slice(0, 300), ...(focus.detail ? { detail: focus.detail.slice(0, 600) } : {}) } } : base
}

/** "Website tab · issue: robots.txt exists but…", for the chip over the composer. */
export function viewContextLabel(ctx: ViewContext | null): string {
  if (!ctx) return ""
  const tab = ctx.tab ? `${ctx.tab} tab` : ctx.page
  if (!ctx.focus) return tab
  const t = ctx.focus.title.length > 60 ? `${ctx.focus.title.slice(0, 60)}…` : ctx.focus.title
  return `${tab} · ${ctx.focus.kind} ${ctx.focus.id.length <= 4 ? `${ctx.focus.id} ` : ""}“${t}”`
}

let snap: { v: number; ctx: ViewContext | null } = { v: -1, ctx: null }
export function useViewContext(): ViewContext | null {
  return React.useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => {
        listeners.delete(l)
      }
    },
    () => {
      if (snap.v !== version) snap = { v: version, ctx: currentViewContext() }
      return snap.ctx
    },
    () => null,
  )
}

/** Publish `value` as the focus while mounted (and while it is not null). */
export function useViewFocus(value: ViewFocus | null): void {
  const key = JSON.stringify(value)
  React.useEffect(() => {
    setViewFocus(key === "null" ? null : (JSON.parse(key) as ViewFocus))
  }, [key])
  React.useEffect(() => () => setViewFocus(null), [])
}
