/** Pure rules behind the Home tab: the weekly numbers, the to-do list and the setup checklist. */

import { summarizeRun, type TestRunView } from "../../../../lib/website-agent/qa/owner-tests"

export const WEEK_MS = 7 * 24 * 60 * 60 * 1000
export const UNANSWERED_INBOX_HASH = "#website-agents:conversations:unanswered"

export type WeekConversation = {
  id: string
  status: string
  created_at: string
  /** Replies the assistant could not answer (0 for chats from before this was recorded). */
  unanswered_count: number
  unanswered_at: string | null
  /** The assistant asked for a person (it keeps answering). Optional for rows read before this was recorded. */
  needs_person_at?: string | null
}

/**
 * When the assistant began recording the questions it could not answer: the
 * engine change and migration 20261213100000 shipped together in PR 303,
 * merged 2026-12-13 08:08 UTC. Older chats carry unanswered_count 0 whatever
 * happened in them, and nothing stored tells a full answer from a non-answer
 * (the model's outcome did not exist yet), so they cannot be backfilled: the
 * answered rate leaves them out instead of counting them as answered.
 */
export const UNANSWERED_TRACKED_SINCE = "2026-12-13T08:08:35Z"

export type WeekNumbers = {
  conversations: number
  /** Share of the rated chats the assistant answered in full on its own, 0-100, or null with none to rate. */
  answeredPercent: number | null
  answered: number
  /** Chats the rate is over: those started since unanswered questions are recorded. */
  rated: number
  /** Set when the week began before that, so the rate covers only part of it. */
  ratedSince: string | null
  passed: number
}

/**
 * A conversation is "passed to you" when it needs a person now or the assistant
 * handed it over at any point (the handoff stays on its message after you close it).
 * It was "answered by the assistant" when it was not passed and no question in it
 * went unanswered; only chats started since that is recorded are rated.
 */
export function weekNumbers(
  conversations: WeekConversation[],
  handedOffIds: Iterable<string>,
  weekStart: string,
  trackedSince = UNANSWERED_TRACKED_SINCE,
): WeekNumbers {
  const handed = new Set(handedOffIds)
  const isPassed = (c: WeekConversation) => c.status === "needs_human" || Boolean(c.needs_person_at) || handed.has(c.id)
  const passed = conversations.filter(isPassed).length
  const tracked = Date.parse(trackedSince)
  const rated = conversations.filter((c) => Date.parse(c.created_at) >= tracked)
  const answered = rated.filter((c) => !isPassed(c) && c.unanswered_count === 0 && !c.unanswered_at).length
  return {
    conversations: conversations.length,
    answered,
    rated: rated.length,
    ratedSince: Date.parse(weekStart) < tracked ? trackedSince : null,
    passed,
    answeredPercent: rated.length === 0 ? null : Math.round((answered / rated.length) * 100),
  }
}

const day = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" })

/** Fewer rated chats than this show no percentage: "0%" from a single chat says nothing. */
export const MIN_RATED_CHATS = 5

/** The answered rate as Home shows it: "84%", or "—" while there are too few chats to rate. */
export function answeredValue(week: WeekNumbers): string {
  return week.answeredPercent === null || week.rated < MIN_RATED_CHATS ? "—" : `${week.answeredPercent}%`
}

/** The line under the answered rate; it says so when the rate covers only part of the week. */
export function answeredHint(week: WeekNumbers): string {
  if (week.rated === 0) return `Counted for chats from ${day(week.ratedSince ?? UNANSWERED_TRACKED_SINCE)} on`
  if (week.rated < MIN_RATED_CHATS) return `Not enough chats yet: shows from ${MIN_RATED_CHATS}, ${week.rated} so far`
  const of = `${week.answered} of ${week.rated} chats`
  return week.ratedSince ? `${of} since ${day(week.ratedSince)}, when counting began` : `${of}, no person needed`
}

/** "35 minutes", "3 hours", "2 days": how long something has waited. */
export function waitingFor(since: string, now = Date.now()): string {
  const minutes = Math.max(1, Math.round((now - Date.parse(since)) / 60_000))
  if (minutes < 60) return `${minutes} ${minutes === 1 ? "minute" : "minutes"}`
  const hours = Math.round(minutes / 60)
  if (hours < 48) return `${hours} ${hours === 1 ? "hour" : "hours"}`
  const days = Math.round(hours / 24)
  return `${days} days`
}

/** Failed answers in the latest owner test run; null when nothing has run yet. */
export function failingTestCount(latest: Pick<TestRunView, "cases" | "results" | "outcome"> | null): number | null {
  return latest ? summarizeRun(latest).failed : null
}

export type TodoTone = "warn" | "info" | "bad"
export type TodoItem = { id: string; tone: TodoTone; title: string; detail: string; action: string; href?: string; publish?: true }

export type TodoInput = {
  needsPerson: number
  oldestWaitingSince: string | null
  unanswered: number
  unansweredExample: string | null
  pendingChanges: number
  canPublish: boolean
  failingTests: number | null
  now?: number
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

export function todoItems(input: TodoInput, hrefs: { needsPerson: string; unanswered: string; test: string }): TodoItem[] {
  const items: TodoItem[] = []
  if (input.needsPerson > 0) {
    items.push({
      id: "needs-person", tone: "warn",
      title: input.needsPerson === 1 ? "1 visitor is waiting for you" : `${input.needsPerson} visitors are waiting for you`,
      detail: input.oldestWaitingSince ? `Waiting the longest: ${waitingFor(input.oldestWaitingSince, input.now)}` : "The assistant passed them to you.",
      action: "Open inbox", href: hrefs.needsPerson,
    })
  }
  if (input.unanswered > 0) {
    items.push({
      id: "unanswered", tone: "info",
      title: input.unanswered === 1 ? "1 question the assistant couldn't answer" : `${input.unanswered} questions the assistant couldn't answer`,
      detail: input.unansweredExample ? `For example: "${input.unansweredExample}"` : "Add the answer to Knowledge so it can next time.",
      action: "Review questions", href: hrefs.unanswered,
    })
  }
  if (input.failingTests && input.failingTests > 0) {
    items.push({
      id: "tests", tone: "bad", title: plural(input.failingTests, "test is failing", "tests are failing"),
      detail: "Check them before you publish.", action: "Open tests", href: hrefs.test,
    })
  }
  if (input.canPublish) {
    items.push({
      id: "publish", tone: "info",
      title: input.pendingChanges > 0 ? plural(input.pendingChanges, "unpublished change", "unpublished changes") : "Your draft isn't published yet",
      detail: "Visitors still see the live version.", action: "Review and publish", publish: true,
    })
  }
  return items
}

export type SetupStep = { id: string; label: string; hint: string; done: boolean; action: string; href: string }

export type SetupInput = {
  hasKnowledge: boolean
  triedPractice: boolean | null
  installed: boolean | null
  hasSite: boolean
}

/** True when the assistant has at least one knowledge item (the persona entry does not count). */
export function hasKnowledgeItems(brain: Record<string, unknown> | undefined): boolean {
  return Object.keys(brain ?? {}).some((id) => id !== "persona")
}

/**
 * What is left before the assistant can go live, in the order a new customer
 * can do it: practice chats and tests run in the website's chat window and
 * count toward its daily limit, so the website address comes before them.
 * Unknown (null) counts as not done.
 */
export function setupSteps(input: SetupInput, hrefs: { knowledge: string; test: string; website: string }): SetupStep[] {
  return [
    { id: "knowledge", label: "Add what it should know", hint: "Import your pages or write answers to common questions.", done: input.hasKnowledge, action: "Add knowledge", href: hrefs.knowledge },
    { id: "website", label: "Add your website address", hint: "Then you can try it. Nothing shows on your site until you turn it on.", done: input.hasSite, action: "Add website", href: hrefs.website },
    { id: "practice", label: "Try a practice chat", hint: "Ask it a few questions the way a visitor would.", done: !!input.triedPractice, action: "Try it", href: input.hasSite ? hrefs.test : hrefs.website },
    { id: "install", label: "Put it on your website", hint: "Publish, turn the chat on and paste one line of code into your site.", done: !!input.installed, action: "Install", href: hrefs.website },
  ]
}

export type GoLive =
  | { state: "live"; label: string; detail: string }
  | { state: "blocked"; label: string; detail: string; action: string; target: "website" | "knowledge" | "publish" }

/** The status line: answering visitors now, or the one thing in the way. */
export function goLive(input: { domain: string; liveVersion: string; hasSite: boolean; enabled: boolean; installed: boolean | null; hasDraft: boolean }): GoLive {
  const on = input.domain || "your website"
  if (!input.hasSite) return { state: "blocked", label: "Not live yet", detail: "Add your website address to try your assistant, then publish it.", action: "Add website", target: "website" }
  if (!input.liveVersion) return { state: "blocked", label: "Not live yet", detail: input.hasDraft ? "Publish your draft to start answering visitors." : "Add knowledge, then publish to start answering visitors.", action: input.hasDraft ? "Review and publish" : "Add knowledge", target: input.hasDraft ? "publish" : "knowledge" }
  if (!input.enabled) return { state: "blocked", label: "Paused: not answering visitors", detail: `Turn the assistant back on to answer on ${on}.`, action: "Open Website", target: "website" }
  return {
    state: "live", label: `Answering on ${on}`,
    detail: input.installed === false ? `${input.liveVersion} is live, but the assistant hasn't been seen on your site yet.` : `${input.liveVersion} is live`,
  }
}
