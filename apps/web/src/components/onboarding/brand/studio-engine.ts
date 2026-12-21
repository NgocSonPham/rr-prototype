export type InterviewKey = "offer" | "audience" | "voice" | "goal"
export type LogoSymbol = "letter" | "grain" | "book" | "leaf" | "sun" | "spark"
export type LogoTreatment = 0 | 1 | 2
export type ClearSpaceRule = "" | "half" | "W"
export type SocialChannel = "fb" | "li" | "ig"

export type LogoTrial = {
  id: string
  brief: string
  symbol: LogoSymbol
  treatment: LogoTreatment
  frame: 1 | 2
}

export type SourceSummary = {
  kind: "url" | "pdf" | "logo" | "image"
  label: string
  detail: string
}

export type BrandStudioState = {
  customDirection?: string
  themeIndex: 0 | 1 | 2
  asked: InterviewKey[]
  skipped: InterviewKey[]
  inferred?: ("audience" | "voice")[]
  audienceGroups?: string[]
  audienceCustom?: string
  logoMode: "unset" | "uploaded" | "concept" | "deferred"
  logoSymbol?: LogoSymbol
  logoTreatment?: LogoTreatment
  logoBrief?: string
  logoTrials?: LogoTrial[]
  activeTrialIndex?: number | null
  conceptAssetId?: string
  conceptSignature?: string
  clearSpace?: ClearSpaceRule
  minPx?: string
  minMm?: string
  inkColor?: string
  bgRule?: string
  iconRule?: string
  gridRule?: string
  voiceExample?: string
  typeface?: { kind: "google" } | { kind: "upload"; assetId: string }
  tagline?: string
  goal?: string
  socialDrafts?: Partial<Record<SocialChannel, string>>
  emailDraft?: string
  heroDraft?: string
  sourceSummaries?: SourceSummary[]
}

export type BrandTheme = {
  index: 0 | 1 | 2
  name: string
  primary: string
  ink: string
  font: string
  fontStack: string
  hint: string
  accent: string
  paper: string
  voiceIndex: 0 | 1 | 2
  defaultTreatment: LogoTreatment
}

export const BRAND_THEMES: readonly BrandTheme[] = [
  {
    index: 0,
    name: "Clean & Calm",
    primary: "#245347",
    ink: "#162d29",
    font: "Inter Tight",
    fontStack: '"Inter Tight", var(--font-be-vietnam), system-ui, sans-serif',
    hint: "Muted forest green with crisp, legible typography.",
    accent: "#a6c8b0",
    paper: "#eff3e4",
    voiceIndex: 0,
    defaultTreatment: 1,
  },
  {
    index: 1,
    name: "Warm Editorial",
    primary: "#8c3926",
    ink: "#261a16",
    font: "Lora",
    fontStack: 'var(--font-lora), Georgia, serif',
    hint: "Earthy terracotta palette with warm editorial serif type.",
    accent: "#ee825c",
    paper: "#fbefdf",
    voiceIndex: 1,
    defaultTreatment: 0,
  },
  {
    index: 2,
    name: "Modern Bold",
    primary: "#2a448f",
    ink: "#131826",
    font: "Be Vietnam Pro",
    fontStack: 'var(--font-be-vietnam), "Inter Tight", system-ui, sans-serif',
    hint: "Deep cobalt blue with structured, energetic rhythm.",
    accent: "#89aae5",
    paper: "#eef4ff",
    voiceIndex: 2,
    defaultTreatment: 2,
  },
] as const

export const WORKOPTIONAL_THEMES: readonly BrandTheme[] = [
  {...BRAND_THEMES[0],name:"WorkOptional Signature",primary:"#E11D48",ink:"#0F172A",accent:"#0EA5E9",paper:"#F8FAFC",
    font:"Inter",fontStack:"Inter, system-ui, sans-serif",hint:"Deep slate, ocean blue and crimson · Inter"},
  {...BRAND_THEMES[1],name:"Calm Editorial",primary:"#393532",ink:"#282524",accent:"#477789",paper:"#FFF6E5",
    hint:"Warm charcoal, cream and muted ocean · Lora"},
  {...BRAND_THEMES[2],primary:"#155EEF",ink:"#081630",accent:"#39BBFF",paper:"#F6FAFF",
    hint:"Midnight navy and electric blue · Be Vietnam Pro"},
]

/** Deterministic local interpretation of a short visual brief. */
export function directionTheme(brief: string, themes = BRAND_THEMES): BrandTheme {
  const theme = themes[/editorial|\bserif\b/i.test(brief) && !/sans.serif/i.test(brief) ? 1 :
    /minimal|clean|swiss/i.test(brief) ? 0 : /bold|modern|navy|blue/i.test(brief) ? 2 : /warm|gold/i.test(brief) ? 1 : 0]
  const colors = [
    [/navy|blue/i, "#162D50", "#0EA5E9"],
    [/crimson|red|bold/i, "#C8102E", "#FDA4AF"],
    [/gold|warm/i, "#985A19", "#EBBE65"],
    [/green|calm/i, "#245347", "#A6C8B0"],
  ] as const
  const matches = colors.filter(([pattern])=>pattern.test(brief))
  if(!matches.length && themes===WORKOPTIONAL_THEMES) return {...theme, primary:themes[0].primary, accent:themes[0].accent,ink:themes[0].ink}
  return {...theme,primary:matches[0]?.[1] ?? theme.primary,accent:matches[1]?.[1] ?? matches[0]?.[2] ?? theme.accent}
}

export const VOICE_OPTIONS = [
  "Clear and direct",
  "Warm and approachable",
  "Thoughtful and analytical",
] as const

export const INTERVIEW_KEYS: readonly InterviewKey[] = ["offer", "audience", "voice", "goal"]

export const DEFAULT_AVOID = "Exaggerated claims or unverified promises"
export const DEFAULT_BG_RULE = "Prefer clean, light surfaces. On photos, place text and logos over calm areas with strong contrast."
export const DEFAULT_ICON_RULE = "24 px frame · 1.5 px stroke · rounded caps"
export const DEFAULT_GRID_RULE = "12 columns · 80 px margins · 24 px gutter"
export const MAX_LOGO_TRIALS = 2

export function createInitialStudio(overrides?: Partial<BrandStudioState>): BrandStudioState {
  return {
    themeIndex: 0,
    asked: [],
    skipped: [],
    inferred: [],
    audienceGroups: [],
    audienceCustom: "",
    logoMode: "unset",
    logoBrief: "",
    logoTrials: [],
    activeTrialIndex: null,
    clearSpace: "",
    minPx: "",
    minMm: "",
    inkColor: BRAND_THEMES[0].ink,
    bgRule: DEFAULT_BG_RULE,
    iconRule: DEFAULT_ICON_RULE,
    gridRule: DEFAULT_GRID_RULE,
    tagline: "",
    goal: "",
    socialDrafts: {},
    sourceSummaries: [],
    ...overrides,
  }
}

export function themeByIndex(index?: number): BrandTheme {
  return BRAND_THEMES[index === 1 ? 1 : index === 2 ? 2 : 0]
}

export function isConceptLogo(
  image: { assetId?: string; source?: string },
  studio?: Pick<BrandStudioState, "conceptAssetId">,
): boolean {
  return (
    image.source === "Logo concept" ||
    Boolean(studio?.conceptAssetId && image.assetId && image.assetId === studio.conceptAssetId)
  )
}

export function findUploadedLogo<T extends { assetId?: string; source?: string }>(
  logos: T[],
  studio?: Pick<BrandStudioState, "logoMode" | "conceptAssetId">,
): T | undefined {
  if (studio?.logoMode === "deferred") return undefined
  return logos.find((item) => !isConceptLogo(item, studio))
}

export type InterviewSnapshot = {
  values: Partial<Record<InterviewKey, string>>
  asked?: InterviewKey[]
  skipped?: InterviewKey[]
  limit?: number
  includeGoal?: boolean
}

/**
 * Decides which optional interview questions remain (at most 3 total per session).
 * Skips anything already known from sources, existing Brand Kit, or earlier inference.
 */
export function planInterview(state: InterviewSnapshot): InterviewKey[] {
  const v = state.values || {}
  const known = (k: InterviewKey) => typeof v[k] === "string" && v[k]!.trim().length > 0
  const skipped = Array.from(new Set((state.skipped ?? []).filter((k) => INTERVIEW_KEYS.includes(k))))
  const asked = Array.from(new Set((state.asked ?? []).filter((k) => INTERVIEW_KEYS.includes(k))))
  const used = new Set([...skipped, ...asked]).size
  const rawLimit = typeof state.limit === "number" && Number.isFinite(state.limit) ? Math.floor(state.limit) : 3
  const limit = Math.min(3, Math.max(0, rawLimit))
  const budget = limit - used
  if (budget <= 0 || skipped.includes("offer")) return []
  if (!known("offer")) return asked.includes("offer") ? [] : ["offer"]
  const blocked = new Set([...skipped, ...asked])
  const out: InterviewKey[] = []
  for (const key of INTERVIEW_KEYS) {
    if (key === "offer") continue
    if (key === "goal" && !state.includeGoal) continue
    if (out.length >= budget) break
    if (known(key) || blocked.has(key)) continue
    out.push(key)
  }
  return out
}

export function questionOptions(key: InterviewKey, offer = ""): string[] {
  if (key === "offer") {
    return ["Product", "Service", "Course or workshop"]
  }
  if (key === "audience") {
    if (/course|workshop|teach|train|school|academy|học|dạy|đào tạo|khóa/i.test(offer)) {
      return ["Beginners", "Working professionals", "Company teams"]
    }
    if (/bakery|bread|cake|coffee|cafe|food|restaurant|tea|bánh|cà phê|món ăn|ẩm thực/i.test(offer)) {
      return ["Local customers", "Gift buyers", "Retail partners"]
    }
    if (/software|app|saas|ai|tech|tool|platform|phần mềm|công nghệ|ứng dụng/i.test(offer)) {
      return ["Product builders", "Business leaders", "Operations teams"]
    }
    return ["New customers", "Business clients", "Community members"]
  }
  if (key === "voice") {
    return [...VOICE_OPTIONS]
  }
  return ["Learn more", "Start a conversation", "Follow our page"]
}

/**
 * Extracts explicit audience and voice cues from a short combined offer brief
 * (supports both English and Vietnamese phrasing). Never fabricates claims.
 */
export function inferFromBrief(text: string): { audience?: string; voice?: string } {
  const trimmed = text.trim()
  if (!trimmed) return {}
  const parts = trimmed.split(/[,;.]+\s*|\s+(?:with a|with|in a|với giọng)\s+/i)
  const first = parts[0] ?? ""
  const audienceMatch =
    first.match(/\s+(?:for|aimed at|helping|dành cho|cho)\s+(.+)$/i) ??
    trimmed.match(/\b(?:for|dành cho)\s+([^,;.]+?)(?:\s*(?:,|;|\.|with\b|với\b)|$)/i)
  const toneText = parts.length > 1 ? parts.slice(1).join(" ") : trimmed
  const toneIndex = [
    /\b(?:direct|concise|straightforward|practical|candid)\b|thẳng thắn|trực tiếp|ngắn gọn/i,
    /\b(?:warm|friendly|approachable|personal|conversational|welcoming)\b|gần gũi|ấm áp|thân thiện/i,
    /\b(?:analytical|structured|thoughtful|measured|precise|rigorous)\b|phân tích|chặt chẽ/i,
  ].findIndex((re) => re.test(toneText))
  const audience = audienceMatch?.[1]
    ?.replace(/\s+(?:with|in|với)\s+.*$/i, "")
    .trim()
  return {
    audience: audience && audience.length >= 2 && audience.length <= 90 ? audience : undefined,
    voice: toneIndex >= 0 ? VOICE_OPTIONS[toneIndex] : undefined,
  }
}

export function formatAudienceList(groups: string[], custom = "", offer = ""): {
  groups: string[]
  custom: string
  label: string
} {
  const cleanCustom = custom.trim()
  const merged: string[] = []
  const seen = new Set<string>()
  for (const item of groups) {
    const clean = item.trim()
    if (!clean) continue
    const key = clean.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    merged.push(clean)
  }
  if (cleanCustom && !seen.has(cleanCustom.toLowerCase())) {
    merged.push(cleanCustom)
  }
  if (!merged.length) return { groups: [], custom: cleanCustom, label: "" }
  if (merged.length === 1) return { groups: merged, custom: cleanCustom, label: merged[0] }
  const presets = questionOptions("audience", offer)
  const formatted = merged.map((item) => (presets.includes(item) ? item.toLowerCase() : item))
  const formatter = new Intl.ListFormat("en", { style: "long", type: "conjunction" })
  return {
    groups: merged,
    custom: cleanCustom,
    label: formatter.format(formatted),
  }
}

export function restoreAudienceSelection(
  audienceValue: string,
  savedGroups: string[] | undefined,
  savedCustom: string | undefined,
  offer = "",
): { selectedPresets: string[]; custom: string } {
  const presets = questionOptions("audience", offer)
  const presetSet = new Set(presets)
  if (savedGroups && savedGroups.length > 0) {
    const selectedPresets = savedGroups.filter((g) => presetSet.has(g))
    const leftover = savedGroups.filter((g) => !presetSet.has(g))
    const custom = (savedCustom?.trim() || leftover.join(", ")).trim()
    return { selectedPresets, custom }
  }
  if (savedCustom && savedCustom.trim()) {
    return { selectedPresets: [], custom: savedCustom.trim() }
  }
  const value = audienceValue.trim()
  if (!value) return { selectedPresets: [], custom: "" }
  if (presetSet.has(value)) return { selectedPresets: [value], custom: "" }
  return { selectedPresets: [], custom: value }
}

export type CopyInput = {
  name: string
  offer?: string
  audience?: string
  voice?: string
  goal?: string
  tagline?: string
  themeIndex?: number
  customDrafts?: Partial<Record<SocialChannel, string>>
  emailDraft?: string
  heroDraft?: string
}

function cleanOfferForCopy(raw?: string): string {
  if (!raw) return ""
  return raw
    .replace(/[,;]\s*(?:with a|with|in a)?\s*(?:warm|friendly|direct|analytical|approachable)\s*(?:tone|voice)?[.!]?$/i, "")
    .replace(/[,;]\s*(?:với )?giọng(?: văn)?\s+[^,;.]+[.!]?$/i, "")
    .trim()
}

function ensureSentence(text: string): string {
  const trimmed = text.trim()
  if (!trimmed) return ""
  return /[.!?…]$/.test(trimmed) ? trimmed : trimmed + "."
}

export function generateBrandCopy(input: CopyInput): {
  social: string
  channels: Record<SocialChannel, string>
  email: string
  hero: string
} {
  const name = input.name.trim() || "Your brand"
  const theme = themeByIndex(input.themeIndex)
  const effectiveVoice = input.voice?.trim() || VOICE_OPTIONS[theme.voiceIndex]
  const toneIndex = Math.max(
    0,
    VOICE_OPTIONS.findIndex((v) => v.toLowerCase() === effectiveVoice.toLowerCase()),
  )
  const offerRaw = cleanOfferForCopy(input.offer)
  const offerExpanded: Record<string, string> = {
    Product: `We’re getting ready to introduce our first products at ${name}.`,
    Service: `We’d love to hear what you need most as we open our services at ${name}.`,
    "Course or workshop": `What would you most like to learn in our first workshop at ${name}?`,
  }
  const greet = [
    `Hello — we’re ${name}.`,
    `Hi there, ${name} here!`,
    `A quick introduction to ${name}.`,
  ][toneIndex]

  const intro =
    offerExpanded[offerRaw] ||
    (offerRaw
      ? ensureSentence(offerRaw)
      : [
          "This is our first introduction as we get started.",
          "So glad to have you here with us from day one.",
          "We’re starting by listening closely to what matters most to you.",
        ][toneIndex])

  const audience = input.audience?.trim() || ""
  const audienceLine =
    audience && !intro.toLowerCase().includes(audience.toLowerCase())
      ? `We’re building this with ${audience.charAt(0).toLowerCase() + audience.slice(1)} in mind.`
      : ""

  const contextualInvite: Record<string, string> = {
    "Gift buyers": "Who would you love to share a thoughtful gift with?",
    "Local customers": "What would you like to try first?",
    Beginners: "Where would you like to begin?",
    "Working professionals": "Which part of your week would you simplify first?",
    "Product builders": "What are you shipping next?",
    "Business leaders": "Which priority is top of mind this week?",
  }
  const defaultInvite = [
    "What would you like to know first?",
    "What story should we share with you next?",
    "Which topic is most useful to you right now?",
  ][toneIndex]
  const invite = input.goal?.trim() || contextualInvite[audience] || defaultInvite

  const joinBlocks = (...parts: string[]) => parts.filter(Boolean).join("\n\n")
  const li = joinBlocks(greet, intro, audienceLine, invite)
  const fbLead = [greet, intro, audienceLine].filter(Boolean).join(" ")
  const fb = joinBlocks(fbLead, invite)
  const igLead = [greet, intro, audienceLine].filter(Boolean).join("\n")
  const ig = `${igLead} ✨\n\n${input.goal?.trim() || `Tell us what you think — ${invite.charAt(0).toLowerCase() + invite.slice(1)}`}`

  const emailSubject = `Hello from ${name}`
  const emailBody = joinBlocks(
    emailSubject,
    greet,
    intro,
    audienceLine,
    `${invite} Reply directly to this email and tell us what you’d like to see next.`,
  )
  const hero = joinBlocks(
    input.tagline?.trim() || greet,
    intro,
    audienceLine,
    `${input.goal?.trim() || `Connect with ${name}`} →`,
  )

  return {
    social: li,
    channels: {
      fb: input.customDrafts?.fb?.trim() || fb,
      li: input.customDrafts?.li?.trim() || li,
      ig: input.customDrafts?.ig?.trim() || ig,
    },
    email: input.emailDraft?.trim() || emailBody,
    hero: input.heroDraft?.trim() || hero,
  }
}

export function validateGuideFields(fields: {
  name?: string
  primary?: string
  ink?: string
  minPx?: string
  minMm?: string
  clearSpace?: string
}): Record<string, string> {
  const errors: Record<string, string> = {}
  const name = (fields.name ?? "").trim()
  if (!name) errors.name = "Brand name is required."
  else if (Array.from(name).length > 65) errors.name = "Keep brand name within 65 characters."

  const isHex = (v?: string) => typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v.trim())
  if (fields.primary !== undefined && !isHex(fields.primary)) {
    errors.primary = "Primary color must be a 6-digit hex code like #245347."
  }
  if (fields.ink !== undefined && !isHex(fields.ink)) {
    errors.ink = "Text color must be a 6-digit hex code like #162D29."
  }
  if (fields.minPx !== undefined && fields.minPx.trim() !== "") {
    const n = Number(fields.minPx)
    if (!Number.isFinite(n) || n <= 0 || n > 1000) {
      errors.minPx = "Minimum screen size must be between 1 and 1000 px."
    }
  }
  if (fields.minMm !== undefined && fields.minMm.trim() !== "") {
    const n = Number(fields.minMm)
    if (!Number.isFinite(n) || n <= 0 || n > 300) {
      errors.minMm = "Minimum print size must be between 1 and 300 mm."
    }
  }
  if (fields.clearSpace !== undefined && !["", "half", "W"].includes(fields.clearSpace)) {
    errors.clearSpace = "Choose half height, full W height, or leave unset."
  }
  return errors
}
