// Server-side text extraction for knowledge imports. The file type is decided
// by the extension AND the bytes (magic numbers), never by the browser's
// declared type. Every format comes out as Markdown so one splitter handles
// them all: .md as is, .docx through mammoth's HTML (headings kept), .pdf and
// .txt as plain text with heading-like lines promoted to "## ".

import { UPLOAD_EXTENSIONS, type UploadFileKind } from "./types"

export const MAX_TEXT_CHARS = 300_000
export const MAX_PDF_PAGES = 300

export class ExtractError extends Error {
  constructor(readonly code: "type_mismatch" | "unreadable_file" | "too_many_pages" | "no_text") {
    super(code)
  }
}

/** The display name: no folders, no control characters, at most 200 characters. */
export function cleanFileName(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? ""
  const clean = base.replace(/[\u0000-\u001f\u007f]/g, "").replace(/\s+/g, " ").trim()
  if (clean.length <= 200) return clean
  const dot = clean.lastIndexOf(".")
  const ext = dot > 0 && clean.length - dot <= 10 ? clean.slice(dot) : ""
  return clean.slice(0, 200 - ext.length) + ext
}

export function fileKindOf(name: string): UploadFileKind | null {
  const match = /\.([a-z0-9]+)$/i.exec(name)
  const ext = match?.[1]?.toLowerCase()
  if (ext === "markdown") return "md"
  return (UPLOAD_EXTENSIONS as readonly string[]).includes(ext ?? "") ? (ext as UploadFileKind) : null
}

function startsWith(bytes: Uint8Array, signature: number[], at = 0): boolean {
  return signature.every((value, index) => bytes[at + index] === value)
}

const PDF = [0x25, 0x50, 0x44, 0x46, 0x2d] // %PDF-
const ZIP = [0x50, 0x4b, 0x03, 0x04] // PK\3\4

function hasPdfHeader(bytes: Uint8Array): boolean {
  // The header may follow a little junk; readers accept it in the first 1 KB.
  const limit = Math.min(bytes.length - PDF.length, 1024)
  for (let at = 0; at <= limit; at += 1) if (startsWith(bytes, PDF, at)) return true
  return false
}

/** Decode strict UTF-8 text (BOM dropped); null for binary or invalid text. */
export function decodeText(bytes: Uint8Array): string | null {
  if (startsWith(bytes, PDF) || startsWith(bytes, ZIP)) return null
  const head = bytes.subarray(0, 8192)
  if (head.includes(0)) return null
  try {
    return new TextDecoder("utf-8", { fatal: true, ignoreBOM: false }).decode(bytes)
  } catch {
    return null
  }
}

/** True when the bytes are really the format the extension names. */
export function matchesKind(kind: UploadFileKind, bytes: Uint8Array): boolean {
  if (kind === "pdf") return hasPdfHeader(bytes)
  if (kind === "docx") {
    // A Word document is a ZIP whose directory names word/document.xml.
    return startsWith(bytes, ZIP) && Buffer.from(bytes).includes("word/document.xml", 0, "latin1")
  }
  return decodeText(bytes) !== null
}

// --- plain text → markdown -------------------------------------------------------------

const LIST_MARKER = /^(?:[-*•‣◦▪]|\d+[.)])\s/
const SENTENCE_END = /[.!?:;…]["'”’)]*$/

function headingText(line: string): string | null {
  const text = line.trim().replace(/^(?:Q|Question|Hỏi)\s*[:.]\s*/i, "")
  if (text.length < 3 || LIST_MARKER.test(text)) return null
  if (!/^[\p{Lu}\p{N}]/u.test(text)) return null
  if (text.endsWith("?")) return text.length <= 200 ? text : null
  if (text.length > 60 || text.split(/\s+/).length > 8) return null
  if (/[.,;!…]$/.test(text)) return null
  return text.replace(/:$/, "").trim() || null
}

/**
 * Plain text (TXT, PDF) to Markdown: normalised whitespace, with short
 * stand-alone lines promoted to headings. A line counts as a heading when it
 * is short, has no sentence punctuation at the end, starts with a capital or
 * a digit, and starts a new block (after a blank line or a finished sentence),
 * or when it is a question. Wrapped lines of a paragraph rarely pass that.
 */
export function plainToMarkdown(text: string): string {
  const lines = text.replace(/\r\n?/g, "\n").replace(/\t/g, " ").split("\n").map((line) => line.replace(/\s+$/, ""))
  const out: string[] = []
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index]!
    const previous = index > 0 ? lines[index - 1]!.trim() : ""
    const next = lines.slice(index + 1).find((entry) => entry.trim())
    const heading = next ? headingText(line) : null
    const startsBlock = !previous || SENTENCE_END.test(previous) || heading?.endsWith("?") || line.trim() === line.trim().toUpperCase()
    if (heading && startsBlock) {
      if (out.length && out[out.length - 1] !== "") out.push("")
      out.push(`## ${heading}`, "")
      continue
    }
    out.push(line.trim().replace(/^(?:A|Answer|Đáp)\s*[:.]\s+/i, ""))
  }
  return out.join("\n").replace(/\n{3,}/g, "\n\n").trim()
}

// --- docx HTML → markdown ---------------------------------------------------------------

function decodeEntities(text: string): string {
  return text
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec: string) => String.fromCodePoint(Number(dec)))
    .replace(/&quot;/g, "\"").replace(/&#39;|&apos;/g, "'").replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&")
}

/** The small HTML subset mammoth emits (headings, paragraphs, lists, tables, links, emphasis) to Markdown. */
export function htmlToMarkdown(html: string): string {
  const markdown = html
    .replace(/<img[^>]*>/gi, "")
    .replace(/<a\s[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi, (_, href: string, text: string) =>
      /^(?:https?:|mailto:)/i.test(decodeEntities(href)) ? `[${text}](${decodeEntities(href)})` : text)
    .replace(/<\/?(?:strong|b)>/gi, "**")
    .replace(/<\/?(?:em|i)>/gi, "*")
    .replace(/<h([1-6])[^>]*>([\s\S]*?)<\/h\1>/gi, (_, level: string, text: string) => `\n\n${"#".repeat(Number(level))} ${text.trim()}\n\n`)
    .replace(/<li[^>]*>/gi, "\n- ")
    .replace(/<\/(?:ul|ol)>/gi, "\n\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/p>/gi, "\n\n")
    .replace(/<\/tr>/gi, "\n")
    .replace(/<\/t[dh]>/gi, " | ")
    .replace(/<[^>]+>/g, "")
  return decodeEntities(markdown)
    .replace(/\*\*\s*\*\*/g, "")
    .split("\n").map((line) => line.replace(/\s+$/, "").replace(/\s*\|\s*$/, "")).join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
}

// --- extraction ------------------------------------------------------------------------

async function pdfText(bytes: Uint8Array): Promise<string> {
  const { extractText, getDocumentProxy } = await import("unpdf")
  let pdf: Awaited<ReturnType<typeof getDocumentProxy>>
  try {
    pdf = await getDocumentProxy(new Uint8Array(bytes))
  } catch {
    throw new ExtractError("unreadable_file")
  }
  if (pdf.numPages > MAX_PDF_PAGES) throw new ExtractError("too_many_pages")
  try {
    const { text } = await extractText(pdf, { mergePages: false })
    return text.join("\n\n")
  } catch {
    throw new ExtractError("unreadable_file")
  }
}

async function docxHtml(bytes: Uint8Array): Promise<string> {
  const mammoth = await import("mammoth")
  try {
    const result = await mammoth.convertToHtml({ buffer: Buffer.from(bytes) })
    return result.value
  } catch {
    throw new ExtractError("unreadable_file")
  }
}

const MARKDOWN_HEADING = /^#{1,6}\s+\S/m

function stripFrontmatter(markdown: string): string {
  return markdown.replace(/^---\n[\s\S]*?\n---\n/, "")
}

export type Extracted = { markdown: string; warnings: string[] }

/** Read one checked file to Markdown. Throws ExtractError with a code the overlay can show. */
export async function extractMarkdown(kind: UploadFileKind, bytes: Uint8Array): Promise<Extracted> {
  if (!matchesKind(kind, bytes)) throw new ExtractError("type_mismatch")
  let markdown: string
  if (kind === "pdf") markdown = plainToMarkdown(await pdfText(bytes))
  else if (kind === "docx") markdown = htmlToMarkdown(await docxHtml(bytes))
  else {
    const text = (decodeText(bytes) ?? "").replace(/\r\n?/g, "\n")
    const md = kind === "md" ? stripFrontmatter(text) : text
    markdown = kind === "md" && MARKDOWN_HEADING.test(md) ? md.trim() : plainToMarkdown(md)
  }
  const warnings: string[] = []
  if (markdown.length > MAX_TEXT_CHARS) {
    markdown = markdown.slice(0, MAX_TEXT_CHARS)
    warnings.push(`Only the first ${MAX_TEXT_CHARS.toLocaleString("en-US")} characters of the file were read.`)
  }
  if (!markdown.replace(/[#\s|*-]/g, "")) throw new ExtractError("no_text")
  return { markdown, warnings }
}
