// The practice chat's connection for the real widget (src/widget/chat.js).
//
// The widget calls `ctx.call(action, data)` for every request and streams
// replies through `ctx.streamReply`. In the practice chat nothing goes to the
// public /api/widget route: a visitor message stays in the browser until its
// reply is streamed from /api/widget/preview, which answers from the selected
// version into the private Try store. Contact details and reactions are
// acknowledged locally and never sent anywhere.

import { streamReply as widgetStream } from "../../../widget/stream.js"

export const PRACTICE_SESSION = "practice"
export const PREVIEW_URL = "/api/widget/preview"

type Data = Record<string, unknown>
type StreamOptions = Parameters<typeof widgetStream>[0]
type StreamDone = Awaited<ReturnType<typeof widgetStream>>

export type PracticeTransport = ReturnType<typeof createPracticeTransport>

export function createPracticeTransport({ scope, demoLocale, headers, onNotice, stream = widgetStream, now = () => new Date().toISOString() }: {
  /** Workspace, agent, widget and target version ("draft" or "live"). */
  scope: Data
  demoLocale?: "en" | "vi"
  /** The signed-in member's Authorization header, or null when signed out. */
  headers: () => Promise<Record<string, string> | null>
  /** An owner-facing turn problem (a QA error code), or null when a reply arrived. */
  onNotice: (code: string | null) => void
  stream?: (options: StreamOptions) => Promise<StreamDone>
  now?: () => string
}) {
  const questions = new Map<string, string>()
  const sendKeys = new Map<string, string>()
  let conversation: string | null = null
  let handedOver = false
  let contactSaved = false
  let failed = false
  let draftRevision: string | null | undefined
  let inFlight: Promise<void> | undefined
  let revisions: string[] = []

  async function call(action: string, data: Data = {}): Promise<Data> {
    switch (action) {
      case "config":
        return { ok: true, visitorToken: PRACTICE_SESSION }
      case "send": {
        if (draftRevision === null) return { ok: false, error: "draft_pending" }
        const text = typeof data.text === "string" ? data.text.trim() : ""
        if (!text) return { ok: false, error: "empty_message" }
        const key = typeof data.firstSendKey === "string" ? data.firstSendKey : crypto.randomUUID()
        const id = sendKeys.get(key) ?? crypto.randomUUID()
        sendKeys.set(key, id)
        questions.set(id, text)
        const next = typeof data.conversation === "string" ? data.conversation : conversation ?? crypto.randomUUID()
        if (conversation !== next) revisions = []
        conversation = next
        return {
          ok: true, conversation, message: { id, from: "visitor", text, at: now() },
          // After a handoff the visitor's next message waits for the team, so practice shows the same.
          replyState: handedOver ? "held" : "pending",
        }
      }
      case "poll":
        if (failed) {
          failed = false
          return { ok: false, error: "reply_unavailable" }
        }
        return { ok: true, messages: [], typing: false, handedOver, contactSent: contactSaved }
      case "contact":
        contactSaved = true
        return { ok: true }
      case "reaction":
        return { ok: true, reaction: data.reaction ?? null }
      case "history":
        return { ok: true, threads: [] }
      default:
        return { ok: false, error: "no_conversation" }
    }
  }

  async function reply(options: StreamOptions): Promise<StreamDone> {
    const revision = draftRevision
    const body = options.body as Data
    const messageId = String(body.messageId)
    try {
      if (revision === null) throw Object.assign(new Error("draft pending"), { code: "draft_pending" })
      if (demoLocale) {
        const text = demoLocale === "vi" ? "Trả lời mẫu · Mở cửa mỗi ngày từ 8h đến 17h." : "Sample reply · We’re open every day from 8 am to 5 pm."
        return { text, message: { id: crypto.randomUUID(), text, at: now() }, handedOver: false }
      }
      const auth = await headers()
      if (!auth) throw Object.assign(new Error("not signed in"), { service: true, code: "not_signed_in" })
      const done = await stream({
        ...options,
        url: PREVIEW_URL,
        headers: auth,
        body: {
          ...scope, action: "stream", conversation: body.conversation, messageId, question: questions.get(messageId),
          ...(revision && { draftRevision: revision, previousRevisions: revisions.filter(id => id !== revision) }),
        },
      })
      if (revision && conversation === body.conversation && !revisions.includes(revision)) {
        revisions.push(revision)
      }
      if (done.handedOver === true) handedOver = true
      onNotice(null)
      return done
    } catch (error) {
      if (options.signal?.aborted) throw error
      failed = true
      onNotice((error as { code?: string }).code ?? "stream_failed")
      throw Object.assign(error as Error, { service: true })
    }
  }

  function streamReply(options: StreamOptions) {
    const pending = reply(options)
    inFlight = pending.then(() => {}, () => {})
    return pending
  }

  return {
    call, streamReply, conversation: () => conversation,
    setDraftRevision: (value: string | null) => { draftRevision = value },
    whenIdle: () => inFlight,
  }
}
