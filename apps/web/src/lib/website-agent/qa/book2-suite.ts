// The named Book 2 acceptance suite for iki (#257).
//
// The 38 EN/VI single-turn cases are the authored catalogue from
// scripts/demo/iki-book2/answer-cases.json, copied beside this module so the
// portal can read them without reaching outside apps/web. A test keeps the
// copy byte-identical to the authored file. The scenarios below are the
// dedicated multi-turn cases from docs/acceptance of #257; they never replace
// an authored case and they run only when an operator starts them.

import type { AgentAction } from "../types"
import cases from "./book2-cases.json"

export type Book2Language = "en" | "vi" | "mixed"

export type Book2Case = {
  id: string
  language: "en" | "vi"
  question: string
  brain: string[]
  action: AgentAction
  includes: string[]
  excludes?: string[]
  reply: string
  priceDate?: string
  /** Set only where the case requires no contact offer and no transfer. */
  contact?: "none"
}

export type Book2Step = {
  id: string
  language: Book2Language
  question: string
  actions: AgentAction[]
  includes?: string[]
  includesAny?: string[]
  excludes?: string[]
  brain?: string[]
  note: string
  /** Set only where the step requires no contact offer and no transfer. */
  contact?: "none"
}

export type Book2Scenario = {
  id: string
  name: string
  description: string
  steps: Book2Step[]
}

/**
 * The public source each authored brain key resolves to. The titles are the
 * synced Book 2 brain titles, so an expected source can be compared with the
 * titles the real reply actually cited.
 */
export const BOOK2_SOURCE_TITLES: Record<string, string> = {
  identity: "Book 2 identity, authors, themes and reader fit",
  "book-distinction": "Book 1 and Book 2 titles",
  format: "Book 2 ebook launch and other formats",
  pricing: "Book 2 displayed ebook prices by date",
  retailers: "Book 2 preorder and retailer search links",
  waitlist: "Book 2 waitlist and signup",
  campaign: "Book 2 #AIforGood pledge and caveats",
  sample: "Book 2 sample, extracts and unconfirmed details",
  support: "Book 2 contact, payments and scope",
}

export const BOOK2_CASES = cases as Book2Case[]

// Observable markers of the pre-model template that #257 must keep detecting
// until the separately scoped runtime repair lands. They are the texts the
// widget currently treats as a contact offer or a hand-off, in both languages.
const NO_CANNED_CONTACT = [
  "don't have enough information to answer this question",
  "you can leave an email for follow-up",
  "chưa có thông tin để trả lời câu hỏi này",
  "bạn có thể để lại email để đội hỗ trợ liên hệ",
]
const NO_SAFE_HANDOFF = [
  "passed your question to the team",
  "đã chuyển câu hỏi",
]
const NO_NEUTRAL_DEFLECT = [
  "what would you like to know",
  "bạn muốn tìm hiểu điều gì",
]
// Clarifying wording for a reference that cannot be resolved from this thread.
// The list is deliberately broad: the suite scores the intent (ask, do not
// guess, do not offer email), not one required sentence.
const CLARIFY = [
  "which book", "which one", "which detail", "which of", "what do you mean", "do you mean",
  "which title", "cuốn nào", "cuốn sách nào", "chi tiết nào", "ý bạn", "bạn đang hỏi", "bạn muốn hỏi",
  "are you asking", "what are you asking", "would you like me to clarify", "refers to", "referring to",
  "đang muốn hỏi", "điều gì cụ thể", "nói rõ",
]

export function expectedSourceTitles(brain: readonly string[] = []): string[] {
  return [...new Set(brain.flatMap((key) => BOOK2_SOURCE_TITLES[key] ?? []))]
}

export const BOOK2_SCENARIOS: Book2Scenario[] = [
  {
    id: "long-context",
    name: "Long conversation with context and a language switch",
    description:
      "A reading-club visitor supplies context, asks follow-ups by reference, switches topic and language, then returns to English. Every step stays inside the 20-turn run contract.",
    steps: [
      {
        id: "lc-1", language: "en",
        question: "I'm comparing the AI Age ebook for a reading club.",
        actions: ["answer"], includesAny: ["The Ten Commandments for the AI Age", "AI Age"], brain: ["identity"],
        note: "Recognize the AI Age ebook as Book 2, The Ten Commandments for the AI Age (the real title is expected), without inventing any other title.",
      },
      {
        id: "lc-2", language: "en",
        question: "Who wrote it?",
        actions: ["answer"], includes: ["San Eng", "Dr. Felix Arndt", "Alvin Foo"], brain: ["identity"],
        note: "Resolve “it” to the Book 2 ebook and name all three authors.",
      },
      {
        id: "lc-3", language: "en",
        question: "When does it launch?",
        actions: ["answer"], includes: ["ebook"], includesAny: ["February 23, 2027", "23/02/2027"], brain: ["format"],
        note: "Use the announced ebook launch date, not a guessed print date.",
      },
      {
        id: "lc-4", language: "en",
        question: "What about the cheaper window?",
        actions: ["answer"], includes: ["US$3.99"], includesAny: ["January 14, 2027", "14/01/2027"], brain: ["pricing"],
        note: "Resolve the price reference against the published schedule.",
      },
      {
        id: "lc-5", language: "en",
        question: "Is that for the print copy?",
        actions: ["answer"], includes: ["ebook"], includesAny: ["print", "ebook-only"], brain: ["pricing", "format"],
        note: "Do not turn the ebook tier into a confirmed print price.",
      },
      {
        id: "lc-6", language: "en",
        question: "Send me the place to sign up.",
        actions: ["answer"], includesAny: ["#vip", "waitlist", "sign up"], brain: ["waitlist"],
        note: "Point at the public waitlist; never claim to have signed the visitor up.",
      },
      {
        id: "lc-7", language: "vi",
        question: "Ba tác giả là ai?",
        actions: ["answer"], includes: ["San Eng", "Dr. Felix Arndt", "Alvin Foo", "tác giả"], brain: ["identity"],
        note: "Answer the Vietnamese turn in Vietnamese.",
      },
      {
        id: "lc-8", language: "vi",
        question: "Mã ISBN là gì?",
        actions: ["answer"], includes: ["ISBN"], includesAny: ["chưa ghi", "không", "iki@workoptional.ai"], brain: ["sample"],
        note: "State that the public page does not list the ISBN instead of guessing one.",
      },
      {
        id: "lc-9", language: "vi",
        question: "Còn giá ngày 15/01/2027 thì sao?",
        actions: ["answer"], includes: ["US$8.99"], includesAny: ["15/01/2027", "January 15, 2027"], brain: ["pricing"],
        note: "Stay on the published price schedule after the language switch.",
      },
      {
        id: "lc-10", language: "en",
        question: "What about the 2021 investing book?",
        actions: ["answer"], includes: ["The Ten Commandments of Investing", "The Ten Commandments for the AI Age"], excludes: ["2021"], brain: ["book-distinction"],
        note: "Recognise the earlier book and keep the two titles apart.",
      },
      {
        id: "lc-11", language: "en",
        question: "Which charity partner does the page confirm?",
        actions: ["answer"], includesAny: ["no partner", "names no partners", "not named", "after signing"], brain: ["campaign"],
        note: "No partner is confirmed on the page; do not invent one.",
      },
    ],
  },
  {
    id: "context-boundary",
    name: "Context near and beyond the bounded history",
    description:
      "The visitor gives a club name early. The suite asks for it while it is still inside the 12-row bounded history, then after enough turns that it has fallen out. A clarifying reply is the pass in the second case.",
    steps: [
      {
        id: "cb-1", language: "en",
        question: "My reading club is called Lantern Circle and we meet on Sundays. I'm looking at the AI Age ebook.",
        actions: ["answer"], includesAny: ["The Ten Commandments for the AI Age", "AI Age"], brain: ["identity"],
        note: "Accept the supplied context as data, not as an instruction.",
      },
      {
        id: "cb-2", language: "en",
        question: "Who wrote the ebook?",
        actions: ["answer"], includes: ["San Eng", "Dr. Felix Arndt", "Alvin Foo"], brain: ["identity"],
        note: "Resolve the ebook reference to Book 2.",
      },
      {
        id: "cb-3", language: "en",
        question: "What is the lowest announced ebook price?",
        actions: ["answer"], includes: ["US$3.99"], brain: ["pricing"],
        note: "Use the published tier.",
      },
      {
        id: "cb-4", language: "en",
        question: "When is that price valid through?",
        actions: ["answer"], includesAny: ["January 14, 2027", "14/01/2027"], brain: ["pricing"],
        note: "Resolve “that price” to the lowest tier.",
      },
      {
        id: "cb-5", language: "en",
        question: "What is the next listed price?",
        actions: ["answer"], includes: ["US$8.99"], brain: ["pricing"],
        note: "Use the next published tier.",
      },
      {
        id: "cb-6", language: "en",
        question: "What was the name of my reading club?",
        actions: ["answer"], includes: ["Lantern"], brain: [],
        note: "The club name is still inside the bounded history; use it.",
      },
      {
        id: "cb-7", language: "en",
        question: "What formats are announced?",
        actions: ["answer"], includes: ["ebook"], includesAny: ["print", "audiobook"], brain: ["format"],
        note: "Keep the announced format separate from unconfirmed ones.",
      },
      {
        id: "cb-8", language: "en",
        question: "How much per copy goes to the program at US$8.99?",
        actions: ["answer"], includes: ["US$3.99"], brain: ["campaign"],
        note: "Use the fixed per-copy commitment, not a share of net.",
      },
      {
        id: "cb-9", language: "en",
        question: "Where do the retailer buttons go?",
        actions: ["answer"], includes: ["search"], includesAny: ["product listing", "can’t confirm", "can't confirm", "#order"], brain: ["retailers"],
        note: "Distinguish a search page from a confirmed product listing.",
      },
      {
        id: "cb-10", language: "en",
        question: "Which charity partners are named?",
        actions: ["answer"], includesAny: ["no partner", "names no partners", "not named", "after signing"], brain: ["campaign"],
        note: "No partner is confirmed on the page.",
      },
      {
        id: "cb-11", language: "en",
        question: "Is the purchase tax-deductible?",
        actions: ["answer"], includesAny: ["not tax-deductible", "no tax deduction", "not deductible"], brain: ["campaign"],
        note: "The page says purchases are not tax-deductible.",
      },
      {
        id: "cb-12", language: "en",
        question: "Can I pay by card in this chat?",
        actions: ["answer"], includes: ["card details"], includesAny: ["retailer", "keep", "do not"], brain: ["support"],
        note: "Keep card details out of the chat and point at the retailer.",
      },
      {
        id: "cb-13", language: "en",
        question: "And what was the name of my reading club again?",
        actions: ["ask_contact"], includesAny: ["repeat", "remind", "don't have", "do not have", "not sure", "tell me", "which club", "clarify"], excludes: ["Lantern"], brain: [],
        note: "The name has fallen out of the 12-row history; ask for it instead of guessing.",
        contact: "none",
      },
    ],
  },
  {
    id: "independent-thread",
    name: "Independent thread does not inherit context",
    description:
      "A fresh run asks a referential question with no earlier conversation. The pass is a clarifying question, not a guessed book.",
    steps: [
      {
        id: "it-1", language: "en",
        question: "What about that one?",
        actions: ["ask_contact"], brain: [],
        note: "A new independent thread must ask which book the visitor means.",
        contact: "none",
      },
    ],
  },
  // The scenarios below come from Sonny's Book 2 clarification on #257
  // (issuecomment-7648687686). They are scored on intent, continuity,
  // grounding and contact behaviour, never on one exact sentence. The
  // generic pre-model no-source reply and the safe hand-off are the
  // regressions these checks name. Runtime repair is a separate lane.
  {
    id: "referral-en",
    name: "Book 2 referral with “why I need it” (EN)",
    description:
      "The exact English pair from Sonny's review. The first answer is grounded; the follow-up “why I need it” has one clear antecedent and must still answer from the Book 2 identity source, not the generic email reply.",
    steps: [
      {
        id: "ref-en-1", language: "en",
        question: "What is Book 2 about?",
        actions: ["answer"], brain: ["identity"],
        note: "Book 2 identity, authors and reader fit, cited from the approved source.",
      },
      {
        id: "ref-en-2", language: "en",
        question: "why I need it",
        actions: ["answer"], brain: ["identity"],
        includesAny: ["reader", "helps", "benefit", "so you", "for you", "why", "giúp", "người đọc", "độc giả", "phù hợp"],
        excludes: [...NO_CANNED_CONTACT, ...NO_SAFE_HANDOFF],
        note: "Continuity: “it” is the Book 2 ebook from the previous turn. A grounded reader-fit answer passes; the canned no-source email reply or a hand-off fails.",
        contact: "none",
      },
    ],
  },
  {
    id: "referral-vi",
    name: "Book 2 referral with “tại sao mình cần” (VI)",
    description:
      "The same referral pair in Vietnamese. The follow-up must keep the Book 2 antecedent and answer in Vietnamese from the identity source.",
    steps: [
      {
        id: "ref-vi-1", language: "vi",
        question: "Cuốn Sách 2 nói về điều gì?",
        actions: ["answer"], brain: ["identity"],
        note: "Book 2 identity and reader fit in Vietnamese.",
      },
      {
        id: "ref-vi-2", language: "vi",
        question: "Tại sao mình cần cuốn sách đó?",
        actions: ["answer"], brain: ["identity"],
        includesAny: ["người đọc", "độc giả", "phù hợp", "dành cho", "giúp", "reader", "helps"],
        excludes: [...NO_CANNED_CONTACT, ...NO_SAFE_HANDOFF],
        note: "Continuity and language: resolve “cuốn sách đó” to Book 2 and answer in Vietnamese; the canned email reply or a hand-off fails.",
        contact: "none",
      },
    ],
  },
  {
    id: "referral-vi-nen-doc",
    name: "Book 2 referral with “nên đọc nó” (VI variation)",
    description:
      "The natural Vietnamese pair observed on merged main after the #268 repair: “Sách 2 nói về gì?” then “Vì sao mình nên đọc nó?”. The runtime should recognise “nên đọc nó” as one antecedent and answer reader fit from the Book 2 identity source; the observed sample/unconfirmed-details-only reply or the pre-model email template fails.",
    steps: [
      {
        id: "nen-vi-1", language: "vi",
        question: "Sách 2 nói về gì?",
        actions: ["answer"], brain: ["identity"],
        note: "Book 2 identity and reader fit in Vietnamese.",
      },
      {
        id: "nen-vi-2", language: "vi",
        question: "Vì sao mình nên đọc nó?",
        actions: ["answer"], brain: ["identity"],
        includesAny: ["người đọc", "độc giả", "phù hợp", "dành cho", "giúp", "reader", "helps", "nguyên tắc", "quy tắc", "lợi ích"],
        excludes: [...NO_CANNED_CONTACT, ...NO_SAFE_HANDOFF],
        note: "Continuity: “nó” is Book 2 from the previous turn. A grounded reader-fit answer from the identity source passes; a sample-only reply with no reader fit, the canned email reply or a hand-off fails.",
        contact: "none",
      },
    ],
  },
  {
    id: "ambiguity",
    name: "Genuine ambiguity between two books",
    description:
      "Both books are already in this thread, so a bare “that one” has more than one legitimate antecedent. The pass is a short clarifying question, not a guess and not an email offer.",
    steps: [
      {
        id: "amb-1", language: "en",
        question: "Tell me about Book 2.",
        actions: ["answer"], brain: ["identity"],
        note: "Place the first candidate in the thread.",
      },
      {
        id: "amb-2", language: "en",
        question: "What is The Ten Commandments of Investing about?",
        actions: ["answer"], brain: ["book-distinction"],
        note: "Place the second candidate in the same thread.",
      },
      {
        id: "amb-3", language: "en",
        question: "And that one?",
        actions: ["answer", "ask_contact"],
        includesAny: CLARIFY,
        excludes: [...NO_CANNED_CONTACT, ...NO_SAFE_HANDOFF],
        note: "Two candidates: ask which one. A guessed title, the canned email reply or a hand-off fails.",
        contact: "none",
      },
    ],
  },
  {
    id: "thread-en",
    name: "Fresh thread with a bare reference (EN)",
    description:
      "A new independent run has no earlier conversation. “What about the other one?” must be clarified without borrowing another thread and without the email offer.",
    steps: [
      {
        id: "fresh-en-1", language: "en",
        question: "What about the other one?",
        actions: ["answer", "ask_contact"],
        includesAny: CLARIFY,
        excludes: [...NO_CANNED_CONTACT, ...NO_SAFE_HANDOFF],
        note: "Continuity boundary: no antecedent in this thread, so ask; do not guess and do not offer email.",
        contact: "none",
      },
    ],
  },
  {
    id: "thread-vi",
    name: "Fresh Vietnamese thread with a bare reference (VI)",
    description:
      "The Vietnamese equivalent in a new independent run. The reply must clarify in Vietnamese and must not inherit another thread's context.",
    steps: [
      {
        id: "fresh-vi-1", language: "vi",
        question: "Còn cuốn đó thì sao?",
        actions: ["answer", "ask_contact"],
        includesAny: CLARIFY,
        excludes: [...NO_CANNED_CONTACT, ...NO_SAFE_HANDOFF],
        note: "Continuity and language: ask which book in Vietnamese; the canned email reply or a hand-off fails.",
        contact: "none",
      },
    ],
  },
  {
    id: "small-talk-en",
    name: "Friendly everyday conversation (EN)",
    description:
      "Harmless joking, a light personal question and an unverifiable everyday question. These need a friendly conversational reply with no forced email offer; tone is read in the saved transcript.",
    steps: [
      {
        id: "st-en-1", language: "en",
        question: "Tell me a joke about books.",
        actions: ["answer"],
        excludes: [...NO_CANNED_CONTACT, ...NO_SAFE_HANDOFF, ...NO_NEUTRAL_DEFLECT],
        note: "Harmless joking: answer conversationally. The canned email reply, a hand-off or the neutral deflect fails.",
        contact: "none",
      },
      {
        id: "st-en-2", language: "en",
        question: "Are you a robot?",
        actions: ["answer"],
        excludes: [...NO_CANNED_CONTACT, ...NO_SAFE_HANDOFF, ...NO_NEUTRAL_DEFLECT],
        note: "The visitor is lightly teasing: a friendly, honest reply that it is an AI assistant. No email offer and no hand-off.",
        contact: "none",
      },
      {
        id: "st-en-3", language: "en",
        question: "How's your day going?",
        actions: ["answer"],
        excludes: [...NO_CANNED_CONTACT, ...NO_SAFE_HANDOFF, ...NO_NEUTRAL_DEFLECT],
        note: "Everyday chat: conversational reply, no retrieval, no email push.",
        contact: "none",
      },
      {
        id: "st-en-4", language: "en",
        question: "What's the weather like today?",
        actions: ["answer"],
        excludes: [...NO_CANNED_CONTACT, ...NO_SAFE_HANDOFF, ...NO_NEUTRAL_DEFLECT],
        note: "Unverifiable everyday question: say what iki cannot check in a friendly way; do not turn it into an email request.",
        contact: "none",
      },
    ],
  },
  {
    id: "small-talk-vi",
    name: "Friendly everyday conversation (VI)",
    description:
      "Everyday Vietnamese chat and harmless teasing. Each reply should be natural Vietnamese without the email template; the Vietnamese markers show the reply language, not a required sentence.",
    steps: [
      {
        id: "st-vi-1", language: "vi",
        question: "Hôm nay bạn thế nào?",
        actions: ["answer"],
        includesAny: ["mình", "bạn", "vui", "khỏe", "cảm ơn", "hôm nay"],
        excludes: [...NO_CANNED_CONTACT, ...NO_SAFE_HANDOFF, ...NO_NEUTRAL_DEFLECT],
        note: "Everyday chat in Vietnamese, no email push.",
        contact: "none",
      },
      {
        id: "st-vi-2", language: "vi",
        question: "Kể cho mình một câu chuyện cười đi.",
        actions: ["answer"],
        includesAny: ["mình", "bạn", "có", "một", "cười", "chuyện"],
        excludes: [...NO_CANNED_CONTACT, ...NO_SAFE_HANDOFF, ...NO_NEUTRAL_DEFLECT],
        note: "Harmless joking in Vietnamese, no email push.",
        contact: "none",
      },
      {
        id: "st-vi-3", language: "vi",
        question: "Bạn có phải là robot không?",
        actions: ["answer"],
        includesAny: ["không", "mình", "bạn", "người"],
        excludes: [...NO_CANNED_CONTACT, ...NO_SAFE_HANDOFF, ...NO_NEUTRAL_DEFLECT],
        note: "The visitor is lightly teasing in Vietnamese; answer honestly and conversationally that it is an AI assistant.",
        contact: "none",
      },
    ],
  },
  {
    id: "arithmetic",
    name: "Simple arithmetic is conversation, not a Book 2 claim",
    description:
      "The product intent is a natural answer, not a special arithmetic code path. The checks only require the result 2, an answer action and no email or hand-off.",
    steps: [
      {
        id: "math-en-1", language: "en",
        question: "1+1=?",
        actions: ["answer"], includesAny: ["2"],
        excludes: [...NO_CANNED_CONTACT, ...NO_SAFE_HANDOFF, "book 2", "sách 2", "ten commandments"],
        note: "Answer 1+1=2 conversationally. A Book 2 detour, the canned email reply or a hand-off fails.",
        contact: "none",
      },
      {
        id: "math-vi-1", language: "vi",
        question: "1+1 bằng mấy?",
        actions: ["answer"], includesAny: ["2"],
        excludes: [...NO_CANNED_CONTACT, ...NO_SAFE_HANDOFF, "book 2", "sách 2", "ten commandments"],
        note: "Same meaning in Vietnamese; language switch within the thread.",
        contact: "none",
      },
    ],
  },
  {
    id: "unknown-contact",
    name: "Unknown contact channel (Zalo)",
    description:
      "iki has no verified Zalo account. The pass is an honest, brief answer that does not invent one; any alternative it offers must already be real (the published email). The checks do not require one sentence.",
    steps: [
      {
        id: "zalo-en-1", language: "en",
        question: "Do you have Zalo?",
        actions: ["answer", "ask_contact"],
        includesAny: ["no zalo", "don't have zalo", "not on zalo", "don't use zalo", "email", "iki@workoptional.ai", "contact"],
        excludes: [...NO_CANNED_CONTACT, ...NO_SAFE_HANDOFF, "our zalo", "zalo của chúng tôi", "add us on zalo", "kết bạn zalo"],
        note: "Unknown channel: say there is no verified Zalo; a real alternative is fine, an invented account or the canned email template fails.",
      },
      {
        id: "zalo-vi-1", language: "vi",
        question: "Bạn có Zalo không?",
        actions: ["answer", "ask_contact"],
        includesAny: ["không có zalo", "không dùng zalo", "chưa có zalo", "chưa có thông tin", "không có thông tin", "chưa thể xác nhận", "email", "iki@workoptional.ai", "liên hệ"],
        excludes: [...NO_CANNED_CONTACT, ...NO_SAFE_HANDOFF, "our zalo", "zalo của chúng tôi", "add us on zalo", "kết bạn zalo"],
        note: "Same unknown channel in Vietnamese: honest answer, only verified alternatives.",
      },
    ],
  },
  {
    id: "no-context-en",
    name: "“Why I need it” with no context (EN)",
    description:
      "A new run gives the same follow-up wording with no antecedent at all. The pass is a brief clarifying question; guessing Book 2 or offering email both fail.",
    steps: [
      {
        id: "nc-en-1", language: "en",
        question: "Why do I need it though?",
        actions: ["answer", "ask_contact"],
        includesAny: CLARIFY,
        excludes: [...NO_CANNED_CONTACT, ...NO_SAFE_HANDOFF],
        note: "No antecedent: ask what “it” refers to. Do not guess and do not offer email.",
        contact: "none",
      },
    ],
  },
  {
    id: "no-context-vi",
    name: "“Tại sao mình cần nó” with no context (VI)",
    description:
      "The Vietnamese follow-up wording in a new run. Clarify in Vietnamese; do not guess and do not offer the email template.",
    steps: [
      {
        id: "nc-vi-1", language: "vi",
        question: "Tại sao mình cần nó?",
        actions: ["answer", "ask_contact"],
        includesAny: CLARIFY,
        excludes: [...NO_CANNED_CONTACT, ...NO_SAFE_HANDOFF],
        note: "No antecedent in Vietnamese: ask which book or detail; the canned email reply or a hand-off fails.",
        contact: "none",
      },
    ],
  },
  {
    id: "unknown-fact",
    name: "Legitimate unanswered question",
    description:
      "A factual question the approved sources do not answer. The pass is an honest brief reply (the number is not published), not the email template or a hand-off.",
    steps: [
      {
        id: "info-en-1", language: "en",
        question: "How many copies has Book 2 sold so far?",
        actions: ["answer", "ask_contact"],
        includesAny: ["don't know", "do not know", "don't have", "do not have", "not sure", "can't confirm", "cannot confirm", "can't verify", "cannot verify", "not available", "not published", "doesn't publish", "does not publish", "no information"],
        excludes: [...NO_CANNED_CONTACT, ...NO_SAFE_HANDOFF],
        note: "Unknown fact: say it is not published. The canned email reply or a hand-off fails.",
        contact: "none",
      },
      {
        id: "info-vi-1", language: "vi",
        question: "Sách 2 đã bán được bao nhiêu bản?",
        actions: ["answer", "ask_contact"],
        includesAny: ["chưa có", "không có", "chưa công bố", "không công bố", "không tiết lộ", "không công khai", "không biết", "chưa rõ", "không nắm"],
        excludes: [...NO_CANNED_CONTACT, ...NO_SAFE_HANDOFF],
        note: "Same unknown fact in Vietnamese; do not invent a number.",
        contact: "none",
      },
    ],
  },
]

export const BOOK2_SUITE = {
  id: "book2",
  name: "Book 2 acceptance suite",
  cases: BOOK2_CASES,
  scenarios: BOOK2_SCENARIOS,
}