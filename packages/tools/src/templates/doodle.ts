/**
 * Doodle post images: stick-figure cartoons drawn as SVG in the brand's
 * colours, to show a post's idea as a tiny scene (a comic, myth vs fact, this
 * vs that, a timeline). The agent describes the scene in a small vocabulary
 * (poses, faces, props, speech); this code draws it, so every image is safe,
 * readable and in one consistent style, with the page's own character (the
 * "host") wearing the brand accent in every scene.
 */

import { cleanHeadline, contrast, luminance, type PostImageSize, type PostTheme } from "./post-image.ts"

export const DOODLE_LAYOUTS = ["comic", "myth_fact", "versus", "timeline", "news"] as const
export type DoodleLayout = (typeof DOODLE_LAYOUTS)[number]

export const POSES = ["stand", "point", "shrug", "facepalm", "cheer", "think", "run", "sit_laptop", "phone", "sad"] as const
export const FACES = ["neutral", "happy", "shocked", "sad", "thinking", "angry", "smirk", "laugh"] as const
export const PROPS = ["laptop", "phone", "money", "chart_up", "chart_down", "clock", "question", "lightbulb", "fire", "news", "calendar", "gift", "robot", "heart", "warning"] as const

export type Pose = (typeof POSES)[number]
export type Face = (typeof FACES)[number]
export type Prop = (typeof PROPS)[number]

export type DoodleCharacter = { who?: "host" | "other"; pose?: Pose; face?: Face; say?: string }
export type DoodlePanel = { caption?: string; characters?: DoodleCharacter[]; prop?: Prop }
export type DoodleScene = { panels: DoodlePanel[] }

export const MAX_PANELS = 4
const SAY_MAX = 70
const CAPTION_MAX = 60

const esc = (text: string): string => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;")
const pick = <T extends string>(value: unknown, list: readonly T[], fallback: T): T =>
  typeof value === "string" && (list as readonly string[]).includes(value) ? (value as T) : fallback
const str = (value: unknown, max: number): string => (typeof value === "string" ? cleanHeadline(value, max) : "")

/** The scene from untrusted tool input: known words only, capped text, 1 to 4 panels. Null when nothing usable. */
export function parseScene(raw: unknown): DoodleScene | null {
  const record = typeof raw === "object" && raw !== null ? (raw as Record<string, unknown>) : {}
  const panels = (Array.isArray(record.panels) ? record.panels : [])
    .slice(0, MAX_PANELS)
    .map((p): DoodlePanel => {
      const panel = typeof p === "object" && p !== null ? (p as Record<string, unknown>) : {}
      const characters = (Array.isArray(panel.characters) ? panel.characters : []).slice(0, 2).map((c, i): DoodleCharacter => {
        const ch = typeof c === "object" && c !== null ? (c as Record<string, unknown>) : {}
        const say = str(ch.say, SAY_MAX)
        return {
          who: ch.who === "other" || (ch.who !== "host" && i > 0) ? "other" : "host",
          pose: pick(ch.pose, POSES, "stand"),
          face: pick(ch.face, FACES, "neutral"),
          ...(say ? { say } : {}),
        }
      })
      const caption = str(panel.caption, CAPTION_MAX)
      const prop = typeof panel.prop === "string" && (PROPS as readonly string[]).includes(panel.prop) ? (panel.prop as Prop) : undefined
      return { ...(caption ? { caption } : {}), characters: characters.length > 0 ? characters : [{ who: "host", pose: "stand", face: "neutral" }], ...(prop ? { prop } : {}) }
    })
  return panels.length > 0 ? { panels } : null
}

// ---- drawing (viewBox 0 0 200 240 per character) ----

function face(kind: Face, ink: string): string {
  const eyes = {
    shocked: `<circle cx="88" cy="52" r="5" fill="none" stroke="${ink}" stroke-width="3"/><circle cx="112" cy="52" r="5" fill="none" stroke="${ink}" stroke-width="3"/>`,
    happy: `<path d="M83 53 q5 -6 10 0 M107 53 q5 -6 10 0" fill="none" stroke="${ink}" stroke-width="3.5" stroke-linecap="round"/>`,
    laugh: `<path d="M83 51 l10 4 l-10 4 M117 51 l-10 4 l10 4" fill="none" stroke="${ink}" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/>`,
    angry: `<path d="M82 45 l12 5 M118 45 l-12 5" stroke="${ink}" stroke-width="3.5" stroke-linecap="round"/><circle cx="89" cy="55" r="3.5" fill="${ink}"/><circle cx="111" cy="55" r="3.5" fill="${ink}"/>`,
    thinking: `<circle cx="91" cy="51" r="3.5" fill="${ink}"/><circle cx="113" cy="49" r="3.5" fill="${ink}"/><path d="M106 42 l12 -3" stroke="${ink}" stroke-width="3" stroke-linecap="round"/>`,
    sad: `<path d="M84 49 l9 3 M116 49 l-9 3" stroke="${ink}" stroke-width="3" stroke-linecap="round"/><circle cx="89" cy="55" r="3.5" fill="${ink}"/><circle cx="111" cy="55" r="3.5" fill="${ink}"/>`,
    smirk: `<path d="M84 53 h9 M107 53 h9" stroke="${ink}" stroke-width="3.5" stroke-linecap="round"/>`,
    neutral: `<circle cx="89" cy="53" r="3.5" fill="${ink}"/><circle cx="111" cy="53" r="3.5" fill="${ink}"/>`,
  }[kind]
  const mouth = {
    shocked: `<ellipse cx="100" cy="72" rx="6" ry="8" fill="${ink}"/>`,
    happy: `<path d="M88 66 q12 12 24 0" fill="none" stroke="${ink}" stroke-width="3.5" stroke-linecap="round"/>`,
    laugh: `<path d="M86 64 q14 18 28 0 z" fill="${ink}"/>`,
    angry: `<path d="M89 74 q11 -8 22 0" fill="none" stroke="${ink}" stroke-width="3.5" stroke-linecap="round"/>`,
    thinking: `<path d="M92 71 h14" stroke="${ink}" stroke-width="3.5" stroke-linecap="round"/>`,
    sad: `<path d="M88 76 q12 -10 24 0" fill="none" stroke="${ink}" stroke-width="3.5" stroke-linecap="round"/>`,
    smirk: `<path d="M90 71 q12 4 20 -5" fill="none" stroke="${ink}" stroke-width="3.5" stroke-linecap="round"/>`,
    neutral: `<path d="M92 70 h16" stroke="${ink}" stroke-width="3.5" stroke-linecap="round"/>`,
  }[kind]
  return eyes + mouth
}

/** Arms and legs for each pose, from the shoulders (100,108) and hips (100,170). */
function limbs(pose: Pose): { arms: string; legs: string; extra?: string } {
  const legs = "M100 170 L80 225 M100 170 L120 225"
  switch (pose) {
    case "point":
      return { arms: "M100 110 L150 92 M100 110 L78 150", legs }
    case "shrug":
      return { arms: "M100 112 L70 105 L58 82 M100 112 L130 105 L142 82", legs }
    case "facepalm":
      return { arms: "M100 110 L118 92 L104 58 M100 110 L80 150", legs }
    case "cheer":
      return { arms: "M100 110 L60 76 L52 50 M100 110 L140 76 L148 50", legs: "M100 170 L74 222 M100 170 L126 222" }
    case "think":
      return { arms: "M100 110 L124 118 L112 80 M100 110 L80 150", legs }
    case "run":
      return { arms: "M100 110 L130 128 M100 110 L72 96", legs: "M100 170 L70 205 L60 228 M100 170 L128 200 L142 222" }
    case "sit_laptop":
      return { arms: "M100 112 L126 150 M100 112 L118 152", legs: "M100 170 L140 172 L140 225 M100 170 L132 176 L128 225", extra: "laptop" }
    case "phone":
      return { arms: "M100 110 L120 118 L118 88", legs, extra: "phone" }
    case "sad":
      return { arms: "M100 112 L86 158 M100 112 L114 158", legs }
    default:
      return { arms: "M100 110 L76 152 M100 110 L124 152", legs }
  }
}

function character(ch: DoodleCharacter, ink: string, accent: string, paper: string, mirror: boolean): string {
  const host = ch.who !== "host" ? false : true
  const pose = ch.pose ?? "stand"
  const { arms, legs, extra } = limbs(pose)
  const sw = 7
  const tilt = pose === "sad" ? ` transform="rotate(8 100 60)"` : ""
  // The host wears the brand: round glasses and a scarf in the accent colour.
  const hostMarks = host
    ? `<path d="M80 103 q20 12 40 0 l-4 10 q-16 8 -32 0 z" fill="${accent}"/><path d="M114 108 l10 26 l-12 -4 z" fill="${accent}"/>`
    : `<path d="M74 40 q26 -26 52 0" fill="none" stroke="${ink}" stroke-width="6" stroke-linecap="round"/>`
  const glasses = host ? `<circle cx="89" cy="53" r="10" fill="none" stroke="${ink}" stroke-width="2.5"/><circle cx="111" cy="53" r="10" fill="none" stroke="${ink}" stroke-width="2.5"/><path d="M99 53 h2" stroke="${ink}" stroke-width="2.5"/>` : ""
  const prop =
    extra === "laptop"
      ? `<rect x="112" y="128" width="56" height="34" rx="4" fill="${paper}" stroke="${ink}" stroke-width="5"/><path d="M106 164 h70" stroke="${ink}" stroke-width="6" stroke-linecap="round"/>`
      : extra === "phone"
        ? `<rect x="110" y="70" width="18" height="30" rx="4" fill="${accent}" stroke="${ink}" stroke-width="3"/>`
        : ""
  const body = `<path d="M100 94 L100 170" stroke="${ink}" stroke-width="${sw}" stroke-linecap="round"/><path d="${arms}" fill="none" stroke="${ink}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round"/><path d="${legs}" fill="none" stroke="${ink}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round"/>`
  const head = `<g${tilt}><circle cx="100" cy="58" r="34" fill="${paper}" stroke="${ink}" stroke-width="${sw}"/>${face(ch.face ?? "neutral", ink)}${glasses}</g>`
  const hair = host ? "" : hostMarks
  const inner = `${body}${host ? hostMarks : ""}${head}${hair}${prop}`
  return `<svg class="ch" viewBox="0 0 200 240" xmlns="http://www.w3.org/2000/svg">${mirror ? `<g transform="translate(200 0) scale(-1 1)">${inner}</g>` : inner}</svg>`
}

/** Small props drawn in a 100x100 box. */
function propSvg(prop: Prop, ink: string, accent: string, paper: string): string {
  const s = `stroke="${ink}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"`
  const shapes: Record<Prop, string> = {
    laptop: `<rect x="18" y="24" width="64" height="42" rx="4" fill="${paper}" ${s}/><path d="M8 74 h84" ${s}/>`,
    phone: `<rect x="32" y="12" width="36" height="72" rx="8" fill="${accent}" ${s}/><path d="M45 74 h10" ${s}/>`,
    money: `<rect x="10" y="28" width="80" height="44" rx="6" fill="${accent}" ${s}/><circle cx="50" cy="50" r="12" fill="${paper}" ${s}/>`,
    chart_up: `<path d="M12 86 V14 M12 86 H90" fill="none" ${s}/><path d="M20 70 L42 52 L58 62 L86 26" fill="none" stroke="${accent}" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/><path d="M72 24 h16 v16" fill="none" stroke="${accent}" stroke-width="7" stroke-linecap="round"/>`,
    chart_down: `<path d="M12 86 V14 M12 86 H90" fill="none" ${s}/><path d="M20 26 L42 46 L58 38 L86 74" fill="none" stroke="${accent}" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/><path d="M72 76 h16 v-16" fill="none" stroke="${accent}" stroke-width="7" stroke-linecap="round"/>`,
    clock: `<circle cx="50" cy="50" r="38" fill="${paper}" ${s}/><path d="M50 26 V50 L66 60" fill="none" stroke="${accent}" stroke-width="6" stroke-linecap="round"/>`,
    question: `<circle cx="50" cy="50" r="40" fill="${accent}" ${s}/><text x="50" y="68" text-anchor="middle" font-size="54" font-weight="900" fill="${ink}">?</text>`,
    lightbulb: `<path d="M50 12 a26 26 0 0 1 16 46 v12 h-32 v-12 a26 26 0 0 1 16 -46 z" fill="${accent}" ${s}/><path d="M38 82 h24 M42 92 h16" ${s}/>`,
    fire: `<path d="M50 90 c-24 0 -34 -18 -26 -38 c6 -14 18 -18 16 -40 c16 10 24 24 22 38 c6 -4 8 -10 8 -16 c12 14 14 26 10 38 c-4 12 -14 18 -30 18 z" fill="${accent}" ${s}/>`,
    news: `<rect x="12" y="16" width="76" height="68" rx="4" fill="${paper}" ${s}/><path d="M22 32 h56 M22 46 h36 M22 58 h56 M22 70 h40" ${s}/><rect x="62" y="42" width="16" height="10" fill="${accent}"/>`,
    calendar: `<rect x="12" y="20" width="76" height="66" rx="6" fill="${paper}" ${s}/><path d="M12 38 h76 M32 12 v14 M68 12 v14" ${s}/><rect x="56" y="54" width="18" height="16" fill="${accent}"/>`,
    gift: `<rect x="14" y="40" width="72" height="48" fill="${accent}" ${s}/><rect x="10" y="28" width="80" height="14" fill="${paper}" ${s}/><path d="M50 28 V88 M50 28 c-10 -18 -28 -10 -18 0 M50 28 c10 -18 28 -10 18 0" fill="none" ${s}/>`,
    robot: `<rect x="20" y="30" width="60" height="50" rx="10" fill="${paper}" ${s}/><circle cx="38" cy="52" r="6" fill="${accent}"/><circle cx="62" cy="52" r="6" fill="${accent}"/><path d="M40 68 h20 M50 30 V16" ${s}/><circle cx="50" cy="14" r="5" fill="${accent}"/>`,
    heart: `<path d="M50 84 C10 58 12 22 34 20 C44 19 50 28 50 32 C50 28 56 19 66 20 C88 22 90 58 50 84 z" fill="${accent}" ${s}/>`,
    warning: `<path d="M50 10 L92 86 H8 Z" fill="${accent}" ${s}/><path d="M50 36 V58" ${s}/><circle cx="50" cy="72" r="4" fill="${ink}"/>`,
  }
  return `<svg class="prop" viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">${shapes[prop]}</svg>`
}

/** The doodle palette: a light paper ground (cartoons read best on light), the brand's dark as ink, its accent. */
export function doodlePalette(theme: PostTheme): { paper: string; ink: string; accent: string } {
  const lightest = [theme.text, theme.ground].sort((a, b) => luminance(b) - luminance(a))[0]!
  const paper = luminance(lightest) > 0.75 ? lightest : "#FBF7EF"
  const darkest = [theme.ground, theme.text].sort((a, b) => luminance(a) - luminance(b))[0]!
  const ink = contrast(darkest, paper) >= 7 ? darkest : "#1B1B1F"
  const accent = contrast(theme.accent, paper) >= 1.6 ? theme.accent : "#F2A93B"
  return { paper, ink, accent }
}

function panelHtml(panel: DoodlePanel, i: number, layout: DoodleLayout, pal: { paper: string; ink: string; accent: string }): string {
  const chars = panel.characters ?? []
  const tag =
    layout === "myth_fact"
      ? `<div class="tag ${i === 0 ? "no" : "yes"}">${i === 0 ? "✗" : "✓"}</div>`
      : layout === "comic"
        ? `<div class="num">${i + 1}</div>`
        : ""
  const people = chars
    .map((c, j) => {
      const bubble = c.say ? `<div class="bubble fit">${esc(c.say)}</div><div class="tail"></div>` : `<div class="bubble empty"></div>`
      return `<div class="person">${bubble}${character(c, pal.ink, pal.accent, pal.paper, chars.length === 2 && j === 1)}</div>`
    })
    .join("")
  const prop = panel.prop ? `<div class="propbox">${propSvg(panel.prop, pal.ink, pal.accent, pal.paper)}</div>` : ""
  const caption = panel.caption ? `<div class="caption fit">${esc(panel.caption)}</div>` : ""
  return `<div class="panel${chars.length > 1 ? " two" : ""}">${tag}<div class="stage">${people}${prop}</div>${caption}</div>`
}

/** Shrinks every .fit element (and the headline) until nothing overflows; flags the result on body. */
export const DOODLE_FIT_SCRIPT = `
(() => {
  const over = (el) => el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1
  let ok = true
  for (const el of [document.getElementById("headline"), ...document.querySelectorAll(".fit")]) {
    if (!el) continue
    let size = parseFloat(getComputedStyle(el).fontSize)
    while (over(el) && size > 18) { size -= 1; el.style.fontSize = size + "px" }
    if (over(el)) ok = false
  }
  document.body.dataset.fit = ok ? "yes" : "no"
})()
`

/** A full HTML document for one doodle post image. */
export function doodleHtml(
  content: { headline: string; layout: DoodleLayout; scene: DoodleScene; points?: string[]; supporting?: string },
  size: PostImageSize,
  theme: PostTheme,
): string {
  const { width, height } = size
  const pal = doodlePalette(theme)
  const font = theme.font ? `"${theme.font}", ` : ""
  const wide = width > height
  const pad = wide ? 40 : 56
  const panels = content.layout === "myth_fact" || content.layout === "versus" ? content.scene.panels.slice(0, 2) : content.scene.panels
  // Portrait pairs (myth vs fact, A vs B) stack as two wide rows; a comic is a 2x2 grid.
  const pair = content.layout === "myth_fact" || content.layout === "versus"
  const cols = panels.length === 1 ? 1 : pair ? (wide ? 2 : 1) : panels.length === 3 && !wide ? 1 : 2
  const timeline =
    content.layout === "timeline" && (content.points ?? []).length > 0
      ? `<ol class="tl">${(content.points ?? [])
          .slice(0, 4)
          .map((p) => `<li><span class="dot"></span><span class="fit">${esc(cleanHeadline(p, 70))}</span></li>`)
          .join("")}</ol>`
      : ""
  const grid = `<div class="grid ${content.layout}${cols === 1 && panels.length > 1 ? " rows" : ""}" style="grid-template-columns:repeat(${cols},1fr)">${panels.map((p, i) => panelHtml(p, i, content.layout, pal)).join("")}${
    content.layout === "versus" && panels.length === 2 ? `<div class="vs">VS</div>` : ""
  }</div>`
  if (content.layout === "news") return newsHtml(content, size, theme, pal, font)
  return `<!doctype html>
<html lang="vi"><head><meta charset="utf-8"><title>${esc(theme.brandName)} doodle</title>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0 }
  html, body { width: ${width}px; height: ${height}px; overflow: hidden }
  body { background: ${pal.paper}; color: ${pal.ink}; font-family: ${font}"Be Vietnam Pro", Inter, "Helvetica Neue", Arial, "Noto Sans", sans-serif }
  .card { width: ${width}px; height: ${height}px; padding: ${pad}px; display: flex; flex-direction: column; gap: ${wide ? 16 : 26}px }
  #headline { font-size: ${wide ? 50 : 64}px; line-height: 1.12; font-weight: 900; letter-spacing: -0.02em; max-height: ${wide ? 120 : 230}px; overflow: hidden; overflow-wrap: anywhere }
  #headline mark { background: none; color: inherit; box-shadow: inset 0 -0.38em 0 ${pal.accent} }
  .grid { position: relative; flex: 1; display: grid; gap: ${wide ? 16 : 22}px; min-height: 0 }
  .panel { position: relative; border: 5px solid ${pal.ink}; border-radius: 22px; background: #fff; display: flex; flex-direction: column; padding: 16px; min-height: 0; overflow: hidden }
  .stage { flex: 1; padding-top: 52px; display: flex; align-items: flex-end; justify-content: center; gap: 10px; min-height: 0 }
  .person { flex: 1; max-width: 420px; height: 100%; display: flex; flex-direction: column; align-items: center; justify-content: center; min-height: 0 }
  .ch { width: 100%; flex: 0 1 auto; max-height: 100%; min-height: 0 }
  .tail { flex: none; width: 0; height: 0; border: 14px solid transparent; border-top: 18px solid ${pal.ink}; border-bottom: 0; margin: -10px 0 6px }
  .bubble { position: relative; background: ${pal.paper}; border: 4px solid ${pal.ink}; border-radius: 20px; padding: 10px 14px; font-size: ${wide ? 24 : 30}px; line-height: 1.18; font-weight: 700; text-align: center; flex: none; max-width: 100%; overflow: hidden; margin-bottom: 10px }
  .bubble.empty { visibility: hidden; height: 0; padding: 0; border: 0; margin: 0 }
  .stage { position: relative }
  .propbox { position: absolute; right: 6px; top: 50%; transform: translateY(-50%); width: 22%; max-width: 150px; z-index: 1 }
  .two .propbox { top: 58px; transform: none }
  .prop { width: 100% }
  .caption { font-size: ${wide ? 24 : 30}px; font-weight: 800; text-align: center; padding-top: 8px; max-height: 84px; overflow: hidden }
  .num { z-index: 2; position: absolute; left: 12px; top: 10px; width: 44px; height: 44px; border-radius: 50%; background: ${pal.ink}; color: ${pal.paper}; display: grid; place-items: center; font-weight: 900; font-size: 26px }
  .tag { z-index: 2; position: absolute; left: 12px; top: 10px; width: 64px; height: 64px; border-radius: 50%; display: grid; place-items: center; font-weight: 900; font-size: 42px; color: #fff }
  .tag.no { background: #D64545 } .tag.yes { background: #2E9E5B }
  .grid.rows .vs { left: auto; right: 48px; transform: translateY(-50%) }
  .vs { position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%); background: ${pal.accent}; color: ${pal.ink}; border: 5px solid ${pal.ink}; border-radius: 50%; width: 110px; height: 110px; display: grid; place-items: center; font-weight: 900; font-size: 44px }
  .tl { list-style: none; display: flex; flex-direction: column; gap: 12px; position: relative }
  .tl::before { content: ""; position: absolute; left: 13px; top: 16px; bottom: 16px; width: 6px; background: ${pal.ink}; border-radius: 3px }
  .tl li { position: relative; display: flex; align-items: center; gap: 22px; font-size: ${wide ? 24 : 32}px; font-weight: 700; line-height: 1.2 }
  .tl li .fit { max-height: 80px; overflow: hidden; flex: 1 }
  .tl .dot { flex: none; position: relative; width: 32px; height: 32px; border-radius: 50%; background: ${pal.accent}; border: 5px solid ${pal.ink} }
  .foot { display: flex; justify-content: space-between; align-items: center; font-size: ${wide ? 22 : 28}px; font-weight: 800 }
  .foot .brand { display: flex; align-items: center; gap: 12px } .foot .sw { width: 28px; height: 28px; border-radius: 50%; background: ${pal.accent}; border: 4px solid ${pal.ink} }
  .foot .sub { opacity: .75; font-weight: 600; max-width: 60%; text-align: right; white-space: nowrap; overflow: hidden; text-overflow: ellipsis }
</style></head>
<body><div class="card">
  <h1 id="headline">${esc(cleanHeadline(content.headline, 120))}</h1>
  ${timeline}
  ${grid}
  <div class="foot"><div class="brand"><span class="sw"></span>${esc(theme.brandName)}</div>${content.supporting ? `<div class="sub">${esc(cleanHeadline(content.supporting, 80))}</div>` : ""}</div>
</div></body></html>`
}

/**
 * A news card: the scene on top (in place of a press photo we may not use), a
 * black band below with the headline in bold upper case, *words* in the accent:
 * the look of Vietnamese news-and-opinion pages.
 */
function newsHtml(
  content: { headline: string; scene: DoodleScene; supporting?: string },
  size: PostImageSize,
  theme: PostTheme,
  pal: { paper: string; ink: string; accent: string },
  font: string,
): string {
  const { width, height } = size
  const band = Math.round(height * 0.3)
  const panel = content.scene.panels[0]!
  const headline = cleanHeadline(content.headline, 140)
    .split(/(\*[^*]+\*)/g)
    .map((part) => (/^\*[^*]+\*$/.test(part) ? `<em>${esc(part.slice(1, -1))}</em>` : esc(part)))
    .join("")
  const accent = contrast(theme.accent, "#0B0B0B") >= 3 ? theme.accent : "#B5E61D"
  return `<!doctype html>
<html lang="vi"><head><meta charset="utf-8"><title>${esc(theme.brandName)} news</title>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0 }
  html, body { width: ${width}px; height: ${height}px; overflow: hidden }
  body { background: ${pal.paper}; color: ${pal.ink}; font-family: ${font}"Be Vietnam Pro", Inter, Arial, sans-serif; display: flex; flex-direction: column }
  .top { position: relative; flex: 1; min-height: 0; padding: 40px 48px 24px; display: flex; flex-direction: column }
  .stage { position: relative; flex: 1; min-height: 0; display: flex; align-items: flex-end; justify-content: center; gap: 24px }
  .person { flex: 1; max-width: 440px; height: 100%; display: flex; flex-direction: column; align-items: center; justify-content: center; min-height: 0 }
  .ch { width: 100%; flex: 0 1 auto; max-height: 100%; min-height: 0 }
  .bubble { background: #fff; border: 4px solid ${pal.ink}; border-radius: 20px; padding: 10px 16px; font-size: 32px; line-height: 1.18; font-weight: 700; text-align: center; flex: none; max-width: 100%; overflow: hidden; margin-bottom: 10px }
  .bubble.empty { display: none }
  .tail { flex: none; width: 0; height: 0; border: 14px solid transparent; border-top: 18px solid ${pal.ink}; border-bottom: 0; margin: -10px 0 6px }
  .propbox { position: absolute; left: 50%; top: 52%; transform: translate(-50%, -50%); width: 15%; max-width: 150px }
  .prop { width: 100% }
  .src { position: absolute; left: 48px; top: 36px; background: ${pal.ink}; color: ${pal.paper}; font-weight: 800; font-size: 24px; padding: 6px 14px; border-radius: 8px; letter-spacing: .06em; text-transform: uppercase }
  .band { flex: none; height: ${band}px; background: #0B0B0B; color: #fff; padding: 28px 48px; display: flex; align-items: center; justify-content: center; text-align: center }
  #headline { font-size: 64px; line-height: 1.12; font-weight: 900; text-transform: uppercase; letter-spacing: -0.01em; max-height: 100%; overflow: hidden; width: 100% }
  #headline em { font-style: normal; color: ${accent} }
  .mark { position: absolute; right: 48px; bottom: 10px; font-size: 22px; font-weight: 800; opacity: .55 }
</style></head>
<body>
  <div class="top">${content.supporting ? `<div class="src">${esc(cleanHeadline(content.supporting, 40))}</div>` : ""}<div class="stage">${(panel.characters ?? [])
    .map(
      (c, j) =>
        `<div class="person">${c.say ? `<div class="bubble fit">${esc(c.say)}</div><div class="tail"></div>` : `<div class="bubble empty"></div>`}${character(c, pal.ink, pal.accent, pal.paper, (panel.characters ?? []).length === 2 && j === 1)}</div>`,
    )
    .join("")}${panel.prop ? `<div class="propbox">${propSvg(panel.prop, pal.ink, pal.accent, pal.paper)}</div>` : ""}</div><div class="mark">${esc(theme.brandName)}</div></div>
  <div class="band"><h1 id="headline">${headline}</h1></div>
</body></html>`
}
