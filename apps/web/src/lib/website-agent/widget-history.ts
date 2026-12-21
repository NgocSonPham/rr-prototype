import { createHash } from "node:crypto"
import type { WidgetDb } from "../widget-security/http"
import { publicWidgetMessage } from "./http"
import { readWidgetReactions } from "./reactions"
import { hasWidgetContact, ownConversation, type SiteWidget } from "./store"

const HISTORY_LIMIT = 20
const TRANSCRIPT_LIMIT = 40

/** One request ID per widget, workspace and signed visitor, independent of the message text. */
export function firstConversationId(widget: SiteWidget, visitor: string, firstSendKey: string) {
  return requestId(["rr:widget:first-send:v1", widget.id, widget.workspace_id, visitor, firstSendKey])
}

export function widgetMessageId(widget: SiteWidget, visitor: string, conversation: string, sendKey: string) {
  return requestId(["rr:widget:send:v1", widget.id, widget.workspace_id, visitor, conversation, sendKey])
}

function requestId(parts: string[]) {
  const id = createHash("sha256")
    .update(JSON.stringify(parts))
    .digest("hex")
  // Version 8 UUID with the RFC variant bits, derived from the scoped request.
  return `${id.slice(0, 8)}-${id.slice(8, 12)}-8${id.slice(13, 16)}-a${id.slice(17, 20)}-${id.slice(20, 32)}`
}

function plainPreview(text: string) {
  const line = text
    .replace(/[\w.!#$%&'*+/=?^`{|}~-]+@[\w.-]+\.[a-z]{2,}/gi, "…")
    .replace(/\+?\d[\d ().-]{5,}\d/g, "…")
    .replace(/\s+/g, " ")
    .trim()
  const characters = Array.from(line)
  return characters.length > 100 ? characters.slice(0, 99).join("") + "…" : line
}

export async function listWidgetHistory(client: WidgetDb, widget: SiteWidget, visitor: string) {
  const { data, error } = await client
    .from("widget_conversations")
    .select("id, last_message_at, widget_messages!inner(body)")
    .eq("widget_id", widget.id)
    .eq("workspace_id", widget.workspace_id)
    .eq("visitor_id", visitor)
    .eq("widget_messages.workspace_id", widget.workspace_id)
    .eq("widget_messages.sender", "visitor")
    .order("last_message_at", { ascending: false })
    .order("id")
    .order("created_at", { referencedTable: "widget_messages" })
    .order("id", { referencedTable: "widget_messages" })
    .limit(1, { referencedTable: "widget_messages" })
    .limit(HISTORY_LIMIT)
    // The checked-in table types omit the existing reverse foreign key.
    .overrideTypes<{ id: string; last_message_at: string; widget_messages: { body: string }[] }[], { merge: false }>()
  if (error) throw new Error("Widget history lookup failed")
  return data.map((row) => ({
    id: row.id,
    at: row.last_message_at,
    preview: plainPreview(row.widget_messages[0]?.body ?? ""),
  }))
}

export async function openWidgetThread(client: WidgetDb, widget: SiteWidget, visitor: string, id: unknown) {
  const conversation = await ownConversation(client, widget, id, visitor)
  if (!conversation) return null
  const transcript = client
    .from("widget_messages")
    .select("id, sender, body, created_at, note")
    .eq("conversation_id", conversation.id)
    .eq("workspace_id", widget.workspace_id)
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(TRANSCRIPT_LIMIT)
  const [{ data, error }, contactSent] = await Promise.all([
    transcript,
    hasWidgetContact(client, widget, conversation.id, visitor),
  ])
  if (error) throw new Error("Widget transcript lookup failed")
  return {
    conversation: conversation.id,
    messages: data.reverse().map((row) => publicWidgetMessage(row, contactSent)),
    handedOver: conversation.status !== "open",
    ...(contactSent !== null && { contactSent }),
    ...await readWidgetReactions(client, widget, visitor, conversation.id, data.map(({ id }) => id)),
  }
}
