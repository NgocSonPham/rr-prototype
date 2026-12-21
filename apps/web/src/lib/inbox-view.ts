// Pure helpers behind the Inbox: where an item comes from (its source), the
// campaign tags, short previews and the share kit as structured groups.

import type { InboxItem } from "./campaign"

export type InboxSource = "campaign" | "comments" | "messenger" | "website" | "brain" | "brand"

export const SOURCES: { id: InboxSource; label: string; hint: string }[] = [
  { id: "campaign", label: "Campaign work", hint: "Questions, plans and posts from the crew" },
  { id: "comments", label: "Comments", hint: "Replies to approve on Facebook and Instagram" },
  { id: "messenger", label: "Messenger", hint: "Follow-ups Cleo wants to send" },
  { id: "website", label: "Website chat", hint: "Visitors Coco handed to you" },
  { id: "brain", label: "Company brain", hint: "Ollie's change plans to review" },
  { id: "brand", label: "Brand kit", hint: "Ollie's brand kit drafts to review" },
]

/**
 * Where an item comes from. Items carry no source column: it follows from
 * the agent, the kind and the payload, so old rows get a source too.
 */
export function sourceOf(item: Pick<InboxItem, "kind" | "agent" | "title" | "reply">): InboxSource {
  const title = item.title.toLowerCase()
  if (item.agent === "ollie" && title.startsWith("company brain")) return "brain"
  if (title.startsWith("website chat")) return "website"
  if (title.startsWith("brand kit")) return "brand"
  if (item.agent === "closer" || title.includes("messenger")) return "messenger"
  if (item.kind === "reply" || item.reply) return "comments"
  return "campaign"
}

export type CampaignTag = { id: string; name: string; count: number }

/** The campaigns the open items belong to, most items first: the automatic tags. */
export function campaignTags(items: InboxItem[]): CampaignTag[] {
  const tags = new Map<string, CampaignTag>()
  for (const item of items) {
    if (!item.campaignId) continue
    const tag = tags.get(item.campaignId) ?? { id: item.campaignId, name: item.campaign ?? "Campaign", count: 0 }
    tag.count++
    tags.set(item.campaignId, tag)
  }
  return [...tags.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
}

export type ShareGroup = {
  n: number
  name: string
  url: string
  text: string
  /** "Vietnamese · 85,000 members · ~40 posts a day · public · fit 8/10 · for …", when Scout vetted the group. */
  facts?: string
  why?: string
  check?: string
}
export type DroppedShareGroup = { name: string; url: string; reason: string }

/** The groups that were looked at and dropped, from the kit's "## Dropped" list. */
export function parseDroppedGroups(detail: string): DroppedShareGroup[] {
  const m = /##\s*Dropped\s*\n([\s\S]*)$/.exec(detail)
  if (!m) return []
  return m[1]
    .split("\n")
    .map((line) => /^-\s+(.+?)(?:\s+\((https?:\/\/[^)]+)\))?:\s+(.+)$/.exec(line.trim()))
    .flatMap((x) => (x ? [{ name: x[1], url: x[2] ?? "", reason: x[3] }] : []))
}

/** A share kit's groups (#16 share kit body), or null when the detail is not one. */
export function parseShareKit(detail: string): ShareGroup[] | null {
  if (!/##\s*\d+\.\s/.test(detail)) return null
  const blocks = detail.split(/(?:^|\s)---(?:\s|$)/).map((b) => b.trim()).filter(Boolean)
  const groups: ShareGroup[] = []
  for (const block of blocks) {
    const m = /^##\s*(\d+)\.\s+([\s\S]*)$/.exec(block)
    if (!m) continue
    const rest = m[2]
    const url = /https?:\/\/\S+/.exec(rest)?.[0] ?? ""
    const at = url ? rest.indexOf(url) : -1
    const name = (at >= 0 ? rest.slice(0, at) : rest.split("\n")[0]).trim()
    const body = (at >= 0 ? rest.slice(at + url.length) : rest.split("\n").slice(1).join("\n")).trim()
    const lines = body.split("\n")
    const meta: string[] = []
    while (lines.length > 0 && lines[0].startsWith("> ")) meta.push(lines.shift()!.slice(2).trim())
    const group: ShareGroup = { n: Number(m[1]), name: name || `Group ${m[1]}`, url: url.replace(/[).,]+$/, ""), text: lines.join("\n").trim() }
    for (const line of meta) {
      if (line.startsWith("Why: ")) group.why = line.slice(5)
      else if (line.startsWith("Check: ")) group.check = line.slice(7)
      else if (!group.facts) group.facts = line
    }
    groups.push(group)
  }
  return groups.length > 0 ? groups : null
}

/** One line of the detail for the list (markdown marks and links removed). */
export function previewOf(item: Pick<InboxItem, "detail" | "reply">, max = 110): string {
  const raw = item.reply ? `“${item.reply.comment}”` : item.detail
  const kit = parseShareKit(raw)
  const text = kit
    ? `${kit.length} groups: ${kit.slice(0, 3).map((g) => g.name).join(", ")}${kit.length > 3 ? "…" : ""}`
    : raw.replace(/#+\s*/g, "").replace(/https?:\/\/\S+/g, "").replace(/\s+/g, " ").trim()
  return text.length <= max ? text : `${text.slice(0, max - 1).trimEnd()}…`
}

/** "5m", "3h", "2d" since the item arrived; "" without a time. */
export function ageOf(createdAt: string | undefined, now = Date.now()): string {
  if (!createdAt) return ""
  const minutes = Math.max(0, Math.round((now - new Date(createdAt).getTime()) / 60000))
  if (minutes < 1) return "now"
  if (minutes < 60) return `${minutes}m`
  const hours = Math.round(minutes / 60)
  return hours < 24 ? `${hours}h` : `${Math.round(hours / 24)}d`
}
