// Pure helpers for the Conversations screen (B39). They are kept out of the
// view so the tabs and row labels can be tested without a browser.

import { PAGE_UNAVAILABLE, type WidgetConversation, type WidgetMessage } from "../../../../lib/data/widget"
import type { WebsiteInboxTab } from "@/lib/data/website-inbox"
import { isPausedAcknowledgement } from "../../../../lib/website-agent/paused-ack"
import { renderMarkdown } from "../../../../widget/markdown.js"

export type ConversationTab = WebsiteInboxTab

export type Tone = "ok" | "warn" | "bad" | "info" | "plain"

export type RowState = {
  label: string
  tone: Tone
}

/** "4m", "1h", "3d": how long ago a message landed. */
export function formatAgo(iso: string, now: number = Date.now()): string {
  const at = Date.parse(iso)
  if (Number.isNaN(at)) return ""
  const mins = Math.max(0, Math.floor((now - at) / 60_000))
  if (mins < 60) return `${mins}m`
  const hours = Math.floor(mins / 60)
  if (hours < 24) return `${hours}h`
  return `${Math.floor(hours / 24)}d`
}

/** The newest message of every conversation, keyed by conversation id. */
export function lastMessageByConversation(messages: WidgetMessage[]): Map<string, WidgetMessage> {
  const out = new Map<string, WidgetMessage>()
  for (const msg of messages) {
    const current = out.get(msg.conversationId)
    if (!current || msg.createdAt > current.createdAt) out.set(msg.conversationId, msg)
  }
  return out
}

/**
 * The filter a conversation belongs to (mock data; live data is filtered by the query).
 * - All: every chat but spam.
 * - New: nobody on the team has opened it since the visitor last wrote.
 * - Spam: marked as spam; such a chat shows up nowhere else.
 * - Needs a person: the assistant asked for a person (it keeps answering), or a person took the chat over.
 * - Couldn't answer: the assistant kept answering but flagged a question it could not answer.
 * - Answered by assistant: open and handled, nothing flagged.
 * - Left an email: the visitor gave an email (not done yet).
 * - Done: marked done.
 */
export function inTab(c: WidgetConversation, tab: ConversationTab): boolean {
  if (tab === "spam" || c.spam) return tab === "spam" && Boolean(c.spam)
  if (tab === "all") return true
  if (tab === "new") return Boolean(c.unread)
  if (tab === "closed") return c.status === "closed"
  if (c.status === "closed") return false
  if (tab === "needsHuman") return needsAPerson(c)
  if (tab === "unanswered") return Boolean(c.unanswered)
  if (tab === "email") return Boolean(c.visitorEmail)
  return c.status === "open" && !c.needsPerson && !c.unanswered
}

const LINKED_TABS: Record<string, ConversationTab> = { "needs-person": "needsHuman", unanswered: "unanswered" }

/**
 * The filter a link opens: `#website-agents:inbox:unanswered` (or the older
 * `conversations:` form) opens "Couldn't answer"; `…:needs-person` opens
 * "Needs a person". Null for any other hash.
 */
export function linkedInboxTab(hash: string): ConversationTab | null {
  const [section, screen, filter, ...rest] = hash.replace(/^#/, "").split(":")
  if (section !== "website-agents" || (screen !== "inbox" && screen !== "conversations") || rest.length || !filter) return null
  return Object.hasOwn(LINKED_TABS, filter) ? LINKED_TABS[filter] : null
}

export function conversationsInTab(conversations: WidgetConversation[], tab: ConversationTab): WidgetConversation[] {
  return conversations.filter((c) => inTab(c, tab)).sort((a, b) => b.lastMessageAt.localeCompare(a.lastMessageAt))
}

export function tabCounts(conversations: WidgetConversation[]): Record<ConversationTab, number> {
  const count = (tab: ConversationTab) => conversations.filter((c) => inTab(c, tab)).length
  return {
    all: count("all"), new: count("new"), needsHuman: count("needsHuman"), unanswered: count("unanswered"),
    answered: count("answered"), email: count("email"), closed: count("closed"), spam: count("spam"),
  }
}

/** Not done, and the assistant asked for a person or a person took the chat over (auto-reply off). */
export function needsAPerson(c: WidgetConversation): boolean {
  return c.status === "needs_human" || (c.status === "open" && Boolean(c.needsPerson))
}

/** The filter a chat shows up under, for a deep link or after an action moves it. */
export function tabOf(c: WidgetConversation): ConversationTab {
  return c.spam ? "spam" : c.status === "closed" ? "closed" : needsAPerson(c) ? "needsHuman" : c.unanswered ? "unanswered" : "answered"
}

/** The status chip on a row and in the thread header. */
export function rowState(c: WidgetConversation): RowState {
  if (c.spam) return { label: "Spam", tone: "plain" }
  if (c.status === "closed") return { label: "Done", tone: "plain" }
  // Auto-reply off: a person took the chat over (older chats did not record who).
  if (c.status === "needs_human") return { label: "Taken over", tone: "info" }
  if (c.needsPerson) return { label: "Needs a person", tone: "bad" }
  if (c.unanswered) return { label: "Couldn't answer", tone: "warn" }
  return { label: "Answered by assistant", tone: "ok" }
}

const clip = (text: string, max: number) => {
  const flat = text.replace(/\s+/g, " ").trim()
  return flat.length > max ? `${flat.slice(0, max - 1).trimEnd()}…` : flat
}

/**
 * A short summary without a model: the visitor's first question, how it ended,
 * and the email they left. Used until an AI summary exists. `takenOverBy` is
 * the name of the person who took the chat over ("You" for yourself).
 */
export function summarizeConversation(c: WidgetConversation, messages: WidgetMessage[], takenOverBy?: string): string {
  const first = messages.find((m) => m.sender === "visitor")
  const parts = [first ? `The visitor asked: “${clip(first.body, 140)}”` : "The visitor has not written yet."]
  const teamReplied = messages.some((m) => m.sender === "you")
  parts.push(
    c.status === "closed" ? "This chat is marked done."
      : c.status === "needs_human" ? (c.takenOverBy ? `${takenOverBy || "A team member"} took over.`
        : teamReplied ? "You replied; the assistant is paused." : "Auto-reply is off; a person answers.")
        : c.needsPerson ? "The assistant asked for a person and keeps answering until someone steps in."
          : c.unanswered ? "The assistant could not answer fully."
            : "The assistant answered.",
  )
  if (c.visitorEmail) parts.push(`They left ${c.visitorEmail}.`)
  return parts.join(" ")
}

const FIX_Q_MAX = 300
const FIX_A_MAX = 800

/**
 * Link from an assistant message to Knowledge with a new item prefilled.
 * Contract: `#website-agents:knowledge:new?q=<question>&a=<current answer>`,
 * both URI-encoded (so they never contain ":"), `q` required, `a` optional.
 */
export function fixAnswerHash(question: string, answer?: string): string {
  const q = encodeURIComponent(clip(question, FIX_Q_MAX))
  const a = answer ? `&a=${encodeURIComponent(clip(answer, FIX_A_MAX))}` : ""
  return `#website-agents:knowledge:new?q=${q}${a}`
}

/** The visitor message an assistant message answers: the nearest one before it. */
export function questionBefore(messages: WidgetMessage[], id: string): string {
  const index = messages.findIndex((m) => m.id === id)
  for (let i = index - 1; i >= 0; i--) if (messages[i].sender === "visitor") return messages[i].body
  return ""
}

/** The visitor line under a thread title: page · agent · how long ago. */
export function threadMeta(c: WidgetConversation, agentName: string, version: string, now: number = Date.now()): string {
  const page = c.pagePath || PAGE_UNAVAILABLE
  return [page, [agentName, version].filter(Boolean).join(" "), formatAgo(c.lastMessageAt, now)].filter(Boolean).join(" · ")
}

/**
 * The visitor's last message when it was held while auto-reply was off and
 * nobody answered it since (the assistant's pause note does not count).
 */
export function heldUnanswered(messages: WidgetMessage[]): WidgetMessage | undefined {
  for (let i = messages.length - 1; i >= 0; i--) {
    const message = messages[i]
    if (message.sender === "visitor") return message.status === "held" ? message : undefined
    if (message.sender === "you" || !isPausedAcknowledgement(message.body)) return undefined
  }
  return undefined
}

/** One line of a message for the list: markdown links read as their label, bold and code markers dropped. */
export function previewText(body: string): string {
  return body.replace(/\[([^\]\n]+)\]\([^)\s]+\)/g, "$1").replace(/\*\*([^*\n]+)\*\*|`([^`\n]+)`/g, "$1$2")
}

/** An assistant reply as the widget shows it: escaped text, bold, lists and safe links that open in a new tab. */
export function assistantHtml(body: string): string {
  return renderMarkdown(body)
}
