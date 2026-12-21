/**
 * What an agent's stored message looks like to a person. Some turns keep the
 * model's raw text: tool calls written as markup (<tool>web.search</tool>…)
 * and the JSON turn result ({"type":"ask_human",…}). Those become one plain
 * line each; the rest stays as written.
 */
export function readableMessage(text: string): string {
  let out = text.replace(/\\n/g, "\n")
  // Tool calls written as text → "Used web.search".
  out = out.replace(/<tool>\s*([\w.]+)\s*<\/tool>[\s\S]*?(<\/tool>|<\/input>|<\/parameter>\s*(?=<tool>|$)|$)/g, (_m, name: string) => `↳ Used ${name}\n`)
  out = out.replace(/<\/?(parameter|input|tool)[^>]*>/g, "")
  // A JSON turn result → its readable fields.
  out = out.replace(/\{\s*"type"\s*:\s*"(done|handoff|ask_human)"[\s\S]*\}\s*$/, (json) => {
    try {
      const r = JSON.parse(json) as Record<string, unknown>
      const str = (k: string) => (typeof r[k] === "string" ? (r[k] as string) : "")
      if (r.type === "ask_human") {
        const options = Array.isArray(r.options) ? (r.options as unknown[]).filter((o): o is string => typeof o === "string") : []
        return [str("question"), ...options.map((o) => `• ${o}`)].filter(Boolean).join("\n")
      }
      if (r.type === "handoff") return [str("to") ? `→ ${str("to")}` : "", str("note")].filter(Boolean).join(": ")
      return str("summary") || str("output")
    } catch {
      return json
    }
  })
  return out.replace(/\n{3,}/g, "\n\n").trim()
}

export type Span = { text: string; bold?: boolean; code?: boolean }

/** **bold** and `code` spans of one message; everything else is plain text. */
export function spans(text: string): Span[] {
  const parts: Span[] = []
  const re = /\*\*([^*]+)\*\*|`([^`]+)`/g
  let last = 0
  for (let m = re.exec(text); m; m = re.exec(text)) {
    if (m.index > last) parts.push({ text: text.slice(last, m.index) })
    parts.push(m[1] !== undefined ? { text: m[1], bold: true } : { text: m[2]!, code: true })
    last = m.index + m[0].length
  }
  if (last < text.length) parts.push({ text: text.slice(last) })
  return parts
}

/**
 * A storage URL the worker wrote with its own host (http://127.0.0.1:…), moved
 * to the Supabase URL this app was built with, so the image loads from any
 * device. Other URLs are returned unchanged.
 */
export function publicStorageUrl(url: string, base = process.env.NEXT_PUBLIC_SUPABASE_URL ?? ""): string {
  const at = url.indexOf("/storage/v1/")
  if (at < 0 || !base) return url
  return base.replace(/\/$/, "") + url.slice(at)
}
