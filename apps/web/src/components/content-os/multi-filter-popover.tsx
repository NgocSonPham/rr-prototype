"use client"

import * as React from "react"
import { createPortal } from "react-dom"
import { CheckIcon, SlidersHorizontalIcon, XIcon } from "lucide-react"
import { cn } from "../../lib/utils"

export type MultiFilterOption = {
  value: string
  label: string
  count?: number
}

export type MultiFilterGroup = {
  id: string
  label: string
  values: readonly string[]
  options: readonly MultiFilterOption[]
}

type FixedPopoverPosition = {
  top?: number
  bottom?: number
  left: number
  maxHeight: number
}

const PANEL_WIDTH = 336
const VIEWPORT_PADDING = 12

function computeFixedPopoverPos(
  trigger: HTMLElement | null,
  panelWidth: number,
  align: "left" | "right",
): FixedPopoverPosition | null {
  if (!trigger || typeof window === "undefined") return null
  const rect = trigger.getBoundingClientRect()
  const vw = window.innerWidth
  const vh = window.innerHeight
  const effectiveW = Math.min(panelWidth, Math.max(0, vw - VIEWPORT_PADDING * 2))
  const rawLeft = align === "right" ? rect.right - effectiveW : rect.left
  const maxLeft = Math.max(VIEWPORT_PADDING, vw - effectiveW - VIEWPORT_PADDING)
  const left = Math.min(Math.max(rawLeft, VIEWPORT_PADDING), maxLeft)

  const availableBelow = vh - rect.bottom - 16
  const availableAbove = rect.top - 16

  if (availableBelow < 240 && availableAbove > availableBelow) {
    return {
      bottom: vh - rect.top + 6,
      left,
      maxHeight: Math.min(420, Math.max(180, availableAbove)),
    }
  }

  return {
    top: rect.bottom + 6,
    left,
    maxHeight: Math.min(420, Math.max(180, availableBelow)),
  }
}

export function MultiFilterPopover({
  groups,
  onChange,
  onReset,
  activeCount,
  activeSummary,
  align = "left",
  testId = "multi-filter-popover",
  defaultOpen = false,
}: {
  groups: readonly MultiFilterGroup[]
  onChange: (groupId: string, nextValues: string[]) => void
  onReset?: () => void
  activeCount: number
  activeSummary?: readonly string[]
  align?: "left" | "right"
  testId?: string
  defaultOpen?: boolean
}) {
  const [open, setOpen] = React.useState(defaultOpen)
  const [coords, setCoords] = React.useState<FixedPopoverPosition | null>(null)
  const rootRef = React.useRef<HTMLDivElement>(null)
  const triggerRef = React.useRef<HTMLButtonElement>(null)
  const panelRef = React.useRef<HTMLDivElement>(null)

  const openOrToggle = () => {
    if (!open) {
      setCoords(computeFixedPopoverPos(triggerRef.current, PANEL_WIDTH, align))
    }
    setOpen((prev) => !prev)
  }

  React.useEffect(() => {
    if (!open) return
    const updatePos = () =>
      setCoords(computeFixedPopoverPos(triggerRef.current, PANEL_WIDTH, align))
    const onPointerDown = (event: MouseEvent) => {
      const target = event.target as Node
      if (
        rootRef.current &&
        !rootRef.current.contains(target) &&
        (!panelRef.current || !panelRef.current.contains(target))
      ) {
        setOpen(false)
      }
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false)
    }
    window.addEventListener("resize", updatePos)
    window.addEventListener("scroll", updatePos, true)
    document.addEventListener("mousedown", onPointerDown)
    document.addEventListener("keydown", onKeyDown)
    return () => {
      window.removeEventListener("resize", updatePos)
      window.removeEventListener("scroll", updatePos, true)
      document.removeEventListener("mousedown", onPointerDown)
      document.removeEventListener("keydown", onKeyDown)
    }
  }, [open, align])

  const panelNode = open ? (
    <div
      ref={panelRef}
      role="dialog"
      aria-label="Filter options"
      data-testid={`${testId}-panel`}
      style={
        coords
          ? {
              position: "fixed" as const,
              top: coords.top,
              bottom: coords.bottom,
              left: coords.left,
              maxHeight: coords.maxHeight,
            }
          : undefined
      }
      className={cn(
        "z-[70] flex w-[336px] max-w-[calc(100vw-24px)] flex-col overflow-hidden rounded-xl border border-border-strong/85 bg-card shadow-xl",
        coords ? "max-h-[70vh]" : "",
        !coords &&
          (align === "right"
            ? "absolute top-full right-0 mt-1.5 max-h-[70vh]"
            : "absolute top-full left-0 mt-1.5 max-h-[70vh]"),
      )}
    >
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-border/80 bg-muted/25 px-3 py-2">
        <span className="text-[11.5px] font-semibold tracking-wide text-muted-foreground uppercase">
          Filters
        </span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            data-testid={`${testId}-reset`}
            title="Reset all"
            disabled={activeCount === 0}
            onClick={() => onReset?.()}
            className="cursor-pointer rounded-md px-2 py-1 text-[11.5px] font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:cursor-not-allowed disabled:opacity-45"
          >
            Clear all
          </button>
          <button
            type="button"
            data-testid={`${testId}-done`}
            onClick={() => setOpen(false)}
            className="cursor-pointer rounded-md bg-foreground px-3 py-1 text-[11.5px] font-semibold text-background transition-opacity hover:opacity-90"
          >
            Done
          </button>
        </div>
      </div>

      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain p-3">
        {groups.map((group) => (
          <div key={group.id} data-testid={`${testId}-group-${group.id}`} className="space-y-1.5">
            <div className="px-1 text-[10.5px] font-semibold tracking-wider text-muted-foreground uppercase">
              {group.label}
            </div>
            <div className="flex flex-col gap-1">
              {group.options.map((opt) => {
                const selected = group.values.includes(opt.value)
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="checkbox"
                    aria-checked={selected}
                    data-testid={`${testId}-opt-${group.id}-${opt.value}`}
                    onClick={() => {
                      const next = selected
                        ? group.values.filter((value) => value !== opt.value)
                        : [...group.values, opt.value]
                      onChange(group.id, next)
                    }}
                    className={cn(
                      "flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-left transition-colors",
                      selected
                        ? "border-primary/40 bg-primary-soft/35 text-foreground"
                        : "border-transparent hover:bg-muted/60",
                    )}
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <span
                        className={cn(
                          "grid size-4 shrink-0 place-items-center rounded border",
                          selected
                            ? "border-primary bg-primary text-primary-foreground"
                            : "border-border-strong bg-background text-transparent",
                        )}
                      >
                        <CheckIcon className="size-2.5" strokeWidth={2.5} aria-hidden="true" />
                      </span>
                      <span
                        className={cn(
                          "truncate text-[12.5px]",
                          selected ? "font-semibold text-foreground" : "font-medium text-foreground/90",
                        )}
                      >
                        {opt.label}
                      </span>
                    </span>
                    {typeof opt.count === "number" ? (
                      <span className="shrink-0 rounded-full bg-muted px-1.5 py-px font-mono text-[10.5px] font-medium text-muted-foreground tabular-nums">
                        {opt.count}
                      </span>
                    ) : null}
                  </button>
                )
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  ) : null

  return (
    <div ref={rootRef} className="relative inline-flex shrink-0 items-center gap-1" data-testid={testId}>
      <div
        className={cn(
          "inline-flex h-8 shrink-0 items-center rounded-lg border shadow-2xs transition-colors",
          activeCount > 0 || open
            ? "border-foreground/45 bg-foreground/[0.06] text-foreground"
            : "border-border-strong/80 bg-card text-foreground/85 hover:border-border-strong",
        )}
      >
        <button
          ref={triggerRef}
          type="button"
          data-testid={`${testId}-trigger`}
          aria-haspopup="dialog"
          aria-expanded={open}
          onClick={openOrToggle}
          className={cn(
            "inline-flex h-full cursor-pointer items-center gap-1.5 px-2.5 text-[12px] font-medium whitespace-nowrap outline-none focus-visible:border-primary/60",
            activeCount > 0 ? "rounded-l-lg" : "rounded-lg",
          )}
        >
          <SlidersHorizontalIcon className="size-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
          <span>Filter</span>
          {activeCount > 0 ? (
            <span
              data-testid={`${testId}-badge`}
              className="inline-flex min-w-4 items-center justify-center rounded-full bg-primary px-1.5 py-px text-[10.5px] font-semibold text-primary-foreground tabular-nums"
            >
              {activeCount}
            </span>
          ) : null}
        </button>
        {activeCount > 0 ? (
          <button
            type="button"
            data-testid={`${testId}-clear-inline`}
            aria-label="Clear filters"
            title={
              activeSummary && activeSummary.length > 0
                ? `Clear filters: ${activeSummary.join(", ")}`
                : "Clear filters"
            }
            onClick={(event) => {
              event.stopPropagation()
              onReset?.()
            }}
            className="grid h-full w-6 cursor-pointer place-items-center rounded-r-lg border-l border-border-strong/45 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            <XIcon className="size-3" strokeWidth={2} aria-hidden="true" />
          </button>
        ) : null}
      </div>

      {panelNode &&
        (coords && typeof document !== "undefined" ? createPortal(panelNode, document.body) : panelNode)}
    </div>
  )
}
