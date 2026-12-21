import * as React from "react"
import { AlertCircleIcon, ArrowRightIcon, CheckCircle2Icon, ChevronDownIcon, CircleDashedIcon, CircleIcon, ImageIcon, Loader2Icon, RepeatIcon, XCircleIcon } from "lucide-react"
import type { CampaignProgress, StepState } from "../../lib/data/campaign-progress"
import { cn } from "../../lib/utils"
import { formatSlot } from "../../lib/time"

const AGENT_NAME: Record<string, string> = {
  chief: "Chief",
  scout: "Scout",
  ollie: "Ollie",
  inky: "Inky",
  bea: "Bea",
  zip: "Zip",
  coco: "Coco",
  closer: "Closer",
}

const STEP: Record<StepState, { label: string; icon: React.ReactNode; c: string }> = {
  waiting: { label: "Waiting", icon: <CircleIcon className="size-3.5" />, c: "text-faint" },
  working: { label: "Working", icon: <Loader2Icon className="size-3.5 animate-spin" />, c: "text-primary" },
  "needs-you": { label: "Needs you", icon: <AlertCircleIcon className="size-3.5" />, c: "text-warning" },
  review: { label: "In review", icon: <CircleDashedIcon className="size-3.5" />, c: "text-primary" },
  done: { label: "Done", icon: <CheckCircle2Icon className="size-3.5" />, c: "text-success" },
  failed: { label: "Failed", icon: <XCircleIcon className="size-3.5" />, c: "text-destructive" },
}

/** "Thu 18:00" in Vietnam time. */
function timeLabel(iso: string): string {
  return formatSlot(iso)
}

/** Steps shown in the chat card; the rest are one click away on the campaign page. */
export const PROGRESS_STEP_LIMIT = 10

/**
 * The live campaign under Chief's "Campaign created" line: steps, latest
 * activity, posts so far. Folded by default (Sonny 12/2026): the header shows
 * the count and what is running or waiting for you; open it for the steps.
 */
export function CampaignProgressView({
  progress,
  onOpenContent,
  onSchedule,
  onOpenTasks,
  defaultOpen = false,
}: {
  progress: CampaignProgress
  onOpenContent?: () => void
  /** "View all steps": the campaign's Plan tab (Tasks). */
  onOpenTasks?: () => void
  defaultOpen?: boolean
  /** Turn a recurring run on/off or run it now. */
  onSchedule?: (id: string, enabled: boolean, runNow?: boolean) => void
}) {
  const { steps, done, activity, posts, schedules } = progress
  const [open, setOpen] = React.useState(defaultOpen)
  if (steps.length === 0) return null
  const working = steps.filter((s) => s.state === "working").map((s) => `#${s.code}`)
  const needsYou = steps.filter((s) => s.state === "needs-you").length
  const shown = steps.slice(0, PROGRESS_STEP_LIMIT)
  return (
    <div className="mt-3 overflow-hidden rounded-xl border bg-card text-[13px]" data-testid="campaign-progress">
      <button onClick={() => setOpen(!open)} aria-expanded={open} className={cn("flex w-full items-center gap-2 px-3 py-2 text-left hover:bg-accent/50", open && "border-b")}>
        <ChevronDownIcon className={cn("size-3.5 shrink-0 text-faint transition-transform", !open && "-rotate-90")} />
        <span className="font-semibold">Progress</span>
        <span className="text-faint">{done}/{steps.length} steps done</span>
        {!open && working.length > 0 && <span className="hidden truncate text-[12px] text-primary sm:inline">· working on {working.slice(0, 3).join(", ")}</span>}
        {!open && needsYou > 0 && <span className="text-[12px] font-medium text-warning">· {needsYou} need{needsYou === 1 ? "s" : ""} you</span>}
        <div className="ml-auto h-1.5 w-24 shrink-0 overflow-hidden rounded-full bg-muted" aria-hidden>
          <div className="h-full rounded-full bg-primary" style={{ width: `${Math.round((done / steps.length) * 100)}%` }} />
        </div>
      </button>
      {open && (
      <>
      <ol className="divide-y">
        {shown.map((s) => (
          <li key={s.code} className="flex items-start gap-2 px-3 py-1.5">
            <span className={cn("mt-0.5 shrink-0", STEP[s.state].c)} title={STEP[s.state].label}>{STEP[s.state].icon}</span>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-baseline gap-x-1.5">
                <span className="text-[11.5px] text-faint">#{s.code}</span>
                <span className="font-medium">{s.title}</span>
                <span className="text-[12px] text-muted-foreground">· {AGENT_NAME[s.agent] ?? s.agent}</span>
                {s.state === "needs-you" && <span className="text-[12px] font-medium text-warning">· needs you</span>}
              </div>
              {s.note && s.state !== "waiting" && <p className="truncate text-[12.5px] text-muted-foreground">{s.note}</p>}
            </div>
          </li>
        ))}
      </ol>
      {(steps.length > shown.length || onOpenTasks) && onOpenTasks && (
        <button onClick={onOpenTasks} className="flex w-full items-center justify-center gap-1 border-t px-3 py-2 text-[12.5px] font-medium text-primary hover:bg-accent/50">
          {steps.length > shown.length ? `View all ${steps.length} steps` : "Open Plan"}<ArrowRightIcon className="size-3.5" />
        </button>
      )}
      {schedules.length > 0 && (
        <div className="border-t px-3 py-2">
          <div className="flex items-center gap-1.5 text-[12.5px]">
            <RepeatIcon className="size-3.5 text-primary" />
            <span className="font-semibold">Runs around the clock</span>
            <span className="text-faint">· posts still wait for your approval</span>
          </div>
          <ul className="mt-1 space-y-1">
            {schedules.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center gap-x-2 text-[12.5px]">
                <span className={cn("font-medium", !s.enabled && "text-faint line-through")}>{s.name}</span>
                <span className="text-muted-foreground">{s.cadence}{s.runs > 0 ? ` · ${s.runs} runs` : ""}{s.enabled ? ` · next ${timeLabel(s.next)}` : " · off"}</span>
                <span className="w-full truncate text-[11.5px] text-faint">{s.steps.join(" → ")}</span>
                {onSchedule && (
                  <span className="ml-auto flex gap-1">
                    {s.enabled && <button onClick={() => onSchedule(s.id, true, true)} className="rounded border px-1.5 py-0.5 text-[11.5px] text-muted-foreground hover:text-foreground">Run now</button>}
                    <button onClick={() => onSchedule(s.id, !s.enabled)} className="rounded border px-1.5 py-0.5 text-[11.5px] text-muted-foreground hover:text-foreground">{s.enabled ? "Pause" : "Turn on"}</button>
                  </span>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
      {activity.length > 0 && (
        <div className="border-t bg-muted/30 px-3 py-2">
          <div className="text-[11.5px] font-semibold uppercase tracking-wide text-faint">Latest</div>
          <ul className="mt-1 space-y-0.5 text-[12.5px] text-muted-foreground">
            {activity.map((a, i) => (
              <li key={`${a.at}-${i}`} className="truncate"><span className="font-medium text-foreground">{AGENT_NAME[a.actor] ?? (a.actor || "Crew")}</span> {a.text}</li>
            ))}
          </ul>
        </div>
      )}
      {posts.total > 0 && (
        <div className="border-t px-3 py-2">
          <div className="flex flex-wrap items-center gap-x-2 text-[12.5px]">
            <span className="font-semibold">Posts</span>
            <span className="text-muted-foreground">{posts.total} written · {posts.waiting} waiting for you · {posts.approved} approved · {posts.published} published</span>
            {onOpenContent && <button onClick={onOpenContent} className="ml-auto text-[12.5px] font-medium text-primary">Review posts</button>}
          </div>
          <div className="mt-2 grid grid-cols-3 gap-2">
            {posts.preview.map((p) => (
              <figure key={p.id} className="overflow-hidden rounded-lg border">
                {p.imageUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={p.imageUrl} alt={p.title || p.visual} loading="lazy" className="aspect-[4/5] w-full object-cover" />
                ) : (
                  <div className="grid aspect-[4/5] place-items-center bg-muted p-2 text-center text-[11.5px] text-muted-foreground"><ImageIcon className="mb-1 size-4" />{p.text.slice(0, 80)}</div>
                )}
                <figcaption className="px-1.5 py-1 text-[11px] leading-tight text-muted-foreground">
                  <span className="block truncate">{[p.ab ? `A/B ${p.ab.variant}` : "", p.segment, p.language, p.channel].filter(Boolean).join(" · ") || p.title}</span>
                  {p.quality && <span className={p.quality.pass ? "text-success" : "text-warning"}>Ollie {p.quality.average}/5{p.quality.rewritten ? " · rewritten" : ""}</span>}
                </figcaption>
              </figure>
            ))}
          </div>
        </div>
      )}
      </>
      )}
    </div>
  )
}
