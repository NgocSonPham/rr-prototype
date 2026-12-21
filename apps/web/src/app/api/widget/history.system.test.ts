// Run against an isolated local Supabase and Next app with WIDGET_HISTORY_SYSTEM_URL set.
import { randomBytes, randomUUID } from "node:crypto"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { widgetService, type WidgetDb } from "../../../lib/widget-security/http"
import { exchangeVisitorToken } from "../../../lib/widget-security/visitor"

const api = process.env.WIDGET_HISTORY_SYSTEM_URL
const suite = api ? describe : describe.skip
const origin = "https://workoptional.example"
const otherOrigin = "https://bookshop.example"
const workspace = randomUUID()
const otherWorkspace = randomUUID()
const site = randomUUID()
const otherSite = randomUUID()

const key = () => randomBytes(16).toString("hex")

async function call(siteId: string, action: string, fields: Record<string, unknown> = {}, pageOrigin = origin) {
  const response = await fetch(new URL(`/api/widget?key=${siteId}`, api), {
    method: "POST",
    headers: { "Content-Type": "application/json", origin: pageOrigin },
    body: JSON.stringify({ action, ...fields }),
  })
  return { status: response.status, cache: response.headers.get("cache-control"), body: await response.json() }
}

async function startSession(siteId = site, pageOrigin = origin) {
  const config = await call(siteId, "config", {}, pageOrigin)
  expect(config.status).toBe(200)
  return String(config.body.visitorToken)
}

suite("visitor history on isolated Supabase", () => {
  let client: WidgetDb
  let secret: string

  beforeAll(async () => {
    const db = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL
    expect(new URL(api!).hostname).toBe("127.0.0.1")
    expect(new URL(db!).hostname).toBe("127.0.0.1")
    const service = widgetService()
    expect(service).not.toBeNull()
    client = service!.client
    secret = service!.secret

    const workspaces = await client.from("workspaces").insert([
      { id: workspace, name: "History demo" },
      { id: otherWorkspace, name: "Other history demo" },
    ])
    expect(workspaces.error).toBeNull()
    const widgets = await client.from("chat_widgets").insert([
      { id: site, workspace_id: workspace, allowed_origins: [origin] },
      { id: otherSite, workspace_id: otherWorkspace, allowed_origins: [otherOrigin] },
    ])
    expect(widgets.error).toBeNull()
  })

  afterAll(async () => {
    if (client) await client.from("workspaces").delete().in("id", [workspace, otherWorkspace])
  })

  it("commits two independent threads and replays a concurrent first send once", async () => {
    const visitorToken = await startSession()
    const initial = await call(site, "history", { visitorToken })
    expect(initial).toEqual({ status: 200, cache: "no-store", body: { ok: true, threads: [] } })

    const earlierText = "Is the ebook available?"
    const earlier = await call(site, "send", { visitorToken, firstSendKey: key(), text: earlierText })
    expect(earlier.status).toBe(201)
    const text = "I would like a print copy. My email is reader@example.com."
    const firstSend = { visitorToken, firstSendKey: key(), text }
    const [second, replay] = await Promise.all([
      call(site, "send", firstSend),
      call(site, "send", firstSend),
    ])
    expect(second.status).toBe(201)
    expect(second.body).toEqual(replay.body)
    expect(second.body.conversation).not.toBe(earlier.body.conversation)

    const { error } = await client.from("widget_conversations")
      .update({ visitor_name: "Fixture reader", visitor_email: "contact@example.com" })
      .eq("id", second.body.conversation)
    expect(error).toBeNull()

    const list = await call(site, "history", { visitorToken })
    expect(list.cache).toBe("no-store")
    expect(list.body.threads).toEqual([
      { id: second.body.conversation, at: expect.any(String), preview: "I would like a print copy. My email is …." },
      { id: earlier.body.conversation, at: expect.any(String), preview: earlierText },
    ])

    const open = await call(site, "open_thread", { visitorToken, conversation: second.body.conversation })
    expect(open.status).toBe(200)
    expect(open.cache).toBe("no-store")
    expect(open.body).toEqual({
      ok: true,
      conversation: second.body.conversation,
      messages: [second.body.message],
      handedOver: false,
    })
    const saved = await client.from("widget_messages").select("status").eq("conversation_id", second.body.conversation)
    expect(saved.data).toEqual([{ status: "pending" }])
    const old = await call(site, "open_thread", { visitorToken, conversation: earlier.body.conversation })
    expect(old.body.messages).toEqual([earlier.body.message])
  })

  it("keeps separate signed visitors and sites scoped to their own threads", async () => {
    const visitorToken = await startSession()
    const separateVisitor = await startSession()
    const secondSite = await startSession(otherSite, otherOrigin)
    const first = await call(site, "send", { visitorToken, text: "First site's original visitor" })
    const second = await call(site, "send", { visitorToken: separateVisitor, text: "Second visitor's thread" })
    const third = await call(otherSite, "send", { visitorToken: secondSite, text: "Other site's thread" }, otherOrigin)
    for (const [sent, siteId, token, pageOrigin] of [
      [first, site, visitorToken, origin],
      [second, site, separateVisitor, origin],
      [third, otherSite, secondSite, otherOrigin],
    ] as const) {
      expect(sent.status).toBe(201)
      const list = await call(siteId, "history", { visitorToken: token }, pageOrigin)
      expect(list.body.threads).toEqual([
        { id: sent.body.conversation, at: expect.any(String), preview: sent.body.message.text },
      ])
    }
    const unavailable = await call(site, "open_thread", { visitorToken: separateVisitor, conversation: randomUUID() })
    const priorSelection = await call(site, "open_thread", { visitorToken: separateVisitor, conversation: first.body.conversation })
    expect(unavailable).toEqual({ status: 404, cache: "no-store", body: { ok: false, error: "no_conversation" } })
    expect(priorSelection).toEqual(unavailable)
  })

  it("replaces a naturally expired signed session without carrying over its history", async () => {
    const visitorToken = exchangeVisitorToken(null, site, origin, secret, Date.now() - 100_000_000).visitorToken
    const denied = await call(site, "history", { visitorToken })
    expect(denied).toEqual({ status: 401, cache: "no-store", body: { ok: false, error: "bad_visitor_token" } })
    const recovered = await call(site, "config", { visitorToken })
    expect(recovered.status).toBe(200)
    expect(recovered.body.sessionResumed).toBe(false)
    const empty = await call(site, "history", { visitorToken: recovered.body.visitorToken })
    expect(empty.body).toEqual({ ok: true, threads: [] })
  })
})
