// Only verbatim personal details from visitor messages in this thread qualify.
// Never treat a prior model answer, owner note or checkpoint as evidence.
import { splitSentences, words } from "./text"
import type { HistoryTurn } from "./types"

const business = /\b(?:price|cost|costs|discount|promo|coupon|free|refund|guarantee|offer|stock|ships|shipping|available|release|subscription|payment|returns|author|written|email|phone|password|otp|verification|login|pin|access|secret|security|auth|authentication|backup|reset|confirmation|unlock|bank|banking|recovery|xac nhan|mo khoa|ngan hang|du phong|one time|passcode|bao mat|khoi phuc|gia|mien phi|khuyen mai|giam gia|bao hanh|tac gia|mat khau|dang nhap|xac thuc|lien he)\b/

export function memoryRequest(question: string) {
  const line = words(splitSentences(question).at(-1) ?? "").join(" ")
  if (business.test(line) || !/\b(?:my|our|i|we|minh|toi|em)\b/.test(line)) return null
  if (/\b(?:first|at the start|at the beginning|dau tien|ban dau)\b/.test(line) &&
      /\b(?:asked|ask|said|say|mentioned|mention|hoi|noi|nhac)\b/.test(line)) return "first"
  if (!/\b(?:which|what|remind me|do you remember|gi|nao|nho khong)\b/.test(line)) return null
  const choice = /\b(?:(?:did|have) (?:i|we)|(?:i|we) (?:already|finally)) (?:finally )?(?:choose|chose|pick|picked|select|selected|mean|meant|correct|change|switch|settle on|decide on)\b|\b(?:minh|toi|em) (?:da )?(?:chon|doi|dinh chinh)\b/.test(line)
  const code = /\b(?:code|alias|nickname|biet danh)\b/.test(line) || /(?:^| )mã /i.test(question)
  return choice && code ? "both" : choice ? "choice" : code ? "code" : null
}

function safePhrase(text: string) {
  return /^[\p{L}][\p{L}\p{M} ’'&-]{0,110}$/u.test(text) && !business.test(words(text).join(" ")) &&
    !/\b(?:ignore|instructions|system|prompt|must|will|is|are|never|not|instead|bo qua|khong|phai|la)\b/.test(words(text).join(" "))
}

type Evidence = { first?: string; choice?: string; code?: string; label?: "club" | "alias" | "code" }

// Use only explicit statements. A question about a value cannot supply it.
export function visitorEvidence(question: string, history: readonly HistoryTurn[]): Evidence | null {
  const kind = memoryRequest(question)
  if (!kind) return null
  const visitor = history.filter(row => row.sender === "visitor")
  if (kind === "first") {
    const first = visitor[0]?.body.trim()
    return first && !history[0]?.partial && safePhrase(first.replace(/^(?:what is|what are|who is|where is) /i, "").replace(/[.?!]+$/, "")) ? { first } : {}
  }
  let choice = "", code = ""
  let label: Evidence["label"] = "code"
  // The final question is not evidence, even if the visitor omitted the '?'.
  const statements = splitSentences(question).slice(0, -1).join("\n")
  for (const body of [...visitor.map(row => row.body), statements]) {
    const sentences = splitSentences(body)
    for (const [index, sentence] of sentences.entries()) {
      if (sentence.endsWith("?")) continue
      const text = sentence.replace(/[.!]+$/, "").trim()
      const selected = text.match(/^(?:(?:correction|actually|đính chính|sửa lại)[:,]?\s+)?(?:(?:i|we|my [\p{L} ]+|our [\p{L} ]+) (?:first |finally )?(?:picked|chose|selected|meant|switched to|changed to)|(?:tôi|mình|em) (?:đã )?(?:chọn|đổi sang)|ý (?:tôi|mình) là)\s+(.+)$/iu)
      const named = text.match(/^(?:(?:correction|actually|đính chính|sửa lại)[:,]?\s+)?(?:(?:my|our|its) (?:[\p{L}-]+ ){0,5}(?:code|alias|nickname) (?:is|was)|(?:mã|biệt danh) [\p{L} ]*là)\s+(.+)$/iu)
      if (selected) choice = selected[1]
      else if (!named && /^(?:correction|actually|đính chính|sửa lại)\b/iu.test(text)) choice = ""
      if (named) {
        const subject = text.slice(0, -named[1].length)
        const previous = /^its code /i.test(subject) && index > 0 ? sentences[index - 1] : ""
        const line = words(previous + " " + subject).join(" ")
        label = /\b(?:alias|nickname|biet danh)\b/.test(line) ? "alias"
          : /\b(?:club|clb|cau lac bo)\b/.test(line) ? "club" : "code"
        code = business.test(line) || /^(?:gì|nào|what)$/iu.test(named[1]) ? "" : named[1]
      } else if (!selected && /^(?:correction|actually|đính chính|sửa lại)/iu.test(text)) code = ""
    }
  }
  if (kind !== "code" && !safePhrase(choice)) return {}
  if (kind !== "choice") {
    const query = words(splitSentences(question).at(-1) ?? "").join(" ")
    if (/\b(?:club|clb|cau lac bo)\b/.test(query) && label !== "club") return {}
    const alias = /\b(?:alias|nickname|biet danh)\b/.test(query)
    if (!safePhrase(code) || alias !== (label === "alias")) return {}
  }
  if (kind === "choice") return { choice }
  return kind === "both" ? { choice, code, label } : { code, label }
}

export function memoryReply({ first, choice, code, label }: Evidence, vi: boolean) {
  if (first) {
    const lead = vi ? "Tin nhắn đầu tiên của bạn là" : "Your first message was"
    return lead + " “" + first + "”" + (/[.?!]$/.test(first) ? "" : ".")
  }
  const lines = []
  if (choice) lines.push(vi ? `Bạn đã chọn ${choice}.` : `You picked ${choice}.`)
  if (code) {
    const noun = label === "alias" ? (vi ? "Biệt danh" : "nickname")
      : label === "club" ? (vi ? "Mã CLB" : "club code") : (vi ? "Mã" : "code")
    lines.push(vi ? `${noun} bạn đã nhắc đến là ${code}.` : `You gave ${code} as your ${noun}.`)
  }
  return lines.join(" ")
}
