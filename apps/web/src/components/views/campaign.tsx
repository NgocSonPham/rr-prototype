"use client"

import { LoadingState } from "../ui/loading-state"
import { StrategyView } from "./strategy"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { CampaignDashboard } from "./campaign-dashboard"
import { WebsiteAuditView } from "./website-audit"
import { CampaignChatLayout } from "./campaign-chat-panel"
import { TaskFlow } from "./task-flow"
import { TaskGantt } from "./task-gantt"
import { useWebsiteAudit } from "@/lib/data/website-audit"
import type { Strategy } from "@/lib/data/strategy"
import * as React from "react"
import { BellRingIcon, CloudUploadIcon, CalendarClockIcon, ListOrderedIcon, MessageCircleReplyIcon, AlertTriangleIcon, GlobeIcon, MailIcon, PlusIcon, ArrowRightIcon, CalendarDaysIcon, CheckIcon, ChevronRightIcon, KanbanSquareIcon, ListIcon, MessageSquareIcon, PauseIcon, PlayIcon, RefreshCwIcon, ScrollTextIcon, SparklesIcon, SunriseIcon, BracesIcon, ChartGanttIcon, CircleAlertIcon, DownloadIcon, FileIcon, FileTextIcon, ImageIcon, Loader2Icon, SaveIcon, SettingsIcon, TableIcon, UploadIcon, WorkflowIcon, ChevronDownIcon, InfoIcon } from "lucide-react"
import { useStore } from "@/lib/store"
import { CAMPAIGN_PANE_LABEL, campaignViewLabel, defaultPlanMode, type CampaignPane, type PlanMode } from "@/lib/campaign-tabs"
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "@/components/ui/dialog"
import { AGENTS, AgentId, CrewTask, TaskState, agent } from "@/lib/mock"
import { CAMPAIGN, CHANNELS, OTHER_CHANNELS, InboxItem } from "@/lib/campaign"
import { useContentItems } from "@/lib/data/content-items"
import { parseLinkedInStats, saveLinkedInStats, viewLabel, type ContentItemView } from "@/lib/data/content-items"
import { useCampaignOverview, type CampaignChannel, type CampaignOverview } from "@/lib/data/campaigns-overview"
import { useCampaignForecast, type CampaignForecast } from "@/lib/data/metrics-forecast"
import { IS_MOCK } from "@/lib/data"
import { useTaskView } from "@/lib/data/use-task-view"
import { useTaskBoard } from "@/lib/data/tasks"
import { nextRunLabel, taskKind, taskWhen, TASK_KIND_LABEL, type TaskKind } from "@/lib/data/task-kinds"
import { useCampaignProgress } from "@/lib/data/campaign-progress"
import { useCampaignReport } from "@/lib/data/metrics"
import type { CampaignReport } from "@/lib/data/metrics"
import { pausedBannerText, planProblem, REPLY_MODE_OPTIONS, useCampaignSettings, type CampaignSettings, type PlanSettings } from "@/lib/data/campaigns-settings"
import { downloadCampaignFile, formatFileSize, uploadCampaignFile, useCampaignFiles, useCampaignWorkspace } from "@/lib/data/campaigns-files"
import { DrivePicker } from "./drive-picker"
import { ChannelSwitches } from "./channel-switches"
import { useChannelOptions, type SwitchKind } from "@/lib/data/channel-switches"
import { useLiveRows } from "@/lib/data/realtime"
import type { CampaignFile } from "@/lib/data/campaigns-files"
import { FILE_GROUP_LABEL, fileGroup, friendlyFileName, type FileGroup } from "@/lib/data/files-view"
import { AgentAvatar } from "@/components/agent"
import { taskStateView, type TaskEnd } from "@/components/shell/side-panel"
import { ContentReview } from "./content-review"
import { CalendarView } from "./calendar"
import { CommentsView } from "./comments"
import { Canvas } from "./canvas"
import { InboxView } from "./inbox"
import { NeedsYouStrip } from "./inbox-strip"
import { useActivity } from "@/lib/data/use-activity"
import { activityHash, activityKinds, activityTasks, DEFAULT_ACTIVITY_FILTERS, eventDetail, eventTime, filterActivity, groupActivity, kindLabel, parseActivityFilters, recipientLabel, visibleRange, type ActivityFilters, type ActivityLane } from "@/lib/data/activity"
import type { ActivityEvent } from "@/lib/data/types"
import { cn } from "@/lib/utils"
import { DatePicker } from "../ui/date-time-picker"

// Overview · Plan · Website · Content · Files (owner 12/2026). Results live in the
// Overview, Activity in a drawer from it, Settings behind the gear in the header;
// the old tab ids still route there (lib/campaign-tabs.ts).
const TABS: { id: CampaignPane; label: string }[] = (["overview", "needs", "plan", "website", "content", "files"] as const).map((id) => ({ id, label: CAMPAIGN_PANE_LABEL[id] }))

const PAUSE_BODY = "The crew stops working on it: no tasks, schedules or comment replies run until you resume. Nothing is deleted, and posts already published stay up. Chat with Chief still works."

/** Plan = Strategy and Tasks behind one segmented switch, on the same toolbar row as the task tools. */
function PlanPane({ mode, onMode, strategy, campaignId }: { mode: PlanMode; onMode: (m: PlanMode) => void; strategy: Strategy | null; campaignId: string | null }) {
  const planSwitch = (
    <div role="tablist" aria-label="Plan view" className="inline-flex h-8 shrink-0 rounded-lg bg-muted p-0.5" data-testid="plan-switch">
      {(["strategy", "tasks"] as const).map((m) => (
        <button key={m} role="tab" aria-selected={mode === m} onClick={() => onMode(m)} className={cn("inline-flex items-center rounded-md px-3 text-[13px]", mode === m ? "bg-card font-medium shadow-sm" : "text-muted-foreground hover:text-foreground")}>
          {m === "strategy" ? "Strategy" : "Tasks"}
        </button>
      ))}
    </div>
  )
  if (mode === "tasks") return <TasksPane campaignId={campaignId} lead={planSwitch} />
  return (
    <div>
      <div className="flex px-4 pt-3 @3xl:px-6">{planSwitch}</div>
      <StrategyPane strategy={strategy} />
    </div>
  )
}

function StrategyPane({ strategy }: { strategy: Strategy | null }) {
  if (!strategy)
    return <p className="mx-auto max-w-md py-10 text-center text-[13.5px] text-muted-foreground">This campaign was planned before strategies existed. Ask Chief for a new plan to get one.</p>
  return <div className="w-full p-4 @3xl:p-6"><StrategyView strategy={strategy} /></div>
}

function WebsitePane({ workspaceId, campaignId }: { workspaceId: string | null; campaignId: string | null }) {
  const audit = useWebsiteAudit(workspaceId || null, campaignId || null)
  if (audit === undefined) return <LoadingState label="Loading website review" />
  if (audit === null)
    return <p className="mx-auto max-w-md py-10 text-center text-[13.5px] text-muted-foreground">No website review yet. Inky reviews the landing page when the plan reaches that step: screenshots of each section, what is wrong and the fix to make. Nothing on the site is changed.</p>
  return <div className="@container w-full p-4 @3xl:p-6"><WebsiteAuditView audit={audit} campaignId={campaignId} workspaceId={workspaceId} /></div>
}

export function HealthPill({ h }: { h: string }) {
  const cls = h === "On track" ? "bg-success-soft text-success" : h === "At risk" ? "bg-warning-soft text-warning" : h === "Off track" ? "bg-danger-soft text-destructive" : "bg-muted text-muted-foreground"
  return <span className={cn("inline-flex h-6 items-center gap-1.5 rounded-full px-2 text-[12px] font-medium whitespace-nowrap", cls)}><span className="size-1.5 rounded-full bg-current" />{h}</span>
}

export function CampaignView() {
  const { setView, campaignTab, setCampaignTab, planMode, setPlanMode, campaignSheet, setCampaignSheet, openTask } = useStore()
  const overview = useCampaignOverview()
  const settings = useCampaignSettings()
  const c = overview.data
  const forecast = useCampaignForecast(c)
  const pausedNow = settings.campaignId ? settings.paused : settings.paused || overview.status === "paused"
  const [confirmPause, setConfirmPause] = React.useState(false)
  // Plan opens on Tasks once a task has started, on Strategy for a campaign just created.
  const { tasks: planTasks, stateOf: planStateOf } = useTaskView(overview.id || null)
  const mode: PlanMode = planMode ?? defaultPlanMode(planTasks.map(planStateOf))
  const [chatOpen, setChatOpenState] = React.useState(() => {
    try {
      return typeof window !== "undefined" && window.localStorage.getItem("rr.campaignChat.open") === "1"
    } catch {
      return false
    }
  })
  const setChatOpen = (v: boolean) => {
    setChatOpenState(v)
    try {
      window.localStorage.setItem("rr.campaignChat.open", v ? "1" : "0")
    } catch {
      // private mode
    }
  }
  if (!c.running)
    return (
      <div className="grid h-full place-items-center p-6 text-center">
        <div>
          <p className="text-[15px] font-medium">No running campaign yet</p>
          <p className="mt-1 max-w-sm text-[13.5px] text-muted-foreground">Start a chat with Chief. When the proposal looks right, press Create campaign and it shows up here.</p>
          <button onClick={() => setView("home")} className="mt-4 rounded-lg bg-primary px-3 py-2 text-[13.5px] font-medium text-white">New chat</button>
        </div>
      </div>
    )
  const full = campaignTab === "files" || campaignTab === "needs"
  return (
    <>
    <CampaignChatLayout open={chatOpen && !IS_MOCK} onOpen={() => setChatOpen(true)} onClose={() => setChatOpen(false)} campaignId={overview.id || null} campaignName={overview.name || "this campaign"} tab={campaignViewLabel(campaignTab, mode, campaignSheet)}>
    <div className="@container flex h-full min-w-0 flex-col">
      <div className="shrink-0 border-b bg-card px-4 pt-2 @3xl:px-6" data-testid="campaign-header">
        {/* One row: name (truncated), status right after it, actions on the right. */}
        <div className="flex min-w-0 items-center gap-2">
          <h1 className="min-w-0 shrink truncate text-[15px] font-semibold" title={overview.name || undefined}>{overview.name || (IS_MOCK ? CAMPAIGN.name : "Campaign")}</h1>
          <div className="hidden shrink-0 items-center gap-1.5 @2xl:flex" data-testid="campaign-status">
            <span className={cn("inline-flex h-5 shrink-0 items-center rounded-full px-1.5 text-[11.5px] font-medium", pausedNow ? "bg-muted text-muted-foreground" : "bg-primary-soft text-primary")}>{pausedNow ? "Paused" : "Running"}</span>
            <HealthPill h={forecast?.health ?? c.health} />
            <span className="shrink-0 text-[12px] whitespace-nowrap text-faint">{overview.days > 0 ? `Day ${c.day}/${overview.days}` : `Day ${c.day}`}</span>
            <span className="hidden @4xl:inline-flex"><ChannelStrip channels={overview.channels} settings={settings} /></span>
          </div>
          <div className="ml-auto flex shrink-0 items-center gap-1">
            <button onClick={() => (IS_MOCK ? setView("workspace") : setChatOpen(!chatOpen))} aria-pressed={chatOpen} title="Chat with Chief" className={cn("inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-[13px] font-medium whitespace-nowrap hover:border-border-strong", chatOpen && "border-primary bg-primary-soft text-primary")} data-testid="chat-with-chief"><MessageSquareIcon className="size-3.5" /><span className="hidden @3xl:inline">Chat with Chief</span></button>
            <button onClick={() => (pausedNow ? void settings.setPaused(false) : setConfirmPause(true))} title={pausedNow ? "Resume" : "Pause"} aria-label={pausedNow ? "Resume" : "Pause"} className="grid size-8 place-items-center rounded-lg text-muted-foreground hover:bg-accent hover:text-foreground" data-testid="campaign-pause">{pausedNow ? <PlayIcon className="size-4" /> : <PauseIcon className="size-4" />}</button>
            <button onClick={() => setCampaignSheet("settings")} title="Campaign settings" aria-label="Campaign settings" aria-pressed={campaignSheet === "settings"} className="grid size-8 place-items-center rounded-lg text-muted-foreground hover:bg-accent hover:text-foreground" data-testid="campaign-settings"><SettingsIcon className="size-4" /></button>
          </div>
        </div>
        <CampaignTabs tabs={TABS} active={campaignTab} onPick={setCampaignTab} badge={c.items.length} />
      </div>
      {pausedNow && (
        <div className="flex shrink-0 items-center gap-3 border-b bg-muted px-4 py-1.5 text-[12.5px] text-muted-foreground @3xl:px-6" role="status" data-testid="paused-banner">
          <PauseIcon className="size-3.5 shrink-0" />
          <span className="min-w-0 flex-1">{pausedBannerText(settings.pausedSince)}</span>
          <button onClick={() => void settings.setPaused(false)} className="inline-flex h-7 shrink-0 items-center gap-1 rounded-md border bg-card px-2.5 text-[12.5px] font-medium text-foreground hover:border-border-strong"><PlayIcon className="size-3" />Resume</button>
        </div>
      )}
      {overview.settingUp && (
        <div className="shrink-0 border-b bg-primary-soft px-4 py-2 text-[12.5px] font-medium text-primary @3xl:px-6">
          Chief is setting up tasks… they appear here as the orchestrator writes them.
        </div>
      )}
      <div className={cn("min-h-0 flex-1", full ? "flex flex-col" : "overflow-y-auto")}>
        {campaignTab === "overview" && (IS_MOCK ? <Overview overview={overview} forecast={forecast} settings={settings} /> : <CampaignDashboard overview={overview} forecast={forecast} results={<ResultsSection />} activity={<LatestActivity />} />)}
        {campaignTab === "plan" && <PlanPane mode={mode} onMode={setPlanMode} strategy={overview.strategy} campaignId={overview.id} />}
        {campaignTab === "website" && <WebsitePane workspaceId={overview.workspaceId} campaignId={overview.id} />}
        {campaignTab === "content" && <ContentPane />}
        {campaignTab === "files" && <FilesPane campaignId={settings.campaignId} />}
        {campaignTab === "needs" && <InboxView campaignId={overview.id || c.items.find((i) => i.campaignId)?.campaignId || undefined} />}
      </div>
      <span className="sr-only" aria-live="polite">{openTask ? `Task ${openTask} open` : ""}</span>
    </div>
    </CampaignChatLayout>
    <Sheet open={campaignSheet === "activity"} onOpenChange={(o) => !o && setCampaignSheet(null)}>
      <SheetContent side="right" className="w-full gap-0 p-0 sm:max-w-3xl" data-testid="activity-drawer">
        <div className="shrink-0 border-b px-4 py-3 pr-12">
          <SheetTitle className="text-[15px]">Activity</SheetTitle>
          <SheetDescription className="text-[12.5px]">Everything the crew did on this campaign, live.</SheetDescription>
        </div>
        <div className="@container flex min-h-0 flex-1 flex-col"><ActivityPane /></div>
      </SheetContent>
    </Sheet>
    <Sheet open={campaignSheet === "settings"} onOpenChange={(o) => !o && setCampaignSheet(null)}>
      <SheetContent side="right" className="w-full gap-0 p-0 sm:max-w-2xl" data-testid="settings-sheet">
        <div className="shrink-0 border-b px-4 py-3 pr-12">
          <SheetTitle className="text-[15px]">Campaign settings</SheetTitle>
          <SheetDescription className="text-[12.5px]">Crew, replies, channels, schedule, plan and run.</SheetDescription>
        </div>
        <div className="@container min-h-0 flex-1 overflow-y-auto"><SettingsPane settings={settings} /></div>
      </SheetContent>
    </Sheet>
    <Dialog open={confirmPause} onOpenChange={setConfirmPause}>
      <DialogContent className="sm:max-w-md" data-testid="pause-confirm">
        <DialogTitle>Pause this campaign?</DialogTitle>
        <DialogDescription>{PAUSE_BODY}</DialogDescription>
        <DialogFooter>
          <button onClick={() => setConfirmPause(false)} className="inline-flex h-9 items-center rounded-lg border px-3 text-[13px] font-medium hover:border-border-strong">Cancel</button>
          <button onClick={() => { setConfirmPause(false); void settings.setPaused(true) }} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-foreground px-3 text-[13px] font-medium text-background"><PauseIcon className="size-3.5" />Pause campaign</button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
    </>
  )
}

/**
 * The campaign tabs in one scrolling row: the open tab scrolls into view, and
 * a fade at either end shows there are more tabs when the page is squeezed.
 */
function CampaignTabs({ tabs, active, onPick, badge }: { tabs: { id: CampaignPane; label: string }[]; active: CampaignPane; onPick: (id: CampaignPane) => void; badge: number }) {
  const ref = React.useRef<HTMLDivElement>(null)
  const [edges, setEdges] = React.useState({ left: false, right: false })
  const measure = React.useCallback(() => {
    const el = ref.current
    if (!el) return
    setEdges({ left: el.scrollLeft > 2, right: el.scrollLeft + el.clientWidth < el.scrollWidth - 2 })
  }, [])
  React.useEffect(() => {
    const el = ref.current
    if (!el) return
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [measure])
  React.useEffect(() => {
    ref.current?.querySelector<HTMLElement>('[aria-selected="true"]')?.scrollIntoView({ block: "nearest", inline: "nearest" })
  }, [active])
  return (
    <div className="relative mt-2">
      <div ref={ref} role="tablist" onScroll={measure} className="flex gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" data-testid="campaign-tabs">
        {tabs.map((t) => (
          <button key={t.id} role="tab" aria-selected={active === t.id} onClick={() => onPick(t.id)} className={cn("-mb-px flex shrink-0 items-center gap-1.5 border-b-2 px-2.5 pb-2.5 text-[13.5px] whitespace-nowrap", active === t.id ? "border-foreground font-medium text-foreground" : "border-transparent text-muted-foreground hover:text-foreground")}>
            {t.label}
            {t.id === "needs" && badge > 0 && <span className="rounded-full bg-warning-soft px-1.5 text-[11px] font-medium text-warning">{badge}</span>}
          </button>
        ))}
      </div>
      {edges.left && <div aria-hidden className="pointer-events-none absolute inset-y-0 left-0 w-8 bg-gradient-to-r from-card to-transparent" />}
      {edges.right && <div aria-hidden className="pointer-events-none absolute inset-y-0 right-0 w-10 bg-gradient-to-l from-card to-transparent" />}
    </div>
  )
}

/* ---------------- Overview ---------------- */

function Overview({ overview, forecast, settings }: { overview: CampaignOverview; forecast: CampaignForecast | null; settings: CampaignSettings }) {
  const c = overview.data
  const { agentState, setAgentSheet, setCampaignTab, setCampaignSheet, setOpenTask, tick } = useStore()
  const { tasks: allTasks, stateOf: taskState } = useTaskView()
  // Live campaigns without a sign-up target show the real count only, no made-up goal.
  const goal = forecast?.goal ?? (IS_MOCK ? 2000 : 0)
  const pct = goal > 0 ? Math.round((c.signups / goal) * 100) : 0
  const planPct = goal > 0 ? Math.round((c.planned / goal) * 100) : 0
  const paceLabel = forecast ? (forecast.pacePerDay >= 10 ? Math.round(forecast.pacePerDay).toLocaleString() : forecast.pacePerDay.toFixed(1)) : ""
  const signupTarget = c.plan.kpis.find((k) => k.k === "Email sign-ups")?.v ?? (IS_MOCK ? "2,000" : "")
  const today = allTasks.filter((t) => ["working", "input-required", "submitted"].includes(taskState(t)))
  const alerts = [
    ...c.stuck.map((t) => ({ t: `${t.id} ${t.title} is waiting for your answer`, task: t.id })),
    ...(IS_MOCK && tick >= 22 ? [{ t: "T6 Landing page QA has been working 26 hours (estimate 8h)", task: "T6" }] : []),
    ...(c.spend > 3 ? [{ t: `Spend this week is ${Math.round((c.spend / Math.max(1, overview.budgetPerDay * 7)) * 100)}% of budget`, task: "" }] : []),
  ]
  return (
    <div className="grid gap-4 px-4 py-5 @3xl:px-6 @5xl:grid-cols-[1fr_340px]">
      <div className="flex min-w-0 flex-col gap-4">
        {/* What waits on the owner: one line; the items live in the Needs you tab (owner 12/2026). */}
        <NeedsYouStrip items={c.items} />

        {/* Today */}
        <Card title="Today" action={<button onClick={() => setCampaignTab("tasks")} className="text-[12.5px] font-medium text-primary">All tasks</button>}>
          <div className="flex flex-col divide-y rounded-lg border">
            {today.map((t) => <TaskRow key={t.id} t={t} onOpen={() => setOpenTask(t.id)} />)}
            {today.length === 0 && <p className="p-3 text-[13px] text-muted-foreground">No task running right now.</p>}
            {IS_MOCK ? (
              <div className="flex flex-wrap items-center gap-2 px-3 py-2.5 text-[12.5px] text-muted-foreground"><CalendarDaysIcon className="size-4" />Posts today: <b className="text-foreground">07:30</b> Builder Bao · <b className="text-foreground">12:15</b> Allocator Linh · <b className="text-foreground">20:30</b> Ambitious Anh</div>
            ) : (
              <button onClick={() => setCampaignTab("content")} className="flex flex-wrap items-center gap-2 px-3 py-2.5 text-left text-[12.5px] text-muted-foreground hover:text-foreground"><CalendarDaysIcon className="size-4" />See today&apos;s posts in Content</button>
            )}
          </div>
        </Card>

        {/* KPI + phases */}
        {!IS_MOCK && !c.plan.kpis.some((k) => k.k === "Email sign-ups") && c.plan.kpis.length > 0 ? (
          <Card title="Goals">
            <div className="grid gap-3 @2xl:grid-cols-2">
              {c.plan.kpis.map((k) => (
                <div key={k.k} className="rounded-lg border px-3 py-2">
                  <div className="text-[12.5px] text-muted-foreground">{k.k}</div>
                  <div className="text-[15px] font-semibold">{k.v}</div>
                  {"by" in k && k.by ? <div className="text-[12px] text-faint">by {String(k.by)}</div> : null}
                </div>
              ))}
            </div>
            <p className="mt-3 text-[12px] text-faint">Day {c.day}{overview.days > 0 ? ` of ${overview.days}` : ""} · Spend ${c.spend.toFixed(2)} · Scout reads each post&apos;s numbers 24 hours after it goes live.</p>
          </Card>
        ) : (
        <Card>
          <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
            <div>
              <div className="text-[12.5px] text-muted-foreground">Email sign-ups</div>
              <div className="text-[28px] leading-tight font-semibold tabular-nums">{c.signups.toLocaleString()} {signupTarget && <span className="text-[15px] font-normal text-faint">of {signupTarget}</span>}</div>
            </div>
            <div className="text-[12.5px] text-muted-foreground">Plan for today: <b className="text-foreground tabular-nums">{c.planned.toLocaleString()}</b><br />Launch {overview.launch || "—"}{overview.days > 0 ? ` · ${Math.max(0, overview.days - c.day)} days left` : ""}</div>
            <div className="ml-auto flex gap-5 text-[12.5px]">
              {IS_MOCK && <Stat k="Reach" v={`${(c.signups * 74 / 1000).toFixed(1)}k`} />}
              <Stat k="Cost / sign-up" v={`$${(c.spend / Math.max(1, c.signups)).toFixed(3)}`} />
              <Stat k="Spend" v={`$${c.spend.toFixed(2)}`} />
            </div>
          </div>
          {forecast && (
            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[12.5px] text-muted-foreground">
              <span>Need <b className="text-foreground tabular-nums">{forecast.neededPerDay.toLocaleString()}/day</b> to hit {forecast.goal.toLocaleString()} by {forecast.by}</span>
              <span>Last 7 days: <b className="text-foreground tabular-nums">{paceLabel}/day</b></span>
              <span>At this pace: <b className="text-foreground tabular-nums">{forecast.projected.toLocaleString()}</b> by {forecast.by}</span>
            </div>
          )}
          <div className="relative mt-3 h-2.5 rounded-full bg-muted">
            <div className="absolute inset-y-0 left-0 rounded-full bg-primary" style={{ width: `${Math.min(100, pct)}%` }} />
            <div className="absolute -top-1 h-4.5 w-0.5 bg-foreground/60" style={{ left: `${Math.min(100, planPct)}%` }} title="Plan for today" />
          </div>
          <div className="mt-4 grid grid-cols-2 gap-2 @2xl:grid-cols-4">
            {overview.phases.map((p, i) => (
              <div key={p.name} className={cn("rounded-lg border px-3 py-2", i === c.phaseIdx ? "border-primary bg-primary-soft/60" : i < c.phaseIdx ? "bg-muted/50" : "")}>
                <div className="flex items-center gap-1.5 text-[13px] font-medium">{i < c.phaseIdx && <CheckIcon className="size-3.5 text-success" />}{p.name}</div>
                <div className="text-[11.5px] text-faint">{p.when}</div>
              </div>
            ))}
          </div>
        </Card>
        )}

        <div id="campaign-channels" className="scroll-mt-4"><ChannelsCard signups={c.signups} channels={overview.channels} settings={settings} /></div>
      </div>

      <div className="flex min-w-0 flex-col gap-4">
        <Card title="Morning summary" icon={SunriseIcon}>
          <div className="flex items-start gap-2.5">
            <AgentAvatar id="chief" size={26} />
            {IS_MOCK ? (
              <div className="text-[13px] leading-6 text-foreground/90">
                Yesterday Scout finished personas and Ollie finished the voice guide. Inky drafted 12 posts; Ollie sent 2 back and they are fixed. <b>Today:</b> Bea needs your approval on 12 posts, and Inky is testing the landing page.
                <div className="mt-1 text-[11.5px] text-faint">Sent 08:00 · every day</div>
              </div>
            ) : (
              <p className="text-[13px] leading-6 text-muted-foreground">No summary yet. Follow what the crew did in Latest activity.</p>
            )}
          </div>
        </Card>
        <Card title="Alerts" icon={AlertTriangleIcon} count={alerts.length}>
          {alerts.length === 0 ? <p className="text-[13px] text-muted-foreground">No alerts.</p> : (
            <div className="flex flex-col gap-1.5">
              {alerts.map((a) => (
                <button key={a.t} onClick={() => a.task && setOpenTask(a.task)} className="flex items-start gap-2 rounded-lg bg-warning-soft/60 px-2.5 py-2 text-left text-[12.5px] text-foreground/90 hover:bg-warning-soft">
                  <AlertTriangleIcon className="mt-0.5 size-3.5 shrink-0 text-warning" />{a.t}
                </button>
              ))}
            </div>
          )}
        </Card>
        <Card title="Crew" action={<button onClick={() => setCampaignSheet("activity")} className="text-[12.5px] font-medium text-primary">Activity</button>}>
          <div className="flex flex-col gap-1">
            {AGENTS.map((a) => {
              const cur = allTasks.find((t) => t.agent === a.id && ["working", "input-required"].includes(taskState(t)))
              const st = agentState[a.id]
              return (
                <button key={a.id} onClick={() => setAgentSheet(a.id)} className="flex items-center gap-2.5 rounded-lg px-1.5 py-1.5 text-left hover:bg-accent">
                  <AgentAvatar id={a.id} size={26} state={st} />
                  <span className="min-w-0 flex-1">
                    <span className="block text-[13px] font-medium">{a.name}</span>
                    <span className="block truncate text-[12px] text-faint">{cur ? `${cur.id} · ${cur.title}` : st === "waiting" ? "Waiting" : "Idle"}</span>
                  </span>
                  <span className={cn("text-[11.5px]", st === "working" ? "text-success" : st === "waiting" ? "text-warning" : "text-faint")}>{st}</span>
                </button>
              )
            })}
          </div>
        </Card>
        <LatestActivity />
      </div>
      <div className="min-w-0 @5xl:col-span-2"><ResultsSection kpis /></div>
    </div>
  )
}

/** The newest crew events, with "See all" opening the activity drawer. */
function LatestActivity() {
  const { setCampaignSheet, tick } = useStore()
  const { events, loading } = useActivity()
  // The prototype's lane is a script: only what has happened by now, newest first.
  const latest = (IS_MOCK ? events.filter((e) => Number(e.id.replace("lane-", "")) <= tick).reverse() : events).slice(0, 5)
  return (
    <Card title="Latest activity" icon={ScrollTextIcon} action={<button onClick={() => setCampaignSheet("activity")} className="text-[12.5px] font-medium text-primary" data-testid="activity-see-all">See all</button>}>
      {latest.length === 0 ? (
        <p className="text-[13px] text-muted-foreground">{loading ? <LoadingState label="Loading events" size="compact" /> : "No activity yet. Every crew turn shows up here."}</p>
      ) : (
        <ul className="flex flex-col gap-2" data-testid="latest-activity">
          {latest.map((e) => {
            const a = AGENTS.find((x) => x.id === e.actor)
            return (
              <li key={e.id} className="flex items-start gap-2 text-[12.5px]">
                {a ? <AgentAvatar id={a.id} size={20} /> : <span aria-hidden className="grid size-5 shrink-0 place-items-center rounded-full bg-muted text-[9px] font-semibold text-muted-foreground">{e.actor.slice(0, 2).toUpperCase()}</span>}
                <span className="min-w-0 flex-1">
                  <span className="line-clamp-2 text-foreground/90"><b className="font-medium">{a?.name ?? e.actor}</b> {e.text.trim() || kindLabel(e.kind)}</span>
                  {(e.task || eventTime(e.createdAt)) && <span className="text-[11px] text-faint">{[e.task, eventTime(e.createdAt)].filter(Boolean).join(" · ")}</span>}
                </span>
              </li>
            )
          })}
        </ul>
      )}
    </Card>
  )
}

function Stat({ k, v }: { k: string; v: string }) {
  return <div><div className="text-faint">{k}</div><div className="text-[15px] font-semibold tabular-nums">{v}</div></div>
}

function Card({ title, icon: Icon, count, action, children }: { title?: string; icon?: React.ElementType; count?: number; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="rounded-xl border bg-card p-4">
      {title && (
        <div className="mb-3 flex items-center gap-2">
          {Icon && <Icon className="size-4 text-muted-foreground" />}
          <h2 className="text-[14px] font-semibold">{title}</h2>
          {!!count && <span className="rounded-full bg-warning-soft px-1.5 text-[11px] font-medium text-warning">{count}</span>}
          <span className="ml-auto">{action}</span>
        </div>
      )}
      {children}
    </section>
  )
}

/* ---------------- Tasks ---------------- */

export function TaskStateBadge({ s, round, end }: { s: TaskState; round?: number; end?: TaskEnd | null }) {
  const S = taskStateView(s, end)
  return (
    <span className={cn("inline-flex items-center gap-1 text-[12px] font-medium whitespace-nowrap", S.cls)}>
      <S.icon className={cn("size-3.5", s === "working" && "animate-spin [animation-duration:2.5s]")} />{S.label}{round && round > 1 ? ` · round ${round}` : ""}
    </span>
  )
}

function TaskRow({ t, onOpen, s, round, when, standby }: { t: CrewTask; onOpen: () => void; s?: TaskState; round?: number; when?: string; standby?: boolean }) {
  const { taskState, rounds, threads } = useStore()
  const state = s ?? taskState(t)
  const rev = round ?? rounds[t.id]
  const n = threads[t.id]?.length ?? 0
  return (
    <button onClick={onOpen} className="flex w-full items-center gap-3 px-3 py-2.5 text-left hover:bg-accent/50">
      <span className="w-7 shrink-0 font-mono text-[11.5px] text-faint">{t.id}</span>
      <AgentAvatar id={t.agent} size={22} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[13.5px] font-medium">{t.title}</span>
        <span className="block truncate text-[12px] text-faint">{agent(t.agent).name}{t.deps.length > 0 && ` · after ${t.deps.join(", ")}`}{n > 0 && ` · ${n} message${n > 1 ? "s" : ""}`}</span>
      </span>
      {when !== undefined && <span className="hidden w-[190px] shrink-0 truncate text-right text-[12.5px] text-muted-foreground @2xl:block">{when}</span>}
      <span className="w-[96px] shrink-0 text-right">{standby ? <span className="inline-flex items-center gap-1 text-[12px] font-medium text-success"><BellRingIcon className="size-3.5" />Standing by</span> : <TaskStateBadge s={state} round={rev} />}</span>
      <ChevronRightIcon className="size-4 shrink-0 text-faint" />
    </button>
  )
}

function TasksPane({ campaignId, lead }: { campaignId: string | null; lead?: React.ReactNode }) {
  const { setOpenTask } = useStore()
  const board = useTaskBoard(campaignId)
  const [mode, setMode] = React.useState<"gantt" | "list" | "board" | "flow">(() => (IS_MOCK ? "list" : "gantt"))
  const [who, setWho] = React.useState<AgentId | "all">("all")
  const tasks = board.tasks
  const stateOf = (t: CrewTask): TaskState => board.states[t.id] ?? "submitted"
  const roundOf = (t: CrewTask): number | undefined => (IS_MOCK ? undefined : board.rounds[t.id])
  const list = tasks.filter((t) => who === "all" || t.agent === who)
  // The prototype's phase grouping only in mock mode; live tasks are listed as they are.
  const phases = IS_MOCK ? CAMPAIGN.phases : []
  const inPhases = new Set(phases.flatMap((p) => p.tasks))
  const unscheduled = list.filter((t) => !inPhases.has(t.id))
  const COLS: TaskState[] = ["blocked", "submitted", "working", "input-required", "completed"]
  return (
    <div className="w-full px-4 py-3 @3xl:px-6">
      <div className="mb-3 flex flex-wrap items-center gap-2" data-testid="plan-toolbar">
        {lead}
        <div className="inline-flex h-8 rounded-lg bg-muted p-0.5">
          {!IS_MOCK && <button onClick={() => setMode("gantt")} aria-pressed={mode === "gantt"} className={cn("inline-flex items-center gap-1.5 rounded-md px-2.5 text-[13px]", mode === "gantt" ? "bg-card font-medium shadow-sm" : "text-muted-foreground")} data-testid="tasks-gantt"><ChartGanttIcon className="size-3.5" />Gantt</button>}
          <button onClick={() => setMode("list")} aria-pressed={mode === "list"} className={cn("inline-flex items-center gap-1.5 rounded-md px-2.5 text-[13px]", mode === "list" ? "bg-card font-medium shadow-sm" : "text-muted-foreground")}><ListIcon className="size-3.5" />List</button>
          <button onClick={() => setMode("board")} aria-pressed={mode === "board"} className={cn("inline-flex items-center gap-1.5 rounded-md px-2.5 text-[13px]", mode === "board" ? "bg-card font-medium shadow-sm" : "text-muted-foreground")}><KanbanSquareIcon className="size-3.5" />Board</button>
          {!IS_MOCK && <button onClick={() => setMode("flow")} aria-pressed={mode === "flow"} className={cn("inline-flex items-center gap-1.5 rounded-md px-2.5 text-[13px]", mode === "flow" ? "bg-card font-medium shadow-sm" : "text-muted-foreground")} data-testid="tasks-flow"><WorkflowIcon className="size-3.5" />Flow</button>}
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger className="inline-flex h-8 items-center gap-1.5 rounded-lg border bg-card px-2.5 text-[13px] hover:border-border-strong" data-testid="agent-filter">
            {who === "all" ? "All agents" : <><AgentAvatar id={who} size={16} />{agent(who).name}</>}
            <ChevronDownIcon className="size-3.5 text-faint" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start">
            <DropdownMenuItem onClick={() => setWho("all")}>All agents</DropdownMenuItem>
            {AGENTS.filter((a) => tasks.some((t) => t.agent === a.id)).map((a) => <DropdownMenuItem key={a.id} onClick={() => setWho(a.id)}><AgentAvatar id={a.id} size={16} />{a.name}</DropdownMenuItem>)}
          </DropdownMenuContent>
        </DropdownMenu>
        <span className="grid size-6 place-items-center rounded-full text-faint" title="Only Chief creates tasks. Ask Chief in chat to add, change or redo one." aria-label="Only Chief creates tasks. Ask Chief in chat to add, change or redo one."><InfoIcon className="size-3.5" /></span>
      </div>
      {mode === "gantt" ? (
        <TaskGantt tasks={list} campaignId={campaignId} onOpenTask={setOpenTask} />
      ) : mode === "flow" ? (
        <TaskFlow tasks={list} states={board.states} setup={board.setup} onOpenTask={setOpenTask} />
      ) : mode === "list" ? (
        <div className="flex flex-col gap-4">
          {!IS_MOCK && list.length === 0 && <p className="rounded-xl border bg-card px-3 py-3 text-[13px] text-muted-foreground">No tasks yet. Chief creates them when the campaign starts.</p>}
          {phases.map((p) => {
            const ts = list.filter((t) => p.tasks.includes(t.id))
            return (
              <div key={p.name}>
                <div className="mb-1.5 flex items-baseline gap-2"><h3 className="text-[13.5px] font-semibold">{p.name}</h3><span className="text-[12px] text-faint">{p.when}</span></div>
                <div className="flex flex-col divide-y rounded-xl border bg-card">
                  {ts.map((t) => <TaskRow key={t.id} t={t} s={stateOf(t)} round={roundOf(t)} onOpen={() => setOpenTask(t.id)} />)}
                  {ts.length === 0 && <p className="px-3 py-3 text-[13px] text-faint">Chief adds these tasks when the phase gets closer.</p>}
                </div>
              </div>
            )
          })}
          {!IS_MOCK && unscheduled.length > 0 && <KindGroups tasks={unscheduled} states={board.states} stateOf={stateOf} roundOf={roundOf} campaignId={campaignId} onOpen={setOpenTask} />}
          {IS_MOCK && unscheduled.length > 0 && (
            <div>
              <div className="mb-1.5 flex items-baseline gap-2"><h3 className="text-[13.5px] font-semibold">{IS_MOCK ? "Unscheduled" : "Tasks"}</h3>{IS_MOCK && <span className="text-[12px] text-faint">Added by the crew</span>}</div>
              <div className="flex flex-col divide-y rounded-xl border bg-card">
                {unscheduled.map((t) => <TaskRow key={t.id} t={t} s={stateOf(t)} round={roundOf(t)} onOpen={() => setOpenTask(t.id)} />)}
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="flex gap-3 overflow-x-auto pb-2">
          {COLS.map((col) => {
            const ts = list.filter((t) => stateOf(t) === col)
            return (
              <div key={col} className="w-[240px] shrink-0 rounded-xl bg-muted/60 p-2">
                <div className="mb-2 flex items-center justify-between px-1"><TaskStateBadge s={col} /><span className="text-[12px] text-faint">{ts.length}</span></div>
                <div className="flex flex-col gap-2">
                  {ts.map((t) => (
                    <button key={t.id} onClick={() => setOpenTask(t.id)} className="rounded-lg border bg-card p-2.5 text-left hover:border-border-strong">
                      <div className="flex items-center gap-1.5 text-[11.5px] text-faint"><span className="font-mono">{t.id}</span>{t.deps.length > 0 && `· after ${t.deps.join(", ")}`}</div>
                      <div className="mt-0.5 text-[13px] font-medium">{t.title}</div>
                      <div className="mt-1.5 flex items-center gap-1.5 text-[12px] text-muted-foreground"><AgentAvatar id={t.agent} size={16} />{agent(t.agent).name}</div>
                    </button>
                  ))}
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

const KIND_ICON: Record<TaskKind, React.ElementType> = { once: ListOrderedIcon, recurring: CalendarClockIcon, trigger: BellRingIcon }

/** Live tasks grouped by kind: plan steps in order, recurring runs, and standing jobs that wake on events. */
function KindGroups({ tasks, states, stateOf, roundOf, campaignId, onOpen }: { tasks: CrewTask[]; states: Record<string, TaskState>; stateOf: (t: CrewTask) => TaskState; roundOf: (t: CrewTask) => number | undefined; campaignId: string | null; onOpen: (id: string) => void }) {
  const progress = useCampaignProgress(campaignId)
  const schedules = progress?.schedules ?? []
  const kinds = tasks.map((t) => ({ t, ...taskKind(t) }))
  const once = kinds.filter((k) => k.kind === "once")
  const done = once.filter((k) => stateOf(k.t) === "completed").length
  const groups: { kind: TaskKind; rows: typeof kinds }[] = [
    { kind: "once", rows: once },
    { kind: "recurring", rows: kinds.filter((k) => k.kind === "recurring") },
    { kind: "trigger", rows: kinds.filter((k) => k.kind === "trigger") },
  ]
  return (
    <>
      <div className="grid grid-cols-3 gap-2" data-testid="task-kind-summary">
        {groups.map((g) => {
          const Icon = KIND_ICON[g.kind]
          const n = g.rows.length + (g.kind === "recurring" ? schedules.length : 0)
          return (
            <a key={g.kind} href={`#kind-${g.kind}`} className="flex items-center gap-3 rounded-xl border bg-card px-3 py-2.5 hover:border-border-strong">
              <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-primary-soft text-primary"><Icon className="size-4.5" /></span>
              <span className="min-w-0">
                <span className="block text-[20px] leading-none font-semibold tabular-nums">{n}</span>
                <span className="block truncate text-[12.5px] text-muted-foreground">{TASK_KIND_LABEL[g.kind].title}</span>
              </span>
            </a>
          )
        })}
      </div>
      {groups.map((g) => {
        const Icon = KIND_ICON[g.kind]
        const empty = g.rows.length === 0 && (g.kind !== "recurring" || schedules.length === 0)
        return (
          <section key={g.kind} id={`kind-${g.kind}`} className="@container" data-testid={`task-kind-${g.kind}`}>
            <div className="mb-1.5 flex flex-wrap items-baseline gap-x-2">
              <h3 className="flex items-center gap-1.5 text-[14px] font-semibold"><Icon className="size-4 text-primary" />{TASK_KIND_LABEL[g.kind].title}</h3>
              <span className="text-[12px] text-faint">{TASK_KIND_LABEL[g.kind].hint}</span>
              {g.kind === "once" && once.length > 0 && <span className="ml-auto text-[12px] tabular-nums text-muted-foreground">{done} of {once.length} done</span>}
            </div>
            {g.kind === "once" && once.length > 0 && (
              <div className="mb-2 flex gap-1">{once.map((k) => { const st = stateOf(k.t); return <span key={k.t.id} title={`${k.t.id} ${k.t.title}`} className={cn("h-1.5 flex-1 rounded-full", st === "completed" ? "bg-success" : st === "working" ? "bg-primary" : st === "input-required" || st === "blocked" ? "bg-warning" : "bg-border")} /> })}</div>
            )}
            <div className="flex flex-col divide-y rounded-xl border bg-card">
              {g.rows.map((k) => <TaskRow key={k.t.id} t={k.t} s={stateOf(k.t)} round={roundOf(k.t)} when={taskWhen(k.t, stateOf(k.t), states, k.event)} standby={k.kind === "trigger" && (stateOf(k.t) === "completed" || (stateOf(k.t) === "submitted" && k.t.deps.every((d) => states[d] === "completed")))} onOpen={() => onOpen(k.t.id)} />)}
              {g.kind === "recurring" && schedules.map((sc) => (
                <div key={sc.id} className="flex items-center gap-3 px-3 py-2.5">
                  <span className="w-7 shrink-0"><CalendarClockIcon className={cn("size-4", sc.enabled ? "text-primary" : "text-faint")} /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13.5px] font-medium">{sc.name}</span>
                    <span className="block truncate text-[12px] text-faint">{sc.steps.join(" → ") || "Scheduled run"}{sc.runs > 0 ? ` · ran ${sc.runs}×` : ""}</span>
                  </span>
                  <span className="hidden w-[190px] shrink-0 truncate text-right text-[12.5px] text-muted-foreground @2xl:block">{sc.cadence}</span>
                  <span className="w-[96px] shrink-0 text-right text-[12px] font-medium">{sc.enabled ? <span className="text-primary">Next {nextRunLabel(sc.next)}</span> : <span className="text-faint">Paused</span>}</span>
                  <span className="size-4 shrink-0" />
                </div>
              ))}
              {empty && <p className="px-3 py-3 text-[13px] text-muted-foreground">{g.kind === "recurring" ? "Nothing on a schedule yet. Bea sets the posting rhythm once you approve the first posts." : g.kind === "trigger" ? "No standing jobs yet." : "No plan steps yet."}</p>}
            </div>
          </section>
        )
      })}
    </>
  )
}

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return <button onClick={onClick} aria-pressed={on} className={cn("inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-2.5 text-[12.5px] whitespace-nowrap", on ? "border-foreground bg-foreground text-white" : "bg-card text-muted-foreground hover:text-foreground")}>{children}</button>
}

/* ---------------- Activity ---------------- */

/** Fixed row heights: the lists are windowed from these, so they must not drift. */
const LANE_ROW = 104
const LOG_ROW = 36

/** Filters live in a third hash segment so `#campaign:activity` still routes. */
function useActivityFilters() {
  const [filters, setFilters] = React.useState<ActivityFilters>(DEFAULT_ACTIVITY_FILTERS)
  React.useEffect(() => {
    const read = () => setFilters(parseActivityFilters(window.location.hash))
    read()
    window.addEventListener("hashchange", read)
    return () => window.removeEventListener("hashchange", read)
  }, [])
  // The hash is the source of truth for user actions: read it back before a
  // patch so a filter change never depends on a stale state snapshot.
  const update = React.useCallback((patch: Partial<ActivityFilters>) => {
    const next = { ...parseActivityFilters(window.location.hash), ...patch }
    setFilters(next)
    const hash = activityHash(next)
    try { window.history.replaceState(null, "", `#${hash}`) } catch { window.location.hash = hash }
  }, [])
  return [filters, update] as const
}

/** Rows drawn for a fixed-height, windowed list (keeps 2,000 events smooth). */
function VirtualList<T>({ items, rowHeight, render, className }: { items: T[]; rowHeight: number; render: (item: T) => React.ReactNode; className?: string }) {
  const ref = React.useRef<HTMLDivElement | null>(null)
  const [scrollTop, setScrollTop] = React.useState(0)
  const [height, setHeight] = React.useState(360)
  React.useEffect(() => {
    const el = ref.current
    if (!el) return
    const measure = () => setHeight(el.clientHeight)
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const win = visibleRange(scrollTop, height, items.length, rowHeight)
  return (
    <div ref={ref} onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)} className={cn("min-h-0 overflow-y-auto", className)}>
      <div style={{ height: win.top }} />
      {items.slice(win.start, win.end).map(render)}
      <div style={{ height: win.bottom }} />
    </div>
  )
}

const KIND_TONE: Record<string, string> = {
  message: "bg-muted text-muted-foreground",
  artifact: "bg-primary-soft text-primary",
  ask: "bg-warning-soft text-warning",
  done: "bg-success-soft text-success",
  status_update: "bg-primary-soft text-primary",
  approval: "bg-warning-soft text-warning",
  escalate: "bg-danger-soft text-destructive",
  failed: "bg-danger-soft text-destructive",
  retry: "bg-warning-soft text-warning",
}

function KindPill({ kind }: { kind: string }) {
  return <span className={cn("inline-flex shrink-0 items-center rounded-full px-1.5 text-[10.5px] font-medium", KIND_TONE[kind] ?? "bg-muted text-muted-foreground")}>{kindLabel(kind)}</span>
}

/** One event card inside an agent's lane. */
function LaneEvent({ e }: { e: ActivityEvent }) {
  const to = e.recipients.length > 0 ? `to ${e.recipients.map(recipientLabel).join(", ")}` : ""
  const time = eventTime(e.createdAt)
  return (
    <article className="border-b border-dashed px-3 py-2" style={{ height: LANE_ROW }}>
      <div className="flex items-center gap-1.5">
        <KindPill kind={e.kind} />
        <span className="min-w-0 flex-1 truncate text-[11px] text-faint">{to}</span>
        {time && <span className="shrink-0 text-[11px] text-faint tabular-nums">{time}</span>}
      </div>
      <p className="mt-1 line-clamp-2 text-[13px] leading-[18px] text-foreground/90">{e.text.trim() || "(no text)"}</p>
      {e.artifact?.title && <div className="mt-1 truncate text-[11.5px] text-primary">{e.artifact.title}{e.artifact.type ? ` · ${e.artifact.type}` : ""}</div>}
    </article>
  )
}

/** One lane per agent: that agent's events, live, newest first. */
function AgentLaneCard({ lane }: { lane: ActivityLane }) {
  const a = AGENTS.find((x) => x.id === lane.actor)
  const name = a?.name ?? lane.actor
  return (
    <section className="flex flex-col overflow-hidden rounded-xl border bg-card @2xl:w-[360px] @2xl:shrink-0">
      <header className="flex shrink-0 items-center gap-2 border-b px-3 py-2">
        {a ? <AgentAvatar id={a.id} size={22} /> : <span aria-hidden className="grid size-[22px] shrink-0 place-items-center rounded-full bg-muted text-[10px] font-semibold text-muted-foreground">{lane.actor.slice(0, 2).toUpperCase()}</span>}
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[13px] font-semibold">{name}</span>
          <span className="block truncate text-[11.5px] text-faint">{a ? a.role : "system"}</span>
        </span>
        <span className="shrink-0 rounded-full bg-muted px-1.5 text-[11px] text-muted-foreground tabular-nums">{lane.events.length}</span>
      </header>
      <VirtualList key={lane.actor} items={lane.events} rowHeight={LANE_ROW} className="max-h-[440px]" render={(e) => <LaneEvent key={e.id} e={e} />} />
    </section>
  )
}

function LogRow({ e }: { e: ActivityEvent }) {
  const to = e.recipients.length > 0 ? e.recipients.map(recipientLabel).join(", ") : "—"
  return (
    <div className="flex items-center gap-2 border-b border-dashed px-3 font-mono text-[11.5px]" style={{ height: LOG_ROW }}>
      <span className="w-[88px] shrink-0 truncate text-primary">{e.kind}</span>
      <span className="w-[148px] shrink-0 truncate text-foreground/90">{e.actor} → {to}</span>
      <span className="min-w-0 flex-1 truncate text-faint">{eventDetail(e)}</span>
      <span className="hidden shrink-0 text-faint tabular-nums @2xl:inline">{eventTime(e.createdAt)}</span>
    </div>
  )
}

function ActivityPane() {
  const [filters, update] = useActivityFilters()
  const { events, loading } = useActivity()
  const filtered = React.useMemo(() => filterActivity(events, filters), [events, filters])
  const lanes = React.useMemo(() => groupActivity(filtered), [filtered])
  const kinds = React.useMemo(() => activityKinds(events), [events])
  const taskCodes = React.useMemo(() => activityTasks(events), [events])
  const { tasks: crewTasks } = useTaskView()
  const taskTitle = (code: string) => crewTasks.find((t) => t.id === code)?.title
  const filterKey = `${filters.agent}:${filters.kind}:${filters.task}`
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 items-center gap-2 overflow-x-auto border-b px-4 py-2 @3xl:px-6">
        <div className="inline-flex h-8 shrink-0 rounded-lg bg-muted p-0.5">
          <button onClick={() => update({ mode: "lane" })} aria-pressed={filters.mode === "lane"} className={cn("inline-flex items-center gap-1.5 rounded-md px-2.5 text-[13px]", filters.mode === "lane" ? "bg-card font-medium shadow-sm" : "text-muted-foreground")}><MessageSquareIcon className="size-3.5" />Lane</button>
          <button onClick={() => update({ mode: "log" })} aria-pressed={filters.mode === "log"} className={cn("inline-flex items-center gap-1.5 rounded-md px-2.5 text-[13px]", filters.mode === "log" ? "bg-card font-medium shadow-sm" : "text-muted-foreground")}><ScrollTextIcon className="size-3.5" />Log</button>
        </div>
        <div className="flex shrink-0 gap-1 overflow-x-auto" role="group" aria-label="Agents">
          <Chip on={filters.agent === "all"} onClick={() => update({ agent: "all" })}>Everyone</Chip>
          {AGENTS.map((a) => <Chip key={a.id} on={filters.agent === a.id} onClick={() => update({ agent: a.id })}><AgentAvatar id={a.id} size={16} />{a.name}</Chip>)}
        </div>
        <span className="ml-auto flex shrink-0 items-center gap-1.5 text-[12px] text-faint">
          <span className="size-1.5 rounded-full bg-success rr-pulse" aria-hidden />
          Live · {events.length} events
        </span>
      </div>
      <div className="flex shrink-0 items-center gap-1.5 overflow-x-auto border-b px-4 py-1.5 @3xl:px-6" role="group" aria-label="Event types">
        {taskCodes.length > 0 && (
          <select value={filters.task} onChange={(e) => update({ task: e.target.value })} aria-label="Task" className="h-8 max-w-[220px] shrink-0 truncate rounded-full border bg-card px-2.5 text-[12.5px] text-foreground" data-testid="activity-task-filter">
            <option value="all">All tasks</option>
            {taskCodes.map((code) => <option key={code} value={code}>{taskTitle(code) ? `${code} · ${taskTitle(code)}` : code}</option>)}
          </select>
        )}
        <Chip on={filters.kind === "all"} onClick={() => update({ kind: "all" })}>All types</Chip>
        {kinds.map((k) => <Chip key={k} on={filters.kind === k} onClick={() => update({ kind: k })}>{kindLabel(k)}</Chip>)}
      </div>
      {filters.mode === "lane" ? (
        <div className="min-h-0 flex-1 overflow-y-auto p-4 @3xl:px-6">
          {lanes.length > 0 ? (
            <div className="flex flex-col gap-3 @2xl:flex-row @2xl:items-start @2xl:gap-3 @2xl:overflow-x-auto @2xl:pb-2">
              {lanes.map((lane) => <AgentLaneCard key={lane.actor} lane={lane} />)}
            </div>
          ) : (
            <EmptyActivity loading={loading} filtered={events.length > 0} />
          )}
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col p-4 @3xl:px-6">
          <p className="mb-2 shrink-0 text-[12.5px] text-muted-foreground">Every message, status and artifact is an append-only event. The lane and this log are views over it.</p>
          <div className="mx-auto flex min-h-0 w-full max-w-[900px] flex-1 flex-col">
            {filtered.length > 0 ? <VirtualList key={filterKey} items={filtered} rowHeight={LOG_ROW} className="flex-1" render={(e) => <LogRow key={e.id} e={e} />} /> : <EmptyActivity loading={loading} filtered={events.length > 0} />}
          </div>
        </div>
      )}
    </div>
  )
}

function EmptyActivity({ loading, filtered }: { loading: boolean; filtered: boolean }) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-1.5 p-6 text-center">
      <ScrollTextIcon className="size-7 text-faint" />
      <p className="text-[13.5px] font-medium">{loading ? <LoadingState label="Loading events" size="compact" /> : filtered ? "No events match this filter" : "No activity yet"}</p>
      <p className="max-w-xs text-[12.5px] text-muted-foreground">{loading ? "Reading activity_events from the campaign." : filtered ? "Pick Everyone, All tasks and All types to see the whole feed." : "Every crew turn writes an event here. New ones appear without a reload."}</p>
    </div>
  )
}

/* ---------------- Content / Results ---------------- */

/** The same segmented switch as Plan's Strategy / Tasks, lined up with the content under it. */
function SubTabs<T extends string>({ value, onChange, items, label }: { value: T; onChange: (v: T) => void; items: { id: T; label: string }[]; label: string }) {
  return (
    <div className="flex px-4 pt-4 md:px-6">
      <div role="tablist" aria-label={label} className="inline-flex h-8 shrink-0 rounded-lg bg-muted p-0.5">
        {items.map((i) => (
          <button key={i.id} role="tab" aria-selected={value === i.id} onClick={() => onChange(i.id)} className={cn("inline-flex items-center rounded-md px-3 text-[13px] whitespace-nowrap", value === i.id ? "bg-card font-medium shadow-sm" : "text-muted-foreground hover:text-foreground")}>
            {i.label}
          </button>
        ))}
      </div>
    </div>
  )
}

function ContentPane() {
  const [t, setT] = React.useState<"approvals" | "calendar" | "comments">("approvals")
  return (
    <div>
      <SubTabs label="Content view" value={t} onChange={setT} items={[{ id: "approvals", label: "To approve" }, { id: "calendar", label: "Calendar" }, { id: "comments", label: "Comments" }]} />
      <div className="[&>div]:h-auto [&>div]:overflow-visible">
        {t === "approvals" && <ContentList />}
        {t === "calendar" && <CalendarView />}
        {t === "comments" && <CommentsView />}
      </div>
    </div>
  )
}

/** content_items (posts, profile kits, emails, ads): a grid with filters and a large preview to decide in. */
function ContentList() {
  const items = useContentItems()
  return <ContentReview items={items} footer={(item) => (item.permalink || (item.channel === "linkedin" && item.status === "published") ? <PublishedFooter item={item} /> : null)} />
}

/**
 * A published post: the link to it, and for LinkedIn the numbers. LinkedIn does
 * not return a personal profile's post stats to apps, so the owner may type
 * them in; nothing is estimated.
 */
function PublishedFooter({ item }: { item: ContentItemView }) {
  const linkedin = item.channel === "linkedin"
  const [open, setOpen] = React.useState(false)
  const [form, setForm] = React.useState({
    impressions: item.linkedinStats?.impressions?.toString() ?? "",
    reactions: item.linkedinStats?.reactions?.toString() ?? "",
    comments: item.linkedinStats?.comments?.toString() ?? "",
  })
  const [saving, setSaving] = React.useState(false)
  const [error, setError] = React.useState("")
  const stats = item.linkedinStats
  async function save() {
    const parsed = parseLinkedInStats(form)
    if (!parsed.ok) return setError(parsed.error)
    setSaving(true)
    setError("")
    const result = await saveLinkedInStats(item.id, parsed.stats)
    setSaving(false)
    if (!result.ok) return setError(result.error ?? "Could not save the numbers.")
    setOpen(false)
  }
  const field = (key: keyof typeof form, label: string) => (
    <label className="flex min-w-0 flex-1 flex-col gap-0.5 text-[11.5px] text-faint">
      {label}
      <input inputMode="numeric" value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} className="h-8 w-full rounded-md border bg-background px-2 text-[13px] text-foreground" />
    </label>
  )
  return (
    <div className="border-t px-3 py-2 text-[12.5px]" data-testid="published-footer">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        {item.permalink && <a href={item.permalink} target="_blank" rel="noopener noreferrer" className="font-medium text-primary hover:underline">{viewLabel(item.channel)}</a>}
        {linkedin && (
          <span className="text-faint">
            {stats ? `${stats.impressions ?? "–"} impressions · ${stats.reactions ?? "–"} reactions · ${stats.comments ?? "–"} comments (entered by you)` : "Stats not available via the LinkedIn API"}
          </span>
        )}
        {linkedin && item.status === "published" && !open && (
          <button onClick={() => setOpen(true)} className="ml-auto font-medium text-primary">{stats ? "Edit stats" : "Add LinkedIn stats"}</button>
        )}
      </div>
      {open && (
        <div className="mt-2 flex flex-col gap-2">
          <div className="flex gap-2">{field("impressions", "Impressions")}{field("reactions", "Reactions")}{field("comments", "Comments")}</div>
          <div className="flex items-center gap-2">
            <button onClick={() => void save()} disabled={saving} className="inline-flex h-8 items-center gap-1.5 rounded-md bg-primary px-3 text-[12.5px] font-medium text-white disabled:opacity-60">{saving && <Loader2Icon className="size-3.5 animate-spin" />}Save</button>
            <button onClick={() => setOpen(false)} className="h-8 rounded-md px-2 text-[12.5px] text-muted-foreground hover:bg-accent">Cancel</button>
            {error && <span role="alert" className="text-[12px] text-destructive">{error}</span>}
          </div>
        </div>
      )}
    </div>
  )
}

/* ---------------- Results ---------------- */

/**
 * What used to be the Results tab, now inside the Overview: per-channel funnel,
 * top posts, personas, A/B and leads. `kpis` adds the weekly numbers where the
 * Overview has no KPI tiles of its own (the prototype's overview).
 */
function ResultsSection({ kpis = false }: { kpis?: boolean }) {
  const report = useCampaignReport()
  const maxPersona = Math.max(1, ...report.byPersona.map((p) => p.signups))
  const maxPost = Math.max(1, ...report.topPosts.map((p) => p.signups))
  return (
    <section id="campaign-results" className="flex scroll-mt-4 flex-col gap-4" data-testid="overview-results">
      <div>
        <h2 className="text-[15px] font-semibold">Results</h2>
        <p className="mt-0.5 text-[12.5px] text-muted-foreground">{IS_MOCK ? "Week 1 of the warm-up. " : ""}Scout reads Meta Insights and the sign-up form every 6 hours.</p>
      </div>
        {kpis && report.kpis.length > 0 && (
          <div className="grid gap-3 @2xl:grid-cols-2 @5xl:grid-cols-4">
            {report.kpis.map((k) => (
              <div key={k.k} className="rounded-xl border bg-card p-4">
                <div className="text-[12.5px] text-muted-foreground">{k.k}</div>
                <div className="mt-1 text-2xl font-semibold">{k.v} <span className="text-[13px] font-normal text-faint">{k.goal}</span></div>
                <div className="mt-1 text-[12px] text-faint">{k.d}</div>
              </div>
            ))}
          </div>
        )}
        <div className="grid gap-4 @3xl:grid-cols-2">
          <FunnelCard report={report} />
          <TopPostsCard report={report} max={maxPost} />
        </div>
        {(report.byPersona.length > 0 || report.ab.length > 0) && (
          <div className="grid gap-4 @3xl:grid-cols-2">
            {report.byPersona.length > 0 && (
              <div className="rounded-xl border bg-card p-4">
                <div className="text-[14px] font-semibold">Sign-ups by persona</div>
                <div className="mt-4 flex flex-col gap-3">
                  {report.byPersona.map((p) => (
                    <div key={p.p} className="text-[13px]">
                      <div className="flex justify-between"><span>{p.p}</span><span className="text-muted-foreground">{p.signups} · {p.rate}% eng.</span></div>
                      <div className="mt-1 h-2 rounded-full bg-muted"><div className="h-full rounded-full bg-primary" style={{ width: `${(p.signups / maxPersona) * 100}%` }} /></div>
                    </div>
                  ))}
                </div>
              </div>
            )}
            {report.ab.length > 0 && (
              <div className="rounded-xl border bg-card p-4">
                <div className="text-[14px] font-semibold">{IS_MOCK ? "A/B test · Instagram hook" : "A/B test"}</div>
                <table className="mt-3 w-full text-[13px]">
                  <thead className="text-left text-[12px] text-faint"><tr><th className="py-1 font-medium">Variant</th><th className="font-medium">Reach</th><th className="font-medium">Clicks</th><th className="font-medium">Sign-ups</th></tr></thead>
                  <tbody>{report.ab.map((a) => <tr key={a.v} className="border-t"><td className="py-2">{a.v}</td><td>{a.reach.toLocaleString()}</td><td>{a.clicks}</td><td className="font-semibold">{a.signups}</td></tr>)}</tbody>
                </table>
                <div className="mt-3 flex gap-2 rounded-lg bg-muted p-3 text-[13px]">
                  <AgentAvatar id="scout" size={22} />
                  <p><b>Scout:</b> {IS_MOCK && report.ab.length === 2 && report.ab[1].signups > 0
                    ? `A wins with ${Math.round((report.ab[0].signups / report.ab[1].signups - 1) * 100)}% more sign-ups. I told Chief to switch week 2 hooks to the "mistake" format. Chief will ask you before changing the plan.`
                    : "I am still collecting variants. Chief will ask you before changing the plan."}</p>
                </div>
              </div>
            )}
          </div>
        )}
        <LeadsCard report={report} />
    </section>
  )
}

/** Reach → link clicks → sign-ups per channel, with the top posts beside it. */
function FunnelCard({ report }: { report: CampaignReport }) {
  return (
    <div className="rounded-xl border bg-card p-4">
      <div className="text-[14px] font-semibold">Funnel by channel</div>
      <div className="mt-0.5 text-[12px] text-faint">Reach → link clicks → sign-ups</div>
      {report.funnel.length === 0 ? (
        <p className="mt-3 text-[13px] text-muted-foreground">No channel numbers yet. They appear after Scout&apos;s first daily sync.</p>
      ) : (
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[430px] text-[13px]">
            <thead className="text-left text-[12px] text-faint">
              <tr>
                <th className="py-1 font-medium">Channel</th>
                <th className="py-1 text-right font-medium">Reach</th>
                <th className="py-1 text-right font-medium">Link clicks</th>
                <th className="py-1 text-right font-medium">Sign-ups</th>
                <th className="py-1 text-right font-medium">Click → sign-up</th>
              </tr>
            </thead>
            <tbody>
              {report.funnel.map((f) => (
                <tr key={f.channelId} className="border-t">
                  <td className="py-2"><span className="inline-flex items-center gap-2"><ChannelMark id={f.kind} size={18} />{f.name}</span></td>
                  <td className="py-2 text-right tabular-nums">{f.measured ? f.reach.toLocaleString() : "—"}</td>
                  <td className="py-2 text-right tabular-nums">{f.measured ? f.clicks.toLocaleString() : "—"}</td>
                  <td className="py-2 text-right font-semibold tabular-nums">{f.signups.toLocaleString()}</td>
                  <td className="py-2 text-right tabular-nums">{f.measured && f.clicks > 0 ? `${Math.round((f.signups / f.clicks) * 100)}%` : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {!report.hasDailyMetrics && (
        <p className="mt-3 rounded-lg bg-muted px-3 py-2 text-[12px] text-muted-foreground">Reach and link clicks appear after Scout&apos;s first daily sync. The sign-ups here are the leads captured so far.</p>
      )}
    </div>
  )
}

function TopPostsCard({ report, max }: { report: CampaignReport; max: number }) {
  return (
    <div className="rounded-xl border bg-card p-4">
      <div className="text-[14px] font-semibold">Top posts by sign-ups</div>
      <div className="mt-0.5 text-[12px] text-faint">Which posts brought people in</div>
      {report.topPosts.length === 0 ? (
        <p className="mt-3 text-[13px] text-muted-foreground">No post has captured a lead yet.</p>
      ) : (
        <div className="mt-4 flex flex-col gap-3">
          {report.topPosts.map((p) => (
            <div key={p.id} className="text-[13px]">
              <div className="flex items-center gap-2">
                <ChannelMark id={p.kind} size={18} />
                <span className="min-w-0 flex-1 truncate font-medium">{p.title}</span>
                <span className="shrink-0 text-muted-foreground tabular-nums">{p.signups} {p.signups === 1 ? "sign-up" : "sign-ups"}</span>
              </div>
              <div className="mt-1 h-1.5 rounded-full bg-muted"><div className="h-full rounded-full bg-primary" style={{ width: `${(p.signups / max) * 100}%` }} /></div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

function LeadsCard({ report }: { report: CampaignReport }) {
  const scoreClass = (score: number) =>
    score >= 80 ? "bg-success-soft text-success" : score >= 65 ? "bg-warning-soft text-warning" : "bg-muted text-muted-foreground"
  return (
    <div className="rounded-xl border bg-card p-4" data-testid="overview-leads">
        <div className="text-[14px] font-semibold">Leads{report.leads.length > 0 ? ` (${report.leads.length})` : ""}</div>
        <p className="mt-0.5 text-[12px] text-faint">From the website sign-up form, Instagram bio link and comments Coco flagged as interested. Scored by Scout against the personas.</p>
        {report.leads.length === 0 ? (
          <p className="mt-3 text-[13px] text-muted-foreground">No leads captured yet.</p>
        ) : (
          <>
            <div className="mt-3 flex flex-col gap-2 @3xl:hidden">
              {report.leads.map((l) => (
                <div key={l.id} className="rounded-xl border bg-card p-3 text-[13px]">
                  <div className="flex items-center gap-2"><span className="font-semibold">{l.name}</span><span className={cn("ml-auto rounded px-1.5 py-0.5 text-[12px] font-semibold", scoreClass(l.score))}>{l.score}</span></div>
                  <div className="font-mono text-[12px] text-muted-foreground">{l.email}</div>
                  <div className="mt-1 text-muted-foreground">{l.source} · {l.persona} · {l.when}</div>
                </div>
              ))}
            </div>
            <div className="mt-3 hidden overflow-x-auto rounded-lg border @3xl:block">
              <table className="w-full min-w-[720px] text-[13.5px]">
                <thead className="bg-muted text-left text-[12px] text-faint"><tr>{["Name", "Email", "Source", "Persona", "When", "Score"].map((h) => <th key={h} className="px-4 py-2.5 font-medium">{h}</th>)}</tr></thead>
                <tbody>
                  {report.leads.map((l) => (
                    <tr key={l.id} className="border-t">
                      <td className="px-4 py-2.5 font-medium">{l.name}</td>
                      <td className="px-4 py-2.5 font-mono text-[12.5px] text-muted-foreground">{l.email}</td>
                      <td className="px-4 py-2.5">{l.source}</td>
                      <td className="px-4 py-2.5">{l.persona}</td>
                      <td className="px-4 py-2.5 text-muted-foreground">{l.when}</td>
                      <td className="px-4 py-2.5"><span className={cn("rounded px-1.5 py-0.5 text-[12px] font-semibold", scoreClass(l.score))}>{l.score}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
    </div>
  )
}

/* ---------------- Channels ---------------- */

export function ChannelMark({ id, size = 22 }: { id: string; size?: number }) {
  const base = "inline-grid shrink-0 place-items-center rounded-md font-semibold text-white"
  const st = { width: size, height: size, fontSize: size * 0.5 }
  if (id === "facebook") return <span aria-hidden className={cn(base, "bg-[#1877F2]")} style={st}>f</span>
  if (id === "instagram") return <span aria-hidden className={cn(base, "bg-gradient-to-br from-[#F58529] via-[#DD2A7B] to-[#8134AF]")} style={{ ...st, fontSize: size * 0.42 }}>IG</span>
  if (id === "x") return <span aria-hidden className={cn(base, "bg-foreground text-background")} style={st}>X</span>
  if (id === "linkedin") return <span aria-hidden className={cn(base, "bg-[#0A66C2]")} style={{ ...st, fontSize: size * 0.42 }}>in</span>
  const Icon = id === "email" ? MailIcon : GlobeIcon
  return <span aria-hidden className={cn(base, "bg-muted text-muted-foreground")} style={st}><Icon style={{ width: size * 0.55, height: size * 0.55 }} /></span>
}

/** Header: which channels this campaign follows, at a glance. */
function ChannelStrip({ channels = CHANNELS, settings }: { channels?: CampaignChannel[]; settings: CampaignSettings }) {
  const { setCampaignTab } = useStore()
  const off = (ch: CampaignChannel) => settings.isChannelPaused(ch.id) ?? ch.status === "paused"
  return (
    <button onClick={() => { setCampaignTab("overview"); setTimeout(() => document.getElementById("campaign-channels")?.scrollIntoView({ behavior: "smooth", block: "start" }), 60) }} title="Channels this campaign follows" className="inline-flex items-center gap-1 rounded-full border bg-card py-0.5 pr-2 pl-1 text-[12px] text-muted-foreground hover:border-border-strong">
      {channels.map((ch) => <span key={ch.id} className={cn(off(ch) && "opacity-35 grayscale")}><ChannelMark id={ch.id} size={18} /></span>)}
      <span className="ml-0.5 whitespace-nowrap">{channels.filter((ch) => !off(ch)).length} channels</span>
    </button>
  )
}

function ChannelRow({ ch, signups, settings, manage }: { ch: CampaignChannel; signups: number; settings: CampaignSettings; manage?: boolean }) {
  const { setCampaignTab } = useStore()
  const off = settings.isChannelPaused(ch.id) ?? ch.status === "paused"
  const attributed = ch.signups ?? Math.round(signups * ch.share)
  const role = ch.kind === "capture" ? "Captures sign-ups" : ch.kind === "email" ? "Follows up" : "Publishes and listens"
  return (
    <div className={cn("flex items-start gap-x-3 gap-y-2 px-3 py-3", !manage && "flex-wrap", off && "bg-muted/40")}>
      <ChannelMark id={ch.id} size={30} />
      <div className={cn("min-w-0 flex-1", !manage && "basis-56")}>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
          <span className="text-[13.5px] font-medium">{ch.name}</span>
          <span className="truncate text-[12px] text-faint">{ch.handle}</span>
          <span className={cn("inline-flex h-5 items-center gap-1 rounded-full px-1.5 text-[11px] font-medium", off ? "bg-muted text-muted-foreground" : "bg-success-soft text-success")}><span className="size-1.5 rounded-full bg-current" />{off ? "Paused" : "Live"}</span>
        </div>
        <div className="mt-0.5 text-[12.5px] text-muted-foreground">{ch.cadence ? `${role} · ${ch.cadence}` : role}</div>
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          {ch.jobs.map((j) => (
            <span key={j.text} className="inline-flex items-center gap-1 rounded-full border bg-card py-0.5 pr-2 pl-0.5 text-[11.5px]"><AgentAvatar id={j.agent} size={16} />{agent(j.agent).name} · {j.text}</span>
          ))}
        </div>
      </div>
      {manage ? (
        <button role="switch" aria-checked={!off} aria-label={`${ch.name} ${off ? "paused" : "live"}`} onClick={() => void settings.setChannelPaused(ch.id, !off)} className={cn("relative mt-1 h-5 w-9 shrink-0 rounded-full transition-colors", off ? "bg-muted-foreground/30" : "bg-primary")}>
          <span className={cn("absolute top-0.5 size-4 rounded-full bg-white shadow transition-all", off ? "left-0.5" : "left-[18px]")} />
        </button>
      ) : (
        <div className="ml-auto flex shrink-0 gap-4 text-right text-[12px]">
          {(ch.signups !== undefined ? ch.signups > 0 : ch.share > 0) && <div><div className="text-faint">Sign-ups</div><div className="text-[13px] font-medium tabular-nums">{attributed.toLocaleString()}</div></div>}
          {ch.next && !off && <button onClick={() => setCampaignTab("content")} className="text-left"><div className="text-faint">Next post</div><div className="text-[13px] font-medium text-primary">{ch.next.split(" · ")[0]}</div></button>}
        </div>
      )}
    </div>
  )
}

function ChannelsCard({ signups, channels = CHANNELS, settings, manage }: { signups: number; channels?: CampaignChannel[]; settings: CampaignSettings; manage?: boolean }) {
  const { setView } = useStore()
  return (
    <Card title="Channels" action={manage ? undefined : <span className="hidden text-[12px] text-faint @2xl:inline">Where it posts, listens and collects sign-ups</span>}>
      <div className="flex flex-col divide-y rounded-lg border">
        {channels.map((ch) => <ChannelRow key={ch.id} ch={ch} signups={signups} settings={settings} manage={manage} />)}
        {channels.length === 0 && <p className="px-3 py-3 text-[13px] text-muted-foreground">No channels on this campaign yet.</p>}
      </div>
      {manage && (
        <>
          <p className="mt-2 text-[12px] text-faint">Pausing a channel stops new posts and replies there. Drafts stay in Content.</p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <span className="text-[12.5px] text-muted-foreground">Not used:</span>
            {OTHER_CHANNELS.map((o) => (
              <button key={o.id} onClick={() => setView("connections")} className="inline-flex items-center gap-1.5 rounded-full border border-dashed py-0.5 pr-2.5 pl-0.5 text-[12px] text-muted-foreground hover:border-border-strong">
                <ChannelMark id={o.id} size={18} />{o.name} · {o.note}<PlusIcon className="size-3" />
              </button>
            ))}
          </div>
        </>
      )}
    </Card>
  )
}

/* ---------------- Settings ---------------- */

/** Which channels this campaign posts to: a switch per connected channel, Connect for the rest. */
function ChannelSwitchesCard({ settings }: { settings: CampaignSettings }) {
  const { options, loading } = useChannelOptions()
  const [busy, setBusy] = React.useState<SwitchKind | null>(null)
  const [error, setError] = React.useState("")
  async function toggle(kind: SwitchKind, on: boolean) {
    setBusy(kind)
    setError("")
    const result = await settings.setChannelEnabled(kind, on)
    setBusy(null)
    if (!result.ok) setError(result.error ?? "Could not change the channel.")
  }
  return (
    <Card title="Channels" action={<span className="hidden text-[12px] text-faint @2xl:inline">Where this campaign posts</span>}>
      <ChannelSwitches options={options} isOn={settings.isChannelOn} onToggle={(kind, on) => void toggle(kind, on)} busy={busy} loading={loading} />
      {error && <p role="alert" className="mt-2 flex items-start gap-1.5 text-[12px] text-destructive"><CircleAlertIcon className="mt-0.5 size-3.5 shrink-0" />{error}</p>}
      <p className="mt-2 text-[12px] text-faint">The crew plans and publishes only on channels that are on. Turning one off stops new posts and replies there; drafts stay in Content.</p>
    </Card>
  )
}

function SettingsPane({ settings }: { settings: CampaignSettings }) {
  const { setView } = useStore()
  const [saving, setSaving] = React.useState(false)
  const [runError, setRunError] = React.useState("")
  const rows = [
    // The prototype's schedule rows only in mock mode: live has no such schedules yet.
    ...(IS_MOCK
      ? [
          { k: "Morning summary", v: "Chief · every day 08:00 (Vietnam time)" },
          { k: "Weekly report", v: "Scout · every Monday 09:00" },
          { k: "Metrics refresh", v: "Scout · every hour" },
        ]
      : []),
    { k: "Budget", v: `$${settings.budgetPerDay} per day · pause and ask at 100%` },
    { k: "Workflows", v: "Social post · Comment reply · Research" },
  ]
  async function togglePause() {
    setSaving(true)
    setRunError("")
    const result = await settings.setPaused(!settings.paused)
    setSaving(false)
    if (!result.ok) setRunError(result.error ?? "Could not change the campaign status.")
  }
  return (
    <div className="mx-auto flex max-w-[900px] flex-col gap-4 px-4 py-5 @3xl:px-6">
      <Card title="Crew">
        <div className="flex flex-wrap gap-2">
          {AGENTS.map((a) => <span key={a.id} className="inline-flex items-center gap-1.5 rounded-full border bg-card py-1 pr-2.5 pl-1 text-[12.5px]"><AgentAvatar id={a.id} size={20} />{a.name}</span>)}
          <button onClick={() => setView("agents")} className="inline-flex items-center gap-1 rounded-full px-2.5 text-[12.5px] font-medium text-primary">Edit agents <ArrowRightIcon className="size-3.5" /></button>
        </div>
      </Card>
      <ReplyModeCard settings={settings} />
      <ChannelSwitchesCard settings={settings} />
      <Card title="Schedule and rules">
        <div className="flex flex-col divide-y rounded-lg border">
          {rows.map((r) => <div key={r.k} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-3 py-2.5 text-[13px]"><span className="w-40 shrink-0 font-medium">{r.k}</span><span className="text-muted-foreground">{r.v}</span></div>)}
        </div>
      </Card>
      <PlanCard settings={settings} />
      <Card title="Run" action={<span className={cn("text-[12px] font-medium", settings.paused ? "text-muted-foreground" : "text-success")}>{settings.paused ? "Paused" : "Running"}</span>}>
        <div className="flex flex-wrap gap-2">
          <button onClick={() => void togglePause()} disabled={saving} className="inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-[13px] font-medium hover:border-border-strong disabled:opacity-60">{saving ? <Loader2Icon className="size-4 animate-spin" /> : settings.paused ? <PlayIcon className="size-4" /> : <PauseIcon className="size-4" />}{settings.paused ? "Resume campaign" : "Pause campaign"}</button>
          <button className="inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-[13px] font-medium hover:border-border-strong"><RefreshCwIcon className="size-4" />Use as template</button>
          <button className="inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-[13px] text-muted-foreground hover:bg-accent"><SparklesIcon className="size-4" />End and write summary</button>
        </div>
        {runError && <p role="alert" className="mt-2 flex items-start gap-1.5 text-[12px] text-destructive"><CircleAlertIcon className="mt-0.5 size-3.5 shrink-0" />{runError}</p>}
        <p className="mt-2 text-[12px] text-faint">Pausing stops new tasks from being claimed. Running turns finish first.</p>
      </Card>
    </div>
  )
}

/** How Coco replies to comments (#125): auto, approve each reply, or templates only. */
function ReplyModeCard({ settings }: { settings: CampaignSettings }) {
  const [error, setError] = React.useState("")
  const active = REPLY_MODE_OPTIONS.find((option) => option.id === settings.replyMode) ?? REPLY_MODE_OPTIONS[1]
  async function pick(id: (typeof REPLY_MODE_OPTIONS)[number]["id"]) {
    setError("")
    const result = await settings.setReplyMode(id)
    if (!result.ok) setError(result.error ?? "Could not change the reply mode.")
  }
  return (
    <Card title="Comment replies" icon={MessageCircleReplyIcon}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <span className="text-[13px] font-medium">Replies:</span>
        <div role="radiogroup" aria-label="Replies" className="inline-flex rounded-lg border bg-card p-0.5">
          {REPLY_MODE_OPTIONS.map((option) => (
            <button
              key={option.id}
              role="radio"
              aria-checked={option.id === active.id}
              onClick={() => void pick(option.id)}
              className={cn("h-8 rounded-md px-3 text-[13px] font-medium", option.id === active.id ? "bg-foreground text-white" : "text-muted-foreground hover:text-foreground")}
            >
              {option.label}
            </button>
          ))}
        </div>
      </div>
      <p className="mt-2 text-[12.5px] leading-5 text-muted-foreground">{active.hint}</p>
      {error && <p role="alert" className="mt-2 flex items-start gap-1.5 text-[12px] text-destructive"><CircleAlertIcon className="mt-0.5 size-3.5 shrink-0" />{error}</p>}
      <p className="mt-1 text-[12px] text-faint">Spam gets no reply in any mode, and a reply that breaks the brand rules always waits for you.</p>
    </Card>
  )
}

/** The plan fields the owner can change: budget, length, launch date and target. */
function PlanCard({ settings }: { settings: CampaignSettings }) {
  const saved = React.useMemo(
    () => ({
      budget: String(settings.budgetPerDay),
      days: String(settings.plan.days),
      launch: settings.plan.launch,
      target: settings.plan.signupTarget,
    }),
    [settings.budgetPerDay, settings.plan.days, settings.plan.launch, settings.plan.signupTarget],
  )
  // The form starts from the stored plan and keeps what the owner typed; when
  // the stored plan changes (a save, or the campaign row arriving) it resets.
  const key = `${settings.campaignId}|${saved.budget}|${saved.days}|${saved.launch}|${saved.target}`
  const [draft, setDraft] = React.useState<null | ({ key: string } & typeof saved)>(null)
  const form = draft?.key === key ? draft : { key, ...saved }
  const edit = (patch: Partial<typeof saved>) => {
    setDraft({ ...form, ...patch })
    setSavedNotice(false)
    setError("")
  }
  const [saving, setSaving] = React.useState(false)
  const [savedNotice, setSavedNotice] = React.useState(false)
  const [error, setError] = React.useState("")

  const change: PlanSettings = { ...settings.plan, days: Number(form.days), launch: form.launch, signupTarget: form.target }
  const problem = planProblem(change, Number(form.budget))

  async function save(e: React.FormEvent) {
    e.preventDefault()
    if (problem || saving) return
    setSaving(true)
    setError("")
    setSavedNotice(false)
    const result = await settings.savePlan(change, Number(form.budget))
    setSaving(false)
    if (result.ok) setSavedNotice(true)
    else setError(result.error ?? "Could not save the plan.")
  }

  const field = "h-9 w-full rounded-lg border bg-card px-2.5 text-[13px] text-foreground"
  return (
    <Card title="Plan" action={<span className="hidden text-[12px] text-faint @2xl:inline">Budget, length, launch date and target</span>}>
      <form onSubmit={save} className="flex flex-col gap-3">
        <div className="grid gap-3 @lg:grid-cols-2">
          <label className="flex flex-col gap-1 text-[12.5px]"><span className="font-medium">Budget per day <span className="font-normal text-faint">USD</span></span><input type="number" min="1" step="1" value={form.budget} onChange={(e) => edit({ budget: e.target.value })} className={field} /></label>
          <label className="flex flex-col gap-1 text-[12.5px]"><span className="font-medium">Campaign length <span className="font-normal text-faint">days</span></span><input type="number" min="1" step="1" value={form.days} onChange={(e) => edit({ days: e.target.value })} className={field} /></label>
          <div className="flex flex-col gap-1 text-[12.5px]"><span className="font-medium">Launch date</span><DatePicker value={form.launch} onChange={(value) => edit({ launch: value })} ariaLabel="Launch date" size="md" className="w-full" /></div>
          <label className="flex flex-col gap-1 text-[12.5px]"><span className="font-medium">Email sign-up target</span><input value={form.target} onChange={(e) => edit({ target: e.target.value })} className={field} /></label>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="submit" disabled={!!problem || saving} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-primary px-3 text-[13px] font-medium text-white disabled:opacity-60">{saving ? <Loader2Icon className="size-4 animate-spin" /> : <SaveIcon className="size-4" />}Save plan</button>
          {problem && !error && <span className="text-[12.5px] text-muted-foreground">{problem}</span>}
          {!problem && savedNotice && <span className="text-[12.5px] text-success">Plan saved. The crew uses the new numbers from the next task.</span>}
          {error && <span role="alert" className="text-[12.5px] text-destructive">{error}</span>}
        </div>
      </form>
    </Card>
  )
}

/* ---------------- Files ---------------- */

function fileIcon(file: CampaignFile): React.ElementType {
  if (file.kind === "table") return TableIcon
  if (file.kind === "plan") return BracesIcon
  if (file.kind === "image" || file.mimeType.startsWith("image/")) return ImageIcon
  if (file.kind === "doc" || file.mimeType.startsWith("text/")) return FileTextIcon
  return FileIcon
}

function fileDate(iso: string): string {
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString("en-US", { month: "short", day: "numeric" })
}

/** Files from the `files` table (Storage) above the brief the crew works from. */
function FilesPane({ campaignId }: { campaignId: string | null }) {
  const live = useCampaignFiles(campaignId)
  const input = React.useRef<HTMLInputElement>(null)
  const [added, setAdded] = React.useState<CampaignFile[]>([])
  const [busy, setBusy] = React.useState<"upload" | string | null>(null)
  const [error, setError] = React.useState("")
  // A fresh upload shows at once; realtime brings it in for every other tab.
  const files = [...added.filter((file) => !live.some((row) => row.id === file.id)), ...live]

  async function onPick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ""
    if (!file) return
    if (!campaignId) {
      setError("The campaign is still loading. Try again in a moment.")
      return
    }
    setBusy("upload")
    setError("")
    const result = await uploadCampaignFile(campaignId, file)
    setBusy(null)
    if (!result.ok) {
      setError(result.error ?? "Upload failed.")
      return
    }
    if (result.file) setAdded((current) => [result.file as CampaignFile, ...current])
  }

  async function onDownload(file: CampaignFile) {
    setBusy(file.id)
    setError("")
    const result = await downloadCampaignFile(file)
    setBusy(null)
    if (!result.ok) setError(result.error ?? "Download failed.")
  }

  const { setCampaignTab, setView } = useStore()
  const workspaceId = useCampaignWorkspace(campaignId)
  // "Pick files from Drive" shows once the project connected Google Drive with file reading on.
  const { rows: connectionRows } = useLiveRows("connections")
  const driveConnected = connectionRows.some(
    (c) => c.workspace_id === workspaceId && c.provider === "google" && c.capabilities.includes("drive_read") && ["connected", "limited", "needs_attention"].includes(c.status),
  )
  // Generated images are kept here; Drive keeps a copy once it is linked with "Save the crew's work" (owner 12/2026).
  const driveSaves = connectionRows.some(
    (c) => c.workspace_id === workspaceId && c.provider === "google" && c.capabilities.includes("drive_write") && ["connected", "limited", "needs_attention"].includes(c.status),
  )
  const groups = (["notes", "images", "uploads", "drive"] as FileGroup[])
    .map((g) => ({ g, items: files.filter((f) => fileGroup(f) === g) }))
    // The Drive group only shows once files were picked from Drive.
    .filter(({ g, items }) => g !== "drive" || items.length > 0)
  return (
    <div className="@container min-h-0 flex-1 overflow-y-auto">
      <div className="grid w-full gap-4 px-4 py-5 @3xl:px-6 @5xl:grid-cols-[minmax(0,1fr)_340px]">
        <section className="flex min-h-[70vh] min-w-0 flex-col overflow-hidden rounded-xl border bg-card" data-testid="brief-reader">
          <div className="flex items-center gap-2 border-b px-4 py-3">
            <ScrollTextIcon className="size-4 text-primary" />
            <h2 className="text-[14px] font-semibold">What the crew works from</h2>
            <span className="text-[12px] text-faint">Brief, personas, plan and posts: every agent reads these.</span>
          </div>
          <div className="min-h-0 flex-1 [&>div]:border-l-0"><Canvas embedded /></div>
        </section>

        <aside className="flex min-w-0 flex-col gap-4" data-testid="files-side">
          <button onClick={() => input.current?.click()} disabled={busy === "upload"} className="flex flex-col items-center gap-1.5 rounded-xl border-2 border-dashed bg-card px-4 py-5 text-center hover:border-primary/50 disabled:opacity-60">
            {busy === "upload" ? <Loader2Icon className="size-5 animate-spin text-primary" /> : <UploadIcon className="size-5 text-primary" />}
            <span className="text-[13.5px] font-medium">{busy === "upload" ? "Uploading…" : "Upload a file for the crew"}</span>
            <span className="text-[12px] text-faint">A brief, a persona sheet, a price list. Every agent can read it.</span>
          </button>
          <input ref={input} type="file" onChange={onPick} aria-label="Upload a campaign file" className="hidden" />
          {workspaceId && driveConnected && <DrivePicker workspaceId={workspaceId} campaignId={campaignId} compact />}
          {error && <p role="alert" className="flex items-start gap-1.5 text-[12px] text-destructive"><CircleAlertIcon className="mt-0.5 size-3.5 shrink-0" />{error}</p>}
          {groups.map(({ g, items }) => (
            <section key={g} className="rounded-xl border bg-card">
              <h3 className="flex items-center justify-between border-b px-3 py-2 text-[13px] font-semibold">{FILE_GROUP_LABEL[g]}<span className="text-[12px] font-normal text-faint">{items.length}</span></h3>
              {g === "images" && !driveSaves && (
                <div className="flex items-start gap-2 border-b bg-primary-soft/40 px-3 py-2.5" data-testid="drive-link-prompt">
                  <CloudUploadIcon className="mt-0.5 size-4 shrink-0 text-primary" />
                  <span className="min-w-0 flex-1 text-[12px] text-muted-foreground">Every image the crew makes is kept here. Link Google Drive to keep a copy in your own Drive too.</span>
                  <button onClick={() => setView("connections")} className="h-7 shrink-0 rounded-md bg-primary px-2 text-[12px] font-medium text-white hover:bg-primary-hover">Link Drive</button>
                </div>
              )}
              {items.length === 0 ? (
                <p className="px-3 py-3 text-[12.5px] text-muted-foreground">{g === "uploads" ? "Nothing uploaded yet." : g === "images" ? "Images the crew makes and page-check screenshots appear here." : "Notes the crew writes appear here."}</p>
              ) : (
                <ul className="divide-y">
                  {items.map((file) => {
                    const Icon = fileIcon(file)
                    return (
                      <li key={file.id} className="flex items-center gap-2.5 px-3 py-2">
                        <span className="grid size-8 shrink-0 place-items-center rounded-md bg-muted text-muted-foreground"><Icon className="size-4" /></span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[13px] font-medium" title={file.name}>{friendlyFileName(file)}</span>
                          <span className="block truncate text-[11.5px] text-faint">{formatFileSize(file.size)}{file.createdBy ? ` · ${file.createdBy}` : ""}{fileDate(file.createdAt) ? ` · ${fileDate(file.createdAt)}` : ""}</span>
                        </span>
                        {file.name === "website-audit" && <button onClick={() => setCampaignTab("website")} className="h-7 shrink-0 rounded-md bg-foreground px-2 text-[12px] font-medium text-background">Open</button>}
                        <button onClick={() => void onDownload(file)} disabled={busy !== null} aria-label={`${file.kind === "gdrive" ? "Open" : "Download"} ${file.name}`} title={file.kind === "gdrive" ? "Open in Google Drive" : "Download"} className="grid size-7 shrink-0 place-items-center rounded-md border hover:border-border-strong disabled:opacity-60">{busy === file.id ? <Loader2Icon className="size-3.5 animate-spin" /> : <DownloadIcon className="size-3.5" />}</button>
                      </li>
                    )
                  })}
                </ul>
              )}
            </section>
          ))}
        </aside>
      </div>
    </div>
  )
}

export type { InboxItem }
