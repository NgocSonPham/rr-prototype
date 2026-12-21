/**
 * The WorkOptional post image (#106): one HTML template rendered to a PNG.
 *
 * Brand: ink navy ground, bone text, one accent (amber). The headline shrinks
 * until it fits its box, so a long headline never runs off the image.
 */

export const BRAND = {
  ink: "#0B1F3A",
  bone: "#F4EFE6",
  accent: "#F2A93B",
} as const

export const BOOK_TITLE = "The Ten Commandments of Investing"
export const BOOK_HASHTAG = "#10Cs"

export type PostImageSize = { width: number; height: number }

export const LAYOUTS = ["headline", "quote", "list", "question", "stat", "announcement", "saying", "soft", "note"] as const
export type PostLayout = (typeof LAYOUTS)[number]

export type PostImageContent = {
  headline: string
  /** One supporting line: the attribution of a quote, the label of a stat, the CTA of an announcement. */
  supporting?: string
  layout?: PostLayout
  /** For `list`: up to 3 short points. */
  points?: string[]
  /** For `stat`: the number, e.g. "73%" or "10". */
  stat?: string
  bookTitle?: string
  hashtag?: string
  /** A stick-figure scene (doodle layouts): drawn instead of the text card. */
  doodle?: import("./doodle.ts").DoodleLayout
  scene?: import("./doodle.ts").DoodleScene
}

export const HEADLINE_MAX_CHARS = 160

const escapeHtml = (text: string): string =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;")

/** Collapses whitespace and caps the length (ending on an ellipsis) so a prompt can be a headline. */
export function cleanHeadline(text: string, max = HEADLINE_MAX_CHARS): string {
  const flat = text.replace(/\s+/g, " ").trim()
  if (flat.length <= max) return flat
  const cut = flat.slice(0, max - 1)
  const word = cut.slice(0, cut.lastIndexOf(" ")) || cut
  return `${word.trimEnd()}…`
}

/** The headline when none is given: the first sentence of the brief. */
export function headlineFromPrompt(prompt: string): string {
  const flat = prompt.replace(/\s+/g, " ").trim()
  const sentence = /^.+?[.!?](?=\s|$)/.exec(flat)?.[0] ?? flat
  return cleanHeadline(sentence)
}

/** Runs in the page: shrinks the headline until it fits, then flags the result. */
export const FIT_SCRIPT = `
(() => {
  const box = document.getElementById("headline-box")
  const text = document.getElementById("headline")
  let size = parseFloat(getComputedStyle(text).fontSize)
  const fits = () => text.scrollHeight <= box.clientHeight && text.scrollWidth <= box.clientWidth
  while (!fits() && size > 28) { size -= 2; text.style.fontSize = size + "px" }
  document.body.dataset.fit = fits() ? "yes" : "no"
  document.body.dataset.fontSize = String(size)
})()
`

/** The brand kit's look for an image: colours, font, name and logo. */
export type PostTheme = {
  ground: string
  text: string
  accent: string
  font?: string
  brandName: string
  /** A data: URL (or an https URL) of the main logo. */
  logo?: string
  bookTitle?: string
  hashtag?: string
}

export const DEFAULT_THEME: PostTheme = {
  ground: BRAND.ink,
  text: BRAND.bone,
  accent: BRAND.accent,
  brandName: "WorkOptional",
  bookTitle: BOOK_TITLE,
  hashtag: BOOK_HASHTAG,
}

const HEX = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i

function rgb(hex: string): [number, number, number] {
  const h = hex.length === 4 ? hex.replace(/^#(.)(.)(.)$/, "#$1$1$2$2$3$3") : hex
  return [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) as [number, number, number]
}

/** Relative luminance (WCAG), 0 dark .. 1 light. */
export function luminance(hex: string): number {
  const [r, g, b] = rgb(hex).map((v) => {
    const c = v / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  }) as [number, number, number]
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

export function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m) as [number, number]
  return (x + 0.05) / (y + 0.05)
}

/**
 * A theme from the brand kit's colours: the darkest colour is the ground, a
 * light text that reads on it, and the most saturated other colour as the
 * accent. Falls back to the default where the kit has too few colours, and
 * never returns text that fails contrast with its ground.
 */
export function themeFromBrand(input: { colours?: string[]; fonts?: string[]; name?: string; logo?: string; bookTitle?: string; hashtag?: string }): PostTheme {
  const colours = [
    ...new Set((input.colours ?? []).map((c) => /#[0-9a-f]{6}\b|#[0-9a-f]{3}\b/i.exec(c)?.[0] ?? "").filter((c) => HEX.test(c))),
  ]
  const byDark = [...colours].sort((a, b) => luminance(a) - luminance(b))
  const ground = byDark[0] && luminance(byDark[0]) < 0.2 ? byDark[0] : DEFAULT_THEME.ground
  const light = [...byDark].reverse().find((c) => contrast(c, ground) >= 7)
  const text = light ?? (contrast("#FFFFFF", ground) >= contrast(DEFAULT_THEME.text, ground) ? "#FFFFFF" : DEFAULT_THEME.text)
  const sat = (hex: string) => {
    const [r, g, b] = rgb(hex)
    return Math.max(r, g, b) - Math.min(r, g, b)
  }
  const accent =
    colours.filter((c) => c !== ground && c !== text && contrast(c, ground) >= 3).sort((a, b) => sat(b) - sat(a))[0] ??
    DEFAULT_THEME.accent
  const font = (input.fonts ?? []).map((f) => f.replace(/[^\p{L}\p{N} -]/gu, "").trim()).find(Boolean)
  return {
    ground,
    text,
    accent,
    ...(font ? { font } : {}),
    brandName: input.name?.trim() || DEFAULT_THEME.brandName,
    ...(input.logo ? { logo: input.logo } : {}),
    bookTitle: input.bookTitle ?? DEFAULT_THEME.bookTitle ?? "",
    hashtag: input.hashtag ?? DEFAULT_THEME.hashtag ?? "",
  }
}

const safeUrl = (url: string) =>
  /^(data:image\/(png|jpeg|webp|svg\+xml);base64,|https:\/\/)/i.test(url) ? url.replace(/"/g, "%22") : ""

/** "*words*" in a saying become highlighted spans; everything else is escaped. */
export function highlightMarks(text: string): string {
  return text
    .split(/(\*[^*]+\*)/g)
    .map((part) => (/^\*[^*]+\*$/.test(part) ? `<em>${escapeHtml(part.slice(1, -1))}</em>` : escapeHtml(part)))
    .join("")
}

/** The middle of the card for each layout. */
function body(content: PostImageContent, headlinePx: number): string {
  const headline = escapeHtml(cleanHeadline(content.headline))
  const supporting = content.supporting ? escapeHtml(cleanHeadline(content.supporting, 120)) : ""
  const sub = supporting ? `<p class="sub">${supporting}</p>` : ""
  switch (content.layout ?? "headline") {
    case "quote":
      return `<div id="headline-box" class="col"><div class="mark">“</div><h1 id="headline" style="font-size:${headlinePx - 8}px;font-weight:700">${headline}</h1>${supporting ? `<p class="sub">— ${supporting}</p>` : ""}</div>`
    case "list": {
      const points = (content.points ?? []).filter(Boolean).slice(0, 3)
      return `<div id="headline-box" class="col"><h1 id="headline" style="font-size:${Math.round(headlinePx * 0.62)}px">${headline}</h1><ol class="points">${points
        .map((p, i) => `<li><span class="n">${i + 1}</span><span>${escapeHtml(cleanHeadline(p, 90))}</span></li>`)
        .join("")}</ol></div>`
    }
    case "question":
      return `<div id="headline-box" class="col center"><div class="q">?</div><h1 id="headline">${headline}</h1>${sub}</div>`
    case "stat":
      return `<div id="headline-box" class="col"><div class="stat">${escapeHtml((content.stat ?? "").slice(0, 8))}</div><h1 id="headline" style="font-size:${Math.round(headlinePx * 0.6)}px">${headline}</h1>${sub}</div>`
    case "saying": {
      // A big, bold saying in short lines ("/" breaks a line), *words* in the accent; supporting is the kicker above it.
      const lines = cleanHeadline(content.headline, 200)
        .split(/\s*\/\s*|\n/)
        .filter(Boolean)
        .map((line) => `<span class="line">${highlightMarks(line)}</span>`)
        .join("")
      return `<div id="headline-box" class="col saying">${supporting ? `<div class="kicker">${supporting}</div>` : ""}<h1 id="headline">${lines}</h1></div>`
    }
    case "soft":
      // Like a Facebook text-on-background status: one short reflective paragraph, centred, calm.
      return `<div id="headline-box" class="col center soft"><h1 id="headline">${highlightMarks(cleanHeadline(content.headline, 220))}</h1></div>`
    case "announcement":
      return `<div id="headline-box" class="col"><h1 id="headline">${headline}</h1>${supporting ? `<p class="cta">${supporting}</p>` : ""}</div>`
    default:
      return `<div id="headline-box" class="col"><h1 id="headline">${headline}</h1>${sub}</div>`
  }
}

/** A full HTML document for one post image, in the brand's colours and font, in one of the layouts. */
export function postImageHtml(content: PostImageContent, size: PostImageSize, theme: PostTheme = DEFAULT_THEME): string {
  const { width, height } = size
  const portrait = height > width
  const wide = width > height
  const pad = wide ? 64 : 88
  const headlinePx = portrait ? 104 : wide ? 72 : 92
  // The question layout flips the colours, so a set of posts does not look alike.
  const flip = content.layout === "question"
  const soft = content.layout === "soft"
  const ground = soft ? "#FBF1E4" : flip ? theme.accent : theme.ground
  const ink = soft ? (luminance(theme.ground) < 0.2 ? theme.ground : "#3A3A3A") : flip ? (contrast(theme.ground, theme.accent) >= contrast(theme.text, theme.accent) ? theme.ground : theme.text) : theme.text
  const accent = flip ? theme.ground : theme.accent
  const font = theme.font ? `"${theme.font}", ` : ""
  const title = escapeHtml(content.bookTitle ?? theme.bookTitle ?? "")
  const tag = escapeHtml(content.hashtag ?? theme.hashtag ?? "")
  const logo = theme.logo ? safeUrl(theme.logo) : ""
  const mark = logo ? `<img class="logo" src="${logo}" alt="">` : `<span>${escapeHtml(theme.brandName)}</span>`
  const orb = Math.round(width * 0.5)
  return `<!doctype html>
<html lang="vi"><head><meta charset="utf-8"><title>${escapeHtml(theme.brandName)} post</title>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0 }
  html, body { width: ${width}px; height: ${height}px; overflow: hidden }
  body { background: ${ground}; color: ${ink};
    font-family: ${font}Inter, "Helvetica Neue", Arial, "Noto Sans", "DejaVu Sans", sans-serif; }
  .card { position: relative; width: ${width}px; height: ${height}px; padding: ${pad}px;
    display: flex; flex-direction: column; justify-content: space-between; overflow: hidden }
  .card::after { content: ""; position: absolute; right: -${Math.round(orb * 0.36)}px; top: -${Math.round(orb * 0.36)}px;
    width: ${orb}px; height: ${orb}px; border-radius: 50%; background: ${accent}; opacity: .12 }
  .bar { width: 120px; height: 12px; background: ${accent}; border-radius: 6px }
  .brand { font-size: 30px; letter-spacing: 0.16em; text-transform: uppercase; font-weight: 700;
    display: flex; align-items: center; justify-content: space-between; position: relative; z-index: 1 }
  .logo { height: 64px; max-width: 360px; object-fit: contain }
  #headline-box { flex: 1; margin: ${wide ? 28 : 48}px 0; display: flex; overflow: hidden; position: relative; z-index: 1 }
  .col { flex-direction: column; justify-content: center; gap: ${wide ? 18 : 28}px }
  .center { align-items: center; text-align: center }
  #headline { font-size: ${headlinePx}px; line-height: 1.12; font-weight: 800; letter-spacing: -0.02em;
    overflow-wrap: anywhere; width: 100% }
  .sub { font-size: ${wide ? 30 : 40}px; line-height: 1.3; opacity: .82; font-weight: 500 }
  .mark { font-size: ${wide ? 160 : 220}px; line-height: .6; height: ${wide ? 70 : 100}px; color: ${accent}; font-weight: 800 }
  .q { width: ${wide ? 110 : 150}px; height: ${wide ? 110 : 150}px; border-radius: 50%; background: ${ink}; color: ${ground};
    display: grid; place-items: center; font-size: ${wide ? 80 : 110}px; font-weight: 800; flex: none }
  .stat { font-size: ${wide ? 170 : 240}px; line-height: 1; font-weight: 900; color: ${accent}; letter-spacing: -0.04em }
  .points { list-style: none; display: flex; flex-direction: column; gap: ${wide ? 14 : 26}px }
  .points li { display: flex; gap: 24px; align-items: baseline; font-size: ${wide ? 34 : 46}px; line-height: 1.2; font-weight: 600 }
  .points .n { flex: none; width: ${wide ? 52 : 68}px; height: ${wide ? 52 : 68}px; border-radius: 50%; background: ${accent}; color: ${ground};
    display: grid; place-items: center; font-size: ${wide ? 28 : 36}px; font-weight: 800; transform: translateY(-6px) }
  .cta { align-self: flex-start; background: ${accent}; color: ${ground}; border-radius: 999px; padding: 18px 36px;
    font-size: ${wide ? 30 : 40}px; font-weight: 800 }
  .foot { border-top: 3px solid ${ink}33; padding-top: ${wide ? 22 : 36}px; display: flex;
    align-items: flex-end; justify-content: space-between; gap: 32px; position: relative; z-index: 1 }
  .book { font-size: ${wide ? 28 : 36}px; line-height: 1.2; font-weight: 600; max-width: 70% }
  .tag { font-size: ${wide ? 38 : 48}px; font-weight: 800; color: ${accent} }
  .soft #headline { font-size: ${portrait ? 72 : 60}px; font-weight: 700; line-height: 1.32; letter-spacing: 0 }
  .soft em { font-style: normal; color: inherit; box-shadow: inset 0 -0.42em 0 ${theme.accent}99 }
  body.soft-card .card::after { background: ${theme.accent}; opacity: .35; width: ${orb}px; height: ${orb}px }
  body.soft-card .card::before { content: ""; position: absolute; left: -${Math.round(orb * 0.3)}px; bottom: -${Math.round(orb * 0.4)}px; width: ${Math.round(orb * 0.9)}px; height: ${Math.round(orb * 0.7)}px; border-radius: 50%; background: #F3C969; opacity: .7 }
  .saying #headline { text-transform: uppercase; font-stretch: condensed; letter-spacing: -0.01em; line-height: 1.08 }
  .saying .line { display: block }
  .saying em { font-style: normal; color: ${accent} }
  .saying .kicker { font-size: ${wide ? 40 : 56}px; font-weight: 900; font-style: italic; color: ${accent}; text-transform: uppercase }
</style></head>
<body${soft ? ' class="soft-card"' : ""}><div class="card">
  <div class="brand"><div class="bar"></div>${mark}</div>
  ${body(content, headlinePx)}
  <div class="foot"><div class="book">${title}</div><div class="tag">${tag}</div></div>
</div></body></html>`
}
