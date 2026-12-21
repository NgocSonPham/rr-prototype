import { isUuid } from "../widget-core"
import type { Client, SiteWidget } from "./store"

export type WidgetReaction = "👍" | "❤️"

export function isWidgetReaction(value: unknown): value is WidgetReaction {
  return value === "👍" || value === "❤️"
}

/** Acknowledge a successful answer to a turn that opens with explicit thanks. */
export function acknowledgment(text: string): WidgetReaction | null {
  const normalized = text.normalize("NFC").trim().toLowerCase().replace(/\s+/g, " ").replace(/[.!]+$/, "")
  return /^(thanks|thank you|many thanks|thanks so much|thank you so much|cảm ơn bạn|cảm ơn iki|cảm ơn nhiều|cảm ơn)(?:[.!]+(?:\s|$)|$)/.test(normalized)
    ? "👍"
    : null
}

export function reactionMessageIds(value: unknown): string[] {
  return Array.isArray(value) ? value.slice(0, 100).filter(isUuid) : []
}

export async function readWidgetReactions(
  client: Client, widget: SiteWidget, visitorId: string, conversationId: string, ids: string[],
) {
  if (!widget.agent_id) return {}
  try {
    const { data, error } = await client.rpc("read_widget_reactions", {
      p_widget_id: widget.id,
      p_workspace_id: widget.workspace_id,
      p_visitor_id: visitorId,
      p_conversation_id: conversationId,
      p_message_ids: [...new Set(ids)],
    })
    if (!error && data) return { reactions: data }
  } catch {
    // The confirmed chat remains available even if this optional read fails.
  }
  return { reactions: { enabled: false, entries: {} } }
}
