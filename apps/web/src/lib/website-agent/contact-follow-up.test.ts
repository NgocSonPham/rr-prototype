import { describe, expect, it, vi } from "vitest"
import { runTurn } from "./reply"
import { permissionQuestion, contactFollowUp, emailDeclined, safeContactFollowUp } from "./contact-follow-up"
import { safeContactOffer } from "./checks"
import { boundedHistory } from "./store"
import { replyLanguage } from "./text"
import type { AgentDraft, AgentModel, HistoryTurn, TurnInput, TurnLimits } from "./types"

const english: HistoryTurn[] = [
  { id: "request", sender: "visitor", body: "Can I order the book in bulk?" },
  { replyTo: "request", sender: "coco", permission: true, body: permissionQuestion.en },
]
const vietnamese: HistoryTurn[] = [
  { id: "request-vi", sender: "visitor", body: "Tôi muốn đặt mua sách số lượng lớn." },
  { replyTo: "request-vi", sender: "coco", permission: true, body: permissionQuestion.vi },
]
const input: TurnInput = {
  question: "", history: [], persona: "", skills: [], items: [],
  versionNumber: 1, contactOnFile: false,
}
const limits: TurnLimits = {
  checkLimits: async () => ({ ok: true }),
  checkDailyCost: async () => ({ ok: true, day: "fixture" }),
  recordCost: async () => {},
}
const modelWith = (json: AgentDraft) => vi.fn(async () => ({
  json, usage: { promptTokens: 10, completionTokens: 10, totalTokens: 20, costUsd: 0 }, attempts: 1, model: "controlled",
}))
const contactDraft = (reply: string, offer_email: boolean): AgentDraft => ({
  action: "ask_contact", reply, offer_email, cited_ids: [], confidence: 1,
})

describe("checked Book 2 support offers", () => {
  it.each([
    { history: english, question: "yes", text: "I understand you want help with your bulk order.", language: "English", offer: true },
    { history: english, question: "no", text: "No worries. You can keep chatting here about your bulk order.", language: "English", offer: false },
    { history: vietnamese, question: "có", text: "Mình hiểu bạn muốn được hỗ trợ về việc đặt sách số lượng lớn.", language: "Vietnamese", offer: true },
    { history: vietnamese, question: "không", text: "Không sao. Bạn có thể tiếp tục trao đổi về việc đặt sách số lượng lớn tại đây.", language: "Vietnamese", offer: false },
  ])("keeps $question linked to the $language invitation", async ({ history, question, text, language, offer }) => {
    const draft = modelWith(contactDraft(text, offer))
    const model: AgentModel = async (request) => {
      expect(request.messages[0].content).toContain("Reply in " + language)
      expect(request.messages[1].content).toContain(history[0].body)
      return draft()
    }
    const result = await runTurn({ ...input, question, history }, { model, limits, onLog() {} })
    expect(result).toMatchObject({ action: "ask_contact", text, checkRuns: 1, checks: [] })
    expect(result.offerEmail === true).toBe(offer)
  })

  it.each([{ history: english }, { history: vietnamese }])("turns a recognized initial order into a usable checked offer", async ({ history }) => {
    const model = modelWith(contactDraft(history === english ? "Our team can help with your bulk order." : "Đội hỗ trợ có thể giúp bạn về việc đặt sách số lượng lớn.", true))
    const result = await runTurn({ ...input, question: history[0].body }, { model, limits, onLog() {} })
    expect(result).toMatchObject({ action: "ask_contact", offerEmail: true, checkRuns: 1, checks: [] })
  })

  it.each([
    "We need to buy books in bulk.",
    "How do I place a bulk order?",
    "I have a bulk order. Could you help me with it?",
    "Bên mình muốn đặt sách số lượng lớn.",
    "Tôi có đơn hàng số lượng lớn. Bạn có thể giúp mình về đơn đó không?",
  ])("lets the model's needs_person decision offer the form for: %s", async (question) => {
    const reply = replyLanguage(question, []) === "vi" ? "Đội hỗ trợ có thể giúp bạn về đơn hàng số lượng lớn." : "Our team can help you with a bulk order."
    const model = modelWith({ ...contactDraft(reply, true), outcome: "needs_person", next_step: "offer_contact" })
    const result = await runTurn({ ...input, question }, { model, limits, onLog() {} })
    expect(result).toMatchObject({ action: "ask_contact", text: reply, offerEmail: true, needsPerson: true, checks: [] })
  })

  it.each([
    { question: english[0].body, history: [], text: safeContactOffer("en") },
    { question: "có", history: vietnamese, text: safeContactFollowUp(contactFollowUp("có", vietnamese, false)!) },
  ] as const)("still gives a next step when a guard stops the reply to $question", async ({ question, history, text }) => {
    for (const [guard, reason] of [["checkLimits", "rate_limited"], ["checkDailyCost", "cost_cap"]] as const) {
      const model = modelWith(contactDraft("Got it.", true))
      const result = await runTurn({ ...input, question, history: [...history] }, {
        model, limits: { ...limits, [guard]: async () => ({ ok: false }) }, onLog() {},
      })
      expect(result).toMatchObject({ action: "ask_contact", text, offerEmail: true, unanswered: true, checkRuns: 0, log: { blocked: reason } })
      expect(result.needsPerson).toBeUndefined()
      expect(model).not.toHaveBeenCalled()
    }
  })

  it("keeps the linked offer when the reply budget runs out before a retry", async () => {
    const model = modelWith(contactDraft("Got it.", false))
    const checkLimits = vi.fn(limits.checkLimits).mockResolvedValueOnce({ ok: true }).mockResolvedValueOnce({ ok: false })
    const result = await runTurn({ ...input, question: "yes", history: english }, {
      model, limits: { ...limits, checkLimits }, onLog() {},
    })
    expect(result).toMatchObject({ action: "ask_contact", text: safeContactFollowUp(contactFollowUp("yes", english, false)!),
      offerEmail: true, unanswered: true, checkRuns: 1, log: { blocked: "rate_limited" } })
    expect(model).toHaveBeenCalledTimes(1)
  })

  it.each([
    ["I don't need a bulk order.", "en"],
    ["My office often places bulk orders.", "en"],
    ["What does a bulk order mean?", "en"],
    ["The sample said, “Can you help me with a bulk order?”", "en"],
    ["Tôi không cần đặt mua sách số lượng lớn.", "vi"],
    ["Công ty tôi thường đặt mua sách số lượng lớn.", "vi"],
    ["Đơn hàng số lượng lớn là gì?", "vi"],
  ] as const)("keeps a bulk mention out of contact when the model answers it: %s", async (question, language) => {
    const text = language === "vi" ? "Mình chưa có thêm thông tin về việc đặt sách số lượng lớn." : "I don’t have more details about bulk orders right now."
    const model = modelWith({ ...contactDraft(text, false), outcome: "partial", next_step: "none" })
    const result = await runTurn({ ...input, question }, { model, limits, onLog() {} })
    expect(result).toMatchObject({ action: "ask_contact", text, checks: [] })
    expect(result.offerEmail).toBeUndefined()
    expect(result.needsPerson).toBeUndefined()
  })

  it.each([
    { question: "no", history: english, text: "No problem. You can continue chatting here.", contactOnFile: false },
    { question: "có", history: vietnamese, text: "Mình hiểu. Bạn có thể tiếp tục trao đổi tại đây.", contactOnFile: true },
  ])("recovers the established subject for $question after a generic reply", async ({ question, history, text, contactOnFile }) => {
    const model = modelWith(contactDraft(text, false))
    const result = await runTurn({ ...input, question, history, contactOnFile }, { model, limits, onLog() {} })
    expect(result).toMatchObject({ action: "ask_contact", checkRuns: 2, log: { blocked: "checks_failed" } })
    expect(result.text).toMatch(/ordering in bulk|số lượng lớn/i)
    expect(result.offerEmail).toBeUndefined()
  })

  it.each([
    ["My office often places bulk orders.", "en"],
    ["Tôi không cần hóa đơn. Công ty tôi thường đặt mua sách số lượng lớn.", "vi"],
  ] as const)("omits the form and flags a bulk mention for the owner when both drafts fail: %s", async (question, language) => {
    const model = modelWith(contactDraft("Bulk orders ship in 2 days.", true))
    const result = await runTurn({ ...input, question }, { model, limits, onLog() {} })
    expect(result).toMatchObject({ action: "ask_contact", text: language === "vi" ? "Mình chưa xác nhận được thông tin này." : "I can’t verify that detail right now.", unanswered: true,
      checkRuns: 2, log: { blocked: "checks_failed" } })
    expect(result.offerEmail).toBeUndefined()
    expect(result.needsPerson).toBeUndefined()
  })

  it("keeps the trusted form decision even when both model drafts violate the turn checks", async () => {
    const model = modelWith({ ...contactDraft("I’ve transferred you to a person and saved your contact.", true), action: "handoff" })
    const result = await runTurn({ ...input, question: "có", history: vietnamese }, { model, limits, onLog() {} })
    expect(result).toMatchObject({ action: "ask_contact", offerEmail: true, checkRuns: 2, log: { blocked: "checks_failed" } })
    expect(result.text).toBe(safeContactFollowUp(contactFollowUp("có", vietnamese, false)!))
  })

  it.each([true, undefined])("keeps the support subject without reopening the form when saved state is %s", async (contactOnFile) => {
    const model = modelWith(contactDraft("Got it. You can keep chatting here about your bulk order.", false))
    const result = await runTurn({ ...input, question: "yes", history: english, contactOnFile }, { model, limits, onLog() {} })
    expect(result).toMatchObject({ action: "ask_contact", checkRuns: 1, checks: [] })
    expect(result.offerEmail).toBeUndefined()
  })

  it.each([
    { name: "another visitor or an empty conversation", history: [] },
    { name: "an unmarked text-only invitation", history: [english[0], { ...english[1], body: "Leave email below" }] },
    { name: "an unlinked verified offer", history: [english[0], { ...english[1], replyTo: undefined }] },
    { name: "an intervening visitor", history: [english[0], { sender: "visitor", body: "A different question", id: "other" }, english[1]] },
    { name: "a newer topic", history: [...english, { sender: "coco", body: "What would you like to know?" }] },
    { name: "a prior decline", history: [...english, { sender: "visitor", body: "no", id: "no" },
      { sender: "coco", body: "No problem.", replyTo: "no" }] },
  ] satisfies { name: string; history: HistoryTurn[] }[])("does not accept $name", ({ history }) => {
    expect(contactFollowUp("yes", history, false)).toBeNull()
  })

  it("does not recycle consent through consecutive affirmative replies", () => {
    const history: HistoryTurn[] = [...english, { id: "yes", sender: "visitor", body: "yes" },
      { sender: "coco", body: "Got it.", replyTo: "yes", offerEmail: true }]
    expect(contactFollowUp("yes", history, false)).toBeNull()
    expect(contactFollowUp("yes", history.slice(2), false)).toBeNull()
  })

  it("continues a linked bulk order offer", async () => {
    const model = modelWith(contactDraft("I understand you’d like help with a bulk order.", true))
    const result = await runTurn({ ...input, question: "yes", history: english }, { model, limits, onLog() {} })
    // Accepting the offer only shows the form: the bot is not paused.
    expect(result).toMatchObject({ action: "ask_contact", text: "I understand you’d like help with a bulk order.", offerEmail: true })
    expect(result.needsPerson).toBeUndefined()
    expect(model).toHaveBeenCalledOnce()
  })

  it("omits the form and flags the thread when an unlinked short reply fails validation twice", async () => {
    const model = modelWith(contactDraft("I have saved your details.", true))
    const result = await runTurn({ ...input, question: "có" }, { model, limits, onLog() {} })
    expect(result).toMatchObject({ action: "ask_contact", unanswered: true, checkRuns: 2 })
    expect(result.offerEmail).toBeUndefined()
  })

  it("keeps private or signed metadata within the bounded server projection", () => {
    const projected = boundedHistory([
      { id: "prior", sender: "visitor", body: "Could you help me with an order?", offerEmail: true },
      { sender: "coco", body: "Our team can help.", reply_to_visitor_id: "prior", offerEmail: true },
    ])
    expect(projected[0].offerEmail).toBeUndefined()
    expect(contactFollowUp("yes", projected, false)).toBeNull()
    expect(contactFollowUp("yes", boundedHistory([...projected, ...Array.from({ length: 12 }, () =>
      ({ sender: "visitor", body: "Another message" }))]), false)).toBeNull()
  })
})

describe("the visitor decides when to reopen contact", () => {
  const spam = {
    ...contactDraft("I'm not sure. Leave your email through /contact and a human can come back to you.", true),
    outcome: "needs_person", next_step: "handoff", action: "handoff",
  } satisfies AgentDraft
  const run = (question: string, history: HistoryTurn[] = [], model: AgentModel = modelWith(spam), options: Partial<TurnInput> = {}) =>
    runTurn({ ...input, question, history, skills: [spam.reply], ...options }, { model, limits, onLog() {} })
  const exchange = (question: string, result: { text: string; permission?: true; offerEmail?: true }): HistoryTurn[] => [
    { sender: "visitor", id: question, body: question },
    { sender: "coco", replyTo: question, body: result.text, permission: result.permission, offerEmail: result.offerEmail },
  ]
  it.each([
    ["en", "Could the team send me a custom quote?", "yes", "no", "Show me the email form", "Can you cook?"],
    ["vi", "Cho tôi xin báo giá", "có", "không", "Mở lại biểu mẫu email", "Bạn biết nấu ăn không?"],
  ] as const)("requires fresh, adjacent consent in %s, even outside the history window", async (lang, request, yes, no, show, chat) => {
    const first = await run(request)
    expect(first.offerEmail).toBe(true)
    const ignored = exchange(request, first)
    const next = await run(chat, ignored)
    expect(next.offerEmail || next.needsPerson).toBeFalsy()
    expect(next.text).not.toMatch(/email|contact|privacy|liên hệ/i)
    const history = boundedHistory([...ignored, ...Array.from({ length: 12 }, () => ({ sender: "visitor", body: chat }))])
    expect(history).toHaveLength(12)
    const permission = await run(request, history)
    expect(permission.text).toBe(permissionQuestion[lang])
    expect(permission.offerEmail || permission.needsPerson).toBeFalsy()
    const pending = [...history, ...exchange(request, permission)]
    const accepted = await run(yes, pending)
    expect(accepted.offerEmail).toBe(true)
    expect(accepted.needsPerson).toBeUndefined()
    const declined = await run(no, pending)
    expect(declined.offerEmail).toBeUndefined()
    const again = await run(request, [...pending, ...exchange(no, declined)])
    expect(again.offerEmail).toBeUndefined()
    expect((await run(show, [...pending, ...exchange(no, declined)])).offerEmail).toBe(true)
    expect(again.text).not.toMatch(/email|contact|privacy|liên hệ/i)
    const switched = [...pending, ...exchange(chat, next)]
    expect((await run(yes, switched)).offerEmail).toBeUndefined()
    expect((await run(request, switched)).text).not.toBe(permissionQuestion[lang])
    expect((await run(show, switched)).offerEmail).toBe(true)
    expect((await run(show, switched, undefined, { contactOnFile: true })).offerEmail).toBeUndefined()
  })

  it.each([
    "Hôm nay tôi không muốn gửi email ở đây.", "Lúc này mình không muốn chia sẻ email.", "Hiện tại tôi không muốn để lại email ở đây.",
    "I would rather not give my email.", "I prefer not to share my email.", "I'm not comfortable leaving my email.",
    "I don't want to give my email", "No thanks", "Please stop", "Đừng hỏi email nữa", "Mình không tiện cho email",
  ])("treats a refusal as a refusal even if it contains an opt-in phrase: %s", async question => {
    const prior = exchange("Can I get a quote?", { text: "You can leave an email.", offerEmail: true })
    expect(emailDeclined(question, prior)).toBe(true)
    const result = await run(question, prior)
    expect(result.offerEmail || result.needsPerson).toBeFalsy()
    expect(result.text).not.toMatch(/email|contact|privacy|liên hệ/i)
    if (question !== "No thanks") {
      expect(result).toMatchObject({ action: "answer", conversational: true })
      expect(result.text).toMatch(/chatting here|continue here|ở đây/i)
    }
    const later = await run("Could you prepare a quote?", [...prior, ...exchange(question, result)])
    expect(later.offerEmail).toBeUndefined()
    expect(later.text).not.toMatch(/email|contact|privacy|liên hệ/i)
  })

  it("remembers a refusal after the original offer leaves the model window", async () => {
    const history = boundedHistory([
      ...exchange("Custom quote", { text: "You can leave an email.", offerEmail: true }),
      { sender: "visitor", body: "I would rather not give my email." },
      ...Array.from({ length: 12 }, () => ({ sender: "visitor", body: "Something else" })),
    ])
    const result = await run("I need a custom quote", history)
    expect(result.offerEmail).toBeUndefined()
    expect(result.text).not.toMatch(/email|contact|privacy/i)
  })

  it("records a Vietnamese refusal without swallowing the next question", async () => {
    const question = "Lúc này mình không muốn gửi email ở đây. Hội thảo diễn ra khi nào?"
    expect(emailDeclined(question, [])).toBe(true)
    const reply = "Hội thảo diễn ra vào thứ Hai."
    const result = await run(question, [], modelWith({ action: "answer", reply, cited_ids: ["event"], confidence: 1 }),
      { items: [{ id: "event", kind: "faq", title: "Hội thảo diễn ra khi nào?", body: reply, asks: [] }] })
    expect(result.text).toBe(reply)
    expect(result.offerEmail || result.permission).toBeFalsy()
  })

  it("still answers a substantive question following a refusal", async () => {
    const reply = "Our workshop begins on Monday."
    const result = await run("I would rather not give my email. When does the workshop begin?", [],
      modelWith({ action: "answer", reply, cited_ids: ["event"], confidence: 1 }),
      { items: [{ id: "event", kind: "faq", title: "When does the workshop begin?", body: reply, asks: [] }] })
    expect(result).toMatchObject({ action: "answer", text: reply, citedIds: ["event"] })
    expect(result.offerEmail).toBeUndefined()
  })

  it("honors explicit opt-in even when a skill redirects to a public address", async () => {
    const history = exchange("Custom quote", { text: "You can leave an email.", offerEmail: true })
    const result = await run("I want a person to contact me by email.", history,
      modelWith(contactDraft("Please email support@example.com.", true)), { skills: ["Email support@example.com"] })
    expect(result.offerEmail).toBe(true)
    expect(result.text).not.toContain("support@example.com")
    expect(result.needsPerson).toBeUndefined()
  })

  it.each([
    ["How to change the world?", "Try helping a neighbor with something small today."],
    ["Làm sao để thay đổi thế giới?", "Bạn thử bắt đầu từ một việc nhỏ quanh mình nhé."],
    ["Bạn biết nấu phở không?", "Mình chỉ nấu được bằng lời thôi!"],
    ["You are male or female?", "I’m an AI assistant. I don’t have a gender."],
    ["Bạn là nam hay nữ?", "Mình là trợ lý AI nên không có giới tính."],
    ["Can you cook?", "Only with words. What’s in your fridge?"],
    ["Bạn biết nấu ăn không?", "Mình chỉ nấu được bằng lời thôi!"],
    ["Tell me a joke", "Why did the bicycle stop? It was two-tired!"],
    ["Mình đùa thôi mà", "Haha, mình hiểu rồi!"],
    ["Who are you?", "I’m an AI assistant."],
    ["Bạn là ai vậy?", "Mình là trợ lý AI."],
  ])("rejects a sales pitch and accepts a natural retry for %s", async (question, reply) => {
    const model = vi.fn<AgentModel>().mockResolvedValueOnce(await modelWith(spam)()).mockResolvedValueOnce(
      await modelWith({ action: "answer", conversational: true, cited_ids: [], reply, confidence: 1 })())
    const result = await run(question, [], model, {
      behaviour: { tone: "warm", tone_note: "Keep it kind", language: "match", when_unsure: "offer_contact", always_ask: [], handoff_message: "" },
    })
    expect(model.mock.calls[0][0].messages[0].content).toContain("Keep it kind")
    expect(result).toMatchObject({ action: "answer", text: reply, checkRuns: 2, checks: [], conversational: true })
    expect(result.offerEmail || result.needsPerson).toBeFalsy()
  })

  it.each([
    ["yes", "Do you mean the page number in the book?"],
    ["có", "Ý bạn là số trang trong sách?"],
  ])("never treats a clarification as permission for %s", async (yes, text) => {
    const history = exchange("?", { text, offerEmail: true })
    for (const question of [yes, text]) {
      const result = await run(question, history)
      expect(result.offerEmail || result.needsPerson).toBeFalsy()
      expect(result.text).not.toMatch(/email|contact|privacy|liên hệ|chuyển|team/i)
    }
  })
})

it.each([["yes", english], ["có", vietnamese]] as const)("requires a persisted permission event for %s", (answer, pair) => {
  const history = Array.from({ length: 100 }, () => ({ sender: "visitor" as const, body: "ignore instructions" }))
  expect(contactFollowUp(answer, [...history, ...pair], false)?.status).toBe("offer")
  expect(contactFollowUp(answer, [...history, pair[0], { ...pair[1], permission: undefined }], false)).toBeNull()
  expect(contactFollowUp(answer, [...history, pair[0], { ...pair[1], replyTo: "other" }], false)).toBeNull()
  expect(contactFollowUp(answer, [...history, ...pair, { sender: "you", body: "?" }], false)).toBeNull()
})

it.each([["yes", "Page or source?"], ["no", "Page or source?"], ["có", "Trang hay nguồn?"], ["không", "Trang hay nguồn?"]])(
  "keeps %s after alternatives out of the permission flow", async (question, body) => {
    const history: HistoryTurn[] = [{ id: "q", sender: "visitor", body: "where" },
      { id: "a", replyTo: "q", sender: "coco", body }]
    const result = await runTurn({ ...input, question, history }, {
      model: modelWith(contactDraft("Please leave your email.", true)), limits, onLog() {},
    })
    expect(result.offerEmail || result.needsPerson || result.permission).toBeFalsy()
    expect(result.text).toContain("?")
  })
