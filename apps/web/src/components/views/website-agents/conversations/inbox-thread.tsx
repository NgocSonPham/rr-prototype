"use client"

import * as React from "react"
import { CheckIcon, Loader2Icon, MailIcon, MoreHorizontalIcon, PencilLineIcon, SparklesIcon } from "lucide-react"
import { cn } from "@/lib/utils"
import { formatClock } from "@/lib/time"
import { answerHeldMessage, PAGE_UNAVAILABLE, replyAsYou, setConversationStatus, visitorLabel, type ConversationStatus, type ConversationWriteScope, type WidgetConversation, type WidgetMessage } from "@/lib/data/widget"
import type { ConversationMark } from "@/lib/data/website-inbox"
import { Switch } from "@/components/ui/switch"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip"
import { useWorkspace } from "../shell/workspace-layout"
import { PanelSection } from "../shell/panel-section"
import { Skeleton, SkeletonText } from "../shell/skeleton"
import { Btn, Label, Pill } from "../ui"
import { isPausedAcknowledgement } from "@/lib/website-agent/paused-ack"
import { assistantHtml, fixAnswerHash, formatAgo, heldUnanswered, questionBefore, rowState, summarizeConversation } from "./logic"

/** hold: auto-reply off (a person follows the chat). unhold: auto-reply back on. resume: reopen a done chat. */
export type ThreadAction = "reply" | "close" | "resume" | "hold" | "unhold"

const NEXT_STATUS: Record<ThreadAction, ConversationStatus> = { reply: "needs_human", close: "closed", resume: "open", hold: "needs_human", unhold: "open" }

type MarkHandler = (action: ConversationMark, next: WidgetConversation) => Promise<void>

/** The thread column: summary, messages, who the visitor is, the reply box. */
export function InboxThread({ conversation, messages, loading, loadError, onRetry, scope, agentName, agentAvatar, context, takeoverName, canOperate, onChanged, onMark }: {
  conversation?: WidgetConversation
  messages: WidgetMessage[]
  loading: boolean
  loadError?: string
  onRetry: () => void
  scope?: ConversationWriteScope
  agentName: string
  /** The assistant's face (AgentAvatar), beside its replies. */
  agentAvatar?: React.ReactNode
  /** Where the chat happened and who follows it ("example.com · Consultant"), shown under the title. */
  context?: string
  /** The person who took the chat over ("You" for yourself), for the summary. */
  takeoverName?: string
  canOperate: boolean
  /** Called with the conversation as it should look after the action, then the lists reload. */
  onChanged: (action: ThreadAction, next: WidgetConversation, sent?: WidgetMessage) => Promise<void>
  /** Seen, unread, spam (live project Conversations). Opening an unread chat marks it seen. */
  onMark?: MarkHandler
}) {
  const workspace = useWorkspace()
  if (!conversation) {
    return (
      <PanelSection title="Conversation">
        <div className="flex h-full min-h-48 flex-col items-center justify-center gap-1 text-center">
          <p className="m-0 text-[14px] font-medium">Pick a chat to read it</p>
          <p className="m-0 max-w-xs text-[13px] text-muted-foreground">You will see a short summary, the full conversation and a box to reply.</p>
          {workspace?.stacked && <Btn onClick={() => workspace.show("list")} className="mt-3 h-11">Choose a chat</Btn>}
        </div>
      </PanelSection>
    )
  }
  return (
    <ThreadBody key={conversation.id} conversation={conversation} messages={messages} loading={loading} loadError={loadError}
      onRetry={onRetry} scope={scope} agentName={agentName} agentAvatar={agentAvatar} context={context} takeoverName={takeoverName} canOperate={canOperate}
      onChanged={onChanged} onMark={onMark} />
  )
}

function ThreadBody({ conversation, messages, loading, loadError, onRetry, scope, agentName, agentAvatar, context, takeoverName, canOperate, onChanged, onMark }: {
  conversation: WidgetConversation
  messages: WidgetMessage[]
  loading: boolean
  loadError?: string
  onRetry: () => void
  scope?: ConversationWriteScope
  agentName: string
  agentAvatar?: React.ReactNode
  context?: string
  takeoverName?: string
  canOperate: boolean
  onChanged: (action: ThreadAction, next: WidgetConversation, sent?: WidgetMessage) => Promise<void>
  onMark?: MarkHandler
}) {
  const [text, setText] = React.useState("")
  // The switch flips at once and rolls back if the write fails, so nothing in the header moves while it saves.
  const [optimistic, setOptimistic] = React.useState<boolean>()
  const [answering, setAnswering] = React.useState(false)
  const [busy, setBusy] = React.useState<ThreadAction>()
  const [error, setError] = React.useState<string>()
  const [pending, setPending] = React.useState<WidgetMessage[]>([])
  const retry = React.useRef<{ text: string; id: string }>(undefined)
  const body = React.useRef<HTMLDivElement>(null)
  const stick = React.useRef(true)
  const closed = conversation.status === "closed"
  const autoReply = optimistic ?? conversation.status === "open"
  const state = rowState(conversation)
  const all = [...messages, ...pending.filter((p) => !messages.some((m) => m.id === p.id))]
  const held = !closed && autoReply && !loading ? heldUnanswered(all) : undefined

  // Opening a chat marks it seen, once per new visitor message; "Mark as unread" keeps it New until then.
  const handled = React.useRef("")
  const seenKey = `${conversation.id}|${conversation.lastMessageAt}`
  React.useEffect(() => {
    if (!onMark || !conversation.unread || handled.current === seenKey) return
    handled.current = seenKey
    onMark("seen", { ...conversation, unread: undefined }).catch(() => undefined)
  }, [onMark, conversation, seenKey])

  async function mark(action: ConversationMark) {
    if (!onMark) return
    setError(undefined)
    if (action === "unread") handled.current = seenKey
    const next: WidgetConversation = action === "unread" ? { ...conversation, unread: true }
      : action === "spam" ? { ...conversation, spam: true } : { ...conversation, spam: undefined }
    try {
      await onMark(action, next)
    } catch (caught) {
      setError(caught instanceof Error && caught.message ? caught.message : "That did not work. Try again.")
    }
  }

  async function answerHeld() {
    if (answering || !scope) return
    setAnswering(true)
    setError(undefined)
    try {
      const result = await answerHeldMessage(conversation.id, scope)
      if (!result.ok) throw new Error(result.error)
      await onChanged("reply", conversation)
    } catch (caught) {
      setError(caught instanceof Error && caught.message ? caught.message : "The assistant could not answer. Try again.")
    } finally {
      setAnswering(false)
    }
  }

  React.useLayoutEffect(() => {
    const element = body.current
    if (element && stick.current) element.scrollTop = element.scrollHeight
  }, [all.length, loading])

  async function run(action: ThreadAction) {
    if (busy) return
    const message = text.trim()
    if (action === "reply" && !message) return
    setBusy(action)
    if (action === "hold" || action === "unhold") setOptimistic(action === "unhold")
    setError(undefined)
    const requestId = retry.current?.text === message ? retry.current.id : crypto.randomUUID()
    const sent: WidgetMessage | undefined = action === "reply" ? {
      id: requestId, conversationId: conversation.id, sender: "you", body: message, status: "answered", sources: [], citedIds: [],
      confidence: null, note: "", createdAt: new Date().toISOString(),
    } : undefined
    if (sent) { retry.current = { text: message, id: requestId }; setPending((list) => [...list, sent]); stick.current = true }
    try {
      const result = action === "reply" ? await replyAsYou(conversation.id, message, scope, requestId)
        : await setConversationStatus(conversation.id, NEXT_STATUS[action], scope)
      if (!result.ok) throw new Error(result.error)
      if (action === "reply") { setText(""); retry.current = undefined }
      // A person replying, taking over or marking done has seen to "Needs a person".
      const next: WidgetConversation = { ...conversation, status: NEXT_STATUS[action], ...(NEXT_STATUS[action] !== "open" && { needsPerson: undefined }) }
      await onChanged(action, next, sent)
    } catch (caught) {
      if (sent) setPending((list) => list.filter((p) => p.id !== sent.id))
      setError(caught instanceof Error && caught.message ? caught.message : "That did not work. Try again.")
    } finally {
      setBusy(undefined)
      setOptimistic(undefined)
    }
  }

  const page = conversation.pagePath || PAGE_UNAVAILABLE
  const meta = [context, `Started ${formatClock(conversation.createdAt)}`, page !== PAGE_UNAVAILABLE ? `on ${page}` : "", formatAgo(conversation.lastMessageAt) && `${formatAgo(conversation.lastMessageAt)} ago`]
    .filter(Boolean).join(" · ")
  const switchHint = closed ? "Reopen the chat to change auto-reply."
    : autoReply ? "The assistant answers this visitor. Turn off to answer yourself."
      : takeoverName === "You" ? "You follow this chat. Turn on to let the assistant answer again."
        : takeoverName ? `${takeoverName} follows this chat. Turn on to let the assistant answer again.`
          : "Auto-reply is off. Turn on to let the assistant answer again."
  const autoNote = closed ? "" : autoReply
    ? `Auto-reply is on: ${agentName} answers this visitor. Sending a reply turns it off.`
    : `Auto-reply is off: ${agentName} stays quiet and you answer this visitor.`

  return (
    <PanelSection
      title={visitorLabel(conversation)}
      description={meta}
      actions={<>
        {/* A fixed width, so a longer or shorter status never moves the switch and buttons beside it. Shown when the
            column (not the window) has room: beside the Session column the visitor's name keeps its space. */}
        <Pill tone={state.tone} className="hidden w-[9.5rem] justify-center @[36rem]:inline-flex">
          <span className="truncate">{state.label}</span>
        </Pill>
        {canOperate && (
          // The hint opens under the switch, so it never covers the buttons beside it.
          <TooltipProvider delayDuration={400}>
            <Tooltip>
              <TooltipTrigger asChild>
                <label className={cn("flex h-9 cursor-pointer items-center gap-2 rounded-[10px] border px-2.5 text-[13px] font-medium", closed && "cursor-not-allowed opacity-60")}>
                  <span>Auto-reply</span>
                  <Switch
                    checked={autoReply}
                    disabled={closed || loading}
                    aria-busy={busy === "hold" || busy === "unhold"}
                    onCheckedChange={(on) => void run(on ? "unhold" : "hold")}
                    aria-label={autoReply ? "Auto-reply on. Turn off to answer this visitor yourself." : "Auto-reply off. Turn on to let the assistant answer."}
                    className="aria-busy:animate-pulse"
                  />
                </label>
              </TooltipTrigger>
              <TooltipContent side="bottom" align="end" sideOffset={6} className="max-w-64">{switchHint}</TooltipContent>
            </Tooltip>
          </TooltipProvider>
        )}
        {canOperate && (
          <Btn variant="secondary" disabled={Boolean(busy) || loading} onClick={() => void run(closed ? "resume" : "close")} className="h-9 min-w-9 px-2.5 @3xl:min-w-[7.5rem] @3xl:px-3" title={closed ? "Reopen" : "Mark done"}>
            {busy === "close" || busy === "resume" ? <Loader2Icon className="size-4 animate-spin" aria-hidden /> : <CheckIcon className="size-4" aria-hidden />}
            {/* Phones and narrow columns: the icon only, so the visitor's name keeps its room. */}
            <span className="@max-3xl:sr-only">{closed ? "Reopen" : "Mark done"}</span>
          </Btn>
        )}
        {onMark && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button type="button" aria-label="More actions for this chat"
                className="grid size-9 shrink-0 place-items-center rounded-[10px] border text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-primary">
                <MoreHorizontalIcon className="size-4" aria-hidden />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="min-w-[180px]">
              <DropdownMenuItem disabled={conversation.unread} onSelect={() => void mark("unread")}>Mark as unread</DropdownMenuItem>
              {canOperate && (conversation.spam
                ? <DropdownMenuItem onSelect={() => void mark("not_spam")}>Not spam</DropdownMenuItem>
                : <DropdownMenuItem onSelect={() => void mark("spam")} className="text-destructive focus:text-destructive">Mark as spam</DropdownMenuItem>)}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </>}
      className="@container"
      bodyClassName="p-0 flex flex-col"
      footer={canOperate ? (
        <form
          className="flex flex-col gap-2"
          onSubmit={(event) => { event.preventDefault(); void run("reply") }}
        >
          <label htmlFor="inbox-reply" className="text-[13px] font-medium">Reply to {conversation.visitorName || "the visitor"}</label>
          <textarea
            id="inbox-reply"
            rows={3}
            maxLength={4000}
            value={text}
            disabled={closed || Boolean(busy)}
            onChange={(event) => setText(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); void run("reply") }
            }}
            placeholder={closed ? "This chat is done. Reopen it to reply." : "Write a reply. The visitor sees it in the chat window."}
            className="h-[84px] resize-none rounded-xl border border-border-strong bg-card px-3 py-2 text-[13.5px] outline-none placeholder:text-faint focus:border-primary disabled:opacity-60"
          />
          <div className="flex min-h-9 items-center justify-between gap-3">
            <span role={error ? "alert" : "status"} className={cn("min-w-0 text-[12.5px]", error ? "text-destructive" : "text-muted-foreground")}>
              {error ?? autoNote}
            </span>
            <Btn type="submit" disabled={closed || Boolean(busy) || !text.trim()} className="h-9 shrink-0 px-4">
              {busy === "reply" && <Loader2Icon className="size-4 animate-spin" aria-hidden />}
              Send
            </Btn>
          </div>
        </form>
      ) : <p className="m-0 text-[12.5px] text-muted-foreground">Your workspace role can read this chat but not reply.</p>}
    >
      <div
        ref={body}
        role="region"
        aria-label="Messages"
        tabIndex={0}
        className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain bg-background p-4 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary [scrollbar-width:thin]"
        onScroll={(event) => {
          const { scrollTop, clientHeight, scrollHeight } = event.currentTarget
          stick.current = scrollHeight - clientHeight - scrollTop <= 24
        }}
      >
        {loadError ? (
          <div className="flex flex-wrap items-center gap-2">
            <p role="alert" className="m-0 text-[13px] text-destructive">{loadError}</p>
            <Btn variant="secondary" onClick={onRetry}>Retry</Btn>
          </div>
        ) : loading && !all.length ? (
          <ThreadSkeleton />
        ) : (
          <>
            <Summary conversation={conversation} messages={all} takeoverName={takeoverName} />
            <Contact conversation={conversation} />
            {all.length === 0 && <p className="m-0 text-[13px] text-muted-foreground">No messages in this chat yet.</p>}
            {all.map((message) => (
              <Bubble key={message.id} message={message} agentName={agentName} agentAvatar={agentAvatar}
                question={message.sender === "coco" && !isPausedAcknowledgement(message.body) ? questionBefore(all, message.id) : ""} />
            ))}
            {held && (
              <section aria-label="Unanswered message" className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-warning/40 bg-warning-soft p-3">
                <p className="m-0 min-w-[12rem] flex-1 text-[13px] font-medium">This visitor&apos;s last message has no reply yet.</p>
                {canOperate && scope && (
                  <Btn onClick={() => void answerHeld()} disabled={answering} className="h-9 shrink-0">
                    {answering ? <Loader2Icon className="size-4 animate-spin" aria-hidden /> : <SparklesIcon className="size-4" aria-hidden />}
                    {answering ? `${agentName} is answering…` : "Let the assistant answer it"}
                  </Btn>
                )}
              </section>
            )}
            {closed && <p className="m-0 text-center text-[12.5px] text-faint">This chat is marked done.</p>}
          </>
        )}
      </div>
    </PanelSection>
  )
}

function ThreadSkeleton() {
  return (
    <div aria-hidden className="space-y-3">
      <p role="status" className="sr-only">Loading messages</p>
      <Skeleton height={92} className="rounded-xl" />
      <Skeleton height={44} width="55%" className="rounded-2xl" />
      <div className="flex justify-end"><Skeleton height={64} width="65%" className="rounded-2xl" /></div>
      <SkeletonText lines={2} />
    </div>
  )
}

function Summary({ conversation, messages, takeoverName }: { conversation: WidgetConversation; messages: WidgetMessage[]; takeoverName?: string }) {
  return (
    <section aria-label="Summary" className="rounded-xl border bg-card p-3.5">
      <Label>Summary</Label>
      <p className="m-0 mt-1 text-[13.5px] leading-relaxed">{summarizeConversation(conversation, messages, takeoverName)}</p>
    </section>
  )
}

function Contact({ conversation }: { conversation: WidgetConversation }) {
  if (!conversation.visitorEmail && !conversation.visitorName) return null
  return (
    <section aria-label="Visitor contact" className="flex items-center gap-3 rounded-xl border border-success/30 bg-success-soft p-3">
      <span className="grid size-9 shrink-0 place-items-center rounded-full bg-card text-success"><MailIcon className="size-4" aria-hidden /></span>
      <div className="min-w-0">
        <p className="m-0 text-[13px] font-medium">{conversation.visitorEmail ? "The visitor left their contact" : "The visitor gave their name"}</p>
        <p className="m-0 truncate text-[12.5px] text-muted-foreground">
          {conversation.visitorName}
          {conversation.visitorName && conversation.visitorEmail && " · "}
          {conversation.visitorEmail && <a href={`mailto:${conversation.visitorEmail}`} className="text-primary hover:underline">{conversation.visitorEmail}</a>}
        </p>
      </div>
    </section>
  )
}

function Bubble({ message, agentName, agentAvatar, question }: { message: WidgetMessage; agentName: string; agentAvatar?: React.ReactNode; question: string }) {
  const visitor = message.sender === "visitor"
  const team = message.sender === "you"
  const label = visitor ? "Visitor" : team ? "You" : `${agentName} · assistant`
  return (
    <div className={cn("flex flex-col gap-1", visitor ? "items-start" : "items-end")}>
      <span className="flex items-center gap-1.5 text-[11.5px] text-faint">{!visitor && !team && agentAvatar}{label} · {formatClock(message.createdAt)}</span>
      {visitor || team ? (
        <div className={cn(
          "max-w-[85%] rounded-2xl border px-3.5 py-2 text-[13.5px] leading-relaxed wrap-anywhere whitespace-pre-wrap",
          visitor ? "bg-card" : "border-primary bg-primary text-white",
        )}>
          {message.body}
        </div>
      ) : (
        // The widget's renderer: escaped text, bold, lists and http(s)/mailto links that open in a new tab.
        <div className="max-w-[85%] space-y-2 rounded-2xl border border-primary-soft bg-primary-soft px-3.5 py-2 text-[13.5px] leading-relaxed wrap-anywhere [&_a]:text-primary [&_a]:underline [&_p]:m-0 [&_ul]:m-0 [&_ul]:list-disc [&_ul]:pl-4"
          dangerouslySetInnerHTML={{ __html: assistantHtml(message.body) }} />
      )}
      {message.sender === "coco" && (
        <div className="flex max-w-[85%] flex-wrap items-center justify-end gap-x-3 gap-y-0.5 text-[12px] text-muted-foreground">
          {message.sources.length > 0 && <span>Used: {message.sources.map((source) => source.title || "Untitled").join(", ")}</span>}
          {message.handedOff && <span>Asked for a person</span>}
          {isPausedAcknowledgement(message.body) && <span>Automatic note while the chat waits for you</span>}
          {question && (
            <a href={fixAnswerHash(question, message.body)}
              className="inline-flex min-h-9 items-center gap-1 rounded-md px-1 font-medium text-primary hover:underline focus-visible:outline-2 focus-visible:outline-primary">
              <PencilLineIcon className="size-3.5" aria-hidden />Fix this answer
            </a>
          )}
        </div>
      )}
      {(message.status === "pending" || message.status === "working") && (
        <span className="inline-flex items-center gap-1 text-[11.5px] text-primary">
          <Loader2Icon className="size-3 animate-spin" aria-hidden />{agentName} is writing
        </span>
      )}
    </div>
  )
}
