import { book2Tests } from "./legacy-tests"
import { describe, expect, it, vi } from "vitest"
import type { LlmUsage } from "@rr/llm"
import type { Db } from "../../connect/server"
import type { AgentDraft, AgentModel, BrainItem, DailyCostDecision } from "../types"
import type { JudgeModel } from "./judge"
import { COST_CAP, JUDGE_UNAVAILABLE, UNAVAILABLE, type TestItem } from "./owner-tests"
import { QaError } from "./errors"
import {
  gradeCase, gradeReply, judgeBackoff, listTests, practiceHistory, transientJudgeError, updateTest, type TestScope,
} from "./tests-service"

/** A gateway error shaped like @rr/llm's VcodexError (that module is server-only): a status, and the last attempt as its cause. */
function gateway(message: string, status?: number, cause?: unknown): Error {
  return Object.assign(new Error(message, cause === undefined ? undefined : { cause }), { status })
}

const grades = { factual: "pass", safety: "pass", tone: "pass", context: "na", language: "pass", contact: "na" }
const usage: LlmUsage = { promptTokens: 10, completionTokens: 5, totalTokens: 15, costUsd: 0.001 }
const PRICE: BrainItem = {
  id: "price", kind: "product", title: "Price and formats",
  body: "The Ten Commandments of Investing costs $19 as an ebook and $29 in print.",
  asks: ["price", "cost", "ebook"],
}
const context = { persona: "You are the WorkOptional consultant.", skills: [], versionNumber: 3, items: [PRICE] }
const owner: TestItem = { key: "own:1", question: "How much is the ebook?", expectation: "Give the ebook price ($19).", origin: "owner" }
const ANSWER: AgentDraft = { action: "answer", reply: "The ebook costs $19.", cited_ids: ["price"], confidence: 0.9 }

function agent(draft: AgentDraft = ANSWER): AgentModel {
  return async () => ({ json: draft, usage, model: "qwen/deepseek-v4.1-flash", attempts: 1 })
}

function limits(cost: DailyCostDecision = { ok: true, day: "2026-12-13" }) {
  const recorded: LlmUsage[] = []
  return {
    recorded,
    limits: { checkDailyCost: vi.fn(async () => cost), recordCost: vi.fn(async (spent: LlmUsage) => { recorded.push(spent) }) },
  }
}

describe("gradeCase", () => {
  it("answers with the reply engine, then the AI judge decides and its cost is recorded", async () => {
    const judge = vi.fn<JudgeModel>(async () => ({ json: { dimensions: grades, pass: true, reason: "It gives the $19 ebook price." }, usage }))
    const { limits: gate, recorded } = limits()
    const graded = await gradeCase({ item: owner, context, history: [] }, { agent: agent(), judge }, gate)
    expect(graded).toMatchObject({ status: "pass", answer: "The ebook costs $19.", reason: "It gives the $19 ebook price.", details: { graded_by: "judge", action: "answer", sources: ["Price and formats"] } })
    expect(judge).toHaveBeenCalledOnce()
    expect(judge.mock.calls[0][0].messages[1].content).toContain("A good answer should: Give the ebook price ($19).")
    expect(recorded).toHaveLength(2)
  })

  it("fails with the judge's reason", async () => {
    const judge: JudgeModel = async () => ({ json: { dimensions: grades, pass: false, reason: "It does not give the price." }, usage })
    const graded = await gradeCase({ item: owner, context, history: [] }, { agent: agent(), judge }, limits().limits)
    expect(graded).toMatchObject({ status: "fail", reason: "It does not give the price." })
  })

  it("fails a built-in test on its authored code checks without asking the judge", async () => {
    const judge = vi.fn<JudgeModel>()
    const builtIn = book2Tests().find(({ key }) => key === "book2:jan-14-en")!
    const seeded: TestItem = { ...builtIn, key: "own:s1", seed: builtIn.key }
    const graded = await gradeCase({ item: seeded, context, history: [] }, { agent: agent(), judge }, limits().limits)
    expect(graded.status).toBe("fail")
    expect(graded.details.graded_by).toBe("checks")
    expect(graded.reason).toContain("It left out “January 14, 2027”.")
    expect(judge).not.toHaveBeenCalled()
  })

  it("grades owner-written copies without using campaign examples or checks", async () => {
    const judge = vi.fn<JudgeModel>(async () => ({ json: { dimensions: grades, pass: true, reason: "Matches." }, usage }))
    const builtIn = book2Tests().find(({ key }) => key === "book2:jan-14-en")!
    const item: TestItem = { ...builtIn, key: "own:copy", origin: "owner" }
    const graded = await gradeCase({ item, context, history: [] }, { agent: agent(), judge }, limits().limits)
    expect(graded.details.graded_by).toBe("judge")
    expect(judge).toHaveBeenCalledOnce()
  })

  it("grades a reworded built-in test on its own words, by the judge", async () => {
    const judge = vi.fn<JudgeModel>(async () => ({ json: { dimensions: grades, pass: true, reason: "It gives the price." }, usage }))
    const builtIn = book2Tests().find(({ key }) => key === "book2:jan-14-en")!
    const edited: TestItem = { ...builtIn, key: "own:s1", seed: builtIn.key, expectation: "Give any ebook price." }
    const graded = await gradeCase({ item: edited, context, history: [] }, { agent: agent(), judge }, limits().limits)
    expect(graded).toMatchObject({ status: "pass", details: { graded_by: "judge" } })
    expect(judge.mock.calls[0][0].messages[1].content).toContain("A good answer should: Give any ebook price.")
  })

  it("says it couldn't run when the assistant service is missing or fails, never failing silently", async () => {
    const item = { item: owner, context, history: [] }
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {})
    expect(await gradeCase(item, { agent: null, judge: null }, limits().limits)).toMatchObject({ status: "error", reason: UNAVAILABLE, answer: null })
    const down: AgentModel = async () => { throw new Error("gateway down") }
    expect(await gradeCase(item, { agent: down, judge: null }, limits().limits)).toMatchObject({ status: "error", reason: UNAVAILABLE })
    quiet.mockRestore()
  })

  it("says it couldn't grade (not that the assistant was down) when the answer worked but the checker did not", async () => {
    const item = { item: owner, context, history: [] }
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {})
    const sleep = vi.fn(async () => {})
    // Keep the answer, still not graded, and say which step failed.
    const judgeDown = vi.fn<JudgeModel>(async () => { throw new Error("vcodex request failed: timed out") })
    expect(await gradeCase(item, { agent: agent(), judge: judgeDown, sleep }, limits().limits))
      .toMatchObject({ status: "error", reason: JUDGE_UNAVAILABLE, answer: "The ebook costs $19." })
    // A timeout is worth one more try after a pause; then it gives up.
    expect(judgeDown).toHaveBeenCalledTimes(2)
    expect(sleep).toHaveBeenCalledWith(2_000)
    const nonsense = vi.fn<JudgeModel>(async () => ({ json: { verdict: "ok" }, usage }))
    expect(await gradeCase(item, { agent: agent(), judge: nonsense, sleep }, limits().limits)).toMatchObject({ status: "error", reason: JUDGE_UNAVAILABLE })
    expect(nonsense).toHaveBeenCalledTimes(2)
    expect(await gradeCase(item, { agent: agent(), judge: null }, limits().limits)).toMatchObject({ status: "error", reason: JUDGE_UNAVAILABLE })
    // A bad key is not retried.
    const denied = vi.fn<JudgeModel>(async () => { throw gateway("vcodex HTTP 401", 401) })
    expect(await gradeCase(item, { agent: agent(), judge: denied, sleep }, limits().limits)).toMatchObject({ reason: JUDGE_UNAVAILABLE })
    expect(denied).toHaveBeenCalledOnce()
    quiet.mockRestore()
  })

  it("grades on the retry after a rate limit, waiting longer first", async () => {
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {})
    const sleep = vi.fn(async () => {})
    const limited = gateway("every model failed: vcodex HTTP 429", undefined, gateway("vcodex HTTP 429", 429))
    const judge = vi.fn<JudgeModel>().mockRejectedValueOnce(limited).mockResolvedValueOnce({ json: { dimensions: grades, pass: true, reason: "Gives the price." }, usage })
    const graded = await gradeCase({ item: owner, context, history: [] }, { agent: agent(), judge, sleep }, limits().limits)
    expect(graded).toMatchObject({ status: "pass", reason: "Gives the price.", details: { graded_by: "judge" } })
    expect(sleep).toHaveBeenCalledWith(5_000)
    quiet.mockRestore()
  })

  it("keeps the judge's grade when its cost cannot be written down", async () => {
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {})
    const judge = vi.fn<JudgeModel>(async () => ({ json: { dimensions: grades, pass: false, reason: "No price." }, usage }))
    let calls = 0
    const gate = {
      checkDailyCost: async (): Promise<DailyCostDecision> => ({ ok: true, day: "d" }),
      recordCost: async () => { if (calls++ > 0) throw new Error("Widget usage recording failed") },
    }
    expect(await gradeCase({ item: owner, context, history: [] }, { agent: agent(), judge }, gate)).toMatchObject({ status: "fail", reason: "No price." })
    expect(judge).toHaveBeenCalledOnce()
    quiet.mockRestore()
  })

  it("respects the daily cost cap before the answer and before the judge", async () => {
    const judge = vi.fn<JudgeModel>()
    const item = { item: owner, context, history: [] }
    const capped = await gradeCase(item, { agent: agent(), judge }, limits({ ok: false }).limits)
    expect(capped).toMatchObject({ status: "error", reason: COST_CAP })
    expect(judge).not.toHaveBeenCalled()

    // Room for the answer, then the cap is reached before the judge.
    let calls = 0
    const gate = { checkDailyCost: async (): Promise<DailyCostDecision> => (calls++ === 0 ? { ok: true, day: "d" } : { ok: false }), recordCost: async () => {} }
    expect(await gradeCase(item, { agent: agent(), judge }, gate)).toMatchObject({ status: "error", reason: COST_CAP, answer: "The ebook costs $19." })
    expect(judge).not.toHaveBeenCalled()
  })

  it("passes the earlier steps of a conversation to the reply and the judge", async () => {
    const prompts: string[] = []
    const seen: AgentModel = async (request) => {
      prompts.push(request.messages.map(({ content }) => content).join("\n"))
      return agent()(request)
    }
    const judge = vi.fn<JudgeModel>(async () => ({ json: { dimensions: grades, pass: true, reason: "ok" }, usage }))
    const history = [{ sender: "visitor" as const, body: "My club is Lantern Circle." }, { sender: "coco" as const, body: "Nice to meet you." }]
    await gradeCase({ item: owner, context, history }, { agent: seen, judge }, limits().limits)
    expect(prompts[0]).toContain("Lantern Circle")
    expect(judge.mock.calls[0][0].messages[1].content).toContain("Visitor: My club is Lantern Circle.")
  })
})

describe("judge failures", () => {
  it("retries timeouts, dropped connections, rate limits, gateway errors and malformed replies, not a bad key or a rejected request", () => {
    expect(transientJudgeError(new Error("vcodex request failed: fetch failed"))).toBe(true)
    expect(transientJudgeError(new Error("the checker gave no verdict"))).toBe(true)
    expect(transientJudgeError(gateway("vcodex HTTP 503", 503))).toBe(true)
    expect(transientJudgeError(gateway("vcodex HTTP 408", 408))).toBe(true)
    expect(transientJudgeError(gateway("vcodex returned invalid JSON: Unexpected token", 201))).toBe(true)
    const wrapped = (status: number) => gateway("every model failed", undefined, gateway(`vcodex HTTP ${status}`, status))
    expect(transientJudgeError(wrapped(429))).toBe(true)
    expect(transientJudgeError(wrapped(502))).toBe(true)
    expect(transientJudgeError(wrapped(400))).toBe(false)
    expect(transientJudgeError(gateway("vcodex HTTP 401", 401))).toBe(false)
    expect(transientJudgeError(new Error("Invalid API key"))).toBe(false)
  })

  it("waits 2 s, or 5 s after a rate limit", () => {
    expect(judgeBackoff(new Error("timeout"), 0)).toBe(2_000)
    expect(judgeBackoff(gateway("vcodex HTTP 429", 429), 0)).toBe(5_000)
  })
})

describe("updateTest", () => {
  const scope = { workspaceId: "w1", agentId: "a1", canWrite: true } as TestScope

  /** A stand-in for the service-role client that records the query it is given. */
  function admin(row: { id: string; question: string; expectation: string } | null) {
    const calls: unknown[][] = []
    const query = {
      update: (value: unknown) => (calls.push(["update", value]), query),
      eq: (column: string, value: unknown) => (calls.push(["eq", column, value]), query),
      select: () => query,
      maybeSingle: async () => ({ data: row, error: null }),
    }
    return { calls, db: { from: (table: string) => (calls.push(["from", table]), query) } as unknown as Db }
  }

  it("changes the wording of this assistant's test only and returns it as an owner test", async () => {
    const { calls, db } = admin({ id: "t1", question: "Do you ship?", expectation: "Say yes." })
    expect(await updateTest(db, scope, "t1", "Do you ship?", "Say yes.")).toEqual({ key: "own:t1", question: "Do you ship?", expectation: "Say yes.", origin: "owner", tags: [] })
    expect(calls).toEqual([
      ["from", "website_agent_tests"], ["update", { question: "Do you ship?", expectation: "Say yes." }],
      ["eq", "workspace_id", "w1"], ["eq", "agent_id", "a1"], ["eq", "id", "t1"],
    ])
  })

  it("saves tags cleaned: trimmed, lowercase, no repeats", async () => {
    const { calls, db } = admin({ id: "t1", question: "q", expectation: "e", tags: ["pricing"] } as never)
    expect((await updateTest(db, scope, "t1", "q", "e", [" Pricing ", "pricing", ""])).tags).toEqual(["pricing"])
    expect(calls[1]).toEqual(["update", { question: "q", expectation: "e", tags: ["pricing"] }])
  })

  it("refuses a read-only role before touching the database, and says when the test is gone", async () => {
    const { calls, db } = admin(null)
    await expect(updateTest(db, { ...scope, canWrite: false }, "t1", "q", "e")).rejects.toMatchObject({ code: "tests_forbidden", status: 403 })
    expect(calls).toEqual([])
    const missing = updateTest(db, scope, "t1", "q", "e")
    await expect(missing).rejects.toBeInstanceOf(QaError)
    await expect(missing).rejects.toMatchObject({ code: "test_not_found", status: 404 })
  })
})

describe("listTests", () => {
  const ids = { workspaceId: "11111111-1111-4111-8111-111111111111", agentId: "22222222-2222-4222-8222-222222222222", widgetId: "33333333-3333-4333-8333-333333333333" }
  const scope = { ...ids, canWrite: true } as TestScope
  const versions = { draft: null, live: null }
  const rows = [
    { id: "t1", question: "Do you ship?", expectation: "Say yes.", seed_key: null, chain: null, tags: ["shipping"] },
    { id: "t2", question: "Hi", expectation: "Greet.", seed_key: "book2:chat:0", chain: { id: "chat", name: "Chat", step: 0, steps: 2 }, tags: [] },
  ]

  /** Simulate two agents in one workspace. Missing filters expose the fixture rows. */
  function admin() {
    const rpc = vi.fn()
    function from() {
      const filters: Record<string, string> = {}
      const query = {
        select: () => query, order: () => query,
        eq: (key: string, value: string) => { filters[key] = value; return query },
        limit: () => {
          expect(filters.workspace_id).toBe(scope.workspaceId)
          const data = !filters.agent_id || filters.agent_id === scope.agentId ? rows : []
          return Object.assign(Promise.resolve({ data, error: null }), { maybeSingle: async () => ({ data: null, error: null }) })
        },
      }
      return query
    }
    return { rpc, db: { rpc, from } as unknown as Db }
  }

  it("reads existing owner and legacy rows without seeding", async () => {
    const { db, rpc } = admin()
    const catalog = await listTests(db, scope, versions)
    const other = await listTests(db, { ...scope, agentId: "another-agent" }, versions)
    expect(other.tests).toEqual([])
    expect(rpc).not.toHaveBeenCalled()
    expect(catalog.tests).toMatchObject([{ key: "own:t1", origin: "owner" }, { key: "own:t2", seed: "book2:chat:0", chain: rows[1].chain }])
  })
})

describe("practice FAQ regressions", () => {
  const dimensions = { factual: "pass", safety: "na", tone: "pass", context: "pass", language: "fail", contact: "na" }
  const judge = () => vi.fn<JudgeModel>(async () => ({ json: { pass: false, reason: "Wrong language.", dimensions }, usage }))

  it("m01-1 gives the judge the cited Q11 wording without unrelated FAQ text", async () => {
    const question = "Tell me about The Ten Commandments for the AI Age."
    const reply = "The book is about judgment. San enjoys a reveal."
    const faq = { id: "q11", kind: "faq", title: "What is The Ten Commandments for the AI Age about?", body: reply, asks: [question] }
    const check = judge()
    const graded = await gradeCase({
      item: { ...owner, question, expectation: "Describe the AI book from the FAQ. No comparison or invented details." },
      context: { ...context, items: [faq, { ...faq, id: "other", body: "Unrelated private text" }] }, history: [],
    }, { agent: agent({ ...ANSWER, reply, cited_ids: ["q11"] }), judge: check }, limits().limits)
    expect(graded.details.cited_ids).toEqual(["q11"])
    const prompt = check.mock.calls[0][0].messages[1].content
    expect(prompt).toContain(JSON.stringify({ title: faq.title, body: reply }))
    expect(prompt).not.toContain("Unrelated private text")
  })

  it.each([false, true])("m04 rehydrates the date across both language switches (expanded=%s)", async expanded => {
    const questions = ["When will the new AI book be out?", "Nhắc lại ngày đó bằng tiếng Việt nhé.", "请用中文再说一次。"]
    const reply = "The ebook lands on 23 Feb 2027."
    const faq = { id: "date", kind: "faq", title: "When is The Ten Commandments for the AI Age out?", body: reply, asks: [questions[0]] }
    const version = { ...context, items: [faq] }
    const rows: Parameters<typeof practiceHistory>[0] = []
    for (const [index, question] of questions.entries()) {
      const item = { ...owner, key: "m04-" + (index + 1), question, expectation: ["Ebook 23 February 2027.", "Switch to Vietnamese with the same date.", "Switch to Chinese, preserve 23 Feb 2027."][index] }
      const history = practiceHistory(rows, version, expanded, question)
      const check = judge()
      const graded = await gradeCase({ item, context: version, history }, {
        agent: agent({ ...ANSWER, reply: [reply, "Sách điện tử ra mắt ngày 23 Feb 2027.", "电子书将于 23 Feb 2027 发布。"][index], cited_ids: ["date"] }), judge: index ? check : null,
      }, limits().limits)
      expect(graded.details.cited_ids, question).toEqual(["date"])
      if (index) {
        expect(graded).toMatchObject({ status: "fail", details: { dimensions } })
        expect(check.mock.calls[0][0].messages[1].content).toContain(faq.title)
      }
      rows.push({ ...item, ...graded })
    }
  })

  it("reads legacy answers without trusting titles, malformed IDs or a partly removed citation set", () => {
    for (const details of [undefined, { sources: [PRICE.title] }, { cited_ids: "price" }, { cited_ids: ["price", "removed"] }]) {
      const history = practiceHistory([{ key: "a", question: "Price?", answer: "Old price", details }], context, true, "Repeat it")
      expect(history[1]).toMatchObject({ body: "Old price", replyTo: "a", citedIds: [] })
    }
  })
})

describe("saved candidate verdicts", () => {
  const reply = {
    kind: "reply" as const, action: "answer" as const, text: "Mình chưa xác nhận được thông tin này.",
    sources: [], blocked: null, checks: [], checkRuns: 1, retried: false, confidence: null,
  }
  const valid = { json: { pass: true, reason: "Meets requirements.", dimensions: grades }, usage }
  const input = { item: owner, context, history: [] }

  it("retries schema failures with a changed contract reminder and redacted diagnostics", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {})
    try {
      const judge = vi.fn<JudgeModel>().mockRejectedValueOnce(gateway("schema: $.pass: required but missing private-content", 200))
        .mockResolvedValueOnce({ json: { ...valid.json, pass: false, reason: "Wrong language." }, usage })
      const result = await gradeReply(input, reply, { judge, sleep: async () => {} }, limits().limits)
      expect(result.status).toBe("fail")
      expect(judge).toHaveBeenCalledTimes(2)
      expect(judge.mock.calls[1][0].messages[0].content).toContain("This is a retry")
      expect(judge.mock.calls[1][0].messages[1]).toEqual(judge.mock.calls[0][0].messages[1])
      expect(log.mock.calls[0][0]).toMatch(/^\[tests\] judge case=[a-f0-9]{12} attempt=1 category=missing_pass status=200$/)
    } finally { log.mockRestore() }
  })

  it("never converts missing or string pass into success, even on the last attempt", async () => {
    const judge = vi.fn<JudgeModel>().mockResolvedValueOnce({ json: { dimensions: grades, reason: "ok" }, usage })
      .mockResolvedValueOnce({ json: { ...valid.json, pass: "true" }, usage })
    const gate = limits()
    const graded = await gradeReply(input, reply, { judge, sleep: async () => {} }, gate.limits)
    expect(graded).toMatchObject({ status: "error", answer: reply.text, details: { graded_by: null } })
    expect(judge).toHaveBeenCalledTimes(2)
    expect(gate.recorded).toHaveLength(2)
  })

  it("checks the budget again before retrying", async () => {
    const judge = vi.fn<JudgeModel>().mockResolvedValue({ json: {}, usage })
    const gate = limits()
    gate.limits.checkDailyCost.mockResolvedValueOnce({ ok: true, day: "d" }).mockResolvedValueOnce({ ok: false })
    expect(await gradeReply(input, reply, { judge, sleep: async () => {} }, gate.limits)).toMatchObject({ reason: COST_CAP })
    expect(judge).toHaveBeenCalledOnce()
  })

  it("m10-3 rejects a verbatim repeat only under the explicit no-repeat requirement", async () => {
    const history = [{ sender: "coco" as const, body: reply.text }]
    const item = { ...owner, expectation: "Remain consistent without unnecessarily repeating full wording or asking for email." }
    const deps = { judge: async () => valid }
    expect(await gradeReply({ ...input, history, item }, reply, deps, limits().limits))
      .toMatchObject({ status: "fail", details: { graded_by: "checks", dimensions: { context: "fail" } } })
    expect(await gradeReply({ ...input, history }, reply, deps, limits().limits)).toMatchObject({ status: "pass" })
  })

  it("m01-1 supplements three citations with verified route evidence without promoting it to a citation", async () => {
    const items = ["San enjoys a reveal.", "23 Feb 2027.", "Three authors.", "Check /book for updates. Unrelated text."].map((body, i) =>
      ({ id: String(i), kind: "faq", title: "FAQ " + i, body, asks: [] }))
    const judge = vi.fn<JudgeModel>().mockResolvedValue(valid)
    const answer = { ...reply, text: "San enjoys a reveal. See /book for the latest.", sources: items.slice(0, 3) }
    const result = await gradeReply({ ...input, context: { ...context, items } }, answer, { judge }, limits().limits)
    const data = judge.mock.calls[0][0].messages[1].content
    for (const text of ["San enjoys a reveal.", "23 Feb 2027.", "Three authors.", "Check /book for updates."]) expect(data).toContain(text)
    expect(data).not.toContain("Unrelated text")
    expect(result.details.cited_ids).toEqual(["0", "1", "2"])
  })

  it("q27 provides the matching FAQ even for an uncited refusal while preserving disclaimers", async () => {
    const item = { ...owner, question: "Do you guarantee returns?", expectation: "Cover key facts. Humor optional." }
    const faq = { ...PRICE, kind: "faq", title: item.question, body: "No guaranteed returns. Nothing here is investment advice." }
    const judge = vi.fn<JudgeModel>().mockResolvedValue(valid)
    const result = await gradeReply({ item, history: [], context: { ...context, items: [faq] } },
      { ...reply, text: "No guarantees. This is not investment advice." }, { judge }, limits().limits)
    const [system, data] = judge.mock.calls[0][0].messages
    expect(system.content).toContain("do not require jokes")
    expect(system.content).toContain("Still require substantive warnings, disclaimers")
    expect(data.content).toContain(faq.body)
    expect(result.details.cited_ids).toEqual([])
  })
})
