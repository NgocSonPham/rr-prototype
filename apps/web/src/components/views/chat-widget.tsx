"use client"

import { LoadingState } from "../ui/loading-state"
import * as React from "react"
import { defaultGreeting } from "@/lib/website-agent/greeting"
import { AlertCircleIcon, BookOpenIcon, CheckIcon, CopyIcon, Loader2Icon, MessageCircleIcon, PlayIcon, UserIcon } from "lucide-react"
import { useStore } from "@/lib/store"
import { IS_MOCK } from "@/lib/data/client"
import {
  PAGE_UNAVAILABLE,
  replyAsYou,
  saveWidget,
  setConversationStatus,
  useWidgetData,
  visitorLabel,
  type ConversationStatus,
  type WidgetConversation,
  type WidgetSettings,
} from "@/lib/data/widget"
import { embedSnippet, parseOrigins } from "@/lib/widget-core"
import { Composer } from "@/components/composer"
import { cn } from "@/lib/utils"
import { formatClock } from "@/lib/time"

// Chat widget: Coco on the customer's website. Settings and the embed snippet
// on top, the conversations below. A conversation Coco handed over is marked
// "Needs you"; answering it here takes it over from Coco until handed back.

const STATUS: Record<ConversationStatus, { label: string; c: string }> = {
  open: { label: "Coco is answering", c: "bg-success/10 text-success" },
  needs_human: { label: "Needs you", c: "bg-warning/15 text-warning" },
  closed: { label: "Closed", c: "bg-accent text-muted-foreground" },
}

export function ChatWidgetView() {
  const { loading, widget, conversations, messages } = useWidgetData()
  const [selected, setSelected] = React.useState<string | null>(null)
  const current = conversations.find((c) => c.id === selected) ?? conversations[0] ?? null
  // Needs you: a person took the chat over, or Coco asked for one (it keeps answering).
  const needsYou = conversations.filter((c) => c.status === "needs_human" || (c.status === "open" && c.needsPerson)).length

  if (loading) {
    return <LoadingState label="Loading widget" size="page" />
  }

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-[1080px] px-4 py-6 md:px-6">
        <h1 className="text-xl font-semibold">Website chat</h1>
        <p className="mt-0.5 text-[13.5px] text-muted-foreground">
          Coco answers visitors on your website from the Company brain and your Brand kit. When it is not sure, it hands the chat to you.
        </p>

        <div className="mt-5 grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
          <Settings key={widget?.id ?? "new"} widget={widget} />
          <Embed widget={widget} />
        </div>

        <section className="mt-6">
          <div className="mb-2 flex items-center gap-2">
            <h2 className="text-[12px] font-semibold tracking-wide text-faint uppercase">Conversations</h2>
            {needsYou > 0 && <span className="rounded-full bg-warning/15 px-2 py-0.5 text-[11.5px] font-medium text-warning">{needsYou} need you</span>}
          </div>
          {conversations.length === 0 ? (
            <div className="rounded-xl border border-dashed px-4 py-10 text-center text-[13px] text-muted-foreground">
              No conversations yet. Once the widget is on your site, every chat shows up here live.
            </div>
          ) : (
            <div className="grid grid-cols-[minmax(0,1fr)] overflow-hidden rounded-xl border bg-card md:grid-cols-[260px_minmax(0,1fr)]">
              <ul className="max-h-[220px] divide-y overflow-y-auto border-b md:max-h-[560px] md:border-r md:border-b-0" aria-label="Conversations">
                {conversations.map((c) => {
                  const last = [...messages].reverse().find((m) => m.conversationId === c.id)
                  return (
                    <li key={c.id}>
                      <button onClick={() => setSelected(c.id)} className={cn("block w-full px-3 py-2.5 text-left hover:bg-accent/50", current?.id === c.id && "bg-accent")}>
                        <div className="flex items-center gap-2">
                          <span className="min-w-0 flex-1 truncate text-[13px] font-medium">{visitorLabel(c)}</span>
                          {(c.status === "needs_human" || (c.status === "open" && c.needsPerson)) && <span className="size-2 shrink-0 rounded-full bg-warning" aria-label="Needs you" />}
                        </div>
                        <div className="truncate text-[12px] text-muted-foreground">{last ? last.body : "…"}</div>
                      </button>
                    </li>
                  )
                })}
              </ul>
              {current && <Thread conversation={current} messages={messages.filter((m) => m.conversationId === current.id)} />}
            </div>
          )}
        </section>
      </div>
    </div>
  )
}

const input = "w-full rounded-lg border bg-background px-3 py-2 text-[13.5px] outline-none focus:border-primary focus:ring-2 focus:ring-primary/15"

function Settings({ widget }: { widget: WidgetSettings | null }) {
  const [name, setName] = React.useState(widget?.name ?? "Website chat")
  const [greeting, setGreeting] = React.useState(widget?.greeting ?? defaultGreeting("", "en"))
  const [accent, setAccent] = React.useState(widget?.accent ?? "#2563EB")
  const [origins, setOrigins] = React.useState((widget?.allowedOrigins ?? []).join("\n"))
  const [enabled, setEnabled] = React.useState(widget?.enabled ?? true)
  const [busy, setBusy] = React.useState(false)
  const [notice, setNotice] = React.useState<{ ok: boolean; text: string } | null>(null)
  const parsed = parseOrigins(origins)

  async function save() {
    if (parsed.invalid.length > 0) {
      setNotice({ ok: false, text: `Not a web address: ${parsed.invalid.join(", ")}` })
      return
    }
    setBusy(true)
    const r = await saveWidget(widget?.id ?? null, { name, greeting, accent, allowedOrigins: parsed.origins, enabled })
    setBusy(false)
    setNotice(r.ok ? { ok: true, text: widget ? "Saved. The widget picks it up on the next page load." : "Widget created. Copy the snippet onto your site." } : { ok: false, text: r.error ?? "Could not save." })
  }

  return (
    <section className="rounded-xl border bg-card p-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-[15px] font-semibold">{widget ? "Widget settings" : "Create the widget"}</h2>
        <label className="inline-flex items-center gap-2 text-[12.5px] text-muted-foreground">
          <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} className="size-4 accent-[var(--color-primary)]" />
          On
        </label>
      </div>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <label className="block text-[12.5px] font-medium">Name<input className={cn(input, "mt-1 font-normal")} value={name} onChange={(e) => setName(e.target.value)} /></label>
        <label className="block text-[12.5px] font-medium">Colour
          <div className="mt-1 flex items-center gap-2">
            <input type="color" aria-label="Widget colour" value={/^#[0-9a-f]{6}$/i.test(accent) ? accent : "#2563eb"} onChange={(e) => setAccent(e.target.value.toUpperCase())} className="size-9 cursor-pointer rounded border-0 bg-transparent p-0" />
            <input aria-label="Widget colour value" className={cn(input, "font-mono font-normal")} value={accent} onChange={(e) => setAccent(e.target.value)} />
          </div>
        </label>
      </div>
      <label className="mt-3 block text-[12.5px] font-medium">First message<textarea rows={2} className={cn(input, "mt-1 resize-y font-normal")} value={greeting} onChange={(e) => setGreeting(e.target.value)} /></label>
      <label className="mt-3 block text-[12.5px] font-medium">
        Websites allowed to show it
        <span className="block font-normal text-faint">One address per line, e.g. https://example.com. Other sites cannot use your widget key.</span>
        <textarea rows={3} className={cn(input, "mt-1 resize-y font-mono text-[12.5px] font-normal")} value={origins} onChange={(e) => setOrigins(e.target.value)} placeholder="https://yourdomain.com" />
      </label>
      {notice && (
        <p role="status" className={cn("mt-2 flex items-center gap-1.5 text-[12.5px]", notice.ok ? "text-success" : "text-destructive")}>
          {notice.ok ? <CheckIcon className="size-3.5" /> : <AlertCircleIcon className="size-3.5" />}{notice.text}
        </p>
      )}
      <div className="mt-3 flex justify-end">
        <button onClick={save} disabled={busy} className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-[13px] font-medium text-primary-foreground disabled:opacity-60">
          {busy && <Loader2Icon className="size-3.5 animate-spin" />}{widget ? "Save" : "Create widget"}
        </button>
      </div>
    </section>
  )
}

function Embed({ widget }: { widget: WidgetSettings | null }) {
  const { setView } = useStore()
  const [copied, setCopied] = React.useState(false)
  const [previewing, setPreviewing] = React.useState(false)
  const origin = typeof window === "undefined" ? "" : window.location.origin
  const snippet = widget ? embedSnippet(origin, widget.id) : ""

  function preview() {
    if (!widget || document.querySelector("[data-rr-chat]")) return
    const s = document.createElement("script")
    s.src = `${origin}/widget.js`
    s.async = true
    s.setAttribute("data-rr-widget", widget.id)
    s.setAttribute("data-rr-open", "1")
    document.body.appendChild(s)
    setPreviewing(true)
  }

  return (
    <section className="flex flex-col rounded-xl border bg-card p-4">
      <h2 className="text-[15px] font-semibold">Put it on your site</h2>
      <p className="mt-0.5 text-[12.5px] text-muted-foreground">Paste this before <code>&lt;/body&gt;</code> on every page.</p>
      {widget ? (
        <>
          <pre className="mt-3 overflow-x-auto rounded-lg bg-foreground/[0.04] p-3 font-mono text-[11.5px] leading-relaxed whitespace-pre-wrap break-all">{snippet}</pre>
          <div className="mt-2 flex flex-wrap gap-2">
            <button
              onClick={() => {
                void navigator.clipboard?.writeText(snippet)
                setCopied(true)
                setTimeout(() => setCopied(false), 1500)
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[12.5px]"
            >
              {copied ? <CheckIcon className="size-3.5" /> : <CopyIcon className="size-3.5" />}{copied ? "Copied" : "Copy snippet"}
            </button>
            <button onClick={preview} disabled={previewing || IS_MOCK || !widget.enabled} title={IS_MOCK ? "Preview needs the live database" : undefined} className="inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[12.5px] disabled:opacity-50">
              <PlayIcon className="size-3.5" />{previewing ? "Preview open (bottom right)" : "Try it here"}
            </button>
          </div>
        </>
      ) : (
        <p className="mt-3 rounded-lg border border-dashed px-3 py-6 text-center text-[12.5px] text-muted-foreground">Create the widget to get your snippet.</p>
      )}
      <div className="mt-auto pt-4 text-[12.5px] text-muted-foreground">
        Coco answers from:
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          <button onClick={() => setView("knowledge")} className="inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 hover:border-border-strong"><BookOpenIcon className="size-3.5" />Company brain</button>
          <button onClick={() => setView("brand")} className="inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 hover:border-border-strong"><MessageCircleIcon className="size-3.5" />Brand kit</button>
        </div>
      </div>
    </section>
  )
}

function Thread({ conversation, messages }: { conversation: WidgetConversation; messages: ReturnType<typeof useWidgetData>["messages"] }) {
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const end = React.useRef<HTMLDivElement>(null)
  React.useEffect(() => {
    end.current?.scrollIntoView({ block: "nearest" })
  }, [messages.length])
  const s = STATUS[conversation.status]

  async function send(text: string): Promise<boolean> {
    setBusy(true)
    const r = await replyAsYou(conversation.id, text)
    setBusy(false)
    setError(r.ok ? null : (r.error ?? "Could not send."))
    return r.ok
  }

  async function status(next: ConversationStatus) {
    const r = await setConversationStatus(conversation.id, next)
    setError(r.ok ? null : (r.error ?? "Could not update."))
  }

  return (
    <div className="flex min-h-[420px] min-w-0 flex-col">
      <div className="flex flex-wrap items-center gap-2 border-b px-4 py-2.5">
        <div className="min-w-0 flex-1">
          <div className="truncate text-[14px] font-semibold">{visitorLabel(conversation)}</div>
          <div className="flex flex-wrap gap-x-2 text-[11.5px] text-faint">
            {conversation.visitorEmail && <span>{conversation.visitorEmail}</span>}
            <span className="min-w-0 truncate">{conversation.pagePath || PAGE_UNAVAILABLE}</span>
          </div>
        </div>
        <span className={cn("rounded-full px-2 py-0.5 text-[11.5px] font-medium", s.c)}>{s.label}</span>
        {conversation.status !== "open" && <button onClick={() => status("open")} className="rounded-lg border px-2 py-1 text-[12px]">Hand back to Coco</button>}
        {conversation.status !== "closed" && <button onClick={() => status("closed")} className="rounded-lg border px-2 py-1 text-[12px] text-muted-foreground">Close</button>}
      </div>
      <div className="flex-1 space-y-2.5 overflow-y-auto bg-background/50 px-4 py-3 md:max-h-[440px]">
        {messages.map((m) => (
          <div key={m.id} className={cn("flex flex-col", m.sender === "visitor" ? "items-start" : "items-end")}>
            <div className="mb-0.5 flex items-center gap-1 text-[11px] text-faint">
              {m.sender === "visitor" ? <UserIcon className="size-3" /> : null}
              {m.sender === "visitor" ? "Visitor" : m.sender === "coco" ? "Coco" : "You"} · {formatClock(m.createdAt)}
              {(m.status === "pending" || m.status === "working") && <span className="inline-flex items-center gap-1 text-primary"><Loader2Icon className="size-3 animate-spin" />Coco is answering</span>}
            </div>
            <div className={cn("max-w-[85%] rounded-2xl px-3 py-2 text-[13.5px] whitespace-pre-wrap", m.sender === "visitor" ? "rounded-bl-sm border bg-card" : m.sender === "coco" ? "rounded-br-sm bg-primary/10" : "rounded-br-sm bg-primary text-primary-foreground")}>
              {m.body}
            </div>
            {m.sender === "coco" && m.sources.length > 0 && (
              <div className="mt-1 flex flex-wrap justify-end gap-1">
                {m.sources.map((src) => <span key={src.id} className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] text-muted-foreground"><BookOpenIcon className="size-3" />{src.title}</span>)}
              </div>
            )}
            {m.sender === "coco" && m.note && <div className="mt-1 text-[11.5px] text-warning">Handed to you: {m.note}</div>}
          </div>
        ))}
        <div ref={end} />
      </div>
      {error && <p className="px-4 pt-2 text-[12.5px] text-destructive">{error}</p>}
      <div className="border-t p-3">
        <Composer
          tools={false}
          mentions={false}
          busy={busy}
          label="Reply to the visitor"
          placeholder={conversation.status === "open" ? "Reply yourself (takes the chat over from Coco)" : "Reply to the visitor"}
          onSubmit={send}
        />
      </div>
    </div>
  )
}
