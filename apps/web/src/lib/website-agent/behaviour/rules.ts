// Rules are the version's skills, read and written as plain language. A rule
// written in the Behaviour tab is stored as a small SKILL.md:
//
//   ---
//   name: bulk-orders
//   description: Bulk orders
//   ---
//   # Bulk orders
//
//   ## When to use
//   When a visitor asks to buy 10 or more copies.
//
//   ## Steps
//   The assistant should ask for their email and say the team will reply.
//
// Skills pushed from elsewhere keep their Markdown; the card shows a plain
// summary and the editor edits their text without the front matter.

import { stripFrontmatter } from "../../mcp/markdown"
import { skillActive } from "../../mcp/snapshot"
import type { Skill } from "../../mcp/types"

export const WHEN_PREFIX = "When a visitor"
export const STEPS_PREFIX = "The assistant should"

export type RuleStatus = "unchanged" | "new" | "edited"

/** One rule as the Behaviour tab shows it. `name` is the stable id. */
export type Rule = {
  name: string
  title: string
  /** One or two plain sentences for the card. */
  summary: string
  /** True when the rule has "When to use" and "Steps": the editor shows those two fields. */
  structured: boolean
  /** The part after "When a visitor" (structured rules). */
  when: string
  /** The part after "The assistant should" (structured rules). */
  steps: string
  /** The plain instructions (unstructured rules): the text without front matter or title. */
  body: string
  markdown: string
  on: boolean
  status: RuleStatus
}

/** "no-investment-advice" → "No investment advice". */
export function humanize(name: string): string {
  const text = name.replace(/[-_]+/g, " ").replace(/\s+/g, " ").trim()
  return text ? text[0]!.toUpperCase() + text.slice(1) : name
}

/** A skill name from a title: lowercase words joined by hyphens, unique among `taken`. */
export function ruleName(title: string, taken: Iterable<string>): string {
  const base = title.normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/đ/gi, "d").toLowerCase()
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60).replace(/-+$/, "") || "rule"
  const used = new Set(taken)
  if (!used.has(base)) return base
  for (let n = 2; ; n++) if (!used.has(`${base}-${n}`)) return `${base}-${n}`
}

function frontmatterValue(markdown: string, key: string): string {
  const text = markdown.replace(/^﻿/, "")
  const block = /^---\s*\r?\n([\s\S]*?)\r?\n---/.exec(text)
  if (!block) return ""
  const line = new RegExp(`^${key}:\\s*(.+)$`, "m").exec(block[1]!)
  return line ? line[1]!.trim().replace(/^["']|["']$/g, "") : ""
}

/** Markdown to plain text: no headings marks, bullets, emphasis, links or code ticks. */
export function plainText(markdown: string): string {
  return markdown
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/^\s*(?:[-*+]|\d+[.)])\s+/gm, "")
    .replace(/\*\*(.+?)\*\*|__(.+?)__/g, "$1$2")
    .replace(/(^|\W)[*_](\S[^*_]*?)[*_](?=\W|$)/g, "$1$2")
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/`+([^`]*)`+/g, "$1")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
}

type Sections = { title: string; when: string | null; steps: string | null; body: string }

const WHEN_HEADING = /^when(?: to use)?$/i
const STEPS_HEADING = /^(?:steps|what to do|do)$/i

function sections(markdown: string): Sections {
  const lines = stripFrontmatter(markdown).replace(/\r\n/g, "\n").split("\n")
  let title = ""
  if (lines.length && /^#\s+/.test(lines.find((line) => line.trim()) ?? "")) {
    const at = lines.findIndex((line) => line.trim())
    title = lines[at]!.replace(/^#\s+/, "").trim()
    lines.splice(0, at + 1)
  }
  const body = lines.join("\n").trim()
  const parts = new Map<string, string[]>()
  let current: string | null = null
  for (const line of lines) {
    const heading = /^#{2,6}\s+(.+?)\s*:?\s*$/.exec(line)
    if (heading) {
      current = WHEN_HEADING.test(heading[1]!) ? "when" : STEPS_HEADING.test(heading[1]!) ? "steps" : `other:${heading[1]}`
      parts.set(current, [])
      continue
    }
    if (current) parts.get(current)!.push(line)
  }
  const text = (key: string) => parts.has(key) ? parts.get(key)!.join("\n").trim() : null
  const others = [...parts.keys()].some((key) => key.startsWith("other:"))
  return { title, when: others ? null : text("when"), steps: others ? null : text("steps"), body }
}

function withoutPrefix(text: string, prefix: string): string {
  const lower = text.toLowerCase()
  const start = prefix.toLowerCase()
  if (!lower.startsWith(start)) return text
  return text.slice(prefix.length).replace(/^[\s,:…]+/, "")
}

function sentence(text: string): string {
  const trimmed = text.trim()
  return !trimmed || /[.!?…]$/.test(trimmed) ? trimmed : `${trimmed}.`
}

/** A short excerpt that ends on a word boundary. */
export function clip(text: string, max: number): string {
  if (text.length <= max) return text
  const cut = text.slice(0, max)
  const space = cut.lastIndexOf(" ")
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).trimEnd()}…`
}

/** The first one or two sentences of plain text. */
function firstSentences(text: string, max = 220): string {
  const flat = text.replace(/\s*\n+\s*/g, " ").trim()
  const parts = flat.match(/[^.!?]+[.!?]+(?=\s|$)|[^.!?]+$/g) ?? [flat]
  return clip(parts.slice(0, 2).map((part) => part.trim()).join(" "), max)
}

/** How a skill reads in the Behaviour tab. */
export function toRule(skill: Skill, status: RuleStatus = "unchanged"): Rule {
  const parsed = sections(skill.markdown)
  const structured = parsed.when !== null && parsed.steps !== null
  const when = structured ? withoutPrefix(plainText(parsed.when!), WHEN_PREFIX) : ""
  const steps = structured ? withoutPrefix(plainText(parsed.steps!), STEPS_PREFIX) : ""
  const title = parsed.title || frontmatterValue(skill.markdown, "description") || humanize(skill.name)
  const body = structured ? "" : parsed.body
  const plain = plainText(body)
  const summary = structured
    ? clip(`${sentence(`${WHEN_PREFIX} ${when.replace(/[.!?]+$/, "")}`).replace(/\.$/, "")}: ${STEPS_PREFIX.toLowerCase()} ${sentence(steps)}`, 240)
    : plain ? firstSentences(plain) : ""
  return { name: skill.name, title: clip(title, 120), summary, structured, when, steps, body, markdown: skill.markdown, on: skillActive(skill), status }
}

/** The SKILL.md for a rule written in the tab. */
export function structuredMarkdown(name: string, title: string, when: string, steps: string): string {
  const oneLine = title.replace(/\s+/g, " ").trim()
  return [
    "---",
    `name: ${name}`,
    `description: ${oneLine}`,
    "---",
    `# ${oneLine}`,
    "",
    "## When to use",
    sentence(`${WHEN_PREFIX} ${withoutPrefix(when.trim(), WHEN_PREFIX)}`),
    "",
    "## Steps",
    sentence(`${STEPS_PREFIX} ${withoutPrefix(steps.trim(), STEPS_PREFIX)}`),
    "",
  ].join("\n")
}

/** A free-text rule keeps the skill's own front matter and gets the new title and text. */
export function plainMarkdown(previous: string, title: string, body: string): string {
  const text = previous.replace(/^﻿/, "")
  const front = /^---\s*\r?\n[\s\S]*?\r?\n---\s*(?:\r?\n|$)/.exec(text)?.[0] ?? ""
  return `${front}# ${title.replace(/\s+/g, " ").trim()}\n\n${body.trim()}\n`
}
