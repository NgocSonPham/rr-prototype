// The project-level Conversations hash, pure so it is unit-tested (route.test.ts).
//
//   #conversations                              every chat but spam ("All")
//   #conversations:unanswered                   a filter (all, new, needs-person, unanswered, answered, email, done, spam)
//   #conversations:agent:<agentId>[:<filter>]   chats one assistant took
//   #conversations:chat:<widgetId>:<chatId>     opens one chat
//
// The assistant's old Inbox links (#website-agents:inbox…, #website-agents:conversations…)
// are rewritten to these in the release, where the Inbox tab is hidden.

import { isUuid } from "../../../lib/widget-core"
import type { WebsiteInboxTab } from "@/lib/data/website-inbox"

export type ConversationsRoute = {
  tab?: WebsiteInboxTab
  agentId?: string
  chat?: { widgetId: string; conversationId: string }
}

const TAB_SLUG: Record<WebsiteInboxTab, string> = {
  all: "all", new: "new", needsHuman: "needs-person", unanswered: "unanswered", answered: "answered", email: "email", closed: "done", spam: "spam",
}
const SLUG_TAB = Object.fromEntries(Object.entries(TAB_SLUG).map(([tab, slug]) => [slug, tab])) as Record<string, WebsiteInboxTab>

export function parseConversationsHash(hash: string): ConversationsRoute {
  const [view, first, second, third, ...rest] = hash.replace(/^#/, "").split(":")
  if (view !== "conversations" || rest.length) return {}
  if (first === "chat" && isUuid(second) && isUuid(third)) {
    return { chat: { widgetId: second.toLowerCase(), conversationId: third.toLowerCase() } }
  }
  if (first === "agent" && isUuid(second)) {
    return { agentId: second.toLowerCase(), ...(third && Object.hasOwn(SLUG_TAB, third) ? { tab: SLUG_TAB[third] } : {}) }
  }
  return first && !second && Object.hasOwn(SLUG_TAB, first) ? { tab: SLUG_TAB[first] } : {}
}

export function conversationsHash(route: ConversationsRoute = {}): string {
  if (route.chat) return `#conversations:chat:${route.chat.widgetId}:${route.chat.conversationId}`
  const tab = route.tab ? TAB_SLUG[route.tab] : ""
  if (route.agentId) return `#conversations:agent:${route.agentId}${tab ? `:${tab}` : ""}`
  return tab ? `#conversations:${tab}` : "#conversations"
}

/**
 * The Conversations link for an assistant Inbox link, or null when the hash is
 * not an Inbox link. `agentId` is the assistant the Inbox belonged to.
 */
export function inboxRedirect(hash: string, agentId: string | undefined): string | null {
  const [section, screen, first, second, ...rest] = hash.replace(/^#/, "").split(":")
  if (section !== "website-agents" || (screen !== "inbox" && screen !== "conversations") || rest.length) return null
  if (isUuid(first) && isUuid(second)) return conversationsHash({ chat: { widgetId: first.toLowerCase(), conversationId: second.toLowerCase() } })
  const tab = first === "needs-person" ? "needsHuman" : first === "unanswered" ? "unanswered" : undefined
  return conversationsHash({ ...(agentId ? { agentId } : {}), ...(tab ? { tab } : {}) })
}

/** The list filters of project Conversations. "" is every website / every assistant. */
export type ConversationFilters = { tab: WebsiteInboxTab; site: string; assistant: string }

/** Where the list starts: All, every website and assistant, or what the link asks for. */
export function initialFilters(route: ConversationsRoute, linkedTab?: WebsiteInboxTab): ConversationFilters {
  return { tab: route.tab ?? linkedTab ?? "all", site: "", assistant: route.agentId ?? "" }
}

/** How many filters differ from the default (the badge on the filter button). */
export function activeFilterCount(filters: ConversationFilters): number {
  return Number(filters.tab !== "all") + Number(filters.site !== "") + Number(filters.assistant !== "")
}

export const CLEARED_FILTERS: ConversationFilters = { tab: "all", site: "", assistant: "" }
