export type AgentContribution = {
  id: string
  name: string
  role: string
  answer: string
}

const ENVELOPE_PREFIX = "<!--rr:agents:v1:"
const ENVELOPE_SUFFIX = "-->"
const MAX_CONTRIBUTIONS = 4
const DEFAULT_MAX_CHARS = 11_800

function trimWithEllipsis(text: string, maxLen: number): string {
  const clean = text.trim()
  if (maxLen <= 0) return ""
  if (clean.length <= maxLen) return clean
  if (maxLen === 1) return "…"
  return `${clean.slice(0, maxLen - 1).trimEnd()}…`
}

function escapeJsonForComment(json: string): string {
  return json.replace(/-->/g, "--\\u003e").replace(/<!--/g, "\\u003c!--")
}

function serializeEnvelope(summary: string, items: readonly AgentContribution[]): string {
  const payload = escapeJsonForComment(JSON.stringify(items))
  const comment = `${ENVELOPE_PREFIX}${payload}${ENVELOPE_SUFFIX}`
  return summary ? `${summary}\n\n${comment}` : comment
}

function sanitizeContributions(contributions: readonly AgentContribution[]): AgentContribution[] {
  const out: AgentContribution[] = []
  for (const item of contributions) {
    if (out.length >= MAX_CONTRIBUTIONS) break
    const id = typeof item?.id === "string" ? item.id.trim().slice(0, 96) : ""
    const name = typeof item?.name === "string" ? item.name.trim().slice(0, 80) : ""
    const role = typeof item?.role === "string" ? item.role.trim().slice(0, 120) : ""
    const answer = typeof item?.answer === "string" ? item.answer.trim() : ""
    if (!id || !name || !answer) continue
    out.push({ id, name, role, answer })
  }
  return out
}

export function encodeMultiAgentAnswer(
  summary: string,
  contributions: readonly AgentContribution[],
  maxChars = DEFAULT_MAX_CHARS,
): string {
  const limit = Math.max(64, maxChars)
  let cleanSummary = summary.trim()
  let items = sanitizeContributions(contributions)

  if (items.length === 0) {
    return trimWithEllipsis(cleanSummary, limit)
  }

  let encoded = serializeEnvelope(cleanSummary, items)
  if (encoded.length <= limit) return encoded

  // First cap summary to a sensible share if it dominates the budget
  const summaryCap = Math.max(200, Math.floor(limit * 0.35))
  if (cleanSummary.length > summaryCap) {
    cleanSummary = trimWithEllipsis(cleanSummary, summaryCap)
    encoded = serializeEnvelope(cleanSummary, items)
    if (encoded.length <= limit) return encoded
  }

  // Proportionally trim specialist answers so encoded output fits strictly <= limit
  for (let pass = 0; pass < 6 && encoded.length > limit; pass++) {
    const excess = encoded.length - limit
    const totalAnswerLen = items.reduce((sum, item) => sum + item.answer.length, 0)
    if (totalAnswerLen <= items.length * 16) break
    const targetTotal = Math.max(items.length * 12, totalAnswerLen - excess - items.length * 8)
    const ratio = targetTotal / totalAnswerLen
    items = items.map((item) => ({
      ...item,
      answer: trimWithEllipsis(item.answer, Math.max(12, Math.floor(item.answer.length * ratio))),
    }))
    encoded = serializeEnvelope(cleanSummary, items)
  }

  // Final safety pass: trim summary or drop trailing items if budget is extremely tight
  while (encoded.length > limit && cleanSummary.length > 24) {
    const excess = encoded.length - limit
    cleanSummary = trimWithEllipsis(cleanSummary, Math.max(16, cleanSummary.length - excess - 8))
    encoded = serializeEnvelope(cleanSummary, items)
  }

  while (encoded.length > limit && items.length > 1) {
    items = items.slice(0, -1)
    encoded = serializeEnvelope(cleanSummary, items)
  }

  if (encoded.length > limit && items.length === 1 && !cleanSummary) {
    // Direct single-specialist envelope with no summary: shrink the answer until the
    // full envelope fits, instead of dropping it to an empty string.
    const single = items[0]
    let lo = 1
    let hi = single.answer.length
    let best = ""
    while (lo <= hi) {
      const mid = Math.floor((lo + hi) / 2)
      const candidate = serializeEnvelope("", [
        { ...single, answer: trimWithEllipsis(single.answer, mid) },
      ])
      if (candidate.length <= limit) {
        best = candidate
        lo = mid + 1
      } else {
        hi = mid - 1
      }
    }
    if (best) return best
    return trimWithEllipsis(single.answer, limit)
  }

  if (encoded.length > limit) {
    return trimWithEllipsis(cleanSummary, limit)
  }

  return encoded
}

export function decodeMultiAgentAnswer(raw: string): {
  summary: string
  contributions: AgentContribution[]
} {
  if (!raw || typeof raw !== "string") {
    return { summary: "", contributions: [] }
  }

  const start = raw.lastIndexOf(ENVELOPE_PREFIX)
  if (start === -1) {
    return { summary: raw, contributions: [] }
  }

  const tail = raw.slice(start)
  const trimmedTail = tail.trimEnd()
  if (!trimmedTail.endsWith(ENVELOPE_SUFFIX)) {
    return { summary: raw, contributions: [] }
  }

  const jsonStr = trimmedTail.slice(ENVELOPE_PREFIX.length, -ENVELOPE_SUFFIX.length)
  try {
    const parsed: unknown = JSON.parse(jsonStr)
    if (!Array.isArray(parsed) || parsed.length === 0 || parsed.length > MAX_CONTRIBUTIONS) {
      return { summary: raw, contributions: [] }
    }
    const valid: AgentContribution[] = []
    for (const entry of parsed) {
      if (!entry || typeof entry !== "object") {
        return { summary: raw, contributions: [] }
      }
      const rec = entry as Record<string, unknown>
      if (
        typeof rec.id !== "string" ||
        !rec.id.trim() ||
        typeof rec.name !== "string" ||
        !rec.name.trim() ||
        typeof rec.role !== "string" ||
        typeof rec.answer !== "string" ||
        !rec.answer.trim()
      ) {
        return { summary: raw, contributions: [] }
      }
      valid.push({
        id: rec.id,
        name: rec.name,
        role: rec.role,
        answer: rec.answer,
      })
    }
    const summary = raw.slice(0, start).replace(/\n+$/, "")
    return { summary, contributions: valid }
  } catch {
    return { summary: raw, contributions: [] }
  }
}

export function formatMultiAgentForContext(raw: string, assistantName = "Assistant"): string {
  const { summary, contributions } = decodeMultiAgentAnswer(raw)
  if (contributions.length === 0) return summary
  const sections = contributions.map((c) =>
    `[${c.name}${c.role ? ` (${c.role})` : ""}]: ${c.answer}`,
  )
  if (summary.trim()) {
    sections.push(`[${assistantName}]: ${summary.trim()}`)
  }
  return sections.join("\n\n")
}

export function formatMultiAgentForCopy(raw: string, assistantName = "Ikigai"): string {
  const { summary, contributions } = decodeMultiAgentAnswer(raw)
  if (contributions.length === 0) return summary
  const sections = contributions.map((c) => `${c.name}${c.role ? ` (${c.role})` : ""}:\n${c.answer}`)
  if (summary.trim()) {
    sections.push(`${assistantName}:\n${summary.trim()}`)
  }
  return sections.join("\n\n")
}

/** Short single-line preview for reply quotes; never leaks raw envelope markers. */
export function formatMultiAgentForPreview(raw: string, maxLen = 100): string {
  const { summary, contributions } = decodeMultiAgentAnswer(raw)
  const text = summary.trim()
    ? summary.trim()
    : contributions.map((c) => `[${c.name}]: ${c.answer}`).join(" ")
  if (maxLen <= 0) return ""
  return text.length <= maxLen ? text : text.slice(0, maxLen)
}
