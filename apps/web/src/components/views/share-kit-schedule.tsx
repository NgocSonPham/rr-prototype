"use client"

// "Approve & schedule" for a Facebook-group share kit: the owner picks when to
// share (Vietnam time) and how far apart the groups are; only then do the
// groups go on the Google calendar. After approval the card shows the times.

import * as React from "react"
import { CalendarClockIcon, CalendarIcon, CheckIcon } from "lucide-react"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { DatePicker, TimePicker } from "../ui/date-time-picker"
import {
  SHARE_DEFAULT_SPACING_MIN, SHARE_MAX_SPACING, defaultShareStart, formatVnClock, formatVnTime, fromVnLocal, hasPassed, parseSpacing, sharePreview, toVnLocal,
  type ShareSchedule,
} from "@/lib/data/share-schedule"
import { cn } from "@/lib/utils"

type Group = { name: string }

export function ShareSchedulePopover({
  groups,
  current,
  busy,
  label,
  primary,
  onConfirm,
}: {
  groups: readonly Group[]
  /** The stored schedule, when changing the time. */
  current?: ShareSchedule
  busy?: boolean
  label: string
  primary?: boolean
  onConfirm: (start: string, spacingMin: number) => Promise<boolean>
}) {
  const [open, setOpen] = React.useState(false)
  const [date, setDate] = React.useState("")
  const [time, setTime] = React.useState("")
  const [spacing, setSpacing] = React.useState(String(SHARE_DEFAULT_SPACING_MIN))
  const [error, setError] = React.useState("")
  // When the popover opened: a time before it has passed (read in the handler, not during render).
  const [openedAt, setOpenedAt] = React.useState(0)

  // Fill the pickers each time it opens: the stored time, or today/tomorrow 20:00.
  const onOpenChange = (next: boolean) => {
    if (next) {
      const local = toVnLocal(current?.start ?? defaultShareStart())
      setDate(local.date)
      setTime(local.time)
      setSpacing(String(current?.spacingMin ?? SHARE_DEFAULT_SPACING_MIN))
      setError("")
      setOpenedAt(Date.now())
    }
    setOpen(next)
  }

  const start = fromVnLocal({ date, time })
  const spacingMin = parseSpacing(spacing)
  const past = start !== null && Date.parse(start) < openedAt
  const preview = start !== null && spacingMin !== null ? sharePreview(groups, start, spacingMin) : []
  const valid = start !== null && spacingMin !== null && !past

  const confirm = async () => {
    if (!valid || busy) return
    if (hasPassed(start)) return setError("Pick a time that has not passed.")
    setError("")
    const ok = await onConfirm(start, spacingMin)
    if (ok) setOpen(false)
    else setError("Could not save the schedule. Try again.")
  }

  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger asChild>
        <button
          disabled={busy}
          onClick={(e) => e.stopPropagation()}
          className={cn(
            "inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-[13px] font-medium disabled:opacity-60",
            primary ? "bg-primary text-white hover:bg-primary-hover" : "border hover:border-border-strong",
          )}
        >
          <CalendarClockIcon className="size-3.5" />{label}
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="w-[min(21rem,calc(100vw-1.5rem))] p-3"
        onClick={(e) => e.stopPropagation()}
        onInteractOutside={(event) => {
          const target = event.target as Element | null
          if (target?.closest?.("[data-rr-picker-popover]")) event.preventDefault()
        }}
      >
        <div className="text-[13.5px] font-semibold">{current ? "Change the time" : "Approve and schedule"}</div>
        <p className="mt-0.5 text-[12px] leading-5 text-muted-foreground">
          The groups go on your Google calendar at these times (Vietnam time) once you confirm.
        </p>
        <div className="mt-3 grid grid-cols-[1fr_auto] gap-2">
          <div className="flex flex-col gap-1 text-[12px] font-medium">
            <span>Date</span>
            <DatePicker
              value={date}
              onChange={setDate}
              ariaLabel="Date"
              testId="share-schedule-date"
              size="sm"
              className="w-full"
            />
          </div>
          <div className="flex flex-col gap-1 text-[12px] font-medium">
            <span>First group at</span>
            <TimePicker
              value={time}
              onChange={setTime}
              ariaLabel="Time"
              testId="share-schedule-time"
              size="sm"
              className="w-full"
            />
          </div>
        </div>
        <label className="mt-2 flex items-center gap-2 text-[12px] font-medium">
          Between groups
          <input
            type="number"
            inputMode="numeric"
            min={0}
            max={SHARE_MAX_SPACING}
            step={5}
            value={spacing}
            onChange={(e) => setSpacing(e.target.value)}
            aria-label="Minutes between groups"
            className="h-8 w-20 rounded-lg border bg-card px-2 text-[13px] font-normal outline-none focus:border-primary"
          />
          <span className="font-normal text-muted-foreground">min</span>
        </label>
        {spacingMin === null && <p className="mt-1 text-[12px] text-destructive">Use 0 to {SHARE_MAX_SPACING} whole minutes.</p>}
        {past && <p className="mt-1 text-[12px] text-destructive">Pick a time that has not passed.</p>}
        {preview.length > 0 && (
          <ol className="mt-3 max-h-48 divide-y overflow-y-auto rounded-lg border text-[12.5px]">
            {preview.map((p, i) => (
              <li key={i} className="flex items-center gap-2 px-2.5 py-1.5">
                <span className="min-w-0 flex-1 truncate">{p.name}</span>
                <span className="shrink-0 tabular-nums text-muted-foreground">{p.label}</span>
              </li>
            ))}
          </ol>
        )}
        {error && <p className="mt-2 text-[12px] text-destructive">{error}</p>}
        <div className="mt-3 flex items-center justify-end gap-2">
          <button onClick={() => setOpen(false)} className="h-8 rounded-lg border px-3 text-[13px] font-medium hover:border-border-strong">Cancel</button>
          <button
            onClick={() => void confirm()}
            disabled={!valid || busy}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-primary px-3 text-[13px] font-medium text-white hover:bg-primary-hover disabled:opacity-60"
          >
            <CheckIcon className="size-3.5" />{current ? "Save time" : "Approve"}
          </button>
        </div>
      </PopoverContent>
    </Popover>
  )
}

/** The approved schedule on the card: first time, spacing and each group's time. */
export function ShareScheduleSummary({ schedule, groups, done }: { schedule: ShareSchedule; groups: readonly Group[]; done?: boolean }) {
  const preview = sharePreview(groups, schedule.start, schedule.spacingMin)
  const last = preview[preview.length - 1]
  return (
    <div className="mt-3 rounded-lg border border-success/30 bg-success-soft/60 px-3 py-2 text-[12.5px]" onClick={(e) => e.stopPropagation()}>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 font-medium text-success">
        <CalendarIcon className="size-3.5" />
        {done ? "Shared" : "Approved"} · {formatVnTime(schedule.start)}
        {last && preview.length > 1 && <span className="font-normal text-muted-foreground">to {formatVnClock(last.at)}, every {schedule.spacingMin} min (Vietnam time)</span>}
      </div>
      {!done && <p className="mt-0.5 text-[12px] text-muted-foreground">On your Google calendar as &ldquo;Post by hand&rdquo; reminders.</p>}
      {preview.length > 1 && (
        <ol className="mt-1.5 flex flex-col gap-0.5 text-[12px]">
          {preview.map((p, i) => (
            <li key={i} className="flex items-center gap-2">
              <span className="w-11 shrink-0 tabular-nums text-muted-foreground">{formatVnClock(p.at)}</span>
              <span className="min-w-0 truncate">{p.name}</span>
            </li>
          ))}
        </ol>
      )}
    </div>
  )
}
