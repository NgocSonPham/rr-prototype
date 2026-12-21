// The "note" layout: a handwritten note on ruled notebook paper, taped and
// slightly tilted, with highlighter marks and the page's stick figure drawn
// in a shaky hand. It looks made by a person, not a design template.
import type { PostImageSize, PostTheme } from "./post-image.ts"

const esc = (text: string): string =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;")

/** "/" starts a new line of the note; *words* get the highlighter. */
export function noteLines(text: string): string[] {
  return text
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 420)
    .split(/\s*\/\s*/)
    .filter(Boolean)
    .slice(0, 9)
    .map((line) =>
      line
        .split(/(\*[^*]+\*)/g)
        .map((part) => (/^\*[^*]+\*$/.test(part) ? `<mark>${esc(part.slice(1, -1))}</mark>` : esc(part)))
        .join(""),
    )
}

export function noteHtml(content: { headline: string; supporting?: string }, size: PostImageSize, theme: PostTheme): string {
  const { width, height } = size
  const s = width / 1080
  const ink = "#23262B"
  const line = Math.round(75 * s)
  const sign = esc((content.supporting ?? theme.brandName ?? "").trim().slice(0, 40))
  const figure = `<svg viewBox="0 -24 210 284" style="width:${Math.round(210 * s)}px;filter:url(#rough)">
    <circle cx="100" cy="58" r="32" fill="none" stroke="${ink}" stroke-width="6"/>
    <path d="M100 92 L100 170 M100 112 L126 124 L116 86 M100 112 L76 150 M100 170 L80 228 M100 170 L122 226" fill="none" stroke="${ink}" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M80 102 q20 12 40 0" fill="none" stroke="${esc(theme.accent)}" stroke-width="10" stroke-linecap="round"/>
    <circle cx="150" cy="36" r="5" fill="${ink}"/><circle cx="166" cy="18" r="7" fill="${ink}"/><circle cx="186" cy="-2" r="9" fill="${ink}"/></svg>`
  return `<!doctype html>
<html lang="vi"><head><meta charset="utf-8"><title>${esc(theme.brandName)} note</title>
<style>
  * { margin: 0; padding: 0; box-sizing: border-box }
  html, body { width: ${width}px; height: ${height}px; overflow: hidden }
  body { background: #CDBFA8; display: flex; align-items: center; justify-content: center; position: relative }
  .grain { position: absolute; inset: 0; filter: url(#grain); opacity: .5; background: #CDBFA8 }
  .paper { position: relative; width: ${Math.round(width * 0.833)}px; height: ${Math.round(height * 0.86)}px; background: #FBF8F1; transform: rotate(-1.6deg);
    box-shadow: 0 18px 40px rgba(0,0,0,.25), 0 2px 6px rgba(0,0,0,.15);
    background-image: repeating-linear-gradient(transparent 0 ${line - 2}px, #C9D8E8 ${line - 2}px ${line}px); background-position: 0 ${Math.round(118 * s)}px;
    padding: ${Math.round(120 * s)}px ${Math.round(70 * s)}px 0 ${Math.round(120 * s)}px }
  .paper::before { content: ""; position: absolute; left: ${Math.round(92 * s)}px; top: 0; bottom: 0; width: 2px; background: #E7A3A3 }
  .tape { position: absolute; top: -${Math.round(28 * s)}px; left: 50%; width: ${Math.round(220 * s)}px; height: ${Math.round(62 * s)}px; transform: translateX(-50%) rotate(3deg); background: rgba(240,230,200,.75); box-shadow: 0 1px 3px rgba(0,0,0,.12) }
  #headline-box { position: relative; top: ${Math.round(16 * s)}px; max-height: ${Math.round(height * 0.86 - 400 * s)}px; overflow: hidden }
  #headline { font: ${Math.round(50 * s)}px/${line}px Noteworthy, "Chalkboard SE", "Comic Sans MS", cursive; color: ${ink}; font-weight: 400 }
  #headline p { margin: 0 }
  mark { color: inherit; background: linear-gradient(transparent 58%, rgba(190,226,90,.8) 58%, rgba(190,226,90,.8) 88%, transparent 88%); -webkit-box-decoration-break: clone; box-decoration-break: clone; padding: 0 4px }
  .sign { font: ${Math.round(46 * s)}px/${line}px Noteworthy, "Chalkboard SE", cursive; color: ${ink}; position: relative; top: ${Math.round(16 * s)}px; margin-top: ${line}px }
  .fig { position: absolute; right: ${Math.round(70 * s)}px; bottom: ${Math.round(40 * s)}px; transform: rotate(4deg) }
</style></head>
<body><div class="grain"></div>
<svg width="0" height="0" style="position:absolute"><filter id="rough"><feTurbulence type="fractalNoise" baseFrequency="0.035" numOctaves="2" seed="7"/><feDisplacementMap in="SourceGraphic" scale="5"/></filter>
<filter id="grain"><feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="3"/><feColorMatrix values="0 0 0 0 0.45  0 0 0 0 0.38  0 0 0 0 0.3  0 0 0 0.6 0"/></filter></svg>
<div class="paper"><div class="tape"></div>
  <div id="headline-box"><div id="headline">${noteLines(content.headline).map((l) => `<p>${l}</p>`).join("")}</div></div>
  ${sign ? `<div class="sign">- ${sign}</div>` : ""}
  <div class="fig">${figure}</div>
</div></body></html>`
}

/** Shrinks the note's handwriting until it fits above the signature. */
export const NOTE_FIT_SCRIPT = `
(() => {
  const box = document.getElementById("headline-box")
  const text = document.getElementById("headline")
  let size = parseFloat(getComputedStyle(text).fontSize)
  while (text.scrollHeight > box.clientHeight && size > 28) { size -= 2; text.style.fontSize = size + "px" }
  document.body.dataset.fit = text.scrollHeight <= box.clientHeight ? "yes" : "no"
})()
`
