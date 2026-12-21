// The Test tab's server side: the agent's tests, runs pinned to a version, and
// grading one test (answer with the real reply engine, then the code checks
// where an unedited built-in test has them, then the AI judge). Every model
// call goes through the widget's daily cost cap; runs are limited per hour in SQL.

import { createHash } from "node:crypto"
import { book2Tests } from "./legacy-tests"
import type { Json } from "@rr/db"
import type { Db } from "../../connect/server"
import { checkDailyCost, recordCost } from "../../widget-security/limits"
import { enabled as contextEnabled } from "../context-budget"
import { runTurn } from "../reply"
import { boundedHistory, loadVersionContext, type AgentContext } from "../store"
import type { AgentModel, DailyCostDecision, HistoryTurn, TurnLimits, TurnLog, TurnResult } from "../types"
import { evaluateCase, evaluateStep } from "./book2-eval"
import { BOOK2_CASES, BOOK2_SCENARIOS } from "./book2-suite"
import { QaError } from "./errors"
import { judgeMessages, parseDimensions, parseVerdict, VERDICT_SCHEMA, type Dimensions, type JudgeModel } from "./judge"
import {
  cleanTestTags, COST_CAP, JUDGE_UNAVAILABLE, plainCheckReason, TEST_LIMITS, UNAVAILABLE,
  type TestCatalog, type TestItem, type TestResult, type TestRunView, type TestStatus, type TestTarget,
} from "./owner-tests"
import { qaReply, type resolveQaScope } from "./service"
import type { QaTurn, QaVersions } from "./types"

export type TestScope = Awaited<ReturnType<typeof resolveQaScope>>
export type TestDeps = {
  agent: AgentModel | null
  judge: JudgeModel | null
  /** Waits between judge attempts; injected in tests. */
  sleep?: (ms: number) => Promise<void>
  /** Receives the reply turn log; the live eval uses it. */
  onLog?: (log: TurnLog) => void
}

type RunRow = {
  id: string; target: "draft" | "live"; version_id: string; version_number: number; revision: string
  cases: Json; started_at: string; finished_at: string | null; outcome: "done" | "stopped" | "unavailable" | null
}
type ResultRow = { details: Json; test_key: string; status: TestStatus; answer: string | null; reason: string; created_at: string }

const RUN_COLUMNS = "id, target, version_id, version_number, revision, cases, started_at, finished_at, outcome"
const RESULT_COLUMNS = "test_key, status, answer, reason, created_at, details"

// --- grading ------------------------------------------------------------------

export type Graded = {
  status: TestStatus
  answer: string | null
  reason: string
  details: { graded_by: "judge" | "checks" | null; action?: string; sources?: string[]; cited_ids?: string[]; dimensions?: Dimensions }
}

export type GradeLimits = Pick<TurnLimits, "checkDailyCost" | "recordCost">

function couldNot(reason: string, answer: string | null = null, details: Omit<Graded["details"], "graded_by"> = {}): Graded {
  return { status: "error", answer, reason, details: { ...details, graded_by: null } }
}

/** The authored Book 2 checks for a seeded key, or null for an owner test. */
function seededCheck(key: string): ((turn: QaTurn) => string[]) | null {
  const [suite, id, step] = key.split(":")
  if (suite !== "book2" || !id) return null
  if (step === undefined) {
    const item = BOOK2_CASES.find((candidate) => candidate.id === id)
    return item ? (turn) => evaluateCase(item, { runId: "", turn }).reasons : null
  }
  const authored = BOOK2_SCENARIOS.find((scenario) => scenario.id === id)?.steps[Number(step)]
  return authored ? (turn) => evaluateStep(authored, { runId: "", turn }).reasons : null
}

const BUILT_IN = new Map(book2Tests().map((test) => [test.key, test]))

/**
 * The suite key whose authored checks and example grade this test: a built-in
 * test the owner has not reworded. An edited one is graded on its own words.
 */
function authoredKey(item: TestItem): string | null {
  // Runs started before the suite was copied in keyed it by its suite key.
  if (item.origin !== "seeded") return null
  const key = item.seed ?? item.key
  const authored = BUILT_IN.get(key)
  return authored && authored.question === item.question && authored.expectation === item.expectation ? key : null
}

function exampleFor(key: string): string | undefined {
  const [suite, id, step] = key.split(":")
  if (suite !== "book2" || step !== undefined) return undefined
  return BOOK2_CASES.find((candidate) => candidate.id === id)?.reply
}

/**
 * Answer one test question against a version's context and grade it. Never
 * throws for a model problem: the result says it couldn't run instead.
 */
export async function gradeCase(
  input: { item: TestItem; context: AgentContext; history: HistoryTurn[] },
  deps: TestDeps,
  limits: GradeLimits,
): Promise<Graded> {
  const { item } = input
  if (!deps.agent) return couldNot(UNAVAILABLE)
  let result: TurnResult
  try {
    result = await runTurn({ ...input.context, surface: "practice", question: item.question, history: input.history, contactOnFile: false }, {
      model: deps.agent,
      // A signed-in owner's run is bounded by the run itself and the hourly
      // run limit, not by the visitor rate limit; the cost cap still applies.
      limits: { checkLimits: async () => ({ ok: true }), ...limits },
      onLog: deps.onLog ?? (() => {}),
    })
  } catch (error) {
    console.error(`[tests] reply case=${caseDigest(item.key)} status=${statusOf(error) ?? "unknown"}`)
    return couldNot(UNAVAILABLE)
  }
  if (result.log.blocked === "cost_cap") return couldNot(COST_CAP)
  return gradeReply(input, qaReply(result), deps, limits)
}

/** Grade an already checked reply without generating it again. */
export async function gradeReply(
  input: { item: TestItem; context: AgentContext; history: HistoryTurn[] },
  reply: Extract<QaTurn["result"], { kind: "reply" }>,
  deps: Pick<TestDeps, "judge" | "sleep">,
  limits: GradeLimits,
): Promise<Graded> {
  const { item } = input
  const answer = reply.text
  const active = new Map(input.context.items.map(source => [source.id, source]))
  const cited_ids = reply.sources.map(source => source.id).filter(id => active.has(id))
  const details = { action: reply.action, cited_ids, sources: reply.sources.map(({ title }) => title) }

  const authored = authoredKey(item)
  const check = authored ? seededCheck(authored) : null
  if (check) {
    const reasons = check({ id: item.key, at: new Date().toISOString(), question: item.question, result: reply })
    if (reasons.length) {
      return { status: "fail", answer, reason: reasons.slice(0, 3).map(plainCheckReason).join(" "), details: { ...details, graded_by: "checks" } }
    }
  }

  // From here on the assistant has answered: a failure is the checker's, not the assistant's.
  if (!deps.judge) return couldNot(JUDGE_UNAVAILABLE, answer, details)
  // Resolve evidence from the pinned version only. Never send stored titles or prior replies as proof.
  const exact = input.context.items.find(source => source.kind === "faq" && source.title.trim() === item.question.trim())
  const faqs = [...new Set([item.knowledgeId, exact?.id, ...cited_ids])].flatMap(id => {
    const source = id && active.get(id)
    return source && source.kind === "faq" ? [source] : []
  })
  // A reply may mention an update page documented in another FAQ. Keep this
  // corroboration separate from the citations used for later retrieval.
  const route = answer.match(/(?:^|[\s(])(\/[a-z0-9_-]+)(?=[\s).,!?]|$)/i)?.[1]
  const routeEvidence = route && !faqs.slice(0, 3).some(source => source.body.split(/[\s().,!?]+/).includes(route))
    ? input.context.items.filter(source => source.kind === "faq")
      .flatMap(source => source.body.split(/(?<=[.!?])\s+/))
      .find(sentence => sentence.split(/[\s().,!?]+/).includes(route) && /\bupdates?\b/i.test(sentence))
    : undefined
  const request = {
    faqs, routeEvidence,
    question: item.question, expectation: item.expectation, example: authored ? exampleFor(authored) : undefined,
    history: input.history, reply: answer, action: reply.action, offerEmail: reply.offerEmail === true,
  }
  const caseId = caseDigest(item.key)
  const sleep = deps.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)))
  for (let attempt = 0; ; attempt += 1) {
    let cost: DailyCostDecision
    try {
      cost = await limits.checkDailyCost()
    } catch {
      return couldNot(JUDGE_UNAVAILABLE, answer, details)
    }
    if (!cost.ok) return couldNot(COST_CAP, answer, details)
    let failure: unknown
    try {
      const judged = await deps.judge({ messages: judgeMessages(request, attempt > 0), jsonSchema: VERDICT_SCHEMA })
      // A grade stands even if its cost could not be written down.
      await limits.recordCost(judged.usage, cost.day).catch(() => console.error(`[tests] judge case=${caseId} cost_not_recorded`))
      const verdict = parseVerdict(judged.json)
      // Only enforce an explicit no-repeat criterion, never a general ban
      // on repeating facts (e.g. translations and date confirmations).
      const last = input.history.at(-1)
      if (verdict?.pass && last?.sender === "coco" && last.body.trim() === answer.trim() &&
        /\b(?:without|avoid|do not) (?:unnecessarily )?repeat(?:ing)? (?:the )?(?:full wording|entire (?:reply|answer))\b/i.test(item.expectation)) {
        return {
          status: "fail", answer, reason: "It repeats the previous reply verbatim despite the instruction to avoid repetition.",
          details: { ...details, graded_by: "checks", dimensions: { ...verdict.dimensions, context: "fail" } },
        }
      }
      if (verdict) return {
        status: verdict.pass ? "pass" : "fail", answer, reason: verdict.reason,
        details: { ...details, graded_by: "judge", dimensions: verdict.dimensions },
      }
      const raw = judged.json
      const missingPass = !raw || typeof raw !== "object" || !Object.hasOwn(raw, "pass")
      failure = new Error(missingPass ? "$.pass: required but missing"
        : typeof (raw as Record<string, unknown>).pass !== "boolean" ? "$.pass: expected boolean" : "the checker gave no verdict")
    } catch (error) {
      failure = error
    }
    const message = describeError(failure)
    const category = /\$\.pass: required but missing/.test(message) ? "missing_pass"
      : /\$\.pass: expected boolean/.test(message) ? "invalid_pass"
      : /schema|json|no verdict/i.test(message) ? "invalid_verdict" : "gateway"
    console.error(`[tests] judge case=${caseId} attempt=${attempt + 1} category=${category} status=${statusOf(failure) ?? "unknown"}`)
    if (attempt >= JUDGE_RETRIES || !transientJudgeError(failure)) return couldNot(JUDGE_UNAVAILABLE, answer, details)
    await sleep(judgeBackoff(failure, attempt))
  }
}

/** One more judge call after a transient failure. */
export const JUDGE_RETRIES = 1

function caseDigest(key: string): string {
  return createHash("sha256").update(key).digest("hex").slice(0, 12)
}

function describeError(error: unknown): string {
  return (error instanceof Error ? error.message : String(error)).slice(0, 300)
}

/** The HTTP status of a gateway error, looking through wrapped causes ("every model failed: …"). */
function statusOf(error: unknown): number | undefined {
  for (let current = error, depth = 0; current && depth < 5; depth += 1) {
    const status = (current as { status?: unknown }).status
    if (typeof status === "number") return status
    current = (current as { cause?: unknown }).cause
  }
  return undefined
}

/**
 * Whether a judge failure is worth another try: a timeout, a dropped
 * connection, a rate limit (429), a gateway error (5xx) or a reply that was
 * not a verdict. A bad key or a rejected request (other 4xx) is not.
 */
export function transientJudgeError(error: unknown): boolean {
  const status = statusOf(error)
  // A 2xx status is a reply that came back but was not a verdict (prose instead of JSON).
  if (status !== undefined) return status < 300 || status === 408 || status === 429 || status >= 500
  return !/\b(401|403)\b|unauthori[sz]ed|invalid (api )?key|forbidden/i.test(describeError(error))
}

/** Wait before the next judge call: longer after a rate limit. */
export function judgeBackoff(error: unknown, attempt: number): number {
  return (statusOf(error) === 429 ? 5_000 : 2_000) * (attempt + 1)
}

// --- storage --------------------------------------------------------------------

function targetOf(versions: QaVersions): TestTarget | null {
  const version = versions.draft ?? versions.live
  return version ? { target: version.target, versionId: version.id, versionNumber: version.number, revision: version.revision } : null
}

function casesOf(row: RunRow): TestItem[] {
  // Written only by startTestRun from the server's own catalogue.
  return Array.isArray(row.cases) ? row.cases as unknown as TestItem[] : []
}

function resultOf(row: ResultRow): TestResult {
  const dimensions = parseDimensions((row.details as { dimensions?: unknown } | null)?.dimensions)
  return { ...(dimensions && { dimensions }), key: row.test_key, status: row.status, answer: row.answer, reason: row.reason, at: row.created_at }
}

function runView(row: RunRow, results: ResultRow[]): TestRunView {
  return {
    id: row.id, target: row.target, versionId: row.version_id, versionNumber: row.version_number, revision: row.revision,
    startedAt: row.started_at, finishedAt: row.finished_at, outcome: row.outcome,
    cases: casesOf(row), results: results.map(resultOf),
  }
}

const TEST_COLUMNS = "id, question, expectation, seed_key, chain, tags, knowledge_id, knowledge_version, knowledge_review"
type TestRow = {
  id: string; question: string; expectation: string; seed_key: string | null; chain: Json | null; tags: string[]
  knowledge_id: string | null; knowledge_version: string | null; knowledge_review: string | null
}

function testItem(row: TestRow): TestItem {
  return {
    key: `own:${row.id}`, question: row.question, expectation: row.expectation, origin: row.seed_key ? "seeded" : "owner",
    tags: row.tags ?? [],
    ...(row.knowledge_id ? { knowledgeId: row.knowledge_id } : {}),
    ...(row.knowledge_version ? { knowledgeVersion: row.knowledge_version } : {}),
    ...(row.knowledge_review ? { knowledgeReview: row.knowledge_review } : {}),
    ...(row.seed_key ? { seed: row.seed_key } : {}),
    ...(row.chain ? { chain: row.chain as unknown as TestItem["chain"] } : {}),
  }
}

async function agentTests(admin: Db, scope: TestScope): Promise<TestItem[]> {
  const { data, error } = await admin.from("website_agent_tests").select(TEST_COLUMNS)
    .eq("workspace_id", scope.workspaceId).eq("agent_id", scope.agentId)
    .order("created_at", { ascending: false }).limit(TEST_LIMITS.perAgent)
  if (error) throw new Error("Test lookup failed")
  return (data ?? []).map(testItem)
}

async function loadRun(admin: Db, scope: TestScope, runId: string): Promise<RunRow> {
  const { data, error } = await admin.from("website_agent_test_runs").select(RUN_COLUMNS)
    .eq("workspace_id", scope.workspaceId).eq("agent_id", scope.agentId).eq("id", runId).maybeSingle()
  if (error) throw new Error("Test run lookup failed")
  if (!data) throw new QaError("test_not_found", 404)
  return data
}

async function loadResults(admin: Db, runId: string, keys?: string[]): Promise<ResultRow[]> {
  let query = admin.from("website_agent_test_results").select(RESULT_COLUMNS).eq("run_id", runId)
  if (keys) query = query.in("test_key", keys)
  const { data, error } = await query.order("created_at")
  if (error) throw new Error("Test result lookup failed")
  return data ?? []
}

export async function listTests(admin: Db, scope: TestScope, versions: QaVersions): Promise<TestCatalog> {
  const [tests, latest] = await Promise.all([
    agentTests(admin, scope),
    admin.from("website_agent_test_runs").select(RUN_COLUMNS)
      .eq("workspace_id", scope.workspaceId).eq("agent_id", scope.agentId)
      .order("started_at", { ascending: false }).limit(1).maybeSingle(),
  ])
  if (latest.error) throw new Error("Test run lookup failed")
  return {
    tests, canWrite: scope.canWrite, target: targetOf(versions),
    latest: latest.data ? runView(latest.data, await loadResults(admin, latest.data.id)) : null,
  }
}

function requireWrite(scope: TestScope) {
  if (!scope.canWrite) throw new QaError("tests_forbidden", 403)
}

export async function addTest(admin: Db, scope: TestScope, question: string, expectation: string, tags: string[] = []): Promise<TestItem> {
  requireWrite(scope)
  const { count, error: countError } = await admin.from("website_agent_tests").select("id", { count: "exact", head: true })
    .eq("workspace_id", scope.workspaceId).eq("agent_id", scope.agentId)
  if (countError) throw new Error("Test count failed")
  if ((count ?? 0) >= TEST_LIMITS.perAgent) throw new QaError("test_count_limit", 429)
  const { data, error } = await admin.from("website_agent_tests").insert({
    workspace_id: scope.workspaceId, agent_id: scope.agentId, question, expectation, tags: cleanTestTags(tags), created_by: scope.authorId,
  }).select(TEST_COLUMNS).single()
  if (error || !data) throw new Error("Test insert failed")
  return testItem(data)
}

/** Change a test's wording (and its tags when given). Earlier runs keep the wording they checked. */
export async function updateTest(admin: Db, scope: TestScope, testId: string, question: string, expectation: string, tags?: string[]): Promise<TestItem> {
  requireWrite(scope)
  const { data, error } = await admin.from("website_agent_tests").update({ question, expectation, ...(tags ? { tags: cleanTestTags(tags) } : {}) })
    .eq("workspace_id", scope.workspaceId).eq("agent_id", scope.agentId).eq("id", testId)
    .select(TEST_COLUMNS).maybeSingle()
  if (error) throw new Error("Test update failed")
  if (!data) throw new QaError("test_not_found", 404)
  return testItem(data)
}

export async function removeTest(admin: Db, scope: TestScope, testId: string): Promise<{ removed: string }> {
  requireWrite(scope)
  const { data, error } = await admin.from("website_agent_tests").delete()
    .eq("workspace_id", scope.workspaceId).eq("agent_id", scope.agentId).eq("id", testId).select("id")
  if (error) throw new Error("Test delete failed")
  if (!data?.length) throw new QaError("test_not_found", 404)
  return { removed: `own:${testId}` }
}

/** Remove many tests at once; returns the keys that were removed. */
export async function removeTests(admin: Db, scope: TestScope, testIds: string[]): Promise<{ removed: string[] }> {
  requireWrite(scope)
  const { data, error } = await admin.from("website_agent_tests").delete()
    .eq("workspace_id", scope.workspaceId).eq("agent_id", scope.agentId).in("id", testIds).select("id")
  if (error) throw new Error("Test delete failed")
  return { removed: (data ?? []).map(({ id }) => `own:${id}`) }
}

/** Add and remove tags on many tests; returns each changed test's key and tags. */
export async function tagTests(admin: Db, scope: TestScope, testIds: string[], add: string[], remove: string[]): Promise<{ tagged: { key: string; tags: string[] }[] }> {
  requireWrite(scope)
  const { data, error } = await admin.rpc("tag_website_agent_tests", {
    p_workspace_id: scope.workspaceId, p_agent_id: scope.agentId, p_test_ids: testIds,
    p_add: cleanTestTags(add), p_remove: cleanTestTags(remove),
  })
  if (error) throw new Error("Test tag failed")
  return { tagged: (data ?? []).map(({ id, tags }) => ({ key: `own:${id}`, tags })) }
}

export async function startTestRun(admin: Db, scope: TestScope, versions: QaVersions): Promise<TestRunView> {
  requireWrite(scope)
  const target = targetOf(versions)
  if (!target) throw new QaError("no_version", 409)
  const cases = await agentTests(admin, scope)
  if (!cases.length) throw new QaError("test_not_found", 404)
  const { data, error } = await admin.rpc("start_website_agent_test_run", {
    p_workspace_id: scope.workspaceId, p_agent_id: scope.agentId, p_actor_id: scope.authorId,
    p_target: target.target, p_version_id: target.versionId, p_version_number: target.versionNumber,
    p_revision: target.revision, p_cases: cases as unknown as Json, p_hourly_limit: TEST_LIMITS.runsPerHour,
  }).single()
  if (error?.code === "54000") throw new QaError("test_limit", 429)
  if (error || !data) throw new Error("Test run start failed")
  return runView(data, [])
}

export async function finishTestRun(admin: Db, scope: TestScope, runId: string, outcome: "done" | "stopped" | "unavailable") {
  requireWrite(scope)
  await loadRun(admin, scope, runId)
  const { error } = await admin.from("website_agent_test_runs").update({ finished_at: new Date().toISOString(), outcome })
    .eq("id", runId).is("finished_at", null)
  if (error) throw new Error("Test run finish failed")
  return { finished: runId }
}

/** Only server-recorded citations still present in the active version can anchor a follow-up. */
export function practiceHistory(
  previous: { key: string; question: string; answer: string | null; details: unknown }[],
  context: AgentContext, expanded: boolean, question: string,
): HistoryTurn[] {
  const active = new Set(context.items.map(source => source.id))
  return boundedHistory(previous.flatMap(({ key, question, answer, details }) => {
    const ids = (details as { cited_ids?: unknown } | null)?.cited_ids
    // Do not turn ambiguous evidence into a single match by dropping a stale ID.
    const cited_ids = Array.isArray(ids) && ids.every(id => typeof id === "string" && active.has(id)) ? ids : []
    return [
      { sender: "visitor", id: key, body: question },
      ...(answer ? [{ sender: "coco", id: key + ":reply", reply_to_visitor_id: key, body: answer, cited_ids }] : []),
    ]
  }), expanded, question)
}

/** Answer and grade one test of a run, once. A repeat returns the stored result. */
export async function runTestCase(admin: Db, scope: TestScope, runId: string, key: string, deps: TestDeps): Promise<TestResult> {
  requireWrite(scope)
  const run = await loadRun(admin, scope, runId)
  const item = casesOf(run).find((candidate) => candidate.key === key)
  if (!item) throw new QaError("test_not_found", 404)
  const [existing] = await loadResults(admin, runId, [key])
  if (existing) return resultOf(existing)

  // A conversation step runs in the chat its earlier steps built.
  let previous: (ResultRow & Pick<TestItem, "key" | "question">)[] = []
  if (item.chain && item.chain.step > 0) {
    const chain = item.chain
    const earlier = casesOf(run).filter((candidate) => candidate.chain?.id === chain.id && candidate.chain.step < chain.step)
      .sort((a, b) => a.chain!.step - b.chain!.step)
    const done = new Map((await loadResults(admin, runId, earlier.map(({ key }) => key))).map((row) => [row.test_key, row]))
    if (earlier.some(({ key }) => !done.has(key))) throw new QaError("test_order", 409)
    previous = earlier.map(({ key, question }) => ({ ...done.get(key)!, key, question }))
  }

  const { data: version, error } = await admin.from("website_agent_versions").select("snapshot, number")
    .eq("workspace_id", scope.workspaceId).eq("agent_id", scope.agentId)
    .eq("id", run.version_id).eq("revision", run.revision).maybeSingle()
  if (error) throw new Error("Test version lookup failed")
  if (!version) throw new QaError("test_stale", 409)
  const context = await loadVersionContext(admin, scope, version)

  const history = practiceHistory(previous, context, contextEnabled(deps.agent?.context, "practice"), item.question)
  const graded = await gradeCase({ item, context, history }, deps, {
    checkDailyCost: async () => {
      const cost = await checkDailyCost(admin, scope.site)
      return cost.allowed ? { ok: true, day: cost.day } : { ok: false }
    },
    recordCost: (usage, day) => recordCost(admin, scope.site.id, day, {
      tokensIn: usage.promptTokens, tokensOut: usage.completionTokens, costUsd: usage.costUsd ?? 0,
    }),
  })
  const { error: insertError } = await admin.from("website_agent_test_results").upsert({
    run_id: runId, test_key: key, workspace_id: scope.workspaceId, agent_id: scope.agentId,
    status: graded.status, answer: graded.answer ? Array.from(graded.answer).slice(0, 8000).join("") : null,
    reason: Array.from(graded.reason).slice(0, 1000).join(""), details: graded.details as Json,
  }, { onConflict: "run_id,test_key", ignoreDuplicates: true })
  if (insertError) throw new Error("Test result save failed")
  // Two presses can grade the same test at once; the first stored result wins.
  const [stored] = await loadResults(admin, runId, [key])
  if (!stored) throw new Error("Test result save failed")
  return resultOf(stored)
}
