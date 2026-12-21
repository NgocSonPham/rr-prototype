"use client"

import { useStore } from "./store"
import { AgentId, TASKS, LANE, PLAN, PERSONAS } from "./mock"

export const CAMPAIGN = {
  id: "book-launch",
  name: "Book launch · Jan 15",
  goal: "2,000 email sign-ups before Jan 15",
  start: "Dec 8",
  end: "Feb 15",
  days: 69,
  budgetPerDay: 12,
  phases: [
    { name: "Setup", when: "Dec 8 – Dec 14", tasks: ["T1", "T2", "T3", "T4", "T5", "T6"] },
    { name: "Warm-up", when: "Dec 15 – Jan 4", tasks: ["T7", "T8"] },
    { name: "Launch week", when: "Jan 5 – Jan 15", tasks: [] as string[] },
    { name: "Sustain", when: "Jan 16 – Feb 15", tasks: [] as string[] },
  ],
}

/** Channels the campaign follows: where it publishes, listens and captures sign-ups. */
export type Channel = {
  id: string; name: string; handle: string; kind: "social" | "capture" | "email"
  jobs: { text: string; agent: AgentId }[]
  cadence: string; share: number; next?: string; server: string
}
export const CHANNELS: Channel[] = [
  { id: "facebook", name: "Facebook Page", handle: "WorkOptional", kind: "social", server: "facebook", share: 0.48,
    jobs: [{ text: "Posts", agent: "bea" }, { text: "Replies to comments", agent: "coco" }, { text: "Reads insights", agent: "scout" }],
    cadence: "2 posts a day · 07:30, 20:30", next: "20:30 · Ambitious Anh" },
  { id: "instagram", name: "Instagram", handle: "@workoptional", kind: "social", server: "instagram", share: 0.29,
    jobs: [{ text: "Posts", agent: "bea" }, { text: "Replies to comments", agent: "coco" }],
    cadence: "1 post a day · 12:15", next: "Tomorrow 12:15 · Allocator Linh" },
  { id: "landing", name: "Landing page", handle: "sandbox.digiex.ai/workoptional", kind: "capture", server: "site", share: 0.23,
    jobs: [{ text: "Builds and fixes", agent: "inky" }, { text: "Tracks sign-ups", agent: "scout" }],
    cadence: "Every post links here · sign-up form" },
  { id: "email", name: "Welcome email", handle: "Book list · 1 email", kind: "email", server: "site", share: 0,
    jobs: [{ text: "Sends on sign-up", agent: "inky" }],
    cadence: "Sent right after each sign-up" },
]
/** Connected or available channels the campaign does not use. */
export const OTHER_CHANNELS = [
  { id: "x", name: "X", note: "Not connected" },
  { id: "linkedin", name: "LinkedIn", note: "Not connected" },
]

export const OTHER_CAMPAIGNS = [
  { id: "daily", name: "Daily → 5 posts", status: "Completed", health: "done", phase: "Done", kpi: "5 of 5 posts", spend: "$1.20", needs: 0 },
  { id: "sg", name: "Singapore readers", status: "Draft", health: "draft", phase: "In chat", kpi: "—", spend: "$0.40", needs: 0 },
]

export const CHATS = [
  { id: "book", title: "Book launch", preview: "Plan the launch of our new book and get 2,000 sign-ups…", campaign: true, when: "Today" },
  { id: "sg", title: "Singapore readers", preview: "@Scout who reads investing books in Singapore?", campaign: false, when: "Yesterday" },
  { id: "daily", title: "Daily → 5 posts", preview: "Turn last week's newsletter into 5 posts", campaign: true, when: "Dec 2" },
]

export type InboxKind = "question" | "approval" | "reply" | "plan" | "failed"
/** A comment reply waiting for approval (#125): the comment, Coco's draft and where it goes. */
export type InboxReply = { channel: string; author: string; comment: string; draft: string; reason: string }
/** One line of a brand or knowledge diff (#152, #153). */
export type InboxChange = { label: string; op?: string; before?: string; after?: string }
/** What a brand or knowledge change asks the owner to approve: before and after, and why. */
export type InboxDiff = { kind: "brand_change" | "knowledge_change"; changes: InboxChange[]; reason: string }
/**
 * A post waiting for approval. A `payload.type === "post"` approval carries exactly
 * what the publish tool will send (channel, link, schedule); older payloads only
 * text, image and brand score.
 */
export type InboxPostPreview = { text: string; imageUrl?: string; brandScore?: number; channel?: string; link?: string; publishAt?: string; contentItemId?: string }
export type InboxItem = {
  id: string
  kind: InboxKind
  agent: AgentId
  task?: string
  title: string
  detail: string
  options?: string[]
  reply?: InboxReply
  post?: InboxPostPreview
  due: string
  urgency: "now" | "today"
  /** The campaign the item belongs to; null or missing means the workspace. */
  campaignId?: string | null
  /** The campaign's name, when the row was read with it. */
  campaign?: string
  /** ISO time the item was created, for the relative time on the card. */
  createdAt?: string
  status?: "open" | "done"
  diff?: InboxDiff
  /** A share kit the owner approved, at the time they picked (`payload.share_schedule`). */
  shareSchedule?: { start: string; spacingMin: number; approvedAt: string }
  /** A share kit the owner rejected (`payload.share_rejected_at`). */
  shareRejected?: boolean
  /** A profile kit to review (`payload.profile === true`): decided on its content item. */
  profile?: { contentItemId: string; platform: string }
}

export function useCampaign() {
  const s = useStore()
  const running = s.phase === "running"
  const day = running ? Math.min(CAMPAIGN.days, 1 + Math.floor(s.tick / 3)) : 0
  const signups = running ? Math.round(s.tick * 22) : 0
  const planned = running ? Math.round(day * 75) : 0
  const ask = LANE.find((l) => l.kind === "ask")!
  const askId = `lane-${ask.t}`

  const items: InboxItem[] = []
  if (running && s.tick >= ask.t && !s.lane.find((l) => l.id === askId)?.answered)
    items.push({ id: "q-T3", kind: "question", agent: "inky", task: "T3", title: "Can I quote the bestseller line in ads?", detail: ask.text, options: ask.options, due: "T3 is paused until you answer", urgency: "today" })
  const pending = s.posts.filter((p) => p.status === "pending").length
  if (s.postsReady && pending > 0)
    items.push({ id: "a-T5", kind: "approval", agent: "bea", task: "T5", title: `${pending} posts to approve`, detail: "Week 1 posts for Facebook and Instagram, already brand-checked by Ollie.", due: "First post goes out Mon 20:30", urgency: "today" })
  const escalated = s.comments.filter((c) => c.status === "escalated").length
  if (running && s.tick >= 20 && escalated > 0)
    items.push({ id: "r-T8", kind: "reply", agent: "coco", task: "T8", title: `${escalated} reply needs you`, detail: "\"Which stock should I buy now?\" is outside the templates. Coco drafted a reply.", due: "Comment is 40 minutes old", urgency: "today" })
  if (running && s.tick >= 24 && s.planChange === "pending")
    items.push({ id: "p-v2", kind: "plan", agent: "chief", title: "Plan v2: switch week 3 hooks", detail: "Scout's A/B readout: \"The mistake that cost me…\" signs up 57% more readers. Chief proposes rewriting 8 week-3 posts with it.", due: "Week 3 drafting starts Dec 22", urgency: "today" })

  const stuck = running ? TASKS.filter((t) => s.taskState(t) === "input-required") : []
  const spend = s.cost
  const health: "On track" | "At risk" | "Off track" = !running ? "On track" : signups < planned * 0.7 ? "Off track" : items.length > 2 || stuck.length ? "At risk" : "On track"
  const phaseIdx = day <= 7 ? 0 : day <= 28 ? 1 : day <= 39 ? 2 : 3
  for (const item of items) Object.assign(item, { campaignId: "demo", campaign: CAMPAIGN.name })
  return { running, day, signups, planned, items, stuck, spend, health, phaseIdx, plan: PLAN, personas: PERSONAS }
}
