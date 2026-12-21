import { describe, expect, it } from "vitest"
import { PREVIEW_URL, createPracticeTransport } from "./practice-transport"

const scope = { workspaceId: "w", agentId: "a", widgetId: "k", target: "draft" }
type StreamCall = { url: string; headers?: Record<string, string>; body: Record<string, unknown> }

function setup({ signedIn = true, done = {}, fail }: { signedIn?: boolean; done?: object; fail?: string } = {}) {
  const streams: StreamCall[] = []
  const notices: (string | null)[] = []
  const transport = createPracticeTransport({
    scope,
    headers: async () => (signedIn ? { authorization: "Bearer member" } : null),
    onNotice: (code) => notices.push(code),
    stream: async (options) => {
      streams.push(options as StreamCall)
      if (fail) throw Object.assign(new Error("stream error"), { service: true, code: fail })
      return { message: { id: "r1", text: "Hi" }, text: "Hi", handedOver: false, ...done }
    },
    now: () => "2026-12-13T08:00:00.000Z",
  })
  return { transport, streams, notices }
}

async function sendAndStream(transport: ReturnType<typeof setup>["transport"], text = "How much is it?") {
  const ack = await transport.call("send", { conversation: null, text, firstSendKey: "abc" })
  const message = ack.message as { id: string }
  await transport.streamReply({ url: "/ignored", body: { key: "k", conversation: ack.conversation, messageId: message.id } }).catch(() => null)
  return ack
}

describe("practice transport", () => {
  it("keeps the visitor message local and streams its reply from the preview route as the member", async () => {
    const { transport, streams, notices } = setup()
    const ack = await sendAndStream(transport)
    expect(ack).toMatchObject({ ok: true, replyState: "pending", message: { from: "visitor", text: "How much is it?" } })
    expect(streams).toHaveLength(1)
    expect(streams[0]).toMatchObject({
      url: PREVIEW_URL,
      headers: { authorization: "Bearer member" },
      body: { ...scope, action: "stream", conversation: ack.conversation, messageId: (ack.message as { id: string }).id, question: "How much is it?" },
    })
    expect(streams[0]!.body).not.toHaveProperty("visitorToken")
    expect(notices).toEqual([null])
    expect(transport.conversation()).toBe(ack.conversation)
  })

  it("reuses the message id when the widget retries the same send", async () => {
    const { transport } = setup()
    const first = await transport.call("send", { text: "Hi", firstSendKey: "same" })
    const retry = await transport.call("send", { text: "Hi", firstSendKey: "same", conversation: first.conversation })
    expect((retry.message as { id: string }).id).toBe((first.message as { id: string }).id)
  })

  it("holds later messages after a handoff, like a visitor thread with the team", async () => {
    const { transport, streams } = setup({ done: { handedOver: true } })
    const ack = await sendAndStream(transport)
    const next = await transport.call("send", { conversation: ack.conversation, text: "Hello?", firstSendKey: "def" })
    expect(next.replyState).toBe("held")
    expect(await transport.call("poll", { conversation: ack.conversation })).toMatchObject({ handedOver: true })
    expect(streams).toHaveLength(1)
  })

  it("never sends contact details or reactions anywhere", async () => {
    const { transport, streams } = setup()
    expect(await transport.call("contact", { conversation: "c", email: "a@example.com", name: "A" })).toEqual({ ok: true })
    expect(await transport.call("reaction", { reaction: "👍" })).toEqual({ ok: true, reaction: "👍" })
    expect(streams).toHaveLength(0)
    expect(await transport.call("poll", {})).toMatchObject({ ok: true, contactSent: true })
  })

  it("reports a failed turn to the owner and to the widget's reply error once", async () => {
    const { transport, notices } = setup({ fail: "provider_unavailable" })
    await sendAndStream(transport)
    expect(notices).toEqual(["provider_unavailable"])
    expect(await transport.call("poll", {})).toEqual({ ok: false, error: "reply_unavailable" })
    expect(await transport.call("poll", {})).toMatchObject({ ok: true })
  })

  it("does not call the server without a signed-in session", async () => {
    const { transport, streams, notices } = setup({ signedIn: false })
    await sendAndStream(transport)
    expect(streams).toHaveLength(0)
    expect(notices).toEqual(["not_signed_in"])
  })
})

describe("personality practice", () => {
  it("holds a pending question locally and sends only saved revision references across draft changes", async () => {
    const { transport, streams } = setup()
    transport.setDraftRevision(null)
    expect(await transport.call("send", { text: "Hold" })).toMatchObject({ ok: false })
    expect(transport.conversation()).toBeNull()
    for (let i = 1; i <= 8; i++) {
      transport.setDraftRevision(String(i))
      const ack = await transport.call("send", { text: "Question " + i })
      await transport.streamReply({ url: "", body: { conversation: ack.conversation, messageId: (ack.message as { id: string }).id } })
    }
    expect(streams[7].body).toMatchObject({
      draftRevision: "8", previousRevisions: ["1", "2", "3", "4", "5", "6", "7"],
      conversation: streams[0].body.conversation, question: "Question 8",
    })
    transport.setDraftRevision("9")
    const next = await transport.call("send", { text: "Another conversation", conversation: "other" })
    await transport.streamReply({ url: "", body: { conversation: next.conversation, messageId: (next.message as { id: string }).id } })
    expect(streams[8].body.previousRevisions).toEqual([])
  })

  it("waits for a running turn even when the editor pauses further sends", async () => {
    let finish!: () => void
    const hold = new Promise<void>(resolve => { finish = resolve })
    const transport = createPracticeTransport({
      scope, headers: async () => ({}), onNotice: () => {},
      stream: async () => { await hold; return { message: {}, text: "Hello", handedOver: false } },
    })
    transport.setDraftRevision("first")
    const reply = sendAndStream(transport)
    await Promise.resolve()
    transport.setDraftRevision(null)
    let idle = false
    const waiting = transport.whenIdle()!.then(() => { idle = true })
    await Promise.resolve()
    expect(idle).toBe(false)
    finish()
    await Promise.all([waiting, reply])
    expect(idle).toBe(true)
  })
})

it("answers a sample turn locally without authentication or a widget request", async () => {
  let calls = 0
  const transport = createPracticeTransport({
    scope, demoLocale: "en", onNotice: () => {},
    headers: async () => { calls++; return null },
    stream: async () => { calls++; throw new Error("unexpected live stream") },
  })
  const ack = await transport.call("send", { text: "Hours?" })
  const result = await transport.streamReply({ url: "/ignored", body: {
    conversation: ack.conversation, messageId: (ack.message as { id: string }).id,
  } })
  expect(result.message.text).toContain("Sample reply")
  expect(calls).toBe(0)
})
