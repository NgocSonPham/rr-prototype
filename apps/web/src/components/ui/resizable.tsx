"use client"

// One resize handle for the whole app (owner 12/2026: "use this same resize
// handle for every resizable place"). An 8 px strip with a short bar that turns
// blue on hover, focus and drag; the tooltip says "Drag to resize. Double-click
// to reset." Both flavours share the look:
//
// - `ResizableHandle` sits between `ResizablePanel`s (react-resizable-panels).
//   The library resizes, moves with the arrow keys and resets the neighbouring
//   panel to its default size on double-click. Pass `onReset` to reset another
//   way (the default size of a panel that starts closed is 0).
// - `ResizeHandle` resizes one pixel width that you own (the practice chat, the
//   chat column): pointer drag, arrow keys (Shift: bigger steps), Home/End,
//   Enter or double-click to reset.

import * as React from "react"
import * as ResizablePrimitive from "react-resizable-panels"
import { cn } from "@/lib/utils"

export const RESIZE_HINT = "Drag to resize. Double-click to reset."

/** The strip and its bar. Vertical by default; `aria-orientation="horizontal"` turns it into a row. */
const strip = cn(
  "group/resize relative flex shrink-0 touch-none items-center justify-center bg-card select-none",
  "w-2 cursor-col-resize border-x",
  "aria-[orientation=horizontal]:h-2 aria-[orientation=horizontal]:w-full aria-[orientation=horizontal]:cursor-row-resize aria-[orientation=horizontal]:border-x-0 aria-[orientation=horizontal]:border-y",
  "focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary",
)
const bar = cn(
  "pointer-events-none h-8 w-0.5 rounded-full bg-border-strong transition-colors motion-reduce:transition-none",
  "group-hover/resize:bg-primary group-focus-visible/resize:bg-primary group-data-[separator=active]/resize:bg-primary group-data-[dragging]/resize:bg-primary",
  "group-aria-[orientation=horizontal]/resize:h-0.5 group-aria-[orientation=horizontal]/resize:w-8",
)

function ResizablePanelGroup({
  className,
  ...props
}: ResizablePrimitive.GroupProps) {
  return (
    <ResizablePrimitive.Group
      data-slot="resizable-panel-group"
      className={cn(
        "flex h-full w-full aria-[orientation=vertical]:flex-col",
        className
      )}
      {...props}
    />
  )
}

function ResizablePanel({ ...props }: ResizablePrimitive.PanelProps) {
  return <ResizablePrimitive.Panel data-slot="resizable-panel" {...props} />
}

/** The handle between two panels. `onReset` replaces the library's double-click reset. */
function ResizableHandle({
  className,
  onReset,
  onDoubleClick,
  ...props
}: ResizablePrimitive.SeparatorProps & { onReset?: () => void }) {
  return (
    <ResizablePrimitive.Separator
      {...props}
      data-slot="resizable-handle"
      title={RESIZE_HINT}
      className={cn(strip, className)}
      disableDoubleClick={onReset ? true : props.disableDoubleClick}
      onDoubleClick={(event) => {
        onDoubleClick?.(event)
        onReset?.()
      }}
    >
      <span aria-hidden className={bar} />
    </ResizablePrimitive.Separator>
  )
}

export type ResizeHandleProps = {
  /** The current width in px. */
  value: number
  min: number
  max: number
  /** Called while dragging (`done` false) and once when a drag, key or reset ends (`done` true: persist it). */
  onChange: (value: number, done: boolean) => void
  onReset: () => void
  /** Accessible name, e.g. "Resize practice chat". */
  label: string
  /**
   * px of width per px the pointer moves right: 1 grows to the right, -1 for a
   * panel on the right that grows to the left, 2/-2 for a centred column.
   */
  direction?: number
  /** Arrow-key step in px (Shift: four times). */
  step?: number
  className?: string
}

/** A handle for one width you own. Same look as `ResizableHandle`. */
function ResizeHandle({ value, min, max, onChange, onReset, label, direction = 1, step = 16, className }: ResizeHandleProps) {
  const drag = React.useRef<{ x: number; value: number; last: number } | null>(null)
  const [dragging, setDragging] = React.useState(false)
  const clamp = (next: number) => Math.round(Math.min(max, Math.max(min, next)))

  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={label}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={value}
      aria-valuetext={`${value} pixels`}
      tabIndex={0}
      title={RESIZE_HINT}
      data-slot="resize-handle"
      data-dragging={dragging || undefined}
      className={cn(strip, className)}
      onPointerDown={(event) => {
        if (event.button !== 0) return
        event.preventDefault()
        event.currentTarget.setPointerCapture(event.pointerId)
        drag.current = { x: event.clientX, value, last: value }
        setDragging(true)
      }}
      onPointerMove={(event) => {
        if (!drag.current) return
        const next = clamp(drag.current.value + (event.clientX - drag.current.x) * direction)
        if (next === drag.current.last) return
        drag.current.last = next
        onChange(next, false)
      }}
      onPointerUp={(event) => {
        if (!drag.current) return
        if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId)
        const next = drag.current.last
        drag.current = null
        setDragging(false)
        onChange(next, true)
      }}
      onPointerCancel={() => { drag.current = null; setDragging(false) }}
      onDoubleClick={onReset}
      onKeyDown={(event) => {
        const by = (event.shiftKey ? 4 : 1) * step * Math.sign(direction)
        if (event.key === "ArrowRight") onChange(clamp(value + by), true)
        else if (event.key === "ArrowLeft") onChange(clamp(value - by), true)
        else if (event.key === "Home") onChange(min, true)
        else if (event.key === "End") onChange(max, true)
        else if (event.key === "Enter") onReset()
        else return
        event.preventDefault()
      }}
    >
      <span aria-hidden className={bar} />
    </div>
  )
}

export { ResizableHandle, ResizablePanel, ResizablePanelGroup, ResizeHandle }
