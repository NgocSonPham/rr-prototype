// Route-level system test for POST /api/widget/stream against the seeded local
// Supabase. Skipped in the normal unit run; run explicitly with:
//
//   WEBSITE_AGENT_SYSTEM=1 SUPABASE_URL=$API_URL \
//     SUPABASE_SERVICE_ROLE_KEY=$SERVICE_ROLE_KEY WIDGET_VISITOR_SECRET=$WIDGET_VISITOR_SECRET \
//     pnpm --filter @rr/web exec vitest run src/app/api/widget/stream/system.test.ts
//
// It creates a temporary widget (deleted afterwards, cascading its conversations
// and usage), so it never touches the seeded widget's data.

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import type { LlmUsage } from "@rr/llm"
import { widgetStreamHandler } from "./handler"
import { widgetPreflight, widgetService, type WidgetDb } from "../../../../lib/widget-security/http"
import { exchangeVisitorToken, readVisitorToken } from "../../../../lib/widget-security/visitor"
import type { AgentDraft, AgentModel } from "../../../../lib/website-agent/types"
import { CONTACT_OFFER_NOTE } from "../../../../lib/website-agent/http"

const WORKSPACE_ID = "88888888-8888-4888-8888-888888888888"
const AGENT_ID = "88888888-8888-4888-8888-888888888801"
const PRICE_ID = "8b000000-0000-4000-8000-000000000002"
const ORIGIN = "https://workoptional.ai"
const OTHER_ALLOWED_ORIGIN = "https://www.workoptional.ai"

const enabled = process.env.WEBSITE_AGENT_SYSTEM === "1"
const suite = enabled ? describe : describe.skip

const usage: LlmUsage = { promptTokens: 100, completionTokens: 30, totalTokens: 130, costUsd: 0.01 }

function fakeModel(drafts: AgentDraft[]): AgentModel {
  let calls = 0
  return vi.fn<AgentModel>(async () => {
    const draft = drafts[Math.min(calls, drafts.length - 1)]!
    calls += 1
    return { json: draft, usage, model: "fake/website-agent", attempts: 1 }
  })
}

const ANSWER: AgentDraft = {
  action: "answer",
  reply: "The Ten Commandments of Investing costs $19 as an ebook and $29 in print.",
  cited_ids: [PRICE_ID],
  confidence: 0.95,
}
const INVENTED: AgentDraft = { action: "answer", reply: "The book costs $24.", cited_ids: [PRICE_ID], confidence: 0.9 }

type Fixture = { widgetId: string; visitor: string; visitorToken: string; conversationId: string; messageId: string }

async function fixture(client: WidgetDb, secret: string, costCap: number, question: string): Promise<Fixture> {
  const widgetId = crypto.randomUUID()
  const { error: widgetError } = await client.from("chat_widgets").insert({
    id: widgetId,
    workspace_id: WORKSPACE_ID,
    agent_id: AGENT_ID,
    name: "system test widget",
    allowed_origins: [ORIGIN],
    allowed_patterns: ["workoptional.ai", "www.workoptional.ai"],
    daily_cost_cap_usd: costCap,
    enabled: true,
  })
  expect(widgetError?.message ?? null).toBeNull()

  const { visitorToken } = exchangeVisitorToken(null, widgetId, ORIGIN, secret)
  const visitor = readVisitorToken(visitorToken, widgetId, ORIGIN, secret)!.id
  const { data: conversation, error: conversationError } = await client
    .from("widget_conversations")
    .insert({ widget_id: widgetId, workspace_id: WORKSPACE_ID, agent_id: AGENT_ID, visitor_id: visitor, status: "open" })
    .select("id")
    .single()
  expect(conversationError?.message ?? null).toBeNull()

  const { data: message, error: messageError } = await client
    .from("widget_messages")
    .insert({ conversation_id: conversation!.id, workspace_id: WORKSPACE_ID, sender: "visitor", body: question, status: "pending" })
    .select("id")
    .single()
  expect(messageError?.message ?? null).toBeNull()

  return { widgetId, visitor, visitorToken, conversationId: conversation!.id, messageId: message!.id }
}

function streamUrl(f: Fixture): string {
  return `http://localhost:3001/api/widget/stream?key=${f.widgetId}`
}

function request(f: Fixture, visitorToken = f.visitorToken, origin = ORIGIN): Request {
  return new Request(streamUrl(f), {
    method: "POST",
    headers: { "content-type": "application/json", origin },
    body: JSON.stringify({ key: f.widgetId, action: "stream", visitorToken, conversation: f.conversationId, messageId: f.messageId }),
  })
}

function doneMessage(sse: string): { text: string; sources: { id: string }[] } | null {
  const match = /event: done\ndata: (.+)\n\n/.exec(sse)
  if (!match) return null
  const payload = JSON.parse(match[1]!) as { message?: { text: string; sources: { id: string }[] } }
  return payload.message ?? null
}

suite("POST /api/widget/stream (system)", () => {
  let client: WidgetDb
  let secret: string
  const created: string[] = []

  beforeAll(() => {
    const service = widgetService()
    expect(service, "Local Supabase and widget signing settings are required").not.toBeNull()
    client = service!.client
    secret = service!.secret
  })

  afterAll(async () => {
    for (const widgetId of created) await client.from("chat_widgets").delete().eq("id", widgetId)
  })

  async function setup(costCap = 1, question = "How much is the book?") {
    const f = await fixture(client, secret, costCap, question)
    created.push(f.widgetId)
    return f
  }

  async function expectAccounting(widgetId: string, calls: number) {
    const { data: totals, error: costError } = await client
      .from("widget_usage_daily").select("messages, tokens_in, tokens_out, cost_usd")
      .eq("widget_id", widgetId).single()
    expect(costError).toBeNull()
    expect(totals).toMatchObject({
      messages: calls,
      tokens_in: usage.promptTokens * calls,
      tokens_out: usage.completionTokens * calls,
    })
    expect(totals?.cost_usd).toBeCloseTo((usage.costUsd ?? 0) * calls, 6)

    const { data: counter, error: limitError } = await client
      .from("widget_rate_limits").select("hits")
      .eq("widget_id", widgetId).eq("action", "reply").eq("scope", "widget").single()
    expect(limitError).toBeNull()
    return counter?.hits
  }

  it("allows preflight for listed origins and rejects other origins", async () => {
    const f = await setup()
    const preflight = (origin: string) => new Request(streamUrl(f), {
      method: "OPTIONS",
      headers: { origin, "access-control-request-method": "POST", "access-control-request-headers": "content-type" },
    })

    const allowed = await widgetPreflight(preflight(ORIGIN))
    expect(allowed.status).toBe(204)
    expect(allowed.headers.get("access-control-allow-origin")).toBe(ORIGIN)
    const refused = await widgetPreflight(preflight("https://unlisted.example"))
    expect(refused.status).toBe(403)
    expect(refused.headers.has("access-control-allow-origin")).toBe(false)
  })

  it("requires an origin-bound token that owns the conversation", async () => {
    const f = await setup()
    const model = fakeModel([ANSWER])
    const post = widgetStreamHandler(model)

    expect((await post(request(f, f.visitor))).status).toBe(401)
    expect((await post(request(f, f.visitorToken, OTHER_ALLOWED_ORIGIN))).status).toBe(401)
    const otherVisitor = exchangeVisitorToken(null, f.widgetId, ORIGIN, secret)
    expect((await post(request(f, otherVisitor.visitorToken))).status).toBe(404)

    const unlisted = await post(request(f, f.visitorToken, "https://unlisted.example"))
    expect(unlisted.status).toBe(403)
    expect(unlisted.headers.has("access-control-allow-origin")).toBe(false)
    expect(model).not.toHaveBeenCalled()
  })

  it("streams a checked reply sentence by sentence and stores its sources", async () => {
    const f = await setup()
    const response = await widgetStreamHandler(fakeModel([ANSWER]))(request(f))
    expect(response.status).toBe(200)
    expect(response.headers.get("content-type")).toContain("text/event-stream")
    expect(response.headers.get("access-control-allow-origin")).toBe(ORIGIN)
    const sse = await response.text()

    expect(sse).toContain("event: delta")
    expect(sse).toContain("$19")
    const done = doneMessage(sse)
    expect(done?.text).toContain("$19")
    expect(done?.sources.map((source) => source.id)).toContain(PRICE_ID)

    const { data: reply } = await client
      .from("widget_messages")
      .select("body, sender, handed_off, cited_ids")
      .eq("conversation_id", f.conversationId)
      .eq("sender", "coco")
      .maybeSingle()
    expect(reply).toMatchObject({ sender: "coco", handed_off: false })
    expect(reply?.cited_ids).toContain(PRICE_ID)

    const { data: visitorMessage } = await client.from("widget_messages").select("status").eq("id", f.messageId).maybeSingle()
    expect(visitorMessage?.status).toBe("answered")
    expect(await expectAccounting(f.widgetId, 1)).toBe(1)
  })

  it.each([
    { reason: "both drafts fail checks", costCap: 1, calls: 2, retry: INVENTED },
    { reason: "the daily cap blocks the retry", costCap: 0.01, calls: 1, retry: ANSWER },
  ])("leaves an unanswered question open when $reason", async ({ costCap, calls, retry }) => {
    const f = await setup(costCap)
    const model = fakeModel([INVENTED, retry])
    const response = await widgetStreamHandler(model)(request(f))
    expect(response.status).toBe(200)
    const sse = await response.text()
    const safe = "I can’t verify that detail right now."
    expect(sse).toContain('event: delta\ndata: ' + JSON.stringify({ text: safe }))
    expect(sse).not.toMatch(/\$24|passed|email|offerEmail/i)
    expect(sse).toContain('"handedOver":false')
    expect(doneMessage(sse)).toMatchObject({ text: safe, sources: [] })

    const { data: conversation } = await client.from("widget_conversations")
      .select("status, needs_person_at, unanswered_at, unanswered_count")
      .eq("id", f.conversationId).single()
    expect(conversation).toMatchObject({
      status: "open", needs_person_at: null, unanswered_count: 1, unanswered_at: expect.any(String),
    })
    const { data: visitor } = await client.from("widget_messages").select("status").eq("id", f.messageId).single()
    expect(visitor?.status).toBe("answered")
    const { data: reply } = await client.from("widget_messages")
      .select("sender, body, status, handed_off, cited_ids, note, created_at").eq("reply_to_visitor_id", f.messageId).single()
    expect(reply).toMatchObject({
      sender: "coco", body: safe, status: "answered", handed_off: false, cited_ids: [], created_at: conversation?.unanswered_at,
    })
    expect(reply?.note).not.toBe(CONTACT_OFFER_NOTE)
    expect(model).toHaveBeenCalledTimes(calls)
    // Both attempts check the rate limit, only dispatched calls incur usage.
    expect(await expectAccounting(f.widgetId, calls)).toBe(2)
  })

  it("pages 102 linked messages, retains a late correction and charges only once across concurrent streams and replay", async () => {
    const f = await setup(1, "Tell me more")
    const correction = "Actually I meant the ebook price."
    const start = Date.now() - 120_000
    const rows = Array.from({ length: 51 }, (_, i) => {
      const id = crypto.randomUUID()
      const common = { conversation_id: f.conversationId, workspace_id: WORKSPACE_ID, status: "answered" }
      const time = start + i * 2000
      return [
        { ...common, id, sender: "visitor", cited_ids: [], reply_to_visitor_id: null, created_at: new Date(time).toISOString(),
          body: i === 50 ? "Earlier details. ".repeat(40) + correction : "Previous question " + i },
        { ...common, id: crypto.randomUUID(), sender: "coco", created_at: new Date(time + 1000).toISOString(),
          reply_to_visitor_id: id, cited_ids: i === 50 ? [PRICE_ID] : [], body: "Previous answer " + i },
      ]
    }).flat()
    const { error } = await client.from("widget_messages").insert(rows)
    expect(error).toBeNull()
    const model = fakeModel([ANSWER])
    model.context = { mode: "live", livePercent: 100, routes: [
      { route: "fixture", budget: 100000, count: text => text.length, wire: JSON.stringify },
    ] }
    const post = widgetStreamHandler(model)
    const read = async () => {
      const response = await post(request(f))
      expect(response.status).toBe(200)
      const done = doneMessage(await response.text())
      expect(done).toMatchObject({ text: ANSWER.reply, sources: [{ id: PRICE_ID }] })
      return done
    }
    const [first, concurrent] = await Promise.all([read(), read()])
    expect(concurrent).toEqual(first)
    expect(await read()).toEqual(first)
    expect(model).toHaveBeenCalledTimes(1)
    const prompt = vi.mocked(model).mock.calls[0][0].messages[1].content
    const history = JSON.parse(prompt.split("<<<CONVERSATION_HISTORY")[1].split("CONVERSATION_HISTORY>>>")[0])
    expect(history).toEqual(rows.map(({ sender, body }) => ({ sender, body })))
    expect(history.at(-2).body).toContain(correction)
    const { data: reply } = await client.from("widget_messages").select("body, handed_off, cited_ids")
      .eq("reply_to_visitor_id", f.messageId).single()
    expect(reply).toEqual({ body: ANSWER.reply, handed_off: false, cited_ids: [PRICE_ID] })
    expect(await expectAccounting(f.widgetId, 1)).toBe(1)
  })
})
