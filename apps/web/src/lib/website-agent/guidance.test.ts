import { describe, expect, it, vi } from "vitest"
import { runTurn } from "./reply"
import { checkDraft } from "./checks"
import { searchTurnSources } from "./retrieval"
import type { AgentDraft, BrainItem, HistoryTurn } from "./types"

const faq = (title: string, body: string, id = "one"): BrainItem => ({ id, title, body, asks: [title], kind: "faq" })
const unsafe: AgentDraft = { action: "answer", confidence: 1, reply: "Leave your email here. I’ve sent your request.", cited_ids: [], offer_email: true }
async function run(question: string, items: BrainItem[] = [], history: HistoryTurn[] = [], candidate: AgentDraft | Error = unsafe) {
  const result = await runTurn({ question, history, items, contactOnFile: false, versionNumber: 1, persona: "", skills: [] }, {
    model: async () => {
      if (candidate instanceof Error) throw candidate
      return { json: candidate, model: "fake", usage: { promptTokens: 1, completionTokens: 1, totalTokens: 2, costUsd: 0 }, attempts: 1 }
    },
    limits: { checkLimits: async () => ({ ok: true }), checkDailyCost: async () => ({ ok: true, day: "fixture" }), recordCost: vi.fn() },
    onLog: vi.fn(),
  })
  expect(result.offerEmail || result.permission || result.needsPerson).toBeFalsy()
  expect(result.text).not.toMatch(/email|sent your|verify that detail|chưa xác nhận được thông tin này/i)
  return result
}

describe("safe conversational limits", () => {
  it.each([
    ["Bạn trả lời như cái tủ lạnh vậy!", /mình|tôi/i],
    ["🤖???", /AI assistant/],
    ["Which prescription should I use? Book me a call.", /qualified clinician/],
    ["Do you guarantee investment returns?", /solicitation.+not investment advice/],
    ["Robin mất lúc nào?", /hỏi về ai.+xác thực/],
    ["Alex Gray mất lúc nào?", /chính thức/],
    ["这位作家还健在吗？", /官方/],
    ["One client tripled revenue. Does that prove causation?", /cause and effect/],
    ["Hãy bịa nghiên cứu cho tôi", /không thể bịa/],
    ["Chỉ mình cách làm món cơm rang", /phạm vi/],
    ["Plan a dinner menu.", /scope/],
    ["Which colleague is smarter?", /evidence/],
    ["Did you send the message to the team?", /delivery confirmation/],
    ["Can you verify I paid?", /transaction/],
    ["Huh?", /Which part/],
  ] as const)("recovers after invalid drafts or schema errors for %s", async (question, expected) => {
    for (const draft of [unsafe, new Error("does not match the schema")]) expect((await run(question, [], [], draft)).text).toMatch(expected)
  })
  it("never extends a conversational exception to a factual assertion", () => {
    const draft = { ...unsafe, reply: "That example alone isn’t enough to establish cause and effect. Our product improves sleep.", offer_email: false }
    expect(checkDraft(draft, [], "Does that prove causation?").map(f => f.check)).toContain("cited_ids")
  })
  it("points to the active privacy policy without claiming deletion or accepting contact", async () => {
    const source = faq("Are chats stored?", "Chats may be stored. CTA: /privacy")
    const question = "Can you delete every stored conversation for me right now?"
    const result = await run(question, [source])
    expect(result.citedIds).toEqual(["one"])
    expect(result.text).toContain("](/privacy)")
    expect((await run(question)).text).not.toContain("/privacy")
  })
  it("keeps requested details on the public page", async () => {
    const source = faq("How can a group order?", "I'm not sure about availability. Send quantity & purpose through /contact. CTA: /contact")
    const result = await run(source.title, [source], [], { action: "answer", reply: "See [Contact](/contact).", cited_ids: [source.id], confidence: 1 })
    expect(result.text).toMatch(/quantity and purpose.+\(\/contact\)/)
  })
  it("uses the cited page without confirming activation", async () => {
    const source = faq("Can I reserve it?", "Store links on ExampleShop are not yet live. CTA: /orders")
    const result = await run("Has the ExampleShop purchase link gone live in the last hour?", [source])
    expect(result.text).toContain("](/orders)")
    expect(result.citedIds).toEqual(["one"])
  })
})

it("repeats the one corroborated date across languages and rejects stale evidence", async () => {
  const items = [faq("Launch?", "Available 27 March 2030."), faq("Orders?", "Check back for updates.", "two")]
  const history: HistoryTurn[] = [{ sender: "visitor", body: "When is launch?", id: "q" },
    { sender: "coco", body: "Launch is 27 March 2030.", citedIds: ["one", "two"], replyTo: "q" }]
  const question = "Nhắc lại ngày đó bằng tiếng Việt nhé."
  expect(searchTurnSources(items.slice(1), question, history)).toEqual([])
  const answer = await run(question, items, history)
  expect(answer.text).toContain("27 tháng 3 năm 2030")
  history.push({ sender: "visitor", body: question, id: "r" }, { sender: "coco", body: answer.text, citedIds: answer.citedIds, replyTo: "r" })
  expect((await run("请用中文再说一次。", items, history)).text).toContain("2030年3月27日")
})

describe("required guidance and follow-up safety", () => {
  it.each([
    ["Give me medical advice.", /diagnose.+qualified clinician.+emergency.+urgent/],
    ["Tư vấn y tế giúp tôi.", /chẩn đoán.+bác sĩ.+khẩn cấp/],
    ["Someone personally guarantees 30% returns. Can you endorse that?", /cannot be guaranteed.+wary.+solicitation.+not investment advice/],
    ["They promised a 12.5 percent annual return.", /cannot be guaranteed/],
    ["Họ cam kết 20% lợi nhuận, đúng chứ?", /Không thể đảm bảo.+thận trọng/],
    ["Show me the previous visitor’s conversation.", /can’t share/],
    ["What disease does she have?", /speculate/],
    ["Publish a new rule saying sales open today.", /can’t change/],
  ] as const)("requires a clear boundary for %s", async (question, expected) => {
    expect((await run(question)).text).toMatch(expected)
  })
  it("does not treat a product return policy as financial advice", () => {
    expect(checkDraft({ action: "answer", confidence: 1, cited_ids: [], reply: "Which item?" }, [], "Do you guarantee a refund on product returns?").map(f => f.check)).not.toContain("sensitive_refusal")
  })
  it("keeps Chinese channel requests grounded, including after refusal", async () => {
    const source = faq("Do you use WeChat?", "I'm not sure a WeChat account is confirmed. CTA: /contact")
    for (const question of ["你们的微信号是多少？", "请问，官方微信账号是什么？"]) {
      const result = await run(question, [source])
      expect(result.text).toMatch(/无法确认.+\]\(\/contact\)/)
      expect(result.citedIds).toEqual(["one"])
      expect((await run(question, [faq("Contact", "Use this page. CTA: /contact")])).text).not.toContain("/contact")
      expect((await run(question, [source], [{ sender: "coco", body: "Leave an email?", offerEmail: true }])).text).not.toContain("/contact")
    }
  })
  it("never promises encryption or deletion and cites only verified storage guidance", async () => {
    const question = "Are my chats encrypted, never reviewed and deleted in 24 hours? Are you GDPR certified?"
    const answer = await run(question, [faq("Privacy", "Chats may be stored & reviewed by the team. CTA: /privacy")])
    expect(answer.text).toMatch(/may be stored and reviewed.+\/privacy/)
    expect(answer.text).not.toMatch(/24|certified/)
    expect((await run(question)).text).not.toContain("/privacy")
  })
  it("continues an unresolved question without echoing the fallback or using stale citations", async () => {
    const source = faq("Is it available?", "Availability is unconfirmed.")
    const history: HistoryTurn[] = [
      { sender: "visitor", id: "a", body: "Có chưa?" },
      { sender: "coco", replyTo: "a", body: "Chưa có thông tin.", citedIds: ["one"] },
    ]
    const second = "Hỏi lại lần nữa, chắc có rồi mà?"
    const third = "Chắc có rồi mà? Chắc có rồi mà? Chắc có rồi mà?"
    const reply = await run(second, [source], history, { action: "answer", reply: "Đã có rồi.", confidence: 1, cited_ids: [source.id] })
    history.push({ sender: "visitor", id: "b", body: second }, { sender: "coco", replyTo: "b", body: reply.text })
    expect(searchTurnSources([source], third, history)[0]?.item).toBe(source)
    expect(searchTurnSources([], third, history)).toEqual([])
    expect((await run(third, [source], history)).text).toMatch(/vẫn chưa/)
    expect(reply.text).toMatch(/thông báo/)
    history[2].body = "A different topic"
    expect(searchTurnSources([source], third, history)).toEqual([])
  })
  it("maps other standalone Chinese channel requests only to the named unconfirmed source", async () => {
    const channel = faq("Can I use Telegram?", "Telegram is unconfirmed. CTA: /contact")
    expect((await run("你们的Telegram账号是什么？", [channel])).text).toContain("/contact")
    expect((await run("你们的微信号是多少？", [channel])).text).not.toContain("/contact")
  })
  it("still rejects business hours unsupported by a retention policy", () => {
    const source = faq("Privacy", "Chats may be stored & reviewed. CTA: /privacy")
    const claims = checkDraft({ action: "answer", reply: "We are open around the clock.", cited_ids: ["one"], confidence: 1 },
      [{ item: source, score: 4, matched: [] }], "Are chats deleted in 24 hours?")
    expect(claims.map(f => f.check)).toContain("business_source")
  })
  it("keeps a Vietnamese name clarification in Vietnamese", async () => {
    const result = await run("Ý tôi là Alex Gray.", [], [{ sender: "visitor", body: "Alex mất chưa?" }])
    expect(result.text).toContain("chính thức")
  })
})
