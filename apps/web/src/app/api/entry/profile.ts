export const PROJECT_FIELDS = ["title", "subtitle", "authors", "offer", "price", "launchDate", "ctaLink"] as const

export const PROFILE_FIELDS = [
  "tagline",
  "name",
  "description",
  "audience",
  "color",
  "language",
  "avoid",
  "voice",
  "hours",
  "contact",
] as const

export type ProfileField = (typeof PROFILE_FIELDS)[number] | (typeof PROJECT_FIELDS)[number]
export type Source = { label: string; text: string }
export type ProfileEntry = { value: string; version: number; source: string }
export type HoursConflict = { value: string; source: string }

const MAX_VALUE = 3000
const HEX_COLOR = /^#[a-f0-9]{6}$/i
const CONFLICT_KEYS = ["hoursConflicts", "conflicts", "hourConflicts", "openingHoursConflicts"]

const valueSourceSchema = () => ({
  type: "object" as const,
  additionalProperties: false as const,
  required: ["value", "source"],
  properties: {
    value: { type: "string" as const },
    source: { type: "integer" as const },
  },
})

export function brandProfileSchema(fields: readonly ProfileField[] = PROFILE_FIELDS) {
  return {
    type: "object" as const,
    additionalProperties: false as const,
    required: [...fields, "hoursConflicts"],
    properties: {
      ...Object.fromEntries(fields.map((field) => [field, valueSourceSchema()])),
      hoursConflicts: { type: "array" as const, items: valueSourceSchema() },
    },
  }
}

type PreparedSource = Source & { haystack: string }

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function normalizeForMatch(value: string) {
  return Array.from(value.normalize("NFKC"))
    .filter((char) => {
      const code = char.charCodeAt(0)
      return code !== 0xfeff && !(code >= 0x200b && code <= 0x200d)
    })
    .map((char) => {
      const code = char.charCodeAt(0)
      if ((code >= 0x2018 && code <= 0x201b) || code === 0x2032) return "'"
      if ((code >= 0x201c && code <= 0x201e) || code === 0x2033) return '"'
      if ((code >= 0x2010 && code <= 0x2015) || code === 0x2212) return "-"
      return char
    })
    .join("")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase()
}

function parseEntry(input: unknown, sources: PreparedSource[]) {
  if (!isRecord(input)) return null
  const value = input.value
  const index = input.source
  if (typeof value !== "string" || !value.trim() || value.length > MAX_VALUE) return null
  if (typeof index !== "number" || !Number.isInteger(index) || index < 1 || index > sources.length) return null
  const source = sources[index - 1]!
  if (!source.haystack.includes(normalizeForMatch(value))) return null
  return { value, label: source.label }
}

function conflictCandidates(raw: Record<string, unknown>): unknown[] {
  for (const key of CONFLICT_KEYS) {
    const value = raw[key]
    if (Array.isArray(value)) return value
  }
  return Array.isArray(raw.hours) ? raw.hours : []
}

export function parseBrandProfile(
  input: unknown,
  sources: Source[],
  fields: readonly ProfileField[] = PROFILE_FIELDS,
): { profile: Partial<Record<ProfileField, ProfileEntry>>; conflicts: HoursConflict[] } {
  if (!isRecord(input)) throw new Error("Invalid brand profile")
  const prepared = sources.map((source) => ({ ...source, haystack: normalizeForMatch(source.text) }))
  const alternatives: HoursConflict[] = []
  const seen = new Set<string>()
  for (const candidate of conflictCandidates(input)) {
    const entry = parseEntry(candidate, prepared)
    if (!entry) continue
    const key = normalizeForMatch(entry.value)
    if (seen.has(key)) continue
    seen.add(key)
    alternatives.push({ value: entry.value, source: entry.label })
  }
  const conflicts = alternatives.length > 1 ? alternatives : []
  const profile: Partial<Record<ProfileField, ProfileEntry>> = {}
  for (const field of fields) {
    if (field === "hours" && conflicts.length > 0) continue
    const entry = parseEntry(input[field], prepared)
    if (!entry) continue
    if (field === "voice") {
      // Marketing copy is not a tone instruction. Require an explicit nearby label.
      const text = prepared.find(s => s.label === entry.label)?.haystack ?? ""
      const quote = normalizeForMatch(entry.value)
      const index = text.indexOf(quote)
      if (!quote || index < 0 || !/(?:\bvoice\b|\btone\b|writing style|giọng văn|giọng điệu|văn phong)[^.!?]{0,70}$/i.test(text.slice(Math.max(0, index - 100), index))) continue
    }
    if (field === "color" && !HEX_COLOR.test(entry.value)) continue
    if (field === "ctaLink" && !/^https:\/\/[^\s/@]+(?:\/\S*)?$/i.test(entry.value)) continue
    profile[field] = { value: entry.value, version: 1, source: entry.label }
  }
  return { profile, conflicts }
}

// A launch plan may contain separate preorder, retail and print prices.
// Never let the model pick one as the standing price for all channels.
export function hasMultiplePrices(sources: Source[]) {
  const amounts = new Set(sources.flatMap(({ text }) =>
    Array.from(text.matchAll(/(?:[$€£¥]|\b(?:USD|EUR|GBP|VND)\s*)\s*\d[\d,.]*\d|[$€£¥]\s*\d\b/gi),
      ([amount]) => amount.replace(/\s+/g, "").replace(/[.,]$/, "").toUpperCase())))
  return amounts.size > 1
}

// Only use an unambiguous publication block. Keep the exact source wording.
export function publicationBlock(sources: Source[]) {
  const matches: Partial<Record<ProfileField, ProfileEntry>>[] = []
  for (const source of sources) {
    if (!/\.pdf$/i.test(source.label)) continue
    const lines = source.text.split("\n").map(line => line.replace(/^#+\s*/, "").trim()).filter(Boolean)
    for (let i = 2; i < lines.length; i++) {
      const publication = lines[i].match(/^publication (?:date|day):\s*(.{3,90}?)\s*(?:[—–]\s*(.{2,100}))?$/i)
      const byline = lines[i - 1].match(/^by\s+(.{2,180}?)(?:\s+[—–]\s+(.{2,180}))?$/i)
      if (!publication || !byline || !/\b\d{4}\b/.test(publication[1]) || lines[i - 2].length > 200) continue
      const quote = (value: string) => ({ value, source: source.label, version: 1 })
      matches.push({
        title: quote(lines[i - 2]), authors: quote(byline[1]), launchDate: quote(publication[1]),
        ...(byline[2] && { subtitle: quote(byline[2]) }),
        ...(publication[2] && { offer: quote(publication[2]) }),
      })
    }
  }
  return matches.length === 1 ? matches[0] : undefined
}
