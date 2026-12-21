export const categories = ["Logo", "Product", "Team", "Image", "Video", "Document", "Output"] as const

export type Category = (typeof categories)[number]

type MediaKind = "image" | "video" | "document"

interface AllowedType {
  readonly mime: string
  readonly kind: MediaKind
}

const allowedTypes: Readonly<Record<string, AllowedType>> = {
  png: { mime: "image/png", kind: "image" },
  jpeg: { mime: "image/jpeg", kind: "image" },
  jpg: { mime: "image/jpeg", kind: "image" },
  webp: { mime: "image/webp", kind: "image" },
  gif: { mime: "image/gif", kind: "image" },
  svg: { mime: "image/svg+xml", kind: "image" },
  mp4: { mime: "video/mp4", kind: "video" },
  webm: { mime: "video/webm", kind: "video" },
  mov: { mime: "video/quicktime", kind: "video" },
  ttf: { mime: "font/ttf", kind: "document" },
  otf: { mime: "font/otf", kind: "document" },
  woff: { mime: "font/woff", kind: "document" },
  woff2: { mime: "font/woff2", kind: "document" },
  pdf: { mime: "application/pdf", kind: "document" },
  docx: {
    mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    kind: "document",
  },
  pptx: {
    mime: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    kind: "document",
  },
  xlsx: {
    mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    kind: "document",
  },
  txt: { mime: "text/plain", kind: "document" },
  csv: { mime: "text/csv", kind: "document" },
  md: { mime: "text/markdown", kind: "document" },
}

const kindCategories: Readonly<Record<MediaKind, Category>> = {
  image: "Image",
  video: "Video",
  document: "Document",
}

function topicOf(stem: string): Category | null {
  const tokens = stem
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((token) => token.length > 0)

  const hasAny = (...words: string[]): boolean => words.some((word) => tokens.includes(word))

  if (hasAny("logo", "logos")) return "Logo"
  if (hasAny("product", "products")) return "Product"
  if (hasAny("team", "teams")) return "Team"
  if (hasAny("output", "outputs")) return "Output"
  return null
}

function normalizeMime(mime: string): string {
  return mime.split(";", 1)[0].trim().toLowerCase()
}

export function classify(name: string, mime: string): Category | null {
  if (typeof name !== "string" || typeof mime !== "string") return null

  const baseName = name.trim().split(/[\\/]/).pop() ?? ""
  const dotIndex = baseName.lastIndexOf(".")
  if (dotIndex <= 0 || dotIndex === baseName.length - 1) return null

  const extension = baseName.slice(dotIndex + 1).toLowerCase()
  const allowed = allowedTypes[extension]
  if (!Object.hasOwn(allowedTypes, extension)) return null

  if (normalizeMime(mime) !== allowed.mime) return null

  const stem = baseName.slice(0, dotIndex)
  return topicOf(stem) ?? kindCategories[allowed.kind]
}

export function tagsOf(text: string): string[] {
  if (typeof text !== "string") return []

  const seen = new Set<string>()
  const tags: string[] = []

  for (const part of text.split(/[,\n\r;]+/)) {
    let tag = part.trim()
    if (!tag) continue

    tag = Array.from(tag).slice(0, 32).join("").trim()
    if (!tag) continue

    const key = tag.toLowerCase()
    if (seen.has(key)) continue

    seen.add(key)
    tags.push(tag)
    if (tags.length === 10) break
  }

  return tags
}

export function sizeLabel(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B"

  const units = ["B", "KB", "MB", "GB", "TB"] as const
  let value = Math.floor(bytes)
  let unitIndex = 0

  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024
    unitIndex += 1
  }

  if (unitIndex === 0) return `${value} B`

  const rounded = Math.round(value * 10) / 10
  const label = Number.isInteger(rounded) ? rounded.toFixed(0) : rounded.toFixed(1)
  return `${label} ${units[unitIndex]}`
}

export type Scope = {
  company: string
  project: string | null
  library: "company" | "project"
  user: string
}
export type Asset = {
  id: string
  name: string
  mime: string
  category: string
  origin: string
  created_at: string
  tags: string[]
  bytes: number
  linked: boolean
  inBrandKit?: boolean
  used: boolean
  managed: boolean
}
export type Access = Record<
  "use" | "clone" | "publish" | "edit_project" | "edit_company" | "manage_project" | "manage_company",
  boolean
>
