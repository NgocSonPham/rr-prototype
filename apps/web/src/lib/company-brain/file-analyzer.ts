import type {
  BrainChannelTarget,
  BrainVisibility,
  CompanyBrainCategory,
  IncomingBrainItem,
} from "./types"

export type AnalyzedBrainFile = {
  id: string
  name: string
  extension: string
  sizeBytes: number
  sizeLabel: string
  items: IncomingBrainItem[]
  warnings: string[]
}

export type BrainSampleFile = {
  id: string
  name: string
  description: string
  content: string
}

export const DEMO_BRAIN_SAMPLE_FILES: readonly BrainSampleFile[] = [
  {
    id: "sample-book2-brief",
    name: "book2-launch-brief.md",
    description: "3 sections (Product, Internal rule, Public policy)",
    content: `# Book 2 Pre-Order Launch Window
The Ten Commandments for the AI Age — Ten Myths to Drop, Ten Rules to Keep by San Eng, Dr. Felix Arndt, and Alvin Foo launches as an ebook on February 23, 2027 across KDP and Draft2Digital. Public readers can reserve early launch updates at workoptional.ai/book.

## San Eng Q1 2027 Speaking Schedule [Internal project-only]
San Eng is booked for private keynote rehearsals in Singapore and Tokyo in Q1 2027. Keep dates internal-only until partner contracts are finalized.

## Editorial & Education Disclaimer Policy
All Book 2 content and reader replies are strictly educational and never constitute personalized financial or investment advice. Never promise or guarantee financial returns.`,
  },
  {
    id: "sample-reader-faq",
    name: "reader-faq-sheet.md",
    description: "2 website FAQ items (Auto-tagged Website FAQ)",
    content: `## When does The Ten Commandments for the AI Age release?
The ebook releases publicly on February 23, 2027. Readers on the website can sign up for the Chapter 1 giveaway preview and launch reminder.

## Where do net book proceeds go?
Net ebook proceeds from the launch campaign support charitable education initiatives. Approved for public website chat and reader replies.`,
  },
]

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B"
  if (bytes < 1024) return `${Math.round(bytes)} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function getExtension(filename: string): string {
  const dot = filename.lastIndexOf(".")
  if (dot < 0 || dot === filename.length - 1) return "txt"
  return filename.slice(dot + 1).toLowerCase()
}

function cleanFileTitle(filename: string): string {
  return filename
    .replace(/\.[^.]+$/, "")
    .replace(/[-_]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\b\w/g, (char) => char.toUpperCase())
}

export function inferBrainCategory(title: string, content: string): CompanyBrainCategory {
  const combined = `${title}\n${content}`.toLowerCase()
  if (
    title.trim().endsWith("?") ||
    /\b(faq|frequently asked|q:|a:|giveaway|question)\b/.test(combined)
  ) {
    return "faq"
  }
  if (
    /\b(policy|disclaimer|never|must not|prohibit|compliance|embargo|guardrail|investment advice|rule)\b/.test(
      combined,
    )
  ) {
    return "policy"
  }
  if (/\b(brand|tone|voice|palette|color|logo|typography|style guide|messaging)\b/.test(combined)) {
    return "brand"
  }
  if (
    /\b(book|launch|pre-order|preorder|release|ebook|pricing|course|academy|cohort|product|edition)\b/.test(
      combined,
    )
  ) {
    return "product"
  }
  return "fact"
}

export function inferBrainVisibility(
  title: string,
  content: string,
  defaultVisibility: BrainVisibility = "internal",
): { visibility: BrainVisibility; channelTarget?: BrainChannelTarget } {
  const combined = `${title}\n${content}`.toLowerCase()
  if (
    /\b(internal|internal-only|internal project-only|confidential|private|embargo|team only|do not share|unconfirmed|draft only)\b/.test(
      combined,
    )
  ) {
    return { visibility: "internal" }
  }
  if (/\b(website chat|public website|landing page|website faq|on the website)\b/.test(combined)) {
    return { visibility: "channel", channelTarget: "website" }
  }
  if (/\b(newsletter|email sequence|email campaign)\b/.test(combined)) {
    return { visibility: "channel", channelTarget: "email" }
  }
  if (/\b(telegram bot|telegram channel)\b/.test(combined)) {
    return { visibility: "channel", channelTarget: "telegram" }
  }
  if (
    /\b(public|approved for public|press release|reader replies|faq|pre-order|launches|releases publicly)\b/.test(
      combined,
    )
  ) {
    return { visibility: "public" }
  }
  return { visibility: defaultVisibility }
}

function parseMarkdownSections(text: string, fallbackTitle: string): Array<{ title: string; content: string }> {
  const normalized = text.replace(/\r\n?/g, "\n").trim()
  if (!normalized) return []

  const lines = normalized.split("\n")
  const sections: Array<{ title: string; content: string[] }> = []
  let current: { title: string; content: string[] } | null = null

  for (const rawLine of lines) {
    const headingMatch = /^#{1,3}\s+(.+)$/.exec(rawLine.trim())
    const qaMatch = /^Q:\s*(.+)$/i.exec(rawLine.trim())
    if (headingMatch) {
      if (current && current.content.join("\n").trim()) {
        sections.push(current)
      }
      current = { title: headingMatch[1]!.trim(), content: [] }
      continue
    }
    if (qaMatch) {
      if (current && current.content.join("\n").trim()) {
        sections.push(current)
      }
      current = { title: qaMatch[1]!.trim(), content: [] }
      continue
    }
    if (!current) {
      current = { title: fallbackTitle, content: [] }
    }
    const cleanedLine = rawLine.replace(/^A:\s*/i, "")
    current.content.push(cleanedLine)
  }

  if (current && current.content.join("\n").trim()) {
    sections.push(current)
  }

  if (sections.length > 0) {
    return sections
      .map((sec) => ({
        title: sec.title.slice(0, 120),
        content: sec.content.join("\n").trim(),
      }))
      .filter((sec) => sec.content.length > 0)
  }

  // Fallback: split by blank lines if no headings exist
  const paragraphs = normalized
    .split(/\n{2,}/)
    .map((block) => block.trim())
    .filter(Boolean)

  if (paragraphs.length === 1) {
    return [{ title: fallbackTitle, content: paragraphs[0]! }]
  }

  return paragraphs.slice(0, 12).map((para, idx) => {
    const firstSentence = para.split(/[.!?\n]/)[0]?.trim() ?? ""
    const inferredTitle =
      firstSentence.length >= 8 && firstSentence.length <= 72
        ? firstSentence
        : `${fallbackTitle} · Section ${idx + 1}`
    return { title: inferredTitle, content: para }
  })
}

function parseJsonSections(text: string, fallbackTitle: string): Array<{ title: string; content: string }> {
  try {
    const parsed: unknown = JSON.parse(text)
    if (Array.isArray(parsed)) {
      const out: Array<{ title: string; content: string }> = []
      for (let i = 0; i < Math.min(parsed.length, 20); i++) {
        const entry = parsed[i]
        if (entry && typeof entry === "object") {
          const rec = entry as Record<string, unknown>
          const title = String(rec.title ?? rec.name ?? rec.question ?? `${fallbackTitle} #${i + 1}`).trim()
          const body = String(rec.content ?? rec.body ?? rec.answer ?? rec.summary ?? JSON.stringify(rec)).trim()
          if (body) out.push({ title, content: body })
        } else if (typeof entry === "string" && entry.trim()) {
          out.push({ title: `${fallbackTitle} #${i + 1}`, content: entry.trim() })
        }
      }
      if (out.length > 0) return out
    } else if (parsed && typeof parsed === "object") {
      const entries = Object.entries(parsed as Record<string, unknown>)
      if (entries.length > 0) {
        return entries.slice(0, 20).map(([k, v]) => ({
          title: k.replace(/[-_]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()),
          content: typeof v === "string" ? v.trim() : JSON.stringify(v, null, 2),
        }))
      }
    }
  } catch {
    // Fall back to plain text parsing below
  }
  return parseMarkdownSections(text, fallbackTitle)
}

function parseCsvSections(text: string, fallbackTitle: string): Array<{ title: string; content: string }> {
  const lines = text
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
  if (lines.length < 2) return parseMarkdownSections(text, fallbackTitle)

  const headers = lines[0]!.split(",").map((h) => h.trim().replace(/^"|"$/g, ""))
  const out: Array<{ title: string; content: string }> = []
  for (let i = 1; i < Math.min(lines.length, 21); i++) {
    const cols = lines[i]!.split(",").map((c) => c.trim().replace(/^"|"$/g, ""))
    if (cols.every((c) => !c)) continue
    const title = cols[0] || `${fallbackTitle} · Row ${i}`
    const content = cols
      .slice(1)
      .map((val, idx) => (val ? `${headers[idx + 1] ?? `Field ${idx + 2}`}: ${val}` : ""))
      .filter(Boolean)
      .join(" · ")
    out.push({ title, content: content || cols.join(" · ") })
  }
  return out
}

function stripHtmlTags(html: string): string {
  return html
    .replace(/<script\b[\s\S]*?<\/script>/gi, "")
    .replace(/<style\b[\s\S]*?<\/style>/gi, "")
    .replace(/<\/(p|div|li|h[1-6]|tr)>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
}

export function analyzeBrainFileContent({
  id,
  name,
  sizeBytes,
  text,
  defaultVisibility = "internal",
}: {
  id?: string
  name: string
  sizeBytes: number
  text?: string
  defaultVisibility?: BrainVisibility
}): AnalyzedBrainFile {
  const extension = getExtension(name)
  const fallbackTitle = cleanFileTitle(name) || "Uploaded document"
  const warnings: string[] = []
  const rawText = (text ?? "").trim()

  let sections: Array<{ title: string; content: string }> = []

  if (rawText) {
    if (extension === "json") {
      sections = parseJsonSections(rawText, fallbackTitle)
    } else if (extension === "csv") {
      sections = parseCsvSections(rawText, fallbackTitle)
    } else if (extension === "html" || extension === "htm") {
      sections = parseMarkdownSections(stripHtmlTags(rawText), fallbackTitle)
    } else {
      sections = parseMarkdownSections(rawText, fallbackTitle)
    }
  } else {
    warnings.push(
      `Binary ${extension.toUpperCase()} file indexed by metadata. Review or refine summary before saving.`,
    )
    sections = [
      {
        title: fallbackTitle,
        content: `Uploaded ${extension.toUpperCase()} document (${name}, ${formatFileSize(sizeBytes)}). Review visibility and summary before approving into Brain.`,
      },
    ]
  }

  const items: IncomingBrainItem[] = sections.map((sec) => {
    const category = inferBrainCategory(sec.title, sec.content)
    const vis = inferBrainVisibility(sec.title, sec.content, defaultVisibility)
    return {
      title: sec.title,
      content: sec.content,
      category,
      visibility: vis.visibility,
      ...(vis.channelTarget ? { channelTarget: vis.channelTarget } : {}),
      source: name,
      pinned: category === "policy",
      enabled: true,
    }
  })

  return {
    id: id ?? `file-${name}-${sizeBytes}`,
    name,
    extension,
    sizeBytes,
    sizeLabel: formatFileSize(sizeBytes),
    items,
    warnings,
  }
}

const TEXT_EXTENSIONS = new Set(["md", "markdown", "txt", "json", "csv", "html", "htm", "yaml", "yml"])

export async function readAndAnalyzeBrowserFile(
  file: File,
  defaultVisibility: BrainVisibility = "internal",
): Promise<AnalyzedBrainFile> {
  const ext = getExtension(file.name)
  let text = ""
  if (TEXT_EXTENSIONS.has(ext) || file.type.startsWith("text/") || file.type === "application/json") {
    try {
      text = await file.text()
    } catch {
      text = ""
    }
  }
  return analyzeBrainFileContent({
    id: `file-${file.name}-${file.size}-${file.lastModified}`,
    name: file.name,
    sizeBytes: file.size,
    text,
    defaultVisibility,
  })
}
