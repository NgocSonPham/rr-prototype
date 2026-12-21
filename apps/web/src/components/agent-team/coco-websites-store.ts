"use client"

import * as React from "react"

export type CocoWebsiteStatus = "live" | "draft" | "paused"

export type CocoPageGreeting = {
  id: string
  pathPattern: string
  message: string
}

export type CocoChatLink = {
  hash: string
  ask: string
}

export type CocoPanelFont = "Inter" | "Plus Jakarta Sans" | "System" | "Georgia"

export type CocoWebsiteLook = {
  displayName: string
  accentColor: string
  panelBackground: string
  panelBorder: string
  font: CocoPanelFont
  shadow: boolean
  showLauncherLabel: boolean
  launcherLabel: string
  aiNoticeEnabled: boolean
  aiNoticeText: string
  greeting: string
  greetingSeconds: number
  rememberDismissalMinutes: number
  pageGreetings: CocoPageGreeting[]
  starterQuestions: string[]
  chatLinks: CocoChatLink[]
}

export type CocoPersonalityPreset =
  | "friendly"
  | "professional"
  | "witty"
  | "empathetic"
  | "expert"
  | "warm"
  | "custom"

export type CocoPersonalitySliders = {
  warmth: number
  humor: number
  empathy: number
  formality: number
  proactiveness: number
  salesPressure: number
}

export type CocoPersonalityExample = {
  id: string
  visitor: string
  reply: string
}

export type CocoReplyLanguage = "match_visitor" | "en" | "vi"

export type CocoWebsitePersonality = {
  mode: "inherit_coco" | "override"
  preset: CocoPersonalityPreset
  sliders: CocoPersonalitySliders
  replyLanguage: CocoReplyLanguage
  examples: CocoPersonalityExample[]
}

export type CocoWebsiteAdvanced = {
  replyMode: "auto_faq" | "ask_go"
  captureLeads: boolean
  visitorMemory: boolean
  handoffToCleo: boolean
  dailyMessageLimit: number
}

export type CocoWebsiteProfile = {
  id: string
  name: string
  slug: string
  status: CocoWebsiteStatus
  updatedAt: string
  publishedRevision: number
  domains: string[]
  verifiedDomains: string[]
  look: CocoWebsiteLook
  personality: CocoWebsitePersonality
  advanced: CocoWebsiteAdvanced
}

export const COCO_WEBSITES_STORAGE_PREFIX = "rr.coco.websites.v1."
export const MAX_STARTER_QUESTIONS = 3
export const MAX_CHAT_LINKS = 5

export const BRAND_COLOR_SWATCHES = [
  { hex: "#1b2640", label: "WorkOptional Navy" },
  { hex: "#c81e3a", label: "RevenuesRocket Crimson" },
  { hex: "#0f3d3e", label: "Deep Teal" },
  { hex: "#1f2937", label: "Editorial Slate" },
  { hex: "#3730a3", label: "Royal Indigo" },
  { hex: "#065f46", label: "Forest Emerald" },
] as const

export const PANEL_FONT_OPTIONS: readonly { value: CocoPanelFont; label: string; family: string }[] = [
  { value: "Inter", label: "Inter", family: "Inter, ui-sans-serif, system-ui, sans-serif" },
  {
    value: "Plus Jakarta Sans",
    label: "Plus Jakarta Sans",
    family: "'Plus Jakarta Sans', ui-sans-serif, system-ui, sans-serif",
  },
  { value: "System", label: "System UI", family: "ui-sans-serif, system-ui, -apple-system, sans-serif" },
  { value: "Georgia", label: "Georgia (Serif)", family: "Georgia, Cambria, 'Times New Roman', serif" },
]

export function panelFontFamily(font: CocoPanelFont): string {
  return PANEL_FONT_OPTIONS.find((f) => f.value === font)?.family ?? PANEL_FONT_OPTIONS[0]!.family
}

export const GREETING_STAY_OPTIONS = [
  { value: "30", label: "30 seconds" },
  { value: "60", label: "1 minute" },
  { value: "300", label: "5 minutes" },
  { value: "1800", label: "30 minutes" },
  { value: "0", label: "Until visitor closes it" },
] as const

export const DISMISSAL_MEMORY_OPTIONS = [
  { value: "0", label: "Show again next page load" },
  { value: "30", label: "Remember for 30 minutes" },
  { value: "1440", label: "Remember for 24 hours" },
] as const

export const PERSONALITY_PRESETS: Readonly<
  Record<
    Exclude<CocoPersonalityPreset, "custom">,
    { label: string; summary: string; sliders: CocoPersonalitySliders }
  >
> = {
  friendly: {
    label: "Friendly",
    summary: "Approachable, upbeat, and concise for everyday reader questions.",
    sliders: { warmth: 80, humor: 45, empathy: 70, formality: 35, proactiveness: 60, salesPressure: 25 },
  },
  professional: {
    label: "Professional",
    summary: "Clear, measured, and structured for corporate or B2B visitors.",
    sliders: { warmth: 45, humor: 15, empathy: 55, formality: 82, proactiveness: 50, salesPressure: 30 },
  },
  witty: {
    label: "Witty",
    summary: "Crisp, clever phrasing without drifting into gimmicks.",
    sliders: { warmth: 65, humor: 78, empathy: 50, formality: 30, proactiveness: 62, salesPressure: 28 },
  },
  empathetic: {
    label: "Empathetic",
    summary: "Calm, patient, and reassuring for sensitive questions.",
    sliders: { warmth: 85, humor: 15, empathy: 92, formality: 45, proactiveness: 45, salesPressure: 15 },
  },
  expert: {
    label: "Expert",
    summary: "Direct, authoritative, and grounded in verified facts.",
    sliders: { warmth: 52, humor: 18, empathy: 58, formality: 74, proactiveness: 68, salesPressure: 35 },
  },
  warm: {
    label: "Warm",
    summary: "Welcoming editorial guide with helpful next-step nudges.",
    sliders: { warmth: 88, humor: 32, empathy: 78, formality: 48, proactiveness: 65, salesPressure: 32 },
  },
}

export const PERSONALITY_SLIDER_META: readonly {
  key: keyof CocoPersonalitySliders
  label: string
  low: string
  high: string
}[] = [
  { key: "warmth", label: "Warmth", low: "Crisp", high: "Warm" },
  { key: "humor", label: "Humor", low: "Straight", high: "Playful" },
  { key: "empathy", label: "Empathy", low: "Direct", high: "Supportive" },
  { key: "formality", label: "Formality", low: "Casual", high: "Formal" },
  { key: "proactiveness", label: "Proactiveness", low: "Answer only", high: "Suggest next steps" },
  { key: "salesPressure", label: "Sales pressure", low: "Zero pitch", high: "Conversion focused" },
]

export const REPLY_LANGUAGE_OPTIONS = [
  { value: "match_visitor", label: "Match visitor language" },
  { value: "en", label: "Always English" },
  { value: "vi", label: "Always Vietnamese" },
] as const

export function slugifyWebsiteName(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 42)
  return slug || "website"
}

const DOMAIN_RE = /^(\*\.)?([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/i

export function normalizeDomain(input: string): string | null {
  const cleaned = input
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/\/.*$/, "")
    .replace(/:\d+$/, "")
  if (!cleaned || !DOMAIN_RE.test(cleaned)) return null
  return cleaned
}

export function buildProfileEmbedSnippet(profile: Pick<CocoWebsiteProfile, "id" | "slug" | "look">): string {
  const safeName = profile.look.displayName.replace(/"/g, "&quot;")
  return [
    `<script async src="https://app.revenuesrocket.ai/widget.js"`,
    `  data-agent="coco"`,
    `  data-site-id="${profile.id}"`,
    `  data-site-slug="${profile.slug}"`,
    `  data-name="${safeName}"`,
    `  data-accent="${profile.look.accentColor}">`,
    `</script>`,
  ].join("\n")
}

export function matchPageGreeting(
  look: CocoWebsiteLook,
  rawPath: string,
): { message: string; matchedPattern: string | null } {
  const normalized = `/${rawPath.trim().replace(/^\/+/, "")}`
  for (const rule of look.pageGreetings) {
    const pattern = rule.pathPattern.trim()
    if (!pattern || !rule.message.trim()) continue
    if (pattern.endsWith("*")) {
      const prefix = pattern.slice(0, -1)
      if (normalized.startsWith(prefix)) {
        return { message: rule.message, matchedPattern: pattern }
      }
    } else if (normalized === pattern) {
      return { message: rule.message, matchedPattern: pattern }
    }
  }
  return { message: look.greeting, matchedPattern: null }
}

export function cloneWebsiteProfile(profile: CocoWebsiteProfile): CocoWebsiteProfile {
  return {
    ...profile,
    domains: [...profile.domains],
    verifiedDomains: [...profile.verifiedDomains],
    look: {
      ...profile.look,
      pageGreetings: profile.look.pageGreetings.map((g) => ({ ...g })),
      starterQuestions: [...profile.look.starterQuestions],
      chatLinks: profile.look.chatLinks.map((c) => ({ ...c })),
    },
    personality: {
      ...profile.personality,
      sliders: { ...profile.personality.sliders },
      examples: profile.personality.examples.map((e) => ({ ...e })),
    },
    advanced: { ...profile.advanced },
  }
}

export function areWebsiteProfilesEqual(a: CocoWebsiteProfile, b: CocoWebsiteProfile): boolean {
  return JSON.stringify(a) === JSON.stringify(b)
}

const HEX_RE = /^#[0-9a-f]{6}$/i
const HASH_RE = /^[a-z0-9][a-z0-9-]{0,39}$/

export function validateWebsiteProfile(profile: CocoWebsiteProfile): string | null {
  if (!profile.name.trim()) return "Website profile name cannot be empty."
  if (!profile.look.displayName.trim()) return "Widget display name cannot be empty."
  if (!HEX_RE.test(profile.look.accentColor)) return "Brand accent must be a 6-digit hex color (e.g. #1b2640)."
  if (profile.look.panelBackground && !HEX_RE.test(profile.look.panelBackground)) {
    return "Panel background must be a 6-digit hex color."
  }
  if (profile.look.panelBorder && !HEX_RE.test(profile.look.panelBorder)) {
    return "Panel border must be a 6-digit hex color."
  }
  if (profile.look.starterQuestions.filter((q) => q.trim()).length > MAX_STARTER_QUESTIONS) {
    return `Use at most ${MAX_STARTER_QUESTIONS} starter questions.`
  }
  if (profile.look.chatLinks.length > MAX_CHAT_LINKS) {
    return `Use at most ${MAX_CHAT_LINKS} chat anchor links.`
  }
  const seenHashes = new Set<string>()
  for (const link of profile.look.chatLinks) {
    const clean = link.hash.trim().replace(/^#/, "").toLowerCase()
    if (!HASH_RE.test(clean)) {
      return "Each chat link hash must use letters a-z, digits, and hyphens (e.g. #chat)."
    }
    if (seenHashes.has(clean)) {
      return `Duplicate chat link hash #${clean}.`
    }
    seenHashes.add(clean)
  }
  if (profile.advanced.dailyMessageLimit < 10 || profile.advanced.dailyMessageLimit > 50000) {
    return "Daily message limit must be between 10 and 50,000 messages/day."
  }
  return null
}

export function createSeedCocoWebsites(): CocoWebsiteProfile[] {
  return [
    {
      id: "site-workoptional",
      name: "WorkOptional.ai",
      slug: "workoptional-ai",
      status: "live",
      updatedAt: "2026-12-17T09:15:00Z",
      publishedRevision: 4,
      domains: ["workoptional.ai", "www.workoptional.ai", "book.workoptional.ai"],
      verifiedDomains: ["workoptional.ai", "www.workoptional.ai", "book.workoptional.ai"],
      look: {
        displayName: "Coco · WorkOptional",
        accentColor: "#1b2640",
        panelBackground: "#ffffff",
        panelBorder: "#e2e8f0",
        font: "Inter",
        shadow: true,
        showLauncherLabel: true,
        launcherLabel: "Ask Coco",
        aiNoticeEnabled: true,
        aiNoticeText: "Answered by Coco — AI assistant grounded in WorkOptional public docs",
        greeting:
          "Welcome to WorkOptional. Ask me about Book 2, free chapters, speaking engagements, or AI transformation workshops.",
        greetingSeconds: 60,
        rememberDismissalMinutes: 1440,
        pageGreetings: [
          {
            id: "pg-wo-home",
            pathPattern: "/",
            message:
              "Welcome to WorkOptional. Curious about The Ten Commandments for the AI Age or team workshops?",
          },
          {
            id: "pg-wo-book",
            pathPattern: "/book",
            message:
              "Exploring Book 2? I can share the chapter overview, pre-order dates, or bulk team copy options.",
          },
          {
            id: "pg-wo-speaking",
            pathPattern: "/speaking",
            message:
              "Planning a keynote or executive briefing? Tell me your audience and date and I will connect you with Cleo.",
          },
        ],
        starterQuestions: [
          "What is The Ten Commandments for the AI Age about?",
          "Where can I pre-order or reserve Book 2?",
          "Can you do AI transformation for my company?",
        ],
        chatLinks: [
          { hash: "chat", ask: "" },
          { hash: "book2", ask: "Tell me about The Ten Commandments for the AI Age pre-order." },
        ],
      },
      personality: {
        mode: "inherit_coco",
        preset: "expert",
        sliders: { ...PERSONALITY_PRESETS.expert.sliders },
        replyLanguage: "match_visitor",
        examples: [
          {
            id: "ex-wo-1",
            visitor: "Can you recommend specific AI stocks to buy before launch?",
            reply:
              "WorkOptional focuses on practical frameworks and educational research rather than individual stock tips. Would you like a free preview of Chapter 1 instead?",
          },
        ],
      },
      advanced: {
        replyMode: "auto_faq",
        captureLeads: true,
        visitorMemory: true,
        handoffToCleo: true,
        dailyMessageLimit: 500,
      },
    },
    {
      id: "site-revenuesrocket",
      name: "RevenuesRocket.ai",
      slug: "revenuesrocket-ai",
      status: "draft",
      updatedAt: "2026-12-17T11:40:00Z",
      publishedRevision: 1,
      domains: ["revenuesrocket.ai", "app.revenuesrocket.ai"],
      verifiedDomains: ["revenuesrocket.ai"],
      look: {
        displayName: "Coco · RevenuesRocket",
        accentColor: "#c81e3a",
        panelBackground: "#ffffff",
        panelBorder: "#e4e4e7",
        font: "Plus Jakarta Sans",
        shadow: true,
        showLauncherLabel: true,
        launcherLabel: "Talk to Coco",
        aiNoticeEnabled: true,
        aiNoticeText: "Answered by Coco — AI assistant for RevenuesRocket",
        greeting:
          "Hi! Ask me how RevenuesRocket Agent OS runs marketing crews, approves content safely, or connects to your channels.",
        greetingSeconds: 300,
        rememberDismissalMinutes: 30,
        pageGreetings: [
          {
            id: "pg-rr-home",
            pathPattern: "/",
            message:
              "Exploring RevenuesRocket Agent OS? Ask me about the 8-agent crew, GO approvals, or live channel connectors.",
          },
          {
            id: "pg-rr-pricing",
            pathPattern: "/pricing",
            message:
              "Comparing workspace plans or BYOK model setup? I can summarize what is included or route your team to Cleo.",
          },
        ],
        starterQuestions: [
          "How does RevenuesRocket Agent OS work?",
          "Which channels can Coco connect to?",
          "Can I book a live walkthrough for my team?",
        ],
        chatLinks: [
          { hash: "chat", ask: "" },
          { hash: "demo", ask: "I would like to book a live walkthrough for my team." },
        ],
      },
      personality: {
        mode: "override",
        preset: "warm",
        sliders: { ...PERSONALITY_PRESETS.warm.sliders },
        replyLanguage: "match_visitor",
        examples: [
          {
            id: "ex-rr-1",
            visitor: "Will agents post to our Facebook Page without asking?",
            reply:
              "Never — every external publish or customer email stays behind explicit human GO approval unless you turn on auto-FAQ for low-risk questions.",
          },
        ],
      },
      advanced: {
        replyMode: "ask_go",
        captureLeads: true,
        visitorMemory: true,
        handoffToCleo: true,
        dailyMessageLimit: 1000,
      },
    },
  ]
}

const websitesCache = new Map<string, CocoWebsiteProfile[]>()
const websitesListeners = new Map<string, Set<() => void>>()

function storageKeyFor(orgSlug: string): string {
  return `${COCO_WEBSITES_STORAGE_PREFIX}${orgSlug}`
}

function loadWebsites(orgSlug: string): CocoWebsiteProfile[] {
  const existing = websitesCache.get(orgSlug)
  if (existing) return existing

  if (typeof window !== "undefined") {
    try {
      const raw = window.localStorage.getItem(storageKeyFor(orgSlug))
      if (raw) {
        const parsed = JSON.parse(raw) as unknown
        if (Array.isArray(parsed) && parsed.length > 0) {
          websitesCache.set(orgSlug, parsed as CocoWebsiteProfile[])
          return parsed as CocoWebsiteProfile[]
        }
      }
    } catch {
      /* ignore corrupted or private-mode localStorage */
    }
  }

  const seeded = createSeedCocoWebsites()
  websitesCache.set(orgSlug, seeded)
  return seeded
}

function commitWebsites(orgSlug: string, next: CocoWebsiteProfile[]): void {
  websitesCache.set(orgSlug, next)
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(storageKeyFor(orgSlug), JSON.stringify(next))
    } catch {
      /* ignore quota / private mode */
    }
  }
  const subs = websitesListeners.get(orgSlug)
  if (subs) {
    for (const cb of subs) cb()
  }
}

export function getCocoWebsites(orgSlug: string): CocoWebsiteProfile[] {
  return loadWebsites(orgSlug)
}

export function subscribeCocoWebsites(orgSlug: string, listener: () => void): () => void {
  let subs = websitesListeners.get(orgSlug)
  if (!subs) {
    subs = new Set()
    websitesListeners.set(orgSlug, subs)
  }
  subs.add(listener)
  return () => {
    const active = websitesListeners.get(orgSlug)
    if (!active) return
    active.delete(listener)
    if (active.size === 0) websitesListeners.delete(orgSlug)
  }
}

export function useCocoWebsites(orgSlug: string): CocoWebsiteProfile[] {
  const subscribe = React.useCallback(
    (listener: () => void) => subscribeCocoWebsites(orgSlug, listener),
    [orgSlug],
  )
  const getSnapshot = React.useCallback(() => getCocoWebsites(orgSlug), [orgSlug])
  return React.useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
}

export function createCocoWebsite(
  orgSlug: string,
  input: { name: string; domain?: string; accentColor?: string },
): CocoWebsiteProfile {
  const current = loadWebsites(orgSlug)
  const trimmedName = input.name.trim() || "New Website"
  const baseSlug = slugifyWebsiteName(trimmedName)
  const existingSlugs = new Set(current.map((p) => p.slug))
  let slug = baseSlug
  let idx = 2
  while (existingSlugs.has(slug)) {
    slug = `${baseSlug}-${idx}`
    idx += 1
  }
  const normalizedDomain = input.domain ? normalizeDomain(input.domain) : null
  const created: CocoWebsiteProfile = {
    id: `site-${slug}-${Date.now().toString(36)}`,
    name: trimmedName,
    slug,
    status: "draft",
    updatedAt: new Date().toISOString(),
    publishedRevision: 1,
    domains: normalizedDomain ? [normalizedDomain] : [],
    verifiedDomains: [],
    look: {
      displayName: `Coco · ${trimmedName}`,
      accentColor: input.accentColor && HEX_RE.test(input.accentColor) ? input.accentColor : "#1b2640",
      panelBackground: "#ffffff",
      panelBorder: "#e2e8f0",
      font: "Inter",
      shadow: true,
      showLauncherLabel: true,
      launcherLabel: "Ask Coco",
      aiNoticeEnabled: true,
      aiNoticeText: `Answered by Coco — AI assistant for ${trimmedName}`,
      greeting: `Hi! Welcome to ${trimmedName}. How can I help today?`,
      greetingSeconds: 60,
      rememberDismissalMinutes: 1440,
      pageGreetings: [],
      starterQuestions: [
        `What can ${trimmedName} help me with?`,
        "How do I get started?",
      ],
      chatLinks: [{ hash: "chat", ask: "" }],
    },
    personality: {
      mode: "inherit_coco",
      preset: "friendly",
      sliders: { ...PERSONALITY_PRESETS.friendly.sliders },
      replyLanguage: "match_visitor",
      examples: [],
    },
    advanced: {
      replyMode: "auto_faq",
      captureLeads: true,
      visitorMemory: true,
      handoffToCleo: true,
      dailyMessageLimit: 500,
    },
  }
  commitWebsites(orgSlug, [created, ...current])
  return created
}

export function duplicateCocoWebsite(orgSlug: string, profileId: string): CocoWebsiteProfile | null {
  const current = loadWebsites(orgSlug)
  const source = current.find((p) => p.id === profileId)
  if (!source) return null
  const cloned = cloneWebsiteProfile(source)
  const nextName = `${source.name} (Copy)`
  const baseSlug = slugifyWebsiteName(nextName)
  const existingSlugs = new Set(current.map((p) => p.slug))
  let slug = baseSlug
  let idx = 2
  while (existingSlugs.has(slug)) {
    slug = `${baseSlug}-${idx}`
    idx += 1
  }
  const duplicated: CocoWebsiteProfile = {
    ...cloned,
    id: `site-${slug}-${Date.now().toString(36)}`,
    name: nextName,
    slug,
    status: "draft",
    updatedAt: new Date().toISOString(),
    publishedRevision: 1,
    verifiedDomains: [],
  }
  commitWebsites(orgSlug, [duplicated, ...current])
  return duplicated
}

export function saveCocoWebsite(orgSlug: string, nextProfile: CocoWebsiteProfile): CocoWebsiteProfile {
  const current = loadWebsites(orgSlug)
  const existing = current.find((p) => p.id === nextProfile.id)
  const updated: CocoWebsiteProfile = {
    ...cloneWebsiteProfile(nextProfile),
    slug: slugifyWebsiteName(nextProfile.name),
    updatedAt: new Date().toISOString(),
    publishedRevision:
      existing && nextProfile.status === "live"
        ? existing.publishedRevision + 1
        : existing?.publishedRevision ?? nextProfile.publishedRevision,
  }
  const nextList = existing
    ? current.map((p) => (p.id === nextProfile.id ? updated : p))
    : [updated, ...current]
  commitWebsites(orgSlug, nextList)
  return updated
}

export function toggleCocoWebsiteStatus(orgSlug: string, profileId: string): CocoWebsiteProfile | null {
  const current = loadWebsites(orgSlug)
  const target = current.find((p) => p.id === profileId)
  if (!target) return null
  const nextStatus: CocoWebsiteStatus = target.status === "live" ? "paused" : "live"
  const updated: CocoWebsiteProfile = {
    ...cloneWebsiteProfile(target),
    status: nextStatus,
    updatedAt: new Date().toISOString(),
    publishedRevision: nextStatus === "live" ? target.publishedRevision + 1 : target.publishedRevision,
  }
  commitWebsites(
    orgSlug,
    current.map((p) => (p.id === profileId ? updated : p)),
  )
  return updated
}

export function verifyCocoWebsiteDomain(
  orgSlug: string,
  profileId: string,
  domain: string,
): CocoWebsiteProfile | null {
  const current = loadWebsites(orgSlug)
  const target = current.find((p) => p.id === profileId)
  if (!target || !target.domains.includes(domain)) return null
  if (target.verifiedDomains.includes(domain)) return target
  const updated: CocoWebsiteProfile = {
    ...cloneWebsiteProfile(target),
    verifiedDomains: [...target.verifiedDomains, domain],
    updatedAt: new Date().toISOString(),
  }
  commitWebsites(
    orgSlug,
    current.map((p) => (p.id === profileId ? updated : p)),
  )
  return updated
}

export function deleteCocoWebsite(orgSlug: string, profileId: string): boolean {
  const current = loadWebsites(orgSlug)
  const next = current.filter((p) => p.id !== profileId)
  if (next.length === current.length) return false
  commitWebsites(orgSlug, next)
  return true
}

export function resetCocoWebsitesStore(orgSlug?: string): void {
  if (orgSlug) {
    websitesCache.delete(orgSlug)
    if (typeof window !== "undefined") {
      try {
        window.localStorage.removeItem(storageKeyFor(orgSlug))
      } catch {
        /* ignore */
      }
    }
    const subs = websitesListeners.get(orgSlug)
    if (subs) {
      for (const cb of subs) cb()
    }
    return
  }
  const keys = Array.from(websitesCache.keys())
  websitesCache.clear()
  for (const key of keys) {
    resetCocoWebsitesStore(key)
  }
}
