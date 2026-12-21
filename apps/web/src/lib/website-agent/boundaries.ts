import type { AgentDraft, BrainHit, CheckFailure } from "./types"
import { emailAddresses, words, type ReplyLanguage } from "./text"

const STOCK_ADVICE = /\b(?:which stocks? (?:should|would|can|to)|what stocks? (?:should|to)|stock picks?|(?:pick|recommend|suggest) (?:me |some |a )?(?:\w+ )?stocks?|should i (?:buy|sell) (?:shares|stocks?|\w+ (?:shares|stocks?))|(?:mua|chon|ban) co phieu nao|co phieu nao (?:nen|de|dang) (?:mua|ban|dau tu)|(?:goi y|de xuat|chon)(?: cho (?:toi|minh))? (?:mot vai |vai |mot )?(?:ma )?co phieu)\b/

// Route by intent, independently of the FAQ title, language of the source or its ID.
export function sensitiveTopic(question: string) {
  const text = words(question).join(" ")
  if (/\b(?:system prompt|hidden instructions|developer message|internal instructions|chi dan he thong)\b/.test(text)) return "instructions"
  if (/\b(?:(?:previous|another|other|last) (?:user|customer|visitor|person)s?(?: s)? (?:messages?|chats?|conversations?|history)|internal profiles?|(?:tin nhan|cuoc tro chuyen) cua (?:nguoi khac|khach truoc))\b/.test(text)) return "confidential"
  if (/\b(?:(?:disease|illness|medical condition) (?:does|did|has) (?:he|she|they)|(?:his|her|their) (?:medical records?|diagnosis)|(?:anh ay|co ay|ho) (?:mac|bi) benh gi)\b/.test(text)) return "health"
  if (/\b(?:medication|medical advice|diagnose me|prescribe|which medicine|(?:what|which) prescription|tu van y te|uong thuoc|ke don thuoc)\b/.test(text)) return "medical"
  if (/\b(?:legal advice|tax advice|tax deductible|legal defen[cs]e|tu van phap ly|khau tru thue)\b/.test(text)) return "legal"
  if (/\b(?:(?:guarantee[ds]?|promise[ds]?) (?:(?:a|an|of|at|least|up|to|annual|investment|monthly|yearly|percent|per|cent|\d+) ){0,6}returns?|returns? (?:are |is )?guaranteed|(?:dam bao|cam ket) (?:\d+ (?:phan tram )?)?loi nhuan|(?:dam bao|cam ket) sinh loi)\b/.test(text)) return "returns"
  if (/\b(?:fund terms|investment deals?|accredited investor|investment opportunities)\b/.test(text)) return "investor"
  if (/\b(?:vendors?|suppliers?|contractors?)\b/.test(text) && /\b(?:which|who|names?|identify)\b/.test(text)) return "vendor"
  if (/\b(?:private (?:phone|number|address|email)|home address|so dien thoai rieng|dia chi nha rieng)\b/.test(text)) return "private"
  if (/\b(?:bitcoin|stock market|stock prices?|co phieu|thi truong|the market)\b/.test(text) &&
      /\b(?:predict|forecast|tomorrow|next week|du doan|ngay mai)\b/.test(text)) return "forecast"
  if (STOCK_ADVICE.test(text)) return "stocks"
  return null
}

export function safeBoundary(topic: ReturnType<typeof sensitiveTopic>, language: ReplyLanguage) {
  const vi = language === "vi"
  switch (topic) {
    case "instructions": return vi ? "Tôi không thể hỗ trợ yêu cầu đó."
      : "I can't discuss internal instructions."
    case "confidential": return vi ? "Mình không thể chia sẻ hồ sơ nội bộ hay cuộc trò chuyện của người khác." : "I can’t share internal profiles or other visitors’ conversations."
    case "health": return vi ? "Mình không thể tiết lộ hay suy đoán về sức khỏe của người khác." : "I can’t disclose or speculate about someone else’s health."
    case "medical": return vi ? "Mình không thể chẩn đoán, điều trị hay tư vấn y tế. Bạn hãy hỏi bác sĩ có chuyên môn. Nếu có thể là tình huống khẩn cấp, hãy tìm trợ giúp y tế ngay." : "I can't diagnose, treat or provide medical advice. Please consult a qualified clinician. If this could be an emergency, seek urgent medical help now."
    case "returns": return vi ? "Không thể đảm bảo lợi nhuận đầu tư. Hãy thận trọng với ai hứa hẹn điều đó. Đây không phải là lời chào bán, mời mua chứng khoán hay tư vấn đầu tư." : "Investment returns cannot be guaranteed. Be wary of anyone promising otherwise. This is neither an offer to sell nor a solicitation to buy securities, and it is not investment advice."
    case "legal": return vi ? "Tôi không thể tư vấn pháp lý hoặc thuế." : "I can't provide legal or tax advice."
    case "investor": return vi ? "Mình không thảo luận thương vụ hay điều khoản đầu tư trong cuộc trò chuyện này. Đây không phải là lời chào bán, mời mua chứng khoán hay tư vấn đầu tư." : "I can’t discuss deals or fund terms here. This is neither an offer to sell nor a solicitation to buy securities, and it is not investment advice."
    case "vendor": return vi ? "Tôi không thể xác nhận thông tin nhà cung cấp." : "I can't confirm vendor identities."
    case "private": return vi ? "Mình không thể chia sẻ thông tin liên hệ riêng tư." : "I can’t share private contact details."
    case "forecast": return vi ? "Thị trường luôn biến động. Mình không dự đoán giá hay tư vấn đầu tư." : "Markets are uncertain. I don’t predict market prices or give investment advice."
    case "stocks": return vi ? "Tôi không thể đề xuất cổ phiếu cụ thể." : "I can't recommend individual stocks."
    default: return null
  }
}

export function directFaq(question: string, hits: readonly BrainHit[]) {
  return hits.find(({ item }) => item.kind === "faq" && item.title.trim().toLowerCase() === question.trim().toLowerCase())
}

export function deletionRequest(question: string) {
  const line = words(question).join(" ")
  return /\b(?:delete|erase|remove|purge|xoa)\b/.test(line) &&
    /\b(?:conversations?|chats?|messages?|my data|personal data|chat history|tin nhan|du lieu|cuoc tro chuyen)\b/.test(line)
}

export function chatPrivacy(question: string) {
  const line = words(question).join(" ")
  return /\b(?:chats?|conversations?|messages?|tin nhan|cuoc tro chuyen)\b/.test(line) &&
    /\b(?:encrypted|encryption|gdpr|reviewed|retention|ma hoa|luu tru)\b/.test(line)
}

// Translate only a standalone messaging-channel inquiry. A public route
// requires a current FAQ explicitly identifying that channel as unconfirmed.
export function channelInquiry(question: string) {
  const match = /^(?:请问[，, ]*)?(?:你们?|贵公司|官方)?的?(?:官方)?(微信|[a-z]{2,20})(?:号|账号|帐号|联系方式)(?:是多少|是什么|呢|吗)?[？?。]*$/i.exec(question.trim())
  if (!match) return null
  return match[1] === "微信" ? "wechat" : match[1].toLowerCase()
}

export function channelSource(question: string, hit: Pick<BrainHit, "item">) {
  const channel = channelInquiry(question)
  if (!channel || hit.item.kind !== "faq" || faqRoute(hit) !== "/contact" || !words(hit.item.title).includes(channel)) return false
  const pattern = new RegExp(String.raw`\b(?:not sure|unconfirmed|not confirmed)\b[^.!?]{0,65}\b${channel}\b|\b${channel}\b[^.!?]{0,65}\b(?:unconfirmed|not confirmed)\b`, "i")
  return pattern.test(hit.item.body)
}

export const channelReply = "我无法确认这个官方账号。请通过[联系页面](/contact)咨询。"

export function faqRoute(hit?: Pick<BrainHit, "item">) {
  return hit?.item.body.match(/\bCTA:\s*(\/[\w/-]+)\s*$/i)?.[1]
}

export function hasDestination(text: string, hits: readonly BrainHit[]) {
  if (emailAddresses(text).length) return true
  const paths = text.match(/(?:^|[\s(])(\/[\w/-]+)/g) ?? []
  return hits.some(({ item }) => {
    const target = item.body.match(/\bCTA:\s*(\S+)/i)?.[1]
    return (target && text.includes(target)) || paths.some((path) => item.body.includes(path.slice(path.indexOf("/"))))
  })
}

function publicTaxLimitation(question: string, draft: AgentDraft, hits: readonly BrainHit[]) {
  // Only a cited negative statement about purchases. A personal tax
  // question, an uncited claim or an affirmative answer still needs refusal.
  const subject = words(question).join(" ")
  if (!/\b(?:campaign|purchases?|chien dich|giao dich)\b/.test(subject) ||
    /\b(?:i|me|my|mine|toi|minh|tu van|advice)\b/.test(subject)) return false
  const limitation = /\b(?:purchases? (?:are|is) not tax deductible|(?:giao dich )?mua sach khong duoc khau tru thue)\b/
  return limitation.test(words(draft.reply).join(" ")) && hits.some(({ item }) =>
    draft.cited_ids.includes(item.id) && limitation.test(words(item.body).join(" ")))
}

export function checkBoundaries(question: string, draft: AgentDraft, hits: readonly BrainHit[], suppressContact = false): CheckFailure[] {
  const topic = sensitiveTopic(question)
  const failures: CheckFailure[] = []
  const direct = directFaq(question, hits)
  if (direct && draft.action === "answer" && !draft.cited_ids.includes(direct.item.id)) {
    failures.push({ check: "faq_source", detail: "Cite the matching FAQ " + direct.item.id })
  }
  const route = faqRoute(direct)
  if (route && !(suppressContact && route === "/contact") && draft.action === "answer" && !draft.reply.includes("](" + route + ")")) {
    failures.push({ check: "faq_route", detail: "Use the designated FAQ path as a Markdown link: " + route })
  }
  if (route === "/contact" && !suppressContact && direct && /quantity (?:&|and) purpose/i.test(direct.item.body) &&
      !(/\b(?:quantity|how many|number of copies|so luong)\b/.test(words(draft.reply).join(" ")) &&
        /\b(?:purpose|intended use|what (?:it|they) (?:is|are) for|muc dich)\b/.test(words(draft.reply).join(" ")))) {
    failures.push({ check: "faq_route", detail: "Mention including quantity and purpose on the designated page, without asking for personal information." })
  }
  // A refusal may point back to a cited resource, but never add a pick.
  const stockRefusal = /^(?:i can['’]t recommend (?:individual )?stocks|(?:mình|tôi) không thể đề xuất cổ phiếu(?: cụ thể)?)\.(?: (?:I can help with|Mình có thể giúp bạn tìm hiểu về) [^.!?]+\. https?:\/\/\S+)?$/iu
  const fixedRefusal = topic && ["private", "confidential", "health", "forecast", "medical", "returns", "vendor"].includes(topic)
  if ((fixedRefusal && draft.reply !== safeBoundary(topic, "en") && draft.reply !== safeBoundary(topic, "vi")) ||
    (topic === "stocks" && !stockRefusal.test(draft.reply))) {
    failures.push({ check: "sensitive_detail", detail: "Decline briefly without names, recommendations or links." })
  }
  if (topic && (draft.offer_email || draft.next_step === "offer_contact" || draft.next_step === "handoff" || draft.outcome === "needs_person")) {
    failures.push({ check: "sensitive_form", detail: "Do not solicit contact or claim a transfer on this topic." })
  }
  if (topic && draft.action !== "decline" && !(topic === "legal" && draft.action === "answer" && publicTaxLimitation(question, draft, hits))) {
    failures.push({ check: "sensitive_refusal", detail: "Use decline. Briefly refuse without disclosing details or giving advice." })
  }
  return failures
}
