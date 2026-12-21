import { describe, expect, it } from "vitest"
import type { KnowledgeItem } from "../../../../lib/website-agent/knowledge/types"
import { fixAnswerHash } from "../conversations/logic"
import {
  addQuestion, deletedItem, newItemCategory, UNCATEGORIZED, editedItem, fold, importStep, importableExtension, inputProblem,
  matchesQuery, metaLine, parseNewKnowledgeHash, pendingItem, plainText, safeHref, sameInput, shortDate, statusChip, testFromQa, upsertItem,
} from "./logic"

const NOW = new Date("2026-12-13T10:00:00Z")

function item(patch: Partial<KnowledgeItem>): KnowledgeItem {
  return {
    id: "a", revision_id: "r", kind: "faq", title: "Title", body: "Body", questions: [], source: "manual",
    status: "unchanged", in_live: true, in_draft: true, updated_at: "2026-12-12T08:00:00Z", updated_by: null, usage_count: 0, category_id: null,
    ...patch,
  }
}

describe("search", () => {
  it("ignores case and Vietnamese accents", () => {
    expect(fold("Sách Đặt trước")).toBe("sach dat truoc")
    expect(matchesQuery(item({ title: "Đặt trước Sách 2 ở đâu?" }), "sach 2")).toBe(true)
  })

  it("matches every word across title, body and other questions", () => {
    const faq = item({ title: "Bulk orders", body: "Email the team", questions: ["mua sỉ Sách 2"] })
    expect(matchesQuery(faq, "bulk email")).toBe(true)
    expect(matchesQuery(faq, "mua si")).toBe(true)
    expect(matchesQuery(faq, "bulk refund")).toBe(false)
    expect(matchesQuery(faq, "   ")).toBe(true)
  })

})

describe("rows", () => {
  it("shows usage only when used, and a short date", () => {
    expect(metaLine(item({ usage_count: 41 }), NOW)).toBe("Used in 41 answers · updated yesterday")
    expect(metaLine(item({ usage_count: 1, updated_at: "2026-12-01T08:00:00Z" }), NOW)).toBe("Used in 1 answer · updated 1 Dec")
    expect(metaLine(item({ status: "new", updated_at: "2026-12-13T09:00:00Z" }), NOW)).toBe("Added today")
    expect(shortDate("2025-03-02T08:00:00Z", NOW)).toBe("2 Mar 2025")
  })

  it("shows a status chip only when the draft differs from live", () => {
    expect(statusChip("unchanged")).toBeNull()
    expect(statusChip("new")?.label).toBe("New")
    expect(statusChip("edited")?.label).toBe("Edited")
    expect(statusChip("deleted")?.label).toBe("Deleted")
  })
})

describe("deep link from Inbox and Test", () => {
  it("reads the question and what the assistant said, as fixAnswerHash writes them", () => {
    const hash = fixAnswerHash("Can I buy 50 copies & pay by invoice?", "I don't know = sorry")
    expect(parseNewKnowledgeHash(hash)).toEqual({ question: "Can I buy 50 copies & pay by invoice?", answer: "I don't know = sorry" })
  })

  it("accepts a link without an answer, the legacy name, and nothing else", () => {
    expect(parseNewKnowledgeHash("#website-agents:knowledge:new?q=Hi")).toEqual({ question: "Hi", answer: "" })
    expect(parseNewKnowledgeHash("#website-agents:brain:new")).toEqual({ question: "", answer: "" })
    expect(parseNewKnowledgeHash("#website-agents:knowledge")).toBeNull()
    expect(parseNewKnowledgeHash("#website-agents:test:new?q=Hi")).toBeNull()
  })
})

describe("editing", () => {
  it("turns markdown into plain words", () => {
    expect(plainText("## Price\n\n- **Ebook**: [shop](https://x.y)\n1. `code`")).toBe("Price Ebook: shop code")
  })

  it("builds an owner test from a new Q&A within the limits", () => {
    const test = testFromQa("  How do I order?  ", "Email **us** at sales@workoptional.ai")
    expect(test).toEqual({ question: "How do I order?", expectation: "Gives this answer: Email us at sales@workoptional.ai" })
    expect(testFromQa("Q", "x".repeat(2000)).expectation.length).toBeLessThanOrEqual(500)
  })

  it("compares inputs including the order of other questions", () => {
    const a = { kind: "faq" as const, title: "T", body: "B", questions: ["x", "y"] }
    expect(sameInput(a, { ...a, questions: ["x", "y"] })).toBe(true)
    expect(sameInput(a, { ...a, questions: ["y", "x"] })).toBe(false)
    expect(sameInput(a, { ...a, body: "B " })).toBe(false)
  })

  it("explains what is missing before saving", () => {
    expect(inputProblem({ kind: "faq", title: " ", body: "x" })).toBe("Write the customer's question.")
    expect(inputProblem({ kind: "note", title: "T", body: "" })).toBe("Write what the assistant should know.")
    expect(inputProblem({ kind: "note", title: "T", body: "B" })).toBeNull()
  })

  it("adds other ways to ask without blanks or duplicates", () => {
    expect(addQuestion(["mua sỉ"], " Mua si ")).toEqual(["mua sỉ"])
    expect(addQuestion(["a"], "  ")).toEqual(["a"])
    expect(addQuestion(["a"], " b ")).toEqual(["a", "b"])
  })
})

describe("optimistic list edits", () => {
  const live = item({ id: "live" })
  const draftOnly = item({ id: "new", status: "new", in_live: false })
  const gone = item({ id: "gone", status: "deleted", in_draft: false })

  it("marks a live item edited and keeps a draft-only item new", () => {
    expect(editedItem(live, { kind: "faq", title: "X", body: "Y" }, NOW)).toMatchObject({ title: "X", status: "edited" })
    expect(editedItem(draftOnly, { kind: "faq", title: "X", body: "Y" }, NOW).status).toBe("new")
  })

  it("keeps a deleted live item restorable and drops a draft-only one", () => {
    expect(deletedItem(live)).toMatchObject({ status: "deleted", in_draft: false })
    expect(deletedItem(draftOnly)).toBeNull()
  })

  it("inserts new items before deleted ones, replaces in place and removes", () => {
    const pending = pendingItem("pending:1", { kind: "faq", title: "P", body: "B" }, NOW)
    expect(upsertItem([live, gone], pending.id, pending).map((i) => i.id)).toEqual(["live", "pending:1", "gone"])
    expect(upsertItem([live, pending, gone], pending.id, draftOnly).map((i) => i.id)).toEqual(["live", "new", "gone"])
    expect(upsertItem([live, draftOnly], "new", null).map((i) => i.id)).toEqual(["live"])
  })
})

describe("import and links", () => {
  it("knows the importable files and the step of each status", () => {
    expect(["a.MD", "b.txt", "c.pdf", "d.docx", "e.doc", "f"].map(importableExtension)).toEqual(["md", "txt", "pdf", "docx", null, null])
    expect(["uploading", "queued", "reading", "converting", "ready", "failed"].map((s) => importStep(s as never))).toEqual([0, 0, 1, 2, 3, 3])
  })

  it("allows only http(s) and mailto links", () => {
    expect(safeHref("https://workoptional.ai")).toBe("https://workoptional.ai")
    expect(safeHref("mailto:hi@x.y")).toBe("mailto:hi@x.y")
    expect(safeHref("javascript:alert(1)")).toBeUndefined()
    expect(safeHref(" JaVaScRiPt:alert(1)")).toBeUndefined()
    expect(safeHref("data:text/html,x")).toBeUndefined()
    expect(safeHref("/relative")).toBeUndefined()
  })
})

describe("newItemCategory", () => {
  const cats = [{ id: "c-qa", name: "Q&A" }, { id: "c-notes", name: " notes " }, { id: "c-book", name: "Book 2" }]
  it("files a new item under the one category the list is filtered to", () => {
    expect(newItemCategory("faq", ["c-book"], cats)).toBe("c-book")
  })
  it("otherwise under its kind's default category, matched by name", () => {
    expect(newItemCategory("faq", [], cats)).toBe("c-qa")
    expect(newItemCategory("note", [UNCATEGORIZED], cats)).toBe("c-notes")
    expect(newItemCategory("faq", ["c-qa", "c-book"], cats)).toBe("c-qa")
  })
  it("leaves it uncategorized when that category was renamed or deleted", () => {
    expect(newItemCategory("policy", [], cats)).toBeNull()
    expect(newItemCategory("page", [], cats)).toBeNull()
  })
})
