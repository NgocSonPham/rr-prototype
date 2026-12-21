"use client"

import { WorkflowUpdate } from "./workflow-update"
import { guides } from "../../lib/pin-widget/screen-actions"
import type { PinScreenContextInput } from "../../lib/pin-widget"
import * as React from "react"
import {
  ArrowUpRightIcon,
  FileTextIcon,
  Loader2Icon,
  Maximize2Icon,
  RotateCcwIcon,
  Volume2Icon,
  VolumeXIcon,
  PanelRightCloseIcon,
} from "lucide-react"
import { getClient, IS_MOCK } from "../../lib/data/client"
import {
  analyzeReplyForVoice,
  createBrowserVoiceAdapter,
  formatScreenContextForPrompt,
  getScreenContextChipLabel,
  setPendingPinHandoff,
  usePinScreenContext,
  type VoiceAdapter,
  type VoiceLanguage,
} from "../../lib/pin-widget"
import { cn } from "../../lib/utils"
import { Portrait } from "../assistant/portrait"
import { useAssistant } from "../assistant/state"
import { FIXED_AGENT_TEAM } from "../shell/agent-team"
import { IKIGAI_VOICE_PROMPT_EVENT } from "../shell/ikigai-dock"
import { AgentSteps, type PostActivity, UserPrompt, usePostPrompt } from "../content-os/post-prompt"
import { ChatComposer, ChatMarkdown } from "../chat"
import { extractDocumentArtifact } from "../chat/artifact-utils"

export type PinWidgetMessage = {
  activity?: PostActivity
  id: string
  role: "user" | "pin"
  text: string
  artifact?: {
    id: string
    title: string
  } | null
  error?: boolean
}


function extractArtifactMeta(replyText: string, messageId: string): { id: string; title: string } | null {
  const xmlMatch = replyText.match(/<rr_artifact\b[^>]*title="([^"]+)"/i)
  if (xmlMatch?.[1]) {
    return { id: `art-${messageId}`, title: xmlMatch[1].trim() }
  }
  if (/<rr_artifact\b|<!--\s*rr:artifact/i.test(replyText)) {
    return { id: `art-${messageId}`, title: "Generated Document" }
  }
  const autoDoc = extractDocumentArtifact(replyText)
  if (autoDoc) {
    return { id: `art-${messageId}`, title: autoDoc.title }
  }
  return null
}

function stripArtifactTagsForWidget(replyText: string): string {
  const stripped = replyText
    .replace(/<rr_artifact\b[\s\S]*?(?:<\/rr_artifact>|$)/gi, "")
    .replace(/<!--\s*rr:[\s\S]*?-->/gi, "")
    .trim()
  return stripped || "Prepared a full document artifact for you. Open in full chat to view and edit."
}

export type PinWidgetTurnPayload = {
  op: "conversation"
  kind: "send" | "page"
  thread: string
  id?: string
  prompt?: string
  mode?: "chat"
}

export async function sendPinWidgetTurn({
  request,
  reload,
  threadCreated,
  existingThreadId,
  prompt,
  generateId,
}: {
  request: <T = unknown>(payload: PinWidgetTurnPayload) => Promise<T>
  reload?: () => void
  threadCreated: boolean
  existingThreadId: string
  prompt: string
  generateId?: () => string
}): Promise<{ threadId: string; turnId: string; replyText: string }> {
  const nextId =
    generateId ??
    (() =>
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `pin-widget-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`)

  const isFirstTurn = !threadCreated || !existingThreadId
  const turnId = nextId()
  const threadId = isFirstTurn ? turnId : existingThreadId

  await request({
    op: "conversation",
    kind: "send",
    thread: threadId,
    id: turnId,
    prompt,
    mode: "chat",
  })

  const page = await request<{
    turns?: Array<{ id?: string; answer?: string; reply?: string }>
  }>({
    op: "conversation",
    kind: "page",
    thread: threadId,
  })

  const turns = Array.isArray(page?.turns) ? page.turns : []
  const latest = turns.find((t) => t.id === turnId) ?? turns[turns.length - 1]
  const rawReply = (latest?.answer ?? latest?.reply ?? "").trim()
  const replyText = rawReply || "Done. Open full chat to see the full response."

  reload?.()

  return { threadId, turnId, replyText }
}

export function PinFloatingWidget({
  dockOpen,
  orgSlug,
  screen,
  onOpenInChat,
  onCollapse,
  initialMessages = [],
  onSendPrompt,
  voiceAdapterFactory,
}: {
  orgSlug: string
  dockOpen?: boolean
  screen?: PinScreenContextInput
  onOpenInChat: () => void
  onCollapse?:()=>void
  initialMessages?: PinWidgetMessage[]
  /** Optional override for deterministic unit tests; defaults to real /api/assistant request. */
  onSendPrompt?: (prompt: string, meta: { threadId: string; contextPrefix: string | null }) => Promise<string>
  /** Optional voice adapter factory override for deterministic tests. */
  voiceAdapterFactory?: (lang: VoiceLanguage) => VoiceAdapter
}) {
  const assistant = useAssistant()
  const published = usePinScreenContext()
  const section = screen?.section || published?.section || "Overview"
  const guide = guides[section] ?? guides.Overview!
  const screenCtx = React.useMemo(() => ({
    updatedAt: "",
    ...screen,
    ...published,
    section,
  }), [screen, published, section])
  const activeWorkflowId = IS_MOCK && dockOpen && published?.section === "Workflows" && published?.entityId ? published.entityId : null
  const workflowEditScope =
    IS_MOCK && dockOpen && published?.entityId && (published.section.startsWith("Campaign Detail") || published.section === "Workflows")
      ? `${published.section}:${published.entityId}`
      : null
  const refine = React.useRef<(text:string)=>void>(null)
  const refining = React.useRef(false)
  const assistantName = assistant?.data?.profile?.name?.trim() || "Ikigai"
  const avatarIndex = assistant?.data?.profile?.avatar ?? 0

  const [shareContext, setShareContext] = React.useState(true)

  const [messages, setMessages] = React.useState<PinWidgetMessage[]>(initialMessages)
  const [input, setInput] = React.useState("")
  const [busy, setBusy] = React.useState(false)
  const [lastFailedPrompt, setLastFailedPrompt] = React.useState<string | null>(null)

  const attachments=usePostPrompt()
  const voiceLang="en-US"
  const [speakingMessageId, setSpeakingMessageId] = React.useState<string | null>(null)

  const threadIdRef = React.useRef<string>("")
  const threadCreatedRef = React.useRef<boolean>(false)
  const msgSeqRef = React.useRef(initialMessages.length)
  const adapterRef = React.useRef<VoiceAdapter | null>(null)
  const feed = React.useRef<HTMLDivElement>(null)
  React.useEffect(()=>{
    if(feed.current) feed.current.scrollTop=feed.current.scrollHeight
  },[messages,busy])

  React.useEffect(() => {
    return () => {
      adapterRef.current?.dispose()
      adapterRef.current = null
    }
  }, [])

  const generateUuid = (): string =>
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `pin-widget-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`

  const ensureVoiceAdapter = React.useCallback((): VoiceAdapter => {
    if (adapterRef.current) {
      adapterRef.current.setLang(voiceLang)
      return adapterRef.current
    }
    const created = voiceAdapterFactory
      ? voiceAdapterFactory(voiceLang)
      : createBrowserVoiceAdapter({
          lang: voiceLang,
          ttsEndpoint: IS_MOCK ? undefined : "/api/voice/tts",
          getAuthToken: async () => {
            if (assistant?.getToken) {
              const tok = await assistant.getToken().catch(() => null)
              if (tok) return tok
            }
            const client = getClient()
            if (!client) return null
            const res = await client.auth.getSession().catch(() => null)
            return res?.data?.session?.access_token ?? null
          },
        })
    adapterRef.current = created
    return created
  }, [assistant, voiceAdapterFactory, voiceLang])

  const stopSpeaking = React.useCallback(() => {
    adapterRef.current?.stopSpeaking()
    setSpeakingMessageId(null)
  }, [])

  const speakText = React.useCallback(
    (text: string, messageId?: string) => {
      const adapter = ensureVoiceAdapter()
      setSpeakingMessageId(messageId ?? null)
      const ok = adapter.speak(text, {
        onEnd: () => {
          setSpeakingMessageId(null)
        },
        onError: () => {
          setSpeakingMessageId(null)
        },
      })
      if (!ok) {
        setSpeakingMessageId(null)
      }
    },
    [ensureVoiceAdapter],
  )

  const handleOpenInFullChat = (artifactId?: string | null) => {
    stopSpeaking()
    setPendingPinHandoff({
      threadId: threadIdRef.current || null,
      artifactId: artifactId ?? null,
      contextLabel: screenCtx ? getScreenContextChipLabel(screenCtx) : undefined,
      draftPrompt: input.trim() || undefined,
    })
    onCollapse?.()
    onOpenInChat()
  }

  const submitPrompt = React.useCallback(
    async (rawText: string) => {
      const trimmed = rawText.trim()
      if (!trimmed || busy) return
      if (refine.current && !attachments.assets.length && (refining.current || activeWorkflowId || /workflow|keywords?|sources?|exclude|run (at|time)|giờ|lịch|nguồn|từ khoá/i.test(trimmed))) {
        refine.current(trimmed)
        refining.current=false
        setInput("")
        feed.current?.scrollTo({top:0,behavior:"smooth"})
        return
      }
      const contextPrefix = shareContext ? formatScreenContextForPrompt(screenCtx) : null
      const fullPrompt = contextPrefix ? `${trimmed}\n\n${contextPrefix}` : trimmed

      const images=attachments.assets
      attachments.clear()
      msgSeqRef.current += 1
      const userId = `u-${msgSeqRef.current}`
      setMessages((prev) => [...prev, { id: userId, role: "user", text: trimmed }])
      setInput("")
      setLastFailedPrompt(null)
      setBusy(true)

      try {
        let replyText = ""
        let activity: PostActivity | undefined
        if(images.length){
          const generated=await attachments.generate({orgSlug,projectId:"workoptional-book-2",prompt:trimmed})
          activity=generated.activity
          const saved=generated.posts
          replyText="I saved "+saved.length+" drafts in the [Content Library](/"+orgSlug+"?section=content-library&post="+saved[0].id+"). Review the copy and artwork before scheduling."
        } else if (onSendPrompt) {
          const isFirst = !threadCreatedRef.current || !threadIdRef.current
          const nextId = isFirst ? generateUuid() : threadIdRef.current
          replyText = await onSendPrompt(trimmed, { threadId: nextId, contextPrefix })
          threadIdRef.current = nextId
          threadCreatedRef.current = true
        } else if (assistant?.request) {
          const result = await sendPinWidgetTurn({
            request: (payload) => assistant.request(payload),
            reload: assistant.reload,
            threadCreated: threadCreatedRef.current,
            existingThreadId: threadIdRef.current,
            prompt: fullPrompt,
            generateId: generateUuid,
          })
          threadIdRef.current = result.threadId
          threadCreatedRef.current = true
          replyText = result.replyText
        } else {
          const ctxNote = screenCtx ? ` while viewing ${getScreenContextChipLabel(screenCtx)}` : ""
          replyText = `Got it${ctxNote}. I noted "${trimmed}" — open full chat to continue with your team.`
        }

        msgSeqRef.current += 1
        const pinId = `p-${msgSeqRef.current}`
        const artifact = extractArtifactMeta(replyText, pinId)
        const displayText = artifact ? stripArtifactTagsForWidget(replyText) : replyText

        setMessages((prev) => [
          ...prev,
          { id: pinId, role: "pin", text: displayText, activity, artifact },
        ])

      } catch {
        setLastFailedPrompt(trimmed)
        msgSeqRef.current += 1
        setMessages((prev) => [
          ...prev,
          {
            id: `err-${msgSeqRef.current}`,
            role: "pin",
            text: "Could not reach Ikigai right now. Check your connection and retry.",
            error: true,
          },
        ])
      } finally {
        setBusy(false)
      }
    },
    [assistant, busy, onSendPrompt, screenCtx, shareContext, attachments, orgSlug, activeWorkflowId],
  )

  const submitPromptRef = React.useRef(submitPrompt)
  React.useEffect(() => {
    submitPromptRef.current = submitPrompt
  }, [submitPrompt])

  React.useEffect(() => {
    const onVoicePrompt = (event: Event) => {
      const detail = (event as CustomEvent<{ text?: string }>).detail
      const spoken = detail?.text?.trim()
      if (spoken) void submitPromptRef.current(spoken)
    }
    window.addEventListener(IKIGAI_VOICE_PROMPT_EVENT, onVoicePrompt)
    return () => window.removeEventListener(IKIGAI_VOICE_PROMPT_EVENT, onVoicePrompt)
  }, [])

  const sendAction = (event: React.MouseEvent<HTMLButtonElement>) => void submitPrompt(event.currentTarget.value)
  const chipLabel = getScreenContextChipLabel(screenCtx)

  return (
        <section aria-label={assistantName+" assistant"} data-testid="pin-floating-panel"
          className="flex h-full min-h-0 w-full flex-col overflow-hidden bg-card">
          {/* Widget Header */}
          <header className="flex shrink-0 items-center justify-between gap-2 border-b border-border/80 bg-card px-3.5 py-2.5">
            <div className="flex min-w-0 items-center gap-2">
              <span className="size-7 shrink-0 overflow-hidden rounded-full ring-1 ring-border">
                <Portrait index={avatarIndex} />
              </span>
              <div className="min-w-0">
                <div className="text-[13.5px] font-semibold leading-tight text-foreground">{assistantName}</div>
                <button
                  type="button"
                  data-testid="pin-context-chip"
                  title={shareContext ? "Screen context included — click to pause" : "Screen context paused — click to include"}
                  onClick={() => setShareContext((prev) => !prev)}
                  className={cn(
                    "mt-0.5 block max-w-[200px] cursor-pointer truncate rounded px-1 py-px text-left text-[11px] font-medium transition-colors",
                    shareContext && screenCtx
                      ? "bg-muted text-foreground/80 hover:bg-muted/80"
                      : "text-muted-foreground line-through hover:text-foreground",
                  )}
                >
                  {chipLabel}
                </button>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                data-testid="pin-panel-open-chat"
                aria-label="Open in full chat"
                title="Open in full chat"
                onClick={() => handleOpenInFullChat()}
                className="grid size-7.5 cursor-pointer place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              >
                <Maximize2Icon className="size-3.5" strokeWidth={1.85} aria-hidden="true" />
              </button>
              <button
                type="button"
                data-testid="pin-panel-close"
                aria-label="Collapse Ikigai"
                onClick={() => {
                  stopSpeaking()
                  onCollapse?.()
                }}
                className="grid size-7.5 cursor-pointer place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              >
                <PanelRightCloseIcon className="size-4" strokeWidth={1.85} aria-hidden="true" />
              </button>
            </div>
          </header>

          {/* Messages Feed */}
          <div ref={feed} className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain bg-muted/20 p-3.5">
            {workflowEditScope && shareContext && (
              <WorkflowUpdate
                key={workflowEditScope}
                campaign={workflowEditScope}
                orgSlug={orgSlug}
                workflowId={activeWorkflowId}
                workflowTitle={activeWorkflowId ? published?.entityTitle : null}
                ref={refine}
                focus={() => {
                  refining.current = true
                  feed.current?.parentElement?.querySelector("textarea")?.focus()
                }}
              />
            )}
            {messages.length === 0 && !(workflowEditScope && shareContext) ? (
              <div className="flex min-h-full flex-col items-center justify-center gap-2 px-2 text-center">
                <span className="size-11 overflow-hidden rounded-full ring-2 ring-border">
                  <Portrait index={avatarIndex} />
                </span>
                <p className="text-[13.5px] font-semibold text-foreground">Ask {assistantName} anything</p>
                <p className="text-[12px] leading-relaxed text-muted-foreground">
                  {shareContext ? guide.greeting : "Ask by typing or voice. Screen sharing is paused."}
                </p>
                {shareContext && Object.keys(guide.actions).map(prompt => (
                  <button key={prompt} type="button" disabled={busy} value={prompt} onClick={sendAction}
                    className="cursor-pointer rounded-full border bg-card px-3 py-1.5 text-xs font-medium hover:bg-muted">
                    {prompt}
                  </button>
                ))}
              </div>
            ) : (
              messages.map((msg) =>
                msg.role === "user" ? (
                  <UserPrompt key={msg.id} prompt={msg.text}/>
                ) : (
                  <div key={msg.id} className="flex flex-col gap-2">
                    <div className="flex items-start gap-2">
                      <span className="mt-0.5 size-6 shrink-0 overflow-hidden rounded-full border border-border bg-card">
                        <Portrait index={avatarIndex} />
                      </span>
                      <div className="min-w-0 max-w-[86%] space-y-2">
                        {msg.activity && <AgentSteps {...msg.activity} />}
                        <div
                          data-testid="pin-widget-reply"
                          className={cn(
                            "break-words rounded-2xl rounded-tl-sm border px-3.5 py-2.5 text-[12.5px] leading-relaxed",
                            msg.error
                              ? "border-destructive/30 bg-danger-soft text-destructive"
                              : "border-border bg-card text-foreground",
                          )}
                        >
                          {msg.error ? (
                            msg.text
                          ) : (
                            <ChatMarkdown
                              text={msg.text}
                              className="rr-pin-widget-md !text-[12.5px] !leading-[1.55] !text-foreground [&>p]:!my-1.5 [&>p:first-child]:!mt-0 [&>p:last-child]:!mb-0 [&_ul]:!my-1.5 [&_ul]:!list-disc [&_ul]:!pl-4 [&_ol]:!my-1.5 [&_ol]:!list-decimal [&_ol]:!pl-4 [&_li]:!my-0.5 [&_strong]:font-semibold [&_em]:italic [&_h1]:!mt-2 [&_h1]:!mb-1 [&_h1]:!text-[13.5px] [&_h1]:font-semibold [&_h2]:!mt-2 [&_h2]:!mb-1 [&_h2]:!text-[13px] [&_h2]:font-semibold [&_h3]:!mt-1.5 [&_h3]:!mb-0.5 [&_h3]:!text-[12.5px] [&_h3]:font-semibold [&_a]:text-primary [&_a]:underline [&_code]:rounded [&_code]:bg-muted [&_code]:px-1 [&_code]:!text-[11.5px]"
                            />
                          )}
                        </div>

                        {/* Compact Artifact Card Handoff — NEVER renders an inline artifact drawer */}
                        {msg.artifact && (
                          <button
                            type="button"
                            data-testid="pin-artifact-handoff-card"
                            onClick={() => handleOpenInFullChat(msg.artifact!.id)}
                            className="flex w-full cursor-pointer items-center justify-between gap-2.5 rounded-xl border border-border-strong/80 bg-card px-3 py-2.5 text-left shadow-2xs transition-colors hover:border-primary/50 hover:bg-muted/30"
                          >
                            <div className="flex min-w-0 items-center gap-2">
                              <FileTextIcon className="size-4 shrink-0 text-primary" strokeWidth={1.75} aria-hidden="true" />
                              <div className="min-w-0">
                                <div className="truncate text-[12.5px] font-semibold text-foreground">
                                  {msg.artifact.title}
                                </div>
                                <div className="text-[11px] text-muted-foreground">Artifact ready</div>
                              </div>
                            </div>
                            <span className="inline-flex shrink-0 items-center gap-1 rounded-md bg-muted px-2 py-0.5 text-[11px] font-medium text-foreground">
                              Open in full chat
                              <ArrowUpRightIcon className="size-3" strokeWidth={1.75} aria-hidden="true" />
                            </span>
                          </button>
                        )}

                        {!msg.error && (
                          <div className="flex items-center gap-2 pl-1">
                            <button
                              type="button"
                              aria-label={speakingMessageId === msg.id ? "Stop speaking" : "Read reply aloud"}
                              onClick={() =>
                                speakingMessageId === msg.id
                                  ? stopSpeaking()
                                  : speakText(analyzeReplyForVoice(msg.text).spokenSummary, msg.id)
                              }
                              className="inline-flex cursor-pointer items-center gap-1 text-[11px] font-medium text-muted-foreground hover:text-foreground"
                            >
                              {speakingMessageId === msg.id ? (
                                <>
                                  <VolumeXIcon className="size-3" strokeWidth={1.75} aria-hidden="true" />
                                  Stop
                                </>
                              ) : (
                                <>
                                  <Volume2Icon className="size-3" strokeWidth={1.75} aria-hidden="true" />
                                  Listen
                                </>
                              )}
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                ),
              )
            )}

            {busy && (attachments.thinking || (
              <div className="flex items-center gap-2 pl-8 text-[12px] text-muted-foreground">
                <Loader2Icon className="size-3.5 animate-spin text-primary" aria-hidden="true" />
                {assistant?.thinking || `${assistantName} is responding…`}
              </div>
            ))}

            {lastFailedPrompt && !busy && (
              <div className="pl-8">
                <button
                  type="button"
                  data-testid="pin-retry-btn"
                  onClick={() => void submitPrompt(lastFailedPrompt)}
                  className="inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-md border border-border-strong/80 bg-card px-2.5 text-[11.5px] font-medium text-foreground hover:bg-muted"
                >
                  <RotateCcwIcon className="size-3" strokeWidth={1.75} aria-hidden="true" />
                  Retry
                </button>
              </div>
            )}
          </div>

          <div data-testid="pin-widget-input" className="shrink-0 p-3 [--chat-border-focus:#a1a1aa] [--chat-focus-ring:rgba(24,24,27,0.07)]">
            <ChatComposer agents={FIXED_AGENT_TEAM} busy={busy} value={input} onChange={setInput}
              actionMode="send" placeholder="Message Ikigai…" leftTools={attachments.picker} attachmentsTray={attachments.tray}
              onSubmit={()=>void submitPrompt(input)}/>
          </div>
        </section>
  )
}
