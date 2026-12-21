"use client"

import { IS_MOCK } from "@/lib/data/client"
import { usePostPrompt } from "../content-os/post-prompt"
import { LoadingState } from "../ui/loading-state"
import {
  Check,
  Lightbulb,
  MessageCircle,
  NotebookPen,
  Pencil,
  Plus,
  Settings,
  Star,
  X,
} from "lucide-react"
import { Fragment, useEffect, useRef, useState } from "react"
import { ChatComposer, extractMentionIds, type ChatAgent } from "../chat"
import { COMPANY_MENTION_AGENTS, mergeMentionAgents } from "../shell/agent-team"
import { FinishSetupCard } from "@/components/onboarding/finish-setup"
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog"
import { consumePendingPinHandoff, subscribePinHandoff } from "../../lib/pin-widget"
import { RR06_ENABLED, RR06_FILES } from "@/lib/rr06"
import { useFiles } from "./attachments6"
import { Brief } from "./brief"
import { Conversation } from "./conversation"
import { Portrait } from "./portrait"
import { useAssistant, type Thread } from "./state"

type Turn = { id: string; prompt: string; answer: string }
type Note = { id: string; body: string; saved: string; source_id?: string; thread_id?: string }
type Mode = "chat" | "brain" | "note"
type Draft = { text: string; mode: Mode; mentions?: string[]; copied?: boolean; id?: string }
const empty: Draft = { text: "", mode: "chat", mentions: [] }

function readDraft(key: string): Draft {
  try {
    const raw = JSON.parse(sessionStorage.getItem(key) || "null") as Draft | null
    if (raw) {
      return {
        text: raw.text ?? "",
        mode: raw.mode === "brain" || raw.mode === "note" ? raw.mode : "chat",
        mentions: Array.isArray(raw.mentions) ? raw.mentions : [],
        copied: raw.copied,
        id: raw.id,
      }
    }
    return empty
  } catch {
    return empty
  }
}

export function AssistantHome() {
  const state = useAssistant()!
  const { data, loadedThread, thread, open } = state
  const [handoffTick, setHandoffTick] = useState(0)

  useEffect(() => {
    const applyHandoff = () => {
      const handoff = consumePendingPinHandoff()
      if (!handoff) return
      if (handoff.artifactId) {
        try {
          sessionStorage.setItem("rr.pin.pendingArtifact", handoff.artifactId)
        } catch {
          /* ignore */
        }
      }
      if (handoff.threadId && handoff.threadId !== thread) {
        open(handoff.threadId, state.project)
      } else if (handoff.draftPrompt) {
        try {
          const k = state.draftKey(thread)
          sessionStorage.setItem(k, JSON.stringify({ text: handoff.draftPrompt, mode: "chat", mentions: [] }))
        } catch {
          /* ignore */
        }
        setHandoffTick((n) => n + 1)
      }
    }
    const raf = typeof window !== "undefined" ? window.requestAnimationFrame(applyHandoff) : 0
    const unsub = subscribePinHandoff(applyHandoff)
    return () => {
      if (raf && typeof window !== "undefined") window.cancelAnimationFrame(raf)
      unsub()
    }
  }, [open, state, thread])

  if (!data) return <LoadingState label="Loading assistant" size="page" />
  if (!data.profile) return null
  const activeChat = thread
    ? data.selected?.id === thread
      ? data.selected
      : (data.threads.find((t) => t.id === thread) ?? null)
    : null
  if (thread && !activeChat) {
    return (
      <div className="p-8 text-center">
        {loadedThread === thread ? "Access unavailable" : <LoadingState label="Loading chat" />}{" "}
        <button type="button" className="underline" onClick={() => open()}>
          Back to assistant
        </button>
      </div>
    )
  }
  if (RR06_ENABLED && thread && thread !== state.org.id && activeChat) {
    return <Conversation key={thread} chat={activeChat} />
  }
  return <Desk key={`${thread || "new"}:${handoffTick}`} chat={activeChat} />
}

function Desk({ chat }: { chat: Thread | null }) {
  const { thinking, data, thread, org, project, getToken, name, edit, request, reload, open, mark, draftKey } = useAssistant()!
  const profile = data!.profile!
  const key = draftKey(thread)
  const legacy = thread === org.id
  const [draft, setDraft] = useState(() => readDraft(key))
  const draftRef = useRef<Draft>(draft)
  const failedDraftRef = useRef<Draft | null>(null)
  const [pending, busy] = useState(false)
  const [turns, feed] = useState<Turn[]>()
  const [notes, list] = useState<Note[]>([])
  const [agents, setAgents] = useState<ChatAgent[]>(() => COMPANY_MENTION_AGENTS.map((a) => ({ ...a })))
  const [limit, more] = useState(20)
  const [note, show] = useState<Note>()
  const [error, fail] = useState("")
  const [message, tell] = useState("")
  const [editing, rename] = useState(false)
  const [tick, refresh] = useState(0)
  const input = useRef<HTMLTextAreaElement>(null)
  const log = useRef<HTMLDivElement>(null)
  const live = useRef(true)
  const stopRef = useRef<AbortController | null>(null)
  const lock = useRef(false)
  const mode = draft.mode
  const isNote = mode === "note"

  const [uploadThread] = useState(() => {
    try {
      return draft.id ?? sessionStorage.getItem(key + ":upload") ?? crypto.randomUUID()
    } catch {
      return draft.id ?? crypto.randomUUID()
    }
  })

  useEffect(() => {
    try {
      sessionStorage.setItem(key + ":upload", uploadThread)
    } catch {}
  }, [key, uploadThread])

  const files = useFiles(
    { org: org.id, project, thread: uploadThread },
    getToken,
    key + ":files",
    RR06_FILES && !legacy && !isNote,
    false,
  )
  const postPrompt=usePostPrompt(false,null,null,files.uploadMany)

  const hour = new Date().getHours()

  useEffect(() => {
    live.current = true
    let current = true
    if (thread) {
      request<Turn[]>({ op: "open", thread }).then(
        (rows) => {
          if (current) feed(rows)
        },
        () => {
          if (current) fail("Could not open this chat.")
        },
      )
    }
    request<Note[]>({ op: "notes", limit }).then(
      (rows) => {
        if (current) list(rows)
      },
      () => {
        if (current) fail("Could not load notes.")
      },
    )
    if (RR06_ENABLED && !legacy && !thread) {
      request<{ agents?: ChatAgent[] }>({
        op: "conversation",
        kind: "inspect",
        thread: uploadThread,
        id: uploadThread,
      }).then(
        (res) => {
          if (current && Array.isArray(res?.agents)) setAgents(mergeMentionAgents(res.agents))
        },
        () => {
          /* Keep canonical Company mention agents on inspect fallback */
        },
      )
    }
    return () => {
      current = false
      live.current = false
      stopRef.current?.abort()
    }
  }, [thread, legacy, uploadThread, request, tick, limit])

  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight
  }, [turns])

  function write(next: Draft) {
    draftRef.current = next
    try {
      if (next.text || next.mentions?.length) sessionStorage.setItem(key, JSON.stringify(next))
      else sessionStorage.removeItem(key)
    } catch {}
    setDraft(next)
    mark((x) => x + 1)
  }

  function fill(text: string, nextMode: Mode = "chat") {
    const content = draft.text ? draft.text + "\n" + text : text
    if (content.length > 4000) {
      fail("This draft exceeds 4,000 characters. Shorten it first.")
      return
    }
    const nextMentions =
      nextMode === "note" || !RR06_ENABLED ? [] : extractMentionIds(content, agents, draft.mentions ?? [])
    write({ text: content, mode: nextMode, mentions: nextMentions, copied: true })
    input.current?.focus()
  }

  async function run(fn: () => Promise<void>) {
    if (lock.current) return
    lock.current = true
    busy(true)
    fail("")
    tell("")
    try {
      await fn()
    } catch (e) {
      fail((e as Error).name === "AbortError" ? "Stopped" : (e as Error).message)
    } finally {
      busy(false)
      lock.current = false
    }
  }

  async function submit(override?: Draft) {
    const source = override ?? draftRef.current
    const prompt = source.text.trim()
    if (!prompt || pending || legacy || files.uploading) return
    const submittingNote = source.mode === "note"
    const id = submittingNote || !RR06_FILES ? (source.id ?? crypto.randomUUID()) : uploadThread
    const submittedDraft: Draft = { ...source, text: prompt, mentions: [...(source.mentions ?? [])], id }
    const submittedRefs = [...files.refs]
    failedDraftRef.current = null
    write({ ...empty, mode: source.mode })
    if (!submittingNote && RR06_FILES) files.clear()
    await run(async () => {
      try {
        if (submittingNote) {
          await request({ op: "note", body: prompt, id })
          if (!live.current) return
          tell("Saved to My notes")
        } else {
          const controller = new AbortController()
          stopRef.current = controller
          try {
            const generated=IS_MOCK && postPrompt.active ? await postPrompt.generate({
              orgSlug:org.slug,projectId:project??org.projects[0].id,threadId:thread??id,turnId:id,groupTitle:prompt.slice(0,56),prompt
            },controller.signal) : undefined
            if(generated) sessionStorage.setItem("wo.openPost."+id,generated.posts[0].id)
            await request(
              RR06_ENABLED
                ? {
                    op: "conversation",
                    kind: "send",
                    ...(generated?{postIds:generated.posts.map(p=>p.id),activity:generated.activity}:{}),
                    ...(submittedRefs.length ? { refs: submittedRefs } : {}),
                    ...(submittedDraft.mentions?.length ? { mentions: submittedDraft.mentions } : {}),
                    id,
                    thread: thread ?? id,
                    prompt,
                    mode: source.mode === "brain" ? "brain" : source.copied ? "draft" : "chat",
                  }
                : {
                    op: "send",
                    thread: thread ?? id,
                    id,
                    prompt,
                    mode: source.mode === "brain" ? "brain" : source.copied ? "draft" : "chat",
                  },
              controller.signal,
            )
          } finally {
            stopRef.current = null
          }
          if (!live.current) return
          try {
            sessionStorage.removeItem(key + ":upload")
          } catch {}
          if (!thread) open(id)
          else reload()
        }
        refresh((x) => x + 1)
      } catch (e) {
        failedDraftRef.current = submittedDraft
        if (!draftRef.current.text.trim()) {
          write(submittedDraft)
          if (!submittingNote && RR06_FILES && submittedRefs.length) {
            for (const r of submittedRefs) files.attach(r)
          }
        }
        throw e
      }
    })
  }

  async function patch(change: { title?: string; starred?: boolean }) {
    await run(async () => {
      await request({ op: "edit", thread, ...change })
      rename(false)
      reload()
    })
  }

  const identity = (
    <div className="context">
      <button
        type="button"
        className="bot-chip"
        aria-label="Assistant profile"
        title="Assistant profile"
        onClick={() => edit(true)}
      >
        <Portrait index={profile.avatar} />
        <b>{profile.name}</b>
        <Settings />
      </button>
    </div>
  )

  const trimmedName = name.trim()
  const displayName = trimmedName ? trimmedName[0].toUpperCase() + trimmedName.slice(1) : ""
  const greeting = `Good ${hour < 12 ? "morning" : hour < 18 ? "afternoon" : "evening"}${displayName ? `, ${displayName}` : ""}`

  const homeAgents = !isNote && RR06_ENABLED ? agents : []
  const placeholder = chat
    ? "Ask a follow-up…"
    : isNote
      ? "Capture a thought. This stays in your private notes."
      : mode === "brain"
        ? "Share a rough idea. Let’s explore a few angles…"
        : homeAgents.length > 0
          ? `What’s on your mind? Type @ to mention an agent…`
          : "What’s on your mind?"

  return (
    <div className="rr-personal h-full overflow-y-auto">
      <div className="personal-home">
        <div className="desk">
          {chat ? (
            <>
              <div className="heading">
                <button type="button" className="back" onClick={() => open()}>
                  ← Today’s brief
                </button>
                {identity}
              </div>
              <div className="thread-tools">
                {editing ? (
                  <form
                    id="editTitle"
                    onSubmit={(e) => {
                      e.preventDefault()
                      const nextTitle = String(new FormData(e.currentTarget).get("title")).trim()
                      if (nextTitle) void patch({ title: nextTitle })
                      else fail("Enter a title.")
                    }}
                  >
                    <input
                      aria-label="Chat title"
                      name="title"
                      autoFocus
                      required
                      maxLength={100}
                      id="chatTitle"
                      defaultValue={chat.title}
                      onKeyDown={(e) => {
                        if (e.key === "Escape") rename(false)
                      }}
                    />
                    <button type="submit" aria-label="Save title" disabled={pending}>
                      <Check />
                    </button>
                    <button type="button" aria-label="Cancel" onClick={() => rename(false)}>
                      <X />
                    </button>
                  </form>
                ) : (
                  <>
                    <h2 className="thread-heading">{chat.title}</h2>
                    {!legacy && (
                      <>
                        <button type="button" aria-label="Rename chat" onClick={() => rename(true)}>
                          <Pencil />
                        </button>
                        <button
                          type="button"
                          data-star
                          aria-pressed={chat.starred}
                          aria-label="Star chat"
                          disabled={pending}
                          onClick={() => void patch({ starred: !chat.starred })}
                        >
                          <Star />
                        </button>
                      </>
                    )}
                  </>
                )}
              </div>
              <div className="feed" role="log" ref={log}>
                {turns?.map((t) => {
                  const saved = notes.some((n) => n.source_id === t.id)
                  return (
                    <Fragment key={t.id}>
                      <div className="bubble mine">
                        <small>You</small>
                        {t.prompt}
                      </div>
                      <div className="bubble">
                        <small>
                          <Portrait index={profile.avatar} />
                          {profile.name}
                        </small>
                        {t.answer}
                        {!legacy && (
                          <button
                            type="button"
                            className="keep"
                            disabled={pending || saved}
                            onClick={() =>
                              void run(async () => {
                                await request({ op: "note", source: t.id, id: crypto.randomUUID() })
                                refresh((v) => v + 1)
                                tell("Saved to My notes")
                              })
                            }
                          >
                            <NotebookPen />
                            {saved ? "Saved to notes" : "Save to notes"}
                          </button>
                        )}
                      </div>
                    </Fragment>
                  )
                }) ?? <LoadingState label="Loading chat" />}
              </div>
            </>
          ) : (
            <div className="hello">
              <h2>
                <button
                  type="button"
                  className="hello-avatar"
                  aria-label={`Edit ${profile.name} profile`}
                  title={`Edit ${profile.name} profile & settings`}
                  onClick={() => edit(true)}
                >
                  <Portrait index={profile.avatar} />
                </button>
                <span className="min-w-0 wrap-anywhere">{greeting}</span>
              </h2>
              <p className="hello-subtitle">What would you like to work on today?</p>
            </div>
          )}

          {legacy ? (
            <button type="button" className="primary" onClick={() => open()}>
              Start a new conversation
            </button>
          ) : (
            <div className="desk-composer-wrap">
              {!chat && !draft.text && !pending && project &&
                org.projects.find(p => p.id === project)?.slug.startsWith("the-ten-commandments-for-the-ai-age") && (
                <button type="button" className="mb-3 rounded-full border px-4 py-2 text-sm hover:bg-muted"
                  onClick={() => fill("Help me get 100 small business owners to sign up for Book 2 launch updates in 14 days. Compare two approaches for LinkedIn and Facebook with no ad spend. Recommend one and ask me a question before writing the posts.")}>
                  Plan a Book 2 launch campaign
                </button>
              )}
              {pending && postPrompt.thinking && <div role="status" className="text-left">
                <div className="rr6-by by"><span className="size-6"><Portrait index={profile.avatar}/></span>Ikigai</div>
                {postPrompt.thinking}
              </div>}
              {pending && !postPrompt.progress && thinking && <p role="status" className="text-sm text-muted-foreground">{thinking}</p>}
              <ChatComposer
                textareaRef={input}
                value={draft.text}
                mentions={draft.mentions ?? []}
                agents={homeAgents}
                placeholder={placeholder}
                minRows={chat ? 1 : 2}
                busy={pending}
                disabled={pending}
                actionMode={pending && !isNote && RR06_ENABLED ? "stop" : isNote ? "save" : "send"}
                canSubmit={draft.text.trim().length > 0 && !pending && !files.uploading}
                submitOnEnter={!isNote}
                onChange={(nextText, nextMentions) =>
                  write({
                    text: nextText,
                    mode,
                    mentions: nextMentions,
                    copied: !!nextText && (draft.copied || mode === "note"),
                  })
                }
                onSubmit={() => void submit()}
                onStop={() => stopRef.current?.abort()}
                attachmentsTray={!isNote && <>{IS_MOCK && postPrompt.tray}{RR06_FILES && files.tray}</>}
                alerts={RR06_FILES && !isNote ? files.alerts : undefined}
                onFilesDrop={RR06_FILES && !isNote ? files.uploadMany : undefined}
                onFilesPaste={RR06_FILES && !isNote ? files.uploadMany : undefined}
                leftTools={
                  <>
                    {RR06_FILES &&
                      (isNote ? (
                        <div className="inline-flex items-center">
                          <button
                            type="button"
                            className="rr-chat-tool-btn add-files"
                            aria-label="Add files"
                            title="Attachments available in Chat & Brainstorm"
                            disabled
                          >
                            <Plus size={16} aria-hidden="true" />
                          </button>
                        </div>
                      ) : (
                        IS_MOCK ? postPrompt.picker : files.controls
                      ))}
                    {!IS_MOCK && !chat && (
                      <div className="modes" role="group" aria-label="Start with">
                        {(
                          [
                            ["chat", MessageCircle, "Chat"],
                            ["brain", Lightbulb, "Brainstorm"],
                            ["note", NotebookPen, "Note"],
                          ] as const
                        ).map(([id, Icon, label]) => (
                          <button
                            key={id}
                            type="button"
                            className="mode-pill"
                            aria-pressed={mode === id}
                            disabled={pending}
                            onClick={() => {
                              write({ ...draft, mode: id, id: undefined })
                              tell("")
                            }}
                          >
                            <Icon size={15} aria-hidden="true" />
                            <span className="mode-pill-label" data-label={label}>
                              {label}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                  </>
                }
                footerHint={
                  <div className="helper" role="status">
                    <span>
                      {error ||
                        message ||
                        (isNote
                          ? "Private note · Nothing is sent to AI. Press Cmd/Ctrl+Enter to save."
                          : mode === "brain"
                            ? "Brainstorm · Explore possibilities before choosing one."
                            : "Enter to send · Shift+Enter for new line")}
                    </span>
                    {error && (
                      <button
                        type="button"
                        className="helper-retry"
                        onClick={() => {
                          if (draft.id || failedDraftRef.current) {
                            void submit(draft.text.trim() ? undefined : (failedDraftRef.current ?? undefined))
                          } else {
                            fail("")
                            refresh((x) => x + 1)
                            reload()
                          }
                        }}
                      >
                        Retry
                      </button>
                    )}
                  </div>
                }
              />
            </div>
          )}

          {!chat && (
            <>
              <Brief
                fill={(text) => {
                  if (!pending) fill(text)
                }}
              />
              <div className="my-notes-label">My notes</div>
              {notes.length === 0 ? (
                <div className="my-notes-empty">
                  <NotebookPen size={16} aria-hidden="true" />
                  <span>No notes yet — switch to Note above to capture private thoughts without calling AI.</span>
                </div>
              ) : (
                notes.map((n) => (
                  <button type="button" className="entry" key={n.id} onClick={() => show(n)}>
                    <NotebookPen />
                    <span>{n.body}</span>
                    <small>{new Date(n.saved).toLocaleDateString()}</small>
                  </button>
                ))
              )}
              {notes.length === limit && limit < 5000 && (
                <button type="button" className="more-notes-btn" onClick={() => more(Math.min(5000, limit + 20))}>
                  More notes
                </button>
              )}
              {project && <FinishSetupCard />}
            </>
          )}

          {note && (
            <Dialog open onOpenChange={() => show(undefined)}>
              <DialogContent aria-describedby={undefined}>
                <DialogTitle>Private note</DialogTitle>
                <p className="max-h-[50vh] overflow-auto whitespace-pre-wrap wrap-anywhere text-sm leading-relaxed text-foreground">
                  {note.body}
                </p>
                {note.thread_id && (
                  <button
                    type="button"
                    className="w-fit text-sm font-medium text-primary underline underline-offset-4"
                    onClick={() => open(note.thread_id!)}
                  >
                    View source chat
                  </button>
                )}
                <button
                  type="button"
                  className="rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-primary-hover disabled:opacity-50"
                  disabled={pending}
                  onClick={() => {
                    show(undefined)
                    fill(note.body, "brain")
                  }}
                >
                  Brainstorm from note
                </button>
              </DialogContent>
            </Dialog>
          )}
        </div>
      </div>
    </div>
  )
}
