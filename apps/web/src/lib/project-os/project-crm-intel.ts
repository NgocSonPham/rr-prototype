import type {
  BrandFieldInheritance,
  BrandFieldStatus,
  ConversationChannelKind,
  ConversationHandlerMode,
  ConversationIntel,
  LeadSmartIntel,
  LeadSourceChannel,
} from "./types"

function fold(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .trim()
}

function clampScore(value: number): number {
  return Math.max(0, Math.min(100, Math.round(value)))
}

function deriveConversationChannel(source?: string): ConversationChannelKind {
  const s = fold(source ?? "")
  if (s.includes("linkedin")) return "linkedin"
  if (s.includes("telegram") || /\btg\b/.test(s)) return "telegram"
  if (
    s.includes("facebook") ||
    s.includes("fanpage") ||
    s.includes("messenger") ||
    /\bfb\b/.test(s)
  ) {
    return "facebook"
  }
  if (s.includes("email") || s.includes("gmail") || s.includes("mail")) return "email"
  return "website"
}

const CHANNEL_LABELS: Record<ConversationChannelKind, string> = {
  linkedin: "LinkedIn DM",
  website: "Website Chat",
  facebook: "Facebook Page",
  email: "Email Inbox",
  telegram: "Telegram Bot",
}

const INVESTMENT_KEYWORDS = [
  "invest",
  "stock",
  "crypto",
  "portfolio",
  "financial advice",
  "guaranteed return",
  "risk-free",
  "dau tu",
  "co phieu",
  "chung khoan",
  "tai chinh",
]

const BULK_KEYWORDS = [
  "bulk",
  "batch",
  "wholesale",
  "copies",
  "corporate order",
  "team order",
  "order for",
  "bulk-order",
  "company copies",
  "so luong lon",
  "dat hang",
  "mua nhieu",
]

const KEYNOTE_KEYWORDS = [
  "keynote",
  "press",
  "podcast",
  "interview",
  "speaker",
  "speaking",
  "conference",
  "media request",
  "san eng",
]

const CHAPTER_KEYWORDS = [
  "chapter 1",
  "chapter one",
  "sample chapter",
  "free chapter",
  "giveaway",
  "preview chapter",
  "read chapter",
  "chuong 1",
]

function includesAny(folded: string, words: readonly string[]): boolean {
  return words.some((word) => folded.includes(word))
}

function classifyIntent(folded: string): string {
  if (includesAny(folded, INVESTMENT_KEYWORDS)) return "Investment Advice Escalation"
  if (includesAny(folded, BULK_KEYWORDS)) return "Bulk Order Inquiry"
  if (includesAny(folded, KEYNOTE_KEYWORDS)) return "Keynote / Press"
  if (includesAny(folded, CHAPTER_KEYWORDS)) return "Chapter 1 Request"
  return "General FAQ"
}

const INTENT_BASE_SCORE: Record<string, number> = {
  "Bulk Order Inquiry": 86,
  "Keynote / Press": 80,
  "Chapter 1 Request": 64,
  "General FAQ": 46,
  "Investment Advice Escalation": 28,
}

function publicSourcesForIntent(intentTag: string): string[] {
  switch (intentTag) {
    case "Bulk Order Inquiry":
      return ["Public Book 2 overview", "Website FAQ · Bulk and team orders"]
    case "Keynote / Press":
      return ["Public Author Bio · San Eng", "Website FAQ · Press and events"]
    case "Chapter 1 Request":
      return ["Public Book 2 overview", "Website FAQ · Chapter 1 giveaway"]
    case "General FAQ":
      return ["Website FAQ · General"]
    default:
      return []
  }
}

function handlerForIntent(intentTag: string, autoReply?: boolean): ConversationHandlerMode {
  if (intentTag === "Investment Advice Escalation") return "human_takeover"
  if (intentTag === "Bulk Order Inquiry" || intentTag === "Keynote / Press") {
    return "cleo_handoff"
  }
  return autoReply === false ? "human_takeover" : "coco_auto"
}

export function deriveConversationIntel(input: {
  id?: string
  text?: string
  source?: string
  visitorName?: string
  autoReply?: boolean
}): ConversationIntel {
  const channel = deriveConversationChannel(input.source)
  const channelLabel = CHANNEL_LABELS[channel]
  const foldedText = fold(input.text ?? "")
  const intentTag = classifyIntent(foldedText)
  const handler = handlerForIntent(intentTag, input.autoReply)

  let score = INTENT_BASE_SCORE[intentTag] ?? 46
  if (
    includesAny(foldedText, ["bulk", "batch", "wholesale", "team", "company", "corporate"]) ||
    /\b\d{2,}\b/.test(foldedText)
  ) {
    score += 6
  }
  if (foldedText.includes("san eng")) score += 6
  if (
    foldedText.includes("workoptional") ||
    foldedText.includes("book 2") ||
    foldedText.includes("ten commandments")
  ) {
    score += 4
  }
  if (input.visitorName?.trim()) score += 2
  if (intentTag === "Investment Advice Escalation") score = Math.min(score, 35)
  const cleoScore = clampScore(score)

  const internalSignals = [
    /speaking schedule/,
    /q1 2027/,
    /\binternal\b/,
    /kdp/,
    /draft2digital/,
    /countdown hook/,
  ]
  let blockedInternalCount = internalSignals.filter((pattern) => pattern.test(foldedText)).length
  if (intentTag === "Keynote / Press") blockedInternalCount += 1
  if (intentTag === "Bulk Order Inquiry") blockedInternalCount += 1
  blockedInternalCount = Math.min(5, blockedInternalCount)

  const cleanText = (input.text ?? "").replace(/\s+/g, " ").trim()
  const excerpt =
    cleanText.length > 120 ? `${cleanText.slice(0, 119).trimEnd()}…` : cleanText
  const who = input.visitorName?.trim() || "Visitor"
  const summary = `${who} via ${channelLabel}: ${intentTag}.${excerpt ? ` Last message: ${excerpt}` : " No message text provided."}`

  return {
    channel,
    channelLabel,
    handler,
    cleoScore,
    intentTag,
    summary,
    citedPublicSources: publicSourcesForIntent(intentTag),
    blockedInternalCount,
  }
}

/* -------------------------------------------------------------------------- */
/* Smart leads                                                                */
/* -------------------------------------------------------------------------- */

const FREE_EMAIL_DOMAINS = new Set([
  "gmail.com",
  "yahoo.com",
  "outlook.com",
  "hotmail.com",
  "icloud.com",
  "protonmail.com",
  "proton.me",
  "live.com",
  "aol.com",
])

function deriveLeadSourceChannel(source?: string): LeadSourceChannel {
  const s = fold(source ?? "")
  if (
    s.includes("speaking") ||
    s.includes("keynote") ||
    s.includes("event") ||
    s.includes("conference")
  ) {
    return "speaking_event"
  }
  if (s.includes("csv") || s.includes("import") || s.includes("list upload")) return "csv_import"
  if (s.includes("linkedin")) return "linkedin"
  if (s.includes("telegram")) return "telegram"
  if (
    s.includes("facebook") ||
    s.includes("fanpage") ||
    s.includes("messenger") ||
    /\bfb\b/.test(s)
  ) {
    return "facebook"
  }
  if (s.includes("email") || s.includes("gmail") || s.includes("mail") || s.includes("newsletter")) {
    return "email"
  }
  return "website"
}

function emailDomain(email?: string): string | null {
  const clean = email?.trim().toLowerCase() ?? ""
  const match = /^[^\s@]+@([^\s@]+\.[^\s@]+)$/.exec(clean)
  return match ? match[1] : null
}

function classifyLeadIntent(folded: string): string {
  const bulkSignals = ["bulk", "batch", "wholesale", "corporate", "team", "consulting", "copies", "order"]
  const speakingSignals = ["speaking", "keynote", "press", "podcast", "interview", "conference", "san eng"]
  const readerSignals = ["chapter", "giveaway", "reader", "book club", "sample"]
  if (includesAny(folded, bulkSignals)) return "Bulk order / team purchase interest"
  if (includesAny(folded, speakingSignals)) return "Speaking and media inquiry"
  if (includesAny(folded, readerSignals)) return "Reader engagement and Chapter 1 interest"
  return "General Book 2 reader inquiry"
}

export function deriveLeadSmartIntel(input: {
  email?: string
  name?: string
  source?: string
  note?: string
  createdAt?: string
}): LeadSmartIntel {
  const sourceChannel = deriveLeadSourceChannel(input.source)
  const folded = fold(`${input.source ?? ""} ${input.note ?? ""}`)
  const intentSignal = classifyLeadIntent(folded)
  const domain = emailDomain(input.email)

  let score = 50
  if (sourceChannel === "speaking_event") score += 12
  if (sourceChannel === "csv_import") score += 4
  if (sourceChannel === "website") score += 2
  if (intentSignal === "Bulk order / team purchase interest") {
    score += 18
    if (/\b\d{2,}\b/.test(folded)) score += 8
  } else if (intentSignal === "Speaking and media inquiry") {
    score += 12
  } else if (intentSignal === "Reader engagement and Chapter 1 interest") {
    score += 8
  }
  if (
    folded.includes("workoptional") ||
    folded.includes("book 2") ||
    folded.includes("ten commandments")
  ) {
    score += 6
  }
  if (domain) {
    score += 2
    if (!FREE_EMAIL_DOMAINS.has(domain)) score += 6
  }
  if (input.name?.trim()) score += 2
  const icpScore = clampScore(score)

  let credibilityNote: string
  if (!domain) {
    credibilityNote = "No email provided; verify identity before follow-up."
  } else if (FREE_EMAIL_DOMAINS.has(domain)) {
    credibilityNote = `Consumer inbox domain ${domain}; verify organization before bulk outreach.`
  } else {
    credibilityNote = `Organization domain ${domain} supports B2B follow-up; verify decision-maker role.`
  }

  const consentAt = input.createdAt?.trim() ? input.createdAt.trim() : null
  const consentSource = consentAt
    ? sourceChannel === "csv_import"
      ? "CSV import consent column"
      : sourceChannel === "speaking_event"
        ? "Event registration consent"
        : "Lead capture form consent"
    : "Consent not recorded"

  const recommendedWorkflowId =
    sourceChannel === "speaking_event" || intentSignal.includes("Speaking")
      ? "wf-mail-watcher-triage"
      : intentSignal.includes("Bulk") || icpScore >= 70
        ? "wf-lead-convert-sales"
        : "wf-mail-watcher-triage"

  const recommendedTone =
    intentSignal.includes("Bulk")
      ? "Consultative and concise; propose a scoped conversation without quoting pricing."
      : intentSignal.includes("Speaking")
        ? "Professional and warm; acknowledge audience fit and offer scheduling options."
        : intentSignal.includes("Reader")
          ? "Warm and helpful; share public Book 2 details and Chapter 1 giveaway information."
          : "Friendly and practical; answer from the public Website Brain only."

  return {
    icpScore,
    intentSignal,
    sourceChannel,
    consentAt,
    consentSource,
    credibilityNote,
    recommendedWorkflowId,
    recommendedTone,
  }
}

/* -------------------------------------------------------------------------- */
/* Project Brand Kit inheritance diff                                         */
/* -------------------------------------------------------------------------- */

function cleanValue(value: string | undefined): string | undefined {
  if (typeof value !== "string") return undefined
  const clean = value.trim()
  return clean ? clean : undefined
}

export function computeBrandFieldInheritance(
  companyDefaults: Record<string, string | undefined>,
  projectValues: Record<string, string | undefined>,
): BrandFieldInheritance[] {
  const keys = [...new Set([...Object.keys(companyDefaults), ...Object.keys(projectValues)])]
  return keys.map((key) => {
    const companyValue = cleanValue(companyDefaults[key])
    const projectValue = cleanValue(projectValues[key])
    let status: BrandFieldStatus
    let effectiveValue: string | undefined
    if (projectValue !== undefined && companyValue !== undefined) {
      if (projectValue === companyValue) {
        status = "inherited"
        effectiveValue = companyValue
      } else {
        status = "overridden"
        effectiveValue = projectValue
      }
    } else if (projectValue !== undefined) {
      status = "overridden"
      effectiveValue = projectValue
    } else if (companyValue !== undefined) {
      status = "inherited"
      effectiveValue = companyValue
    } else {
      status = "unset"
      effectiveValue = undefined
    }
    return { key, status, effectiveValue, companyValue, projectValue }
  })
}
