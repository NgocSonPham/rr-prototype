// Split imported Markdown into sections: one per heading, with the parent
// headings as context. Long sections are cut at paragraph breaks so one item
// (and one model batch) stays readable; a file with no headings at all is cut
// into paragraph groups.

export type Section = {
  /** The section's own heading; null for text before the first heading or a file without headings. */
  title: string | null
  /** Parent headings, outermost first. */
  path: string[]
  body: string
}

export const SECTION_MAX_CHARS = 6_000
export const UNTITLED_CHUNK_CHARS = 2_000
export const MAX_SECTIONS = 200

const ATX = /^(#{1,6})\s+(.+?)\s*#*\s*$/
const FENCE = /^\s*(```|~~~)/

/** Heading text without Markdown emphasis, links or trailing colon. */
export function plainHeading(text: string): string {
  return text
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/[*_`]+/g, "")
    .replace(/\s+/g, " ")
    .replace(/:$/, "")
    .trim()
}

/** A paragraph whose last line asks something: its answer follows and must stay with it. */
const QUESTION = /\?[*_\s]*$|^[*_\s]*(?:Q\d*|Question\s*\d*)\s*[.:)-]/i
const asks = (block: string) => QUESTION.test(block.trim().split("\n").at(-1)!.trim())

/** Join each question paragraph to the paragraph after it (unless that one is a question too). */
export function glueQuestions(paragraphs: readonly string[]): string[] {
  const glued: string[] = []
  for (const paragraph of paragraphs) {
    if (!paragraph.trim()) continue
    const last = glued.length - 1
    if (last >= 0 && asks(glued[last]!) && !asks(paragraph.trim().split("\n")[0]!)) glued[last] += `\n\n${paragraph}`
    else glued.push(paragraph)
  }
  return glued
}

/**
 * Cut text at blank lines (or, for one huge paragraph, at spaces) into pieces
 * of at most `max` characters, never between a question and its answer.
 */
export function chunkText(text: string, max: number): string[] {
  const chunks: string[] = []
  let current = ""
  const push = () => {
    if (current.trim()) chunks.push(current.trim())
    current = ""
  }
  for (const paragraph of glueQuestions(text.split(/\n{2,}/))) {
    if (current && current.length + paragraph.length + 2 > max) push()
    if (paragraph.length <= max) {
      current = current ? `${current}\n\n${paragraph}` : paragraph
      continue
    }
    push()
    let rest = paragraph
    while (rest.length > max) {
      const cut = rest.lastIndexOf(" ", max)
      const at = cut > max / 2 ? cut : max
      chunks.push(rest.slice(0, at).trim())
      rest = rest.slice(at)
    }
    current = rest
  }
  push()
  return chunks
}

export function splitSections(markdown: string): { sections: Section[]; truncated: boolean } {
  const lines = markdown.replace(/\r\n?/g, "\n").split("\n")
  const raw: { title: string | null; level: number; path: string[]; lines: string[] }[] = []
  const stack: { level: number; title: string }[] = []
  let current: (typeof raw)[number] = { title: null, level: 0, path: [], lines: [] }
  let fenced = false
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index]!
    if (FENCE.test(line)) fenced = !fenced
    let heading: { level: number; text: string } | null = null
    if (!fenced) {
      const atx = ATX.exec(line)
      if (atx) heading = { level: atx[1]!.length, text: atx[2]! }
      // Setext: a text line underlined with === or --- (not a list or a rule after a blank line).
      const under = lines[index + 1]
      if (!heading && line.trim() && under !== undefined && /^\s*(=+|-+)\s*$/.test(under) && !/^\s*[-*>]/.test(line)) {
        heading = { level: under.trim().startsWith("=") ? 1 : 2, text: line.trim() }
        index += 1
      }
    }
    if (!heading) {
      current.lines.push(line)
      continue
    }
    raw.push(current)
    while (stack.length && stack[stack.length - 1]!.level >= heading.level) stack.pop()
    const title = plainHeading(heading.text)
    current = { title: title || null, level: heading.level, path: stack.map((entry) => entry.title), lines: [] }
    if (title) stack.push({ level: heading.level, title })
  }
  raw.push(current)

  const hasHeadings = raw.some((section) => section.title)
  const sections: Section[] = []
  for (const section of raw) {
    const body = section.lines.join("\n").replace(/\n{3,}/g, "\n\n").trim()
    if (!body) continue
    const max = section.title || hasHeadings ? SECTION_MAX_CHARS : UNTITLED_CHUNK_CHARS
    const pieces = body.length > max ? chunkText(body, max) : [body]
    pieces.forEach((piece, index) => {
      sections.push({
        title: section.title && pieces.length > 1 ? `${section.title} (part ${index + 1})` : section.title,
        path: section.path,
        body: piece,
      })
    })
  }
  const truncated = sections.length > MAX_SECTIONS
  return { sections: sections.slice(0, MAX_SECTIONS), truncated }
}
