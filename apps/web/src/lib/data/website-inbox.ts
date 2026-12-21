import type { Row } from "@rr/db"
import { mapConversation, mapMessage, type WidgetConversation } from "./widget"
import type { getClient } from "./client"

type Client = NonNullable<ReturnType<typeof getClient>>
export type WebsiteInboxScope = { workspaceId: string; widgetId: string }
/** The project-level Conversations filter: one site or all, one assistant (null: chats whose assistant was deleted) or all. */
export type ConversationsFilter = { workspaceId: string; widgetId?: string; agentId?: string | null }
/** all: every chat but spam. new: not opened by the team since the visitor last wrote. needsHuman: needs a person
 *  (the assistant asked for one, or a person took the chat over and auto-reply is off).
 *  unanswered: the assistant could not answer. answered: the assistant is handling it. email: the visitor left an email.
 *  closed: marked done. spam: marked as spam (and only there). needsHuman to email skip done chats. */
export type WebsiteInboxTab = "all" | "new" | "needsHuman" | "unanswered" | "answered" | "email" | "closed" | "spam"
export const WEBSITE_INBOX_PAGE_SIZE = 25
const INBOX_BATCH_SIZE = WEBSITE_INBOX_PAGE_SIZE + 1
const SEARCH_TIMEOUT_MS = 15_000
const MESSAGE_PAGE_SIZE = 100
export type WebsiteInboxCursor = Pick<WidgetConversation, "id" | "lastMessageAt">
// The generated client types omit the foreign key defined in the widget migration.
/** A chat in which a question went unanswered: one still waiting (unanswered_at) or one on record (unanswered_count,
 *  kept when the chat is marked done, so a reopened chat never turns into "answered"). Matches mapConversation. */
const UNANSWERED = "unanswered_at.not.is.null,unanswered_count.gt.0"
/** Needs a person (with status not closed): the assistant asked for one (it keeps answering), or a person took the chat
 *  over (auto-reply off). Matches inTab and mapConversation. */
const NEEDS_PERSON = "status.eq.needs_human,needs_person_at.not.is.null"
type ConversationWithPreview = Row<"widget_conversations"> & { widget_messages: Row<"widget_messages">[] }
type Filterable = { eq(column: string, value: string): unknown; is(column: string, value: null): unknown }

/** Narrows a query to the filter's site and assistant (the builder changes in place). Spam is left out unless `spam`. */
function applyFilter(query: Filterable & { not(column: string, operator: "is", value: null): unknown }, { widgetId, agentId }: ConversationsFilter, spam = false) {
  if (spam) query.not("spam_at", "is", null)
  else query.is("spam_at", null)
  if (widgetId) query.eq("widget_id", widgetId)
  if (agentId === null) query.is("agent_id", null)
  else if (agentId) query.eq("agent_id", agentId)
}

export async function readWebsiteInboxSummary(client: Client, filter: ConversationsFilter) {
  const count = (spam = false) => {
    const query = client.from("widget_conversations").select("id", { count: "exact", head: true }).eq("workspace_id", filter.workspaceId)
    applyFilter(query, filter, spam)
    return query
  }
  const [open, closed, handoff, unanswered, answered, email, all, unread, spam] = await Promise.all([
    count().neq("status", "closed"),
    count().eq("status", "closed"),
    count().neq("status", "closed").or(NEEDS_PERSON),
    // Questions the agent could not answer while it kept answering (see mapConversation).
    count().neq("status", "closed").or(UNANSWERED),
    count().eq("status", "open").is("needs_person_at", null).is("unanswered_at", null).eq("unanswered_count", 0),
    count().neq("status", "closed").not("visitor_email", "is", null).neq("visitor_email", ""),
    count(),
    count().is("seen_at", null),
    count(true),
  ])
  if ([open, closed, handoff, unanswered, answered, email, all, unread, spam].some((result) => result.count === null || result.error)) {
    throw new Error("The site's conversation counts could not be loaded.")
  }
  // There is no persisted draft-reply approval state yet.
  return {
    open: open.count!, closed: closed.count!, to_approve: 0, needsHuman: handoff.count!,
    unanswered: unanswered.count!, answered: answered.count!, email: email.count!,
    all: all.count!, new: unread.count!, spam: spam.count!,
  }
}

/** Chats nobody on the team has opened since the visitor last wrote (spam left out): the nav badge. */
export async function readUnreadCount(client: Client, workspaceId: string) {
  const { count, error } = await client.from("widget_conversations").select("id", { count: "exact", head: true })
    .eq("workspace_id", workspaceId).is("seen_at", null).is("spam_at", null)
  if (error || count === null) throw new Error("The unread chats could not be counted.")
  return count
}

export type ConversationMark = "seen" | "unread" | "spam" | "not_spam"

/** Opened, back to New, spam or not spam. Seen and unread: any member; spam: owner, admin and Editor. */
export async function markConversation(client: Client, conversationId: string, action: ConversationMark) {
  const { error } = await client.rpc("mark_conversation", { p_conversation_id: conversationId, p_action: action })
  if (error) throw new Error(error.code === "42501" ? "Your role can read chats but not change them." : "The chat could not be updated. Try again.")
}

/** "Mark all as read": every unread chat of the project (spam left out), for any member. Returns how many changed. */
export async function markAllConversationsSeen(client: Client, workspaceId: string) {
  const { data, error } = await client.rpc("mark_all_conversations_seen", { p_workspace_id: workspaceId })
  if (error) throw new Error("The chats could not be marked as read. Try again.")
  return data ?? 0
}

/** Case-insensitive substring search over the visitor, the page and the latest preview. */
export function matchesWebsiteInboxQuery(conversation: WidgetConversation, preview: string, search: string) {
  const term = search.trim().toLowerCase()
  return !term || [conversation.visitorName, conversation.visitorEmail, conversation.pagePath, preview]
    .some((value) => value.toLowerCase().includes(term))
}

function inboxCursor(row: ConversationWithPreview): WebsiteInboxCursor {
  return { id: row.id, lastMessageAt: row.last_message_at }
}

async function readWebsiteInboxBatch(
  client: Client, filter: ConversationsFilter, tab: WebsiteInboxTab,
  after: WebsiteInboxCursor | undefined, signal: AbortSignal | undefined,
) {
  const { workspaceId } = filter
  const query = client.from("widget_conversations")
    .select("*, widget_messages!widget_messages_conversation_id_fkey(*)")
    .eq("workspace_id", workspaceId)
    .eq("widget_messages.workspace_id", workspaceId)
    .order("last_message_at", { ascending: false })
    .order("id", { ascending: false })
    .order("created_at", { referencedTable: "widget_messages", ascending: false })
    .order("id", { referencedTable: "widget_messages", ascending: false })
    .limit(1, { referencedTable: "widget_messages" })
    .limit(INBOX_BATCH_SIZE)
  applyFilter(query, filter, tab === "spam")
  if (tab === "new") query.is("seen_at", null)
  else if (tab === "closed") query.eq("status", "closed")
  else if (tab === "needsHuman") query.neq("status", "closed").or(NEEDS_PERSON)
  else if (tab === "answered") query.eq("status", "open").is("needs_person_at", null).is("unanswered_at", null).eq("unanswered_count", 0)
  else if (tab === "unanswered" || tab === "email") {
    query.neq("status", "closed")
    if (tab === "unanswered") query.or(UNANSWERED)
    if (tab === "email") query.not("visitor_email", "is", null).neq("visitor_email", "")
  }
  if (after) {
    query.or(`last_message_at.lt.${after.lastMessageAt},and(last_message_at.eq.${after.lastMessageAt},id.lt.${after.id})`)
  }
  if (signal) query.abortSignal(signal)
  const { data, error } = await query.overrideTypes<ConversationWithPreview[], { merge: false }>()
  if (error) throw new Error("The site's conversations could not be loaded.")
  return data
}

export async function readWebsiteInboxPage(
  client: Client, scope: ConversationsFilter, tab: WebsiteInboxTab,
  { after, search = "", signal }: { after?: WebsiteInboxCursor; search?: string; signal?: AbortSignal } = {},
) {
  const term = search.trim()
  const searchTimeout = term ? AbortSignal.timeout(SEARCH_TIMEOUT_MS) : undefined
  const readSignal = searchTimeout && signal ? AbortSignal.any([signal, searchTimeout]) : searchTimeout ?? signal
  let cursor = after
  const matches: ConversationWithPreview[] = []

  // Match the actual latest preview. Filtering the embedded messages before their
  // limit would let older transcript messages qualify as the preview.
  while (matches.length < INBOX_BATCH_SIZE) {
    readSignal?.throwIfAborted()
    const batch = await readWebsiteInboxBatch(client, scope, tab, cursor, readSignal)
    for (const row of batch) {
      if (!term || matchesWebsiteInboxQuery(mapConversation(row), row.widget_messages[0]?.body ?? "", term)) {
        matches.push(row)
        if (matches.length === INBOX_BATCH_SIZE) break
      }
    }
    if (batch.length < INBOX_BATCH_SIZE) break
    cursor = inboxCursor(batch[INBOX_BATCH_SIZE - 1])
  }

  const rows = matches.slice(0, WEBSITE_INBOX_PAGE_SIZE)
  return {
    conversations: rows.map(mapConversation),
    previews: rows.flatMap((row) => row.widget_messages.map(mapMessage)),
    next: matches.length === INBOX_BATCH_SIZE ? inboxCursor(rows[WEBSITE_INBOX_PAGE_SIZE - 1]) : undefined,
  }
}

export async function readWebsiteConversation(
  client: Client, { workspaceId, widgetId }: WebsiteInboxScope, conversationId: string, signal: AbortSignal,
) {
  const { data, error } = await client.from("widget_conversations").select("*")
    .eq("workspace_id", workspaceId).eq("widget_id", widgetId).eq("id", conversationId)
    .abortSignal(signal).maybeSingle()
  if (error || !data) throw new Error("This conversation could not be loaded.")
  return mapConversation(data)
}

export async function readWebsiteThread(client: Client, { workspaceId, widgetId }: ConversationsFilter, conversationId: string) {
  const messages: ReturnType<typeof mapMessage>[] = []
  for (let offset = 0; ; offset += MESSAGE_PAGE_SIZE) {
    const query = client.from("widget_messages")
      .select("*, widget_conversations!widget_messages_conversation_id_fkey!inner(id)")
      .eq("conversation_id", conversationId).eq("workspace_id", workspaceId)
      .eq("widget_conversations.workspace_id", workspaceId)
    if (widgetId) query.eq("widget_conversations.widget_id", widgetId)
    const { data, error } = await query.order("created_at").order("id").range(offset, offset + MESSAGE_PAGE_SIZE - 1)
    if (error) throw new Error("This conversation could not be loaded.")
    messages.push(...data.map(mapMessage))
    if (data.length < MESSAGE_PAGE_SIZE) return messages
  }
}
