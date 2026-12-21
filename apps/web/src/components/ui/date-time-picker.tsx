"use client"

import * as React from "react"
import { createPortal } from "react-dom"
import {
  CalendarIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  ClockIcon,
  XIcon,
} from "lucide-react"
import { cn } from "../../lib/utils"

/* -------------------------------------------------------------------------- */
/* Pure date helpers (YYYY-MM-DD, Monday-first calendar)                      */
/* -------------------------------------------------------------------------- */

export type ParsedIsoDate = {
  year: number
  /** 0-based month index (0 = January, 11 = December). */
  month: number
  day: number
  iso: string
}

export type CalendarDayCell = {
  dateKey: string
  dayNumber: number
  inCurrentMonth: boolean
  /** Monday-first column index (0 = Monday, 6 = Sunday). */
  weekday: number
}

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const

export const WEEKDAY_HEADERS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const

export function formatIsoDate(year: number, monthIndex: number, day: number): string {
  return `${String(year).padStart(4, "0")}-${String(monthIndex + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`
}

/** Strictly parse a real calendar date in YYYY-MM-DD form (rejects 2025-02-29). */
export function parseIsoDate(value: string): ParsedIsoDate | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim())
  if (!match) return null
  const year = Number(match[1])
  const month = Number(match[2]) - 1
  const day = Number(match[3])
  if (month < 0 || month > 11 || day < 1 || day > 31) return null
  const date = new Date(Date.UTC(year, month, day))
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month ||
    date.getUTCDate() !== day
  ) {
    return null
  }
  return { year, month, day, iso: formatIsoDate(year, month, day) }
}

/** Local calendar day as YYYY-MM-DD. */
export function todayIso(now: Date = new Date()): string {
  return formatIsoDate(now.getFullYear(), now.getMonth(), now.getDate())
}

export function addDaysIso(isoDate: string, days: number): string {
  const parsed = parseIsoDate(isoDate)
  if (!parsed) return ""
  const date = new Date(Date.UTC(parsed.year, parsed.month, parsed.day + days))
  return formatIsoDate(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate())
}

export function tomorrowIso(now: Date = new Date()): string {
  return addDaysIso(todayIso(now), 1)
}

/** "Dec 21, 2026" (UTC-safe display of a YYYY-MM-DD key). */
export function formatDateDisplay(value: string): string {
  const parsed = parseIsoDate(value)
  if (!parsed) return ""
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(parsed.year, parsed.month, parsed.day)))
}

/** "December 2026". */
export function formatMonthTitle(year: number, monthIndex: number): string {
  const safeMonth = ((monthIndex % 12) + 12) % 12
  return `${MONTH_NAMES[safeMonth]} ${year}`
}

/** 42 Monday-first calendar cells covering the requested month. */
export function buildMonthGrid(year: number, monthIndex: number): CalendarDayCell[] {
  const firstOfMonth = new Date(Date.UTC(year, monthIndex, 1))
  const startOffset = (firstOfMonth.getUTCDay() + 6) % 7
  const cells: CalendarDayCell[] = []
  for (let index = 0; index < 42; index += 1) {
    const date = new Date(Date.UTC(year, monthIndex, 1 - startOffset + index))
    cells.push({
      dateKey: formatIsoDate(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()),
      dayNumber: date.getUTCDate(),
      inCurrentMonth: date.getUTCMonth() === monthIndex && date.getUTCFullYear() === year,
      weekday: (date.getUTCDay() + 6) % 7,
    })
  }
  return cells
}

/* -------------------------------------------------------------------------- */
/* Pure time helpers (HH:mm)                                                  */
/* -------------------------------------------------------------------------- */

export const QUICK_TIME_OPTIONS = ["08:00", "09:30", "11:00", "14:00", "18:00", "20:30"] as const

/** Accept "9:45" or "09:45" and return strict HH:mm, or null when invalid. */
export function normalizeTimeValue(input: string): string | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(input.trim())
  if (!match) return null
  const hour = Number(match[1])
  const minute = Number(match[2])
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return null
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`
}

export function generateTimeOptions(stepMinutes: 15 | 30 = 30): string[] {
  const options: string[] = []
  for (let minutes = 0; minutes < 24 * 60; minutes += stepMinutes) {
    const hour = Math.floor(minutes / 60)
    const minute = minutes % 60
    options.push(`${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`)
  }
  return options
}

/** Split a local datetime string (YYYY-MM-DDTHH:mm) into date and time parts. */
export function splitLocalDateTime(value: string): { date: string; time: string } {
  const match = /^(\d{4}-\d{2}-\d{2})[T ](\d{1,2}:\d{2})/.exec(value.trim())
  if (!match) {
    const dateOnly = parseIsoDate(value.trim())
    return dateOnly ? { date: dateOnly.iso, time: "" } : { date: "", time: "" }
  }
  const parsedDate = parseIsoDate(match[1] ?? "")
  const normalizedTime = normalizeTimeValue(match[2] ?? "")
  if (!parsedDate) return { date: "", time: "" }
  return { date: parsedDate.iso, time: normalizedTime ?? "" }
}

/** Combine date + time into a local datetime string (YYYY-MM-DDTHH:mm). */
export function combineLocalDateTime(date: string, time: string): string {
  const parsedDate = parseIsoDate(date)
  if (!parsedDate) return ""
  const normalizedTime = normalizeTimeValue(time) ?? "00:00"
  return `${parsedDate.iso}T${normalizedTime}`
}

/* -------------------------------------------------------------------------- */
/* Portaled popover geometry                                                  */
/* -------------------------------------------------------------------------- */

export type PickerTriggerRect = {
  top: number
  bottom: number
  left: number
  right: number
}

export type PickerViewport = {
  width: number
  height: number
}

export type PickerPopoverPosition = {
  left: number
  top?: number
  bottom?: number
  placement: "top" | "bottom"
}

export function computePickerPopoverPosition(
  triggerRect: PickerTriggerRect,
  popoverWidth: number,
  viewport: PickerViewport,
): PickerPopoverPosition {
  const gutter = 12
  const gap = 6
  const availableBelow = viewport.height - triggerRect.bottom - gutter
  const availableAbove = triggerRect.top - gutter
  const anchorAbove = availableBelow < 300 && availableAbove > availableBelow
  const maxLeft = Math.max(gutter, viewport.width - popoverWidth - gutter)
  const left = Math.max(gutter, Math.min(triggerRect.left, maxLeft))
  if (anchorAbove) {
    return {
      left,
      bottom: viewport.height - triggerRect.top + gap,
      placement: "top",
    }
  }
  return {
    left,
    top: triggerRect.bottom + gap,
    placement: "bottom",
  }
}

function computeFixedPickerPosition(
  trigger: HTMLElement | null,
  popoverWidth: number,
): PickerPopoverPosition | null {
  if (!trigger || typeof window === "undefined") return null
  return computePickerPopoverPosition(
    trigger.getBoundingClientRect(),
    popoverWidth,
    { width: window.innerWidth, height: window.innerHeight },
  )
}

function pickerPanelStyle(coords: PickerPopoverPosition | null): React.CSSProperties | undefined {
  if (!coords) return undefined
  return {
    position: "fixed",
    left: coords.left,
    ...(coords.top !== undefined ? { top: coords.top } : { bottom: coords.bottom }),
  }
}

/** Close on Escape or pointer/mouse down outside both the trigger root and the portaled panel. */
function usePickerDismiss(
  open: boolean,
  onClose: () => void,
  rootRef: React.RefObject<HTMLDivElement | null>,
  panelRef: React.RefObject<HTMLDivElement | null>,
) {
  React.useEffect(() => {
    if (!open) return
    const onPointerDown = (event: MouseEvent | PointerEvent) => {
      const target = event.target as Node
      if (
        rootRef.current &&
        !rootRef.current.contains(target) &&
        (!panelRef.current || !panelRef.current.contains(target))
      ) {
        onClose()
      }
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault()
        event.stopPropagation()
        onClose()
      }
    }
    document.addEventListener("mousedown", onPointerDown)
    document.addEventListener("pointerdown", onPointerDown)
    document.addEventListener("keydown", onKeyDown)
    return () => {
      document.removeEventListener("mousedown", onPointerDown)
      document.removeEventListener("pointerdown", onPointerDown)
      document.removeEventListener("keydown", onKeyDown)
    }
  }, [open, onClose, rootRef, panelRef])
}

function usePickerPosition(
  open: boolean,
  triggerRef: React.RefObject<HTMLButtonElement | null>,
  popoverWidth: number,
  align: "left" | "right" = "left",
) {
  const [coords, setCoords] = React.useState<PickerPopoverPosition | null>(null)

  const update = React.useCallback(() => {
    const trigger = triggerRef.current
    if (!trigger || typeof window === "undefined") return
    const rect = trigger.getBoundingClientRect()
    const effectiveLeft = align === "right" ? rect.right - popoverWidth : rect.left
    setCoords(
      computePickerPopoverPosition(
        {
          top: rect.top,
          bottom: rect.bottom,
          left: effectiveLeft,
          right: rect.right,
        },
        popoverWidth,
        { width: window.innerWidth, height: window.innerHeight },
      ),
    )
  }, [triggerRef, popoverWidth, align])

  React.useEffect(() => {
    if (!open || typeof window === "undefined") return
    update()
    window.addEventListener("resize", update)
    window.addEventListener("scroll", update, true)
    return () => {
      window.removeEventListener("resize", update)
      window.removeEventListener("scroll", update, true)
    }
  }, [open, update])

  return { coords, setCoords, update }
}

const DATE_POPOVER_WIDTH = 296
const TIME_POPOVER_WIDTH = 260

/* -------------------------------------------------------------------------- */
/* DatePicker                                                                 */
/* -------------------------------------------------------------------------- */

export type DatePickerProps = {
  value: string
  onChange: (isoDate: string) => void
  placeholder?: string
  ariaLabel?: string
  allowClear?: boolean
  disabled?: boolean
  minDate?: string
  maxDate?: string
  size?: "sm" | "md"
  className?: string
  testId?: string
  id?: string
  /** Optional initial open state (primarily for SSR / snapshot tests). */
  defaultOpen?: boolean
}

export function DatePicker({
  value,
  onChange,
  placeholder = "Select date",
  ariaLabel,
  allowClear = false,
  disabled = false,
  minDate,
  maxDate,
  size = "md",
  className,
  testId,
  id,
  defaultOpen = false,
}: DatePickerProps) {
  const [open, setOpen] = React.useState(defaultOpen)
  const rootRef = React.useRef<HTMLDivElement>(null)
  const triggerRef = React.useRef<HTMLButtonElement>(null)
  const panelRef = React.useRef<HTMLDivElement>(null)
  const { coords, setCoords } = usePickerPosition(open, triggerRef, DATE_POPOVER_WIDTH)

  const parsedValue = parseIsoDate(value)
  const today = todayIso()
  const todayAnchor = parseIsoDate(today) ?? { year: 2026, month: 11, day: 1 }
  const viewBase = parsedValue?.iso ?? ""
  const [viewOverride, setViewOverride] = React.useState<{
    base: string
    year: number
    month: number
  } | null>(null)
  const viewYear =
    viewOverride && viewOverride.base === viewBase
      ? viewOverride.year
      : (parsedValue?.year ?? todayAnchor.year)
  const viewMonth =
    viewOverride && viewOverride.base === viewBase
      ? viewOverride.month
      : (parsedValue?.month ?? todayAnchor.month)

  const close = React.useCallback(() => setOpen(false), [])
  usePickerDismiss(open, close, rootRef, panelRef)

  const openOrToggle = () => {
    if (disabled) return
    if (!open) {
      setViewOverride(null)
      setCoords(computeFixedPickerPosition(triggerRef.current, DATE_POPOVER_WIDTH))
    }
    setOpen((prev) => !prev)
  }

  const moveMonth = (delta: number) => {
    const total = viewYear * 12 + viewMonth + delta
    setViewOverride({
      base: viewBase,
      year: Math.floor(total / 12),
      month: ((total % 12) + 12) % 12,
    })
  }

  const choose = (iso: string) => {
    onChange(iso)
    setOpen(false)
  }

  const cells = buildMonthGrid(viewYear, viewMonth)
  const displayValue = parsedValue ? formatDateDisplay(parsedValue.iso) : ""
  const sizeClass = size === "sm" ? "h-8 text-[12px]" : "h-9 text-[13px]"

  const panelNode = open ? (
    <div
      ref={panelRef}
      role="dialog"
      aria-label="Choose date"
      data-testid={testId ? `${testId}-panel` : undefined}
      data-rr-picker-popover="true"
      style={pickerPanelStyle(coords)}
      className={cn(
        "z-[80] w-[296px] max-w-[calc(100vw-24px)] overflow-y-auto rounded-xl border border-border-strong/85 bg-card p-3 shadow-xl",
        !coords && "absolute top-full left-0 mt-1.5",
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          aria-label="Previous month"
          data-testid={testId ? `${testId}-prev-month` : undefined}
          onClick={() => moveMonth(-1)}
          className="grid size-7 cursor-pointer place-items-center rounded-md border border-border/80 bg-card text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        >
          <ChevronLeftIcon className="size-3.5" strokeWidth={2} aria-hidden="true" />
        </button>
        <div
          data-testid={testId ? `${testId}-month-label` : undefined}
          className="text-[12.5px] font-semibold text-foreground"
        >
          {formatMonthTitle(viewYear, viewMonth)}
        </div>
        <button
          type="button"
          aria-label="Next month"
          data-testid={testId ? `${testId}-next-month` : undefined}
          onClick={() => moveMonth(1)}
          className="grid size-7 cursor-pointer place-items-center rounded-md border border-border/80 bg-card text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        >
          <ChevronRightIcon className="size-3.5" strokeWidth={2} aria-hidden="true" />
        </button>
      </div>

      <div className="mt-2.5 grid grid-cols-7 gap-1" aria-hidden="true">
        {WEEKDAY_HEADERS.map((weekday) => (
          <span
            key={weekday}
            className="grid h-6 place-items-center text-[10.5px] font-semibold tracking-wide text-muted-foreground uppercase"
          >
            {weekday}
          </span>
        ))}
      </div>

      <div className="mt-0.5 grid grid-cols-7 gap-1" role="grid" aria-label="Calendar days">
        {cells.map((cell) => {
          const selected = parsedValue?.iso === cell.dateKey
          const isToday = cell.dateKey === today
          const outOfBounds =
            (Boolean(minDate) && cell.dateKey < (minDate ?? "")) ||
            (Boolean(maxDate) && cell.dateKey > (maxDate ?? ""))
          return (
            <button
              key={cell.dateKey}
              type="button"
              aria-label={formatDateDisplay(cell.dateKey)}
              aria-pressed={selected}
              data-testid={testId ? `${testId}-day-${cell.dateKey}` : undefined}
              disabled={outOfBounds}
              onClick={() => choose(cell.dateKey)}
              className={cn(
                "grid h-8 w-full cursor-pointer place-items-center rounded-lg text-[12.5px] transition-colors outline-none focus-visible:ring-2 focus-visible:ring-primary/40",
                selected
                  ? "bg-primary text-primary-foreground font-semibold hover:bg-primary"
                  : isToday
                    ? "ring-1 ring-primary/50 text-primary font-semibold hover:bg-muted"
                    : cell.inCurrentMonth
                      ? "font-medium text-foreground/85 hover:bg-muted"
                      : "font-medium text-muted-foreground/45 hover:bg-muted",
                outOfBounds && "cursor-not-allowed opacity-35 hover:bg-transparent",
              )}
            >
              {cell.dayNumber}
            </button>
          )
        })}
      </div>

      <div className="mt-2.5 flex items-center justify-between gap-1.5 border-t border-border/80 pt-2.5">
        <div className="flex items-center gap-1">
          <button
            type="button"
            data-testid={testId ? `${testId}-today` : undefined}
            onClick={() => choose(today)}
            className="h-7 cursor-pointer rounded-md px-2 text-[11.5px] font-medium text-foreground/85 transition-colors hover:bg-muted hover:text-foreground"
          >
            Today
          </button>
          <button
            type="button"
            data-testid={testId ? `${testId}-tomorrow` : undefined}
            onClick={() => choose(tomorrowIso())}
            className="h-7 cursor-pointer rounded-md px-2 text-[11.5px] font-medium text-foreground/85 transition-colors hover:bg-muted hover:text-foreground"
          >
            Tomorrow
          </button>
        </div>
        {allowClear && (
          <button
            type="button"
            data-testid={testId ? `${testId}-clear-footer` : undefined}
            onClick={() => choose("")}
            className="h-7 cursor-pointer rounded-md px-2 text-[11.5px] font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            Clear
          </button>
        )}
      </div>
    </div>
  ) : null

  return (
    <div
      ref={rootRef}
      data-testid={testId}
      className={cn(
        "relative inline-flex shrink-0 items-center rounded-lg border border-border-strong/80 bg-card shadow-2xs transition-colors",
        open && "border-primary/60",
        disabled && "opacity-55",
        sizeClass,
        className,
      )}
    >
      <button
        ref={triggerRef}
        id={id}
        type="button"
        data-testid={testId ? `${testId}-trigger` : undefined}
        aria-label={ariaLabel ?? "Select date"}
        aria-haspopup="dialog"
        aria-expanded={open}
        disabled={disabled}
        onClick={openOrToggle}
        className="inline-flex h-full min-w-0 flex-1 cursor-pointer items-center gap-1.5 rounded-lg bg-transparent px-2.5 text-left outline-none focus-visible:border-primary/60 disabled:cursor-not-allowed"
      >
        <CalendarIcon
          className="size-3.5 shrink-0 text-muted-foreground"
          strokeWidth={1.75}
          aria-hidden="true"
        />
        <span
          className={cn(
            "min-w-0 flex-1 truncate",
            displayValue ? "font-medium text-foreground" : "text-muted-foreground",
          )}
        >
          {displayValue || placeholder}
        </span>
      </button>
      {allowClear && parsedValue && !disabled && (
        <button
          type="button"
          data-testid={testId ? `${testId}-clear` : undefined}
          aria-label="Clear date"
          onClick={() => choose("")}
          className="mr-1 grid size-5 shrink-0 cursor-pointer place-items-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        >
          <XIcon className="size-3" strokeWidth={2} aria-hidden="true" />
        </button>
      )}
      {panelNode &&
        (coords && typeof document !== "undefined" ? createPortal(panelNode, document.body) : panelNode)}
    </div>
  )
}

/* -------------------------------------------------------------------------- */
/* TimePicker                                                                 */
/* -------------------------------------------------------------------------- */

export type TimePickerProps = {
  value: string
  onChange: (hhmm: string) => void
  placeholder?: string
  ariaLabel?: string
  stepMinutes?: 15 | 30
  disabled?: boolean
  size?: "sm" | "md"
  className?: string
  testId?: string
  id?: string
  /** Optional initial open state (primarily for SSR / snapshot tests). */
  defaultOpen?: boolean
}

export function TimePicker({
  value,
  onChange,
  placeholder = "Select time",
  ariaLabel,
  stepMinutes = 30,
  disabled = false,
  size = "md",
  className,
  testId,
  id,
  defaultOpen = false,
}: TimePickerProps) {
  const [open, setOpen] = React.useState(defaultOpen)
  const normalized = normalizeTimeValue(value)
  const typedBase = normalized ?? ""
  const [typedDraft, setTypedDraft] = React.useState<{ base: string; text: string } | null>(null)
  const typed = typedDraft && typedDraft.base === typedBase ? typedDraft.text : typedBase
  const rootRef = React.useRef<HTMLDivElement>(null)
  const triggerRef = React.useRef<HTMLButtonElement>(null)
  const panelRef = React.useRef<HTMLDivElement>(null)
  const listRef = React.useRef<HTMLDivElement>(null)
  const { coords, setCoords } = usePickerPosition(open, triggerRef, TIME_POPOVER_WIDTH)

  React.useEffect(() => {
    if (!open) return
    const list = listRef.current
    if (!list || !normalized) return
    const selected = list.querySelector<HTMLElement>(`[data-time="${normalized}"]`)
    selected?.scrollIntoView?.({ block: "center" })
  }, [open, normalized])

  const close = React.useCallback(() => setOpen(false), [])
  usePickerDismiss(open, close, rootRef, panelRef)

  const openOrToggle = () => {
    if (disabled) return
    if (!open) {
      setTypedDraft(null)
      setCoords(computeFixedPickerPosition(triggerRef.current, TIME_POPOVER_WIDTH))
    }
    setOpen((prev) => !prev)
  }

  const choose = (time: string) => {
    onChange(time)
    setTypedDraft(null)
    setOpen(false)
  }

  const options = React.useMemo(() => {
    const base = generateTimeOptions(stepMinutes)
    if (normalized && !base.includes(normalized)) {
      return [...base, normalized].sort()
    }
    return base
  }, [stepMinutes, normalized])

  const handleTypedChange = (raw: string) => {
    setTypedDraft({ base: typedBase, text: raw })
    const parsed = normalizeTimeValue(raw)
    if (parsed) onChange(parsed)
  }

  const sizeClass = size === "sm" ? "h-8 text-[12px]" : "h-9 text-[13px]"

  const panelNode = open ? (
    <div
      ref={panelRef}
      role="dialog"
      aria-label="Choose time"
      data-testid={testId ? `${testId}-panel` : undefined}
      data-rr-picker-popover="true"
      style={pickerPanelStyle(coords)}
      className={cn(
        "z-[80] flex max-h-[260px] w-[260px] max-w-[calc(100vw-24px)] flex-col overflow-hidden rounded-xl border border-border-strong/85 bg-card shadow-xl",
        !coords && "absolute top-full left-0 mt-1.5",
      )}
    >
      <div className="shrink-0 space-y-1.5 border-b border-border/80 p-2.5">
        <div className="flex flex-wrap gap-1">
          {QUICK_TIME_OPTIONS.map((time) => {
            const active = normalized === time
            return (
              <button
                key={time}
                type="button"
                data-testid={testId ? `${testId}-quick-${time.replace(":", "")}` : undefined}
                onClick={() => choose(time)}
                className={cn(
                  "h-6 cursor-pointer rounded-md border px-1.5 font-mono text-[10.5px] font-medium transition-colors",
                  active
                    ? "border-primary/30 bg-primary-soft text-primary font-semibold"
                    : "border-border/80 bg-background text-foreground/80 hover:border-border-strong hover:text-foreground",
                )}
              >
                {time}
              </button>
            )
          })}
        </div>
        <div className="flex items-center gap-1.5">
          <input
            type="text"
            inputMode="numeric"
            aria-label="Type time in HH:mm format"
            data-testid={testId ? `${testId}-entry` : undefined}
            value={typed}
            disabled={disabled}
            onChange={(event) => handleTypedChange(event.target.value)}
            onBlur={() => {
              if (!normalizeTimeValue(typed)) setTypedDraft(null)
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault()
                const parsed = normalizeTimeValue(typed)
                if (parsed) choose(parsed)
              }
            }}
            placeholder="HH:mm"
            className="h-7 w-[72px] rounded-md border border-border-strong/80 bg-background px-2 font-mono text-[11.5px] text-foreground outline-none placeholder:text-muted-foreground focus:border-primary/60"
          />
          <span className="text-[10.5px] text-muted-foreground">Type exact HH:mm</span>
        </div>
      </div>

      <div
        ref={listRef}
        role="listbox"
        aria-label="Time options"
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-1.5 [scrollbar-width:thin]"
      >
        {options.map((time) => {
          const active = normalized === time
          return (
            <button
              key={time}
              type="button"
              role="option"
              aria-selected={active}
              data-time={time}
              data-testid={testId ? `${testId}-opt-${time.replace(":", "")}` : undefined}
              onClick={() => choose(time)}
              className={cn(
                "flex h-7 w-full cursor-pointer items-center rounded-md px-2.5 font-mono text-[12px] transition-colors",
                active
                  ? "bg-primary-soft text-primary font-semibold"
                  : "font-medium text-foreground/85 hover:bg-muted/60",
              )}
            >
              {time}
            </button>
          )
        })}
      </div>
    </div>
  ) : null

  return (
    <div
      ref={rootRef}
      data-testid={testId}
      className={cn(
        "relative inline-flex shrink-0 items-center rounded-lg border border-border-strong/80 bg-card shadow-2xs transition-colors",
        open && "border-primary/60",
        disabled && "opacity-55",
        sizeClass,
        className,
      )}
    >
      <button
        ref={triggerRef}
        id={id}
        type="button"
        data-testid={testId ? `${testId}-trigger` : undefined}
        aria-label={ariaLabel ?? "Select time"}
        aria-haspopup="dialog"
        aria-expanded={open}
        disabled={disabled}
        onClick={openOrToggle}
        className="inline-flex h-full min-w-0 flex-1 cursor-pointer items-center gap-1.5 rounded-lg bg-transparent px-2.5 text-left outline-none focus-visible:border-primary/60 disabled:cursor-not-allowed"
      >
        <ClockIcon
          className="size-3.5 shrink-0 text-muted-foreground"
          strokeWidth={1.75}
          aria-hidden="true"
        />
        <span
          className={cn(
            "min-w-0 flex-1 truncate font-mono tabular-nums",
            normalized ? "font-medium text-foreground" : "font-sans text-muted-foreground",
          )}
        >
          {normalized ?? placeholder}
        </span>
      </button>
      {panelNode &&
        (coords && typeof document !== "undefined" ? createPortal(panelNode, document.body) : panelNode)}
    </div>
  )
}

/* -------------------------------------------------------------------------- */
/* DateTimePicker                                                             */
/* -------------------------------------------------------------------------- */

type DateTimePickerBaseProps = {
  placeholder?: string
  ariaLabel?: string
  allowClear?: boolean
  disabled?: boolean
  minDate?: string
  maxDate?: string
  size?: "sm" | "md"
  stepMinutes?: 15 | 30
  className?: string
  testId?: string
  id?: string
  defaultOpen?: boolean
}

export type DateTimePickerPairedProps = DateTimePickerBaseProps & {
  date: string
  time: string
  onDateChange: (date: string) => void
  onTimeChange: (time: string) => void
  value?: never
  onChange?: never
}

export type DateTimePickerValueProps = DateTimePickerBaseProps & {
  /** Local datetime string in YYYY-MM-DDTHH:mm format. */
  value: string
  onChange: (isoDateTime: string) => void
  date?: never
  time?: never
  onDateChange?: never
  onTimeChange?: never
}

export type DateTimePickerProps = DateTimePickerPairedProps | DateTimePickerValueProps

export function DateTimePicker(props: DateTimePickerProps) {
  const {
    placeholder,
    ariaLabel,
    allowClear = false,
    disabled = false,
    minDate,
    maxDate,
    size = "md",
    stepMinutes = 30,
    className,
    testId,
    id,
    defaultOpen = false,
  } = props

  const paired = "date" in props && typeof props.date === "string"
  const split = paired ? null : splitLocalDateTime(props.value ?? "")
  const dateValue = paired ? props.date : (split?.date ?? "")
  const timeValue = paired ? props.time : (split?.time ?? "")

  const handleDateChange = (nextDate: string) => {
    if (paired) {
      props.onDateChange(nextDate)
      return
    }
    if (!nextDate) {
      props.onChange("")
      return
    }
    props.onChange(combineLocalDateTime(nextDate, timeValue))
  }

  const handleTimeChange = (nextTime: string) => {
    if (paired) {
      props.onTimeChange(nextTime)
      return
    }
    if (!dateValue) return
    props.onChange(combineLocalDateTime(dateValue, nextTime))
  }

  return (
    <div
      role="group"
      aria-label={ariaLabel ?? "Date and time"}
      data-testid={testId}
      className={cn("flex items-center gap-2", className)}
    >
      <DatePicker
        value={dateValue}
        onChange={handleDateChange}
        placeholder={placeholder ?? "Select date"}
        ariaLabel={ariaLabel ? `${ariaLabel} date` : "Select date"}
        allowClear={allowClear}
        disabled={disabled}
        minDate={minDate}
        maxDate={maxDate}
        size={size}
        testId={testId ? `${testId}-date` : undefined}
        id={id}
        defaultOpen={defaultOpen}
        className="min-w-[132px] flex-1"
      />
      <TimePicker
        value={timeValue}
        onChange={handleTimeChange}
        placeholder="Select time"
        ariaLabel={ariaLabel ? `${ariaLabel} time` : "Select time"}
        stepMinutes={stepMinutes}
        disabled={disabled}
        size={size}
        testId={testId ? `${testId}-time` : undefined}
        className={size === "sm" ? "w-[88px] shrink-0" : "w-[100px] shrink-0"}
      />
    </div>
  )
}
