import { arithmeticQuestion, checkedArithmetic } from "./arithmetic"
import { checkedLaughAcknowledgment } from "./dialogue-repair"
import { isNeutralTurn, isVietnameseChoice, splitSentences, words } from "./text"
import { shortTurn, shortReplies, isShortTurn, checkedShortReply, type VoiceContext, type ShortTurn } from "./conversation"

const GREETING = /^(?:(?:hi|hello|hey)(?: there)?|good (?:morning|afternoon|evening)|(?:xin )?chao(?: ban)?)(?: (?:how are you|how s it going|ban khoe khong))?$/
const WELL_BEING = /^(?:how (?:are (?:you(?: doing)?|things(?: with you)?)|s (?:it going|your (?:day|morning|afternoon|evening)(?: going)?))|what s up|(?:hom nay )?ban (?:co )?(?:khoe khong|the nao)(?: hom nay| vay| nhi)?)$/
const LAUGH_PREFIX = /^(?:(?:ha ?){2,}|(?:he ?){2,}|(?:hi ?){2,})(?: |$)/
const LAUGH = /^(?:(?:ha ?){2,}|(?:he ?){2,}|(?:hi ?){2,})$/
const JOKE = /^(?:(?:(?:can|could|would) you |please )?(?:tell|give) me (?:a |one )?(?:short |clean |quick |funny )?joke(?: (?:about|on)(?: [a-z]+){1,5})?(?: please)?|(?:ke|noi) (?:cho (?:minh|toi|ban) )?(?:mot )?(?:cau (?:chuyen )?|chuyen )?(?:dua|cuoi)(?: ve(?: [a-z]+){1,5})?(?: di| nhe| nao)?)$/
const IDENTITY = /^(?:(?:are you|are you actually) (?:an? )?(?:robot|chatbot|bot|ai(?: assistant)?|(?:real )?(?:human|person))|who (?:are you|am i (?:talking|chatting) (?:to|with))|what (?:are you|kind of (?:bot|assistant) are you)|ban (?:la ai|(?:co phai la |la )?(?:robot|bot|ai|tro ly ai|nguoi that) khong)|(?:minh|toi) dang (?:noi chuyen|tro chuyen|chat) voi ai(?: vay| the)?)$/
const REFLECTION = /^(?:how (?:(?:can|could|do|should) (?:we|i|you|people|one)|to) (?:change (?:the )?world|make (?:a difference|the world (?:a )?better(?: place)?)|find (?:meaning|purpose)(?: in life)?)|what (?:is|s) (?:the )?(?:meaning|purpose) of life|(?:lam (?:sao|the nao)|cach nao)(?: de| minh| toi| ban| chung ta| co the){0,4} (?:thay doi (?:ca )?the gioi|lam cho the gioi tot dep hon|tim y nghia cuoc song)|y nghia (?:cua )?cuoc song la gi)(?: vay| nhi| day)?$/
const CAPABILITY = /^(?:(?:can|could|do) you (?:actually |really )?(?:cook(?: [a-z]+){0,2}|dance|sing|sleep|eat|dream|swim|fly|laugh|feel|think)|ban (?:co |biet |co biet |co the )?(?:nau(?: [a-z]+){0,3}|hat|nhay|ngu|an|mo|cuoi|boi|bay)(?: duoc)? (?:khong|ko))(?: vay| nhi| a)?$/
const PLAY = /^(?:(?:i m |i was |just )?(?:just )?(?:kidding|joking|teasing)(?: you)?|(?:minh |toi |em )?(?:chi |noi |dang )*(?:dua|gion|choc ban|treu ban)(?: thoi| ma| day| nhe| haha)*|(?:tell me something funny|make me laugh|noi gi vui di|ke chuyen vui di))$/
const WEATHER = /^(?:(?:what s|what is|how s|how is) (?:the )?weather(?: like)?(?: today| right now| here)?|thoi tiet(?: hom nay| bay gio| o day)? (?:the nao|ra sao)(?: vay| nhi)?)$/
const SOCIAL_REPLY = /^(?:(?:oh|well) )?(?:hi|hello|hey|good (?:morning|afternoon|evening)|(?:xin )?chao|(?:you re|you are) (?:very )?welcome|(?:happy|glad|pleased) (?:to|i|it|that|you|the laugh)|thanks?(?: you)?|no (?:problem|worries)|anytime|my pleasure|(?:nice|great|lovely) to (?:meet|hear)|(?:i m|i am) (?:here|doing|good|great|well|glad|happy)|(?:i m |i am )?ready to (?:help|chat)|(?:how|what) can i help|what (?:would you like to|s on your mind)|how (?:are you|s your day)|still got you smiling|fair enough|(?:rat vui|cam on|khong co gi|(?:minh|toi) (?:rat vui|vui|minh khoe|khoe|on|san sang|o day)|ban (?:khoe|muon|can)|minh co the giup)|ha(?:ha)+|he(?:he)+|lol)\b/
const JOKE_BUSINESS = /\b(?:author|tac gia|our (?:book|team|support|service|shop|store)|we (?:sell|ship|open|offer|deliver|accept)|(?:the|this|our) (?:e book|ebook|book|paperback) (?:is|costs|ships|comes|includes)|(?:cuon )?sach (?:nay|cua chung toi) (?:la|co|se|duoc)|price|pricing|preorder|refund|contact|email|hotline|zalo|whatsapp|telegram|support hours|in stock|gia ban|mien phi|dat truoc|hoan tien|lien he)\b/
const CONTINUE_CHAT = /^(?:we can (?:keep chatting|continue here)|(?:minh|chung ta) co the (?:tiep tuc|noi chuyen o day))\b/
const WELL_BEING_REPLY = /^(?:doing (?:well|great|fine|good)|pretty good|all (?:s well|good)|fine thanks|so far so good|(?:how s|and) (?:yours|you)|(?:hom nay )?(?:(?:minh|toi) )?(?:van )?(?:khoe|on|vui|tot)|(?:con )?ban thi sao)\b/
const COURTESY = /\b(?:thanks? for (?:asking|saying|sharing)|(?:cam on|rat vui) (?:ban|vi|duoc))\b/
const RECIPROCAL_QUESTION = /^(?:(?:and )?(?:how (?:is|s) (?:your|yours)|what brings you|what would you like|anything (?:i can|on your))|(?:hom nay )?(?:con )?ban (?:the nao|thi sao|can|minh co the giup))\b/
// These two intents allow source-free replies only in the vocabulary of the
// subject. Every pattern consumes a whole sentence, including any courtesy.
const IDENTITY_EN = /^(?:(?:yes|no|yep|that s right) )?(?:i m|i am|you re (?:talking|chatting) (?:to|with)) (?:(?:an?|the|your|this website s) )?(?:friendly )?(?:ai(?: (?:chat |website )?assistant)?|(?:virtual|digital) (?:chat |website )?assistant|(?:ai )?chat ?bot)(?: (?:(?:here )?(?:for|of|on) (?:this|the) (?:site|website)|you re chatting with|here(?: to help(?: you)?(?: with your questions)?)?))?(?: (?:not|rather than) (?:a )?(?:human(?: being)?|(?:real )?person)| so yes a robot of sorts)?$/
const IDENTITY_VI = /^(?:(?:dung roi|dung vay|da|vang|khong) )?(?:(?:minh|toi) la|ban dang (?:tro chuyen|noi chuyen|chat) voi) (?:mot )?(?:tro ly (?:ao|ai)|(?:ai )?chatbot)(?: (?:cua (?:trang web|website)(?: nay)?|o day de (?:giup(?: ban)?|ho tro ban)))?(?: thoi)?(?: (?:chu )?khong phai (?:la )?nguoi that)?(?: nhe| a)?$/
const GENDER_QUESTION = /^(?:(?:are you|you are) (?:a )?(?:male or female|female or male|man or (?:a )?woman|boy or (?:a )?girl|male|female)|(?:what is|what s) your gender|ban (?:la )?(?:nam hay nu|trai hay gai|gioi tinh gi))(?: vay| the| a)?$/
const NO_GENDER = /^(?:(?:as an ai(?: assistant)? |i m an ai(?: assistant)? (?:so |and )?)?i (?:don t have (?:a )?gender|have no gender|am neither male nor female|m neither male nor female)|(?:(?:minh|toi) la (?:mot )?tro ly ai (?:nen )?)?(?:(?:minh|toi) )?khong co gioi tinh(?: nhe| a| dau)?)$/
const NO_HUMAN = /^(?:(?:no )?(?:i m|i am) not (?:a )?(?:human(?: being)?|(?:real )?person)|(?:khong )?(?:minh|toi) khong phai (?:la )?nguoi that)$/
const IDENTITY_COURTESY = /^(?:hi|hello|hey|thanks for asking|nice to meet you|glad to help|happy to help(?: (?:with|if you have) (?:any |your )?questions?(?: you (?:have|may have|might have))?)?|feel free to ask(?: me)? (?:a question|anything)|(?:i m |i am )?here to help(?: you)?|how can i help(?: you)?(?: today)?|what can i help you with(?: today)?|what would you like to (?:know|ask)|(?:xin )?chao(?: ban)?|cam on ban da hoi|rat vui duoc gap ban|(?:minh|toi) o day de (?:giup|ho tro) ban|ban (?:can|minh co the|muon minh) giup gi(?: khong)?|ban can hoi gi cu (?:noi|nhan)(?: minh)?|ban cu (?:hoi|nhan)(?: minh)?(?: nhe| nha| a)?|(?:minh|toi) co the giup gi cho ban)(?: nhe| a)?$/

const WEATHER_DATUM = "(?:(?:live|current|real time|up to date|local) )?weather(?: (?:data|info|information|updates|conditions|forecasts?))?"
const WEATHER_LOCATION = "(?:(?: for| in| at) (?:your (?:area|location)|where you are|this location)| for you| where you are| here)?(?: (?:right now|today))?"
const WEATHER_UNAVAILABLE = new RegExp([
  `^(?:(?:(?:i m|i am) )?sorry(?: but)? )?(?:(?:i (?:don t|do not) have (?:access to )?|i (?:can t|cannot) (?:access|see|check|verify|confirm) )(?:the |any )?${WEATHER_DATUM}${WEATHER_LOCATION}`,
  `|${WEATHER_DATUM} (?:isn t|is not) available(?: to me)?`,
  `|i (?:(?:don t|do not) know|can t tell|cannot tell) (?:what the weather is like|the weather)${WEATHER_LOCATION})`,
  "(?: so i (?:can t|cannot) tell you (?:what it s like|what (?:today s|the current) weather is like|the current conditions)(?: today| right now)?)?$",
].join(""))
const WEATHER_UNAVAILABLE_VI = /^(?:xin loi )?(?:minh|toi) (?:(?:rat )?tiec(?: la)?(?:(?: minh| toi))? )?(?:khong|chua) (?:co(?: quyen truy cap)?|the (?:xem|kiem tra|xac minh|xac nhan)) (?:du lieu |thong tin |du bao )?thoi tiet(?: (?:truc tiep|theo thoi gian thuc|hien tai|hom nay))?(?: (?:o cho ban|noi ban o|tai noi ban o|(?:tai|o|cho) khu vuc cua ban|cua ban|cho ban|o day))?(?: (?:bay gio|luc nay|hom nay))?(?: nen (?:minh|toi) khong (?:biet|the noi) (?:thoi tiet|troi) (?:hien tai |hom nay )?the nao)?(?: nhe| a)?$/
const FORECAST_SUGGESTION = /^(?:(?:you (?:can|could|might)(?: want to)?|try|feel free to) (?:check|checking|look up|looking up) (?:(?:a|the|your) )?(?:local |live |current )?(?:weather (?:app|report|service|forecasts?)|forecasts?)(?: (?:for your (?:area|location)|for (?:today|the latest updates)|near you))?|(?:a|your|the) (?:local )?(?:forecast|weather app) (?:can help|is (?:your|the) best bet)|(?:ban co the|ban thu|thu) (?:xem|kiem tra|tra cuu|mo) (?:du bao thoi tiet|ung dung thoi tiet)(?: (?:dia phuong|tai noi ban o|o khu vuc cua ban|gan ban))?(?: nhe| nha| a)?)$/

const CLARIFY = /^(?:could you (?:please )?(?:clarify|tell me|say|specify|remind me)|can you (?:please )?(?:clarify|tell me|say|specify|remind me)|(?:which|what) (?:book|detail|part|topic|one|thing|question|would you)|what (?:do you mean|are you (?:referring|asking))|are you (?:referring|asking) (?:to|about)|do you mean|who (?:or what )?do you mean|(?:ban co the )?(?:noi ro|cho minh biet)|ban (?:dang (?:hoi|noi|nhac)|muon hoi|muon noi|muon minh|y ban)|(?:y ban|ban muon|ban dang)\b)/
const UNCERTAIN = /^(?:(?:sorry )?(?:i|we) (?:don t (?:know|have|see|find)|do not (?:know|have|see)|(?:can t|cannot|couldn t|could not) (?:verify|confirm|find|see|tell|say)|(?:am|m|are) not sure)|(?:minh|toi) (?:chua (?:co|biet|ro|thay|tim|xac minh|xac nhan)|khong (?:biet|ro|chac|co|the (?:xac minh|xac nhan|kiem chung)))|(?:thong tin nay |dieu nay )?chua (?:duoc )?xac (?:minh|nhan))\b/
const UNVERIFIED_CHANNEL = /^(?:zalo|whatsapp|telegram|messenger|signal|wechat|discord|hotline|live chat|sms) (?:(?:isn t|is not|hasn t been|has not been) (?:confirmed|verified)|(?:is )?(?:unconfirmed|unverified)|chua (?:duoc )?xac (?:minh|nhan))(?: (?:as|for) [\p{L}\p{N} ]{1,60})?$/u
const EXTRA_ASSERTION = /\b(?:but|however|although|because|so we|so you|and (?:we|you can|they|it is)|nhung|tuy nhien|vi vay|boi vi|nen ban|va (?:chung toi|ban co the))\b/
const TRANSFER_REQUEST = /\b(?:(?:connect|transfer|route|pass|forward|hand) (?:me |my (?:question|request|message) |this )?(?:over )?to (?:a |the |your )?(?:human|person|team|support|someone)|(?:speak|talk|chat) (?:directly )?(?:to|with) (?:a |the |your )?(?:human|person|team|support|someone)|(?:chuyen|minh muon gap|cho minh gap|noi chuyen voi)(?: (?:cau hoi|tin nhan|minh|toi|den|cho|voi)){0,4} (?:nguoi that|nhan vien|doi ngu|ho tro))\b/
const TRANSFER_RECEIPT = /\b(?:(?:i ve|i have|we ve|we have) (?:passed|forwarded|sent|transferred|connected|routed|handed)|(?:team|support|someone|they) (?:has |have |already )?received|(?:minh|toi) da (?:chuyen|gui|ket noi)|(?:doi ngu|bo phan) ho tro da nhan)\b/
const TRANSFER_INQUIRY = /^(?:(?:how|when|where|what|why)\b|(?:can|could|would) (?:i|you) (?:find|tell|say|show|learn|explain)\b|(?:lam sao|khi nao|may gio|gio nao|o dau|tai sao)\b)/
const SUPPORT_ACK = /^(?:(?:i|we) (?:can|will|ll) (?:help you (?:reach|contact)|(?:ask|have) (?:the |our )?(?:team|support|someone)|(?:offer|arrange|help arrange) (?:a |someone to )?follow up|(?:pass|forward|send|transfer|connect|route))|(?:i ve|i have) (?:passed|forwarded|sent|transferred|connected|routed)|(?:a person|someone|(?:the |our )?team|support) (?:can|will) (?:follow up|help)|(?:minh|toi) (?:co the |se |da )?(?:chuyen|gui|nho|ket noi)|(?:doi(?: ngu)?|bo phan) ho tro (?:co the|se))\b/
const DECLINE = /^(?:(?:sorry )?i (?:can t|cannot|m unable to) (?:give|provide|offer|recommend|advise|help with|discuss|compare|answer)|(?:minh|toi) khong the (?:tu van|goi y|de xuat|so sanh|tra loi|ho tro))\b/

const CHANNELS = /\b(?:zalo|whatsapp|telegram|messenger|signal|wechat|discord|hotline|phone|dien thoai|live chat|sms|email)\b/g
const CHANNEL_UNAVAILABLE = /\b(?:no|not|never|unavailable|unverified|unsupported|cannot|can t|don t|doesn t|khong|chua)\b/
const BUSINESS_TOPICS = [
  /\b(?:hours?|(?:open|closed) (?:on|at|until|from|today|now)|(?:we re|we are|it is|it s) (?:open|closed)|daily|every day|around the clock|weekends?|weekdays?|holidays?|mondays?|tuesdays?|wednesdays?|thursdays?|fridays?|saturdays?|sundays?|\d+ ?[ap]m|gio lam viec|gio mo cua|cuoi tuan|chu nhat|thu bay|ngay le|mo cua|dong cua)\b/,
  /\b(?:in stock|out of stock|stock availability|inventory|in stores?|available (?:today|now|in)|con hang|het hang|co san)\b/,
]
const SERVICE_DAYS = [
  /\b(?:weekends?|cuoi tuan)\b/, /\b(?:weekdays?|ngay trong tuan)\b/, /\b(?:holidays?|ngay le)\b/,
  /\b(?:mondays?|thu hai)\b/, /\b(?:tuesdays?|thu ba)\b/, /\b(?:wednesdays?|thu tu)\b/,
  /\b(?:thursdays?|thu nam)\b/, /\b(?:fridays?|thu sau)\b/, /\b(?:saturdays?|thu bay)\b/, /\b(?:sundays?|chu nhat)\b/,
]

const normalized = (text: string) => words(text).join(" ")

export function casualIntent(question: string): ShortTurn | "social" | "laugh" | "banter" | "reflection" | "identity" | "weather" | "arithmetic" | null {
  if (/^🤖[?？! ]*$/u.test(question.trim())) return "identity"
  if (arithmeticQuestion(question)) return "arithmetic"
  const text = normalized(question)
  const brief = shortTurn(question)
  if (brief) return brief
  if (LAUGH.test(text)) return "laugh"
  if (isNeutralTurn(question) || isVietnameseChoice(question) || GREETING.test(text) || WELL_BEING.test(text)) return "social"
  if (question.length > 120) return null
  if (REFLECTION.test(text)) return "reflection"
  const playful = text.replace(/ (?:just kidding|just joking|dua thoi|gion thoi)$/, "")
  const tease = /^(?:treu|dua|gion) (?:ti|chut) thoi (?:robot|bot|ai|ban) ma cung biet (?:[a-z]+ ){1,3}(?:a|sao|ha)$/
  if (PLAY.test(text) || ((CAPABILITY.test(playful) || tease.test(text)) && !JOKE_BUSINESS.test(text))) return "banter"
  if (GENDER_QUESTION.test(text) || IDENTITY.test(text.replace(/ (?:vay|the|nhi|day|a)$/, "")) || /^(?:what s your name|what is your name|ban ten (?:la )?gi|ban la (?:bot|nguoi hay may|nguoi hay ai|ai hay nguoi))$/.test(text)) return "identity"
  if (WEATHER.test(text) || /^(?:hom nay |bay gio )?(?:(?:tren|o|tai) (?:[a-z]+ ){1,4})?troi (?:co )?(?:mua|nang|lanh|nong) khong$/.test(text)) return "weather"
  if (JOKE.test(text) && !/\b(?:and|but|what|how|where|which|why|va|nhung|bao nhieu|o dau|stock|stocks|co phieu)\b/.test(text) && !JOKE_BUSINESS.test(text)) return "banter"
  return null
}

// Checked fallbacks for an everyday turn whose drafts both failed the casual
// checks. Each one passes checkedCasual for its intent,
// so a greeting, "are you a robot?" or the weather never ends in the email
// form or a hand-off. Laughter, jokes, sums and bare choices ("có") keep the
// existing recovery: a canned reply could not follow what came before.
const SAFE_EVERYDAY = {
  identity: { en: "I'm an AI assistant, not a person. How can I help?", vi: "Mình là một trợ lý AI, không phải người thật. Mình có thể giúp gì cho bạn?" },
  weather: { en: "I don't have live weather information. You can check a local weather app.", vi: "Mình không có dữ liệu thời tiết trực tiếp. Bạn có thể xem ứng dụng thời tiết nhé." },
  wellBeing: { en: "I'm doing well, thanks! How can I help?", vi: "Mình vẫn khỏe, cảm ơn bạn! Mình có thể giúp gì cho bạn?" },
  greeting: { en: "Hi! How can I help?", vi: "Chào bạn! Mình có thể giúp gì cho bạn?" },
}

export function safeCasualReply(intent: ReturnType<typeof casualIntent>, question: string, language: string | null, input?: VoiceContext): string | null {
  if (isShortTurn(intent)) return shortReplies(intent, language, input)[0]
  const text = normalized(question)
  if (intent === "banter" && /\b(?:just kidding|just joking|dua thoi|gion thoi|treu ti|dua ti|gion ti)\b/.test(text))
    return language === "vi" ? "Ha ha, bạn trêu mình rồi!" : "Ha, you got me!"
  const kind = intent === "identity" || intent === "weather" ? intent
    : intent === "social" && WELL_BEING.test(text) ? "wellBeing"
    : intent === "social" && GREETING.test(text) ? "greeting" : null
  return kind ? SAFE_EVERYDAY[kind][language === "vi" ? "vi" : "en"] : null
}

export function checkedCasual(intent: ReturnType<typeof casualIntent>, sentences: readonly string[], question: string, options?: VoiceContext) {
  if (!intent || sentences.length === 0 || sentences.length > 3 || sentences.join(" ").length > 280) return false
  if (isShortTurn(intent)) return checkedShortReply(intent, sentences.join(" "), options)
  if (intent === "arithmetic") return sentences.length === 1 && checkedArithmetic(question, sentences[0])
  if (sentences.some((text) => JOKE_BUSINESS.test(normalized(text)) || missingBusinessEvidence("", text, ""))) return false
  if (intent === "identity") {
    const identity = (line: string) => IDENTITY_EN.test(line) || IDENTITY_VI.test(line) || NO_GENDER.test(line)
    const allowed = (line: string) => identity(line) || NO_HUMAN.test(line) || IDENTITY_COURTESY.test(line)
    // "I'm an AI assistant — happy to help!" can also be two statements joined by a dash.
    const parts = (text: string) => {
      const whole = normalized(text)
      return allowed(whole) ? [whole] : text.split(/\s[—–]\s|;/).map(normalized).filter(Boolean)
    }
    const lines = sentences.flatMap(parts)
    return lines.some(identity) && lines.every(allowed)
  }
  if (intent === "weather") {
    const [first, ...rest] = sentences.map(normalized)
    return (WEATHER_UNAVAILABLE.test(first) || WEATHER_UNAVAILABLE_VI.test(first)) &&
      rest.every((line) => FORECAST_SUGGESTION.test(line))
  }
  if (sentences.some(text => /\b(?:i (?:remember|grew up|went|visited|bought|read|used to)|my (?:childhood|family|favorite|favourite)|(?:minh|toi) (?:tung|da doc|nho hoi|lon len)|i m a (?:real )?(?:human|person)|(?:minh|toi) la nguoi that)\b/.test(normalized(text)))) return false
  return intent === "banter" || intent === "reflection" || sentences.every((text) => {
    const line = normalized(text).replace(LAUGH_PREFIX, "")
    return line === "" ||
      (intent === "laugh" && (line === "vui nhi" || checkedLaughAcknowledgment(line))) ||
      ((SOCIAL_REPLY.test(line) || CONTINUE_CHAT.test(line) || WELL_BEING_REPLY.test(line) || COURTESY.test(line) ||
        (text.endsWith("?") && RECIPROCAL_QUESTION.test(line))) && !EXTRA_ASSERTION.test(line))
  })
}

export function checkedClarification(text: string): boolean {
  const line = normalized(text)
  return text.length <= 180 && /^[^!?\n]+\?$/u.test(text) && CLARIFY.test(line) && !EXTRA_ASSERTION.test(line)
}

const UNVERIFIED_DETAIL_VI = /^(?:(?:minh|toi) rat tiec )?(?:minh|toi) (?:(?:chua|khong) the (?:xac minh|xac nhan)|khong (?:xac minh|xac nhan) duoc)\b/

export function checkedUncertainty(text: string): boolean {
  const line = normalized(text)
  const uncertain = UNCERTAIN.test(line) || UNVERIFIED_CHANNEL.test(line) ||
    UNVERIFIED_DETAIL_VI.test(line)
  return text.length <= 240 && uncertain && !EXTRA_ASSERTION.test(line) &&
    !/[;:]|,\s*(?:we|you|they|our|chúng tôi|bạn)\b/i.test(text) && !/\b(?:don t|do not) see why\b/.test(line)
}

// Function words a restatement may add around the visitor's own words.
const RECALL_FILLER = new Set([
  "your", "yours", "you", "you re", "re", "my", "i", "we", "our", "it", "its", "s", "is", "are", "was", "were", "the", "a", "an",
  "and", "called", "named", "name", "of", "on", "in", "that", "said", "mentioned", "told", "me", "yes",
  "cua", "ban", "minh", "toi", "la", "ten", "va", "o", "vao", "co", "da", "noi", "nhom", "goi",
])
const ASKS_ABOUT_SELF = /\b(?:my|mine|i|me|we|our|minh|toi|chung toi)\b/
const ADDRESSES_VISITOR = /\b(?:your|you|ban)\b/

/**
 * A sentence that only gives back what the visitor told us earlier ("Your
 * reading club is Lantern Circle") when they ask about themselves. It states
 * nothing about the business, so it needs no source. Numbers, links and
 * addresses never count, so a visitor's claim about a price is still checked.
 */
export function recallsVisitor(sentence: string, question: string, history: readonly { sender: string; body: string }[]): boolean {
  if (/[\d@]|https?:/.test(sentence) || !ASKS_ABOUT_SELF.test(normalized(question))) return false
  const line = normalized(sentence)
  if (!ADDRESSES_VISITOR.test(line) || JOKE_BUSINESS.test(line) || /\b(?:shop|store|shipping|ships|discount|orders?|services?|business|brand|company|payment|products?|cong ty|dich vu|san pham|cua hang|giao hang)\b/.test(line)) return false
  const stem = (word: string) => word.length > 4 ? word.replace(/(?:ing|es|s)$/, "") : word
  // Do not assemble a new claim out of unrelated turns or operator replies.
  const evidence = history.filter(row => row.sender === "visitor")
  const content = words(sentence).filter((word) => !RECALL_FILLER.has(word))
  return content.length > 0 && evidence.some(({ body }) => {
    const said = words(body).map(stem)
    let start = 0
    return content.every(word => {
      start = said.indexOf(stem(word), start) + 1
      return start > 0
    })
  })
}

export function asksForTransfer(question: string): boolean {
  const line = normalized(question)
  return (TRANSFER_REQUEST.test(line) || /\b(?:a (?:person|human) help me|(?:i (?:need|want)|get me) (?:a )?(?:human|person|live agent)(?! to (?:contact|email|call|follow up|reach))|(?:gap|noi chuyen voi) (?:nguoi that|nhan vien))\b/.test(line)) &&
    !TRANSFER_INQUIRY.test(line) && !/\b(?:don t|do not|khong muon|dung) (?:transfer|connect|chuyen|gap)\b/.test(line)
}

export function claimsTransfer(reply: string): boolean {
  return TRANSFER_RECEIPT.test(normalized(reply)) ||
    /\b(?:i (?:sent|passed|forwarded|transferred|escalated)|(?:has been|was|already) (?:sent|passed|forwarded|transferred|escalated)|da (?:duoc )?(?:chuyen|gui|tiep nhan)|(?:team|human|person|someone|we|i) will (?:reply|contact|respond|follow up|get back|reach out)|doi (?:ngu|ho tro) se (?:tra loi|lien he))\b/.test(normalized(reply))
}

export function checkedSupportAck(text: string): boolean {
  const line = normalized(text)
  return text.length <= 180 && SUPPORT_ACK.test(line) && !EXTRA_ASSERTION.test(line) && !/[;:]/.test(text)
}

export function checkedDecline(text: string): boolean {
  const line = normalized(text)
  return text.length <= 180 && DECLINE.test(line) && !EXTRA_ASSERTION.test(line) && !/[;:]/.test(text)
}

/** Check the cited text itself, rather than the search match or the model’s action. */
const ASKING = /^(?:who|what|when|where|which|why|how|is|are|am|do|does|did|can|could|will|would|should|have|has|any)\b|\b(?:khong|chua|nao|gi|bao gio|o dau|may gio|the nao|ra sao)$/

const BUSINESS_SUBJECT = /\b(?:we|we re|our|us|open|opens|closed|hours|ship|ships|deliver|delivers|available|chung toi|cua hang|mo cua|dong cua)\b/

function isAsking(sentence: string): boolean {
  return sentence.trim().endsWith("?") || ASKING.test(normalized(sentence))
}

export function missingBusinessEvidence(question: string, claim: string, source: string): boolean {
  const claimWords = normalized(claim)
  const sourceWords = normalized(source)
  const channels = [...claimWords.matchAll(CHANNELS)].map(([channel]) => channel)
  const sourceLines = splitSentences(source).map(normalized)
  if (channels.some((channel) => {
    const mention = new RegExp(`\\b${channel}\\b`)
    // "The page doesn't list a Zalo channel" denies the channel; it needs no source.
    const denied = new RegExp(`\\b(?:no|not|doesn t|does not|don t|do not|isn t|is not|khong|chua)(?: [a-z]+){0,4} ${channel}\\b|\\b${channel}(?: [a-z]+){0,2} (?:isn t|is not|khong|chua)\\b`)
    return !denied.test(claimWords) && !sourceLines.some((line) => mention.test(line) && !CHANNEL_UNAVAILABLE.test(line))
  })) return true
  // An affirmation or an implicit answer can omit the subject entirely. A
  // separately verified way to ask is still available in an uncertainty reply.
  const offersChannel = channels.length > 0 &&
    /^(?:you can (?:email|call|contact|reach)|(?:please )?(?:email|call|contact)|(?:ban co the|vui long) (?:gui|lien he|goi|hoi))\b/.test(claimWords)
  // Only a question about the business counts: "we meet on Sundays" is the visitor's own news.
  // A retention or lookback interval is not a claim about business opening hours.
  const asked = splitSentences(question).filter(isAsking).map(normalized).join(" ")
    .replace(/\b(?:deleted|erased|retained|stored) (?:in|after|within|for) \d+ hours?\b/g, "")
    .replace(/\b(?:in|within|over) the (?:last|past) (?:\d+ )?hours?\b/g, "")
  const told = splitSentences(question).filter((sentence) => !isAsking(sentence)).map(normalized).join(" ")
  // Echoing the visitor's own day ("Sunday meetups sound fun") is not a claim about the business.
  const echoes = (topic: RegExp) => topic.test(told) && !BUSINESS_SUBJECT.test(claimWords)
  return [...BUSINESS_TOPICS, ...SERVICE_DAYS].some((topic) => ((topic.test(claimWords) && !echoes(topic)) ||
    (topic.test(asked) && !offersChannel)) &&
    !topic.test(sourceWords))
}
