"use client"

import * as React from "react"
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react"
import { cn } from "@/lib/utils"
import { pageStep, scrollEdges, scrollToShow } from "./scroll-edges"

/** Width of the edge fades; the active item is kept clear of them. */
const FADE = 40
const ACTIVE = '[aria-current="page"],[aria-pressed="true"],[aria-selected="true"]'

/**
 * One row of tabs or chips that never wraps: it scrolls sideways, keeps the
 * active item in view and fades the end that hides more items. With a mouse,
 * the fade carries an arrow that scrolls the row. Extra props (role,
 * aria-label) go on the scrolling element.
 */
export function ScrollRow({ active, className, rowClassName, children, ...rest }: React.HTMLAttributes<HTMLDivElement> & {
  /** Changes when the active item changes, so it is scrolled into view. */
  active?: string | null
  /** Classes of the scrolling element (gap, height, padding). */
  rowClassName?: string
}) {
  const ref = React.useRef<HTMLDivElement>(null)
  const [edges, setEdges] = React.useState({ start: false, end: false })
  const measure = React.useCallback(() => {
    const el = ref.current
    if (!el) return
    const next = scrollEdges(el.scrollLeft, el.scrollWidth, el.clientWidth)
    setEdges((current) => (current.start === next.start && current.end === next.end ? current : next))
  }, [])

  React.useEffect(() => {
    const el = ref.current
    if (!el) return
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    for (const child of Array.from(el.children)) observer.observe(child)
    return () => observer.disconnect()
  }, [measure])
  // Counts and badges change the row's width without resizing it.
  React.useEffect(measure)

  const reveal = React.useCallback(() => {
    const el = ref.current
    const item = el?.querySelector<HTMLElement>(ACTIVE)
    if (!el || !item) return
    const box = item.getBoundingClientRect()
    const start = box.left - el.getBoundingClientRect().left - el.clientLeft + el.scrollLeft
    const left = scrollToShow(
      { start, end: start + box.width },
      { scrollLeft: el.scrollLeft, clientWidth: el.clientWidth, scrollWidth: el.scrollWidth },
      FADE,
    )
    if (left !== null) el.scrollTo({ left })
  }, [])
  // Reveal again when the active item changes.
  React.useEffect(reveal, [active, reveal])
  // The row narrows when buttons appear beside it (a tab's own actions): keep the active item in view.
  React.useEffect(() => {
    const el = ref.current
    if (!el) return
    const observer = new ResizeObserver(reveal)
    observer.observe(el)
    return () => observer.disconnect()
  }, [reveal])

  const page = (direction: 1 | -1) => {
    const el = ref.current
    if (el) el.scrollBy({ left: direction * pageStep(el.clientWidth), behavior: "smooth" })
  }

  return (
    <div className={cn("relative min-w-0", className)}>
      <div ref={ref} onScroll={measure} className={cn("flex overflow-x-auto overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden", rowClassName)} {...rest}>
        {children}
      </div>
      {edges.start && <Edge side="start" onClick={() => page(-1)} />}
      {edges.end && <Edge side="end" onClick={() => page(1)} />}
    </div>
  )
}

function Edge({ side, onClick }: { side: "start" | "end"; onClick: () => void }) {
  const Icon = side === "start" ? ChevronLeftIcon : ChevronRightIcon
  return (
    <div
      aria-hidden
      data-scroll-fade={side}
      className={cn(
        "pointer-events-none absolute inset-y-0 flex w-12 items-center from-card from-50% to-transparent",
        side === "start" ? "left-0 justify-start bg-gradient-to-r" : "right-0 justify-end bg-gradient-to-l",
      )}
    >
      {/* Mouse users get an arrow; touch users swipe. Keyboard users tab through the items. */}
      <button
        type="button"
        tabIndex={-1}
        onClick={onClick}
        className="pointer-events-auto hidden h-full w-7 place-items-center text-muted-foreground hover:text-foreground pointer-fine:grid"
      >
        <Icon className="size-4" />
      </button>
    </div>
  )
}
