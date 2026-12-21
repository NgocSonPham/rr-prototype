// Pure helpers for the Inbox redesign (#160): which group an item belongs to,
// its campaign tag, how a share kit body and a diff payload are read, and the
// short summary a card shows. No React and no database, so they are unit tested.

import type { Json } from "@rr/db"
import type { InboxChange, InboxDiff, InboxItem, InboxPostPreview } from "../campaign"

export type InboxGroup = "approvals" | "questions" | "share_kits" | "comments" | "changes" | "failures"

export const INBOX_GROUPS: { id: InboxGroup; label: string; hint: string; empty: string }[] = [
  { id: "approvals", label: "Approvals", hint: "Posts to publish", empty: "No posts are waiting for your approval." },
  { id: "questions", label: "Questions", hint: "From the agents", empty: "No agent is waiting on an answer from you." },
  { id: "share_kits", label: "Share kits", hint: "Groups to share in", empty: "No share kit is waiting. Scout will send one when a post is ready for groups." },
  { id: "comments", label: "Comments & DMs", hint: "Replies waiting", empty: "No reply is waiting. Coco answers the safe ones on her own." },
  { id: "changes", label: "Brand and knowledge", hint: "Changes to review", empty: "No brand or knowledge change is waiting for review." },
  { id: "failures", label: "Failures", hint: "A step stopped", empty: "Nothing has failed. If a step stops, it shows up here." },
]

export type InboxGroupFilter = InboxGroup | "all"

export const SHARE_KIT_PREFIX = "Share kit:"
/** Inky's group comments to post by hand (inbox.comment_kit) are shared the same way. */
export const COMMENT_KIT_PREFIX = "Comment kit:"

/** Which group an item belongs to, from what it already carries (no stored column). */
export function inboxGroup(item: Pick<InboxItem, "kind" | "title" | "diff">): InboxGroup {
  if (item.diff) return "changes"
  if (item.kind === "failed") return "failures"
  const title = item.title.trim().toLowerCase()
  if (title.startsWith(SHARE_KIT_PREFIX.toLowerCase()) || title.startsWith(COMMENT_KIT_PREFIX.toLowerCase())) return "share_kits"
  if (item.kind === "reply") return "comments"
  if (item.kind === "question") return "questions"
  return "approvals"
}

export type InboxFilters = {
  group: InboxGroupFilter
  agent: string | "all"
  /** A campaign id, "workspace" for items without one, or "all". */
  campaign: string | "all"
  status: "open" | "done"
}

export const WORKSPACE_CAMPAIGN = "workspace"

export function campaignKey(item: Pick<InboxItem, "campaignId">): string {
  return item.campaignId ? item.campaignId : WORKSPACE_CAMPAIGN
}

/** Items that pass the agent, campaign and open/done filters, ignoring the group. */
export function applyScope(items: readonly InboxItem[], f: Omit<InboxFilters, "group">): InboxItem[] {
  return items.filter(
    (i) =>
      (i.status ?? "open") === f.status &&
      (f.agent === "all" || i.agent === f.agent) &&
      (f.campaign === "all" || campaignKey(i) === f.campaign),
  )
}

export function applyFilters(items: readonly InboxItem[], f: InboxFilters): InboxItem[] {
  const scoped = applyScope(items, f)
  return f.group === "all" ? scoped : scoped.filter((i) => inboxGroup(i) === f.group)
}

/** Counts for the rail: every group plus "all", under the other filters. */
export function groupCounts(items: readonly InboxItem[], f: Omit<InboxFilters, "group">): Record<InboxGroupFilter, number> {
  const counts: Record<InboxGroupFilter, number> = { all: 0, approvals: 0, questions: 0, share_kits: 0, comments: 0, changes: 0, failures: 0 }
  for (const item of applyScope(items, f)) {
    counts.all += 1
    counts[inboxGroup(item)] += 1
  }
  return counts
}

/* ---------------- Campaign tags ---------------- */

export type CampaignTag = { key: string; name: string; hue: number }

/** A stable hash of the id, so a campaign keeps its colour everywhere. */
export function hashHue(id: string): number {
  let h = 0
  for (let i = 0; i < id.length; i += 1) h = (h * 31 + id.charCodeAt(i)) >>> 0
  return h % 360
}

/** The chip for an item: the campaign's name and a hue; "Workspace" when it has no campaign. */
export function campaignTag(item: Pick<InboxItem, "campaignId">, names: Record<string, string>): CampaignTag {
  if (!item.campaignId) return { key: WORKSPACE_CAMPAIGN, name: "Workspace", hue: 220 }
  return { key: item.campaignId, name: names[item.campaignId] ?? "Campaign", hue: hashHue(item.campaignId) }
}

export function tagStyle(hue: number): { backgroundColor: string; color: string } {
  return { backgroundColor: `hsl(${hue} 70% 94%)`, color: `hsl(${hue} 55% 28%)` }
}

/* ---------------- Share kit ---------------- */

export type ShareKitEntry = { name: string; url: string; text: string }

/** Reads the body `inbox.share_kit` writes: `## 1. Name`, the link, the text, groups split by `---`. */
export function parseShareKit(body: string): ShareKitEntry[] {
  const entries: ShareKitEntry[] = []
  for (const section of body.replace(/\r\n?/g, "\n").split(/\n\s*---\s*\n/)) {
    const lines = section.trim().split("\n")
    const head = /^#{1,6}\s*(?:\d+[.)]\s*)?(.*)$/.exec(lines[0] ?? "")
    if (!head) continue
    const rest = lines.slice(1)
    const urlAt = rest.findIndex((l) => /^\s*(?:<)?https?:\/\/\S+/.test(l))
    const url = urlAt >= 0 ? rest[urlAt].trim().replace(/^<|>$/g, "") : ""
    const text = rest.filter((_, i) => i !== urlAt).join("\n").trim()
    entries.push({ name: head[1].trim(), url, text })
  }
  return entries
}

/** True when the body is a share kit this parser can list. */
export function isShareKit(item: Pick<InboxItem, "title" | "detail">): boolean {
  return item.title.trim().toLowerCase().startsWith(SHARE_KIT_PREFIX.toLowerCase()) && parseShareKit(item.detail).length > 0
}

/* ---------------- Videos (video.render) ---------------- */

export const VIDEO_PREFIX = "Video:"

/**
 * A video the crew rendered for review: the Inbox item `video.render` writes
 * ("Video: <title>", the first link is the MP4). `body` is the rest of the
 * markdown (caption, sources). Null for anything else.
 */
export function parseVideoItem(item: Pick<InboxItem, "title" | "detail">): { url: string; title: string; body: string } | null {
  if (!item.title.trim().toLowerCase().startsWith(VIDEO_PREFIX.toLowerCase())) return null
  const lines = (item.detail ?? "").split("\n")
  const i = lines.findIndex((l) => /\]\((https?:\/\/[^)\s]+\.mp4(?:\?[^)\s]*)?)\)/i.test(l))
  if (i < 0) return null
  const url = /\]\((https?:\/\/[^)\s]+)\)/.exec(lines[i]!)![1]!
  return { url, title: item.title.trim().slice(VIDEO_PREFIX.length).trim(), body: lines.slice(i + 1).join("\n").trim() }
}

/* ---------------- Diffs and post previews (payload) ---------------- */

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v)
}

function str(v: unknown): string | undefined {
  if (typeof v === "string") return v
  if (typeof v === "number" || typeof v === "boolean") return String(v)
  if (v === null || v === undefined) return undefined
  return JSON.stringify(v)
}

/**
 * `{ kind: "brand_change", changes: [{ path, label, before, after }], reason }` (#152) or
 * `{ kind: "knowledge_change", changes: [{ op, itemId?, title, before?, after? }], reason }` (#153).
 */
export function parseDiff(payload: Json | unknown): InboxDiff | undefined {
  if (!isRecord(payload)) return undefined
  if (payload.kind !== "brand_change" && payload.kind !== "knowledge_change") return undefined
  const raw = Array.isArray(payload.changes) ? payload.changes : []
  const changes: InboxChange[] = raw.filter(isRecord).map((c) => ({
    label: str(c.label) ?? str(c.title) ?? str(c.path) ?? "Change",
    ...(str(c.op) === undefined ? {} : { op: str(c.op) }),
    ...(str(c.before) === undefined ? {} : { before: str(c.before) }),
    ...(str(c.after) === undefined ? {} : { after: str(c.after) }),
  }))
  return { kind: payload.kind, changes, reason: str(payload.reason) ?? "" }
}

/** A post approval's text, image and brand score, when the payload carries them. */
export function parsePostPreview(payload: Json | unknown): InboxPostPreview | undefined {
  if (!isRecord(payload)) return undefined
  const post = isRecord(payload.post) ? payload.post : payload
  const text = str(post.text) ?? str(post.body)
  if (text === undefined) return undefined
  const image = str(post.image_url) ?? str(post.imageUrl) ?? str(post.image)
  const scoreRaw = payload.brand_score ?? post.brand_score
  const score = typeof scoreRaw === "number" ? scoreRaw : undefined
  return { text, ...(image ? { imageUrl: image } : {}), ...(score === undefined ? {} : { brandScore: score }) }
}

/** What a change did, in the words the card shows. */
export function changeVerb(change: InboxChange): "Added" | "Removed" | "Changed" {
  const op = change.op?.toLowerCase()
  if (op === "add" || op === "create" || op === "added" || (change.before === undefined && change.after !== undefined)) return "Added"
  if (op === "remove" || op === "delete" || op === "removed" || (change.after === undefined && change.before !== undefined)) return "Removed"
  return "Changed"
}

/* ---------------- Summary and time ---------------- */

/** Markdown to plain text: no `##`, no list marks, no link syntax, no dividers. */
export function stripMarkdown(md: string): string {
  return md
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .filter((l) => !/^\s*-{3,}\s*$/.test(l))
    .map((l) => l.replace(/^\s*#{1,6}\s*/, "").replace(/^\s*(?:[-*+]|\d+[.)])\s+/, ""))
    .join(" ")
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, "$1")
    .replace(/https?:\/\/\S+/g, "")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/\*([^*]+)\*/g, "$1")
    .replace(/\s+/g, " ")
    .trim()
}

/** The 2-3 line summary under the title. */
export function summarize(item: Pick<InboxItem, "title" | "detail" | "diff" | "post" | "reply">, max = 240): string {
  let text: string
  if (item.diff) {
    const n = item.diff.changes.length
    text = `${n} ${n === 1 ? "change" : "changes"} to review, shown before and after.`
  } else if (isShareKit({ title: item.title, detail: item.detail })) {
    const groups = parseShareKit(item.detail)
    const names = groups.slice(0, 3).map((g) => g.name).join(", ")
    text = `Share by hand in ${groups.length} ${groups.length === 1 ? "group" : "groups"}: ${names}${groups.length > 3 ? ", and more" : ""}.`
  } else if (item.reply) {
    text = `${item.reply.author || "A reader"} on ${item.reply.channel}: ${item.reply.comment}`
  } else {
    text = stripMarkdown(item.detail)
  }
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text
}

/** "now", "5 min ago", "3 h ago", "Yesterday", "Dec 3". Empty when there is no time. */
export function relativeTime(iso: string | undefined, now: Date = new Date()): string {
  if (!iso) return ""
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ""
  const mins = Math.round((now.getTime() - d.getTime()) / 60_000)
  if (mins < 1) return "just now"
  if (mins < 60) return `${mins} min ago`
  const hours = Math.round(mins / 60)
  if (hours < 24) return `${hours} h ago`
  const days = Math.round(hours / 24)
  if (days === 1) return "Yesterday"
  if (days < 7) return `${days} days ago`
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric" })
}

/** j/k move: the next index, staying inside the list. -1 means nothing selected yet. */
export function moveSelection(current: number, delta: 1 | -1, length: number): number {
  if (length === 0) return -1
  if (current < 0) return delta === 1 ? 0 : length - 1
  return Math.min(length - 1, Math.max(0, current + delta))
}
