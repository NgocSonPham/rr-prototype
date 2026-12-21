// Text helpers for the website-agent reply path: accent-free search, language
// cues and sentence splitting. Shared by the server and the SSE stream.

const DROPPED = new Set([
  // English function words.
  "a", "an", "and", "any", "are", "as", "at", "be", "been", "but", "by", "can", "could", "did",
  "do", "does", "for", "from", "get", "had", "has", "have", "how", "i", "if", "in", "is", "it",
  "its", "me", "my", "no", "not", "of", "on", "or", "our", "should", "so", "than", "that", "the",
  "their", "them", "then", "there", "these", "they", "this", "to", "was", "we", "were", "what",
  "when", "where", "which", "who", "will", "with", "would", "yes", "you", "your",
  // Vietnamese function words (accent-free forms after unaccent()).
  "anh", "bao", "cac", "cho", "chi", "co", "cua", "da", "duoc", "em", "gi", "khong", "la", "minh",
  "mot", "nay", "nhung", "nhu", "thi", "toi", "va", "voi", "vay", "a",
])

/** Lowercase, strip diacritics (Vietnamese included) and turn punctuation into spaces. */
export function unaccent(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[đĐ]/g, (d) => (d === "Đ" ? "D" : "d"))
    .toLowerCase()
}

/** Accent-free words, punctuation removed, one per entry. */
export function words(value: string): string[] {
  return unaccent(value)
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean)
}

/** Meaningful search terms: accent-free, deduplicated, function words dropped. */
export function queryTerms(value: string, minLength = 2): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const word of words(value)) {
    if (word.length < minLength || DROPPED.has(word) || seen.has(word)) continue
    seen.add(word)
    out.push(word)
  }
  return out
}

export type ReplyLanguage = "en" | "vi" | null

const ACKNOWLEDGMENT = /^(?:h+a+(?:h+a+)*|(?:he)+h?|lol|lmao|ok(?:ay)?|k|yep|yeah|yes|no|nope|sure|cool|great|nice|got it|sounds good|i see|understood|thanks?(?: you)?(?: so much)?|thank you|cam on(?: ban)?|da|vang|u|uh|hmm+|uh huh|oh|ah|wow|roi|duoc|hieu roi|minh hieu roi|da hieu|ok roi)(?: (?:a|nhe|thanks|thank you|cam on|ok|okay))?$/
const VIETNAMESE_MARKS = /[ăđơưạảấầẩẫậắằẳẵặẹẻẽếềểễệỉĩịọỏõốồổỗộớờởỡợụủũứừửữựỵỷỹ]/iu
const VIETNAMESE_PHRASES = /\b(?:y (?:toi|minh) la|bao nhieu|khi nao|o dau|the nao|tai sao|la gi|cho (?:toi|minh|ban)|toi (?:muon|can|co)|sach (?:nay|noi|dien tu|danh cho)|gia (?:sach|ebook|niem yet)|tac gia|phat hanh|ra mat|dang ky|danh sach cho|ho tro|doi tra|hoan tien|mua o|khong (?:co|biet|the|duoc)|duoc khong|thi sao|vui long|ung ho|dong gop|chu de|tre em|tra loi|tieng (?:viet|anh))\b/
const ENGLISH_WORDS = /\b(?:the|a|an|is|are|was|in|on|to|for|and|or|of|it|its|this|that|i|you|your|please|what|when|where|which|how|who|can|could|would|does|do|tell|give|share|price|launch|cost|shipping|support|waitlist|authors?)\b/g
const SHARED_BOOK_TERMS = /\b(?:books?|e[\s\p{Pd}]*books?|audio[\s\p{Pd}]*books?|paperbacks?|hardbacks?|hardcovers?|print|samples?|pdfs?|epubs?|isbn|mobi|email|links?)\b/giu
const SHORT_ACRONYM = /^[A-Z]{2,5}$/
const VIETNAMESE_CHOICE = /^(?:có|không)(?: ạ| nhé)?[.!?]*$/iu

function languageProse(text: string): string {
  return text.replace(/https?:\/\/\S+|\S+@\S+/gi, "").normalize("NFC")
}

export function isNeutralTurn(text: string): boolean {
  const normalized = words(text).join(" ")
  return normalized === "" || ACKNOWLEDGMENT.test(normalized)
}

// Short Vietnamese questions can have no distinctive Vietnamese marks.
// Match the whole utterance so a new subject still starts its own search.
export const VIETNAMESE_CLARIFICATION = /^(?:(?:y |nghia )?la sao|nghia la gi|noi ro hon|gi|sao|the nao)(?: vay| nhe| a)?$/

export function isVietnameseChoice(text: string): boolean {
  return VIETNAMESE_CHOICE.test(text.trim().normalize("NFC"))
}

const EMAIL_ADDRESS = /[\w.!#$%&'*+/=?^`{|}~-]+@[\w.-]+\.[a-z]{2,}/gi

export function emailAddresses(text: string): string[] {
  return [...new Set(text.match(EMAIL_ADDRESS)?.map((address) => address.toLowerCase()) ?? [])]
}

export function redactEmailAddresses(text: string): string {
  return text.replace(EMAIL_ADDRESS, "[email removed]")
}

/** Recognize clear English and Vietnamese cues, leaving other languages to the model. */
// "The Ten Commandments for the AI Age" inside a Vietnamese question is a title, not English prose.
const TITLE_RUN = /\b\p{Lu}[\p{L}\p{N}'’]*(?:\s+(?:(?:for|the|of|and|in|to|a|an|on|at)\s+)*\p{Lu}[\p{L}\p{N}'’]*)+/gu

export function detectLanguage(text: string): ReplyLanguage {
  const prose = languageProse(text)
  const normalized = words(prose).join(" ")
  const vietnamese = (prose.match(/\p{L}+/gu) ?? []).filter((word) => VIETNAMESE_MARKS.test(word)).length
  // A question with Vietnamese or Chinese prose has its English titles set aside.
  const english = [...words(vietnamese > 0 || /\p{Script=Han}/u.test(prose) ? prose.replace(TITLE_RUN, " ") : prose).join(" ").matchAll(ENGLISH_WORDS)].length
  // Several Vietnamese words outweigh English words in titles or mixed prose.
  if (VIETNAMESE_CLARIFICATION.test(normalized) || VIETNAMESE_PHRASES.test(normalized) || (vietnamese > 0 && (english < 2 || (vietnamese >= 3 && vietnamese >= english)))) return "vi"
  return english > 0 ? "en" : null
}

// Only a standalone request refers to an earlier answer. A product,
// edition or other subject in the same message needs its own retrieval.
export function translationTarget(question: string) {
  const line = words(question).join(" ")
  const zh = /^(?:请)?用(中文|汉语|英文|英语|越南语)(?:回答|回复|再说一次|再说一遍|重复一遍|回答上一个问题)$/.exec(line)
  const instruction = line.replace(/^(?:please|vui long|hay|lam on) /, "")
    .replace(/ (?:nhe|giup minh|please|voi|di)$/, "")
    .replace(/^(?:tra loi|noi|dich|nhac|viet|reply|answer|respond|response|repeat|restate|say|translate|write)(?: lai| again)? /, "")
    .replace(/^(?:(?:cau hoi|cau tra loi|phan tra loi|(?:the |your )?(?:previous |last )?(?:response|answer|question)|it|that|dieu do|cau do)(?: truoc| tren| do| vua roi)? ){1,2}(?:again )?/, "")
  const request = /^(?:(?:bang|in|into) (?:tieng )?|tieng )(trung(?: quoc)?|hoa|anh|viet(?: nam)?|chinese|english|vietnamese)$/.exec(instruction)
  const target = zh?.[1] ?? request?.[1]
  if (!target) return null
  if (/^(?:英文|英语|anh|english)$/.test(target)) return "en"
  if (/^(?:越南语|viet nam|viet|vietnamese)$/.test(target)) return "vi"
  return "zh"
}

function requestedLanguage(text: string): ReplyLanguage {
  const normalized = words(text).join(" ")
  const request = /\b(?:reply|respond|answer|speak|write)(?: [a-z]+){0,2} in (english|vietnamese)\b|\b(?:tra loi|noi|viet)(?: [a-z]+){0,2} (?:bang )?tieng (anh|viet)\b/.exec(normalized)
  if (!request) return null
  return request[1] === "english" || request[2] === "anh" ? "en" : "vi"
}

/** Undefined inherits the prior language; null leaves a substantive turn to the model. */
function visitorLanguage(text: string): ReplyLanguage | undefined {
  const prose = languageProse(text)
  if (isVietnameseChoice(prose)) return "vi"
  if (isNeutralTurn(prose)) return undefined

  const target = translationTarget(prose)
  if (target) return target === "zh" ? null : target
  const language = requestedLanguage(prose) ?? detectLanguage(prose)
  if (language) return language

  const remainder = prose.replace(SHARED_BOOK_TERMS, " ")
  const tokens = remainder.match(/\p{L}+/gu) ?? []
  if (tokens.length === 0 || (tokens.length === 1 && SHORT_ACRONYM.test(tokens[0])) || isNeutralTurn(remainder)) return undefined
  return null
}

export function replyLanguage(question: string, history: readonly { sender: string; body: string }[]): ReplyLanguage {
  const current = visitorLanguage(question)
  if (current !== undefined) return current

  for (let index = history.length - 1; index >= 0; index -= 1) {
    const turn = history[index]
    if (turn.sender !== "visitor") continue
    const earlier = visitorLanguage(turn.body)
    if (earlier !== undefined) return earlier
  }
  return "en"
}

/**
 * Split a checked reply into sentences for SSE deltas. A dot only ends a
 * sentence when whitespace follows, so "workoptional.ai/book" stays whole.
 * The frames are cosmetic: the final event carries the whole text.
 */
export function splitSentences(text: string): string[] {
  return text
    .replace(/\r\n/g, "\n")
    .split(/\n+/)
    .flatMap((line) => line.split(/(?<=[.!?])\s+/))
    .map((sentence) => sentence.trim())
    .filter(Boolean)
}

/** True when a normalized haystack contains `term` whole or as a prefix (ship → shipping). */
export function matchesTerm(haystack: readonly string[], term: string): boolean {
  return haystack.some((word) => {
    if (word === term) return true
    if (term.length < 4) return false
    // Normal words may extend the term; only a word of 4+ letters may shorten it
    // (otherwise "about" would match a field that merely contains "a").
    return word.startsWith(term) || (word.length >= 4 && term.startsWith(word))
  })
}
