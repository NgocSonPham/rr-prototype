import { describe, expect, it } from "vitest"
import type { TestRunView } from "../../../../lib/website-agent/qa/owner-tests"
import { clip, countChanges, draftTestSummary, emptyKnowledge, groupChanges, humanize, readable, type DraftDiff } from "./changes"

const empty: DraftDiff = { persona: null, skills: { added: [], changed: [], removed: [] }, brain: { added: [], changed: [], removed: [] } }

describe("publish changes", () => {
  it("groups knowledge and behaviour with readable titles", () => {
    const groups = groupChanges({
      persona: { before: "Old", after: "New" },
      skills: { added: [], changed: [{ before: { name: "no-advice", markdown: "---\nname: x\n---\nNo advice." }, after: { name: "no-advice", markdown: "No personal advice." } }], removed: [] },
      brain: { added: [{ id: "1", title: "Bulk orders", body: "## Bulk\n- ask us" }], changed: [], removed: [{ id: "2", title: "Old", body: "x" }] },
    })
    expect(groups.map((g) => [g.id, g.changes.length])).toEqual([["knowledge", 2], ["behaviour", 2]])
    expect(groups[1].changes[1]).toMatchObject({ title: "Rule: No advice", before: "No advice.", after: "No personal advice." })
    expect(groups[0].changes[0].after).toBe("Bulk\n• ask us")
    expect(countChanges(groups)).toBe(4)
  })
  it("returns no groups for no diff or an empty one, and drops identical edits", () => {
    expect(groupChanges(null)).toEqual([])
    expect(groupChanges(empty)).toEqual([])
    expect(groupChanges({ ...empty, brain: { ...empty.brain, changed: [{ before: { id: "a", title: "T", body: "same" }, after: { id: "a", title: "T", body: "same" } }] } })).toEqual([])
  })
  it("lists Behaviour tab settings and says when a rule was only switched", () => {
    const groups = groupChanges({
      ...empty,
      behaviour: [{ key: "tone", label: "Tone", before: "Not set", after: "Warm" }],
      skills: { added: [], changed: [{ before: { name: "short-replies", markdown: "Short." }, after: { name: "short-replies", markdown: "Short.", off: true } }], removed: [] },
    })
    expect(groups).toEqual([{ id: "behaviour", label: "Rules, handing off and tone", changes: [
      { key: "b~tone", kind: "changed", title: "Tone", before: "Not set", after: "Warm" },
      { key: "s~short-replies", kind: "changed", title: "Rule turned off: Short replies" },
    ] }])
  })
  it("names an item without a title Untitled", () => {
    const groups = groupChanges({ ...empty, brain: { ...empty.brain, added: [{ id: "1", title: " ", body: "Text" }] } })
    expect(groups[0].changes[0]).toMatchObject({ title: "Untitled", after: "Text" })
  })
  it("counts the items publish would send with no title and no text", () => {
    expect(emptyKnowledge(null)).toBe(0)
    expect(emptyKnowledge(empty)).toBe(0)
    expect(emptyKnowledge({ ...empty, brain: {
      added: [{ id: "1", title: "", body: " " }, { id: "2", title: "Shipping", body: "" }],
      changed: [{ before: { id: "3", title: "Old", body: "x" }, after: { id: "4", title: "", body: "" } }],
      // A removal publishes nothing, so an empty removed item does not block.
      removed: [{ id: "5", title: "", body: "" }],
    } })).toBe(2)
  })
  it("humanizes, clips and summarizes", () => {
    expect(humanize("hand-off_rules")).toBe("Hand off rules")
    expect(readable("# Hi\n\n\n\n**bold**")).toBe("Hi\n\nbold")
    expect(clip("a".repeat(10), 5)).toBe("aaaaa…")
    expect(clip("hello world again", 14)).toBe("hello world…")
  })
})

describe("draftTestSummary", () => {
  const item = (key: string) => ({ key, question: key, expectation: "", origin: "owner" as const })
  const result = (key: string, status: "pass" | "fail" | "error") => ({ key, status, answer: null, reason: "", at: "2026-12-12T10:01:00Z" })
  const run: TestRunView = {
    id: "run", target: "draft", versionId: "draft-id", versionNumber: 4, revision: "rev-2",
    startedAt: "2026-12-12T10:00:00Z", finishedAt: "2026-12-12T10:02:00Z", outcome: "done",
    cases: [item("a"), item("b"), item("c")],
    results: [result("a", "pass"), result("b", "fail"), result("c", "pass")],
  }

  it("summarizes the Test tab's latest run of this exact draft", () => {
    expect(draftTestSummary(run, "draft-id", "rev-2")).toEqual({ passed: 2, total: 3, savedAt: "2026-12-12T10:02:00Z" })
    expect(draftTestSummary({ ...run, finishedAt: null, outcome: null }, "draft-id", "rev-2")?.savedAt).toBe("2026-12-12T10:00:00Z")
  })

  it("has nothing for no run, a live run or an older draft", () => {
    expect(draftTestSummary(null, "draft-id", "rev-2")).toBeNull()
    expect(draftTestSummary({ ...run, target: "live" }, "draft-id", "rev-2")).toBeNull()
    expect(draftTestSummary(run, "draft-id", "rev-3")).toBeNull()
    expect(draftTestSummary(run, "other", "rev-2")).toBeNull()
  })
})
