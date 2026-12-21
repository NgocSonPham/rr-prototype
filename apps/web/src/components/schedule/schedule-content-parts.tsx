"use client"

import * as React from "react"
import { createPortal } from "react-dom"
import { CheckIcon, PlusIcon, SlidersHorizontalIcon, XIcon } from "lucide-react"
import { cn } from "../../lib/utils"
import { PLATFORM_META, PlatformIcon } from "./platform-badge"
import { AssetImg } from "../content-os/shared"
import { DatePicker } from "../ui/date-time-picker"
import type { ContentItem } from "../../lib/content-os"

export const WEEKDAY_LABELS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const

export function formatMonthTitle(year: number, monthIndex: number): string {
  return new Intl.DateTimeFormat("en-US", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(year, monthIndex, 1)))
}

export function formatDateKey(date: Date): string {
  const y = date.getUTCFullYear()
  const m = String(date.getUTCMonth() + 1).padStart(2, "0")
  const d = String(date.getUTCDate()).padStart(2, "0")
  return `${y}-${m}-${d}`
}

export function formatDayHeading(dateKey: string): string {
  const [y, m, d] = dateKey.split("-").map(Number)
  if (!y || !m || !d) return dateKey
  return new Intl.DateTimeFormat("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(y, m - 1, d)))
}

export type ScheduleCalendarCell = {
  dateKey: string
  dayNumber: number
  inCurrentMonth: boolean
  isToday: boolean
}

export function buildScheduleMonthCells(
  year: number,
  monthIndex: number,
  todayKey: string,
): ScheduleCalendarCell[] {
  const firstOfMonth = new Date(Date.UTC(year, monthIndex, 1))
  const startOffset = (firstOfMonth.getUTCDay() + 6) % 7
  const cells: ScheduleCalendarCell[] = []
  for (let index = 0; index < 42; index += 1) {
    const date = new Date(Date.UTC(year, monthIndex, 1 - startOffset + index))
    const dateKey = formatDateKey(date)
    cells.push({
      dateKey,
      dayNumber: date.getUTCDate(),
      inCurrentMonth: date.getUTCMonth() === monthIndex,
      isToday: dateKey === todayKey,
    })
  }
  return cells
}

export function monthDateBounds(year: number, monthIndex: number): { start: string; end: string } {
  const start = formatDateKey(new Date(Date.UTC(year, monthIndex, 1)))
  const end = formatDateKey(new Date(Date.UTC(year, monthIndex + 1, 0)))
  return { start, end }
}

export type ScheduleFilterOption = {
  value: string
  label: string
  count?: number
  icon?: React.ReactNode
}

export type ScheduleFilterGroup = {
  id: string
  label: string
  values: readonly string[]
  options: readonly ScheduleFilterOption[]
}

function computePopoverPos(
  trigger: HTMLElement | null,
  panelWidth: number,
  align: "left" | "right",
): { top: number; left: number } | null {
  if (!trigger || typeof window === "undefined") return null
  const rect = trigger.getBoundingClientRect()
  const vw = window.innerWidth
  const effectiveW = Math.min(panelWidth, vw - 16)
  const rawLeft = align === "right" ? rect.right - effectiveW : rect.left
  const left = Math.max(8, Math.min(rawLeft, vw - effectiveW - 8))
  const top = Math.min(rect.bottom + 6, Math.max(8, window.innerHeight - 160))
  return { top, left }
}

export function ScheduleFilterPopover({
  groups,
  onChange,
  onReset,
  activeCount,
  align = "left",
  testId = "schedule-filter-popover",
  defaultOpen = false,
  activeSummaryTestId,
}: {
  groups: readonly ScheduleFilterGroup[]
  onChange: (groupId: string, nextValues: string[]) => void
  onReset?: () => void
  activeCount: number
  align?: "left" | "right"
  testId?: string
  defaultOpen?: boolean
  activeSummaryTestId?: string
}) {
  const [open, setOpen] = React.useState(defaultOpen)
  const [coords, setCoords] = React.useState<{ top: number; left: number } | null>(null)
  const rootRef = React.useRef<HTMLDivElement>(null)
  const triggerRef = React.useRef<HTMLButtonElement>(null)
  const panelRef = React.useRef<HTMLDivElement>(null)

  const openOrToggle = () => {
    setOpen((prev) => {
      const next = !prev
      if (next) setCoords(computePopoverPos(triggerRef.current, 340, align))
      return next
    })
  }

  React.useEffect(() => {
    if (!open) return
    const updatePos = () => setCoords(computePopoverPos(triggerRef.current, 340, align))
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
      aria-label="Schedule filters"
      data-testid={`${testId}-panel`}
      style={coords ? { position: "fixed", top: coords.top, left: coords.left } : undefined}
      className={cn(
        "z-[70] flex max-h-[70vh] w-[340px] max-w-[calc(100vw-16px)] flex-col overflow-hidden rounded-xl border border-border-strong/85 bg-card shadow-xl",
        !coords &&
          (align === "right"
            ? "absolute top-full right-0 mt-1.5"
            : "absolute top-full left-0 mt-1.5"),
      )}
    >
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain p-3">
        {groups.map((group) => (
          <div key={group.id} data-testid={`${testId}-group-${group.id}`} className="space-y-1.5">
            <div className="px-1 text-[10.5px] font-semibold tracking-wider text-muted-foreground uppercase">
              {group.label}
            </div>
            <div className="flex flex-col gap-1">
              {group.options.map((option) => {
                const selected = group.values.includes(option.value)
                return (
                  <button
                    key={option.value}
                    type="button"
                    role="checkbox"
                    aria-checked={selected}
                    data-testid={`${testId}-opt-${group.id}-${option.value}`}
                    onClick={() => {
                      const next = selected
                        ? group.values.filter((value) => value !== option.value)
                        : [...group.values, option.value]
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
                      {option.icon ? (
                        <span className="grid size-4 shrink-0 place-items-center">{option.icon}</span>
                      ) : null}
                      <span
                        className={cn(
                          "truncate text-[12.5px]",
                          selected ? "font-semibold text-foreground" : "font-medium text-foreground/90",
                        )}
                      >
                        {option.label}
                      </span>
                    </span>
                    {typeof option.count === "number" ? (
                      <span className="shrink-0 rounded-full bg-muted px-1.5 py-px font-mono text-[10.5px] font-medium text-muted-foreground tabular-nums">
                        {option.count}
                      </span>
                    ) : null}
                  </button>
                )
              })}
            </div>
          </div>
        ))}
      </div>
      <div className="flex shrink-0 items-center justify-between gap-2 border-t border-border/80 bg-muted/25 px-3 py-2">
        <button
          type="button"
          data-testid={`${testId}-reset`}
          disabled={activeCount === 0}
          onClick={() => onReset?.()}
          className="cursor-pointer rounded-md px-2 py-1 text-[11.5px] font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:cursor-not-allowed disabled:opacity-45"
        >
          Reset all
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

  const activeSummary = groups.flatMap((group) =>
    group.options
      .filter((option) => group.values.includes(option.value))
      .map((option) => `${group.label}: ${option.label}`),
  )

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
          className="inline-flex h-full cursor-pointer items-center gap-1.5 rounded-l-lg px-2.5 text-[12px] font-medium whitespace-nowrap outline-none focus-visible:border-primary/60"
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
            title={`Clear filters: ${activeSummary.join(", ")}`}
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
      {activeCount > 0 && activeSummaryTestId ? (
        <span data-testid={activeSummaryTestId} className="sr-only">
          {activeSummary.join(", ")}
        </span>
      ) : null}

      {panelNode &&
        (coords && typeof document !== "undefined" ? createPortal(panelNode, document.body) : panelNode)}
    </div>
  )
}

export function ScheduleCalendarGrid({
  cells,
  items,
  onOpenItem,
  onAddDate,
  testId = "schedule-calendar-grid",
}: {
  cells: readonly ScheduleCalendarCell[]
  items: readonly ContentItem[]
  onOpenItem: (itemId: string) => void
  onAddDate: (dateKey: string) => void
  testId?: string
}) {
  const eventsByDate = React.useMemo(() => {
    const map = new Map<string, ContentItem[]>()
    for (const item of items) {
      if (!item.scheduledDate) continue
      const list = map.get(item.scheduledDate)
      if (list) list.push(item)
      else map.set(item.scheduledDate, [item])
    }
    for (const list of map.values()) {
      list.sort((a, b) => {
        const timeDiff = (a.scheduledTime ?? "99:99").localeCompare(b.scheduledTime ?? "99:99")
        return timeDiff !== 0 ? timeDiff : a.title.localeCompare(b.title)
      })
    }
    return map
  }, [items])

  return (
    <div
      data-testid={testId}
      className="grid min-h-0 flex-1 grid-cols-7 divide-x divide-y divide-border/70 lg:overflow-y-auto"
    >
      {cells.map((cell) => {
        const events = eventsByDate.get(cell.dateKey) ?? []
        const shown = events.slice(0, 3)
        const overflow = Math.max(0, events.length - shown.length)
        return (
          <div
            key={cell.dateKey}
            data-testid={`calendar-day-${cell.dateKey}`}
            className={cn(
              "group relative flex min-h-[64px] flex-col gap-1 p-1.5 transition-colors md:min-h-[112px] md:p-2",
              !cell.inCurrentMonth && "bg-muted/25 text-muted-foreground/65",
              cell.inCurrentMonth && "hover:bg-muted/30",
            )}
          >
            <div className="flex items-center justify-between gap-1">
              <span
                className={cn(
                  "inline-flex size-6 shrink-0 items-center justify-center rounded-full text-[12px] font-medium tabular-nums",
                  cell.isToday
                    ? "bg-primary font-semibold text-primary-foreground"
                    : cell.inCurrentMonth
                      ? "text-foreground"
                      : "text-muted-foreground/70",
                )}
              >
                {cell.dayNumber}
              </span>
              <button
                type="button"
                data-testid={`calendar-add-${cell.dateKey}`}
                aria-label={`Add post on ${cell.dateKey}`}
                onClick={(event) => {
                  event.stopPropagation()
                  onAddDate(cell.dateKey)
                }}
                className="inline-flex h-6 cursor-pointer items-center gap-0.5 rounded-md border border-border-strong/70 bg-card px-1.5 max-sm:absolute max-sm:inset-x-0 max-sm:top-1 max-sm:justify-center max-sm:px-0 text-[10.5px] font-medium text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 focus:opacity-100 hover:text-foreground"
              >
                <PlusIcon className="size-2.5" strokeWidth={2} aria-hidden="true" />
                Add
              </button>
            </div>

            <div className="flex flex-col gap-1">
              {shown.map((item) => {
                const meta = PLATFORM_META[item.platform]
                return (
                  <button
                    key={item.id}
                    type="button"
                    data-testid={`calendar-event-${item.id}`} aria-label={item.title+" "+item.scheduledTime}
                    onClick={(event) => {
                      event.stopPropagation()
                      onOpenItem(item.id)
                    }}
                    className={cn(
                      "flex w-full cursor-pointer items-center gap-1 overflow-hidden rounded border px-1.5 max-sm:justify-center max-sm:[&>span:last-child]:hidden py-0.5 text-left text-[11px] leading-tight transition-colors",
                      meta.tintBg,
                      meta.tintBorder,
                      "text-foreground hover:brightness-95",
                    )}
                  >
                    <PlatformIcon platform={item.platform} size={11} />
                    {item.scheduledTime ? (
                      <span className="hidden shrink-0 font-mono text-[10px] text-muted-foreground tabular-nums sm:inline">
                        {item.scheduledTime}
                      </span>
                    ) : null}
                    <span className="truncate font-medium">{item.title}</span>
                  </button>
                )
              })}
              {overflow > 0 ? (
                <span className="px-1 text-[10.5px] font-medium text-muted-foreground">
                  +{overflow} more
                </span>
              ) : null}
            </div>
          </div>
        )
      })}
    </div>
  )
}

function NoDateRow({
  item,
  onAssign,
  onOpenItem,
}: {
  item: ContentItem
  onAssign: (itemId: string, date: string) => void
  onOpenItem: (itemId: string) => void
}) {
  const [date, setDate] = React.useState(item.scheduledDate ?? "2026-12-22")
  return (
    <li
      data-testid={`no-date-row-${item.id}`}
      className="space-y-2 rounded-xl border border-border/75 bg-card p-2.5"
    >
      <div className="flex items-start gap-2">
        {item.mediaUrl ? (
          <div className="size-10 shrink-0 overflow-hidden rounded-md border border-border/60 bg-muted">
            <AssetImg src={item.mediaUrl} alt={item.title} className="size-full object-cover" />
          </div>
        ) : null}
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 text-[10.5px] text-muted-foreground">
            <PlatformIcon platform={item.platform} size={11} />
            <span>{PLATFORM_META[item.platform].shortLabel}</span>
            <span aria-hidden="true">·</span>
            <span>{item.projectName}</span>
          </div>
          <button
            type="button"
            data-testid={`no-date-open-${item.id}`}
            onClick={() => onOpenItem(item.id)}
            className="mt-0.5 line-clamp-2 cursor-pointer text-left text-[12px] font-semibold text-foreground hover:underline"
          >
            {item.title}
          </button>
        </div>
      </div>
      <div className="flex items-center gap-1.5">
        <DatePicker
          value={date}
          onChange={setDate}
          ariaLabel={`Assign date for ${item.title}`}
          testId={`no-date-date-${item.id}`}
          size="sm"
          className="min-w-0 flex-1"
        />
        <button
          type="button"
          data-testid={`no-date-assign-${item.id}`}
          onClick={() => onAssign(item.id, date || "2026-12-22")}
          className="inline-flex h-8 shrink-0 cursor-pointer items-center rounded-lg bg-foreground px-2.5 text-[11.5px] font-semibold text-background hover:opacity-90"
        >
          Assign
        </button>
      </div>
    </li>
  )
}

export function NoDateDrawer({
  open,
  items,
  onClose,
  onAssign,
  onOpenItem,
  testId = "schedule-no-date-drawer",
}: {
  open: boolean
  items: readonly ContentItem[]
  onClose: () => void
  onAssign: (itemId: string, date: string) => void
  onOpenItem: (itemId: string) => void
  testId?: string
}) {
  if (!open) return null
  const drawer = (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/30"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <aside
        data-testid={testId}
        className="flex h-full w-full max-w-sm flex-col overflow-hidden border-l border-border-strong/75 bg-white shadow-2xl"
      >
        <div className="flex h-12 shrink-0 items-center justify-between border-b border-border/75 bg-card px-4">
          <h2 className="text-[14px] font-semibold text-foreground">Unscheduled ({items.length})</h2>
          <button
            type="button"
            aria-label="Close no date drawer"
            onClick={onClose}
            className="grid size-7 cursor-pointer place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <XIcon className="size-4" strokeWidth={1.8} aria-hidden="true" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto bg-zinc-50/60 p-3">
          {items.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border-strong/60 bg-card px-4 py-8 text-center text-[12.5px] text-muted-foreground">
              Every post has a date.
            </div>
          ) : (
            <ul className="space-y-2.5">
              {items.map((item) => (
                <NoDateRow
                  key={item.id}
                  item={item}
                  onAssign={onAssign}
                  onOpenItem={onOpenItem}
                />
              ))}
            </ul>
          )}
        </div>
      </aside>
    </div>
  )
  return typeof document !== "undefined" ? createPortal(drawer, document.body) : drawer
}

