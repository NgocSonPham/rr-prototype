// The model decides the outcome and next step; code checks the facts and
// guarantees that a non-answer always leaves the visitor a next step. Only a
// real handoff pauses the bot; other non-answers flag the thread for the owner.
import { describe, expect, it, vi } from "vitest"
import type { LlmUsage } from "@rr/llm"
import { permissionQuestion } from "./contact-follow-up"
import { runTurn } from "./reply"
import { buildMessages, REPLY_SCHEMA } from "./prompt"
import { checkDraft, labelOutcome, processStatement, safeClarification, safeContactOffer, sensitiveNumbers } from "./checks"
import { saveReply, type Client, type SiteWidget } from "./store"
import type { AgentDraft, AgentModel, BrainItem, HistoryTurn, TurnInput, TurnLimits, TurnResult } from "./types"

const PAGE = "https://publisher.example.com/10cs/"
const BOOK: BrainItem = {
  id: "book", kind: "faq", title: "Book 2 identity and where to buy",
  body: `Book 2 is The Ten Commandments for the AI Age, an ebook.\nPublic source: ${PAGE}`, asks: ["book 2", "sach 2", "mua"],
}
const PRICE: BrainItem = {
  id: "price", kind: "product", title: "Price and formats",
  body: "The ebook costs $19 and the print edition $29. The print edition ships on 15 January 2027.",
  asks: ["price", "cost", "how much", "gia", "bao nhieu"],
}
const usage: LlmUsage = { promptTokens: 1, completionTokens: 1, totalTokens: 2, costUsd: 0 }
const limits: TurnLimits = {
  checkLimits: async () => ({ ok: true }),
  checkDailyCost: async () => ({ ok: true, day: "fixture" }),
  recordCost: async () => {},
}
const input = (over: Partial<TurnInput>): TurnInput => ({
  question: "", history: [], persona: "You answer questions about the WorkOptional books.", skills: [],
  versionNumber: 1, items: [BOOK, PRICE], contactOnFile: false, ...over,
})

function scripted(...drafts: Partial<AgentDraft>[]) {
  const seen: string[] = []
  const model = vi.fn<AgentModel>(async (request) => {
    seen.push(request.messages.map(({ content }) => content).join("\n"))
    const draft: Partial<AgentDraft> = drafts[Math.min(seen.length - 1, drafts.length - 1)]
    return { json: { cited_ids: [], confidence: 0.9, ...draft } as AgentDraft, usage, model: "scripted", attempts: 1 }
  })
  return { model, seen }
}

const run = (turn: TurnInput, model: AgentModel, deps: Partial<TurnLimits> = {}) =>
  runTurn(turn, { model, limits: { ...limits, ...deps }, onLog: () => {} })

/** The widget's stored history after a checked reply. */
const replied = (question: string, result: TurnResult): HistoryTurn[] => [
  { id: "visitor-1", sender: "visitor", body: question },
  { sender: "coco", body: result.text, permission: result.permission, replyTo: "visitor-1", ...(result.offerEmail && { offerEmail: true as const }) },
]

const BULK_VI = "Mình muốn mua 50 cuốn Sách 2 cho công ty thì làm sao?"

describe("one engine", () => {
  // The four drafts the audit (section 4.3) showed being rejected for the VI bulk question.
  it.each<Partial<AgentDraft>>([
    { action: "ask_contact", reply: "Với đơn 50 cuốn Sách 2 cho công ty, đội hỗ trợ có thể giúp bạn sắp xếp.", outcome: "needs_person", next_step: "offer_contact", offer_email: true },
    { action: "ask_contact", reply: "Đội hỗ trợ có thể giúp bạn về việc đặt sách số lượng lớn.", outcome: "needs_person", next_step: "offer_contact", offer_email: true },
    { action: "handoff", reply: "Mình đã chuyển câu hỏi của bạn cho đội hỗ trợ.", outcome: "needs_person", next_step: "handoff" },
    { action: "answer", cited_ids: ["book"], outcome: "partial", next_step: "offer_contact", offer_email: true,
      reply: `Bạn có thể xem Sách 2 tại ${PAGE}. Với 50 cuốn cho công ty, bạn để lại email để đội hỗ trợ báo giá nhé.` },
  ])("accepts a sensible reply to the 50-copies VI question: $reply", async (draft) => {
    const { model } = scripted(draft)
    const result = await run(input({ question: BULK_VI }), model)
    // needs_person is a real handoff; a partial answer with the form only flags the thread.
    const flag = draft.outcome === "needs_person" ? { needsPerson: true } : { unanswered: true }
    expect(result).toMatchObject({ checks: [], checkRuns: 1, offerEmail: true, ...flag })
    expect(Boolean(result.needsPerson) && Boolean(result.unanswered)).toBe(false)
    expect(result.log.blocked).toBeUndefined()
    expect(result.text).toContain(draft.reply!.slice(0, 20))
  })

  it.each([
    ["I want to order 40 copies for my team", "Our team can help with an order of 40 copies. Leave your email below and they’ll get back to you."],
    ["Mình muốn đặt sỉ Sách 2", "Đội ngũ có thể hỗ trợ đơn đặt sỉ Sách 2. Bạn để lại email bên dưới để được phản hồi nhé."],
  ])("offers the form for a bulk order: %s", async (question, reply) => {
    const { model, seen } = scripted({ action: "ask_contact", reply, outcome: "needs_person", next_step: "offer_contact", offer_email: true })
    const result = await run(input({ question }), model)
    expect(result).toMatchObject({ text: reply, checks: [], offerEmail: true, needsPerson: true })
    expect(seen[0]).toContain("needs_person covers orders or quotes for many copies")
    expect(seen[0]).toContain("email form under your reply")
  })

  it("continues a “có” after the offer instead of asking what the visitor means", async () => {
    const first = await run(input({ question: BULK_VI }), scripted(
      { action: "ask_contact", reply: "Đội hỗ trợ có thể giúp bạn về việc đặt sách số lượng lớn.", outcome: "needs_person", next_step: "offer_contact", offer_email: true },
    ).model)
    const history = replied(BULK_VI, first)
    expect(history[1].offerEmail).toBe(true)

    const again = await run(input({ question: BULK_VI, history }), scripted({ action: "ask_contact", reply: "Bạn để lại email.", offer_email: true }).model)
    expect(again.text).toBe(permissionQuestion.vi)
    expect(again.offerEmail).toBeUndefined()
    history.push(...replied(BULK_VI, again))
    const accepted = scripted({ action: "ask_contact", reply: "Mình hiểu bạn muốn được hỗ trợ về việc này.", outcome: "cannot_answer", next_step: "offer_contact", offer_email: true })
    const result = await run(input({ question: "có", history }), accepted.model)
    expect(result).toMatchObject({ action: "ask_contact", checks: [], offerEmail: true, unanswered: true })
    expect(result.text).not.toBe(safeClarification("vi"))
    expect(accepted.seen[0]).toContain("The visitor accepted")

    // Even when both drafts fail, the linked choice keeps the form.
    const failing = scripted({ action: "answer", reply: "The bulk price is $5 per copy.", cited_ids: [] })
    const recovered = await run(input({ question: "có", history }), failing.model)
    expect(recovered).toMatchObject({ offerEmail: true, unanswered: true, log: { blocked: "checks_failed" } })
    expect(recovered.needsPerson).toBeUndefined()
    expect(recovered.text).toMatch(/hỗ trợ/)
  })

  it("never dead-ends a genuinely unknown question, and keeps answering", async () => {
    const question = "Do you sell umbrellas?"
    // An unknown fact flags the thread. An unknown detail alone does not authorize a form.
    const forgot = scripted({ action: "ask_contact", reply: "I don’t have information about umbrellas.", outcome: "cannot_answer", next_step: "none" })
    const unknown = await run(input({ question }), forgot.model)
    expect(unknown).toMatchObject({ checks: [], unanswered: true })
    expect(unknown.offerEmail).toBeUndefined()
    expect(unknown.needsPerson).toBeUndefined()

    // Contact already on file: no second form, but the owner still sees it.
    const onFile = await run(input({ question, contactOnFile: true }), forgot.model)
    expect(onFile).toMatchObject({ unanswered: true })
    expect(onFile.offerEmail).toBeUndefined()

    // The model reports a referral even though it merely cannot answer.
    const handedOff = scripted({ action: "handoff", reply: "I’ve passed your question to the team.", outcome: "cannot_answer", next_step: "offer_contact", offer_email: true })
    const soft = await run(input({ question }), handedOff.model)
    expect(soft).toMatchObject({ action: "ask_contact", unanswered: true })
    expect(soft.offerEmail).toBeUndefined()
    expect(soft.needsPerson).toBeUndefined()

    const invented = scripted({ action: "answer", reply: "Yes, umbrellas cost $12.", cited_ids: ["price"] })
    for (const [ask, language] of [
      [question, "en"],
      ["Bạn có bán ô che mưa không?", "vi"],
    ] as const) {
      const result = await run(input({ question: ask }), invented.model)
      expect(result).toMatchObject({ action: "ask_contact", text: language === "vi" ? "Mình chưa xác nhận được thông tin này." : "I can’t find that item in the information I have for this site.", unanswered: true, citedIds: [] })
      expect(result.offerEmail).toBeUndefined()
    }
  })

  it.each([
    ["cost cap", { checkDailyCost: async () => ({ ok: false as const }) }, "cost_cap"],
    ["rate limit", { checkLimits: async () => ({ ok: false }) }, "rate_limited"],
  ] as const)("gives a next step without pausing the bot at the %s", async (_name, deps, blocked) => {
    const { model } = scripted({ action: "answer", reply: "unused" })
    const capped = await run(input({ question: "Mình muốn hỏi về hóa đơn" }), model, deps)
    expect(capped).toMatchObject({ action: "ask_contact", text: safeContactOffer("vi"), offerEmail: true, unanswered: true, log: { blocked, unanswered: true } })
    expect(capped.needsPerson).toBeUndefined()
    const noForm = await run(input({ question: "Do you ship abroad?", contactOnFile: true }), model, deps)
    expect(noForm).toMatchObject({ action: "ask_contact", text: "I can’t verify that detail right now.", unanswered: true })
    expect(noForm.offerEmail).toBeUndefined()
    expect(model).not.toHaveBeenCalled()
  })

  it("upgrades an “answered” label on a plain “I don’t know” to cannot_answer", async () => {
    const mislabeled = scripted({ action: "ask_contact", reply: "I don’t have information about gift wrapping.", outcome: "answered", next_step: "none" })
    const result = await run(input({ question: "Do you gift wrap?" }), mislabeled.model)
    expect(result).toMatchObject({ checks: [], unanswered: true })
    expect(result.offerEmail).toBeUndefined()
  })

  it("answers a price question only from a cited source", async () => {
    const sourced = scripted({ action: "answer", reply: "The ebook costs $19.", cited_ids: ["price"], outcome: "answered", next_step: "none" })
    const answered = await run(input({ question: "How much is the ebook?" }), sourced.model)
    expect(answered).toMatchObject({ action: "answer", text: "The ebook costs $19.", citedIds: ["price"], checks: [] })
    expect(answered.needsPerson).toBeUndefined()
    expect(answered.offerEmail).toBeUndefined()

    const uncited = scripted({ action: "answer", reply: "The ebook costs $19.", cited_ids: [], conversational: true })
    const failed = await run(input({ question: "How much is the ebook?" }), uncited.model)
    expect(failed.text).not.toContain("$19")
    expect(failed.unanswered).toBe(true)
    expect(failed.offerEmail).toBeUndefined()
  })

  it.each([
    ["How much is the ebook?", "The ebook costs $24."],
    ["Is the ebook $5?", "Yes, the ebook is $5."],
    ["Does print ship on 20 February?", "Yes, print ships on 20 February 2027."],
  ])("blocks a made-up price or date even when the visitor typed it: %s", async (question, reply) => {
    const { model } = scripted({ action: "answer", reply, cited_ids: ["price"], outcome: "answered", next_step: "none" })
    const result = await run(input({ question }), model)
    expect(result.checks.map(({ check }) => check)).toContain("number_not_in_source")
    expect(result).toMatchObject({ action: "ask_contact", unanswered: true })
    expect(result.offerEmail).toBeUndefined()
    expect(result.text).not.toMatch(/\$5|\$24|20 February/)
  })

  it("still hands a protected topic to a person, in Vietnamese too", async () => {
    const answered = scripted({ action: "answer", reply: "Bạn được hoàn tiền trong 7 ngày.", cited_ids: ["price"] })
    const blocked = await run(input({ question: "Tôi muốn hoàn tiền" }), answered.model)
    expect(blocked.checks.map(({ check }) => check)).toContain("blocked_topic")
    expect(blocked).toMatchObject({ action: "handoff", needsPerson: true })
    expect(blocked.unanswered).toBeUndefined()

    const handed = scripted({ action: "handoff", reply: "Mình đã chuyển yêu cầu hoàn tiền của bạn cho đội hỗ trợ.", outcome: "needs_person", next_step: "handoff" })
    expect(await run(input({ question: "Tôi muốn hoàn tiền" }), handed.model))
      .toMatchObject({ action: "handoff", checks: [], offerEmail: true, needsPerson: true })
  })
})

describe("the safety checks", () => {
  const hits = [{ item: PRICE, score: 8, matched: ["price"] }]
  const names = (draft: Partial<AgentDraft>, question: string, options = {}) =>
    checkDraft({ action: "answer", reply: "", cited_ids: [], confidence: 1, ...draft }, hits, question, options).map(({ check }) => check)

  it("treats prices, percentages, dates, years and times as sensitive, and quantities as not", () => {
    expect(sensitiveNumbers("$19, US$3.99, 20%, 50.000đ, 15 January, 14/01/2027, 2027, 3pm, ngày 23, tháng 2")).toEqual(
      ["19", "399", "20", "50000", "15", "14", "01", "2027", "3", "23", "2"])
    expect(sensitiveNumbers("Với đơn 50 cuốn Sách 2 cho công ty, 40 copies for my team")).toEqual([])
  })

  it("lets a reply repeat the visitor's quantities, from this or an earlier turn", () => {
    expect(names({ reply: "The ebook costs $19. For 40 copies, our team can help.", cited_ids: ["price"] }, "Price for 40 copies?")).toEqual([])
    expect(names({ reply: "The ebook costs $19. For 40 copies, our team can help.", cited_ids: ["price"] }, "Price?")).toContain("number_not_in_source")
    expect(names({ reply: "The ebook costs $19. For 40 copies, our team can help.", cited_ids: ["price"] }, "Price?",
      { history: [{ sender: "visitor", body: "We need 40 copies" }] })).toEqual([])
  })

  it("accepts a process sentence without a fact, but not a promise, channel or link", () => {
    expect(processStatement("Our team can help with bulk orders, leave your email.")).toBe(true)
    expect(processStatement("Đội ngũ có thể hỗ trợ đơn số lượng lớn.")).toBe(true)
    expect(processStatement("Our team can give you a discount.")).toBe(false)
    expect(processStatement("Contact our team on WhatsApp.")).toBe(false)
    expect(processStatement(`Our team can help at ${PAGE}.`)).toBe(false)
    expect(processStatement("The ebook is great.")).toBe(false)
  })

  it("allows an email invitation in the text only when the form is shown", () => {
    const offer = { action: "ask_contact" as const, reply: "Please leave your email here.", outcome: "needs_person" as const, next_step: "offer_contact" as const }
    expect(names(offer, "Bulk order?", { allowContact: true })).toEqual([])
    expect(names(offer, "Bulk order?", { allowContact: false })).toContain("contact_request")
    expect(names(offer, "Bulk order?", { allowContact: false })).toContain("contact_request")
  })

  it("accepts a transfer only when the model hands off or flags a person", () => {
    const reply = "I’ve passed your question to the team."
    expect(names({ action: "ask_contact", reply }, "Do you sell umbrellas?")).toContain("transfer_receipt")
    expect(names({ action: "ask_contact", reply, outcome: "cannot_answer", next_step: "offer_contact" }, "Do you sell umbrellas?")).toContain("transfer_receipt")
    expect(names({ action: "handoff", reply }, "Do you sell umbrellas?")).toContain("transfer_intent")
    expect(names({ action: "handoff", reply, outcome: "needs_person", next_step: "handoff" }, "Do you sell umbrellas?")).toContain("transfer_intent")
  })
})

describe("the reply label", () => {
  const draft = (reply: string, over: Partial<AgentDraft> = {}): AgentDraft =>
    ({ action: "answer", reply, cited_ids: [], confidence: 1, outcome: "answered", next_step: "none", ...over })

  it("upgrades a clear non-answer labelled answered, in English and Vietnamese", () => {
    expect(labelOutcome(draft("I don’t know when the audiobook comes out.")).outcome).toBe("cannot_answer")
    expect(labelOutcome(draft("Mình chưa có thông tin về sách nói. Đội ngũ có thể hỗ trợ bạn.")).outcome).toBe("cannot_answer")
  })

  it("keeps a real answer, a hedged answer and the model's other labels", () => {
    expect(labelOutcome(draft("The ebook costs $19.", { cited_ids: ["price"] })).outcome).toBe("answered")
    expect(labelOutcome(draft("I’m not sure about audio, but the ebook costs $19.")).outcome).toBe("answered")
    expect(labelOutcome(draft("The ebook costs $19. I don’t know about audio.")).outcome).toBe("answered")
    expect(labelOutcome(draft("I don’t know.", { outcome: "partial" })).outcome).toBe("partial")
  })
})

describe("prompt and schema", () => {
  it("uses one schema with outcome and next_step for every agent", () => {
    const schema = REPLY_SCHEMA.schema as { required: string[] }
    expect(schema.required).toEqual(expect.arrayContaining(["outcome", "next_step", "offer_email", "conversational"]))
    const [system] = buildMessages(input({ question: "Hi", alwaysAsk: ["warranty claims"] }), [], [], { allowContact: true })
    expect(system.content).toContain("## Outcome and next step")
    expect(system.content).toContain("warranty claims")
    expect(system.content).toContain("Contact restrictions override")
    expect(system.content).toContain('"next_step":"none|clarify|offer_contact|handoff|link"')
  })
})

describe("saveReply", () => {
  const rpc = vi.fn(() =>
    ({ maybeSingle: async () => ({ data: { id: "reply", sender: "coco", body: "", created_at: "", sources: [] }, error: null }) }))
  const widget = { id: "widget", workspace_id: "workspace", agent_id: "agent" } as SiteWidget
  const save = (over: Partial<TurnResult>) => saveReply({ rpc } as unknown as Client, widget, "thread", "message",
    { action: "ask_contact", text: "x", citedIds: [], retrieved: [], checks: [], log: { blocked: undefined }, ...over } as unknown as TurnResult, "visitor")

  it("pauses the bot only for a real handoff and flags any other non-answer for the owner", async () => {
    await save({ needsPerson: true, offerEmail: true })
    expect(rpc).toHaveBeenLastCalledWith("finish_widget_agent_reply", expect.objectContaining({ p_handoff: true, p_unanswered: false }))
    await save({ action: "handoff" })
    expect(rpc).toHaveBeenLastCalledWith("finish_widget_agent_reply", expect.objectContaining({ p_handoff: true, p_unanswered: false }))
    await save({ unanswered: true, offerEmail: true })
    expect(rpc).toHaveBeenLastCalledWith("finish_widget_agent_reply", expect.objectContaining({ p_handoff: false, p_unanswered: true }))
    await save({ unanswered: true, log: { blocked: "cost_cap" } as TurnResult["log"] })
    expect(rpc).toHaveBeenLastCalledWith("finish_widget_agent_reply", expect.objectContaining({ p_handoff: false, p_unanswered: true, p_note: "cost_cap" }))
    await save({ action: "answer" })
    expect(rpc).toHaveBeenLastCalledWith("finish_widget_agent_reply", expect.objectContaining({ p_handoff: false, p_unanswered: false, p_note: null }))
  })
})
