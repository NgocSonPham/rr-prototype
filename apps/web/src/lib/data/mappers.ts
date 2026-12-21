// Pure row → shape mappers. Each maps a Supabase row (generated types in
// packages/db) to the shape the views already use from lib/mock.ts and
// lib/campaign.ts. Kept dependency-free so they can be unit-tested directly.

import { publicStorageUrl } from "../message-text"
import type { Json, Row } from "@rr/db"
import type { Agent, AgentId, CrewTask } from "../mock"
import type { InboxItem, InboxKind } from "../campaign"
import type { ActivityEvent, Chat } from "./types"
import { parseDiff, parsePostPreview } from "./inbox-groups"
import { isShareRejected, readShareSchedule } from "./share-schedule"

// ---------------------------------------------------------------------------
// Small guards
// ---------------------------------------------------------------------------

function isRecord(v: Json | null | undefined): v is Record<string, Json> {
  return typeof v === "object" && v !== null && !Array.isArray(v)
}

function stringArray(v: Json): string[] {
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []
}

function num(v: Json | undefined): number | undefined {
  return typeof v === "number" ? v : undefined
}

function runtimeOf(v: string | null): Agent["runtime"] {
  if (v === "claude-agent-sdk" || v === "openai-agents" || v === "opencode") return v
  return "opencode"
}

function effortOf(v: string | null): Agent["effort"] {
  if (v === "low" || v === "medium" || v === "high") return v
  return "medium"
}

function inboxKind(v: string): InboxKind {
  if (v === "question" || v === "approval" || v === "reply" || v === "plan" || v === "failed") return v
  return "question"
}

function relativeWhen(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ""
  const now = new Date()
  const startOfDay = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime()
  const diff = Math.round((startOfDay(now) - startOfDay(d)) / 86_400_000)
  if (diff <= 0) return "Today"
  if (diff === 1) return "Yesterday"
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric" })
}

// ---------------------------------------------------------------------------
// Mappers
// ---------------------------------------------------------------------------

/** An agent row plus its tool and skill ids → the Agent shape the views use. */
export function mapAgent(row: Row<"agents">, tools: string[] = [], skills: string[] = []): Agent {
  return {
    id: row.id as AgentId,
    name: row.name,
    kind: row.kind ?? "",
    role: row.role ?? "",
    tagline: row.tagline ?? "",
    color: row.color ?? "",
    runtime: runtimeOf(row.runtime),
    provider: row.provider ?? "",
    model: row.model ?? "",
    effort: effortOf(row.effort),
    tools,
    skills,
    needsApproval: stringArray(row.needs_approval),
    budgetPerDay: Number(row.budget_per_day) || 0,
  }
}

/** A task row → the CrewTask shape (`code` becomes the short id shown in the UI). */
export function mapTask(row: Row<"tasks">): CrewTask {
  const meta = isRecord(row.meta) ? row.meta : {}
  return {
    id: row.code,
    agent: row.agent_id as AgentId,
    title: row.title,
    start: num(meta.start) ?? 0,
    end: num(meta.end) ?? 0,
    deps: stringArray(row.depends_on),
    output: row.output ?? undefined,
    askAt: meta.ask_at !== undefined ? num(meta.ask_at) : undefined,
  }
}

/** The comment reply a `payload` carries (#125), or undefined for every other item. */
function replyOf(payload: Json | null | undefined): InboxItem["reply"] {
  if (!isRecord(payload) || payload.type !== "comment_reply") return undefined
  const text = (v: Json | undefined) => (typeof v === "string" ? v : "")
  return {
    channel: text(payload.channel),
    author: text(payload.author),
    comment: text(payload.comment),
    draft: text(payload.draft),
    reason: text(payload.reason),
  }
}

/** The post a content approval carries (`payload.type === "post"`), or undefined. */
function postOf(payload: Json | null | undefined): InboxItem["post"] {
  if (!isRecord(payload) || payload.type !== "post" || typeof payload.text !== "string") return undefined
  const opt = (v: Json | undefined) => (typeof v === "string" && v.trim() !== "" ? v : undefined)
  const link = opt(payload.link)
  const imageUrl = opt(payload.image_url)
  const publishAt = opt(payload.publish_at)
  const brandScore = typeof payload.brand_score === "number" ? payload.brand_score : undefined
  const contentItemId = opt(payload.content_item_id)
  return {
    channel: typeof payload.channel === "string" && payload.channel ? payload.channel : "facebook",
    text: payload.text,
    ...(link ? { link } : {}),
    ...(imageUrl ? { imageUrl: publicStorageUrl(imageUrl) } : {}),
    ...(publishAt ? { publishAt } : {}),
    ...(brandScore === undefined ? {} : { brandScore }),
    ...(contentItemId ? { contentItemId } : {}),
  }
}

/** A profile kit's review card (`payload.profile === true` with its content item id), or undefined. */
export function profileOf(payload: Json | null | undefined): InboxItem["profile"] {
  if (!isRecord(payload) || payload.profile !== true || typeof payload.content_item_id !== "string" || payload.content_item_id === "") return undefined
  return { contentItemId: payload.content_item_id, platform: typeof payload.platform === "string" ? payload.platform : "facebook" }
}

/** An inbox item row → the InboxItem shape. `taskCode` is the task's short id (T3). */
export function mapInboxItem(row: Row<"inbox_items">, taskCode?: string, campaignName?: string): InboxItem {
  const reply = replyOf(row.payload)
  const diff = parseDiff(row.payload)
  const post = postOf(row.payload) ?? (row.kind === "approval" ? parsePostPreview(row.payload) : undefined)
  const shareSchedule = readShareSchedule(row.payload)
  const profile = profileOf(row.payload)
  return {
    id: row.id,
    kind: inboxKind(row.kind),
    agent: (row.agent_id ?? "chief") as AgentId,
    task: taskCode,
    title: row.title,
    detail: row.detail ?? "",
    options: stringArray(row.options),
    ...(reply === undefined ? {} : { reply }),
    due: row.due ?? "",
    urgency: row.urgency === "now" ? "now" : "today",
    campaignId: row.campaign_id,
    ...(row.campaign_id ? { campaign: campaignName ?? "Campaign" } : {}),
    createdAt: row.created_at,
    status: row.status === "done" ? "done" : "open",
    ...(diff === undefined ? {} : { diff }),
    ...(post === undefined ? {} : { post }),
    ...(shareSchedule === undefined ? {} : { shareSchedule }),
    ...(isShareRejected(row.payload) ? { shareRejected: true } : {}),
    ...(profile === undefined ? {} : { profile }),
  }
}

/** An activity_events row → the ActivityEvent shape. */
export function mapActivityEvent(row: Row<"activity_events">): ActivityEvent {
  return {
    id: row.id,
    actor: row.actor ?? "",
    kind: row.kind,
    recipients: stringArray(row.recipients),
    text: row.text ?? "",
    artifact: mapArtifact(row.artifact),
    createdAt: row.created_at,
    ...taskOf(row),
  }
}

/** The task an event is about: the artifact's task_code, else the first `T<n>` in its text. */
function taskOf(row: Row<"activity_events">): { task?: string } {
  const code = isRecord(row.artifact) && typeof row.artifact.task_code === "string" ? row.artifact.task_code : /\bT\d+\b/.exec(row.text ?? "")?.[0]
  return code ? { task: code } : {}
}

function mapArtifact(v: Json | null): ActivityEvent["artifact"] {
  if (!isRecord(v)) return null
  return {
    title: typeof v.title === "string" ? v.title : undefined,
    type: typeof v.type === "string" ? v.type : undefined,
    options: Array.isArray(v.options) ? v.options.filter((x): x is string => typeof x === "string") : undefined,
  }
}

/** A chats row → the Chat shape the Chats list shows. */
export function mapChat(row: Row<"chats">): Chat {
  return {
    id: row.id,
    title: row.title,
    preview: row.preview ?? "",
    campaign: row.is_campaign,
    campaignId: row.campaign_id,
    when: relativeWhen(row.updated_at ?? row.created_at),
  }
}
