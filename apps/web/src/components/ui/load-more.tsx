"use client"

// The end of an infinite list. Put it after the last row, inside the list's
// scroll area, with the `control` of `useInfiniteList` or `useInfiniteSlice`
// (lib/use-infinite-list.ts):
//
//   <LoadMore list={chats.control} noun="chats" />
//
// The next page loads when this comes into view (200 px early). It always takes
// the same height (no jump), shows "Loading…", the error with Retry, or the end
// (after more than one page; a single page needs no footer),
// and keeps a "Load more" button for keyboards and when observing is not
// possible. Renders nothing while the list is empty (the list shows its own
// empty and first-load states).

import * as React from "react"
import { Loader2Icon } from "lucide-react"
import { cn } from "@/lib/utils"
import type { InfiniteControl } from "@/lib/use-infinite-list"

export const LOAD_MORE_HEIGHT = 48

/** The nearest scrolling ancestor, so the early margin applies inside a scrolling column. */
function scrollParent(node: HTMLElement): HTMLElement | null {
  for (let parent = node.parentElement; parent; parent = parent.parentElement) {
    const { overflowY } = getComputedStyle(parent)
    if (overflowY === "auto" || overflowY === "scroll") return parent
  }
  return null
}

export function LoadMore({ list, noun = "items", className }: {
  list: InfiniteControl
  /** Plural, for the words: "Load more chats", "All 120 chats are shown". */
  noun?: string
  className?: string
}) {
  const ref = React.useRef<HTMLDivElement>(null)
  const { status, count, loadMore } = list

  // Re-observe after each page: a short page leaves this in view, and the observer only reports changes.
  React.useEffect(() => {
    const node = ref.current
    if (!node || status !== "more" || typeof IntersectionObserver === "undefined") return
    const observer = new IntersectionObserver(
      (entries) => { if (entries.some((entry) => entry.isIntersecting)) loadMore() },
      { root: scrollParent(node), rootMargin: "200px 0px" },
    )
    observer.observe(node)
    return () => observer.disconnect()
  }, [status, count, loadMore])

  if (count === 0 || (status === "end" && list.pages <= 1)) return null
  return (
    <div ref={ref} data-slot="load-more" style={{ minHeight: LOAD_MORE_HEIGHT }}
      className={cn("flex items-center justify-center gap-2 px-3 text-[12.5px] text-muted-foreground", className)}>
      {status === "loading" ? (
        <span role="status" className="inline-flex items-center gap-1.5">
          <Loader2Icon className="size-3.5 animate-spin motion-reduce:animate-none" aria-hidden />Loading more {noun}…
        </span>
      ) : status === "error" ? (
        <span role="alert" className="inline-flex flex-wrap items-center justify-center gap-2">
          <span className="text-destructive">{list.error ?? `More ${noun} could not be loaded.`}</span>
          <button type="button" onClick={list.retry}
            className="h-8 rounded-lg border bg-card px-3 font-medium text-foreground hover:bg-accent focus-visible:outline-2 focus-visible:outline-primary">Retry</button>
        </span>
      ) : status === "more" ? (
        <button type="button" onClick={loadMore}
          className="h-8 rounded-lg px-3 font-medium text-primary hover:bg-primary-soft focus-visible:outline-2 focus-visible:outline-primary">Load more {noun}</button>
      ) : list.pages > 1 ? (
        <span>All {count.toLocaleString("en-US")} {noun} are shown.</span>
      ) : null}
    </div>
  )
}
