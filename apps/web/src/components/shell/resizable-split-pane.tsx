"use client"

import * as React from "react"
import { cn } from "../../lib/utils"

export const SPLIT_STORAGE_PREFIX = "rr.split."

const splitCache = new Map<string, number>()
const splitListeners = new Map<string, Set<() => void>>()

export function clampSplitPercent(
  percent: number,
  containerWidth: number,
  minLeftPx = 280,
  minRightPx = 360,
): number {
  const safePercent = Number.isFinite(percent) ? percent : 40
  if (!Number.isFinite(containerWidth) || containerWidth <= 0) {
    return Math.min(80, Math.max(20, Number(safePercent.toFixed(1))))
  }
  const minLeftPct = Math.min(75, Math.max(15, (minLeftPx / containerWidth) * 100))
  const maxLeftPct = Math.max(minLeftPct, Math.min(85, 100 - (minRightPx / containerWidth) * 100))
  return Number(Math.min(maxLeftPct, Math.max(minLeftPct, safePercent)).toFixed(1))
}

export function readStoredSplitPercent(storageKey: string, fallback: number): number {
  const cached = splitCache.get(storageKey)
  if (cached !== undefined) return cached
  if (typeof window !== "undefined") {
    try {
      const raw = window.localStorage.getItem(`${SPLIT_STORAGE_PREFIX}${storageKey}`)
      if (raw !== null) {
        const parsed = Number(raw)
        if (Number.isFinite(parsed) && parsed >= 10 && parsed <= 90) {
          splitCache.set(storageKey, parsed)
          return parsed
        }
      }
    } catch {
      /* ignore privacy / quota errors */
    }
  }
  splitCache.set(storageKey, fallback)
  return fallback
}

export function writeStoredSplitPercent(storageKey: string, percent: number): void {
  const rounded = Number(percent.toFixed(1))
  splitCache.set(storageKey, rounded)
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(`${SPLIT_STORAGE_PREFIX}${storageKey}`, String(rounded))
    } catch {
      /* ignore */
    }
  }
  const subs = splitListeners.get(storageKey)
  if (subs) {
    for (const cb of subs) cb()
  }
}

export function resetStoredSplitPercent(storageKey?: string): void {
  if (storageKey) {
    splitCache.delete(storageKey)
    if (typeof window !== "undefined") {
      try {
        window.localStorage.removeItem(`${SPLIT_STORAGE_PREFIX}${storageKey}`)
      } catch {
        /* ignore */
      }
    }
    const subs = splitListeners.get(storageKey)
    if (subs) {
      for (const cb of subs) cb()
    }
    return
  }
  for (const key of [...splitCache.keys()]) {
    resetStoredSplitPercent(key)
  }
}

function subscribeSplit(storageKey: string, listener: () => void): () => void {
  let subs = splitListeners.get(storageKey)
  if (!subs) {
    subs = new Set()
    splitListeners.set(storageKey, subs)
  }
  subs.add(listener)
  return () => {
    subs?.delete(listener)
  }
}

export function ResizableSplitPane({
  storageKey,
  left,
  right,
  defaultLeftPercent = 40,
  minLeftPx = 280,
  minRightPx = 360,
  disableInnerScroll = false,
  disableLeftInnerScroll = false,
  disableRightInnerScroll = false,
  variant = "gap",
  className,
  leftClassName,
  rightClassName,
}: {
  storageKey: string
  left: React.ReactNode
  right: React.ReactNode
  defaultLeftPercent?: number
  minLeftPx?: number
  minRightPx?: number
  disableInnerScroll?: boolean
  disableLeftInnerScroll?: boolean
  disableRightInnerScroll?: boolean
  variant?: "gap" | "hairline"
  className?: string
  leftClassName?: string
  rightClassName?: string
}) {
  const containerRef = React.useRef<HTMLDivElement>(null)
  const [dragging, setDragging] = React.useState(false)

  const leftPercent = React.useSyncExternalStore(
    React.useCallback((cb) => subscribeSplit(storageKey, cb), [storageKey]),
    () => readStoredSplitPercent(storageKey, defaultLeftPercent),
    () => defaultLeftPercent,
  )

  const commitClamped = React.useCallback(
    (nextPct: number) => {
      const width = containerRef.current?.getBoundingClientRect().width ?? 0
      const clamped = clampSplitPercent(nextPct, width, minLeftPx, minRightPx)
      writeStoredSplitPercent(storageKey, clamped)
    },
    [storageKey, minLeftPx, minRightPx],
  )

  React.useEffect(() => {
    if (typeof window === "undefined") return
    const syncClamp = () => {
      if (window.innerWidth < 1024) return
      const width = containerRef.current?.getBoundingClientRect().width ?? 0
      if (width <= 0) return
      const current = readStoredSplitPercent(storageKey, defaultLeftPercent)
      const clamped = clampSplitPercent(current, width, minLeftPx, minRightPx)
      if (Math.abs(clamped - current) >= 0.2) {
        writeStoredSplitPercent(storageKey, clamped)
      }
    }
    syncClamp()
    window.addEventListener("resize", syncClamp)
    const el = containerRef.current
    const ro =
      el && typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(() => syncClamp())
        : null
    if (el && ro) ro.observe(el)
    return () => {
      window.removeEventListener("resize", syncClamp)
      ro?.disconnect()
    }
  }, [storageKey, defaultLeftPercent, minLeftPx, minRightPx])

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault()
    const el = containerRef.current
    if (!el) return
    setDragging(true)
    const onMove = (moveEvent: PointerEvent) => {
      const rect = el.getBoundingClientRect()
      if (rect.width <= 0) return
      const pct = ((moveEvent.clientX - rect.left) / rect.width) * 100
      commitClamped(pct)
    }
    const onUp = () => {
      setDragging(false)
      window.removeEventListener("pointermove", onMove)
      window.removeEventListener("pointerup", onUp)
    }
    window.addEventListener("pointermove", onMove)
    window.addEventListener("pointerup", onUp)
  }

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "ArrowLeft") {
      e.preventDefault()
      commitClamped(leftPercent - 2.5)
    } else if (e.key === "ArrowRight") {
      e.preventDefault()
      commitClamped(leftPercent + 2.5)
    } else if (e.key === "Home") {
      e.preventDefault()
      commitClamped(15)
    } else if (e.key === "End") {
      e.preventDefault()
      commitClamped(85)
    } else if (e.key === "Enter" || e.key === "0") {
      e.preventDefault()
      commitClamped(defaultLeftPercent)
    }
  }

  const leftScrolls = !disableInnerScroll && !disableLeftInnerScroll
  const rightScrolls = !disableInnerScroll && !disableRightInnerScroll

  return (
    <div
      ref={containerRef}
      data-testid={`split-pane-${storageKey}`}
      style={{ "--split-left": `${leftPercent}%` } as React.CSSProperties}
      className={cn(
        "flex w-full flex-col gap-4 lg:h-full lg:min-h-0 lg:flex-1 lg:flex-row lg:gap-0 lg:overflow-hidden",
        dragging && "select-none",
        className,
      )}
    >
      <div
        data-split-pane="left"
        className={cn(
          "flex min-w-0 flex-col lg:h-full lg:min-h-0 lg:w-[var(--split-left)] lg:shrink-0",
          leftScrolls ? "lg:overflow-y-auto lg:overscroll-contain" : "lg:overflow-hidden",
          leftClassName,
        )}
      >
        {left}
      </div>

      {/* Desktop Draggable Vertical Separator */}
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize panels"
        aria-valuemin={15}
        aria-valuemax={85}
        aria-valuenow={Math.round(leftPercent)}
        tabIndex={0}
        title="Drag to resize · Double-click to reset"
        data-testid={`split-pane-handle-${storageKey}`}
        onPointerDown={handlePointerDown}
        onDoubleClick={() => commitClamped(defaultLeftPercent)}
        onKeyDown={handleKeyDown}
        className={cn(
          "group relative hidden shrink-0 cursor-col-resize items-center justify-center outline-none lg:flex",
          variant === "hairline" ? "z-10 -mx-[5px] w-[11px]" : "w-2.5",
          "focus-visible:ring-2 focus-visible:ring-primary/40 focus-visible:rounded",
        )}
      >
        {variant === "hairline" ? (
          <>
            <span
              className={cn(
                "h-full w-px transition-colors",
                dragging
                  ? "bg-primary"
                  : "bg-border group-hover:bg-primary/60 group-focus-visible:bg-primary",
              )}
              aria-hidden="true"
            />
            <span
              className={cn(
                "pointer-events-none absolute h-8 w-[3px] rounded-full transition-all",
                dragging
                  ? "bg-primary opacity-100"
                  : "bg-border-strong/70 opacity-0 group-hover:bg-primary/80 group-hover:opacity-100 group-focus-visible:opacity-100",
              )}
              aria-hidden="true"
            />
          </>
        ) : (
          <span
            className={cn(
              "h-6 w-[2px] rounded-full transition-colors",
              dragging
                ? "bg-primary"
                : "bg-border-strong/55 group-hover:bg-primary/70 group-focus-visible:bg-primary",
            )}
            aria-hidden="true"
          />
        )}
      </div>

      <div
        data-split-pane="right"
        className={cn(
          "flex min-w-0 flex-1 flex-col lg:h-full lg:min-h-0",
          rightScrolls ? "lg:overflow-y-auto lg:overscroll-contain" : "lg:overflow-hidden",
          rightClassName,
        )}
      >
        {right}
      </div>
    </div>
  )
}
