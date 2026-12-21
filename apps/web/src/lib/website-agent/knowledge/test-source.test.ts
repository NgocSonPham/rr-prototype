import { expect, it } from "vitest"
import { currentGroups, groupRun } from "../qa/owner-tests"
import { testSource } from "./test-source"

const source = { kind: "faq" as const, id: "stable", title: "How much?", body: "**Ten** dollars.", questions: [] }

it("derives a bounded expectation from accepted public text and keeps the source id", () => {
  expect(testSource(source)).toEqual({ id: "stable", question: "How much?", expectation: "Gives this answer: Ten dollars." })
  expect(testSource({ ...source, kind: "page", title: "Shipping" })?.question).toBe("What should I know about Shipping?")
  expect(testSource({ ...source, kind: "policy", title: "Delivery", questions: ["When?"], body: "a".repeat(800) }))
    .toMatchObject({ question: "When?", expectation: expect.stringMatching(/^.{500}$/) })
})

it.each(["Q51", "Q52.", "HOLD", "Internal notes", "Team note", "Scrub log", "Ghi chú nội bộ", "Chỉ dẫn", "<!-- hidden -->"])(
  "excludes private material including %s", (marker) => {
    expect(testSource({ ...source, title: marker })).toBeNull()
    expect(testSource({ ...source, body: "Public.\n" + marker })).toBeNull()
  },
)

it("skips notes and content with no public answer", () => {
  expect(testSource({ ...source, kind: "note" })).toBeNull()
  expect(testSource({ ...source, body: "![Image](url)" })).toBeNull()
})

it("leaves the recorded run intact and shows a newer version as unrun even after reverting the wording", () => {
  const item = { ...source, key: "own:1", question: "How much?", expectation: "Ten", origin: "owner" as const, knowledgeVersion: "old" }
  const run = { cases: [item], results: [{ key: item.key, status: "pass" as const, answer: "Ten", reason: "", at: "" }], outcome: "done" as const }
  const tests = [{ ...item, knowledgeVersion: "new" }]
  const groups = currentGroups(groupRun(run, tests), tests)
  expect(groups.added).toEqual(tests)
  expect(groups.passed).toHaveLength(0)
  expect(run.cases[0]?.knowledgeVersion).toBe("old")
  expect(run.results[0]?.status).toBe("pass")
})
