import { describe, expect, it } from "vitest"
import { qaOutcome } from "./outcomes"
import type { QaTurn } from "./types"

const turn = { id: "turn", at: "2026-12-12T00:00:00Z", question: "What does the ebook cost?" }
const reply = {
  kind: "reply", text: "US$8.99.", action: "answer", blocked: null, checks: [],
  sources: [{ id: "faq", title: "Ebook price" }], checkRuns: 1, retried: false, confidence: 0.9,
} as const

describe("QA outcomes", () => {
  it("passes an answer with a verified source", () => {
    const sourced: QaTurn = { ...turn, result: { ...reply, sources: [...reply.sources], checks: [] } }
    expect(qaOutcome("grounding", sourced)).toBe("pass")
    expect(qaOutcome("turn_checks", sourced)).toBe("pass")
  })

  it("records checked conversation without grading source grounding", () => {
    const casual: QaTurn = { ...turn, question: "1+1=?", result: {
      ...reply, text: "2", conversational: true, sources: [], checks: [],
    } }
    expect(qaOutcome("service", casual)).toBe("pass")
    expect(qaOutcome("grounding", casual)).toBe("skipped")
    expect(qaOutcome("turn_checks", casual)).toBe("pass")
  })

  it("records a missing provider without passing checks that did not run", () => {
    const error: QaTurn = { ...turn, result: { kind: "error", code: "provider_unconfigured" } }
    expect(qaOutcome("service", error)).toBe("fail")
    expect(qaOutcome("grounding", error)).toBe("skipped")
    expect(qaOutcome("turn_checks", error)).toBe("skipped")
  })

  it("records rejected grounding even when the visitor would see a safe handoff", () => {
    const fallback: QaTurn = { ...turn, result: {
      ...reply, action: "handoff", blocked: "checks_failed", sources: [], checkRuns: 2, retried: true,
      checks: [{ check: "number_not_in_source", detail: "Unsupported amount" }],
    } }
    expect(qaOutcome("service", fallback)).toBe("pass")
    expect(qaOutcome("grounding", fallback)).toBe("fail")
    expect(qaOutcome("turn_checks", fallback)).toBe("fail")
  })
})
