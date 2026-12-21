"use client"

// Plan & tasks as a flow on a canvas (Sonny 12/2026), like an automation
// builder: a trigger on top, the crew's steps as nodes joined in the order they
// run, scheduled and event jobs in their own small flows to the right. Drag to
// pan, zoom with the buttons or ctrl + scroll, click a node to read how it is
// set up (agent, when it runs, what it waits for, the tools it must use, its
// brief) and how its runs went. Read-only: Chief owns the plan.
import * as React from "react"
import { BellRingIcon, CalendarClockIcon, ExpandIcon, ExternalLinkIcon, MinusIcon, PlayIcon, PlusIcon, WrenchIcon, XIcon } from "lucide-react"
import { AgentAvatar } from "@/components/agent"
import { TASK_STATE, taskStateView } from "@/components/shell/side-panel"
import { formatDayTime } from "@/lib/time"
import { agent, type CrewTask, type TaskState } from "@/lib/mock"
import { layoutFlow, type FlowNode } from "@/lib/data/task-flow"
import { taskWhen, TASK_KIND_LABEL } from "@/lib/data/task-kinds"
import type { TaskSetup } from "@/lib/data/tasks"
import { useElementWidth } from "@/lib/use-size"
import { useViewFocus } from "@/lib/data/view-context"
import { cn } from "@/lib/utils"

const STATE_RING: Record<TaskState, string> = {
  blocked: "border-border",
  submitted: "border-border",
  working: "border-success ring-2 ring-success/25",
  "input-required": "border-warning ring-2 ring-warning/25",
  completed: "border-primary/40",
}

function TriggerNode({ n }: { n: Extract<FlowNode, { type: "start" | "trigger" }> }) {
  const Icon = n.type === "start" ? PlayIcon : n.kind === "recurring" ? CalendarClockIcon : BellRingIcon
  return (
    <div className="flex h-full items-center gap-2.5 rounded-xl border border-dashed bg-card/80 px-3">
      <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground"><Icon className="size-4" /></span>
      <span className="min-w-0">
        <span className="flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-faint uppercase"><span className="rounded bg-muted px-1">IF</span>{n.label}</span>
        <span className="block truncate text-[12.5px] text-muted-foreground">{n.detail}</span>
      </span>
    </div>
  )
}

function TaskNode({ n, state, setup, selected }: { n: Extract<FlowNode, { type: "task" }>; state: TaskState; setup?: TaskSetup; selected: boolean }) {
  const st = taskStateView(state, setup?.end)
  const Icon = st.icon
  const a = agent(n.task.agent)
  return (
    <div className={cn("flex h-full flex-col rounded-xl border bg-card shadow-sm transition-shadow hover:shadow-md", setup?.end === "failed" ? "border-destructive/50" : STATE_RING[state], selected && "outline-2 outline-offset-2 outline-primary")}>
      <div className="flex items-center gap-2 px-3 pt-2.5">
        <AgentAvatar id={n.task.agent} size={22} />
        <span className="text-[12px] text-muted-foreground"><span className="font-mono">{n.task.id}</span> · {a.name}</span>
        <span className={cn("ml-auto inline-flex items-center gap-1 text-[11.5px] font-medium", st.cls)}><Icon className={cn("size-3.5", state === "working" && "animate-spin")} />{st.label}</span>
      </div>
      <p className="line-clamp-2 px-3 pt-1.5 text-[13px] leading-snug font-medium">{n.task.title}</p>
      <div className="mt-auto flex items-center gap-1.5 border-t px-3 py-1.5 text-[11px] text-muted-foreground">
        <span className="inline-flex items-center gap-1 rounded bg-muted px-1.5 py-0.5" title="Tools it must use"><WrenchIcon className="size-3" />{setup?.tools.length ?? 0}</span>
        <span className="inline-flex items-center gap-1 rounded bg-muted px-1.5 py-0.5" title="Runs">↻ {setup?.runs.length ?? 0}</span>
        {n.task.deps.length > 0 && <span className="truncate">after {n.task.deps.join(", ")}</span>}
      </div>
    </div>
  )
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-[11.5px] font-semibold text-muted-foreground">{label}</span>
      <div className="text-[13px]">{children}</div>
    </div>
  )
}

function when(iso: string | null): string {
  return iso ? formatDayTime(iso) : "—"
}

function Properties({ n, state, states, setup, onClose, onOpenTask, onSelect }: { n: Extract<FlowNode, { type: "task" }>; state: TaskState; states: Record<string, TaskState>; setup?: TaskSetup; onClose: () => void; onOpenTask: () => void; onSelect: (id: string) => void }) {
  const [tab, setTab] = React.useState<"properties" | "activity">("properties")
  const t = n.task
  const runs = setup?.runs ?? []
  return (
    <aside className="flex h-full w-full flex-col border-l bg-card" data-testid="flow-properties">
      <header className="flex items-center gap-2 border-b px-3 py-2">
        <div className="inline-flex rounded-lg bg-muted p-0.5 text-[12.5px]">
          {(["properties", "activity"] as const).map((k) => <button key={k} onClick={() => setTab(k)} className={cn("rounded-md px-2.5 py-1 capitalize", tab === k ? "bg-card font-medium shadow-sm" : "text-muted-foreground")}>{k}{k === "activity" ? ` ${runs.length}` : ""}</button>)}
        </div>
        <button onClick={onClose} aria-label="Close" className="ml-auto grid size-7 place-items-center rounded-md text-muted-foreground hover:bg-accent"><XIcon className="size-4" /></button>
      </header>
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4">
        <div className="flex items-start gap-2.5">
          <AgentAvatar id={t.agent} size={32} />
          <div className="min-w-0">
            <p className="text-[12px] text-muted-foreground"><span className="font-mono">{t.id}</span> · {agent(t.agent).name}</p>
            <p className="text-[15px] leading-snug font-semibold">{t.title}</p>
          </div>
        </div>
        {tab === "properties" ? (
          <>
            <Field label="Status"><span className={cn("font-medium", taskStateView(state, setup?.end).cls)}>{taskStateView(state, setup?.end).label}</span>{taskWhen(t, state, states, n.event) && <span className="text-muted-foreground"> · {taskWhen(t, state, states, n.event)}</span>}</Field>
            <Field label="Runs">{TASK_KIND_LABEL[n.kind].title}{n.event ? `: ${n.event.toLowerCase()}` : ""}<p className="text-[12px] text-muted-foreground">{TASK_KIND_LABEL[n.kind].hint}</p></Field>
            <Field label="Waits for">
              {t.deps.length === 0 ? <span className="text-muted-foreground">Nothing: it starts with the campaign.</span> : (
                <div className="flex flex-wrap gap-1">{t.deps.map((d) => <button key={d} onClick={() => onSelect(d)} className={cn("rounded-md border px-1.5 py-0.5 font-mono text-[12px] hover:bg-accent", states[d] === "completed" && "border-success/40 text-success")}>{d}{states[d] === "completed" ? " ✓" : ""}</button>)}</div>
              )}
            </Field>
            <Field label="Tools it must use">
              {setup && setup.tools.length > 0 ? <div className="flex flex-wrap gap-1">{setup.tools.map((x) => <span key={x} className="rounded-md bg-muted px-1.5 py-0.5 font-mono text-[12px]">{x}</span>)}</div> : <span className="text-muted-foreground">Any of {agent(t.agent).name}&apos;s tools.</span>}
            </Field>
            <Field label="Brief from Chief"><p className="rounded-lg bg-muted/50 p-2.5 text-[12.5px] leading-relaxed whitespace-pre-line">{setup?.brief || "No brief written."}</p></Field>
            {setup?.output && <Field label="Result"><p className="line-clamp-[12] rounded-lg border p-2.5 text-[12.5px] leading-relaxed whitespace-pre-line">{setup.output}</p></Field>}
          </>
        ) : (
          <ol className="flex flex-col gap-2" data-testid="flow-runs">
            {runs.length === 0 && <li className="text-[13px] text-muted-foreground">No runs yet.</li>}
            {runs.map((r, i) => (
              <li key={i} className="rounded-lg border p-2.5 text-[12.5px]">
                <div className="flex items-center gap-2"><span className="font-medium capitalize">{r.state}</span><span className="ml-auto text-faint">{when(r.startedAt)} → {when(r.finishedAt)}</span></div>
                {r.error && <p className="mt-1 line-clamp-3 text-destructive">{r.error}</p>}
              </li>
            ))}
          </ol>
        )}
      </div>
      <footer className="flex flex-wrap items-center gap-2 border-t px-4 py-2.5">
        <span className="text-[11.5px] text-faint">Only Chief changes the plan: ask in Chat with Chief.</span>
        <button onClick={onOpenTask} className="ml-auto inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[12px] font-medium hover:bg-accent"><ExternalLinkIcon className="size-3.5" />Open task</button>
      </footer>
    </aside>
  )
}

type View = { x: number; y: number; k: number }

export function TaskFlow({ tasks, states, setup, onOpenTask }: { tasks: CrewTask[]; states: Record<string, TaskState>; setup?: Record<string, TaskSetup>; onOpenTask: (id: string) => void }) {
  const flow = React.useMemo(() => layoutFlow(tasks), [tasks])
  const [ref, width] = useElementWidth<HTMLDivElement>()
  const [view, setView] = React.useState<View>({ x: 40, y: 40, k: 1 })
  const [selected, setSelected] = React.useState<string | null>(null)
  const drag = React.useRef<{ x: number; y: number; vx: number; vy: number; moved: boolean } | null>(null)
  const byId = new Map(flow.nodes.map((n) => [n.id, n]))
  const sel = selected ? byId.get(selected) : undefined
  const panelOpen = sel?.type === "task"
  const narrow = width > 0 && width < 760
  useViewFocus(sel?.type === "task" ? { kind: "task", id: sel.task.id, title: sel.task.title, detail: `${agent(sel.task.agent).name}, ${taskStateView(states[sel.id] ?? "submitted", setup?.[sel.id]?.end).label}${sel.task.deps.length ? `, waits for ${sel.task.deps.map((d) => `${d} (${TASK_STATE[states[d] ?? "submitted"].label})`).join(", ")}` : ""}${setup?.[sel.id]?.tools.length ? `, must use ${setup[sel.id]!.tools.join(", ")}` : ""}` } : null)

  const fit = React.useCallback(() => {
    const el = ref.current
    if (!el) return
    const w = el.clientWidth - (panelOpen && !narrow ? 380 : 0)
    const h = el.clientHeight
    const k = Math.min(1, (w - 80) / flow.width, (h - 80) / flow.height)
    const kk = Math.max(0.35, k)
    setView({ k: kk, x: (w - flow.width * kk) / 2, y: 40 })
  }, [ref, flow.width, flow.height, panelOpen, narrow])
  const fitted = React.useRef(false)
  React.useEffect(() => {
    if (width > 0 && !fitted.current && flow.nodes.length > 1) {
      fitted.current = true
      const id = window.setTimeout(fit, 0)
      return () => window.clearTimeout(id)
    }
  }, [width, fit, flow.nodes.length])

  const zoom = (f: number) => setView((v) => {
    const el = ref.current
    const cx = (el?.clientWidth ?? 800) / 2, cy = (el?.clientHeight ?? 600) / 2
    const k = Math.min(1.6, Math.max(0.3, v.k * f))
    return { k, x: cx - ((cx - v.x) * k) / v.k, y: cy - ((cy - v.y) * k) / v.k }
  })
  React.useEffect(() => {
    const el = ref.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      if (e.ctrlKey || e.metaKey) {
        const r = el.getBoundingClientRect()
        const px = e.clientX - r.left, py = e.clientY - r.top
        setView((v) => { const k = Math.min(1.6, Math.max(0.3, v.k * (e.deltaY < 0 ? 1.08 : 0.92))); return { k, x: px - ((px - v.x) * k) / v.k, y: py - ((py - v.y) * k) / v.k } })
      } else setView((v) => ({ ...v, x: v.x - e.deltaX, y: v.y - e.deltaY }))
    }
    el.addEventListener("wheel", onWheel, { passive: false })
    return () => el.removeEventListener("wheel", onWheel)
  }, [ref])

  const edgePath = (a: FlowNode, b: FlowNode, side?: boolean) => {
    const x1 = a.x + a.w / 2, y1 = a.y + a.h, x2 = b.x + b.w / 2, y2 = b.y
    if (side && a.x + a.w < b.x) {
      // A side flow waiting on a step of the plan: leave from the step's right edge.
      const sx = a.x + a.w, sy = a.y + a.h / 2
      return `M ${sx} ${sy} C ${sx + 60} ${sy}, ${x2} ${y2 - 60}, ${x2} ${y2}`
    }
    const m = (y2 - y1) / 2
    return `M ${x1} ${y1} C ${x1} ${y1 + m}, ${x2} ${y2 - m}, ${x2} ${y2}`
  }

  if (tasks.length === 0) return <p className="rounded-xl border bg-card px-3 py-3 text-[13px] text-muted-foreground">No tasks yet. Chief creates them when the campaign starts.</p>
  return (
    <div ref={ref} className="relative h-[calc(100vh-260px)] min-h-[520px] overflow-hidden rounded-xl border bg-[radial-gradient(circle,var(--border)_1px,transparent_1px)] [background-size:20px_20px] select-none" data-testid="task-flow"
      onPointerDown={(e) => { if ((e.target as HTMLElement).closest("[data-no-pan]")) return; drag.current = { x: e.clientX, y: e.clientY, vx: view.x, vy: view.y, moved: false }; (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId) }}
      onPointerMove={(e) => { const d = drag.current; if (!d) return; if (Math.abs(e.clientX - d.x) + Math.abs(e.clientY - d.y) > 3) d.moved = true; setView((v) => ({ ...v, x: d.vx + e.clientX - d.x, y: d.vy + e.clientY - d.y })) }}
      onPointerUp={() => { const d = drag.current; drag.current = null; if (d && !d.moved) setSelected(null) }}
      style={{ cursor: "grab" }}
    >
      <div className="absolute top-0 left-0 origin-top-left" style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.k})`, width: flow.width, height: flow.height }}>
        <svg className="pointer-events-none absolute inset-0 overflow-visible" width={flow.width} height={flow.height}>
          <defs><marker id="rr-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 z" fill="var(--border-strong)" /></marker></defs>
          {flow.edges.map((e, i) => {
            const a = byId.get(e.from), b = byId.get(e.to)
            if (!a || !b) return null
            const done = a.type === "task" ? states[a.id] === "completed" : true
            const live = b.type === "task" && states[b.id] === "working"
            return <path key={i} d={edgePath(a, b, e.dashed)} fill="none" stroke={live ? "var(--success)" : done ? "var(--primary)" : "var(--border-strong)"} strokeOpacity={done || live ? 0.7 : 1} strokeWidth={1.6} strokeDasharray={e.dashed ? "5 5" : live ? "6 4" : undefined} markerEnd="url(#rr-arrow)" className={live ? "rr-flow-dash" : undefined} />
          })}
        </svg>
        {flow.nodes.map((n) => (
          <div key={n.id} data-no-pan className={cn("absolute", n.type === "task" && "cursor-pointer")} style={{ left: n.x, top: n.y, width: n.w, height: n.h }} data-flow-node={n.id}
            onClick={() => n.type === "task" && setSelected(n.id)}>
            {n.type === "task" ? <TaskNode n={n} state={states[n.id] ?? "submitted"} setup={setup?.[n.id]} selected={selected === n.id} /> : <TriggerNode n={n} />}
          </div>
        ))}
      </div>

      <div data-no-pan className="absolute bottom-3 left-3 flex items-center gap-1 rounded-lg border bg-card p-1 shadow-sm">
        <button onClick={() => zoom(1.2)} aria-label="Zoom in" className="grid size-7 place-items-center rounded-md hover:bg-accent"><PlusIcon className="size-4" /></button>
        <button onClick={() => zoom(1 / 1.2)} aria-label="Zoom out" className="grid size-7 place-items-center rounded-md hover:bg-accent"><MinusIcon className="size-4" /></button>
        <button onClick={fit} aria-label="Fit to screen" className="grid size-7 place-items-center rounded-md hover:bg-accent"><ExpandIcon className="size-4" /></button>
        <span className="px-1.5 text-[11.5px] tabular-nums text-muted-foreground">{Math.round(view.k * 100)}%</span>
      </div>
      <div data-no-pan className="absolute top-3 left-3 flex flex-wrap gap-2 rounded-lg border bg-card/90 px-2.5 py-1.5 text-[11.5px] text-muted-foreground backdrop-blur">
        <span className="flex items-center gap-1"><span className="h-0.5 w-4 bg-primary" />done</span>
        <span className="flex items-center gap-1"><span className="h-0.5 w-4 bg-success" />running</span>
        <span className="flex items-center gap-1"><span className="h-0.5 w-4 bg-border-strong" />waiting</span>
        <span className="flex items-center gap-1"><span className="h-0 w-4 border-t border-dashed border-border-strong" />also waits for</span>
      </div>

      {panelOpen && sel?.type === "task" && (
        <div data-no-pan className={cn("absolute top-0 right-0 bottom-0 z-10", narrow ? "left-0" : "w-[380px]")} onPointerDown={(e) => e.stopPropagation()}>
          <Properties key={sel.id} n={sel} state={states[sel.id] ?? "submitted"} states={states} setup={setup?.[sel.id]} onClose={() => setSelected(null)} onOpenTask={() => onOpenTask(sel.id)} onSelect={setSelected} />
        </div>
      )}
    </div>
  )
}
