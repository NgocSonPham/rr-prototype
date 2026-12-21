"use client"

import * as React from "react"
import { createPortal } from "react-dom"
import {
  ArrowUpDownIcon,
  CheckIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  ExternalLinkIcon,
  SearchIcon,
  SlidersHorizontalIcon,
  XIcon,
} from "lucide-react"
import { cn } from "../../lib/utils"
import { RichSelect, type RichSelectOption } from "../ui/rich-select"

export type ListSelectOption = RichSelectOption

export function ListSelect({
  ariaLabel,
  value,
  onChange,
  options,
  className,
  testId,
  disabled,
}: {
  ariaLabel: string
  value: string
  onChange: (value: string) => void
  options: readonly ListSelectOption[]
  className?: string
  testId?: string
  disabled?: boolean
}) {
  return (
    <div className={cn("inline-flex shrink-0 items-center", className)}>
      <RichSelect
        ariaLabel={ariaLabel}
        testId={testId}
        disabled={disabled}
        value={value}
        onChange={onChange}
        options={options}
        size="sm"
        minMenuWidth={200}
      />
    </div>
  )
}

export function ListSearchInput({
  ariaLabel,
  value,
  onChange,
  placeholder = "Search…",
  className,
  testId,
}: {
  ariaLabel: string
  value: string
  onChange: (value: string) => void
  placeholder?: string
  className?: string
  testId?: string
}) {
  return (
    <div className={cn("relative flex items-center", className)}>
      <SearchIcon
        className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground"
        strokeWidth={1.75}
        aria-hidden="true"
      />
      <input
        type="search"
        aria-label={ariaLabel}
        data-testid={testId}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="h-8 w-full rounded-lg border border-border-strong/80 bg-card pr-7 pl-8 text-[12.5px] text-foreground placeholder:text-muted-foreground shadow-2xs transition-colors outline-none hover:border-border-strong focus:border-primary/60"
      />
      {value && (
        <button
          type="button"
          aria-label={`Clear ${ariaLabel.toLowerCase()}`}
          onClick={() => onChange("")}
          className="absolute top-1/2 right-2 -translate-y-1/2 cursor-pointer rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          <XIcon className="size-3.5" strokeWidth={1.75} aria-hidden="true" />
        </button>
      )}
    </div>
  )
}

export function ListPaginationBar({
  total,
  shown,
  pageSize,
  onLoadMore,
  mode = "load_more",
  page = 1,
  onPageChange,
  itemLabel = "items",
  className,
  testId,
}: {
  total: number
  shown: number
  pageSize: number
  onLoadMore?: () => void
  mode?: "load_more" | "pages"
  page?: number
  onPageChange?: (nextPage: number) => void
  itemLabel?: string
  className?: string
  testId?: string
}) {
  if (total === 0) return null

  const totalPages = Math.max(1, Math.ceil(total / pageSize))
  const safePage = Math.min(Math.max(1, page), totalPages)
  const rangeStart = mode === "pages" ? (safePage - 1) * pageSize + 1 : 1
  const rangeEnd = mode === "pages" ? Math.min(total, safePage * pageSize) : Math.min(total, shown)
  const remaining = Math.max(0, total - rangeEnd)

  return (
    <div
      data-testid={testId ?? "list-pagination-bar"}
      className={cn(
        "flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-border/80 bg-card px-3.5 py-2.5 text-[12px] text-muted-foreground",
        className,
      )}
    >
      <span className="tabular-nums">
        Showing <span className="font-medium text-foreground">{rangeStart}–{rangeEnd}</span> of{" "}
        <span className="font-medium text-foreground">{total}</span> {itemLabel}
      </span>

      {mode === "pages" && onPageChange ? (
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={safePage <= 1}
            onClick={() => onPageChange(safePage - 1)}
            className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-md border border-border-strong/80 bg-background/70 px-2 text-[12px] font-medium text-foreground transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-45"
          >
            <ChevronLeftIcon className="size-3.5" strokeWidth={1.75} aria-hidden="true" />
            Prev
          </button>
          <span className="px-1.5 text-[11.5px] tabular-nums">
            Page {safePage} of {totalPages}
          </span>
          <button
            type="button"
            disabled={safePage >= totalPages}
            onClick={() => onPageChange(safePage + 1)}
            className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-md border border-border-strong/80 bg-background/70 px-2 text-[12px] font-medium text-foreground transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-45"
          >
            Next
            <ChevronRightIcon className="size-3.5" strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>
      ) : remaining > 0 && onLoadMore ? (
        <button
          type="button"
          data-testid={testId ? `${testId}-load-more` : "list-load-more-btn"}
          onClick={onLoadMore}
          className="inline-flex h-7 cursor-pointer items-center rounded-md border border-border-strong/80 bg-background/70 px-2.5 text-[12px] font-medium text-foreground transition-colors hover:bg-muted"
        >
          Load more ({Math.min(pageSize, remaining)} of {remaining})
        </button>
      ) : (
        <span className="text-[11.5px] text-muted-foreground/80">All {total} shown</span>
      )}
    </div>
  )
}

export type ListFilterOption = {
  value: string
  label: string
  count?: number
  badge?: string
  subtitle?: string
  href?: string
  icon?: React.ReactNode
}

export type ListFilterGroup = {
  id: string
  label: string
  value: string
  options: readonly ListFilterOption[]
  /** Render as checkbox rows so several values can be selected at once without closing the popover. */
  multi?: boolean
  /** Selected values for a multi-select group. */
  selectedValues?: readonly string[]
  /** Toggle handler for a multi-select group. */
  onToggleValue?: (value: string) => void
  /** Compact Clear action for a multi-select group. */
  onClearGroup?: () => void
}

function selectedValuesForGroup(group: ListFilterGroup): readonly string[] {
  if (group.multi) {
    if (group.selectedValues) return group.selectedValues
    return group.value && group.value !== "all" ? [group.value] : []
  }
  return group.value !== "all" ? [group.value] : []
}

/**
 * Counts active selections across single-select and multi-select filter groups.
 * Multi-select groups count each selected value; single-select groups count 1
 * when their value differs from "all".
 */
export function countActiveListFilters(groups: readonly ListFilterGroup[]): number {
  return groups.reduce((total, group) => {
    if (group.multi) return total + selectedValuesForGroup(group).length
    return total + (group.value !== "all" ? 1 : 0)
  }, 0)
}

export type PopoverBounds = {
  width: number
  height: number
}

export type PopoverTriggerRect = {
  top: number
  bottom: number
  left: number
  right: number
}

export type PopoverPlacement = {
  left: number
  top?: number
  bottom?: number
  maxHeight: number
}

/**
 * Computes a fixed-position popover placement that stays strictly inside the
 * viewport: it flips above the trigger when there is not enough room below,
 * caps its height, and clamps horizontally within a 12px gutter.
 */
export function computeBoundedPopoverPosition(
  rect: PopoverTriggerRect,
  panelWidth: number,
  align: "left" | "right",
  viewport: PopoverBounds,
): PopoverPlacement {
  const gutter = 12
  const edgePadding = 16
  const gap = 6
  const availableBelow = viewport.height - rect.bottom - edgePadding
  const availableAbove = rect.top - edgePadding
  const effectiveWidth = Math.min(panelWidth, Math.max(0, viewport.width - gutter * 2))
  const rawLeft = align === "right" ? rect.right - effectiveWidth : rect.left
  const maxLeft = Math.max(gutter, viewport.width - effectiveWidth - gutter)
  const left = Math.max(gutter, Math.min(rawLeft, maxLeft))
  const anchorAbove = availableBelow < 240 && availableAbove > availableBelow
  if (anchorAbove) {
    return {
      bottom: viewport.height - rect.top + gap,
      left,
      maxHeight: Math.min(440, Math.max(180, availableAbove)),
    }
  }
  return {
    top: rect.bottom + gap,
    left,
    maxHeight: Math.min(440, Math.max(180, availableBelow)),
  }
}

function computeFixedPopoverPos(
  trigger: HTMLElement | null,
  panelWidth: number,
  align: "left" | "right",
): PopoverPlacement | null {
  if (!trigger || typeof window === "undefined") return null
  return computeBoundedPopoverPosition(
    trigger.getBoundingClientRect(),
    panelWidth,
    align,
    { width: window.innerWidth, height: window.innerHeight },
  )
}

function popoverFixedStyle(coords: PopoverPlacement | null): React.CSSProperties | undefined {
  if (!coords) return undefined
  return {
    position: "fixed",
    left: coords.left,
    ...(coords.top !== undefined ? { top: coords.top } : { bottom: coords.bottom }),
    maxHeight: coords.maxHeight,
  }
}

export function ListFilterPopover({
  groups,
  onChange,
  onReset,
  onClearAll,
  activeCount,
  align = "left",
  testId = "list-filter-popover",
  defaultOpen = false,
}: {
  groups: readonly ListFilterGroup[]
  onChange: (groupId: string, value: string) => void
  onReset?: () => void
  /** Clear-all handler for the inline reset beside the trigger (falls back to onReset). */
  onClearAll?: () => void
  activeCount?: number
  align?: "left" | "right"
  testId?: string
  /** Optional initial open state (primarily for SSR / snapshot tests). */
  defaultOpen?: boolean
}) {
  const resolvedActiveCount = activeCount ?? countActiveListFilters(groups)
  const clearAll = onClearAll ?? onReset
  const [open, setOpen] = React.useState(defaultOpen)
  const [coords, setCoords] = React.useState<PopoverPlacement | null>(null)
  const rootRef = React.useRef<HTMLDivElement>(null)
  const triggerRef = React.useRef<HTMLButtonElement>(null)
  const panelRef = React.useRef<HTMLDivElement>(null)

  const openOrToggle = () => {
    setOpen((prev) => {
      const next = !prev
      if (next) {
        setCoords(computeFixedPopoverPos(triggerRef.current, 356, align))
      }
      return next
    })
  }

  React.useEffect(() => {
    if (!open) return
    const updatePos = () => {
      setCoords(computeFixedPopoverPos(triggerRef.current, 356, align))
    }
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node
      if (
        rootRef.current &&
        !rootRef.current.contains(target) &&
        (!panelRef.current || !panelRef.current.contains(target))
      ) {
        setOpen(false)
      }
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false)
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
      style={popoverFixedStyle(coords)}
      className={cn(
        "z-[70] flex max-h-[min(440px,calc(100vh-16px))] w-[356px] max-w-[calc(100vw-24px)] flex-col overflow-hidden rounded-xl border border-border-strong/85 bg-card shadow-xl",
        !coords && (align === "right" ? "absolute top-full right-0 mt-1.5" : "absolute top-full left-0 mt-1.5"),
      )}
    >
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-border/80 px-3 py-2">
        <span className="text-[11.5px] font-semibold text-foreground">Filters</span>
        {resolvedActiveCount > 0 && (
          <button
            type="button"
            data-testid={`${testId}-header-clear`}
            onClick={() => clearAll?.()}
            className="cursor-pointer rounded px-1 py-0.5 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            Clear all
          </button>
        )}
      </div>
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain p-3">
        {groups.map((group) => {
          const selectedSet = group.multi ? new Set(selectedValuesForGroup(group)) : null
          const groupSelectedCount = selectedSet?.size ?? 0
          return (
            <div key={group.id} data-testid={`${testId}-group-${group.id}`} className="space-y-1.5">
              <div className="flex items-center justify-between gap-2 px-1">
                <div className="text-[10.5px] font-semibold tracking-wider text-muted-foreground uppercase">
                  {group.label}
                </div>
                {group.multi && (
                  <button
                    type="button"
                    data-testid={`${testId}-clear-${group.id}`}
                    disabled={groupSelectedCount === 0}
                    onClick={() => group.onClearGroup?.()}
                    className="cursor-pointer rounded px-1 py-0.5 text-[10.5px] font-semibold text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    Clear
                  </button>
                )}
              </div>
              <div className="flex flex-col gap-1">
                {group.options.map((opt) => {
                  const selected = group.multi ? Boolean(selectedSet?.has(opt.value)) : group.value === opt.value
                  return (
                    <div
                      key={opt.value}
                      className={cn(
                        "group flex items-start gap-2 rounded-lg border px-2.5 py-2 transition-colors",
                        selected
                          ? "border-primary/40 bg-primary-soft/35 text-foreground"
                          : "border-transparent hover:bg-muted/60",
                      )}
                    >
                      <button
                        type="button"
                        role={group.multi ? "menuitemcheckbox" : "menuitemradio"}
                        aria-checked={selected}
                        data-testid={`${testId}-opt-${group.id}-${opt.value}`}
                        onClick={() => {
                          if (group.multi) {
                            if (group.onToggleValue) group.onToggleValue(opt.value)
                            else onChange(group.id, opt.value)
                            return
                          }
                          onChange(group.id, opt.value)
                        }}
                        className="flex min-w-0 flex-1 cursor-pointer items-start gap-2 text-left"
                      >
                        <span
                          className={cn(
                            "mt-0.5 grid size-4 shrink-0 place-items-center border",
                            group.multi ? "rounded-[4px]" : "rounded-full",
                            selected
                              ? "border-primary bg-primary text-primary-foreground"
                              : "border-border-strong bg-background text-transparent",
                          )}
                        >
                          <CheckIcon className="size-2.5" strokeWidth={2.5} aria-hidden="true" />
                        </span>
                        {opt.icon && (
                          <span className="mt-0.5 inline-flex size-4 shrink-0 items-center justify-center">
                            {opt.icon}
                          </span>
                        )}
                        <span className="min-w-0 flex-1">
                          <span className="flex flex-wrap items-center justify-between gap-1.5">
                            <span
                              className={cn(
                                "text-[12.5px] leading-snug break-words",
                                selected ? "font-semibold text-foreground" : "font-medium text-foreground/90",
                              )}
                            >
                              {opt.label}
                            </span>
                            <span className="flex shrink-0 items-center gap-1">
                              {opt.badge && (
                                <span className="rounded bg-emerald-500/12 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-700 dark:text-emerald-400">
                                  {opt.badge}
                                </span>
                              )}
                              {typeof opt.count === "number" && (
                                <span className="rounded-full bg-muted px-1.5 py-px font-mono text-[10.5px] font-medium text-muted-foreground tabular-nums">
                                  {opt.count}
                                </span>
                              )}
                            </span>
                          </span>
                          {opt.subtitle && (
                            <span className="mt-0.5 block text-[11px] leading-snug text-muted-foreground">
                              {opt.subtitle}
                            </span>
                          )}
                        </span>
                      </button>
                      {opt.href && (
                        <a
                          href={opt.href}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          className="mt-0.5 inline-flex shrink-0 items-center gap-0.5 rounded px-1.5 py-0.5 text-[10.5px] font-semibold text-primary hover:bg-primary/10 hover:underline"
                        >
                          Source
                          <ExternalLinkIcon className="size-2.5" aria-hidden="true" />
                        </a>
                      )}
                    </div>
                  )
                })}
              </div>
            </div>
          )
        })}
      </div>

      <div className="flex shrink-0 items-center justify-between gap-2 border-t border-border/80 bg-muted/25 px-3 py-2">
        <button
          type="button"
          data-testid={`${testId}-reset`}
          disabled={resolvedActiveCount === 0}
          onClick={() => {
            clearAll?.()
          }}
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
  ) : null

  return (
    <div ref={rootRef} className="relative inline-flex shrink-0" data-testid={testId}>
      {/* One pill holds the trigger and, when active, an inline X reset with zero layout shift. */}
      <div
        className={cn(
          "inline-flex h-8 shrink-0 items-center rounded-lg border shadow-2xs transition-colors",
          resolvedActiveCount > 0 || open
            ? "border-foreground/45 bg-foreground/[0.06] text-foreground"
            : "border-border-strong/80 bg-card text-foreground/85 hover:border-border-strong hover:bg-muted/50 hover:text-foreground",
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
            "inline-flex h-full shrink-0 cursor-pointer items-center gap-1.5 bg-transparent px-2.5 text-[12px] font-medium whitespace-nowrap outline-none focus-visible:border-primary/60",
            resolvedActiveCount > 0 ? "rounded-l-lg" : "rounded-lg",
          )}
        >
          <SlidersHorizontalIcon className="size-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
          <span>Filter</span>
          {resolvedActiveCount > 0 && (
            <span
              data-testid={`${testId}-badge`}
              className="inline-flex min-w-4 items-center justify-center rounded-full bg-primary px-1.5 py-px text-[10.5px] font-semibold text-primary-foreground tabular-nums"
            >
              {resolvedActiveCount}
            </span>
          )}
        </button>
        {resolvedActiveCount > 0 && (
          <button
            type="button"
            data-testid={`${testId}-clear-inline`}
            aria-label="Clear filters"
            title="Clear filters"
            onClick={() => clearAll?.()}
            className="mr-1 ml-0.5 grid size-5 shrink-0 cursor-pointer place-items-center rounded-md text-muted-foreground transition-colors hover:bg-foreground/10 hover:text-foreground"
          >
            <XIcon className="size-3" strokeWidth={2} aria-hidden="true" />
          </button>
        )}
      </div>

      {panelNode && (coords && typeof document !== "undefined" ? createPortal(panelNode, document.body) : panelNode)}
    </div>
  )
}

export function ListSortPopover({
  value,
  options,
  onChange,
  align = "right",
  testId = "list-sort-popover",
  defaultOpen = false,
}: {
  value: string
  options: readonly ListSelectOption[]
  onChange: (next: string) => void
  align?: "left" | "right"
  testId?: string
  defaultOpen?: boolean
}) {
  const [open, setOpen] = React.useState(defaultOpen)
  const [coords, setCoords] = React.useState<PopoverPlacement | null>(null)
  const rootRef = React.useRef<HTMLDivElement>(null)
  const triggerRef = React.useRef<HTMLButtonElement>(null)
  const panelRef = React.useRef<HTMLDivElement>(null)

  const openOrToggle = () => {
    setOpen((prev) => {
      const next = !prev
      if (next) {
        setCoords(computeFixedPopoverPos(triggerRef.current, 224, align))
      }
      return next
    })
  }

  React.useEffect(() => {
    if (!open) return
    const updatePos = () => {
      setCoords(computeFixedPopoverPos(triggerRef.current, 224, align))
    }
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node
      if (
        rootRef.current &&
        !rootRef.current.contains(target) &&
        (!panelRef.current || !panelRef.current.contains(target))
      ) {
        setOpen(false)
      }
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false)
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

  const activeOpt = options.find((o) => o.value === value)

  const panelNode = open ? (
    <div
      ref={panelRef}
      role="menu"
      aria-label="Sort options"
      data-testid={`${testId}-panel`}
      style={popoverFixedStyle(coords)}
      className={cn(
        "z-[70] flex max-h-[min(440px,calc(100vh-16px))] w-56 max-w-[calc(100vw-24px)] flex-col overflow-hidden rounded-xl border border-border-strong/85 bg-card shadow-xl",
        !coords && (align === "right" ? "absolute top-full right-0 mt-1.5" : "absolute top-full left-0 mt-1.5"),
      )}
    >
      <div className="flex shrink-0 items-center justify-between border-b border-border/80 px-3 py-2">
        <span className="text-[11.5px] font-semibold text-foreground">Sort</span>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-1.5">
      {options.map((opt) => {
        const active = opt.value === value
        return (
          <button
            key={opt.value}
            type="button"
            role="menuitemradio"
            aria-checked={active}
            data-testid={`${testId}-opt-${opt.value}`}
            onClick={() => {
              onChange(opt.value)
              setOpen(false)
            }}
            className={cn(
              "flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-[12.5px] transition-colors",
              active
                ? "bg-primary-soft/35 font-semibold text-foreground"
                : "font-medium text-foreground/85 hover:bg-muted/60 hover:text-foreground",
            )}
          >
            <span className="min-w-0 flex-1">{opt.label}</span>
            {active && <CheckIcon className="size-3.5 shrink-0 text-primary" strokeWidth={2.25} aria-hidden="true" />}
          </button>
        )
      })}
      </div>
    </div>
  ) : null

  return (
    <div ref={rootRef} className="relative inline-flex shrink-0" data-testid={testId}>
      <button
        ref={triggerRef}
        type="button"
        data-testid={`${testId}-trigger`}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Sort"
        title={activeOpt ? `Sorted by ${activeOpt.label}` : "Sort"}
        onClick={openOrToggle}
        className={cn(
          "inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 text-[12px] font-medium whitespace-nowrap shadow-2xs transition-colors outline-none focus-visible:border-primary/60",
          open
            ? "border-foreground/45 bg-foreground/[0.06] text-foreground"
            : "border-border-strong/80 bg-card text-foreground/85 hover:border-border-strong hover:bg-muted/50 hover:text-foreground",
        )}
      >
        <ArrowUpDownIcon className="size-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
        <span>Sort</span>
      </button>

      {panelNode && (coords && typeof document !== "undefined" ? createPortal(panelNode, document.body) : panelNode)}
    </div>
  )
}

export type ActiveFilterChip = {
  id: string
  label: string
  onRemove: () => void
}

export function ActiveFilterChips({
  chips,
  onClearAll,
  className,
  testId = "active-filter-chips",
}: {
  chips: readonly ActiveFilterChip[]
  onClearAll?: () => void
  className?: string
  testId?: string
}) {
  if (chips.length === 0) return null
  return (
    <div
      data-testid={testId}
      className={cn("flex flex-wrap items-center gap-1.5 pt-1", className)}
    >
      {chips.map((chip) => (
        <span
          key={chip.id}
          data-testid={`${testId}-chip-${chip.id}`}
          className="inline-flex max-w-full items-center gap-1 rounded-md border border-primary/25 bg-primary-soft/35 py-0.5 pr-1 pl-2 text-[11px] font-medium text-foreground"
        >
          <span className="truncate">{chip.label}</span>
          <button
            type="button"
            aria-label={`Remove ${chip.label} filter`}
            onClick={chip.onRemove}
            className="cursor-pointer rounded p-0.5 text-muted-foreground transition-colors hover:bg-foreground/10 hover:text-foreground"
          >
            <XIcon className="size-3" strokeWidth={2} aria-hidden="true" />
          </button>
        </span>
      ))}
      {onClearAll && chips.length > 1 && (
        <button
          type="button"
          data-testid={`${testId}-clear-all`}
          onClick={onClearAll}
          className="cursor-pointer rounded px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          Clear all
        </button>
      )}
    </div>
  )
}
