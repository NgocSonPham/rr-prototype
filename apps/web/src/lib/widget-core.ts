// Pure rules of the public website-chat API (/api/widget), shared with the
// Chat widget screen and unit-tested without a database.

export const MAX_MESSAGE_CHARS = 1000
/** Visitor messages one conversation may send per hour. */
export const MAX_MESSAGES_PER_HOUR = 30
/** New conversations one visitor id may open per day. */
export const MAX_CONVERSATIONS_PER_DAY = 10

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const VISITOR = /^[A-Za-z0-9_-]{8,64}$/
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

export const isUuid = (value: unknown): value is string => typeof value === "string" && UUID.test(value)
export const isVisitorId = (value: unknown): value is string => typeof value === "string" && VISITOR.test(value)

/** "https://Example.com/" → "https://example.com"; anything that is not an http(s) origin → null. */
export function normalizeOrigin(value: string): string | null {
  try {
    const url = new URL(value.trim())
    if (url.protocol !== "https:" && url.protocol !== "http:") return null
    return url.origin.toLowerCase()
  } catch {
    return null
  }
}

/** Parses the origins people type (one per line or comma separated) into a clean, unique list. */
export function parseOrigins(text: string): { origins: string[]; invalid: string[] } {
  const origins: string[] = []
  const invalid: string[] = []
  for (const part of text.split(/[\s,]+/).map((s) => s.trim()).filter(Boolean)) {
    const origin = normalizeOrigin(part)
    if (origin) {
      if (!origins.includes(origin)) origins.push(origin)
    } else invalid.push(part)
  }
  return { origins, invalid }
}

/**
 * A browser may call the widget API for a site key only from one of the
 * widget's allowed origins, from localhost (testing) or from the app itself
 * (the preview on the Chat widget screen).
 */
export function widgetOriginAllowed(origin: string | null, allowed: readonly string[], self: string): boolean {
  if (!origin) return false
  const o = origin.toLowerCase()
  if (o === self.toLowerCase()) return true
  if (/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(o)) return true
  return allowed.some((a) => a.toLowerCase() === o)
}

/** Trims a visitor message; null when empty. Over-long text is cut, not refused. */
export function cleanMessage(value: unknown): string | null {
  if (typeof value !== "string") return null
  const text = value.replace(/\u0000/g, "").trim()
  if (text === "") return null
  return text.slice(0, MAX_MESSAGE_CHARS)
}

export function cleanEmail(value: unknown): string | null {
  if (typeof value !== "string") return null
  const email = value.trim().toLowerCase()
  return email.length <= 254 && EMAIL.test(email) ? email : null
}

/** What the widget shows of one stored message: visitors never see notes or internal status. */
export type PublicMessage = { id: string; from: "visitor" | "coco" | "team"; text: string; at: string }

export function publicMessage(row: { id: string; sender: string; body: string; created_at: string }): PublicMessage {
  return {
    id: row.id,
    from: row.sender === "visitor" ? "visitor" : row.sender === "you" ? "team" : "coco",
    text: row.body,
    at: row.created_at,
  }
}

/** The script tag a customer pastes into their site. */
export function embedSnippet(appOrigin: string, widgetId: string): string {
  return `<script src="${appOrigin}/widget.js" data-rr-widget="${widgetId}" async></script>`
}
