"use client"

// Chat with Chief beside the campaign (Sonny 12/2026): a right-hand panel, as
// in Notion or Claude, so the owner talks to Chief without leaving the page.
// It renders the same LiveChat as the chat page, so a message sent here shows
// there at once and the other way round. New chat or pick an earlier one;
// drag the edge to resize; on a narrow screen it covers the page.
import * as React from "react"
import { ChevronDownIcon, EyeIcon, EyeOffIcon, ExternalLinkIcon, Loader2Icon, MessageSquarePlusIcon, XIcon } from "lucide-react"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from "@/components/ui/resizable"
import { AgentAvatar } from "@/components/agent"
import { Composer } from "@/components/composer"
import { createChat, selectChat, useChatList } from "@/lib/data/chats"
import { useCampaignBusy, type CampaignBusy } from "@/lib/data/campaign-busy"
import { currentViewContext, setViewBase, useViewContext, viewContextLabel } from "@/lib/data/view-context"
import type { Json } from "@rr/db"
import { useStore } from "@/lib/store"
import { useElementWidth } from "@/lib/use-size"
import { LiveChat } from "./workspace"
import { cn } from "@/lib/utils"

const CHAT_KEY = (campaignId: string) => `rr.campaignChat.${campaignId}`

function rememberedChat(campaignId: string | null): string | null {
  if (!campaignId || typeof window === "undefined") return null
  try {
    return window.localStorage.getItem(CHAT_KEY(campaignId))
  } catch {
    return null
  }
}

/** Chats about this campaign first, then the rest; the panel opens the last one used here. */
function useCampaignChat(campaignId: string | null) {
  const chats = useChatList()
  const [picked, setPicked] = React.useState<string | null | undefined>(undefined)
  const remembered = rememberedChat(campaignId)
  const own = chats.filter((c) => c.campaignId === campaignId)
  const others = chats.filter((c) => c.campaignId !== campaignId)
  // undefined: nothing picked yet, so reopen the remembered or the campaign's latest chat; null: a new chat.
  const chatId = picked !== undefined ? picked : (remembered && chats.some((c) => c.id === remembered) ? remembered : own[0]?.id ?? null)
  const pick = (id: string | null) => {
    setPicked(id)
    if (campaignId && id) {
      try {
        window.localStorage.setItem(CHAT_KEY(campaignId), id)
      } catch {
        // private mode: the pick holds for this page
      }
    }
  }
  return { chats, own, others, chatId, pick }
}

type CampaignChat = ReturnType<typeof useCampaignChat>

function ChatPanel({ campaignId, campaignName, onClose, state }: { campaignId: string | null; campaignName: string; onClose: () => void; state: CampaignChat }) {
  const { setView } = useStore()
  const { chats, own, others, chatId, pick } = state
  const [extra, setExtra] = React.useState<{ id: string; title: string } | null>(null)
  const [error, setError] = React.useState<string | null>(null)
  const current = chats.find((c) => c.id === chatId) ?? (extra && extra.id === chatId ? extra : null)
  // What the owner is looking at goes with each message, unless they turn it off.
  const view = useViewContext()
  const [share, setShare] = React.useState(true)
  const shareRef = React.useRef(share)
  React.useEffect(() => {
    shareRef.current = share
  }, [share])
  const seeing = view ? (
    <div className="mb-1.5 flex items-center gap-1.5 text-[11.5px]" data-testid="chat-view-context">
      <button onClick={() => setShare(!share)} title={share ? "Chief sees what you are looking at. Click to stop sharing it." : "Share what you are looking at with Chief"} className={cn("inline-flex min-w-0 items-center gap-1 rounded-full border px-2 py-0.5", share ? "border-primary/30 bg-primary-soft text-primary" : "text-faint line-through")}>
        {share ? <EyeIcon className="size-3 shrink-0" /> : <EyeOffIcon className="size-3 shrink-0" />}
        <span className="truncate">{share ? "Chief sees: " : ""}{viewContextLabel(view)}</span>
      </button>
    </div>
  ) : null
  const start = (text: string) => {
    setError(null)
    // Chief learns the campaign, tab and item in view from the message's context, not from the text.
    void createChat(text, { campaignId, select: false, context: shareRef.current ? (currentViewContext() as Json) : null }).then(({ chatId: id, error: e }) => {
      if (e) setError(e)
      if (id) {
        setExtra({ id, title: text.slice(0, 60) })
        pick(id)
      }
    })
  }
  const openFull = () => {
    if (chatId) selectChat(chatId)
    setView("workspace")
  }
  return (
    <aside className="flex h-full min-w-0 flex-col border-l bg-background" data-testid="campaign-chat-panel">
      <header className="flex h-11 shrink-0 items-center gap-1 border-b bg-card px-2">
        <AgentAvatar id="chief" size={22} />
        <DropdownMenu>
          <DropdownMenuTrigger className="flex min-w-0 items-center gap-1 rounded-md px-1.5 py-1 text-[13px] font-medium hover:bg-accent" data-testid="chat-picker">
            <span className="truncate">{current ? current.title : "New chat with Chief"}</span>
            <ChevronDownIcon className="size-3.5 shrink-0 text-faint" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="max-h-[60vh] w-72 overflow-y-auto">
            <DropdownMenuItem onClick={() => pick(null)}><MessageSquarePlusIcon className="size-4" />New chat</DropdownMenuItem>
            {own.length > 0 && <DropdownMenuSeparator />}
            {own.length > 0 && <DropdownMenuLabel className="text-[11.5px] text-faint">About this campaign</DropdownMenuLabel>}
            {own.map((c) => (
              <DropdownMenuItem key={c.id} onClick={() => pick(c.id)} className="flex flex-col items-start gap-0"><span className="w-full truncate">{c.title}</span><span className="text-[11.5px] text-faint">{c.when}</span></DropdownMenuItem>
            ))}
            {others.length > 0 && <DropdownMenuSeparator />}
            {others.length > 0 && <DropdownMenuLabel className="text-[11.5px] text-faint">Other chats</DropdownMenuLabel>}
            {others.slice(0, 12).map((c) => (
              <DropdownMenuItem key={c.id} onClick={() => pick(c.id)} className="flex flex-col items-start gap-0"><span className="w-full truncate">{c.title}</span><span className="text-[11.5px] text-faint">{c.when}</span></DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
        <div className="ml-auto flex items-center">
          <button onClick={() => pick(null)} title="New chat" aria-label="New chat" className="grid size-8 place-items-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"><MessageSquarePlusIcon className="size-4" /></button>
          {chatId && <button onClick={openFull} title="Open in Chats" aria-label="Open in Chats" className="grid size-8 place-items-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"><ExternalLinkIcon className="size-4" /></button>}
          <button onClick={onClose} title="Close" aria-label="Close chat" className="grid size-8 place-items-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground" data-testid="chat-panel-close"><XIcon className="size-4" /></button>
        </div>
      </header>
      {chatId ? (
        <div className="flex min-h-0 flex-1 flex-col">
          <LiveChat key={chatId} chatId={chatId} askChief context={() => (shareRef.current ? (currentViewContext() as Json) : null)} aboveComposer={seeing} />
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="grid flex-1 place-items-center p-6 text-center">
            <div className="max-w-xs">
              <AgentAvatar id="chief" size={40} />
              <p className="mt-3 text-[14px] font-medium">Ask Chief about {campaignName}</p>
              <p className="mt-1 text-[12.5px] text-muted-foreground">Change the plan, ask why a number moved, or hand the crew a new task. The chat also appears in Chats.</p>
            </div>
          </div>
          <div className="px-3 pb-3">
            {error && <p className="mb-1.5 text-[12.5px] text-destructive">{error}</p>}
            {seeing}
            <Composer placeholder="Message Chief…" onSubmit={start} />
          </div>
        </div>
      )}
    </aside>
  )
}

/**
 * The campaign page with the chat panel on the right. Wide: a resizable split
 * (drag the edge). Narrow: the panel covers the page, like a sheet.
 */
/**
 * While Chief works on the campaign from a chat (here, on the Chats page or in
 * another tab), the page underneath is read-only: a banner says what Chief is
 * doing and every control is inert, so the owner's edits and Chief's do not
 * collide. The page refreshes itself over realtime as Chief's changes land.
 */
function CampaignLock({ busy, chatOpen, onWatch, children }: { busy: CampaignBusy | null; chatOpen: boolean; onWatch: () => void; children: React.ReactNode }) {
  return (
    <div className="relative h-full min-w-0" aria-busy={busy ? true : undefined}>
      <div inert={busy ? true : undefined} className={cn("h-full min-w-0 transition-opacity", busy && "pointer-events-none opacity-60 select-none")}>{children}</div>
      {busy && (
        <div className="pointer-events-none absolute inset-x-0 bottom-4 z-20 flex justify-center px-3" data-testid="campaign-busy">
          <div className="pointer-events-auto flex max-w-xl items-center gap-2.5 rounded-xl border border-primary/30 bg-card px-3 py-2 shadow-lg rr-in" role="status">
            <span className="relative"><AgentAvatar id={busy.agentId} size={26} /><Loader2Icon className="absolute -right-1 -bottom-1 size-3.5 animate-spin rounded-full bg-card text-primary" /></span>
            <div className="min-w-0 text-[12.5px] leading-tight">
              <p className="font-medium">Chief is working on this campaign{busy.label ? ` · ${busy.label.replace(/…$/, "")}` : ""}…</p>
              <p className="text-muted-foreground">Editing is paused until Chief answers, so your changes and Chief&apos;s do not clash.</p>
            </div>
            {!chatOpen && <button onClick={onWatch} className="shrink-0 rounded-md border px-2 py-1 text-[12px] font-medium text-primary hover:bg-primary-soft">Watch in chat</button>}
          </div>
        </div>
      )}
    </div>
  )
}

export function CampaignChatLayout({ open, onOpen, onClose, campaignId, campaignName, tab, children }: { open: boolean; onOpen?: () => void; onClose: () => void; campaignId: string | null; campaignName: string; tab?: string; children: React.ReactNode }) {
  React.useEffect(() => {
    setViewBase({ page: "campaign", ...(campaignId ? { campaign_id: campaignId } : {}), campaign: campaignName, ...(tab ? { tab } : {}) })
  }, [campaignId, campaignName, tab])
  React.useEffect(() => () => setViewBase(null), [])
  const [ref, width] = useElementWidth<HTMLDivElement>()
  const narrow = width > 0 && width < 900
  const state = useCampaignChat(campaignId)
  const watched = [...state.own.map((c) => c.id), ...(state.chatId && !state.own.some((c) => c.id === state.chatId) ? [state.chatId] : [])]
  const busy = useCampaignBusy(campaignId, watched)
  const watch = () => {
    if (busy?.chatId) state.pick(busy.chatId)
    onOpen?.()
  }
  children = <CampaignLock busy={busy} chatOpen={open} onWatch={watch}>{children}</CampaignLock>
  return (
    <div ref={ref} className="relative h-full min-w-0">
      {!open || narrow ? (
        <>
          <div className="h-full min-w-0">{children}</div>
          {open && (
            <div className="absolute inset-0 z-30 flex flex-col bg-background rr-in">
              <ChatPanel campaignId={campaignId} campaignName={campaignName} onClose={onClose} state={state} />
            </div>
          )}
        </>
      ) : (
        <ResizablePanelGroup orientation="horizontal" className="h-full">
          <ResizablePanel id="campaign" minSize="420px" defaultSize="62%" className="min-w-0">
            {children}
          </ResizablePanel>
          <ResizableHandle aria-label="Resize campaign chat" />
          <ResizablePanel id="campaign-chat" minSize="340px" maxSize="60%" defaultSize="38%" className="min-w-0">
            <ChatPanel campaignId={campaignId} campaignName={campaignName} onClose={onClose} state={state} />
          </ResizablePanel>
        </ResizablePanelGroup>
      )}
    </div>
  )
}
