import { describe, expect, it } from "vitest"
import { answeredHint, answeredValue, failingTestCount, goLive, hasKnowledgeItems, setupSteps, todoItems, waitingFor, weekNumbers, type WeekConversation } from "./logic"

const hrefs = { needsPerson: "#a", unanswered: "#b", test: "#c" }

describe("weekNumbers", () => {
  const tracked = "2026-12-13T08:00:00Z"
  const weekStart = "2026-12-14T00:00:00Z"
  const chat = (id: string, status: string, extra: Partial<WeekConversation> = {}): WeekConversation =>
    ({ id, status, created_at: "2026-12-15T10:00:00Z", unanswered_count: 0, unanswered_at: null, ...extra })

  it("shows no percentage without conversations", () => {
    expect(weekNumbers([], [], weekStart, tracked)).toMatchObject({ conversations: 0, answeredPercent: null, passed: 0, rated: 0 })
  })
  it("counts handed-off and needs_human conversations as passed, once", () => {
    const rows = [chat("1", "open"), chat("2", "needs_human"), chat("3", "closed"), chat("4", "open")]
    const n = weekNumbers(rows, ["2", "3", "3", "unknown"], weekStart, tracked)
    expect(n).toMatchObject({ conversations: 4, passed: 2, answered: 2, rated: 4, ratedSince: null, answeredPercent: 50 })
  })
  it("counts a chat flagged Needs a person as passed while auto-reply stays on", () => {
    const rows = [chat("1", "open", { needs_person_at: "2026-12-15T10:02:00Z" }), chat("2", "open")]
    expect(weekNumbers(rows, [], weekStart, tracked)).toMatchObject({ passed: 1, answered: 1 })
  })
  it("does not count a chat with a question the assistant could not answer as answered", () => {
    const rows = [chat("1", "open"), chat("2", "open", { unanswered_count: 2, unanswered_at: "2026-12-15T10:01:00Z" }), chat("3", "open", { unanswered_at: "2026-12-15T10:01:00Z" })]
    expect(weekNumbers(rows, [], weekStart, tracked)).toMatchObject({ answered: 1, rated: 3, answeredPercent: 33 })
  })
  it("rates only chats started since unanswered questions are recorded, and says the window is partial", () => {
    const early = "2026-12-12T09:00:00Z"
    const rows = [
      chat("old-1", "open", { created_at: early }), chat("old-2", "closed", { created_at: early }), chat("old-3", "open", { created_at: early }),
      chat("new-1", "open"), chat("new-2", "open", { unanswered_count: 1 }),
    ]
    const n = weekNumbers(rows, ["old-2"], "2026-12-08T00:00:00Z", tracked)
    // Before: 4 of 5 (80%) because the old chats looked answered. Now: 1 of the 2 rated chats.
    expect(n).toMatchObject({ conversations: 5, passed: 1, rated: 2, answered: 1, answeredPercent: 50, ratedSince: tracked })
  })
  it("has no rate when every chat in the week predates the recording", () => {
    const n = weekNumbers([chat("old", "open", { created_at: "2026-12-12T09:00:00Z" })], [], "2026-12-08T00:00:00Z", tracked)
    expect(n).toMatchObject({ conversations: 1, rated: 0, answeredPercent: null })
  })
})

describe("answeredHint", () => {
  const week = { conversations: 48, answered: 20, rated: 25, ratedSince: null, passed: 9, answeredPercent: 80 }
  it("states the count over a full week", () => {
    expect(answeredHint(week)).toBe("20 of 25 chats, no person needed")
  })
  it("says when the rate covers only part of the week", () => {
    expect(answeredHint({ ...week, ratedSince: "2026-12-13T08:08:35Z" })).toBe("20 of 25 chats since Dec 13, when counting began")
  })
  it("explains an empty rate", () => {
    expect(answeredHint({ ...week, rated: 0, answered: 0, answeredPercent: null, ratedSince: "2026-12-13T08:08:35Z" })).toBe("Counted for chats from Dec 13 on")
  })
  it("shows no percentage while there are too few chats to rate", () => {
    const few = { ...week, rated: 1, answered: 0, answeredPercent: 0 }
    expect(answeredValue(few)).toBe("—")
    expect(answeredHint(few)).toBe("Not enough chats yet: shows from 5, 1 so far")
    expect(answeredValue({ ...week, rated: 5, answered: 4, answeredPercent: 80 })).toBe("80%")
    expect(answeredHint({ ...week, rated: 5, answered: 4, answeredPercent: 80 })).toBe("4 of 5 chats, no person needed")
  })
})

describe("waitingFor", () => {
  const now = Date.parse("2026-12-13T12:00:00Z")
  it("uses minutes, hours, days", () => {
    expect(waitingFor("2026-12-13T11:25:00Z", now)).toBe("35 minutes")
    expect(waitingFor("2026-12-13T09:00:00Z", now)).toBe("3 hours")
    expect(waitingFor("2026-12-09T12:00:00Z", now)).toBe("4 days")
  })
})

describe("todoItems", () => {
  const base = { needsPerson: 0, oldestWaitingSince: null, unanswered: 0, unansweredExample: null, pendingChanges: 0, canPublish: false, failingTests: null }
  it("is empty when nothing needs doing", () => expect(todoItems(base, hrefs)).toEqual([]))
  it("orders people first and links each row", () => {
    const items = todoItems({ ...base, needsPerson: 2, unanswered: 1, unansweredExample: "Is there a PDF?", failingTests: 2, canPublish: true, pendingChanges: 3 }, hrefs)
    expect(items.map((i) => i.id)).toEqual(["needs-person", "unanswered", "tests", "publish"])
    expect(items[0].title).toBe("2 visitors are waiting for you")
    expect(items[1].detail).toContain("Is there a PDF?")
    expect(items[3]).toMatchObject({ publish: true, title: "3 unpublished changes" })
  })
  it("never lists failing tests when there is no QA data", () => {
    expect(todoItems({ ...base, failingTests: null }, hrefs)).toEqual([])
  })
})

describe("setupSteps and goLive", () => {
  const h = { knowledge: "k", test: "t", website: "w" }
  it("marks steps from what is known", () => {
    const steps = setupSteps({ hasKnowledge: true, triedPractice: null, installed: false, hasSite: true }, h)
    expect(steps.map((s) => [s.id, s.done])).toEqual([["knowledge", true], ["website", true], ["practice", false], ["install", false]])
  })
  it("sends a practice chat to the website step until there is a site", () => {
    const practice = (hasSite: boolean) => setupSteps({ hasKnowledge: false, triedPractice: null, installed: null, hasSite }, h).find((s) => s.id === "practice")!
    expect(practice(false).href).toBe("w")
    expect(practice(true).href).toBe("t")
  })
  it("does not count the persona as knowledge", () => {
    expect(hasKnowledgeItems({ persona: {} })).toBe(false)
    expect(hasKnowledgeItems(undefined)).toBe(false)
    expect(hasKnowledgeItems({ persona: {}, "0b0c": {} })).toBe(true)
  })
  it("names what blocks going live", () => {
    const base = { domain: "workoptional.ai", liveVersion: "v2", hasSite: true, enabled: true, installed: true, hasDraft: true }
    expect(goLive(base)).toMatchObject({ state: "live", label: "Answering on workoptional.ai" })
    expect(goLive({ ...base, hasSite: false })).toMatchObject({ state: "blocked", target: "website" })
    expect(goLive({ ...base, liveVersion: "" })).toMatchObject({ state: "blocked", target: "publish" })
    expect(goLive({ ...base, enabled: false })).toMatchObject({ label: expect.stringContaining("Paused") })
  })
})

describe("failingTestCount", () => {
  const item = (key: string) => ({ key, question: key, expectation: "", origin: "owner" as const })
  const result = (key: string, status: "pass" | "fail" | "error") => ({ key, status, answer: null, reason: "", at: "2026-12-12T00:00:00Z" })

  it("counts the failed answers of the latest run, not the ones that couldn't run", () => {
    expect(failingTestCount({
      cases: [item("a"), item("b"), item("c"), item("d")],
      results: [result("a", "pass"), result("b", "fail"), result("c", "error"), result("d", "fail")],
      outcome: "done",
    })).toBe(2)
  })

  it("is null when no run exists, so the to-do row stays out", () => {
    expect(failingTestCount(null)).toBeNull()
  })
})
