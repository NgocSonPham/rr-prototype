"use client"

// The chat column's width, set by dragging its edge (owner 12/2026: long
// plans and tables are easier to read wide). The column stays centred, so
// dragging either edge widens both sides; double-click goes back to 720 px.
// Remembered in this browser; every chat column on the page follows it.
import * as React from "react"
import { cn } from "@/lib/utils"
import { ResizeHandle } from "@/components/ui/resizable"

export const CHAT_DEFAULT_WIDTH = 720
export const CHAT_MIN_WIDTH = 520
const KEY = "rr.chatWidth"
const listeners = new Set<() => void>()

function read(): number {
  if (typeof window === "undefined") return CHAT_DEFAULT_WIDTH
  try {
    const n = Number(window.localStorage.getItem(KEY))
    return Number.isFinite(n) && n >= CHAT_MIN_WIDTH ? n : CHAT_DEFAULT_WIDTH
  } catch {
    return CHAT_DEFAULT_WIDTH
  }
}

let current: number | null = null

function setChatWidth(width: number): void {
  current = Math.max(CHAT_MIN_WIDTH, Math.round(width))
  try {
    window.localStorage.setItem(KEY, String(current))
  } catch {
    // private mode: the width holds until reload
  }
  listeners.forEach((l) => l())
}

/** The chat column's max width in px. */
export function useChatWidth(): number {
  return React.useSyncExternalStore(
    (cb) => {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    () => (current ??= read()),
    () => CHAT_DEFAULT_WIDTH,
  )
}

/** Clamp a dragged width to what fits: at least 520 px, at most the scroll area's width. */
export function clampChatWidth(width: number, available: number): number {
  return Math.max(CHAT_MIN_WIDTH, Math.min(Math.max(CHAT_MIN_WIDTH, available), Math.round(width)))
}

/**
 * The shared resize handles on both edges of a centred chat column. Put it
 * inside the column (which must be `relative`); the column's parent is the
 * scroll area that bounds the width.
 */
export function ChatWidthHandles() {
  const width = useChatWidth()
  const ref = React.useRef<HTMLSpanElement>(null)
  const [available, setAvailable] = React.useState(CHAT_DEFAULT_WIDTH)
  React.useLayoutEffect(() => {
    const scroller = ref.current?.parentElement?.parentElement
    if (!scroller) return
    const measure = () => setAvailable(scroller.clientWidth)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(scroller)
    return () => observer.disconnect()
  }, [])
  const max = Math.max(CHAT_MIN_WIDTH, available)
  const value = Math.min(width, max)
  return (
    <>
      <span ref={ref} hidden />
      {(["left", "right"] as const).map((side) => (
        <ResizeHandle
          key={side}
          value={value}
          min={CHAT_MIN_WIDTH}
          max={max}
          direction={side === "left" ? -2 : 2}
          onChange={(next) => setChatWidth(clampChatWidth(next, available))}
          onReset={() => setChatWidth(CHAT_DEFAULT_WIDTH)}
          label="Chat width"
          // Transparent strip on the chat's edge; the bar stays in view while the chat scrolls.
          className={cn("absolute inset-y-0 z-10 hidden items-start border-transparent bg-transparent md:flex [&>span]:sticky [&>span]:top-[calc(50%-16px)]",
            side === "left" ? "-left-1" : "-right-1")}
        />
      ))}
    </>
  )
}
