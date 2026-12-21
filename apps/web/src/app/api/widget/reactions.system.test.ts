import { randomBytes, randomUUID } from "node:crypto"
import { createClient } from "@supabase/supabase-js"
import type { Database } from "@rr/db"
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import { widgetService, type WidgetDb } from "../../../lib/widget-security/http"
import type { AgentModel } from "../../../lib/website-agent/types"
import { widgetStreamHandler } from "./stream/handler"

const api = process.env.WIDGET_REACTIONS_SYSTEM_URL
const suite = api ? describe : describe.skip
const origin = "https://workoptional.example"
const workspace = "88888888-8888-4888-8888-888888888888"
const agent = "88888888-8888-4888-8888-888888888801"
const priceSource = "8b000000-0000-4000-8000-000000000002"
const site = randomUUID()
const otherSite = randomUUID()
const otherWorkspace = randomUUID()
const otherAgent = randomUUID()
const legacySite = randomUUID()

function request(siteId: string, action: string, fields: Record<string, unknown> = {}, stream = false) {
  const path = stream ? "/api/widget/stream" : "/api/widget"
  return new Request(new URL(`${path}?key=${siteId}`, api), {
    method: "POST",
    headers: { "Content-Type": "application/json", origin },
    body: JSON.stringify({ action, ...fields }),
  })
}

async function call(siteId: string, action: string, fields: Record<string, unknown> = {}) {
  const response = await fetch(request(siteId, action, fields))
  return { status: response.status, body: await response.json() }
}

async function start(siteId = site) {
  const config = await call(siteId, "config")
  expect(config.status).toBe(200)
  return String(config.body.visitorToken)
}

const requestKey = () => randomBytes(16).toString("hex")

suite("message reactions on isolated Supabase", () => {
  let client: WidgetDb

  beforeAll(async () => {
    expect(new URL(api!).hostname).toBe("127.0.0.1")
    expect(new URL(process.env.SUPABASE_URL!).hostname).toBe("127.0.0.1")
    client = widgetService()!.client
    expect((await client.from("workspaces").insert({ id: otherWorkspace, name: "Independent reaction test" })).error).toBeNull()
    expect((await client.from("website_agents").insert({
      id: otherAgent, workspace_id: otherWorkspace, name: "Independent reaction test agent",
    })).error).toBeNull()
    expect((await client.from("chat_widgets").insert([
      { id: site, workspace_id: workspace, agent_id: agent, allowed_origins: [origin] },
      { id: otherSite, workspace_id: otherWorkspace, agent_id: otherAgent, allowed_origins: [origin], reactions_enabled: true },
      { id: legacySite, workspace_id: workspace, allowed_origins: [origin], reactions_enabled: true },
    ], { defaultToNull: false })).error).toBeNull()
  })

  afterAll(async () => {
    if (!client) return
    await client.from("chat_widgets").delete().in("id", [site, otherSite, legacySite])
    await client.from("workspaces").delete().eq("id", otherWorkspace)
  })

  async function thread(siteId = site, text = "How much is the book?") {
    const visitorToken = await start(siteId)
    const response = await call(siteId, "send", { visitorToken, text, firstSendKey: requestKey() })
    expect(response.status).toBe(201)
    return { visitorToken, conversation: String(response.body.conversation), messageId: String(response.body.message.id) }
  }

  async function fakeReply(conversation: string, messageId: string, ws = workspace) {
    // A completed fixture reply allows poll and history checks without invoking a provider.
    expect((await client.from("widget_messages").update({ status: "answered" }).eq("id", messageId)).error).toBeNull()
    const { data, error } = await client.from("widget_messages").insert({
      conversation_id: conversation, workspace_id: ws, sender: "coco",
      body: "The book is available in print and as an ebook.", status: "answered",
      reply_to_visitor_id: messageId,
    }).select("id").single()
    expect(error).toBeNull()
    return data!.id
  }

  async function toggle(enabled: boolean) {
    const { data, error } = await client.from("chat_widgets").update({ reactions_enabled: enabled })
      .eq("id", site).eq("workspace_id", workspace).select("reactions_enabled").single()
    expect(error).toBeNull()
    expect(data?.reactions_enabled).toBe(enabled)
  }

  it("defaults off, uses scoped settings authorization and keeps rows server-only", async () => {
    const url = process.env.SUPABASE_URL!
    const anon = createClient<Database>(url, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { persistSession: false } })
    const f = await thread()
    const reply = await fakeReply(f.conversation, f.messageId)
    expect((await call(site, "config")).body.reactionsEnabled).toBeUndefined()
    expect((await call(legacySite, "config")).body.reactionsEnabled).toBeUndefined()
    const operation = { ...f, messageId: reply, operation: "set", reaction: "👍" }
    expect((await call(site, "reaction", operation)).status).toBe(409)
    expect((await anon.from("widget_message_reactions").select("message_id")).error).not.toBeNull()

    const { error } = await anon.auth.signInWithPassword({ email: "demo@workoptional.ai", password: "demo-password" })
    expect(error).toBeNull()
    const saved = await anon.from("chat_widgets").update({ reactions_enabled: true })
      .eq("id", site).eq("workspace_id", workspace).eq("agent_id", agent).select("reactions_enabled").single()
    expect(saved.error).toBeNull()
    expect(saved.data?.reactions_enabled).toBe(true)
    const unrelated = await anon.from("chat_widgets").update({ reactions_enabled: false })
      .eq("id", otherSite).eq("workspace_id", otherWorkspace).select("id")
    expect(unrelated.data ?? []).toEqual([])
    expect((await anon.from("widget_message_reactions").select("message_id")).error).not.toBeNull()
    expect((await call(site, "config")).body.reactionsEnabled).toBe(true)
    expect((await call(otherSite, "config")).body.reactionsEnabled).toBe(true)
  })

  it("sets, changes and removes across retries, reload and independent sessions/sites", async () => {
    await toggle(true)
    const f = await thread()
    const id = await fakeReply(f.conversation, f.messageId)
    const set = { ...f, messageId: id, operation: "set", reaction: "👍" }
    const replies = await Promise.all([call(site, "reaction", set), call(site, "reaction", set)])
    expect(replies).toEqual(Array(2).fill({ status: 200, body: { ok: true, reaction: "👍" } }))
    const concurrent = await Promise.all([
      call(site, "reaction", { ...set, reaction: "❤️" }),
      call(site, "reaction", { ...set, operation: "remove", reaction: undefined }),
    ])
    expect(concurrent.map(({ status }) => status)).toEqual([200, 200])
    const current = await client.from("widget_message_reactions").select("reaction, actor").eq("message_id", id)
    expect(current.data?.length).toBeLessThanOrEqual(1)
    expect(current.data?.every((row) => row.reaction === "❤️" && row.actor === "visitor")).toBe(true)

    expect((await call(site, "reaction", { ...set, reaction: "❤️" })).status).toBe(200)
    const renewed = await call(site, "config", { visitorToken: f.visitorToken })
    expect(renewed.body.sessionResumed).toBe(true)
    const opened = await call(site, "open_thread", { ...f, visitorToken: renewed.body.visitorToken })
    expect(opened.body.reactions.entries[id]).toBe("❤️")
    const after = opened.body.messages.at(-1).at
    const polled = await call(site, "poll", { ...f, after, reactionMessageIds: [id] })
    expect(polled.body.messages).toEqual([])
    expect(polled.body.reactions.entries[id]).toBe("❤️")

    const otherVisitor = await start()
    const replacement = await call(site, "config")
    expect((await call(site, "reaction", { ...set, visitorToken: otherVisitor })).status).toBe(404)
    const replaced = { ...f, visitorToken: replacement.body.visitorToken }
    expect((await call(site, "open_thread", replaced)).status).toBe(404)
    expect((await call(site, "poll", { ...replaced, reactionMessageIds: [id] })).body.reactions)
      .toEqual({ enabled: false, entries: {} })
    const other = await thread(otherSite)
    const independent = await fakeReply(other.conversation, other.messageId, otherWorkspace)
    expect((await call(site, "reaction", { ...set, messageId: independent })).status).toBe(404)
    expect((await call(otherSite, "reaction", { ...set, visitorToken: other.visitorToken })).status).toBe(404)
    expect((await call(otherSite, "open_thread", other)).body.reactions.entries).not.toHaveProperty(id)
    expect((await call(site, "reaction", { ...set, messageId: f.messageId })).status).toBe(404)

    for (let attempt = 0; attempt < 2; attempt++) {
      expect((await call(site, "reaction", { ...set, operation: "remove", reaction: undefined })).body.reaction).toBeNull()
    }
    expect((await call(site, "open_thread", f)).body.reactions.entries[id]).toBeNull()
  })

  it("binds acknowledgments to the claimed message and replays the same turn without another model call", async () => {
    await toggle(true)
    const f = await thread(site, "Thank you! How much is the book?")
    const model = vi.fn<AgentModel>(async () => ({
      json: { action: "answer", reply: "The ebook costs $19 and the print edition costs $29.", cited_ids: [priceSource], confidence: 0.95 },
      usage: { promptTokens: 60, completionTokens: 20, totalTokens: 80, costUsd: 0 },
      model: "fake/reaction-test",
      attempts: 1,
    }))
    const post = widgetStreamHandler(model)
    const followUp = { ...f, firstSendKey: requestKey(), text: "How much is the book?" }
    const [first, retry] = await Promise.all([call(site, "send", followUp), call(site, "send", followUp)])
    expect(first.status).toBe(201)
    expect(retry.body).toEqual(first.body)
    const later = { ...f, messageId: String(first.body.message.id) }

    const done = async (target: typeof f) => {
      const response = await post(request(site, "stream", target, true))
      expect(response.status).toBe(200)
      const event = /event: done\ndata: (.+)\n\n/.exec(await response.text())
      expect(event).not.toBeNull()
      return JSON.parse(event![1]!)
    }
    expect((await client.from("widget_message_reactions").insert({
      message_id: later.messageId, actor: "agent", reaction: "❤️",
    })).error).toBeNull()
    // Answer the later turn first so the replay cannot rely on time order.
    const laterReply = await done(later)
    expect(laterReply.reactions.entries[later.messageId]).toBeNull()
    const [original, replay] = await Promise.all([done(f), done(f)])
    expect(original).toEqual(replay)
    expect(original.message.id).not.toBe(laterReply.message.id)
    expect(original.reactions.entries).toEqual({ [f.messageId]: "👍", [original.message.id]: null })
    expect(model).toHaveBeenCalledTimes(2)

    const visitorSet = { ...f, messageId: original.message.id, operation: "set", reaction: "❤️" }
    expect((await call(site, "reaction", visitorSet)).status).toBe(200)
    const opened = await call(site, "open_thread", f)
    expect(opened.body.reactions.entries).toMatchObject({ [f.messageId]: "👍", [original.message.id]: "❤️" })

    const disabled = await thread(site, "Thank you! How much is the book?")
    const normalModel = model.getMockImplementation()!
    const modelStarted = Promise.withResolvers<void>()
    const continueModel = Promise.withResolvers<void>()
    model.mockImplementationOnce(async (input) => {
      modelStarted.resolve()
      await continueModel.promise
      return normalModel(input)
    })
    const finishing = done(disabled)
    await Promise.race([modelStarted.promise, finishing.then(() => {
      throw new Error("The in-flight reply finished before reaching the test model.")
    })])
    try {
      await toggle(false)
    } finally {
      continueModel.resolve()
    }
    const disabledReply = await finishing
    expect((await call(site, "config")).body.reactionsEnabled).toBeUndefined()
    expect((await call(site, "open_thread", f)).body.reactions).toEqual({ enabled: false, entries: {} })
    expect((await call(site, "poll", { ...f, reactionMessageIds: [f.messageId] })).body.reactions).toEqual({ enabled: false, entries: {} })
    expect((await call(site, "reaction", { ...visitorSet, operation: "remove", reaction: undefined })).status).toBe(409)
    expect(disabledReply.reactions).toEqual({ enabled: false, entries: {} })
    expect((await client.from("widget_message_reactions").select("reaction").eq("message_id", disabled.messageId)).data).toEqual([])

    await toggle(true)
    expect((await call(site, "open_thread", f)).body.reactions.entries).toMatchObject({
      [f.messageId]: "👍", [original.message.id]: "❤️",
    })
    expect((await client.from("widget_messages").delete().in("id", [f.messageId, original.message.id])).error).toBeNull()
    expect((await client.from("widget_message_reactions").select("message_id").in("message_id", [f.messageId, original.message.id])).data).toEqual([])
  })
})
