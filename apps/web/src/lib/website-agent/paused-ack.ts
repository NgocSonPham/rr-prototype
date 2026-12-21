// The short note a visitor gets when they write while the chat waits for a
// person. Shared by the reply pipeline (turn.ts) and the owner's Inbox, which
// shows it as an automatic note rather than an answer to fix.

export const PAUSED_ACK = {
  en: {
    lead: "Thanks, I’ve added this to your request.",
    saved: "The team will reply here or by email.",
    here: "The team will reply here.",
    ask: "The team will reply here. Leave your email below so they can also reach you by email.",
  },
  vi: {
    lead: "Cảm ơn bạn, mình đã thêm tin nhắn này vào yêu cầu của bạn.",
    saved: "Đội hỗ trợ sẽ trả lời tại đây hoặc qua email.",
    here: "Đội hỗ trợ sẽ trả lời tại đây.",
    ask: "Đội hỗ trợ sẽ trả lời tại đây. Bạn để lại email bên dưới để đội ngũ liên hệ qua email nhé.",
  },
} as const

/** True for an assistant message that is the automatic pause note. */
export function isPausedAcknowledgement(body: string): boolean {
  return body.startsWith(PAUSED_ACK.en.lead) || body.startsWith(PAUSED_ACK.vi.lead)
}
