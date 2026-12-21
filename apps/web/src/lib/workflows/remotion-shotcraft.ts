import type { TrendFactoryPost } from "./trend-factory-seed"

export type ShotRecipeId =
  | "contrast_split"
  | "book_launch_3d"
  | "framework_steps"
  | "metric_slam"
  | "motion_reel_9x16"

export type BrandCanvasTheme = {
  companyName: string
  websiteDomain: string
  productTitle: string
  productBadge: string
  authorsLine: string
  disclaimer: string
  primaryBg: string
  surfaceBg: string
  cardBg: string
  accentColor: string
  secondaryAccent: string
  paperColor: string
  mutedText: string
  logoUrl?: string
  fontDisplay?: string
  fontBody?: string
}

export type ShotcraftKeyframe = {
  id: string
  beatIndex: number
  label: string
  timeSec: number
  headline: string
  caption: string
  highlightWord: string
  svgMarkup: string
}

export const DEFAULT_WORKOPTIONAL_BRAND_THEME: BrandCanvasTheme = {
  companyName: "WorkOptional",
  websiteDomain: "workoptional.ai",
  productTitle: "The Ten Commandments for the AI Age",
  productBadge: "BOOK 2 · FEB 23, 2027",
  authorsLine: "San Eng · Dr. Felix Arndt · Alvin Foo",
  disclaimer: "Education, not investment advice.",
  primaryBg: "#0B1220",
  surfaceBg: "#131D31",
  cardBg: "#18243B",
  accentColor: "#DC2626",
  secondaryAccent: "#10B981",
  paperColor: "#F8FAFC",
  mutedText: "#94A3B8",
  fontDisplay: "Inter, system-ui, sans-serif",
  fontBody: "Inter, system-ui, sans-serif",
}

const HEX_COLOR_PATTERN = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/

function validHex(value: unknown, fallback: string): string {
  return typeof value === "string" && HEX_COLOR_PATTERN.test(value.trim())
    ? value.trim()
    : fallback
}

function validString(value: unknown, fallback: string): string {
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : fallback
}

export function resolveBrandCanvasTheme(
  overrides?: Partial<BrandCanvasTheme>,
): BrandCanvasTheme {
  const base = DEFAULT_WORKOPTIONAL_BRAND_THEME
  const source = overrides ?? {}
  return {
    companyName: validString(source.companyName, base.companyName),
    websiteDomain: validString(source.websiteDomain, base.websiteDomain),
    productTitle: validString(source.productTitle, base.productTitle),
    productBadge: validString(source.productBadge, base.productBadge),
    authorsLine: validString(source.authorsLine, base.authorsLine),
    disclaimer: validString(source.disclaimer, base.disclaimer),
    primaryBg: validHex(source.primaryBg, base.primaryBg),
    surfaceBg: validHex(source.surfaceBg, base.surfaceBg),
    cardBg: validHex(source.cardBg, base.cardBg),
    accentColor: validHex(source.accentColor, base.accentColor),
    secondaryAccent: validHex(source.secondaryAccent, base.secondaryAccent),
    paperColor: validHex(source.paperColor, base.paperColor),
    mutedText: validHex(source.mutedText, base.mutedText),
    logoUrl: source.logoUrl && source.logoUrl.trim() ? source.logoUrl.trim() : undefined,
    fontDisplay: validString(
      source.fontDisplay,
      base.fontDisplay ?? "Inter, system-ui, sans-serif",
    ),
    fontBody: validString(source.fontBody, base.fontBody ?? "Inter, system-ui, sans-serif"),
  }
}

export function escapeSvg(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;")
}

const STOP_WORDS = new Set([
  "the",
  "and",
  "for",
  "with",
  "that",
  "this",
  "your",
  "from",
  "into",
  "before",
  "after",
  "about",
  "without",
  "their",
  "there",
  "they",
  "will",
  "what",
  "when",
  "which",
  "have",
  "been",
  "more",
  "most",
  "than",
  "then",
  "also",
  "only",
  "just",
  "does",
  "make",
  "like",
  "over",
  "under",
  "every",
  "still",
  "because",
  "instead",
])

function normalizeWhitespace(text: string): string {
  return text.replace(/\s+/g, " ").trim()
}

function truncate(text: string, maxChars: number): string {
  const clean = normalizeWhitespace(text)
  if (clean.length <= maxChars) return clean
  return `${clean.slice(0, Math.max(0, maxChars - 3)).trimEnd()}...`
}

function splitSentences(text: string): string[] {
  return text
    .replace(/\r/g, "")
    .split(/\n+|(?<=[.!?])\s+/)
    .map((part) => normalizeWhitespace(part.replace(/^[-*\d.)\s]+/, "")))
    .filter((part) => part.length > 12)
}

function wrapText(text: string, maxChars: number, maxLines: number): string[] {
  const clean = normalizeWhitespace(text)
  if (!clean) return [""]
  const words = clean.split(" ")
  const lines: string[] = []
  let current = ""
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word
    if (candidate.length <= maxChars) {
      current = candidate
    } else {
      if (current) lines.push(current)
      current = word.length > maxChars ? `${word.slice(0, Math.max(1, maxChars - 1))}…` : word
      if (lines.length >= maxLines) break
    }
  }
  if (current && lines.length < maxLines) lines.push(current)
  if (lines.length === 0) lines.push(truncate(clean, maxChars))
  if (lines.length >= maxLines) {
    const consumed = lines.join(" ").length
    if (consumed < clean.length - 2) {
      const last = lines[maxLines - 1] ?? ""
      lines[maxLines - 1] = `${last.slice(0, Math.max(1, last.length - 1)).trimEnd()}...`
    }
  }
  return lines.map((line) => line.replace(/…/g, "..."))
}

function hashString(input: string): number {
  let hash = 0
  for (let i = 0; i < input.length; i += 1) {
    hash = (hash * 31 + input.charCodeAt(i)) >>> 0
  }
  return hash
}

const WORD_NUMBERS: Record<string, string> = {
  one: "1",
  two: "2",
  three: "3",
  four: "4",
  five: "5",
  six: "6",
  seven: "7",
  eight: "8",
  nine: "9",
  ten: "10",
}

function extractHighlightWord(text: string): string {
  const tokens = normalizeWhitespace(text)
    .replace(/[^A-Za-z0-9\s-]/g, " ")
    .split(/\s+/)
    .filter((token) => token.length > 3 && !STOP_WORDS.has(token.toLowerCase()))
  if (tokens.length === 0) return "RULE"
  const sorted = [...tokens].sort((a, b) => b.length - a.length)
  return (sorted[0] ?? "RULE").toUpperCase()
}

function extractMetric(post: TrendFactoryPost): { value: string; label: string } {
  const corpus = [post.title, post.hook, post.body].join(" ")
  const percent = corpus.match(/\b(\d+(?:\.\d+)?)\s?%/)
  if (percent) return { value: `${percent[1]}%`, label: "MEASURED SIGNAL" }
  const multiplier = corpus.match(/\b(\d+(?:\.\d+)?)\s?(?:x|×)\b/)
  if (multiplier) return { value: `${multiplier[1]}x`, label: "COMPOUNDING OUTCOME" }
  const minutes = corpus.match(/\b(\d+)[-\s]?min(?:ute)?s?\b/)
  if (minutes) return { value: `${minutes[1]}m`, label: "SESSION LENGTH" }
  const slides = corpus.match(/\b(\d+)[-\s]?slide\b/)
  if (slides) return { value: `${slides[1]} Slides`, label: "FRAMEWORK DECK" }
  const questions = corpus.match(/\b(\d+)\s+questions?\b/i)
  if (questions) return { value: `${questions[1]} Rules`, label: "DECISION CHECKLIST" }
  const wordNumber = corpus.match(/\b(one|two|three|four|five|six|seven|eight|nine|ten)\s+(questions?|rules?|steps?|commandments?)\b/i)
  if (wordNumber) {
    const raw = wordNumber[1]?.toLowerCase() ?? "three"
    const noun = wordNumber[2]?.toLowerCase() ?? "rules"
    const value = WORD_NUMBERS[raw] ?? "3"
    return {
      value: `${value} ${noun.charAt(0).toUpperCase()}${noun.slice(1)}`,
      label: "DECISION CHECKLIST",
    }
  }
  const seconds = corpus.match(/\b(\d+)[-\s]?second\b/)
  if (seconds) return { value: `${seconds[1]}s`, label: "HOOK WINDOW" }
  const fallback = post.index % 4
  if (fallback === 0) return { value: "3x", label: "LEVERAGE MULTIPLIER" }
  if (fallback === 1) return { value: "93%", label: "BRAND FIT SCORE" }
  if (fallback === 2) return { value: "45m", label: "TEAM SESSION" }
  return { value: "10 Rules", label: "BOOK 2 COMMANDMENTS" }
}

function extractCommandment(post: TrendFactoryPost): string {
  const match = `${post.title} ${post.body} ${post.hook}`.match(
    /Commandments?\s*#?\s*(\d+)/i,
  )
  if (match && match[1]) return `BOOK 2 · COMMANDMENT #${match[1]}`
  return "BOOK 2 · FOUNDING COMMANDMENT"
}

export function selectShotRecipe(post: TrendFactoryPost): {
  recipe: ShotRecipeId
  label: string
  reason: string
} {
  if (post.format === "video_9x16") {
    return {
      recipe: "motion_reel_9x16",
      label: "Motion Reel 9:16",
      reason: "Vertical video format uses the cinematic story-beat reel recipe.",
    }
  }
  if (post.format === "carousel") {
    return {
      recipe: "framework_steps",
      label: "Framework Steps",
      reason: "Carousel format maps cleanly to numbered step cards and swipe progression.",
    }
  }
  const corpus = `${post.title} ${post.hook} ${post.body} ${post.trendTopic} ${post.visualStyle}`.toLowerCase()
  const metricPattern = /(?:\d+(?:\.\d+)?\s?%|\bmetric\b|\bbenchmark\b|\bquestions?\b|\b3-second\b|\bthree questions?\b|\b\d+[-\s]?(?:slide|minute|second|rule|step)s?\b)/i
  if (metricPattern.test(corpus)) {
    return {
      recipe: "metric_slam",
      label: "Metric Slam",
      reason: "Fact, stat or checklist signal leads with a giant metric and benchmark bars.",
    }
  }
  const contrastPattern = /(?:not the problem|\bvs\.?\b|\bversus\b|\bmyth\b|\bcontrarian\b|\bmeme\b|\btrap\b|\bwrong\b|\bmyth\b)/i
  if (contrastPattern.test(corpus)) {
    return {
      recipe: "contrast_split",
      label: "Contrast Split",
      reason: "Contrarian or comparison angle shines as a side-by-side old trap vs new rule.",
    }
  }
  const launchPattern = /(?:book|launch|chapter|keynote|editorial hero|feb 23|commandment|the ten commandments)/i
  if (launchPattern.test(corpus)) {
    return {
      recipe: "book_launch_3d",
      label: "Book Launch 3D",
      reason: "Book, launch and editorial hero posts feature the angled hardcover centerpiece.",
    }
  }
  return {
    recipe: "contrast_split",
    label: "Contrast Split",
    reason: "Default editorial contrast layout keeps a dense two-card centerpiece.",
  }
}

type CanvasSize = { width: number; height: number }

function canvasSizeForAspect(aspect: TrendFactoryPost["aspectRatio"]): CanvasSize {
  if (aspect === "1:1") return { width: 1080, height: 1080 }
  if (aspect === "4:5") return { width: 1080, height: 1350 }
  if (aspect === "16:9") return { width: 1280, height: 720 }
  return { width: 1080, height: 1920 }
}

type Beat = { label: string; timeSec: number }

const REEL_BEATS: readonly Beat[] = [
  { label: "0-3s HOOK", timeSec: 0 },
  { label: "3-20s PROOF", timeSec: 3 },
  { label: "20-48s RULE", timeSec: 20 },
  { label: "48-55s CTA", timeSec: 48 },
]

function beatCopy(
  post: TrendFactoryPost,
  beatIndex: number,
  theme: BrandCanvasTheme,
): { label: string; timeSec: number; headline: string; caption: string; highlightWord: string } {
  const beat = REEL_BEATS[beatIndex] ?? REEL_BEATS[0]!
  const sentences = splitSentences(post.body)
  const hookLine = normalizeWhitespace(post.hook.split("\n")[0] ?? post.hook)
  if (beatIndex === 0) {
    return {
      label: beat.label,
      timeSec: beat.timeSec,
      headline: post.title,
      caption: hookLine,
      highlightWord: extractHighlightWord(post.title),
    }
  }
  if (beatIndex === 1) {
    return {
      label: beat.label,
      timeSec: beat.timeSec,
      headline: "The proof behind the claim",
      caption: sentences[0] ?? normalizeWhitespace(post.hook),
      highlightWord: extractHighlightWord(sentences[0] ?? post.title),
    }
  }
  if (beatIndex === 2) {
    const ruleLine =
      sentences[sentences.length - 1] ?? `Apply one rule from ${theme.productTitle}.`
    return {
      label: beat.label,
      timeSec: beat.timeSec,
      headline: "The rule to apply today",
      caption: ruleLine,
      highlightWord: extractHighlightWord(ruleLine),
    }
  }
  return {
    label: beat.label,
    timeSec: beat.timeSec,
    headline: post.cta,
    caption: `${theme.companyName} · ${theme.websiteDomain} · ${theme.disclaimer}`,
    highlightWord: extractHighlightWord(post.cta),
  }
}

type RenderOptions = {
  recipeOverride?: ShotRecipeId
  slideIndex?: number
  beatIndex?: number
  backgroundImageUrl?: string
  referenceBadges?: string[]
  showSafeZones?: boolean
}

function renderGridLines(width: number, height: number, color: string): string {
  const lines: string[] = []
  const step = 72
  for (let x = step; x < width; x += step) {
    lines.push(
      `<line x1="${x}" y1="0" x2="${x}" y2="${height}" stroke="${color}" stroke-width="1" opacity="0.06" />`,
    )
  }
  for (let y = step; y < height; y += step) {
    lines.push(
      `<line x1="0" y1="${y}" x2="${width}" y2="${y}" stroke="${color}" stroke-width="1" opacity="0.06" />`,
    )
  }
  return `<g data-role="swiss-grid">${lines.join("")}</g>`
}

function renderBackground(
  width: number,
  height: number,
  theme: BrandCanvasTheme,
  id: string,
  backgroundImageUrl?: string,
): string {
  const parts: string[] = []
  parts.push(
    `<defs>` +
      `<radialGradient id="${id}-spot" cx="50%" cy="42%" r="72%">` +
      `<stop offset="0%" stop-color="${theme.accentColor}" stop-opacity="0.24" />` +
      `<stop offset="46%" stop-color="${theme.surfaceBg}" stop-opacity="0.2" />` +
      `<stop offset="100%" stop-color="#000000" stop-opacity="0.42" />` +
      `</radialGradient>` +
      `<radialGradient id="${id}-cool" cx="82%" cy="18%" r="48%">` +
      `<stop offset="0%" stop-color="${theme.secondaryAccent}" stop-opacity="0.18" />` +
      `<stop offset="100%" stop-color="${theme.secondaryAccent}" stop-opacity="0" />` +
      `</radialGradient>` +
      `</defs>`,
  )
  parts.push(`<rect x="0" y="0" width="${width}" height="${height}" fill="${theme.primaryBg}" />`)
  if (backgroundImageUrl && backgroundImageUrl.trim()) {
    parts.push(
      `<image data-role="hybrid-bg" href="${escapeSvg(backgroundImageUrl.trim())}" x="0" y="0" width="${width}" height="${height}" preserveAspectRatio="xMidYMid slice" />`,
    )
    parts.push(
      `<rect data-role="editorial-scrim" x="0" y="0" width="${width}" height="${height}" fill="#020617" opacity="0.68" />`,
    )
  }
  parts.push(
    `<rect x="0" y="0" width="${width}" height="${height}" fill="url(#${id}-spot)" />`,
  )
  parts.push(
    `<rect x="0" y="0" width="${width}" height="${height}" fill="url(#${id}-cool)" />`,
  )
  parts.push(renderGridLines(width, height, theme.paperColor))
  return parts.join("")
}

function renderHeader(
  post: TrendFactoryPost,
  theme: BrandCanvasTheme,
  width: number,
  pad: number,
  headerY: number,
  compact: boolean,
): string {
  const size = compact ? 38 : 44
  const x = pad
  const y = headerY - size
  const letter = (theme.companyName.replace(/[^A-Za-z0-9]/g, "").charAt(0) || "W").toUpperCase()
  const platformText = `${post.platformLabel} · ${post.aspectRatio}`
  const badgeFont = compact ? 12 : 14
  const badgePad = 16
  const badgeW = Math.max(compact ? 150 : 180, Math.round(theme.productBadge.length * (badgeFont * 0.72)) + badgePad * 2)
  const badgeX = Math.max(pad + size + 160, width - pad - badgeW)
  const badgeH = compact ? 28 : 32
  const badgeY = headerY - size + Math.round((size - badgeH) / 2)
  const logoMarkup = theme.logoUrl
    ? `<image href="${escapeSvg(theme.logoUrl)}" x="${x}" y="${y}" width="${size}" height="${size}" preserveAspectRatio="xMidYMid meet" />`
    : `<rect x="${x}" y="${y}" width="${size}" height="${size}" rx="${compact ? 10 : 12}" fill="${theme.accentColor}" />` +
      `<text x="${x + size / 2}" y="${y + size * 0.68}" text-anchor="middle" font-family="${escapeSvg(theme.fontDisplay)}" font-size="${compact ? 20 : 24}" font-weight="800" fill="${theme.paperColor}">${escapeSvg(letter)}</text>`
  const companyBaseline = y + size * 0.68
  return (
    `<g data-role="header">` +
    logoMarkup +
    `<text x="${x + size + 14}" y="${companyBaseline}" font-family="${escapeSvg(theme.fontDisplay)}" font-size="${compact ? 22 : 26}" font-weight="700" fill="${theme.paperColor}">${escapeSvg(theme.companyName)}</text>` +
    `<text x="${badgeX - 18}" y="${badgeY + badgeH * 0.68}" text-anchor="end" font-family="${escapeSvg(theme.fontBody)}" font-size="${compact ? 14 : 16}" fill="${theme.mutedText}">${escapeSvg(platformText)}</text>` +
    `<rect x="${badgeX}" y="${badgeY}" width="${badgeW}" height="${badgeH}" rx="${badgeH / 2}" fill="${theme.surfaceBg}" stroke="${theme.accentColor}" stroke-width="1.5" />` +
    `<text x="${badgeX + badgeW / 2}" y="${badgeY + badgeH * 0.68}" text-anchor="middle" font-family="${escapeSvg(theme.fontBody)}" font-size="${badgeFont}" font-weight="700" letter-spacing="1.2" fill="${theme.paperColor}">${escapeSvg(theme.productBadge)}</text>` +
    `</g>`
  )
}

function renderFooter(
  post: TrendFactoryPost,
  theme: BrandCanvasTheme,
  width: number,
  height: number,
  pad: number,
  compact: boolean,
): string {
  const bottomBaseline = height - (compact ? 24 : 34)
  const pillHeight = compact ? 38 : 44
  const pillY = bottomBaseline - pillHeight - (compact ? 10 : 16)
  const pillFont = compact ? 16 : 18
  const maxCtaChars = Math.max(24, Math.floor((width - pad * 2 - 56) / (pillFont * 0.56)))
  const ctaText = truncate(post.cta, maxCtaChars)
  const pillW = Math.min(
    width - pad * 2,
    Math.max(compact ? 240 : 300, Math.round(ctaText.length * pillFont * 0.58) + 56),
  )
  const disclaimerMax = compact ? 42 : 60
  return (
    `<g data-role="footer">` +
    `<rect data-role="cta-pill" x="${pad}" y="${pillY}" width="${pillW}" height="${pillHeight}" rx="${pillHeight / 2}" fill="${theme.accentColor}" />` +
    `<text x="${pad + 26}" y="${pillY + pillHeight * 0.64}" font-family="${escapeSvg(theme.fontDisplay)}" font-size="${pillFont}" font-weight="700" fill="${theme.paperColor}">${escapeSvg(ctaText)}</text>` +
    `<text x="${pad}" y="${bottomBaseline}" font-family="${escapeSvg(theme.fontBody)}" font-size="${compact ? 15 : 18}" font-weight="600" fill="${theme.paperColor}">${escapeSvg(theme.websiteDomain)}</text>` +
    `<text x="${width - pad}" y="${bottomBaseline}" text-anchor="end" font-family="${escapeSvg(theme.fontBody)}" font-size="${compact ? 12 : 14}" fill="${theme.mutedText}">${escapeSvg(truncate(theme.disclaimer, disclaimerMax))}</text>` +
    `</g>`
  )
}

function renderReferenceBadges(
  badges: string[] | undefined,
  theme: BrandCanvasTheme,
  pad: number,
  y: number,
  compact: boolean,
): string {
  if (!badges || badges.length === 0) return ""
  const height = compact ? 20 : 24
  let cursor = pad + 120
  const items: string[] = []
  for (const badge of badges.slice(0, 3)) {
    const label = truncate(badge, 26)
    const w = Math.round(label.length * (compact ? 6.4 : 7.2)) + 24
    items.push(
      `<rect x="${cursor}" y="${y}" width="${w}" height="${height}" rx="${height / 2}" fill="${theme.surfaceBg}" stroke="${theme.secondaryAccent}" stroke-width="1" opacity="0.9" />` +
        `<text x="${cursor + w / 2}" y="${y + height * 0.68}" text-anchor="middle" font-family="${escapeSvg(theme.fontBody)}" font-size="${compact ? 11 : 12}" fill="${theme.paperColor}">${escapeSvg(label)}</text>`,
    )
    cursor += w + 10
  }
  return `<g data-role="reference-badges">${items.join("")}</g>`
}

type CenterpieceInput = {
  post: TrendFactoryPost
  theme: BrandCanvasTheme
  width: number
  height: number
  pad: number
  centerTop: number
  centerH: number
  slideIndex: number
  beat: ReturnType<typeof beatCopy>
  beatIndex: number
  id: string
}

function renderContrastSplit(input: CenterpieceInput): string {
  const { post, theme, width, pad, centerTop, centerH } = input
  const gap = 24
  const cardW = Math.floor((width - pad * 2 - gap) / 2)
  const xA = pad
  const xB = pad + cardW + gap
  const y = centerTop
  const s = Math.min(1, Math.max(0.68, centerH / 520))
  const sentences = splitSentences(post.body)
  const trapBullets = [
    truncate(sentences[0] ?? post.hook, 64),
    truncate(sentences[1] ?? post.trendTopic, 64),
  ]
  const ruleBullets = [
    truncate(sentences[sentences.length - 1] ?? post.title, 64),
    truncate(sentences[sentences.length - 2] ?? post.cta, 64),
  ]
  const bulletFont = Math.round(21 * s)
  const bulletLineH = Math.round(28 * s)
  const bulletMaxChars = Math.floor((cardW - 72) / (bulletFont * 0.54))
  const cardInner = (x: number, bullets: string[], positive: boolean): string => {
    const stroke = positive ? theme.secondaryAccent : "#B91C1C"
    const accentFill = positive ? theme.secondaryAccent : "#B91C1C"
    const label = positive
      ? `${theme.companyName.toUpperCase()} RULE`
      : "THE OLD TRAP"
    const subLabel = positive ? post.trendTopic.toUpperCase() : "TOOL-FIRST CHAOS"
    const iconX = x + 46
    const iconY = y + 56
    const icon = positive
      ? `<circle cx="${iconX}" cy="${iconY}" r="18" fill="${accentFill}" />` +
        `<path d="M ${iconX - 8} ${iconY + 1} l 6 6 l 10 -12" fill="none" stroke="${theme.paperColor}" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round" />`
      : `<circle cx="${iconX}" cy="${iconY}" r="18" fill="${accentFill}" />` +
        `<path d="M ${iconX - 7} ${iconY - 7} L ${iconX + 7} ${iconY + 7} M ${iconX + 7} ${iconY - 7} L ${iconX - 7} ${iconY + 7}" stroke="${theme.paperColor}" stroke-width="3.5" stroke-linecap="round" />`
    const bulletRows: string[] = []
    let by = y + Math.round(160 * s)
    bullets.forEach((bullet) => {
      const lines = wrapText(bullet, Math.max(14, bulletMaxChars), 2)
      bulletRows.push(
        `<circle cx="${x + 42}" cy="${by - bulletFont * 0.32}" r="${Math.max(4, 5 * s)}" fill="${accentFill}" />`,
      )
      lines.forEach((line, index) => {
        bulletRows.push(
          `<text x="${x + 60}" y="${by + index * bulletLineH}" font-family="${escapeSvg(theme.fontBody)}" font-size="${bulletFont}" fill="${theme.paperColor}">${escapeSvg(line)}</text>`,
        )
      })
      by += lines.length * bulletLineH + Math.round(26 * s)
    })
    const ctaY = y + centerH - Math.round(64 * s)
    const ctaMarkup = positive
      ? `<rect x="${x + 32}" y="${ctaY}" width="${Math.min(cardW - 64, 280)}" height="${Math.round(38 * s)}" rx="${Math.round(19 * s)}" fill="${theme.secondaryAccent}" />` +
        `<text x="${x + 32 + 20}" y="${ctaY + Math.round(38 * s) * 0.66}" font-family="${escapeSvg(theme.fontDisplay)}" font-size="${Math.round(16 * s)}" font-weight="700" fill="${theme.primaryBg}">SAVE THIS RULE</text>`
      : `<rect x="${x + 32}" y="${ctaY}" width="${Math.min(cardW - 64, 240)}" height="${Math.round(38 * s)}" rx="${Math.round(19 * s)}" fill="none" stroke="${stroke}" stroke-width="1.5" opacity="0.7" />` +
        `<text x="${x + 52}" y="${ctaY + Math.round(38 * s) * 0.66}" font-family="${escapeSvg(theme.fontDisplay)}" font-size="${Math.round(15 * s)}" font-weight="700" fill="${theme.mutedText}">STOP AND REWRITE</text>`
    return (
      `<g data-role="${positive ? "contrast-card-rule" : "contrast-card-trap"}">` +
      `<rect x="${x}" y="${y}" width="${cardW}" height="${centerH}" rx="24" fill="${positive ? theme.cardBg : theme.surfaceBg}" stroke="${stroke}" stroke-width="${positive ? 2.5 : 2}" />` +
      icon +
      `<text x="${x + 78}" y="${iconY - 14}" font-family="${escapeSvg(theme.fontBody)}" font-size="${Math.round(16 * s)}" font-weight="800" letter-spacing="1.4" fill="${positive ? theme.secondaryAccent : "#FCA5A5"}">${escapeSvg(label)}</text>` +
      `<text x="${x + 78}" y="${iconY + 20}" font-family="${escapeSvg(theme.fontDisplay)}" font-size="${Math.round(21 * s)}" font-weight="700" fill="${theme.paperColor}">${escapeSvg(truncate(subLabel, 24))}</text>` +
      bulletRows.join("") +
      ctaMarkup +
      `</g>`
    )
  }
  return (
    `<g data-role="centerpiece" data-y="${centerTop}" data-height="${centerH}">` +
    cardInner(xA, trapBullets, false) +
    cardInner(xB, ruleBullets, true) +
    `</g>`
  )
}

function renderBookLaunch3D(input: CenterpieceInput): string {
  const { post, theme, width, pad, centerTop, centerH } = input
  const pillH = 36
  const pillY = centerTop
  const innerTop = centerTop + pillH + 18
  const innerH = Math.max(120, centerH - pillH - 18)
  const leftW = Math.round((width - pad * 2) * 0.44)
  const rightX = pad + leftW + 26
  const rightW = width - pad - rightX
  const commandment = extractCommandment(post)
  const pillW = Math.min(leftW, Math.max(220, commandment.length * 10 + 44))
  const bw = Math.min(leftW - 80, Math.round(innerH * 0.72))
  const bh = Math.min(innerH - 8, Math.round(bw * 1.36))
  const bx = pad + Math.max(16, Math.round((leftW - bw - 26) / 2))
  const by = innerTop + Math.max(0, Math.round((innerH - bh) / 2))
  const cx = bx + 26
  const coverRight = cx + bw
  const titleFont = Math.max(22, Math.min(34, Math.round(bw / 11)))
  const titleLines = wrapText(theme.productTitle, Math.max(12, Math.floor((bw - 48) / (titleFont * 0.52))), 4)
  const titleStartY = by + bh * 0.36
  const bandY = by + bh * 0.17
  const bandH = Math.max(14, Math.round(bh * 0.055))
  const titleMarkup = titleLines
    .map(
      (line, index) =>
        `<text x="${cx + bw * 0.08}" y="${titleStartY + index * (titleFont * 1.14)}" font-family="${escapeSvg(theme.fontDisplay)}" font-size="${titleFont}" font-weight="800" fill="${theme.paperColor}">${escapeSvg(line)}</text>`,
    )
    .join("")
  const authors = wrapText(theme.authorsLine, Math.max(16, Math.floor((bw - 40) / 13)), 2)
  const authorsMarkup = authors
    .map(
      (line, index) =>
        `<text x="${cx + bw * 0.08}" y="${by + bh * 0.82 + index * 18}" font-family="${escapeSvg(theme.fontBody)}" font-size="${Math.max(11, Math.round(titleFont * 0.44))}" fill="${theme.mutedText}">${escapeSvg(line)}</text>`,
    )
    .join("")
  const book = (
    `<g data-role="book-3d" filter="url(#${input.id}-book-shadow)">` +
    `<defs>` +
    `<filter id="${input.id}-book-shadow" x="-30%" y="-30%" width="160%" height="180%">` +
    `<feDropShadow dx="0" dy="26" stdDeviation="18" flood-color="#000000" flood-opacity="0.55" />` +
    `</filter>` +
    `</defs>` +
    // Spine depth polygon
    `<polygon data-role="book-spine" points="${bx},${by + 16} ${bx + 26},${by} ${bx + 26},${by + bh} ${bx},${by + bh + 16}" fill="${theme.surfaceBg}" stroke="${theme.accentColor}" stroke-width="1.5" />` +
    // Cover surface
    `<polygon data-role="book-cover" points="${bx + 26},${by} ${coverRight},${by + 16} ${coverRight},${by + bh + 16} ${bx + 26},${by + bh}" fill="${theme.cardBg}" stroke="${theme.paperColor}" stroke-width="1.5" stroke-opacity="0.28" />` +
    // Page edge highlight
    `<line x1="${coverRight - 3}" y1="${by + 22}" x2="${coverRight - 3}" y2="${by + bh + 10}" stroke="${theme.paperColor}" stroke-width="3" opacity="0.16" />` +
    // Sheen
    `<polygon data-role="book-sheen" points="${bx + 26},${by} ${bx + 26 + bw * 0.42},${by + 7} ${bx + 26 + bw * 0.18},${by + bh} ${bx + 26},${by + bh}" fill="${theme.paperColor}" opacity="0.07" />` +
    // Crimson band
    `<polygon data-role="book-band" points="${bx + 26},${bandY} ${coverRight},${bandY + 14} ${coverRight},${bandY + 14 + bandH} ${bx + 26},${bandY + bandH}" fill="${theme.accentColor}" />` +
    // Embossed badge
    `<text x="${cx + bw * 0.08}" y="${by + bh * 0.12}" font-family="${escapeSvg(theme.fontBody)}" font-size="${Math.max(10, Math.round(titleFont * 0.38))}" font-weight="700" letter-spacing="1.2" fill="${theme.paperColor}" opacity="0.85">${escapeSvg(truncate(theme.productBadge, 26))}</text>` +
    titleMarkup +
    authorsMarkup +
    `</g>`
  )
  const takeawayS = Math.min(1, innerH / 560)
  const takeawayFont = Math.max(16, Math.round(24 * takeawayS))
  const takeawayLineH = Math.max(22, Math.round(34 * takeawayS))
  const takeawayTop = innerTop + Math.round(104 * takeawayS)
  const labelS = Math.max(0.8, takeawayS)
  const takeaway = truncate(
    splitSentences(post.body).slice(-1)[0] ?? post.hook,
    180,
  )
  const takeawayLines = wrapText(
    takeaway,
    Math.max(18, Math.floor((rightW - 64) / (takeawayFont * 0.56))),
    5,
  )
  const rows = splitSentences(post.body)
    .slice(0, 2)
    .map((sentence) => truncate(sentence, 74))
  const cardMarkup = (
    `<g data-role="takeaway-card">` +
    `<rect x="${rightX}" y="${innerTop}" width="${rightW}" height="${innerH}" rx="24" fill="${theme.cardBg}" stroke="${theme.secondaryAccent}" stroke-width="2" />` +
    `<text x="${rightX + 32}" y="${innerTop + Math.round(42 * labelS)}" font-family="${escapeSvg(theme.fontBody)}" font-size="${Math.round(15 * labelS)}" font-weight="800" letter-spacing="1.6" fill="${theme.secondaryAccent}">KEY TAKEAWAY</text>` +
    `<line x1="${rightX + 32}" y1="${innerTop + Math.round(58 * labelS)}" x2="${rightX + 110}" y2="${innerTop + Math.round(58 * labelS)}" stroke="${theme.accentColor}" stroke-width="4" />` +
    takeawayLines
      .map(
        (line, index) =>
          `<text x="${rightX + 32}" y="${takeawayTop + index * takeawayLineH}" font-family="${escapeSvg(theme.fontDisplay)}" font-size="${takeawayFont}" font-weight="700" fill="${theme.paperColor}">${escapeSvg(line)}</text>`,
      )
      .join("") +
    rows
      .map((row, index) => {
        const rowFont = Math.max(12, Math.round(16 * takeawayS))
        const rowY =
          takeawayTop + takeawayLines.length * takeawayLineH + Math.round(26 * takeawayS) + index * Math.round(48 * takeawayS)
        return (
          `<circle cx="${rightX + 42}" cy="${rowY - 6}" r="${Math.max(4, Math.round(6 * takeawayS))}" fill="${theme.accentColor}" />` +
          `<text x="${rightX + 60}" y="${rowY}" font-family="${escapeSvg(theme.fontBody)}" font-size="${rowFont}" fill="${theme.mutedText}">${escapeSvg(truncate(row, Math.max(20, Math.floor((rightW - 96) / (rowFont * 0.55)))))}</text>`
        )
      })
      .join("") +
    `</g>`
  )
  return (
    `<g data-role="centerpiece" data-y="${centerTop}" data-height="${centerH}">` +
    `<rect data-role="commandment-pill" x="${pad}" y="${pillY}" width="${pillW}" height="${pillH}" rx="${pillH / 2}" fill="${theme.accentColor}" />` +
    `<text x="${pad + pillW / 2}" y="${pillY + pillH * 0.66}" text-anchor="middle" font-family="${escapeSvg(theme.fontBody)}" font-size="13" font-weight="800" letter-spacing="1.4" fill="${theme.paperColor}">${escapeSvg(truncate(commandment, 34))}</text>` +
    book +
    cardMarkup +
    `</g>`
  )
}

function renderFrameworkSteps(input: CenterpieceInput): string {
  const { post, theme, width, pad, centerTop, centerH, slideIndex } = input
  const active = Math.max(0, Math.min(2, slideIndex))
  const watermark = String(active + 1).padStart(2, "0")
  const bottomReserve = 66
  const cardH = Math.max(200, centerH - bottomReserve)
  const stepS = Math.min(1, cardH / 460)
  const stepNumberFont = Math.round(46 * stepS)
  const stepBodyFont = Math.round(20 * stepS)
  const stepBodyLineH = Math.max(18, Math.round(30 * stepS))
  const stepBodyTop = centerTop + Math.round(170 * stepS)
  const gap = 20
  const cardW = Math.floor((width - pad * 2 - gap * 2) / 3)
  const numbered = post.body
    .split(/\n+/)
    .map((line) => normalizeWhitespace(line.replace(/^\s*\d+[.)]\s*/, "")))
    .filter((line) => line.length > 8)
  const sentences = splitSentences(post.body)
  const steps = (numbered.length >= 3 ? numbered : sentences).slice(0, 3)
  while (steps.length < 3) {
    steps.push([post.hook, post.title, post.cta][steps.length] ?? post.trendTopic)
  }
  const cards = steps.map((step, index) => {
    const x = pad + index * (cardW + gap)
    const isActive = index === active
    const accent = isActive ? theme.accentColor : theme.mutedText
    const number = String(index + 1).padStart(2, "0")
    const stepLines = wrapText(
      step,
      Math.max(14, Math.floor((cardW - 56) / (stepBodyFont * 0.5))),
      7,
    )
    const lineX = x + 30
    return (
      `<g data-role="step-card" data-step="${number}">` +
      `<rect x="${x}" y="${centerTop}" width="${cardW}" height="${cardH}" rx="22" fill="${isActive ? theme.cardBg : theme.surfaceBg}" stroke="${isActive ? theme.accentColor : theme.paperColor}" stroke-opacity="${isActive ? 0.9 : 0.14}" stroke-width="${isActive ? 2.5 : 1.5}" />` +
      `<line data-role="step-accent-line" x1="${lineX}" y1="${centerTop + 36}" x2="${lineX}" y2="${centerTop + cardH - 34}" stroke="${accent}" stroke-width="${isActive ? 4 : 2}" opacity="${isActive ? 0.95 : 0.35}" />` +
      `<circle data-role="step-node" cx="${lineX}" cy="${centerTop + 36}" r="${isActive ? 13 : 10}" fill="${accent}" />` +
      `<text x="${x + 58}" y="${centerTop + Math.round(84 * stepS)}" font-family="${escapeSvg(theme.fontDisplay)}" font-size="${stepNumberFont}" font-weight="800" fill="${accent}">${number}</text>` +
      `<text x="${x + 58}" y="${centerTop + Math.round(112 * stepS)}" font-family="${escapeSvg(theme.fontBody)}" font-size="13" font-weight="700" letter-spacing="1.4" fill="${theme.mutedText}">STEP ${number}</text>` +
      stepLines
        .map(
          (line, lineIndex) =>
            `<text x="${x + 30}" y="${stepBodyTop + lineIndex * stepBodyLineH}" font-family="${escapeSvg(theme.fontBody)}" font-size="${stepBodyFont}" font-weight="600" fill="${theme.paperColor}">${escapeSvg(line)}</text>`,
        )
        .join("") +
      `</g>`
    )
  })
  const dotsY = centerTop + centerH - 20
  const dots = [0, 1, 2]
    .map((index) => {
      const isActive = index === active
      const dotW = isActive ? 34 : 12
      const dotX = pad + index * 22
      return `<rect data-role="progress-dot" x="${dotX}" y="${dotsY - 6}" width="${dotW}" height="12" rx="6" fill="${isActive ? theme.accentColor : theme.mutedText}" opacity="${isActive ? 1 : 0.45}" />`
    })
    .join("")
  const swipeW = 132
  const swipeX = width - pad - swipeW
  const swipe =
    `<g data-role="swipe-pill">` +
    `<rect x="${swipeX}" y="${dotsY - 22}" width="${swipeW}" height="40" rx="20" fill="${theme.accentColor}" />` +
    `<text x="${swipeX + swipeW / 2}" y="${dotsY + 4}" text-anchor="middle" font-family="${escapeSvg(theme.fontBody)}" font-size="16" font-weight="800" letter-spacing="0.8" fill="${theme.paperColor}">SWIPE -&gt;</text>` +
    `</g>`
  return (
    `<g data-role="centerpiece" data-y="${centerTop}" data-height="${centerH}">` +
    `<text data-role="watermark" x="${width - pad + 10}" y="${centerTop + 190}" text-anchor="end" font-family="${escapeSvg(theme.fontDisplay)}" font-size="240" font-weight="800" fill="${theme.paperColor}" opacity="0.06">${watermark}</text>` +
    cards.join("") +
    dots +
    swipe +
    `</g>`
  )
}

function renderMetricSlam(input: CenterpieceInput): string {
  const { post, theme, width, pad, centerTop, centerH } = input
  const metric = extractMetric(post)
  const leftW = Math.round((width - pad * 2) * 0.42)
  const metricFont = Math.max(
    64,
    Math.min(Math.round(centerH * 0.32), Math.floor((leftW - 24) / (Math.max(2, metric.value.length) * 0.56))),
  )
  const metricBaseline = centerTop + Math.round(centerH * 0.42)
  const commandment = extractCommandment(post)
  const pillH = 34
  const pillY = centerTop + Math.round(centerH * 0.56)
  const pillW = Math.min(leftW, Math.max(210, commandment.length * 9 + 36))
  const barsX = pad + leftW + 34
  const barsW = width - pad - barsX
  const barsTop = centerTop + 24
  const barCount = 3
  const rowH = Math.floor((centerH - 48) / barCount)
  const seed = hashString(`${post.id}:${post.title}`)
  const barLabels = [
    truncate(post.trendTopic, 26),
    "Clarity before tools",
    "Durable over hype",
  ]
  const values = [82 + (seed % 13), 58 + (seed % 19), 36 + (seed % 21)]
  const bars = values.map((value, index) => {
    const rowY = barsTop + index * rowH
    const label = barLabels[index] ?? `Signal ${index + 1}`
    const trackH = 20
    const trackY = rowY + 36
    const fillW = Math.max(24, Math.round((barsW * value) / 100))
    return (
      `<g data-role="metric-bar">` +
      `<text x="${barsX}" y="${rowY + 22}" font-family="${escapeSvg(theme.fontBody)}" font-size="18" font-weight="700" fill="${theme.paperColor}">${escapeSvg(label)}</text>` +
      `<text x="${barsX + barsW}" y="${rowY + 22}" text-anchor="end" font-family="${escapeSvg(theme.fontDisplay)}" font-size="18" font-weight="800" fill="${index === 0 ? theme.accentColor : theme.secondaryAccent}">${value}</text>` +
      `<rect x="${barsX}" y="${trackY}" width="${barsW}" height="${trackH}" rx="${trackH / 2}" fill="${theme.surfaceBg}" stroke="${theme.paperColor}" stroke-opacity="0.1" />` +
      `<rect x="${barsX}" y="${trackY}" width="${fillW}" height="${trackH}" rx="${trackH / 2}" fill="${index === 0 ? theme.accentColor : theme.secondaryAccent}" />` +
      `</g>`
    )
  })
  return (
    `<g data-role="centerpiece" data-y="${centerTop}" data-height="${centerH}">` +
    `<text data-role="metric" x="${pad}" y="${metricBaseline}" font-family="${escapeSvg(theme.fontDisplay)}" font-size="${metricFont}" font-weight="800" fill="${theme.paperColor}">${escapeSvg(metric.value)}</text>` +
    `<text x="${pad}" y="${metricBaseline + 42}" font-family="${escapeSvg(theme.fontBody)}" font-size="16" font-weight="700" letter-spacing="1.6" fill="${theme.mutedText}">${escapeSvg(metric.label)}</text>` +
    `<line data-role="accent-divider" x1="${pad}" y1="${metricBaseline + 62}" x2="${pad + 96}" y2="${metricBaseline + 62}" stroke="${theme.accentColor}" stroke-width="5" />` +
    `<rect data-role="metric-commandment-pill" x="${pad}" y="${pillY}" width="${pillW}" height="${pillH}" rx="${pillH / 2}" fill="${theme.accentColor}" />` +
    `<text x="${pad + pillW / 2}" y="${pillY + pillH * 0.66}" text-anchor="middle" font-family="${escapeSvg(theme.fontBody)}" font-size="12" font-weight="800" letter-spacing="1.1" fill="${theme.paperColor}">${escapeSvg(truncate(commandment, 30))}</text>` +
    bars.join("") +
    `</g>`
  )
}

function renderMotionReel(input: CenterpieceInput): string {
  const { post, theme, width, height, pad, beat, beatIndex, slideIndex } = input
  const isVertical = height > width
  const safeX = Math.min(860, width - pad)
  const contentX = pad
  const contentW = safeX - pad
  const progressY = isVertical ? 236 : 96
  const segGap = 8
  const segW = Math.floor((contentW - segGap * 3) / 4)
  const activeSeg = ((beatIndex % 4) + 4) % 4
  const segments = [0, 1, 2, 3]
    .map((index) => {
      const x = contentX + index * (segW + segGap)
      const fill = index <= activeSeg ? theme.accentColor : theme.paperColor
      const opacity = index <= activeSeg ? 1 : 0.22
      return `<rect data-role="reel-progress-segment" data-segment="${index}" x="${x}" y="${progressY}" width="${segW}" height="8" rx="4" fill="${fill}" opacity="${opacity}" />`
    })
    .join("")
  const headerRowY = progressY + (isVertical ? 72 : 56)
  const monogramSize = 38
  const letter = (theme.companyName.replace(/[^A-Za-z0-9]/g, "").charAt(0) || "W").toUpperCase()
  const header =
    `<g data-role="reel-header">` +
    `<rect x="${contentX}" y="${headerRowY - monogramSize}" width="${monogramSize}" height="${monogramSize}" rx="10" fill="${theme.accentColor}" />` +
    `<text x="${contentX + monogramSize / 2}" y="${headerRowY - 10}" text-anchor="middle" font-family="${escapeSvg(theme.fontDisplay)}" font-size="20" font-weight="800" fill="${theme.paperColor}">${escapeSvg(letter)}</text>` +
    `<text x="${contentX + monogramSize + 12}" y="${headerRowY - 12}" font-family="${escapeSvg(theme.fontDisplay)}" font-size="22" font-weight="700" fill="${theme.paperColor}">${escapeSvg(theme.companyName)}</text>` +
    `<text x="${safeX}" y="${headerRowY - 12}" text-anchor="end" font-family="${escapeSvg(theme.fontBody)}" font-size="14" font-weight="700" letter-spacing="1.1" fill="${theme.mutedText}">${escapeSvg(theme.productBadge)}</text>` +
    `</g>`
  const pillY = progressY + (isVertical ? 110 : 92)
  const pillW = Math.max(170, beat.label.length * 12 + 44)
  const beatPill =
    `<g data-role="beat-pill">` +
    `<rect x="${contentX}" y="${pillY}" width="${pillW}" height="42" rx="21" fill="${theme.accentColor}" />` +
    `<text x="${contentX + pillW / 2}" y="${pillY + 27}" text-anchor="middle" font-family="${escapeSvg(theme.fontBody)}" font-size="16" font-weight="800" letter-spacing="1.2" fill="${theme.paperColor}">${escapeSvg(beat.label)}</text>` +
    `</g>`
  const centerTop = isVertical ? 420 : Math.round(height * 0.25)
  const centerH = Math.round(height * 0.5)
  const cardW = contentW
  const cardX = contentX
  const cardY = isVertical ? 560 : centerTop + 12
  const cardH = isVertical ? Math.round(centerH * 0.52) : Math.round(centerH * 0.62)
  const headlineFont = isVertical ? 64 : 44
  const headlineMaxChars = Math.floor((cardW - 120) / (headlineFont * 0.56))
  const headlineLines = wrapText(beat.headline, Math.max(12, headlineMaxChars), 3)
  const headlineMarkup = headlineLines
    .map(
      (line, index) =>
        `<text x="${cardX + 64}" y="${cardY + 112 + index * Math.round(headlineFont * 1.08)}" font-family="${escapeSvg(theme.fontDisplay)}" font-size="${headlineFont}" font-weight="800" fill="${theme.paperColor}">${escapeSvg(line)}</text>`,
    )
    .join("")
  const captionLines = wrapText(beat.caption, Math.max(20, Math.floor((cardW - 120) / 12)), 4)
  const captionStartY =
    cardY + 112 + headlineLines.length * Math.round(headlineFont * 1.08) + 46
  const captionMarkup = captionLines
    .map(
      (line, index) =>
        `<text x="${cardX + 64}" y="${captionStartY + index * 30}" font-family="${escapeSvg(theme.fontBody)}" font-size="${isVertical ? 23 : 18}" fill="${theme.paperColor}" opacity="0.86">${escapeSvg(line)}</text>`,
    )
    .join("")
  const highlightBarH = Math.min(cardH - 120, 150)
  const captionCard =
    `<g data-role="kinetic-caption-card">` +
    `<rect x="${cardX}" y="${cardY}" width="${cardW}" height="${cardH}" rx="32" fill="#FFFFFF" fill-opacity="0.08" stroke="#FFFFFF" stroke-opacity="0.24" stroke-width="1.5" />` +
    `<rect data-role="highlight-bar" x="${cardX + 28}" y="${cardY + 56}" width="8" height="${highlightBarH}" rx="4" fill="${theme.accentColor}" />` +
    headlineMarkup +
    captionMarkup +
    `<text x="${cardX + 64}" y="${cardY + cardH - 44}" font-family="${escapeSvg(theme.fontBody)}" font-size="${isVertical ? 19 : 15}" font-weight="800" letter-spacing="1.4" fill="${theme.secondaryAccent}">${escapeSvg(beat.highlightWord)}</text>` +
    `</g>`
  const badgeY = isVertical ? 1190 : centerTop + Math.round(centerH * 0.66)
  const badgeW = Math.min(300, contentW * 0.42)
  const badgeH = 186
  const miniBook =
    `<g data-role="mini-book-badge" data-x="${contentX}" data-y="${badgeY}">` +
    `<polygon points="${contentX},${badgeY + 12} ${contentX + 16},${badgeY} ${contentX + 16},${badgeY + badgeH - 8} ${contentX},${badgeY + badgeH}" fill="${theme.surfaceBg}" stroke="${theme.accentColor}" stroke-width="1.5" />` +
    `<rect x="${contentX + 16}" y="${badgeY}" width="${badgeW - 16}" height="${badgeH}" rx="6" fill="${theme.cardBg}" stroke="${theme.paperColor}" stroke-opacity="0.3" />` +
    `<rect x="${contentX + 16}" y="${badgeY + 22}" width="${badgeW - 16}" height="12" fill="${theme.accentColor}" />` +
    `<text x="${contentX + 34}" y="${badgeY + 70}" font-family="${escapeSvg(theme.fontBody)}" font-size="12" font-weight="800" letter-spacing="1.2" fill="${theme.mutedText}">${escapeSvg(truncate(theme.productBadge, 24))}</text>` +
    wrapText(theme.productTitle, Math.floor((badgeW - 52) / 12), 3)
      .map(
        (line, index) =>
          `<text x="${contentX + 34}" y="${badgeY + 100 + index * 24}" font-family="${escapeSvg(theme.fontDisplay)}" font-size="19" font-weight="800" fill="${theme.paperColor}">${escapeSvg(line)}</text>`,
      )
      .join("") +
    `<text x="${contentX + 34}" y="${badgeY + badgeH - 18}" font-family="${escapeSvg(theme.fontBody)}" font-size="11" fill="${theme.mutedText}">${escapeSvg(truncate(theme.authorsLine, 34))}</text>` +
    `</g>`
  const ctaX = contentX + badgeW + 20
  const ctaW = Math.max(120, safeX - ctaX)
  const ctaY = badgeY + 44
  const ctaText = truncate(post.cta, Math.max(18, Math.floor((ctaW - 40) / 10)))
  const ctaBlock =
    `<g data-role="reel-cta">` +
    `<rect x="${ctaX}" y="${ctaY}" width="${ctaW}" height="56" rx="28" fill="${theme.accentColor}" />` +
    `<text x="${ctaX + ctaW / 2}" y="${ctaY + 35}" text-anchor="middle" font-family="${escapeSvg(theme.fontDisplay)}" font-size="16" font-weight="800" fill="${theme.paperColor}">${escapeSvg(ctaText)}</text>` +
    `<text x="${ctaX}" y="${ctaY + 92}" font-family="${escapeSvg(theme.fontBody)}" font-size="15" font-weight="700" fill="${theme.paperColor}">${escapeSvg(theme.websiteDomain)}</text>` +
    `</g>`
  const bottomBaseline = isVertical ? 1416 : height - 34
  const disclaimerBlock =
    `<text x="${contentX}" y="${bottomBaseline}" font-family="${escapeSvg(theme.fontBody)}" font-size="14" fill="${theme.mutedText}">${escapeSvg(truncate(theme.disclaimer, 56))}</text>`
  void slideIndex
  return (
    `<g data-role="centerpiece" data-y="${centerTop}" data-height="${centerH}">` +
    segments +
    header +
    beatPill +
    captionCard +
    miniBook +
    ctaBlock +
    disclaimerBlock +
    `</g>`
  )
}

export function renderShotcraftPosterSvg(
  post: TrendFactoryPost,
  themeOverrides?: Partial<BrandCanvasTheme>,
  options?: RenderOptions,
): string {
  const theme = resolveBrandCanvasTheme(themeOverrides)
  const selection = selectShotRecipe(post)
  const recipe = options?.recipeOverride ?? selection.recipe
  const size = canvasSizeForAspect(post.aspectRatio)
  const { width, height } = size
  const id = `sc-${recipe}-${hashString(`${post.id}:${post.aspectRatio}:${options?.beatIndex ?? 0}`)}`
  const compact = height <= 800
  const pad = compact ? 48 : 72
  const headerY = compact ? 64 : 84
  const headlineFont = compact ? 42 : width >= 1080 ? 60 : 52
  const headlineLineH = Math.round(headlineFont * 1.16)
  const headlineTop = headerY + (compact ? 46 : 80)
  const firstBaseline = headlineTop + headlineFont
  const beatIndex = options?.beatIndex
  const beat = beatCopy(post, beatIndex ?? 0, theme)
  const headlineText = beatIndex === undefined ? post.title : beat.headline
  const maxChars = Math.max(12, Math.floor((width - pad * 2) / (headlineFont * 0.56)))
  const headlineLines = wrapText(headlineText, maxChars, 2)
  const lastBaseline = firstBaseline + (headlineLines.length - 1) * headlineLineH
  const accentBarY = lastBaseline + Math.ceil(headlineFont * 0.22) + 28
  const accentBarH = 6
  const headlineMarkup = headlineLines
    .map(
      (line, index) =>
        `<text data-role="headline" data-y="${firstBaseline}" data-last-baseline="${lastBaseline}" x="${pad}" y="${firstBaseline + index * headlineLineH}" font-family="${escapeSvg(theme.fontDisplay)}" font-size="${headlineFont}" font-weight="800" fill="${theme.paperColor}">${escapeSvg(line)}</text>`,
    )
    .join("")
  const accentBarMarkup =
    `<rect data-role="accent-bar" data-y="${accentBarY}" x="${pad}" y="${accentBarY}" width="96" height="${accentBarH}" rx="${accentBarH / 2}" fill="${theme.accentColor}" />`
  const bottomBaseline = height - (compact ? 24 : 34)
  const footerTop = bottomBaseline - 64
  let centerTop: number
  let centerH: number
  let centerpiece: string
  if (recipe === "motion_reel_9x16") {
    centerTop = Math.round(height * 0.25)
    centerH = Math.round(height * 0.5)
    centerpiece = renderMotionReel({
      post,
      theme,
      width,
      height,
      pad,
      centerTop,
      centerH,
      slideIndex: options?.slideIndex ?? 0,
      beat,
      beatIndex: beatIndex ?? 0,
      id,
    })
  } else {
    const contentStart = accentBarY + 36
    const availH = footerTop - contentStart
    centerH = Math.max(120, Math.min(Math.round(height * 0.5), availH))
    centerTop = contentStart + Math.max(0, Math.round((availH - centerH) / 2))
    const input: CenterpieceInput = {
      post,
      theme,
      width,
      height,
      pad,
      centerTop,
      centerH,
      slideIndex: options?.slideIndex ?? 0,
      beat,
      beatIndex: beatIndex ?? 0,
      id,
    }
    if (recipe === "book_launch_3d") centerpiece = renderBookLaunch3D(input)
    else if (recipe === "framework_steps") centerpiece = renderFrameworkSteps(input)
    else if (recipe === "metric_slam") centerpiece = renderMetricSlam(input)
    else centerpiece = renderContrastSplit(input)
  }
  const background = renderBackground(
    width,
    height,
    theme,
    id,
    options?.backgroundImageUrl,
  )
  const headerMarkup =
    recipe === "motion_reel_9x16"
      ? ""
      : renderHeader(post, theme, width, pad, headerY, compact)
  const footerMarkup =
    recipe === "motion_reel_9x16"
      ? ""
      : renderFooter(post, theme, width, height, pad, compact)
  const referenceMarkup =
    recipe === "motion_reel_9x16"
      ? ""
      : renderReferenceBadges(options?.referenceBadges, theme, pad, accentBarY - 9, compact)
  const safeZones = options?.showSafeZones
    ? recipe === "motion_reel_9x16"
      ? `<rect data-role="safe-zone" x="48" y="220" width="812" height="1220" fill="none" stroke="${theme.secondaryAccent}" stroke-width="2" stroke-dasharray="12 10" opacity="0.45" />`
      : `<rect data-role="safe-zone" x="${pad}" y="${pad}" width="${width - pad * 2}" height="${height - pad * 2}" fill="none" stroke="${theme.secondaryAccent}" stroke-width="2" stroke-dasharray="12 10" opacity="0.35" />`
    : ""
  const beatStrip =
    recipe === "motion_reel_9x16"
      ? ""
      : `<g data-role="beat-tag"><rect x="${width - pad - 150}" y="${accentBarY - 8}" width="150" height="26" rx="13" fill="${theme.surfaceBg}" stroke="${theme.paperColor}" stroke-opacity="0.16" /><text x="${width - pad - 75}" y="${accentBarY + 9}" text-anchor="middle" font-family="${escapeSvg(theme.fontBody)}" font-size="12" font-weight="700" letter-spacing="0.9" fill="${theme.mutedText}">${escapeSvg(beat.label)}</text></g>`
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${escapeSvg(truncate(post.title, 80))}" data-recipe="${recipe}" data-beat="${beatIndex ?? 0}">` +
    background +
    headerMarkup +
    headlineMarkup +
    accentBarMarkup +
    referenceMarkup +
    beatStrip +
    centerpiece +
    footerMarkup +
    safeZones +
    `</svg>`
  )
}

export function extractShotcraftKeyframes(
  post: TrendFactoryPost,
  themeOverrides?: Partial<BrandCanvasTheme>,
): ShotcraftKeyframe[] {
  const theme = resolveBrandCanvasTheme(themeOverrides)
  const selection = selectShotRecipe(post)
  return REEL_BEATS.map((beat, index) => {
    const copy = beatCopy(post, index, theme)
    const svgMarkup = renderShotcraftPosterSvg(post, themeOverrides, {
      recipeOverride: selection.recipe,
      beatIndex: index,
    })
    return {
      id: `${post.id}-keyframe-${index}`,
      beatIndex: index,
      label: beat.label,
      timeSec: beat.timeSec,
      headline: copy.headline,
      caption: copy.caption,
      highlightWord: copy.highlightWord,
      svgMarkup,
    }
  })
}

export function generateShotcraftRemotionTsx(
  post: TrendFactoryPost,
  themeOverrides?: Partial<BrandCanvasTheme>,
  options?: { recipeOverride?: ShotRecipeId; includeAudioTrack?: boolean },
): string {
  const theme = resolveBrandCanvasTheme(themeOverrides)
  const selection = selectShotRecipe(post)
  const recipe = options?.recipeOverride ?? selection.recipe
  const size = canvasSizeForAspect(post.aspectRatio)
  const includeAudio = options?.includeAudioTrack === true
  const beats = REEL_BEATS.map((beat, index) => {
    const copy = beatCopy(post, index, theme)
    const startFrame = beat.timeSec * 30
    const next = REEL_BEATS[index + 1]
    const durationInFrames =
      (next ? next.timeSec - beat.timeSec : 7) * 30
    return {
      label: copy.label,
      headline: copy.headline,
      caption: copy.caption,
      highlightWord: copy.highlightWord,
      startFrame,
      durationInFrames,
    }
  })
  const importLine = includeAudio
    ? `import React from "react"`
    : `import React from "react"`
  const remotionImports = includeAudio
    ? `import { AbsoluteFill, Audio, Sequence, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from "remotion"`
    : `import { AbsoluteFill, Sequence, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion"`
  const brandBlock = [
    "const BRAND = {",
    `  companyName: ${JSON.stringify(theme.companyName)},`,
    `  websiteDomain: ${JSON.stringify(theme.websiteDomain)},`,
    `  productTitle: ${JSON.stringify(theme.productTitle)},`,
    `  productBadge: ${JSON.stringify(theme.productBadge)},`,
    `  authorsLine: ${JSON.stringify(theme.authorsLine)},`,
    `  disclaimer: ${JSON.stringify(theme.disclaimer)},`,
    `  primaryBg: ${JSON.stringify(theme.primaryBg)},`,
    `  surfaceBg: ${JSON.stringify(theme.surfaceBg)},`,
    `  cardBg: ${JSON.stringify(theme.cardBg)},`,
    `  accentColor: ${JSON.stringify(theme.accentColor)},`,
    `  secondaryAccent: ${JSON.stringify(theme.secondaryAccent)},`,
    `  paperColor: ${JSON.stringify(theme.paperColor)},`,
    `  mutedText: ${JSON.stringify(theme.mutedText)},`,
    `  fontDisplay: ${JSON.stringify(theme.fontDisplay)},`,
    `  fontBody: ${JSON.stringify(theme.fontBody)},`,
    "} as const",
    "",
    `export const SHOTCRAFT_META = {`,
    `  recipe: ${JSON.stringify(recipe)},`,
    `  label: ${JSON.stringify(selection.label)},`,
    `  width: ${size.width},`,
    `  height: ${size.height},`,
    `  fps: 30,`,
    `  durationInFrames: 1650,`,
    `} as const`,
    "",
    `type Beat = {`,
    `  label: string`,
    `  headline: string`,
    `  caption: string`,
    `  highlightWord: string`,
    `  startFrame: number`,
    `  durationInFrames: number`,
    `}`,
    "",
    `const BEATS: Beat[] = [`,
    ...beats.map(
      (beat) =>
        `  { label: ${JSON.stringify(beat.label)}, headline: ${JSON.stringify(beat.headline)}, caption: ${JSON.stringify(beat.caption)}, highlightWord: ${JSON.stringify(beat.highlightWord)}, startFrame: ${beat.startFrame}, durationInFrames: ${beat.durationInFrames} },`,
    ),
    `]`,
    "",
  ]
  const scenes = [
    importLine,
    remotionImports,
    "",
    brandBlock.join("\n"),
    "const BeatScene: React.FC<{ beat: Beat }> = ({ beat }) => {",
    "  const frame = useCurrentFrame()",
    "  const { fps } = useVideoConfig()",
    "  const enter = spring({ frame, fps, config: { damping: 18, stiffness: 120, mass: 0.8 } })",
    "  const translateY = interpolate(enter, [0, 1], [72, 0])",
    "  const scale = interpolate(enter, [0, 1], [0.92, 1])",
    "  const opacity = interpolate(enter, [0, 1], [0, 1])",
    "  const accentGrow = interpolate(enter, [0, 1], [0, 1])",
    "  return (",
    "    <AbsoluteFill style={{ justifyContent: 'center', alignItems: 'center', padding: 72, backgroundColor: BRAND.primaryBg, fontFamily: BRAND.fontDisplay }}>",
    "      <div style={{ position: 'absolute', inset: 0, background: 'radial-gradient(circle at 50% 42%, ' + BRAND.accentColor + '33 0%, ' + BRAND.primaryBg + ' 68%)' }} />",
    "      <div style={{ position: 'relative', width: '100%', maxWidth: 860, padding: 48, borderRadius: 32, backgroundColor: BRAND.cardBg, border: '1px solid ' + BRAND.paperColor + '33' }}>",
    "        <div style={{ display: 'inline-flex', padding: '10px 20px', borderRadius: 999, backgroundColor: BRAND.accentColor, color: BRAND.paperColor, fontSize: 18, fontWeight: 800, letterSpacing: 1.2 }}>{beat.label}</div>",
    "        <div style={{ height: 8, width: 96 * accentGrow, borderRadius: 4, backgroundColor: BRAND.accentColor, marginTop: 24 }} />",
    "        <h1 style={{ margin: '24px 0 0', color: BRAND.paperColor, fontSize: 64, lineHeight: 1.08, fontWeight: 800, transform: 'translateY(' + translateY + 'px) scale(' + scale + ')', opacity }}>{beat.headline}</h1>",
    "        <p style={{ margin: '24px 0 0', color: BRAND.mutedText, fontFamily: BRAND.fontBody, fontSize: 24, lineHeight: 1.4 }}>{beat.caption}</p>",
    "        <div style={{ marginTop: 28, color: BRAND.secondaryAccent, fontFamily: BRAND.fontBody, fontSize: 18, fontWeight: 800, letterSpacing: 1.4 }}>{beat.highlightWord}</div>",
    "      </div>",
    "    </AbsoluteFill>",
    "  )",
    "}",
    "",
    "export const ShotcraftComposition: React.FC = () => {",
    "  const { durationInFrames } = useVideoConfig()",
    "  return (",
    "    <AbsoluteFill style={{ backgroundColor: BRAND.primaryBg, fontFamily: BRAND.fontDisplay }}>",
    ...(includeAudio
      ? ['      <Audio src={staticFile("voiceover.mp3")} />']
      : []),
    "      {BEATS.map((beat) => (",
    "        <Sequence key={beat.label} from={beat.startFrame} durationInFrames={beat.durationInFrames}>",
    "          <BeatScene beat={beat} />",
    "        </Sequence>",
    "      ))}",
    "      <div style={{ position: 'absolute', bottom: 36, left: 72, right: 72, display: 'flex', justifyContent: 'space-between', fontFamily: BRAND.fontBody, fontSize: 18, color: BRAND.mutedText }}>",
    "        <span>{BRAND.companyName} · {BRAND.websiteDomain}</span>",
    "        <span>{BRAND.disclaimer}</span>",
    "      </div>",
    "    </AbsoluteFill>",
    "  )",
    "}",
    "",
    `export default ShotcraftComposition`,
    "",
  ]
  return scenes.join("\n")
}
