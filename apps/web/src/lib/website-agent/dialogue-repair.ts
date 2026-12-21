import { isNeutralTurn, words } from "./text"
import type { HistoryTurn } from "./types"

const PREVIOUS_REPLY = [
  /^(?:and )?(?:why (?:did |would |do )?you (?:just )?(?:say|answer|respond|reply)(?: to)?(?: me)? (?:that|this|like that|like this|that way|this way)|why (?:that|this|the last) (?:answer|reply|response)|what did you mean by (?:that|this|your last (?:reply|answer)))(?: just now| though)?$/,
  /^(?:tai sao|vi sao|sao) ban (?:lai )?(?:(?:vua |da )?(?:tra loi|noi|dap)(?: minh| toi)? (?:nhu vay|nhu the|vay|the|cau do|cau ay)|(?:tra loi|dap) (?:nhu )?(?:vay|the) voi (?:minh|toi))(?: nhi| a)?$/,
  /^ban (?:co )?y gi khi (?:noi|tra loi) (?:vay|the|cau do|cau ay)(?: nhi| a)?$/,
]
const UNSPECIFIED_REPLY = [
  /^(?:why did you (?:say|answer|reply) (?:that )?(?:earlier|before|before that)|why did you (?:give|send) (?:that|the|your) (?:earlier|first|other) (?:answer|reply|response)|what did you mean by (?:your|that) (?:earlier|first|other) (?:answer|reply|response))$/,
  /^(?:tai sao|vi sao|sao) ban (?:lai )?(?:noi|tra loi) (?:vay |the )?(?:luc truoc|truoc do|hoi nay|cau dau tien|cau truoc do)(?: nhi| a)?$/,
]
const JUST_TESTING = [
  /^(?:(?:oh|haha|lol|no worries) )?(?:(?:i (?:was|m|am) )?just (?:testing(?: this| you| the chat)?|trying (?:it|this) out)|(?:it (?:was|s)|that (?:was|s)|this (?:was|is)|it is|that is|just) (?:just |only )?a test|only a test)(?: thanks| haha| lol)?$/,
  /^(?:(?:a|haha|he he) )?(?:(?:minh|toi|em) )?(?:chi |dang )?(?:thu(?: ban| thoi| xem)?|test(?: thu)?|nhan thu|hoi thu|kiem tra thu)(?: thoi| nhe| a)?$/,
]

export type DialogueRepair =
  | { kind: "explain"; history: readonly [HistoryTurn, HistoryTurn] }
  | { kind: "clarify" | "acknowledge"; history: readonly [] }

export const LINKED_REPLY_ACKNOWLEDGMENT = {
  en: "I was replying to your message.",
  vi: "Mình đáp lại tin nhắn của bạn thôi.",
}

/** An unqualified reference can use only the last complete visitor/agent exchange. */
export function dialogueRepair(question: string, history: readonly HistoryTurn[]): DialogueRepair | null {
  const line = words(question).join(" ")
  if (JUST_TESTING.some((pattern) => pattern.test(line))) return { kind: "acknowledge", history: [] }
  if (UNSPECIFIED_REPLY.some((pattern) => pattern.test(line))) return { kind: "clarify", history: [] }
  if (!PREVIOUS_REPLY.some((pattern) => pattern.test(line))) return null

  const reply = history.at(-1)
  if (reply?.sender !== "coco") return { kind: "clarify", history: [] }
  // Signed replies can finish out of order. Private QA and earlier stored
  // replies without a link use the adjacent visitor turn.
  const visitor = reply.replyTo ? history.find(({ id }) => id === reply.replyTo) : history.at(-2)
  return visitor?.sender === "visitor"
    ? { kind: "explain", history: [visitor, reply] }
    : { kind: "clarify", history: [] }
}

// Match complete sentences about the conversation itself. These responses
// may describe what the agent was doing, but cannot repeat claims from the exchange.
const EN_REFERENT = "your (?:(?:last |previous )?(?:laugh(?:ter)?|reaction|message|question|comment)|ha ha|haha|hehe|lol)"
const EN_TONE = "(?:it|things|the (?:tone|chat|conversation)) (?:light(?:hearted)?|friendly|casual|playful)"
const EN_ENGAGEMENT = "(?:asking (?:how i could help|what you wanted to ask next)|inviting you to (?:keep chatting|tell me what you (?:want|need)))"
const VI_TONE = "(?:giu|cho) (?:khong khi|cuoc tro chuyen) (?:nhe nhang|vui ve|thoai mai|than thien)(?: va)?(?: than thien)?(?: mot chut)?"
const VI_STYLE = "(?:bang (?:mot )?loi chao(?: (?:than thien|vui ve))?|mot cach (?:than thien|vui ve|nhe nhang)|cho (?:vui(?: ve)?|than thien))"
const VI_ENDING = "(?: thoi| nhe| a| ay ma| vay thoi)?"
const EXPLANATION = [
  new RegExp(`^(?:i (?:was|m) (?:just |only )?(?:(?:responding|reacting|replying) to ${EN_REFERENT}|acknowledging ${EN_REFERENT}|laughing along with you|playing along|answering your (?:last )?question|(?:matching|mirroring) your tone)|i (?:responded|reacted|replied) to ${EN_REFERENT}|i acknowledged ${EN_REFERENT})(?: (?:and (?:keeping|to keep)|to keep) ${EN_TONE})?(?: (?:while|and) ${EN_ENGAGEMENT})?$`),
  new RegExp(`^i (?:was (?:just |only )?(?:trying |aiming )?to|just wanted to|wanted to|meant to) (?:acknowledge ${EN_REFERENT}|respond to ${EN_REFERENT}|answer your (?:question|last question)|keep ${EN_TONE}|play along|match your tone)(?: and (?:keep ${EN_TONE}|respond to ${EN_REFERENT}))?$`),
  /^i (?:took|read) your (?:laugh(?:ter)?|haha|message|reaction) as (?:a (?:laugh|joke|lighthearted reaction|playful reaction)|playful|lighthearted)(?: so i (?:played along|kept it light|responded (?:playfully|in kind)))?$/,
  /^i (?:said|answered|replied) (?:that|that way|like that) (?:to (?:acknowledge your (?:laugh(?:ter)?|reaction|message)|keep (?:it|things|the tone) (?:light|friendly|casual|playful)|answer your question)|because (?:you laughed|i (?:took|read) your (?:haha|message) as a laugh))$/,
  new RegExp(`^(?:minh|toi) (?:chi |vua )?(?:muon |dinh |dang )?(?:(?:dap lai|cuoi theo|phan hoi|tra loi|huong ung|hoa theo|hua theo|bat nhip voi|dap theo) (?:tieng cuoi|cau haha|cau hehe|tin nhan|phan ung|cau hoi|loi nhan) cua ban|chao (?:lai )?ban)(?: ${VI_STYLE})?(?: thoi)?(?: (?:de |va )?(?:${VI_TONE}|mo dau cuoc tro chuyen)| vi thay ban cuoi nen minh (?:cung )?muon ${VI_TONE})?${VI_ENDING}$`),
  /^(?:minh|toi) (?:chi |vua )?(?:muon |dinh )?(?:noi dua|dua|bat nhip|noi vui|dap lai cho vui|tra loi cho vui|giu (?:khong khi|cuoc tro chuyen) (?:nhe nhang|vui ve|thoai mai))(?: theo (?:tieng cuoi|cau haha|cau hehe) cua ban)?(?: thoi| nhe| a)?$/,
  /^(?:minh|toi) (?:hieu|nghi|thay) (?:la )?ban (?:dang )?(?:cuoi|dua vui|noi dua)(?: nen (?:minh |toi )?(?:dap lai|tra loi|noi dua|bat nhip)(?: cho vui| nhe nhang| mot cach vui ve)?)?(?: thoi| nhe| a)?$/,
]
const ACKNOWLEDGMENT = [
  /^(?:oh |ah )?(?:got it|understood|fair enough|all good|no (?:problem|worries)|sounds good|that s fine|thank(?:s| you) for (?:letting me know|giving (?:it|the chat) a try|taking (?:it|the chat) for a test run|(?:trying|testing)(?: (?:out )?(?:it|this|the chat|the widget)| (?:it|this|the chat|things) out)?))(?: thanks for (?:letting me know|testing)| glad you (?:gave it a try|tried it(?: out)?)| i appreciate it)?$/,
  /^(?:a |oh )?(?:(?:minh|toi) hieu(?: roi)?|hieu roi|khong (?:sao|co gi)(?: dau)?|cam on ban da (?:thu|test|cho minh biet|noi cho minh biet|thu (?:tro chuyen|nhan tin)(?: voi minh)?|nhan thu))(?: nhe| nha| a)?(?: rat vui duoc gap ban)?$/,
]
const REPAIR_APOLOGY = /^(?:sorry (?:if (?:that|my (?:reply|answer)) (?:was unclear|sounded odd|came across oddly)|for the confusion)|xin loi (?:vi da lam ban kho hieu|neu (?:minh|cau tra loi cua minh) (?:noi|dien dat) chua ro))$/
const REPAIR_COURTESY = /^ban cu cho minh biet (?:neu ban )?can gi(?: nhe| nha| a)?$/
const TEST_COURTESY = /^(?:glad you (?:gave it a try|tried it(?: out)?)|feel free to (?:ask|keep chatting)|neu (?:ban )?can gi(?: them)? ban cu nhan minh|rat vui duoc gap ban)$/
const REPAIR_ACK = /^(?:got it|understood|i see|fair enough|(?:minh|toi) hieu(?: roi)?|hieu roi)$/

const LAUGH_TOKEN = "(?:(?:ha ?){2,}|(?:he ?){2,}|(?:hi ?){2,}|lol|lmao)"
const LAUGH_TURN = new RegExp(`^${LAUGH_TOKEN}$`)
const LAUGH_START = new RegExp(`^${LAUGH_TOKEN}(?: |$)`)
const LAUGH_EMOJI = /[😂🤣]/u
const RECOGNIZES_LAUGH = /\b(?:glad (?:that |it )?(?:got (?:a|the) laugh|made you (?:laugh|smile))|thanks for the laugh|cam on ban da cuoi)\b/
const LAUGH_ACKNOWLEDGMENT = /^(?:that made me smile|you made me laugh|(?:minh|toi) (?:cung )?cuoi theo(?: luon)?|ban lam minh (?:bat )?cuoi(?: theo)?(?: luon)?)(?: nhe| nha| a)?$/
const GREETS = /^(?:hi|hello|hey|(?:xin )?chao)(?: |$)/
const INVITES = /^(?:(?:how|what) can i help|what would you like to (?:ask|know)|feel free to (?:ask|keep chatting)|(?:minh|toi) co the giup gi|ban (?:can|muon) minh (?:giup|ho tro))\b/
const QUESTION = /^(?:who|what|when|where|which|why|how|can you|could you|would you)\b|\b(?:la gi|bao nhieu|khi nao|o dau|the nao|tai sao|vi sao|duoc khong)$/

export function checkedLaughAcknowledgment(normalizedLine: string): boolean {
  return LAUGH_ACKNOWLEDGMENT.test(normalizedLine)
}

/** Bound each concrete claim about the selected exchange to an observable cue. */
function exchangeEvidence([visitor, reply]: readonly [HistoryTurn, HistoryTurn]) {
  const message = words(visitor.body).join(" ")
  const replyLines = reply.body.split(/[.!?\n]+/).map((text) => words(text).join(" "))
  const visitorLaugh = LAUGH_TURN.test(message) || (!message && LAUGH_EMOJI.test(visitor.body))
  const replyLaugh = replyLines.some((line) => LAUGH_START.test(line)) || LAUGH_EMOJI.test(reply.body)
  const recognizesLaugh = replyLaugh || replyLines.some((line) => RECOGNIZES_LAUGH.test(line) || checkedLaughAcknowledgment(line))
  const acknowledgedLaugh = visitorLaugh && recognizesLaugh
  const greets = replyLines.some((line) => GREETS.test(line.replace(LAUGH_START, "")))
  const invites = replyLines.some((line) => INVITES.test(line))
  const question = !!message && !visitorLaugh && (/\?\s*$/.test(visitor.body) || QUESTION.test(message))

  const claims = [
    { claim: /\b(?:laugh(?:ing|ed|ter)?|ha ha|haha|hehe|lol|tieng cuoi|cau haha|cau hehe|ban (?:dang )?cuoi|cuoi theo)\b/, supported: acknowledgedLaugh },
    { claim: /\b(?:laughing along|playing along|play(?:ed)? along|(?:match(?:ing)?|mirroring) your tone|(?:joke|playful|lighthearted) reaction|(?:took|read) your .* (?:joke|playful|lighthearted)|cuoi theo|hoa theo|hua theo|bat nhip|dua vui|noi dua|noi vui)\b/, supported: visitorLaugh && replyLaugh },
    { claim: /\b(?:your (?:last |previous )?question|cau hoi cua ban)\b/, supported: question },
    { claim: /\b(?:your (?:last |previous )?reaction|phan ung cua ban)\b/, supported: visitorLaugh || isNeutralTurn(visitor.body) },
    { claim: /\b(?:keep(?:ing)? (?:it|things|the (?:tone|chat|conversation))|giu (?:khong khi|cuoc tro chuyen)|cho (?:khong khi|cuoc tro chuyen|vui)|(?:than thien|vui ve|nhe nhang)|responded (?:playfully|in kind))\b/, supported: recognizesLaugh || greets },
    { claim: /\b(?:loi chao|chao (?:lai )?ban)\b/, supported: greets },
    { claim: /\b(?:asking (?:how i could help|what you wanted to ask next)|inviting you|mo dau cuoc tro chuyen)\b/, supported: invites },
  ]
  return { acknowledgedLaugh, claims }
}

export function exchangeAcknowledgesLaugh(history: readonly [HistoryTurn, HistoryTurn]): boolean {
  return exchangeEvidence(history).acknowledgedLaugh
}

export function checkedDialogueReply(repair: DialogueRepair, sentences: readonly string[]): boolean {
  if (!sentences.length || sentences.length > 2 || sentences.join(" ").length > 220) return false
  const lines = sentences.map((sentence) => words(sentence).join(" "))
  const acknowledges = (line: string) => ACKNOWLEDGMENT.some((pattern) => pattern.test(line))
  if (repair.kind === "acknowledge") return acknowledges(lines[0]) && lines.slice(1).every((line) => acknowledges(line) || TEST_COURTESY.test(line))
  if (repair.kind !== "explain") return false
  const { claims } = exchangeEvidence(repair.history)
  const explains = (line: string) => EXPLANATION.some((pattern) => pattern.test(line)) &&
    claims.every(({ claim, supported }) => supported || !claim.test(line))
  const repairs = (line: string) => explains(line) || REPAIR_ACK.test(line) || REPAIR_APOLOGY.test(line)
  return lines.some(repairs) && lines.every((line) => repairs(line) || REPAIR_COURTESY.test(line))
}

export function checkedRepairClarification(text: string): boolean {
  if (!/^[^!?\n]+\?$/u.test(text) || text.length > 110) return false
  const line = words(text).join(" ")
  return /^(?:(?:which|what) (?:reply|answer|part|message|response) (?:do you mean|are you (?:referring to|asking about)|would you like me to explain)|(?:can|could) you (?:clarify what you (?:mean|re referring to)|(?:tell|show) me which (?:reply|answer|message|response) you (?:mean|re referring to))|(?:what|which part) (?:do you mean|are you referring to))$/.test(line) ||
    /^(?:ban (?:dang (?:hoi ve|nhac (?:den|toi)|noi (?:den|toi))|muon minh giai thich) (?:cau tra loi|phan tra loi|cau|tin nhan|phan) nao|ban co the noi ro (?:minh dang hoi ve dieu gi|ban dang nhac den (?:cau tra loi|cau|phan) nao) khong)(?: vay| nhi| a)?$/.test(line)
}
