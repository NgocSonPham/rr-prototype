"use client"

import * as React from "react"
import { ArrowRightIcon, GlobeIcon, Loader2Icon } from "lucide-react"
import { cn } from "@/lib/utils"
import { useStore } from "@/lib/store"
import type { ChannelOption, SwitchKind } from "@/lib/data/channel-switches"
import { setPrimaryFacebookPage } from "@/lib/data/google-calendar"

function Mark({ kind, size = 28 }: { kind: SwitchKind; size?: number }) {
  const base = "grid shrink-0 place-items-center rounded-lg font-bold text-white"
  const st = { width: size, height: size, fontSize: size * 0.5 }
  if (kind === "facebook") return <span aria-hidden className={cn(base, "bg-[#1877F2]")} style={st}>f</span>
  if (kind === "linkedin") return <span aria-hidden className={cn(base, "bg-[#0A66C2]")} style={{ ...st, fontSize: size * 0.42 }}>in</span>
  if (kind === "instagram") return <span aria-hidden className={cn(base, "bg-gradient-to-br from-[#F58529] via-[#DD2A7B] to-[#8134AF]")} style={{ ...st, fontSize: size * 0.42 }}>IG</span>
  return <span aria-hidden className={cn(base, "bg-muted text-muted-foreground")} style={st}><GlobeIcon style={{ width: size * 0.55, height: size * 0.55 }} /></span>
}

/**
 * One row per channel: a switch when the project has it connected, a Connect
 * link when not, "Coming soon" for Instagram. Used by campaign Settings and by
 * the plan card before the campaign exists.
 */
export function ChannelSwitches({
  options,
  isOn,
  onToggle,
  busy,
  loading,
  compact,
}: {
  options: ChannelOption[]
  isOn: (kind: SwitchKind) => boolean
  onToggle: (kind: SwitchKind, on: boolean) => void
  busy?: SwitchKind | null
  loading?: boolean
  compact?: boolean
}) {
  const { setView } = useStore()
  const [pageError, setPageError] = React.useState<string | null>(null)
  const [savingPage, setSavingPage] = React.useState(false)
  // Picking a Page saves it for the project (meta.primary); the live rows then show "Posts as <Page>".
  const pickPage = (id: string) => {
    if (!id) return
    setSavingPage(true)
    setPageError(null)
    void setPrimaryFacebookPage(id).then((err) => {
      setSavingPage(false)
      setPageError(err)
    })
  }
  return (
    <div className="flex flex-col divide-y rounded-lg border" data-testid="channel-switches">
      {options.map((o) => {
        const on = o.available && isOn(o.kind)
        return (
          <div key={o.kind} className={cn("flex items-center gap-3 px-3", compact ? "py-2" : "py-2.5", !o.available && "bg-muted/30")} data-channel={o.kind}>
            <Mark kind={o.kind} size={compact ? 24 : 28} />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-x-2">
                <span className={cn("text-[13.5px] font-medium", !o.available && "text-muted-foreground")}>{o.label}</span>
                {o.available && <span className={cn("inline-flex h-5 items-center rounded-full px-1.5 text-[11px] font-medium", on ? "bg-success-soft text-success" : "bg-muted text-muted-foreground")}>{on ? "On" : "Off"}</span>}
              </div>
              {o.pages && o.pages.length > 1 && !loading ? (
                <label className="mt-1 flex items-center gap-1.5 text-[12px] text-faint">
                  <span>Posts as</span>
                  <select
                    aria-label="Facebook Page to post to"
                    data-testid="facebook-page-picker"
                    value={o.pageId ?? ""}
                    disabled={savingPage}
                    onChange={(e) => pickPage(e.target.value)}
                    className={cn("h-7 max-w-[220px] truncate rounded-md border bg-background px-1.5 text-[12.5px] text-foreground", !o.pageId && "border-warning text-warning")}
                  >
                    {!o.pageId && <option value="">Choose a Page…</option>}
                    {o.pages.map((pg) => (
                      <option key={pg.id} value={pg.id}>{pg.name}</option>
                    ))}
                  </select>
                  {savingPage && <Loader2Icon className="size-3.5 animate-spin" />}
                </label>
              ) : (
                <div className="truncate text-[12px] text-faint">{o.detail}</div>
              )}
              {o.kind === "facebook" && pageError && <div className="text-[12px] text-destructive">{pageError}</div>}
            </div>
            {loading ? (
              <Loader2Icon className="size-4 animate-spin text-faint" />
            ) : o.comingSoon ? (
              <span className="shrink-0 rounded-full border px-2 py-0.5 text-[11.5px] text-muted-foreground">Coming soon</span>
            ) : o.available ? (
              <button
                role="switch"
                aria-checked={on}
                aria-label={`${o.label} ${on ? "on" : "off"}`}
                disabled={busy === o.kind}
                onClick={() => onToggle(o.kind, !on)}
                className={cn("relative h-5 w-9 shrink-0 rounded-full transition-colors disabled:opacity-60", on ? "bg-primary" : "bg-muted-foreground/30")}
              >
                <span className={cn("absolute top-0.5 size-4 rounded-full bg-white shadow transition-all", on ? "left-[18px]" : "left-0.5")} />
              </button>
            ) : (
              <a
                href="#connections"
                onClick={(e) => {
                  e.preventDefault()
                  setView("connections")
                }}
                className="inline-flex shrink-0 items-center gap-1 rounded-lg border px-2.5 py-1 text-[12.5px] font-medium text-primary hover:border-border-strong"
              >
                Connect <ArrowRightIcon className="size-3.5" />
              </a>
            )}
          </div>
        )
      })}
    </div>
  )
}
