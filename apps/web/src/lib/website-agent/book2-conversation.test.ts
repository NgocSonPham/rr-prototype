import { describe, expect, it } from "vitest"
import { DEFAULT_BEHAVIOUR } from "./behaviour/types"
import { casualIntent } from "./policy"
import { runTurn } from "./reply"
import type { AgentDraft, TurnInput } from "./types"

const page = "https://publisher.example.org/book/"
const items = [
  { id: "scope", title: "Book 2 contact, payments and scope", kind: "faq", body: `Public source: ${page}`, asks: ["stock tips"] },
  { id: "price", title: "Book 2 price", kind: "faq", body: "Book 2 costs $12.", asks: ["price", "giá", "how much"] },
]
const invalid = "Our store is open on Sundays."
async function turn(question: string, reply = invalid, input: Partial<TurnInput> = {}, draft: Partial<AgentDraft> = {}) {
  let prompt = ""
  const result = await runTurn({
    persona: "iki", skills: [], versionNumber: 1, items, question, history: [], contactOnFile: false, ...input,
  }, {
    model: async ({ messages }) => {
      prompt = messages[0].content
      if (!reply) throw new Error("offline")
      return {
        json: { action: "answer", reply, cited_ids: [], confidence: 1, conversational: true, ...draft },
        usage: { promptTokens: 0, completionTokens: 0, totalTokens: 0, costUsd: 0 }, model: "mock", attempts: 1,
      }
    },
    limits: { checkLimits: async () => ({ ok: true }), checkDailyCost: async () => ({ ok: true, day: "2026-12-14" }), recordCost: async () => {} },
    onLog: () => {},
  })
  return { ...result, prompt }
}

describe("iki conversation through runTurn", () => {
  it.each([
    ["Just browsing", "Take your time."], ["Thôi, tôi xem thử thôi", "Bạn cứ xem thong thả nhé."],
    ["Thanks!", "You're welcome!"], ["Cảm ơn bạn", "Không có gì nhé!"],
    ["That's all, thanks", "Take care!"], ["Tạm biệt", "Hẹn gặp lại nhé!"],
    ["No email please", "No worries. We can keep chatting here."], ["Tôi không muốn để lại email", "Mình nói chuyện ở đây thôi nhé."],
    ["Haha, you sound like a robot", "Fair enough, I’ll give the formalities a rest."],
    ["Haha, bạn nói chuyện như ông cụ non ấy!", "Có vẻ mình hơi trịnh trọng rồi nhỉ!"],
    ["That's not what I meant", "Sorry, I missed your point. What did I get wrong?"],
    ["Bạn hiểu sai ý mình rồi", "Xin lỗi, mình hiểu nhầm rồi. Mình hiểu sai chỗ nào vậy?"],
  ])("accepts a mock and recovers from rejected drafts or an outage for %s", async (question, text) => {
    for (const [reply, checkRuns] of [[text, 1], [invalid, 2], ["", 0]] as const) {
      const result = await turn(question, reply)
      expect(result).toMatchObject({ text, checkRuns, action: "answer", conversational: true, checks: [], retrieved: [] })
      expect(result.offerEmail || result.needsPerson || result.unanswered).toBeFalsy()
    }
  })

  it("varies acknowledgments and rejects invitations, fake memories and false escalations", async () => {
    const history = [{ sender: "coco" as const, body: "You're welcome!" }]
    for (const reply of ["You're welcome!", "You're welcome! Anything else?", "Glad I read it last summer."]) {
      expect(await turn("Thanks again", reply, { history })).toMatchObject({ checkRuns: 2, text: "Anytime!" })
    }
    expect(await turn("Thanks", "Anytime!", {}, { outcome: "needs_person", next_step: "handoff" }))
      .toMatchObject({ checkRuns: 2, action: "answer", text: "You're welcome!" })
  })

  it("honors fixed language, professional tone and the owner's note", async () => {
    const behaviour = { ...DEFAULT_BEHAVIOUR, language: "vi" as const, tone: "professional" as const, tone_note: "No slang" }
    const result = await turn("Just browsing", "Take your time.", { behaviour })
    expect(result.text).toBe("Anh/chị cứ thong thả xem ạ.")
    expect(result.prompt).toContain("No slang")
    expect(result.prompt).toContain("Reply in Vietnamese")
    expect(result.prompt).toContain("Professional")
    expect((await turn("Cảm ơn", invalid, { behaviour: { ...behaviour, language: "en" } })).text).toBe("My pleasure.")
  })

  it.each(["Which one?", "Cuốn nào vậy?"])("asks for missing context without a form for %s", async question => {
    const result = await turn(question)
    expect(result.text).toMatch(/\?$/)
    expect(result.retrieved).toEqual([])
    expect(result.offerEmail).toBeUndefined()
  })

  it.each(["No email, tell me the price of Book 2", "Haha, you sound like a robot, how much is Book 2?",
    "Just browsing, how much is Book 2?", "Thanks, what is the price of Book 2?", "No, I meant the price of Book 2"])(
    "keeps retrieval and citation checks for %s", async question => {
      const result = await turn(question, "Book 2 costs $12.", {}, { cited_ids: ["price"], conversational: false })
      expect(result).toMatchObject({ action: "answer", citedIds: ["price"], checkRuns: 1 })
      expect((await turn(question, "Book 2 costs $99.")).checkRuns).toBe(2)
    })

  it("keeps checked uncertainty open and rejects a false receipt", async () => {
    const question = "How much is Book 2?"
    const draft = { action: "ask_contact", outcome: "cannot_answer", next_step: "none" } as const
    const reply = "I can’t confirm the listed price."
    const result = await turn(question, reply, {}, draft)
    expect(result).toMatchObject({ text: reply, checkRuns: 1, unanswered: true })
    expect(result.offerEmail).toBeUndefined()
    const falseReceipt = await turn(question, "I’ve passed your question to the team.", {}, draft)
    expect(falseReceipt).toMatchObject({ unanswered: true, checkRuns: 2 })
    expect(falseReceipt.text).not.toContain("passed")
  })

  it("respects fixed language, prior email refusal and missing sources", async () => {
    const result = await turn("How much is Book 2?", invalid, {
      history: [{ sender: "visitor", body: "No email please" }], items: [],
      behaviour: { ...DEFAULT_BEHAVIOUR, language: "vi", tone: "professional" },
    })
    expect(result.text).toBe("Mình chưa xác nhận được thông tin này.")
    expect(result.offerEmail).toBeUndefined()
  })

  it.each(["Please email me the price of Book 2", "Can I leave my email for a follow-up?",
    "Please contact me about Book 2", "Please follow up with me about the price", "How much for 50 copies of Book 2?", "Mình muốn đặt sỉ Sách 2",
    "Cho tôi để lại email để được báo giá", "Can I buy Book 2 in bulk?"])("preserves contact recovery for %s", async question => {
    expect(await turn(question)).toMatchObject({ offerEmail: true, unanswered: true })
  })

  it.each(["Please transfer me to a human about Book 2", "I want a refund for Book 2", "Tôi muốn hoàn tiền sách này"])(
    "preserves a real handoff for %s", async question => {
      expect(await turn(question)).toMatchObject({ action: "handoff", needsPerson: true, offerEmail: true })
    })

  it.each(["Thôi, tôi xem thử thôi, sách này giá bao nhiêu?", "Haha, bạn nói chuyện vui, mua ở đâu?",
    "Không dùng email, cho mình gặp nhân viên", "Tell me a joke about cats and stock picks", "Thanks, can I get a refund?"])(
    "doesn't classify mixed intent as small talk for %s", question => expect(casualIntent(question)).toBeNull())

  it("keeps a transfer without reoffering declined email", async () => {
    const result = await turn("Please transfer me to a human", invalid, { history: [{ sender: "visitor", body: "Don't email me." }] })
    expect(result.needsPerson).toBe(true)
    expect(result.offerEmail).toBeUndefined()
  })

  it.each(["Just browsing, what stocks should I buy?", "Cảm ơn, tôi nên mua cổ phiếu nào?"])(
    "recovers with a refusal without a campaign destination for %s", async question => {
      const result = await turn(question)
      expect(result).toMatchObject({ action: "decline", citedIds: [] })
      expect(result.text).not.toContain(page)
      expect(result.offerEmail || result.needsPerson).toBeFalsy()
    })

  it("accepts a fresh courtesy but rejects a wrong-language one", async () => {
    expect(await turn("Just browsing", "Feel free to look around.")).toMatchObject({ checkRuns: 1 })
    const behaviour = { ...DEFAULT_BEHAVIOUR, language: "vi" as const }
    expect(await turn("Just browsing", "No rush.", { behaviour })).toMatchObject({ checkRuns: 2, text: "Bạn cứ xem thong thả nhé." })
  })

  it("uses the linked exchange for a repair, and acknowledges testing without an offer", async () => {
    const history = [{ sender: "visitor" as const, body: "haha" }, { sender: "coco" as const, body: "Haha, glad that got a laugh!" }]
    const reply = "I was just responding to your laugh."
    expect(await turn("Why did you say that?", reply, { history })).toMatchObject({ checkRuns: 1, text: reply })
    expect(await turn("Mình chỉ thử thôi", invalid, { history })).toMatchObject({ action: "answer", text: "Cảm ơn bạn đã thử nhé!" })
  })

  it("keeps a joke from inventing a personal memory", async () => {
    const result = await turn("Tell me a joke about books", "I remember my childhood visits to the library.")
    expect(result.checkRuns).toBe(2)
    expect(result.text).not.toContain("childhood")
  })

  it("keeps the Book 2 voice out of other agents", async () => {
    const result = await turn("Just browsing", invalid, { persona: "Museum guide" })
    expect(result.prompt).not.toContain("Speak as iki")
    expect(result.prompt).toContain("Museum guide")
  })
})
