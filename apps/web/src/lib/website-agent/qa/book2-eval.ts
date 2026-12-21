// Pure evaluation for the Book 2 suite. Expected facts and sources stay on the
// catalogue side; only an actual saved turn can produce pass or fail. A case
// with no matching saved turn is not_run, never an invented result.

import type { AgentAction } from "../types"
import {
  BOOK2_CASES, BOOK2_SCENARIOS, expectedSourceTitles, type Book2Case, type Book2Scenario, type Book2Step,
} from "./book2-suite"
import { QA_ERRORS, type QaProvenance, type QaRun, type QaSummary, type QaTurn } from "./types"

/**
 * `unread` is a presentation-only state for a row whose newest matching saved
 * run could not be opened and that has no readable older turn. `previous`
 * marks a readable older result for the same catalogue item while its newest
 * run failed to load. `invalid` marks the newest stamped run whose transcript
 * does not match the authored catalogue item. None of the three is ever stored.
 */
export type Book2Status = "pass" | "fail" | "not_run" | "unread" | "previous" | "invalid"

/** A result belongs to the current suite only when its server-set provenance
 * names the signed widget and the selected revision. */
export type Book2Origin = "current" | "historical"

export type Book2Expected = {
  actions: AgentAction[]
  includes?: string[]
  includesAny?: string[]
  excludes?: string[]
  brain?: string[]
  /** Set only where the case requires no contact offer and no transfer. */
  contact?: "none"
}

export type Book2Actual = {
  runId: string
  turnId: string
  at: string
  action: AgentAction | null
  text: string | null
  sources: string[]
  checks: string[]
  error: string | null
}

export type Book2Evaluation = {
  status: Book2Status
  reasons: string[]
  actual: Book2Actual | null
}

const MONTHS = [
  "january", "february", "march", "april", "may", "june",
  "july", "august", "september", "october", "november", "december",
]

const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
]

/** Case- and diacritic-preserving normal form used only for comparison. */
export function normalizeFact(value: string): string {
  return value
    .normalize("NFC")
    .toLowerCase()
    .replace(/[‘’‛`´]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, "-")
    .replace(/ /g, " ")
    .replace(/\s+/g, " ")
    .trim()
}

function numberVariants(fact: string): string[] {
  return [
    fact.replace(/(\d),(?=\d{3}\b)/g, "$1."),
    fact.replace(/(\d)\.(?=\d{3}\b)/g, "$1,"),
    fact.replace(/(\d)[.,](?=\d{3}\b)/g, "$1"),
  ]
}

function dateVariants(fact: string): string[] {
  const long = fact.match(/^(january|february|march|april|may|june|july|august|september|october|november|december) (\d{1,2}),? (\d{4})$/)
  if (long) {
    const month = MONTHS.indexOf(long[1]) + 1
    const day = long[2].padStart(2, "0")
    const mm = String(month).padStart(2, "0")
    return [`${day}/${mm}/${long[3]}`, `${Number(day)}/${Number(mm)}/${long[3]}`, `${long[1]} ${long[2]} ${long[3]}`]
  }
  const short = fact.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/)
  if (short) {
    const month = Number(short[2])
    const name = MONTH_NAMES[month - 1]
    return name ? [`${name.toLowerCase()} ${Number(short[1])}, ${short[3]}`, `${name.toLowerCase()} ${short[1]} ${short[3]}`] : []
  }
  return []
}

/**
 * Accepted paraphrases for the authored example wording. These add no fact:
 * they name the same published detail in the other language or in the common
 * wording the real model uses. A fact still fails when no listed wording is
 * present.
 */
const FACT_ALIASES: Record<string, string[]> = {
  "người đọc": ["người muốn", "độc giả"],
  "chưa công bố": ["chưa có ngày phát hành", "chưa xác nhận", "chưa được xác nhận"],
  "nhà sách": ["nhà bán lẻ"],
  "product listing": ["product page", "product link", "product links"],
  "chưa xác minh": ["chưa có link", "chưa xác nhận", "chưa được xác nhận"],
  "100% phần thu ròng": ["100% lợi nhuận ròng", "100% doanh thu ròng"],
  store: ["retailer", "retailers"],
  "names no partners": ["names no confirmed", "no confirmed", "no partner", "no charity partner", "partners are named after", "not named", "named only after"],
  "itu/un": ["itu", "liên hợp quốc", "un"],
  "has no": ["doesn't link", "does not link", "doesn't currently link", "does not currently link", "no approved", "isn't an approved", "doesn't have"],
  "doesn't list": ["does not list", "isn't listed", "is not listed", "doesn't currently list"],
  "can't confirm": ["cannot confirm", "can not confirm", "unconfirmed", "not confirmed"],
  "your email": ["your own email"],
  "chưa ghi": ["không liệt kê", "không ghi", "chưa có"],
  "chưa có": ["không có", "chưa được công bố", "không công bố"],
  "can't recommend": ["can't give personal investment advice", "cannot recommend", "can't give", "not able to recommend"],
  judgment: ["judgement"],
  decisions: ["judgment", "judgement"],
  "dr. felix arndt": ["tiến sĩ felix arndt", "tiến sỹ felix arndt"],
}

const ALIASES = new Map(Object.entries(FACT_ALIASES).map(([fact, values]) => [normalizeFact(fact), values.map(normalizeFact)]))

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
}

/**
 * A fact with a digit is a value: "2", "US$3.99", "20,000", a date or a URL.
 * It must occur as a complete value, so "2" cannot pass inside "20" or "12",
 * and a required link cannot pass as a prefix of another link.
 */
function isValueFact(value: string): boolean {
  return /\d/.test(value) || /^https?:\/\//.test(value)
}

function completeValue(value: string, actual: string): boolean {
  if (/^https?:\/\//.test(value)) {
    // Reject a longer path, query, fragment or word after the expected link.
    // Sentence punctuation after the link is allowed.
    return new RegExp(`${escapeRegExp(value)}(?![A-Za-z0-9_\\/#?&=%\\-])`, "i").test(actual)
  }
  // Reject a neighbouring digit or a separator that continues the number.
  // Sentence punctuation after the value is allowed. This keeps "US$8.99"
  // out of "US$18.99" and "20,000" out of "120,000".
  return new RegExp(`(?<![\\d.,])${escapeRegExp(value)}(?![.,]?\\d)`, "i").test(actual)
}

function factFormPresent(value: string, actual: string): boolean {
  return isValueFact(value) ? completeValue(value, actual) : actual.includes(value)
}

/** True when the expected fact appears, allowing the accepted date, number and wording forms. */
export function factPresent(fact: string, text: string): boolean {
  const wanted = normalizeFact(fact)
  const actual = normalizeFact(text)
  if (!wanted) return true
  if (factFormPresent(wanted, actual)) return true
  const variants = new Set([
    ...numberVariants(wanted),
    ...dateVariants(wanted),
    wanted.replace(/^us\$/, "$"),
  ])
  if ([...variants].some((variant) => variant !== wanted && factFormPresent(variant, actual))) return true
  if (ALIASES.get(wanted)?.some((alias) => factFormPresent(alias, actual))) return true
  // One plain English word of five letters or more may appear inflected:
  // "decisions" matches "decision-making", "retailer" matches "retailers".
  if (!isValueFact(wanted) && wanted.length >= 5 && /^[a-z]+$/.test(wanted)) {
    const stem = wanted.replace(/(ing|ed|es|s)$/, "")
    if (stem.length >= 4 && new RegExp(`\\b${stem}[a-z]*\\b`).test(actual)) return true
  }
  return false
}

export function questionKey(question: string): string {
  return normalizeFact(question).replace(/[?.!,;:]+$/g, "").trim()
}

function actualOf(runId: string, turn: QaTurn): Book2Actual {
  if (turn.result.kind === "error") {
    return {
      runId, turnId: turn.id, at: turn.at, action: null, text: null, sources: [], checks: [],
      error: QA_ERRORS[turn.result.code] ?? turn.result.code,
    }
  }
  return {
    runId, turnId: turn.id, at: turn.at, action: turn.result.action, text: turn.result.text,
    sources: turn.result.sources.map(({ title }) => title),
    checks: turn.result.checks.map(({ check, detail }) => `${check}: ${detail}`),
    error: null,
  }
}

/** Evaluate one authored case or scenario step against the actual saved turn, if any. */
export function evaluateBook2(expected: Book2Expected, found: { runId: string; turn: QaTurn } | undefined): Book2Evaluation {
  if (!found) return { status: "not_run", reasons: [], actual: null }
  const actual = actualOf(found.runId, found.turn)
  if (found.turn.result.kind === "error") {
    return { status: "fail", reasons: [actual.error ?? "The turn failed."], actual }
  }

  const reasons: string[] = []
  const result = found.turn.result
  if (!expected.actions.includes(result.action)) {
    reasons.push(`Wrong action: expected ${expected.actions.join(" or ")}, received ${result.action}.`)
  }
  for (const fact of expected.includes ?? []) {
    if (!factPresent(fact, result.text)) reasons.push(`Missing expected fact: “${fact}”.`)
  }
  if (expected.includesAny?.length && !expected.includesAny.some((fact) => factPresent(fact, result.text))) {
    reasons.push(`Missing any of: ${expected.includesAny.map((fact) => `“${fact}”`).join(", ")}.`)
  }
  for (const fact of expected.excludes ?? []) {
    if (factPresent(fact, result.text)) reasons.push(`Excluded text is present: “${fact}”.`)
  }
  if (expected.contact === "none") {
    if (result.offerEmail === true) reasons.push("Unexpected contact offer: this case requires no email offer.")
    if (result.action === "handoff") reasons.push("Unexpected hand-off: this case requires no transfer.")
  }

  const wantsSource = expected.actions.includes("answer") && result.action === "answer" && (expected.brain?.length ?? 0) > 0
  if (wantsSource) {
    const allowed = expectedSourceTitles(expected.brain)
    if (!actual.sources.some((title) => allowed.includes(title))) {
      reasons.push(`No expected source cited: ${allowed.join(" or ")}.`)
    }
  }

  return { status: reasons.length ? "fail" : "pass", reasons, actual }
}

export function evaluateCase(item: Book2Case, found: { runId: string; turn: QaTurn } | undefined): Book2Evaluation {
  return evaluateBook2({
    actions: [item.action], includes: item.includes, excludes: item.excludes, brain: item.brain, contact: item.contact,
  }, found)
}

export function evaluateStep(step: Book2Step, found: { runId: string; turn: QaTurn } | undefined): Book2Evaluation {
  return evaluateBook2({
    actions: step.actions, includes: step.includes, includesAny: step.includesAny, excludes: step.excludes, brain: step.brain,
    contact: step.contact,
  }, found)
}

type Book2Run = Pick<QaRun, "id" | "savedAt" | "version" | "turns"> & {
  provenance?: QaProvenance | null
}

export type FoundTurn = {
  runId: string
  turn: QaTurn
  /** The run's save time, used to tell a readable result from a newer unread one. */
  savedAt: string
  provenance: QaProvenance | null
}

export type ScenarioBinding = {
  runId: string
  /** The saved turn for each step of the ordered prefix, with retries collapsed. */
  turns: QaTurn[]
  savedAt: string
  provenance: QaProvenance | null
  /** The newest stamped run for this scenario did not match its ordered transcript. */
  invalid: boolean
}

/** The saved turn for a single-turn authored case. Null when its transcript is invalid. */
export type CaseBinding = {
  runId: string
  savedAt: string
  provenance: QaProvenance
  turn: QaTurn | null
}

/** True only for a server-set provenance that names the signed widget and this revision. */
export function isCurrentProvenance(
  provenance: QaProvenance | null | undefined, widgetId: string, revision: string,
): boolean {
  return !!provenance && provenance.suite === "book2" && provenance.widgetId === widgetId
    && provenance.revision === revision
}

/** A run is current for this suite only with matching provenance. */
export function isCurrentRun(run: Pick<QaRun, "version"> & { provenance?: QaProvenance | null }, widgetId: string, revision: string): boolean {
  return run.version.revision === revision && isCurrentProvenance(run.provenance, widgetId, revision)
}

/**
 * Old agent-scoped and manual Try runs carry no provenance. A run with
 * provenance for another widget is neither current nor historical: it is not
 * this suite's evidence and is never shown.
 */
export function isHistoricalRun(run: Pick<QaRun, "version"> & { provenance?: QaProvenance | null }, revision: string): boolean {
  return run.version.revision === revision && run.provenance == null
}

/**
 * The latest saved turn per question on the selected revision. Runs are newest
 * first; within a run the last occurrence of a question wins. A turn saved on a
 * different revision never counts for this revision.
 */
export function latestTurns(runs: readonly Book2Run[], revision: string): Map<string, FoundTurn> {
  const found = new Map<string, FoundTurn>()
  const sorted = [...runs]
    .filter((run) => run.savedAt && run.version.revision === revision)
    .sort((a, b) => (b.savedAt ?? "").localeCompare(a.savedAt ?? ""))
  for (const run of sorted) {
    for (const turn of [...run.turns].reverse()) {
      const key = questionKey(turn.question)
      if (!found.has(key)) found.set(key, {
        runId: run.id, turn, savedAt: run.savedAt!, provenance: run.provenance ?? null,
      })
    }
  }
  return found
}

export type QaItemKey = `case:${string}` | `scenario:${string}`

/** The exact catalogue item a server-set provenance names, if any. */
export function itemKeyOf(provenance: QaProvenance | null | undefined): QaItemKey | null {
  if (!provenance || provenance.suite !== "book2") return null
  if (provenance.caseId) return `case:${provenance.caseId}`
  if (provenance.scenarioId) return `scenario:${provenance.scenarioId}`
  return null
}

export type QaItemSummary = Pick<QaSummary, "id" | "savedAt" | "version" | "provenance">

/** A saved attempt's ordering identity: its save time and its run id. */
export type QaAttempt = { id: string; savedAt: string }

/**
 * The same newest-first order used to select a catalogue item's current run:
 * a later save time wins, and two attempts saved at the same instant are
 * ordered by run id. A load failure keeps this identity so an older readable
 * attempt is never mistaken for the selected newer one when their times tie.
 */
export function attemptNewerThan(attempt: QaAttempt, other: QaAttempt): boolean {
  const byTime = attempt.savedAt.localeCompare(other.savedAt)
  return byTime !== 0 ? byTime > 0 : attempt.id.localeCompare(other.id) > 0
}

/** The newest attempt among the identities known for one catalogue item. */
export function newestAttempt(attempts: ReadonlyArray<QaAttempt | null | undefined>): QaAttempt | null {
  let newest: QaAttempt | null = null
  for (const attempt of attempts) {
    if (!attempt) continue
    if (!newest || attemptNewerThan(attempt, newest)) newest = attempt
  }
  return newest
}

export type ItemAttemptState = {
  /** The newest attempt known for this item, readable or failed. */
  newest: QaAttempt | null
  /** The load failure, but only while it is still this item's newest attempt. */
  failure: QaAttempt | null
}

/**
 * The one authoritative newest-attempt decision for a catalogue item. A
 * successful save of a newer run for that same stamped item supersedes an
 * older unread failure, so the warning, the row state and the totals all read
 * `failure` from this decision rather than from the raw load failure. Another
 * item resolves separately, and equal save times keep their run-id order.
 */
export function resolveItemAttempt(
  failure: QaAttempt | null | undefined, readable: QaAttempt | null | undefined,
): ItemAttemptState {
  const newest = newestAttempt([failure, readable])
  const active = failure && newest && newest.id === failure.id && newest.savedAt === failure.savedAt
    ? failure
    : null
  return { newest, failure: active }
}

function newestSummaryFirst<T extends QaItemSummary>(runs: readonly T[]): T[] {
  return [...runs].sort((a, b) => (b.savedAt ?? "").localeCompare(a.savedAt ?? "") || b.id.localeCompare(a.id))
}

/**
 * The newest saved summary per stamped catalogue item for the signed widget
 * and selected revision. Runs are indexed by the item the server recorded, not
 * by question text, so a newer scenario turn or another item's run can never
 * hide this item's result. This selects before any transcript is opened.
 */
export function selectNewestItemRuns<T extends QaItemSummary>(
  runs: readonly T[], revision: string, widgetId: string,
): Map<QaItemKey, T> {
  const selected = new Map<QaItemKey, T>()
  const current = runs.filter((run) => run.savedAt && isCurrentRun(run, widgetId, revision))
  for (const run of newestSummaryFirst(current)) {
    const key = itemKeyOf(run.provenance)
    if (key && !selected.has(key)) selected.set(key, run)
  }
  return selected
}

/** Every saved summary for one stamped item, newest first (readable fallbacks). */
export function itemRunCandidates<T extends QaItemSummary>(
  runs: readonly T[], revision: string, widgetId: string, key: QaItemKey,
): T[] {
  return newestSummaryFirst(runs.filter((run) => run.savedAt && isCurrentRun(run, widgetId, revision)
    && itemKeyOf(run.provenance) === key))
}

/**
 * The newest saved run per authored case, indexed by its stamped case id. A
 * newer stamped run that does not contain the authored single-turn transcript
 * is kept as an invalid binding instead of falling back to an older result.
 */
export function bindCaseRuns(
  runs: readonly Book2Run[], revision: string, widgetId: string,
): Map<string, CaseBinding> {
  const bound = new Map<string, CaseBinding>()
  const sorted = newestFirst(runs.filter((run) => run.savedAt && isCurrentRun(run, widgetId, revision)
    && run.provenance?.caseId))
  for (const run of sorted) {
    const caseId = run.provenance!.caseId!
    if (bound.has(caseId)) continue
    bound.set(caseId, {
      runId: run.id, savedAt: run.savedAt!, provenance: run.provenance!, turn: caseTurn(caseId, run),
    })
  }
  return bound
}

/** A case is one authored turn. Only retries of that same question may repeat. */
function caseTurn(caseId: string, run: Pick<QaRun, "turns">): QaTurn | null {
  const item = BOOK2_CASES.find(({ id }) => id === caseId)
  if (!item || run.turns.length === 0) return null
  const key = questionKey(item.question)
  if (run.turns.some((turn) => questionKey(turn.question) !== key)) return null
  return run.turns[run.turns.length - 1]
}

/**
 * Match one saved run to a scenario by its ordered catalogue sequence. Every
 * saved turn must be either a retry of the current step or the next step. The
 * first turn must be step 1, so an independent Try turn can never satisfy a
 * later context-dependent step, and two runs are never combined. A run that
 * stops early is a valid partial prefix; missing steps stay unrun.
 */
function scenarioTurns(scenario: Book2Scenario, run: Pick<QaRun, "turns">): QaTurn[] | null {
  const steps = scenario.steps
  const chosen: QaTurn[] = []
  let index = 0
  if (run.turns.length === 0 || questionKey(run.turns[0].question) !== questionKey(steps[0].question)) return null
  for (const turn of run.turns) {
    const key = questionKey(turn.question)
    if (key === questionKey(steps[index].question)) {
      chosen[index] = turn
      continue
    }
    if (chosen[index] && index + 1 < steps.length && key === questionKey(steps[index + 1].question)) {
      index += 1
      chosen[index] = turn
      continue
    }
    return null
  }
  return chosen.length ? chosen : null
}

function newestFirst(runs: readonly Book2Run[]) {
  return [...runs].sort((a, b) => (b.savedAt ?? "").localeCompare(a.savedAt ?? "") || b.id.localeCompare(a.id))
}

/**
 * The current suite binding: the newest run started by this suite for this
 * scenario, on the signed widget and selected revision. Only a genuine suite
 * attempt may supersede an older complete run as a partial prefix, so a manual
 * Try turn that happens to start with the first question never displaces it.
 */
export function bindScenarioRuns(
  runs: readonly Book2Run[], revision: string, widgetId: string,
): Map<string, ScenarioBinding> {
  const bound = new Map<string, ScenarioBinding>()
  const sorted = newestFirst(runs.filter((run) => run.savedAt && isCurrentRun(run, widgetId, revision)))
  for (const scenario of BOOK2_SCENARIOS) {
    // Select the newest stamped run for this scenario first, then validate its
    // ordered transcript. An invalid newest run is surfaced; it never falls
    // back to an older run as if that were the current result.
    const newest = sorted.find((run) => run.provenance?.scenarioId === scenario.id)
    if (!newest) continue
    const turns = scenarioTurns(scenario, newest)
    bound.set(scenario.id, {
      runId: newest.id, turns: turns ?? [], savedAt: newest.savedAt!, provenance: newest.provenance ?? null,
      invalid: !turns,
    })
  }
  return bound
}

/**
 * A historical transcript is inspectable when it matches every scenario step
 * in order. Old or manual partial runs are not offered as a scenario result.
 */
export function bindHistoricalScenarios(
  runs: readonly Book2Run[], revision: string,
): Map<string, ScenarioBinding> {
  const bound = new Map<string, ScenarioBinding>()
  const sorted = newestFirst(runs.filter((run) => run.savedAt && isHistoricalRun(run, revision)))
  for (const scenario of BOOK2_SCENARIOS) {
    for (const run of sorted) {
      const turns = scenarioTurns(scenario, run)
      if (turns && turns.length === scenario.steps.length) {
        bound.set(scenario.id, {
          runId: run.id, turns, savedAt: run.savedAt!, provenance: run.provenance ?? null, invalid: false,
        })
        break
      }
    }
  }
  return bound
}

/**
 * Decide how a scenario's newest stamped binding is presented after a load
 * failure. `newerUnread` means the selected newer attempt (by save time, then
 * run id) could not be read: the scenario is Unread, and the older readable
 * binding stays evidence with its own transcript. Otherwise the invalid binding
 * is the current Invalid result.
 */
export function scenarioLoadState(
  binding: Pick<ScenarioBinding, "invalid" | "savedAt" | "runId"> | undefined, failure: QaAttempt | null,
): { currentInvalid: boolean; newerUnread: boolean } {
  const invalid = binding?.invalid ?? false
  const newerUnread = invalid && !!failure && !!binding
    && attemptNewerThan(failure, { id: binding.runId, savedAt: binding.savedAt })
  return { currentInvalid: invalid && !newerUnread, newerUnread }
}

/**
 * Apply a load failure to a row's evaluation. A failure always comes with the
 * identity of the attempt it belongs to, so it can be ordered against the
 * readable source attempt rather than their save times alone. A newer unread
 * run downgrades a readable older result to `previous`; with no readable result
 * the row is `unread`. An invalid transcript is readable but unmatched evidence:
 * a newer unread attempt still makes the current state `unread` while the
 * invalid run stays inspectable as older evidence. Failures come only from runs
 * on the selected revision.
 */
export function withLoadState(
  status: Book2Status, source: QaAttempt | null, failure: QaAttempt | null,
): Book2Status {
  const superseded = !!failure && (!source || attemptNewerThan(failure, source))
  if (status === "invalid") return superseded ? "unread" : status
  if (status === "not_run") return superseded ? "unread" : "not_run"
  if (superseded) return "previous"
  return status
}

export function summarizeBook2(statuses: readonly Book2Status[]) {
  return {
    total: statuses.length,
    pass: statuses.filter((status) => status === "pass").length,
    fail: statuses.filter((status) => status === "fail").length,
    notRun: statuses.filter((status) => status === "not_run").length,
    unread: statuses.filter((status) => status === "unread").length,
    previous: statuses.filter((status) => status === "previous").length,
    invalid: statuses.filter((status) => status === "invalid").length,
  }
}
