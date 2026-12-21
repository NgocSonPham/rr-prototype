"use client"

import * as React from "react"
import { ChevronRightIcon, MessageSquareIcon, PlusIcon, RocketIcon } from "lucide-react"
import { useStore } from "@/lib/store"
import { CHATS } from "@/lib/campaign"
import { useCampaigns } from "@/lib/data/campaigns"
import { selectChat, useChatList } from "@/lib/data/chats"
import { IS_MOCK } from "@/lib/data/client"
import { AgentAvatar } from "@/components/agent"
import { HealthPill } from "./campaign"

export function CampaignsView() {
  const { setCampaignTab, setView } = useStore()
  const rows = useCampaigns()
  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-[980px] px-4 py-6 md:px-6">
        <div className="flex items-center gap-3">
          <div className="min-w-0 flex-1">
            <h1 className="text-xl font-semibold">Campaigns</h1>
            <p className="text-[13.5px] text-muted-foreground">Goals you have committed to. Each runs for weeks; open one to see health, tasks and activity.</p>
          </div>
          <button onClick={() => setView("home")} className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg bg-primary px-3 text-[13px] font-medium text-white"><PlusIcon className="size-4" /><span className="hidden sm:inline">New from chat</span></button>
        </div>
        <div className="mt-5 overflow-hidden rounded-xl border bg-card">
          <div className="hidden grid-cols-[1.6fr_1fr_1fr_1fr_80px] gap-3 border-b bg-muted/50 px-4 py-2 text-[12px] font-medium text-faint md:grid">
            <span>Campaign</span><span>Health</span><span>Goal</span><span>Needs you</span><span className="text-right">Spend</span>
          </div>
          {rows.map((r) => (
            <Row
              key={r.id}
              name={r.name}
              sub={r.sub}
              health={<HealthPill h={r.health} />}
              kpi={r.kpi}
              needs={r.needs}
              spend={r.spend}
              onClick={r.href === "overview" ? () => setCampaignTab("overview") : r.href === "home" ? () => setView("home") : undefined}
            />
          ))}
          {rows.length === 0 && <p className="px-4 py-6 text-center text-[13.5px] text-muted-foreground">No campaigns yet. Start a chat with Chief and create one from the plan.</p>}
        </div>
      </div>
    </div>
  )
}

function Row({ name, sub, health, kpi, needs, spend, onClick }: { name: string; sub: string; health: React.ReactNode; kpi: string; needs: number; spend: string; onClick?: () => void }) {
  return (
    <button onClick={onClick} className="grid w-full grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1.5 border-b px-4 py-3 text-left last:border-b-0 hover:bg-accent/50 md:grid-cols-[1.6fr_1fr_1fr_1fr_80px]">
      <span className="flex min-w-0 items-center gap-2.5">
        <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-primary-soft text-primary"><RocketIcon className="size-4" /></span>
        <span className="min-w-0"><span className="block truncate text-[14px] font-medium">{name}</span><span className="block truncate text-[12px] text-faint">{sub}</span></span>
      </span>
      <span className="justify-self-end md:justify-self-start">{health}</span>
      <span className="text-[13px] text-muted-foreground">{kpi}</span>
      <span className="text-[13px]">{needs > 0 ? <span className="rounded-full bg-warning-soft px-2 py-0.5 text-[12px] font-medium text-warning">{needs} waiting</span> : <span className="text-faint">—</span>}</span>
      <span className="hidden text-right text-[13px] tabular-nums md:block">{spend}</span>
    </button>
  )
}

export function ChatsView() {
  const { setView, chat, participants, phase, setCampaignTab } = useStore()
  // Live mode: the rows and their previews come from the `chats` table.
  const liveChats = useChatList()
  const chats = IS_MOCK ? CHATS : liveChats
  const openChat = (id: string) => {
    if (!IS_MOCK) selectChat(id)
    setView("workspace")
  }
  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-[820px] px-4 py-6 md:px-6">
        <div className="flex items-center gap-3">
          <div className="min-w-0 flex-1">
            <h1 className="text-xl font-semibold">Chats</h1>
            <p className="text-[13.5px] text-muted-foreground">Talk things through with Chief and invite agents. Nothing runs until you create a campaign.</p>
          </div>
          <button onClick={() => setView("home")} className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg bg-primary px-3 text-[13px] font-medium text-white"><PlusIcon className="size-4" /><span className="hidden sm:inline">New chat</span></button>
        </div>
        <div className="mt-5 flex flex-col divide-y rounded-xl border bg-card">
          {chats.length === 0 && <p className="px-4 py-6 text-center text-[13.5px] text-muted-foreground">No chats yet. Start one with New chat.</p>}
          {chats.map((c) => {
            // The mock demo only has a live chat for "Book launch"; DB chats all open.
            const live = IS_MOCK ? c.id === "book" && chat.length > 0 : true
            return (
              <div key={c.id} className="flex items-center gap-3 px-4 py-3">
                <MessageSquareIcon className="size-4 shrink-0 text-faint" />
                <button onClick={() => live && openChat(c.id)} className="min-w-0 flex-1 text-left">
                  <span className="block text-[14px] font-medium">{c.title}</span>
                  <span className="block truncate text-[12.5px] text-faint">{c.preview}</span>
                </button>
                {IS_MOCK && c.id === "book" && live && <span className="hidden -space-x-1.5 sm:flex">{participants.slice(0, 5).map((a) => <AgentAvatar key={a} id={a} size={20} className="ring-2 ring-card" />)}</span>}
                {c.campaign && (!IS_MOCK || c.id !== "book" || phase === "running") && (
                  <button onClick={() => c.id === "book" && setCampaignTab("overview")} className="hidden shrink-0 items-center gap-1 rounded-full bg-primary-soft px-2 py-0.5 text-[12px] font-medium text-primary sm:inline-flex">Campaign<ChevronRightIcon className="size-3" /></button>
                )}
                <span className="w-16 shrink-0 text-right text-[12px] text-faint">{c.when}</span>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
