// System checks for the website-agent reply path against the seeded local
// Supabase. Skipped in the normal unit run; run explicitly for QA evidence:
//
//   WEBSITE_AGENT_SYSTEM=1 SUPABASE_URL=$API_URL WIDGET_VISITOR_SECRET=$WIDGET_VISITOR_SECRET \
//     SUPABASE_SERVICE_ROLE_KEY=$SERVICE_ROLE_KEY \
//     pnpm --filter @rr/web exec vitest run src/lib/website-agent/system.test.ts
//
// The real-model variant (the acceptance line "answered from the seeded item,
// real model, log") additionally needs VCODEX_REAL=1 and VCODEX_API_KEY; the key
// lives only on the PC, so it is skipped everywhere else.

import { describe, expect, it } from "vitest"
import type { LlmUsage } from "@rr/llm"
import { runTurn } from "./reply"
import { searchBrain } from "./retrieval"
import { widgetService } from "../widget-security/http"
import { loadAgentContext, loadWidget } from "./store"
import type { AgentModel, TurnInput, TurnLimits } from "./types"

const WIDGET_ID = "88888888-8888-4888-8888-888888888803"
const PRICE_ID = "8b000000-0000-4000-8000-000000000002"
const system = process.env.WEBSITE_AGENT_SYSTEM === "1"
const real = system && process.env.VCODEX_REAL === "1"
const suite = system ? describe : describe.skip

const usage: LlmUsage = { promptTokens: 100, completionTokens: 30, totalTokens: 130, costUsd: 0.0002 }
const limits: TurnLimits = {
  checkLimits: async () => ({ ok: true }),
  checkDailyCost: async () => ({ ok: true, day: new Date().toISOString().slice(0, 10) }),
  recordCost: async () => {},
}

async function seededInput(): Promise<TurnInput> {
  const service = widgetService()
  expect(service, "Local Supabase and widget signing settings are required").not.toBeNull()
  const { client } = service!
  const widget = await loadWidget(client, WIDGET_ID)
  expect(widget?.agent_id, "the seeded WorkOptional widget must be bound to its agent").toBeTruthy()
  const context = await loadAgentContext(client, widget!)
  expect(context, "the seeded agent needs a live version").not.toBeNull()
  const items = context!.items
  expect(items.map((item) => item.id)).toContain(PRICE_ID)
  return {
    question: "How much is the book?",
    history: [],
    contactOnFile: false,
    persona: context!.persona,
    skills: context!.skills,
    versionNumber: context!.versionNumber,
    items,
  }
}

function modelAnswering(reply: string): AgentModel {
  return async () => ({
    json: { action: "answer", reply, cited_ids: [PRICE_ID], confidence: 0.95 },
    usage,
    model: "fake/website-agent",
    attempts: 1,
  })
}

function expectSafeUnanswered(result: Awaited<ReturnType<typeof runTurn>>) {
  expect(result).toMatchObject({
    action: "ask_contact", text: "I can’t verify that detail right now.", unanswered: true, citedIds: [],
    checkRuns: 2, log: { blocked: "checks_failed", retried: true, tokensIn: 200, tokensOut: 60, costUsd: 0.0004 },
  })
  expect(result.needsPerson).toBeUndefined()
  expect(result.offerEmail).toBeUndefined()
  expect(result.permission).toBeUndefined()
}

suite("website agent against the seeded local database", () => {
  it("retrieves the live version's brain and answers the price question from the seeded item", async () => {
    const input = await seededInput()
    const price = input.items.find((item) => item.id === PRICE_ID)!
    const model = modelAnswering(price.body)
    const result = await runTurn(input, { model, limits, onLog: (log) => console.log("TURN", JSON.stringify(log)) })
    expect(result.action).toBe("answer")
    expect(result.citedIds).toContain(PRICE_ID)
    expect(result.text).toContain("$19")
    expect(result.log.retrievedIds).toContain(PRICE_ID)
    expect(result.log.version).toBeGreaterThan(0)
  })

  it("rejects an invented price twice and leaves it unanswered without a handoff", async () => {
    const input = await seededInput()
    const model = modelAnswering("The book costs $24.")
    const result = await runTurn(input, { model, limits, onLog: (log) => console.log("TURN", JSON.stringify(log)) })
    expectSafeUnanswered(result)
    expect(result.text).not.toContain("$24")
    expect(result.checks.map((failure) => failure.check)).toContain("number_not_in_source")
  })

  it("checks both ungrounded drafts without soliciting contact when no source matches", async () => {
    const input = await seededInput()
    let calls = 0
    const model: AgentModel = async () => {
      calls += 1
      return { json: { action: "ask_contact", reply: "Leave your email for follow-up.", offer_email: true, cited_ids: [], confidence: 0 }, usage, model: "fake", attempts: 1 }
    }
    const result = await runTurn({ ...input, question: "Do you sell umbrellas in Hanoi?" }, { model, limits, onLog: (log) => console.log("TURN", JSON.stringify(log)) })
    expect(calls).toBe(2)
    expect(result.retrieved).toEqual([])
    expectSafeUnanswered(result)
  })

  it("retrieves the seeded price item for Vietnamese price questions", async () => {
    const input = await seededInput()
    for (const question of ["Giá bao nhiêu tiền?", "Sách giá bao nhiêu?", "Bao nhiêu tiền?"]) {
      const hits = searchBrain(input.items, question)
      console.log("VIETNAMESE", JSON.stringify({ question, top: hits.slice(0, 3).map((hit) => ({ id: hit.item.id, title: hit.item.title, score: hit.score })) }))
      expect(hits.some((hit) => hit.item.id === PRICE_ID), question).toBe(true)
    }
  })
})

describe.skipIf(!real)("website agent with the real vcodex model", () => {
  it("answers the price question with the seeded item cited (real model log)", async () => {
    // The adapter source, not @rr/llm's index, so this test can run outside Next.
    const { VcodexClient } = await import("../../../../../packages/llm/src/vcodex.ts")
    const client = new VcodexClient()
    const model: AgentModel = async ({ messages, jsonSchema }) => {
      const completion = await client.complete({ messages, jsonSchema, temperature: 0.2 })
      return { json: completion.json as never, usage: completion.usage, model: completion.model, attempts: completion.attempts }
    }
    const input = await seededInput()
    const result = await runTurn(input, { model, limits, onLog: (log) => console.log("TURN", JSON.stringify(log)) })
    console.log("REAL-REPLY", JSON.stringify({ action: result.action, text: result.text, citedIds: result.citedIds, model: result.model, usage: result.usage }))
    expect(result.action).toBe("answer")
    expect(result.citedIds).toContain(PRICE_ID)
  })
})
