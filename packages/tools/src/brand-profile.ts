// The brand kit's data shape (#111), shared by the worker and the web app's
// Brand kit screen. Pure: no Node imports, so the browser can use it too
// (`@rr/tools/brand-profile`).
//
// One profile per workspace, saved as `brand/profile.json` (+ a readable
// `brand/profile.md`) under the workspace's folder of the `campaign-files`
// bucket. `brand.analyze` fills it from the website; people review and edit it
// section by section on the Brand kit screen. Logos are separate objects under
// `brand/logos/`; the profile keeps their paths.

export const BRAND_PROFILE_MD = "brand/profile.md"
export const BRAND_PROFILE_JSON = "brand/profile.json"
/** Folder (relative to the workspace) for uploaded logos. */
export const BRAND_LOGO_FOLDER = "brand/logos"
/** Folder (relative to the workspace) for earlier versions of the profile. */
export const BRAND_HISTORY_FOLDER = "brand/history"

export type ChannelExample = { do: string; dont: string }

export const LOGO_VARIANTS = ["primary", "secondary", "icon", "light", "dark", "other"] as const
export type LogoVariant = (typeof LOGO_VARIANTS)[number]

export type BrandLogo = {
  id: string
  /** Object path relative to the workspace folder, e.g. `brand/logos/1765-logo.png`. */
  path: string
  /** The uploaded file name. */
  name: string
  variant: LogoVariant
  mimeType: string
  size: number
  /** Exactly one logo is the main one when there are any. */
  isPrimary: boolean
  uploadedAt: string
}

export type BrandIdentity = {
  name: string
  tagline: string
  website: string
  description: string
  logos: BrandLogo[]
}

/** A field people add themselves, inside a custom section. */
export type BrandCustomField = { id: string; label: string; value: string }
/** A section people add themselves ("Hotel policies", "Spokesperson", ...). */
export type BrandCustomSection = { id: string; title: string; fields: BrandCustomField[] }

/** Brand kit > Video: how the crew's videos sound and carry the brand (anti-copy). */
export type BrandVideo = {
  /** Azure neural voice for voice-overs, e.g. vi-VN-NamMinhNeural; "" = the language's default. */
  voice: string
  /** The page handle shown in the watermark and outro, e.g. facebook.com/mmoozie. */
  handle: string
  /** A short name ident mid-video, the drifting watermark, and the outro card. */
  sting: boolean
  watermark: boolean
  outro: boolean
  /** Watermark opacity, 0.1–0.6. */
  opacity: number
  /** Where the ident sits, as a share of the video, 0.3–0.7. */
  stingAt: number
}

export const DEFAULT_BRAND_VIDEO: BrandVideo = { voice: "", handle: "", sting: true, watermark: true, outro: true, opacity: 0.25, stingAt: 0.5 }

const VOICE_NAME = /^[a-z]{2,3}-[A-Z]{2}-[A-Za-z]+Neural$/

/** The saved video block, with every value checked and clamped. */
export function brandVideo(value: unknown): BrandVideo {
  const v = record(value)
  const num = (x: unknown, lo: number, hi: number, d: number) => (typeof x === "number" && Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : d)
  const flag = (x: unknown, d: boolean) => (typeof x === "boolean" ? x : d)
  const voice = text(v.voice)
  return {
    voice: VOICE_NAME.test(voice) ? voice : "",
    handle: text(v.handle).slice(0, 60),
    sting: flag(v.sting, true),
    watermark: flag(v.watermark, true),
    outro: flag(v.outro, true),
    opacity: num(v.opacity, 0.1, 0.6, 0.25),
    stingAt: num(v.stingAt, 0.3, 0.7, 0.5),
  }
}

export type BrandProfile = {
  /** Starts at 1 and goes up on every save; the old one is kept in `brand/history/`. */
  version: number
  updatedAt: string
  /** Who wrote this version: "ollie" (brand.analyze) or "you" (the Brand kit screen). */
  updatedBy: string
  source: { url: string | null; hasText: boolean }
  identity: BrandIdentity
  audience: string
  product: {
    title: string
    price: string
    launchDate: string
    offer: string
    ctaLink: string
  }
  voice: {
    tone: string
    sentenceLength: string
    /** Longest average sentence in words that still sounds like the brand; 0 = unknown. */
    maxSentenceWords: number
    wordsToUse: string[]
    wordsToAvoid: string[]
  }
  visualStyle: { colours: string[]; fonts: string[]; notes: string }
  examples: {
    facebookPost: ChannelExample
    commentReply: ChannelExample
    dmReply: ChannelExample
  }
  custom: BrandCustomSection[]
  /** Brand kit > Video; absent on profiles saved before it existed. */
  video?: BrandVideo
  /**
   * Field paths people locked on the Brand kit screen (e.g. "voice.tone").
   * brand.analyze never changes a locked field.
   */
  locked: string[]
}

export type ProfileMeta = {
  version: number
  updatedAt: string
  url: string | null
  hasText: boolean
  updatedBy?: string
}

// --- shaping untrusted input ----------------------------------------------------

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : ""
}

function list(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return value.map(text).filter((item) => item !== "")
}

function record(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}
}

function example(value: unknown): ChannelExample {
  const raw = record(value)
  return { do: text(raw.do), dont: text(raw.dont) }
}

function variant(value: unknown): LogoVariant {
  return (LOGO_VARIANTS as readonly string[]).includes(String(value)) ? (value as LogoVariant) : "other"
}

/** Logo paths stay inside the workspace's brand folder: no `..`, no leading slash. */
function safeLogoPath(value: unknown): string {
  const path = text(value)
  if (!path.startsWith(`${BRAND_LOGO_FOLDER}/`) || path.includes("..") || path.includes("//")) return ""
  return path
}

function logos(value: unknown): BrandLogo[] {
  if (!Array.isArray(value)) return []
  const out: BrandLogo[] = []
  for (const item of value) {
    const raw = record(item)
    const path = safeLogoPath(raw.path)
    if (path === "") continue
    const size = Number(raw.size)
    out.push({
      id: text(raw.id) || path,
      path,
      name: text(raw.name) || path.split("/").pop() || "logo",
      variant: variant(raw.variant),
      mimeType: text(raw.mimeType),
      size: Number.isFinite(size) && size > 0 ? Math.round(size) : 0,
      isPrimary: raw.isPrimary === true,
      uploadedAt: text(raw.uploadedAt),
    })
  }
  return withOnePrimary(out)
}

/** Keeps exactly one primary logo (the first marked one, else the first logo). */
export function withOnePrimary(items: BrandLogo[]): BrandLogo[] {
  if (items.length === 0) return items
  const index = Math.max(0, items.findIndex((logo) => logo.isPrimary))
  return items.map((logo, i) => ({ ...logo, isPrimary: i === index }))
}

function custom(value: unknown): BrandCustomSection[] {
  if (!Array.isArray(value)) return []
  return value
    .map((item, i) => {
      const raw = record(item)
      const fields = Array.isArray(raw.fields)
        ? raw.fields.map((field, j) => {
            const f = record(field)
            return { id: text(f.id) || `f${j + 1}`, label: text(f.label), value: text(f.value) }
          })
        : []
      return {
        id: text(raw.id) || `s${i + 1}`,
        title: text(raw.title),
        fields: fields.filter((field) => field.label !== "" || field.value !== ""),
      }
    })
    .filter((section) => section.title !== "" || section.fields.length > 0)
}

/** Shapes untrusted input (a model reply or a saved file) into a full profile; missing fields become empty. */
export function normalizeProfile(raw: unknown, meta: ProfileMeta): BrandProfile {
  const input = record(raw)
  const identity = record(input.identity)
  const product = record(input.product)
  const voice = record(input.voice)
  const visual = record(input.visualStyle)
  const examples = record(input.examples)
  const maxWords = Number(voice.maxSentenceWords)
  return {
    version: meta.version,
    updatedAt: meta.updatedAt,
    updatedBy: meta.updatedBy ?? (text(input.updatedBy) || "ollie"),
    source: { url: meta.url, hasText: meta.hasText },
    identity: {
      name: text(identity.name),
      tagline: text(identity.tagline),
      website: text(identity.website),
      description: text(identity.description),
      logos: logos(identity.logos),
    },
    audience: text(input.audience),
    product: {
      title: text(product.title),
      price: text(product.price),
      launchDate: text(product.launchDate),
      offer: text(product.offer),
      ctaLink: text(product.ctaLink),
    },
    voice: {
      tone: text(voice.tone),
      sentenceLength: text(voice.sentenceLength),
      maxSentenceWords: Number.isFinite(maxWords) && maxWords > 0 ? Math.round(maxWords) : 0,
      wordsToUse: list(voice.wordsToUse),
      wordsToAvoid: list(voice.wordsToAvoid),
    },
    visualStyle: { colours: list(visual.colours), fonts: list(visual.fonts), notes: text(visual.notes) },
    examples: {
      facebookPost: example(examples.facebookPost),
      commentReply: example(examples.commentReply),
      dmReply: example(examples.dmReply),
    },
    custom: custom(input.custom),
    ...(input.video !== undefined ? { video: brandVideo(input.video) } : {}),
    locked: [...new Set(list(input.locked).filter((path) => LOCKABLE.test(path)))],
  }
}

const LOCKABLE = /^(identity|audience|product|voice|visualStyle|examples)(\.[A-Za-z]+)*$/

/** The value at a dotted path ("voice.tone") of a profile. */
export function getAt(profile: BrandProfile, path: string): unknown {
  return path
    .split(".")
    .reduce<unknown>((value, key) => (value as Record<string, unknown> | undefined)?.[key], profile)
}

/** A copy of the profile with the value at a dotted path replaced. */
export function setAt(profile: BrandProfile, path: string, value: unknown): BrandProfile {
  const keys = path.split(".")
  const write = (node: Record<string, unknown>, i: number): Record<string, unknown> => ({
    ...node,
    [keys[i]]: i === keys.length - 1 ? value : write((node[keys[i]] as Record<string, unknown>) ?? {}, i + 1),
  })
  return write(profile as unknown as Record<string, unknown>, 0) as unknown as BrandProfile
}

/** A saved `brand/profile.json` → profile, or null when it is not JSON. */
export function parseSavedProfile(raw: string): BrandProfile | null {
  try {
    const saved = record(JSON.parse(raw))
    const source = record(saved.source)
    return normalizeProfile(saved, {
      version: Number(saved.version) || 1,
      updatedAt: text(saved.updatedAt),
      url: text(source.url) || null,
      hasText: source.hasText === true,
      updatedBy: text(saved.updatedBy) || "ollie",
    })
  } catch {
    return null
  }
}

/** An empty profile, for a workspace that has none yet. */
export function emptyProfile(): BrandProfile {
  return normalizeProfile({}, { version: 0, updatedAt: "", url: null, hasText: false, updatedBy: "you" })
}

/**
 * A fresh `brand.analyze` result over the saved profile. The analysis rewrites
 * what it learns from the website, but what only people provide is kept:
 * logos, custom sections, any identity field they already filled, and every
 * field they locked.
 */
export function mergeAnalyzed(previous: BrandProfile | null, analyzed: BrandProfile): BrandProfile {
  if (!previous) return analyzed
  const keep = (mine: string, theirs: string): string => (mine !== "" ? mine : theirs)
  const merged: BrandProfile = {
    ...analyzed,
    identity: {
      name: keep(previous.identity.name, analyzed.identity.name),
      tagline: keep(previous.identity.tagline, analyzed.identity.tagline),
      website: keep(previous.identity.website, analyzed.identity.website),
      description: keep(previous.identity.description, analyzed.identity.description),
      logos: previous.identity.logos,
    },
    custom: previous.custom,
    ...(previous.video ? { video: previous.video } : {}),
    locked: previous.locked,
  }
  // Locked fields keep exactly what people wrote, even when it is empty.
  return previous.locked.reduce((profile, path) => setAt(profile, path, getAt(previous, path)), merged)
}

// --- completeness (what the review screen flags) ---------------------------------

export type SectionId = "identity" | "audience" | "product" | "voice" | "visual" | "examples"

/** The fields a section still misses, by label; empty = complete. */
export function missingFields(profile: BrandProfile): Record<SectionId, string[]> {
  const missing = (pairs: [string, boolean][]): string[] => pairs.filter(([, ok]) => !ok).map(([label]) => label)
  const ex = profile.examples
  return {
    identity: missing([
      ["Brand name", profile.identity.name !== ""],
      ["Logo", profile.identity.logos.length > 0],
      ["Tagline", profile.identity.tagline !== ""],
    ]),
    audience: missing([["Audience", profile.audience !== ""]]),
    product: missing([
      ["Title", profile.product.title !== ""],
      ["Offer", profile.product.offer !== ""],
      ["CTA link", profile.product.ctaLink !== ""],
    ]),
    voice: missing([
      ["Tone", profile.voice.tone !== ""],
      ["Words to use", profile.voice.wordsToUse.length > 0],
      ["Words to avoid", profile.voice.wordsToAvoid.length > 0],
    ]),
    visual: missing([["Colours", profile.visualStyle.colours.length > 0]]),
    examples: missing([
      ["Facebook post", ex.facebookPost.do !== ""],
      ["Comment reply", ex.commentReply.do !== ""],
      ["DM reply", ex.dmReply.do !== ""],
    ]),
  }
}

// --- markdown ---------------------------------------------------------------------

function bullets(items: readonly string[]): string {
  return items.length > 0 ? items.map((item) => `- ${item}`).join("\n") : "- (none)"
}

/** The readable `brand/profile.md`, also what every writing agent gets in its prompt. */
export function renderProfileMarkdown(profile: BrandProfile): string {
  const channel = (title: string, item: ChannelExample): string =>
    [`### ${title}`, `- Do: ${item.do || "(none)"}`, `- Don't: ${item.dont || "(none)"}`].join("\n")
  const primary = profile.identity.logos.find((logo) => logo.isPrimary)
  const logoLines =
    profile.identity.logos.length > 0
      ? profile.identity.logos.map((logo) => `- ${logo.name} (${logo.variant}${logo.isPrimary ? ", main" : ""}): ${logo.path}`)
      : ["- (none)"]
  const customLines = profile.custom.flatMap((section) => [
    "",
    `## ${section.title || "Notes"}`,
    ...(section.fields.length > 0
      ? section.fields.map((field) => `- ${field.label || "Note"}: ${field.value || "(empty)"}`)
      : ["- (none)"]),
  ])
  return [
    `# Brand profile (version ${profile.version})`,
    "",
    `Updated ${profile.updatedAt}${profile.updatedBy === "you" ? " by you" : ""}${profile.source.url ? ` from ${profile.source.url}` : ""}.`,
    "",
    "## Identity",
    `- Brand name: ${profile.identity.name || "(unknown)"}`,
    `- Tagline: ${profile.identity.tagline || "(none)"}`,
    `- Website: ${profile.identity.website || "(none)"}`,
    `- About: ${profile.identity.description || "(none)"}`,
    `- Main logo: ${primary ? primary.path : "(none)"}`,
    "",
    "Logos:",
    ...logoLines,
    "",
    "## Audience",
    profile.audience || "(unknown)",
    "",
    "## Product",
    `- Title: ${profile.product.title || "(unknown)"}`,
    `- Price: ${profile.product.price || "(unknown)"}`,
    `- Launch date: ${profile.product.launchDate || "(unknown)"}`,
    `- Offer: ${profile.product.offer || "(none)"}`,
    `- CTA link: ${profile.product.ctaLink || "(none)"}`,
    "",
    "## Voice",
    `- Tone: ${profile.voice.tone || "(unknown)"}`,
    `- Sentence length: ${profile.voice.sentenceLength || "(unknown)"}`,
    "",
    "Words to use:",
    bullets(profile.voice.wordsToUse),
    "",
    "Words to avoid (banned: the publish gate blocks them):",
    bullets(profile.voice.wordsToAvoid),
    "",
    "## Visual style",
    `- Colours: ${profile.visualStyle.colours.join(", ") || "(unknown)"}`,
    `- Fonts: ${profile.visualStyle.fonts.join(", ") || "(unknown)"}`,
    `- Notes: ${profile.visualStyle.notes || "(none)"}`,
    "",
    "## Examples per channel",
    channel("Facebook post", profile.examples.facebookPost),
    channel("Comment reply", profile.examples.commentReply),
    channel("DM reply", profile.examples.dmReply),
    ...customLines,
    "",
  ].join("\n")
}
