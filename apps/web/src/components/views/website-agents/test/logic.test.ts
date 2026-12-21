import { describe, expect, it } from "vitest"
import { cleanTestTags, JUDGE_UNAVAILABLE, UNAVAILABLE, type TestItem, type TestResult, type TestRunView } from "../../../../lib/website-agent/qa/owner-tests"
import {
  ALL_TESTS, allTags, listRows, rowLabel, selectedTags, shownSelection, statusCounts, toggleAll, viewCounts, viewRows, type TestView,
} from "./logic"

const test = (key: string, question: string, extra: Partial<TestItem> = {}): TestItem => ({
  key, question, expectation: `Answer ${question.toLowerCase()}`, origin: "owner", tags: [], ...extra,
})
const result = (key: string, status: TestResult["status"], reason = "ok", answer: string | null = "An answer"): TestResult => ({ key, status, answer, reason, at: "2026-12-13T22:37:00Z" })

// Catalogue order: newest first.
const tests = [
  test("own:a", "Do you ship to Canada?", { tags: ["shipping"] }),
  test("own:b", "How much is the ebook?", { tags: ["pricing", "ebook"] }),
  test("own:c", "Is there an audiobook?", { origin: "seeded", seed: "book2:audio" }),
  test("own:d", "When is the launch?", { origin: "seeded", seed: "book2:launch", tags: ["launch"] }),
  test("own:e", "Can I pay by card?", { tags: ["pricing"] }),
]
// The run checked a–d; e was added since. c failed in the checker; d was not reached.
const run: Pick<TestRunView, "cases" | "results" | "outcome"> = {
  cases: tests.slice(0, 4),
  results: [result("own:a", "pass"), result("own:b", "fail", "No price."), result("own:c", "error", JUDGE_UNAVAILABLE)],
  outcome: "stopped",
}
const rows = listRows(run, tests)
const view = (patch: Partial<TestView>): TestView => ({ ...ALL_TESTS, ...patch })
const keys = (list: { item: TestItem }[]) => list.map(({ item }) => item.key)

describe("Test tab list", () => {
  it("lists every current test once, in catalogue order, with its status in the latest run", () => {
    expect(rows.map(({ item, status }) => `${item.key}:${status}`)).toEqual(["own:a:pass", "own:b:fail", "own:c:error", "own:d:unchecked", "own:e:new"])
    expect(statusCounts(rows)).toEqual({ pass: 1, fail: 1, error: 1, unchecked: 1, new: 1 })
    // Without a run every test is new.
    expect(listRows(null, tests).every(({ status }) => status === "new")).toBe(true)
    // A test edited since the run is new again, with its new wording.
    const edited = tests.map((item) => item.key === "own:b" ? { ...item, question: "What does the ebook cost?" } : item)
    expect(listRows(run, edited)[1]).toMatchObject({ status: "new", result: null, item: { question: "What does the ebook cost?" } })
  })

  it("labels a checker failure, a stopped run and a run never started honestly", () => {
    expect(rowLabel(rows[2], run)).toBe("Couldn't grade")
    expect(rowLabel({ status: "error", result: result("x", "error", UNAVAILABLE, null) }, run)).toBe("Couldn't run")
    expect(rowLabel(rows[3], run)).toBe("Stopped")
    expect(rowLabel(rows[3], { outcome: "done" })).toBe("Not checked")
    expect(rowLabel(rows[4], run)).toBe("New since run")
    expect(rowLabel(rows[4], null)).toBe("Not run yet")
  })

  it("searches the question, the expected answer and the tags; every word must match", () => {
    expect(keys(viewRows(rows, view({ query: "canada" })))).toEqual(["own:a"])
    expect(keys(viewRows(rows, view({ query: "answer launch" })))).toEqual(["own:d"])
    expect(keys(viewRows(rows, view({ query: "PRICING" })))).toEqual(["own:b", "own:e"])
    expect(keys(viewRows(rows, view({ query: "pricing canada" })))).toEqual([])
    expect(keys(viewRows(rows, view({ query: "  " })))).toHaveLength(5)
  })

  it("filters by status, any of the chosen tags and source", () => {
    expect(keys(viewRows(rows, view({ status: "fail" })))).toEqual(["own:b"])
    expect(keys(viewRows(rows, view({ tags: ["shipping", "launch"] })))).toEqual(["own:d", "own:a"])
    expect(keys(viewRows(rows, view({ source: "seeded" })))).toEqual(["own:c", "own:d"])
    expect(keys(viewRows(rows, view({ source: "owner", tags: ["pricing"], status: "new" })))).toEqual(["own:e"])
  })

  it("sorts by status (failed first), newest or A–Z", () => {
    expect(keys(viewRows(rows, view({ sort: "status" })))).toEqual(["own:b", "own:c", "own:d", "own:e", "own:a"])
    expect(keys(viewRows(rows, view({ sort: "newest" })))).toEqual(["own:a", "own:b", "own:c", "own:d", "own:e"])
    expect(keys(viewRows(rows, view({ sort: "az" })))).toEqual(["own:e", "own:a", "own:b", "own:c", "own:d"])
  })

  it("counts each filter's options with the search and the other filters applied", () => {
    const counts = viewCounts(rows, view({ tags: ["pricing"] }))
    expect(counts.statuses).toEqual({ "": 2, fail: 1, error: 0, unchecked: 0, new: 1, pass: 0 })
    expect(counts.sources).toEqual({ "": 2, seeded: 0, owner: 2 })
    // Tag counts ignore the tag filter itself, so another tag can be added.
    expect(counts.tags).toEqual({ shipping: 1, pricing: 2, ebook: 1, launch: 1 })
    expect(viewCounts(rows, view({ query: "ebook" })).tags).toEqual({ pricing: 1, ebook: 1 })
    expect(allTags(tests)).toEqual(["ebook", "launch", "pricing", "shipping"])
  })

  it("selects all matching tests only, and acts only on the selected tests that are shown", () => {
    const shown = viewRows(rows, view({ tags: ["pricing"] }))
    const all = toggleAll(new Set(["own:a"]), shown)
    expect([...all]).toEqual(["own:b", "own:e"])
    expect([...toggleAll(all, shown)]).toEqual([])
    // A test selected earlier and then filtered out is not removed or tagged.
    expect(shownSelection(new Set(["own:a", "own:e"]), shown)).toEqual(["own:e"])
    expect(selectedTags(rows, ["own:b", "own:e"])).toEqual([{ tag: "ebook", count: 1 }, { tag: "pricing", count: 2 }])
  })
})

describe("test tags and built-in tests", () => {
  it("cleans tags like the API stores them", () => {
    expect(cleanTestTags([" Pricing ", "pricing", "", "  ", "x".repeat(50)])).toEqual(["pricing", "x".repeat(40)])
    expect(cleanTestTags(Array.from({ length: 25 }, (_, index) => `t${index}`))).toHaveLength(20)
  })

})
