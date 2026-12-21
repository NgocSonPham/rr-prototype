import { personalitySchema, examplesSchema, describeVoice, type Personality, type Example } from "./personality"
// Pure rules of the Behaviour tab: how a settings patch or a rule edit changes
// the draft snapshot, and how two versions' settings compare. No database, so
// the API, the versions diff and the tests share exactly these rules.

import { cloneSnapshot, skillActive } from "../../mcp/snapshot"
import type { Skill, Snapshot } from "../../mcp/types"
import { plainMarkdown, ruleName, structuredMarkdown, toRule, type Rule, type RuleStatus } from "./rules"
import {
  BEHAVIOUR_LIMITS,
  behaviourOf,
  cleanTopics,
  REPLY_LANGUAGES,
  TONES,
  WHEN_UNSURE,
  type Behaviour,
} from "./types"

export class BehaviourError extends Error {
  constructor(readonly code: string, readonly status: number, readonly details?: Record<string, unknown>) {
    super(code)
  }
}

const invalid = (field: string) => new BehaviourError("invalid_input", 400, { field })

function text(value: unknown, field: string, max: number, required = false): string {
  if (typeof value !== "string") throw invalid(field)
  const trimmed = value.trim()
  if (trimmed.length > max || (required && !trimmed)) throw invalid(field)
  return trimmed
}

/** Validate a partial settings patch. Unknown keys are refused. */
export function checkSettings(raw: unknown): Partial<Behaviour> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw invalid("settings")
  const patch: Partial<Behaviour> = {}
  for (const [key, value] of Object.entries(raw)) {
    switch (key) {
      case "personality": {
        const result = personalitySchema.safeParse(value)
        if (!result.success) throw invalid(key)
        patch.personality = result.data
        break
      }
      case "examples": {
        const result = examplesSchema.safeParse(value)
        if (!result.success) throw invalid(key)
        patch.examples = result.data
        break
      }
      case "tone":
        if (value !== null && !(TONES as readonly unknown[]).includes(value)) throw invalid(key)
        patch.tone = value as Behaviour["tone"]
        break
      case "tone_note":
        patch.tone_note = text(value, key, BEHAVIOUR_LIMITS.toneNote)
        break
      case "language":
        if (!(REPLY_LANGUAGES as readonly unknown[]).includes(value)) throw invalid(key)
        patch.language = value as Behaviour["language"]
        break
      case "always_ask": {
        if (!Array.isArray(value) || value.some((topic) => typeof topic !== "string" || topic.trim().length > BEHAVIOUR_LIMITS.topic)) throw invalid(key)
        const topics = cleanTopics(value)
        if (topics.length > BEHAVIOUR_LIMITS.topics) throw invalid(key)
        patch.always_ask = topics
        break
      }
      case "when_unsure":
        if (!(WHEN_UNSURE as readonly unknown[]).includes(value)) throw invalid(key)
        patch.when_unsure = value as Behaviour["when_unsure"]
        break
      case "handoff_message":
        patch.handoff_message = text(value, key, BEHAVIOUR_LIMITS.handoffMessage)
        break
      default:
        throw invalid(key)
    }
  }
  return patch
}

/** A rule as the tab sends it: the two sentences, free text, or (Advanced) the raw Markdown. */
export type RuleInput = {
  name?: string
  title?: string
  when?: string
  steps?: string
  body?: string
  markdown?: string
  /** Undo of a delete: put it back on/off and at its old place. */
  on?: boolean
  at?: number
}

export function checkRule(raw: unknown): RuleInput {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw invalid("rule")
  const value = raw as Record<string, unknown>
  const rule: RuleInput = {}
  if (value.name !== undefined) rule.name = text(value.name, "name", 120, true)
  if (value.markdown !== undefined) {
    rule.markdown = text(value.markdown, "markdown", BEHAVIOUR_LIMITS.ruleMarkdown, true)
  } else {
    rule.title = text(value.title, "title", BEHAVIOUR_LIMITS.ruleTitle, true)
    if (value.body !== undefined) rule.body = text(value.body, "body", BEHAVIOUR_LIMITS.ruleMarkdown, true)
    else {
      rule.when = text(value.when, "when", BEHAVIOUR_LIMITS.ruleWhen, true)
      rule.steps = text(value.steps, "steps", BEHAVIOUR_LIMITS.ruleSteps, true)
    }
  }
  if (value.on !== undefined) {
    if (typeof value.on !== "boolean") throw invalid("on")
    rule.on = value.on
  }
  if (value.at !== undefined) {
    if (!Number.isInteger(value.at) || (value.at as number) < 0) throw invalid("at")
    rule.at = value.at as number
  }
  return rule
}

/** A draft edit, or null when nothing changes. `name` is the rule it touched. */
export type BehaviourEdit = { snapshot: Snapshot; name?: string } | null

export function planSettings(base: Snapshot, patch: Partial<Behaviour>): BehaviourEdit {
  const current = behaviourOf(base.behaviour)
  const next = { ...current, ...patch }
  // One source of tone for both old clients and the Phase 1 short replies.
  if (patch.personality) {
    const preset = patch.personality.preset
    next.tone = preset === "Professional" ? "professional" : preset === "Friendly" ? "friendly" : preset === "Warm" ? "warm" : null
  } else if (patch.tone !== undefined) {
    delete next.personality
  }
  if (!next.examples?.length) delete next.examples
  if (JSON.stringify(current) === JSON.stringify(next)) return null
  const snapshot = cloneSnapshot(base)
  snapshot.behaviour = next
  return { snapshot }
}

/** The skill as stored: `off` when switched off; a template placeholder stops being one once edited. */
const withState = (name: string, markdown: string, on: boolean): Skill => on ? { name, markdown } : { name, markdown, off: true }

export function planRuleSave(base: Snapshot, input: RuleInput): BehaviourEdit {
  const snapshot = cloneSnapshot(base)
  const at = input.name ? snapshot.skills.findIndex((skill) => skill.name === input.name) : -1
  const existing = at >= 0 ? snapshot.skills[at]! : undefined
  // An undo of a delete names a rule that is gone: it comes back as it was.
  const restoring = !!input.name && !existing && input.markdown !== undefined
  if (input.name && !existing && !restoring) throw new BehaviourError("rule_not_found", 404)
  if (!existing && snapshot.skills.filter((skill) => skill.deferred !== true).length >= BEHAVIOUR_LIMITS.rules) throw new BehaviourError("too_many_rules", 409)

  const name = existing?.name ?? input.name ?? ruleName(input.title ?? "rule", snapshot.skills.map((skill) => skill.name))
  const markdown = input.markdown
    ?? (input.body !== undefined
      ? plainMarkdown(existing?.markdown ?? "", input.title!, input.body)
      : structuredMarkdown(name, input.title!, input.when!, input.steps!))
  const on = input.on ?? (existing ? skillActive(existing) : true)
  if (existing && existing.markdown === markdown && skillActive(existing) === on) return null

  const skill = withState(name, markdown, on)
  if (existing) snapshot.skills[at] = skill
  else snapshot.skills.splice(Math.min(input.at ?? snapshot.skills.length, snapshot.skills.length), 0, skill)
  return { snapshot, name }
}

export function planRuleToggle(base: Snapshot, name: string, on: boolean): BehaviourEdit {
  const at = base.skills.findIndex((skill) => skill.name === name)
  if (at < 0) throw new BehaviourError("rule_not_found", 404)
  const skill = base.skills[at]!
  if (skillActive(skill) === on) return null
  const snapshot = cloneSnapshot(base)
  snapshot.skills[at] = withState(skill.name, skill.markdown, on)
  return { snapshot, name }
}

export function planRuleDelete(base: Snapshot, name: string): BehaviourEdit {
  if (!base.skills.some((skill) => skill.name === name)) return null
  const snapshot = cloneSnapshot(base)
  snapshot.skills = snapshot.skills.filter((skill) => skill.name !== name)
  return { snapshot, name }
}

/**
 * The rules of a draft, each marked against the live version. Placeholders
 * that older templates added (`deferred`: a name with no instructions, which
 * the reply engine skips) are not shown: they do nothing and only pointed to
 * screens the release does not have.
 */
export function rulesOf(draft: Snapshot, live: Snapshot | null): Rule[] {
  const before = new Map((live?.skills ?? []).map((skill) => [skill.name, skill]))
  return draft.skills.filter((skill) => skill.deferred !== true).map((skill) => {
    const previous = before.get(skill.name)
    const status: RuleStatus = !live ? "unchanged" : !previous ? "new"
      : previous.markdown !== skill.markdown || skillActive(previous) !== skillActive(skill) ? "edited"
      : "unchanged"
    return toRule(skill, status)
  })
}

/** One changed setting, in words an owner reads. */
export type BehaviourChange = { key: keyof Behaviour; label: string; before: string; after: string }

const LABELS: Record<keyof Behaviour, string> = {
  personality: "Voice settings",
  examples: "Conversation examples",
  tone: "Tone",
  tone_note: "Custom instructions",
  language: "Reply language",
  always_ask: "Always hand off these topics",
  when_unsure: "When the assistant is not sure",
  handoff_message: "What the assistant says when handing off",
}

const TONE_NAMES: Record<string, string> = { friendly: "Friendly", professional: "Professional", warm: "Warm" }
const LANGUAGE_NAMES: Record<string, string> = { match: "Match the visitor", en: "Always English", vi: "Always Vietnamese" }
const UNSURE_NAMES: Record<string, string> = {
  offer_contact: "Offer the email form",
  clarify_first: "Ask one question first, then offer the email form",
}

function describe(key: keyof Behaviour, value: Behaviour[keyof Behaviour]): string {
  switch (key) {
    case "personality": return value ? describeVoice(value as Personality) : "Original tone"
    case "examples": return (value as Example[] | undefined)?.map(e => [e.visitor, e.preferred, e.avoid && "Avoid “" + e.avoid + "”"].filter(Boolean).join(" → ")).join("\n") || "None"
    case "tone": return value ? TONE_NAMES[value as string] ?? String(value) : "Not set"
    case "language": return LANGUAGE_NAMES[value as string] ?? String(value)
    case "when_unsure": return UNSURE_NAMES[value as string] ?? String(value)
    case "always_ask": return (value as string[]).length ? (value as string[]).join(", ") : "Only the built-in topics"
    default: return (value as string) || "Not set"
  }
}

/** Setting-by-setting differences between two versions (missing settings read as the defaults). */
export function diffBehaviour(live: Behaviour | undefined, draft: Behaviour | undefined): BehaviourChange[] {
  const before = behaviourOf(live)
  const after = behaviourOf(draft)
  return (Object.keys(LABELS) as (keyof Behaviour)[]).flatMap((key) => {
    const a = describe(key, before[key])
    const b = describe(key, after[key])
    return JSON.stringify(before[key]) === JSON.stringify(after[key]) ? [] : [{ key, label: LABELS[key], before: a, after: b }]
  })
}
