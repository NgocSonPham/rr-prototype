import type { Dimensions } from "./judge"

// Shared Test tab types and helpers. Campaign fixtures stay in the server grader.
export const TEST_LIMITS = {
  question: 2000,
  expectation: 500,
  /** Tests per agent, the built-in ones included (a run checks at most 300). */
  perAgent: 300,
  /** "Run tests" presses per agent per hour. */
  runsPerHour: 6,
  /** Tests answered at the same time while a run is in progress: two keeps a run well under the AI key's rate limit. */
  concurrency: 2,
  /** Stop a run after this many "service unavailable" (or "couldn't grade") results in a row. */
  unavailableInARow: 3,
  /** Tags per test, and characters per tag. */
  tags: 20,
  tag: 40,
} as const

export type TestTargetKind = "draft" | "live"

/** One test: a question and one sentence on what a good answer does. */
export type TestItem = {
  /** `own:<uuid>`: every test the agent has is a row the owner can edit or remove. */
  key: string
  question: string
  expectation: string
  origin: "owner" | "seeded"
  knowledgeId?: string
  knowledgeVersion?: string
  knowledgeReview?: string
  /** A built-in test's suite key (`book2:<case>` or `book2:<scenario>:<step>`): its authored checks. */
  seed?: string
  /** A step of a seeded conversation: it runs after the earlier steps, in the same chat. */
  chain?: { id: string; name: string; step: number; steps: number }
  /** The owner's own labels (lowercase). Runs started before tags existed have none. */
  tags?: string[]
}

export type TestStatus = "pass" | "fail" | "error"

export type TestResult = {
  dimensions?: Dimensions
  key: string
  status: TestStatus
  /** What the assistant said; null when it could not run. */
  answer: string | null
  /** The judge's reason, the failed checks, or why it couldn't run. */
  reason: string
  at: string
}

export type TestTarget = { target: TestTargetKind; versionId: string; versionNumber: number; revision: string }

export type TestRunView = TestTarget & {
  id: string
  startedAt: string
  finishedAt: string | null
  outcome: "done" | "stopped" | "unavailable" | null
  cases: TestItem[]
  results: TestResult[]
}

export type TestCatalog = {
  tests: TestItem[]
  canWrite: boolean
  /** What "Run tests" checks now: the draft if there is one, else live. */
  target: TestTarget | null
  latest: TestRunView | null
}

export const UNAVAILABLE = "Couldn't run: assistant service unavailable"
/** The assistant answered, but the AI checker (judge) failed or gave no verdict: the answer was not graded. */
export const JUDGE_UNAVAILABLE = "Couldn't grade: the checker didn't respond"
export const COST_CAP = "Couldn't run: the daily cost limit was reached"

export const TEST_ERRORS: Record<string, string> = {
  not_signed_in: "Sign in again to use tests.",
  not_member: "This assistant is outside your active project.",
  not_active_workspace: "Your active project changed. Reload to continue.",
  scope_not_found: "This assistant is unavailable.",
  invalid_request: "Something in that request was not valid.",
  tests_forbidden: "Your role can view tests but not change or run them.",
  test_not_found: "That test is no longer available.",
  test_limit: `Tests can run ${TEST_LIMITS.runsPerHour} times an hour. Try again a little later.`,
  test_count_limit: `An assistant can have up to ${TEST_LIMITS.perAgent} tests. Remove one to add another.`,
  test_stale: "The draft changed while tests were running. Run tests again to check the latest version.",
  test_order: "An earlier step of this conversation has not run yet.",
  no_version: "Add knowledge or publish a version before running tests.",
  tests_unavailable: "Tests are temporarily unavailable. Try again.",
}

/** Tags as stored: trimmed, lowercase, at most 40 characters, no repeats, at most 20. */
export function cleanTestTags(values: readonly string[]): string[] {
  const tags = values.map((tag) => Array.from(tag.trim().toLowerCase()).slice(0, TEST_LIMITS.tag).join("").trim()).filter(Boolean)
  return [...new Set(tags)].slice(0, TEST_LIMITS.tags)
}

/**
 * Units of work for a run, in order: a single test, or every step of one
 * conversation (those run one after another in the same chat).
 */
export function runUnits(cases: readonly TestItem[]): TestItem[][] {
  const units: TestItem[][] = []
  const chains = new Map<string, TestItem[]>()
  for (const item of cases) {
    if (!item.chain) {
      units.push([item])
      continue
    }
    const chain = chains.get(item.chain.id)
    if (chain) chain.push(item)
    else {
      const unit = [item]
      chains.set(item.chain.id, unit)
      units.push(unit)
    }
  }
  for (const unit of units) unit.sort((a, b) => (a.chain?.step ?? 0) - (b.chain?.step ?? 0))
  return units
}

export type RunSummary = { total: number; passed: number; failed: number; errors: number; checked: number }

export function summarizeRun(run: Pick<TestRunView, "cases" | "results" | "outcome">): RunSummary {
  const groups = groupRun(run, [])
  const total = run.cases.length
  return {
    total, passed: groups.passed.length, failed: groups.failed.length, errors: groups.errors.length,
    checked: total - groups.unchecked.length,
  }
}

/** The headline: "36 of 38 passed". */
export function scoreLine(summary: RunSummary): string {
  return `${summary.passed} of ${summary.total} passed`
}

const ACTION_DONE: Record<string, string> = {
  answer: "answered the question",
  ask_contact: "offered to follow up by email",
  handoff: "handed the chat to a person",
  decline: "politely declined",
}

const ACTION_WANTED: Record<string, string> = {
  answer: "answered",
  ask_contact: "offered to follow up by email",
  handoff: "handed the chat to a person",
  decline: "politely declined",
}

function list(values: string[], max = 3): string {
  const shown = values.slice(0, max).join(", ")
  return values.length > max ? `${shown}…` : shown
}

/**
 * The code checks' reasons (book2-eval) in words an owner reads. Unknown
 * wording passes through unchanged.
 */
export function plainCheckReason(reason: string): string {
  let match = /^Wrong action: expected (.+), received (\w+)\.$/.exec(reason)
  if (match) {
    const wanted = match[1].split(" or ").map((action) => ACTION_WANTED[action] ?? action)
    return `It should have ${wanted.join(" or ")}, but it ${ACTION_DONE[match[2]] ?? match[2]}.`
  }
  match = /^Missing expected fact: (“.+”)\.$/.exec(reason)
  if (match) return `It left out ${match[1]}.`
  match = /^Missing any of: (.+)\.$/.exec(reason)
  if (match) return `It didn't say any of: ${list(match[1].split(", "))}.`
  match = /^Excluded text is present: (“.+”)\.$/.exec(reason)
  if (match) return `It said ${match[1]}, which a good answer avoids.`
  if (reason.startsWith("Unexpected contact offer")) return "It offered an email follow-up this question doesn't need."
  if (reason.startsWith("Unexpected hand-off")) return "It handed the chat to a person when it should have answered."
  match = /^No expected source cited: (.+)\.$/.exec(reason)
  if (match) return `It didn't use the knowledge about “${match[1].split(" or ")[0]}”.`
  return reason
}

/** The Knowledge tab, opened with a new item prefilled from this question (same contract as the Inbox). */
export function fixHash(question: string): string {
  return `#website-agents:knowledge:new?q=${encodeURIComponent(question)}`
}

/** A link that opens the Test tab with "Add test" prefilled, for the Inbox and the practice chat. */
export function addTestHash(question: string): string {
  return `#website-agents:test:new?q=${encodeURIComponent(question)}`
}

/** The question from `#website-agents:test:new?q=…`, or null. */
export function parseAddTestHash(hash: string): string | null {
  const match = /^#website-agents:(?:test|tests):new\?(.*)$/.exec(hash)
  if (!match) return null
  const question = new URLSearchParams(match[1]).get("q")?.trim()
  return question ? question.slice(0, TEST_LIMITS.question) : null
}

export type TestRow = { item: TestItem; result: TestResult | null }

export type RunGroups = {
  failed: TestRow[]
  errors: TestRow[]
  passed: TestRow[]
  /** In the run but not checked: still waiting, or the run was stopped. */
  unchecked: TestRow[]
  /** Tests the agent has now that the run did not include (added since). */
  added: TestItem[]
}

/**
 * Sort a run's tests into what the owner reads. When the run stopped because
 * the assistant service was unavailable, the tests it never reached say so too.
 */
export function groupRun(run: Pick<TestRunView, "cases" | "results" | "outcome"> | null, tests: readonly TestItem[]): RunGroups {
  const groups: RunGroups = { failed: [], errors: [], passed: [], unchecked: [], added: [] }
  const inRun = new Set(run?.cases.map(({ key }) => key) ?? [])
  groups.added = tests.filter(({ key }) => !inRun.has(key))
  if (!run) return groups
  const results = new Map(run.results.map((result) => [result.key, result]))
  for (const item of run.cases) {
    const result = results.get(item.key) ?? (run.outcome === "unavailable"
      ? { key: item.key, status: "error" as const, answer: null, reason: UNAVAILABLE, at: "" }
      : null)
    const row = { item, result }
    if (!result) groups.unchecked.push(row)
    else if (result.status === "pass") groups.passed.push(row)
    else if (result.status === "fail") groups.failed.push(row)
    else groups.errors.push(row)
  }
  return groups
}

/**
 * The run's rows for the tests the agent has now: a removed test drops out,
 * and an edited one moves to `added` with its new wording (the run checked
 * the old wording, so its result no longer applies).
 */
export function currentGroups(groups: RunGroups, tests: readonly TestItem[]): RunGroups {
  const now = new Map(tests.map((test) => [test.key, test]))
  const unchanged = ({ item }: TestRow) => {
    const test = now.get(item.key)
    return !!test && test.knowledgeVersion === item.knowledgeVersion && test.question === item.question && test.expectation === item.expectation
  }
  const rows = [...groups.failed, ...groups.errors, ...groups.passed, ...groups.unchecked]
  const edited = rows.filter((row) => now.has(row.item.key) && !unchanged(row)).map(({ item }) => now.get(item.key)!)
  return {
    failed: groups.failed.filter(unchanged),
    errors: groups.errors.filter(unchanged),
    passed: groups.passed.filter(unchanged),
    unchecked: groups.unchecked.filter(unchanged),
    added: [...edited, ...groups.added],
  }
}
