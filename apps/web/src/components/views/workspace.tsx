"use client"

import { setPrimaryFacebookPage } from "@/lib/data/google-calendar"
import { StrategySummary } from "./strategy"
import { parseStrategy } from "@/lib/data/strategy"
import * as React from "react"
import type { Json } from "@rr/db"
import { CheckIcon, FileTextIcon, LayoutPanelLeftIcon, MonitorIcon, PlayIcon, SearchIcon, SparklesIcon, TableIcon, CalendarDaysIcon, UsersIcon, PaperclipIcon, ArrowRightIcon, CheckCircle2Icon, Loader2Icon, PanelRightCloseIcon, UserPlusIcon, RocketIcon, ChevronRightIcon } from "lucide-react"
import { useStore, ChatItem, CanvasTab, LaneMsg } from "@/lib/store"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { AgentId, AGENTS, INTERVIEW, PLAN, agent } from "@/lib/mock"
import { AgentAvatar, agentLabel } from "@/components/agent"
import { Composer } from "@/components/composer"
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from "@/components/ui/resizable"
import { ChatWidthHandles, useChatWidth } from "@/components/chat-width"
import { cn } from "@/lib/utils"
import { AgentMessage, UserMessage, ReplyBanner, ReplyQuote, ReplyRef, laneTime } from "@/components/message"
import {
  addChatAgent,
  saveChatReactions,
  sendChatMessage,
  setChatMessageDeleted,
  useChatList,
  useChatMessages,
  useChatParticipants,
  useChatTyping,
  useSelectedChatId,
} from "@/lib/data/chats"
import type { ChatAttachment, ChatMessage } from "@/lib/data/chats"
import { useSignedPaths } from "@/lib/data/brand-assets"
import { BriefCard } from "./brief-card"
import { ResearchCard } from "./research-card"
import { parseResearch } from "@/lib/data/research"
import { StepLines, TypingFailed, TypingIndicator } from "./typing-indicator"
import { retryChatReply, stepsAfter, useChatProgress, useChatSteps } from "@/lib/data/chat-progress"
import { chatTypingSince, useCrewOnline } from "@/lib/data/chats"
import { parseBrief } from "@/lib/data/brief"
import { setSchedule, useCampaignProgress } from "@/lib/data/campaign-progress"
import { CampaignProgressView } from "./campaign-progress"
import { createCampaignFromPlan, parseProposedPlan, planLayout, planForCreation, useChatCampaign } from "@/lib/data/campaigns"
import { defaultChannelSelection, shownChannelOptions, stepTitleFor, useChannelOptions, withSelectedChannels, type SwitchKind } from "@/lib/data/channel-switches"
import { ChannelSwitches } from "./channel-switches"
import { PlanDrafts } from "./canvas-draft"
import type { CreateCampaignResult } from "@/lib/data/campaigns"
import { IS_MOCK } from "@/lib/data/client"
import { Canvas } from "./canvas"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { useElementWidth } from "@/lib/use-size"

export function WorkspaceView() {
  // Live mode opens the selected chat from the `chats` table.
  if (!IS_MOCK) return <LiveWorkspace />
  return <MockWorkspace />
}

function LiveWorkspace() {
  const chats = useChatList()
  const selected = useSelectedChatId()
  const chatId = selected ?? chats[0]?.id ?? null
  if (!chatId) return <NoChat />
  return <WorkspaceLayout chatId={chatId} />
}

function MockWorkspace() {
  const { phase, chat } = useStore()
  if (phase === "idle" && chat.length === 0) return <NoChat />
  return <WorkspaceLayout />
}

function NoChat() {
  const { setView } = useStore()
  return (
    <div className="grid h-full place-items-center p-6 text-center">
      <div>
        <p className="text-[15px] font-medium">No chat yet</p>
        <p className="mt-1 text-[13.5px] text-muted-foreground">Start a new chat and tell Chief what you want to achieve.</p>
        <button onClick={() => setView("home")} className="mt-4 rounded-lg bg-primary px-3 py-2 text-[13.5px] font-medium text-white">New chat</button>
      </div>
    </div>
  )
}

function WorkspaceLayout({ chatId }: { chatId?: string }) {
  const { canvasOpen, setCanvasOpen, canvasRequest } = useStore()
  const participants = useChatParticipants(chatId ?? null)
  const [agentError, setAgentError] = React.useState<string | null>(null)
  const [ref, width] = useElementWidth<HTMLDivElement>()
  const narrow = width < 980
  const [pane, setPane] = React.useState<"chat" | "canvas">("chat")
  // "Edit in canvas" on a narrow screen: show the canvas, also when it was already open behind the chat.
  const [seenRequest, setSeenRequest] = React.useState(canvasRequest)
  if (seenRequest !== canvasRequest) {
    setSeenRequest(canvasRequest)
    setPane("canvas")
  }
  const showCanvas = canvasOpen && (!narrow || pane === "canvas")
  const showChat = !narrow || !canvasOpen || pane === "chat"
  const chatPane = chatId ? <LiveChat chatId={chatId} /> : <ChiefChat />
  const addAgent = chatId
    ? (id: AgentId) => {
        setAgentError(null)
        void addChatAgent(chatId, id).then(setAgentError)
      }
    : undefined

  const header = (
    <div className="flex h-11 shrink-0 items-center gap-2 border-b bg-card px-3">
      <Participants ids={chatId ? participants : undefined} onAdd={addAgent} />
      <div className="ml-auto" />
      {narrow && canvasOpen ? (
        <button onClick={() => setPane(pane === "chat" ? "canvas" : "chat")} className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md border px-2.5 text-[13px] font-medium hover:border-border-strong">
          <LayoutPanelLeftIcon className="size-4" /> <span className="hidden sm:inline">{pane === "chat" ? "Canvas" : "Back to chat"}</span><span className="sm:hidden">{pane === "chat" ? "Canvas" : "Chat"}</span>
        </button>
      ) : (
        !canvasOpen && (
          <button onClick={() => { setCanvasOpen(true); setPane("canvas") }} className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md px-2 text-[13px] text-muted-foreground hover:bg-accent hover:text-foreground">
            <LayoutPanelLeftIcon className="size-4" /> <span className="hidden sm:inline">Open canvas</span>
          </button>
        )
      )}
    </div>
  )

  return (
    <div ref={ref} className="h-full min-w-0">
      {narrow ? (
        <div className="flex h-full flex-col">
          {header}
          {agentError && <p className="border-b bg-destructive/5 px-3 py-1 text-[12px] text-destructive">{agentError}</p>}
          <div className="min-h-0 flex-1">
            {showCanvas ? <Canvas chatId={chatId} /> : showChat && <div className="flex h-full flex-col">{chatPane}</div>}
          </div>
        </div>
      ) : (
        <ResizablePanelGroup orientation="horizontal" className="h-full">
          <ResizablePanel id="chat" minSize="400px" defaultSize={canvasOpen ? "48%" : "100%"} className="min-w-0">
            <div className="flex h-full flex-col">
              {header}
              {agentError && <p className="border-b bg-destructive/5 px-3 py-1 text-[12px] text-destructive">{agentError}</p>}
              {chatPane}
            </div>
          </ResizablePanel>
          {canvasOpen && (
            <>
              <ResizableHandle aria-label="Resize canvas" />
              <ResizablePanel id="canvas" minSize="380px" defaultSize="52%" className="min-w-0">
                <Canvas chatId={chatId} />
              </ResizablePanel>
            </>
          )}
        </ResizablePanelGroup>
      )}
    </div>
  )
}

function Participants({ ids, onAdd }: { ids?: AgentId[]; onAdd?: (id: AgentId) => void }) {
  const { participants, addParticipant, phase, setCampaignTab } = useStore()
  const inChat = ids ?? participants
  const others = AGENTS.filter((a) => !inChat.includes(a.id))
  // Live chats use `onAdd` (DB + queue); the mock chat keeps the store action.
  const canAdd = onAdd ? others.length > 0 : !ids && phase !== "running" && others.length > 0
  return (
    <div className="flex min-w-0 items-center gap-2">
      <span className="hidden text-[12.5px] text-faint sm:inline">In this chat</span>
      <span className="flex -space-x-1.5">{inChat.map((a) => <AgentAvatar key={a} id={a} size={24} className="ring-2 ring-card" />)}</span>
      {canAdd && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button aria-label="Add agent" className="inline-flex h-7 shrink-0 items-center gap-1 rounded-full border px-2 text-[12.5px] font-medium text-muted-foreground hover:border-border-strong hover:text-foreground"><UserPlusIcon className="size-3.5" /><span className="hidden sm:inline">Add agent</span></button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-64">
            <DropdownMenuLabel className="text-xs text-faint">Agents can research and draft here. Nothing runs until you create the campaign.</DropdownMenuLabel>
            {others.map((a) => (
              <DropdownMenuItem key={a.id} onSelect={() => (onAdd ? onAdd(a.id) : addParticipant(a.id))}>
                <AgentAvatar id={a.id} size={20} /><span className="min-w-0"><span className="block text-[13px] font-medium">{a.name}</span><span className="block truncate text-[11.5px] text-faint">{a.role}</span></span>
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
      {phase === "running" && (
        <button onClick={() => setCampaignTab("overview")} className="inline-flex h-7 shrink-0 items-center gap-1 rounded-full bg-primary-soft px-2.5 text-[12.5px] font-medium text-primary"><RocketIcon className="size-3.5" /><span className="max-w-[9rem] truncate">Book launch · Jan 15</span><ArrowRightIcon className="size-3" /></button>
      )}
    </div>
  )
}

function useAutoScroll(dep: unknown) {
  const ref = React.useRef<HTMLDivElement>(null)
  React.useEffect(() => {
    const el = ref.current
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" })
  }, [dep])
  return ref
}

/* ---------------- Chief chat ---------------- */

function ChiefChat() {
  const { chat, phase, answers, answer, sendChat } = useStore()
  const ref = useAutoScroll(chat.length)
  const current = INTERVIEW.find((q) => !answers[q.id])
  const [reply, setReply] = React.useState<ReplyRef | null>(null)
  const refOf = (id?: string): ReplyRef | undefined => {
    const c = id ? chat.find((x) => x.id === id) : undefined
    if (!c) return undefined
    if (c.type === "user") return { id: c.id, who: "you", text: c.text }
    if (c.type === "chief") return { id: c.id, who: "chief", text: c.text }
    if (c.type === "agent") return { id: c.id, who: c.from, text: c.text }
    return undefined
  }
  const chatW = useChatWidth()
  return (
    <>
      <div ref={ref} className="@container min-h-0 flex-1 overflow-x-hidden overflow-y-auto">
        <div className="relative mx-auto flex flex-col gap-3 px-4 py-6 sm:px-6" style={{ maxWidth: chatW }}>
          <ChatWidthHandles />
          {chat.map((c) => <ChatRow key={c.id} item={c} onReply={setReply} refOf={refOf} />)}
        </div>
      </div>
      <div className="mx-auto w-full px-3 pb-3 sm:px-6 sm:pb-4" style={{ maxWidth: chatW }}>
        {reply && <ReplyBanner reply={reply} onCancel={() => setReply(null)} />}
        <Composer
          placeholder={phase === "interview" && current ? "Type your own answer…" : "Reply to Chief…"}
          onSubmit={(t) => { if (phase === "interview" && current) answer(current.id, [t]); else sendChat(t, reply?.id); setReply(null) }}
        />
      </div>
    </>
  )
}

function ChatRow({ item, onReply, refOf }: { item: ChatItem; onReply: (r: ReplyRef) => void; refOf: (id?: string) => ReplyRef | undefined }) {
  switch (item.type) {
    case "user":
      return (
        <UserMessage id={item.id} text={item.text} reply={refOf(item.replyTo)} onReply={() => onReply({ id: item.id, who: "you", text: item.text })}>
          {item.files && item.files.length > 0 && (
            <div className="mb-1.5 flex flex-wrap justify-end gap-1.5">
              {item.files.map((f) => <span key={f} className="inline-flex items-center gap-1 rounded-md border bg-card px-2 py-1 text-[12px] text-muted-foreground"><PaperclipIcon className="size-3" />{f}</span>)}
            </div>
          )}
        </UserMessage>
      )
    case "chief":
      return (
        <AgentMessage id={item.id} from="chief" text={item.text} onReply={() => onReply({ id: item.id, who: "chief", text: item.text })}>
          <p className="text-[14px] leading-6 text-foreground/90">{item.text}</p>
        </AgentMessage>
      )
    case "agent":
      return (
        <AgentMessage id={item.id} from={item.from} text={item.text} onReply={() => onReply({ id: item.id, who: item.from, text: item.text })}>
          <p className="text-[14px] leading-6 text-foreground/90"><Mention text={item.text} /></p>
        </AgentMessage>
      )
    case "joined":
      return <div className="flex items-center justify-center gap-2 py-1 text-[12px] text-faint"><span className="h-px w-8 bg-border" /><AgentAvatar id={item.agent} size={16} />{agentLabel(item.agent)} joined the chat<span className="h-px w-8 bg-border" /></div>
    case "question":
      return <QuestionCard index={item.index} />
    case "research":
      return <ResearchBlock />
    case "artifact":
      return <ArtifactCard tab={item.tab} title={item.title} meta={item.meta} />
    case "plan":
      return <PlanCard />
    case "running":
      return <RunningCard />
  }
}

/* ---------------- Live chat (Supabase) ---------------- */

function senderOf(sender: string): AgentId {
  return (AGENTS.some((a) => a.id === sender) ? sender : "chief") as AgentId
}

function artifactTab(title: string): CanvasTab {
  return /persona|matrix|table/i.test(title) ? "personas" : "brief"
}

/** A turn that failed after its retries: say so, and let the owner ask again. */
function FailedReply({ chatId, m }: { chatId: string; m: ChatMessage }) {
  const id = senderOf(m.sender)
  const [state, setState] = React.useState<"idle" | "busy" | "sent">("idle")
  const [error, setError] = React.useState<string | null>(null)
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-[12.5px]" data-testid="chat-failed">
      <AgentAvatar id={id} size={18} />
      <span className="min-w-0 flex-1 text-destructive">{agentLabel(id)} couldn&apos;t reply{m.body ? `: ${m.body}` : "."}</span>
      {state === "sent" ? (
        <span className="text-faint">Asked again…</span>
      ) : (
        <button
          type="button"
          disabled={state === "busy"}
          onClick={() => {
            setState("busy")
            void addChatAgent(chatId, id, null).then((e) => {
              setError(e)
              setState(e ? "idle" : "sent")
            })
          }}
          className="rounded-md border bg-background px-2 py-0.5 font-medium hover:bg-accent disabled:opacity-50"
        >
          Retry
        </button>
      )}
      {error && <span className="w-full text-destructive">{error}</span>}
    </div>
  )
}

function LiveChatRow({ chatId, m, reply, onReply, briefAnswered, researchAnswered, onSend }: { chatId: string; m: ChatMessage; reply?: ReplyRef; onReply: () => void; briefAnswered?: boolean; researchAnswered?: boolean; onSend?: (text: string) => void }) {
  if (m.kind === "joined") {
    const id = senderOf(m.sender)
    return <div className="flex items-center justify-center gap-2 py-1 text-[12px] text-faint"><span className="h-px w-8 bg-border" /><AgentAvatar id={id} size={16} />{agentLabel(id)} joined the chat<span className="h-px w-8 bg-border" /></div>
  }
  if (m.kind === "artifact") {
    const tab = artifactTab(m.body)
    return <ArtifactCard tab={tab} title={m.body} meta={tab === "personas" ? "Table" : "Doc"} />
  }
  if (m.kind === "plan") return <PlanCard chatId={chatId} body={m.body} />
  if (m.kind === "brief") {
    const brief = parseBrief(m.body)
    if (brief && onSend) return <BriefCard brief={brief} answered={!!briefAnswered} onSend={onSend} />
  }
  if (m.kind === "research") {
    const research = parseResearch(m.body)
    if (research) return <ResearchCard research={research} answered={!!researchAnswered} onSend={onSend} />
  }
  if (m.kind === "running") return <RunningCard chatId={chatId} />
  if (m.kind === "failed") return <FailedReply chatId={chatId} m={m} />
  if (m.sender === "you") {
    return (
      <>
        {m.attachments.length > 0 && <ChatAttachments items={m.attachments} />}
        <UserMessage id={m.id} text={m.body} reply={reply} onReply={onReply} />
      </>
    )
  }
  return (
    <AgentMessage id={m.id} from={senderOf(m.sender)} text={m.body} onReply={onReply}>
      {m.reasoning && <Reasoning text={m.reasoning} ms={m.reasoningMs} />}
      {reply && <ReplyQuote reply={reply} />}
      <p className="text-[14px] leading-6 text-foreground/90">{m.body}</p>
    </AgentMessage>
  )
}

/**
 * The message components keep reactions and deletes in the store. This keeps
 * that store in step with the database rows (on load and when another browser
 * changes a message) and writes local changes back, so both survive a reload.
 * `messages` and the store live in refs: only a change of the store map (a user
 * action) or of the rows (a database change) may start a write, never both.
 */
function useChatStoreBridge(messages: ChatMessage[]): string | null {
  const { reactions, deleted, toggleReaction, setDeleted } = useStore()
  const [error, setError] = React.useState<string | null>(null)
  const db = React.useRef(new Map<string, { reactions: string[]; deleted: boolean }>())
  const rows = React.useRef<ChatMessage[]>([])
  const store = React.useRef<{ reactions: typeof reactions; deleted: typeof deleted; toggleReaction: typeof toggleReaction; setDeleted: typeof setDeleted } | null>(null)

  // Latest values for the effects below. Declared first, so it runs before them.
  React.useEffect(() => {
    rows.current = messages
    store.current = { reactions, deleted, toggleReaction, setDeleted }
  })

  // Database → store: mirror loaded rows, and changes another browser made.
  React.useEffect(() => {
    const current = store.current
    if (!current) return
    for (const m of messages) {
      const known = db.current.get(m.id)
      const mirror = (reactions: string[], deleted: boolean) => {
        const now = current.reactions[m.id] ?? []
        for (const emoji of new Set([...now, ...reactions])) {
          if (now.includes(emoji) !== reactions.includes(emoji)) current.toggleReaction(m.id, emoji)
        }
        if ((current.deleted[m.id] ?? false) !== deleted) current.setDeleted(m.id, deleted)
      }
      if (!known) {
        db.current.set(m.id, { reactions: m.reactions, deleted: m.deleted })
        mirror(m.reactions, m.deleted)
      } else if (signature(known.reactions) !== signature(m.reactions)) {
        known.reactions = m.reactions
        mirror(m.reactions, known.deleted)
      } else if (known.deleted !== m.deleted) {
        known.deleted = m.deleted
        mirror(known.reactions, m.deleted)
      }
    }
  }, [messages])

  // Store → database: only when the user's own map changed and differs from the row.
  React.useEffect(() => {
    for (const m of rows.current) {
      const known = db.current.get(m.id)
      const next = reactions[m.id] ?? []
      if (!known || signature(known.reactions) === signature(next)) continue
      void saveChatReactions(m.id, next).then((err) => {
        if (err) setError(err)
        else known.reactions = next
      })
    }
  }, [reactions])

  React.useEffect(() => {
    for (const m of rows.current) {
      const known = db.current.get(m.id)
      const next = deleted[m.id] ?? false
      if (!known || known.deleted === next) continue
      void setChatMessageDeleted(m.id, next).then((err) => {
        if (err) setError(err)
        else known.deleted = next
      })
    }
  }, [deleted])

  return error
}

/** Compare reaction lists regardless of order. */
function signature(reactions: string[]): string {
  return [...reactions].sort().join(" ")
}

/**
 * One live conversation: messages, typing, steps and the composer. The chat
 * page and the campaign's side panel both render this, so they stay in sync.
 * `askChief` sends every plain message to Chief (the side panel is a chat with Chief).
 */
export function LiveChat({ chatId, askChief = false, context, aboveComposer }: { chatId: string; askChief?: boolean; context?: () => Json | null; aboveComposer?: React.ReactNode }) {
  const messages = useChatMessages(chatId)
  const typing = useChatTyping(chatId)
  const progress = useChatProgress(chatId, messages)
  const steps = useChatSteps(chatId)
  const [reply, setReply] = React.useState<ReplyRef | null>(null)
  const writeError = useChatStoreBridge(messages)
  const [sendError, setSendError] = React.useState<string | null>(null)
  const ref = useAutoScroll(messages.length)
  const error = sendError ?? writeError

  const byId = React.useMemo(() => new Map(messages.map((m) => [m.id, m])), [messages])
  const refOf = (id: string | null): ReplyRef | undefined => {
    const m = id ? byId.get(id) : undefined
    return m ? { id: m.id, who: m.sender === "you" ? "you" : senderOf(m.sender), text: m.body } : undefined
  }
  // Only the Brief card sends through here (Answer and plan, Skip): the answer
  // must reach Chief, who then writes the plan. A plain message only reaches
  // @mentioned agents, so Chief is asked explicitly.
  // One answer at a time: the card locks on the first press (a laggy second press is ignored).
  const [sending, setSending] = React.useState(false)
  const send = (text: string) => {
    if (sending) return
    setSending(true)
    setSendError(null)
    void sendChatMessage(chatId, text, null, ["chief"]).then((e) => {
      setSendError(e)
      setSending(false)
    })
  }
  // The brief card is answered once the user wrote anything after it.
  const lastBrief = messages.map((m) => m.kind).lastIndexOf("brief")
  const briefAnswered = sending || (lastBrief >= 0 && messages.slice(lastBrief + 1).some((m) => m.sender === "you"))
  const lastResearch = messages.map((m) => m.kind).lastIndexOf("research")
  const researchAnswered = sending || (lastResearch >= 0 && messages.slice(lastResearch + 1).some((m) => m.sender === "you"))
  // While Chief interviews, researches and plans (no plan card yet), a plain
  // reply is an answer for Chief: a correction of the research, for example.
  // A chat Chief already answers in (interview, research, plan card) keeps going to Chief: a plain
  // message after the plan card ("are you ok?") must not go unanswered (owner 10 Dec).
  const withChief = messages.some((m) => m.sender === "chief")
  const crewOnline = useCrewOnline()
  const chatW = useChatWidth()
  return (
    <>
      <div ref={ref} className="@container min-h-0 flex-1 overflow-x-hidden overflow-y-auto">
        <div className="relative mx-auto flex flex-col gap-3 px-4 py-6 sm:px-6" style={{ maxWidth: chatW }}>
          <ChatWidthHandles />
          {messages.map((m, i) => (
            <React.Fragment key={m.id}>
              <LiveChatRow chatId={chatId} m={m} briefAnswered={briefAnswered} researchAnswered={researchAnswered} onSend={send} reply={refOf(m.replyTo)} onReply={() => setReply({ id: m.id, who: m.sender === "you" ? "you" : senderOf(m.sender), text: m.body })} />
              <StepLines steps={stepsAfter(steps, m.createdAt, messages[i + 1]?.createdAt ?? null)} />
            </React.Fragment>
          ))}
          {typing.map((id) => (
            <TypingIndicator key={id} avatar={<AgentAvatar id={id} size={22} state="working" />} label={agentLabel(id)} step={progress.step} startedAt={chatTypingSince(chatId, id)} lastProgressAt={progress.lastProgressAt} />
          ))}
          {typing.length === 0 && progress.failure && (
            <TypingFailed
              avatar={<AgentAvatar id={progress.failure.agentId} size={22} />}
              label={agentLabel(progress.failure.agentId)}
              error={progress.failure.error}
              onRetry={() => {
                progress.dismissFailure()
                void retryChatReply(chatId, progress.failure!.agentId, messages).then(setSendError)
              }}
            />
          )}
        </div>
      </div>
      <div className="mx-auto w-full px-3 pb-3 sm:px-6 sm:pb-4" style={{ maxWidth: chatW }}>
        {error && <p className="mb-1.5 text-[12.5px] text-destructive">{error}</p>}
        {reply && <ReplyBanner reply={reply} onCancel={() => setReply(null)} />}
        {crewOnline === false && (
          <div className="mx-3 mb-2 rounded-lg border border-warning/40 bg-warning-soft px-3 py-2 text-[12.5px] text-warning" data-testid="crew-offline">
            The crew is offline right now. Your message is saved, and Chief answers as soon as the crew is back.
          </div>
        )}
        {aboveComposer}
        <Composer
          placeholder={reply && reply.who !== "you" ? `Reply to ${agentLabel(reply.who)}…` : "Reply to Chief…"}
          onSubmit={async (text, _names, uploads) => {
            setSendError(null)
            const e = await sendChatMessage(chatId, text, reply?.id, (withChief || askChief) && !/@\w/.test(text) ? ["chief"] : [], context?.() ?? null, uploads)
            setSendError(e)
            // A failed send (upload or insert) keeps the draft and its files.
            if (e) return false
            setReply(null)
          }}
        />
      </div>
    </>
  )
}

/** The agent's reasoning, folded like Claude's: "Thought for 12s", click to read it. */
function Reasoning({ text, ms }: { text: string; ms: number | null }) {
  const [open, setOpen] = React.useState(false)
  const label = ms && ms > 0 ? `Thought for ${Math.max(1, Math.round(ms / 1000))}s` : "Thought"
  return (
    <div className="mb-1" data-testid="chat-reasoning">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="inline-flex items-center gap-1 text-[12.5px] text-muted-foreground hover:text-foreground">
        {label}
        <ChevronRightIcon className={cn("size-3.5 transition-transform", open && "rotate-90")} />
      </button>
      {open && <div className="mt-1 max-h-72 overflow-y-auto whitespace-pre-wrap border-l-2 pl-3 text-[12.5px] leading-5 text-muted-foreground">{text}</div>}
    </div>
  )
}

/** The owner's attached files above their bubble: image thumbnails, other files as links. */
function ChatAttachments({ items }: { items: ChatAttachment[] }) {
  const urls = useSignedPaths(items.map((a) => a.path))
  return (
    <div className="flex flex-wrap justify-end gap-2" data-testid="chat-attachments">
      {items.map((a) => {
        const url = urls.get(a.path)
        return a.mime.startsWith("image/") ? (
          <a key={a.path} href={url} target="_blank" rel="noopener noreferrer" className="block overflow-hidden rounded-xl border bg-muted" title={a.name}>
            {url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={url} alt={a.name} className="max-h-60 max-w-[240px] object-contain" />
            ) : (
              <span className="grid h-24 w-32 place-items-center text-[12px] text-muted-foreground">{a.name}</span>
            )}
          </a>
        ) : (
          <a key={a.path} href={url} target="_blank" rel="noopener noreferrer" className="rounded-lg border bg-card px-3 py-2 text-[12.5px] font-medium hover:border-border-strong">{a.name}</a>
        )
      })}
    </div>
  )
}

function AgentLine({ id, children }: { id: AgentId; children: React.ReactNode }) {
  return (
    <div className="flex items-start gap-3 rr-in">
      <AgentAvatar id={id} size={28} className="mt-0.5" />
      <div className="min-w-0 flex-1">
        <div className="mb-0.5 text-[12.5px] font-semibold text-muted-foreground">{agentLabel(id)}</div>
        {children}
      </div>
    </div>
  )
}

function QuestionCard({ index }: { index: number }) {
  const { answers, answer } = useStore()
  const q = INTERVIEW[index]
  const done = answers[q.id]
  const [sel, setSel] = React.useState<string[]>([])
  const pick = (o: string) => {
    if (done) return
    if (!q.multi) return answer(q.id, [o])
    setSel((s) => (s.includes(o) ? s.filter((x) => x !== o) : [...s, o]))
  }
  return (
    <AgentLine id="chief">
      <div className={cn("rounded-xl border bg-card p-3.5", done && "opacity-70")}>
        <div className="flex items-baseline gap-2">
          <span className="font-mono text-[11px] text-faint">{index + 1}/{INTERVIEW.length}</span>
          <p className="text-[14.5px] font-medium">{q.q}</p>
        </div>
        <p className="mt-0.5 text-[12.5px] text-faint">{q.why}</p>
        <div className="mt-3 flex flex-wrap gap-1.5">
          {q.options.map((o) => {
            const on = done ? done.includes(o) : sel.includes(o)
            return (
              <button key={o} disabled={!!done} onClick={() => pick(o)} className={cn("inline-flex items-center gap-1 rounded-full border px-3 py-1.5 text-[13px]", on ? "border-primary bg-primary-soft text-primary" : "bg-card text-foreground hover:border-border-strong", done && !on && "hidden")}>
                {on && <CheckIcon className="size-3.5" />}{o}
              </button>
            )
          })}
          {done && done.some((d) => !q.options.includes(d)) && <span className="rounded-full border border-primary bg-primary-soft px-3 py-1.5 text-[13px] text-primary">{done.join(", ")}</span>}
        </div>
        {q.multi && !done && (
          <div className="mt-3 flex items-center gap-2">
            <button disabled={!sel.length} onClick={() => answer(q.id, sel)} className="rounded-lg bg-primary px-3 py-1.5 text-[13px] font-medium text-white disabled:opacity-40">Continue</button>
            <span className="text-[12px] text-faint">Pick one or more</span>
          </div>
        )}
      </div>
    </AgentLine>
  )
}

const RESEARCH_STEPS = ["Read workoptional.ai and the book page", "Scan 6 competing investing books (VN, SG)", "Read 1,240 public comments on finance pages", "Cluster readers into personas", "Write message matrix"]

function ResearchBlock() {
  const { phase } = useStore()
  const [step, setN] = React.useState(0)
  const n = phase === "research" ? step : RESEARCH_STEPS.length
  React.useEffect(() => {
    if (phase !== "research") return
    const id = window.setInterval(() => setN((x) => Math.min(RESEARCH_STEPS.length, x + 1)), 800)
    return () => window.clearInterval(id)
  }, [phase])
  const done = n >= RESEARCH_STEPS.length && phase !== "research"
  return (
    <div className="ml-0 @md:ml-10 rounded-xl border bg-card rr-in">
      <div className="flex items-center gap-2 border-b px-3 py-2">
        <AgentAvatar id="scout" size={20} state={done ? "idle" : "working"} />
        <span className="text-[13px] font-semibold">Scout</span>
        <span className="text-[12.5px] text-muted-foreground">· Task T1 Reader research</span>
        <span className={cn("ml-auto text-[12px] font-medium", done ? "text-primary" : "text-success")}>{done ? "Done" : "Working"}</span>
      </div>
      <ul className="flex flex-col gap-1.5 px-3 py-2.5">
        {RESEARCH_STEPS.map((s, i) => (
          <li key={s} className={cn("flex items-center gap-2 text-[13px]", i > n && "text-faint")}>
            {i < n ? <CheckCircle2Icon className="size-3.5 text-primary" /> : i === n ? <Loader2Icon className="size-3.5 animate-spin text-success" /> : <SearchIcon className="size-3.5" />}
            {s}
          </li>
        ))}
      </ul>
    </div>
  )
}

const TAB_ICON: Record<CanvasTab, React.ElementType> = { brief: FileTextIcon, personas: TableIcon, plan: SparklesIcon, calendar: CalendarDaysIcon, browser: MonitorIcon }

export function ArtifactCard({ tab, title, meta }: { tab: CanvasTab; title: string; meta: string }) {
  const { openCanvas } = useStore()
  const Icon = TAB_ICON[tab]
  return (
    <button onClick={() => openCanvas(tab)} className="ml-0 @md:ml-10 flex max-w-[420px] items-center gap-3 rounded-xl border bg-card p-3 text-left hover:border-border-strong rr-in">
      <span className="grid size-9 place-items-center rounded-md bg-muted text-muted-foreground"><Icon className="size-4" /></span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[13.5px] font-medium">{title}</span>
        <span className="text-[12px] text-faint">{meta}</span>
      </span>
      <span className="text-[12.5px] font-medium text-primary">Open</span>
    </button>
  )
}

function PlanCard({ chatId, body }: { chatId?: string; body?: string }) {
  const { phase, runPlan, openCanvas, setCampaignTab } = useStore()
  const link = useChatCampaign(chatId ?? null)
  const [created, setCreated] = React.useState<CreateCampaignResult | null>(null)
  const [creating, setCreating] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  // Live chats create through the database; the mock keeps the prototype action.
  const live = !!chatId && !IS_MOCK
  // The plan Chief generated from the goal (#115); null means the book launch.
  const proposed = React.useMemo(() => (live ? parseProposedPlan(body) : null), [live, body])
  const strategy = React.useMemo(() => (live ? parseStrategy(body) : null), [live, body])
  const campaignId = created?.campaignId ?? link.campaignId
  // The channels the new campaign posts to: every connected one on by default.
  const { options: channelOptions, loading: channelsLoading } = useChannelOptions()
  const [picked, setPicked] = React.useState<SwitchKind[] | null>(null)
  const plannedChannels = proposed?.channels ?? null
  const [allChannels, setAllChannels] = React.useState(false)
  const selected = picked ?? defaultChannelSelection(channelOptions, plannedChannels)
  const toggleChannel = (kind: SwitchKind, on: boolean) =>
    setPicked((current) => {
      const base = current ?? defaultChannelSelection(channelOptions, plannedChannels)
      return on ? [...new Set([...base, kind])] : base.filter((k) => k !== kind)
    })
  const create = () => {
    if (!chatId || creating) return
    const fb = channelOptions.find((o) => o.kind === "facebook")
    if (fb && selected.includes("facebook") && fb.pages && fb.pages.length > 1 && !fb.pageId) {
      setError("Choose the Facebook Page this campaign posts to.")
      return
    }
    setCreating(true)
    setError(null)
    // A Page chosen by its name (not yet saved) becomes the project's Page, so the crew posts there.
    const savePage = fb && selected.includes("facebook") && fb.pageId && fb.pageSaved === false ? setPrimaryFacebookPage(fb.pageId) : Promise.resolve(null)
    void savePage.then(() => createCampaignFromPlan(chatId, withSelectedChannels(proposed ?? planForCreation(), channelOptions, selected)).then(({ data, error: writeError }) => {
      setCreating(false)
      if (writeError || !data) {
        setError(writeError ?? "Could not create the campaign.")
        return
      }
      setCreated(data)
      link.refresh()
      setCampaignTab("overview")
    }))
  }
  const budget = proposed?.budget ?? (live ? { ai: 0, ads: 0 } : PLAN.budget)
  // Live mode shows only the plan Chief actually proposed, never the sample plan.
  if (live && !proposed)
    return (
      <div className="ml-0 @md:ml-10 flex items-center gap-2 rounded-xl border bg-card px-4 py-3 text-[13px] rr-in">
        {campaignId ? (
          <button onClick={() => setCampaignTab("overview")} className="inline-flex items-center gap-1.5 font-medium text-success"><CheckIcon className="size-4" /> Campaign created · open</button>
        ) : (
          <span className="text-muted-foreground">Chief has not proposed a plan yet. Answer the questions above or ask for one.</span>
        )}
      </div>
    )
  return (
    <div className="@container ml-0 @md:ml-10 overflow-hidden rounded-2xl border bg-card shadow-sm rr-in" data-testid="plan-card">
      <div className="flex flex-col gap-3 px-4 pt-4 pb-3">
        <div className="flex items-start gap-3">
          <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-primary-soft text-primary"><RocketIcon className="size-4.5" /></span>
          <div className="min-w-0 flex-1">
            <span className="inline-flex items-center gap-1 rounded-full bg-warning-soft px-2 py-0.5 text-[11px] font-medium text-warning">Campaign proposal · needs your OK</span>
            <div className="mt-1 text-[16px] leading-snug font-semibold">{proposed?.title ?? PLAN.title}</div>
          </div>
        </div>
        {!proposed && <KpiTiles kpis={PLAN.kpis} />}
      </div>
      {!proposed && <div className="grid divide-y border-b @md:grid-cols-3 @md:divide-x @md:divide-y-0">
        {PLAN.phases.map((p) => (
          <div key={p.name} className="px-3 py-2.5">
            <div className="text-[13px] font-semibold">{p.name}</div>
            <div className="text-[11.5px] text-faint">{p.when}</div>
            <div className="mt-1 text-[12.5px] text-muted-foreground">{p.goal}</div>
          </div>
        ))}
      </div>}
      {proposed &&
        planLayout(proposed).map((l) => {
          // Chief chose which sections this card shows, in which order, under which headings (owner 10 Dec).
          if (l.section === "targets")
            return proposed.kpis.length > 0 ? (
              <div key="targets" className="border-t px-4 py-3">
                {l.heading && <SectionHeading>{l.heading}</SectionHeading>}
                <KpiTiles kpis={proposed.kpis} />
              </div>
            ) : null
          if (l.section === "strategy") return strategy ? <StrategySummary key="strategy" strategy={strategy} /> : null
          if (l.section === "drafts") return <PlanDrafts key="drafts" plan={proposed} />
          if (l.section === "steps")
            return <PlanSteps key="steps" heading={l.heading} steps={proposed.steps.map((s) => ({ ...s, title: stepTitleFor(s.title, proposed.channels?.length ?? 2) }))} title={proposed.title} />
          if (l.section === "channels" && !campaignId)
            return l.compact && !allChannels ? (
              <div key="channels" className="flex flex-wrap items-center gap-x-2 gap-y-1 border-t px-4 py-2.5 text-[12.5px]" data-testid="plan-channels-compact">
                <span className="text-faint">{l.heading ?? "Posts to"}</span>
                <span className="font-medium">
                  {channelOptions.filter((o) => selected.includes(o.kind)).map((o) => (o.kind === "facebook" && o.pageId ? `${o.label} · ${o.detail.replace(/^Posts as /, "")}` : o.label)).join(", ") ||
                    // Planned but not connected here yet: say which, so the owner knows what to connect.
                    channelOptions.filter((o) => plannedChannels?.includes(o.kind)).map((o) => `${o.label} (${o.detail.toLowerCase()})`).join(", ") ||
                    "No channel yet"}
                </span>
                <button type="button" onClick={() => setAllChannels(true)} className="font-medium text-primary hover:underline" data-testid="plan-change-channels">{selected.length === 0 ? "Connect" : "Change"}</button>
              </div>
            ) : (
              <div key="channels" className="border-t px-4 py-3" data-testid="plan-channels">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span className="text-[12px] font-semibold tracking-wide text-faint uppercase">{l.heading ?? "Channels this campaign posts to"}</span>
                  <span className="text-[12px] text-faint">{selected.length} on</span>
                </div>
                <ChannelSwitches options={shownChannelOptions(channelOptions, plannedChannels, selected, allChannels)} isOn={(kind) => selected.includes(kind)} onToggle={toggleChannel} loading={channelsLoading} compact />
                {!allChannels && shownChannelOptions(channelOptions, plannedChannels, selected, false).length < channelOptions.length && (
                  <button type="button" onClick={() => setAllChannels(true)} className="mt-2 text-[12.5px] font-medium text-primary hover:underline" data-testid="plan-add-channel">+ Add a channel</button>
                )}
              </div>
            )
          return null
        })}
      {proposed ? null : (
      <ol className="flex flex-col gap-1.5 px-4 py-3">
        {PLAN.steps.map((s, i) => (
          <li key={i} className="flex items-center gap-2 text-[13px]">
            <AgentAvatar id={s.agent} size={20} />
            <span className="w-14 shrink-0 font-semibold">{agent(s.agent).name}</span>
            <span className="min-w-0 flex-1 truncate">{s.what}</span>
            <span className="hidden shrink-0 text-[12px] text-faint sm:inline">{s.out}</span>
          </li>
        ))}
      </ol>
      )}
      {!proposed && !campaignId && phase === "planned" && (
        <div className="border-t px-4 py-3" data-testid="plan-channels">
          <div className="mb-2 flex items-center justify-between gap-2">
            <span className="text-[12px] font-semibold tracking-wide text-faint uppercase">Channels this campaign posts to</span>
            <span className="text-[12px] text-faint">{selected.length} on</span>
          </div>
          <ChannelSwitches options={shownChannelOptions(channelOptions, plannedChannels, selected, allChannels)} isOn={(kind) => selected.includes(kind)} onToggle={toggleChannel} loading={channelsLoading} compact />
          {!allChannels && shownChannelOptions(channelOptions, plannedChannels, selected, false).length < channelOptions.length && (
            <button type="button" onClick={() => setAllChannels(true)} className="mt-2 text-[12.5px] font-medium text-primary hover:underline" data-testid="plan-add-channel">+ Add a channel</button>
          )}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2 border-t bg-muted/50 px-4 py-2.5 [&_button]:whitespace-nowrap">
        {live ? (
          campaignId ? (
            <button onClick={() => setCampaignTab("overview")} className="inline-flex items-center gap-1.5 text-[13px] font-medium text-success"><CheckIcon className="size-4" /> Campaign created · open</button>
          ) : (
            <button onClick={create} disabled={creating || link.loading} className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-[13px] font-medium text-white hover:bg-primary-hover disabled:opacity-50">
              {creating ? <Loader2Icon className="size-3.5 animate-spin" /> : <PlayIcon className="size-3.5" />} {creating ? "Creating…" : "Create campaign"}
            </button>
          )
        ) : phase === "planned" ? (
          <button onClick={runPlan} className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-[13px] font-medium text-white hover:bg-primary-hover"><PlayIcon className="size-3.5" /> Create campaign</button>
        ) : (
          <button onClick={() => setCampaignTab("overview")} className="inline-flex items-center gap-1.5 text-[13px] font-medium text-success"><CheckIcon className="size-4" /> Campaign created · open</button>
        )}
        <button onClick={() => openCanvas("plan")} className="rounded-lg px-3 py-1.5 text-[13px] font-medium text-muted-foreground hover:bg-accent">Edit in canvas</button>
        <span className="ml-auto text-[12px] whitespace-nowrap text-faint">AI budget ${budget.ai} · ads ${budget.ads}</span>
      </div>
      {live && error && <p className="border-t px-4 py-2 text-[12.5px] text-destructive">{error}</p>}
    </div>
  )
}

/** A section title on the proposal card, as Chief wrote it. */
function SectionHeading({ children }: { children: React.ReactNode }) {
  return <div className="mb-2 text-[12px] font-semibold tracking-wide text-faint uppercase">{children}</div>
}

/** Targets as small tiles: the number first, the rest truncated (full text on hover). */
function KpiTiles({ kpis }: { kpis: { k: string; v: string; by?: string; source?: "owner" | "suggested" }[] }) {
  const [all, setAll] = React.useState(false)
  const shown = all ? kpis : kpis.slice(0, 3)
  const short = (v: string) => v.replace(/\s*\(.*?\)\s*/g, " ").split(/,\s|\s+(?:by|on|per|from|across|in)\s+/i)[0]!.trim()
  const date = (by?: string) => {
    const d = by ? new Date(by) : null
    return d && !Number.isNaN(d.getTime()) ? d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : by ?? ""
  }
  return (
    <div className="flex flex-col gap-1.5">
      <div className="grid gap-2 @md:grid-cols-3">
        {shown.map((k) => (
          <div key={k.k} className="min-w-0 rounded-lg border bg-muted/30 px-3 py-2" title={`${k.v} · ${k.k}${k.by ? ` · by ${k.by}` : ""}`}>
            <div className="flex items-center gap-1.5">
              <span className="truncate text-[14px] font-semibold">{short(k.v)}</span>
              {k.source === "suggested" && <span className="shrink-0 rounded-full bg-muted px-1.5 text-[10.5px] font-medium text-muted-foreground" title="Chief suggested this target; edit it in the canvas before you create the campaign">Suggested</span>}
            </div>
            <div className="truncate text-[12px] text-muted-foreground">{k.k}</div>
            {k.by && <div className="text-[11.5px] text-faint">by {date(k.by)}</div>}
          </div>
        ))}
      </div>
      {kpis.length > 3 && <button onClick={() => setAll(!all)} className="w-fit text-[12px] font-medium text-primary">{all ? "Show fewer targets" : `+${kpis.length - 3} more targets`}</button>}
    </div>
  )
}

type ProposedStep = { id: string; title: string; owner: string; brief?: string; how?: string; output?: string; dependsOn?: string[] }

/** The plan's steps in one line each; the briefs open in a dialog. */
function PlanSteps({ steps, title, heading }: { steps: ProposedStep[]; title: string; heading?: string }) {
  const [open, setOpen] = React.useState(false)
  const [all, setAll] = React.useState(false)
  const shown = all ? steps : steps.slice(0, 5)
  return (
    <div className="border-t px-4 py-3">
      <div className="mb-2 flex items-center justify-between">
        <span className="text-[12px] font-semibold tracking-wide text-faint uppercase">{heading ?? `${steps.length} steps · who does what`}</span>
        <button onClick={() => setOpen(true)} className="text-[12.5px] font-medium text-primary">See the details</button>
      </div>
      <ol className="flex flex-col">
        {shown.map((s, i) => (
          <li key={s.id} className="flex items-start gap-2.5 py-1 text-[13px]">
            <span className="w-4 shrink-0 pt-0.5 text-right text-[11.5px] text-faint tabular-nums">{i + 1}</span>
            <AgentAvatar id={s.owner as AgentId} size={20} />
            <span className="min-w-0 flex-1">
              <span className="block truncate" title={s.title}>{s.title}</span>
              {(s.how || s.output) && (
                <span className="block text-[12px] leading-snug text-muted-foreground">
                  {s.how}
                  {s.output && <span className="text-faint">{s.how ? " → " : ""}{s.output}</span>}
                </span>
              )}
            </span>
            <span className="hidden shrink-0 self-start text-[12px] text-faint @md:inline">{agentLabel(s.owner as AgentId)}</span>
          </li>
        ))}
      </ol>
      {steps.length > 5 && <button onClick={() => setAll(!all)} className="mt-1 pl-6 text-[12px] font-medium text-primary">{all ? "Show fewer" : `+${steps.length - 5} more steps`}</button>}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[85vh] w-[min(760px,calc(100vw-2rem))] max-w-none overflow-y-auto sm:max-w-none">
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>Each step, who does it and what they were asked to do.</DialogDescription>
          <ol className="flex flex-col gap-2">
            {steps.map((s, i) => (
              <li key={s.id}>
                <details className="group rounded-lg border px-3 py-2.5" open={i === 0}>
                  <summary className="flex cursor-pointer list-none items-center gap-2.5 [&::-webkit-details-marker]:hidden">
                    <span className="font-mono text-[11.5px] text-faint">{s.id}</span>
                    <AgentAvatar id={s.owner as AgentId} size={20} />
                    <span className="min-w-0 flex-1 text-[13.5px] font-medium">{s.title}</span>
                    <span className="shrink-0 text-[12px] text-faint">{agentLabel(s.owner as AgentId)}{s.dependsOn && s.dependsOn.length > 0 ? ` · after ${s.dependsOn.join(", ")}` : ""}</span>
                  </summary>
                  {s.how && <p className="mt-2 text-[13px]"><span className="font-medium">How: </span>{s.how}</p>}
                  {s.output && <p className="mt-1 text-[13px]"><span className="font-medium">You get: </span>{s.output}</p>}
                  {s.brief && <p className="mt-2 text-[13px] leading-relaxed text-muted-foreground">{s.brief}</p>}
                </details>
              </li>
            ))}
          </ol>
        </DialogContent>
      </Dialog>
    </div>
  )
}

function RunningCard({ chatId }: { chatId?: string }) {
  const { setCampaignTab } = useStore()
  const link = useChatCampaign(chatId ?? null)
  const live = !!chatId && !IS_MOCK
  const name = (live ? link.campaignName : null) ?? "Book launch · Jan 15"
  const tasks = live && !link.loading ? link.taskCount : 8
  const settingUp = live && link.settingUp
  const progress = useCampaignProgress(live ? link.campaignId : null)
  return (
    <AgentLine id="chief">
      <p className="text-[14px] leading-relaxed">{settingUp ? "Campaign created. I'm putting the tasks on the shared list now; they show up on the campaign page in a moment." : `Campaign created. I put ${tasks} tasks on the shared list and assigned them. Follow progress on the campaign page; questions and approvals come to your Inbox. Keep talking to me here any time, and use #T3 to point at a task.`}</p>
      <button onClick={() => setCampaignTab("overview")} className="mt-2 inline-flex items-center gap-2 rounded-lg border bg-card px-3 py-2 text-[13px] font-medium hover:border-border-strong">
        <RocketIcon className="size-4 text-primary" /> Open {name} <ArrowRightIcon className="size-3.5" />
      </button>
      {progress && <CampaignProgressView progress={progress} onOpenContent={() => setCampaignTab("content")} onOpenTasks={() => setCampaignTab("tasks")} onSchedule={(id, enabled, runNow) => void setSchedule(id, enabled, runNow)} />}
    </AgentLine>
  )
}

/* ---------------- Crew lane ---------------- */

function Mention({ text }: { text: string }) {
  const parts = text.split(/(@[A-Z][a-z]+)/g)
  return <>{parts.map((p, i) => (p.startsWith("@") ? <span key={i} className="rounded bg-primary-soft px-1 font-medium text-primary">{p}</span> : <React.Fragment key={i}>{p}</React.Fragment>))}</>
}

export function CrewLane({ filter }: { filter?: AgentId } = {}) {
  const { lane: all, agentState, laneSend, dmSend } = useStore()
  const lane = filter ? all.filter((l) => l.from === filter || l.to?.includes(filter)) : all
  const ref = useAutoScroll(lane.length)
  const [reply, setReply] = React.useState<ReplyRef | null>(null)
  const working = AGENTS.filter((a) => agentState[a.id] === "working")
  const submit = (t: string) => {
    const m = t.match(/^@(\w+)/)
    const target = m && AGENTS.find((a) => a.name.toLowerCase().startsWith(m[1].toLowerCase()) || a.id === m[1].toLowerCase())
    if (target) dmSend(target.id, t, reply?.id)
    else if (reply && reply.who !== "you") dmSend(reply.who, t, reply.id)
    else laneSend(t, reply?.id)
    setReply(null)
  }
  const refOf = (id?: string): ReplyRef | undefined => {
    const x = id ? lane.find((l) => l.id === id) : undefined
    return x ? { id: x.id, who: x.from, text: x.text } : undefined
  }
  const chatW = useChatWidth()
  return (
    <>
      <div ref={ref} className="min-h-0 flex-1 overflow-y-auto">
        <div className="relative mx-auto flex flex-col gap-2 px-4 py-5 sm:px-6" style={{ maxWidth: chatW }}>
          <ChatWidthHandles />
          <p className="mb-2 text-center text-[12.5px] text-faint">Crew lane · agents talk here with @mentions. Start a message with @name to reach one agent.</p>
          {lane.map((m, i) => {
            const prev = lane[i - 1]
            const compact = !!prev && prev.from === m.from && prev.from !== "you" && String(prev.to) === String(m.to) && m.t - prev.t < 2 && !m.replyTo
            return <LaneRow key={m.id} m={m} compact={compact} reply={refOf(m.replyTo)} onReply={() => setReply({ id: m.id, who: m.from, text: m.text })} />
          })}
          {working.length > 0 && (
            <div className="mt-2 flex items-center gap-2 text-[12.5px] text-faint">
              <span className="flex -space-x-1.5">{working.map((a) => <AgentAvatar key={a.id} id={a.id} size={18} className="ring-2 ring-background" />)}</span>
              {working.map((a) => a.name).join(", ")} working
              <span className="flex gap-0.5"><Dot /><Dot d={150} /><Dot d={300} /></span>
            </div>
          )}
        </div>
      </div>
      <div className="mx-auto w-full px-3 pb-3 sm:px-6 sm:pb-4" style={{ maxWidth: chatW }}>
        {reply && <ReplyBanner reply={reply} onCancel={() => setReply(null)} />}
        <Composer placeholder={reply && reply.who !== "you" ? `Reply to ${agentLabel(reply.who)}…` : "Message the crew, or @Inky to message one agent…"} onSubmit={submit} />
      </div>
    </>
  )
}

function Dot({ d = 0 }: { d?: number }) {
  return <span className="size-1 rounded-full bg-current rr-pulse" style={{ animationDelay: `${d}ms` }} />
}

function LaneRow({ m, compact, reply, onReply }: { m: LaneMsg; compact: boolean; reply?: ReplyRef; onReply: () => void }) {
  const { laneAnswer, setCampaignTab, openCanvas } = useStore()
  const to = m.to?.map((t) => (t === "you" ? "you" : agent(t).name)).join(", ")
  const time = laneTime(m.t)
  if (m.from === "you") return <UserMessage id={m.id} to={to} time={time} text={m.text} reply={reply} onReply={onReply} />
  return (
    <div className={cn(!compact && "mt-2")}>
      <AgentMessage id={m.id} from={m.from} to={to} time={time} text={m.text} compact={compact} onReply={onReply}>
        {reply && <ReplyQuote reply={reply} />}
        <div className={cn("text-[14px] leading-6 text-foreground/90", m.kind === "ask" && "rounded-xl border border-warning/40 bg-warning-soft p-3")}>
          {m.kind === "ask" && <div className="mb-1 text-[12px] font-semibold text-warning">Needs your answer · task T3 is paused</div>}
          <Mention text={m.text} />
          {m.kind === "ask" && m.options && (
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {m.options.map((o) => (
                <button key={o} disabled={!!m.answered} onClick={() => laneAnswer(m.id, o)} className={cn("rounded-full border bg-card px-3 py-1 text-[13px]", m.answered === o ? "border-primary bg-primary-soft text-primary" : m.answered ? "hidden" : "hover:border-border-strong")}>
                  {m.answered === o && <CheckIcon className="mr-1 inline size-3.5" />}{o}
                </button>
              ))}
            </div>
          )}
        </div>
        {m.kind === "artifact" && m.artifact && (
          <button onClick={() => openCanvas(m.artifact!.type === "Table" ? "personas" : "brief")} className="mt-2 flex w-full max-w-[360px] items-center gap-2.5 rounded-lg border bg-card p-2.5 text-left hover:border-border-strong">
            <span className="grid size-8 shrink-0 place-items-center rounded-md bg-muted text-muted-foreground">{m.artifact.type === "Table" ? <UsersIcon className="size-4" /> : <FileTextIcon className="size-4" />}</span>
            <span className="min-w-0"><span className="block truncate text-[13px] font-medium">{m.artifact.title}</span><span className="text-[12px] text-faint">{m.artifact.type} · shared as a link</span></span>
          </button>
        )}
        {m.kind === "done" && (
          <button onClick={() => setCampaignTab("content")} className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-[13px] font-medium text-white">Review approvals <ArrowRightIcon className="size-3.5" /></button>
        )}
      </AgentMessage>
    </div>
  )
}

export { PanelRightCloseIcon }
