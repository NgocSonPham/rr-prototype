// `inbox.share_kit`: Meta's API cannot post into Facebook groups, so Scout hands
// Sonny one Inbox item with every vetted group, why it was kept, what is known
// about it (members, activity, language) and a post written for THAT group, in
// its language, ready to copy. Groups that were looked at and dropped are
// listed with the reason. The tool refuses a kit where two groups get the same
// text, or a Vietnamese group gets an English post.

import { ToolError } from "../errors.ts"
import type { Tool } from "../types.ts"
import { guessLanguage } from "./group-inspect.ts"
import { aiTell } from "./inbox-comment-kit.ts"

export type ShareKitGroup = {
  name: string
  url: string
  text: string
  /** The language the group's members post in, e.g. "Vietnamese". */
  language?: string
  /** The target segment this group reaches. */
  segment?: string
  /** Why the group was kept: audience fit, activity. */
  why?: string
  members?: number | null
  postsPerDay?: number | null
  privacy?: string | null
  /** 0-10: fit, activity and rules together. */
  score?: number | null
  /** What to check by hand before posting (rules, link policy). */
  check?: string
}
export type DroppedGroup = { name: string; url: string; reason: string }

const str = (value: unknown): string => (typeof value === "string" ? value.trim() : "")
const num = (value: unknown): number | null => (typeof value === "number" && Number.isFinite(value) ? value : null)

function parseGroups(input: unknown): ShareKitGroup[] {
  const raw = (input as Record<string, unknown>).groups
  if (!Array.isArray(raw) || raw.length === 0) {
    throw new ToolError("invalid_input", '"groups" must be a non-empty list.')
  }
  return raw.map((entry, index) => {
    const item = (typeof entry === "object" && entry !== null ? entry : {}) as Record<string, unknown>
    const [name, url, text] = ["name", "url", "text"].map((field) => {
      const value = item[field]
      if (typeof value !== "string" || value.trim() === "") {
        throw new ToolError("invalid_input", `groups[${index}].${field} must be a non-empty string.`)
      }
      return value.trim()
    }) as [string, string, string]
    const group: ShareKitGroup = { name, url, text }
    for (const key of ["language", "segment", "why", "privacy", "check"] as const) if (str(item[key])) group[key] = str(item[key])
    for (const key of ["members", "postsPerDay", "score"] as const) if (num(item[key]) !== null) group[key] = num(item[key])
    return group
  })
}

function parseDropped(input: unknown): DroppedGroup[] {
  const raw = (input as Record<string, unknown>).dropped
  if (!Array.isArray(raw)) return []
  return raw.flatMap((entry) => {
    const item = (typeof entry === "object" && entry !== null ? entry : {}) as Record<string, unknown>
    return str(item.name) && str(item.reason) ? [{ name: str(item.name), url: str(item.url), reason: str(item.reason) }] : []
  })
}

const words = (text: string) => new Set(text.toLowerCase().normalize("NFC").match(/\p{L}+/gu) ?? [])

/** Word overlap of two texts, 0..1 (Jaccard). */
export function overlap(a: string, b: string): number {
  const x = words(a)
  const y = words(b)
  if (x.size === 0 || y.size === 0) return 0
  let both = 0
  for (const w of x) if (y.has(w)) both += 1
  return both / (x.size + y.size - both)
}

export const MAX_OVERLAP = 0.7

/** The problems that make a kit unfit to hand over; empty when it is fine. */
export function shareKitProblems(groups: readonly ShareKitGroup[]): string[] {
  const problems: string[] = []
  for (let i = 0; i < groups.length; i += 1) {
    for (let j = i + 1; j < groups.length; j += 1) {
      if (overlap(groups[i]!.text, groups[j]!.text) > MAX_OVERLAP) {
        problems.push(`groups ${i + 1} and ${j + 1} have nearly the same text: write a different post for each group (its topic, its members, its angle)`)
      }
    }
    const g = groups[i]!
    const tell = aiTell(g.text.slice(0, 440))
    if (tell && !/too long/.test(tell)) problems.push(`group ${i + 1} (${g.name}) reads as AI because ${tell}`)
    const vietnameseGroup = /^(vi|vietnamese|tiếng việt)/i.test(g.language ?? "")
    if (vietnameseGroup && guessLanguage(g.text) === "en") {
      problems.push(`group ${i + 1} (${g.name}) is Vietnamese but its text is English: write it natively in Vietnamese`)
    }
  }
  return problems
}

const fmt = (n: number) => n.toLocaleString("en-US")

/** The facts line of one group, e.g. "Vietnamese · 45,000 members · ~10 posts a day · public · fit 8/10". */
export function factsLine(g: ShareKitGroup): string {
  return [
    g.language,
    g.members != null ? `${fmt(g.members)} members` : "members unknown",
    g.postsPerDay != null ? `~${g.postsPerDay} posts a day` : "activity unknown",
    g.privacy,
    g.score != null ? `fit ${g.score}/10` : "",
    g.segment ? `for ${g.segment}` : "",
  ]
    .filter(Boolean)
    .join(" · ")
}

/** Markdown body: one section per group (facts as "> " lines, then the post), then the dropped groups. */
export function renderShareKit(groups: readonly ShareKitGroup[], dropped: readonly DroppedGroup[] = []): string {
  const sections = groups.map((g, i) =>
    [
      `## ${i + 1}. ${g.name}`,
      g.url,
      `> ${factsLine(g)}`,
      g.why ? `> Why: ${g.why}` : "",
      g.check ? `> Check: ${g.check}` : "",
      "",
      g.text,
    ]
      .filter((line, n) => line !== "" || n === 5)
      .join("\n"),
  )
  const tail = dropped.length
    ? `\n\n---\n\n## Dropped\n${dropped.map((d) => `- ${d.name}${d.url ? ` (${d.url})` : ""}: ${d.reason}`).join("\n")}`
    : ""
  return sections.join("\n\n---\n\n") + tail
}

export const inboxShareKit: Tool = {
  name: "inbox.share_kit",
  description:
    'Create ONE Inbox item "Share kit: N groups" for Sonny: each vetted Facebook group with its facts (language, members, posts a day, fit score, segment), why it was kept, and a post written for that group in its language. List the groups you dropped and why. Refused when two groups share the same text or a Vietnamese group gets English text.',
  effect: "write",
  input_schema: {
    type: "object",
    properties: {
      groups: {
        type: "array",
        description: "The vetted groups to share in, best first.",
        items: {
          type: "object",
          properties: {
            name: { type: "string" },
            url: { type: "string" },
            text: { type: "string", description: "The post for THIS group, in its language, ready to paste." },
            language: { type: "string", description: "The language members post in, e.g. Vietnamese." },
            segment: { type: "string", description: "The target segment this group reaches." },
            why: { type: "string", description: "Why the group is worth it: fit and activity." },
            members: { type: "number", description: "From group.inspect; leave out when unknown." },
            postsPerDay: { type: "number", description: "From group.inspect; leave out when unknown." },
            privacy: { type: "string", description: "public or private, from group.inspect." },
            score: { type: "number", description: "0-10: fit, activity and rules." },
            check: { type: "string", description: "What Sonny must check before posting (rules, links)." },
          },
          required: ["name", "url", "text", "language"],
          additionalProperties: false,
        },
      },
      dropped: {
        type: "array",
        description: "Groups looked at and not kept.",
        items: {
          type: "object",
          properties: { name: { type: "string" }, url: { type: "string" }, reason: { type: "string" } },
          required: ["name", "reason"],
          additionalProperties: false,
        },
      },
    },
    required: ["groups"],
    additionalProperties: false,
  },
  async run(input, ctx) {
    if (typeof input !== "object" || input === null) {
      throw new ToolError("invalid_input", "inbox.share_kit needs an object with groups.")
    }
    const groups = parseGroups(input)
    const problems = shareKitProblems(groups)
    if (problems.length > 0) throw new ToolError("invalid_input", `Share kit not created: ${problems.join("; ")}.`)
    const dropped = parseDropped(input)
    if (!ctx.inbox) {
      throw new ToolError("not_connected", "The Inbox is not connected in this turn, so the share kit was not created.")
    }
    const title = `Share kit: ${groups.length} group${groups.length === 1 ? "" : "s"}`
    const { id } = await ctx.inbox.create({
      title,
      detail: renderShareKit(groups, dropped),
      campaignId: ctx.campaignId ?? null,
      taskId: ctx.taskId ?? null,
      agentId: ctx.agentId ?? null,
    })
    return { status: "created", inbox_id: id, title }
  },
}
