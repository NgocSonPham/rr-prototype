"use client"

import * as React from "react"
import {
  CheckIcon,
  InfoIcon,
  Loader2Icon,
  MailIcon,
  MoreHorizontalIcon,
  PencilLineIcon,
  SparklesIcon,
  XIcon,
} from "lucide-react"
import { cn } from "../../../lib/utils"
import { formatClock } from "../../../lib/time"
import {
  answerHeldMessage,
  PAGE_UNAVAILABLE,
  replyAsYou,
  setConversationStatus,
  visitorLabel,
  type ConversationStatus,
  type ConversationWriteScope,
  type WidgetConversation,
  type WidgetMessage,
} from "../../../lib/data/widget"
import type { ConversationMark } from "../../../lib/data/website-inbox"
import {
  DropdownMenu as DropdownMenuPrimitive,
  Switch as SwitchPrimitive,
  Tooltip as TooltipPrimitive,
} from "radix-ui"
import { isPausedAcknowledgement } from "../../../lib/website-agent/paused-ack"
import type { ThreadAction } from "../website-agents/conversations/inbox-thread"
import {
  assistantHtml,
  fixAnswerHash,
  formatAgo,
  heldUnanswered,
  questionBefore,
  rowState,
  summarizeConversation,
} from "../website-agents/conversations/logic"

type PillTone = "ok" | "warn" | "bad" | "info" | "plain"

const PILL_TONE: Record<PillTone, string> = {
  ok: "bg-success-soft text-success",
  warn: "bg-warning-soft text-warning",
  bad: "bg-danger-soft text-destructive",
  info: "bg-primary-soft text-primary",
  plain: "bg-muted text-muted-foreground",
}

function Pill({ tone = "plain", className, children }: { tone?: PillTone; className?: string; children: React.ReactNode }) {
  return (
    <span className={cn("inline-flex items-center rounded-full px-2 py-0.5 text-[11.5px] font-medium whitespace-nowrap", PILL_TONE[tone], className)}>
      {children}
    </span>
  )
}

function Label({ children, className }: { children: React.ReactNode; className?: string }) {
  return <span className={cn("text-[12px] font-semibold tracking-[0.04em] text-faint uppercase", className)}>{children}</span>
}

function Btn({ variant = "primary", className, type = "button", ...props }: React.ComponentPropsWithRef<"button"> & { variant?: "primary" | "secondary" }) {
  return (
    <button
      type={type}
      className={cn(
        "inline-flex h-8 items-center justify-center gap-1.5 rounded-[10px] px-3 text-[13.5px] font-medium whitespace-nowrap disabled:cursor-not-allowed disabled:opacity-50",
        variant === "primary" ? "bg-primary text-white hover:bg-primary-hover" : "border border-border bg-card text-foreground hover:border-border-strong",
        className,
      )}
      {...props}
    />
  )
}

function Switch({ className, ...props }: React.ComponentProps<typeof SwitchPrimitive.Root>) {
  return (
    <SwitchPrimitive.Root
      className={cn(
        "peer group/switch inline-flex h-[1.15rem] w-8 shrink-0 items-center rounded-full border border-transparent shadow-xs transition-all outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 data-[state=checked]:bg-primary data-[state=unchecked]:bg-input",
        className,
      )}
      {...props}
    >
      <SwitchPrimitive.Thumb className="pointer-events-none block size-4 rounded-full bg-background ring-0 transition-transform data-[state=checked]:translate-x-[calc(100%-2px)] data-[state=unchecked]:translate-x-0" />
    </SwitchPrimitive.Root>
  )
}

type MarkHandler = (action: ConversationMark, next: WidgetConversation) => Promise<void>

const NEXT_STATUS: Record<ThreadAction, ConversationStatus> = {
  reply: "needs_human",
  close: "closed",
  resume: "open",
  hold: "needs_human",
  unhold: "open",
}

export type ConversationThreadProps = {
  conversation?: WidgetConversation
  messages: WidgetMessage[]
  loading: boolean
  loadError?: string
  onRetry: () => void
  scope?: ConversationWriteScope
  agentName: string
  /** The assistant's face (AgentAvatar), beside its replies. */
  agentAvatar?: React.ReactNode
  /** Where the chat happened and who follows it ("example.com · Consultant"), shown in details. */
  context?: string
  /** One-line subtitle under the visitor name ("workoptional.ai · Score 98"). */
  subtitle?: string
  /** The person who took the chat over ("You" for yourself), for the summary. */
  takeoverName?: string
  canOperate: boolean
  /** Called with the conversation as it should look after the action, then the lists reload. */
  onChanged: (action: ThreadAction, next: WidgetConversation, sent?: WidgetMessage) => Promise<void>
  /** Seen, unread, spam (live project Conversations). Opening an unread chat marks it seen. */
  onMark?: MarkHandler
  /** Shows a primary Take over / Hand back to Coco action in the compact header. */
  onToggleTakeover?: () => void
  takeoverActive?: boolean
  /** Secondary AI triage provenance rendered inside the collapsible Details drawer. */
  detailsExtra?: React.ReactNode
  /** Optional initial Details drawer state (primarily for SSR / snapshot tests). */
  defaultDetailsOpen?: boolean
}

/**
 * The project Conversations thread: one compact header bar, messages filling the
 * column, and a reply composer. Summary, contact and AI triage provenance live
 * in a one-click Details drawer so the actual conversation stays dominant.
 */
export function ConversationThread(props: ConversationThreadProps) {
  if (!props.conversation) {
    return (
      <section aria-label="Conversation" className="flex h-full min-h-0 min-w-0 flex-col bg-card">
        <div className="flex min-h-12 shrink-0 items-center border-b px-4">
          <h2 className="m-0 text-[14px] font-semibold">Conversation</h2>
        </div>
        <div className="flex h-full min-h-48 flex-1 flex-col items-center justify-center gap-1 p-4 text-center">
          <p className="m-0 text-[14px] font-medium">Pick a chat to read it</p>
          <p className="m-0 max-w-xs text-[13px] text-muted-foreground">
            You will see a short summary, the full conversation and a box to reply.
          </p>
        </div>
      </section>
    )
  }
  return <ThreadBody key={props.conversation.id} {...props} conversation={props.conversation} />
}

function ThreadBody({
  conversation,
  messages,
  loading,
  loadError,
  onRetry,
  scope,
  agentName,
  agentAvatar,
  context,
  subtitle,
  takeoverName,
  canOperate,
  onChanged,
  onMark,
  onToggleTakeover,
  takeoverActive,
  detailsExtra,
  defaultDetailsOpen = false,
}: ConversationThreadProps & { conversation: WidgetConversation }) {
  const headingId = React.useId()
  const [text, setText] = React.useState(conversation.channel ? conversation.draft?.text ?? "" : "")
  // The switch flips at once and rolls back if the write fails, so nothing in the header moves while it saves.
  const [optimistic, setOptimistic] = React.useState<boolean>()
  const [answering, setAnswering] = React.useState(false)
  const [busy, setBusy] = React.useState<ThreadAction>()
  const [error, setError] = React.useState<string>()
  const [pending, setPending] = React.useState<WidgetMessage[]>([])
  const [detailsOpen, setDetailsOpen] = React.useState(defaultDetailsOpen)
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
    const next: WidgetConversation =
      action === "unread"
        ? { ...conversation, unread: true }
        : action === "spam"
          ? { ...conversation, spam: true }
          : { ...conversation, spam: undefined }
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

  React.useEffect(() => {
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
    const sent: WidgetMessage | undefined =
      action === "reply"
        ? {
            id: requestId,
            conversationId: conversation.id,
            sender: "you",
            body: message,
            status: "answered",
            sources: [],
            citedIds: [],
            confidence: null,
            note: "",
            createdAt: new Date().toISOString(),
          }
        : undefined
    if (sent) {
      retry.current = { text: message, id: requestId }
      setPending((list) => [...list, sent])
      stick.current = true
    }
    try {
      const result =
        action === "reply"
          ? await replyAsYou(conversation.id, message, scope, requestId)
          : await setConversationStatus(conversation.id, NEXT_STATUS[action], scope)
      if (!result.ok) throw new Error(result.error)
      if (action === "reply") {
        setText("")
        retry.current = undefined
      }
      // A person replying, taking over or marking done has seen to "Needs a person".
      const next: WidgetConversation = {
        ...conversation,
        status: NEXT_STATUS[action],
        ...(NEXT_STATUS[action] !== "open" && { needsPerson: undefined }),
      }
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
  const meta = [
    context,
    `Started ${formatClock(conversation.createdAt)}`,
    page !== PAGE_UNAVAILABLE ? `on ${page}` : "",
    formatAgo(conversation.lastMessageAt) && `${formatAgo(conversation.lastMessageAt)} ago`,
  ]
    .filter(Boolean)
    .join(" · ")
  const headerSubtitle = subtitle || context || meta
  const modeLabel = closed ? "Done" : autoReply ? "Auto-reply" : "Human"
  const switchHint = closed
    ? "Reopen the chat to change auto-reply."
    : autoReply
      ? "The assistant answers this visitor. Turn off to answer yourself."
      : takeoverName === "You"
        ? "You follow this chat. Turn on to let the assistant answer again."
        : takeoverName
          ? `${takeoverName} follows this chat. Turn on to let the assistant answer again.`
          : "Auto-reply is off. Turn on to let the assistant answer again."
  const autoNote = closed
    ? ""
    : autoReply
      ? `Auto-reply is on: ${agentName} answers this visitor. Sending a reply turns it off.`
      : `Auto-reply is off: ${agentName} stays quiet and you answer this visitor.`

  return (
    <section
      aria-labelledby={headingId}
      className="relative flex h-full min-h-0 min-w-0 flex-col bg-card @container"
    >
      {/* One compact header bar: visitor + subtitle + status on the left; actions on the right. */}
      <header className="flex min-h-12 shrink-0 flex-wrap items-center justify-between gap-2 border-b px-3.5 py-2">
        <div className="flex min-w-0 flex-1 basis-32 items-center gap-2">
          <div className="flex min-w-0 flex-col">
            <h2 id={headingId} className="m-0 truncate text-[14px] leading-tight font-semibold">
              {visitorLabel(conversation)}
            </h2>
            <p
              data-testid="conversation-thread-subtitle"
              className="m-0 truncate text-[12px] leading-snug text-muted-foreground"
            >
              {headerSubtitle}
            </p>
          </div>
          <Pill
            tone={closed ? "plain" : autoReply ? "ok" : "info"}
            className="hidden shrink-0 @[30rem]:inline-flex"
          >
            {modeLabel}
          </Pill>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {onToggleTakeover && (
            <button
              type="button"
              data-testid="conversation-takeover-btn"
              aria-pressed={Boolean(takeoverActive)}
              onClick={onToggleTakeover}
              className={cn(
                "inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg px-2.5 text-[12px] font-semibold transition-colors",
                takeoverActive
                  ? "border border-border-strong bg-card text-foreground hover:bg-muted"
                  : "bg-primary text-white hover:bg-primary-hover",
              )}
            >
              {takeoverActive ? "Hand back to Coco" : "Take over"}
            </button>
          )}

          {canOperate && !onToggleTakeover && (
            // The hint opens under the switch, so it never covers the buttons beside it.
            <TooltipPrimitive.Provider delayDuration={400}>
              <TooltipPrimitive.Root>
                <TooltipPrimitive.Trigger asChild>
                  <label
                    className={cn(
                      "flex h-8 cursor-pointer items-center gap-1.5 rounded-[10px] border px-2 text-[12px] font-medium",
                      closed && "cursor-not-allowed opacity-60",
                    )}
                  >
                    <span className="@max-xl:sr-only">Auto-reply</span>
                    <Switch
                      checked={autoReply}
                      disabled={closed || loading}
                      aria-busy={busy === "hold" || busy === "unhold"}
                      onCheckedChange={(on) => void run(on ? "unhold" : "hold")}
                      aria-label={
                        autoReply
                          ? "Auto-reply on. Turn off to answer this visitor yourself."
                          : "Auto-reply off. Turn on to let the assistant answer."
                      }
                      className="aria-busy:animate-pulse"
                    />
                  </label>
                </TooltipPrimitive.Trigger>
                <TooltipPrimitive.Portal>
                  <TooltipPrimitive.Content
                    side="bottom"
                    align="end"
                    sideOffset={6}
                    className="z-[80] max-w-64 rounded-lg border border-border-strong/80 bg-card px-2.5 py-1.5 text-[11.5px] text-foreground shadow-lg"
                  >
                    {switchHint}
                  </TooltipPrimitive.Content>
                </TooltipPrimitive.Portal>
              </TooltipPrimitive.Root>
            </TooltipPrimitive.Provider>
          )}

          <button
            type="button"
            data-testid="conversation-details-toggle"
            aria-expanded={detailsOpen}
            aria-controls="conversation-details-drawer"
            title="AI triage, summary and contact details"
            onClick={() => setDetailsOpen((open) => !open)}
            className={cn(
              "inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg border px-2 text-[12px] font-medium transition-colors",
              detailsOpen
                ? "border-foreground/45 bg-foreground/[0.06] text-foreground"
                : "border-border-strong/80 bg-card text-foreground/85 hover:border-border-strong hover:bg-muted/50 hover:text-foreground",
            )}
          >
            <InfoIcon className="size-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
            <span>Details</span>
          </button>

          {canOperate && (
            <Btn
              variant="secondary"
              disabled={Boolean(busy) || loading}
              onClick={() => void run(closed ? "resume" : "close")}
              className="h-8 min-w-8 px-2 @3xl:min-w-[6.5rem] @3xl:px-2.5"
              aria-label={closed ? "Reopen" : "Mark done"}
              title={closed ? "Reopen" : "Mark done"}
            >
              {busy === "close" || busy === "resume" ? (
                <Loader2Icon className="size-4 animate-spin" aria-hidden />
              ) : (
                <CheckIcon className="size-4" aria-hidden />
              )}
              {/* Phones and narrow columns: the icon only, so the visitor's name keeps its room. */}
              <span className="@max-3xl:sr-only">{closed ? "Reopen" : "Mark done"}</span>
            </Btn>
          )}

          {onMark && (
            <DropdownMenuPrimitive.Root>
              <DropdownMenuPrimitive.Trigger asChild>
                <button
                  type="button"
                  aria-label="More actions for this chat"
                  className="grid size-8 shrink-0 place-items-center rounded-[10px] border text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-primary"
                >
                  <MoreHorizontalIcon className="size-4" aria-hidden />
                </button>
              </DropdownMenuPrimitive.Trigger>
              <DropdownMenuPrimitive.Portal>
                <DropdownMenuPrimitive.Content
                  align="end"
                  className="z-[80] min-w-[180px] rounded-xl border border-border-strong/80 bg-card p-1.5 shadow-xl"
                >
                  <DropdownMenuPrimitive.Item
                    disabled={conversation.unread}
                    onSelect={() => void mark("unread")}
                    className="flex cursor-pointer items-center rounded-lg px-2.5 py-2 text-[12.5px] font-medium text-foreground outline-none data-[disabled]:pointer-events-none data-[disabled]:opacity-45 hover:bg-muted/60 focus:bg-muted/60"
                  >
                    Mark as unread
                  </DropdownMenuPrimitive.Item>
                  {canOperate &&
                    (conversation.spam ? (
                      <DropdownMenuPrimitive.Item
                        onSelect={() => void mark("not_spam")}
                        className="flex cursor-pointer items-center rounded-lg px-2.5 py-2 text-[12.5px] font-medium text-foreground outline-none hover:bg-muted/60 focus:bg-muted/60"
                      >
                        Not spam
                      </DropdownMenuPrimitive.Item>
                    ) : (
                      <DropdownMenuPrimitive.Item
                        onSelect={() => void mark("spam")}
                        className="flex cursor-pointer items-center rounded-lg px-2.5 py-2 text-[12.5px] font-medium text-destructive outline-none hover:bg-muted/60 focus:bg-muted/60"
                      >
                        Mark as spam
                      </DropdownMenuPrimitive.Item>
                    ))}
                </DropdownMenuPrimitive.Content>
              </DropdownMenuPrimitive.Portal>
            </DropdownMenuPrimitive.Root>
          )}
        </div>
      </header>

      {/* Collapsible Details drawer: summary, contact, and AI triage provenance on demand. */}
      {detailsOpen && (
        <aside
          id="conversation-details-drawer"
          data-testid="conversation-details-drawer"
          aria-label="Conversation details"
          className="absolute inset-y-0 right-0 z-20 flex w-[320px] max-w-[88%] flex-col border-l border-border-strong/80 bg-card shadow-xl"
        >
          <div className="flex h-10 shrink-0 items-center justify-between border-b px-3">
            <span className="text-[12px] font-semibold text-foreground">Details</span>
            <button
              type="button"
              aria-label="Close details"
              onClick={() => setDetailsOpen(false)}
              className="grid size-7 cursor-pointer place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <XIcon className="size-4" aria-hidden />
            </button>
          </div>
          <div className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain p-3 [scrollbar-width:thin]">
            <Summary conversation={conversation} messages={all} takeoverName={takeoverName} />
            <Contact conversation={conversation} />
            {detailsExtra}
            <section aria-label="Chat metadata" className="rounded-xl border bg-card p-3">
              <Label>Chat</Label>
              <p className="m-0 mt-1 text-[12.5px] leading-relaxed text-muted-foreground">
                {meta} · {state.label}
              </p>
            </section>
          </div>
        </aside>
      )}

      {/* Messages occupy the full remaining height; summary/contact no longer push them down. */}
      <div
        ref={body}
        role="region"
        aria-label="Messages"
        tabIndex={0}
        className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain bg-background p-3.5 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary [scrollbar-width:thin]"
        onScroll={(event) => {
          const { scrollTop, clientHeight, scrollHeight } = event.currentTarget
          stick.current = scrollHeight - clientHeight - scrollTop <= 24
        }}
      >
        {loadError ? (
          <div className="flex flex-wrap items-center gap-2">
            <p role="alert" className="m-0 text-[13px] text-destructive">
              {loadError}
            </p>
            <Btn variant="secondary" onClick={onRetry}>
              Retry
            </Btn>
          </div>
        ) : loading && !all.length ? (
          <ThreadSkeleton />
        ) : (
          <>
            {all.length === 0 && (
              <p className="m-0 text-[13px] text-muted-foreground">No messages in this chat yet.</p>
            )}
            {all.map((message) => (
              <Bubble
                key={message.id}
                message={message}
                agentName={agentName}
                agentAvatar={agentAvatar}
                question={
                  message.sender === "coco" && !isPausedAcknowledgement(message.body)
                    ? questionBefore(all, message.id)
                    : ""
                }
              />
            ))}
            {held && (
              <section
                aria-label="Unanswered message"
                className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-warning/40 bg-warning-soft p-3"
              >
                <p className="m-0 min-w-[12rem] flex-1 text-[13px] font-medium">
                  This visitor&apos;s last message has no reply yet.
                </p>
                {canOperate && scope && (
                  <Btn onClick={() => void answerHeld()} disabled={answering} className="h-9 shrink-0">
                    {answering ? (
                      <Loader2Icon className="size-4 animate-spin" aria-hidden />
                    ) : (
                      <SparklesIcon className="size-4" aria-hidden />
                    )}
                    {answering ? `${agentName} is answering…` : "Let the assistant answer it"}
                  </Btn>
                )}
              </section>
            )}
            {closed && (
              <p className="m-0 text-center text-[12.5px] text-faint">This chat is marked done.</p>
            )}
          </>
        )}
      </div>

      <div className="shrink-0 border-t px-3.5 py-2.5">
        {canOperate ? (
          <form
            className="flex flex-col gap-1.5"
            onSubmit={(event) => {
              event.preventDefault()
              void run("reply")
            }}
          >
            {conversation.channel && conversation.draft && <strong className="text-xs">Coco’s suggested reply</strong>}
            <label htmlFor="inbox-reply" className="sr-only">
              Reply to {conversation.visitorName || "the visitor"}
            </label>
            <textarea
              id="inbox-reply"
              rows={2}
              maxLength={4000}
              value={text}
              disabled={closed || Boolean(busy)}
              onChange={(event) => setText(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                  event.preventDefault()
                  void run("reply")
                }
              }}
              placeholder={
                closed
                  ? "This chat is done. Reopen it to reply."
                  : "Write a reply. The visitor sees it in the chat window."
              }
              className="h-[64px] resize-none rounded-xl border border-border-strong bg-card px-3 py-2 text-[13.5px] outline-none placeholder:text-faint focus:border-primary disabled:opacity-60"
            />
            <div className="flex min-h-8 items-center justify-between gap-3 max-lg:pr-14">
              <span
                role={error ? "alert" : "status"}
                className={cn(
                  "min-w-0 text-[12px]",
                  error ? "text-destructive" : "text-muted-foreground",
                )}
              >
                {error ?? (conversation.channel && conversation.draft ? "Review before sending" : autoNote)}
              </span>
              <Btn
                type="submit"
                disabled={closed || Boolean(busy) || !text.trim()}
                className="h-8 shrink-0 px-4"
              >
                {busy === "reply" && <Loader2Icon className="size-4 animate-spin" aria-hidden />}
                {conversation.channel && conversation.draft ? "Approve & Send" : "Send"}
              </Btn>
            </div>
          </form>
        ) : (
          <p className="m-0 text-[12.5px] text-muted-foreground">
            Your workspace role can read this chat but not reply.
          </p>
        )}
      </div>
    </section>
  )
}

function ThreadSkeleton() {
  return (
    <div aria-hidden className="space-y-3">
      <p role="status" className="sr-only">
        Loading messages
      </p>
      <span className="block h-11 w-[55%] animate-pulse rounded-2xl bg-muted motion-reduce:animate-none" />
      <div className="flex justify-end">
        <span className="block h-16 w-[65%] animate-pulse rounded-2xl bg-muted motion-reduce:animate-none" />
      </div>
      <div className="flex flex-col gap-2">
        <span className="block h-3.5 w-full animate-pulse rounded-md bg-muted motion-reduce:animate-none" />
        <span className="block h-3.5 w-[60%] animate-pulse rounded-md bg-muted motion-reduce:animate-none" />
      </div>
    </div>
  )
}

function Summary({
  conversation,
  messages,
  takeoverName,
}: {
  conversation: WidgetConversation
  messages: WidgetMessage[]
  takeoverName?: string
}) {
  return (
    <section aria-label="Summary" className="rounded-xl border bg-card p-3">
      <Label>Summary</Label>
      <p className="m-0 mt-1 text-[12.5px] leading-relaxed">
        {summarizeConversation(conversation, messages, takeoverName)}
      </p>
    </section>
  )
}

function Contact({ conversation }: { conversation: WidgetConversation }) {
  if (!conversation.visitorEmail && !conversation.visitorName) return null
  return (
    <section
      aria-label="Visitor contact"
      className="flex items-center gap-3 rounded-xl border border-success/30 bg-success-soft p-3"
    >
      <span className="grid size-8 shrink-0 place-items-center rounded-full bg-card text-success">
        <MailIcon className="size-4" aria-hidden />
      </span>
      <div className="min-w-0">
        <p className="m-0 text-[12.5px] font-medium">
          {conversation.visitorEmail ? "The visitor left their contact" : "The visitor gave their name"}
        </p>
        <p className="m-0 truncate text-[12px] text-muted-foreground">
          {conversation.visitorName}
          {conversation.visitorName && conversation.visitorEmail && " · "}
          {conversation.visitorEmail && (
            <a href={`mailto:${conversation.visitorEmail}`} className="text-primary hover:underline">
              {conversation.visitorEmail}
            </a>
          )}
        </p>
      </div>
    </section>
  )
}

function Bubble({
  message,
  agentName,
  agentAvatar,
  question,
}: {
  message: WidgetMessage
  agentName: string
  agentAvatar?: React.ReactNode
  question: string
}) {
  const visitor = message.sender === "visitor"
  const team = message.sender === "you"
  const label = visitor ? "Visitor" : team ? "You" : `${agentName} · assistant`
  return (
    <div className={cn("flex flex-col gap-1", visitor ? "items-start" : "items-end")}>
      <span className="flex items-center gap-1.5 text-[11.5px] text-faint">
        {!visitor && !team && agentAvatar}
        {label} · {formatClock(message.createdAt)}
      </span>
      {visitor || team ? (
        <div
          className={cn(
            "max-w-[85%] rounded-2xl border px-3.5 py-2 text-[13.5px] leading-relaxed wrap-anywhere whitespace-pre-wrap",
            visitor ? "bg-card" : "border-primary bg-primary text-white",
          )}
        >
          {message.body}
        </div>
      ) : (
        // The widget's renderer: escaped text, bold, lists and http(s)/mailto links that open in a new tab.
        <div
          className="max-w-[85%] space-y-2 rounded-2xl border border-primary-soft bg-primary-soft px-3.5 py-2 text-[13.5px] leading-relaxed wrap-anywhere [&_a]:text-primary [&_a]:underline [&_p]:m-0 [&_ul]:m-0 [&_ul]:list-disc [&_ul]:pl-4"
          dangerouslySetInnerHTML={{ __html: assistantHtml(message.body) }}
        />
      )}
      {message.sender === "coco" && (
        <div className="flex max-w-[85%] flex-wrap items-center justify-end gap-x-3 gap-y-0.5 text-[12px] text-muted-foreground">
          {message.sources.length > 0 && (
            <span>Used: {message.sources.map((source) => source.title || "Untitled").join(", ")}</span>
          )}
          {message.handedOff && <span>Asked for a person</span>}
          {isPausedAcknowledgement(message.body) && (
            <span>Automatic note while the chat waits for you</span>
          )}
          {question && (
            <a
              href={fixAnswerHash(question, message.body)}
              className="inline-flex min-h-9 items-center gap-1 rounded-md px-1 font-medium text-primary hover:underline focus-visible:outline-2 focus-visible:outline-primary"
            >
              <PencilLineIcon className="size-3.5" aria-hidden />
              Fix this answer
            </a>
          )}
        </div>
      )}
      {(message.status === "pending" || message.status === "working") && (
        <span className="inline-flex items-center gap-1 text-[11.5px] text-primary">
          <Loader2Icon className="size-3 animate-spin" aria-hidden />
          {agentName} is writing
        </span>
      )}
    </div>
  )
}
