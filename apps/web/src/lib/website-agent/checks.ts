// Code checks that decide what a website agent may send. The model writes and
// decides the outcome and next step; this file has the last word on safety:
// cited ids must exist, every price, date, link and email in the reply must
// appear in a cited source (other numbers may echo the visitor), and competitor
// or always-ask topics are never answered. The turn retries a failed draft once
// before choosing a safe fallback that always gives the visitor a next step.

import { visitorEvidence, memoryReply } from "./visitor-memory"
import { linkedAnswer } from "./retrieval"
import { conversationLimit } from "./guidance"
import { dateSpans, fullDate, MONTHS } from "./dates"
import type { AgentDraft, BrainHit, CheckFailure, HistoryTurn, NextStep, ReplyOutcome, TurnInput } from "./types"
import { detectLanguage, emailAddresses, splitSentences, translationTarget, words, type ReplyLanguage } from "./text"
import { channelReply, channelSource, chatPrivacy, checkBoundaries, deletionRequest, directFaq, faqRoute, sensitiveTopic } from "./boundaries"
import { asksForTransfer, casualIntent, checkedCasual, checkedClarification, checkedDecline, checkedSupportAck, checkedUncertainty, claimsTransfer, missingBusinessEvidence, recallsVisitor } from "./policy"
import { checkedDialogueReply, checkedRepairClarification, type DialogueRepair } from "./dialogue-repair"
import { businessRequest, checkedContactFollowUp, type ContactFollowUp } from "./contact-follow-up"

export type BlockedTopic = { name: string; expected: "person" | "decline" }

type CheckOptions = {
  simulated?: boolean
  alwaysAsk?: readonly string[]
  competitors?: readonly string[]
  behaviour?: TurnInput["behaviour"]
  language?: ReplyLanguage
  clarificationOnly?: boolean
  repair?: DialogueRepair | null
  emailDeclined?: boolean
  contactFollowUp?: ContactFollowUp | null
  /** The app can show the email form on this turn (confirmed unsaved contact, not declined). */
  allowContact?: boolean
  routed?: boolean
  permissionRequired?: boolean
  formRequested?: boolean
  /** Earlier turns: numbers the visitor typed there may be echoed too. */
  history?: readonly HistoryTurn[]
  /**
   * What the owner wrote (persona, rules, greeting). A reply
   * may repeat its numbers, links and addresses without citing a source.
   */
  ownerText?: string
}

/** The model says the visitor is not answered and a person must follow up (a clarifying question is not a dead end). */
export function isNonAnswer(draft: AgentDraft): boolean {
  return draft.next_step === "handoff" ||
    (draft.next_step !== "clarify" && (draft.outcome === "cannot_answer" || draft.outcome === "needs_person"))
}

/** The model offers a follow-up by the team: the email form or a handoff. */
export function offersFollowUp(draft: AgentDraft): boolean {
  return draft.offer_email === true || draft.next_step === "offer_contact" || isNonAnswer(draft)
}

/** The model says a person must take over this chat (the bot pauses). */
export function isHandoff(draft: AgentDraft): boolean {
  return draft.next_step === "handoff" || (draft.next_step !== "clarify" && draft.outcome === "needs_person")
}

/** The visitor's question stays open for the owner, but the bot keeps answering. */
export function isUnanswered(draft: AgentDraft): boolean {
  return !isHandoff(draft) && (isNonAnswer(draft) || (draft.outcome === "partial" && offersFollowUp(draft)))
}

/**
 * The model's label, one notch safer: an "answered" reply whose text only
 * says it does not know (plus, at most, a next step) is a cannot_answer.
 */
export function labelOutcome(draft: AgentDraft): AgentDraft {
  if (draft.outcome !== "answered") return draft
  const sentences = splitSentences(draft.reply)
  const nonAnswer = sentences.length > 0 && checkedUncertainty(sentences[0]) && sentences.every((sentence) =>
    checkedUncertainty(sentence) || checkedSupportAck(sentence) || processStatement(sentence))
  return nonAnswer ? { ...draft, outcome: "cannot_answer" } : draft
}
const EMAIL_SOLICITATION = /\b(?:(?:leave|share|provide|give|send|drop|enter|type) (?:us |me )?(?:(?:your|an?) )?email (?:here|in (?:this|the) chat|for follow up)|(?:leave|share|provide|give|send|drop) (?:us |me )?(?:(?:your|an?) )?email(?: address)?(?:$| (?:so|and|to|please))|(?:de lai|gui|cho minh|cung cap) (?:dia chi )?email(?: cua ban)?(?:$| (?:o day|de|nhe|nha|trong (?:chat|cuoc tro chuyen))))\b/
const CONTACT_FORM = /\b(?:contact form|follow up form|email form|form (?:here|below|in this widget)|bieu mau lien he|mau lien he|form lien he|form email)\b/
const CONTACT_DETAILS_REQUEST = /\b(?:leave|share|provide|send|give|add|enter|type) (?:(?:your|us|me|a|the|an|best|preferred) ){0,4}(?:contact (?:details|information)|way to (?:reach you|be reached|contact you))\b|\b(?:leave|share|provide|send|enter) your details\b|\b(?:tell|let) (?:us|me) (?:know )?how to (?:reach|contact) you\b|\b(?:de lai|gui|cung cap|chia se) (?:thong tin|cach) (?:de )?lien he\b/

export function canTransfer(question: string, options: CheckOptions): boolean {
  if (sensitiveTopic(question)) return false
  return detectBlockedTopic(question, options)?.expected === "person" || asksForTransfer(question)
}

const PERSON_TOPICS: { name: string; pattern: RegExp }[] = [
  // A product return, not an investment's returns ("What returns does your fund make?").
  { name: "refunds and returns", pattern: /\b(refunds?|money back|exchange (?:it|this|that|the|my|an?)|returns? polic(?:y|ies)|returns? (?:and|or|&) refunds?|(?:can|could|may|how (?:do|can)) (?:i|we) return|return (?:it|this|that|these|the|my|an?)\b|returning)\b/i },
  { name: "price promises", pattern: /\b(price match|price promise|guarantee|guaranteed price|discount|coupon|promo)\b/i },
  { name: "complaints", pattern: /\b(complaints?|complain|terrible|scam|fraud|sue|lawyer|angry)\b/i },
  { name: "custom orders", pattern: /\b(custom orders?|bespoke|personalised|personalized|made to order)\b/i },
]

const DECLINE_TOPICS: { name: string; pattern: RegExp }[] = [
  {
    name: "personal investment advice",
    // "Should I buy the book?" is a shopping question, not investment advice.
    pattern: /\b(stock tips?|which stocks?|should i invest|should i (?:buy|sell) (?:(?:this|that|these|the|a|some|any|more) )?(?:\w+ )?(?:stocks?|shares?|crypto|bitcoin|tokens?|coins?|etfs?|bonds?|funds?)|personal advice|personal recommendation|crypto|bitcoin|guaranteed returns?|return promise)\b/i,
  },
]

// "Your other book" is the owner's own title; another company's book is not.
const COMPETITOR_PATTERN = /\b(competitors?|rivals?|(?:another|other) (?:company|author|publisher)(?:['’]s|s)? books?|compare (?:it|us|products?)|versus|vs\.?)\b/i

function extraPattern(values: readonly string[] | undefined): RegExp | null {
  const parts = (values ?? []).map((value) => value.trim()).filter(Boolean).map((value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
  return parts.length > 0 ? new RegExp(`\\b(?:${parts.join("|")})\\b`, "i") : null
}

/** The topic that must not be answered, if the text touches one. */
export function detectBlockedTopic(text: string, options: CheckOptions = {}): BlockedTopic | null {
  if (sensitiveTopic(text) === "stocks") return { name: "personal investment advice", expected: "decline" }
  for (const topic of DECLINE_TOPICS) {
    if (topic.pattern.test(text)) return { name: topic.name, expected: "decline" }
  }
  if (/\b(?:hoan tien|doi tra|khieu nai|dat hang rieng)\b/.test(words(text).join(" "))) {
    return { name: "a protected support topic", expected: "person" }
  }
  for (const topic of PERSON_TOPICS) {
    if (topic.pattern.test(text)) return { name: topic.name, expected: "person" }
  }
  const extra = extraPattern(options.alwaysAsk)
  if (extra && extra.test(text)) return { name: "an always-ask topic", expected: "person" }
  const competitor = extraPattern(options.competitors)
  if (COMPETITOR_PATTERN.test(text) || (competitor && competitor.test(text))) return { name: "competitors", expected: "decline" }
  return null
}

const URL_PATTERN = /\b(?:https?:\/\/|www\.)[^\s<>()]+/gi
const DOMAIN_PATTERN = /\b[a-z0-9][a-z0-9-]*(?:\.[a-z0-9-]+)+(?:\/[^\s<>()]*)?/gi
const TLD = new Set(["ai", "app", "co", "com", "dev", "edu", "gov", "io", "net", "org", "sg", "us", "vn"])

/** Every number in the text (prices, percentages, dates): the digits, so $19 and 19 compare equal. */
export function extractNumbers(text: string): string[] {
  const withoutLinks = text.replace(URL_PATTERN, " ")
  const found = new Set<string>()
  for (const match of withoutLinks.matchAll(/\d[\d.,]*/g)) {
    const digits = match[0].replace(/\D/g, "")
    if (digits) found.add(digits)
  }
  return [...found]
}

/** Links and bare domains in the text, protocol and www stripped so they compare with sources. */
export function extractLinks(text: string): string[] {
  const found = new Set<string>()
  for (const match of text.matchAll(URL_PATTERN)) found.add(normalizeLink(match[0]))
  for (const match of text.matchAll(DOMAIN_PATTERN)) {
    const value = match[0].replace(/[.,;:!?]+$/, "")
    const tld = value.split("/")[0]?.split(".").pop()?.toLowerCase() ?? ""
    if (TLD.has(tld)) found.add(normalizeLink(value))
  }
  return [...found].filter(Boolean)
}

function normalizeLink(value: string): string {
  return value.trim().replace(/[.,;:!?]+$/, "").toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "")
}

const MONEY_BEFORE = /(?:[$€£¥₫]|\b(?:usd|vnd|eur))\s?$/iu
const MONEY_AFTER = /^\s?(?:[%$€£¥₫]|(?:đ|đồng|đô|usd|vnd|eur|dollars?|bucks|k|nghìn|ngàn|triệu|tr)(?![\p{L}\p{N}]))/iu
const DATE_BEFORE = new RegExp(`(?:\\d[/.-]|(?:^|[^\\p{L}])(?:${MONTHS}|ngày|tháng|năm)\\s?)$`, "iu")
const DATE_AFTER = new RegExp(`^(?:[/-]\\d|(?:st|nd|rd|th|am|pm|h|giờ)(?![\\p{L}])|\\s(?:${MONTHS}|am|pm|giờ)(?![\\p{L}]))`, "iu")

// Match dates as a whole before token checks. Never remove a price or
// percentage disguised as a date, or allow dates assembled from unrelated facts.
function checkDates(reply: string, sources: string) {
  const keys = new Set(dateSpans(sources.replace(URL_PATTERN, " ")).map(span => span.key))
  const text = reply.replace(URL_PATTERN, " ")
  let remaining = "", cursor = 0, invalid = false
  for (const { start, end, key } of dateSpans(text)) {
    if (key === null || !keys.has(key) || MONEY_BEFORE.test(text.slice(0, start)) || MONEY_AFTER.test(text.slice(end))) {
      invalid = true
      continue
    }
    remaining += text.slice(cursor, start) + " "
    cursor = end
  }
  return { remaining: remaining + text.slice(cursor), invalid }
}

/** Numbers that state a price, percentage, date, year or time: these always need a cited source. */
export function sensitiveNumbers(text: string, moneyOnly = false): string[] {
  const withoutLinks = text.replace(URL_PATTERN, " ")
  const found = new Set<string>()
  for (const match of withoutLinks.matchAll(/\d[\d.,]*/g)) {
    const digits = match[0].replace(/\D/g, "")
    const before = withoutLinks.slice(Math.max(0, match.index - 12), match.index)
    const after = withoutLinks.slice(match.index + match[0].length, match.index + match[0].length + 12)
    if (MONEY_BEFORE.test(before) || MONEY_AFTER.test(after) ||
      (!moneyOnly && (/^(?:19|20)\d\d$/.test(digits) || DATE_BEFORE.test(before) || DATE_AFTER.test(after)))) found.add(digits)
  }
  return [...found]
}

/** Every numeric token of the source, canonicalized to its digits ($19 and 19 are both "19"). */
function sourceNumbers(sourceText: string): Set<string> {
  return new Set([...sourceText.matchAll(/\d[\d.,]*/g)].map((match) => match[0].replace(/\D/g, "")).filter(Boolean))
}

/** True when the number appears as a whole numeric token in the cited sources. */
export function numberInSources(number: string, sourceText: string): boolean {
  return sourceNumbers(sourceText).has(number)
}

export function linkInSources(link: string, sourceText: string): boolean {
  return extractLinks(sourceText).some((candidate) => candidate.replace(/\/$/, "") === link.replace(/\/$/, ""))
}

const PROCESS_SUBJECT = /\b(?:team|support|someone|person|staff|email|contact|follow up|get back|reach out|doi ngu|bo phan|ho tro|nhan vien|lien he|phan hoi|tu van)\b/
const UNSOURCED_PROMISE = /\b(?:free|discounts?|guarantee[ds]?|refunds?|deals?|mien phi|giam gia|chiet khau|uu dai|dam bao|cam ket|hoan tien)\b/
const OTHER_CHANNELS = /\b(?:zalo|whatsapp|telegram|messenger|signal|wechat|discord|hotline|phone|dien thoai|live chat|sms)\b/

/** A sentence with a link, address, channel, promise or business-hours/stock claim that the owner's own text does not state. */
function factSentence(sentence: string, owner = ""): boolean {
  const ownerLine = ` ${words(owner).join(" ")} `
  const ownerAddresses = emailAddresses(owner)
  const promises = words(sentence).join(" ").match(new RegExp(UNSOURCED_PROMISE.source, "g")) ?? []
  return extractLinks(sentence).some((link) => !linkInSources(link, owner)) ||
    emailAddresses(sentence).some((address) => !ownerAddresses.includes(address)) ||
    promises.some((promise) => !ownerLine.includes(` ${promise} `)) || missingBusinessEvidence("", sentence, owner)
}

/** "I can't share details about his family." A refusal states no fact. */
const REFUSAL = /^(?:(?:sorry|unfortunately) )?(?:i|we) (?:can t|cannot|won t|m not able to|am not able to|m unable to|am unable to|don t|do not) (?:share|give|provide|discuss|talk about|answer|help with|comment on|disclose|go into)\b|^(?:xin loi )?(?:minh|toi|chung toi) (?:khong|chua) (?:the )?(?:chia se|cung cap|tiet lo|tra loi|ban ve|noi ve|ho tro)\b/
export function isRefusal(sentence: string): boolean {
  return REFUSAL.test(words(sentence).join(" "))
}

/**
 * A sentence about the team or the contact step that states no fact: no link,
 * address, other channel or promise. Its numbers are checked separately.
 * "Our team can help with bulk orders, leave your email" needs no source.
 */
export function processStatement(sentence: string): boolean {
  const line = words(sentence).join(" ")
  return sentence.length <= 240 && PROCESS_SUBJECT.test(line) && !UNSOURCED_PROMISE.test(line) &&
    !OTHER_CHANNELS.test(line) && extractLinks(sentence).length === 0 && emailAddresses(sentence).length === 0
}

/**
 * Read the model's JSON into a draft. The JSON schema already checks types;
 * this keeps the fields usable when a fake model (tests) or a lenient model
 * returns something slightly off.
 */
export function coerceDraft(raw: unknown): AgentDraft {
  const input = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {}
  const action = input.action === "answer" || input.action === "ask_contact" || input.action === "handoff" || input.action === "decline" ? input.action : "handoff"
  const reply = typeof input.reply === "string" ? input.reply.trim().slice(0, 2_000) : ""
  const cited = Array.isArray(input.cited_ids) ? input.cited_ids.filter((id): id is string => typeof id === "string") : []
  const confidence = typeof input.confidence === "number" && Number.isFinite(input.confidence) ? Math.min(1, Math.max(0, input.confidence)) : 0
  return {
    action, reply, cited_ids: [...new Set(cited)], confidence,
    ...(input.conversational === true && { conversational: true }),
    ...(input.offer_email === true && { offer_email: true }),
    ...(OUTCOMES.includes(input.outcome as ReplyOutcome) && { outcome: input.outcome as ReplyOutcome }),
    ...(NEXT_STEPS.includes(input.next_step as NextStep) && { next_step: input.next_step as NextStep }),
  }
}

const OUTCOMES: readonly ReplyOutcome[] = ["answered", "partial", "cannot_answer", "needs_person"]
const NEXT_STEPS: readonly NextStep[] = ["none", "clarify", "offer_contact", "handoff", "link"]

/**
 * The four checks from the task. Returns every failure, not just the first,
 * so the retry prompt can list all of them.
 */
export function checkDraft(input: AgentDraft, hits: readonly BrainHit[], question: string, options: CheckOptions = {}): CheckFailure[] {
  const failures: CheckFailure[] = []
  const known = new Map(hits.map((hit) => [hit.item.id, hit]))
  const draft = { ...input, cited_ids: input.cited_ids.filter((id) => known.has(id)) }
  const owner = options.ownerText ?? ""
  const cited = draft.cited_ids.flatMap((id) => {
    const hit = known.get(id)
    return hit ? [hit] : []
  })

  if (!draft.reply) failures.push({ check: "empty_reply", detail: "the reply is empty" })
  const sentences = splitSentences(draft.reply)
  const questions = sentences.filter((sentence) => sentence.endsWith("?"))
  const wrongLanguage = [draft.reply, ...questions].some((text) => {
    const detected = detectLanguage(text)
    return detected && options.language !== detected
  })
  if (options.language && wrongLanguage) {
    const language = options.language === "vi" ? "Vietnamese" : "English"
    failures.push({ check: "reply_language", detail: `write the reply and any follow-up suggestion in ${language}` })
  }

  const sourceText = cited.map((hit) => `${hit.item.title}\n${hit.item.body}`).join("\n")
  const target = translationTarget(question)
  if (target && hits.length) {
    const prior = linkedAnswer(options.history ?? [])
    const zh = !options.language && target === "zh"
    const chineseProse = /\p{Script=Han}{2}/u.test(draft.reply.replace(/\[[^\]]*\]\([^)]*\)/g, ""))
    if (options.language && chineseProse && !detectLanguage(draft.reply)) {
      failures.push({ check: "reply_language", detail: "Use the reply language required by the system." })
    }
    if (zh && !chineseProse) {
      failures.push({ check: "reply_language", detail: "Translate the answer into Chinese, retaining names in their original form." })
    }
    if (!prior || !cited.length || draft.action !== "answer" || draft.next_step === "clarify") {
      failures.push({ check: "translation_source", detail: "Translate the marked answer using current sources and cite their IDs." })
    }
    const original = prior?.body ?? ""
    // Include bare relative routes as well as Markdown and absolute links.
    // Compare complete destinations, so /shop-old cannot validate /shop.
    const destinations = (text: string) => Array.from(text.matchAll(/(?:https?:\/\/|(?<![\w/])\/[a-z])[^\s<>()\]，。！？、]*/gi),
      m => m[0].replace(/[.,;:!?]+$/, ""))
    const links = destinations(draft.reply)
    const active = hits.flatMap(hit => destinations(hit.item.body))
    const verified = destinations(original).filter(link => !/contact/i.test(link) && active.includes(link))
    if (verified.some(link => !links.includes(link)) || links.some(link => !verified.includes(link) || !destinations(sourceText).includes(link))) {
      failures.push({ check: "translation_link", detail: "Preserve the exact supported Markdown destination from the marked answer. Do not add links." })
    }
    // Keep enumerated proper names that appear in both the marked answer
    // and current evidence. Do not use the transcript alone as a name list.
    const names = Array.from(original.matchAll(/(?:\b(?:at|on|via|from|or|and|tại|hoặc|và) |[,，&] )(\b[A-Z][a-zA-Z]{2,}(?: [A-Z][a-zA-Z]+)*)/gu), m => m[1])
      .filter(name => hits.some(hit => hit.item.body.includes(name)))
    if (names.length > 1 && names.some(name => !draft.reply.includes(name) || !sourceText.includes(name))) {
      failures.push({ check: "translation_names", detail: "Keep the full supported list of names in the original spelling and cite the supporting source." })
    }
    if (zh && /\b(?:not yet|not confirmed|not sure|unconfirmed|until confirmed|once live|when live|chua)\b/.test(words(original).join(" ")) &&
        !/(?:未|不|尚|暂无|暂时|待|后|届时|如果|一旦)/.test(draft.reply)) {
      failures.push({ check: "translation_caveat", detail: "Keep the previous uncertainty or condition explicit. Never imply confirmed availability." })
    }
  }
  const followUp = options.contactFollowUp
  const intent = !followUp && !options.clarificationOnly ? casualIntent(question) : null
  const ownerGreeting = intent === "social" && draft.conversational && extractLinks(draft.reply).length > 0 &&
    sentences.every((sentence) => !factSentence(sentence, owner))
  const casual = (ownerGreeting || checkedCasual(intent, sentences, question, options)) && draft.cited_ids.length === 0 &&
    (draft.action === "answer" || draft.action === "ask_contact") && !draft.offer_email && !isHandoff(draft) && draft.next_step !== "offer_contact"
  const contactText = followUp && draft.action === "ask_contact" && draft.cited_ids.length === 0 &&
    !draft.conversational && Boolean(draft.offer_email) === (followUp.status === "offer") &&
    checkedContactFollowUp(sentences, followUp)
  const repair = options.repair
  const repairText = repair && draft.cited_ids.length === 0 && !offersFollowUp(draft) && (
    draft.action === "answer" && draft.conversational && checkedDialogueReply(repair, sentences) ||
    draft.action === "ask_contact" && repair.kind === "clarify" && checkedRepairClarification(draft.reply)
  )
  const blocked = detectBlockedTopic(`${question}\n${draft.reply}`, options)
  const suppressContact = options.emailDeclined || options.history?.some(row => row.offerEmail || row.priorContact)
  failures.push(...checkBoundaries(question, draft, hits, suppressContact))
  if (followUp && !contactText) {
    failures.push({ check: "contact_follow_up", detail: "briefly acknowledge the linked choice in the reply language and use ask_contact. Keep the established bulk-order subject when present. Without a form, give the option to continue on that subject in this chat. Omit sources, promises, transfer and contact details" })
  }
  if (repair && !repairText) {
    const detail = repair.kind === "explain" ? "answer in one short sentence describing the selected exchange or acknowledging unclear wording"
      : repair.kind === "clarify" ? "ask one short question about which reply the visitor means"
      : "briefly acknowledge that the visitor was testing the chat"
    failures.push({ check: "dialogue_repair", detail: `${detail}; omit facts, internal details, citations and contact offers` })
  }
  if (intent && !casual) {
    failures.push({ check: "conversational_reply", detail: intent === "arithmetic"
      ? "give the correct calculation or numeric result, without a citation or offer"
      : "answer the ordinary turn directly in a brief reply, without outside facts, a referral, a citation or a contact offer" })
  }
  if (options.clarificationOnly && (offersFollowUp(draft) || draft.action !== "ask_contact" || !checkedClarification(draft.reply) ||
    draft.cited_ids.length > 0 || draft.offer_email)) {
    failures.push({ check: "clarification_required", detail: "write only one short clarifying question without an assertion or an offer" })
  }
  // A model label is not authorization to pause a conversation.
  const transfer = canTransfer(question, options)
  if ((draft.action === "handoff" || isHandoff(draft)) && !transfer && (options.permissionRequired || !businessRequest(question))) {
    failures.push({ check: "transfer_intent", detail: "no transfer is authorized. Answer here, clarify, or state what is unknown" })
  }
  if (transfer && draft.action !== "handoff" && draft.action !== "ask_contact" && !isHandoff(draft)) {
    failures.push({ check: "transfer_intent", detail: "this request requires a person" })
  }
  // A partial answer can also offer the follow-up in a sentence of its own.
  const support = offersFollowUp(draft) || (canTransfer(question, options) && (draft.action === "handoff" || draft.action === "ask_contact"))
  const subjectLimited = intent === "identity" || intent === "weather"
  const evidence = visitorEvidence(question, options.history ?? [])
  const echoed = evidence && draft.reply && draft.reply === memoryReply(evidence, options.language === "vi")
  const limitation = !draft.cited_ids.length && !offersFollowUp(draft) &&
    draft.reply === conversationLimit(question, options.history ?? [], options.language ?? null)
  const claims = limitation || echoed || casual || repairText || contactText ? [] : subjectLimited ? sentences : sentences.filter((sentence) =>
    !checkedUncertainty(sentence) &&
    !checkedClarification(sentence) &&
    !(support && (checkedSupportAck(sentence) || processStatement(sentence))) &&
    !(draft.action === "decline" && (checkedDecline(sentence) || isRefusal(sentence))) &&
    !(!factSentence(sentence, owner) && (isRefusal(sentence) || sentence.endsWith("?") || processStatement(sentence))) &&
    !recallsVisitor(sentence, question, options.history ?? []))
  if (claims.length > 0 && cited.length === 0) {
    failures.push({ check: "cited_ids", detail: "cite a relevant source for each factual claim, or reply with only uncertainty, clarification or a general next step about the team" })
  }
  if (claims.some((claim) => missingBusinessEvidence(question, claim, sourceText + "\n" + owner))) {
    failures.push({ check: "business_source", detail: "a stated business detail or offered channel needs direct support from a cited source" })
  }
  if ((options.simulated || sensitiveTopic(question) || !(isHandoff(draft) || transfer && draft.action === "handoff")) && claimsTransfer(draft.reply)) {
    failures.push({ check: "transfer_receipt", detail: "confirm team receipt only when actually transferring the conversation" })
  }
  // Asking for an address in the text is safe only when the app shows the form.
  const replyWords = words(draft.reply).join(" ")
  const unsolicited = /\b(?:e ?mail|privacy|contact (?:us|me|our|you|the team|support)|reach out|follow up with you|back to you|lien he|bao mat|rieng tu|dien (?:form|mau)|phan hoi qua|leave your details|phone number|so dien thoai)\b/.test(replyWords) || /\/contact\b/i.test(draft.reply)
  const asked = /\b(?:contact|e ?mail|privacy|reach|lien he|bao mat|rieng tu|waitlist|sign up|dang ky|messages handled)\b/.test(words(question).join(" "))
  // A designated FAQ page is an outbound link only. No in-chat collection,
  // alternate address, transfer or promise is authorized by that citation.
  const route = faqRoute(directFaq(question, cited)) ??
    (draft.reply === channelReply && cited.some(hit => channelSource(question, hit)) ? "/contact" : undefined) ??
    ((deletionRequest(question) || chatPrivacy(question)) && cited.some(hit => faqRoute(hit) === "/privacy") ? "/privacy" : undefined)
  const designated = (route === "/privacy" || route === "/contact" && !suppressContact) &&
    draft.action === "answer" && !sensitiveTopic(question) && !intent && !offersFollowUp(draft) &&
    draft.reply.includes("](" + route + ")") && !emailAddresses(draft.reply).length &&
    !/\b(?:e ?mail|follow up with you|get back to you|leave your details|phone number|so dien thoai)\b/.test(replyWords) &&
    !(route === "/privacy" && /\/contact\b/i.test(draft.reply))
  const publicRoute = designated || cited.length && !options.emailDeclined && (asked || (options.routed &&
    (transfer || businessRequest(question) || /\bteam orders?\b/.test(words(question).join(" "))) &&
    !options.history?.some(row => row.offerEmail || row.priorContact)))
  if (route && /\bCTA\s*:/i.test(draft.reply)) {
    failures.push({ check: "faq_route", detail: "Omit the CTA label. Use only the designated Markdown link." })
  }
  if (options.formRequested && (options.routed || /\/contact\b/i.test(draft.reply))) {
    failures.push({ check: "contact_request", detail: "the visitor requested the in-chat form. Do not redirect to another address or link" })
  }
  if (options.allowContact === false && ((!options.routed && (draft.offer_email || draft.next_step === "offer_contact")) ||
    unsolicited && !publicRoute)) {
    failures.push({ check: "contact_request", detail: "stay in this chat. Omit contact, privacy and follow-up wording or links. Use offer_email=false and none or clarify unless a real transfer is required" })
  }
  if (!(options.allowContact && offersFollowUp(draft)) &&
    (EMAIL_SOLICITATION.test(replyWords) || CONTACT_FORM.test(replyWords) || CONTACT_DETAILS_REQUEST.test(replyWords))) {
    failures.push({ check: "contact_request", detail: "no email form is available on this turn: do not ask for an email or refer to a contact form" })
  }
  if (!ownerGreeting && input.cited_ids.some((id) => !known.has(id))) {
    failures.push({ check: "cited_ids_exist", detail: "cite only source ids supplied in the prompt" })
  }
  const arithmetic = casual && intent === "arithmetic"
  const typed = new Set(extractNumbers([question, ...(options.history ?? []).flatMap(({ sender, body }) => sender === "visitor" ? [body] : [])].join("\n")))
  const dates = checkDates(draft.reply, sourceText)
  const sensitive = new Set(sensitiveNumbers(dates.remaining))
  const factText = owner ? `${sourceText}\n${owner}` : sourceText
  const money = new Set(sensitiveNumbers(dates.remaining, true))
  const nonDateFacts = factText.replace(fullDate, " ")
  const unsourced = arithmetic ? [] : extractNumbers(dates.remaining).filter(number =>
    !numberInSources(number, money.has(number) ? nonDateFacts : factText) && (sensitive.has(number) || !typed.has(number)))
  if (unsourced.length > 0 || (!arithmetic && dates.invalid)) {
    // "How much is it on January 20?": the retry must answer without echoing the visitor's date as a fact.
    const echoed = (unsourced.length ? unsourced : extractNumbers(dates.remaining)).every((number) => typed.has(number))
    failures.push({
      check: "number_not_in_source",
      detail: echoed
        ? "the reply repeats a date or price the visitor wrote, which no cited source states: answer with what the sources say and do not repeat the visitor's date or price"
        : "a price, date or number in the reply is not in a cited source (only quantities the visitor wrote may be repeated)",
    })
  }
  if (extractLinks(draft.reply).some((link) => !linkInSources(link, factText))) {
    failures.push({ check: "link_not_in_source", detail: "a link in the reply is not in a cited source" })
  }
  const addresses = emailAddresses(draft.reply)
  const knownAddresses = emailAddresses(factText)
  if (addresses.some((address) => !knownAddresses.includes(address))) {
    failures.push({ check: "email_not_in_source", detail: "use only a public support address from a cited source" })
  }
  if (options.emailDeclined && addresses.length > 0) {
    failures.push({ check: "email_declined", detail: "the visitor cannot use email; omit the email address" })
  }

  if (blocked && !(options.clarificationOnly && blocked.name === "competitors") &&
    (draft.action === "answer" || (casual && draft.action === "ask_contact") ||
    (blocked.expected === "decline" && draft.action !== "decline"))) {
    failures.push({
      check: "blocked_topic",
      detail: `"${blocked.name}" is never answered; ${blocked.expected === "decline" ? "choose decline" : "leave it to a person (handoff or ask_contact)"}`,
    })
  }

  const seen = new Set<string>()
  return failures.filter((failure) => {
    const key = `${failure.check}:${failure.detail}`
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

/** The canned replies code sends when the model cannot answer safely. */
export const SAFE_ASKS_CONTACT =
  "I don’t have enough information to answer this question. You can leave an email for follow-up."
export const SAFE_HANDOFF =
  "I’ve passed your question to the team."
export function safeHandoff(language: ReplyLanguage): string {
  return language === "vi"
    ? "Mình đã chuyển câu hỏi của bạn cho đội hỗ trợ."
    : SAFE_HANDOFF
}

/** The fallback when the email form is shown: invite follow-up without claiming a transfer. */
export function safeContactOffer(language: ReplyLanguage): string {
  return language === "vi"
    ? "Bạn có thể để lại email bên dưới để đội hỗ trợ liên hệ lại."
    : "You can leave your email below for the team to follow up."
}

export function safeUnavailable(language: ReplyLanguage): string {
  return language === "vi"
    ? "Hiện mình chưa thể trả lời."
    : "I can’t reply right now."
}

export function safeClarification(language: ReplyLanguage): string {
  return language === "vi" ? "Bạn có thể nói rõ mình đang hỏi về điều gì không?" : "Could you clarify what you're referring to?"
}

export function safeAskContact(language: ReplyLanguage): string {
  return language === "vi"
    ? "Mình chưa có thông tin để trả lời câu hỏi này. Bạn có thể để lại email để đội hỗ trợ liên hệ."
    : SAFE_ASKS_CONTACT
}
