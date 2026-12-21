// Sign-up capture, pure helpers. No React and no Supabase client so the API
// route (server) and the Leads view (browser) can share the same parsing,
// attribution and formatting rules. Unit-tested in leads.test.ts.

import { formatClock, formatMonthDay, vnDayKey } from "../time"

/** The UTM fields a landing page can put in its URL. */
export type Utm = {
  source?: string
  medium?: string
  campaign?: string
  content?: string
  term?: string
}

/** The campaign_channels columns attribution needs. */
export type ChannelRef = {
  id: string
  /** facebook, instagram, landing, email. */
  kind: string
  /** social, capture, email (optional in older rows). */
  category?: string | null
}

/** The content_items columns attribution needs. */
export type ContentRef = {
  id: string
  title?: string | null
  external_id?: string | null
}

/** Closer's pipeline, in the order the Leads view lists it (#127). */
export const LEAD_STAGES = ["new", "engaged", "offered", "won", "lost"] as const
export type LeadStage = (typeof LEAD_STAGES)[number]

export function leadStage(value: string | null | undefined): LeadStage {
  return (LEAD_STAGES as readonly string[]).includes(value ?? "") ? (value as LeadStage) : "new"
}

/** How many leads sit in each stage. */
export function stageCounts(leads: readonly { stage: LeadStage }[]): Record<LeadStage, number> {
  const counts: Record<LeadStage, number> = { new: 0, engaged: 0, offered: 0, won: 0, lost: 0 }
  for (const lead of leads) counts[lead.stage] += 1
  return counts
}

/** One lead row as the Leads table renders it (shape of `LEADS` in lib/mock). */
export type LeadView = {
  id: string
  name: string
  email: string
  source: string
  persona: string
  when: string
  score: number
  /** Closer's pipeline stage (#127). */
  stage: LeadStage
}

/** The subset of a `leads` row these helpers read. */
export type LeadRow = {
  id: string
  name: string | null
  email: string | null
  source: string | null
  persona: string | null
  score: number
  stage?: string | null
  created_at: string
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Trim, lowercase and validate an address; null when it is not usable. */
export function normalizeEmail(raw: unknown): string | null {
  if (typeof raw !== "string") return null
  const email = raw.trim().toLowerCase()
  if (email.length > 254 || !EMAIL.test(email)) return null
  return email
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v)
}

function pickText(raw: Record<string, unknown>, ...keys: string[]): string | undefined {
  for (const key of keys) {
    const value = raw[key]
    if (typeof value === "string") {
      const text = value.trim().slice(0, 200)
      if (text) return text
    }
  }
  return undefined
}

/**
 * Read the UTM fields from either a nested `utm` object or the flat
 * `utm_source`/`utm_medium`/… names. Empty and over-long values are dropped.
 */
export function cleanUtm(input: unknown): Utm {
  const raw = isRecord(input) ? input : {}
  const nested = isRecord(raw.utm) ? raw.utm : raw
  return {
    source: pickText(nested, "source", "utm_source"),
    medium: pickText(nested, "medium", "utm_medium"),
    campaign: pickText(nested, "campaign", "utm_campaign"),
    content: pickText(nested, "content", "utm_content"),
    term: pickText(nested, "term", "utm_term"),
  }
}

/** UTM source/medium words that mean a known channel kind. */
const CHANNEL_ALIASES: Record<string, string> = {
  fb: "facebook",
  meta: "facebook",
  facebook: "facebook",
  "facebook-page": "facebook",
  ig: "instagram",
  insta: "instagram",
  instagram: "instagram",
  web: "landing",
  website: "landing",
  site: "landing",
  landing: "landing",
  page: "landing",
  email: "email",
  newsletter: "email",
  "welcome-email": "email",
}

/** "facebook", "ig", "website" → the `campaign_channels.kind` it means. */
export function channelKindFor(value: string | undefined): string | undefined {
  if (!value) return undefined
  const v = value.trim().toLowerCase()
  return CHANNEL_ALIASES[v] ?? v
}

/**
 * Which campaign channel captured this sign-up: `utm_medium` first, then
 * `utm_source`; a landing/capture channel when neither names one (that is the
 * website form's channel).
 */
export function pickChannel(channels: ChannelRef[], utm: Utm): string | null {
  const wanted = [channelKindFor(utm.medium), channelKindFor(utm.source)].filter(
    (kind): kind is string => Boolean(kind),
  )
  for (const kind of wanted) {
    const match = channels.find((channel) => channel.kind === kind)
    if (match) return match.id
  }
  const landing = channels.find(
    (channel) => channel.kind === "landing" || channel.category === "capture",
  )
  return landing?.id ?? channels[0]?.id ?? null
}

/**
 * The post that captured the sign-up: `utm_content` is either a content_items
 * id or its external id / title (a slug such as `rule-1-card`).
 */
export function pickContentItem(items: ContentRef[], utmContent: string | undefined): string | null {
  const value = (utmContent ?? "").trim()
  if (!value) return null
  if (UUID.test(value)) {
    return items.find((item) => item.id === value)?.id ?? null
  }
  const lower = value.toLowerCase()
  const match = items.find(
    (item) =>
      (item.external_id ?? "").toLowerCase() === lower ||
      (item.title ?? "").toLowerCase() === lower,
  )
  return match?.id ?? null
}

/** The Source column: "Website · free-chapter" from the campaign/content UTM. */
export function leadSource(utm: Utm): string {
  const content = utm.content && !UUID.test(utm.content) ? utm.content : undefined
  const label = content ?? utm.campaign ?? utm.source ?? "sign-up"
  return `Website · ${label}`
}

/** "Today 14:02", "Yesterday" or "Dec 7" — the When column's form. */
export function relativeWhen(iso: string | null | undefined, now: Date = new Date()): string {
  if (!iso) return ""
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ""
  if (vnDayKey(date) === vnDayKey(now)) return `Today ${formatClock(date)}`
  if (vnDayKey(date) === vnDayKey(now.getTime() - 86_400_000)) return "Yesterday"
  return formatMonthDay(date)
}

/** One `leads` row in the shape the Leads table renders. */
export function mapLead(row: LeadRow, now: Date = new Date()): LeadView {
  return {
    id: row.id,
    name: row.name?.trim() || "—",
    email: row.email ?? "",
    source: row.source || "Website",
    persona: row.persona || "Unscored",
    when: relativeWhen(row.created_at, now),
    score: Number(row.score) || 0,
    stage: leadStage(row.stage),
  }
}

/** Every lead, newest first, in the table's shape. */
export function leadViews(rows: readonly LeadRow[], now: Date = new Date()): LeadView[] {
  return rows
    .slice()
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .map((row) => mapLead(row, now))
}
