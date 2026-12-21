"use client"

// The campaign Overview for a marketer (Sonny 12/2026): the scoreboard first,
// then the sign-up curve against the plan and the funnel against its targets,
// the platforms we work on (and which need connecting), what is running now,
// what Chief recommends next, and the other campaigns of the project.
import * as React from "react"
import { ArrowRightIcon, CalendarClockIcon, CircleDotIcon, LightbulbIcon, LinkIcon, MegaphoneIcon, MousePointerClickIcon, PenLineIcon, RocketIcon, TargetIcon, TrendingUpIcon, UsersIcon, WalletIcon } from "lucide-react"
import { AgentAvatar } from "@/components/agent"
import { AGENTS, type AgentId } from "@/lib/mock"
import { useStore } from "@/lib/store"
import { useLiveRows } from "@/lib/data/realtime"
import { useCampaignReport } from "@/lib/data/metrics"
import { useCampaignProgress } from "@/lib/data/campaign-progress"
import type { CampaignOverview } from "@/lib/data/campaigns-overview"
import type { CampaignForecast } from "@/lib/data/metrics-forecast"
import { PLATFORM_LABEL, platformStatus } from "@/lib/data/strategy"
import { supportedPlatforms, useConnectedPlatforms } from "./strategy"
import { useWebsiteAudit } from "@/lib/data/website-audit"
import { NeedsYouStrip } from "./inbox-strip"
import { cn } from "@/lib/utils"
import { DAY, dayKey, signupSeries, targetNumber } from "@/lib/data/campaign-dashboard"

const fmt = (n: number) => (n >= 10_000 ? `${(n / 1000).toFixed(n >= 100_000 ? 0 : 1)}k` : n.toLocaleString())

function Panel({ title, icon: Icon, action, children, className }: { title: string; icon?: React.ElementType; action?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={cn("flex min-w-0 flex-col gap-3 rounded-xl border bg-card p-4", className)}>
      <header className="flex items-center gap-2">
        {Icon && <Icon className="size-4 text-primary" />}
        <h3 className="text-[14px] font-semibold">{title}</h3>
        <div className="ml-auto">{action}</div>
      </header>
      {children}
    </section>
  )
}

function Tile({ icon: Icon, label, value, sub, pct, tone }: { icon: React.ElementType; label: string; value: string; sub: string; pct?: number; tone?: "good" | "warn" | "bad" }) {
  return (
    <div className="flex min-w-0 flex-col gap-1 rounded-xl border bg-card p-4" data-testid="kpi-tile">
      <span className="flex items-center gap-1.5 text-[12px] font-medium text-muted-foreground"><Icon className="size-3.5" />{label}</span>
      <span className="text-[24px] leading-tight font-semibold tabular-nums">{value}</span>
      <span className={cn("text-[12px]", tone === "bad" ? "text-destructive" : tone === "warn" ? "text-warning" : tone === "good" ? "text-success" : "text-faint")}>{sub}</span>
      {pct !== undefined && (
        <div className="mt-1 h-1.5 rounded-full bg-muted"><div className="h-full rounded-full bg-primary" style={{ width: `${Math.max(2, Math.min(100, pct))}%` }} /></div>
      )}
    </div>
  )
}

/** Sign-ups so far against the straight line to the goal, with the projection at the current pace. */
function SignupChart({ series, goal, end, projected }: { series: { day: string; total: number }[]; goal: number; end: Date; projected: number }) {
  const W = 640, H = 220, L = 40, B = 24, T = 10
  if (series.length === 0 || goal <= 0) return <p className="text-[13px] text-muted-foreground">The curve appears once the campaign has a sign-up goal.</p>
  const start = new Date(series[0]!.day)
  const span = Math.max(1, (end.getTime() - start.getTime()) / DAY)
  const top = Math.max(goal, projected, series[series.length - 1]!.total) * 1.08
  const x = (d: Date) => L + ((d.getTime() - start.getTime()) / DAY / span) * (W - L - 8)
  const y = (v: number) => T + (1 - v / top) * (H - T - B)
  const last = series[series.length - 1]!
  const lastDate = new Date(last.day)
  const actual = series.map((p) => `${x(new Date(p.day)).toFixed(1)},${y(p.total).toFixed(1)}`).join(" ")
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => Math.round(top * f / 10) * 10)
  const month = (d: Date) => d.toLocaleDateString("en", { month: "short", day: "numeric" })
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label={`Sign-ups ${last.total} of ${goal}; target line and projection`} data-testid="signup-chart">
      {ticks.map((t) => (
        <g key={t}>
          <line x1={L} x2={W - 8} y1={y(t)} y2={y(t)} className="stroke-border" strokeDasharray={t === 0 ? undefined : "2 4"} />
          <text x={L - 6} y={y(t) + 4} textAnchor="end" className="fill-[var(--color-faint,#94a3b8)] text-[10px]">{fmt(t)}</text>
        </g>
      ))}
      <line x1={x(start)} y1={y(0)} x2={x(end)} y2={y(goal)} className="stroke-muted-foreground" strokeWidth={1.5} strokeDasharray="6 5" />
      <line x1={x(lastDate)} y1={y(last.total)} x2={x(end)} y2={y(projected)} className="stroke-primary/50" strokeWidth={1.5} strokeDasharray="2 4" />
      <polyline points={actual} fill="none" className="stroke-primary" strokeWidth={2.5} strokeLinejoin="round" />
      <circle cx={x(lastDate)} cy={y(last.total)} r={4} className="fill-primary" />
      <circle cx={x(end)} cy={y(goal)} r={4} className="fill-success" />
      <text x={x(end) - 6} y={y(goal) - 8} textAnchor="end" className="fill-success text-[11px] font-semibold">Goal {fmt(goal)}</text>
      <text x={L} y={H - 6} className="fill-[var(--color-faint,#94a3b8)] text-[10px]">{month(start)}</text>
      <text x={W - 8} y={H - 6} textAnchor="end" className="fill-[var(--color-faint,#94a3b8)] text-[10px]">{month(end)}</text>
    </svg>
  )
}

/** Each funnel stage: the strategy's target against what we measured. */
function FunnelBars({ stages }: { stages: { stage: string; target: number; actual: number; label: string }[] }) {
  if (stages.length === 0) return <p className="text-[13px] text-muted-foreground">Ask Chief for a plan with a strategy to see the funnel targets.</p>
  const max = Math.max(...stages.map((s) => Math.max(s.target, s.actual)), 1)
  return (
    <ol className="flex flex-col gap-2.5" data-testid="funnel-bars">
      {stages.map((s) => {
        const pct = s.target > 0 ? Math.round((s.actual / s.target) * 100) : 0
        return (
          <li key={s.stage} className="grid grid-cols-[72px_1fr_auto] items-center gap-3 text-[12.5px]">
            <span className="font-medium">{s.stage}</span>
            <div className="relative h-5 rounded-md bg-muted/60">
              <div className="absolute inset-y-0 left-0 rounded-md bg-primary/15" style={{ width: `${(s.target / max) * 100}%` }} />
              <div className="absolute inset-y-0 left-0 rounded-md bg-primary" style={{ width: `${Math.max(s.actual > 0 ? 1.5 : 0, (s.actual / max) * 100)}%` }} />
            </div>
            <span className="w-[110px] text-right whitespace-nowrap tabular-nums"><b>{fmt(s.actual)}</b><span className="text-faint"> / {s.label}</span>{s.target > 0 && <span className="ml-1 text-faint">({pct}%)</span>}</span>
          </li>
        )
      })}
    </ol>
  )
}

/**
 * `results` (per-channel funnel, top posts, leads) and `activity` (latest crew
 * events) are drawn by the campaign page, which owns those cards (owner 12/2026:
 * Results and Activity moved into the Overview).
 */
export function CampaignDashboard({ overview, forecast, results, activity }: { overview: CampaignOverview; forecast: CampaignForecast | null; results?: React.ReactNode; activity?: React.ReactNode }) {
  const { setCampaignTab, setView, setOpenTask, setAgentSheet, agentState } = useStore()
  const c = overview.data
  const strategy = overview.strategy
  const report = useCampaignReport()
  const progress = useCampaignProgress(overview.id)
  const connected = useConnectedPlatforms()
  const { rows: leadRows } = useLiveRows("leads")
  const { rows: campaignRows } = useLiveRows("campaigns")
  const audit = useWebsiteAudit(overview.workspaceId || null, overview.id || null)
  const auditHigh = audit ? audit.findings.filter((f) => f.severity === "high").length : 0

  // Goal: the forecast's, else the strategy's Lead target.
  const leadStage = strategy?.funnel.find((f) => /lead|sign/i.test(f.stage))
  const goal = forecast?.goal || targetNumber(leadStage?.target ?? "")
  const signups = c.signups
  const reach = report.funnel.reduce((s, f) => s + f.reach, 0)
  const clicks = report.funnel.reduce((s, f) => s + f.clicks, 0)
  const posts = progress?.posts ?? { total: 0, waiting: 0, approved: 0, published: 0, preview: [] }

  const todayKey = dayKey(new Date())
  const today = new Date(todayKey)
  const startKey = dayKey(new Date(today.getTime() - Math.max(0, c.day - 1) * DAY))
  const kpiBy = c.plan.kpis.map((k) => ({ k: k.k, by: "by" in k ? String(k.by ?? "") : "" })).find((k) => /sign.?up|lead|list/i.test(k.k) && /^\d{4}-\d{2}-\d{2}/.test(k.by))?.by
  const end = kpiBy ? new Date(kpiBy.slice(0, 10)) : forecast ? new Date(today.getTime() + forecast.daysLeft * DAY) : new Date(today.getTime() + Math.max(overview.days - c.day, 30) * DAY)
  const campaignId = overview.id
  const series = React.useMemo(
    () => signupSeries((leadRows ?? []).filter((l) => !campaignId || l.campaign_id === campaignId).map((l) => String(l.created_at)), new Date(startKey), new Date(todayKey)),
    [leadRows, campaignId, startKey, todayKey],
  )

  const stageActual = (stage: string) =>
    /reach/i.test(stage) ? reach : /engag/i.test(stage) ? 0 : /visit|click/i.test(stage) ? clicks : /lead|sign/i.test(stage) ? signups : /revenue|sale/i.test(stage) ? 0 : 0
  const stages = (strategy?.funnel ?? []).map((f) => ({ stage: f.stage, target: targetNumber(f.target), actual: stageActual(f.stage), label: fmt(targetNumber(f.target)) }))

  const platforms = supportedPlatforms(strategy?.platforms ?? overview.channels.map((ch) => ({ id: ch.kind, role: "", segments: [], cadence: ch.cadence ?? "", formats: [], engagement: [], kpi: "", phase: "now" as const })))
  const missing = platforms.filter((p) => platformStatus(p, connected) === "missing")

  const onPace = forecast ? forecast.health : "On track"
  const recommendations: { text: string; action: string; run: () => void; tone?: "warn" }[] = [
    ...missing.map((p) => ({ text: `Connect ${PLATFORM_LABEL[p.id] ?? p.id}. Its job in the strategy: ${p.role.split(/[;.]/)[0]!.trim()}.`, action: "Connect", run: () => setView("connections"), tone: "warn" as const })),
    ...(audit && audit.findings.length > 0 ? [{ text: `Website review: ${audit.findings.length} fixes proposed for the landing page${auditHigh > 0 ? `, ${auditHigh} high priority` : ""}`, action: "See review", run: () => setCampaignTab("website"), tone: auditHigh > 0 ? ("warn" as const) : undefined }] : []),
    ...c.stuck.map((t) => ({ text: `${t.id} ${t.title} is waiting for your answer`, action: "Answer", run: () => setOpenTask(t.id), tone: "warn" as const })),
    ...(posts.waiting > 0 ? [{ text: `${posts.waiting} post${posts.waiting === 1 ? "" : "s"} waiting for your approval`, action: "Review", run: () => setView("inbox") }] : []),
    ...(forecast && forecast.health !== "On track" && forecast.daysLeft > 0 ? [{ text: `Sign-ups need ${forecast.neededPerDay.toLocaleString()}/day to reach ${forecast.goal.toLocaleString()} by ${forecast.by}; ask Chief what to change`, action: "Ask Chief", run: () => setView("workspace") }] : []),
    ...(strategy?.phases[0] ? [{ text: `This phase: ${strategy.phases[0].name} (${strategy.phases[0].weeks}). Milestone: ${strategy.phases[0].milestone}`, action: "Strategy", run: () => setCampaignTab("strategy") }] : []),
  ]
  const otherCampaigns = (campaignRows ?? []).filter((r) => r.workspace_id === overview.workspaceId)

  return (
    <div className="@container mx-auto flex w-full max-w-[1280px] flex-col gap-4 px-4 py-5 @3xl:px-6" data-testid="campaign-dashboard">
      {/* What waits on the owner: one line; the items live in the Needs you tab (owner 12/2026). */}
      <NeedsYouStrip items={c.items} />

      {strategy?.headline && (
        <div className="flex items-start gap-3 rounded-xl border border-primary/25 bg-primary-soft/60 px-4 py-3" data-testid="plan-goal">
          <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-primary text-white"><TargetIcon className="size-4.5" /></span>
          <div className="min-w-0">
            <div className="text-[11.5px] font-semibold tracking-wide text-primary uppercase">The plan</div>
            <p className="text-[15px] leading-snug font-medium text-foreground">{strategy.headline}</p>
          </div>
        </div>
      )}

      <div className="grid gap-4 @5xl:grid-cols-[3fr_2fr]">
        <Panel title="Recommended next" icon={LightbulbIcon}>
          {recommendations.length === 0 ? <p className="text-[13px] text-muted-foreground">Nothing to change right now. Chief adds suggestions here as results come in.</p> : (
            <ul className="flex flex-col gap-2" data-testid="recommendations">
              {recommendations.map((r) => (
                <li key={r.text} className={cn("flex items-center gap-3 rounded-lg border px-3 py-2.5 text-[13px]", r.tone === "warn" && "border-warning/40 bg-warning-soft/40")}>
                  <span className="min-w-0 flex-1">{r.text}</span>
                  <button onClick={r.run} className="inline-flex h-7 shrink-0 items-center gap-1 rounded-md bg-foreground px-2.5 text-[12px] font-medium text-background">{r.action}<ArrowRightIcon className="size-3" /></button>
                </li>
              ))}
            </ul>
          )}
        </Panel>
        <Panel title="Running now" icon={RocketIcon} action={<button onClick={() => setCampaignTab("tasks")} className="text-[12.5px] font-medium text-primary">Plan</button>}>
          {progress && progress.steps.length > 0 && (
            <div>
              <div className="flex justify-between text-[12px]"><span className="text-muted-foreground">Plan steps</span><span className="tabular-nums">{progress.done} of {progress.steps.length} done</span></div>
              <div className="mt-1 flex gap-1">{progress.steps.map((s) => <span key={s.code} title={`${s.code} ${s.title}`} className={cn("h-2 flex-1 rounded-full", s.state === "done" ? "bg-success" : s.state === "working" ? "bg-primary" : s.state === "needs-you" ? "bg-warning" : s.state === "failed" ? "bg-destructive" : "bg-muted")} />)}</div>
            </div>
          )}
          <ul className="flex flex-col gap-1.5">
            {(progress?.schedules ?? []).map((s) => (
              <li key={s.id} className="flex items-center gap-2 text-[12.5px]">
                <CalendarClockIcon className={cn("size-3.5 shrink-0", s.enabled ? "text-primary" : "text-faint")} />
                <span className="min-w-0 flex-1 truncate">{s.name}</span>
                <span className="shrink-0 text-faint">{s.enabled ? `${s.cadence} · next ${s.next}` : "paused"}</span>
              </li>
            ))}
            {(progress?.schedules ?? []).length === 0 && <li className="text-[12.5px] text-muted-foreground">No recurring runs yet. Bea schedules posts once you approve them.</li>}
          </ul>
          <div className="flex flex-wrap gap-1.5 border-t pt-3">
            {AGENTS.map((a) => (
              <button key={a.id} onClick={() => setAgentSheet(a.id)} title={`${a.name}: ${agentState[a.id] ?? "idle"}`}>
                <AgentAvatar id={a.id as AgentId} size={26} state={agentState[a.id]} />
              </button>
            ))}
          </div>
        </Panel>
      </div>

      <div className="grid grid-cols-2 gap-3 @3xl:grid-cols-5 [&>*:last-child:nth-child(odd)]:col-span-2 @3xl:[&>*:last-child:nth-child(odd)]:col-span-1" data-testid="dashboard-kpis">
        <Tile icon={UsersIcon} label="Sign-ups" value={goal > 0 ? `${fmt(signups)} / ${fmt(goal)}` : fmt(signups)} pct={goal > 0 ? (signups / goal) * 100 : undefined}
          sub={forecast ? `${onPace} · need ${forecast.neededPerDay.toLocaleString()}/day` : "VIP list"} tone={onPace === "On track" ? "good" : onPace === "At risk" ? "warn" : "bad"} />
        <Tile icon={MegaphoneIcon} label="Reach" value={fmt(reach)} sub={report.hasDailyMetrics ? "people who saw posts" : "Scout reads it 24 h after posting"} />
        <Tile icon={MousePointerClickIcon} label="Clicks to the page" value={fmt(clicks)} sub={reach > 0 ? `${((clicks / reach) * 100).toFixed(1)}% of reach` : "from every post's link"} />
        <Tile icon={PenLineIcon} label="Content" value={`${posts.published} live`} sub={`${posts.waiting} to approve · ${posts.total} drafted`} tone={posts.waiting > 0 ? "warn" : undefined} />
        <Tile icon={WalletIcon} label="Spend" value={`$${c.spend.toFixed(2)}`} sub={signups > 0 ? `$${(c.spend / signups).toFixed(2)} per sign-up` : `$${overview.budgetPerDay}/day budget`} />
      </div>

      <div className="grid gap-4 @5xl:grid-cols-[3fr_2fr]">
        <Panel title="Sign-ups against the plan" icon={TrendingUpIcon} action={<span className="flex items-center gap-3 text-[11.5px] text-faint"><span className="flex items-center gap-1"><span className="h-0.5 w-4 bg-primary" />Actual</span><span className="flex items-center gap-1"><span className="h-0.5 w-4 border-t border-dashed border-muted-foreground" />Plan</span></span>}>
          <SignupChart series={series} goal={goal} end={end} projected={forecast?.projected ?? 0} />
          {forecast && <p className="text-[12px] text-muted-foreground">Last 7 days {forecast.pacePerDay.toFixed(1)}/day · at this pace {forecast.projected.toLocaleString()} by {forecast.by} · {forecast.daysLeft} days left</p>}
        </Panel>
        <Panel title="Funnel: target vs now" icon={CircleDotIcon} action={results ? <button onClick={() => document.getElementById("campaign-results")?.scrollIntoView({ behavior: "smooth", block: "start" })} className="text-[12.5px] font-medium text-primary">By channel</button> : undefined}>
          <FunnelBars stages={stages} />
        </Panel>
      </div>

      {results}

      <Panel title="Platforms we work on" icon={MegaphoneIcon} action={<button onClick={() => setCampaignTab("strategy")} className="text-[12.5px] font-medium text-primary">Full strategy</button>}>
        <div className="grid gap-3 @2xl:grid-cols-2 @5xl:grid-cols-3" data-testid="dashboard-platforms">
          {platforms.map((p) => {
            const status = platformStatus(p, connected)
            const measured = report.funnel.filter((f) => f.kind === p.id)
            const followed = (strategy?.segments ?? []).filter((s) => s.where.some((w) => w.platform === p.id))
            return (
              <div key={p.id} className={cn("flex min-w-0 flex-col gap-2 rounded-lg border p-3", status === "later" && "opacity-70")}>
                <div className="flex items-center gap-2">
                  <span className="text-[13.5px] font-semibold">{PLATFORM_LABEL[p.id] ?? p.id}</span>
                  <span className={cn("ml-auto rounded-full px-2 py-0.5 text-[11px] font-medium", status === "connected" ? "bg-success/10 text-success" : status === "missing" ? "bg-warning-soft text-warning" : "bg-muted text-muted-foreground")}>
                    {status === "connected" ? "Live" : status === "missing" ? "Not connected" : "Later"}
                  </span>
                </div>
                {p.role && <p className="line-clamp-2 text-[12.5px] text-muted-foreground">{p.role}</p>}
                {followed.length > 0 && (
                  <p className="line-clamp-2 text-[12px]"><span className="text-faint">Following: </span>{followed.flatMap((s) => s.where.filter((w) => w.platform === p.id).map((w) => w.place)).slice(0, 2).join(" · ")}</p>
                )}
                <div className="mt-auto flex items-center gap-3 text-[12px] tabular-nums text-muted-foreground">
                  {p.cadence && <span className="flex min-w-0 items-center gap-1" title={p.cadence}><CalendarClockIcon className="size-3.5 shrink-0" /><span className="min-w-0 truncate">{p.cadence}</span></span>}
                  {measured.length > 0 && <span className="ml-auto shrink-0">{fmt(measured.reduce((s, f) => s + f.reach, 0))} reach · {measured.reduce((s, f) => s + f.signups, 0)} sign-ups</span>}
                </div>
                {status === "missing" && <button onClick={() => setView("connections")} className="inline-flex h-7 items-center justify-center gap-1 rounded-md border text-[12px] font-medium hover:border-border-strong"><LinkIcon className="size-3" />Connect</button>}
              </div>
            )
          })}
        </div>
      </Panel>

      {activity}

      {otherCampaigns.length > 1 && (
        <Panel title="Campaigns in this project" icon={RocketIcon}>
          <ul className="flex flex-col divide-y">
            {otherCampaigns.map((r) => (
              <li key={r.id} className="flex items-center gap-3 py-2 text-[13px]">
                <span className={cn("size-2 rounded-full", r.status === "running" ? "bg-success" : "bg-muted-foreground/40")} />
                <span className="min-w-0 flex-1 truncate">{r.name}</span>
                <span className="text-[12px] text-faint capitalize">{r.id === overview.id ? "this campaign" : r.status}</span>
              </li>
            ))}
          </ul>
        </Panel>
      )}
    </div>
  )
}
