import { describe, expect, it } from "vitest"
import type { KnowledgeItem } from "../../../../lib/website-agent/knowledge/types"
import {
  ALL_KNOWLEDGE, UNCATEGORIZED, categoryNameProblem, cleanCategoryName, moveCategory, plainUrlLinks, sortCategories, viewCounts, viewItems,
} from "./logic"

function item(patch: Partial<KnowledgeItem>): KnowledgeItem {
  return {
    id: "a", revision_id: "r", kind: "faq", title: "Title", body: "Body", questions: [], source: "manual",
    status: "unchanged", in_live: true, in_draft: true, updated_at: "2026-12-10T08:00:00Z", updated_by: null, usage_count: 0, category_id: null,
    ...patch,
  }
}

const items = [
  item({ id: "1", title: "Price of the ebook", kind: "faq", category_id: "qa", updated_at: "2026-12-12T00:00:00Z" }),
  item({ id: "2", title: "Ebook", kind: "product", category_id: "products", status: "edited", updated_at: "2026-12-11T00:00:00Z" }),
  item({ id: "3", title: "Refunds", kind: "policy", category_id: null, status: "new", updated_at: "2026-12-13T00:00:00Z" }),
  item({ id: "4", title: "Old page", kind: "page", category_id: "gone", status: "deleted", updated_at: "2026-12-14T00:00:00Z" }),
]
const known = new Set(["qa", "products"])
const ids = (list: KnowledgeItem[]) => list.map((entry) => entry.id)

describe("knowledge list view", () => {
  it("is one flat list, newest first, deleted items last", () => {
    expect(ids(viewItems(items, ALL_KNOWLEDGE, known))).toEqual(["3", "1", "2", "4"])
    expect(ids(viewItems(items, { ...ALL_KNOWLEDGE, sort: "title" }, known))).toEqual(["2", "1", "3", "4"])
    expect(ids(viewItems(items, { ...ALL_KNOWLEDGE, sort: "oldest" }, known))).toEqual(["2", "1", "3", "4"])
  })

  it("filters by any of several categories; a deleted category reads as uncategorized", () => {
    expect(ids(viewItems(items, { ...ALL_KNOWLEDGE, categories: ["qa", "products"] }, known))).toEqual(["1", "2"])
    expect(ids(viewItems(items, { ...ALL_KNOWLEDGE, categories: [UNCATEGORIZED] }, known))).toEqual(["3", "4"])
  })

  it("filters by type, status and search together", () => {
    expect(ids(viewItems(items, { ...ALL_KNOWLEDGE, type: "product" }, known))).toEqual(["2"])
    expect(ids(viewItems(items, { ...ALL_KNOWLEDGE, status: "published" }, known))).toEqual(["1"])
    expect(ids(viewItems(items, { ...ALL_KNOWLEDGE, status: "draft" }, known))).toEqual(["3", "2", "4"])
    expect(ids(viewItems(items, { ...ALL_KNOWLEDGE, query: "ebook", status: "edited" }, known))).toEqual(["2"])
  })

  it("counts each facet with the other filters applied", () => {
    const counts = viewCounts(items, { ...ALL_KNOWLEDGE, type: "faq", categories: ["qa"] }, known)
    // Types ignore the type filter but keep the category one.
    expect(counts.types).toEqual({ all: 1, faq: 1 })
    // Categories ignore the category filter but keep the type one.
    expect(counts.categories).toEqual({ qa: 1 })
    expect(counts.statuses).toMatchObject({ "": 1, published: 1, draft: 0 })
    expect(viewCounts(items, ALL_KNOWLEDGE, known).categories).toEqual({ qa: 1, products: 1, [UNCATEGORIZED]: 2 })
  })
})

describe("categories", () => {
  const list = [{ id: "a", name: "Q&A", position: 0 }, { id: "b", name: "Policies", position: 1 }, { id: "c", name: "Notes", position: 2 }]

  it("needs a name, unique ignoring case, at most 60 characters", () => {
    expect(cleanCategoryName("  Shipping   and  returns ")).toBe("Shipping and returns")
    expect(categoryNameProblem("   ", list)).toBe("Give the category a name.")
    expect(categoryNameProblem("policies", list)).toBe("There is already a category with that name.")
    expect(categoryNameProblem("Policies", list, "b")).toBeNull()
    expect(categoryNameProblem("x".repeat(61), list)).toMatch(/at most 60/)
  })

  it("moves up and down and renumbers positions", () => {
    expect(moveCategory(list, "c", -1).map((c) => [c.id, c.position])).toEqual([["a", 0], ["c", 1], ["b", 2]])
    expect(moveCategory(list, "a", -1).map((c) => c.id)).toEqual(["a", "b", "c"])
    expect(sortCategories([{ id: "z", name: "Z", position: 1 }, { id: "y", name: "Y", position: 0 }]).map((c) => c.id)).toEqual(["y", "z"])
  })
})

describe("plainUrlLinks", () => {
  it("writes a link whose text is its address as the plain address", () => {
    expect(plainUrlLinks("Buy at [https://workoptional.ai/book](https://workoptional.ai/book) today."))
      .toBe("Buy at https://workoptional.ai/book today.")
    expect(plainUrlLinks("Mail [hi@workoptional.ai](mailto:hi@workoptional.ai)")).toBe("Mail hi@workoptional.ai")
    expect(plainUrlLinks(String.raw`[https://a.co/x\_y](https://a.co/x_y)`)).toBe("https://a.co/x_y")
  })

  it("keeps real links and other text as they are", () => {
    const text = "See [the book page](https://workoptional.ai/book) or [https://a.co](https://b.co).\n\n- one\n- two"
    expect(plainUrlLinks(text)).toBe(text)
  })
})
