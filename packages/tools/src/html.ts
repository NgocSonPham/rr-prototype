// Turns an HTML page into readable text: drop scripts, styles, navigation and
// other chrome, keep the prose, collapse whitespace and cap the length so a
// tool result stays inside the model's context.

/** Elements whose content is noise on a page read as text. */
const DROP_ELEMENTS = [
  "script",
  "style",
  "noscript",
  "template",
  "svg",
  "canvas",
  "nav",
  "header",
  "footer",
  "aside",
  "form",
  "iframe",
]

/** Elements that start a new line once the tags are gone. */
const BLOCK_ELEMENTS = [
  "p",
  "div",
  "section",
  "article",
  "main",
  "li",
  "tr",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "br",
  "hr",
  "blockquote",
  "pre",
  "table",
  "ul",
  "ol",
  "figure",
  "figcaption",
]

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  mdash: "\u2014",
  ndash: "\u2013",
  hellip: "\u2026",
  lsquo: "\u2018",
  rsquo: "\u2019",
  ldquo: "\u201c",
  rdquo: "\u201d",
  copy: "\u00a9",
  reg: "\u00ae",
  trade: "\u2122",
  middot: "\u00b7",
  bull: "\u2022",
  times: "\u00d7",
}

/** Decode the entities that show up in real pages (numeric and the common names). */
export function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#[0-9]+|[a-z]+);/gi, (match, body: string) => {
    if (body.startsWith("#")) {
      const code = body.startsWith("#x") || body.startsWith("#X")
        ? Number.parseInt(body.slice(2), 16)
        : Number.parseInt(body.slice(1), 10)
      if (!Number.isFinite(code) || code < 0 || code > 0x10ffff) return match
      try {
        return String.fromCodePoint(code)
      } catch {
        return match
      }
    }
    const named = NAMED_ENTITIES[body.toLowerCase()]
    return named === undefined ? match : named
  })
}

/** `html` → readable plain text, at most `maxChars` characters. */
export function htmlToText(html: string, maxChars: number): string {
  let text = html.replace(/<!--[\s\S]*?-->/g, "")
  for (const tag of DROP_ELEMENTS) {
    text = text.replace(new RegExp(`<${tag}\\b[^>]*>[\\s\\S]*?</${tag}\\s*>`, "gi"), " ")
  }
  for (const tag of BLOCK_ELEMENTS) {
    text = text.replace(new RegExp(`</?${tag}\\b[^>]*>`, "gi"), "\n")
  }
  text = text.replace(/<[^>]+>/g, " ")
  text = decodeEntities(text)
  text = text.replace(/\r\n?/g, "\n")
  text = text.replace(/[ \t\f\v]+/g, " ")
  text = text.replace(/ *\n */g, "\n")
  text = text.replace(/\n{3,}/g, "\n\n")
  return text.trim().slice(0, maxChars)
}
