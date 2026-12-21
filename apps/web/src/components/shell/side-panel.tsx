"use client"

import * as React from "react"
import { XIcon, LockIcon, CircleDotIcon, CheckCircle2Icon, CircleIcon, HelpCircleIcon, LoaderIcon, XCircleIcon, BanIcon } from "lucide-react"
import { useStore } from "@/lib/store"
import { AGENTS, TaskState, agent } from "@/lib/mock"
import { IS_MOCK, useCampaign } from "@/lib/data"
import { useTaskView } from "@/lib/data/use-task-view"
import { useAgents } from "@/lib/data/use-agents"
import { AgentAvatar } from "@/components/agent"
import { cn } from "@/lib/utils"

const TITLE = { activity: "Agent activity", tasks: "Shared task list", budget: "Budget and cost", log: "Event log" }

export function SidePanel() {
  const { rightPanel, setRightPanel } = useStore()
  if (!rightPanel) return null
  return (
    <div className="flex h-full flex-col border-l bg-card">
      <div className="flex h-11 shrink-0 items-center border-b px-4">
        <span className="text-sm font-semibold">{TITLE[rightPanel]}</span>
        <button aria-label="Close panel" onClick={() => setRightPanel(null)} className="ml-auto grid size-7 place-items-center rounded-md text-muted-foreground hover:bg-accent">
          <XIcon className="size-4" />
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-3">
        {rightPanel === "activity" && <Activity />}
        {rightPanel === "tasks" && <Tasks />}
        {rightPanel === "budget" && <Budget />}
        {rightPanel === "log" && <Log />}
      </div>
    </div>
  )
}

const STATE_LABEL = { idle: "Idle", working: "Working", waiting: "Waiting for you" }

function Activity() {
  const { agentState, setAgentSheet, lane, phase } = useStore()
  // Live: the agents rows (real model names), not the prototype's crew config.
  const crew = useAgents()
  return (
    <div className="flex flex-col gap-1">
      <p className="mb-2 px-1 text-[12.5px] text-muted-foreground">Click an agent to read its own transcript and message it directly.</p>
      {crew.map((a) => {
        const st = agentState[a.id]
        const last = [...lane].reverse().find((l) => l.from === a.id)
        return (
          <button key={a.id} onClick={() => setAgentSheet(a.id)} className="flex items-start gap-2.5 rounded-lg p-2 text-left hover:bg-accent">
            <AgentAvatar id={a.id} state={st} size={30} />
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-1.5 text-[13px] font-semibold">
                {a.name}
                <span className={cn("ml-auto rounded-full px-1.5 py-px text-[11px] font-medium", st === "working" ? "bg-success-soft text-success" : st === "waiting" ? "bg-warning-soft text-warning" : "bg-muted text-muted-foreground")}>{STATE_LABEL[st]}</span>
              </span>
              <span className="block text-[12px] text-faint">{a.role} · {a.model}</span>
              {phase === "running" && last && <span className="mt-1 line-clamp-2 block text-[12.5px] text-muted-foreground">{last.text}</span>}
            </span>
          </button>
        )
      })}
    </div>
  )
}

export const TASK_STATE: Record<TaskState, { label: string; icon: React.ElementType; cls: string }> = {
  blocked: { label: "Blocked", icon: LockIcon, cls: "text-faint" },
  submitted: { label: "Ready", icon: CircleIcon, cls: "text-muted-foreground" },
  working: { label: "Working", icon: LoaderIcon, cls: "text-success" },
  "input-required": { label: "Needs you", icon: HelpCircleIcon, cls: "text-warning" },
  completed: { label: "Done", icon: CheckCircle2Icon, cls: "text-primary" },
}

/** A step that ended badly: the board folds it into "blocked", but a step's own detail says what happened. */
export type TaskEnd = "failed" | "canceled"

const TASK_END: Record<TaskEnd, { label: string; icon: React.ElementType; cls: string }> = {
  failed: { label: "Failed", icon: XCircleIcon, cls: "text-destructive" },
  canceled: { label: "Canceled", icon: BanIcon, cls: "text-faint" },
}

/** The label, icon and colour of a step's state: "Failed" / "Canceled" win over the folded "Blocked". */
export function taskStateView(state: TaskState, end?: TaskEnd | null): { label: string; icon: React.ElementType; cls: string } {
  return end ? TASK_END[end] : TASK_STATE[state]
}

function Tasks() {
  const { setAgentSheet, setOpenTask } = useStore()
  const { tasks, stateOf } = useTaskView()
  return (
    <div className="flex flex-col gap-1.5">
      <p className="mb-1 px-1 text-[12.5px] text-muted-foreground">Only Chief creates tasks. An agent claims a ready task with a lock, so no two agents take the same one. Blocked tasks wait for their dependencies.</p>
      {tasks.length === 0 && <p className="p-2 text-[13px] text-muted-foreground">No tasks yet. Chief creates them when a campaign starts.</p>}
      {tasks.map((t) => {
        const st = stateOf(t)
        const S = TASK_STATE[st]
        return (
          <div key={t.id} role="button" tabIndex={0} onClick={(e) => { if (!(e.target as HTMLElement).closest("button")) setOpenTask(t.id) }} className="cursor-pointer rounded-lg border p-2.5 hover:border-border-strong">
            <div className="flex items-center gap-2">
              <S.icon className={cn("size-4 shrink-0", S.cls, st === "working" && "animate-spin [animation-duration:2.5s]")} />
              <span className="font-mono text-[11px] text-faint">{t.id}</span>
              <span className="truncate text-[13px] font-medium">{t.title}</span>
              <span className={cn("ml-auto shrink-0 text-[11.5px] font-medium", S.cls)}>{S.label}</span>
            </div>
            <div className="mt-1.5 flex items-center gap-2 text-[12px] text-faint">
              <button onClick={() => setAgentSheet(t.agent)} className="inline-flex items-center gap-1 hover:text-foreground">
                <AgentAvatar id={t.agent} size={16} /> {agent(t.agent).name}
              </button>
              {t.deps.length > 0 && <span>· after {t.deps.join(", ")}</span>}
              {st === "completed" && t.output && <span className="ml-auto truncate">→ {t.output}</span>}
            </div>
          </div>
        )
      })}
    </div>
  )
}

function Budget() {
  const { cost: mockCost, phase } = useStore()
  const c = useCampaign()
  const cost = IS_MOCK ? mockCost : c.spend
  const total = IS_MOCK ? 40 : c.plan.budget.ai
  // Live mode stores one spend number per campaign, not one per agent: no split.
  const per = IS_MOCK ? AGENTS.map((a, i) => ({ a, v: phase === "running" ? +(cost * [0.22, 0.08, 0.3, 0.04, 0.06, 0.1, 0.2][i]).toFixed(2) : 0 })) : []
  return (
    <div className="flex flex-col gap-4 text-[13px]">
      <div className="rounded-lg border p-3">
        <div className="text-faint">AI spend this campaign</div>
        <div className="mt-1 text-2xl font-semibold">${cost.toFixed(2)} {total > 0 && <span className="text-sm font-normal text-faint">of ${total}</span>}</div>
        {total > 0 && <div className="mt-2 h-1.5 rounded-full bg-muted"><div className="h-full rounded-full bg-primary" style={{ width: `${Math.min(100, (cost / total) * 100)}%` }} /></div>}
        <div className="mt-2 text-[12px] text-faint">Agents stop and ask you before going over their daily cap.</div>
      </div>
      <div className="flex flex-col gap-2">
        {per.map(({ a, v }) => (
          <div key={a.id} className="flex items-center gap-2">
            <AgentAvatar id={a.id} size={20} />
            <span className="w-24 truncate">{a.name}</span>
            <span className="text-[12px] text-faint">{a.provider}</span>
            <span className="ml-auto font-mono text-[12px]">${v.toFixed(2)} / ${a.budgetPerDay}/day</span>
          </div>
        ))}
      </div>
    </div>
  )
}

export function Log() {
  const { lane: mockLane, phase } = useStore()
  const { tasks, stateOf } = useTaskView()
  const lane = IS_MOCK ? mockLane : []
  if (IS_MOCK && phase !== "running") return <p className="p-2 text-[13px] text-muted-foreground">Events show here once the plan runs.</p>
  const events: { k: string; t: string; d: string }[] = []
  lane.forEach((l) => {
    events.push({ k: l.kind === "artifact" ? "artifact_update" : l.kind === "ask" ? "status_update" : "message", t: `${l.from} → ${(l.to ?? ["lane"]).join(", ")}`, d: l.kind === "ask" ? "input-required" : l.artifact?.title ?? l.text.slice(0, 60) })
  })
  tasks.forEach((t) => {
    const s = stateOf(t)
    if (s !== "blocked" && s !== "submitted") events.push({ k: "status_update", t: `${t.id} ${t.agent}`, d: s })
  })
  if (events.length === 0) return <p className="p-2 text-[13px] text-muted-foreground">No events yet. They show here once the plan runs.</p>
  return (
    <div className="flex flex-col font-mono text-[11.5px]">
      <p className="mb-2 font-sans text-[12.5px] text-muted-foreground">Every message, status and artifact is an append-only event. The lane and this log are views over it.</p>
      {events.map((e, i) => (
        <div key={i} className="flex gap-2 border-b border-dashed py-1.5">
          <CircleDotIcon className="mt-0.5 size-3 shrink-0 text-faint" />
          <span className="w-28 shrink-0 text-primary">{e.k}</span>
          <span className="min-w-0 flex-1"><span className="text-foreground">{e.t}</span> <span className="text-faint">{e.d}</span></span>
        </div>
      ))}
    </div>
  )
}
