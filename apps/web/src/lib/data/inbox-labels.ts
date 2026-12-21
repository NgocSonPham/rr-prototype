// Human words for the Inbox (redesign v2): tool names become "Facebook post",
// raw ids leave titles, each item gets an urgency hint ("Due 21:15 Sun",
// "Blocking: Inky's task") and the list is sorted by it. Pure, unit tested.

import type { InboxItem } from "../campaign"
import { COMMENT_KIT_PREFIX, SHARE_KIT_PREFIX, inboxGroup } from "./inbox-groups"
import { vnParts } from "../time"

/* ---------------- Tool names ---------------- */

const TOOL_LABELS: Record<string, string> = {
  "facebook.page.post": "Facebook post",
  "facebook.post": "Facebook post",
  "facebook.messenger": "Messenger message",
  "messenger.send": "Messenger message",
  "facebook.comments": "Facebook comment reply",
  "linkedin.profile.post": "LinkedIn post",
  "linkedin.post": "LinkedIn post",
  "instagram.publish": "Instagram post",
  "instagram.comments": "Instagram comment reply",
  "x.post": "X post",
  "leads.create": "New lead",
  "web.build": "Website change",
  "google.drive.read": "Google Drive access",
}

const PLATFORM: Record<string, string> = {
  facebook: "Facebook", instagram: "Instagram", linkedin: "LinkedIn", x: "X", twitter: "X", messenger: "Messenger",
  google: "Google", web: "Website", leads: "Leads", tiktok: "TikTok", youtube: "YouTube", zalo: "Zalo",
}

/** "facebook.page.post" → "Facebook post"; unknown tools read as "Platform action". */
export function toolLabel(tool: string): string {
  const key = tool.trim().toLowerCase()
  if (TOOL_LABELS[key]) return TOOL_LABELS[key]
  const parts = key.split(".").filter(Boolean)
  if (parts.length === 0) return tool
  const platform = PLATFORM[parts[0]] ?? cap(parts[0])
  const action = parts.slice(1).join(" ").replace(/_/g, " ")
  if (/\b(post|publish)\b/.test(action)) return `${platform} post`
  return action ? `${platform} ${action}` : platform
}

function cap(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1)
}

/** The tool an approval is about, from its "Approve facebook.page.post" title. */
export function toolOf(title: string): string | undefined {
  return /^approve\s+([a-z][a-z0-9_]*(?:\.[a-z0-9_]+)+)\s*$/i.exec(title.trim())?.[1]
}

/* ---------------- Raw ids ---------------- */

/** Removes internal ids (uuids, 8-char hex like "e9b1b6fa", "#T17") from text shown as a title. */
export function scrubIds(text: string): string {
  return text
    .replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, "")
    .replace(/\b(?=[0-9a-f]*\d)(?=[0-9a-f]*[a-f])[0-9a-f]{7,12}\b/gi, "")
    .replace(/#T\d+\b/g, "")
    .replace(/\s+([,.;:?!])/g, "$1")
    .replace(/\s{2,}/g, " ")
    .trim()
}

/* ---------------- Time (Vietnam) ---------------- */

const parts = vnParts

/** "Sun 13 Dec 21:15" in Vietnam time. */
export function formatWhen(iso: string): string {
  const p = parts(iso)
  return p ? `${p.wd} ${p.day} ${p.mon} ${p.hm}` : ""
}

/** "21:15 Sun" in Vietnam time. */
export function formatDue(iso: string): string {
  const p = parts(iso)
  return p ? `${p.hm} ${p.wd}` : ""
}

/* ---------------- Titles ---------------- */

/** The 1-line title a person reads: no tool names, no ids. */
export function humanTitle(item: Pick<InboxItem, "title" | "post" | "kind">): string {
  const tool = toolOf(item.title)
  const channel = item.post?.channel
  if (tool || (item.post && /^approve\b/i.test(item.title.trim()))) {
    const label = tool ? toolLabel(tool) : channel ? toolLabel(`${channel}.post`) : "Post"
    const when = item.post?.publishAt ? formatWhen(item.post.publishAt) : ""
    return when ? `${label} · ${when}` : label
  }
  const t = item.title.trim()
  const kit = new RegExp(`^(${SHARE_KIT_PREFIX}|${COMMENT_KIT_PREFIX})\\s*(.*)$`, "i").exec(t)
  if (kit) {
    const what = kit[1].toLowerCase().startsWith("share") ? "Share kit" : "Comment kit"
    return kit[2] ? `${what} · ${scrubIds(kit[2])}` : what
  }
  return scrubIds(t) || t
}

/* ---------------- Urgency ---------------- */

export type UrgencyLevel = "high" | "medium" | "none"
export type Urgency = { level: UrgencyLevel; hint: string; /** ms until due, when it has a time. */ dueIn?: number }

const HOUR = 3_600_000

/** What is waiting on this item and how soon, for the row's second line and the sort. */
export function urgencyOf(
  item: Pick<InboxItem, "kind" | "title" | "diff" | "post" | "due" | "urgency" | "status" | "shareSchedule">,
  agentName: string,
  now: number = Date.now(),
): Urgency {
  if (item.status === "done") return { level: "none", hint: "" }
  if (item.post?.publishAt) {
    const at = Date.parse(item.post.publishAt)
    if (!Number.isNaN(at)) {
      const dueIn = at - now
      const level: UrgencyLevel = dueIn < 24 * HOUR ? "high" : dueIn < 72 * HOUR ? "medium" : "none"
      return { level, hint: `${dueIn < 0 ? "Was due" : "Due"} ${formatDue(item.post.publishAt)}`, dueIn }
    }
  }
  if (item.kind === "failed") return { level: "high", hint: "A step stopped" }
  const group = inboxGroup(item)
  if (group === "share_kits" && item.shareSchedule) {
    const dueIn = Date.parse(item.shareSchedule.start) - now
    return { level: dueIn < 24 * HOUR ? "medium" : "none", hint: `Scheduled ${formatDue(item.shareSchedule.start)}`, dueIn }
  }
  if (item.kind === "question") {
    return { level: item.urgency === "now" ? "high" : "medium", hint: `Blocking: ${agentName}'s task` }
  }
  const due = scrubIds(item.due.replace(/\bT\d+\b/g, "the step"))
  return { level: item.urgency === "now" ? "medium" : "none", hint: due }
}

const RANK: Record<UrgencyLevel, number> = { high: 0, medium: 1, none: 2 }

/** Blocking and soon-due first; then the sooner due time; then newest. */
export function sortByUrgency<T extends Pick<InboxItem, "createdAt">>(items: readonly T[], urgency: (item: T) => Urgency): T[] {
  const u = new Map(items.map((i) => [i, urgency(i)]))
  return [...items].sort((a, b) => {
    const ua = u.get(a)!
    const ub = u.get(b)!
    if (RANK[ua.level] !== RANK[ub.level]) return RANK[ua.level] - RANK[ub.level]
    const da = ua.dueIn ?? Number.POSITIVE_INFINITY
    const db = ub.dueIn ?? Number.POSITIVE_INFINITY
    if (da !== db) return da - db
    return (b.createdAt ?? "").localeCompare(a.createdAt ?? "")
  })
}

/* ---------------- Share kit helpers ---------------- */

/** "Before posting" rules as short bullets: split at ";", sentence ends and new lines. */
export function checklistOf(text: string | undefined): string[] {
  if (!text) return []
  return text
    .split(/\n+|;\s+|(?<=[.!?])\s+(?=\p{Lu})/u)
    .map((s) => s.trim().replace(/^[-*•]\s*/, "").replace(/[.;]+$/, "").trim())
    .filter((s) => s.length > 0)
    .map((s) => s.charAt(0).toUpperCase() + s.slice(1))
}

/** A vetted group's facts line → fit ("8/10"), members ("85,000") and the rest, dropping "unknown" bits. */
export function groupFacts(facts: string | undefined): { fit?: string; members?: string; rest: string[] } {
  const out: { fit?: string; members?: string; rest: string[] } = { rest: [] }
  if (!facts) return out
  for (const raw of facts.split("·")) {
    const p = raw.trim()
    if (p === "" || /\bunknown\b/i.test(p)) continue
    const fit = /^fit\s+(\d+(?:\.\d+)?\/\d+)$/i.exec(p)
    const members = /^([\d.,]+\s*[kKmM]?)\s+members$/.exec(p)
    if (fit) out.fit = fit[1]
    else if (members) out.members = members[1].trim()
    else out.rest.push(p)
  }
  return out
}

/* ---------------- Inbox link ---------------- */

/** The hash that opens the Inbox filtered to one campaign: `inbox:campaign=<id>`. */
export function inboxHash(campaignId?: string | null): string {
  return campaignId ? `inbox:campaign=${encodeURIComponent(campaignId)}` : "inbox"
}

/** The campaign filter an Inbox hash carries, or undefined. */
export function campaignFromHash(hash: string): string | undefined {
  const m = /^#?inbox:(?:.*&)?campaign=([^&]+)/.exec(hash)
  return m ? decodeURIComponent(m[1]) : undefined
}

/** "3 items waiting for you · 1 blocking": the Overview strip, or "" when nothing waits. */
export function waitingSummary(total: number, blocking: number): string {
  if (total <= 0) return ""
  const head = `${total} ${total === 1 ? "item" : "items"} waiting for you`
  return blocking > 0 ? `${head} · ${blocking} blocking` : head
}
