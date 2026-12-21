"use client"

// The live preview: the real visitor widget bundle (the same script the practice
// chat and the public loader run), fed the look fields as they are typed, before
// anything is saved. The chat is remounted shortly after the last change.

import * as React from "react"
import { panelPreviewFont, panelStyleOf } from "@/lib/widget-panel-style"
import { getClient, IS_MOCK } from "@/lib/data/client"
import type { QaScope } from "@/lib/website-agent/qa/types"
import { PRACTICE_SESSION, PREVIEW_URL, createPracticeTransport } from "../practice-transport"
import { practiceLook } from "../practice-chat"
import type { LookDraft } from "./logic"

type Chat = { open: () => void; destroy: () => void }
const BUNDLE = "/dist/rr-widget-chat.js"
const safeUrl = (value: unknown) => {
  if (typeof value !== "string") return null
  try {
    const url = new URL(value, location.href)
    return url.protocol === "https:" || url.protocol === "http:" ? url.href : null
  } catch {
    return null
  }
}

async function authHeaders(): Promise<Record<string, string> | null> {
  const { data } = (await getClient()?.auth.getSession()) ?? { data: null }
  return data?.session ? { authorization: `Bearer ${data.session.access_token}` } : null
}

function useDebounced<T>(value: T, ms: number): T {
  const [settled, setSettled] = React.useState(value)
  React.useEffect(() => {
    const timer = setTimeout(() => setSettled(value), ms)
    return () => clearTimeout(timer)
  }, [value, ms])
  return settled
}

export function LookPreview({ scope, look, reactionsEnabled }: { scope: QaScope; look: LookDraft; reactionsEnabled: boolean }) {
  const container = React.useRef<HTMLDivElement>(null)
  const [ready, setReady] = React.useState(false)
  // Color and font changes inherit through the shadow root immediately without restarting the chat.
  const font = panelPreviewFont(look.panel.font)
  const panel = panelStyleOf(look.panel)
  const { accent, ink, accentOnWhite } = practiceLook({ accent: look.color }, "en")
  const { name, greeting, avatarUrl, questions } = useDebounced(look, 250)
  const { workspaceId, agentId, widgetId } = scope

  React.useEffect(() => {
    const element = container.current
    if (!element) return
    let cancelled = false
    let chat: Chat | undefined
    const host = document.createElement("div")
    host.style.cssText = "display:block;width:100%;height:100%"
    const root = host.attachShadow({ mode: "open" })
    const dock = document.createElement("div")
    dock.className = "dock embedded"
    const launch = document.createElement("button")
    launch.type = "button"
    launch.className = "launch"
    launch.hidden = true
    dock.append(launch)
    root.append(dock)
    element.append(host)

    const config = practiceLook({
      name, greeting, avatarUrl,
      suggestedQuestions: questions.filter((q) => q.trim()).slice(0, 8), reactionsEnabled,
    }, "en")
    const transport = createPracticeTransport({
      demoLocale: IS_MOCK ? "en" : undefined,
      scope: { workspaceId, agentId, widgetId, target: "draft" }, headers: authHeaders, onNotice: () => {},
    })
    const memory = new Map<string, string>([[`rr-widget:${widgetId}:visitorToken`, `${PRACTICE_SESSION} ${PRACTICE_SESSION}`]])
    const ctx: Record<string, unknown> & { chat?: Chat } = {
      config, lang: "en", key: widgetId, root, dock, launch, embedded: true,
      storage: { get: (name: string) => memory.get(name) ?? null, set: (name: string, value: string) => void memory.set(name, value) },
      id: () => crypto.randomUUID().replaceAll("-", ""),
      safeUrl, call: transport.call, streamReply: transport.streamReply,
      visitorToken: () => PRACTICE_SESSION, sessionId: () => PRACTICE_SESSION,
      refreshSession: async () => ({ ok: true, visitorToken: PRACTICE_SESSION }),
      resolve: (path: string) => new URL(path, location.origin).href,
      previewUrl: PREVIEW_URL,
    }
    const script = Object.assign(document.createElement("script"), { src: BUNDLE, rrWidget: ctx })
    script.onload = script.onerror = () => {
      script.remove()
      if (cancelled) return
      chat = ctx.chat
      chat?.open()
      setReady(!!chat)
    }
    document.head.append(script)
    return () => {
      cancelled = true
      script.remove()
      chat?.destroy()
      host.remove()
    }
  }, [name, greeting, avatarUrl, questions, workspaceId, agentId, widgetId, reactionsEnabled])

  return (
    <div className="relative h-full min-h-0 bg-card">
      {font && <link rel="stylesheet" href={font.href} />}
      <div ref={container} className="absolute inset-0" style={{
        "--rr-font": font?.family,
        "--rr-avatar-stroke": panel?.avatarStrokeWidth ? `${panel.avatarStrokeWidth}px solid ${panel.avatarStrokeColor || "#FFFFFF"}` : undefined,
        "--accent": accent,
        "--ink": ink,
        "--accent-on-white": accentOnWhite,
        "--rr-panel-bg": panel?.background,
        "--rr-panel-border": panel?.border && `1px solid ${panel.border}`,
      } as React.CSSProperties} />
      {!ready && (
        <div role="status" aria-label="Loading preview" className="absolute inset-0 flex flex-col gap-3 bg-card p-4">
          <div className="h-14 animate-pulse rounded-lg bg-muted motion-reduce:animate-none" />
          <div className="h-10 w-3/4 animate-pulse rounded-2xl bg-muted motion-reduce:animate-none" />
        </div>
      )}
    </div>
  )
}
