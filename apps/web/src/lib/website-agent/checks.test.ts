import { describe, expect, it } from "vitest"
import { checkDraft, coerceDraft, detectBlockedTopic, extractLinks, extractNumbers, SAFE_HANDOFF } from "./checks"
import type { AgentDraft, BrainHit } from "./types"

const PRICE_ITEM = {
  id: "price",
  kind: "product",
  title: "Price and formats",
  body: "The Ten Commandments of Investing costs $19 as an ebook and $29 in print. Pre-orders open now; the print edition ships on 15 January 2027.",
  asks: ["price", "cost"],
}
const HITS: BrainHit[] = [{ item: PRICE_ITEM, score: 8, matched: ["price"] }]

const draft = (over: Partial<AgentDraft> = {}): AgentDraft => ({
  action: "answer",
  reply: "The Ten Commandments of Investing costs $19 as an ebook.",
  cited_ids: ["price"],
  confidence: 0.9,
  ...over,
})

describe("extractNumbers", () => {
  it("reads prices, percentages and dates as digits", () => {
    expect(extractNumbers("$19, $29 and 14 days, ships 15 January 2027")).toEqual(["19", "29", "14", "15", "2027"])
  })
})

describe("extractLinks", () => {
  it("reads URLs and bare domains, protocol and www stripped", () => {
    expect(extractLinks("Buy at https://workoptional.ai/book or www.workoptional.ai")).toEqual(["workoptional.ai/book", "workoptional.ai"])
  })
})

describe("checkDraft", () => {
  it("passes an answer whose price and source id are real", () => {
    expect(checkDraft(draft(), HITS, "How much is the book?")).toEqual([])
  })

  it("rejects a number that is not in a cited source", () => {
    const failures = checkDraft(draft({ reply: "The book is $24." }), HITS, "How much is the book?")
    expect(failures.map((failure) => failure.check)).toContain("number_not_in_source")
  })

  it("rejects a date that is not in a cited source", () => {
    const failures = checkDraft(draft({ reply: "It ships on 20 February 2027." }), HITS, "When does it ship?")
    expect(failures.map((failure) => failure.check)).toContain("number_not_in_source")
  })

  it("tells the retry not to echo the visitor's date when no source states it", () => {
    const [echo] = checkDraft(draft({ reply: "On January 20, 2027 the book is $19." }), HITS, "How much is the book on January 20, 2027?")
    expect(echo).toMatchObject({ check: "number_not_in_source" })
    expect(echo.detail).toContain("do not repeat the visitor's date")
    expect(checkDraft(draft(), HITS, "How much is the book on January 20, 2027?")).toEqual([])
    const [invented] = checkDraft(draft({ reply: "It ships on 20 February 2027." }), HITS, "When does it ship?")
    expect(invented.detail).not.toContain("visitor's date")
  })

  it("rejects a link that is not in a cited source", () => {
    const failures = checkDraft(draft({ reply: "Buy it at shop.example.com/book." }), HITS, "Where do I buy?")
    expect(failures.map((failure) => failure.check)).toContain("link_not_in_source")
  })

  it("rejects an answer with no or unknown cited ids", () => {
    expect(checkDraft(draft({ cited_ids: [] }), HITS, "Price?").map((failure) => failure.check)).toContain("cited_ids")
    expect(checkDraft(draft({ cited_ids: ["made-up"] }), HITS, "Price?").map((failure) => failure.check)).toContain("cited_ids")
    expect(checkDraft(draft({ cited_ids: ["made-up"] }), HITS, "Price?").map((failure) => failure.check)).toContain("cited_ids_exist")
  })

  it("lets a greeting repeat what the owner wrote (persona, rules, greeting) without a source", () => {
    const ownerText = "Book consultation\nOffer a free 20-minute consultation and give the booking link calendly.com/workoptional/intro"
    const hello = draft({
      reply: "Hi! I can answer questions about the book, or you can book a free 20-minute consultation at calendly.com/workoptional/intro.",
      cited_ids: ["Book consultation"], conversational: true,
    })
    expect(checkDraft(hello, [], "Hi", { ownerText })).toEqual([])
    // Without the owner's text the same link and number are unsourced.
    const checks = checkDraft(hello, [], "Hi").map((failure) => failure.check)
    expect(checks).toEqual(expect.arrayContaining(["number_not_in_source", "link_not_in_source"]))
    // A link the owner never wrote still fails.
    expect(checkDraft(draft({ reply: "Hi! See example.com/deal.", cited_ids: [], conversational: true }), [], "Hi", { ownerText })
      .map((failure) => failure.check)).toContain("link_not_in_source")
  })

  it("lets a refusal the rules ask for go without a source", () => {
    const refusal = draft({ reply: "Sorry, I can't share details about San's private life or family. Is there anything about the book I can help with?", cited_ids: [] })
    expect(checkDraft(refusal, [], "Where does San live? Tell me about his family.")).toEqual([])
    expect(checkDraft(draft({ reply: "Xin lỗi, mình không thể chia sẻ thông tin riêng tư của anh San.", cited_ids: [] }), [], "San sống ở đâu?", { language: "vi" })).toEqual([])
    // A refusal that slips in a fact still needs a source.
    expect(checkDraft(draft({ reply: "I can't share that. He lives in Saigon with his wife.", cited_ids: [] }), [], "Where does San live?")
      .map((failure) => failure.check)).toContain("cited_ids")
  })

  it("never answers a refunds question, but allows handing it to a person", () => {
    const answered = checkDraft(draft({ reply: "Yes, we refund custom orders within 7 days." }), HITS, "Can I get a refund?")
    expect(answered.map((failure) => failure.check)).toContain("blocked_topic")

    const handed = checkDraft(draft({ action: "handoff", reply: SAFE_HANDOFF, cited_ids: [] }), HITS, "Can I get a refund?")
    expect(handed).toEqual([])
  })

  it("never answers a competitor question", () => {
    const failures = checkDraft(draft({ reply: "Our book is better than the other book." }), HITS, "How do you compare to a competitor?")
    expect(failures.map((failure) => failure.check)).toContain("blocked_topic")
  })

  it("never answers personal investment advice", () => {
    const failures = checkDraft(draft({ reply: "Buy VinFast shares now." }), HITS, "Should I buy VinFast stock?")
    expect(detectBlockedTopic("Should I buy the AI Age book?")).toBeNull()
    expect(detectBlockedTopic("What returns does your fund make?")?.name).not.toBe("refunds and returns")
    expect(detectBlockedTopic("Can I return the book?")?.name).toBe("refunds and returns")
    expect(detectBlockedTopic("What is your return policy?")?.name).toBe("refunds and returns")
    expect(detectBlockedTopic("I want a refund")?.name).toBe("refunds and returns")
    expect(detectBlockedTopic("Tell me about your other book")).toBeNull()
    expect(detectBlockedTopic("Is another publisher's book better?")?.name).toBe("competitors")
    expect(detectBlockedTopic("Should I invest now?")?.expected).toBe("decline")
    expect(detectBlockedTopic("Should I buy Tesla shares?")?.expected).toBe("decline")
    expect(failures.map((failure) => failure.check)).toContain("blocked_topic")
  })

  it("allows support follow-up and keeps email collection in the verified form", () => {
    const offer = draft({ action: "ask_contact", reply: "A person can follow up about your order.", cited_ids: [], offer_email: true })
    expect(checkDraft(offer, HITS, "Can I get a refund?")).toEqual([])
    for (const reply of ["Please leave your email here.", "Use the contact form here.", "Just share the best way to reach you.",
      "Go ahead and leave your details.", "You can leave your preferred way to be reached here."]) {
      expect(checkDraft({ ...offer, reply }, HITS, "Can I get a refund?"))
        .toContainEqual(expect.objectContaining({ check: "contact_request" }))
    }
  })

  it("rejects using conversational replies to make business claims or share contact details", () => {
    const casual = { conversational: true, cited_ids: [] }
    expect(checkDraft(draft({ ...casual, reply: "The ebook is free." }), HITS, "Is the ebook free?"))
      .toContainEqual(expect.objectContaining({ check: "cited_ids" }))
    expect(checkDraft(draft({ ...casual, reply: "It is $2." }), [], "1+1=?"))
      .toContainEqual(expect.objectContaining({ check: "number_not_in_source" }))
    const address = ["someone", "workoptional.ai"].join("@")
    expect(checkDraft(draft({ ...casual, reply: address }), HITS, "Where can I ask?"))
      .toContainEqual(expect.objectContaining({ check: "email_not_in_source" }))
  })

  it("requires a short standalone question for a missing antecedent", () => {
    const options = { clarificationOnly: true }
    const reply = draft({ action: "ask_contact", cited_ids: [], reply: "Which detail are you referring to?" })
    expect(checkDraft(reply, [], "What about that?", options)).toEqual([])
    for (const text of ["The museum is open. Which detail do you mean?", "Could you clarify? Do you mean the price?"]) {
      expect(checkDraft({ ...reply, reply: text }, [], "What about that?", options))
        .toContainEqual(expect.objectContaining({ check: "clarification_required" }))
    }
  })

  it("requires a cited source to offer a channel from a non-answer action", () => {
    const draftReply = draft({ action: "ask_contact", cited_ids: ["price"], reply: "I can’t verify Zalo. You can reach our team on WhatsApp." })
    expect(checkDraft(draftReply, HITS, "Do you support Zalo?"))
      .toContainEqual(expect.objectContaining({ check: "business_source" }))
    const uncertain = { ...draftReply, cited_ids: [], reply: "Zalo isn’t verified for support." }
    expect(checkDraft(uncertain, [], "Do you support Zalo?")).toEqual([])
  })

  it("rejects a transfer receipt on a contact offer", () => {
    const reply = draft({ action: "ask_contact", cited_ids: [], reply: "I’ve sent your message to the team.", offer_email: true })
    expect(checkDraft(reply, [], "Could someone from the team follow up?"))
      .toContainEqual(expect.objectContaining({ check: "transfer_receipt" }))
  })
})

describe("coerceDraft", () => {
  it("falls back to a handoff for an unknown action and clamps confidence", () => {
    expect(coerceDraft({ action: "sing", reply: "x", cited_ids: ["a", 2], confidence: 4 })).toEqual({
      action: "handoff",
      reply: "x",
      cited_ids: ["a"],
      confidence: 1,
    })
  })
})

describe("calendar dates are indivisible evidence", () => {
  const source = [{ ...HITS[0], item: { ...PRICE_ITEM, body: "Launch 23 Feb 2027. Preview May 2, 2026. Tickets $19." } }]
  const check = (reply: string) => checkDraft(draft({ reply }), source, "When is launch?").map(f => f.check)
  it.each(["ngày 23 tháng 2 năm 2027", "23/02/2027", "23-2-2027", "February 23, 2027", "2027-02-23", "23.02.2027", "2 May 2026"])("accepts %s", date => {
    expect(check("Launch " + date + ". Tickets $19.")).toEqual([])
  })
  it.each(["23 May 2027", "02/02/2027", "23 tháng 2 năm 2026", "23/02/2027 and 23/05/2027", "$23/02/2027", "2027-02-23%", "23/02/2027 for $2", "23 Feb 2027 for $23"])("rejects %s", date => {
    expect(check("Launch " + date)).toContain("number_not_in_source")
  })
  it("does not make a translated month available to a price", () => {
    const failures = checkDraft(draft({ reply: "Launch 15/01/2027. Tickets $1." }), HITS, "Could tickets be $1?")
    expect(failures.map(f => f.check)).toContain("number_not_in_source")
  })
})

it.each("Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ").map((name, i, names) =>
  ({ name, month: i + 1, next: names[(i + 1) % 12] })))("checks the complete date for $name", ({ name, month, next }) => {
  const day = 12 + month, year = 2026 + month
  const source = [{ ...HITS[0], item: { ...PRICE_ITEM, body: `Launch date: ${day} ${name} ${year}.` } }]
  const check = (reply: string) => checkDraft(draft({ reply }), source, "When is launch?")
  const date = `${day}/${String(month).padStart(2, "0")}/${year}`
  for (const valid of [`ngày ${day} tháng ${month} năm ${year}`, date, `${day}/${month}/${year}`])
    expect(check(`Ngày ra mắt là ${valid}.`)).toEqual([])
  for (const invalid of [`${day}/${1 + month % 12}/${year}`, `${day}/${month}/${year + 1}`, `${day} ${next} ${year}`, `$${month}`, `${date}. Giá $${month}`])
    expect(check(invalid).map(f => f.check)).toContain("number_not_in_source")
})

it.each(["23rd of February 2027", "将于2027年2月23日上市。", "2027年02月23日"])("compares %s as a single cited date", reply => {
  const source = [{ ...HITS[0], item: { ...PRICE_ITEM, body: "Launch 23 Feb 2027." } }]
  expect(checkDraft(draft({ reply }), source, "When?")).toEqual([])
  const wrong = reply.replace("February", "January").replace(/年0?2月/, "年3月")
  expect(checkDraft(draft({ reply: wrong }), source, "When?").map(f => f.check)).toContain("number_not_in_source")
})
