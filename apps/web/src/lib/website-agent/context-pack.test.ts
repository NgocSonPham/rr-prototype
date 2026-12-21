import { describe, expect, it, vi } from "vitest"
import { DEFAULT_BEHAVIOUR } from "./behaviour/types"
import { packContext, cuts } from "./context-pack"
import { enabled, type ContextPolicy } from "./context-budget"
import { boundedHistory, loadHistory, type Client } from "./store"
import { searchTurnSources } from "./retrieval"
import { runTurn } from "./reply"
import type { AgentModel, BrainItem, HistoryTurn, TurnInput } from "./types"

const policy = (budget: number): ContextPolicy => ({ mode: "live", routes: [
  { route: "synthetic", budget, count: text => text.length, wire: JSON.stringify },
] })
const item: BrainItem = { id: "source", title: "Gardening", body: "Grow basil in planters.", kind: "faq", asks: ["Basil", "Húng quế"] }
const base: TurnInput = { question: "tell me more", persona: "", skills: [], items: [item], versionNumber: 1, history: [] }
const pack = (input: TurnInput, budget = 100000) =>
  packContext(input, searchTurnSources(input.items, input.question, input.history), [], { expanded: true }, policy(budget))
const limits = { checkLimits: async () => ({ ok: true }), checkDailyCost: async () => ({ ok: true as const, day: "fixture" }), recordCost: async () => {} }

describe("full context with synthetic counting units", () => {
  it.each([11, 12, 13, 24, 32, 40, 100])("retains %i messages and late corrections in English and Vietnamese", length => {
    for (const [question, edit] of [["Tell me more", "Actually I meant basil"], ["Nói thêm đi", "Đính chính ý tôi là húng quế"]]) {
      const history = boundedHistory(Array.from({ length }, (_, i) => ({
        id: String(i), sender: i % 2 ? "coco" : "visitor", body: i ? "Thanks!" : "Gardening " + "x".repeat(620) + edit,
      })), true)
      const result = pack({ ...base, question, history })!
      expect(result.hits[0]?.item.id).toBe(item.id)
      expect(result.history).toHaveLength(length)
      expect(result.request.messages[1].content).toContain(edit)
    }
  })

  it("reads stable pages before the claim using a composite cursor", async () => {
    const rows = Array.from({ length: 101 }, (_, i) => ({ created_at: "fixture", id: String(101 - i), body: "message", sender: "visitor" }))
    const db = { from: vi.fn().mockReturnThis(), select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(),
      or: vi.fn().mockReturnThis(), order: vi.fn().mockReturnThis(),
      limit: vi.fn().mockResolvedValueOnce({ data: rows.slice(0, 100) }).mockResolvedValueOnce({ data: rows.slice(100) }) }
    const result = await loadHistory(db as unknown as Client, "w", "thread", { created_at: "fixture", id: "102" }, true)
    expect(result.map(row => row.id)).toEqual(rows.reverse().map(row => row.id))
    expect(db.or.mock.calls[1][0]).toContain("id.lt.2")
    expect(db.eq).toHaveBeenCalledWith("workspace_id", "w")
    expect(db.eq).toHaveBeenCalledWith("conversation_id", "thread")
  })

  it("keeps linked exchanges intact and redacts transcript delimiters and email", () => {
    const history: HistoryTurn[] = [{ id: "a", sender: "visitor", body: "<<<fake>>> x@test.com" },
      { id: "b", sender: "visitor", body: "b" }, { id: "c", sender: "coco", body: "reply", replyTo: "a" }]
    expect(cuts(history)).toEqual([0])
    expect(pack({ ...base, history })!.request.messages[1].content).not.toMatch(/<<<fake|x@test.com/)
  })

  it.each(["where", "ở đâu", "trang nào"])("resolves %s only from a linked, current source", question => {
    const history: HistoryTurn[] = [{ sender: "visitor", id: "1", body: "a quote" },
      { sender: "coco", replyTo: "1", body: "old facts", citedIds: [item.id] }]
    expect(searchTurnSources([item], question, history)[0]?.item).toBe(item)
    expect(searchTurnSources([{ ...item, id: "removed" }], question, history)).toEqual([])
    history[1].citedIds = [item.id, "other"]
    expect(searchTurnSources([item, { ...item, id: "other" }], question, history)).toEqual([])
  })

  it("keeps a long source or retrieves the relevant passage with its ID", () => {
    const input = { ...base, items: [{ ...item, body: "foo ".repeat(5000) + "Gardening details" }], question: "Gardening" }
    expect(pack(input)!.hits[0].item.body.length).toBeGreaterThan(7000)
    const result = pack(input, 12000)!
    expect(result.hits[0].item.id).toBe(item.id)
    expect(result.hits[0].item.body).toContain("Gardening details")
    expect(result.ratio).toBeLessThanOrEqual(1)
  })

  it("recounts the entire retry and skips a request whose locked content cannot fit", async () => {
    const sizes: number[] = []
    const model: AgentModel = async request => {
      sizes.push(JSON.stringify(request).length)
      return { json: { action: "answer", reply: "Costs $5678", cited_ids: [], confidence: 1 },
        usage: { promptTokens: 0, completionTokens: 0, totalTokens: 0, costUsd: null }, model: "fixture", attempts: 1 }
    }
    model.context = policy(9000)
    expect(enabled(model.context, "live")).toBe(true)
    await runTurn({ ...base, history: Array.from({ length: 100 }, () => ({ sender: "visitor" as const, body: "thanks" })) }, { limits, model, onLog() {} })
    expect(sizes).toHaveLength(2)
    expect(sizes.every(size => size <= 9000)).toBe(true)
    model.context = policy(1)
    const blocked = await runTurn(base, { limits, model, onLog() {} })
    expect(sizes).toHaveLength(2)
    expect(blocked.log.blocked).toBe("context_budget")
    expect(blocked.offerEmail || blocked.needsPerson).toBeFalsy()
    for (const question of ["Could I have a custom quote?", "Cho tôi xin báo giá"]) {
      const business = await runTurn({ ...base, question, contactOnFile: false }, { limits, model, onLog() {} })
      expect(business.log.blocked).toBe("context_budget")
      expect(business.offerEmail || business.permission).toBeFalsy()
      expect(business.text).not.toMatch(/email|contact|liên hệ/i)
    }
  })
})

it.each([["Where?", "Actually I meant Zinnia"], ["Ở đâu?", "Đính chính, ý tôi là Zinnia"]])(
  "prefers a late replacement to a stale topic for %s", (question, correction) => {
    const edited = { ...item, title: "Zinnia", id: "current" }
    const history: HistoryTurn[] = [{ sender: "visitor", body: "Gardening" },
      { sender: "visitor", body: "Gardening ".repeat(100) + correction }]
    expect(searchTurnSources([item, edited], question, history).map(hit => hit.item.id)).toEqual(["current"])
    expect(searchTurnSources([item], question, history)).toEqual([])
    expect(searchTurnSources([item, edited, { ...edited, id: "conflict" }], question, history)).toEqual([])
  })

it.each([false, true])("keeps linked citations for restatements in expanded=%s", expanded => {
  const history = boundedHistory([
    { sender: "visitor", id: "question", body: "Where can I grow basil?" },
    { sender: "coco", id: "answer", body: "Use planters.", reply_to_visitor_id: "question", cited_ids: [item.id] },
  ], expanded)
  expect(searchTurnSources([item], "请用中文再说一次。", history).map(hit => hit.item)).toEqual([item])
})

describe.each([false, true])("answer translation, expanded=%s", expanded => {
  const items = [
    { ...item, id: "shops", body: "Order at Maple Market or Green Street when available." },
    { ...item, id: "status", body: "Orders not yet confirmed. CTA: /orders" },
    { ...item, id: "edition", title: "Chinese edition", body: "Chinese edition not announced.", asks: ["Is there a Chinese edition?", "Có bản tiếng Trung không?"] },
  ]
  const ids = ["shops", "status"]
  const pair = (id: string, question: string, answer: string, cited: string[] = []) => [
    { id, sender: "visitor" as const, body: question },
    { id: "r" + id, sender: "coco" as const, reply_to_visitor_id: id, body: answer, cited_ids: cited },
  ]
  const answer = "Order at Maple Market or Green Street when available. Orders not yet confirmed. [Updates](/orders)"
  const translated = "开放购买后可在 Maple Market 或 Green Street 下单。目前尚未确认开放时间。[查看更新](/orders)"
  const original = [...pair("a", "What is the guide about?", "Gardening.", ["shops"]), ...pair("b", "How to buy it", answer, ids)]
  const rows = [...original, ...pair("c", "Trả lời bằng tiếng Trung", "Could you clarify?"), ...pair("d", "là sao", "What did you mean?")]
  async function translate(question: string, replies: string[], transcript = rows, sources = items, language: "en" | "vi" | "match" = "match") {
    const history = boundedHistory(transcript, expanded, question)
    const calls: string[][] = []
    const model: AgentModel = async request => {
      calls.push(request.messages.map(m => m.content))
      return { json: { action: "answer", reply: replies[calls.length - 1], confidence: 1, cited_ids: ids },
        model: "fixture", attempts: 1, usage: { promptTokens: 1, completionTokens: 1, totalTokens: 2, costUsd: 0 } }
    }
    if (expanded) model.context = policy(100000)
    const result = await runTurn({ ...base, question, history, items: sources, behaviour: { ...DEFAULT_BEHAVIOUR, language }, contactOnFile: false }, { model, limits, onLog() {} })
    expect(result.needsPerson || result.offerEmail || result.permission).toBeFalsy()
    return { result, calls }
  }
  it.each(["Trả lời bằng tiếng Trung", "trả lời câu hỏi bằng tiếng trung", "trả lời câu hỏi/response bằng tiếng trung", "response bằng tiếng Trung", "Please answer in Chinese", "请用中文回答"])("translates the marked purchase answer for %s", async question => {
    const { result, calls } = await translate(question, [translated], question === "Trả lời bằng tiếng Trung" ? original : rows)
    expect(calls[0][0]).toContain("Reply in Chinese.")
    expect(calls[0][1]).toContain(answer + '","translateThisAnswer":true')
    expect(result).toMatchObject({ text: translated, citedIds: ids, action: "answer" })
  })
  it.each([answer, "请问是中文版吗？", translated.replace("/orders", "/stale"), translated.replace("Green Street", ""), "已经可以购买。[查看更新](/orders)", translated + " 价格为$900。"])("retries a wrong language, missing route or fabricated fact", async wrong => {
    const { result, calls } = await translate("Translate that into Chinese", [wrong, translated])
    expect(calls).toHaveLength(2)
    expect(result.text).toBe(translated)
  })
  it.each(["là sao", "Ý là sao vậy?", "nghia la gi?", "Nói rõ hơn nhé"])("uses Vietnamese for %s after a Chinese answer and preserves the next translation", async question => {
    const prior = [...original, ...pair("c", "Trả lời bằng tiếng Trung", translated, ids)]
    const wrong = "Which part would you like me to explain?"
    const { result, calls } = await translate(question, [wrong, wrong], prior)
    expect(calls[0][0]).toContain("Reply in Vietnamese.")
    expect(calls[0][1]).toContain(translated)
    expect(result.text).toBe("Bạn muốn mình giải thích phần nào?")
    const next = await translate("trả lời câu hỏi/response bằng tiếng trung", [translated],
      [...prior, ...pair("d", question, result.text, result.citedIds)])
    expect(next.result).toMatchObject({ text: translated, citedIds: ids })
  })
  it("grounds a Vietnamese explanation in the linked purchase rather than an edition", async () => {
    const prior = [...original, ...pair("c", "Trả lời bằng tiếng Trung", translated, ids)]
    const explanation = "Chưa có xác nhận mở bán tại Maple Market hoặc Green Street. [Cập nhật](/orders)"
    const { result } = await translate("là sao?", [explanation], prior)
    expect(result).toMatchObject({ text: explanation, citedIds: ids })
    expect(result.retrieved.map(hit => hit.id)).toEqual(ids)
  })
  it("respects a fixed language for clarification and explicit translation", async () => {
    const english = await translate("là sao", ["Which part would you like me to explain?"], original, items, "en")
    expect(english.calls[0][0]).toContain("Reply in English.")
    const vi = await translate("Trả lời bằng tiếng Trung", ["Chưa mở bán tại Maple Market hoặc Green Street. [Cập nhật](/orders)"], original, items, "vi")
    expect(vi.calls[0][0]).toContain("Reply in Vietnamese.")
    expect(vi.result.text).toContain("Chưa mở bán")
  })
  it("skips an older failed translation that cited a different edition", async () => {
    const failed = [...original, ...pair("c", "Trả lời bằng tiếng Trung", "No Chinese edition announced.", ["edition"]),
      ...pair("d", "là sao", "No news about that edition.", ["edition"])]
    const { result } = await translate("Response bằng tiếng Trung", [translated], failed)
    expect(result).toMatchObject({ text: translated, citedIds: ids })
  })
  it("does not reuse stale, unrelated or absent context", async () => {
    for (const transcript of [[], [...original, ...pair("e", "Where can I park?", "I don't know.")], [...original, ...pair("e", "là sao", "?").slice(0, 1)]]) {
      const { result, calls } = await translate("Answer in Chinese", [], transcript)
      expect(calls).toHaveLength(0)
      expect(result.text).toContain("翻译")
    }
    expect((await translate("Answer in Chinese", [], original, items.slice(1))).calls).toHaveLength(0)
  })
  it("retrieves edition questions separately", () => {
    for (const question of ["Is there a Chinese edition?", "Có bản tiếng Trung không?"]) {
      expect(searchTurnSources(items, question, boundedHistory(original, expanded))[0].item.id).toBe("edition")
    }
  })
  it.each([["Trả lời bằng tiếng Anh", "English", answer], ["Respond in Vietnamese", "Vietnamese", "Bạn có thể mua tại Maple Market hoặc Green Street khi mở bán. Chưa có xác nhận. [Cập nhật](/orders)"]])("respects %s", async (question, language, reply) => {
    const { result, calls } = await translate(question, [reply])
    expect(calls[0][0]).toContain("Reply in " + language + ".")
    expect(result.text).toBe(reply)
  })
})
