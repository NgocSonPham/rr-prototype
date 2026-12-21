// `group.inspect`: what can be known about a Facebook group without logging
// in. Facebook does not show group pages to anonymous readers, but search
// engines index each public group's card ("Public group · 45K members · 10
// posts a day" and its description). This tool searches for the group, reads
// those public signals, guesses the language of its description, and says
// plainly what it could not see. It never logs in and never posts.

import { ToolError, requireString } from "../errors.ts"
import type { Tool, ToolContext } from "../types.ts"
import { webSearch, type WebSearchResult } from "./web-search.ts"

export type GroupFacts = {
  url: string
  name: string
  members: number | null
  /** Posts per day, from "10 posts a day" / "70 posts a week" / "10 bài viết/ngày". */
  postsPerDay: number | null
  privacy: "public" | "private" | null
  language: "vi" | "en" | "mixed" | null
  description: string
  /** Where each fact came from (search result URLs). */
  sources: string[]
  /** What could not be seen, in plain words. */
  unknown: string[]
}

const NUMBER = String.raw`(\d+(?:[.,]\d+)?)\s*(K|k|N|n|nghìn|ngàn|M|Tr|tr|triệu)?`

/** "45K", "1,2 Tr", "12.345", "3.4M" → a number. */
export function parseCount(value: string, unit = ""): number | null {
  let text = value.trim()
  const scaled = /^(k|n|nghìn|ngàn|m|tr|triệu)$/i.test(unit)
  // 12.345 / 12,345 without a unit is a thousands separator.
  if (!scaled && /^\d{1,3}([.,]\d{3})+$/.test(text)) text = text.replace(/[.,]/g, "")
  else text = text.replace(",", ".")
  const n = Number(text)
  if (!Number.isFinite(n)) return null
  const u = unit.toLowerCase()
  if (u === "k" || u === "n" || u === "nghìn" || u === "ngàn") return Math.round(n * 1_000)
  if (u === "m" || u === "tr" || u === "triệu") return Math.round(n * 1_000_000)
  return Math.round(n)
}

export function parseMembers(text: string): number | null {
  const m = new RegExp(`${NUMBER}\\s*(members|member|thành viên)`, "i").exec(text)
  return m ? parseCount(m[1]!, m[2] ?? "") : null
}

export function parsePostsPerDay(text: string): number | null {
  const day = new RegExp(`${NUMBER}\\s*(?:new\\s+)?(?:posts?|bài viết)\\s*(?:a|per|\\/|mỗi|một)\\s*(day|ngày)`, "i").exec(text)
  if (day) return parseCount(day[1]!, day[2] ?? "")
  const week = new RegExp(`${NUMBER}\\s*(?:new\\s+)?(?:posts?|bài viết)\\s*(?:a|per|\\/|mỗi|một)\\s*(week|tuần)`, "i").exec(text)
  if (week) {
    const n = parseCount(week[1]!, week[2] ?? "")
    return n === null ? null : Math.round((n / 7) * 10) / 10
  }
  const month = new RegExp(`${NUMBER}\\s*(?:new\\s+)?(?:posts?|bài viết)\\s*(?:a|per|\\/|mỗi|một)\\s*(month|tháng)`, "i").exec(text)
  if (month) {
    const n = parseCount(month[1]!, month[2] ?? "")
    return n === null ? null : Math.round((n / 30) * 10) / 10
  }
  return null
}

export function parsePrivacy(text: string): "public" | "private" | null {
  if (/(public group|nhóm công khai|công khai)/i.test(text)) return "public"
  if (/(private group|nhóm riêng tư|riêng tư)/i.test(text)) return "private"
  return null
}

const VI = /[ăâđêôơưàáảãạằắẳẵặầấẩẫậèéẻẽẹềếểễệìíỉĩịòóỏõọồốổỗộờớởỡợùúủũụừứửữựỳýỷỹỵ]/gi

/** Vietnamese diacritics share of the letters: a cheap, honest language guess. */
export function guessLanguage(text: string): "vi" | "en" | "mixed" | null {
  const letters = text.match(/\p{L}/gu)?.length ?? 0
  if (letters < 20) return null
  const vi = text.match(VI)?.length ?? 0
  const share = vi / letters
  if (share > 0.08) return "vi"
  if (share > 0.02) return "mixed"
  return "en"
}

const groupKey = (url: string): string | null => {
  const m = /facebook\.com\/groups\/([^/?#]+)/i.exec(url)
  return m ? decodeURIComponent(m[1]!).toLowerCase() : null
}

/** Read the facts from search results that point at this group. */
export function factsFromResults(url: string, name: string, results: WebSearchResult[]): GroupFacts {
  const key = groupKey(url)
  const mine = results.filter((r) => (key ? groupKey(r.url) === key : r.url === url))
  const text = mine.map((r) => `${r.title} ${r.snippet}`).join(" \n ")
  const members = parseMembers(text)
  const postsPerDay = parsePostsPerDay(text)
  const privacy = parsePrivacy(text)
  const description = mine
    .map((r) => r.snippet)
    .sort((a, b) => b.length - a.length)[0] ?? ""
  const language = guessLanguage(mine.map((r) => `${r.title} ${r.snippet}`).join(" "))
  const title = mine[0]?.title.replace(/\s*[|·-]\s*Facebook\s*$/i, "").trim()
  const unknown: string[] = []
  if (mine.length === 0) unknown.push("no public search result for this group: it may be private, renamed or gone")
  if (members === null) unknown.push("member count")
  if (postsPerDay === null) unknown.push("posting activity")
  if (privacy === null) unknown.push("public or private")
  unknown.push("posting rules (open the group's About page before sharing)")
  return {
    url,
    name: title || name,
    members,
    postsPerDay,
    privacy,
    language,
    description,
    sources: [...new Set(mine.map((r) => r.url))],
    unknown,
  }
}

export async function inspectGroup(input: { url: string; name?: string }, ctx: ToolContext): Promise<GroupFacts> {
  const key = groupKey(input.url)
  if (!key) throw new ToolError("invalid_input", `"${input.url}" is not a Facebook group URL (facebook.com/groups/...).`)
  const queries = [`facebook.com/groups/${key}`, input.name ? `"${input.name}" nhóm facebook thành viên` : ""].filter(Boolean)
  const results: WebSearchResult[] = []
  for (const query of queries) {
    try {
      const output = (await webSearch.run({ query }, ctx)) as { results?: WebSearchResult[] }
      results.push(...(output.results ?? []))
    } catch {
      // One failed search leaves that query out; the facts say what is unknown.
    }
  }
  return factsFromResults(input.url, input.name ?? key, results)
}

export const groupInspect: Tool = {
  name: "group.inspect",
  description:
    "Check a Facebook group before sharing in it: members, posts per day, public or private, the language of its description, with the search results it came from and what could not be seen. Facebook hides groups from anonymous readers, so unknown fields stay null; never guess them.",
  effect: "read",
  input_schema: {
    type: "object",
    properties: {
      url: { type: "string", description: "The group URL, https://www.facebook.com/groups/..." },
      name: { type: "string", description: "The group's name, if known." },
    },
    required: ["url"],
    additionalProperties: false,
  },
  async run(input, ctx) {
    const url = requireString(input, "url")
    const name = typeof (input as Record<string, unknown>).name === "string" ? ((input as Record<string, unknown>).name as string) : undefined
    return inspectGroup({ url, ...(name ? { name } : {}) }, ctx)
  },
}
