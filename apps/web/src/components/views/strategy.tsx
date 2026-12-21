"use client"

// Chief's strategy, made for a non-technical owner first: one line, the
// funnel from reach to revenue, where each audience lives and how we follow
// them, what every platform does (and which need connecting), how a post
// spreads, and the timeline. Experts open "Risks and guards" for the rest.
import * as React from "react"
import { useChannelOptions } from "@/lib/data/channel-switches"
import { ArrowRightIcon, ChevronDownIcon, CompassIcon, LinkIcon, MegaphoneIcon, PlugIcon, RepeatIcon, ShieldAlertIcon, TargetIcon, UsersIcon } from "lucide-react"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { useLiveRows } from "@/lib/data/realtime"
import { PLATFORM_LABEL, platformStatus, type Strategy, type StrategyPlatform } from "@/lib/data/strategy"
import { useStore } from "@/lib/store"
import { cn } from "@/lib/utils"

const PLATFORM_COLOR: Record<string, string> = {
  facebook: "bg-[#1877F2] text-white",
  instagram: "bg-gradient-to-br from-[#F58529] via-[#DD2A7B] to-[#8134AF] text-white",
  x: "bg-black text-white",
  linkedin: "bg-[#0A66C2] text-white",
  tiktok: "bg-black text-white",
  youtube: "bg-[#FF0000] text-white",
  threads: "bg-black text-white",
  email: "bg-amber-500 text-white",
  landing: "bg-primary text-white",
}
const label = (id: string) => PLATFORM_LABEL[id] ?? id

/** Platforms live in this project (campaign channels with status live/connected). */
export function useConnectedPlatforms(): string[] {
  const { options } = useChannelOptions()
  const { rows } = useLiveRows("campaign_channels")
  return React.useMemo(
    () => [
      ...new Set([
        // The project's own connections (Facebook Page, LinkedIn, website) come first.
        ...options.filter((o) => o.available).map((o) => o.kind),
        ...(rows ?? []).filter((r) => r.status === "live" || r.status === "connected").map((r) => String(r.kind)),
      ]),
    ],
    [options, rows],
  )
}

/** Platforms the crew can actually work on today; the others are hidden from plans. */
const SUPPORTED_PLATFORMS = new Set(["facebook", "linkedin", "landing"])
export function supportedPlatforms<T extends { id: string }>(platforms: readonly T[]): T[] {
  return platforms.filter((p) => SUPPORTED_PLATFORMS.has(p.id))
}

function PlatformBadge({ id, size = 20 }: { id: string; size?: number }) {
  const letter = id === "landing" ? "↗" : id === "email" ? "@" : label(id).slice(0, 1)
  return (
    <span aria-hidden style={{ width: size, height: size, fontSize: size * 0.5 }} className={cn("grid shrink-0 place-items-center rounded-md font-semibold", PLATFORM_COLOR[id] ?? "bg-muted text-foreground")}>
      {letter}
    </span>
  )
}

function Section({ icon: Icon, title, hint, children }: { icon: React.ElementType; title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="flex min-w-0 flex-col gap-3">
      <div>
        <h3 className="flex items-center gap-2 text-[16px] font-semibold"><Icon className="size-4 text-primary" />{title}</h3>
        {hint && <p className="mt-0.5 text-[12.5px] text-faint">{hint}</p>}
      </div>
      {children}
    </section>
  )
}

/** "150,000 impressions" -> { n: "150,000", unit: "impressions" }; text without a number stays as the unit. */
function splitTarget(text: string): { n: string; unit: string } {
  const m = text.match(/^\s*([\d.,]+\s*[kKmM]?\+?)\s*(.*)$/)
  if (!m) return { n: "", unit: text }
  const unit = m[2]!.replace(/\s*\(.*\)$/, "").replace(/\s+by\s+.*$/i, "")
  return { n: m[1]!.trim(), unit: unit.split(/\s+/).slice(0, 3).join(" ") }
}
const num = (text: string) => Number((text.match(/[\d.,]+/)?.[0] ?? "0").replace(/,/g, "")) * (/\d\s*k/i.test(text) ? 1000 : 1)

/** Inline "show more": the page stays short, the detail is one click away. */
function More({ label = "Details", children }: { label?: string; children: React.ReactNode }) {
  return (
    <details className="group">
      <summary className="inline-flex cursor-pointer list-none items-center gap-1 text-[12.5px] font-medium text-primary [&::-webkit-details-marker]:hidden">
        <ChevronDownIcon className="size-3.5 transition-transform group-open:rotate-180" />{label}
      </summary>
      <div className="mt-2 flex flex-col gap-2 text-[13px] text-muted-foreground">{children}</div>
    </details>
  )
}

/** The funnel as tapering bars: big number, short unit, conversion between stages. */
function Funnel({ funnel }: { funnel: Strategy["funnel"] }) {
  if (funnel.length === 0) return null
  const values = funnel.map((f) => num(f.target))
  const max = Math.max(...values, 1)
  return (
    <ol className="flex flex-col gap-1.5" data-testid="strategy-funnel">
      {funnel.map((f, i) => {
        const t = splitTarget(f.target)
        const width = Math.max(30, Math.sqrt(values[i]! / max) * 100)
        const rate = i > 0 && values[i - 1]! > 0 && values[i]! > 0 && values[i]! < values[i - 1]! ? (values[i]! / values[i - 1]!) * 100 : null
        const last = i === funnel.length - 1
        return (
          <li key={f.stage} className="grid grid-cols-[64px_minmax(0,1fr)_minmax(0,9rem)_40px] items-center gap-3" title={f.how}>
            <span className="text-[13px] font-medium text-muted-foreground">{f.stage}</span>
            <div style={{ width: `${width}%` }} className={cn("flex h-10 items-center rounded-lg px-3", last ? "bg-success text-white" : i === funnel.length - 2 ? "bg-primary text-white" : "bg-primary-soft text-primary")}>
              <span className="text-[17px] font-semibold tabular-nums">{t.n || "—"}</span>
            </div>
            <span className="truncate text-[13px]" title={f.target}>{t.unit}</span>
            <span className="text-right text-[12px] text-faint tabular-nums">{rate !== null ? `${rate < 1 ? rate.toFixed(1) : Math.round(rate)}%` : ""}</span>
          </li>
        )
      })}
    </ol>
  )
}

function ConnectBanner({ missing, onConnect }: { missing: StrategyPlatform[]; onConnect: () => void }) {
  if (missing.length === 0) return null
  return (
    <div className="flex flex-wrap items-center gap-2.5 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2.5 text-[13.5px] text-amber-950 dark:border-amber-700 dark:bg-amber-950/30 dark:text-amber-100" data-testid="strategy-connect">
      <PlugIcon className="size-4 shrink-0" />
      <span className="font-medium">Connect to post directly:</span>
      {missing.map((p) => (
        <button key={p.id} onClick={onConnect} className="inline-flex items-center gap-1.5 rounded-full border border-amber-300 bg-white py-0.5 pr-2.5 pl-0.5 text-[13px] font-medium hover:border-amber-500 dark:bg-transparent">
          <PlatformBadge id={p.id} size={20} />{label(p.id)}
        </button>
      ))}
      <span className="text-[12.5px] text-amber-800 dark:text-amber-200">Until then you share by hand.</span>
    </div>
  )
}

function Segments({ segments }: { segments: Strategy["segments"] }) {
  return (
    <div className="grid gap-3 @3xl:grid-cols-3" data-testid="strategy-segments">
      {segments.map((s, i) => {
        const platforms = [...new Set(s.where.map((w) => w.platform))]
        return (
          <article key={s.name} className={cn("flex min-w-0 flex-col gap-3 rounded-xl border bg-card p-4", i === 0 && "border-primary/40 ring-1 ring-primary/15")}>
            <header className="flex items-center gap-2">
              <span className={cn("grid size-7 shrink-0 place-items-center rounded-full text-[13px] font-semibold", i === 0 ? "bg-primary text-white" : "bg-muted")}>{i + 1}</span>
              <h4 className="min-w-0 text-[15px] leading-snug font-semibold">{s.name}</h4>
              {i === 0 && <span className="ml-auto shrink-0 rounded-full bg-primary-soft px-2 py-0.5 text-[11.5px] font-medium text-primary">Start here</span>}
            </header>
            <p className="line-clamp-2 text-[13.5px] text-muted-foreground" title={s.who}>{s.who}</p>
            {platforms.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {platforms.map((id) => (
                  <span key={id} className="inline-flex items-center gap-1.5 rounded-full bg-muted/70 py-0.5 pr-2.5 pl-0.5 text-[12.5px]"><PlatformBadge id={id} size={20} />{label(id)}</span>
                ))}
              </div>
            )}
            {s.hook && <blockquote className="rounded-lg bg-muted/50 px-3 py-2.5 text-[14px] leading-snug font-medium" title={s.hook}><span className="line-clamp-3">“{s.hook}”</span></blockquote>}
            <div className="mt-auto border-t pt-2.5">
              <More label="Where we find them and how">
                {s.where.length > 0 && (
                  <ul className="flex flex-col gap-1.5">
                    {s.where.map((w, j) => (
                      <li key={j} className="flex items-start gap-2">
                        <PlatformBadge id={w.platform} size={18} />
                        {w.url ? <a href={w.url} target="_blank" rel="noreferrer" className="min-w-0 text-primary hover:underline">{w.place}</a> : <span className="min-w-0 text-foreground">{w.place}</span>}
                      </li>
                    ))}
                  </ul>
                )}
                {s.follow.length > 0 && <ul className="list-disc space-y-0.5 pl-4">{s.follow.map((f) => <li key={f}>{f}</li>)}</ul>}
                {s.engage && <p><b className="font-medium text-foreground">Pull them in: </b>{s.engage}</p>}
                {s.content.length > 0 && <ul className="list-disc space-y-0.5 pl-4">{s.content.map((c) => <li key={c}>{c}</li>)}</ul>}
              </More>
            </div>
          </article>
        )
      })}
    </div>
  )
}

function Platforms({ platforms, connected, onConnect }: { platforms: StrategyPlatform[]; connected: string[]; onConnect: () => void }) {
  const order = { connected: 0, missing: 1, later: 2 }
  const sorted = [...platforms].sort((a, b) => order[platformStatus(a, connected)] - order[platformStatus(b, connected)])
  return (
    <div className="grid gap-3 @2xl:grid-cols-2 @5xl:grid-cols-3" data-testid="strategy-platforms">
      {sorted.map((p) => {
        const status = platformStatus(p, connected)
        const job = p.role.split(/[;.:]/)[0]!.trim()
        return (
          <article key={p.id} className={cn("flex min-w-0 flex-col gap-2.5 rounded-xl border bg-card p-4", status === "later" && "opacity-70")}>
            <header className="flex items-center gap-2.5">
              <PlatformBadge id={p.id} size={30} />
              <div className="min-w-0">
                <h4 className="text-[14.5px] font-semibold">{label(p.id)}</h4>
                {p.cadence && <p className="truncate text-[12px] text-faint" title={p.cadence}>{p.cadence.split(/[;,]/)[0]}</p>}
              </div>
              <span className={cn("ml-auto shrink-0 rounded-full px-2 py-0.5 text-[11.5px] font-medium", status === "connected" ? "bg-success/10 text-success" : status === "missing" ? "bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-100" : "bg-muted text-muted-foreground")}>
                {status === "connected" ? "Live" : status === "missing" ? "Not connected" : "Later"}
              </span>
            </header>
            <p className="line-clamp-2 text-[13.5px]" title={p.role}>{job}</p>
            {p.kpi && <p className="flex items-center gap-1.5 text-[12.5px] font-medium"><TargetIcon className="size-3.5 shrink-0 text-success" /><span className="truncate" title={p.kpi}>{p.kpi}</span></p>}
            <div className="mt-auto flex items-center gap-2 border-t pt-2.5">
              {(p.formats.length > 0 || p.engagement.length > 0 || p.segments.length > 0) && (
                <More label="How">
                  {p.segments.length > 0 && <p><b className="font-medium text-foreground">For: </b>{p.segments.join(", ")}</p>}
                  {p.formats.length > 0 && <p><b className="font-medium text-foreground">Formats: </b>{p.formats.join(" · ")}</p>}
                  {p.cadence && <p><b className="font-medium text-foreground">Rhythm: </b>{p.cadence}</p>}
                  {p.engagement.length > 0 && <ul className="list-disc space-y-0.5 pl-4">{p.engagement.map((e) => <li key={e}>{e}</li>)}</ul>}
                </More>
              )}
              {status === "missing" && (
                <button onClick={onConnect} className="ml-auto inline-flex h-7 shrink-0 items-center gap-1.5 self-start rounded-lg bg-foreground px-2.5 text-[12px] font-medium text-background">
                  <LinkIcon className="size-3" /> Connect
                </button>
              )}
            </div>
          </article>
        )
      })}
    </div>
  )
}

/** The loop as a chain of short steps; the explanation of each opens on click. */
function Viral({ steps }: { steps: Strategy["viral"] }) {
  const [open, setOpen] = React.useState<number | null>(null)
  if (steps.length === 0) return null
  const current = open !== null ? steps[open] : null
  return (
    <div className="flex flex-col gap-3" data-testid="strategy-viral">
      <ol className="flex flex-wrap items-center gap-x-1.5 gap-y-2">
        {steps.map((v, i) => (
          <li key={v.step} className="flex items-center gap-1.5">
            <button onClick={() => setOpen(open === i ? null : i)} className={cn("inline-flex items-center gap-2 rounded-full border py-1 pr-3 pl-1 text-[13.5px] font-medium transition-colors", open === i ? "border-primary bg-primary-soft text-primary" : "bg-card hover:border-border-strong")}>
              <span className={cn("grid size-6 place-items-center rounded-full text-[12px]", open === i ? "bg-primary text-white" : "bg-primary-soft text-primary")}>{i + 1}</span>
              {v.step}
            </button>
            {i < steps.length - 1 && <ArrowRightIcon className="size-4 text-faint" />}
          </li>
        ))}
        {steps.length > 1 && <li className="flex items-center gap-1.5 text-faint"><RepeatIcon className="size-4" /><span className="text-[12px]">repeat</span></li>}
      </ol>
      {current ? <p className="rounded-lg bg-muted/50 px-3 py-2.5 text-[13.5px]"><b className="font-medium">{current.step}: </b>{current.detail}</p> : <p className="text-[12.5px] text-faint">Tap a step to see how it works.</p>}
    </div>
  )
}

/** The phases top to bottom, with the milestone that closes each. */
function Timeline({ phases }: { phases: Strategy["phases"] }) {
  if (phases.length === 0) return null
  return (
    <ol className="flex flex-col" data-testid="strategy-timeline">
      {phases.map((p, i) => (
        <li key={p.name} className="grid grid-cols-[20px_minmax(0,1fr)] gap-x-3" title={p.focus}>
          <div className="flex flex-col items-center">
            <span className={cn("mt-1 size-3.5 shrink-0 rounded-full border-2", i === 0 ? "border-primary bg-primary" : "border-border-strong bg-card")} />
            {i < phases.length - 1 && <span className="w-0.5 flex-1 bg-border" />}
          </div>
          <div className="flex min-w-0 flex-col gap-0.5 pb-4">
            <div className="flex flex-wrap items-baseline gap-x-2">
              <span className="text-[14.5px] font-semibold">{p.name}</span>
              <span className="text-[12px] text-faint">{p.weeks.replace(/^[^(]*\(([^)]*)\)?\s*$/, "$1")}</span>
              {i === 0 && <span className="rounded-full bg-primary-soft px-1.5 text-[11px] font-medium text-primary">Now</span>}
            </div>
            {p.milestone && <span className="flex items-start gap-1.5 text-[13px] text-muted-foreground"><TargetIcon className="mt-0.5 size-3.5 shrink-0 text-success" />{p.milestone}</span>}
          </div>
        </li>
      ))}
    </ol>
  )
}

/** The full strategy. */
export function StrategyView({ strategy }: { strategy: Strategy }) {
  const { setView } = useStore()
  const connected = useConnectedPlatforms()
  const onConnect = () => setView("connections")
  const missing = supportedPlatforms(strategy.platforms).filter((p) => platformStatus(p, connected) === "missing")
  return (
    <div className="@container flex min-w-0 flex-col gap-8" data-testid="strategy-view">
      {strategy.headline && <p className="max-w-4xl text-[16px] leading-snug font-medium">{strategy.headline}</p>}
      <ConnectBanner missing={missing} onConnect={onConnect} />
      <div className="grid gap-8 @5xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Section icon={TargetIcon} title="The funnel" hint="From people who see a post to people who buy. % = conversion from the step above.">
          <Funnel funnel={strategy.funnel} />
        </Section>
        <Section icon={CompassIcon} title="Timeline">
          <Timeline phases={strategy.phases} />
        </Section>
      </div>
      <Section icon={UsersIcon} title="Who we talk to">
        <Segments segments={strategy.segments} />
      </Section>
      <Section icon={MegaphoneIcon} title="Platforms">
        <Platforms platforms={supportedPlatforms(strategy.platforms)} connected={connected} onConnect={onConnect} />
      </Section>
      <Section icon={RepeatIcon} title="How a post spreads">
        <Viral steps={strategy.viral} />
      </Section>
      {strategy.risks.length > 0 && (
        <details className="rounded-xl border bg-card px-4 py-3">
          <summary className="flex cursor-pointer items-center gap-2 text-[13.5px] font-medium"><ShieldAlertIcon className="size-4 text-faint" />Risks and guards</summary>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-[13px] text-muted-foreground">{strategy.risks.map((r) => <li key={r}>{r}</li>)}</ul>
        </details>
      )}
    </div>
  )
}

/** The short version inside the plan card, with a button for the full strategy. */
export function StrategySummary({ strategy }: { strategy: Strategy }) {
  const [open, setOpen] = React.useState(false)
  const connected = useConnectedPlatforms()
  return (
    <div className="flex min-w-0 flex-col gap-3 border-b px-4 py-3" data-testid="strategy-summary">
      {strategy.headline && <p className="line-clamp-2 text-[13.5px] font-medium" title={strategy.headline}>{strategy.headline}</p>}
      <div className="flex flex-wrap gap-1.5">
        {supportedPlatforms(strategy.platforms).map((p) => {
          const status = platformStatus(p, connected)
          return (
            <span key={p.id} className={cn("inline-flex items-center gap-1.5 rounded-full border py-0.5 pr-2 pl-0.5 text-[12px]", status === "missing" && "border-amber-300", status === "later" && "opacity-60")}>
              <PlatformBadge id={p.id} size={18} />
              {label(p.id)}
              {status === "missing" && <span className="text-amber-700 dark:text-amber-300">· connect</span>}
            </span>
          )
        })}
      </div>
      <p className="text-[12.5px] text-muted-foreground">{strategy.segments.length} audiences · {supportedPlatforms(strategy.platforms).length} platforms · {strategy.funnel.map((f) => `${f.stage} ${f.target}`).slice(-2).join(" → ")}</p>
      <button onClick={() => setOpen(true)} className="inline-flex w-fit items-center gap-1.5 rounded-lg border px-3 py-1.5 text-[13px] font-medium hover:border-border-strong">
        <CompassIcon className="size-3.5" /> See the full strategy
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90vh] w-[min(1100px,calc(100vw-2rem))] max-w-none overflow-y-auto sm:max-w-none">
          <DialogTitle>Strategy</DialogTitle>
          <DialogDescription className="sr-only">Where the audience is, what each platform does, how it spreads and the timeline.</DialogDescription>
          <StrategyView strategy={strategy} />
        </DialogContent>
      </Dialog>
    </div>
  )
}
