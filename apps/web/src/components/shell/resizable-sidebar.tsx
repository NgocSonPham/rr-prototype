"use client"

import * as React from "react"
import { cn } from "../../lib/utils"

export const SIDEBAR_DEFAULT_WIDTH = 252
export const SIDEBAR_MIN_WIDTH = 210
export const SIDEBAR_MAX_WIDTH = 360
export const SIDEBAR_SNAP_THRESHOLD = 145
export const SIDEBAR_RAIL_WIDTH = 60
export const SIDEBAR_WIDTH_STORAGE_KEY = "rr-nav-width"

export function clampSidebarWidth(raw: number): number {
  if (!Number.isFinite(raw)) return SIDEBAR_DEFAULT_WIDTH
  return Math.min(SIDEBAR_MAX_WIDTH, Math.max(SIDEBAR_MIN_WIDTH, Math.round(raw)))
}

export function shouldSnapToRail(rawWidth: number): boolean {
  return Number.isFinite(rawWidth) && rawWidth < SIDEBAR_SNAP_THRESHOLD
}

export type ResizableSidebarProps = {
  collapsed: boolean
  width: number
  onWidthChange: (nextWidth: number) => void
  onCollapsedChange: (nextCollapsed: boolean) => void
  expandedContent: React.ReactNode
  railContent: React.ReactNode
  className?: string
}

/**
 * Desktop resizable sidebar with smooth width transition, cross-fade between
 * Expanded (fixed inner width -> zero text wrap/jitter) and Collapsed Icon Rail,
 * drag handle with snap-to-rail (<145px), keyboard resize, and double-click reset.
 */
export function ResizableSidebar({
  collapsed,
  width,
  onWidthChange,
  onCollapsedChange,
  expandedContent,
  railContent,
  className,
}: ResizableSidebarProps) {
  const [dragging, setDragging] = React.useState(false)
  const [snapPending, setSnapPending] = React.useState(false)
  const [liveWidth, setLiveWidth] = React.useState<number | null>(null)
  const dragRef = React.useRef<{ startX: number; startWidth: number; pointerId: number } | null>(null)

  const displayWidth = dragging && liveWidth !== null ? liveWidth : collapsed ? SIDEBAR_RAIL_WIDTH : width

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    const startWidth = collapsed ? SIDEBAR_RAIL_WIDTH : width
    dragRef.current = { startX: e.clientX, startWidth, pointerId: e.pointerId }
    setDragging(true)
    setSnapPending(false)
    setLiveWidth(startWidth)
  }

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const state = dragRef.current
    if (!state) return
    const raw = state.startWidth + (e.clientX - state.startX)
    if (shouldSnapToRail(raw)) {
      setSnapPending(true)
      setLiveWidth(Math.max(SIDEBAR_RAIL_WIDTH, Math.round(raw)))
    } else {
      setSnapPending(false)
      const clamped = clampSidebarWidth(raw)
      setLiveWidth(clamped)
      if (collapsed) onCollapsedChange(false)
      onWidthChange(clamped)
    }
  }

  const finishDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    const state = dragRef.current
    if (!state) return
    try {
      e.currentTarget.releasePointerCapture(state.pointerId)
    } catch {
      /* ignore */
    }
    const raw = state.startWidth + (e.clientX - state.startX)
    dragRef.current = null
    setDragging(false)
    setLiveWidth(null)
    if (shouldSnapToRail(raw)) {
      setSnapPending(false)
      onCollapsedChange(true)
    } else {
      setSnapPending(false)
      const clamped = clampSidebarWidth(raw)
      onCollapsedChange(false)
      onWidthChange(clamped)
    }
  }

  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return
    e.preventDefault()
    const step = e.shiftKey ? 28 : 12
    if (collapsed && e.key === "ArrowRight") {
      onCollapsedChange(false)
      onWidthChange(SIDEBAR_DEFAULT_WIDTH)
      return
    }
    const nextRaw = width + (e.key === "ArrowRight" ? step : -step)
    if (shouldSnapToRail(nextRaw)) {
      onCollapsedChange(true)
    } else {
      onCollapsedChange(false)
      onWidthChange(clampSidebarWidth(nextRaw))
    }
  }

  const onDoubleClick = () => {
    onCollapsedChange(false)
    onWidthChange(SIDEBAR_DEFAULT_WIDTH)
  }

  const showRailLayer = collapsed || snapPending

  return (
    <aside
      data-testid="resizable-sidebar"
      data-collapsed={collapsed ? "true" : "false"}
      data-dragging={dragging ? "true" : undefined}
      style={{ width: displayWidth }}
      className={cn(
        "relative h-full shrink-0 border-r bg-card select-none sm:select-auto",
        dragging
          ? "transition-none select-none"
          : "transition-[width] duration-[220ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none",
        className,
      )}
    >
      <div className="relative h-full w-full overflow-hidden">
        {/* Expanded Layer: fixed inner width prevents text wrap/flicker during collapse/expand */}
        <div
          aria-hidden={showRailLayer}
          inert={showRailLayer ? true : undefined}
          style={{ width }}
          className={cn(
            "h-full transition-opacity duration-150 motion-reduce:transition-none",
            showRailLayer ? "pointer-events-none opacity-0" : "opacity-100",
          )}
        >
          {expandedContent}
        </div>

        {/* Collapsed Icon Rail Layer */}
        <div
          aria-hidden={!showRailLayer}
          inert={!showRailLayer ? true : undefined}
          className={cn(
            "absolute inset-y-0 left-0 h-full w-[60px] transition-opacity duration-150 motion-reduce:transition-none",
            showRailLayer ? "opacity-100" : "pointer-events-none opacity-0",
          )}
        >
          {railContent}
        </div>
      </div>

      {/* Right-edge resize separator */}
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize sidebar"
        aria-valuemin={SIDEBAR_MIN_WIDTH}
        aria-valuemax={SIDEBAR_MAX_WIDTH}
        aria-valuenow={collapsed ? SIDEBAR_RAIL_WIDTH : width}
        tabIndex={0}
        data-testid="sidebar-resize-handle"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={finishDrag}
        onPointerCancel={finishDrag}
        onDoubleClick={onDoubleClick}
        onKeyDown={onKeyDown}
        title="Drag to resize · Double-click to reset"
        className={cn(
          "group absolute inset-y-0 -right-[5px] z-20 flex w-[10px] cursor-col-resize items-center justify-center touch-none",
          "focus-visible:outline-none",
        )}
      >
        <span
          aria-hidden="true"
          className={cn(
            "h-full w-[2px] rounded-full transition-colors",
            dragging
              ? snapPending
                ? "bg-primary"
                : "bg-primary/70"
              : "bg-transparent group-hover:bg-primary/40 group-focus-visible:bg-primary",
          )}
        />
        {dragging && (
          <span
            role="status"
            className={cn(
              "pointer-events-none absolute top-3 left-3 rounded-md border px-1.5 py-0.5 text-[11px] font-semibold whitespace-nowrap shadow-sm tabular-nums",
              snapPending
                ? "border-primary/40 bg-[#fce8eb] text-primary"
                : "border-border bg-popover text-popover-foreground",
            )}
          >
            {snapPending ? "Snap to rail" : `${displayWidth}px`}
          </span>
        )}
      </div>
    </aside>
  )
}
