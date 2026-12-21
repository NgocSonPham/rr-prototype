// Input validation for sync_agent. Sizes mirror the database checks where they
// exist (persona 20 000); the rest are route limits so one call cannot push a
// huge draft. Prompt-injection matches only warn: the text still lands in the
// draft for a person to review.

import { checkFrontmatter, findInjectionSignals } from "./markdown"
import type { SyncInput } from "./types"

export const LIMITS = {
  persona: 20_000,
  skillName: 120,
  skillMarkdown: 100_000,
  skills: 100,
  brainTitle: 200,
  // brain_items.body has a database check of 1..20000.
  brainBody: 20_000,
  brainItems: 200,
  brainTags: 20,
  brainAsks: 20,
  brainKind: 40,
  removeIds: 200,
} as const

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** brain_items.kind check in 20261209175000_company_brain.sql. */
export const BRAIN_KINDS = ["fact", "policy", "faq", "product", "brand", "lesson", "instruction", "complaint"] as const
export const DEFAULT_BRAIN_KIND = "fact"

export type ValidationResult = {
  errors: string[]
  warnings: string[]
}

/**
 * Collect every size/shape error and every injection warning in one pass, so a
 * sync response can tell the client everything wrong with its input at once.
 */
export function validateSyncInput(input: SyncInput): ValidationResult {
  const errors: string[] = []
  const warnings: string[] = []
  const flag = (where: string, text: string) => {
    for (const label of findInjectionSignals(text)) warnings.push(`${where}: ${label}`)
  }

  if (input.persona !== undefined) {
    if (input.persona.length > LIMITS.persona) {
      errors.push(`persona is ${input.persona.length} characters; the limit is ${LIMITS.persona}`)
    }
    flag("persona", input.persona)
  }

  const skills = input.skills ?? []
  if (skills.length > LIMITS.skills) errors.push(`too many skills (${skills.length}); the limit is ${LIMITS.skills}`)
  const skillNames = new Set<string>()
  skills.forEach((skill, index) => {
    const where = `skills[${index}]`
    const name = typeof skill.name === "string" ? skill.name.trim() : ""
    const markdown = typeof skill.markdown === "string" ? skill.markdown : ""
    if (!name) errors.push(`${where}.name is required`)
    else if (name.length > LIMITS.skillName) errors.push(`${where}.name is longer than ${LIMITS.skillName}`)
    else if (skillNames.has(name)) errors.push(`${where}.name "${name}" appears twice`)
    skillNames.add(name)
    if (markdown.length > LIMITS.skillMarkdown) {
      errors.push(`${where}.markdown is longer than ${LIMITS.skillMarkdown} characters`)
    }
    const front = checkFrontmatter(markdown)
    if (!front.ok) errors.push(`${where}.markdown: ${front.error}`)
    flag(`${where} "${name || "unnamed"}"`, markdown)
  })

  const items = input.brain_items ?? []
  if (items.length > LIMITS.brainItems) {
    errors.push(`too many brain_items (${items.length}); the limit is ${LIMITS.brainItems}`)
  }
  items.forEach((item, index) => {
    const where = `brain_items[${index}]`
    if (item.id !== undefined && !UUID.test(item.id)) errors.push(`${where}.id is not a UUID`)
    const title = typeof item.title === "string" ? item.title.trim() : ""
    const body = typeof item.body === "string" ? item.body : ""
    if (!title) errors.push(`${where}.title is required`)
    else if (title.length > LIMITS.brainTitle) errors.push(`${where}.title is longer than ${LIMITS.brainTitle}`)
    if (body.length > LIMITS.brainBody) errors.push(`${where}.body is longer than ${LIMITS.brainBody} characters`)
    if (item.kind !== undefined) {
      if (item.kind.length > LIMITS.brainKind) errors.push(`${where}.kind is longer than ${LIMITS.brainKind}`)
      else if (!(BRAIN_KINDS as readonly string[]).includes(item.kind)) {
        errors.push(`${where}.kind must be one of: ${BRAIN_KINDS.join(", ")}`)
      }
    }
    if ((item.tags?.length ?? 0) > LIMITS.brainTags) errors.push(`${where}.tags has more than ${LIMITS.brainTags} entries`)
    if ((item.asks?.length ?? 0) > LIMITS.brainAsks) errors.push(`${where}.asks has more than ${LIMITS.brainAsks} entries`)
    const front = checkFrontmatter(body)
    if (!front.ok) errors.push(`${where}.body: ${front.error}`)
    flag(`${where} "${title || "untitled"}"`, `${title}\n${body}`)
  })

  const remove = input.remove_item_ids ?? []
  if (remove.length > LIMITS.removeIds) {
    errors.push(`too many remove_item_ids (${remove.length}); the limit is ${LIMITS.removeIds}`)
  }
  remove.forEach((id, index) => {
    if (!UUID.test(id)) errors.push(`remove_item_ids[${index}] is not a UUID`)
  })

  return { errors, warnings }
}