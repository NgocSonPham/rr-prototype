"use client"

import * as React from "react"
import { BotIcon, CheckCircle2Icon, CircleCheckBigIcon, GitBranchIcon, HandIcon, PlusIcon, RocketIcon, ShieldCheckIcon, ZapIcon, InfoIcon } from "lucide-react"
import { useStore } from "@/lib/store"
import { agent } from "@/lib/mock"
import { WORKFLOWS, Workflow, WfNode, NodeKind } from "@/lib/workflows"
import { AgentAvatar } from "@/components/agent"
import { cn } from "@/lib/utils"
import { IS_MOCK } from "@/lib/data/client"

const W = 188
const G = 52
const KIND: Record<NodeKind, { label: string; icon: React.ElementType; cls: string }> = {
  trigger: { label: "Trigger", icon: ZapIcon, cls: "border-border" },
  work: { label: "Work", icon: BotIcon, cls: "border-border-strong" },
  review: { label: "Review gate", icon: ShieldCheckIcon, cls: "border-primary/50 bg-primary-soft/40" },
  approval: { label: "Your approval", icon: HandIcon, cls: "border-warning/50 bg-warning-soft/50" },
  action: { label: "Action", icon: RocketIcon, cls: "border-border-strong" },
  branch: { label: "Branch", icon: GitBranchIcon, cls: "border-border" },
  done: { label: "Done", icon: CircleCheckBigIcon, cls: "border-success/50 bg-success-soft/50" },
}

export function WorkflowsView() {
  const { selectedAgent } = useStore()
  const [wfId, setWfId] = React.useState(WORKFLOWS.find((w) => w.owner === selectedAgent)?.id ?? "post")
  const wf = WORKFLOWS.find((w) => w.id === wfId)!
  const [nodeId, setNodeId] = React.useState<string | null>(null)
  const node = wf.columns.flat().find((n) => n.id === nodeId) ?? null
  const [tab, setTab] = React.useState<"done" | "yaml">("done")
  return (
    <div className="flex h-full flex-col md:flex-row">
      <div className="flex shrink-0 gap-1 overflow-x-auto border-b bg-card p-2 md:block md:w-[250px] md:overflow-y-auto md:border-r md:border-b-0 [&>button]:shrink-0 [&>button]:md:w-full [&>button]:w-auto">
        <div className="hidden px-2 py-2 text-[12px] font-semibold tracking-wide text-faint uppercase md:block">Workflows</div>
        {WORKFLOWS.map((w) => (
          <button key={w.id} onClick={() => { setWfId(w.id); setNodeId(null) }} className={cn("flex items-center gap-2.5 rounded-lg p-2 text-left", wfId === w.id ? "bg-accent" : "hover:bg-accent/60")}>
            <AgentAvatar id={w.owner} size={28} />
            <span className="min-w-0 text-[13px] leading-tight">
              <span className="block font-semibold">{w.name}</span>
              <span className="block truncate text-faint">{agent(w.owner).name} · {w.columns.length} steps</span>
            </span>
          </button>
        ))}
        <button className="mt-1 flex items-center gap-2 rounded-lg p-2 text-[13px] text-muted-foreground hover:bg-accent"><PlusIcon className="size-4" /> New workflow</button>
      </div>

      <div className="flex min-w-0 flex-1 flex-col">
        <div className="min-h-0 flex-1 overflow-y-auto">
          <div className="px-4 pt-6 md:px-6">
            <div className="flex flex-wrap items-start gap-3">
              <div>
                <h1 className="text-xl font-semibold">{wf.name}</h1>
                <p className="mt-0.5 flex items-center gap-1.5 text-[13.5px] text-muted-foreground"><ZapIcon className="size-3.5" /> Starts when: {wf.trigger}</p>
              </div>
              <div className="ml-auto flex items-center gap-2 rounded-lg border bg-card px-3 py-2 text-[12.5px] text-muted-foreground">
                <InfoIcon className="size-4 shrink-0" />
                <span>Saved as <span className="font-mono text-foreground">workflows/{wf.id}.yaml</span>. The worker enforces each step, so agents can&apos;t skip a review.</span>
              </div>
            </div>
            <Legend />
          </div>
          <div className="hidden overflow-x-auto px-4 pb-4 md:block md:px-6">
            <Pipeline wf={wf} selected={nodeId} onSelect={setNodeId} />
          </div>
          <div className="px-4 pt-4 pb-4 md:hidden">
            <PipelineVertical wf={wf} selected={nodeId} onSelect={setNodeId} />
          </div>
          <div className="grid gap-4 px-4 pb-8 md:px-6 lg:grid-cols-2">
            <div className="rounded-xl border bg-card">
              <div className="flex gap-1 border-b px-2 pt-1.5">
                {(["done", "yaml"] as const).map((t) => <button key={t} onClick={() => setTab(t)} className={cn("-mb-px border-b-2 px-2.5 py-1.5 text-[13px] font-medium", tab === t ? "border-primary" : "border-transparent text-muted-foreground")}>{t === "done" ? "Definition of done" : "YAML"}</button>)}
              </div>
              {tab === "done" ? (
                <ul className="flex flex-col gap-2 p-4">
                  {wf.done.map((d) => <li key={d} className="flex items-center gap-2 text-[13.5px]"><CheckCircle2Icon className="size-4 text-success" />{d}</li>)}
                </ul>
              ) : (
                <pre className="max-h-[320px] overflow-auto p-4 font-mono text-[12px] leading-relaxed text-muted-foreground">{toYaml(wf)}</pre>
              )}
            </div>
            <WhereItLives />
          </div>
        </div>
      </div>

      {node && <Inspector node={node} wf={wf} onClose={() => setNodeId(null)} />}
    </div>
  )
}

function Legend() {
  return (
    <div className="mt-4 flex flex-wrap gap-3 text-[12px] text-muted-foreground">
      {(["work", "review", "approval", "action", "done"] as NodeKind[]).map((k) => { const K = KIND[k]; return <span key={k} className="inline-flex items-center gap-1"><span className={cn("size-3 rounded border", K.cls)} />{K.label}</span> })}
      <span className="inline-flex items-center gap-1"><svg width="22" height="8"><path d="M0 4 H22" stroke="var(--destructive)" strokeDasharray="3 3" strokeWidth="1.5" /></svg>Fail or change request loops back</span>
    </div>
  )
}

function Pipeline({ wf, selected, onSelect }: { wf: Workflow; selected: string | null; onSelect: (id: string) => void }) {
  const colIndex = (id: string) => wf.columns.findIndex((c) => c.some((n) => n.id === id))
  const loops = wf.columns.flatMap((c, i) => c.filter((n) => n.onFail).map((n) => ({ from: i, to: colIndex(n.onFail!.to), n })))
  const width = wf.columns.length * W + (wf.columns.length - 1) * G
  const cx = (i: number) => i * (W + G) + W / 2
  return (
    <div className="mt-3 pt-3 pr-3" style={{ width: width + 12 }}>
      <div className="flex items-stretch">
        {wf.columns.map((col, i) => (
          <React.Fragment key={i}>
            <div className="flex flex-col justify-center gap-2" style={{ width: W }}>
              {col.map((n) => <NodeCard key={n.id} n={n} selected={selected === n.id} onClick={() => onSelect(n.id)} />)}
            </div>
            {i < wf.columns.length - 1 && (
              <svg width={G} className="shrink-0 self-center" height="24" viewBox={`0 0 ${G} 24`}>
                <path d={`M4 12 H${G - 8}`} stroke="var(--border-strong)" strokeWidth="1.5" />
                <path d={`M${G - 10} 7 L${G - 4} 12 L${G - 10} 17`} fill="none" stroke="var(--border-strong)" strokeWidth="1.5" />
              </svg>
            )}
          </React.Fragment>
        ))}
      </div>
      {loops.length > 0 && (
        <svg width={width} height={22 + loops.length * 26} className="block overflow-visible">
          {loops.map((l, k) => {
            const y = 14 + k * 26
            const x1 = cx(l.from), x2 = cx(l.to)
            return (
              <g key={k}>
                <path d={`M${x1} 0 V${y} H${x2} V4`} fill="none" stroke="var(--destructive)" strokeWidth="1.5" strokeDasharray="4 3" />
                <path d={`M${x2 - 4} 9 L${x2} 3 L${x2 + 4} 9`} fill="none" stroke="var(--destructive)" strokeWidth="1.5" />
                <text x={(x1 + x2) / 2} y={y - 4} textAnchor="middle" className="fill-destructive text-[11px]">{l.n.onFail!.label} · max {l.n.onFail!.maxRounds}</text>
              </g>
            )
          })}
        </svg>
      )}
    </div>
  )
}

function PipelineVertical({ wf, selected, onSelect }: { wf: Workflow; selected: string | null; onSelect: (id: string) => void }) {
  const title = (id: string) => wf.columns.flat().find((n) => n.id === id)?.title
  return (
    <ol className="flex flex-col">
      {wf.columns.map((col, i) => (
        <li key={i} className="flex flex-col">
          <div className={cn("grid gap-2", col.length > 1 && "rounded-xl border border-dashed p-2")}>
            {col.length > 1 && <div className="text-[11.5px] font-medium text-muted-foreground">One of these, by intent</div>}
            {col.map((n) => (
              <div key={n.id}>
                <NodeCard n={n} selected={selected === n.id} onClick={() => onSelect(n.id)} />
                {n.onFail && <div className="mt-1 ml-3 border-l-2 border-dashed border-destructive pl-2 text-[12px] text-destructive">↩ {n.onFail.label.replace(/^.*→\s*/, "")} ({title(n.onFail.to)}), max {n.onFail.maxRounds}</div>}
              </div>
            ))}
          </div>
          {i < wf.columns.length - 1 && <div className="mx-auto h-5 w-px bg-border-strong" />}
        </li>
      ))}
    </ol>
  )
}

function NodeCard({ n, selected, onClick }: { n: WfNode; selected: boolean; onClick: () => void }) {
  const K = KIND[n.kind]
  return (
    <button onClick={onClick} className={cn("relative w-full rounded-xl border bg-card p-2.5 text-left transition-shadow hover:shadow-sm", K.cls, selected && "ring-2 ring-primary")}>
      <div className="flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground"><K.icon className="size-3.5" />{K.label}</div>
      <div className="mt-1 text-[13.5px] font-semibold">{n.title}</div>
      <div className="mt-1.5 flex items-center gap-1.5 text-[12px] text-muted-foreground">
        {n.who === "system" ? <span className="text-faint">System</span> : <><AgentAvatar id={n.who} size={18} />{n.who === "you" ? "You" : agent(n.who).name}</>}
      </div>
      {n.pass && <div className="mt-1.5 rounded bg-card/70 px-1.5 py-0.5 text-[11.5px] text-primary">Pass: {n.pass}</div>}
      {IS_MOCK && !!n.live && <span className="absolute -top-2 -right-2 rounded-full bg-foreground px-1.5 text-[11px] font-semibold text-white" title="Items at this step now">{n.live}</span>}
    </button>
  )
}

function Inspector({ node, wf, onClose }: { node: WfNode; wf: Workflow; onClose: () => void }) {
  const K = KIND[node.kind]
  const target = node.onFail && wf.columns.flat().find((n) => n.id === node.onFail!.to)
  return (
    <aside className="fixed inset-y-0 right-0 z-40 w-[320px] max-w-[90vw] shrink-0 overflow-y-auto border-l bg-card p-4 shadow-xl lg:static lg:z-auto lg:shadow-none">
      <div className="flex items-center gap-2 text-[12px] font-medium text-muted-foreground"><K.icon className="size-4" />{K.label}<button onClick={onClose} className="ml-auto text-faint hover:text-foreground">Close</button></div>
      <h2 className="mt-1 text-[16px] font-semibold">{node.title}</h2>
      <Field k="Who">{node.who === "system" ? "System" : node.who === "you" ? "You" : `${agent(node.who).name} · ${agent(node.who).role}`}</Field>
      <Field k="Instructions for this step"><textarea defaultValue={node.rule} rows={4} className="w-full resize-none rounded-lg border p-2 text-[13px] outline-none focus:border-border-strong" /></Field>
      {node.pass && <Field k="Pass when">{node.pass}</Field>}
      {node.onFail && (
        <Field k="If it fails">
          <div className="rounded-lg border border-destructive/30 bg-danger-soft p-2 text-[13px]">
            Back to <b>{target?.title}</b> with the reviewer&apos;s notes. Up to {node.onFail.maxRounds} rounds.{node.onFail.then && <> {node.onFail.then}.</>}
          </div>
        </Field>
      )}
      {node.timeout && <Field k="Timeout">{node.timeout}</Field>}
      <p className="mt-4 text-[12px] text-faint">The agent only sees this step&apos;s instructions plus the brief. The worker moves the task to the next step, so the rule holds even after the agent&apos;s context is compacted.</p>
    </aside>
  )
}

function Field({ k, children }: { k: string; children: React.ReactNode }) {
  return <div className="mt-3"><div className="mb-1 text-[11.5px] font-semibold tracking-wide text-faint uppercase">{k}</div><div className="text-[13.5px]">{children}</div></div>
}

function WhereItLives() {
  return (
    <div className="rounded-xl border bg-card p-4 text-[13px]">
      <div className="text-[14px] font-semibold">Where these rules live</div>
      <div className="mt-3 grid gap-3">
        <div>
          <div className="font-medium">In a chat with Claude today</div>
          <p className="text-muted-foreground">The rules you type are text in the conversation (or in CLAUDE.md and agent files). The model follows them by reading them. Nothing checks it, and long chats can drop them when the context is compacted.</p>
        </div>
        <div>
          <div className="font-medium">Here</div>
          <p className="text-muted-foreground">Each workflow is a file in the repo and a row in the database. The worker keeps every task at a step, gives the agent only that step&apos;s instructions, runs the review gate, and moves the task on or back. An agent can&apos;t mark a task done until the definition of done is met.</p>
        </div>
      </div>
    </div>
  )
}

function toYaml(wf: Workflow) {
  const lines = [`id: ${wf.id}`, `owner: ${wf.owner}`, `name: ${wf.name}`, `trigger: "${wf.trigger}"`, `steps:`]
  wf.columns.forEach((col) => {
    const branch = col.length > 1
    if (branch) lines.push(`  - branch:`)
    col.forEach((n) => {
      const p = branch ? "      " : "    "
      lines.push(`${branch ? "    " : "  "}- id: ${n.id}`, `${p}kind: ${n.kind}`, `${p}who: ${n.who}`, `${p}rule: "${n.rule}"`)
      if (n.pass) lines.push(`${p}pass: "${n.pass}"`)
      if (n.onFail) lines.push(`${p}on_fail: { goto: ${n.onFail.to}, max_rounds: ${n.onFail.maxRounds}${n.onFail.then ? `, then: "${n.onFail.then}"` : ""} }`)
      if (n.timeout) lines.push(`${p}timeout: "${n.timeout}"`)
    })
  })
  lines.push(`definition_of_done:`, ...wf.done.map((d) => `  - ${d}`))
  return lines.join("\n")
}
