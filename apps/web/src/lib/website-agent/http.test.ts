import { describe, expect, it } from "vitest"
import { CONTACT_OFFER_NOTE, replyMessage, sseFrame } from "./http"
import { splitSentences } from "./text"

describe("splitSentences", () => {
  it("splits on sentence ends but keeps domains and links whole", () => {
    expect(splitSentences("It costs $19. The ebook ships today! Buy at workoptional.ai/book.")).toEqual([
      "It costs $19.",
      "The ebook ships today!",
      "Buy at workoptional.ai/book.",
    ])
  })

  it("handles Vietnamese text and newlines", () => {
    expect(splitSentences("Dạ có ạ. Ebook gửi qua email.\nCần gì thêm không ạ?")).toEqual([
      "Dạ có ạ.",
      "Ebook gửi qua email.",
      "Cần gì thêm không ạ?",
    ])
  })

  it("returns one sentence when there is no punctuation", () => {
    expect(splitSentences("hello there")).toEqual(["hello there"])
  })
})

describe("sseFrame", () => {
  it("writes the event and JSON data frame the widget client parses", () => {
    expect(sseFrame("delta", { text: "Dạ có ạ." })).toBe('event: delta\ndata: {"text":"Dạ có ạ."}\n\n')
  })
})

describe("replyMessage", () => {
  it("adds the cited sources to the public message", () => {
    const row = {
      id: "m1",
      sender: "coco",
      body: "The book costs $19.",
      created_at: "2026-12-11T10:00:00Z",
      sources: [{ id: "price", title: "Price and formats" }],
    }
    expect(replyMessage(row)).toEqual({
      id: "m1",
      from: "coco",
      text: "The book costs $19.",
      at: "2026-12-11T10:00:00Z",
      sources: [{ id: "price", title: "Price and formats" }],
    })
  })

  it("publishes an eligible reply's offer without its private note and suppresses it for a saved receipt", () => {
    const row = { id: "m1", sender: "coco", body: "A person can follow up.", created_at: "2026-12-11T10:00:00Z",
      sources: [], note: CONTACT_OFFER_NOTE }
    expect(replyMessage(row)).toMatchObject({ offerEmail: true })
    expect(replyMessage(row)).not.toHaveProperty("note")
    expect(replyMessage(row, true)).not.toHaveProperty("offerEmail")
    expect(replyMessage(row, null)).not.toHaveProperty("offerEmail")
  })

  it("tags an offer with the reply's language so the form matches the visitor", () => {
    const row = { id: "m1", sender: "coco", created_at: "2026-12-11T10:00:00Z", sources: [], note: CONTACT_OFFER_NOTE }
    expect(replyMessage({ ...row, body: "Mình đã chuyển câu hỏi của bạn cho đội hỗ trợ." })).toMatchObject({ offerEmail: true, lang: "vi" })
    expect(replyMessage({ ...row, body: "I’ve passed your question to the team." })).toMatchObject({ offerEmail: true, lang: "en" })
    expect(replyMessage({ ...row, body: "I’ve passed your question to the team.", note: null })).not.toHaveProperty("lang")
  })
})
