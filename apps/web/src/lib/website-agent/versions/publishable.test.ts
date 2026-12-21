import { describe, expect, it } from "vitest"
import { isEmptyKnowledge, knowledgeChanges } from "./publishable"

describe("knowledgeChanges", () => {
  const exists = (id: string) => !id.startsWith("gone")

  it("leaves out ids that point to items that no longer exist", () => {
    expect(knowledgeChanges({
      brain_added: ["a", "gone-1"],
      brain_changed: [],
      brain_removed: ["gone-2", "r"],
    }, exists)).toEqual({ added: ["a"], changed: [], removed: ["r"] })
  })

  it("reads an edit with a missing side as an addition or a removal, and drops it when both are gone", () => {
    expect(knowledgeChanges({
      brain_added: [],
      brain_changed: [
        { before_id: "b1", after_id: "a1" },
        { before_id: "gone-old", after_id: "a2" },
        { before_id: "b3", after_id: "gone-new" },
        { before_id: "gone-x", after_id: "gone-y" },
      ],
      brain_removed: [],
    }, exists)).toEqual({ added: ["a2"], changed: [{ before_id: "b1", after_id: "a1" }], removed: ["b3"] })
  })
})

describe("isEmptyKnowledge", () => {
  it("is true only with no title and no text", () => {
    expect(isEmptyKnowledge({ title: "", body: "" })).toBe(true)
    expect(isEmptyKnowledge({ title: "  ", body: " \n" })).toBe(true)
    expect(isEmptyKnowledge({ title: null, body: "---\nkind: fact\n---\n" })).toBe(true)
    expect(isEmptyKnowledge({})).toBe(true)
    expect(isEmptyKnowledge({ title: "Shipping", body: "" })).toBe(false)
    expect(isEmptyKnowledge({ title: "", body: "We ship worldwide." })).toBe(false)
  })
})
