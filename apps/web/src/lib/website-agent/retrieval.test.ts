import { describe, expect, it } from "vitest"
import { refersToHistory, searchBrain, searchTurnSources } from "./retrieval"
import { unaccent } from "./text"
import type { BrainItem } from "./types"

const PRICE: BrainItem = {
  id: "price",
  kind: "product",
  title: "Price and formats",
  body: "The Ten Commandments of Investing costs $19 as an ebook and $29 in print. Pre-orders open now; the print edition ships on 15 January 2027.",
  asks: ["price", "cost", "formats", "ebook", "print", "pre-order", "shipping"],
}
const BOOK: BrainItem = {
  id: "book",
  kind: "faq",
  title: "What the book covers",
  body: "The Ten Commandments of Investing is a short, practical guide to risk, diversification, fees, patience and avoiding common mistakes.",
  asks: ["book", "contents", "topics", "covers", "chapters"],
}
const REFUND: BrainItem = {
  id: "refund",
  kind: "policy",
  title: "Refund policy",
  body: "Ebook buyers can ask for a full refund within 14 days. Print copies can be returned unopened within 30 days.",
  asks: ["refund", "return", "money back", "cancel"],
}
const ACCENTED: BrainItem = {
  id: "doi-tra",
  kind: "policy",
  title: "Đổi trả",
  body: "Hỗ trợ đổi trả trong 7 ngày nếu lỗi do sản xuất.",
  asks: ["doi tra"],
}
const PAY: BrainItem = {
  id: "pay",
  kind: "faq",
  title: "How do I pay?",
  body: "Pay $19 for the ebook by card at checkout on workoptional.ai/book.",
  asks: ["payment", "pay", "card", "checkout", "currency", "usd"],
}
const BUY: BrainItem = {
  id: "buy",
  kind: "faq",
  title: "Where to buy",
  body: "Buy the book at workoptional.ai/book.",
  asks: ["buy", "checkout", "where", "link"],
}
const ITEMS = [PRICE, BOOK, REFUND, ACCENTED]
describe("searchBrain", () => {
  it("finds the price item for a price question (asks weighted, how much → price/cost)", () => {
    const hits = searchBrain(ITEMS, "How much is the book?")
    expect(hits[0]?.item.id).toBe("price")
    expect(hits.some((hit) => hit.item.id === "price")).toBe(true)
  })

  it("finds the refund item for a refund question", () => {
    expect(searchBrain(ITEMS, "Can I get a refund?")[0]?.item.id).toBe("refund")
  })

  it("returns nothing when the brain has no source for the question", () => {
    expect(searchBrain(ITEMS, "Do you sell umbrellas in Hanoi?")).toEqual([])
  })

  it("matches accents and accent-free text the same way", () => {
    expect(unaccent("Đổi trả")).toBe("doi tra")
    expect(searchBrain([ACCENTED], "doi tra")[0]?.item.id).toBe("doi-tra")
    expect(searchBrain([ACCENTED], "Đổi trả")[0]?.item.id).toBe("doi-tra")
  })

  it("weights an asks match above a body match and drops a body-only match", () => {
    const asksItem: BrainItem = { id: "asks", kind: "faq", title: "Newsletter", body: "We send a daily letter.", asks: ["newsletter"] }
    const bodyItem: BrainItem = { id: "body", kind: "fact", title: "About us", body: "Our newsletter mentions the book.", asks: [] }
    const hits = searchBrain([bodyItem, asksItem], "newsletter")
    // The asks match (4) qualifies; the body-only match (1) stays under the threshold.
    expect(hits.map((hit) => hit.item.id)).toEqual(["asks"])
  })

  it("maps Vietnamese pricing, shipping, refund and payment questions to the same vocabulary", () => {
    // The widget greets in Vietnamese, so these are first-class queries. Accent-free
    // forms of: giá bao nhiêu / bao nhiêu tiền, phí ship, giao hàng, đổi trả /
    // hoàn tiền, thanh toán, mua ở đâu.
    for (const question of ["Giá bao nhiêu?", "Bao nhiêu tiền?", "Phí ship bao nhiêu?", "Giao hàng thế nào?"]) {
      expect(searchBrain(ITEMS, question).some((hit) => hit.item.id === "price"), question).toBe(true)
    }
    for (const question of ["Tôi muốn đổi trả", "Hoàn tiền được không?"]) {
      expect(searchBrain(ITEMS, question).some((hit) => hit.item.id === "refund"), question).toBe(true)
    }
    expect(searchBrain([PAY, ...ITEMS], "Thanh toán thế nào?").some((hit) => hit.item.id === "pay")).toBe(true)
    expect(searchBrain([BUY, ...ITEMS], "Mua ở đâu?").some((hit) => hit.item.id === "buy")).toBe(true)
  })

  it("carries the last visitor turn into the query for a follow-up", () => {
    const history = [{ sender: "visitor" as const, body: "I want to buy the ebook" }, { sender: "coco" as const, body: "Sure — here are the formats." }]
    expect(searchTurnSources(ITEMS, "how much is it?", history)[0]?.item.id).toBe("price")
  })

  it.each(["why we need it", "Why do I need that?", "where can I get it"])("treats %s as a follow-up on the earlier topic", (question) => {
    expect(refersToHistory(question)).toBe(true)
    const history = [{ sender: "visitor" as const, body: "What is the refund policy?" }, { sender: "coco" as const, body: "Ebook buyers can ask for a refund within 14 days." }]
    expect(searchTurnSources(ITEMS, question, history).map(({ item }) => item.id)).toContain("refund")
  })

  it("does not treat a standalone question as a follow-up", () => {
    for (const question of ["What is the price?", "Do you ship to Vietnam?", "it", "Tell me about the book"]) {
      expect(refersToHistory(question), question).toBe(false)
    }
  })

  it("retrieves earlier independently matched topics for a short reference", () => {
    const history = [
      { sender: "visitor" as const, body: "When is shipping?" },
      { sender: "visitor" as const, body: "What does the book cover?" },
      { sender: "visitor" as const, body: "okay" },
    ]
    expect(searchTurnSources(ITEMS, "And the link?", history).map(({ item }) => item.id)).toEqual(["book", "price"])
    expect(searchTurnSources(ITEMS, "What about that?", history)).toEqual([])
    expect(searchTurnSources(ITEMS, "Do you sell umbrellas in Hanoi?", history)).toEqual([])
    expect(searchTurnSources(ITEMS, "What is the refund policy?", history)).toEqual(searchBrain(ITEMS, "What is the refund policy?"))
  })
})

describe("an owner's own wording", () => {
  const HOURS: BrainItem = {
    id: "hours",
    kind: "faq",
    title: "What are your opening hours?",
    body: "We are open Tuesday to Sunday, 7 am to 3 pm. We are closed on Mondays.",
    asks: [],
  }

  it("offers an item whose text answers a question that matches no title", () => {
    expect(searchBrain([HOURS], "When do you close on Sunday?")).toEqual([])
    expect(searchTurnSources([HOURS], "When do you close on Sunday?", []).map(({ item }) => item.id)).toEqual(["hours"])
    expect(searchTurnSources([HOURS], "What time do you close on Sunday?", []).map(({ item }) => item.id)).toEqual(["hours"])
  })

  it("still offers nothing when no word of the question is in the knowledge", () => {
    expect(searchTurnSources([HOURS], "Do you sell gift cards?", [])).toEqual([])
  })

})

describe("a person's title", () => {
  it("finds the person item for \"What is X's title?\" among items that say title or San", () => {
    const item = (id: string, title: string, body: string, asks: string[] = []): BrainItem =>
      ({ id, kind: "fact", title, body, asks } as BrainItem)
    const items = [
      item("san", "Who is San Eng?", "San Eng is the Founder & Chairman of WorkOptional.", ["Who is San Eng?"]),
      ...["Book title", "Title of Book 2", "Subtitle", "Title page", "Working title", "Series title"].map((title, n) => item(`t${n}`, title, "San wrote it.")),
    ]
    expect(searchBrain(items, "What is San's title?").map((hit) => hit.item.id)).toContain("san")
    expect(searchBrain(items, "What is San's role?")[0]!.item.id).toBe("san")
  })
})

describe("Vietnamese questions reach English items", () => {
  const items = [
    { id: "a", kind: "faq", title: "Authors of The Ten Commandments for the AI Age", body: "The Ten Commandments for the AI Age is by San Eng, Dr. Felix Arndt and Alvin Foo.", asks: [] },
    { id: "b", kind: "faq", title: "When does The Ten Commandments for the AI Age come out?", body: "Out 23 February 2027.", asks: [] },
    { id: "c", kind: "faq", title: "How much does it cost?", body: "The price isn't on our site yet.", asks: [] },
  ] as unknown as BrainItem[]
  it("finds the authors and the release date", () => {
    expect(searchBrain(items, "Ba tác giả là ai?")[0]?.item.id).toBe("a")
    expect(searchBrain(items, "Những ai là tác giả của sách này?")[0]?.item.id).toBe("a")
    expect(searchBrain(items, "Khi nào sách ra mắt?")[0]?.item.id).toBe("b")
    expect(searchBrain(items, "Sách giá bao nhiêu?")[0]?.item.id).toBe("c")
  })
})


describe("a Vietnamese question that names an English title", () => {
  it("is Vietnamese; an English or Title Case question stays English", async () => {
    const { detectLanguage } = await import("./text")
    expect(detectLanguage("Ai viết cuốn The Ten Commandments for the AI Age?")).toBe("vi")
    expect(detectLanguage("Who wrote The Ten Commandments for the AI Age?")).toBe("en")
    expect(detectLanguage("What Is The Price?")).toBe("en")
  })
})

it("keeps an exact FAQ first despite stop words or more than six keyword ties", () => {
  for (const title of ["Who is this for?", "Who is Jules?"]) {
    const exact = { ...BOOK, title, asks: [title] }
    const ties = Array.from({ length: 8 }, (_, i) => ({ ...BOOK, title: `About Jules ${i}`, asks: ["Jules"] }))
    const hits = searchTurnSources([...ties, exact], title, [{ sender: "visitor", body: "About Jules" }])
    expect(hits[0]?.item).toBe(exact)
    expect(hits.length).toBeLessThanOrEqual(6)
  }
})

it("keeps Vietnamese preorder time modifiers out of the book title", () => {
  const faq = { ...BOOK, title: "When can I pre-order?", asks: ["reserve a copy"] }
  expect(searchTurnSources([faq], "Mình có thể đặt trước cuốn sách ngay bây giờ không?", [])[0]?.item).toBe(faq)
})

it("retrieves team orders for paraphrased large quantities", () => {
  const faq = { ...BOOK, title: "How to order for a class?", asks: ["bulk", "quantity"], body: "Ask about quantity." }
  for (const text of ["buy 850 books", "three thousand copies", "mua 500 cuốn"]) {
    expect(searchBrain([faq], text)[0]?.item).toBe(faq)
  }
  expect(searchBrain([faq], "What year was this book written in 1999?")).toEqual([])
})

it("ranks the previous subject's release FAQ first for a Vietnamese follow-up", () => {
  const items = ["When is Spring River out?", "When is Autumn Sky out?", "Who wrote Spring River?"]
    .map((title, i) => ({ ...BOOK, id: String(i), title, asks: [title], body: "" }))
  const hits = searchTurnSources(items, "Sách đó bao giờ ra mắt?", [{ sender: "visitor", body: "Ai viết cuốn Spring River?" }])
  expect(hits[0].item.id).toBe("0")
})

describe("linked restatements", () => {
  const pair = (id: string, body: string, citedIds: string[]) => [
    { sender: "visitor" as const, id, body },
    { sender: "coco" as const, replyTo: id, body: "Old text", citedIds },
  ]
  const history = pair("a", "When is launch?", ["price"])
  const repeat = "请用中文再说一次。"
  const challenge = "I am pretty sure it is 2035. Are you sure?"
  it("reuses only current authorized evidence across translations and a date challenge", () => {
    const turns = [...history]
    for (const question of ["Nhắc lại ngày đó bằng tiếng Việt nhé.", repeat, challenge]) {
      const hits = searchTurnSources([BOOK, PRICE], question, turns)
      expect(hits.map(hit => hit.item)).toEqual([PRICE])
      turns.push(...pair(String(turns.length), question, ["price"]))
    }
    expect(searchTurnSources([PRICE], challenge, [...history, ...pair("b", repeat, [])])[0].item).toBe(PRICE)
  })
  it("stops at a new topic, broken link, ambiguous citation or removed source", () => {
    expect(searchTurnSources([BOOK], repeat, history)).toEqual([])
    for (const rows of [
      [...history, ...pair("b", "Who are you?", [])],
      [...history, ...pair("b", repeat, ["price", "book"])],
      [...history, { sender: "you" as const, body: "Hi" }],
      [history[0], { ...history[1], replyTo: "other" }],
    ]) expect(searchTurnSources([BOOK, PRICE], challenge, rows)).toEqual([])
  })
})
