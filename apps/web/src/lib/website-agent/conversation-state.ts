import { words } from "./text"
import type { HistoryTurn } from "./types"

const EDIT = /\b(?:actually|correction|i meant|i mean|instead|dinh chinh|y (?:toi|minh) la|nham|sua lai)\b/

export function correction(body: string) {
  return EDIT.test(words(body).join(" "))
}

// Match the replacement independently. A repeated old name must not outweigh
// the corrected name late in a long message.
export function replacement(body: string) {
  const parts = words(body).join(" ").split(EDIT)
  return parts.length > 1 ? parts.at(-1)?.trim() : undefined
}

export function pendingKind(text: string) {
  if (!text.includes("?")) return null
  const line = words(text).join(" ")
  return /\b(?:or|hay|hoac)\b/.test(line) ? "choice"
    : /\b(?:page|source|origin|trang|nguon)\b/.test(line) ? "source" : "clarification"
}

// Project the immediately preceding event pair from committed rows on
// every turn. A newer visitor or operator event clears the pending question.
export function pendingQuestion(history: readonly HistoryTurn[]) {
  const reply = history.at(-1)
  const visitor = history.at(-2)
  if (reply?.sender !== "coco") return null
  const linked = visitor?.sender === "visitor" && visitor.id && reply.replyTo === visitor.id
  const kind = linked && reply.permission && !reply.offerEmail ? "permission" : pendingKind(reply.body)
  return kind ? { kind, id: reply.id, replyTo: linked ? visitor.id : undefined } : null
}
