import { words } from "./text"
import type { HistoryTurn, TurnInput } from "./types"

// Match whole turns only. An acknowledgment before a real request must
// leave the entire message available to retrieval and protected-topic checks.
const turns = {
  browse: /^(?:(?:no thanks|thanks|oh|no email|no) )?(?:i (?:m|am|was) )?(?:just|only) (?:browsing|looking(?: around)?|having a look)(?: thanks)?$|^(?:thoi )?(?:(?:minh|toi|em) )?(?:chi |dang )?(?:xem thu|xem qua|ngam nghia|xem cho biet|xem thoi)(?: thoi| nhe| a)?$/,
  thanks: /^(?:(?:ok|okay|got it|great|da|vang) )?(?:thanks?(?: you)?(?: again| a lot| so much| for your help| that helps| that helped)?|cam on(?: ban)?(?: nhieu)?)(?: nhe| nha| a)?$/,
  goodbye: /^(?:(?:thanks|thank you|ok|cam on(?: ban)?) )?(?:bye(?: bye)?|stop|never mind|nevermind|thoi dung lai|goodbye|see you(?: later)?|that s all(?: for now| bye)?|i m done|no thanks|tam biet(?: ban)?|hen gap lai|vay thoi|the thoi|du roi)(?: thanks| thank you| cam on(?: ban)?| nhe| nha| a)?$/,
  noEmail: /^(?:please )?(?:no email|please stop|don t email me|do not email me|stop asking for (?:my )?email|i (?:don t|do not|can t|cannot|won t|prefer not to|(?:would|d) rather not|don t want to|do not want to) (?:have|use|share|give|leave|provide) (?:my |an )?email(?: address)?(?: here)?(?: and i can t use email)?|i (?:m|am) (?:not comfortable|uncomfortable) (?:with )?(?:sharing|giving|leaving|providing) (?:my |an )?email(?: address)?)(?: please| thanks)?$|^(?:(?:hom nay|luc nay|hien tai) )?(?:(?:minh|toi|em) )?khong (?:muon |the |tien |can )?(?:co |dung |gui |cho |chia se |de lai )?(?:dia chi )?email(?: o day| tai day)?(?: dau| nhe| a)?$|^dung (?:hoi|xin) (?:dia chi )?email(?: nua)?(?: nhe| a)?$/,
  correction: /^(?:no )?(?:that (?:s|is) not what i (?:meant|asked)(?: for)?|you misunderstood(?: me)?|you got it wrong|that s wrong|you re not getting it|you re (?:not listening|repeating yourself)|this is frustrating|that didn t help|i already said that|ban (?:hieu sai(?: y)?|hieu nham(?: y)?|khong hieu y) (?:minh|toi)(?: roi)?|khong phai y (?:minh|toi)|(?:minh|toi) noi roi ma|sao ban cu lap lai(?: vay)?)$/,
  playful: /^(?:(?:ha ?ha|lol) )?(?:you re funny|you are funny|ban noi chuyen (?:vui|hay|hai huoc)(?: ghe| qua| that)?)$/,
  tease: /^(?:(?:ha ?ha|lol) )?(?:you (?:sound|talk|speak) (?:like (?:a robot|a bot|a textbook|an old man)|funny)|ban (?:noi chuyen|tra loi|noi) (?:cu )?nhu (?:mot |cai )?(?:[a-z]+ ){1,3}(?:vay|the|ay|ghe|qua|that)|ban noi chuyen nhu (?:ong cu non|robot|may))$/,
}

export type ShortTurn = keyof typeof turns
export type VoiceContext = Pick<TurnInput, "behaviour"> & { history?: readonly HistoryTurn[]; language?: string | null }

export function isShortTurn(intent: string | null): intent is ShortTurn {
  return !!intent && Object.hasOwn(turns, intent)
}

export function shortTurn(question: string) {
  if (question.length > 120) return null
  const line = words(question).join(" ")
  for (const kind of Object.keys(turns) as ShortTurn[]) {
    if (turns[kind].test(line)) return kind
  }
  return null
}

// Source-free replies are bounded to the exchange. The last variant also
// works in a professional voice. Never copy prior text into the system prompt.
const replies = {
  browse: { en: ["Take your time.", "No rush.", "Of course, take your time."], vi: ["Bạn cứ xem thong thả nhé.", "Cứ từ từ xem nhé.", "Anh/chị cứ thong thả xem ạ."] },
  thanks: { en: ["You're welcome!", "Anytime!", "My pleasure."], vi: ["Không có gì nhé!", "Rất vui được giúp bạn.", "Không có gì ạ."] },
  goodbye: { en: ["Take care!", "Bye for now!", "Have a good day."], vi: ["Hẹn gặp lại nhé!", "Chào bạn nhé!", "Chúc anh/chị một ngày tốt lành."] },
  noEmail: { en: ["No worries. We can keep chatting here.", "We can keep chatting here.", "Of course. We can continue here."], vi: ["Mình nói chuyện ở đây thôi nhé.", "Không sao, mình cứ trao đổi ở đây nhé.", "Chúng ta có thể tiếp tục trao đổi ở đây ạ."] },
  correction: { en: ["Sorry, I missed your point. What did I get wrong?", "Sorry, I misunderstood. Which part did I miss?", "I’m sorry I misunderstood. What did I miss?"], vi: ["Xin lỗi, mình hiểu nhầm rồi. Mình hiểu sai chỗ nào vậy?", "Mình xin lỗi. Ý bạn là gì nhỉ?", "Xin lỗi, tôi đã hiểu nhầm. Tôi hiểu sai phần nào ạ?"] },
  playful: { en: ["I’ll take that as a compliment.", "Glad that got a laugh!", "Glad you enjoyed that."], vi: ["Vậy là mình pha trò cũng tạm ổn nhỉ!", "Vui là được rồi!", "Rất vui vì anh/chị thích cách trò chuyện này."] },
  tease: { en: ["Fair enough, I’ll give the formalities a rest.", "Point taken. I’ll keep it light.", "I’ll keep it conversational."], vi: ["Có vẻ mình hơi trịnh trọng rồi nhỉ!", "Haha, mình sẽ thử nói gọn và vui hơn nhé!", "Tôi sẽ nói tự nhiên hơn."] },
}

export function shortReplies(kind: ShortTurn, language: string | null, input?: VoiceContext) {
  const choices = replies[kind][language === "vi" ? "vi" : "en"]
  const previous = input?.history?.at(-1)
  const fresh = choices.filter(line => previous?.sender !== "coco" || words(previous.body).join(" ") !== words(line).join(" "))
  if (input?.behaviour?.tone === "professional") return fresh.slice(-1)
  if (input?.behaviour?.tone === "warm" && kind === "thanks") return fresh.slice(1).concat(fresh[0])
  return fresh
}

// Allow a model paraphrase only if the entire sentence is a courtesy.
// This keeps the source-free exception closed to appended factual claims.
const courtesy = {
  browse: /^(?:of course |sure |no worries )?(?:take your time|feel free to (?:browse|look around)|no rush(?: at all)?|(?:ban )?cu (?:tu tu )?xem(?: thu| thoai mai| thong tha)?(?: nhe| nha)?)$/,
  thanks: /^(?:you re (?:very )?welcome|happy to help|glad (?:that helped|i could help)|my pleasure|khong co gi(?: dau)?(?: ban| nha| nhe| a)?|rat vui vi (?:da )?giup duoc ban)$/,
  goodbye: /^(?:bye|goodbye|take care|see you(?: later)?|have a (?:good|great|lovely) day|tam biet(?: ban)?|hen gap lai(?: ban)?(?: nhe| nha| a)?)$/,
}

export function checkedShortReply(kind: ShortTurn, reply: string, options?: VoiceContext) {
  if (kind !== "correction" && reply.includes("?")) return false
  const line = words(reply).join(" ")
  const choices = shortReplies(kind, options?.language ?? null, options)
  if (choices.some(choice => words(choice).join(" ") === line)) return true
  const previous = options?.history?.at(-1)
  if (previous?.sender === "coco" && words(previous.body).join(" ") === line) return false
  if (options?.behaviour?.tone === "professional") return false
  const vietnamese = /^(?:ban |cu |khong |rat |tam |hen )/.test(line)
  if (vietnamese !== (options?.language === "vi")) return false
  return (kind === "browse" || kind === "thanks" || kind === "goodbye") && courtesy[kind].test(line)
}

export function declinesEmail(body: string) {
  return /\b(?:(?:don t|do not) email me|stop asking for (?:my )?email|(?:don t want|prefer not) to (?:share|give|leave|provide) (?:my |an )?email|khong (?:can |muon (?:gui|chia se|de lai) (?:dia chi )?)?email)\b/.test(words(body).join(" "))
}
