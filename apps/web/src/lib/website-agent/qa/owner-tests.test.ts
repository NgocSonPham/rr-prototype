import { book2Tests } from "./legacy-tests"
import { describe, expect, it } from "vitest"
import type { QaTurn } from "./types"
import { evaluateCase } from "./book2-eval"
import { BOOK2_CASES, BOOK2_SCENARIOS } from "./book2-suite"
import { BOOK2_EXPECTATIONS } from "./book2-expectations"
import {
  addTestHash, currentGroups, fixHash, groupRun, parseAddTestHash, plainCheckReason, runUnits, scoreLine, summarizeRun, UNAVAILABLE,
  type TestItem, type TestResult,
} from "./owner-tests"

const item = (key: string, chain?: TestItem["chain"]): TestItem => ({ key, question: `Q ${key}`, expectation: "E", origin: "owner", chain })
const result = (key: string, status: TestResult["status"]): TestResult => ({ key, status, answer: "A", reason: "R", at: "2026-12-13T09:40:00Z" })

describe("seeded Book 2 tests", () => {
  it("are the whole 89-case suite with unique keys and an owner sentence for every case", () => {
    const tests = book2Tests()
    const steps = BOOK2_SCENARIOS.reduce((sum, scenario) => sum + scenario.steps.length, 0)
    expect(tests).toHaveLength(BOOK2_CASES.length + steps)
    expect(tests).toHaveLength(89)
    expect(new Set(tests.map(({ key }) => key)).size).toBe(tests.length)
    for (const item of BOOK2_CASES) expect(BOOK2_EXPECTATIONS[item.id], item.id).toBeTruthy()
    expect(Object.keys(BOOK2_EXPECTATIONS).sort()).toEqual(BOOK2_CASES.map(({ id }) => id).sort())
    expect(tests.every((test) => test.origin === "seeded" && test.expectation.length > 0)).toBe(true)
  })
})

describe("runUnits", () => {
  it("keeps single tests apart and runs a conversation's steps in order, in one unit", () => {
    const chain = (step: number) => ({ id: "c", name: "Chat", step, steps: 3 })
    const units = runUnits([item("a"), item("c1", chain(1)), item("b"), item("c0", chain(0)), item("c2", chain(2))])
    expect(units.map((unit) => unit.map(({ key }) => key))).toEqual([["a"], ["c0", "c1", "c2"], ["b"]])
  })
})

describe("groupRun and summarizeRun", () => {
  const cases = [item("a"), item("b"), item("c"), item("d")]

  it("sorts results and lists tests added after the run", () => {
    const run = { cases, results: [result("a", "pass"), result("b", "fail"), result("c", "error")], outcome: "done" as const }
    const groups = groupRun(run, [item("new"), ...cases])
    expect(groups.passed.map(({ item }) => item.key)).toEqual(["a"])
    expect(groups.failed.map(({ item }) => item.key)).toEqual(["b"])
    expect(groups.errors.map(({ item }) => item.key)).toEqual(["c"])
    expect(groups.unchecked.map(({ item }) => item.key)).toEqual(["d"])
    expect(groups.added.map(({ key }) => key)).toEqual(["new"])
    const summary = summarizeRun(run)
    expect(summary).toEqual({ total: 4, passed: 1, failed: 1, errors: 1, checked: 3 })
    expect(scoreLine(summary)).toBe("1 of 4 passed")
  })

  it("says the tests a stopped-for-outage run never reached could not run", () => {
    const groups = groupRun({ cases, results: [result("a", "pass")], outcome: "unavailable" }, cases)
    expect(groups.unchecked).toEqual([])
    expect(groups.errors.map(({ result }) => result?.reason)).toEqual([UNAVAILABLE, UNAVAILABLE, UNAVAILABLE])
    expect(summarizeRun({ cases, results: [result("a", "pass")], outcome: "unavailable" }).checked).toBe(4)
  })

  it("shows the run's rows for the current tests only: removed ones drop out, edited ones count as new", () => {
    const run = { cases, results: [result("a", "pass"), result("b", "fail"), result("c", "error")], outcome: "done" as const }
    const edited = { ...item("b"), question: "Q b, reworded" }
    const now = [item("new"), item("a"), edited, item("d")]
    const groups = currentGroups(groupRun(run, now), now)
    expect(groups.passed.map(({ item }) => item.key)).toEqual(["a"])
    expect(groups.failed).toEqual([])
    expect(groups.errors).toEqual([])
    expect(groups.unchecked.map(({ item }) => item.key)).toEqual(["d"])
    expect(groups.added).toEqual([edited, item("new")])
    // The score is still the run's own.
    expect(summarizeRun(run).total).toBe(4)
  })

  it("lists every test when nothing has run", () => {
    expect(groupRun(null, cases).added).toHaveLength(4)
  })
})

describe("plainCheckReason", () => {
  const turn = (text: string, action: "answer" | "ask_contact" = "answer"): QaTurn => ({
    id: "t", at: "", question: "q",
    result: { kind: "reply", text, action, blocked: null, sources: [], checks: [], checkRuns: 1, retried: false, confidence: 1, offerEmail: true },
  })

  it("rewrites every code-check reason in owner words", () => {
    const price = BOOK2_CASES.find(({ id }) => id === "jan-14-en")!
    const reasons = evaluateCase(price, { runId: "r", turn: turn("Ask the team.", "ask_contact") }).reasons
    expect(reasons.length).toBeGreaterThan(1)
    const plain = reasons.map(plainCheckReason)
    expect(plain[0]).toBe("It should have answered, but it offered to follow up by email.")
    expect(plain).toContain("It left out “January 14, 2027”.")
    for (const line of plain) expect(line).not.toMatch(/Missing expected|Wrong action|ask_contact/)
  })

  it("covers sources, exclusions, any-of lists and unexpected offers", () => {
    expect(plainCheckReason("No expected source cited: Book 2 displayed ebook prices by date.")).toBe("It didn't use the knowledge about “Book 2 displayed ebook prices by date”.")
    expect(plainCheckReason("Excluded text is present: “passed your question to the team”.")).toBe("It said “passed your question to the team”, which a good answer avoids.")
    expect(plainCheckReason("Missing any of: “a”, “b”, “c”, “d”.")).toBe("It didn't say any of: “a”, “b”, “c”….")
    expect(plainCheckReason("Unexpected contact offer: this case requires no email offer.")).toMatch(/email follow-up/)
    expect(plainCheckReason("Something new.")).toBe("Something new.")
  })
})

describe("links", () => {
  it("opens Knowledge prefilled with the failed question", () => {
    expect(fixHash("Giá 30 cuốn: có giảm không?")).toBe(`#website-agents:knowledge:new?q=${encodeURIComponent("Giá 30 cuốn: có giảm không?")}`)
  })

  it("round-trips the Add test prefill and ignores other hashes", () => {
    expect(parseAddTestHash(addTestHash("Do you ship: worldwide?"))).toBe("Do you ship: worldwide?")
    expect(parseAddTestHash("#website-agents:tests:new?q=Hi")).toBe("Hi")
    expect(parseAddTestHash("#website-agents:test")).toBeNull()
    expect(parseAddTestHash("#website-agents:test:new?q=%20")).toBeNull()
  })
})
