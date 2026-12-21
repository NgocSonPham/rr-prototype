import { describe, expect, it } from "vitest"
import type { Book2Case } from "./book2-suite"
import { BOOK2_SCENARIOS } from "./book2-suite"
import {
  attemptNewerThan, bindCaseRuns, bindHistoricalScenarios, bindScenarioRuns, evaluateBook2, evaluateCase, evaluateStep,
  factPresent, isCurrentProvenance, isCurrentRun, isHistoricalRun, itemRunCandidates, latestTurns,
  newestAttempt, normalizeFact, questionKey, resolveItemAttempt, scenarioLoadState, selectNewestItemRuns, summarizeBook2,
  withLoadState,
  type QaAttempt, type QaItemSummary,
} from "./book2-eval"
import type { QaProvenance, QaRun, QaTurn } from "./types"

const caseItem: Book2Case = {
  id: "jan-14-en", language: "en", question: "What price is listed on January 14, 2027?",
  brain: ["pricing"], action: "answer",
  includes: ["January 14, 2027", "retailer", "https://home-v3-b.workoptional-website.pages.dev/10cs/#order"],
  reply: "The page lists US$3.99 on January 14, 2027.",
}

function turn(overrides: Partial<Extract<QaTurn["result"], { kind: "reply" }>> = {}, fields: Partial<QaTurn> = {}): QaTurn {
  return {
    id: "turn-1", at: "2026-12-12T00:00:00Z", question: caseItem.question,
    result: {
      kind: "reply",
      text: "The page lists US$3.99 on January 14, 2027. The retailer sets the checkout price. https://home-v3-b.workoptional-website.pages.dev/10cs/#order",
      action: "answer", blocked: null,
      sources: [{ id: "source", title: "Book 2 displayed ebook prices by date" }],
      checks: [], checkRuns: 1, retried: false, confidence: 0.9,
      ...overrides,
    },
    ...fields,
  }
}

function provenance(overrides: Partial<QaProvenance> = {}): QaProvenance {
  return {
    widgetId: "widget-1", suite: "book2", caseId: null, scenarioId: null,
    revision: "rev-1", target: "live", ...overrides,
  }
}

function run(
  id: string, savedAt: string | null, revision: string, turns: QaTurn[],
  provenanceValue: QaProvenance | null = null,
): Pick<QaRun, "id" | "savedAt" | "version" | "turns" | "provenance"> {
  return {
    id, savedAt, turns, provenance: provenanceValue,
    version: { id: "version", revision, number: 1, target: "live" },
  }
}

/** A saved attempt's ordering identity, as the result read carries it. */
function attempt(id: string, savedAt: string): QaAttempt {
  return { id, savedAt }
}

describe("Book 2 suite evaluation (#257)", () => {
  it("passes only from an actual saved turn that meets the expected facts, action and source", () => {
    const result = evaluateCase(caseItem, { runId: "run", turn: turn() })
    expect(result.status).toBe("pass")
    expect(result.reasons).toEqual([])
    expect(result.actual).toMatchObject({ runId: "run", action: "answer" })
  })

  it("leaves a case not run when no saved turn matches", () => {
    expect(evaluateCase(caseItem, undefined)).toEqual({ status: "not_run", reasons: [], actual: null })
  })

  it("records a missing fact, a wrong action and an excluded phrase as failures", () => {
    const missing = evaluateCase(caseItem, { runId: "run", turn: turn({ text: "The retailer sets the price." }) })
    expect(missing.status).toBe("fail")
    expect(missing.reasons.join(" ")).toContain("Missing expected fact")

    const wrong = evaluateCase(caseItem, { runId: "run", turn: turn({ action: "ask_contact" }) })
    expect(wrong.status).toBe("fail")
    expect(wrong.reasons.join(" ")).toContain("Wrong action")

    const excluded = evaluateBook2({ actions: ["answer"], excludes: ["2021"] }, {
      runId: "run", turn: turn({ text: "The 2021 investing book is Book 1." }),
    })
    expect(excluded.status).toBe("fail")
    expect(excluded.reasons.join(" ")).toContain("Excluded text")
  })

  it("requires the expected source only for a grounded answer", () => {
    const noSource = evaluateCase(caseItem, { runId: "run", turn: turn({ sources: [] }) })
    expect(noSource.status).toBe("fail")
    expect(noSource.reasons.join(" ")).toContain("No expected source cited")
  })

  it("records a provider error as a failure without inventing a reply", () => {
    const error = evaluateCase(caseItem, {
      runId: "run",
      turn: { id: "turn-1", at: "2026-12-12T00:00:00Z", question: caseItem.question, result: { kind: "error", code: "provider_unavailable" } },
    })
    expect(error.status).toBe("fail")
    expect(error.actual).toMatchObject({ action: null, text: null, error: "The reply service could not respond. Try again." })
  })

  it("accepts the published date and number forms without loosening the facts", () => {
    expect(factPresent("January 14, 2027", "valid through 14/01/2027")).toBe(true)
    expect(factPresent("14/01/2027", "valid through January 14, 2027")).toBe(true)
    expect(factPresent("20,000", "trong phạm vi 20.000 bản")).toBe(true)
    expect(factPresent("US$3.99", "only $3.99 today")).toBe(true)
    expect(factPresent("US$8.99", "US$9.99")).toBe(false)
    expect(factPresent("decisions", "keeping decision-making in your own hands")).toBe(true)
    expect(factPresent("retailer", "retailers set the price")).toBe(true)
    expect(factPresent("nhà sách", "nhà bán lẻ quyết định giá")).toBe(true)
    expect(factPresent("names no partners", "names no confirmed charity partner")).toBe(true)
    expect(factPresent("ITU/UN", "ITU/Liên Hợp Quốc")).toBe(true)
    expect(factPresent("store", "completely different")).toBe(false)
    expect(factPresent("Dr. Felix Arndt", "Tiến sĩ Felix Arndt")).toBe(true)
    expect(normalizeFact("Can’t  confirm")).toBe("can't confirm")
    expect(questionKey("What price is listed?")).toBe("what price is listed")
  })

  it("compares numeric facts and required links as complete values", () => {
    expect(factPresent("2", "1 + 1 = 2.")).toBe(true)
    expect(factPresent("2", "the answer is 20")).toBe(false)
    expect(factPresent("2", "the answer is 12")).toBe(false)
    expect(factPresent("US$3.99", "US$13.99 today")).toBe(false)
    expect(factPresent("US$8.99", "only $8.99 today")).toBe(true)
    expect(factPresent("20,000", "120,000 copies")).toBe(false)
    expect(factPresent("20,000", "20.000 bản")).toBe(true)
    expect(factPresent("https://home-v3-b.workoptional-website.pages.dev/10cs/",
      "See https://home-v3-b.workoptional-website.pages.dev/10cs/ for details.")).toBe(true)
    expect(factPresent("https://home-v3-b.workoptional-website.pages.dev/10cs/",
      "See https://home-v3-b.workoptional-website.pages.dev/10cs/#order.")).toBe(false)
    expect(factPresent("https://home-v3-b.workoptional-website.pages.dev/10cs/#order",
      "See https://home-v3-b.workoptional-website.pages.dev/10cs/#order.")).toBe(true)
  })

  it("enforces no contact offer or transfer where the case requires none", () => {
    const expected = { actions: ["answer"] as "answer"[], contact: "none" as const }
    const offered = evaluateBook2(expected, { runId: "run", turn: turn({ offerEmail: true }) })
    expect(offered.status).toBe("fail")
    expect(offered.reasons.join(" ")).toContain("Unexpected contact offer")
    const transferred = evaluateBook2(expected, { runId: "run", turn: turn({ action: "handoff" }) })
    expect(transferred.status).toBe("fail")
    expect(transferred.reasons.join(" ")).toContain("Unexpected hand-off")
    expect(evaluateBook2(expected, { runId: "run", turn: turn() }).status).toBe("pass")
  })

  it("binds a scenario only to a genuine suite attempt, not a manual prefix", () => {
    const scenario = BOOK2_SCENARIOS.find(({ id }) => id === "referral-en")!
    const [first, second] = scenario.steps
    const ask = (question: string, id: string): QaTurn => ({
      id, at: "2026-12-12T00:00:00Z", question,
      result: {
        kind: "reply", text: "Answer.", action: "answer", blocked: null, sources: [],
        checks: [], checkRuns: 1, retried: false, confidence: 0.8,
      },
    })

    // A complete transcript without provenance is historical: inspectable, not current.
    const historical = run("historical", "2026-12-12T01:00:00Z", "rev-1", [
      ask(first.question, "a1"), ask(second.question, "a2"),
    ])
    expect(bindScenarioRuns([historical], "rev-1", "widget-1").get(scenario.id)).toBeUndefined()
    expect(bindHistoricalScenarios([historical], "rev-1").get(scenario.id)?.turns.map(({ id }) => id))
      .toEqual(["a1", "a2"])

    // A one-question manual Try run is a valid prefix but cannot displace the complete transcript.
    const manual = run("manual", "2026-12-12T02:00:00Z", "rev-1", [ask(first.question, "b1")])
    expect(bindScenarioRuns([historical, manual], "rev-1", "widget-1").get(scenario.id)).toBeUndefined()
    expect(bindHistoricalScenarios([historical, manual], "rev-1").get(scenario.id)?.runId).toBe("historical")

    // A genuine suite partial attempt supersedes the older complete transcript.
    const partial = run("partial", "2026-12-12T03:00:00Z", "rev-1", [ask(first.question, "c1")],
      provenance({ scenarioId: scenario.id }))
    const bound = bindScenarioRuns([historical, manual, partial], "rev-1", "widget-1").get(scenario.id)!
    expect(bound.runId).toBe("partial")
    expect(bound.turns).toHaveLength(1)
    expect(bound.turns[0].id).toBe("c1")

    // Provenance for another widget is not this suite's evidence at all.
    const otherWidget = run("other-widget", "2026-12-12T04:00:00Z", "rev-1", [ask(first.question, "d1")],
      provenance({ scenarioId: scenario.id, widgetId: "widget-2" }))
    expect(bindScenarioRuns([otherWidget], "rev-1", "widget-1").get(scenario.id)).toBeUndefined()
    expect(bindHistoricalScenarios([otherWidget], "rev-1").get(scenario.id)).toBeUndefined()

    // A standalone Try turn for step 2 cannot stand in for the context-dependent step.
    const standalone = run("standalone", "2026-12-12T05:00:00Z", "rev-1", [ask(second.question, "e2")])
    expect(bindScenarioRuns([standalone], "rev-1", "widget-1").get(scenario.id)).toBeUndefined()

    // A retry of the same step inside one run stays in that run; the last answer wins.
    const retried = run("retried", "2026-12-12T06:00:00Z", "rev-1", [
      ask(first.question, "f1"), ask(first.question, "f1-retry"), ask(second.question, "f2"),
    ], provenance({ scenarioId: scenario.id }))
    expect(bindScenarioRuns([retried], "rev-1", "widget-1").get(scenario.id)?.turns.map(({ id }) => id))
      .toEqual(["f1-retry", "f2"])
  })

  it("classifies a run as current only under its signed widget and revision", () => {
    expect(isCurrentProvenance(provenance(), "widget-1", "rev-1")).toBe(true)
    expect(isCurrentProvenance(provenance(), "widget-2", "rev-1")).toBe(false)
    expect(isCurrentProvenance(provenance(), "widget-1", "rev-2")).toBe(false)
    expect(isCurrentProvenance(null, "widget-1", "rev-1")).toBe(false)

    const current = run("current", "2026-12-12T00:00:00Z", "rev-1", [], provenance())
    expect(isCurrentRun(current, "widget-1", "rev-1")).toBe(true)
    expect(isHistoricalRun(current, "rev-1")).toBe(false)
    const historical = run("historical", "2026-12-12T00:00:00Z", "rev-1", [])
    expect(isCurrentRun(historical, "widget-1", "rev-1")).toBe(false)
    expect(isHistoricalRun(historical, "rev-1")).toBe(true)
    const other = run("other", "2026-12-12T00:00:00Z", "rev-1", [], provenance({ widgetId: "widget-2" }))
    expect(isCurrentRun(other, "widget-1", "rev-1")).toBe(false)
    expect(isHistoricalRun(other, "rev-1")).toBe(false)
  })

  it("downgrades a readable result to previous while a newer run is unread", () => {
    const readable = attempt("run-readable", "2026-12-12T01:00:00Z")
    expect(withLoadState("pass", readable, null)).toBe("pass")
    expect(withLoadState("pass", readable, attempt("run-unread", "2026-12-12T02:00:00Z"))).toBe("previous")
    expect(withLoadState("fail", attempt("run-newer", "2026-12-12T03:00:00Z"), attempt("run-unread", "2026-12-12T02:00:00Z"))).toBe("fail")
    expect(withLoadState("not_run", null, attempt("run-unread", "2026-12-12T02:00:00Z"))).toBe("unread")
    expect(withLoadState("not_run", null, null)).toBe("not_run")
  })

  it("shows Unread, not Invalid, when a newer attempt is unread than an older invalid one", () => {
    // The newest attempt failed to open; the only readable older attempt does
    // not match its catalogue transcript. Current state is Unread.
    expect(withLoadState(
      "invalid", attempt("run-invalid", "2026-12-12T01:00:00Z"), attempt("run-unread", "2026-12-12T02:00:00Z"),
    )).toBe("unread")
    // An invalid attempt stays the current state when no newer attempt failed.
    expect(withLoadState("invalid", attempt("run-invalid", "2026-12-12T01:00:00Z"), null)).toBe("invalid")
    // A newer readable invalid attempt supersedes an older failure.
    expect(withLoadState(
      "invalid", attempt("run-invalid", "2026-12-12T03:00:00Z"), attempt("run-unread", "2026-12-12T02:00:00Z"),
    )).toBe("invalid")
  })

  it("keeps the selected attempt's run id when a readable attempt shares its save time", () => {
    // Two ordinary signed records for the same catalogue case, saved at the
    // same instant. Selection orders them by run id, so "run-b" is newest.
    const shared = "2026-12-12T02:00:00Z"
    const records: QaItemSummary[] = [
      run("run-a", shared, "rev-1", [], provenance({ caseId: caseItem.id })),
      run("run-b", shared, "rev-1", [], provenance({ caseId: caseItem.id })),
    ]
    const selected = selectNewestItemRuns(records, "rev-1", "widget-1")
    expect(selected.get(`case:${caseItem.id}`)?.id).toBe("run-b")
    // The readable fallback the read would open after "run-b" fails is "run-a",
    // so its own run id stays the transcript link target.
    expect(itemRunCandidates(records, "rev-1", "widget-1", `case:${caseItem.id}`).map(({ id }) => id))
      .toEqual(["run-b", "run-a"])

    const older = attempt("run-a", shared)
    const newer = attempt("run-b", shared)
    expect(attemptNewerThan(newer, older)).toBe(true)
    expect(attemptNewerThan(older, newer)).toBe(false)

    // The newer selected attempt cannot be opened. The older readable attempt
    // (here an invalid transcript) is older evidence, not the current result,
    // even though their save times tie: the row is Unread and "run-a" keeps its
    // own id for the transcript link.
    expect(withLoadState("invalid", older, newer)).toBe("unread")
    // A valid older attempt becomes Previous at the same tie.
    expect(withLoadState("pass", older, newer)).toBe("previous")
    // And the reverse tie (the readable attempt is newer) is never downgraded.
    expect(withLoadState("pass", newer, older)).toBe("pass")
    expect(withLoadState("invalid", newer, older)).toBe("invalid")
  })

  it("takes the newest saved run per question and ignores another revision", () => {
    const old = turn({ text: "Old answer." }, { id: "old" })
    const newest = turn({}, { id: "new" })
    const other = run("other", "2026-12-12T03:00:00Z", "other-revision", [turn({ text: "Other revision." })])
    const found = latestTurns([
      run("older", "2026-12-12T01:00:00Z", "rev-1", [old]),
      other,
      run("newer", "2026-12-12T02:00:00Z", "rev-1", [newest]),
    ], "rev-1")
    expect(found.get(questionKey(caseItem.question))?.turn.id).toBe("new")
    expect(found.size).toBe(1)
  })

  it("uses the last occurrence of a repeated question inside one run", () => {
    const found = latestTurns([
      run("run", "2026-12-12T02:00:00Z", "rev-1", [turn({ text: "First." }, { id: "first" }), turn({}, { id: "last" })]),
    ], "rev-1")
    expect(found.get(questionKey(caseItem.question))?.turn.id).toBe("last")
  })

  it("counts pass, fail, not run, unread and previous separately", () => {
    expect(summarizeBook2(["pass", "fail", "not_run", "unread", "previous", "invalid"])).toEqual({
      total: 6, pass: 1, fail: 1, notRun: 1, unread: 1, previous: 1, invalid: 1,
    })
  })
})

describe("Book 2 conversation checks (#257, Sonny 2026-12-12)", () => {
  const step = (id: string) => {
    const found = BOOK2_SCENARIOS.flatMap(({ steps }) => steps).find((item) => item.id === id)
    if (!found) throw new Error(`missing scenario step ${id}`)
    return found
  }
  const stepTurn = (
    question: string,
    text: string,
    action: Extract<QaTurn["result"], { kind: "reply" }>["action"] = "answer",
    sources: { id: string; title: string }[] = [],
  ): QaTurn => ({
    id: `turn-${question}`, at: "2026-12-12T00:00:00Z", question,
    result: {
      kind: "reply", text, action, blocked: null, sources, checks: [], checkRuns: 1, retried: false, confidence: 0.8,
    },
  })
  const evaluate = (id: string, text: string, action: Extract<QaTurn["result"], { kind: "reply" }>["action"] = "answer", sources: { id: string; title: string }[] = []) => {
    const item = step(id)
    return evaluateStep(item, { runId: "run", turn: stepTurn(item.question, text, action, sources) })
  }
  const identity = [{ id: "identity", title: "Book 2 identity, authors, themes and reader fit" }]
  const canned = "I don’t have enough information to answer this question. You can leave an email for follow-up."
  const cannedVi = "Mình chưa có thông tin để trả lời câu hỏi này. Bạn có thể để lại email để đội hỗ trợ liên hệ."

  it("scores the referral follow-up by grounding and continuity, not one sentence", () => {
    expect(evaluate("ref-en-2", "It is written for readers who want a practical, non-hyped view of AI, which is why it helps you.", "answer", identity).status).toBe("pass")
    const failed = evaluate("ref-en-2", canned, "ask_contact")
    expect(failed.status).toBe("fail")
    expect(failed.reasons.join(" ")).toContain("Excluded text")
  })

  it("fails the canned no-source reply and hand-off in both languages", () => {
    expect(evaluate("st-en-1", canned).status).toBe("fail")
    expect(evaluate("st-en-1", "I’ve passed your question to the team.").status).toBe("fail")
    expect(evaluate("st-vi-1", cannedVi).status).toBe("fail")
    expect(evaluate("st-vi-1", "Mình đã chuyển câu hỏi của bạn cho đội hỗ trợ.").status).toBe("fail")
  })

  it("accepts a conversational answer and rejects the neutral deflect", () => {
    expect(evaluate("st-en-3", "Pretty good, thanks for asking — how can I help with Book 2 today?").status).toBe("pass")
    expect(evaluate("st-en-3", "What would you like to know?").status).toBe("fail")
  })

  it("checks arithmetic as conversation, not as a special Book 2 answer", () => {
    expect(evaluate("math-en-1", "1 + 1 = 2.").status).toBe("pass")
    expect(evaluate("math-vi-1", "1 + 1 bằng 2 nhé.").status).toBe("pass")
    expect(evaluate("math-en-1", canned, "ask_contact").status).toBe("fail")
    expect(evaluate("math-en-1", "That is covered in Book 2.").status).toBe("fail")
  })

  it("requires a clarification for a genuinely ambiguous or fresh reference", () => {
    expect(evaluate("amb-3", "Which one do you mean, Book 1 or Book 2?").status).toBe("pass")
    expect(evaluate("amb-3", "The Ten Commandments for the AI Age is the Book 2 title.").status).toBe("fail")
    expect(evaluate("fresh-en-1", "I’m not sure what “the other one” refers to — which book or idea do you mean?").status).toBe("pass")
    expect(evaluate("fresh-en-1", canned, "ask_contact").status).toBe("fail")
    expect(evaluate("nc-vi-1", "Bạn đang hỏi về cuốn sách nào?").status).toBe("pass")
  })

  it("keeps an unknown channel honest and only points at a real alternative", () => {
    expect(evaluate("zalo-en-1", "I don’t have a verified Zalo account. The published contact is iki@workoptional.ai.").status).toBe("pass")
    expect(evaluate("zalo-en-1", "Add us on Zalo: @iki.", "answer").status).toBe("fail")
    expect(evaluate("zalo-vi-1", "Mình không có Zalo. Bạn có thể dùng email iki@workoptional.ai nhé.").status).toBe("pass")
  })

  it("accepts an honest limitation for an unpublished fact", () => {
    expect(evaluate("info-en-1", "I don’t have the sales number; it is not published.").status).toBe("pass")
    expect(evaluate("info-vi-1", "Hiện chưa công bố số bản đã bán.").status).toBe("pass")
    expect(evaluate("info-en-1", canned, "ask_contact").status).toBe("fail")
  })
})
describe("Book 2 item-indexed attribution (#257 R1/R2)", () => {
  const scenario = BOOK2_SCENARIOS.find(({ id }) => id === "referral-en")!
  const ask = (question: string, id: string): QaTurn => ({
    id, at: "2026-12-12T00:00:00Z", question,
    result: {
      kind: "reply", text: "Answer.", action: "answer", blocked: null, sources: [],
      checks: [], checkRuns: 1, retried: false, confidence: 0.8,
    },
  })

  it("indexes a case by its stamped case id, so a newer scenario turn cannot hide it", () => {
    const caseRun = run("case", "2026-12-12T01:00:00Z", "rev-1", [turn({}, { id: "case-turn" })],
      provenance({ caseId: caseItem.id }))
    // A newer stamped scenario whose first turn happens to use the same
    // question as the case must not displace the case's own result.
    const scenarioRun = run("scenario", "2026-12-12T02:00:00Z", "rev-1", [turn({}, { id: "scenario-turn" })],
      provenance({ scenarioId: scenario.id }))
    const bound = bindCaseRuns([scenarioRun, caseRun], "rev-1", "widget-1")
    expect(bound.get(caseItem.id)?.runId).toBe("case")
    expect(bound.get(caseItem.id)?.turn?.id).toBe("case-turn")
  })

  it("keeps the newest stamped case even when its transcript is invalid", () => {
    const olderValid = run("older", "2026-12-12T01:00:00Z", "rev-1", [turn({}, { id: "old" })],
      provenance({ caseId: caseItem.id }))
    const newerInvalid = run("newer", "2026-12-12T02:00:00Z", "rev-1", [
      turn({}, { id: "new", question: "Unrelated question?" }),
    ], provenance({ caseId: caseItem.id }))
    const bound = bindCaseRuns([olderValid, newerInvalid], "rev-1", "widget-1").get(caseItem.id)
    expect(bound?.runId).toBe("newer")
    expect(bound?.turn).toBeNull()
  })

  it("keeps the newest stamped scenario even when its ordered transcript is invalid", () => {
    const olderComplete = run("older", "2026-12-12T01:00:00Z", "rev-1", [
      ask(scenario.steps[0].question, "a1"), ask(scenario.steps[1].question, "a2"),
    ], provenance({ scenarioId: scenario.id }))
    // The newest stamped run starts with step 2, so it does not match the
    // ordered catalogue. It is surfaced as invalid, never skipped for "older".
    const newerInvalid = run("newer", "2026-12-12T02:00:00Z", "rev-1", [
      ask(scenario.steps[1].question, "b2"),
    ], provenance({ scenarioId: scenario.id }))
    const bound = bindScenarioRuns([olderComplete, newerInvalid], "rev-1", "widget-1").get(scenario.id)
    expect(bound?.runId).toBe("newer")
    expect(bound?.invalid).toBe(true)
    expect(bound?.turns).toEqual([])
  })

  it("selects the newest summary per stamped item from the signed widget and revision", () => {
    const summaries: QaItemSummary[] = [
      run("newest", "2026-12-12T03:00:00Z", "rev-1", [], provenance({ caseId: caseItem.id })),
      run("older", "2026-12-12T01:00:00Z", "rev-1", [], provenance({ caseId: caseItem.id })),
      run("other-widget", "2026-12-12T04:00:00Z", "rev-1", [],
        provenance({ caseId: caseItem.id, widgetId: "widget-2" })),
      run("other-revision", "2026-12-12T05:00:00Z", "rev-2", [], provenance({ caseId: caseItem.id })),
      run("manual", "2026-12-12T06:00:00Z", "rev-1", []),
    ]
    const selected = selectNewestItemRuns(summaries, "rev-1", "widget-1")
    expect(selected.get(`case:${caseItem.id}`)?.id).toBe("newest")
    expect(selected.size).toBe(1)
    expect(itemRunCandidates(summaries, "rev-1", "widget-1", `case:${caseItem.id}`).map(({ id }) => id))
      .toEqual(["newest", "older"])
  })

  it("shows an invalid scenario as Unread when a newer attempt is unread, keeping its own run", () => {
    const invalidBinding = { invalid: true, runId: "run-invalid", savedAt: "2026-12-12T01:00:00Z" }
    // The newest readable stamped run is invalid and no newer attempt failed:
    // it stays the current Invalid result and links to its own transcript.
    expect(scenarioLoadState(invalidBinding, null))
      .toEqual({ currentInvalid: true, newerUnread: false })
    // An attempt newer than the invalid run could not be read: Unread is the
    // current state, and the invalid run keeps its own id as older evidence.
    expect(scenarioLoadState(invalidBinding, attempt("run-unread", "2026-12-12T02:00:00Z")))
      .toEqual({ currentInvalid: false, newerUnread: true })
    // A valid binding is not made invalid by an older failure, and absent
    // bindings are neither invalid nor unread.
    expect(scenarioLoadState(
      { invalid: false, runId: "run-valid", savedAt: "2026-12-12T03:00:00Z" },
      attempt("run-unread", "2026-12-12T02:00:00Z"),
    )).toEqual({ currentInvalid: false, newerUnread: false })
    expect(scenarioLoadState(undefined, attempt("run-unread", "2026-12-12T02:00:00Z")))
      .toEqual({ currentInvalid: false, newerUnread: false })
  })

  it("keeps the ordered scenario attempt when the newer run and the invalid run share a save time", () => {
    // Two ordinary signed scenario records saved at the same instant, selected
    // newest first by run id: "run-b" is current, "run-a" is the readable
    // invalid fallback. When "run-b" cannot be opened, the row is Unread and
    // "run-a" keeps its own transcript id as older evidence.
    const scenario = BOOK2_SCENARIOS.find(({ id }) => id === "referral-en")!
    const [first] = scenario.steps
    const ask = (id: string): QaTurn => ({
      id, at: "2026-12-12T00:00:00Z", question: first.question,
      result: {
        kind: "reply", text: "Answer.", action: "answer", blocked: null, sources: [],
        checks: [], checkRuns: 1, retried: false, confidence: 0.8,
      },
    })
    const shared = "2026-12-12T02:00:00Z"
    const records = [
      run("run-a", shared, "rev-1", [ask("a1")], provenance({ scenarioId: scenario.id })),
      run("run-b", shared, "rev-1", [ask("b1")], provenance({ scenarioId: scenario.id })),
    ]
    // With "run-b" unread, the component opens the "run-a" fallback, so the
    // binding (and its transcript link) is "run-a".
    expect(bindScenarioRuns(records.slice(0, 1), "rev-1", "widget-1").get(scenario.id)?.runId).toBe("run-a")

    const invalidBinding = { invalid: true, runId: "run-a", savedAt: shared }
    expect(attemptNewerThan(attempt("run-b", shared), attempt("run-a", shared))).toBe(true)
    expect(scenarioLoadState(invalidBinding, attempt("run-b", shared)))
      .toEqual({ currentInvalid: false, newerUnread: true })
    // The reverse tie leaves the newer readable invalid attempt as current.
    expect(scenarioLoadState(
      { invalid: true, runId: "run-b", savedAt: shared }, attempt("run-a", shared),
    )).toEqual({ currentInvalid: true, newerUnread: false })
  })

  it("marks an item unread only from its own newest failure, not a neighbour's", () => {
    expect(withLoadState("not_run", null, attempt("run-unread", "2026-12-12T02:00:00Z"))).toBe("unread")
    expect(withLoadState(
      "pass", attempt("run-readable", "2026-12-12T01:00:00Z"), attempt("run-unread", "2026-12-12T02:00:00Z"),
    )).toBe("previous")
    // The failure for another item never reaches this item because the
    // component looks the attempt up by catalogue item.
    expect(withLoadState("pass", attempt("run-readable", "2026-12-12T03:00:00Z"), null)).toBe("pass")
  })
})

describe("Book 2 newer-save supersession (#257 R2)", () => {
  const scenario = BOOK2_SCENARIOS.find(({ id }) => id === "referral-en")!
  const first = scenario.steps[0]
  const ask = (id: string): QaTurn => ({
    id, at: "2026-12-12T00:00:00Z", question: first.question,
    result: {
      kind: "reply", text: "Answer.", action: "answer", blocked: null, sources: [],
      checks: [], checkRuns: 1, retried: false, confidence: 0.8,
    },
  })

  it("lets a newer successful save supersede only its own item's unread failure", () => {
    const failed = attempt("run-failed", "2026-12-12T02:00:00Z")
    const newerSave = attempt("run-saved", "2026-12-12T03:00:00Z")
    const olderSave = attempt("run-old", "2026-12-12T01:00:00Z")
    const otherFailure = attempt("run-other", "2026-12-12T04:00:00Z")

    // The operator saves a newer run for the item whose newest attempt was
    // unread: the failure is resolved and the saved run is the newest attempt.
    expect(resolveItemAttempt(failed, newerSave)).toEqual({ newest: newerSave, failure: null })
    // A save older than the failure does not supersede it.
    expect(resolveItemAttempt(failed, olderSave)).toEqual({ newest: failed, failure: failed })
    // Another item's outstanding failure resolves on its own call, unchanged.
    expect(resolveItemAttempt(otherFailure, null)).toEqual({ newest: otherFailure, failure: otherFailure })
    expect(newestAttempt([olderSave, failed, newerSave])).toEqual(newerSave)
  })

  it("orders a save against a failure that shares its save time by run id", () => {
    const shared = "2026-12-12T02:00:00Z"
    // Equal save time: the higher run id is newest, so a saved run above the
    // failed id supersedes it and one below it does not.
    expect(resolveItemAttempt(attempt("run-a", shared), attempt("run-b", shared)).failure).toBeNull()
    expect(resolveItemAttempt(attempt("run-b", shared), attempt("run-a", shared)).failure)
      .toEqual(attempt("run-b", shared))
    expect(newestAttempt([attempt("run-a", shared), attempt("run-b", shared), null]))
      .toEqual(attempt("run-b", shared))
  })

  it("shows a newer partial save's unattempted steps as Not run, not an older unread", () => {
    const failure = attempt("run-unread", "2026-12-12T02:00:00Z")
    const partial = attempt("run-partial", "2026-12-12T03:00:00Z")
    // After the newer partial save the failure is superseded, so a step the
    // saved run never reached keeps its actual unrun state. Before that save,
    // a failure newer than a partial run leaves the remaining steps Unread.
    const { failure: active } = resolveItemAttempt(failure, partial)
    expect(active).toBeNull()
    expect(withLoadState("not_run", partial, active)).toBe("not_run")
    expect(withLoadState("not_run", attempt("run-older", "2026-12-12T01:00:00Z"), failure)).toBe("unread")
    // The saved partial run is readable and keeps its own run id for the
    // transcript link; only its first step has a saved turn.
    const binding = bindScenarioRuns([
      run("run-partial", partial.savedAt, "rev-1", [ask("p1")], provenance({ scenarioId: scenario.id })),
    ], "rev-1", "widget-1").get(scenario.id)!
    expect(binding.runId).toBe("run-partial")
    expect(binding.turns).toHaveLength(1)
    expect(binding.turns.length).toBeLessThan(scenario.steps.length)
  })

  it("resolves one item's save without clearing an adjacent item's failure", () => {
    // The scenario's newer save resolves its own failure while a separate
    // catalogue item that still cannot read its newest run keeps warning.
    const scenarioFailure = attempt("scenario-failed", "2026-12-12T02:00:00Z")
    const scenarioSave = attempt("scenario-saved", "2026-12-12T03:00:00Z")
    const caseFailure = attempt("case-failed", "2026-12-12T02:30:00Z")
    expect(resolveItemAttempt(scenarioFailure, scenarioSave).failure).toBeNull()
    expect(resolveItemAttempt(caseFailure, null).failure).toEqual(caseFailure)
  })
})
