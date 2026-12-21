export type DocumentArtifactKind = "md" | "html"

export type DetectedArtifact = {
  kind: DocumentArtifactKind
  title: string
  filename: string
  mime: string
  content: string
  lead: string
  sizeBytes: number
}

const MIN_MARKDOWN_CHARS = 1100
const MIN_HTML_CHARS = 400
const MAX_LEAD_CHARS = 260
const MAX_SLUG_CHARS = 60

export function formatArtifactBytes(bytes: number): string {
  const safe = Number.isFinite(bytes) && bytes > 0 ? bytes : 0
  if (safe < 1024) return `${Math.round(safe)} B`
  if (safe < 1024 * 1024) {
    const kb = safe / 1024
    return `${kb < 10 ? kb.toFixed(1) : Math.round(kb)} KB`
  }
  return `${(safe / (1024 * 1024)).toFixed(1)} MB`
}

function stripInlineMarkdown(raw: string): string {
  return raw
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/[`*_~]/g, "")
    .replace(/\s+#+\s*$/, "")
    .replace(/\s+/g, " ")
    .trim()
}

export function slugifyFilename(title: string, ext: DocumentArtifactKind): string {
  const normalized = title
    .replace(/[đĐ]/g, "d")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")

  let base = normalized
  if (base.length > MAX_SLUG_CHARS) {
    base = base.slice(0, MAX_SLUG_CHARS).replace(/-+[^-]*$/, "") || normalized.slice(0, MAX_SLUG_CHARS)
  }
  base = base.replace(/^-+|-+$/g, "") || "document"
  return `${base}.${ext}`
}

function clampLead(text: string): string {
  const clean = text.replace(/\s+/g, " ").trim()
  if (clean.length <= MAX_LEAD_CHARS) return clean
  const slice = clean.slice(0, MAX_LEAD_CHARS)
  const sentenceEnd = Math.max(slice.lastIndexOf(". "), slice.lastIndexOf("! "), slice.lastIndexOf("? "))
  if (sentenceEnd >= 100) return slice.slice(0, sentenceEnd + 1).trim()
  const wordEnd = slice.lastIndexOf(" ")
  return `${(wordEnd > 80 ? slice.slice(0, wordEnd) : slice).trim()}…`
}

function extractMarkdownLead(markdown: string, firstHeadingIndex: number): string {
  if (firstHeadingIndex > 0) {
    const intro = markdown.slice(0, firstHeadingIndex).trim()
    if (intro.length >= 12) return clampLead(intro)
  }
  // Find first non-heading, non-table, non-fence prose paragraph
  const withoutFences = markdown.replace(/```[\s\S]*?```/g, "")
  const blocks = withoutFences.split(/\r?\n\s*\r?\n/)
  for (const block of blocks) {
    const trimmed = block.trim()
    if (!trimmed) continue
    if (/^#{1,6}\s+/.test(trimmed)) continue
    if (/^\|/.test(trimmed) || /^[-*_]{3,}$/.test(trimmed)) continue
    if (/^\s*(?:[-*+]|\d+\.)\s+/.test(trimmed)) continue
    const plain = stripInlineMarkdown(trimmed)
    if (plain.length >= 24) return clampLead(plain)
  }
  return "Structured document ready — open the card below to preview or edit in the panel."
}

function extractHtmlArtifact(answer: string): DetectedArtifact | null {
  const fenceRe = /```html\b[^\n]*\r?\n([\s\S]*?)```/i
  const match = fenceRe.exec(answer)
  if (!match) return null
  const inner = match[1].trim()
  if (inner.length < MIN_HTML_CHARS) return null

  const looksLikeFullDeliverable =
    /<!doctype\s+html\b|<html[\s>]/i.test(inner) ||
    (/<style[\s>]/i.test(inner) && /<(?:section|main|div|article|header)[\s>]/i.test(inner))
  if (!looksLikeFullDeliverable) return null

  const titleTag = /<title>([^<]+)<\/title>/i.exec(inner)?.[1]?.trim()
  const before = answer.slice(0, match.index).trim()
  const precedingHeadings = Array.from(before.matchAll(/^#{1,3}\s+(.+)$/gm))
  const precedingTitle = precedingHeadings.length
    ? stripInlineMarkdown(precedingHeadings[precedingHeadings.length - 1][1])
    : ""
  const title = titleTag || precedingTitle || "Interactive preview"

  const leadSource = before.replace(/^#{1,6}\s+.+$/gm, "").trim()
  const lead = leadSource.length >= 12
    ? clampLead(leadSource)
    : "Interactive HTML preview ready — open the card below to view or edit in the panel."

  return {
    kind: "html",
    title,
    filename: slugifyFilename(title, "html"),
    mime: "text/html",
    content: inner,
    lead,
    sizeBytes: new TextEncoder().encode(inner).length,
  }
}

export function extractDocumentArtifact(answer: string): DetectedArtifact | null {
  const trimmed = answer.trim()
  if (!trimmed) return null

  const htmlArtifact = extractHtmlArtifact(trimmed)
  if (htmlArtifact) return htmlArtifact

  if (trimmed.length < MIN_MARKDOWN_CHARS) return null

  // Scan headings outside fenced code blocks
  const lines = trimmed.split(/\r?\n/)
  let inFence = false
  let offset = 0
  const headings: Array<{ title: string; index: number }> = []
  let listCount = 0

  for (const line of lines) {
    if (/^\s*```/.test(line)) {
      inFence = !inFence
    } else if (!inFence) {
      const h = /^#{1,3}\s+(.+)$/.exec(line)
      if (h) {
        headings.push({ title: stripInlineMarkdown(h[1]), index: offset })
      } else if (/^\s*(?:[-*+]|\d+\.)\s+\S/.test(line)) {
        listCount += 1
      }
    }
    offset += line.length + 1
  }

  const hasTable = /^\|?.+\|.*(?:\r?\n)\|[\s:-]+\|/m.test(trimmed)
  const isStructured = headings.length >= 2 || (headings.length >= 1 && (hasTable || listCount >= 5))
  if (!isStructured) return null

  const title = headings[0]?.title || "Document"
  const lead = extractMarkdownLead(trimmed, headings[0]?.index ?? 0)

  return {
    kind: "md",
    title,
    filename: slugifyFilename(title, "md"),
    mime: "text/markdown",
    content: trimmed,
    lead,
    sizeBytes: new TextEncoder().encode(trimmed).length,
  }
}
