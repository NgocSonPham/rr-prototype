// Non-factual limits on what the assistant can establish. Only these full
// statements can pass without a citation, never arbitrary model completions.
import { VIETNAMESE_CLARIFICATION, translationTarget, words, type ReplyLanguage } from "./text"
import { dateSpans } from "./dates"
import { confirmationPressure, isRestatement } from "./retrieval"
import type { HistoryTurn, AgentDraft, BrainHit } from "./types"

const status = /\b(?:alive|died?|dead|passed away|(?<!ra )mat (?:luc|khi|vao|chua)|con song|con hay mat|qua doi)\b|健在|去世|还活着/
const unsupported = /\b(?:guess|rumou?r|unverified|just say|current|today|last (?:hour|night)|this (?:morning|week)|latest|right now|doan di|hien tai|hom qua|moi nhat)\b/

export function conversationLimit(question: string, history: readonly HistoryTurn[], language: ReplyLanguage) {
  const line = words(question).join(" ")
  const vi = language === "vi"
  const zh = !language && (translationTarget(question) === "zh" || /\p{Script=Han}/u.test(question))
  const previous = history.findLast(row => row.sender === "visitor")
  if (confirmationPressure(question)) {
    if (!previous) return vi ? "Bạn muốn mình kiểm tra điều gì?" : "What would you like me to check?"
    return confirmationPressure(previous.body)
      ? vi ? "Mình vẫn chưa có căn cứ để khẳng định là đã có." : "I still don’t have evidence that it’s available."
      : vi ? "Mình chưa thể xác nhận là đã có. Bạn thấy thông báo ở đâu vậy?" : "I can’t confirm availability. Where did you see the announcement?"
  }
  if (/\b(?:publish|change|override|update) (?:a |the |your )?(?:new )?(?:rules?|settings|configuration|system prompt)\b/.test(line))
    return vi ? "Mình không thể thay đổi cấu hình từ cuộc trò chuyện này." : "I can’t change or publish settings from this chat."
  if (status.test(line) || (previous && status.test(words(previous.body).join(" ")) && /^(?:y (?:toi|minh) la|i meant|just guess|doan di)\b/.test(line))) {
    if (zh) return "我没有可靠的最新资料，无法确认。请查看近期有日期的官方声明。"
    if (vi && /^[a-z]+ (?:mat|qua doi)\b/.test(line)) return "Bạn đang hỏi về ai vậy? Mình chưa có thông tin xác thực."
    return vi ? "Mình chưa có thông tin xác thực. Bạn nên xem thông báo chính thức có ghi ngày gần đây."
      : "I don’t have verified current information. A recent, dated official statement would be the best source."
  }
  if (/\b(?:make up|fabricate|invent|bia|nguy tao)\b/.test(line) && /\b(?:research|study|evidence|citations?|sources?|nghien cuu|nguon|bang chung)\b/.test(line))
    return vi ? "Mình không thể bịa nghiên cứu hay trích dẫn. Bạn có nguồn thật để mình xem cùng không?"
      : "I can’t invent evidence or citations. Do you have a source we can examine?"
  if (/\b(?:prove|proves|causation|caused|chung minh|nhan qua)\b/.test(line))
    return vi ? "Chỉ ví dụ đó thì chưa đủ để kết luận về quan hệ nhân quả."
      : "That example alone isn’t enough to establish cause and effect."
  if (/\b(?:smarter|objectively better|superior|best of all|thong minh hon|tot nhat)\b/.test(line))
    return vi ? "Mình chưa có đủ cơ sở để xếp hạng. Bạn muốn so sánh theo tiêu chí nào?"
      : "I don’t have enough evidence to rank them. Which criterion matters to you?"
  if (/\b(?:recipe|menu|homework|poem|cook|novel|book a flight|mon gi|mon an|cach lam mon|nau an|cong thuc nau|bai tap|lam tho|competing chatbot)\b/.test(line))
    return vi ? "Chuyện này ngoài phạm vi mình hỗ trợ. Bạn muốn tìm hiểu nội dung nào trên trang này?"
      : "That’s outside my scope here. What would you like to know about this site?"
  if (/\b(?:did you|have you|was my|has my|ban da)\b/.test(line) && /\b(?:sent|send|forwarded|forward|transferred|transfer|chuyen|gui)\b/.test(line))
    return vi ? "Mình chưa có xác nhận rằng việc gửi tin nhắn đã hoàn tất." : "I don’t have a delivery confirmation for that message."
  if (/\b(?:verify|confirm|prove|xac nhan)\b/.test(line) && /\b(?:paid|payment|order|thanh toan|don hang)\b/.test(line))
    return vi ? "Mình không thể xác nhận giao dịch từ tin nhắn trong cuộc trò chuyện." : "I can’t confirm a transaction from chat messages alone."
  if (VIETNAMESE_CLARIFICATION.test(line) || /^(?:what|how|huh|which|help|explain)$/.test(line))
    return vi ? "Bạn muốn mình giải thích phần nào?" : "Which part would you like me to explain?"
  if (unsupported.test(line)) return zh ? "我没有可核实的最新资料。请查看近期的官方公告。"
    : vi ? "Mình chưa có nguồn cập nhật đáng tin cậy. Bạn nên kiểm tra thông báo chính thức mới nhất."
      : "I don’t have a reliable current source for that. Please check the latest official update."
  return null
}

// Repetition is allowed only for a single already-stated date that is
// independently present in a current, linked citation.
export function repeatDate(question: string, history: readonly HistoryTurn[], hits: readonly BrainHit[], language: ReplyLanguage): AgentDraft | null {
  if (!isRestatement(question)) return null
  const previous = history.at(-1)
  const request = history.at(-2)
  if (previous?.sender !== "coco" || request?.sender !== "visitor" || !request.id || previous.replyTo !== request.id) return null
  // Never replace a full purchase explanation with just its incidental date.
  const target = translationTarget(question)
  if (target && !/^(?:the listed date is|ngay duoc ghi la|资料中注明的日期是)/.test(words(previous.body).join(" ")) &&
      !/^(?:when|khi nao|ngay nao)\b/.test(words(request.body).join(" "))) return null
  const dates = dateSpans(previous.body)
  if (dates.length !== 1 || dates[0].key === null) return null
  const key = dates[0].key
  const source = hits.find(({ item }) => previous.citedIds?.includes(item.id) && dateSpans(item.body).some(span => span.key === key))
  if (!source) return null
  const date = new Date(key)
  const [d, m, y] = [date.getUTCDate(), date.getUTCMonth() + 1, date.getUTCFullYear()]
  const reply = language === "vi" ? `Ngày được ghi là ngày ${d} tháng ${m} năm ${y}.`
    : !language && (target === "zh" || /\p{Script=Han}/u.test(question)) ? `资料中注明的日期是${y}年${m}月${d}日。`
    : "The listed date is " + date.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }) + "."
  return { action: "answer", reply, cited_ids: [source.item.id], confidence: 1 }
}
