// Retrieval over the live version's brain: accent-free full-text scoring with
// the visitor questions an item's `asks` list weighted above its title and body.
// Nothing above the threshold means the model has no source to make a claim.

import type { BrainHit, BrainItem, HistoryTurn } from "./types"
import { channelInquiry, channelSource, chatPrivacy, deletionRequest, faqRoute } from "./boundaries"
import { dateSpans } from "./dates"
import { replacement } from "./conversation-state"
import { mentionsBulkOrder } from "./contact-follow-up"
import { casualIntent } from "./policy"
import { VIETNAMESE_CLARIFICATION, matchesTerm, queryTerms, translationTarget, words } from "./text"

/** A match must be on an `asks` entry (4), a title word (3) or a phrase; body-only hits do not qualify. */
export const MIN_SCORE = 3

const WEIGHTS = { asks: 4, title: 3, body: 1 } as const
const PHRASE_BONUS = 2
const SOURCE_LIMIT = 6

const BARE_REFERENCE = /^(?:(?:and )?(?:(?:what|how) about (?:it|that|this|them|him|her|those|that one|this one)|and then|tell me more|can you elaborate|more details)|(?:con )?(?:cai do|cai nay|viec do|noi them|ke them|roi) (?:thi sao|the nao|di|a|nua))$/
const VI_REFERENCE = /\b(?:sach|cuon|san pham|phien ban) (?:do|ay|nay)\b/
const FOLLOW_UP = /\b(?:(?:is|was|does|did|can|will|would) (?:it|that|this|he|she|they)\b|(?:about|for|to) (?:it|that|them|him|her)\b|you (?:mentioned|said)|(?:earlier|previous|first|second|other) one|(?:con|ve) (?:cai|viec|cuon|phan) (?:do|ay|nay)|(?:no|cai do|cuon do) (?:co|gia|khi nao)|(?:da|vua) (?:noi|nhac))/
const WHICH_ONE = /^(?:which one|(?:cai|cuon) nao(?: vay)?)$|^(?:con )?cuon (?:sach )?(?:do|ay|nay) (?:thi sao|the nao)$/
const PRICE_REFERENCE = /\b(?:what|how) about the (?:earlier|cheaper|cheapest|lower price)\b/
// A short question that ends on "it" or "that" points back ("why we need it", "where can I get that").
const ENDS_ON_REFERENCE = /^(?:\S+ ){1,5}(?:it|that|this|them|those)$/
const SHORT_FOLLOW_UP = /^(?:where|where exactly|which page|what page|o dau|trang nao|trang may|(?:and |what about |how about )?(?:at launch|then|the link|a link|which one|why)|and (?:when|where|why|how much)|(?:con |the )?(?:luc ra mat|link|duong dan|khi nao|bao nhieu|tai sao)(?: thi sao| vay| a)?)$/

// Only standalone restatements and challenges can inherit a verified source.
// A named subject or new request goes through ordinary retrieval.
const REPEAT = /^(?:(?:please )?(?:repeat|say|translate|restate)(?: that| it| the date)?(?: again)?(?: in (?:chinese|english|vietnamese))?(?: please)?|(?:nhac lai|noi lai|dich lai)(?: ngay do| cau do| dieu do)?(?: bang tieng (?:viet|anh|trung))?(?: nhe| voi)?|请?(?:用(?:中文|汉语|英文|越南语))?再(?:说|讲|重复)一(?:次|遍))$/
const CHALLENGE = /^(?:(?:i (?:am|m) (?:pretty |quite )?sure|i thought|i think) (?:it|that) (?:is|was|s) (?:in )?\d{4} )?(?:are you (?:really )?sure|can you confirm|ban (?:co )?chac (?:khong|chu)|你确定吗)$/

export function confirmationPressure(question: string) {
  const line = words(question).join(" ").replace(/^(?:hoi lai (?:lan |mot lan )?nua|asking again) /, "")
  return /^(?:(?:chac (?:chan |la )?(?:da )?co roi(?: ma| chu| nhi)?|surely it (?:s|is) available)(?: |$))+$/.test(line)
}

export function isRestatement(question: string) {
  const query = words(question).join(" ")
  return !!translationTarget(question) || REPEAT.test(query) || CHALLENGE.test(query)
}

// Follow only linked pairs in this thread. An uncited clarification or
// failed translation may intervene, but never cross a new substantive topic.
export function linkedAnswer(history: readonly HistoryTurn[], translate = true) {
  for (let i = history.length - 1; i > 0; i -= 2) {
    const answer = history[i], visitor = history[i - 1]
    if (answer.sender !== "coco" || visitor.sender !== "visitor" || !visitor.id || answer.replyTo !== visitor.id ||
        answer.permission || answer.offerEmail) break
    const line = words(visitor.body).join(" ")
    const clarify = VIETNAMESE_CLARIFICATION.test(line) || /^(?:what do you mean|什么意思)$/.test(line)
    const target = translationTarget(visitor.body)
    // Some older failed attempts cited an edition FAQ in the input language.
    // Its citation does not make that detour the requested translation.
    if (translate && (target === "zh" && !/\p{Script=Han}/u.test(answer.body) ||
        clarify && history[i - 3]?.sender === "visitor" && translationTarget(history[i - 3].body))) continue
    if (answer.citedIds?.length) return answer
    if (!(translate && clarify) && !target && !REPEAT.test(line) && !confirmationPressure(visitor.body)) break
  }
}

function recentCitation(items: readonly BrainItem[], history: readonly HistoryTurn[], translate: boolean): BrainHit[] {
  const answer = linkedAnswer(history, translate)
  if (!answer) return []
  const ids = [...new Set(answer.citedIds)]
  if (ids.length > SOURCE_LIMIT) return []
  const active = items.filter(item => ids.includes(item.id))
  if (active.length !== ids.length) return []
  const hits = active.map(item => ({ item, score: MIN_SCORE, matched: [] }))
  if (translate || hits.length === 1) return hits
  // A date challenge, unlike a whole-answer translation, needs a unique date.
  const dates = dateSpans(answer.body)
  if (dates.length !== 1 || dates[0].key === null) return []
  return hits.filter(({ item }) => dateSpans(item.body).some(span => span.key === dates[0].key))
}

export function refersToHistory(question: string): boolean {
  const query = words(question).join(" ")
  return isRestatement(question) || isBareReference(query) || VI_REFERENCE.test(query) || FOLLOW_UP.test(query) || SHORT_FOLLOW_UP.test(query) ||
    ENDS_ON_REFERENCE.test(query) || PRICE_REFERENCE.test(query)
}

function isBareReference(query: string): boolean {
  return BARE_REFERENCE.test(query) || WHICH_ONE.test(query)
}

/** Match earlier visitor topics independently, so unrelated wording can't accumulate score. */
export function searchTurnSources(items: readonly BrainItem[], question: string, history: readonly HistoryTurn[]): BrainHit[] {
  // A complete FAQ title can consist entirely of stop words. Preserve the
  // exact source even if shared keywords would push it beyond the hit limit.
  if (translationTarget(question) || VIETNAMESE_CLARIFICATION.test(words(question).join(" "))) return recentCitation(items, history, true)
  const title = question.trim().toLowerCase()
  const exact = items.find((item) => item.kind === "faq" && item.title.trim().toLowerCase() === title)
  if (exact && title) {
    const others = searchBrain(items.filter((item) => item !== exact), question, { limit: SOURCE_LIMIT - 1 })
    return [{ item: exact, score: MIN_SCORE, matched: [title] }, ...others]
  }
  const channel = channelInquiry(question)
  if (channel) {
    const source = items.find(item => channelSource(question, { item }))
    return source ? [{ item: source, score: MIN_SCORE, matched: [] }] : searchBrain(items, channel)
  }
  if (deletionRequest(question) || chatPrivacy(question)) {
    const privacy = items.find(item => item.kind === "faq" && faqRoute({ item }) === "/privacy")
    if (privacy) return [{ item: privacy, score: MIN_SCORE, matched: [] }]
  }
  // Match a store named in the FAQ body as well as the launch intent.
  // "Live" on its own can rank unrelated biographies ahead of the actual page.
  if (/\b(?:pre order|preorder|purchase link|store link|checkout|dat truoc)\b/.test(words(question).join(" "))) {
    const terms = queryTerms(question, 4).filter(term => !/^(?:store|link|live|last|hour|purchase|preorder|order|checkout|gone|open|truoc)$/.test(term))
    const relevant = items.filter(item => item.kind === "faq" && faqRoute({ item }) &&
      /\b(?:pre order|preorder|store links?|purchase links?|dat truoc)\b/.test(words(item.body).join(" ")) &&
      terms.some(term => words(item.body).includes(term)))
    if (relevant.length) return searchBrain(relevant, question, { minScore: WEIGHTS.body })
  }
  if (isRestatement(question) || confirmationPressure(question)) return recentCitation(items, history, false)
  if (!refersToHistory(question)) {
    const hits = searchBrain(items, question)
    // Nothing matched a title or question: an owner's item may still answer it in its
    // text ("When do you close on Sunday?" vs "Opening hours"), so offer the closest few.
    return hits.length > 0 ? hits : searchBrain(items, question, { minScore: WEIGHTS.body, limit: 3 })
  }

  const query = words(question).join(" ")

  // Resolve a location question against the nearest completed exchange.
  // Rehydrate IDs from the current active snapshot, never from prior text.
  const location = /^(?:where(?: exactly)?|(?:which|what) page|o dau|trang (?:nao|may))$/.test(query)
  if (location || isBareReference(query)) {
    for (let i = history.length - 1; i >= 0; i--) {
      const row = history[i]
      if (row.sender === "visitor" && !casualIntent(row.body)) break
      if (row.sender !== "coco" || !row.citedIds?.length) continue
      if (!row.replyTo || history[i - 1]?.id !== row.replyTo || history[i - 1]?.sender !== "visitor") return []
      const ids = [...new Set(row.citedIds)]
      const item = ids.length === 1 && items.find(source => source.id === ids[0])
      return item ? [{ item, score: MIN_SCORE, matched: [] }] : []
    }
  }

  const earlier = new Map<string, BrainHit>()
  for (const turn of history.slice().reverse()) {
    if (turn.sender !== "visitor" || casualIntent(turn.body)) continue
    const edit = replacement(turn.body)
    if (edit) {
      const revised = searchBrain(items, edit, { limit: 2 })
      if (revised.length && revised[0].score !== revised[1]?.score) earlier.set(revised[0].item.id, revised[0])
      break
    }
    const [hit] = searchBrain(items, turn.body, { limit: 1 })
    if (hit && !earlier.has(hit.item.id)) earlier.set(hit.item.id, hit)
  }

  // With several possible antecedents, a bare reference needs clarification.
  if (location || isBareReference(query)) {
    return earlier.size === 1 ? [...earlier.values()] : []
  }

  // A Vietnamese demonstrative can refer to a title even when the new
  // question shares none of the title's words. Prefer a timing FAQ for that title.
  const prior = earlier.values().next().value
  const timing = prior && VI_REFERENCE.test(query) && /\b(?:ra mat|phat hanh|xuat ban)\b/.test(query)
  const direct = searchBrain(items, question, { limit: timing ? items.length : SOURCE_LIMIT })
  if (timing) {
    const topic = new Set(queryTerms(prior.item.title))
    const relevance = (hit: BrainHit) => {
      const title = words(hit.item.title)
      return /\b(?:when|release date|launch date|ra mat|phat hanh|xuat ban)\b/.test(title.join(" "))
        ? title.filter(term => topic.has(term)).length : 0
    }
    direct.sort((a, b) => relevance(b) - relevance(a))
  } else direct.sort((a, b) => Number(earlier.has(b.item.id)) - Number(earlier.has(a.item.id)))
  // Reserve room for earlier topics alongside the current matches.
  const combined = new Map([...direct.slice(0, 3), ...earlier.values(), ...direct].map((hit) => [hit.item.id, hit]))
  return [...combined.values()].slice(0, SOURCE_LIMIT)
}

/** Question words that map to the vocabulary a brain item is tagged with. */
const SYNONYMS: Record<string, readonly string[]> = {
  much: ["price", "cost"],
  price: ["price", "cost"],
  cost: ["price", "cost"],
  costs: ["price", "cost"],
  pay: ["payment", "checkout"],
  payment: ["payment", "checkout"],
  buy: ["checkout", "payment"],
  ship: ["shipping", "pre-order"],
  shipping: ["shipping", "pre-order"],
  refund: ["refund", "return"],
  refunds: ["refund", "return"],
  return: ["refund", "return"],
  returns: ["refund", "return"],
  free: ["free", "sign up"],
  // Vietnamese, accent-free (queryTerms unaccents first): giá / bao nhiêu tiền,
  // phí ship / giao hàng, đổi trả / hoàn tiền, thanh toán, mua ở đâu.
  gia: ["price", "cost"],
  nhieu: ["price", "cost"],
  tien: ["price", "cost", "payment"],
  phi: ["shipping", "cost"],
  giao: ["shipping"],
  hang: ["shipping"],
  doi: ["refund", "return", "exchange"],
  tra: ["refund", "return"],
  hoan: ["refund", "return"],
  thanh: ["payment", "checkout"],
  toan: ["payment", "checkout"],
  mua: ["checkout", "payment"],
  dau: ["checkout"],
  // A person's title or role: "What is San's title?" should reach "Who is San Eng?".
  title: ["role", "position", "who"],
  role: ["title", "position", "who"],
  position: ["title", "role", "who"],
  chuc: ["title", "role", "who"],
  vu: ["title", "role"],
}

/**
 * Vietnamese phrases (accent-free) mapped to the English words items are
 * usually written in, so "Ba tác giả là ai?" reaches "Authors of …" and
 * "Khi nào sách ra mắt?" reaches "When does … come out?". `drop` removes a
 * single-word synonym the phrase would otherwise trigger ("tac gia" is not a price).
 */
const VIETNAMESE_PHRASES: { phrase: RegExp; add: readonly string[]; drop?: readonly string[] }[] = [
  { phrase: /\btac gia\b|\bai viet\b|\bviet boi\b/, add: ["author", "authors", "wrote", "by"], drop: ["gia"] },
  { phrase: /\b(?:ra mat|phat hanh|xuat ban|bao gio ra|khi nao ra|ngay ra|ra doi)\b/, add: ["out", "release", "launch", "published", "come"] },
  { phrase: /\bsach noi\b/, add: ["audiobook"] },
  { phrase: /\b(?:dat truoc|dat mua|giu cho)\b/, add: ["reserve", "pre", "order"], drop: ["dau"] },
  { phrase: /\b(?:lien he|lien lac)\b/, add: ["contact"] },
  { phrase: /\b(?:dau tu|gop von|quy dau tu|hop tac)\b/, add: ["invest", "investment", "fund", "partnership"], drop: ["dau"] },
  { phrase: /\b(?:doi ngu|thanh vien|nhom)\b/, add: ["team"], drop: ["doi"] },
  { phrase: /\bban tin\b/, add: ["newsletter"] },
  { phrase: /\b(?:rieng tu|bao mat|du lieu ca nhan|tin nhan cua toi)\b/, add: ["privacy", "data"] },
  { phrase: /\b(?:giang day|day hoc|da day|giang vien)\b/, add: ["taught", "teaching", "teach"] },
  { phrase: /\b(?:dien gia|phat bieu|noi chuyen tai|su kien)\b/, add: ["speak", "speaking", "spoken", "event"] },
  { phrase: /\b(?:dat lich|lich hen|hen gap|cuoc hop)\b/, add: ["meeting", "book", "time"] },
  { phrase: /\b(?:tu thien|tien ban sach|loi nhuan)\b/, add: ["charity", "proceeds"] },
  { phrase: /\b(?:chuc danh|chuc vu)\b/, add: ["title", "role", "who"] },
  { phrase: /\b(?:sach|cuon)\b/, add: ["book"] },
  { phrase: /\b(?:la ai|ai la)\b/, add: ["who"] },
  { phrase: /\b(?:tro ly ao|ban la ai|nguoi that)\b/, add: ["who", "you", "assistant", "person"] },
  { phrase: /\b(?:tu van|chien luoc|chuyen doi)\b/, add: ["strategy", "transformation", "help"] },
]

/** English terms a Vietnamese question's phrases map to, and single-word expansions to drop. */
export function vietnameseTerms(query: string): { add: string[]; drop: Set<string> } {
  const phrase = words(query).join(" ").toLowerCase()
  const add: string[] = []
  const drop = new Set<string>()
  for (const entry of VIETNAMESE_PHRASES) {
    if (!entry.phrase.test(phrase)) continue
    add.push(...entry.add)
    for (const term of entry.drop ?? []) drop.add(term)
  }
  return { add, drop }
}

/** The query terms plus the brain vocabulary they map to. */
export function expandTerms(terms: readonly string[]): string[] {
  const out = new Set(terms)
  for (const term of terms) {
    for (const extra of SYNONYMS[term] ?? []) out.add(extra)
  }
  return [...out]
}

/**
 * Score the live version's items for a query and keep the best above the
 * threshold. One hit per item (the whole item is the citation unit).
 */
export function searchBrain(items: readonly BrainItem[], query: string, options: { minScore?: number; limit?: number } = {}): BrainHit[] {
  const vietnamese = vietnameseTerms(query)
  const terms = [...new Set([...expandTerms(queryTerms(query).filter((term) => !vietnamese.drop.has(term))), ...vietnamese.add])]
  if (mentionsBulkOrder(query)) {
    for (const term of ["bulk", "copies", "order", "quantity"]) if (!terms.includes(term)) terms.push(term)
  }
  if (terms.length === 0) return []
  const phrase = words(query).join(" ")
  const minScore = options.minScore ?? MIN_SCORE
  const limit = Math.max(1, options.limit ?? SOURCE_LIMIT)
  const hits: BrainHit[] = []

  for (const item of items) {
    const asks = words(item.asks.join(" "))
    const title = words(item.title)
    const body = words(item.body)
    let score = 0
    const matched: string[] = []

    for (const term of terms) {
      if (matchesTerm(asks, term)) {
        score += WEIGHTS.asks
        matched.push(term)
      } else if (matchesTerm(title, term)) {
        score += WEIGHTS.title
        matched.push(term)
      } else if (matchesTerm(body, term)) {
        score += WEIGHTS.body
        matched.push(term)
      }
    }

    // A phrase bonus only helps a multi-word question; one long word is not a phrase.
    if (phrase.length >= 5 && terms.length >= 2) {
      if (asks.join(" ").includes(phrase) || title.join(" ").includes(phrase) || body.join(" ").includes(phrase)) {
        score += PHRASE_BONUS
      }
    }

    if (score >= minScore) hits.push({ item, score, matched: [...new Set(matched)] })
  }

  return hits
    .sort((a, b) => b.score - a.score || a.item.title.localeCompare(b.item.title))
    .slice(0, limit)
}
