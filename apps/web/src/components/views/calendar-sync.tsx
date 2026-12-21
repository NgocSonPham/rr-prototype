"use client"

// "Synced to Google Calendar" line with an Open link and an on/off switch, for
// the Google card on Connections and the Calendar page. Without the Posting
// calendar capability it offers a reconnect instead.

import * as React from "react"
import { CalendarCheckIcon, CalendarIcon, ExternalLinkIcon } from "lucide-react"
import { Switch } from "@/components/ui/switch"
import { cn } from "@/lib/utils"
import type { CalendarSync } from "@/lib/connect/view"
import { setCalendarSync } from "@/lib/data/google-calendar"

/** The on/off switch state: moves at once, the realtime row confirms it. */
function useCalendarToggle(sync: CalendarSync) {
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const [pending, setPending] = React.useState<boolean | null>(null)
  // Once the row says the same, the row leads again (another member may flip it later).
  if (pending !== null && !busy && pending === sync.enabled) setPending(null)
  const enabled = pending ?? sync.enabled

  async function toggle(on: boolean) {
    setBusy(true)
    setError(null)
    setPending(on)
    const failed = await setCalendarSync(sync.connectionId, on)
    setBusy(false)
    if (failed) {
      setPending(null)
      setError(failed)
    }
  }
  return { busy, error, enabled, toggle }
}

/**
 * One compact row for the Google card on Connections: "Posting calendar", its
 * state, an Open link and the switch (or "Turn on" without the capability).
 */
export function CalendarSyncRow({ sync, onReconnect, className }: { sync: CalendarSync; onReconnect?: () => void; className?: string }) {
  const { busy, error, enabled, toggle } = useCalendarToggle(sync)
  const state = !sync.granted
    ? "Not allowed for this account"
    : !enabled
      ? "Sync is off"
      : sync.error
        ? "Last sync failed"
        : sync.calendarId
          ? "Synced to Google Calendar"
          : "Creating the calendar…"
  return (
    <div className={cn("min-w-0", className)}>
      <div className="flex min-w-0 items-center gap-2.5">
        <CalendarCheckIcon className={cn("size-4 shrink-0", sync.granted && enabled && sync.calendarId && !sync.error ? "text-success" : "text-faint")} />
        <div className="min-w-0 flex-1 leading-tight">
          <div className="text-[12.5px] font-medium">Posting calendar</div>
          <div className={cn("truncate text-[11.5px]", sync.granted && enabled && sync.error ? "text-warning" : "text-muted-foreground")} title={sync.error ?? undefined}>{state}</div>
        </div>
        {!sync.granted ? (
          onReconnect && <button onClick={onReconnect} className="shrink-0 text-[12px] font-medium text-primary hover:underline">Turn on</button>
        ) : (
          <>
            {enabled && sync.url && (
              <a href={sync.url} target="_blank" rel="noreferrer" aria-label="Open calendar in Google Calendar" title="Open in Google Calendar" className="grid size-6 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground">
                <ExternalLinkIcon className="size-3.5" />
              </a>
            )}
            <Switch size="sm" checked={enabled} disabled={busy} onCheckedChange={(v) => void toggle(v)} aria-label="Sync posts to Google Calendar" />
          </>
        )}
      </div>
      {error && <p role="alert" className="mt-1 pl-6.5 text-[11.5px] text-destructive">{error}</p>}
    </div>
  )
}

export function CalendarSyncLine({ sync, onReconnect, className }: { sync: CalendarSync; onReconnect?: () => void; className?: string }) {
  const { busy, error, enabled, toggle } = useCalendarToggle(sync)

  if (!sync.granted) {
    return (
      <div className={cn("flex flex-wrap items-center gap-2 text-[12.5px] text-muted-foreground", className)}>
        <CalendarIcon className="size-3.5 shrink-0" />
        <span>Posting calendar is off for this Google account.</span>
        {onReconnect && (
          <button onClick={onReconnect} className="font-medium text-primary hover:underline">Reconnect to turn on</button>
        )}
      </div>
    )
  }

  const label = !enabled
    ? "Google Calendar sync is off"
    : sync.calendarId
      ? "Synced to Google Calendar"
      : "Creating the Revenues Rocket calendar…"

  return (
    <div className={cn("text-[12.5px]", className)}>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <CalendarCheckIcon className={cn("size-3.5 shrink-0", enabled && sync.calendarId ? "text-success" : "text-faint")} />
        <span className={cn("font-medium", !enabled && "text-muted-foreground")}>{label}</span>
        {enabled && sync.url && (
          <a href={sync.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-0.5 text-primary hover:underline">
            Open calendar<ExternalLinkIcon className="size-3" />
          </a>
        )}
        <label className="ml-auto inline-flex items-center gap-1.5 text-[12px] text-muted-foreground">
          <Switch size="sm" checked={enabled} disabled={busy} onCheckedChange={(v) => void toggle(v)} aria-label="Sync posts to Google Calendar" />
          {enabled ? "On" : "Off"}
        </label>
      </div>
      {enabled && sync.error && <p className="mt-1 text-[12px] text-warning">Last sync failed: {sync.error}</p>}
      {!enabled && <p className="mt-1 text-[12px] text-faint">Turning it off removes the crew&apos;s events from the Revenues Rocket calendar.</p>}
      {error && <p role="alert" className="mt-1 text-[12px] text-destructive">{error}</p>}
    </div>
  )
}
