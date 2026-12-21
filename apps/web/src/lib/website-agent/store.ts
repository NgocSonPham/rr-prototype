// Supabase access for the website-agent reply path. The routes use the service
// role on the server only; visitors never get a key. Everything here is thin:
// load the widget, its agent's live version and brain, the conversation's
// recent turns, claim one message and store the checked reply.

import type { Json } from "@rr/db"
import { asSnapshot, skillActive } from "../mcp/snapshot"
import { isUuid } from "../widget-core"
import type { WidgetDb } from "../widget-security/http"
import { memoryRequest } from "./visitor-memory"
import { emailDeclined } from "./contact-follow-up"
import { CONTACT_OFFER_NOTE } from "./http"
import type { WidgetReaction } from "./reactions"
import { BEHAVIOUR_LIMITS, type Behaviour } from "./behaviour/types"
import type { BrainItem, HistoryTurn, TurnResult } from "./types"

export type Client = WidgetDb

export async function loadWidget(client: Client, id: string) {
  const { data, error } = await client
    .from("chat_widgets")
    .select("id, workspace_id, name, greeting, accent, allowed_origins, allowed_patterns, enabled, agent_id, daily_cost_cap_usd, reactions_enabled")
    .eq("id", id)
    .maybeSingle()
  if (error) throw new Error("Widget lookup failed")
  return data?.enabled ? data : null
}

export type SiteWidget = NonNullable<Awaited<ReturnType<typeof loadWidget>>>

/** The visitor is identified by a verified token. */
export async function ownConversation(client: Client, widget: SiteWidget, conversationId: unknown, visitorId: string) {
  if (!isUuid(conversationId)) return null
  const { data, error } = await client
    .from("widget_conversations")
    .select("id, status")
    .eq("id", conversationId)
    .eq("widget_id", widget.id)
    .eq("workspace_id", widget.workspace_id)
    .eq("visitor_id", visitorId)
    .maybeSingle()
  if (error) throw new Error("Widget conversation lookup failed")
  return data
}

// Recheck after the signed claim and before completing a long turn. Only
// the owning agent may read a transcript, including after widget rebinding.
export async function activeThread(client: Client, widget: SiteWidget, conversationId: string, visitorId: string) {
  const { data, error } = await client.from("widget_conversations").select("agent_id")
    .eq("workspace_id", widget.workspace_id).eq("widget_id", widget.id).eq("id", conversationId)
    .eq("visitor_id", visitorId).eq("status", "open").is("spam_at", null).maybeSingle()
  if (error) throw new Error("Thread validation failed")
  return !!data && !!widget.agent_id && data.agent_id === widget.agent_id
}

/** Read only the scoped receipt state. A missing thread or failed check is unknown. */
export async function hasWidgetContact(client: Client, widget: SiteWidget, conversationId: string, visitorId: string): Promise<boolean | null> {
  const query = () => client
    .from("widget_conversations")
    .select("id", { head: true, count: "exact" })
    .eq("id", conversationId)
    .eq("widget_id", widget.id)
    .eq("workspace_id", widget.workspace_id)
    .eq("visitor_id", visitorId)
    .retry(false)

  try {
    const saved = await query().not("visitor_email", "is", null)
    if (saved.error || saved.count === null) return null
    if (saved.count === 1) return true

    // Confirm a present, unsaved row without returning the address. If a save
    // commits between these reads, the result is unknown until the next check.
    const unsaved = await query().is("visitor_email", null)
    return !unsaved.error && unsaved.count === 1 ? false : null
  } catch {
    return null
  }
}

export type StoredMessage = { id: string; sender: string; body: string; created_at: string; status: string }

export async function messageInConversation(client: Client, workspaceId: string, conversationId: string, messageId: string): Promise<StoredMessage | null> {
  const { data } = await client
    .from("widget_messages")
    .select("id, sender, body, created_at, status")
    .eq("id", messageId)
    .eq("workspace_id", workspaceId)
    .eq("conversation_id", conversationId)
    .maybeSingle()
  return data ?? null
}

export type AgentContext = {
  versionId?: string
  revision?: string
  persona: string
  skills: string[]
  versionNumber: number
  items: BrainItem[]
  /** The version's Behaviour tab settings, when it has any. */
  behaviour?: Behaviour
  /** The owner's extra always-ask topics. */
  alwaysAsk?: string[]
  /** The chat's greeting (Settings › Look), when the assistant has a website. */
  greeting?: string
}

/** The agent's live version: persona, skills and exactly the brain items it was published with. */
export async function loadAgentContext(client: Client, widget: SiteWidget): Promise<AgentContext | null> {
  if (!widget.agent_id) return null
  const { data: agent, error: agentError } = await client
    .from("website_agents")
    .select("id, persona, live_version_id")
    .eq("id", widget.agent_id)
    .eq("workspace_id", widget.workspace_id)
    .maybeSingle()
  if (agentError) throw new Error("Website agent lookup failed")
  if (!agent?.live_version_id) return null

  const { data: version, error: versionError } = await client
    .from("website_agent_versions")
    .select("id, number, snapshot, revision")
    .eq("id", agent.live_version_id)
    .eq("agent_id", agent.id)
    .eq("workspace_id", widget.workspace_id)
    .in("state", ["published", "rolled_back"])
    .maybeSingle()
  if (versionError) throw new Error("Live version lookup failed")
  if (!version) return null

  const context = await loadVersionContext(client, { workspaceId: widget.workspace_id, agentId: agent.id }, version, agent.persona)
  return { ...context, versionId: version.id, revision: version.revision }
}

/** Load only the brain rows named by this exact, already scoped snapshot. */
export async function loadVersionContext(
  client: Client,
  scope: { workspaceId: string; agentId: string },
  version: { snapshot: Json; number: number },
  fallbackPersona?: string,
): Promise<AgentContext> {
  const snapshot = asSnapshot(version.snapshot, fallbackPersona)
  // Rules switched off in the Behaviour tab (and template placeholders) are not used.
  const skills = snapshot.skills.filter(skillActive).slice(0, BEHAVIOUR_LIMITS.rules).map(({ name, markdown }) => markdown ? `${name}\n${markdown}` : name)
  const ids = snapshot.brain_item_ids.filter(isUuid)
  const items = new Map<string, BrainItem>()
  for (let start = 0; start < ids.length; start += 100) {
    const { data, error } = await client
      .from("brain_items")
      .select("id, kind, title, body, asks")
      .eq("workspace_id", scope.workspaceId)
      .eq("agent_id", scope.agentId)
      .eq("status", "active")
      .in("id", ids.slice(start, start + 100))
    if (error) throw new Error("Version brain lookup failed")
    for (const item of data ?? []) items.set(item.id, item)
  }

  // The greeting is owner-written too: a reply may repeat its facts and links.
  let greeting = ""
  try {
    const { data: widget } = await client.from("chat_widgets").select("greeting")
      .eq("workspace_id", scope.workspaceId).eq("agent_id", scope.agentId).limit(1).maybeSingle()
    greeting = typeof widget?.greeting === "string" ? widget.greeting : ""
  } catch {
    // Without the greeting the checks are only stricter.
  }

  return {
    persona: snapshot.persona,
    skills,
    versionNumber: version.number,
    ...(greeting && { greeting }),
    ...(snapshot.behaviour && { behaviour: snapshot.behaviour, alwaysAsk: snapshot.behaviour.always_ask }),
    items: ids.flatMap((id) => {
      const item = items.get(id)
      return item ? [item] : []
    }),
  }
}

const HISTORY_ROWS = 12
const HISTORY_CHARS_PER_ROW = 600

export const DECLINED_NOTE = "declined email follow-up"
export const PERMISSION_NOTE = "asked permission for email form"

// Keep only the decision outside the model's window, never extra transcript text.
async function priorContact(client: Client, workspaceId: string, conversationId: string, before?: Pick<StoredMessage, "created_at" | "id">) {
  let query = client.from("widget_messages").select("note")
    .eq("workspace_id", workspaceId).eq("conversation_id", conversationId).eq("sender", "coco")
    .in("note", [CONTACT_OFFER_NOTE, PERMISSION_NOTE, DECLINED_NOTE])
  if (before) query = query.or(`created_at.lt.${before.created_at},and(created_at.eq.${before.created_at},id.lt.${before.id})`)
  const { data, error } = await query.order("created_at", { ascending: false }).limit(1).maybeSingle()
  if (error) throw new Error("Widget contact decision lookup failed")
  return data?.note === DECLINED_NOTE ? "declined" : data?.note === PERMISSION_NOTE ? "permission" : data ? "offer" : undefined
}

type HistoryRow = {
  sender: string; body: string; id?: string; reply_to_visitor_id?: string | null
  permission?: true; offerEmail?: true; cited_ids?: string[]
}

// Keep the released projection only as a rollback and calibration baseline.
export function boundedHistory(rows: readonly HistoryRow[], expanded = false, question = ""): HistoryTurn[] {
  if (expanded) return rows.flatMap(({ sender, body, id, reply_to_visitor_id, permission, offerEmail, cited_ids }) =>
    sender === "visitor" || sender === "coco" || sender === "you"
      ? [{ sender, body, id, replyTo: reply_to_visitor_id ?? undefined,
        ...(sender === "coco" && { permission, offerEmail, citedIds: cited_ids ?? [] }) }] : [])
  const recall = memoryRequest(question)
  const older = rows.slice(0, -HISTORY_ROWS).filter(row => row.sender === "coco")
  const declined = rows.slice(0, -HISTORY_ROWS).some((row, i) => row.sender === "visitor" &&
    emailDeclined(row.body, i > 0 && rows[i - 1].sender === "coco" ? [{ ...rows[i - 1], sender: "coco" }] : []))
  const prior = declined ? "declined" : older.some(row => row.permission) ? "permission"
    : older.some(row => row.offerEmail) ? "offer" : undefined
  const history: HistoryTurn[] = rows.slice(-HISTORY_ROWS).flatMap(({ sender, body, id, reply_to_visitor_id, permission, offerEmail, cited_ids }) => {
    const excerpt = recall && sender === "visitor" ? body.trim() : Array.from(body.trim()).slice(0, HISTORY_CHARS_PER_ROW).join("")
    return excerpt && (sender === "visitor" || sender === "coco" || sender === "you")
      ? [{ sender, body: excerpt, ...(id && { id }), ...(reply_to_visitor_id && { replyTo: reply_to_visitor_id }),
        ...(sender === "coco" && cited_ids?.length && { citedIds: cited_ids }),
        ...(sender === "coco" && permission && { permission }),
        ...(sender === "coco" && offerEmail && { offerEmail }) }]
      : []
  })
  if (history.length && rows.length > HISTORY_ROWS) {
    const first = recall === "first" && rows.slice(0, -HISTORY_ROWS).find(row => row.sender === "visitor")
    if (first) history.unshift({ sender: "visitor", body: first.body })
    else history[0].partial = true
  }
  if (prior && history.length) history[0].priorContact = prior
  return history
}

/** Read only the authorized thread, strictly before the claimed message in transcript order. */
export async function loadHistory(
  client: Client, workspaceId: string, conversationId: string, before: Pick<StoredMessage, "created_at" | "id">,
  expanded = false, question = "",
): Promise<HistoryTurn[]> {
  const pageSize = expanded ? 100 : HISTORY_ROWS
  const rows: HistoryRow[] = []
  let cursor = before
  let declined = false
  for (;;) {
    const { data, error } = await client.from("widget_messages")
      .select("id, created_at, sender, body, reply_to_visitor_id, note, cited_ids")
      .eq("workspace_id", workspaceId).eq("conversation_id", conversationId)
      .or(`created_at.lt.${cursor.created_at},and(created_at.eq.${cursor.created_at},id.lt.${cursor.id})`)
      .order("created_at", { ascending: false }).order("id", { ascending: false }).limit(pageSize)
    if (error) throw new Error("Website agent history lookup failed")
    for (const row of data) {
      declined ||= row.note === DECLINED_NOTE
      rows.push({ ...row, permission: row.note === PERMISSION_NOTE ? true : undefined, offerEmail: row.note === CONTACT_OFFER_NOTE ? true : undefined })
    }
    if (!expanded || data.length < pageSize) break
    const last = data[data.length - 1]
    if (last.id === cursor.id) throw new Error("Stalled history cursor")
    cursor = last
  }
  const history = boundedHistory(rows.reverse(), expanded, question)
  // The oldest visible row isn't necessarily the first user message.
  if (!expanded && rows.length === HISTORY_ROWS && history.length) {
    history[0].partial = true
    if (memoryRequest(question) === "first") {
      const { data, error } = await client.from("widget_messages")
        .select("id, body").eq("workspace_id", workspaceId).eq("conversation_id", conversationId)
        .eq("sender", "visitor")
        .or(`created_at.lt.${before.created_at},and(created_at.eq.${before.created_at},id.lt.${before.id})`)
        .order("created_at").order("id").limit(1).maybeSingle()
      if (!error && data) {
        if (history.some(row => row.id === data.id)) delete history[0].partial
        else history.unshift({ sender: "visitor", ...data })
      }
    }
  }
  if (declined && history.length) history[0].priorContact = "declined"
  else if (!expanded && rows.length === HISTORY_ROWS && history.length) history[0].priorContact = await priorContact(client, workspaceId, conversationId, before)
  return history
}

/** Claim one signed visitor turn under the same conversation lock as hold and close. */
export async function claimMessage(
  client: Client, widget: SiteWidget, conversationId: string, messageId: string, visitorId: string,
): Promise<StoredMessage | null> {
  if (!widget.agent_id) return null
  const { data, error } = await client.rpc("claim_website_visitor_turn", {
    p_workspace_id: widget.workspace_id,
    p_widget_id: widget.id,
    p_agent_id: widget.agent_id,
    p_conversation_id: conversationId,
    p_message_id: messageId,
    p_visitor_id: visitorId,
  }).maybeSingle()
  if (error) throw new Error("Widget reply claim failed")
  return data
}

export async function releaseMessage(
  client: Client, workspaceId: string, conversationId: string, messageId: string, status: "pending" | "held",
): Promise<boolean> {
  const { data, error } = await client.from("widget_messages")
    .update({ status })
    .eq("id", messageId)
    .eq("workspace_id", workspaceId)
    .eq("conversation_id", conversationId)
    .eq("sender", "visitor")
    .eq("status", "working")
    .select("id")
    .maybeSingle()
  if (error) throw new Error("Widget reply claim release failed")
  return Boolean(data)
}

/** Store the checked reply and move the conversation to its next state. */
export async function saveReply(
  client: Client,
  widget: SiteWidget,
  conversationId: string,
  visitorMessageId: string,
  result: TurnResult,
  visitorId: string,
  acknowledgment: WidgetReaction | null = null,
  declined = false,
): Promise<StoredReplyRow | null> {
  const cited = new Set(result.citedIds)
  const sources = result.retrieved.filter((item) => cited.has(item.id)).map((item) => ({ id: item.id, title: item.title }))
  const note = declined ? DECLINED_NOTE : result.offerEmail ? CONTACT_OFFER_NOTE
    : result.permission ? PERMISSION_NOTE
    : result.checks.length > 0
      ? result.checks.map((failure) => `${failure.check}: ${failure.detail}`).join("; ").slice(0, 500)
      : result.action === "handoff" || result.needsPerson
        ? (result.log.blocked ?? "handed to a person")
        : result.unanswered ? (result.log.blocked ?? "not answered") : null

  if (!widget.agent_id) return null
  const { data, error } = await client.rpc("finish_widget_agent_reply", {
    p_widget_id: widget.id,
    p_workspace_id: widget.workspace_id,
    p_agent_id: widget.agent_id,
    p_conversation_id: conversationId,
    p_message_id: visitorMessageId,
    p_visitor_id: visitorId,
    p_body: result.text,
    p_sources: sources,
    p_cited_ids: result.citedIds,
    p_confidence: result.confidence,
    p_checks: result.checks as unknown as Json,
    // Only a real handoff flags the thread "Needs a person"; the bot keeps answering.
    p_handoff: result.action === "handoff" || result.needsPerson === true,
    // Any other non-answer flags the thread for the owner; the bot keeps answering.
    p_unanswered: result.unanswered === true,
    p_note: note,
    p_acknowledgment: acknowledgment,
  }).maybeSingle()
  if (error) throw new Error("Widget reply save failed")
  return data ? { ...data, note } : null
}

/** One row of a paused thread, as the acknowledgement rule reads it. */
export type PausedRow = {
  note?: string | null
  priorContact?: HistoryTurn["priorContact"]
  id: string; sender: string; body: string; status: string; reply_to_visitor_id: string | null; handed_off: boolean
}

/** The latest rows of an authorized thread, oldest first. */
export async function loadThreadTail(client: Client, workspaceId: string, conversationId: string): Promise<PausedRow[]> {
  const { data, error } = await client.from("widget_messages")
    .select("id, sender, body, status, reply_to_visitor_id, handed_off, note")
    .eq("workspace_id", workspaceId).eq("conversation_id", conversationId)
    .order("created_at", { ascending: false }).order("id", { ascending: false })
    .limit(40)
  if (error) throw new Error("Widget thread lookup failed")
  const rows: PausedRow[] = data.reverse()
  if (rows.length === 40) rows[0].priorContact = await priorContact(client, workspaceId, conversationId)
  return rows
}

/** Store the automatic note for a held visitor message; a retry of the same message stores nothing. */
export async function savePausedAcknowledgement(
  client: Client, workspaceId: string, conversationId: string, visitorMessageId: string, body: string, note: string,
): Promise<boolean> {
  const { error } = await client.from("widget_messages").insert({
    conversation_id: conversationId,
    workspace_id: workspaceId,
    sender: "coco",
    body,
    note,
    status: "answered",
    reply_to_visitor_id: visitorMessageId,
  })
  if (error?.code === "23505") return false
  if (error) throw new Error("Widget acknowledgement save failed")
  return true
}

export type StoredReplyRow = { id: string; sender: string; body: string; created_at: string; sources: unknown; note?: string | null }

/** Recover only a reply durably associated with an already-authorized visitor message. */
export async function storedCocoReply(
  client: Client, workspaceId: string, conversationId: string, messageId: string,
): Promise<StoredReplyRow | null> {
  const { data, error } = await client.from("widget_messages")
    .select("id, sender, body, created_at, sources, note")
    .eq("workspace_id", workspaceId).eq("conversation_id", conversationId).eq("sender", "coco")
    .eq("reply_to_visitor_id", messageId).maybeSingle()
  if (error) throw new Error("Widget reply lookup failed")
  return data
}
