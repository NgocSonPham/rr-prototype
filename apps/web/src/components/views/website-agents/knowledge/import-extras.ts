"use client"

// What an import adds besides knowledge: Behaviour rules (through the Behaviour
// API, one write at a time with the revision each answer returns) and Test
// cases (through the Test API). A rule whose title the assistant already has is
// replaced (a newer version of the document); a test whose question is already
// there is not added twice.

import type { QaScope } from "@/lib/website-agent/qa/types"
import { TEST_LIMITS, type TestCatalog } from "@/lib/website-agent/qa/owner-tests"
import { BEHAVIOUR_LIMITS } from "@/lib/website-agent/behaviour/types"
import { testsRequest } from "@/lib/data/website-agent-tests"
import { behaviourRequest } from "../behaviour/api"
import type { KnowledgeScope } from "./api"
import { fold, plainText } from "./logic"

const same = (a: string, b: string) => fold(a).replace(/\s+/g, " ").trim() === fold(b).replace(/\s+/g, " ").trim()
const clip = (text: string, max: number) => text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text

/** Add or replace rules; returns how many were written. Throws the API's message on the first failure. */
export async function addRules(scope: KnowledgeScope, rules: readonly { title: string; body: string }[]): Promise<number> {
  if (!rules.length) return 0
  const loaded = await behaviourRequest(scope, { action: "get" })
  if (!loaded.ok) throw new Error(loaded.message)
  let state = loaded.data
  const adding = rules.filter((rule) => !state.rules.some((entry) => same(entry.title, rule.title))).length
  if (state.rules.length + adding > BEHAVIOUR_LIMITS.rules) {
    throw new Error(`This adds ${adding} rules to the ${state.rules.length} the assistant has, and an assistant can have up to ${BEHAVIOUR_LIMITS.rules}. Untick some rules, or tick Replace all. Nothing else was lost: the rest was added.`)
  }
  let written = 0
  for (const rule of rules) {
    const existing = state.rules.find((entry) => same(entry.title, rule.title))
    const answer = await behaviourRequest(scope, {
      action: "rule_save",
      revision: state.revision,
      rule: { ...(existing ? { name: existing.name } : {}), title: clip(rule.title.trim(), BEHAVIOUR_LIMITS.ruleTitle), body: clip(rule.body.trim(), BEHAVIOUR_LIMITS.ruleMarkdown) },
    })
    if (!answer.ok) {
      throw new Error(answer.error === "too_many_rules"
        ? `An assistant can have ${BEHAVIOUR_LIMITS.rules} rules. ${written} were added; remove some in Behaviour and import again.`
        : answer.message)
    }
    state = answer.data
    written += 1
  }
  return written
}

/** Add tests whose question the assistant does not have yet; returns how many were added. */
export async function addTests(scope: QaScope, tests: readonly { question: string; answer: string }[]): Promise<number> {
  if (!tests.length) return 0
  const catalog = await testsRequest<TestCatalog>(scope, "list")
  const have = catalog.tests.map((test) => test.question)
  let added = 0
  for (const test of tests) {
    if (have.some((question) => same(question, test.question))) continue
    await testsRequest(scope, "add", { question: clip(test.question.trim(), TEST_LIMITS.question), expectation: clip(plainText(test.answer), TEST_LIMITS.expectation) })
    have.push(test.question)
    added += 1
  }
  return added
}

/** The assistant's rules now (draft, else live), for "Replace all". */
export async function loadRules(scope: KnowledgeScope): Promise<{ name: string; title: string; summary: string }[]> {
  const loaded = await behaviourRequest(scope, { action: "get" })
  if (!loaded.ok) throw new Error(loaded.message)
  return loaded.data.rules.map(({ name, title, summary }) => ({ name, title, summary }))
}

/** Delete rules by name, one write at a time; returns how many were deleted. A rule already gone counts as done. */
export async function removeRules(scope: KnowledgeScope, names: readonly string[]): Promise<number> {
  if (!names.length) return 0
  const loaded = await behaviourRequest(scope, { action: "get" })
  if (!loaded.ok) throw new Error(loaded.message)
  let state = loaded.data
  let removed = 0
  for (const name of names) {
    if (!state.rules.some((rule) => rule.name === name)) continue
    const answer = await behaviourRequest(scope, { action: "rule_delete", revision: state.revision, name })
    if (!answer.ok) throw new Error(answer.message)
    state = answer.data
    removed += 1
  }
  return removed
}
