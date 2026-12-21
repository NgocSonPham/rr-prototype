"use client"

// The Chat widget screen's data: the workspace's widget settings and the
// conversations Coco had on the website, live. A person can answer in a
// conversation (sender "you"), hand it back to Coco or close it.

import * as React from "react"
import type { Json, Row } from "@rr/db"
import { normalizeWidgetPagePath } from "../../widget/page-path"
import { getClient } from "./client"
import { useLiveRows } from "./realtime"
import { workspaceId } from "./brain"
import { formatDayTime } from "../time"
import { writeWebsiteConversation, type WebsiteOperatorScope } from "./website-operator"
import { readSessionInfo, type SessionInfo } from "../website-agent/session-info"

export type WidgetSettings = {
  id: string
  name: string
  greeting: string
  accent: string
  allowedOrigins: string[]
  enabled: boolean
}

export type ConversationStatus = "open" | "needs_human" | "closed"
export const PAGE_UNAVAILABLE = "Page unavailable"

/** A reply the agent drafted and held for a person (B39: mock in this release). */
export type ConversationDraft = {
  text: string
  /** 0..1, shown as a percentage on the draft card. */
  confidence: number
  /** The rule that made the agent stop, e.g. "refunds always ask you". */
  rule: string
  /** Why the agent was unsure, in the design's words. */
  whyUnsure: string
}

export type WidgetConversation = {
  id: string
  visitorName: string
  visitorEmail: string
  pagePath: string
  status: ConversationStatus
  lastMessageAt: string
  createdAt: string
  /** Mock only: an answer waiting for approval. Live drafts land with the reply pipeline. */
  channel?: string
  draft?: ConversationDraft
  /** Live data: the site (chat widget) the chat happened on. */
  widgetId?: string
  /** Live data: the assistant that took the chat; null once that assistant is deleted. */
  agentId?: string | null
  /** Live data: that assistant's name when the chat started (kept after it is deleted). */
  agentName?: string
  /** The agent could not answer a question here (it kept answering). Kept when the chat is marked done, so a reopened
   *  chat is never counted as answered; done chats show as Done whatever this says. */
  unanswered?: true
  /** Live data: nobody on the team has opened the chat since the visitor last wrote ("New"). */
  unread?: true
  /** Live data: marked as spam (shown only under the Spam filter). */
  spam?: true
  /** Live data: the team member who turned auto-reply off (or replied) while the assistant was answering. */
  takenOverBy?: string
  /** The assistant asked for a person (a handoff) and nobody on the team has acted yet. Auto-reply stays on. */
  needsPerson?: true
  /** Live data: where the visitor came from, roughly where they are and what they use (chats since session info). */
  session?: SessionInfo
}

export type WidgetMessage = {
  id: string
  conversationId: string
  sender: "visitor" | "coco" | "you"
  body: string
  status: string
  sources: { id: string; title: string }[]
  /** Brain item ids the answer cites (live data). */
  citedIds: string[]
  /** The agent's confidence in its answer, 0..1, or null when it did not answer. */
  confidence: number | null
  note: string
  handedOff?: boolean
  createdAt: string
}

export function mapWidget(row: Row<"chat_widgets">): WidgetSettings {
  return { id: row.id, name: row.name, greeting: row.greeting, accent: row.accent, allowedOrigins: row.allowed_origins ?? [], enabled: row.enabled }
}

export function mapConversation(row: Row<"widget_conversations">): WidgetConversation {
  return {
    id: row.id,
    visitorName: row.visitor_name ?? "",
    visitorEmail: row.visitor_email ?? "",
    pagePath: normalizeWidgetPagePath(row.page_url) ?? "",
    status: (["open", "needs_human", "closed"].includes(row.status) ? row.status : "open") as ConversationStatus,
    lastMessageAt: row.last_message_at,
    createdAt: row.created_at,
    widgetId: row.widget_id,
    agentId: row.agent_id,
    agentName: row.agent_name ?? "",
    ...((row.unanswered_at || row.unanswered_count > 0) && { unanswered: true as const }),
    ...(!row.seen_at && { unread: true as const }),
    ...(row.spam_at && { spam: true as const }),
    ...(row.taken_over_by && { takenOverBy: row.taken_over_by }),
    ...(row.needs_person_at && row.status !== "closed" && { needsPerson: true as const }),
    ...(readSessionInfo(row.session_info) && { session: readSessionInfo(row.session_info) }),
  }
}

function sourcesOf(value: Json): { id: string; title: string }[] {
  if (!Array.isArray(value)) return []
  return value.flatMap((item) =>
    item && typeof item === "object" && !Array.isArray(item) && typeof item.id === "string"
      ? [{ id: item.id, title: typeof item.title === "string" ? item.title : "" }]
      : [],
  )
}

export function mapMessage(row: Row<"widget_messages">): WidgetMessage {
  const confidence = typeof row.confidence === "number" ? row.confidence : row.confidence == null ? null : Number(row.confidence)
  return {
    id: row.id,
    conversationId: row.conversation_id,
    sender: (["visitor", "coco", "you"].includes(row.sender) ? row.sender : "coco") as WidgetMessage["sender"],
    body: row.body,
    status: row.status,
    sources: sourcesOf(row.sources),
    citedIds: row.cited_ids ?? [],
    confidence: confidence != null && Number.isFinite(confidence) ? confidence : null,
    note: row.note ?? "",
    handedOff: row.handed_off,
    createdAt: row.created_at,
  }
}

/** The agent answers a chat only while it is open; off is "needs_human" (a person took it over and answers). */
export function agentRepliesOn(status: ConversationStatus): boolean {
  return status === "open"
}

/**
 * Where a write goes: the operator scope (site and its current assistant), or
 * only the project, when the caller does not know the site's assistant (the
 * project-level Conversations list); the site's assistant is then looked up.
 */
export type ConversationWriteScope = WebsiteOperatorScope | { workspaceId: string }

/** Turn the agent's automatic replies on or off for one chat, and no other. */
export async function setAgentReplies(conversationId: string, on: boolean, scope?: ConversationWriteScope): Promise<Result> {
  return setConversationStatus(conversationId, on ? "open" : "needs_human", scope)
}

/** A short label for a visitor: their name, their email or "Visitor · <time>". */
export function visitorLabel(c: Pick<WidgetConversation, "visitorName" | "visitorEmail" | "createdAt">): string {
  if (c.visitorName) return c.visitorName
  if (c.visitorEmail) return c.visitorEmail
  return `Visitor · ${formatDayTime(c.createdAt)}`
}

// --- mock ---------------------------------------------------------------------------

const MOCK_WIDGET: WidgetSettings = {
  id: "00000000-0000-4000-8000-00000000c0c0",
  name: "workoptional.ai chat",
  greeting: "Hi! I'm Coco from WorkOptional. Ask me about the book, the price or the free chapter.",
  accent: "#0F3D3E",
  allowedOrigins: ["https://workoptional.ai", "https://www.workoptional.ai"],
  enabled: true,
}
// Times read "4m"/"22m" like the design: each is minutes before the page opened.
const MOCK_NOW = Date.now()
const t = (minAgo: number) => new Date(MOCK_NOW - minAgo * 60_000).toISOString()

export const demoContacts = [
  { name: "Maya Chen", channel: "Website chat", topic: "Bulk order", question: "Could we order 250 copies of The Ten Commandments for the AI Age for our leadership retreat in Singapore?", reply: "Absolutely, Maya. Could you share your delivery date and postal code? Our team will confirm shipping and a quote for all 250 copies." },
  { name: "Julian Park", channel: "LinkedIn DM", topic: "Keynote", question: "Could San Eng speak at our Asia leadership summit in March about keeping human judgment in AI workflows?", reply: "Thanks, Julian. San’s talk pairs an AI myth with a practical rule for leaders. Please send your preferred date, venue and audience size so we can check availability." },
  { name: "Priya Rao", channel: "Facebook comment", topic: "Pre-order", question: "Where can I sign up for the free chapter and newsletter before launch?", reply: "Join at workoptional.ai/book and confirm your email to get Chapter 1 and launch updates. The book releases on 23 February 2027." },
  { name: "Ethan Brooks", channel: "Email", topic: "Podcast", question: "I host The Founder Hour. Could the authors discuss AI myths and the charity behind Book 2?", reply: "We’d love to hear more about the episode. Please send your recording window and format. Net proceeds from the book go to charity." },
  { name: "Nora Tan", channel: "Email", topic: "Bulk order", question: "Can I get an invoice for 75 copies for our managers in Kuala Lumpur?", reply: "Please share your billing details and delivery date so our team can prepare an itemized quote for 75 copies." },
  { name: "Daniel Lin", channel: "Website chat", topic: "Reader", question: "Can I share the checklist with my reading group?", reply: "Please share workoptional.ai/book with your group so everyone can request their own copy of Chapter 1." },
]

const MOCK_CONVERSATIONS: WidgetConversation[] = demoContacts.map(({ name, channel, reply }, i) => ({
  id: "conv-" + (i+1), visitorName: name, visitorEmail: name.toLowerCase().replace(" ", ".")+"@example.com",
  session: {utmSource:i===0?"LinkedIn":channel,utmCampaign:i===1?"Asia Keynote":"Book 2 Launch Post",
    city:i===4?"Kuala Lumpur":"Singapore",country:i===4?"MY":"SG",browser:i%2?"Safari":"Chrome",
    device:i%2?"Mobile":"Desktop",os:i%2?"iOS":"macOS",language:"en",referrer:"https://"+(i===2?"facebook.com":"linkedin.com")+"/"},
  pagePath: i === 1 ? "/keynote-press" : "/book", channel,
  status: i === 4 ? "needs_human" : i === 5 ? "closed" : "open",
  unread: i < 2 ? true : undefined, needsPerson: i === 2 ? true : undefined, lastMessageAt: t(4+i*10), createdAt: t(18+i*10),
  draft: i === 5 ? undefined : { text: reply, confidence: 0.86, rule: "Review before sending", whyUnsure: "Confirm details with the launch team." },
}))

const MOCK_MESSAGES: WidgetMessage[] = demoContacts.flatMap(({ question, reply }, i) => {
  const conversationId = "conv-" + (i+1)
  const message = (sender: WidgetMessage["sender"], body: string, ago: number): WidgetMessage => ({
    id: conversationId + sender, conversationId, sender, body, status: "answered",
    sources: [], citedIds: [], confidence: null, note: "", createdAt: t(ago+i*10),
  })
  return i === 5 ? [message("visitor", question, 8),message("coco",reply,4)] :
    [message("visitor",question,4)]
})

let mock = { widget: MOCK_WIDGET as WidgetSettings | null, conversations: MOCK_CONVERSATIONS, messages: MOCK_MESSAGES }
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((fn) => fn())

function useMock() {
  const [state, setState] = React.useState(mock)
  React.useEffect(() => {
    const fn = () => setState({ ...mock })
    listeners.add(fn)
    return () => void listeners.delete(fn)
  }, [])
  return state
}

// --- hooks --------------------------------------------------------------------------

export function useWidgetData(): {
  loading: boolean
  widget: WidgetSettings | null
  conversations: WidgetConversation[]
  messages: WidgetMessage[]
} {
  const m = useMock()
  const widgets = useLiveRows("chat_widgets")
  const conversations = useLiveRows("widget_conversations")
  const messages = useLiveRows("widget_messages")
  const live = React.useMemo(
    () => ({
      widget: widgets.rows.map(mapWidget)[0] ?? null,
      conversations: conversations.rows.map(mapConversation).sort((a, b) => b.lastMessageAt.localeCompare(a.lastMessageAt)),
      messages: messages.rows.map(mapMessage).sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
    }),
    [widgets.rows, conversations.rows, messages.rows],
  )
  if (!getClient()) return { loading: false, ...m }
  return { loading: widgets.loading || conversations.loading || messages.loading, ...live }
}

// --- actions ------------------------------------------------------------------------

type Result = { ok: boolean; error?: string }

export async function saveWidget(id: string | null, settings: Omit<WidgetSettings, "id">): Promise<Result> {
  const client = getClient()
  if (!client) {
    mock = { ...mock, widget: { id: id ?? MOCK_WIDGET.id, ...settings } }
    emit()
    return { ok: true }
  }
  const values = {
    name: settings.name.trim() || "Website chat",
    greeting: settings.greeting.trim(),
    accent: settings.accent,
    allowed_origins: settings.allowedOrigins,
    enabled: settings.enabled,
    updated_at: new Date().toISOString(),
  }
  if (id) {
    const { error } = await client.from("chat_widgets").update(values).eq("id", id)
    return error ? { ok: false, error: error.message } : { ok: true }
  }
  const ws = await workspaceId()
  if (!ws) return { ok: false, error: "Workspace not found." }
  const { error } = await client.from("chat_widgets").insert({ ...values, workspace_id: ws })
  return error ? { ok: false, error: error.message } : { ok: true }
}

/** A person answers in a conversation; Coco stays out of it until handed back. */
export async function replyAsYou(conversationId: string, text: string, scope?: ConversationWriteScope, requestId = crypto.randomUUID()): Promise<Result> {
  const body = text.trim()
  if (!body) return { ok: false, error: "Write a reply first." }
  const client = getClient()
  const at = new Date().toISOString()
  if (!client) {
    mock = {
      ...mock,
      messages: [
        ...mock.messages,
        { id: `m-${Date.now()}`, conversationId, sender: "you", body, status: "answered", sources: [], citedIds: [], confidence: null, note: "", createdAt: at },
      ],
      conversations: mock.conversations.map((c) => (c.id === conversationId ? { ...c, draft: undefined, status: "needs_human", needsPerson: undefined, lastMessageAt: at } : c)),
    }
    emit()
    return { ok: true }
  }
  const ws = scope?.workspaceId ?? await workspaceId()
  if (!ws) return { ok: false, error: "Workspace not found." }
  const bound = scope && "agentId" in scope ? scope : await boundConversationScope(client, ws, conversationId)
  if (bound) return writeWebsiteConversation(client, bound, conversationId, { action: "reply", text: body, requestId })
  const { error } = await client
    .from("widget_messages")
    .insert({ conversation_id: conversationId, workspace_id: ws, sender: "you", body, status: "answered" })
  if (error) return { ok: false, error: error.message }
  await updateConversation(client, ws, conversationId, { status: "needs_human", last_message_at: at })
  return { ok: true }
}

export async function setConversationStatus(conversationId: string, status: ConversationStatus, scope?: ConversationWriteScope): Promise<Result> {
  const client = getClient()
  if (!client) {
    mock = { ...mock, conversations: mock.conversations.map((c) => (c.id === conversationId ? { ...c, status, ...(status !== "open" && { needsPerson: undefined }) } : c)) }
    emit()
    return { ok: true }
  }
  const ws = scope?.workspaceId ?? await workspaceId()
  if (!ws) return { ok: false, error: "Workspace not found." }
  const bound = scope && "agentId" in scope ? scope : await boundConversationScope(client, ws, conversationId)
  if (bound) {
    const action = status === "open" ? "resume" : status === "needs_human" ? "hold" : "close"
    return writeWebsiteConversation(client, bound, conversationId, { action })
  }
  return updateConversation(client, ws, conversationId, { status })
}

/** Auto-reply is on again: the assistant answers the visitor's last message, held while it was off. */
export async function answerHeldMessage(conversationId: string, scope: ConversationWriteScope): Promise<Result> {
  const client = getClient()
  if (!client) return { ok: false, error: "Not connected." }
  const bound = "agentId" in scope ? scope : await boundConversationScope(client, scope.workspaceId, conversationId)
  if (!bound) return { ok: false, error: "This chat has no assistant to answer it." }
  return writeWebsiteConversation(client, bound, conversationId, { action: "answer" })
}

type Client = NonNullable<ReturnType<typeof getClient>>

// The legacy Chat widget screen can still open a bound thread.
async function boundConversationScope(client: Client, ws: string, id: string): Promise<WebsiteOperatorScope | undefined> {
  const { data: thread } = await client.from("widget_conversations").select("widget_id")
    .eq("id", id).eq("workspace_id", ws).maybeSingle()
  if (!thread) return undefined
  const { data: site } = await client.from("chat_widgets").select("agent_id")
    .eq("id", thread.widget_id).eq("workspace_id", ws).maybeSingle()
  return site?.agent_id ? { workspaceId: ws, widgetId: thread.widget_id, agentId: site.agent_id } : undefined
}

async function updateConversation(
  client: Client,
  ws: string,
  conversationId: string,
  patch: { status: ConversationStatus; last_message_at?: string },
): Promise<Result> {
  // A person taking the chat over, replying or marking it done has seen to "Needs a person".
  const { error } = await client.from("widget_conversations").update(patch.status === "open" ? patch : { ...patch, needs_person_at: null })
    .eq("id", conversationId).eq("workspace_id", ws).select("id").single()
  return error ? { ok: false, error: error.message } : { ok: true }
}
