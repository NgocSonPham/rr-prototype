"use client"

import { readableMessage, spans } from "../lib/message-text"
import * as React from "react"
import { AlertTriangleIcon, Loader2Icon, SquareIcon, ArrowRightIcon, CheckIcon, FileTextIcon, RotateCcwIcon, UserRoundCogIcon, XIcon, XCircleIcon } from "lucide-react"
import { useStore } from "@/lib/store"
import { AGENTS, AgentId, TaskState, agent } from "@/lib/mock"
import { WORKFLOWS } from "@/lib/workflows"
import { IS_MOCK } from "@/lib/data"
import { useTaskDetail, reviseTask } from "@/lib/data/tasks"
import { useTaskView } from "@/lib/data/use-task-view"
import { controlTask, logHealth, useTaskLog } from "@/lib/data/task-log"
import type { TaskDetail as LiveDetail, TaskEnd } from "@/lib/data/tasks"
import { AgentAvatar } from "@/components/agent"
import { Composer } from "@/components/composer"
import { TaskStateBadge } from "@/components/views/campaign"
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet"
import { cn } from "@/lib/utils"
import { formatClock } from "@/lib/time"

const FLOW: Record<string, { wf: string; steps: string[]; at: number }> = {
  T1: { wf: "Research", steps: ["Search", "Synthesize", "Chief review", "Done"], at: 3 },
  T2: { wf: "Brand", steps: ["Draft guide", "You review", "Done"], at: 2 },
  T3: { wf: "Social post", steps: ["Draft", "Ollie review", "Schedule", "Your approval", "Publish", "Done"], at: 1 },
  T4: { wf: "Social post", steps: ["Draft", "Ollie review", "Schedule", "Your approval", "Publish", "Done"], at: 1 },
  T5: { wf: "Social post", steps: ["Draft", "Ollie review", "Schedule", "Your approval", "Publish", "Done"], at: 3 },
  T6: { wf: "Browser QA", steps: ["Open page", "Test form", "Report", "Done"], at: 2 },
  T7: { wf: "Social post", steps: ["Draft", "Ollie review", "Schedule", "Your approval", "Publish", "Done"], at: 4 },
  T8: { wf: "Comment reply", steps: ["Classify", "Reply or ask you", "Capture lead", "Done"], at: 1 },
}

const BRIEF: Record<string, string> = {
  T1: "Find who buys investing books in Vietnam and Singapore. Output 3 personas and a message matrix with hooks.",
  T2: "Write the voice guide from workoptional.ai and the last 20 Daily issues. Ban return promises.",
  T3: "Draft 12 week-1 posts, 4 per persona, Facebook and Instagram, with visual briefs. Use the matrix.",
  T4: "Score each week-1 post against the voice guide. Fail under 90 with exact fixes.",
  T5: "Pick times per persona (max 3 a day per channel) and send posts to the approval queue.",
  T6: "Open the landing page at phone width, submit a test lead, report layout bugs.",
  T7: "Publish approved posts at their scheduled time to the Facebook Page and Instagram.",
  T8: "Reply to comments from templates. Anything off-template goes to you. Capture leads.",
}

export function TaskDrawer() {
  const { openTask, setOpenTask } = useStore()
  return (
    <Sheet open={!!openTask} onOpenChange={(o) => !o && setOpenTask(null)}>
      <SheetContent side="right" className="w-full gap-0 p-0 sm:max-w-[560px]" showCloseButton={false}>
        <SheetTitle className="sr-only">Task</SheetTitle>
        {openTask && <TaskDetail id={openTask} />}
      </SheetContent>
    </Sheet>
  )
}

/** Same layout for both sources; only the data changes (mock store vs Supabase). */
function TaskDetail({ id }: { id: string }) {
  const live = useTaskDetail(id)
  if (IS_MOCK) return <MockTaskDetail id={id} />
  return <LiveTaskDetail detail={live} />
}

function TaskHeader({ id, agentId, state, end, round, deps, title, cost, onOpenTask }: {
  id: string; agentId: AgentId; state: TaskState; end?: TaskEnd | undefined; round?: number; deps: string[]; title: string; cost: string; onOpenTask: (id: string) => void
}) {
  const { setOpenTask, setAgentSheet } = useStore()
  return (
    <div className="border-b px-4 py-3">
      <div className="flex items-center gap-2">
        <span className="rounded bg-muted px-1.5 font-mono text-[12px] text-muted-foreground">#{id}</span>
        <TaskStateBadge s={state} round={round} end={end ?? null} />
        <button aria-label="Close" onClick={() => setOpenTask(null)} className="ml-auto grid size-7 place-items-center rounded-md text-muted-foreground hover:bg-accent"><XIcon className="size-4" /></button>
      </div>
      <h2 className="mt-1.5 text-[17px] font-semibold">{title}</h2>
      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12.5px] text-muted-foreground">
        <button onClick={() => setAgentSheet(agentId)} className="inline-flex items-center gap-1.5 hover:text-foreground"><AgentAvatar id={agentId} size={18} />{agent(agentId).name}</button>
        {deps.length > 0 && <span>After {deps.map((d) => <button key={d} onClick={() => onOpenTask(d)} className="ml-1 font-mono text-primary">#{d}</button>)}</span>}
        <span>Cost ${cost}</span>
      </div>
    </div>
  )
}

function MockTaskDetail({ id }: { id: string }) {
  const { setOpenTask, taskState, threads, rounds, taskSend, setCampaignTab, lane } = useStore()
  const t = useTaskView().tasks.find((x) => x.id === id)!
  const s = taskState(t)
  const f = FLOW[id]
  const wf = WORKFLOWS.find((w) => w.name === f.wf)
  const round = rounds[id] ?? 1
  const at = s === "completed" ? f.steps.length - 1 : s === "blocked" || s === "submitted" ? -1 : f.at
  const msgs = threads[id] ?? []
  const fromLane = lane.filter((l) => l.from === t.agent && (l.t >= t.start && l.t <= t.end)).slice(-3)
  const end = React.useRef<HTMLDivElement>(null)
  React.useEffect(() => { end.current?.scrollIntoView({ behavior: "smooth", block: "end" }) }, [msgs.length])
  return (
    <div className="flex h-full flex-col">
      <TaskHeader id={t.id} agentId={t.agent} state={s} round={rounds[id]} deps={t.deps} title={t.title} cost={(0.08 + (t.end - t.start) * 0.05).toFixed(2)} onOpenTask={setOpenTask} />

      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="flex flex-col gap-4 p-4">
          <section>
            <h3 className="mb-1 text-[12px] font-semibold tracking-wide text-faint uppercase">Brief from Chief</h3>
            <p className="text-[13.5px] leading-6">{BRIEF[id]}</p>
          </section>

          <section>
            <div className="mb-2 flex items-center gap-2">
              <h3 className="text-[12px] font-semibold tracking-wide text-faint uppercase">Workflow · {f.wf}</h3>
              {round > 1 && <span className="rounded-full bg-warning-soft px-1.5 text-[11px] font-medium text-warning">round {round} of {wf?.columns.flat().find((n) => n.onFail)?.onFail?.maxRounds ?? 2}</span>}
              <button onClick={() => { setOpenTask(null); window.location.hash = "workflows" }} className="ml-auto text-[12px] font-medium text-primary">Rules</button>
            </div>
            <Steps steps={f.steps} at={at} />
          </section>

          {t.output && s === "completed" && (
            <section>
              <h3 className="mb-1.5 text-[12px] font-semibold tracking-wide text-faint uppercase">Output</h3>
              <button onClick={() => { setOpenTask(null); setCampaignTab("files") }} className="flex w-full items-center gap-2.5 rounded-lg border p-2.5 text-left hover:border-border-strong">
                <span className="grid size-8 place-items-center rounded-md bg-muted"><FileTextIcon className="size-4 text-muted-foreground" /></span>
                <span className="text-[13px] font-medium">{t.output}</span>
                <ArrowRightIcon className="ml-auto size-4 text-faint" />
              </button>
            </section>
          )}

          <section>
            <h3 className="mb-2 text-[12px] font-semibold tracking-wide text-faint uppercase">Thread</h3>
            <div className="flex flex-col gap-3">
              {fromLane.map((l) => (
                <Msg key={l.id} from={l.from} at={`Day ${Math.max(1, Math.round(l.t / 3))} · lane`} text={l.text} />
              ))}
              {msgs.map((m) => <Msg key={m.id} from={m.from} at={m.at} text={m.text} />)}
              {fromLane.length === 0 && msgs.length === 0 && <p className="text-[13px] text-faint">No messages yet. Write below to steer this task; @mention the agent to ask for a change.</p>}
              <div ref={end} />
            </div>
          </section>
        </div>
      </div>

      <div className="border-t p-3">
        <div className="mb-2 flex flex-wrap gap-1.5">
          <Action icon={RotateCcwIcon}>Retry</Action>
          <Action icon={UserRoundCogIcon}>Reassign</Action>
          <Action icon={XCircleIcon}>Cancel</Action>
        </div>
        <Composer placeholder={`@${agent(t.agent).name} what should change?`} onSubmit={(text) => taskSend(id, text.includes("@") ? text : `@${agent(t.agent).name} ${text}`)} />
      </div>
    </div>
  )
}

function LiveTaskDetail({ detail }: { detail: LiveDetail }) {
  const { setOpenTask, setCampaignTab } = useStore()
  const t = detail.task
  const end = React.useRef<HTMLDivElement>(null)
  React.useEffect(() => { end.current?.scrollIntoView({ behavior: "smooth", block: "end" }) }, [detail.thread.length])
  if (!t) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2 p-6 text-center">
        <p className="text-[13.5px] font-medium">Task not found</p>
        <p className="text-[12.5px] text-faint">This task is not in the campaign any more.</p>
        <button onClick={() => setOpenTask(null)} className="mt-1 h-8 rounded-lg border px-3 text-[13px] font-medium hover:border-border-strong">Close</button>
      </div>
    )
  }
  const workflow = WORKFLOWS.find((w) => w.name === detail.workflow || w.name.toLowerCase().includes(detail.workflow.toLowerCase()))
  const maxRounds = workflow?.columns.flat().find((n) => n.onFail)?.onFail?.maxRounds ?? 2
  return (
    <div className="flex h-full flex-col">
      <TaskHeader id={t.id} agentId={t.agent} state={detail.state} end={detail.end} round={detail.round} deps={t.deps} title={t.title} cost={(0.08 + (t.end - t.start) * 0.05).toFixed(2)} onOpenTask={setOpenTask} />

      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="flex flex-col gap-4 p-4">
          <section>
            <h3 className="mb-1 text-[12px] font-semibold tracking-wide text-faint uppercase">Brief from Chief</h3>
            <p className="text-[13.5px] leading-6">{detail.brief || "No brief saved for this task yet."}</p>
          </section>

          <section>
            <div className="mb-2 flex items-center gap-2">
              <h3 className="text-[12px] font-semibold tracking-wide text-faint uppercase">Workflow · {detail.workflow || "Task"}</h3>
              {detail.round > 1 && <span className="rounded-full bg-warning-soft px-1.5 text-[11px] font-medium text-warning">round {detail.round} of {maxRounds}</span>}
              <button onClick={() => { setOpenTask(null); window.location.hash = "workflows" }} className="ml-auto text-[12px] font-medium text-primary">Rules</button>
            </div>
            {detail.steps.length > 0 ? (
              <Steps steps={detail.steps} at={detail.step} />
            ) : (
              <p className="text-[13px] text-faint">{detail.workflow ? `${detail.workflow} has no steps in the workflow library yet.` : "No workflow set for this task."}</p>
            )}
          </section>

          {t.output && detail.state === "completed" && (
            <section>
              <h3 className="mb-1.5 text-[12px] font-semibold tracking-wide text-faint uppercase">Output</h3>
              <button onClick={() => { setOpenTask(null); setCampaignTab("files") }} className="flex w-full items-center gap-2.5 rounded-lg border p-2.5 text-left hover:border-border-strong">
                <span className="grid size-8 place-items-center rounded-md bg-muted"><FileTextIcon className="size-4 text-muted-foreground" /></span>
                <span className="text-[13px] font-medium">{t.output}</span>
                <ArrowRightIcon className="ml-auto size-4 text-faint" />
              </button>
            </section>
          )}

          {detail.taskId && <LiveLog taskId={detail.taskId} />}

          <section>
            <h3 className="mb-2 text-[12px] font-semibold tracking-wide text-faint uppercase">Thread</h3>
            <div className="flex flex-col gap-3">
              {detail.thread.map((m) => <Msg key={m.id} from={m.sender} at={m.at} text={m.text} />)}
              {detail.thread.length === 0 && <p className="text-[13px] text-faint">No messages yet. Write below to steer this task; @mention the agent to ask for a change.</p>}
              <div ref={end} />
            </div>
          </section>
        </div>
      </div>

      <div className="border-t p-3">
        <Composer taskId={detail.taskId ?? undefined} placeholder={`@${agent(t.agent).name} what should change?`} onSubmit={(text) => { if (detail.taskId) void reviseTask(detail.taskId, text).finally(detail.refresh) }} />
      </div>
    </div>
  )
}

/** What the step's agent is doing right now: its latest tool calls, and whether it still moves. */
function LiveLog({ taskId }: { taskId: string }) {
  const log = useTaskLog(taskId)
  const [now, setNow] = React.useState(() => Date.now())
  React.useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 15_000)
    return () => window.clearInterval(t)
  }, [])
  const [busy, setBusy] = React.useState<"restart" | "stop" | null>(null)
  const [error, setError] = React.useState<string | null>(null)
  if (!log.state) return null
  const health = logHealth(log.state, log.lastAt, now)
  const act = (action: "restart" | "stop") => {
    setBusy(action)
    setError(null)
    void controlTask(taskId, action).then((e) => {
      setError(e)
      setBusy(null)
    })
  }
  const canStop = log.state === "working" || log.state === "submitted" || log.state === "input-required"
  const canRestart = health.kind === "stuck" || log.state === "failed"
  const tone =
    health.kind === "stuck" ? "border-destructive/40 bg-destructive/5 text-destructive"
      : health.kind === "quiet" ? "border-warning/40 bg-warning-soft text-warning"
      : health.kind === "active" ? "border-primary/30 bg-primary-soft/50 text-primary"
      : "bg-muted text-muted-foreground"
  return (
    <section data-testid="task-live-log">
      <h3 className="mb-2 text-[12px] font-semibold tracking-wide text-faint uppercase">Live log</h3>
      <div className={cn("mb-2 flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-[12.5px] font-medium", tone)}>
        {health.kind === "active" && <span className="size-2 animate-pulse rounded-full bg-current" />}
        {health.kind === "stuck" && <AlertTriangleIcon className="size-3.5" />}
        <span className="min-w-0 flex-1">{health.label}</span>
        {canRestart && <button onClick={() => act("restart")} disabled={busy !== null} className="inline-flex h-6 shrink-0 items-center gap-1 rounded-md border bg-card px-2 text-[12px] font-medium text-foreground hover:border-border-strong disabled:opacity-60" data-testid="task-restart">{busy === "restart" ? <Loader2Icon className="size-3 animate-spin" /> : <RotateCcwIcon className="size-3" />}Run again</button>}
        {canStop && <button onClick={() => act("stop")} disabled={busy !== null} className="inline-flex h-6 shrink-0 items-center gap-1 rounded-md border bg-card px-2 text-[12px] font-medium text-foreground hover:border-border-strong disabled:opacity-60" data-testid="task-stop">{busy === "stop" ? <Loader2Icon className="size-3 animate-spin" /> : <SquareIcon className="size-3" />}Stop</button>}
      </div>
      {error && <p className="mb-2 text-[12px] text-destructive">{error}</p>}
      {log.lines.length > 0 ? (
        <ol className="flex flex-col divide-y rounded-lg border text-[12.5px]">
          {log.lines.slice(0, 15).map((l) => (
            <li key={l.id} className="flex items-start gap-2 px-2.5 py-1.5">
              <span className="w-11 shrink-0 tabular-nums text-faint">{formatClock(l.at)}</span>
              <span className={cn("mt-1.5 size-1.5 shrink-0 rounded-full", l.status === "ok" ? "bg-success" : l.status === "error" ? "bg-destructive" : "bg-faint")} />
              <span className="min-w-0 flex-1">
                <span className="font-medium">{l.tool}</span>
                {l.what && <span className="text-muted-foreground"> · {l.what}</span>}
              </span>
              {l.ms !== null && <span className="shrink-0 tabular-nums text-faint">{l.ms < 1000 ? `${l.ms} ms` : `${(l.ms / 1000).toFixed(1)} s`}</span>}
            </li>
          ))}
        </ol>
      ) : (
        <p className="text-[13px] text-faint">{log.state === "submitted" ? "Nothing yet: this step has not started." : "No tool calls yet in this run."}</p>
      )}
    </section>
  )
}

function Steps({ steps, at }: { steps: string[]; at: number }) {
  return (
    <ol className="flex flex-wrap items-center gap-1">
      {steps.map((st, i) => (
        <li key={st} className="flex items-center gap-1">
          <span className={cn("inline-flex h-7 items-center gap-1 rounded-full border px-2.5 text-[12px] whitespace-nowrap", i < at ? "border-transparent bg-success-soft text-success" : i === at ? "border-primary bg-primary-soft font-medium text-primary" : "text-faint")}>
            {i < at && <CheckIcon className="size-3" />}{st}
          </span>
          {i < steps.length - 1 && <ArrowRightIcon className="size-3 text-faint" />}
        </li>
      ))}
    </ol>
  )
}

function Msg({ from, at, text }: { from: string; at: string; text: string }) {
  const you = from === "you"
  const known = you || AGENTS.some((a) => a.id === from)
  const name = you ? "You" : known ? agent(from as AgentId).name : from
  return (
    <div className={cn("flex gap-2.5", you && "flex-row-reverse")}>
      {known ? <AgentAvatar id={from as AgentId} size={24} /> : <span className="grid size-6 shrink-0 place-items-center rounded-full bg-muted text-[10px] font-medium uppercase text-muted-foreground">{from.slice(0, 2)}</span>}
      <div className={cn("max-w-[85%] min-w-0", you && "text-right")}>
        <div className="text-[11.5px] text-faint">{name} · {at}</div>
        <div className={cn("mt-0.5 inline-block rounded-2xl px-3 py-1.5 text-left text-[13.5px] leading-6 break-words whitespace-pre-line", you ? "rounded-br-md bg-primary-soft" : "bg-muted")}>
          {spans(readableMessage(text)).map((s, i) =>
            s.bold ? <strong key={i} className="font-semibold">{s.text}</strong> : s.code ? <code key={i} className="rounded bg-background/60 px-1 font-mono text-[12.5px]">{s.text}</code> : <span key={i}>{s.text}</span>,
          )}
        </div>
      </div>
    </div>
  )
}

function Action({ icon: Icon, children }: { icon: React.ElementType; children: React.ReactNode }) {
  return <button className="inline-flex h-7 items-center gap-1.5 rounded-md border px-2 text-[12.5px] text-muted-foreground hover:border-border-strong hover:text-foreground"><Icon className="size-3.5" />{children}</button>
}
