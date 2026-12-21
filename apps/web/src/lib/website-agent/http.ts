// SSE framing and public reply serialization for the widget.

import { publicMessage, type PublicMessage } from "../widget-core"
import { widgetHeaders } from "../widget-security/http"
import { safeAskContact } from "./checks"
import { detectLanguage } from "./text"

export function sseHeaders(origin: string): Record<string, string> {
  return {
    ...widgetHeaders(origin),
    "Content-Type": "text/event-stream; charset=utf-8",
    "Cache-Control": "no-store, no-transform",
    "X-Accel-Buffering": "no",
  }
}

export function sseFrame(event: string, data: unknown): string {
  return `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`
}

export type StoredReply = { id: string; sender: string; body: string; created_at: string; sources: unknown }
export const CONTACT_OFFER_NOTE = "email follow-up offered"

export function publicWidgetMessage(
  row: Parameters<typeof publicMessage>[0] & { note?: string | null },
  contactSent: boolean | null = false,
): PublicMessage & { offerEmail?: true; lang?: "en" | "vi" } {
  const message = publicMessage(row)
  if (row.sender !== "coco") return message
  const legacyOffer = row.body === safeAskContact("en") || row.body === safeAskContact("vi")
  if (legacyOffer && contactSent !== false) return { ...message, text: message.text.split(". ")[0] + "." }
  if (contactSent !== false || !(legacyOffer || row.note === CONTACT_OFFER_NOTE)) return message
  // The form follows the language of the reply that offers it, not the page.
  const lang = detectLanguage(row.body)
  return { ...message, offerEmail: true, ...(lang && { lang }) }
}

/** What a streamed reply looks like to the widget: the public message plus its cited sources. */
export function replyMessage(row: StoredReply & { note?: string | null }, contactSent: boolean | null = false) {
  return { ...publicWidgetMessage(row, contactSent), sources: parseSources(row.sources) }
}

export function parseSources(value: unknown): { id: string; title: string }[] {
  if (!Array.isArray(value)) return []
  return value.flatMap((item) =>
    item && typeof item === "object" && !Array.isArray(item) && typeof (item as Record<string, unknown>).id === "string"
      ? [{
          id: (item as Record<string, unknown>).id as string,
          title: typeof (item as Record<string, unknown>).title === "string" ? ((item as Record<string, unknown>).title as string) : "",
        }]
      : [],
  )
}
