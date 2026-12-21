"use client"

import * as React from "react"
import { useStore } from "@/lib/store"
import { agent } from "@/lib/mock"
import { useTaskView } from "@/lib/data/use-task-view"
import { useAgents } from "@/lib/data/use-agents"
import { IS_MOCK } from "@/lib/data/client"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { AgentAvatar, agentLabel } from "./agent"
import { Composer } from "./composer"
import { TASK_STATE } from "./shell/side-panel"
import { cn } from "@/lib/utils"

// One agent's own transcript (its context), like selecting a teammate in Claude Code.
export function AgentSheet() {
  const { agentSheet, setAgentSheet, lane, agentState, dmSend, setView, setSelectedAgent } = useStore()
  const { tasks: allTasks, stateOf } = useTaskView()
  const crew = useAgents()
  const id = agentSheet
  // Live: the agent's own row (real provider and model); the prototype config in mock mode.
  const a = id ? (IS_MOCK ? agent(id) : (crew.find((x) => x.id === id) ?? null)) : null
  const msgs = id ? lane.filter((l) => l.from === id || l.to?.includes(id) || (id === "chief" && !l.to)) : []
  const tasks = id ? allTasks.filter((t) => t.agent === id) : []
  return (
    <Sheet open={!!id} onOpenChange={(o) => !o && setAgentSheet(null)}>
      <SheetContent className="flex w-[440px] flex-col gap-0 p-0 sm:max-w-[440px]">
        {a && id && (
          <>
            <SheetHeader className="border-b p-4">
              <div className="flex items-center gap-3">
                <AgentAvatar id={id} state={agentState[id]} size={40} />
                <div>
                  <SheetTitle>{a.name} {id !== "chief" && <span className="font-normal text-muted-foreground">{a.kind}</span>}</SheetTitle>
                  <SheetDescription>{a.role} · {a.provider} · {a.model}</SheetDescription>
                </div>
              </div>
              <div className="mt-3 grid grid-cols-3 gap-2 text-[12px]">
                <Stat k="Runtime" v={a.runtime} />
                {IS_MOCK ? <Stat k="Context used" v={`${Math.min(78, 12 + msgs.length * 6)}%`} /> : <Stat k="Model" v={a.model} />}
                <Stat k="Tools" v={`${a.tools.length} MCP`} />
              </div>
              <button onClick={() => { setSelectedAgent(id); setView("agents"); setAgentSheet(null) }} className="mt-2 self-start text-[12.5px] font-medium text-primary hover:underline">Edit tools, skills and permissions</button>
            </SheetHeader>
            <div className="min-h-0 flex-1 overflow-y-auto p-4">
              {tasks.length > 0 && (
                <div className="mb-4">
                  <div className="mb-1.5 text-[11px] font-semibold tracking-wide text-faint uppercase">Its tasks</div>
                  {tasks.map((t) => { const S = TASK_STATE[stateOf(t)]; return (
                    <div key={t.id} className="flex items-center gap-2 py-1 text-[13px]"><S.icon className={cn("size-3.5", S.cls)} /><span className="font-mono text-[11px] text-faint">{t.id}</span>{t.title}<span className={cn("ml-auto text-[12px]", S.cls)}>{S.label}</span></div>
                  ) })}
                </div>
              )}
              <div className="mb-1.5 text-[11px] font-semibold tracking-wide text-faint uppercase">Transcript</div>
              {msgs.length === 0 && <p className="text-[13px] text-muted-foreground">Nothing yet. This agent starts when Chief assigns it a task or you message it.</p>}
              <div className="flex flex-col gap-3">
                {msgs.map((m) => (
                  <div key={m.id} className="flex gap-2">
                    <AgentAvatar id={m.from} size={22} />
                    <div className="min-w-0 text-[13px]">
                      <span className="font-semibold">{agentLabel(m.from)}</span>
                      {m.to && <span className="text-faint"> → {m.to.map(agentLabel).join(", ")}</span>}
                      <p className="mt-0.5 whitespace-pre-wrap text-foreground/90">{m.text}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
            {IS_MOCK ? (
            <div className="border-t p-3">
              <Composer
                tools={false}
                mentions={false}
                label={`Message ${a.name}`}
                placeholder={`Message ${a.name} directly…`}
                onSubmit={(t) => {
                  if (id) dmSend(id, t)
                }}
              />
              <p className="mt-1.5 text-[11.5px] text-faint">Goes to {a.name}&apos;s inbox. Chief sees it in the lane.</p>
            </div>
            ) : (
              <p className="border-t p-3 text-[12.5px] text-muted-foreground">To give {a.name} work, ask Chief in a chat or mention @{a.name} there.</p>
            )}
          </>
        )}
      </SheetContent>
    </Sheet>
  )
}

function Stat({ k, v }: { k: string; v: string }) {
  return (
    <div className="rounded-md bg-muted px-2 py-1.5">
      <div className="text-faint">{k}</div>
      <div className="truncate font-medium">{v}</div>
    </div>
  )
}
