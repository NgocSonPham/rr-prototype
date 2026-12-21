"use client"

// The practice chat: the real visitor widget (public/dist/rr-widget-chat.js,
// built from src/widget/*) mounted inside a portal column. Rendering, markdown,
// sources, contact form, streaming and reactions are the visitor's own code;
// only the connection differs (practice-transport.ts → /api/widget/preview).
//
// The mounted chat is kept per person, agent, website, version and language,
// so the transcript survives a remount (a breakpoint change or a collapsed column).

import * as React from "react"
import { RotateCcwIcon } from "lucide-react"
import { useSession } from "@/lib/auth"
import { demoAssistant, demoVersion } from "@/lib/mock/website-portal"
import { getClient, IS_MOCK } from "@/lib/data/client"
import { QA_ERRORS, type QaScope, type QaTarget, type QaVersion } from "@/lib/website-agent/qa/types"
import { copy } from "@/widget/i18n.js"
import { PRACTICE_SESSION, PREVIEW_URL, createPracticeTransport, type PracticeTransport } from "./practice-transport"
import { Pill } from "./ui"

export type PracticeLocale = "en" | "vi"
type Data = Record<string, unknown>
type Chat = { pauseSending: (paused: boolean) => void; open: () => void; destroy: () => void; element: HTMLElement }
type Entry = {
  host: HTMLDivElement
  transport: PracticeTransport
  chat?: Chat
  status: "loading" | "ready" | "error"
  error?: string
  notice: string | null
  version?: QaVersion
  canWrite: boolean
  listeners: Set<() => void>
}

const BUNDLE = "/dist/rr-widget-chat.js"
const entries = new Map<string, Entry>()
const generations = new Map<string, number>()

const NOTICES: Record<string, string> = {
  ...QA_ERRORS,
  stream_failed: "The practice reply could not load. Try again.",
  reply_unavailable: "The practice reply could not load. Try again.",
  no_version: "This version is not available to practise on.",
  chat_not_configured: "The practice chat is not configured on this server.",
  chat_unavailable: "The practice chat is unavailable right now.",
}

async function authHeaders(): Promise<Record<string, string> | null> {
  const { data } = (await getClient()?.auth.getSession()) ?? { data: null }
  return data?.session ? { authorization: `Bearer ${data.session.access_token}` } : null
}

async function previewRequest(body: Data): Promise<Data> {
  if (IS_MOCK) return { ok: true, runId: crypto.randomUUID() }
  const headers = await authHeaders()
  if (!headers) return { ok: false, error: "not_signed_in" }
  try {
    const response = await fetch(PREVIEW_URL, {
      signal: body.action === "config" ? AbortSignal.timeout(15000) : undefined,
      method: "POST", headers: { ...headers, "content-type": "application/json" }, body: JSON.stringify(body),
    })
    return await response.json()
  } catch {
    return { ok: false, error: "chat_unavailable" }
  }
}

const line = (value: unknown, max: number) => (typeof value === "string" ? value.trim().slice(0, max) : "")

function safeUrl(value: unknown) {
  if (typeof value !== "string" || !value.trim()) return null
  try {
    const url = new URL(value, location.href)
    return (url.protocol === "http:" || url.protocol === "https:") && !url.username && !url.password ? url.href : null
  } catch {
    return null
  }
}

/** The same normalisation as the loader's look() for the fields the chat panel reads. */
export function practiceLook(data: Data, lang: PracticeLocale) {
  const accent = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(String(data.accent ?? "")) ? String(data.accent) : "#0F3D3E"
  const hex = accent.length === 4 ? accent.slice(1).replace(/./g, (d) => d + d) : accent.slice(1)
  const channel = (i: number) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  }
  const lum = 0.2126 * channel(0) + 0.7152 * channel(2) + 0.0722 * channel(4)
  const avatar = typeof data.avatarUrl === "string" && /^data:image\/(?:png|jpeg|webp|svg\+xml);base64,/i.test(data.avatarUrl)
    ? data.avatarUrl : safeUrl(data.avatarUrl)
  return {
    name: line(data.name, 60) || copy(lang).name,
    agentName: line(data.agentName, 60),
    brand: line(data.brand, 60),
    greeting: line(data.greeting, 400),
    avatarUrl: avatar,
    accent,
    ink: lum >= 0.179 ? "#000" : "#fff",
    accentOnWhite: lum <= 0.183 ? accent : "#1c1f24",
    suggestedQuestions: Array.isArray(data.suggestedQuestions)
      ? data.suggestedQuestions.map((q) => line(q, 80)).filter(Boolean).slice(0, 8) : null,
    reactionsEnabled: data.reactionsEnabled === true,
    streamUrl: PREVIEW_URL,
  }
}

function update(entry: Entry, patch: Partial<Entry>) {
  Object.assign(entry, patch)
  entry.listeners.forEach((listener) => listener())
}

function mount(scope: QaScope, target: QaTarget, locale: PracticeLocale): Entry {
  const host = document.createElement("div")
  host.style.cssText = "display:block;width:100%;height:100%"
  host.lang = locale
  const root = host.attachShadow({ mode: "open" })
  const dock = document.createElement("div")
  dock.className = "dock embedded"
  const launch = document.createElement("button")
  launch.type = "button"
  launch.className = "launch"
  launch.hidden = true
  dock.append(launch)
  root.append(dock)

  const entry: Entry = {
    host, status: "loading", notice: null, canWrite: false, listeners: new Set(),
    transport: createPracticeTransport({
      scope: { ...scope, target },
      demoLocale: IS_MOCK ? locale : undefined,
      headers: authHeaders,
      onNotice: (notice) => update(entry, { notice }),
    }),
  }

  void (async () => {
    const config: Data = IS_MOCK ? {
      ok: true, name: demoAssistant(scope.agentId).agent.name, version: demoVersion(target),
      greeting: locale === "vi" ? "Đây là cuộc trò chuyện mẫu. Bạn muốn hỏi giờ mở cửa không?" : "This is a sample chat. Ask about opening hours.",
      suggestedQuestions: [locale === "vi" ? "Chủ nhật có mở cửa không?" : "Are you open on Sunday?"],
    } : await previewRequest({ ...scope, target, action: "config" })
    if (config.ok !== true) return update(entry, { status: "error", error: String(config.error ?? "chat_unavailable") })
    const look = practiceLook(config, locale)
    dock.style.setProperty("--accent", look.accent)
    dock.style.setProperty("--ink", look.ink)
    dock.style.setProperty("--accent-on-white", look.accentOnWhite)
    const memory = new Map<string, string>([[`rr-widget:${scope.widgetId}:visitorToken`, `${PRACTICE_SESSION} ${PRACTICE_SESSION}`]])
    const ctx: Data & { chat?: Chat } = {
      config: look,
      lang: locale,
      key: scope.widgetId,
      root,
      dock,
      launch,
      embedded: true,
      storage: { get: (name: string) => memory.get(name) ?? null, set: (name: string, value: string) => void memory.set(name, value) },
      id: () => crypto.randomUUID().replaceAll("-", ""),
      safeUrl,
      call: entry.transport.call,
      streamReply: entry.transport.streamReply,
      visitorToken: () => PRACTICE_SESSION,
      sessionId: () => PRACTICE_SESSION,
      refreshSession: async () => ({ ok: true, visitorToken: PRACTICE_SESSION }),
      resolve: (path: string) => new URL(path, location.origin).href,
    }
    // The same classic script the loader loads for visitors; it reads its context from currentScript.
    await new Promise<void>((resolve) => {
      const script = Object.assign(document.createElement("script"), { src: BUNDLE, rrWidget: ctx })
      script.onload = script.onerror = () => {
        script.remove()
        resolve()
      }
      document.head.append(script)
    })
    if (!ctx.chat) return update(entry, { status: "error", error: "chat_unavailable" })
    ctx.chat.open()
    update(entry, { chat: ctx.chat, status: "ready", version: config.version as QaVersion, canWrite: config.canWrite === true })
  })()
  return entry
}

function useEntry(key: string, create: () => Entry) {
  const [, rerender] = React.useReducer((value: number) => value + 1, 0)
  React.useEffect(() => {
    if (!key) return
    let entry = entries.get(key)
    if (!entry) entries.set(key, entry = create())
    entry.listeners.add(rerender)
    rerender()
    return () => { entry.listeners.delete(rerender) }
    // `create` is a fresh closure each render; the key names everything it uses.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  return key ? entries.get(key) : undefined
}

/**
 * The practice chat's title badge: "Draft", or "Live v2" when there is no
 * draft and the chat answers from the live version. `version` is the one the
 * chat reports through `onVersion`, so the badge always matches the answers.
 */
export function PracticeBadge({ version }: { version?: QaVersion }) {
  if (!version) return null
  return version.target === "draft" ? <Pill tone="warn">Draft</Pill> : <Pill tone="ok">Live v{version.number}</Pill>
}

/**
 * The practice chat for one agent website. Answers come from `version`
 * ("draft" by default) and stay private: nothing reaches the visitor inbox.
 */
export function PracticeChat({ scope, version = "draft", locale = "en", autoFocus = false, onReset, onSaved, onVersion, draft, session, personalityDraft, className }: {
  scope: QaScope
  version?: QaTarget
  locale?: PracticeLocale
  autoFocus?: boolean
  onReset?: () => void
  /** Called with the QA run id after "Save as test". Without it the button is hidden. */
  onSaved?: (runId: string) => void
  /** The version the answers come from, once known (a "draft" request without a draft answers from live). */
  onVersion?: (version: QaVersion | undefined) => void
  /** The open draft's id (null: none). When a draft opens or is published, the chat starts over on the version that now answers. */
  draft?: string | null
  session?: "personality"
  /** null pauses new questions while the editor has unsaved changes. */
  personalityDraft?: { revision: string | null; attach: (transport: PracticeTransport) => void }
  className?: string
}) {
  const { id: userId } = useSession()
  const base = [userId, scope.workspaceId, scope.agentId, scope.widgetId, version, locale, session ?? draft ?? ""].join("|")
  const [, restart] = React.useReducer((value: number) => value + 1, 0)
  const key = `${base}|${generations.get(base) ?? 0}`
  const container = React.useRef<HTMLDivElement>(null)
  const entry = useEntry(IS_MOCK || userId ? key : "", () => mount(scope, version, locale))
  const [saving, setSaving] = React.useState<"idle" | "busy" | "error">("idle")

  React.useEffect(() => {
    const element = container.current
    if (!element || !entry) return
    element.append(entry.host)
    return () => entry.host.remove()
  }, [entry])

  // Keep the portal, shadow root and transcript attached through every edit.
  // The revision controls the next request, never the widget identity.
  const revision = personalityDraft?.revision
  const attach = personalityDraft?.attach
  React.useLayoutEffect(() => {
    if (!entry || !attach || revision === undefined) return
    attach(entry.transport)
    entry.transport.setDraftRevision(revision)
    entry.chat?.pauseSending(revision === null)
  }, [entry, entry?.chat, attach, revision])

  const loadedVersion = entry?.version
  React.useEffect(() => { onVersion?.(loadedVersion) }, [loadedVersion, onVersion])

  React.useEffect(() => {
    if (autoFocus && entry?.status === "ready") entry.host.shadowRoot?.querySelector<HTMLElement>(".input")?.focus({ preventScroll: true })
  }, [autoFocus, entry?.status, entry])

  const reset = () => {
    if (entry) {
      entry.chat?.destroy()
      entries.delete(key)
    }
    generations.set(base, (generations.get(base) ?? 0) + 1)
    restart()
    setSaving("idle")
    onReset?.()
  }

  const save = async () => {
    const conversation = entry?.transport.conversation()
    if (!conversation || !onSaved) return
    setSaving("busy")
    const result = await previewRequest({ ...scope, target: version, action: "save", conversation })
    if (result.ok === true && typeof result.runId === "string") {
      // A saved run is closed: the next practice starts a new conversation.
      reset()
      onSaved(result.runId)
    } else setSaving("error")
  }

  const status = entry?.status ?? "loading"
  const notice = entry?.notice ?? (status === "error" ? entry?.error : null)
  return (
    <div className={`flex h-full min-h-0 flex-col ${className ?? ""}`}>
      <div className="relative min-h-0 flex-1 bg-card">
        <div ref={container} className="absolute inset-0" />
        {status === "loading" && <div role="status" aria-label="Loading practice chat" className="absolute inset-0 flex flex-col gap-3 bg-card p-4">
          <div className="h-14 animate-pulse rounded-lg bg-muted motion-reduce:animate-none" />
          <div className="h-10 w-3/4 animate-pulse rounded-2xl bg-muted motion-reduce:animate-none" />
          <div className="h-10 w-1/2 self-end animate-pulse rounded-2xl bg-muted motion-reduce:animate-none" />
        </div>}
      </div>
      {notice && <p role="status" className="border-t bg-warning-soft px-3 py-2 text-[12px] text-warning">
        {NOTICES[notice] ?? NOTICES.chat_unavailable}
      </p>}
      <div className="flex min-h-10 items-center justify-end gap-1 border-t px-2 py-1 text-[11.5px] text-muted-foreground">
        {saving === "error" && <span role="alert" className="text-destructive">Not saved</span>}
        {onSaved && entry?.canWrite && <button type="button" disabled={saving === "busy" || status !== "ready"} onClick={() => void save()}
          className="min-h-8 shrink-0 rounded-md px-2 font-medium text-primary hover:bg-muted disabled:opacity-50">
          {saving === "busy" ? "Saving…" : "Save as test"}
        </button>}
        <button type="button" onClick={reset} title="Restart conversation" aria-label="Restart conversation"
          className="grid size-8 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-primary">
          <RotateCcwIcon className="size-4" aria-hidden />
        </button>
      </div>
    </div>
  )
}
