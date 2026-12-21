import assert from "node:assert/strict"
import test from "node:test"

import {
  canAutoApply,
  checkPlan,
  chunkItem,
  CHUNK_MAX_TOKENS,
  packHits,
  parsePlan,
  type BrainHit,
} from "../src/brain.ts"
import { brainRecordLesson, brainSearch, BUILTIN_TOOLS } from "../src/index.ts"

test("chunkItem splits on headings and keeps every chunk under the max", () => {
  const long = Array.from({ length: 60 }, (_, i) => `Sentence ${i} about refunds and shipping rules.`).join(" ")
  const body = `Intro line.\n\n## Refunds\n${long}\n\n## Shipping\nWe ship to Vietnam and Singapore.`
  const chunks = chunkItem("Policies", body)
  assert.ok(chunks.length >= 3)
  assert.equal(chunks[0].heading, "Policies")
  assert.ok(chunks.some((c) => c.heading === "Policies › Shipping" && c.content.includes("Vietnam")))
  for (const c of chunks) assert.ok(c.tokens <= CHUNK_MAX_TOKENS + 20, `chunk of ${c.tokens} tokens`)
  assert.deepEqual(chunks.map((c) => c.ord), chunks.map((_, i) => i))
})

test("chunkItem gives a short item one chunk", () => {
  const chunks = chunkItem("Price", "The ebook costs $19.")
  assert.equal(chunks.length, 1)
  assert.equal(chunks[0].content, "The ebook costs $19.")
})

const hit = (itemId: string, tokens: number, n = 0): BrainHit => ({
  chunkId: `${itemId}-${n}`, itemId, kind: "faq", title: itemId, heading: itemId, content: "x", tokens, rank: 1,
})

test("packHits keeps the budget and at most two chunks per item", () => {
  const packed = packHits([hit("a", 300, 0), hit("a", 300, 1), hit("a", 300, 2), hit("b", 500), hit("c", 300)], 1200)
  assert.deepEqual(packed.map((h) => h.chunkId), ["a-0", "a-1", "b-0"])
  assert.ok(packed.reduce((n, h) => n + h.tokens, 0) <= 1200)
})

test("parsePlan drops unknown ids, unknown brand fields and empty ops", () => {
  const plan = parsePlan(
    {
      summary: "Raise the price",
      ops: [
        { op: "update", itemId: "known", title: "Price", body: "$24", reason: "new price" },
        { op: "update", itemId: "made-up", title: "X", body: "Y" },
        { op: "create", kind: "faq", title: "", body: "no title" },
        { op: "delete-everything" },
      ],
      brand: [{ path: "product.price", value: "$24" }, { path: "secrets.key", value: "x" }],
      impacts: ["FAQ Price said $19"],
    },
    ["known"],
  )
  assert.equal(plan.ops.length, 1)
  assert.equal(plan.brand.length, 1)
  assert.equal(plan.checks.filter((c) => !c.ok).length, 4)
})

test("checkPlan finds an old value left behind and a duplicate title", () => {
  const existing = [
    { id: "p", title: "Price", body: "The ebook is $19." },
    { id: "f", title: "FAQ: buying", body: "Pay $19 by card." },
  ]
  const plan = parsePlan(
    {
      ops: [
        { op: "update", itemId: "p", title: "Price", body: "The ebook is $24." },
        { op: "create", kind: "faq", title: "price", body: "dup" },
      ],
      brand: [{ path: "product.price", value: "$24" }],
    },
    ["p", "f"],
  )
  const checked = checkPlan(plan, existing, ["$19"])
  const failed = checked.checks.filter((c) => !c.ok).map((c) => c.detail)
  assert.ok(failed.some((d) => d.includes("FAQ: buying")), failed.join(" | "))
  assert.ok(failed.some((d) => d.includes("already exists")))
  assert.equal(canAutoApply(checked), false)
})

test("changedValues lists prices, amounts and dates the new text no longer states", async () => {
  const { changedValues } = await import("../src/brain.ts")
  assert.deepEqual(changedValues("Costs $19, ships 15 January 2027, refunds in 14 days.", "Costs $24, ships 15 January 2027, refunds in 30 days."), ["$19", "14 days"])
  assert.deepEqual(changedValues("No numbers", "Still none"), [])
})

test("canAutoApply only for clean lesson plans", () => {
  const lesson = checkPlan(parsePlan({ ops: [{ op: "create", kind: "lesson", title: "Use USD", body: "Quote prices in USD." }] }, []), [], [])
  assert.equal(canAutoApply(lesson), true)
  const merge = checkPlan(parsePlan({ ops: [{ op: "update", itemId: "l1", title: "Use USD", body: "Always USD." }] }, ["l1"]), [], [])
  assert.equal(canAutoApply(merge, () => "lesson"), true)
  assert.equal(canAutoApply(merge, () => "policy"), false)
  const fact = checkPlan(parsePlan({ ops: [{ op: "create", kind: "fact", title: "Price", body: "$24" }] }, []), [], [])
  assert.equal(canAutoApply(fact), false)
  const asking = checkPlan(parsePlan({ ops: [{ op: "create", kind: "lesson", title: "A", body: "B" }], questions: ["Which one?"] }, []), [], [])
  assert.equal(canAutoApply(asking), false)
})

test("brain tools are registered and use the adapter, never writing items", async () => {
  const names = BUILTIN_TOOLS.map((t) => t.name)
  assert.ok(names.includes("brain.search") && names.includes("brain.request_change") && names.includes("brain.record_lesson"))
  const requests: unknown[] = []
  const ctx = {
    agentId: "inky",
    brain: {
      search: async (_q: string, opts: { agent?: string | null }) => {
        assert.equal(opts.agent, "inky")
        return [hit("a", 900), hit("b", 900)]
      },
      requestChange: async (input: unknown) => {
        requests.push(input)
        return { id: "c1" }
      },
    },
  }
  const found = (await brainSearch.run({ query: "price", budgetTokens: 1000 }, ctx)) as { results: unknown[] }
  assert.equal(found.results.length, 1)
  const out = (await brainRecordLesson.run({ lesson: "Quote USD only", trigger: "Sonny said no VND" }, ctx)) as { changeId: string }
  assert.equal(out.changeId, "c1")
  assert.equal((requests[0] as { kind: string }).kind, "lesson")
})
