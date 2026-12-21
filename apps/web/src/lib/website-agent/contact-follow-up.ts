import { pendingQuestion } from "./conversation-state"
import { declinesEmail } from "./conversation"
import { declinedEmail } from "../../widget/contact.js"
import { words } from "./text"
import type { HistoryTurn, TurnInput } from "./types"

const BULK_ORDER = /\b(?:bulk order(?:s|ing)?|(?:buy|purchase|order|ordering)(?: [a-z0-9]+){0,8} in bulk|(?:dat mua|dat hang|mua|dat)(?: [a-z0-9]+){0,8} so luong lon|don hang so luong lon)\b/
const ACCEPT = /^(?:yes(?: please)?|yeah|yep|sure|co|da co|vang|da vang|duoc|dong y)(?: a| nhe)?$/
const REFUSE = /^(?:no(?: thanks| thank you)?|nope|khong|da khong|thoi|khong cam on)(?: a| nhe)?$/

export function mentionsBulkOrder(question: string): boolean {
  const text = words(question).join(" ")
  return BULK_ORDER.test(text) || /\b(?:[1-9]\d{2,}|hundreds?|thousands?) (?:of )?(?:copies|books?|cuon|ban sach)\b/.test(text)
}

export function contactChoice(text: string) {
  const line = words(text).join(" ")
  return ACCEPT.test(line) ? "accept" : REFUSE.test(line) ? "decline" : null
}

export function ambiguousChoice(question: string, history: readonly HistoryTurn[]) {
  const pending = pendingQuestion(history)
  if (!pending || pending.kind === "permission" && permission(history.at(-1))) return false
  const choice = contactChoice(question)
  return choice === "accept" || choice === "decline" && pending.kind === "choice"
}

export const permissionQuestion = {
  en: "Would you like me to show the email form for follow-up?",
  vi: "Bạn có muốn mình mở biểu mẫu để lại email cho đội hỗ trợ liên hệ lại không?",
}

function permission(turn?: HistoryTurn) {
  return turn?.sender === "coco" && turn.permission === true && !turn.offerEmail && Object.values(permissionQuestion).includes(turn.body)
}

export function emailDeclined(question: string, history: readonly HistoryTurn[]): boolean {
  const refuses = (body: string, previous?: HistoryTurn) => declinedEmail(body) || declinesEmail(body) ||
    /\b(?:please stop|stop asking|rather not|prefer not|not comfortable|don t contact me|do not contact me|dung (?:hoi|xin|lien he)|khong (?:muon|can) lien he)\b/.test(words(body).join(" ")) ||
    ((contactChoice(body) === "decline" || /^(?:stop|thoi|dung lai)$/.test(words(body).join(" "))) && Boolean(previous?.offerEmail || permission(previous)))
  return history.some(row => row.priorContact === "declined") || refuses(question, history.at(-1)) || history.some(({ sender, body }, i) => sender === "visitor" && refuses(body, history[i - 1]))
}

export type ContactFollowUp = {
  status: "offer" | "declined" | "saved" | "unavailable"
  language: "en" | "vi"
  history: readonly [HistoryTurn, HistoryTurn]
}

// Only an immediate answer to the server's permission question counts.
// A form attached to an unrelated clarification does not confer consent.
export function contactFollowUp(question: string, history: readonly HistoryTurn[], contactOnFile: boolean | undefined): ContactFollowUp | null {
  const decision = contactChoice(question)
  const latest = history.at(-1)
  const visitor = history.at(-2)
  if (!decision || !latest || !permission(latest) || visitor?.sender !== "visitor" ||
    pendingQuestion(history)?.kind !== "permission") return null
  const language = latest.body === permissionQuestion.vi ? "vi" : "en"
  const status = decision === "decline" ? "declined" : contactOnFile === true ? "saved"
    : contactOnFile === false && !emailDeclined(question, history) ? "offer" : "unavailable"
  return { status, language, history: [visitor, latest] }
}

const OPT_IN = /\b(?:(?:email|contact|call|reach|follow up with) me(?: back)?|(?:send|show|open|bring back)(?: me)? (?:the |an? )?(?:email|contact|follow up) form|(?:leave|give|share|provide|enter) my email|(?:lien he|goi|gui (?:e?mail|thu)) (?:lai )?(?:voi |cho )?(?:minh|toi|em)|(?:gui|mo|hien|cho)(?: lai| minh| toi| em| xem){0,3} (?:bieu mau|form)|(?:muon|cho (?:minh|toi|em)) (?:duoc )?de lai (?:dia chi )?e?mail)\b/
const BUSINESS_REQUEST = /\b(?:invoice|quotation|custom quote|request a quote|(?:need|want|get|send|give|prepare)(?: me| us| a| an| your){0,3} quote|wholesale|corporate gifts?|company order|(?:order|buy|purchase|for|need) \d+ (?:copies|units|items)|(?:my|our|existing|track|cancel) order|book (?:a |an )?(?:demo|appointment|meeting)|partnership|hoa don|bao gia|dat si|mua si|mua buon|don hang cua|dat lich|hop tac|cho cong ty|cho doanh nghiep)\b/

export function businessRequest(question: string) {
  const line = words(question).join(" ")
  return (mentionsBulkOrder(question) || BUSINESS_REQUEST.test(line)) &&
    !/\b(?:just kidding|just joking|dua thoi|don t need|khong can|often|thuong|what does|la gi|sample said)\b/.test(line)
}

type ContactInput = Pick<TurnInput, "question" | "history" | "contactOnFile" | "behaviour">

/** Eligibility comes from the visitor and thread, never the model's confidence or requested action. */
export function contactPlan(input: ContactInput, transfer: boolean, followUp: ContactFollowUp | null) {
  const { question, history, contactOnFile } = input
  if (contactOnFile !== false || emailDeclined(question, history.slice(-1))) return "none"
  if (followUp) return followUp.status === "offer" ? "offer" : "none"
  const line = words(question).join(" ")
  if (OPT_IN.test(line) && !/\b(?:don t|do not|never|not|no|without|avoid|why|tai sao|dung|khong (?:muon|can|thich|tien|the))\b/.test(line)) return "requested"
  if (emailDeclined(question, history)) return "none"
  if (!transfer && !businessRequest(question)) return "none"
  if (history.some(row => permission(row) || row.priorContact === "permission")) return "none"
  if (history.some(row => row.offerEmail || row.priorContact === "offer")) return "permission"
  if (!transfer && input.behaviour?.when_unsure === "clarify_first" && !history.some(row =>
    row.sender === "visitor" && businessRequest(row.body))) return "none"
  return "offer"
}

const CONTACT_WORDING = {
  en: {
    acknowledgment: /^(?:of course|certainly|sure|okay|got it|understood|no problem|no worries|thanks? for (?:letting me know|confirming)|i understand(?: you(?: d like| want) (?:help|follow up)(?: with this)?)?)$/,
    nextStep: /^(?:we can|you can|feel free to) (?:keep chatting|continue(?: chatting)?|ask(?: me)?)(?: here)?(?: about (?:it|that|(?:your |the )?(?:bulk )?order|ordering in bulk))?(?: here)?$/,
    bulkAcknowledgment: /^i understand you(?: d like| want| need) (?:help|follow up) (?:with|about|on) (?:this|your|a) (?:bulk )?order$/,
  },
  vi: {
    acknowledgment: /^(?:duoc|da|vang|dong y|khong sao|(?:minh|toi) (?:hieu|hieu roi)(?: ban muon duoc ho tro ve viec nay)?|cam on ban da (?:xac nhan|cho minh biet))(?: a| nhe| nha)?$/,
    nextStep: /^(?:minh|chung ta|ban) co the (?:tiep tuc (?:tro chuyen|trao doi)|hoi(?: minh)?)(?: ve (?:viec nay|don hang(?: so luong lon)?|viec dat sach(?: so luong lon)?))? (?:tai|o) day(?: a| nhe| nha)?$/,
    bulkAcknowledgment: /^(?:minh|toi) hieu ban muon (?:duoc )?(?:ho tro|lien he) ve (?:viec dat sach(?: so luong lon)?|don hang(?: so luong lon)?)(?: a| nhe| nha)?$/,
  },
}

export function checkedContactFollowUp(sentences: readonly string[], followUp: ContactFollowUp): boolean {
  const lines = sentences.map((sentence) => words(sentence).join(" "))
  const { acknowledgment, nextStep, bulkAcknowledgment } = CONTACT_WORDING[followUp.language]
  const bulk = mentionsBulkOrder(followUp.history[0].body)
  const bulkWording = /\b(?:bulk order|ordering in bulk|so luong lon)\b/
  const canContinue = (line: string) => nextStep.test(line) &&
    (followUp.language === "vi" || /\bhere\b/.test(line)) &&
    (bulk ? bulkWording.test(line) : !/\b(?:order|ordering|don hang|dat sach)\b/.test(line))
  const acknowledges = (line: string) => acknowledgment.test(line) || bulk && followUp.status === "offer" && bulkAcknowledgment.test(line)
  return lines.length > 0 && lines.length <= 2 &&
    lines.every((line) => acknowledges(line) || canContinue(line)) && lines.some(acknowledges) &&
    (!bulk || lines.some((line) => bulkWording.test(line))) &&
    (followUp.status === "offer" || lines.some(canContinue))
}

export function safeContactFollowUp(followUp: ContactFollowUp): string {
  const { language, status, history } = followUp
  const bulk = mentionsBulkOrder(history[0].body)
  if (status === "offer") {
    return language === "vi"
      ? (bulk ? "Mình hiểu bạn muốn được hỗ trợ về việc đặt sách số lượng lớn." : "Mình hiểu bạn muốn được hỗ trợ về việc này.")
      : (bulk ? "I understand you’d like help with a bulk order." : "I understand you’d like help with this.")
  }
  if (language === "vi") {
    const next = bulk ? "Bạn có thể tiếp tục trao đổi về việc đặt sách số lượng lớn tại đây." : "Bạn có thể tiếp tục trao đổi tại đây."
    return (status === "declined" ? "Không sao. " : "Mình hiểu. ") + next
  }
  const next = bulk ? "You can keep chatting here about ordering in bulk." : "You can keep chatting here about it."
  return (status === "declined" ? "No problem. " : "Understood. ") + next
}
